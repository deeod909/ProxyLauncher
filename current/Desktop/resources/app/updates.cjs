'use strict';
const fs=require('node:fs'),p=require('node:path'),{spawn}=require('node:child_process');
const {read,json,put,current,keys}=require('./update-worker.cjs');
const {unpack,compare,version,check,limit}=require('./update-format.cjs');
const repo='deeod909/ProxyLauncher';
function candidate(list,channel,from){
 const prefix='ProxyLauncher-'+from+'-to-';
 const choices=[];
 for(const release of list){
  if(release.draft)continue;
  for(const a of release.assets||[]){
   if(!a.name.startsWith(prefix)||!a.name.endsWith('.zip')||a.size>limit)continue;
   const v=a.name.slice(prefix.length,-4);
   try{
    if(compare(v,from)<=0||version(v)[3]<['alpha','beta','stable'].indexOf(channel))continue;
    const url='https://github.com/'+repo+'/releases/download/'+encodeURIComponent(release.tag_name)+'/'+a.name;
    if(a.browser_download_url!==url)continue;
    choices.push({version:v,url,size:a.size,notes:(release.body||'').slice(0,1800)})
   }catch{}
  }
 }
 return choices.sort((a,b)=>compare(b.version,a.version))[0]||null
}
function manifestCandidate(doc,channel,from){
 check(doc&&typeof doc.version==='string'&&Array.isArray(doc.sources),'Некорректный список выпусков');
 const v=doc.version;
 if(compare(v,from)<=0||version(v)[3]<['alpha','beta','stable'].indexOf(channel))return null;
 if(!doc.sources.includes(from))throw Error('Нет пакета с этой версии в индексе');
 const size=doc.sizes?.[from];
 check(Number.isSafeInteger(size)&&size>0&&size<=limit,'В индексе нет размера пакета');
 return {version:v,url:'https://github.com/'+repo+'/releases/download/v'+v+'/ProxyLauncher-'+from+'-to-'+v+'.zip',size,notes:String(doc.notes||'').slice(0,1800)}
}
function setup({root,active,emit,quit,closeSession,busyUI,proxyPort}){
 const {app,dialog,net}=require('electron');
 const dir=p.join(root,'.pl-update'),file=n=>p.join(dir,n),from=current(root),zip=file('update.zip');
 const prefs=read(file('prefs.json'),{auto:true,download:false,onExit:false,channel:'alpha'});
 let viaProxy=false, transport="", ready=null,offer=null,busy='',message='',progress=0,checked=0,worker=false;
 const state=()=>({from,prefs,transport,ready,offer,busy,progress,message,checked,active:active(),history:read(file('history.json'),[]),previous:read(file('backup/snapshot.json'),{}).to===from?read(file('backup/snapshot.json')).from:null});
 const notify=()=>emit('updates',state());
 function inspect(src,expected){
  const m=unpack(src,from,keys(root));check(!expected||expected===m.version);
  if(src!==zip)put(zip,fs.readFileSync(src));
  ready={version:m.version,notes:m.notes.slice(0,1800),size:fs.statSync(zip).size};message='Подпись проверена. Обновление готово.';offer=null
 }
 async function request(url,timeout,mode='auto'){
  const {session}=require('electron');
  const opts={credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(timeout),headers:{Accept:'*/*','User-Agent':'ProxyLauncher'}};
  async function attempt(proxy){
   const ses=session.fromPartition(proxy?'pl-update-proxy':'pl-update-direct');
   await ses.setProxy(proxy?{mode:'fixed_servers',proxyRules:'http://127.0.0.1:'+await proxyPort()}:{mode:'direct'});
   await ses.closeAllConnections();
   const r=await ses.fetch(url,{...opts,signal:AbortSignal.timeout(timeout)});
   if(!r.ok){const e=Error('GitHub вернул HTTP '+r.status);e.status=r.status;throw e}
   transport=proxy?'через прокси':'напрямую';notify();return r;
  }
  if(mode==='direct')return attempt(false);
  if(mode==='proxy'){const r=await attempt(true);viaProxy=true;return r}
  if(viaProxy)return attempt(true);
  try{return await attempt(false)}catch(e){
   if(e.status&&![403,429,500,502,503,504].includes(e.status))throw e;
   transport='повтор через прокси';notify();
   try{const r=await attempt(true);viaProxy=true;return r}catch(other){throw Error(e.message+'; через прокси: '+other.message)}
  }
 }
 async function download(){
  check(offer,'Сначала проверьте обновления');busy='Скачивание';progress=0;notify();
  const asset=offer,r=await request(asset.url,300000),chunks=[];let size=0;
  for await(const part of r.body){
   size+=part.length;check(size<=limit&&size<=asset.size);chunks.push(part);
   const percent=Math.floor(size*100/asset.size);if(percent!==progress){progress=percent;notify()}
  }
  check(size===asset.size);const f=file('download.tmp');
  try{put(f,Buffer.concat(chunks));inspect(f,asset.version)}finally{fs.rmSync(f,{force:true})}
 }
 async function install(rollback){
  check(!busyUI(),'Закройте диалог подтверждения.');
  if(!rollback){check(ready,'Выберите пакет обновления');inspect(zip,ready.version)}
  else check(state().previous,'Нет резервной копии');
  const work=file('worker'),src=p.join(root,'Desktop'),entry=p.join(work,'resources','app');
  fs.mkdirSync(dir,{recursive:true});fs.rmSync(work,{recursive:true,force:true});
  fs.cpSync(src,work,{recursive:true,filter:f=>p.resolve(f)!==p.join(src,'resources','app')});
  fs.renameSync(p.join(work,'ProxyShell.exe'),p.join(work,'Updater.exe'));
  fs.mkdirSync(entry,{recursive:true});
  for(const f of ['update-format.cjs','update-worker.cjs'])fs.copyFileSync(p.join(__dirname,f),p.join(entry,f));
  json(p.join(entry,'package.json'),{name:'proxylauncher-updater',version:'1.0.0',main:'start.cjs'});
  put(p.join(entry,'start.cjs'),"const {app}=require('electron');app.setPath('userData',require('path').resolve(__dirname,'../../..'));app.whenReady().then(()=>require('./update-worker.cjs').run(app))");
  if(active()&&!await closeSession()){fs.rmSync(work,{recursive:true,force:true});message='Установка отменена';return}
  check(!active()&&!busyUI(),'Сеанс ещё активен.');
  json(file('job.json'),{pid:process.pid,rollback,version:ready?.version});
  prefs.onExit=false;json(file('prefs.json'),prefs);
  const child=spawn(p.join(work,'Updater.exe'),[],{detached:true,stdio:'ignore',cwd:work});
  await new Promise((ok,no)=>{child.once('spawn',ok);child.once('error',no)});
  worker=true;child.unref();quit()
 }
 async function action(op,v){
  if(op==='state'||busy)return state();
  busy='Проверка';message='';notify();
  try{
   if(op==='prefs'){
    if(['auto','download','onExit'].includes(v.key)&&typeof v.value==='boolean')prefs[v.key]=v.value;
    if(v.key==='channel'&&['alpha','beta','stable'].includes(v.value)){prefs.channel=v.value;offer=null}
    json(file('prefs.json'),prefs)
   }else if(op==='check'){
    viaProxy=false;
    offer=null;
    const raw='https://raw.githubusercontent.com/'+repo+'/main/release.json';
    const api='https://api.github.com/repos/'+repo+'/releases?per_page=50';
    let last,ok=false;
    for(const mode of ['direct','proxy']){
     for(const url of [raw,api]){
      try{
       const r=await request(url,12000,mode),doc=await r.json();
       offer=url===raw?manifestCandidate(doc,prefs.channel,from):candidate(doc,prefs.channel,from);
       ok=true;break
      }catch(e){last=e}
     }
     if(ok)break
    }
    if(!ok)throw last;checked=Date.now();
    if(!offer)message='Подходящих обновлений нет';
    else if(prefs.download&&!ready)await download()
   }else if(op==='download')await download();
   else if(op==='local'){
    const d=await dialog.showOpenDialog({title:'Выберите подписанный пакет ProxyLauncher',properties:['openFile'],filters:[{name:'ZIP',extensions:['zip']}]});
    if(!d.canceled)inspect(d.filePaths[0])
   }else if(op==='discard'){fs.rmSync(zip,{force:true});ready=null}
   else if(op==='install'||op==='rollback'){busy='Подготовка установки';notify();await install(op==='rollback')}
  }catch(e){message=e.message||'Ошибка обновления'}
  finally{busy='';if(!worker)notify()}
  return state()
 }
 function start(){
  const health=process.argv.find(a=>/^--pl-health=[a-f0-9-]{36}$/.test(a));
  if(health){
   put(file(health.slice(12)+'.ready'),from);
   setTimeout(()=>{try{fs.rmSync(file('worker'),{recursive:true,force:true})}catch{}},12000)
  }
  else if(fs.existsSync(zip))try{inspect(zip)}catch(e){message=e.message}
  if(!health&&fs.existsSync(file('pending.json')))message='Не завершено обновление. Проверьте резервную копию .pl-update/transaction/old.';
  if(fs.existsSync(file('error.json'))){message=read(file('error.json')).message;fs.rmSync(file('error.json'));emit('toast','Ошибка обновления. Откройте раздел обновлений.')}
  notify();
  const auto=()=>{if(prefs.auto&&!ready&&!busy&&!message?.startsWith('Ошибка установки'))action('check')};
  if(!message)setTimeout(auto,12000);setInterval(auto,6*3600000)
 }
 return {start,action,onExitRequested:()=>!!(ready&&prefs.onExit),installing:()=>worker||busy==='Подготовка установки',onExit:()=>{
  if(worker)return false;
  if(busy==='Подготовка установки')return true;
  if(!busy&&!active()&&!busyUI()&&ready&&prefs.onExit){action('install').then(()=>{if(!worker)emit('toast',message)});return true}
  return false
 }}
}
module.exports={setup,candidate,manifestCandidate}
