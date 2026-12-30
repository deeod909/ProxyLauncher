'use strict';
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),{spawn}=require('node:child_process');
const {build,allNodes}=require('./network.cjs'),{isX,xray}=require('./xray.cjs');
const sleep=t=>new Promise(r=>setTimeout(r,t));
const address='127.0.0.1';
function port(p=0){return new Promise((ok,no)=>{const s=net.createServer();s.once('error',no);s.listen(p,address,()=>{let n=s.address().port;s.close(()=>ok(n))})})}
function socks(p){return new Promise(resolve=>{let c=net.connect(p,address),done=v=>{c.destroy();resolve(v)};c.setTimeout(1500,()=>done(false));c.on('error',()=>done(false));c.once('connect',()=>c.write(Buffer.from([5,1,0])));let b=Buffer.alloc(0);c.on('end',()=>done(false));c.on('data',x=>{b=Buffer.concat([b,x]);if(b.length>=2)done(b[0]===5&&b[1]===0)})})}
const wifi=require('./wifi.cjs');
function signature(st){return JSON.stringify([allNodes(st).map(x=>x.id),st.wifiId,st.rules,st.final,st.testUrl,st.routeMode,st.customFinal,st.routeMode==='smart'?st.lists?.current?.files:null])}
class Engine{
 constructor(n,win,notify){this.n=n;this.win=win;this.notify=notify;this.children=[];this.serial=Promise.resolve();this.gen=0;this.paused=false;this.log('Начало работы Beta 1.4');}
 async inspectWifi(){
  let view;
  try{view=wifi.select(await this.readAdapters(),this.n.st.wifiId)}
  catch(e){view={options:[],selected:null,error:'Не удалось проверить Wi-Fi. '+e.message,unavailable:true}}
  this.n.wifi=view;return view
 }
 async watchWifi(){
  if(this.checkingWifi)return;
  this.checkingWifi=true;
  try{
   const n=this.n,prev=JSON.stringify(n.wifi),view=await this.inspectWifi(),key=wifi.key(view.selected);
   const changed=prev!==JSON.stringify(view);
   const hasNodes=n.st.manual.length||n.st.sources.some(s=>s.enabled!==false&&s.nodes?.length);
   if(!hasNodes&&n.running)this.stop();
   if(!this.paused&&hasNodes){
    if(!key){
     if(n.running||this.children.length)this.stop();
     this.awaitWifi=true;
     if(n.lastError!==view.error){n.lastError=view.error;this.notify()}
    }else if(this.awaitWifi||(n.running&&key!==this.bound)){
     this.awaitWifi=false;
     if(n.running)this.stop();
     await this.ensure(true).catch(()=>{})
    }
   }
   if(changed)this.notify()
  }finally{this.checkingWifi=false}
 }
 log(t){const f=path.join(this.n.root,'core.log');try{if(fs.existsSync(f)&&fs.statSync(f).size>2000000)fs.renameSync(f,f+'.old');fs.appendFileSync(f,new Date().toISOString()+' '+String(t).replace(/\x1b\[[0-9;]*m/g,'').replace(/\w+:\/\/\S+/g,'[URL]').replace(/[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}/ig,'[ID]').slice(0,2000)+'\r\n')}catch{}}
 startChild(exe,args,label){
  this.log('Запуск '+label);
  const c=spawn(exe,args,{cwd:this.n.root,windowsHide:true,stdio:['ignore','pipe','pipe']});
  const rec={c,label,gen:this.gen};this.children.push(rec);
  for(const s of [c.stdout,c.stderr])s?.on('data',d=>this.log(label+' '+d));
  c.on('error',e=>{rec.error=e.message;this.log(e.message)});
  c.on('exit',code=>{this.log(label+' выход '+code);rec.error=label+' завершился с кодом '+code;if(this.gen===rec.gen&&this.n.running){this.stop();this.n.lastError=rec.error;this.notify()}});
  if(!c.pid)throw Error('Не удалось запустить '+label);
  rec.job=this.win.track(c.pid,true);if(!rec.job){c.kill();throw Error('Ошибка группы процессов Windows для '+label)}
  return rec;
 }
 async waitFor(rec,ready){
  for(let i=0;i<100;i++){if(rec.gen!==this.gen)throw Error('Остановка');if(rec.error)throw Error(rec.error);if(await ready())return;await sleep(100)}
  throw Error(rec.label+' не ответил. Подробности в core.log');
 }
 stop(internal=false){if(!internal)this.cancelEpoch=(this.cancelEpoch||0)+1;++this.gen;if(this.n.metrics)this.n.health?.flush();this.n.running=false;this.n.metrics=null;this.signature=null;clearInterval(this.timer);clearInterval(this.stats);for(const r of this.children.reverse()){r.job?.release();if(!r.job&&r.c.pid)r.c.kill()}this.children=[];this.notify()}
 ensure(force=false){
  const run=this.serial.then(async()=>{
   if(this.paused)return;
   const n=this.n,st=n.st,old=n.running?this.applied:null;
   const before=this.gen,view=await this.inspectWifi();
   if(before!==this.gen||this.paused)return;
   if(allNodes(st).length&&!view.selected){
    this.stop(true);this.awaitWifi=true;n.lastError=view.error;this.notify();throw Error(view.error)
   }
   this.awaitWifi=false;
   const pinned=this.hasClients?.()?n.ports?.mixed:0;
   if(!allNodes(st).length&&(force||pinned))throw Error('Нет доступных серверов. Добавьте или включите подписку.');
   const epoch=this.cancelEpoch||0;
   try{await this.launch(st,force,pinned);this.failedState=null}
   catch(e){
    if(this.paused||epoch!==(this.cancelEpoch||0))throw e;
    this.log(e.message);this.stop(true);
    let msg='Не удалось запустить ядро. '+e.message;
    if(old&&old.wifiId===st.wifiId&&wifi.key(view.selected)===this.bound){
     try{
      await this.launch(old,true,pinned);
      if(n.running)msg='Не удалось применить настройки. Восстановлено прежнее подключение. '+e.message;
     }catch(other){this.log(other.message);this.stop(true);msg+=' Не удалось восстановить подключение. '+other.message}
    }
    this.failedState=st;n.lastError=msg;this.notify();throw Error(msg)
   }
  });
  this.serial=run.catch(()=>{});return run
 }
 async launch(st,force,pinned){
  const n=this.n,nodes=allNodes(st);
  const before=this.gen,sig=signature(st),link=(await this.inspectWifi()).selected;
  if(before!==this.gen||this.paused)return;
  if(nodes.length&&!link)throw Error(this.n.wifi.error);
  if(!force&&this.n.running&&sig===this.signature&&wifi.key(link)===this.bound){this.applied=st;return;}
  this.stop(true);const gen=this.gen;
  if(!nodes.length||this.paused)return;
  await sleep(180);if(gen!==this.gen)return;
  let used=new Set(),ports={},rows=this.win.listeners();
  const free=async wanted=>{let p;try{p=await port(wanted)}catch{const r=rows.find(x=>x.port===wanted);this.log('Порт '+wanted+' занят '+(r?this.win.name(r.pid)+' PID '+r.pid:'или зарезервирован'));p=await port()}while(used.has(p))p=await port();used.add(p);return p};
  if(pinned){
   for(let attempt=0;;attempt++){
    if(gen!==this.gen)return;
    try{ports.mixed=await port(pinned);used.add(pinned);break}
    catch{if(attempt>=30)throw Error('Не освобождается порт приложений '+pinned);await sleep(100)}
   }
  }else ports.mixed=await free(3067);
  ports.api=await free(3097);
  ports.updates=await free(0);
  if(nodes.some(isX))ports.bridge=await free(0);
  this.log('Wi-Fi '+link.name+' · '+link.ip+' · DNS '+link.dns);
  for(const x of nodes.filter(isX))ports[x.id]=await free(0);
  const xr=xray(nodes,ports,ports.bridge),cfg=build(st,ports,link);
  require('./audit.cjs').binding(cfg,link,xr);
  await n.validate(cfg);await n.checkX(xr);await n.writeAtomic(n.cfg,cfg);
  if(gen!==this.gen)return;
  if(wifi.key((await this.inspectWifi()).selected)!==wifi.key(link)){this.awaitWifi=true;throw Error('Wi-Fi изменился во время запуска')}
  if(gen!==this.gen)return;
  if(xr){const f=path.join(n.root,'xray.json');await n.writeAtomic(f,xr);if(gen!==this.gen)return;
   const r=this.startChild(n.xexe,['run','-config',f],'Xray');await this.waitFor(r,()=>socks(xr.inbounds[0].port))}
  if(gen!==this.gen)return;
  n.ports=ports;this.log('mixed '+ports.mixed+' API '+ports.api);
  const r=this.startChild(n.exe,['run','-c',n.cfg],'sing-box');
  await this.waitFor(r,async()=>{
   const owned=this.win.listeners().filter(x=>x.pid===r.c.pid);
   if(![ports.mixed,ports.api,ports.updates,ports.bridge].filter(Boolean).every(p=>owned.some(x=>x.port===p))||!await socks(ports.mixed))return false;
   try{return (await fetch('http://127.0.0.1:'+ports.api+'/version',{headers:{Authorization:'Bearer '+st.secret},signal:AbortSignal.timeout(1000)})).ok}catch{return false}
  });
  if(gen!==this.gen)return;
  for(const rec of this.children)if(rec.error)throw Error(rec.error);
  if(wifi.key((await this.inspectWifi()).selected)!==wifi.key(link)){this.awaitWifi=true;throw Error('Wi-Fi изменился во время запуска')}
  if(gen!==this.gen)return;
  for(const f of [n.cfg,path.join(n.root,'xray.json')])if(f)await fs.promises.rm(f,{force:true}).catch(e=>this.log(e.message));
  if(gen!==this.gen)return;
  this.bound=wifi.key(link);
  n.running=true;n.selectionFailed=false;this.applied=st;this.signature=sig;n.lastError='';n.metrics={delays:{},selected:st.selection};this.notify();
  const metrics=n.metrics;
  metrics.recent=[];
  const traffic=new (require('./traffic.cjs').Traffic)(nodes);
  let reading=false;const known=new Map(nodes.map(x=>[x.id,x.name]));
  const stats=async()=>{if(reading)return;reading=true;try{const [p,c]=await Promise.all([n.api('/proxies'),n.api('/connections')]);if(n.metrics!==metrics)return;metrics.traffic=traffic.sample(c);if(c.connections){

    const recent=new Map(metrics.recent.map(x=>[x.id,x]));
    for(const x of c.connections.slice(-80)){
     const host=x.metadata?.host||x.metadata?.destinationIP;
     if(!host||recent.has(x.id))continue;
     const route=(x.chains||[]).map(v=>known.get(v)||({selected:'Выбор',auto:'Авто',direct:'Напрямую'})[v]||v).join(' · ');
     recent.set(x.id,{id:x.id,host,route,time:Date.now()})
    }
    metrics.recent=[...recent.values()].slice(-40)
   }
   Object.assign(metrics,{apiFailures:0,selected:p.proxies.selected.now,auto:p.proxies.auto.now,download:c.downloadTotal,upload:c.uploadTotal,connections:c.connections.length})}catch{metrics.apiFailures=(metrics.apiFailures||0)+1}finally{reading=false}};
  const probes=n.probes=new (require('./profiles.cjs').Probes)(n,nodes,st.testUrl,msg=>this.log(msg));
  let tick=0;
  const measure=()=>{
   if(!n.running||n.metrics!==metrics)return;
   const id=metrics.selected==='auto'?metrics.auto:metrics.selected;
   const current=probes.ids.has(id)?[id]:[];
   const ids=tick++%6===0?[...current,...nodes.map(x=>x.id)]:current;
   if(!ids.length)return;
   probes.check(ids,ids.length===1).then(()=>{
    if(n.metrics===metrics)this.onPing?.()
   }).catch(e=>{if(n.metrics===metrics)this.log(e.message)})
  };
  stats();measure();this.timer=setInterval(measure,5000);this.stats=setInterval(stats,3000);
 }
}
module.exports={signature,Engine,socks,port}
