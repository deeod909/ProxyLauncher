'use strict';
const fs=require('node:fs'),p=require('node:path'),{spawn}=require('node:child_process');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function destination(root,version){
 if(!/^Proxy[ _-]?Launcher(?:[ _-]+v?\d+(?:\.\d+){0,3})?(?:[ _-]*(?:alpha|beta|stable)[ ._-]*\d+(?:\.\d+)*)?(?:[ _-]+win-x64)?(?: \(\d+\))?$/i.test(p.basename(root)))return;
 if(!/^\d+\.\d+\.\d+(?:-(?:alpha|beta)\.\d+\.\d+)?$/.test(version))return;
 const target=p.join(p.dirname(root),'ProxyLauncher-'+version);
 if(root.toLowerCase()!==target.toLowerCase())return target
}
function canonical(value){
 if(!value)return '';
 try{return fs.realpathSync.native(value)}catch{return value}
}
function links(shell,desk,root){
 const rows=[];
 for(const name of fs.readdirSync(desk)){
  if(!/\.lnk$/i.test(name))continue;
  try{
   const file=p.join(desk,name),link=shell.readShortcutLink(file);
   const rel=p.relative(root,canonical(link.target));
   if(!['proxylauncher.exe',p.join('desktop','proxyshell.exe')].includes(rel.toLowerCase()))continue;
   rows.push({file,link:{...link,cwd:canonical(link.cwd),icon:canonical(link.icon)},rel})
  }catch{}
 }
 return rows
}
function move(shell,desk,root,to){
 if(fs.existsSync(to))throw Error('Папка новой версии уже существует.');
 root=canonical(root);to=p.join(canonical(p.dirname(to)),p.basename(to));
 const rows=links(shell,desk,root);
 const remap=value=>value&&value.toLowerCase().startsWith(root.toLowerCase()+p.sep)?to+value.slice(root.length):value;
 fs.renameSync(root,to);
 let failed=0;
 for(const {file,link,rel} of rows)try{
  const opts={target:p.join(to,rel),args:link.args||'',cwd:link.cwd.toLowerCase()===root.toLowerCase()?to:remap(link.cwd)||to};
  if(link.icon)Object.assign(opts,{icon:remap(link.icon),iconIndex:link.iconIndex||0});
  if(!shell.writeShortcutLink(file,'update',opts)||canonical(shell.readShortcutLink(file).target).toLowerCase()!==canonical(opts.target).toLowerCase())failed++
 }catch{failed++}
 return failed
}
async function run(){
 const {app,shell,dialog}=require('electron');
 const tmp=p.resolve(__dirname,'../..');
 app.setPath('userData',p.join(tmp,'data'));
 await app.whenReady();
 const {root,version,desk,pid}=JSON.parse(fs.readFileSync(p.join(tmp,'job.json')));
 const to=destination(root,version);
 let cwd=root,msg='';
 try{
  let gone=false;
  for(let i=0;i<150;i++){
   try{process.kill(pid,0)}catch(e){if(e.code==='ESRCH'){gone=true;break}}
   await wait(100)
  }
  if(!gone)return app.exit();
  if(!to||require(p.join(root,'Desktop/resources/app/package.json')).version!==version)throw Error('Версия папки изменилась.');
  for(let i=0;i<30;i++)try{
   const missed=move(shell,desk,root,to);cwd=to;
   if(missed)msg='Не удалось обновить ярлыки рабочего стола: '+missed;
   break
  }catch(e){
   if(!['EPERM','EACCES','EBUSY'].includes(e.code)||i===29)throw e;
   await wait(250)
  }
 }catch(e){msg='Обновление установлено, имя папки сохранено. '+e.message}
 if(msg)dialog.showErrorBox('Proxy Launcher',msg);
 const c=spawn(p.join(cwd,'Desktop','ProxyShell.exe'),['--pl-clean='+p.basename(tmp)],{cwd,detached:true,stdio:'ignore'});
 c.once('error',e=>{dialog.showErrorBox('Proxy Launcher',e.message);app.exit(1)});
 c.once('spawn',()=>{c.unref();app.exit()})
}
async function prepare(app,root,version){
 const cleanup=process.argv.find(x=>/^--pl-clean=pl-move-[a-zA-Z0-9]{6}$/.test(x));
 if(cleanup){
  const dir=p.join(app.getPath('temp'),cleanup.slice('--pl-clean='.length));
  try{
   const job=JSON.parse(fs.readFileSync(p.join(dir,'job.json'),'utf8'));
   if(job.version===version&&(job.root===root||destination(job.root,version)===root)&&!fs.lstatSync(dir).isSymbolicLink())
    setTimeout(()=>fs.promises.rm(dir,{recursive:true,force:true,maxRetries:4}).catch(()=>{}),5000)
  }catch{}
 }
 const to=destination(root,version);
 if(!to||!process.argv.some(x=>/^--pl-health=[a-f0-9-]{36}$/.test(x)))return false;
 const pending=p.join(root,'.pl-update','pending.json');
 const history=p.join(root,'.pl-update','history.json');
 for(let i=0;i<80&&fs.existsSync(pending);i++)await wait(100);
 if(fs.existsSync(pending))return false;
 for(let i=0;i<60;i++){
  try{if(JSON.parse(fs.readFileSync(history,'utf8'))[0]?.to===version)break}catch{}
  if(i===59)return false;
  await wait(100)
 }
 const dir=fs.mkdtempSync(p.join(app.getPath('temp'),'pl-move-'));
 try{
  const src=p.join(root,'Desktop'),entry=p.join(dir,'resources','app');
  await fs.promises.cp(src,dir,{recursive:true,filter:f=>f!==p.join(src,'resources','app')});
  fs.mkdirSync(entry,{recursive:true});fs.mkdirSync(p.join(dir,'data'));
  fs.copyFileSync(__filename,p.join(entry,'relocate.cjs'));
  fs.writeFileSync(p.join(entry,'package.json'),JSON.stringify({name:'pl-move',version:'1.0.0',main:'start.cjs'}));
  fs.writeFileSync(p.join(entry,'start.cjs'),"require('./relocate.cjs').run()");
  fs.writeFileSync(p.join(dir,'job.json'),JSON.stringify({root,version,desk:app.getPath('desktop'),pid:process.pid}));
  const child=spawn(p.join(dir,'ProxyShell.exe'),[],{cwd:dir,detached:true,stdio:'ignore'});
  await new Promise((ok,no)=>{child.once('spawn',ok);child.once('error',no)});
  child.unref();return true
 }catch(e){await fs.promises.rm(dir,{recursive:true,force:true}).catch(()=>{});throw e}
}
module.exports={destination,move,prepare,run}
