'use strict';
let activeGroup='',dragId=null,folderBusy=false,outside=false,originFolder='';
const groupList=()=>model.groups||[];
const containsApp=(g,t)=>g.members.includes(t.path.toLowerCase());
const popup=$('#groupStrip'),mini=$('#folderApps');
function inGroup(t){
 return !!query.value.trim()||!groupList().some(g=>containsApp(g,t))
}
function filterGroup(id){
 activeGroup=id;closeMenu();drawGroups();drawCards();
 if(activeGroup){mini.scrollTop=0;$('#backFolder').focus({preventScroll:true})}
}
function drawGroups(){
 const current=groupList().find(g=>g.id===activeGroup);
 if(!current)activeGroup='';
 popup.hidden=!current;
 $('#folderTitle').textContent=current?.name||'';
 $('#folderEmpty').hidden=!current||model.items.some(t=>containsApp(current,t));
}
popup.onclick=e=>{if(e.target===popup)filterGroup('')};
$('#backFolder').onclick=()=>filterGroup('');
$('#editGroup').onclick=$('#folderTitle').onclick=()=>editGroup(groupList().find(g=>g.id===activeGroup));
$('#folderEmpty').onclick=()=>$('#editGroup').click();
mini.onscroll=()=>closeMenu();
function folderCards(q,keep){
 let count=0;
 for(const g of groupList()){
  if(q&&!g.name.toLowerCase().includes(q))continue;
  const members=model.items.filter(t=>containsApp(g,t));
  let c=[...apps.children].find(x=>x.dataset.folder===g.id);
  if(!c){
   c=make('article','card folderCard');c.dataset.folder=g.id;
   const open=button('','folderOpen',()=>filterGroup(g.id));
   c.append(open);dropZone(c,()=>({folder:g.id}));apps.append(c)
  }
  const sig=JSON.stringify([g.name,members.map(t=>[t.path,t.state])]);
  if(c.signature!==sig){
   c.signature=sig;
   const preview=make('span','folderPreview');
   for(const t of members.slice(0,9))preview.append(appIcon(t.path));
   if(!members.length)preview.append(svg('FolderOpen',38));
   const label=make('span','folderName',g.name);label.title=g.name;
   c.firstChild.replaceChildren(preview,label);
   c.firstChild.title=g.name+' · '+members.length;
   c.classList.toggle('live',members.some(t=>t.state===2))
  }
  keep.add(c);count++
 }
 return count
}
function dragEnd(){
 dragId=null;outside=false;originFolder='';popup.classList.remove('dragOutside');
 document.querySelectorAll('.dragSource,.folderTarget').forEach(c=>c.classList.remove('dragSource','folderTarget'))
}
function draggableCard(c,t){
 c.draggable=true;
 c.addEventListener('dragstart',e=>{
  if(folderBusy||(!activeGroup&&query.value.trim())||e.target!==c){e.preventDefault();return}
  dragId=t.id;originFolder=activeGroup;e.dataTransfer.setData('application/x-pl-card',String(t.id));e.dataTransfer.effectAllowed='move';c.classList.add('dragSource')
 });
 c.addEventListener('dragend',dragEnd);
 dropZone(c,()=>({item:t.id}))
}
document.addEventListener('dragover',e=>{
 if(!originFolder||dragId===null)return;
 const r=$('#folderWindow').getBoundingClientRect();
 if(!outside&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)){
  outside=true;popup.classList.add('dragOutside')
 }
 if(outside){e.preventDefault();e.dataTransfer.dropEffect='move'}
},true);
document.addEventListener('drop',e=>{
 if(dragId!==null&&outside){
  e.preventDefault();e.stopImmediatePropagation();
  const target=e.target.closest('.folderCard');
  finishDrop(target?{folder:target.dataset.folder}:{})
 }
},true);
function dropZone(c,target){
 c.addEventListener('dragover',e=>{
  if(dragId===null||target().item===dragId||originFolder&&!outside||outside&&!target().folder)return;
  e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';
  c.classList.add('folderTarget')
 });
 c.addEventListener('dragleave',e=>{if(!c.contains(e.relatedTarget))c.classList.remove('folderTarget')});
 c.addEventListener('drop',e=>{
  if(dragId===null||target().item===dragId||originFolder)return;
  e.preventDefault();e.stopPropagation();finishDrop(target())
 })
}
async function finishDrop(dest){
 const from=dragId;dragEnd();folderBusy=true;
 try{
  let name='Новая папка',i=2;
  while(groupList().some(g=>g.name.toLowerCase()===name.toLowerCase()))name='Новая папка '+i++;
  const result=await api.groups(dest.item?{op:'save',name,members:[dest.item,from]}:{op:'assign',item:from,groups:dest.folder?[dest.folder]:[]});
  if(result.error)throw Error(result.error);
  model.groups=result.groups;filterGroup('');
  const id=dest.folder||(dest.item&&result.groups.at(-1).id);
  const card=id?[...apps.children].find(x=>x.dataset.folder===id):document.getElementById('app'+from);
  card?.scrollIntoView({block:'nearest'});
  if(card&&!noMotion&&!reduced.matches)card.animate([{transform:'scale(.84)',opacity:.55},{transform:'scale(1.035)',offset:.65},{transform:'scale(1)',opacity:1}],{duration:390,easing:'ease-out'})
 }catch(err){toast(err.message)}finally{folderBusy=false}
}
function groupRows(rows){
 const list=make('div','groupList');
 for(const [id,label,checked,detail] of rows){
  const line=make('label'),box=make('input'),text=make('span','',label);
  box.type='checkbox';box.checked=checked;box.value=id;
  if(detail)text.append(make('small','',detail));
  line.title=detail||label;line.append(box,text);list.append(line)
 }
 return list
}
function checkedGroups(list){return [...list.querySelectorAll(':checked')].map(x=>x.value)}
async function changeGroups(action,submit,error){
 if(submit.disabled)return;
 submit.disabled=true;
 try{
  const result=await api.groups(action);
  if(result.error)throw Error(result.error);
  model.groups=result.groups;
  if(!submit.isConnected)return;
  dismiss();
  if(action.op==='save'){
   query.value='';filterGroup(action.id||result.groups.at(-1).id)
  }else filterGroup(action.op==='remove'?'':activeGroup)
 }catch(e){error.textContent=e.message;submit.disabled=false}
}
function chooseGroups(t){
 if(!groupList().length)return editGroup(null,t);
 panel('groups','Папка приложения','groupPanel');
 const list=groupRows([['','Без папки',!groupList().some(g=>containsApp(g,t))],...groupList().map(g=>[g.id,g.name,containsApp(g,t)])]);
 for(const box of list.querySelectorAll('input')){box.type='radio';box.name='folder'}
 const error=make('p','nwError'),bar=make('div','row');
 const save=button('Сохранить','primary',()=>changeGroups({op:'assign',item:t.id,groups:checkedGroups(list).filter(Boolean)},save,error));
 bar.append(button('Новая папка','groupNew',()=>editGroup(null,t),'Plus'),save);
 modal.append(make('b','',displayName(t)),list,error,bar)
}
function editGroup(group=null,initial=null){
 panel('groups',group?'Изменить папку':'Новая папка','groupPanel');
 const name=make('input','nwInput');name.placeholder='Название папки';name.setAttribute('aria-label',name.placeholder);
 name.maxLength=48;name.value=group?.name||'';
 const list=groupRows(model.items.map(t=>[t.id,displayName(t),group?containsApp(group,t):initial?.id===t.id,appName(t.path)+'.exe']));
 const error=make('p','nwError'),bar=make('div','row');
 error.role='alert';
 const save=button(group?'Сохранить':'Создать','primary',()=>changeGroups({op:'save',id:group?.id,name:name.value,members:checkedGroups(list).map(Number)},save,error));
 if(group)bar.append(button('Удалить','groupDelete',()=>{
  panel('groups','Удалить папку?','groupPanel');
  const msg=make('p','nwError'),actions=make('div','row');
  const remove=button('Удалить папку','primary danger',()=>changeGroups({op:'remove',id:group.id},remove,msg));
  actions.append(button('Назад','secondary',()=>editGroup(group)),remove);
  modal.append(make('p','','Приложения из папки «'+group.name+'» и их ярлыки сохранятся.'),msg,actions)
 },'Trash2'));
 bar.append(button('Отмена','secondary',dismiss),save);
 modal.append(name);
 if(model.items.length)modal.append(list);
 modal.append(error,bar);
 name.oninput=()=>{save.disabled=!name.value.trim();error.textContent=''};
 name.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)save.click()};
 name.oninput();name.focus();name.select()
}
