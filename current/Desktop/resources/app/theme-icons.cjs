'use strict';
const fs=require('node:fs'),path=require('node:path');
const {linkMatches}=require('./shortcut-launch.cjs');
const {shortcutIcon}=require('./shortcut-icon.cjs');
const themes=new Set(['mint','violet','orange','blue','red']);
const clean=p=>String(p||'').trim().replace(/^"(.+)"$/,'$1');
function same(a,b){
 a=clean(a);b=clean(b);
 if(a.toLowerCase()===b.toLowerCase())return true;
 // Shell links may store the expanded path while the process uses an 8.3 alias.
 if(!/^[a-z]:/i.test(a)||!/^[a-z]:/i.test(b)||!(a.includes('~')||b.includes('~')))return false;
 try{return fs.realpathSync.native(a).toLowerCase()===fs.realpathSync.native(b).toLowerCase()}catch{return false}
}
let notify;
function changed(file){
 if(process.platform!=='win32')return;
 // Tell Explorer about just this .lnk, without clearing the system icon cache.
 notify??=require('./native-local.cjs').load('shell32.dll').func('void SHChangeNotify(int32,uint32,str16,void*)');
 notify(0x2000,0x2005,file,null)
}
class ThemeIcons{
 constructor(electron,exe,items,log){
  Object.assign(this,{electron,exe,items,log,tone:'mint',revision:0});
 }
 asset(ext){return path.join(__dirname,'themes',this.tone+'.'+ext)}
 async iconFor(t){
  if(!t)return this.asset('ico');
  for(;;){
   const version=this.revision;
   const icon=await shortcutIcon(this.electron,t.web?.browser||t.path,this.asset('png'),t.webIcon);
   if(version===this.revision)return icon;
  }
 }
 change(tone,win,tray){
  if(!themes.has(tone)||this.revision&&tone===this.tone)return;
  this.tone=tone;
  const version=++this.revision;
  win.setIcon(this.asset('ico'));tray.setImage(this.asset('ico'));
  clearTimeout(this.timer);
  this.timer=setTimeout(()=>this.refresh(version).catch(e=>this.log(e.message)),150);
 }
 async refresh(version){
  const {shell,app}=this.electron,desk=app.getPath('desktop');
  const cache=path.join(app.getPath('userData'),'ShortcutIcons');
  const targets=new Map();
  let files=(await fs.promises.readdir(desk)).filter(n=>/\.lnk$/i.test(n)).map(n=>path.join(desk,n));
  for(let pass=0;pass<3&&files.length;pass++){
   if(pass)await new Promise(resolve=>setTimeout(resolve,pass*350));
   const retry=[];
   for(const file of files){
    if(version!==this.revision)return;
    try{
     const link=shell.readShortcutLink(file);
     if(!same(link.target,this.exe))continue;
     const args=String(link.args||'').trim().replace(/^"(pl-launch-[^"]+)"$/,'$1');
     const t=args?this.items().find(x=>linkMatches(args,x)):null;
     if(args&&!t)continue;
     const old=clean(link.icon);
     // Include older application links with an executable or a legacy cache name.
     if(old&&!same(old,this.exe)&&!same(old,path.join(__dirname,'icon.ico'))&&
        !same(path.dirname(old),path.join(__dirname,'themes'))&&
        !(t&&(same(old,t.path)||same(path.dirname(old),cache)&&/\.ico$/i.test(old))))continue;
     if(!targets.has(t))targets.set(t,await this.iconFor(t));
     if(version!==this.revision)return;
     const icon=targets.get(t);
     if(!same(icon,old)||link.iconIndex){
      const cur=shell.readShortcutLink(file);
      if(!same(cur.target,this.exe)||cur.args!==link.args||cur.icon!==link.icon)continue;
      if(!shell.writeShortcutLink(file,'update',{target:cur.target,args:cur.args||'',icon,iconIndex:0}))throw Error('Не удалось записать значок');
      const saved=shell.readShortcutLink(file);
      if(!same(saved.icon,icon)||saved.iconIndex)throw Error('Windows не применила значок');
     }
     changed(file)
    }catch(e){
     if(pass<2)retry.push(file);
     else this.log('Значок '+path.basename(file)+': '+e.message)
    }
   }
   files=retry
  }
 }
}
module.exports={ThemeIcons};
