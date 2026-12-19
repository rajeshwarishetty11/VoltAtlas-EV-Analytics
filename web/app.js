'use strict';
const $=id=>document.getElementById(id),val=id=>Number($(id).value),txt=(id,v)=>$(id).textContent=v;
let catalog,result,settings,position=0,playing=!matchMedia('(prefers-reduced-motion: reduce)').matches,version=0,timer,previous=0,lastLeg=-1;
const base={model:1,battery:2,wheel:19,rack:false,load:90,grid:1,annual:15000,body:6,packCO2:75,gasBuild:6.3,fuel:7.5};
const presets={
 coast:[{},[[120,75,24],[235,110,32],[145,90,19]]],
 winter:[{model:2,battery:3,rack:true,grid:3},[[135,80,6],[180,95,-12],[180,105,-3]]],
 freight:[{model:3,battery:3,load:420,grid:2,fuel:11,gasBuild:8,body:8},[[85,60,30],[280,95,38],[125,70,29]]]
};
const keys=['km','speed','temp'];
for(let i=0;i<3;i++){
 $('legs').insertAdjacentHTML('beforeend','<div class="segment">LEG 0'+(i+1)+'</div><div class="leg">'+keys.map((k,j)=>'<label>'+['km','km/h','°C'][j]+'<input type="number" id="'+k+i+'" min="'+[10,40,-15][j]+'" max="'+[600,130,45][j]+'"></label>').join('')+'</div>')
}
async function request(path,body){
 const r=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
 const j=await r.json();if(!r.ok)throw Error(j.error||'Server error');return j
}
async function refresh(){
 catalog=await request('catalog');
 for(const [id,rows,label] of [['model',catalog.models,r=>r.name],['battery',catalog.packs,r=>r.usable_kwh+' kWh'],['grid',catalog.grids,r=>r.name]]){
  let old=$(id).value;$(id).replaceChildren(...rows.map(r=>new Option(label(r),r.id)));if(old)$(id).value=old
 }
}
function read(){
 const p={};for(const k in base)p[k]=k==='rack'?$('rack').checked:val(k);
 p.legs=[0,1,2].map(i=>Object.fromEntries(keys.map(k=>[k,val(k+i)])));return p
}
function set(p){
 for(const k in base)if(k==='rack')$(k).checked=p[k];else $(k).value=p[k];
 p.legs.forEach((l,i)=>keys.forEach(k=>$(k+i).value=l[k]));schedule()
}
function preset(id){
 const [v,legs]=presets[id];set({...base,...v,legs:legs.map(([km,speed,temp])=>({km,speed,temp}))})
}
function schedule(){
 clearTimeout(timer);const ticket=++version;
 txt('loadO',val('load')+' kg');$('save').disabled=$('apply').disabled=$('export').disabled=true;
 txt('notice','Updating trip…');
 timer=setTimeout(async()=>{
  try{
   if([...document.querySelectorAll('main input[type=number]')].some(n=>n.value===''||!n.validity.valid))throw Error('Check the highlighted input or its permitted range.');
   const p=read(),r=await request('simulate',p);if(ticket!==version)return;
   settings=p;result=r;position=0;lastLeg=-1;txt('notice','');render();
   $('save').disabled=$('export').disabled=false
  }catch(e){if(ticket===version)txt('notice',e.message+' Previous results unchanged.')}
 },180)
}
const duration=m=>Math.floor(Math.round(m)/60)+'h '+Math.round(m)%60+'m';
function render(){
 const r=result,a=r.ai,g=catalog.grids.find(x=>x.id===settings.grid),c=r.carbon;
 txt('factor',g.g_kwh.toFixed(1)+' g CO₂e/kWh · '+g.source);
 $('stats').innerHTML=[[Math.round(r.range)+' km','Full-pack range'],[r.wh.toFixed(0),'Wh/km'],[r.kwh.toFixed(1)+' kWh','Trip demand'],[r.feasible?duration(r.minutes):'No route','Incl. charging']].map(([n,s])=>'<div><strong>'+n+'</strong><span>'+s+'</span></div>').join('');
 txt('dwell',r.feasible?Math.round(r.dwell)+' MIN DWELL':'RESERVE LIMIT');
 const st=$('stops');st.replaceChildren();
 if(!r.feasible)st.textContent='No complete route with these stations. Playback shows a no-stop drive to 10%. Try a larger battery, lower speed or additional chargers. Energy and carbon estimates cover the requested trip.';
 else if(!r.stops.length)st.textContent='Direct trip. No charging stop required.';
 for(const s of r.stops){
  const line=document.createElement('div');line.className='stop';
  for(const value of [s.name+' · '+s.km+' km',s.kw+' kW',Math.round(s.arrival)+'% → '+s.depart+'%',Math.round(s.minutes)+' min']){
   const n=document.createElement(line.childElementCount?'span':'b');n.textContent=value;line.append(n)
  }
  st.append(line)
 }
 txt('advice',a.delta?'Reduce each leg by up to '+a.delta+' km/h to save '+a.saved.toFixed(1)+' kWh.':'Keep these speeds within the tested options.');
 txt('evidence','Forest estimate '+a.estimate.toFixed(1)+' kWh · physics check '+a.kwh.toFixed(1)+' kWh · '+a.extra.toFixed(0)+' extra driving minutes, before charging. Mean absolute error '+a.mae.toFixed(1)+' Wh/km on 400 synthetic test cases.');
 $('apply').disabled=!a.delta;
 txt('year',c.year===null?(c.ev0<c.gas0?'EV starts lower':'No EV crossover'):c.year===0?'EV ahead from start':c.year.toFixed(2)+' years');
 txt('savings',Math.abs(c.savings).toFixed(2)+' t per year '+(c.savings>=0?'lower':'higher')+' EV operating emissions.');
 txt('rates','EV '+c.ev.toFixed(0)+' g CO₂e/km · petrol '+c.gas.toFixed(0)+' g CO₂/km. Manufacturing starts at '+c.ev0.toFixed(1)+' vs '+c.gas0.toFixed(1)+' tonnes.');
 graphs();draw()
}
function graphs(){if(!result)return;chart($('charge'),result.curve,['#76efd0']);chart($('carbon'),result.carbon.series,['#76efd0','#ffba7c'],result.carbon.year)}
function draw(){
 if(!result)return;
 const frames=result.frames,t=position*result.minutes;
 let i=0;while(i<frames.length-1&&frames[i+1].minute<=t)i++;
 const a=frames[i],b=frames[i+1]||a,f=(t-a.minute)/(b.minute-a.minute||1);
 const km=a.km+f*(b.km-a.km),soc=a.soc+f*(b.soc-a.soc),l=result.legs[a.leg];
 const mode=position>=1?(result.feasible?'Arrived':'Reserve'):a.mode;
 drawRoad($('road'),{km,mode:position>=1?'Parked':mode},l,settings,$('paint').value);
 txt('mode',mode.toUpperCase()+' / 0'+(a.leg+1));txt('velocity',(mode==='Drive'?l.speed:0)+' km/h');
 txt('soc',soc.toFixed(1)+'%');$('fill').style.width=soc+'%';
 txt('weather',l.temp+' °C · '+(l.temp<5?'COLD':l.temp>30?'HOT':'MILD'));
 txt('distance',Math.round(km)+' / '+result.km+' km');$('scrub').value=position*1000;
 if(lastLeg!==a.leg){
  lastLeg=a.leg;txt('force','Leg '+(a.leg+1)+' cruise · '+Math.round(l.drag)+' N drag · '+l.hvac.toFixed(1)+' kW auxiliary · Cd '+result.cd.toFixed(3)+' · '+Math.round(result.mass)+' kg');
  $('bars').innerHTML=[['Aerodynamics',l.aero],['Rolling resistance',l.tyres],['Climate & auxiliaries',l.cabin]].map(([n,v])=>'<div class="row">'+n+'<b>'+v.toFixed(1)+' Wh/km</b></div><div class="track"><div style="width:'+100*v/l.wh+'%"></div></div>').join('')
 }
}
function play(v){playing=v;txt('play',v?'Pause':'Play')}
function tick(now){
 if(result&&playing){position=Math.min(1,position+Math.min(80,now-previous)/42000);if(position>=1)play(false);draw()}
 previous=now;requestAnimationFrame(tick)
}
$('play').onclick=()=>{if(position>=1)position=0;play(!playing)};
$('replay').onclick=()=>{position=0;play(true)};
$('scrub').oninput=()=>{play(false);position=val('scrub')/1000;draw()};
$('paint').oninput=draw;
window.onresize=()=>{graphs();draw()};
for(const id in presets)$(id).onclick=()=>preset(id);
for(const id of [...Object.keys(base),...[0,1,2].flatMap(i=>keys.map(k=>k+i))])$(id).oninput=schedule;
$('apply').onclick=()=>{const p=read();for(const l of p.legs)l.speed=Math.max(40,l.speed-result.ai.delta);set(p)};
$('save').onclick=async()=>{try{const r=await request('save',settings);txt('notice','Trip #'+r.id+' saved in local SQLite.')}catch(e){txt('notice',e.message)}};
async function openPanel(){
 txt('msg','');$('saved').replaceChildren();$('panel').showModal();
 try{const rows=await request('history');
 if(!rows.length)txt('saved','No saved trips yet.');
 for(const r of rows){
 const button=document.createElement('button');button.textContent='Reload #'+r.id+' · '+catalog.models.find(m=>m.id===r.settings.model).name+' · '+Math.round(r.wh)+' Wh/km · '+r.created+' UTC';
 button.onclick=()=>{set(r.settings);$('panel').close()};$('saved').append(button)
 }}catch(e){txt('msg',e.message)}
}
$('history').onclick=$('data').onclick=openPanel;$('close').onclick=()=>$('panel').close();
for(const [id,path] of [['addGrid','grid'],['addStation','station']]){
 $(id).onsubmit=async e=>{
  e.preventDefault();const data=Object.fromEntries(new FormData($(id)));
  for(const k in data)if(k!=='name')data[k]=Number(data[k]);
  try{const row=await request(path,data);await refresh();if(path==='grid')$('grid').value=row.id;
   $(id).reset();$('panel').close();schedule()
  }catch(err){txt('msg',err.message)}
 }
}
$('export').onclick=()=>{
 const rows=[['minute','distance_km','soc_percent','leg','mode','speed_kmh','temp_c','drag_N'],...result.frames.map(f=>{
  const l=result.legs[f.leg];return [f.minute.toFixed(3),f.km.toFixed(3),f.soc.toFixed(3),f.leg+1,f.mode,f.mode==='Drive'?l.speed:0,l.temp,f.mode==='Drive'?l.drag.toFixed(2):0]
 })];
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([rows.map(r=>r.join(',')).join('\r\n')],{type:'text/csv'}));a.download='volt-atlas-telemetry.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
};
$('save').disabled=$('export').disabled=$('apply').disabled=true;
play(playing);requestAnimationFrame(tick);
refresh().then(()=>preset('coast')).catch(e=>txt('notice','Start app.py and open its local URL. '+e.message))
