'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const key=s=>s.normalize('NFC').toLowerCase();
class Groups{
 constructor(root){
  this.file=path.join(root,'app-groups.json');this.list=[];
  if(fs.existsSync(this.file)){
   try{
    const data=JSON.parse(fs.readFileSync(this.file,'utf8'));
    if(!Array.isArray(data)||data.some(g=>typeof g?.id!=='string'||typeof g.name!=='string'||!Array.isArray(g.members)||g.members.some(m=>typeof m!=='string')))throw Error();
    this.list=data
   }catch{this.invalid=true}
  }
 }
 change(action,items){
  if(this.invalid)throw Error('Проверьте файл app-groups.json. Старые данные сохранены.');
  const {op,id}=action;
  const old=this.list.find(g=>g.id===id);
  if(id&&!old)throw Error('Папка уже удалена');
  let next;
  if(op==='remove'&&old)next=this.list.filter(g=>g!==old);
  else if(op==='save'){
   const name=typeof action.name==='string'?action.name.trim():'';
   if(!name||name.length>48||/[\x00-\x1f]/.test(name))throw Error('Введите название до 48 символов');
   if(['все','без группы'].includes(key(name))||this.list.some(g=>g!==old&&key(g.name)===key(name)))throw Error('Это название уже используется');
   if(!Array.isArray(action.members))throw Error('Проверьте список приложений');
   const ids=new Set(action.members),members=items.filter(t=>ids.has(t.id)).map(t=>t.path.toLowerCase());
   if(members.length!==ids.size)throw Error('Список приложений изменился. Откройте папку заново.');
   const group={id:old?.id||randomUUID(),name,members};
   const selected=new Set(members);
   const others=this.list.map(g=>g===old?group:{...g,members:g.members.filter(x=>!selected.has(x)||old?.members.includes(x))});
   next=old?others:[...others,group]
  }else if(op==='assign'){
   const item=items.find(t=>t.id===action.item);
   if(!item||!Array.isArray(action.groups))throw Error('Приложение недоступно');
   const file=item.path.toLowerCase();
   next=this.list.map(g=>{
    const members=new Set(g.members);
    if(action.groups.includes(g.id))members.add(file);else members.delete(file);
    return {...g,members:[...members]}
   })
  }else throw Error('Неизвестное действие');
  const tmp=this.file+'.'+randomUUID()+'.tmp';
  try{fs.writeFileSync(tmp,JSON.stringify(next),{flag:'wx'});fs.renameSync(tmp,this.file)}
  finally{fs.rmSync(tmp,{force:true})}
  this.list=next;return next
 }
}
module.exports={Groups}
