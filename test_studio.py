import app, unittest, tempfile, json, sqlite3, threading, urllib.request as web
from pathlib import Path
from physics import energy, charge_minutes

class Studio(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        old=app.DB
        self.addCleanup(setattr,app,'DB',old)
        app.DB=Path(self.tmp.name)/'test.sqlite3'
        app.init()
        self.db=app.connect()
        self.addCleanup(self.db.close)
        self.c=app.catalog(self.db)
        self.p=json.loads((app.ROOT/'demo.json').read_text())
    def sim(self,**kw):
        return app.simulate(self.c,{**self.p,**kw})
    def test_drag(self):
        def e(v):return energy(.3,2,1500,.01,v,20)['drag']
        self.assertAlmostEqual(e(100),4*e(50))
    def test_climate(self):
        def e(t):return energy(.3,2,1500,.01,65,t)['wh']
        self.assertGreater(e(-10),e(20)); self.assertGreater(e(42),e(20))
    def test_accessories(self):
        for p in [dict(wheel=21),dict(load=410),dict(rack=True)]:
            self.assertGreater(self.sim(**p)['wh'],self.sim()['wh'])
    def test_taper(self):
        self.assertGreater(charge_minutes(80,90,68,160,180),charge_minutes(25,35,68,160,180))
    def test_default(self):
        r=self.sim()
        self.assertEqual([s['km'] for s in r['stops']],[260])
        self.assertAlmostEqual(r['wh'],137.63,places=2)
        self.assertAlmostEqual(r['carbon']['year'],2.188,places=3)
    def test_no_charge(self):
        for l in self.p['legs']:l['km']=15
        r=self.sim()
        self.assertTrue(r['feasible']); self.assertEqual(r['stops'],[])
    def test_infeasible(self):
        self.c['stations']=[]
        r=self.sim()
        self.assertFalse(r['feasible']); self.assertAlmostEqual(r['frames'][-1]['soc'],10)
    def test_no_break_even(self):
        self.assertIsNone(self.sim(grid=4,model=3,rack=True,fuel=2)['carbon']['year'])
    def test_coach(self):
        r=self.sim();a=r['ai']
        self.assertLess(a['mae'],12); self.assertLessEqual(a['kwh'],r['kwh'])
        self.assertLessEqual(a['extra'],.15*(r['minutes']-r['dwell']))
    def test_energy_conservation(self):
        for model in [1,2,3]:
            for battery in [1,2,3]:
                r=self.sim(model=model,battery=battery)
                self.assertTrue(r['feasible'])
                pack=self.c['packs'][battery-1]['usable_kwh']
                gained=sum(s['depart']-s['arrival'] for s in r['stops'])
                self.assertAlmostEqual((90+gained-r['frames'][-1]['soc'])*pack/100,r['kwh'])
                self.assertGreaterEqual(min(f['soc'] for f in r['frames']),9.99999)
                self.assertAlmostEqual(r['minutes'],r['dwell']+sum(60*l['km']/l['speed'] for l in self.p['legs']),places=3)
    def test_grid_station(self):
        for endpoint,p in [('grid',dict(name='Demo',factor=310)),('station',dict(name='Demo',km=121,kw=180))]:
            app.api(self.db,'/api/'+endpoint,p)
            with self.assertRaises(sqlite3.IntegrityError):app.api(self.db,'/api/'+endpoint,p)
        app.init()
        self.assertEqual(len(app.catalog(self.db)['stations']),16)
    def test_invalid(self):
        with self.assertRaises(ValueError):self.sim(wheel=18)
        self.p['legs'][0]['speed']=0
        with self.assertRaises(ValueError):self.sim()
    def test_http(self):
        server=app.ThreadingHTTPServer(('127.0.0.1',0),app.Handler)
        self.addCleanup(server.server_close)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        self.addCleanup(server.shutdown)
        def get(path,p=None):
            req=web.Request('http://127.0.0.1:%d'%server.server_port+path,
                json.dumps(p).encode() if p else None,{'Content-Type':'application/json'})
            with web.urlopen(req,timeout=10) as f:return f.read()
        for path in ['/','/style.css','/road.js','/app.js','/api/catalog']:self.assertTrue(get(path))
        self.assertTrue(json.loads(get('/api/simulate',self.p))['feasible'])
        get('/api/save',self.p)
        self.assertEqual(json.loads(get('/api/history'))[0]['settings'],self.p)
        with self.assertRaises(web.HTTPError):get('/api/simulate',dict(self.p,wheel=18))
if __name__=='__main__':unittest.main()
