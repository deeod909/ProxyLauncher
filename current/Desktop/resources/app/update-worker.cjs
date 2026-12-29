'use strict';
const fs=require('node:fs'),p=require('node:path'),{spawn}=require('node:child_process'),{randomUUID}=require('node:crypto');
const {unpack,check,target,hash}=require('./update-format.cjs');
const sleep=n=>new Promise(done=>setTimeout(done,n));
function read(file,def){try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch(e){if(e.code==='ENOENT'&&def!==undefined)return def;throw e}}
function put(file,data){
 fs.mkdirSync(p.dirname(file),{recursive:true});
 const tmp=file+'.'+randomUUID()+'.tmp';
 try{fs.writeFileSync(tmp,data,{flag:'wx'});fs.renameSync(tmp,file)}finally{fs.rmSync(tmp,{force:true})}
}
const json=(file,obj)=>put(file,JSON.stringify(obj,null,2));
const current=root=>read(p.join(root,'Desktop/resources/app/package.json')).version;
function keys(root){
 const dir=p.join(root,'Desktop/resources/app');
 return [fs.existsSync(p.join(dir,'publisher.pem'))?'publisher.pem':'demo.pem'].filter(f=>fs.existsSync(p.join(dir,f))).map(f=>fs.readFileSync(p.join(dir,f)))
}
function restore(root,backup){
 const snapshot=read(p.join(backup,'snapshot.json'));
 for(const {name,digest} of snapshot.files){
  const out=target(root,name);
  if(digest===null)fs.rmSync(out,{force:true});
  else{const bytes=fs.readFileSync(target(backup,name));check(hash(bytes)===digest,'Копия повреждена');put(out,bytes)}
 }
}
async function transaction(root,job,boot){
 const dir=p.join(root,'.pl-update'),backup=p.join(dir,'backup'),temp=p.join(dir,'transaction'),stage=p.join(temp,'new'),old=p.join(temp,'old');
 const journal=p.join(dir,'pending.json'),history=p.join(dir,'history.json'),from=current(root);
 check(!fs.existsSync(journal),'Не завершено восстановление');
 fs.rmSync(temp,{recursive:true,force:true});
 const rev=job.rollback;
 let to,names;
 if(rev){
  const snap=read(p.join(backup,'snapshot.json'));check(snap.to===from);to=snap.from;names=snap.files.map(f=>f.name)
 }else{
  const m=unpack(p.join(dir,'update.zip'),from,keys(root),(name,b)=>put(target(stage,name),b));
  check(job.version===m.version);to=m.version;names=m.files.map(f=>f.name);
 }
 const snap={from,to,files:[]};
 for(const name of names){
  const file=target(root,name);let digest=null;
  if(fs.existsSync(file)){const b=fs.readFileSync(file);digest=hash(b);put(target(old,name),b)}
  snap.files.push({name,digest})
 }
 json(p.join(old,'snapshot.json'),snap);json(journal,{from,to});
 try{
  if(rev)restore(root,backup);
  else for(const name of names)put(target(root,name),fs.readFileSync(target(stage,name)));
  check(current(root)===to);
  await boot(to)
 }catch(e){
  restore(root,old);fs.rmSync(journal,{force:true});throw e
 }
 fs.rmSync(journal,{force:true});
 fs.rmSync(backup,{recursive:true,force:true});fs.renameSync(old,backup);
 json(history,[{from,to,date:Date.now(),rollback:!!rev},...read(history,[])].slice(0,20));
 fs.rmSync(temp,{recursive:true,force:true});fs.rmSync(p.join(dir,'update.zip'),{force:true})
}
async function run(app){
 const dir=p.resolve(__dirname,'../../..'),root=p.dirname(dir),job=read(p.join(dir,'job.json'));
 const exe=p.join(root,'Desktop','ProxyShell.exe');
 const start=args=>spawn(exe,args,{cwd:root,stdio:'ignore',detached:true});
 let exited=false,healthy=false;
 try{
  for(let i=0;i<300;i++){
   try{process.kill(job.pid,0)}catch(e){if(e.code==='ESRCH'){exited=true;break}throw e}
   await sleep(100)
  }
  check(exited,'Лаунчер не закрылся');
  await sleep(500);
  await transaction(root,job,async version=>{
   const id=randomUUID(),marker=p.join(dir,id+'.ready');
   const child=start(['--pl-health='+id]);let failed=false;
   child.on('error',()=>failed=true);child.on('exit',()=>failed=true);
   for(let i=0;i<450&&!failed;i++){
    await sleep(100);
    if(fs.existsSync(marker)&&fs.readFileSync(marker,'utf8')===version){healthy=true;child.unref();fs.rmSync(marker,{force:true});return}
   }
   if(!failed){child.kill();for(let i=0;i<50&&!failed;i++)await sleep(100)}
   throw Error('Новая версия не подтвердила запуск за 45 секунд.')
  })
 }catch(e){
  const message=String(e.message).slice(0,450);
  json(p.join(dir,'error.json'),{message});
  if(exited&&!healthy&&!fs.existsSync(p.join(dir,'pending.json'))){const c=start([]);c.on('error',()=>{});c.unref()}
  else require('electron').dialog.showErrorBox('Обновление ProxyLauncher',message)
 }finally{app.exit()}
}
module.exports={run,transaction,read,json,put,current,keys,restore}
