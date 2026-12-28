// Parametric ribbons, rendered locally. No network or video assets.
(()=>{
 const canvas=document.getElementById('wave'),ctx=canvas.getContext('2d');
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const tones={
  blue:[[48,54,227],[40,109,255],[78,179,255],[201,237,255]],
  red:[[169,22,95],[244,48,84],[255,93,79],[255,205,196]],
  mint:[[42,89,255],[35,206,242],[81,255,194],[187,255,222]],
  violet:[[54,94,255],[181,114,246],[225,152,255],[239,208,255]],
  orange:[[214,49,121],[255,97,72],[255,168,75],[255,243,173]]
 };
 const pi=Math.PI,sin=Math.sin,cos=Math.cos,exp=Math.exp,pow=Math.pow;
 let last=-1000,t=0,w,h,frame=0,active=false;
 const color=(rgb,alpha)=>'rgba('+rgb.join(',')+','+Math.max(0,Math.min(1,alpha))+')';
 const stars=[];let seed=211;
 const rand=()=>((seed=seed*16807%2147483647)/2147483647);
 for(let i=0;i<220;i++)stars.push([rand(),rand(),rand(),rand()*pi*2]);
 function draw(time){
  const palette=tones[document.documentElement.dataset.tone]||tones.mint;
  const [blue,cyan,mint,ice]=palette;
  const x0=w*.33,wide=w-x0;
  ctx.clearRect(0,0,w,h);ctx.save();ctx.translate(x0,0);ctx.scale(wide/680,h/260);
  ctx.globalCompositeOperation='lighter';
  function glow(x,y,rx,ry,c,op){
   ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);
   const grad=ctx.createRadialGradient(0,0,0,0,0,1);
   grad.addColorStop(0,color(c,op));grad.addColorStop(.45,color(c,op*.46));grad.addColorStop(1,color(c,0));
   ctx.fillStyle=grad;ctx.fillRect(-1,-1,2,2);ctx.restore();
  }
  glow(407,138,210,122,mint,.1);glow(530,153,220,106,blue,.11);
  for(const [x,y,a,p] of stars){
   let X=680*x,Y=47+198*y+sin(time*.55+p)*6;
   const light=(.42+.4*sin(time*.8+p))*Math.min(x*1.6,1)*a;
   if(a>.89)glow(X,Y,4,4,cyan,light*.24);
   ctx.fillStyle=color(a<.6?mint:ice,light);ctx.fillRect(X,Y,a*1.52+.22,a*1.52+.22);
  }
  // The surface folds along its length. Curves converge into a bright edge.
  const row=(x,v,k)=>{
   let s=x/680,phase=time*.57;
   let A=sin(s*7+phase)*9,B=cos(s*5-phase)*7;
   let x1=s-.52+.075*v+.023*sin(phase);
   const peak=exp(-x1*x1*28);
   const trough=exp(-pow(s-.745+.077*v-.025*cos(phase),2)*38);
   const sweep=exp(-pow(s-1.09+.145*v+.03*sin(phase),2)*19);
   if(k===0)return 185+B-83*exp(-pow(s-.62+.21*v+.02*sin(phase),2)*17)+v*52-114*sweep;
   if(k===1)return 196+A-117*peak+13*trough-150*sweep+v*(36+14*sin(s*13+phase));
   return 183+B-29*exp(-pow(s-.345+.1*v,2)*45)-68*exp(-pow(s-.81-.12*v+.045*sin(phase*.8),2)*35)+v*(44*cos(s*5-.4)+21);
  };
  function surface(k,n,tint,top){
   const fade=ctx.createLinearGradient(0,0,680,0);
   fade.addColorStop(0,color(tint,0));fade.addColorStop(.11,color(tint,.035));
   fade.addColorStop(.29,color(tint,.53));fade.addColorStop(.51,color(top,1));
   fade.addColorStop(.73,color(tint,.74));fade.addColorStop(.98,color(top,.93));fade.addColorStop(1,color(top,1));
   ctx.strokeStyle=fade;
   for(let i=0;i<=n;i++){
    const u=i/n,v=.5-.5*cos(u*pi);
    ctx.beginPath();
    for(let x=0;x<=684;x+=4){
     const y=row(x,v,k);
     if(!x)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
    ctx.lineWidth=i===0?1.25:k===1?.79:.69;
    ctx.globalAlpha=(i===0?.85:i===n?.55:.09+.19*pow(1-u,3)+.09*(.5+.5*sin(u*22+time)))*(k===0?.54:k===1?1:.72);
    ctx.stroke();
   }
   ctx.globalAlpha=1;
  }
  surface(0,49,blue,cyan);surface(2,54,cyan,mint);
  for(let x=160;x<700;x+=15){
   glow(x,row(x,.02,1),44,23,mint,.043*Math.min(1,(x-160)/140));
  }
  surface(1,67,mint,ice);
  for(let i=0;i<17;i++){
   let x=(time*(15+8*(i%3))+i*117)%666+18;
   let y=row(x,.5-.5*cos(pi*((i*17)%65)/65),1);
   let a=Math.min(1,Math.max(0,(x-120)/170))*(.48+.38*sin(time*1.5+i*7));
   glow(x,y,8,7,mint,.45*a);glow(x,y,2,2,ice,a);
  }
  ctx.restore();
 }
 function resize(){
  const s=Math.min(devicePixelRatio,2);
  w=canvas.clientWidth;h=canvas.clientHeight;
  canvas.width=Math.round(w*s);canvas.height=Math.round(h*s);ctx.setTransform(s,0,0,s,0,0);draw(t);
 }
 function loop(now){
  if(document.hidden||document.documentElement.classList.contains('still')||reduce.matches){frame=0;return;}
  if(now-last>=(active?32:48)){t+=Math.min(.08,(now-last)/1000)*(active?1.26:.62);last=now;draw(t);}
  frame=requestAnimationFrame(loop);
 }
 function start(){draw(t);if(!frame)frame=requestAnimationFrame(loop);}
 window.updateWave=live=>{active=live;start();};
 new ResizeObserver(resize).observe(canvas);document.addEventListener('visibilitychange',start);reduce.addEventListener('change',start);resize();start();
})();
