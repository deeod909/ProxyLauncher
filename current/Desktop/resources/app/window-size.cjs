'use strict';
const fs=require('node:fs'),path=require('node:path');
function windowSize(root,area){
 const file=path.join(root,'window-size.json');
 let state={};
 try{state=JSON.parse(fs.readFileSync(file,'utf8'))||{}}catch{}
 const limit=(n,def,min,max)=>Math.min(max,Math.max(min,Number.isSafeInteger(n)&&n>0?n:def));
 const bounds={width:limit(state.width,956,660,area.width),height:limit(state.height,700,510,area.height),
  minWidth:Math.min(area.width,660),minHeight:Math.min(area.height,510)};
 let maximized=state.maximized===true,timer,win,shown=false,last='';
 function save(){
  clearTimeout(timer);
  if(!shown||!win||win.isDestroyed())return;
  const {width,height}=win.getNormalBounds();
  if(width<bounds.minWidth||height<bounds.minHeight)return;
  const value=JSON.stringify({width,height,maximized});
  if(value===last)return;
  try{fs.writeFileSync(file+'.tmp',value);fs.renameSync(file+'.tmp',file);last=value}catch{}
 }
 function attach(w){
  win=w;
  win.on('resize',()=>{clearTimeout(timer);timer=setTimeout(save,250)});
  win.on('maximize',()=>{maximized=true;save()});
  win.on('unmaximize',()=>{maximized=false;save()});
  win.on('close',save);win.on('hide',save)
 }
 function show(){
  if(!shown&&maximized)win.maximize();
  shown=true;
  if(win.isMinimized())win.restore();
  win.show();win.focus()
 }
 return {bounds,attach,show,save}
}
module.exports={windowSize}
