'use strict';
const {app,BrowserWindow,dialog,ipcMain,session,Menu,Tray,shell,screen}=require('electron');
const path=require('node:path'),fs=require('node:fs/promises'),io=require('node:fs'),{spawn}=require('node:child_process');
const releaseLabel=require('./package.json').version.replace('4.0.0-beta.','4.0 Beta ');
const root=path.resolve(__dirname,'../../..'),exe=path.join(root,'ProxyLauncher.exe'),icon=path.join(__dirname,'icon.ico');
const {Network,allNodes}=require('./network.cjs'),{Engine}=require('./engine.cjs');
app.setPath('userData',path.join(app.getPath('appData'),'ProxyLauncher-Alpha6'));
app.setAppUserModelId('ProxyLauncher.Alpha6.Windows');
const network=new Network(root,{altFetch:(url,opts)=>require('electron').net.fetch(url,{...opts,credentials:'omit',cache:'no-store'})}),engine=new Engine(network,null,render);
const lists=network.lists=new (require('./routing.cjs').Lists)(network,render);
network.pendingRoutes=()=>network.running&&engine.signature!==require('./engine.cjs').signature(network.st);
async function scheduledLists(){try{await lists.update();if(!active()&&network.pendingRoutes())reconcile()}catch(e){engine.log(e.message)}}
let win32;
try{engine.win=win32=require('./win.cjs')}catch(e){engine.log(e.stack);dialog.showErrorBox('Proxy Launcher '+releaseLabel,'Ошибка загрузки модуля Windows. '+e.message);app.exit(1);throw e}
let win,tray,quitting=false,confirming=false,allowed=new Set(),procs=new Set(),next=2,pending=[],items=[],loaded=false;
const {AppNames,original,createShortcut}=require('./app-names.cjs');
const {parse:parseLaunch,linkMatches}=require('./shortcut-launch.cjs');
const groups=new (require('./app-groups.cjs').Groups)(root);
let appNames,processWindows=new Map();
const portableBrowser=path.resolve(root,'../ungoogled-chromium-portable/App/chrome.exe');
const tsv=path.join(root,'apps.tsv'),modes=['chromium','env','universal'];
const pathsOK=p=>typeof p==='string'&&/^[a-z]:\\[^\x00-\x1f"]+\.(exe|lnk)$/i.test(p)&&p.length<=511;
const same=(a,b)=>a?.toLowerCase()===b?.toLowerCase();
const active=()=>items.some(t=>t.state);
engine.hasClients=active;
engine.onPing=publishServer;
let powerBusy=false,manualOff=false;
async function power(on){
 if(powerBusy||quitting||confirming||updates.installing()||typeof on!=='boolean'||on===network.running)return;
 powerBusy=true;render();
 try{
  if(!on){
   manualOff=true;engine.paused=true;engine.awaitWifi=false;
   network.lastError='';engine.stop();return
  }
  if(promptWifi(await engine.inspectWifi())||quitting)return;
  if(!allNodes(network.st).length){emit('toast','Добавьте сервер или подписку');return}
  await applyServers(true)
 }finally{powerBusy=false;render()}
}
async function applyServers(force=false){
 if(manualOff&&!force)return network.public();
 manualOff=false;
 engine.paused=false;
 await engine.ensure(force||!!network.selectionFailed);
 render();
 return network.public()
}
function emit(...args){if(loaded&&!win.isDestroyed())win.webContents.send('update',...args)}
let geometry;
function appear(){geometry.show()}
let lastServer;
function publishServer(){
 if(!loaded)return;
 const live=!!network.running,st=live&&engine.applied||network.st;
 const m=live?network.metrics:null;
 const selected=m?.selected||st.selection;
 const id=selected==='auto'?m?.auto:selected;
 const node=id&&allNodes(st).find(x=>x.id===id);
 const name=node?.name||(selected==='auto'?'Автовыбор':'Выбрать сервер');
 const delay=node?m?.delays?.[id]:null;
 const ping=!live||!node?'':delay==null?'…':delay>0?Math.round(delay)+' мс':'Нет ответа';
 const key=JSON.stringify([name,ping,live]);
 if(lastServer!==key){lastServer=key;emit('serverInfo',{name,ping,live})}
}
let trayKey='';
function refreshTray(){
 if(!tray||quitting)return;
 const key=[loaded,network.running,powerBusy].join();
 if(trayKey===key)return;
 trayKey=key;
  tray.setContextMenu(Menu.buildFromTemplate([{label:'Открыть',click:appear},{label:'Скрыть',click:()=>win.hide()},{type:'separator'},
 {label:network.running?'Выключить прокси':'Включить прокси',enabled:loaded&&!powerBusy,click:()=>{if(!network.running&&!allNodes(network.st).length)appear();power(!network.running).catch(error)}},
 {label:'Перезапустить подключение',enabled:loaded&&network.running&&!powerBusy,click:()=>applyServers(true).catch(error)},
 {label:'Обновить подписки',enabled:loaded,click:()=>refresh(true).catch(error)},
 {type:'separator'},{label:'Остановить всё',click:()=>command('stop').catch(error)},{label:'Выход',click:async()=>{if(active()){if(updates.onExitRequested()){await updates.action('install');return}if(!await command('stop'))return}quit()}}]));
}
function render(){
 publishServer();
 if(!loaded)return;
 allowed=new Set(items.map(x=>x.path));
 const running=network.running;refreshTray();
 const selectedMode=network.st.routeMode||'custom';
 const appliedMode=running?engine.applied?.routeMode||selectedMode:null;
 try{groups.sync(items)}catch(e){engine.log(e.message)}
 emit('state',{...groups.snapshot(),powerBusy,manualOff,routing:{selectedMode,appliedMode,pending:network.pendingRoutes()},items:items.map(t=>({id:t.id,path:t.path,state:t.state,mode:t.mode,name:appNames.get(t),original:original(t)})),phase:active()?running?5:network.lastError?5:3:0,dirty:active()&&!running&&!!network.lastError,karing:running,proxy:running&&!!network.wifi?.selected,wifi:network.wifi?.selected?.name||'',wifiError:network.wifi?.error||'',quitting});
 emit('networkChanged',network.public());
}
function save(){const temp=tsv+'.tmp';io.writeFileSync(temp,'\ufeff'+items.map(x=>'0\t'+modes[x.mode]+'\t'+x.path+'\r\n').join(''),'utf16le');io.renameSync(temp,tsv)}
function add(p,mode=2){
 if(!pathsOK(p)||!p.toLowerCase().endsWith('.exe')||[exe,process.execPath,network.exe,network.xexe].some(x=>same(x,p)))return;
 let t=items.find(x=>same(x.path,p));if(t)return t;
 if(items.length>=128)throw Error('Лимит в 128 программ');
 t={id:same(p,portableBrowser)?1:next++,path:p,mode,state:0};items.push(t);return t
}
function addFiles(files){
 let before=items.length,unsupported=false;
 for(let f of files){
 if(typeof f==='string'&&/\.url$/i.test(f)){unsupported=true;continue}
 if(!pathsOK(f))continue;
 if(/\.lnk$/i.test(f)){try{const l=shell.readShortcutLink(f);
 if(/(?:^|[\s"])--app(?:-id|-url)?(?:=|\s|$)/i.test(l.args||'')||/(?:chrome|msedge|brave|vivaldi)_proxy\.exe$/i.test(l.target)||(/(?:chrome|msedge|brave|vivaldi|chromium)\.exe$/i.test(l.target)&&/https?:\/\//i.test(l.args||''))){unsupported=true;continue}
 f=same(l.target,exe)?items.find(t=>linkMatches(l.args,t))?.path:l.target}catch{continue}}
 if(f&&io.existsSync(f))add(f)}
 if(before!==items.length){save();render();emit('toast','Добавлено программ — '+(items.length-before))}else emit('toast',unsupported?'Выберите EXE или ярлык обычной программы':'Проверьте путь или наличие программы в списке')
}
const themeIcons=new (require('./theme-icons.cjs').ThemeIcons)(require('electron'),exe,()=>items,msg=>engine.log(msg));
async function shortcut(t){
 const appIcon=await themeIcons.iconFor(t);
 if(t&&!items.includes(t))return;
 const name=t?appNames.get(t):'Proxy Launcher';
 emit('toast',createShortcut(shell,app.getPath('desktop'),exe,t,name,appIcon))
}
let promptId=0;
function ask(kind,text){if(confirming)return Promise.resolve(false);appear();return new Promise(ok=>{confirming=ok;ok.kind=kind;ok.id=++promptId;emit('dialog',{kind,text,promptId:ok.id})})}
function error(e){if(confirming){confirming(false);confirming=false;emit('cancel')}engine.log(e.message);appear();emit('dialog',{kind:0,text:e.message+'\nПодробности в core.log'});render()}
function clear(t){t.job?.release();delete t.job;delete t.child;t.state=0;render()}
function force(t){if(t.job)t.job.kill();else t.child?.kill();clear(t)}
function needWifi(view){
 return view&&(view.unavailable||(!view.selected&&!view.options.some(a=>a.up&&(!network.st.wifiId||network.st.wifiId===a.id))))
}
function promptWifi(view){
 if(quitting||!needWifi(view))return false;
 appear();emit('wifiRequired',{...view,id:network.st.wifiId||''});return true
}
async function launch(t){
 if(updates.installing())return;
 if(t.state){appear();return;}
 if(!io.existsSync(t.path))throw Error('Файл не найден — '+t.path);
 if(confirming||quitting)return;
 const view=await engine.inspectWifi();
 if(quitting||confirming||t.state||!items.includes(t)||updates.installing())return;
 render();
 if(promptWifi(view))return;
 if(!allNodes(network.st).length)throw Error('Добавьте подписку или импортируйте серверы в разделе «Подключение».');
 const managed=()=>new Set(items.flatMap(x=>[x.child?.pid,...(x.job?.ids()||[])]));
 const list=()=>{const owned=managed();return win32.processes().filter(p=>!owned.has(p.pid))};
 const ready=async()=>{
  if(!io.existsSync(t.path))throw Error('Файл не найден — '+t.path);
  manualOff=false;engine.paused=false;
  await engine.ensure();
  if(!network.running)throw Error('Ядро не готово')
 };
 t.state=1;render();
 try{
  const allowed=()=>t.state===1&&!quitting&&items.includes(t)&&network.running;
  const proceed=await require('./relaunch.cjs').replaceExternal(t.path,{list,ask,ready,allowed});
  if(!proceed||!t.state||quitting){clear(t);return}
  await ready();
  if(!allowed())return;
  const p=network.ports.mixed,socks='socks5://127.0.0.1:'+p,env={...process.env},args=[];
  if(t.mode!==1)args.push('--proxy-server='+socks);
  if(t.mode===0||t.id===1||(t.mode===2&&/^(chrome|msedge|brave|vivaldi|chromium|opera)\.exe$/i.test(path.basename(t.path))))args.push('--disable-quic','--force-webrtc-ip-handling-policy=disable_non_proxied_udp');
  if(t.mode!==0){delete env.NO_PROXY;delete env.no_proxy}
  if(t.mode!==0)env.ALL_PROXY=socks;
  if(t.mode===2)env.HTTP_PROXY=env.HTTPS_PROXY='http://127.0.0.1:'+p;
  if(t.id===1)args.push('--user-data-dir='+path.join(root,'UngoogledProfile'),'--disable-background-mode','--no-first-run');
  const c=spawn(t.path,args,{cwd:path.dirname(t.path),env,stdio:'ignore'});t.child=c;
  c.on('error',e=>{if(t.child===c){clear(t);error(e)}});
  c.on('exit',()=>setTimeout(()=>{if(t.child===c&&!t.job?.ids().length)clear(t)},400));
  if(!c.pid)throw Error('Ошибка запуска приложения');
  t.job=win32.track(c.pid,false);t.state=2;render();
 }catch(e){clear(t);if(!promptWifi(network.wifi))throw e}
}
const sessionNames=group=>group.map(t=>appNames.get(t)+' · '+path.basename(t.path));
async function closeGroup(group,kind){
 if(group.some(t=>!t.child||t.state!==2))throw Error('Дождитесь завершения запуска или остановки приложений.');
 const records=group.map(t=>({t,c:t.child}));
 if(!await ask(kind,sessionNames(group)))return false;
 const alive=()=>records.filter(({t,c})=>t.child===c);
 try{
  for(const {t,c} of alive()){
   t.state=3;
   win32.requestClose(t.job?t.job.ids():[c.pid])
  }
  render();
  for(let i=0;i<60&&alive().length;i++)await new Promise(r=>setTimeout(r,100));
  const left=alive();
  if(!left.length)return true;
  if(!await ask(2,sessionNames(left.map(x=>x.t))))return false;
  for(const {t,c} of alive()){
   if(t.job)t.job.kill();else c.kill()
  }
  for(let i=0;i<50&&alive().length;i++)await new Promise(r=>setTimeout(r,100));
  if(alive().length)throw Error('Не удалось закрыть все приложения. Установка не начата.');
  return true
 }finally{for(const {t} of alive())t.state=2;render()}
}
async function closeOne(t){
 if(t.child&&t.state===2)await closeGroup([t],5)
}
async function command(cmd,id,mode){
 const t=items.find(x=>x.id===id);
 if(cmd==='iconTheme')return themeIcons.change(id,win,tray);
 if(cmd==='reply'){
  const resolve=confirming;if(!resolve)return;
  if(id!==false&&resolve.kind>=2&&(mode!==resolve.id||id?.checked!==true))return;
  confirming=false;resolve(resolve.kind>=2?id?.checked===true:id===true);return
 }
 if(confirming&&!['min','max','close'].includes(cmd))return;
 if(cmd==='power')return power(id);
 if(cmd==='min')return win.minimize();
 if(cmd==='max')return win.isMaximized()?win.unmaximize():win.maximize();
 if(cmd==='close')return win.close();
 if(cmd==='list'){
 const running=win32.processes();
 processWindows=require('./exe-icon.cjs').windowIndex(running);
 procs=new Set(running.map(x=>x.path).filter(p=>pathsOK(p)&&![...allowed,exe,process.execPath,network.exe,network.xexe].some(x=>same(x,p))));return emit('processes',[...procs].sort((a,b)=>path.basename(a).localeCompare(path.basename(b))))}
 if(cmd==='browse'){const r=await dialog.showOpenDialog(win,{properties:['openFile','multiSelections'],filters:[{name:'Приложения и ярлыки',extensions:['exe','lnk']}]});if(!r.canceled)addFiles(r.filePaths);return}
 if(cmd==='files'&&Array.isArray(id))return addFiles(id);
 if(cmd==='process'&&procs.has(id))return addFiles([id]);
 if(cmd==='mainLink')return shortcut();
 if(cmd==='stop'){if(active()&&!await closeGroup(items.filter(t=>t.state),3))return false;if(active())return false;engine.paused=true;engine.stop();return true}
 if(!t)return;
 if(cmd==='run')await launch(t);
 if(cmd==='stopOne')await closeOne(t);
 if(cmd==='link')return shortcut(t);
 if(cmd==='mode'&&[0,1,2].includes(mode)){t.mode=mode;save();render()}
 if(cmd==='remove'&&!t.state&&await ask(1,appNames.get(t))&&!t.state){
 items=items.filter(x=>x!==t);save();render();if(t.id===1)return;const desk=app.getPath('desktop');
 for(const name of await fs.readdir(desk)){if(!/\.lnk$/i.test(name))continue;const f=path.join(desk,name);try{const l=shell.readShortcutLink(f);if(same(l.target,exe)&&linkMatches(l.args,t))await fs.unlink(f)}catch{}}
 }
}
function reconcile(){if(!active()&&!engine.paused&&engine.failedState!==network.st)engine.ensure().catch(()=>{});render()}
async function refresh(force=true){
 await network.refresh(force);
 if(active()&&engine.failedState!==network.st&&!engine.paused&&network.running&&allNodes(network.st).length&&
    JSON.stringify(allNodes(network.st).map(x=>x.id))!==JSON.stringify(allNodes(engine.applied).map(x=>x.id)))await applyServers();
 else reconcile()
}
function trusted(event){return !!win&&!win.isDestroyed()&&event.sender===win.webContents&&event.senderFrame===win.webContents.mainFrame;}
ipcMain.handle('app-groups',(event,action)=>{
 if(!trusted(event)||confirming||quitting)return {error:'Действие недоступно'};
 try{
  const result=groups.change(action,items);
  render();return result
 }catch(e){return {error:e.code?'Не удалось сохранить расположение плиток. Проверьте доступ к папке лаунчера.':e.message}}
});
ipcMain.handle('rename-app',(event,id,value)=>{
 if(!trusted(event)||confirming)return {error:'Действие недоступно'};
 const item=items.find(t=>t.id===id);
 if(!item)return {error:'Приложение уже удалено'};
 try{
  const name=appNames.set(item,value);render();return {name}
 }catch(e){return {error:e.code?'Не удалось сохранить имя. Проверьте доступ к папке лаунчера.':e.message}}
});
const {service,journal}=require('./wifi-host.cjs');
const crashLog=journal(root);
const panelWifi=()=>shell.openExternal('ms-availablenetworks:').catch(()=>shell.openExternal('ms-settings:network-wifi'));
const monitor=service('adapters',crashLog),wlan=service('WLAN',crashLog);
engine.readAdapters=()=>monitor.call('adapters');
function stopWifi(){monitor.close();wlan.close()}
app.on('child-process-gone',(_,d)=>{
 if(!quitting&&d.reason!=='clean-exit')crashLog('Electron '+d.type+' '+d.reason+' 0x'+(d.exitCode>>>0).toString(16))
});
app.on('render-process-gone',(_,wc,d)=>{if(!quitting)crashLog('renderer '+d.reason+' '+d.exitCode)});
ipcMain.handle('network',async(event,op,v)=>{
 if(!trusted(event)||confirming||['import','localImport','rulesOnly'].includes(op))return {error:'Действие недоступно'};
 try{
  if(['protect','backup','restore'].includes(op)){
   if(op==='restore'&&(network.running||active()||network.refreshing))throw Error('Перед восстановлением остановите приложения и подключение и дождитесь обновления подписок.');
   const result=await require('./vault.cjs').manage(op,network,win);
   if(result&&op==='restore'){manualOff=true;engine.paused=true;await engine.inspectWifi();render()}
   return {data:result||''}
  }
  if(op==='wlanScan'||op==='wlanJoin'){
   const view=await engine.inspectWifi();
   if(!needWifi(view)){render();return {data:op==='wlanScan'?{rows:[]}:true}}
   if(view.unavailable)return {error:'Сначала подключитесь к Wi-Fi.'};
   const result=await wlan.call(op,typeof v==='string'?v:undefined,network.st.wifiId);
   if(op==='wlanJoin')await engine.watchWifi();
   return {data:result}
  }
  if(op==='wlanSettings'){await panelWifi();return {data:true}}
  if(op==='history')return {data:network.health.trim(v)};
  if(op==='checkAddress')return {data:await lists.lookup(v)};
  if(op==='updateLists'){await lists.update(true);reconcile();return {data:network.public()}}
  if(op==='rulesFile'){
   const r=await dialog.showOpenDialog(win,{title:'Правила Karing и назначения',properties:['openFile','multiSelections'],filters:[{name:'Karing JSON',extensions:['json']}]});
   if(r.canceled)return {data:network.public()};
   if(!['selected','direct','USB_Direct','block'].includes(v))throw Error('Укажите маршрут для правил без назначения');
   const docs=[];
   for(const f of r.filePaths.slice(0,12)){
    if((await fs.stat(f)).size>16777216)throw Error('Размер JSON превышает 16 МБ');
    try{docs.push(JSON.parse((await fs.readFile(f,'utf8')).replace(/^\uFEFF/,'')))}catch{throw Error('Не удалось разобрать JSON Karing')}
   }
   const result=require('./karing-rules.cjs').extract(docs,allNodes(network.st),network.st.rules,v);
   const report='Новых правил — '+result.rules.length+' · Повторов — '+result.duplicates+' · Пропущено групп — '+result.skipped;
   if(!result.rules.length)throw Error(report+'. Выберите файл с определениями групп Karing.');
   const detail=[report,'Групп без назначения — '+result.unassigned,...result.rules.slice(0,12).map(x=>x.name+' · '+x.field+' → '+x.target)].join('\n');
   const choice=await dialog.showMessageBox(win,{type:'question',title:'Karing',message:'Добавить правила в конец списка?',detail,buttons:['Добавить','Отмена'],defaultId:0,cancelId:1});
   if(choice.response)return {data:network.public()};
   await network.action('rulesOnly',result.rules);reconcile();return {data:{...network.public(),rulesReport:report}}
  }
  if(op==='log'){const msg=await shell.openPath(path.join(root,'core.log'));if(msg)throw Error(msg);return {data:network.public()}}
  if(op==='audit'){
   await engine.watchWifi();
   const link=network.wifi?.selected;
   if(!network.running||!link||engine.bound!==require('./wifi.cjs').key(link))throw Error('Нет активного подключения через Wi-Fi.');
   const core=new Set(engine.children.map(r=>r.c.pid)),apps=new Map();
   let partial=false;
   for(const t of items.filter(t=>t.state===2)){
    const ids=t.job?.ids()||[];
    if(!ids.length){partial=true;if(t.child?.exitCode===null)ids.push(t.child.pid)}
    for(const pid of ids)apps.set(pid,appNames.get(t))
   }
   const report=require('./audit.cjs').inspect(win32.snapshot(),core,apps,link.ip);
   return {data:{...report,partial,adapter:link.name}}
  }
  if(op==='scanWifi'){await engine.watchWifi();return {data:network.public()}}
  if(op==='wifi'){
   await engine.inspectWifi();await network.action('wifi',v);
   await engine.inspectWifi();
   if(manualOff){render();return {data:network.public()}}
   engine.paused=false;
   if(allNodes(network.st).length)await engine.ensure(true);
   render();return {data:network.public()}
  }
  if(op==='restart')return {data:await applyServers(true)};
  if(op==='localFiles'||op==='localDrop'){
   const {readProfile}=require('./file-import.cjs');
   const r=op==='localFiles'?await dialog.showOpenDialog(win,{title:'Импорт подписок из файлов',properties:['openFile','multiSelections'],filters:[{name:'Конфигурации',extensions:['yaml','yml','json','txt']}]}):{filePaths:v?.files};
   if(r.canceled)return {data:network.public()};
   const profiles=[],errors=[];for(const f of (Array.isArray(r.filePaths)?r.filePaths:[]).slice(0,20)){try{profiles.push(await readProfile(f))}catch(e){errors.push(path.basename(String(f))+' — '+(e.display?e.message:'не удалось прочитать или распознать конфигурацию'))}}
   if(!profiles.length)throw Error(errors.join(' · ')||'Нет файлов');
   const label=String(v?.name||'').trim().slice(0,120);
   if(label)profiles.forEach((x,i)=>x.name=profiles.length===1?label:label+' '+(i+1));
   const detail=profiles.map(p=>p.name+' — '+p.nodes.length+' серверов'+(p.errors?' (пропущено '+p.errors+')':'')+(p.note?' · '+p.note:'')).concat(errors).join('\n');
   const choice=await dialog.showMessageBox(win,{type:'question',title:'Импорт подписок',message:'Добавить выбранные профили?',detail,buttons:['Импортировать','Отмена'],defaultId:0,cancelId:1});
   if(choice.response!==0)return {data:network.public()};
   const before=network.st.sources.length;
   const data=await network.action('localImport',profiles);
   if(network.st.sources.length===before)return {error:'Эти профили уже добавлены'};
   return {data:{...await applyServers(),imported:true}};
  }
  if(op==='importFolder'||op==='importFiles'){
   const opt={title:'Импорт из Karing',defaultPath:path.resolve(root,'../karing/profiles'),properties:op==='importFolder'?['openDirectory']:['openFile','multiSelections'],filters:[{name:'JSON',extensions:['json']}]};
   const r=await dialog.showOpenDialog(win,opt);if(r.canceled)return {data:network.public()};
   let files=r.filePaths;
   if(op==='importFolder'){const dir=files[0];files=(await fs.readdir(dir)).filter(n=>/^(?:karing_)?(?:subscribe|setting|routing_group|diversion_group|profile|server).*\.json$/i.test(n)).map(n=>path.join(dir,n));}
   if(!files.length)throw Error('Файлы профилей Karing не найдены');
   const docs=[];
   for(const f of files.slice(0,40)){const st=await fs.stat(f);if(st.size>32*1024*1024)continue;try{docs.push(JSON.parse((await fs.readFile(f,'utf8')).replace(/^\uFEFF/,'')));}catch{engine.log('Пропущен некорректный JSON '+path.basename(f))}}
   const data=await network.action('import',docs);
   const messages=data.importReport||[];
   const report=messages.find(line=>line.startsWith('После импорта'))||'Импорт завершён';
   await dialog.showMessageBox(win,{type:'info',title:'Импорт из Karing',message:report,detail:messages.filter(x=>x!==report).join('\n'),buttons:['Закрыть']});
   await applyServers();refresh().catch(error);
   return {data:network.public()};
  }
  const data=await network.action(op,v);
  if(['add','localLink','refresh','sourceToggle','sourceRemove','nodeRemove','select'].includes(op)&&allNodes(network.st).length)return {data:await applyServers()};
  if(op==='routeMode'&&v==='smart')scheduledLists();if(!['delay','probe','favorite','status','state','renameSource'].includes(op)){if(!manualOff)engine.paused=false;reconcile()}return {data};
 }catch(e){engine.log(e.stderr||e.message);return {error:String(e.message||'Ошибка').replace(/https?:\/\/\S+/g,'[URL]').slice(0,400)};}
});
ipcMain.handle('get-icon',async(event,p)=>{
 if(!trusted(event)||(!allowed.has(p)&&!procs.has(p)))return '';
 try{
  const ic=await require('./exe-icon.cjs').readIcon(require('electron'),p,false,processWindows.get(p));
  if(ic&&!ic.isEmpty())return ic.toDataURL();
 }catch{}
 return '';
});
ipcMain.on('action',(e,...args)=>{if(trusted(e))command(...args).catch(error)});
function argv(args){
 if(confirming){appear();return}
 const r=parseLaunch(args,items);
 if(r.requested&&!r.item&&(args.includes('pl-launch-browser')||args.includes('--browser'))&&io.existsSync(portableBrowser)){
  r.item=add(portableBrowser,0);save();render()
 }
 if(r.requested){if(r.item)launch(r.item).catch(error);else error(Error('Приложение из ярлыка не найдено. Создайте ярлык заново в ProxyLauncher.'));return;}
 appear();
}
const updates=require('./updates.cjs').setup({root,active,emit,quit,proxyPort:async()=>{if(!allNodes(network.st).length)throw Error('Нет включённых серверов. Добавьте подписку или включите профиль.');if(!network.running){if(manualOff)throw Error('Прокси выключен. Включите его для обновления через сервер.');engine.paused=false;await engine.ensure()}if(!network.running||!network.ports.updates)throw Error(network.lastError||'Не удалось открыть порт обновлений');return network.ports.updates},closeSession:()=>closeGroup(items.filter(t=>t.state),6),busyUI:()=>!!confirming||quitting});
ipcMain.handle('updateApp',(_,op,v)=>{if(trusted(_)&&!confirming)return updates.action(op,v)});
function quit(){if(updates.onExit())return;quitting=true;geometry?.save();stopWifi();engine.paused=true;engine.stop();tray?.destroy();app.exit()}
if(!app.requestSingleInstanceLock({launchArgs:process.argv}))app.exit();
else{
app.on('second-instance',(_,args,cwd,data)=>{const a=Array.isArray(data?.launchArgs)?data.launchArgs:args;loaded?argv(a):pending.push(a)});
app.on('before-quit',()=>{quitting=true;geometry?.save();stopWifi();engine.stop()});
app.whenReady().then(async()=>{
 Menu.setApplicationMenu(null);session.defaultSession.setPermissionRequestHandler((a,b,cb)=>cb(false));session.defaultSession.setPermissionCheckHandler(()=>false);
 geometry=require('./window-size.cjs').windowSize(root,screen.getPrimaryDisplay().workAreaSize);
 win=new BrowserWindow({...geometry.bounds,frame:false,show:false,icon,backgroundColor:'#0e1015',webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,devTools:false,spellcheck:false}});
 geometry.attach(win);
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
 win.on('maximize',()=>emit('max',true));win.on('unmaximize',()=>emit('max',false));
 win.on('close',e=>{if(quitting)return;e.preventDefault();if(confirming){confirming(false);confirming=false;emit('cancel')}if(active())win.hide();else quit()});
 tray=new Tray(icon);tray.setToolTip('Proxy Launcher '+releaseLabel);tray.on('click',appear);
 refreshTray();
 appNames=new AppNames(root);
 items=[];
 if(!io.existsSync(tsv))for(const dir of ['ProxyLauncher-4.0-Alpha6.1','ProxyLauncher-4.0-Alpha6','ProxyLauncher-4.0-Alpha5','ProxyLauncher-4.0-Alpha4','ProxyLauncher-4.0-Alpha3','ProxyLauncher-4.0-Alpha2','ProxyLauncher-4.0-Alpha','ProxyLauncher']){const f=path.resolve(root,'..',dir,'apps.tsv');if(io.existsSync(f)){io.copyFileSync(f,tsv,io.constants.COPYFILE_EXCL);break}}
 if(io.existsSync(tsv))for(const line of io.readFileSync(tsv,'utf16le').replace(/^\uFEFF/,'').split(/\r?\n/)){if(!line)continue;const [,m,f]=line.split('\t');if(!pathsOK(f)||!modes.includes(m))throw Error('Проверьте apps.tsv');add(f,modes.indexOf(m))}
 await network.init();await engine.inspectWifi();await lists.init();await win.loadFile(path.join(__dirname,'index.html'));loaded=true;render();
 if(!await win.webContents.executeJavaScript('window.launcherReady===true'))throw Error('Интерфейс не загрузился');
 updates.start();
 try{
  if(await require('./relocate.cjs').prepare(app,root,require('./package.json').version)){quit();return}
 }catch(e){engine.log(e.message);dialog.showErrorBox('Proxy Launcher','Не удалось переименовать папку. '+e.message)}
 argv(process.argv);pending.forEach(argv);
 reconcile();refresh().catch(error);scheduledLists();setInterval(scheduledLists,60000);
 setInterval(()=>refresh(false).catch(error),60000);
 setInterval(()=>{if(!quitting)engine.watchWifi().catch(e=>engine.log(e.message))},2000);
 setInterval(()=>{publishServer();for(const t of items)if(t.child&&t.child.exitCode!==null&&!t.job?.ids().length)clear(t);if(!active()&&network.running&&engine.signature!==null&&network.st!==engine.applied&&network.st!==engine.failedState)reconcile()},2000);
}).catch(e=>{engine.log(e.stack);dialog.showErrorBox('Proxy Launcher '+releaseLabel,e.message);quit()})
}
