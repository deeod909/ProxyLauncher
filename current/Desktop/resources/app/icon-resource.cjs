'use strict';
// Read only the first icon group's directory and its largest square frame.
const fs=require('node:fs/promises');
async function bestFrame(file){
 const f=await fs.open(file,'r');
 try{
  const read=async(pos,size)=>{
   if(size<0||size>1048576||pos<0)throw Error('Invalid icon');
   const b=Buffer.alloc(size);
   if((await f.read(b,0,size,pos)).bytesRead!==size)throw Error('Short read');
   return b
  };
  const dos=await read(0,64);
  if(dos.readUInt16LE()!==0x5a4d)return null;
  const pe=dos.readUInt32LE(60),h=await read(pe,24);
  if(h.readUInt32LE()!==0x4550)return null;
  const count=h.readUInt16LE(6),opt=h.readUInt16LE(20);
  if(count>96)return null;
  const table=await read(pe+24,opt+40*count);
  const base=table.readUInt32LE(table.readUInt16LE()===0x20b?128:112);
  if(!base)return null;
  function offset(addr){
   for(let i=opt;i<table.length;i+=40){
    const j=addr-table.readUInt32LE(i+12);
    if(j>=0&&j<table.readUInt32LE(i+16))return table.readUInt32LE(i+20)+j
   }
   throw Error('Missing section')
  }
  const root=offset(base);
  async function child(dir,id,leaf=false){
   const head=await read(root+dir,16),n=head.readUInt16LE(12)+head.readUInt16LE(14);
   const entries=await read(root+dir+16,n*8);
   for(let i=0;i<n*8;i+=8){
    if(id!==null&&entries.readUInt32LE(i)!==id)continue;
    const ref=entries.readUInt32LE(i+4);
    if(!!(ref>>>31)===leaf)break;
    return ref&0x7fffffff
   }
   throw Error('Missing resource')
  }
  async function resource(type,id){
   const ref=await child(await child(await child(0,type),id),null,true);
   const desc=await read(root+ref,16);
   return read(offset(desc.readUInt32LE()),desc.readUInt32LE(4))
  }
  const group=await resource(14,null);
  let best;
  for(let i=0;i<group.readUInt16LE(4);i++){
   const j=6+14*i,size=group[j]||256,bpp=group.readUInt16LE(j+6);
   if(size!==(group[j+1]||256)||best&&(best.size>size||best.size===size&&best.bpp>=bpp))continue;
   best={size,bpp,id:group.readUInt16LE(j+12)}
  }
  if(!best)return null;
  const data=await resource(3,best.id);
  if(data.length>=24&&data.readUInt32BE()===0x89504e47&&data.readUInt32BE(16)===best.size&&data.readUInt32BE(20)===best.size)best.png=data;
  return best
 }finally{await f.close()}
}
module.exports={bestFrame}
