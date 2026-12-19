// Canvas side elevation. All motion is derived from the interpolated trip position.
function surface(canvas){
 const r=canvas.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2);
 if(canvas.width!==Math.round(r.width*d)||canvas.height!==Math.round(r.height*d)){
  canvas.width=Math.round(r.width*d);canvas.height=Math.round(r.height*d)
 }
 const c=canvas.getContext('2d');c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,r.width,r.height);
 return [c,r.width,r.height]
}
function drawRoad(canvas,f,l,p,paint){
 const [c,w,h]=surface(canvas),snow=l.temp<5,hot=l.temp>30,motion=f.km*160;
 function gradient(y,z,...colors){let g=c.createLinearGradient(0,y,0,z);colors.forEach((a,i)=>g.addColorStop(i/(colors.length-1),a));return g}
 function rect(x,y,a,b,color){c.fillStyle=color;c.fillRect(x,y,a,b)}
 function circle(x,y,r,color){c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()}
 function path(d,color,stroke,width=1){let a=new Path2D(d);if(color){c.fillStyle=color;c.fill(a)}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke(a)}}
 rect(0,0,w,h,gradient(0,.76*h,'#0b2031',snow?'#7e9fae':hot?'#a1786d':'#396e7c',snow?'#d2e9ff':hot?'#ffbd86':'#abdcd7'));
 circle(.72*w,.32*h,h*.095,hot?'#ffe2a6':'#ebfff8aa');
 for(let k=0;k<3;k++){
  c.beginPath();c.moveTo(0,h);
  for(let x=0;x<w+6;x+=4){
   const a=(x+motion*(.018+.032*k))/h;
   c.lineTo(x,h*(.48+.092*k+.055*Math.cos(6*a+k)+.05*Math.sin(3*a+2*k)+.022*Math.cos(17*a)))
  }
  c.lineTo(w,h);c.fillStyle=(snow?['#a4bfce','#64889d','#365565']:hot?['#b57e66','#855958','#543f44']:['#56868b','#2e616c','#16434f'])[k];c.fill()
 }
 for(let i=0;i<w/47+2;i++){
  const x=i*47-motion*.36%47,y=h*.75;
  rect(x,y-12,3,13,'#83a3a9')
 }
 rect(0,h*.75-11,w,3,'#779797');rect(0,h*.75,w,h*.25,gradient(.75*h,h,'#263742','#101a25'));
 rect(0,h*.77,w,2,'#81959d');
 for(let i=0;i<w/160+2;i++)rect(i*160-motion%160,h*.948,88,3,'#b6c4c6');
 const scale=Math.min(w/690,h/332),van=p.model===3,suv=p.model===2,roof=van?18:suv?37:51;
 c.save();c.translate(w*.5-220*scale,h*.89-189*scale);c.scale(scale,scale);
 if(f.mode==='Drive'){
  for(let n=0;n<9;n++){
   c.setLineDash([35+Math.min(l.drag/15,42),54]);c.lineDashOffset=motion*.8;
   let y=42+n*14;
   path('M 740 '+y+' C 400 '+y+' 370 '+(roof-35+n*3)+' 245 '+(roof-35+n*3)+' S 15 '+(y-30)+' -300 '+(y-18),null,'rgba(205,255,252,'+Math.min(.52,l.drag/1100)+')',1.6)
  }
  c.setLineDash([])
 }
 c.save();c.translate(220,187);c.scale(1,.06);circle(0,0,215,'#07121ad9');c.restore();
 const body=van?'M 16 144 L 20 35 Q 20 18 40 18 L 262 18 Q 288 18 300 38 L 356 94 L 401 105 Q 424 111 425 144 L 418 165 L 22 165 Z':
 'M 12 141 L 20 101 Q 24 94 55 89 L 126 '+(roof+9)+' Q 145 '+roof+' 194 '+roof+' L 226 '+roof+' Q 260 '+roof+' 278 '+(roof+13)+' L 345 96 Q 416 101 425 120 L 432 148 L 417 165 L 26 165 Z';
 path(body,gradient(roof,169,'#f2fffe',paint,paint,'#1a3440'),'#d9ffff88',1.3);
 path(van?'M 236 29 L 266 29 Q 278 29 287 41 L 338 94 L 236 94 Z':
 'M 68 94 L 136 '+(roof+14)+' Q 160 '+(roof+6)+' 202 '+(roof+6)+' L 228 '+(roof+6)+' Q 260 '+(roof+6)+' 277 '+(roof+21)+' L 325 96 Z',gradient(roof,98,'#4c7484','#0b1b26','#152f40'),'#081925',3);
 path('M 207 '+(roof+5)+' L 200 96 L 198 154 M 314 98 L 309 148 M 124 100 L 132 150',null,'#122a387d',1.3);
 if(!van)path('M 206 '+(roof+5)+' L 199 96',null,'#0a1924',8);
 if(p.rack){rect(107,roof-14,162,6,'#091924');rect(140,roof-9,8,12,'#131d25');rect(240,roof-9,8,12,'#131d25')}
 path('M 23 110 Q 201 117 392 105 L 140 132 Z','#ffffff42');
 path('M 141 156 L 306 148 L 314 166 L 127 166 Z','#132c37');
 rect(151,108,19,3,'#24404a');rect(230,108,19,3,'#24404a');
 path('M 380 110 L 420 116 L 425 124 L 392 120 Z','#ecffff');rect(19,106,26,7,'#ff5348');
 for(const x of [87,352]){
  c.save();c.translate(x,151);circle(0,0,41,'#13222d');circle(0,0,38,'#080c14');
  const r=23+(p.wheel-17);circle(0,0,r+2,'#94aab1');circle(0,0,r,'#172833');c.rotate(motion/38);
  for(let i=0;i<8;i++){c.rotate(Math.PI/4);path('M -3 0 L 3 '+(-r)+' L 10 '+(-r+4)+' L 4 0 Z','#adc4ca')}
  circle(0,0,7,'#253d47');circle(0,0,3,paint);c.restore()
 }
 if(['Charging','Plug in'].includes(f.mode)){
  rect(-38,65,32,124,'#142b38');rect(-34,70,24,39,'#70f2ce');
  path('M -15 109 Q -13 175 37 126',null,'#76efd0',5)
 }
 c.restore()
}
function chart(canvas,series,colors,mark){
 const [c,w,h]=surface(canvas),end=series.at(-1)[0],max=Math.ceil(Math.max(...series.flatMap(r=>r.slice(1)))/5)*5;
 const X=v=>36+v/end*(w-54),Y=v=>h-27-v/max*(h-47);
 c.font='12px system-ui';c.fillStyle='#9db6c0';
 for(let j=0;j<=4;j++){
  const v=j*max/4;c.fillText(v.toFixed(0),1,Y(v)+4);c.fillStyle='#293f4c';c.fillRect(36,Y(v),w-54,1);c.fillStyle='#9db6c0'
 }
 for(let i=0;i<=5;i++)c.fillText(end*i/5,X(end*i/5)-6,h-5);
 colors.forEach((color,i)=>{c.beginPath();series.forEach((r,j)=>j?c.lineTo(X(r[0]),Y(r[i+1])):c.moveTo(X(r[0]),Y(r[i+1])));c.strokeStyle=color;c.lineWidth=3;c.stroke()});
 if(mark!=null&&mark<=end){c.setLineDash([4,4]);c.strokeStyle='#fff';c.lineWidth=1;c.beginPath();c.moveTo(X(mark),14);c.lineTo(X(mark),h-27);c.stroke();c.setLineDash([])}
}
