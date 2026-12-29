'use strict';
const {createHash}=require('node:crypto');
const valid=p=>typeof p==='string'&&/^[a-z]:\\[^\x00-\x1f"]+\.exe$/i.test(p)&&p.length<=511;
const token=t=>'pl-launch-'+(t.id===1?'browser':createHash('sha256').update(t.path.toLowerCase()).digest('hex'));
function parse(args,items){
 const a=Array.isArray(args)?args:[];
 for(const s of a){if(typeof s==='string'&&/^pl-launch-(?:browser|[a-f0-9]{64})$/.test(s))return {requested:true,item:items.find(t=>token(t)===s)};}
 if(a.includes('--browser'))return {requested:true,item:items.find(t=>t.id===1)};
 const i=a.findIndex(s=>typeof s==='string'&&(s==='--launch'||s.startsWith('--launch=')));
 if(i<0)return {requested:false};
 const p=a[i]==='--launch'?a[i+1]:a[i].slice(9);
 const clean=typeof p==='string'?p.replace(/^"|"$/g,''):'';
 return {requested:true,item:valid(clean)?items.find(t=>!t.web&&t.path.toLowerCase()===clean.toLowerCase()):undefined};
}
function linkMatches(args,t){const s=String(args||'').trim();if(s===token(t))return true;if(t.id===1&&s==='--browser')return true;const m=/^--launch(?:\s+|=)"([^"]+)"(?:\s+[012])?\s*$/i.exec(s);return !!m&&m[1].toLowerCase()===t.path.toLowerCase();}
module.exports={token,parse,linkMatches};
