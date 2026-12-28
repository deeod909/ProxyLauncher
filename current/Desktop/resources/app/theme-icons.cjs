'use strict';
const fs=require('node:fs'),path=require('node:path');
const {linkMatches}=require('./shortcut-launch.cjs');
const {shortcutIcon}=require('./shortcut-icon.cjs');
const themes=new Set(['mint','violet','orange','blue','red']);
const same=(a,b)=>typeof a==='string'&&a.toLowerCase()===b.toLowerCase();
class ThemeIcons{
 constructor(electron,exe,items,log){
  Object.assign(this,{electron,exe,items,log,tone:'mint',revision:0});
 }
 asset(ext){return path.join(__dirname,'themes',this.tone+'.'+ext)}
 async iconFor(t){
  if(!t)return this.asset('ico');
  for(;;){
   const version=this.revision;
   const icon=await shortcutIcon(this.electron,t.path,this.asset('png'));
   if(version===this.revision)return icon;
  }
 }
 change(tone,win,tray){
  if(!themes.has(tone)||this.revision&&tone===this.tone)return;
  this.tone=tone;
  const version=++this.revision;
  win.setIcon(this.asset('ico'));tray.setImage(this.asset('ico'));
  clearTimeout(this.timer);
  this.timer=setTimeout(()=>this.refresh(version).catch(e=>this.log(e.message)),250);
 }
 async refresh(version){
  const {shell,app}=this.electron,desk=app.getPath('desktop');
  const cache=path.join(app.getPath('userData'),'ShortcutIcons');
  const targets=new Map();
  for(const entry of await fs.promises.readdir(desk,{withFileTypes:true})){
   if(version!==this.revision)return;
   if(!entry.isFile()||!entry.name.toLowerCase().endsWith('.lnk'))continue;
   const file=path.join(desk,entry.name);
   let link;try{link=shell.readShortcutLink(file)}catch{continue}
   if(!same(link.target,this.exe))continue;
   const t=link.args?this.items().find(x=>linkMatches(link.args,x)):null;
   if(link.args&&!t)continue;
   const old=link.icon||'';
   if(t){
    if(!same(path.dirname(old),cache)||!/^([a-f0-9]{32})\.ico$/i.test(path.basename(old)))continue;
   }else if(old&&!same(old,this.exe)&&!same(old,path.join(__dirname,'icon.ico'))&&!same(path.dirname(old),path.join(__dirname,'themes')))continue;
   try{
    if(!targets.has(t))targets.set(t,await this.iconFor(t));
    const icon=targets.get(t);
    if(version!==this.revision)return;
    if(same(icon,old))continue;
    const cur=shell.readShortcutLink(file);
    if(!same(cur.target,this.exe)||cur.args!==link.args||cur.icon!==link.icon)continue;
    if(!shell.writeShortcutLink(file,'update',{icon,iconIndex:0}))throw Error('Ошибка обновления ярлыка');
   }catch(e){this.log('Значок: '+e.message)}
  }
 }
}
module.exports={ThemeIcons};
