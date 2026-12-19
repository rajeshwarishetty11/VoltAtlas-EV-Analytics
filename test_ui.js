// Optional Node 18+ integration test. Runs the actual client against Python.
// DOM and canvas are stand-ins. This does not check rendered pixels.
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const nodes={},noop=()=>{},ctx=new Proxy({createLinearGradient:()=>({addColorStop:noop})},{get:(t,k)=>t[k]||noop});
function register(html){
 for(const [,id] of html.matchAll(/id="([^"]+)"/g)) nodes[id]=element()
}
function element(){return {value:'',style:{},validity:{valid:true},children:[],getContext:()=>ctx,getBoundingClientRect:()=>({width:650,height:345}),insertAdjacentHTML:(_,html)=>register(html),replaceChildren(...a){this.children=a;this.value=a[0]?.value||''},append(n){this.children.push(n)},showModal:noop,close:noop}}
register(fs.readFileSync('web/index.html','utf8'));
const box=vm.createContext({document:{getElementById:id=>nodes[id],createElement:element,querySelectorAll:()=>[]},window:{},requestAnimationFrame:noop,matchMedia:()=>({matches:false}),Option:class{constructor(label,value){this.value=value}},Path2D:class{},devicePixelRatio:1,setTimeout,clearTimeout,fetch:(url,o)=>fetch(process.argv[2]+url,o)});
const run=s=>vm.runInContext(s,box);
for(const f of ['road','app'])run(fs.readFileSync('web/'+f+'.js','utf8'));
async function ready(){
 for(let i=0;i<150&&nodes.save.disabled;i++)await new Promise(r=>setTimeout(r,60));
 assert.equal(nodes.save.disabled,false,nodes.notice.textContent)
}
(async()=>{
 await ready();assert.equal(nodes.year.textContent,'2.19 years');
 for(const id of ['winter','freight','coast']){
  nodes[id].onclick();await ready();
  for(let k=0;k<=1000;k+=5){nodes.scrub.value=k;nodes.scrub.oninput()}
  assert.match(nodes.mode.textContent,/ARRIVED/);
  console.log(id,nodes.distance.textContent,nodes.soc.textContent)
 }
 const before=run('result.kwh');nodes.apply.onclick();await ready();assert.ok(run('result.kwh')<before);
 nodes.rack.checked=true;nodes.rack.oninput();await ready();assert.ok(run('settings.rack'));
 console.log('Preset, timeline, coach and accessory checks passed')
})().catch(e=>{console.error(e);process.exitCode=1})
