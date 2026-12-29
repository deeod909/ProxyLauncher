'use strict';
const path=require('node:path').win32;
const equal=(a,b)=>typeof a==='string'&&a.toLowerCase()===b.toLowerCase();
function windows(){
 const k=require('./native-local.cjs').load('kernel32.dll');
 const open=k.func('void *OpenProcess(uint32,int,uint32)'),close=k.func('int CloseHandle(void*)');
 const image=k.func('int QueryFullProcessImageNameW(void*,uint32,void*,void*)');
 const wait=k.func('uint32 WaitForSingleObject(void*,uint32)');
 const critical=k.func('int IsProcessCritical(void*,void*)');
 const session=k.func('int ProcessIdToSessionId(uint32,void*)');
 const terminate=k.func('int TerminateProcess(void*,uint32)');
 const current=new Uint32Array(1);
 if(!session(process.pid,current))throw Error('Не удалось определить сеанс Windows.');
 return pid=>{
  const sid=new Uint32Array(1),flag=new Int32Array(1);
  const h=open(0x101001,0,pid);
  if(!h)throw Error('Windows не разрешила завершить процесс. Закройте приложение вручную.');
  return {
   close:()=>close(h),
   exited(){const code=wait(h,0);if(code!==0&&code!==258)throw Error('Не удалось проверить процесс.');return code===0},
   matches(file){
    const b=Buffer.alloc(65536),n=new Uint32Array([32768]);
    return pid!==process.pid&&session(pid,sid)&&sid[0]===current[0]&&critical(h,flag)&&!flag[0]&&
     image(h,0,b,n)&&equal(b.toString('utf16le',0,n[0]*2),file)
   },
   stop(){if(!terminate(h,1)&&!this.exited())throw Error('Не удалось завершить процесс. Закройте программу вручную.')}
  }
 }
}
async function replaceExternal(file,{list,ask,ready,allowed,acquire}){
 const scan=()=>list().filter(p=>equal(p.path,file));
 const before=scan();
 if(!before.length)return true;
 const name=path.basename(file),handles=[];
 const details={name,file,count:before.length};
 try{
  const hold=acquire||windows();
  for(const p of before){
   const h=hold(p.pid);handles.push(h);
   if(!h.exited()&&!h.matches(file))throw Error('Нельзя подтвердить путь или сеанс процесса. Запуск отменён.')
  }
  if(await ask(4,details)!==true)return false;
  await ready();
  if(!allowed())return false;
  const changed=()=>scan().some(p=>!before.some(x=>x.pid===p.pid));
  if(changed()||handles.some(h=>!h.exited()&&!h.matches(file)))throw Error('Список процессов изменился. Повторите запуск.');
  for(const h of handles)if(!h.exited())h.stop();
  for(let i=0;i<100&&handles.some(h=>!h.exited());i++)await new Promise(ok=>setTimeout(ok,50));
  if(handles.some(h=>!h.exited())||scan().length)throw Error('Программа всё ещё работает. Запуск через прокси отменён.');
  return allowed()
 }finally{for(const h of handles)h.close()}
}
module.exports={replaceExternal};
