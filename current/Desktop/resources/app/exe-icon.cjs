'use strict';
// Render icon resources without launching the application. Windows x64 only.
let functions;
function bindings(){
 const k=require('./native-local.cjs'),u=k.load('user32.dll'),g=k.load('gdi32.dll');
 return {
  first:u.func('void *GetTopWindow(void*)'),
  next:u.func('void *GetWindow(void*,uint32)'),
  visible:u.func('int IsWindowVisible(void*)'),
  owner:u.func('uint32 GetWindowThreadProcessId(void*,void*)'),
  classIcon:u.func('uint64 GetClassLongPtrW(void*,int)'),
  message:u.func('intptr_t SendMessageTimeoutW(void*,uint32,uintptr_t,intptr_t,uint32,uint32,void*)'),
  extract:u.func('uint32 PrivateExtractIconsW(void*,int,int,int,void*,void*,uint32,uint32)'),
  release:u.func('int DestroyIcon(uint64)'),
  draw:u.func('int DrawIconEx(void*,int,int,uint64,int,int,uint32,void*,uint32)'),
  dc:g.func('void *CreateCompatibleDC(void*)'),free:g.func('int DeleteDC(void*)'),
  dib:g.func('void *CreateDIBSection(void*,void*,uint32,void*,void*,uint32)'),
  select:g.func('void *SelectObject(void*,void*)'),remove:g.func('int DeleteObject(void*)'),
  fill:g.func('int PatBlt(void*,int,int,int,int,uint32)'),
  read:g.func('int GetDIBits(void*,void*,uint32,uint32,void*,void*,uint32)')
 };
}
// Two backgrounds recover opacity even for older icons with a separate mask.
function composite(black,white){
 let visible=false;
 for(let i=0;i<black.length;i+=4){
  const alpha=Math.min(255,255-white[i]+black[i]);
  black[i+3]=alpha;
  if(alpha)visible=true;
  for(let j=i;j<i+3;j++)black[j]=Math.min(alpha,black[j]);
 }
 return visible?black:null
}
function extract(file,n,f){
 const name=Buffer.from(file+'\0','utf16le'),handle=Buffer.alloc(8),id=Buffer.alloc(4);
 if(f.extract(name,0,n,n,handle,id,1,0)!==1)return null;
 const icon=handle.readBigUInt64LE();
 if(!icon)return null;
 try{return renderIcon(icon,n,f)}finally{f.release(icon)}
}
function renderIcon(icon,n,f){
 let dc,bmp,old;
 try{
  dc=f.dc(null);if(!dc)return null;
  const header=Buffer.alloc(44);
  header.writeUInt32LE(40);header.writeInt32LE(n,4);header.writeInt32LE(-n,8);
  header.writeUInt16LE(1,12);header.writeUInt16LE(32,14);
  bmp=f.dib(dc,header,0,Buffer.alloc(8),null,0);if(!bmp)return null;
  function paint(op){
   old=f.select(dc,bmp);if(!old)return null;
   if(!f.fill(dc,0,0,n,n,op)||!f.draw(dc,0,0,icon,n,n,0,null,3))return null;
   f.select(dc,old);old=null;
   const data=Buffer.alloc(n*n*4);
   return f.read(dc,bmp,0,n,data,header,0)===n?data:null
  }
  const black=paint(0x42),white=black&&paint(0xff0062);
  return white?composite(black,white):null
 }finally{
  if(old)f.select(dc,old);
  if(bmp)f.remove(bmp);
  if(dc)f.free(dc);

 }
}
function windowIndex(processes,f){
 const out=new Map();
 try{
  f??=functions??=bindings();
  const names=new Map(processes.map(p=>[p.pid,p.path]));
  const id=new Uint32Array(1);
  let i=0;
  for(let h=f.first(null);h&&i++<4096;h=f.next(h,2)){
   if(!f.visible(h)||!f.owner(h,id))continue;
   const path=names.get(id[0]);
   if(path&&!out.has(path))out.set(path,{h,pid:id[0]});
  }
 }catch{}
 return out
}
function windowPixels(entry,n,f){
 const id=new Uint32Array(1),result=Buffer.alloc(8);
 if(!f.owner(entry.h,id)||id[0]!==entry.pid)return null;
 // These handles belong to the other application.
 for(const kind of [1,2]){
  result.fill(0);
  const ok=f.message(entry.h,0x7f,kind,0,0x22,40,result);
  const icon=(ok&&result.readBigUInt64LE())||f.classIcon(entry.h,kind===1?-14:-34);
  if(icon){
   const data=renderIcon(icon,n,f);
   if(data)return data
  }
  if(!ok)break;
 }
 return null
}
async function readIcon(electron,file,forShortcut=false,entry=null){
 const {app,nativeImage}=electron;
 if(process.platform==='win32'&&process.arch==='x64'&&/\.exe$/i.test(file)){
  const frame=await require('./icon-resource.cjs').bestFrame(file).catch(()=>null);
  if(frame&&(frame.size>=48||!entry))try{
   const n=frame.size;
   if(frame.png){
    const png=nativeImage.createFromBuffer(frame.png);
    if(!png.isEmpty())return png;
   }
   const data=extract(file,n,functions??=bindings());
   if(data){
    const im=nativeImage.createFromBitmap(data,{width:n,height:n});
    if(!im.isEmpty())return im
   }
  }catch{}
  if(entry)try{
   const pixels=windowPixels(entry,32,functions??=bindings());
   if(pixels){
    const image=nativeImage.createFromBitmap(pixels,{width:32,height:32});
    if(!image.isEmpty())return image;
   }
  }catch{}
  for(const size of [48,32,16]){
   try{
    const pixels=extract(file,size,functions??=bindings());
    if(pixels){
     const image=nativeImage.createFromBitmap(pixels,{width:size,height:size});
     if(!image.isEmpty())return image;
    }
   }catch{break}
  }
 }
 for(const size of ['normal','large','small']){
  try{
   const image=await app.getFileIcon(file,{size});
   if(!image.isEmpty())return nativeImage.createFromBuffer(image.toPNG());
  }catch{}
 }
 return null
}
module.exports={readIcon,extract,composite,windowIndex,windowPixels};
