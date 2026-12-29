'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const {token,linkMatches}=require('./shortcut-launch.cjs');
const key=t=>t.id===1?'@browser':t.path.toLowerCase();
const original=t=>t.web?t.web.name:t.id===1?'Ungoogled Chromium':path.win32.basename(t.path).replace(/\.exe$/i,'');
function validName(s){
 if(typeof s!=='string'||!s.trim())throw Error('Введите название приложения.');
 if(s.length>251)throw Error('Название слишком длинное. Допустим 251 символ.');
 if(/[\x00-\x1f<>:"/\\|?*]/.test(s))throw Error('Для ярлыка Windows уберите символы < > : " / \\ | ? *');
 if(s.trim()!==s||s.endsWith('.'))throw Error('Уберите пробелы по краям и точку в конце.');
 if(/^(?:con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i.test(s))throw Error('Это имя зарезервировано Windows. Выберите другое.');
 return s
}
class AppNames{
 constructor(root){
  this.file=path.join(root,'app-names.json');this.names=new Map();
  if(fs.existsSync(this.file)){
   const raw=JSON.parse(fs.readFileSync(this.file,'utf8'));
   for(const [k,name] of Object.entries(raw)){try{this.names.set(k,validName(name))}catch{}}
  }
 }
 get(t){return this.names.get(key(t))||original(t)}
 set(t,value){
  const name=value===null?original(t):validName(value);
  const names=new Map(this.names);
  if(name===original(t))names.delete(key(t));else names.set(key(t),name);
  const temp=this.file+'.'+randomUUID()+'.tmp';
  try{fs.writeFileSync(temp,JSON.stringify(Object.fromEntries(names),null,2),{encoding:'utf8',flag:'wx'});fs.renameSync(temp,this.file)}
  finally{fs.rmSync(temp,{force:true})}
  this.names=names;return name
 }
}
function createShortcut(shell,desk,exe,t,name,appIcon){
 const icon=appIcon||t?.path||path.join(__dirname,'icon.ico');
 const label=validName(name),target=path.join(desk,label+'.lnk');
 const args=t?token(t):'';
 const conflict='На рабочем столе уже есть другой ярлык «'+label+'». Измените имя приложения или существующего ярлыка.';
 if(fs.existsSync(target)){
  let link;try{link=shell.readShortcutLink(target)}catch{}
  if(link?.target?.toLowerCase()!==exe.toLowerCase()||(t?!linkMatches(link.args,t):!!(link.args||'')))return conflict;
  
  if(!shell.writeShortcutLink(target,'update',{target:exe,cwd:path.dirname(exe),args,icon,iconIndex:0}))throw Error('Не удалось обновить ярлык.');
  return 'Значок ярлыка обновлён'
 }
 const temp=path.join(desk,'.pl-'+randomUUID()+'.lnk');
 try{
  if(!shell.writeShortcutLink(temp,'create',{target:exe,cwd:path.dirname(exe),args,icon,iconIndex:0}))throw Error('Не удалось создать ярлык.');
  fs.copyFileSync(temp,target,fs.constants.COPYFILE_EXCL)
 }catch(e){if(e.code==='EEXIST')return conflict;throw e}
 finally{fs.rmSync(temp,{force:true})}
 return 'Ярлык «'+label+'» создан на рабочем столе'
}
module.exports={AppNames,validName,original,createShortcut};
