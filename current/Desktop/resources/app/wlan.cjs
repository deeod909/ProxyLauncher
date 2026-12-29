'use strict';
const {randomUUID}=require('node:crypto');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function check(code){
 if(!code)return;
 const msg={5:'Windows запретила доступ к Wi-Fi. Проверьте разрешение на определение местоположения для классических приложений.',1062:'Служба автонастройки WLAN остановлена.',1060:'Служба WLAN не установлена.',1722:'Служба WLAN недоступна.',5023:'Проверьте, включён ли Wi-Fi.',0x80342002:'Включите Wi-Fi и выключите режим полёта.'};
 throw Object.assign(Error(msg[code]||'Ошибка Wi-Fi в Windows ('+code+')'),{wlanCode:code})
}
function guid(b){
 const h=b.toString('hex');
 return '{'+[b.readUInt32LE().toString(16).padStart(8,'0'),b.readUInt16LE(4).toString(16).padStart(4,'0'),b.readUInt16LE(6).toString(16).padStart(4,'0'),h.slice(16,20),h.slice(20)].join('-')+'}'
}
const wide=b=>b.toString('utf16le').split('\0')[0];
function parse(b){
 const rows=[];const count=b.readUInt32LE();
 if(count>4096||8+628*count>b.length)throw Error('Некорректный список сетей');
 for(let i=0;i<count;i++){
  const p=8+i*628,len=b.readUInt32LE(p+512);
  if(!len||len>32||b.readUInt32LE(p+548)!==1)continue;
  const flags=b.readUInt32LE(p+620),raw=b.subarray(p+516,p+516+len);
  const ssid=raw.toString('utf8').replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'�');
  rows.push({ssid,raw:raw.toString('hex'),connected:!!(flags&1),profile:flags&2?wide(b.subarray(p,p+512)):'',signal:Math.min(100,b.readUInt32LE(p+604)),secure:!!b.readUInt32LE(p+608),usable:!!b.readUInt32LE(p+556)})
 }
 return rows.sort((a,b)=>Number(b.connected)-Number(a.connected)||b.signal-a.signal)
}
function native(){
 const k=require('./native-local.cjs'),dll=k.load('wlanapi.dll');
 const open=dll.func('uint32 WlanOpenHandle(uint32,void*,void*,_Out_ void**)'),close=dll.func('uint32 WlanCloseHandle(void*,void*)');
 const enumerate=dll.func('uint32 WlanEnumInterfaces(void*,void*,_Out_ void**)'),free=dll.func('void WlanFreeMemory(void*)');
 const scan=dll.func('uint32 WlanScan(void*,void*,void*,void*,void*)'),get=dll.func('uint32 WlanGetAvailableNetworkList(void*,void*,uint32,void*,_Out_ void**)');
 const params=k.struct({mode:'uint32',profile:'str16',ssid:'void *',bssid:'void *',type:'uint32',flags:'uint32'});
 const join=dll.func('WlanConnect','uint32',['void *','void *',k.pointer(params),'void *']);
 // Copy into V8-owned storage. Never expose an external ArrayBuffer to Electron.
 const copy=k.load('msvcrt.dll').func('void *memcpy(void*,void*,size_t)');
 if(k.sizeof(params)!==40||k.sizeof('void *')!==8)throw Error('Требуется Windows x64');
 function read(fn,args,size,limit=4096){
  const out=[null];check(fn(...args,out));
  if(!out[0])throw Error('Windows не вернула список WLAN');
  try{
   const header=Buffer.alloc(8);copy(header,out[0],8);
   const n=header.readUInt32LE();
   if(n>limit)throw Error('Слишком много записей WLAN');
   const buf=Buffer.alloc(8+n*size);copy(buf,out[0],buf.length);return buf
  }finally{free(out[0])}
 }
 return {async session(fn){
  const h=[null];check(open(2,null,Buffer.alloc(4),h));
  try{
   const b=read(enumerate,[h[0],null],532,256),adapters=[];
   for(let i=8;i<b.length;i+=532){
    const ptr=b.subarray(i,i+16);
    adapters.push({id:guid(ptr),name:wide(b.subarray(i+16,i+528)),scan:()=>check(scan(h[0],ptr,null,null,null)),list:()=>parse(read(get,[h[0],ptr,0,null],628)),join:profile=>check(join(h[0],ptr,{mode:0,profile,ssid:null,bssid:null,type:1,flags:0},null))})
   }
   return await fn(adapters)
  }finally{close(h[0],null)}
 }}
}
function controller(provider=native(),wait=sleep){
 let busy=false;
 const choices=new Map();
 return async(op,key,id)=>{
  if(busy)throw Error('Подождите завершения операции Wi-Fi.');
  busy=true;
  try{return await provider.session(async all=>{
   const adapters=all.filter(a=>!id||a.id===id);
   if(!adapters.length)throw Error(id?'Выбранный адаптер недоступен. Проверьте выбор в разделе «Серверы».':'Адаптер Wi-Fi не найден. Проверьте, включён ли он.');
   if(op==='wlanJoin'){
    const entry=choices.get(key),a=adapters.find(x=>x.id===entry?.id);
    if(!a||!entry.profile||!a.list().some(x=>x.raw===entry.raw&&x.profile===entry.profile&&x.usable))throw Error('Сеть недоступна. Обновите список.');
    a.join(entry.profile);
    for(let i=0;i<25;i++){await wait(600);if(a.list().some(x=>x.connected&&x.raw===entry.raw&&x.profile===entry.profile))return true}
    throw Error('Windows не подтвердила подключение. Проверьте сеть в параметрах Windows.')
   }
   choices.clear();const ok=[],errors=[],rows=[];
   // Read cached entries first to check WLAN access before requesting an active scan.
   let denied;
   for(const a of adapters)try{a.list();a.scan();ok.push(a)}catch(e){
    if(e.wlanCode===5){denied=e;break}
    errors.push(e.message)
   }
   if(denied)throw denied;
   if(ok.length)await wait(4000);
   for(const a of ok)try{
    for(const entry of a.list()){
     const key=randomUUID();choices.set(key,{...entry,id:a.id});
     rows.push({key,ssid:entry.ssid,signal:entry.signal,connected:entry.connected,secure:entry.secure,saved:!!entry.profile&&entry.usable,adapter:adapters.length>1?a.name:''})
    }
   }catch(e){errors.push(e.message)}
   return {rows,warning:[...new Set(errors)].join(' ')}
  })}finally{busy=false}
 }
}
module.exports={controller,native,parse,guid,check}
