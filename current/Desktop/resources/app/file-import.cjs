'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {parsePayload}=require('./network.cjs');
const supported=/\.(yaml|yml|json|txt)$/i;
async function readProfile(file){
 if(typeof file!=='string'||!supported.test(file))throw Error('Поддерживаются YAML, JSON и TXT');
 const h=await fs.open(file,'r');let data;
 try{const st=await h.stat();if(!st.isFile()||st.size>8388608)throw Error('Файл должен быть меньше 8 МБ');const b=Buffer.alloc(st.size+1);const {bytesRead}=await h.read(b,0,b.length,0);if(bytesRead>st.size)throw Error('Файл изменился');data=b.subarray(0,bytesRead)}finally{await h.close()}
 let text=data.toString('utf8');if(data[0]===255&&data[1]===254)text=data.subarray(2).toString('utf16le');
 const r=parsePayload(text);if(!r.nodes.length)throw Object.assign(Error(r.note||'Нет поддерживаемых серверов'),{display:true});
 return {name:path.basename(file,path.extname(file)),nodes:r.nodes,errors:r.errors,note:r.note};
}
module.exports={readProfile,supported};
