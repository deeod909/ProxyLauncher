'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
function groups(st){
 const result=[],manual=new Map();
 for(const x of st.manual){
  const name=x.profile||'Добавленные вручную';
  const id='m:'+name;
  if(!manual.has(id))manual.set(id,{id,name,ids:[]});
  manual.get(id).ids.push(x.id)
 }
 for(const s of st.sources)if(s.enabled!==false)result.push({id:s.id,name:s.name,ids:s.nodes.map(x=>x.id)});
 return [...result,...manual.values()]
}
class Ratings{
 constructor(n){this.n=n;this.file=path.join(n.root,'ratings.json');this.items={};this.saving=Promise.resolve()}
 async load(){try{const d=JSON.parse(await fs.readFile(this.file,'utf8'));if(d&&typeof d==='object'&&!Array.isArray(d))this.items=d}catch(e){if(e.code!=='ENOENT')throw e}}
 save(){const write=()=>this.n.writeAtomic(this.file,this.items);this.saving=this.saving.then(write,write);return this.saving}
 record(id,delay,now=Date.now()){
  const x=this.items[id]??={};
  if(x.at!=null&&now-x.at<7200000)return false;
  x.at=now;x.weight=(x.weight||0)+(delay>0?delay<300?2:1:0);return true
 }
 async toggle(id){const x=this.items[id]??={};x.favorite=!x.favorite;await this.save()}
}
class Probes{
 constructor(n,nodes,url,log){this.n=n;this.m=n.metrics;this.ids=new Set(nodes.map(x=>x.id));this.queue=[];this.pending=new Map();this.active=0;this.url=url;this.log=log}
 async check(ids,priority=false){
  if(!this.n.running||this.n.metrics!==this.m)throw Error('Ядро не запущено');
  if(ids.some(id=>!this.ids.has(id)))throw Error('Закройте приложения сеанса, чтобы применить обновлённый список');
  const batch=[...new Set(ids)];
  const jobs=batch.map(id=>{
   if(!this.pending.has(id)){
    let done;const promise=new Promise(resolve=>done=resolve);
    this.pending.set(id,{done,promise});this.queue.push(id)
   }
   return this.pending.get(id).promise
  });
  if(priority){const ahead=new Set(batch);this.queue.sort((a,b)=>Number(ahead.has(b))-Number(ahead.has(a)))}
  this.pump();const result=await Promise.all(jobs);
  if(this.n.metrics!==this.m)throw Error('Проверка прервана');
  await this.n.health?.update(this.m,this.ids);
  if(result.some(x=>x.saved))await this.n.ratings.save();
  return {total:result.length,ok:result.filter(x=>x.delay>0).length}
 }
 pump(){
  while(this.active<16&&this.queue.length){
   const id=this.queue.shift();this.active++;
   this.run(id).then(r=>{this.pending.get(id).done(r);this.pending.delete(id);this.active--;this.pump()})
  }
 }
 async run(id){
  const n=this.n;let delay=-1;
  if(n.metrics===this.m)try{
   const r=await n.api('/proxies/'+encodeURIComponent(id)+'/delay?timeout=5000&url='+encodeURIComponent(this.url));
   if(Number.isFinite(r.delay)&&r.delay>0)delay=r.delay
  }catch{}
  if(n.metrics!==this.m)return {};
  this.m.delays[id]=delay;n.health?.record(this.m,id,delay);
  const saved=n.ratings.record(id,delay);
  if(saved&&!this.saveTimer)this.saveTimer=setTimeout(()=>{this.saveTimer=null;n.ratings.save().catch(e=>this.log(e.message))},1000);
  return {delay,saved}
 }
}
module.exports={Ratings,groups,Probes};
