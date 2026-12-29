const koffi=require('./native-local.cjs'),k=koffi.load('kernel32.dll'),u=koffi.load('user32.dll');
const open=k.func('void *OpenProcess(uint32,int,uint32)'),close=k.func('int CloseHandle(void*)'),image=k.func('int QueryFullProcessImageNameW(void*,uint32,void*,void*)'),list=k.func('int K32EnumProcesses(void*,uint32,void*)');
function name(pid){const h=open(4096,0,pid);if(!h)return '';try{let b=Buffer.alloc(65536),n=new Uint32Array([32768]);return image(h,0,b,n)?b.toString('utf16le',0,n[0]*2):''}finally{close(h)}}
function processes(){const a=new Uint32Array(65536),n=new Uint32Array(1);if(!list(a,a.byteLength,n))throw Error('Windows не вернула список процессов');return [...a.slice(0,n[0]/4)].map(pid=>({pid,path:name(pid)})).filter(x=>x.path)}
const tcp=koffi.load('iphlpapi.dll').func('uint32 GetExtendedTcpTable(void*,void*,int,uint32,uint32,uint32)');
function listeners(){const b=Buffer.alloc(1048576),n=new Uint32Array([b.length]);const code=tcp(b,n,0,2,3,0);if(code)throw Error('GetExtendedTcpTable '+code);let result=[];for(let i=0;i<b.readUInt32LE(0);i++){let o=4+24*i,pid=b.readUInt32LE(o+20);if([0,0x0100007f].includes(b.readUInt32LE(o+4)))result.push({port:b.readUInt16BE(o+8),pid});}return result}
const make=k.func('void *CreateJobObjectW(void*,void*)'),set=k.func('int SetInformationJobObject(void*,int,void*,uint32)'),assign=k.func('int AssignProcessToJobObject(void*,void*)'),kill=k.func('int TerminateJobObject(void*,uint32)'),query=k.func('int QueryInformationJobObject(void*,int,void*,uint32,void*)');
const first=u.func('void *GetTopWindow(void*)'),next=u.func('void *GetWindow(void*,uint32)'),owner=u.func('uint32 GetWindowThreadProcessId(void*,void*)'),post=u.func('int PostMessageW(void*,uint32,uintptr_t,intptr_t)');
function track(pid,engine){
 let h=make(null,null),p=open(0x101,0,pid);const limits=Buffer.alloc(144);limits.writeUInt32LE(8192,16);
 try{if(!h||!p||engine&&!set(h,9,limits,144)||!assign(h,p)){if(h)close(h);return null}}finally{if(p)close(p)}
 function ids(){const b=Buffer.alloc(32776);if(!h||!query(h,3,b,b.length,null))return [];return Array.from({length:Math.min(4096,b.readUInt32LE(4))},(_,i)=>Number(b.readBigUInt64LE(8+i*8)))}
 return {ids,kill:()=>h&&kill(h,1),release(){if(h)close(h);h=null}}
}
function requestClose(ids){let p=new Uint32Array(1),i=0;for(let w=first(null);w&&i++<10000;w=next(w,2)){owner(w,p);if(ids.includes(p[0]))post(w,16,0,0)}}
module.exports={listeners,processes,name,track,requestClose}
// Chromium may request the page before it creates the application window.
async function closeWeb(child,stillOwned){
 const {windowIndex}=require('./exe-icon.cjs');
 for(let i=0;i<50;i++){
  if(child.exitCode!==null||!stillOwned())return;
  if(windowIndex([{pid:child.pid,path:'web'}]).has('web'))break;
  await new Promise(resolve=>setTimeout(resolve,100))
 }
 if(child.exitCode===null&&stillOwned())requestClose([child.pid])
}
module.exports.closeWeb=closeWeb;
