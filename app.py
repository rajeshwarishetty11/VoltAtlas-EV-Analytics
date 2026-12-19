"""Volt Atlas • local single-user Python server. No pip dependencies."""
import json, sqlite3, webbrowser, os, math
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from contextlib import closing
from urllib.parse import urlsplit
from physics import energy,plan,curve
from coach import recommend,train
ROOT=Path(__file__).resolve().parent
DB=ROOT/'studio.sqlite3'
def connect():
    db=sqlite3.connect(DB)
    db.row_factory=sqlite3.Row
    db.execute('PRAGMA foreign_keys=ON')
    return db

def init():
    with closing(connect()) as db:
        db.executescript((ROOT/'schema.sql').read_text(encoding='utf8'))

def catalog(db):
    return {key:[dict(row) for row in db.execute('SELECT * FROM '+table)] for key,table in
        [('models','EV_Models'),('packs','Battery_Specs'),('grids','Grid_Emissions'),('stations','Charging_Stations ORDER BY km')]}

def number(x,low,high):
    if type(x) not in (float,int) or not low<=x<=high: raise ValueError('Check numeric limits.')
    return x

def simulate(c,p):
    def pick(key,field):
        row=next((r for r in c[key] if r['id']==p[field]),None)
        if not row: raise ValueError('Choose a catalog entry.')
        return row
    m=pick('models','model'); b=pick('packs','battery');g=pick('grids','grid')
    wheel=number(p['wheel'],17,21)
    if wheel not in (17,19,21) or type(p['rack'])!=bool: raise ValueError('Invalid equipment.')
    kg=m['body_kg']+b['mass_kg']+15*p['rack']+number(p['load'],0,500)+4*(wheel-17)
    cd=m['cd']+.045*p['rack']+.003*(wheel-17)
    area=m['area_m2']
    crr=m['rolling']*(1+.035*(wheel-17))
    pack=b['usable_kwh'];peak=b['peak_kw']
    start=0; legs=[]
    if len(p['legs'])!=3: raise ValueError('Expected three segments.')
    for raw in p['legs']:
        dist=number(raw['km'],10,600)
        speed=number(raw['speed'],40,130)
        temp=number(raw['temp'],-15,45)
        legs.append(dict(start=start,end=start+dist,speed=speed,temp=temp,
                         **energy(cd,area,kg,crr,speed,temp)))
        start+=dist
    if start>1000: raise ValueError('Keep the full trip within 1,000 km.')
    kwh=sum(l['wh']*(l['end']-l['start'])/1000 for l in legs)
    wh=kwh*1000/start
    route=plan(c['stations'],legs,pack,peak)
    stops=route[1] if route else []
    # Telemetry timeline contains drive intervals and taper-aware charging frames.
    frames=[];soc=90;elapsed=0
    def frame(km,level,idx,mode):
        frames.append(dict(km=km,soc=level,leg=idx,mode=mode,minute=elapsed))
    for i,l in enumerate(legs):
        pos=l['start']
        frame(pos,soc,i,'Drive')
        for end in sorted({l['end']}|{s['km'] for s in stops if pos<s['km']<=l['end']}):
            end=min(end,pos+max(0,soc-10)*10*pack/l['wh']) if not route else end
            elapsed+=(end-pos)*60/l['speed']
            soc-=(end-pos)*l['wh']/(10*pack)
            frame(end,soc,i,'Drive')
            stop=next((s for s in stops if s['km']==end),None)
            if stop:
                frame(end,soc,i,'Plug in')
                elapsed+=4
                frame(end,soc,i,'Charging')
                from physics import charge_minutes
                while soc<stop['depart']-1e-7:
                    target=min(stop['depart'],soc+2)
                    elapsed+=charge_minutes(soc,target,pack,peak,stop['kw'])
                    soc=target
                    frame(end,soc,i,'Charging')
                frame(end,soc,i,'Drive')
            pos=end
        if not route and soc<=10.00001: break
    # Manufacturing in tonnes. Operating factors in grams/km.
    annual=number(p['annual'],1000,100000)
    ev0=number(p['body'],1,30)+pack*number(p['packCO2'],0,250)/1000
    gas0=number(p['gasBuild'],1,30)
    ev=wh/1000/.90*g['g_kwh']
    gas=8887/3.785411784*number(p['fuel'],2,25)/100
    savings=(gas-ev)*annual/1e6
    year=(max(0,(ev0-gas0)/savings) if savings>0 else None)
    return dict(legs=legs,frames=frames,stops=stops,feasible=bool(route),minutes=elapsed,
                dwell=route[0] if route else None,km=start,kwh=kwh,wh=wh,range=pack*1000/wh,
                mass=kg,cd=cd,curve=[[s,curve(s,peak)] for s in range(0,101,5)],
                ai=recommend(cd,area,kg,crr,legs),
                carbon=dict(ev=ev,gas=gas,ev0=ev0,gas0=gas0,year=year,savings=savings,
                series=[[t,ev0+ev*annual*t/1e6,gas0+gas*annual*t/1e6] for t in range(16)]))

