'use strict';
// Windows x64 IP_ADAPTER_ADDRESSES_LH. Pointers stay inside the caller's buffer.
function decode(buf,base){
 const rows=[];
 function ptr(i){
  const raw=buf.readBigUInt64LE(i);
  if(!raw)return -1;
  const n=Number(raw-BigInt(base));
  if(!Number.isSafeInteger(n)||n<0||n>=buf.length)throw Error('Адрес за пределами буфера Windows');
  return n
 }
 function str(o,wide=false){
  if(o<0)return '';
  let end=o;
  while(end<buf.length-1&&(wide?buf.readUInt16LE(end):buf[end]))end+=wide?2:1;
  return buf.toString(wide?'utf16le':'ascii',o,end)
 }
 function* list(start){
  const seen=new Set();
  for(let p=start;p>=0;p=ptr(p+8)){
   if(seen.has(p)||p+16>buf.length)throw Error('Ошибка списка сетевых адаптеров');
   seen.add(p);yield p
  }
 }
 function ipv4(start,unicast){
  for(const a of list(start)){
   const sa=ptr(a+16);
   if(sa<0||buf.readInt32LE(a+24)<16||buf.readUInt16LE(sa)!==2)continue;
   if(unicast&&buf.readUInt32LE(a)>=44&&buf.readInt32LE(a+40)!==4)continue;
   const b=buf.subarray(sa+4,sa+8);
   if(!b[0]||b[0]===127||b[0]>=224||(b[0]===169&&b[1]===254))continue;
   return b.join('.')
  }
  return ''
 }
 for(const p of list(0)){
  if(buf.readUInt32LE(p)<112)continue;
  const type=buf.readUInt32LE(p+100),up=buf.readUInt32LE(p+104)===1;
  const id=str(ptr(p+16)).toLowerCase(),name=str(ptr(p+72),true);
  if(!name||!id)continue;
  rows.push({id,name,type,up,index:buf.readUInt32LE(p+4),ip:ipv4(ptr(p+24),true),dns:ipv4(ptr(p+48),false)})
 }
 return rows
}
let getAdapters,clearBuffer;
function adapters(){
 const koffi=require('./native-local.cjs');
 getAdapters??=koffi.load('iphlpapi.dll').func('uint32 GetAdaptersAddresses(uint32,uint32,void*,void*,void*)');
 // Koffi 2.14 address() accepts native pointers only. memset returns the same
 // backing address as an external pointer while buf owns its lifetime.
 clearBuffer??=koffi.load('msvcrt.dll').func('void *memset(void*, int, size_t)');
 const size=new Uint32Array([32768]);
 for(let tries=0;tries<4;tries++){
  if(!size[0]||size[0]>8*1024*1024)break;
  const buf=Buffer.alloc(size[0]);
  const native=clearBuffer(buf,0,buf.length);
  const code=getAdapters(2,6,null,native,size);
  if(code===111)continue;
  if(code===232)return [];
  if(code!==0)throw Error('Ошибка сетевых адаптеров Windows '+code);
  return decode(buf,koffi.address(native))
 }
 throw Error('Не удалось получить сетевые адаптеры')
}
function select(rows,id=''){
 const options=rows.filter(a=>a.type===71);
 const live=options.filter(a=>a.up&&a.ip);
 const selected=id?options.find(a=>a.id===id):live.length===1?live[0]:null;
 let error='';
 if(!selected||!selected.up||!selected.ip)error=!id&&live.length>1?'Выберите адаптер Wi-Fi в разделе «Серверы».':'Нет подключения Wi-Fi с IPv4. Ожидание сети.';
 else if(!selected.dns)error='У Wi-Fi нет доступного IPv4-адреса DNS. Проверьте настройки адаптера.';
 return {options,selected:error?null:selected,error}
}
function inspect(id,read=adapters){
 try{return select(read(),id)}catch(e){return {options:[],selected:null,error:'Не удалось проверить Wi-Fi. '+e.message}}
}
function key(w){return w?JSON.stringify([w.id,w.index,w.name,w.ip,w.dns]):''}
module.exports={adapters,decode,select,inspect,key};
