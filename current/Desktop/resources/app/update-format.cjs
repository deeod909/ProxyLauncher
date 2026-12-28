'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),z=require('node:zlib');
const limit=320*1024*1024;
function check(ok,msg='Повреждённый пакет обновления'){if(!ok)throw Error(msg)}
function version(v){
 const m=/^(\d{1,5})\.(\d{1,5})\.(\d{1,5})(?:-(alpha|beta)\.(\d{1,5})\.(\d{1,5}))?$/.exec(v);
 check(m,'Некорректная версия');
 return [+m[1],+m[2],+m[3],m[4]==='alpha'?0:m[4]==='beta'?1:2,+m[5]||0,+m[6]||0]
}
function compare(a,b){const y=version(b);return version(a).map((x,i)=>x-y[i]).find(x=>x)||0}
function safe(name){
 check(typeof name==='string'&&/^(?:Desktop\/|Core\/|ProxyLauncher\.exe$)/.test(name)&&name.length<230&&name.split('/').every(x=>/^[a-zA-Z0-9_@+.-]+$/.test(x)&&!x.endsWith('.')&&!/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(x)),'Недопустимый путь в пакете');
 return name
}
function target(root,name){
 let p=root;
 for(const x of safe(name).split('/')){
  p=path.join(p,x);
  try{check(!fs.lstatSync(p).isSymbolicLink(),'Ссылка в пути обновления')}catch(e){if(e.code!=='ENOENT')throw e}
 }
 return p
}
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function unpack(file,current,keys,write){
 check(fs.statSync(file).size<=limit,'Превышен размер архива');
 const buf=fs.readFileSync(file);let pos=0,total=0;
 function read(name,max){
  const h=buf.subarray(pos,pos+30);
  check(h.length===30&&h.readUInt32LE()===0x04034b50&&h.readUInt16LE(8)===8&&h.readUInt16LE(6)===2048&&h.readUInt16LE(28)===0,'Нужен подписанный ZIP ProxyLauncher');
  const n=h.readUInt16LE(26),size=h.readUInt32LE(22),len=h.readUInt32LE(18);
  pos+=30;check(buf.toString('utf8',pos,pos+n)===name&&size<=max&&pos+n+len<=buf.length);
  pos+=n;const b=z.inflateRawSync(buf.subarray(pos,pos+len),{maxOutputLength:Math.max(1,size)});pos+=len;
  check(b.length===size);return b
 }
 const {body,signature}=JSON.parse(read('release.json',1048576));
 check(keys.some(key=>crypto.verify(null,Buffer.from(body),key,Buffer.from(signature,'base64'))),'Подпись обновления не подтверждена');
 const m=JSON.parse(body);
 check(m.product==='ProxyLauncher-win-x64'&&m.from===current,'Пакет предназначен для другой версии ProxyLauncher');
 check(compare(m.version,current)>0,'Эта версия уже установлена или устарела');
 check(m.files.length>0&&m.files.length<5000&&typeof m.notes==='string');
 const names=new Set();
 for(const item of m.files){
  const name=safe(item.name);check(!names.has(name.toLowerCase()));names.add(name.toLowerCase());
  total+=item.size;check(Number.isSafeInteger(item.size)&&item.size>=0&&total<=700*1024*1024);
  const b=read(name,item.size);check(b.length===item.size&&hash(b)===item.sha256,'Контрольная сумма не совпала');
  if(name==='Desktop/resources/app/package.json')check(JSON.parse(b).version===m.version);
  write?.(name,b);
 }
 check(names.has('desktop/resources/app/package.json')&&buf.readUInt32LE(pos)===0x02014b50&&buf.readUInt32LE(buf.length-22)===0x06054b50&&buf.readUInt32LE(buf.length-6)===pos);
 return m
}
module.exports={unpack,compare,version,target,hash,limit,check}