def api(db,path,p):
    if path=='/api/catalog':return catalog(db)
    if path=='/api/history':
        return [dict(id=r['id'],created=r['created'],settings=json.loads(r['settings']),
          wh=json.loads(r['result'])['wh']) for r in db.execute('SELECT * FROM Trips ORDER BY id DESC LIMIT 10')]
    if path in ('/api/simulate','/api/save'):
        result=simulate(catalog(db),p)
        if path.endswith('save'):
            with db:
                row=db.execute('INSERT INTO Trips(model,battery,grid,settings,result) VALUES(?,?,?,?,?)',
                  (p['model'],p['battery'],p['grid'],json.dumps(p),json.dumps(result)))
                return dict(id=row.lastrowid)
        return result
    if path in ('/api/grid','/api/station'):
        name=p['name'].strip()
        if not 1<=len(name)<=45: raise ValueError('Enter a name of 1–45 characters.')
        with db:
            if path.endswith('grid'):
                row=db.execute('INSERT INTO Grid_Emissions(name,g_kwh,source) VALUES(?,?,?)',
                       (name,number(p['factor'],0,2000),'User input'))
            else:
                km=number(p['km'],1,999)
                if int(km)!=km:raise ValueError('Use a whole kilometre.')
                row=db.execute('INSERT INTO Charging_Stations(name,km,kw) VALUES(?,?,?)',(name,km,number(p['kw'],10,400)))
            return dict(id=row.lastrowid)
    raise ValueError('Unknown endpoint.')

class Handler(BaseHTTPRequestHandler):
    def send(self,data,mime='application/json',status=200):
        if not isinstance(data,bytes): data=json.dumps(data,allow_nan=False).encode()
        self.send_response(status);self.send_header('Content-Type',mime+'; charset=utf-8')
        self.send_header('Content-Length',str(len(data)));self.send_header('Cache-Control','no-store')
        self.end_headers();self.wfile.write(data)
    def do_GET(self):
        path=urlsplit(self.path).path
        files={'/':('index.html','text/html'),'/app.js':('app.js','text/javascript'),
               '/road.js':('road.js','text/javascript'),'/style.css':('style.css','text/css')}
        if path in files:
            f,mime=files[path];return self.send((ROOT/'web'/f).read_bytes(),mime)
        if path in ('/api/catalog','/api/history'):
            with closing(connect()) as db:return self.send(api(db,path,{}))
        self.send_error(404)
    def do_POST(self):
        try:
            if self.headers.get_content_type()!='application/json':raise ValueError('Send JSON.')
            length=int(self.headers.get('Content-Length','0'))
            if not 0<length<=16384:raise ValueError('Invalid request size.')
            p=json.loads(self.rfile.read(length))
            with closing(connect()) as db:return self.send(api(db,self.path,p))
        except sqlite3.IntegrityError:self.send({'error':'Name or station distance already exists.'},status=409)
        except (KeyError,TypeError,ValueError,AttributeError,OverflowError) as e:
            self.send({'error':str(e) if type(e)==ValueError else 'Check the input fields.'},status=400)
if __name__=='__main__':
    init();train()
    try:server=ThreadingHTTPServer(('127.0.0.1',8765),Handler)
    except OSError:server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    url='http://127.0.0.1:'+str(server.server_port)
    print('Volt Atlas is running at',url,'- Ctrl+C to stop',flush=True)
    if not os.getenv('NO_BROWSER'):webbrowser.open(url)
    try:server.serve_forever()
    except KeyboardInterrupt:server.server_close()
