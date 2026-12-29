'use strict';
const path=require('node:path'),fs=require('node:fs');
function journal(root){
 const file=path.join(root,'crash.log');
 return line=>{
  try{
   if(fs.existsSync(file)&&fs.statSync(file).size>524288)fs.renameSync(file,file+'.old');
   fs.appendFileSync(file,new Date().toISOString()+' '+line+'\r\n')
  }catch{}
 }
}
function service(name,log,fallback,spawn=()=>require('electron').utilityProcess.fork(
 path.join(__dirname,'wifi-worker.cjs'),[],{serviceName:'ProxyLauncher '+name,stdio:'ignore'})){
 let child,seq=0,pending,closed=false,blockedUntil=0,failures=0;
 const monitor=name==='adapters';
 function finish(err,value){
  const request=pending;
  if(!request)return;
  pending=null;clearTimeout(request.timer);
  if(err)request.reject(err);else request.resolve(value)
 }
 function failed(c,reason){
  if(c!==child||closed)return;
  child=null;
  const active=!!pending;
  log(name+' '+(pending?.op||'idle')+' '+reason);
  blockedUntil=Date.now()+(monitor?Math.min(60000,4000*2**failures++):60000);
  if(reason!=='exit'&&!reason.startsWith('exit '))try{c?.kill()}catch{}
  finish(Error(monitor?'Сбой проверки адаптеров. Повторим автоматически.':'Поиск Wi-Fi недоступен. Используйте панель Windows.'));
  if(active&&!monitor)Promise.resolve().then(fallback).catch(()=>log(name+' panel unavailable'))
 }
 function start(){
  const c=child=spawn();
  c.once('exit',code=>failed(c,'exit '+(Number.isInteger(code)?'0x'+(code>>>0).toString(16):'unknown')));
  c.on('error',()=>failed(c,'error'));
  c.on('message',msg=>{
   if(c!==child||!pending||msg?.seq!==pending.seq)return;
   failures=0;
   if(msg.error){
    const tag=name+' '+pending.op+' error '+(Number(msg.code)||0);
    if(tag!==lastError){log(tag);lastError=tag}
    finish(Error(msg.error))
   }else{lastError='';finish(null,msg.result)}
  })
 }
 let lastError='';
 function call(op,key,id){
  if(closed)return Promise.reject(Error('Лаунчер закрывается'));
  if(pending)return monitor?pending.promise:Promise.reject(Error('Подождите завершения операции Wi-Fi.'));
  if(Date.now()<blockedUntil)return Promise.reject(Error(monitor?'Ожидание повторной проверки адаптеров.':'Временно используйте кнопку «Wi-Fi в Windows».'));
  let resolve,reject;
  const promise=new Promise((ok,no)=>{resolve=ok;reject=no});
  pending={seq:++seq,op,resolve,reject,promise,timer:setTimeout(()=>failed(child,'timeout'),monitor?7000:op==='wlanJoin'?22000:30000)};
  try{
   if(!child)start();
   child.postMessage({seq,op,key,id})
  }catch{failed(child,'launch or IPC error')}
  return promise
 }
 function close(){
  closed=true;finish(Error('Лаунчер закрывается'));
  try{child?.kill()}catch{}
  child=null
 }
 return {call,close}
}
module.exports={service,journal}
