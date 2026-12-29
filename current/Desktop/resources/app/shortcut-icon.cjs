'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const sizes=[256,128,96,64,48,40,32,24,20,16];

// Windows NativeImage bitmaps contain premultiplied BGRA pixels.
function overlay(base,mark,n,w){
 if(base.length!==4*n*n||mark.length!==4*w*w)throw Error('Не удалось получить пиксели значка.');
 for(let y=0;y<w;y++)for(let x=0;x<w;x++){
  const i=4*(y*w+x),j=4*((n-w+y)*n+n-w+x),remain=1-mark[i+3]/255;
  for(let c=0;c<4;c++)base[j+c]=Math.min(255,mark[i+c]+Math.round(base[j+c]*remain));
 }
 return base;
}
function build(nativeImage,images,badge){
 const header=Buffer.alloc(6+16*sizes.length),data=[header];
 header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4);
 let offset=header.length;
 const pixels=(img,n)=>{
  const {width,height}=img.getSize(),scale=n/Math.max(width,height);
  const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
  const data=img.resize({width:w,height:h,quality:'best'}).toBitmap();
  if(w===n&&h===n)return data;
  const result=Buffer.alloc(n*n*4),left=Math.floor((n-w)/2),top=Math.floor((n-h)/2);
  for(let y=0;y<h;y++)data.copy(result,4*((top+y)*n+left),y*w*4,(y+1)*w*4);
  return result
 };
 sizes.forEach((n,index)=>{
  const w=Math.max(8,Math.round(n*.40));
  const img=images.find(im=>im.getSize().width>=n)||images.at(-1);
  const bitmap=overlay(pixels(img,n),pixels(badge,w),n,w);
  const png=nativeImage.createFromBitmap(bitmap,{width:n,height:n}).toPNG();
  if(!png.length)throw Error('Не удалось сохранить значок.');
  const j=6+16*index;
  header[j]=header[j+1]=n%256;
  header.writeUInt16LE(1,j+4);header.writeUInt16LE(32,j+6);
  header.writeUInt32LE(png.length,j+8);header.writeUInt32LE(offset,j+12);
  data.push(png);offset+=png.length;
 });
 return Buffer.concat(data);
}
async function shortcutIcon({app,nativeImage},file,badgePath=path.join(__dirname,'shortcut-badge.png'),webIcon){
 let image;
 if(webIcon&&fs.existsSync(webIcon))image=nativeImage.createFromBuffer(fs.readFileSync(webIcon));
 if(!image||image.isEmpty())image=await require('./exe-icon.cjs').readIcon({app,nativeImage},file,true);
 const images=image?[image]:[];
 if(!images.length)throw Error('Не удалось загрузить значок приложения. Проверьте путь к программе.');
 const badge=nativeImage.createFromBuffer(fs.readFileSync(badgePath));
 const bytes=build(nativeImage,images,badge);
 const dir=path.join(app.getPath('userData'),'ShortcutIcons');
 fs.mkdirSync(dir,{recursive:true});
 const target=path.join(dir,createHash('sha256').update('pl-badge-v2:').update(path.basename(badgePath)).update(bytes).digest('hex').slice(0,32)+'.ico');
 if(!fs.existsSync(target)||!fs.readFileSync(target).equals(bytes)){
  const tmp=target+'.'+process.pid+'.tmp';
  try{fs.writeFileSync(tmp,bytes);fs.renameSync(tmp,target)}
  finally{fs.rmSync(tmp,{force:true})}
 }
 return target;
}
module.exports={shortcutIcon,overlay};
