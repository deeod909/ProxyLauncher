'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),net=require('node:net');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const week=7*86400000;
const github='https://github.com/';
const urls=[...['domain-refilter_domains','ip-refilter_ipsum'].map(x=>github+'1andrevich/Re-filter-lists/releases/latest/download/ruleset-'+x+'.srs'),github+'savely-krasovsky/antizapret-sing-box/releases/latest/download/antizapret.srs'];
const seed={source:'Re:filter',domains:81460,ips:25277,date:Date.parse('2026-12-28T06:05:47Z'),files:[
 ['domains.srs','15ee8fcae533b5311b64cd250876d9f6d5037f2a96225020ca9dae58376886ab'],
 ['ips.srs','21a475b47cac26a15e00e488ade7102086b858128eda6034f7d7da8df6e230e5']]};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function counts(doc){
 const domains=new Set(),ips=new Set();
 if(!Array.isArray(doc.rules)||!doc.rules.length)throw Error('Нет правил');
 for(const r of doc.rules){
  for(const [key,values] of Object.entries(r)){
   if(!['domain','domain_suffix','ip_cidr'].includes(key)||!Array.isArray(values))throw Error('Неожиданное условие в списке');
   for(const v of values){
    if(typeof v!=='string'||!v.length||v.length>512)throw Error('Некорректная запись');
    if(key==='ip_cidr'){
     if(v.endsWith('/0'))throw Error('Список содержит весь интернет');
     ips.add(v.toLowerCase())
    }else{
     const name=v.toLowerCase().replace(/^\.|\.$/g,'');
     if(!name||name==='*')throw Error('Пустой домен');
     domains.add(name)
    }
   }
  }
 }
 return {domains:domains.size,ips:ips.size}
}
if(!isMainThread&&workerData?.countRules)fs.readFile(workerData.countRules,'utf8').then(s=>parentPort.postMessage(counts(JSON.parse(s)))).catch(()=>parentPort.postMessage(null));
function analyze(file){return new Promise((resolve,reject)=>{
 const worker=new Worker(__filename,{workerData:{countRules:file}});
 worker.once('message',v=>v?resolve(v):reject(Error('Некорректный список')));
 worker.once('error',reject);worker.once('exit',()=>reject(Error('Проверка списка прервана')))
})}
function smart(st){return st.routeMode==='smart'}
function defaultTarget(st){
 if(st.routeMode==='global')return 'selected';
 if(st.routeMode==='plain'||smart(st))return st.chain?'USB_Direct':'direct';
 return st.customFinal||st.final||'selected'
}
function ruleSets(st){
 if(!smart(st))return [];
 if(!st.lists?.current?.files?.length)throw Error('Списки недоступны. Обновите их или выберите другой режим.');
 return st.lists.current.files.map(([name],i)=>({type:'local',tag:'filtered-'+i,format:'binary',path:'Rules/'+name}))
}
function larger(a,b){return a.domains>b.domains&&a.ips>b.ips}
function summary(st){
 const l=st.lists||{},a=l.current||{};
 return {mode:st.routeMode||'custom',source:a.source,domains:a.domains,ips:a.ips,date:a.date,last:l.last,next:l.last?l.last+week:0,error:l.error||'',final:defaultTarget(st)}
}
class Lists{
 constructor(n,notify=()=>{}){this.n=n;this.dir=path.join(n.root,'Rules');this.notify=notify;this.busy=false}
 async valid(rec){
  try{
   if(!rec||!rec.files?.length)return false;
   for(const [file,h] of rec.files){
    if(!/^(?:domains|ips|[a-f0-9]{64})\.srs$/.test(file)||sha(await fs.readFile(path.join(this.dir,file)))!==h)return false
   }
   return true
  }catch{return false}
 }
 async init(){
  await fs.mkdir(this.dir,{recursive:true});
  const s=this.n.st;let l=s.lists;
  if(!l||!await this.valid(l.ref)||!await this.valid(l.current)){
   const base=await this.valid(l?.ref)?l.ref:await this.valid(seed)?seed:null;
   const current=await this.valid(l?.current)?l.current:base;
   l={current,ref:base,last:!l&&base?base.date:0,error:current?'':'Нет сохранённых списков'};
  }
  s.lists=l;s.routeMode??='smart';s.customFinal??=s.final==='selected'?(s.chain?'USB_Direct':'direct'):s.final;
  // Discard only obsolete downloads owned by this installation, after restart.
  const keep=new Set([l.ref,l.current].flatMap(r=>(r?.files||[]).map(x=>x[0])));
  for(const f of await fs.readdir(this.dir))if(/^[a-f0-9]{64}\.srs$/.test(f)&&!keep.has(f))await fs.unlink(path.join(this.dir,f)).catch(()=>{})
 }
 async fetchSet(index){
  const n=this.n,tmp=path.join(this.dir,crypto.randomUUID()),out=tmp+'.json',file=tmp+'.srs';
  try{
   const res=await n.fetch(urls[index],{signal:AbortSignal.timeout(60000),redirect:'follow'});
   if(!res.ok)throw Error('HTTP '+res.status);
   const parts=[];let total=0;
   for await(const chunk of res.body){total+=chunk.length;if(total>32*1024*1024)throw Error('Слишком большой файл');parts.push(chunk)}
   const data=Buffer.concat(parts);
   if(data.subarray(0,3).toString()!=='SRS')throw Error('Получен неверный формат');
   await fs.writeFile(file,data);
   await exec(n.exe,['rule-set','decompile','-o',out,file],{windowsHide:true,timeout:90000,maxBuffer:65536});
   if((await fs.stat(out)).size>128*1024*1024)throw Error('Слишком много данных');
   const c=await analyze(out);
   if(index===0&&(!c.domains||c.ips)||index===1&&(!c.ips||c.domains)||index===2&&(!c.domains||!c.ips))throw Error('Неверный состав списка');
   const h=sha(data),name=h+'.srs';
   if(!await this.valid({files:[[name,h]]}))await fs.rename(file,path.join(this.dir,name));
   return {...c,file:[name,h]}
  }finally{for(const f of [out,file])await fs.rm(f,{force:true}).catch(()=>{})}
 }
 async candidate(backup){
  const a=await this.fetchSet(backup?2:0),b=backup?null:await this.fetchSet(1);
  const result={domains:a.domains,ips:b?b.ips:a.ips,source:backup?'Antizapret':'Re:filter',date:Date.now(),files:b?[a.file,b.file]:[a.file]};
  const {build,defaults,standard}=require('./network.cjs');
  const s=defaults();s.routeMode='smart';s.lists={current:result};
  s.manual=[standard({type:'socks',server:'proxy.example.org',server_port:1080})];
  await this.n.validate(build(s));
  return result
 }
 async update(force=false){
  const n=this.n,l=n.st.lists;
  if(this.busy||!force&&(!smart(n.st)||Date.now()-l.last<week))return;
  this.busy=true;this.notify();
  try{
   const next={...l,error:''};
   try{next.current=next.ref=await this.candidate(false)}
   catch{
    try{const alt=await this.candidate(true);
     if(l.ref&&larger(alt,l.ref)){next.current=alt;next.error='Re:filter недоступен. Активен резервный список.'}
     else next.error='Re:filter недоступен. Резерв не прошёл сравнение, сохранён прежний список.'
    }catch{next.error='Оба источника недоступны или не прошли проверку. Списки не обновлены.'}
   }
   next.last=Date.now();
   await n.queue(async()=>{
    const s={...n.st,lists:next};
    await n.writeAtomic(n.file,s);n.st=s
   });
  }finally{this.busy=false;this.notify()}
 }
 async lookup(value){
  let h=String(value||'').trim().slice(0,1024);
  if(!net.isIP(h)){try{h=new URL(h.includes('://')?h:'https://'+h).hostname.replace(/^\[|\]$|\.$/g,'').toLowerCase()}catch{throw Error('Введите домен или IP')}}
  if(!h||h.startsWith('-')||(!net.isIP(h)&&!/^[a-z0-9._-]+$/.test(h)))throw Error('Введите домен или IP');
  const rec=this.n.st.lists.current;
  if(!rec)throw Error('Списки недоступны');
  for(const [f] of rec.files){
   const r=await exec(this.n.exe,['rule-set','match','-f','binary',path.join(this.dir,f),h],{timeout:20000,windowsHide:true});
   if(/match rules?\b/i.test(r.stdout+r.stderr))return {host:h,found:true,source:rec.source}
  }
  return {host:h,found:false,source:rec.source}
 }
}
module.exports={Lists,ruleSets,defaultTarget,summary,counts,larger,seed,week};
