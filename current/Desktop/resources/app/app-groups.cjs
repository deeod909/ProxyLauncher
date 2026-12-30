'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const key=s=>s.normalize('NFC').toLowerCase();
const appKey=p=>'a:'+p.toLowerCase(),folderKey=id=>'f:'+id;
class Groups{
 constructor(root){
  this.file=path.join(root,'app-layout.json');this.list=[];this.order=[];
  try{
   const data=fs.existsSync(this.file)?JSON.parse(fs.readFileSync(this.file,'utf8')):{groups:fs.existsSync(path.join(root,'app-groups.json'))?JSON.parse(fs.readFileSync(path.join(root,'app-groups.json'),'utf8')):[],order:[]};
   if(!Array.isArray(data.groups)||!Array.isArray(data.order)||data.order.some(x=>typeof x!=='string')||data.groups.some(g=>typeof g?.id!=='string'||typeof g.name!=='string'||!Array.isArray(g.members)||g.members.some(m=>typeof m!=='string')))throw Error();
   this.list=data.groups;this.order=data.order
  }catch{this.invalid=true}
 }
 snapshot(){return {groups:this.list,order:this.order}}
 persist(groups,order){
  if(JSON.stringify([groups,order])===JSON.stringify([this.list,this.order]))return;
  const tmp=this.file+'.'+randomUUID()+'.tmp';
  try{fs.writeFileSync(tmp,JSON.stringify({groups,order}),{flag:'wx'});fs.renameSync(tmp,this.file)}
  finally{fs.rmSync(tmp,{force:true})}
  this.list=groups;this.order=order
 }
 normalize(groups,order,items){
  const paths=items.map(t=>t.path.toLowerCase()),allowed=new Set(paths),seen=new Set(),replacements=new Map(),keep=[];
  for(const g of groups){
   const members=[...new Set(g.members.map(p=>p.toLowerCase()))].filter(p=>allowed.has(p)&&!seen.has(p));
   if(members.length<2){replacements.set(folderKey(g.id),members.map(appKey));continue}
   members.forEach(p=>seen.add(p));keep.push({...g,members})
  }
  const valid=[...keep.map(g=>folderKey(g.id)),...paths.filter(p=>!seen.has(p)).map(appKey)],validSet=new Set(valid);
  const ordered=[...new Set([...order.flatMap(k=>replacements.get(k)||[k]),...valid])].filter(k=>validSet.has(k));
  return {groups:keep,order:ordered}
 }
 sync(items){
  if(this.invalid)return;
  const next=this.normalize(this.list,this.order,items);this.persist(next.groups,next.order)
 }
 change(action,items){
  if(this.invalid)throw Error('Проверьте файл app-layout.json. Старые данные сохранены.');
  this.sync(items);
  const {op,id}=action,old=this.list.find(g=>g.id===id);
  if(id&&!old)throw Error('Папка уже удалена');
  let next=this.list.map(g=>({...g,members:[...g.members]})),order=[...this.order];
  const removeFromFolders=(paths,except)=>{next=next.map(g=>g.id===except?g:{...g,members:g.members.filter(p=>!paths.has(p))})};
  if(op==='remove'&&old){
   next=next.filter(g=>g.id!==id);order=order.flatMap(k=>k===folderKey(id)?old.members.map(appKey):[k])
  }else if(op==='save'){
   const name=typeof action.name==='string'?action.name.trim():'';
   if(!name||name.length>48||/[\x00-\x1f]/.test(name))throw Error('Введите название до 48 символов');
   if(['все','без папки','без группы'].includes(key(name))||this.list.some(g=>g!==old&&key(g.name)===key(name)))throw Error('Это название уже используется');
   if(!Array.isArray(action.members))throw Error('Проверьте список приложений');
   const byId=new Map(items.map(t=>[t.id,t.path.toLowerCase()])),ids=[...new Set(action.members)],members=ids.map(i=>byId.get(i));
   if(members.some(p=>!p))throw Error('Список приложений изменился');
   if(!old&&members.length<2)throw Error('Выберите минимум два приложения');
   const group={id:old?.id||randomUUID(),name,members};
   removeFromFolders(new Set(members),id);
   next=old?next.map(g=>g.id===id?group:g):[...next,group];
   if(!old){const at=order.indexOf(appKey(members[0]));if(at>=0)order.splice(at,1,folderKey(group.id));else order.push(folderKey(group.id))}
  }else if(op==='assign'){
   const item=items.find(t=>t.id===action.item);
   if(!item||!Array.isArray(action.groups)||action.groups.length>1||action.groups.some(id=>!this.list.some(g=>g.id===id)))throw Error('Приложение или папка недоступны');
   const file=item.path.toLowerCase(),dest=action.groups[0];
   removeFromFolders(new Set([file]),dest);
   next=next.map(g=>g.id===dest?{...g,members:[...new Set([...g.members,file])]}:g);
  }else if(op==='move' || op==='extract'){
   const {from,after,folder}=action;let to=action.to;
   if(typeof from!=='string'||typeof to!=='string'&&to!==null)throw Error('Некорректный порядок');
   if(op==='extract'){
    if(!next.some(g=>g.members.some(p=>appKey(p)===from)))throw Error('Приложение недоступно');
    removeFromFolders(new Set([from.slice(2)]));
    const remaining=next.find(g=>folderKey(g.id)===to);
    if(remaining?.members.length===1)to=appKey(remaining.members[0]); 
    const norm=this.normalize(next,order,items);next=norm.groups;order=norm.order;
   }
   const group=folder&&next.find(g=>g.id===folder);
   const keys=group?group.members.map(appKey):order;
   if(!keys.includes(from)||to!==null&&!keys.includes(to))throw Error('Плитка недоступна');
   if(from!==to){
    const arr=keys.filter(k=>k!==from);const idx=to===null?arr.length:arr.indexOf(to)+(after?1:0);arr.splice(idx,0,from);
    if(group)group.members=arr.map(k=>k.slice(2));else order=arr
   }
  }else throw Error('Неизвестное действие');
  const norm=this.normalize(next,order,items);this.persist(norm.groups,norm.order);return this.snapshot()
 }
}
module.exports={Groups}
