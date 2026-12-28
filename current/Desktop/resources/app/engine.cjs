'use strict';
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),os=require('node:os'),{spawn}=require('node:child_process');
const {build,allNodes}=require('./network.cjs'),{isX,xray}=require('./xray.cjs');
const sleep=t=>new Promise(r=>setTimeout(r,t));
const address='127.0.0.1';
function port(p=0){return new Promise((ok,no)=>{const s=net.createServer();s.once('error',no);s.listen(p,address,()=>{let n=s.address().port;s.close(()=>ok(n))})})}
function socks(p){return new Promise(resolve=>{let c=net.connect(p,address),done=v=>{c.destroy();resolve(v)};c.setTimeout(1500,()=>done(false));c.on('error',()=>done(false));c.once('connect',()=>c.write(Buffer.from([5,1,0])));let b=Buffer.alloc(0);c.on('end',()=>done(false));c.on('data',x=>{b=Buffer.concat([b,x]);if(b.length>=2)done(b[0]===5&&b[1]===0)})})}
function ipForUSB(cfg){
 const ips=Object.entries(os.networkInterfaces()).flatMap(([name,items])=>items.filter(x=>x.family==='IPv4'&&!x.internal&&!x.address.startsWith('169.254.')).map(x=>({name,ip:x.address})));
 const match=ips.find(x=>cfg.split(/\r?\n/).some(line=>/^\s*socks\s/i.test(line)&&line.split(/\s+/).includes('-e'+x.ip)));if(match)return match.ip;
 const wifi=ips.filter(x=>/wi.?fi|wireless|wlan|беспровод/i.test(x.name));
 if(wifi.length===1)return wifi[0].ip;

 if(ips.length===1)return ips[0].ip;
 throw Error('Не удалось однозначно выбрать адаптер. Укажите его текущий IPv4 после -e в 3proxy.cfg.');
}
function signature(st){return JSON.stringify([allNodes(st).map(x=>x.id),st.chain,st.rules,st.final,st.testUrl,st.routeMode,st.customFinal,st.routeMode==='smart'?st.lists?.current?.files:null])}
class Engine{
 constructor(n,win,notify){this.n=n;this.win=win;this.notify=notify;this.children=[];this.serial=Promise.resolve();this.gen=0;this.paused=false;this.log('Начало работы Alpha 7.2');}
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
 stop(internal=false){if(!internal)this.cancelEpoch=(this.cancelEpoch||0)+1;++this.gen;this.n.running=false;this.n.metrics=null;this.signature=null;clearInterval(this.timer);clearInterval(this.stats);for(const r of this.children.reverse()){r.job?.release();if(!r.job&&r.c.pid)r.c.kill()}this.children=[];this.notify()}
 ensure(force=false){
  const run=this.serial.then(async()=>{
   if(this.paused)return;
   const n=this.n,st=n.st,old=n.running?this.applied:null;
   const pinned=this.hasClients?.()?n.ports?.mixed:0;
   if(!allNodes(st).length&&(force||pinned))throw Error('Нет доступных серверов. Добавьте или включите подписку.');
   const epoch=this.cancelEpoch||0;
   try{await this.launch(st,force,pinned);this.failedState=null}
   catch(e){
    if(this.paused||epoch!==(this.cancelEpoch||0))throw e;
    this.log(e.message);this.stop(true);
    let msg='Не удалось запустить ядро. '+e.message;
    if(old){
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
  const sig=signature(st);
  if(!force&&this.n.running&&sig===this.signature){this.applied=st;return;}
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
  const usb=st.chain||require('./routing.cjs').defaultTarget(st)==='USB_Direct'||(!['global','plain'].includes(st.routeMode)&&st.rules.some(x=>x.target==='USB_Direct'));
  const px=path.resolve(n.root,'../3proxy.exe');
  const existing=rows.find(r=>r.port===1080&&this.win.name(r.pid).toLowerCase()===px.toLowerCase());
  if(usb){
   if(existing&&await socks(1080)){ports.usb=1080;this.log('Используется уже открытый 3proxy PID '+existing.pid)}
   else{
    ports.usb=await free(1080);
    if(!fs.existsSync(px))throw Error('Не найден 3proxy.exe рядом с папкой Alpha 7.2');
    const original=fs.readFileSync(path.resolve(n.root,'../3proxy.cfg'),'latin1'),ip=ipForUSB(original);
    const file=path.join(n.root,'usb.cfg');
    fs.writeFileSync(file,'auth none\r\nallow * 127.0.0.1\r\nsocks -p'+ports.usb+' -i127.0.0.1 -e'+ip+'\r\n');
    if(gen!==this.gen)return;
    const r=this.startChild(px,[file],'3proxy '+ip+' порт '+ports.usb);
    await this.waitFor(r,async()=>this.win.listeners().some(x=>x.port===ports.usb&&x.pid===r.c.pid)&&await socks(ports.usb));
   }
  }
  for(const x of nodes.filter(isX))ports[x.id]=await free(0);
  const xr=xray(nodes,ports,st.chain?ports.usb:0),cfg=build(st,ports);
  await n.validate(cfg);await n.checkX(xr);await n.writeAtomic(n.cfg,cfg);
  if(xr){const f=path.join(n.root,'xray.json');await n.writeAtomic(f,xr);if(gen!==this.gen)return;
   const r=this.startChild(n.xexe,['run','-config',f],'Xray');await this.waitFor(r,()=>socks(xr.inbounds[0].port))}
  if(gen!==this.gen)return;
  n.ports=ports;this.log('mixed '+ports.mixed+' API '+ports.api);
  const r=this.startChild(n.exe,['run','-c',n.cfg],'sing-box');
  await this.waitFor(r,async()=>{
   const owned=this.win.listeners().filter(x=>x.pid===r.c.pid);
   if(![ports.mixed,ports.api,ports.updates].every(p=>owned.some(x=>x.port===p))||!await socks(ports.mixed))return false;
   try{return (await fetch('http://127.0.0.1:'+ports.api+'/version',{headers:{Authorization:'Bearer '+st.secret},signal:AbortSignal.timeout(1000)})).ok}catch{return false}
  });
  if(gen!==this.gen)return;
  for(const rec of this.children)if(rec.error)throw Error(rec.error);
  n.running=true;n.selectionFailed=false;this.applied=st;this.signature=sig;n.lastError='';n.metrics={delays:{},selected:st.selection};this.notify();
  const metrics=n.metrics;
  metrics.recent=[];
  const stats=async()=>{try{const [p,c]=await Promise.all([n.api('/proxies'),n.api('/connections')]);if(c.connections){
    const known=new Map(nodes.map(x=>[x.id,x.name]));
    const recent=new Map(metrics.recent.map(x=>[x.id,x]));
    for(const x of c.connections.slice(-80)){
     const host=x.metadata?.host||x.metadata?.destinationIP;
     if(!host||recent.has(x.id))continue;
     const route=(x.chains||[]).map(v=>known.get(v)||({selected:'Выбор',auto:'Авто',direct:'Напрямую'})[v]||v).join(' · ');
     recent.set(x.id,{id:x.id,host,route,time:Date.now()})
    }
    metrics.recent=[...recent.values()].slice(-40)
   }
   Object.assign(metrics,{selected:p.proxies.selected.now,auto:p.proxies.auto.now,download:c.downloadTotal,upload:c.uploadTotal,connections:c.connections.length})}catch{}};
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
  stats();measure();this.timer=setInterval(measure,5000);this.stats=setInterval(stats,4000);
 }
}
module.exports={signature,Engine,socks,port}
