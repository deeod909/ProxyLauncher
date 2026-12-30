'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const hour=3600000,valid=id=>/^s-[a-f0-9]{20}$/.test(id);
class Health{
 constructor(n){
  this.n=n;this.file=path.join(n.root,'server-health.json');this.rows=new Map();this.writing=Promise.resolve()
 }
 async load(){
  try{
   const data=JSON.parse(await fs.readFile(this.file,'utf8'));
   for(const [id,b] of Object.entries(data))if(valid(id)&&Array.isArray(b)){
    this.rows.set(id,b.filter(x=>x&&[x.h,x.total,x.ok,x.sum].every(Number.isSafeInteger)&&x.total>0&&x.ok>=0&&x.ok<=x.total&&x.sum>=0).slice(-24));
    this.trim(id)
   }
  }catch(e){if(e.code!=='ENOENT')this.error=true}
 }
 trim(id,now=Date.now()){
  const h=Math.floor(now/hour),old=this.rows.get(id)||[];
  if(old.length&&old[0].h>h-24&&old.at(-1).h<=h)return old;
  const b=old.filter(x=>x.h<=h&&x.h>h-24);
  if(b.length)this.rows.set(id,b);else this.rows.delete(id);
  return b
 }
 flush(){
  clearTimeout(this.timer);this.timer=null;
  for(const id of this.rows.keys())this.trim(id);
  const data=Object.fromEntries(this.rows);
  this.writing=this.writing.then(()=>this.n.writeAtomic(this.file,data)).then(()=>this.error=false,()=>this.error=true);
  return this.writing
 }
 record(m,id,delay,now=Date.now()){
  if(!valid(id))return;
  const b=this.trim(id,now),h=Math.floor(now/hour);
  if(b.at(-1)?.h!==h)b.push({h,total:0,ok:0,sum:0});
  this.rows.set(id,b);
  const x=b.at(-1);x.total++;
  if(delay>0){x.ok++;x.sum+=delay}
  const live=m.liveHealth??=Object.create(null),prev=live[id];
  live[id]={at:now,miss:delay>0?0:(prev?.miss||0)+1,avg:delay>0?(prev?.avg?prev.avg*.65+delay*.35:delay):prev?.avg};
  if(!this.timer)this.timer=setTimeout(()=>this.flush(),30000).unref()
 }
 summary(id,now=Date.now()){
  let total=0,ok=0,sum=0;
  for(const b of this.trim(id,now)){total+=b.total;ok+=b.ok;sum+=b.sum}
  return {total,ok,avg:ok?Math.round(sum/ok):null,rate:total?Math.round(ok*1000/total)/10:null}
 }
 choose(m,ids,now=Date.now()){
  const live=m.liveHealth||{},rank=[];
  for(const id of ids){
   const x=live[id];if(!valid(id)||!x||x.miss||now-x.at>90000)continue;
   const {ok,total}=this.summary(id,now);
   rank.push({id,cost:x.avg+1000*(total-ok)/(total+4)})
  }
  rank.sort((a,b)=>a.cost-b.cost);
  const best=rank[0],cur=rank.find(x=>x.id===m.auto);
  if(!best||best.id===m.auto)return;
  if(live[m.auto]?.miss===1&&now-live[m.auto].at<90000)return;
  if(cur&&(now-(m.switchedAt||0)<60000||best.cost>=cur.cost*.8))return;
  return best.id
 }
 async update(m,ids){
  const n=this.n;
  if(!n.running||n.metrics!==m||n.st.selection!=='auto'||m.selected!=='auto'||m.switching)return;
  const id=this.choose(m,ids);if(!id){m.switchError=false;return}
  m.switching=true;
  try{
   await n.api('/proxies/auto',{method:'PUT',body:JSON.stringify({name:id})});
   m.auto=id;m.switchedAt=Date.now();m.switchError=false
  }catch{m.switchError=true}finally{m.switching=false}
 }
 diagnose(ids){
  const n=this.n,m=n.metrics||{},live=m.liveHealth||{},issues=[];
  if(n.wifi?.error)issues.push(n.wifi.error);
  if(!ids.length)issues.push('Добавьте сервер или включите подписку.');
  if(n.st.sources.some(s=>s.enabled!==false&&s.error))issues.push('Проверьте ошибки во вкладке «Подписки».');
  if(this.error)issues.push('Не удалось прочитать или сохранить историю проверок.');
  if(n.lastError&&!issues.includes(n.lastError))issues.push(n.lastError);
  if(n.running){
   if(m.apiFailures>=2)issues.push('Ядро не отвечает. Перезапустите подключение.');
   if(n.selectionFailed||m.switchError)issues.push('Не удалось переключить сервер. Повторите выбор.');
   const id=m.selected==='auto'?m.auto:m.selected;
   const fresh=ids.filter(k=>Date.now()-live[k]?.at<90000);
   if(ids.length&&fresh.length===ids.length&&fresh.every(k=>live[k].miss))issues.push('Нет ответов. Проверьте Wi-Fi и доступность адреса проверки.');
   else if(live[id]?.miss>=2)issues.push('Активный сервер не ответил дважды. Проверьте другие серверы.');
   else if(!fresh.length&&!issues.length)return 'Ожидание результатов проверки';
   else if(!issues.length&&!fresh.some(k=>!live[k].miss))return 'Нет свежих успешных проверок';
  }
  return issues.join(' ')||(n.running?'Серверы отвечают':'Подключение выключено')
 }
}
module.exports={Health}
