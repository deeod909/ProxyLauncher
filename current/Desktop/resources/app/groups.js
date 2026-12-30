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
  const byPath=new Map(model.items.map(t=>[t.path.toLowerCase(),t]));
  const members=g.members.map(p=>byPath.get(p)).filter(Boolean);
  let c=[...apps.children].find(x=>x.dataset.folder===g.id);
  if(!c){
   c=make('article','card folderCard');c.dataset.folder=g.id;
   const open=button('','folderOpen',()=>filterGroup(g.id));
   c.append(open);draggableCard(c);apps.append(c)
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
 document.body.classList.remove('draggingCards');dragTint='';clearTargets();document.querySelectorAll('.dragSource').forEach(c=>c.classList.remove('dragSource'))
}
let dragTint='',hintCard=null,hintKind='',hintPeer=null;
const hints=['folderTarget','insertBefore','insertAfter','makeRoomBefore','makeRoomAfter'];
function clearTargets(){
 hintCard?.classList.remove(...hints);
 hintPeer?.classList.remove(...hints);
 hintCard=hintPeer=null;hintKind=''
}
function showTarget(card,kind){
 if(hintCard===card&&hintKind===kind)return;
 clearTargets();
 if(cardKey(card)===dragId)return;
 hintCard=card;hintKind=kind;
 const light=(el,cls)=>{
  el.style.setProperty('--drop-rgb',dragTint);
  el.classList.add(cls)
 };
 light(card,kind);
 if(kind==='folderTarget')return;
 // Keep both sides of a gap lit when moving across it.
 const before=kind==='insertBefore',sibling=before?'previousElementSibling':'nextElementSibling';
 let peer=card[sibling];
 while(peer?.hidden)peer=peer[sibling];
 if(!peer||cardKey(peer)===dragId)return;
 if(!card.parentNode.classList.contains('rows')&&Math.abs(peer.offsetTop-card.offsetTop)>2)return;
 hintPeer=peer;
 light(peer,before?'makeRoomAfter':'makeRoomBefore')
}
function cardKey(c){
 return c.dataset.folder?'f:'+c.dataset.folder:c.entry?'a:'+c.entry.path.toLowerCase():''
}
function draggableCard(c,t){
 const aura=make('span','dropAura');aura.setAttribute('aria-hidden','true');c.append(aura);
 c.draggable=true;
 c.addEventListener('dragstart',e=>{
  if(folderBusy||query.value.trim()||e.target!==c){e.preventDefault();return}
  dragTint=getComputedStyle(c.dataset.folder?document.documentElement:c).getPropertyValue(c.dataset.folder?'--accentRGB':'--glow').trim();
  document.body.classList.add('draggingCards');
  dragId=cardKey(c);originFolder=c.parentNode===mini?activeGroup:'';
  e.dataTransfer.setData('application/x-pl-card',dragId);e.dataTransfer.effectAllowed='move';c.classList.add('dragSource')
 });
 c.addEventListener('dragend',dragEnd);
 dropZone(c,()=>t?{item:t.id}:{folder:c.dataset.folder})
}
function targetAction(c,e,target){
 if(!dragId||cardKey(c)===dragId)return null;
 const isMini=c.parentNode===mini;
 if(originFolder&&!outside&&!isMini||outside&&isMini||!originFolder&&isMini)return null;
 const dest=target(),r=c.getBoundingClientRect(),vertical=layout==='list'&&!isMini;
 const fraction=vertical?(e.clientY-r.top)/r.height:(e.clientX-r.left)/r.width;
 // Use the outer quarter for insertion and the middle half for merging.
 if(fraction<.25||fraction>.75||dragId.startsWith('f:')||isMini){
  return {op:outside?'extract':'move',from:dragId,to:cardKey(c),after:fraction>=.5,folder:isMini?activeGroup:undefined}
 }
 return dest.folder?{op:'assign',groups:[dest.folder]}:{op:'merge',item:dest.item}
}
document.addEventListener('dragover',e=>{
 if(!dragId)return;
 if(!e.target.closest('.card,#scroll,#folderApps'))clearTargets();
 if(!originFolder)return;
 const r=$('#folderWindow').getBoundingClientRect();
 if(!outside&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)){
  outside=true;clearTargets();popup.classList.add('dragOutside')
 }
 if(outside){e.preventDefault();e.dataTransfer.dropEffect='move'}
},true);
// A gap between rows is a single insertion point. The unused part of a row
// belongs to its last tile, even when the grid has spare columns.
function blankSlot(container,x,y){
 const tiles=[...container.children].filter(c=>!c.hidden&&c.getClientRects().length);
 let previous;
 for(const card of tiles){
  const r=card.getBoundingClientRect();
  if(y<r.top-2)return previous?{card:previous,after:true}:{card,after:false};
  if(y<=r.bottom+2&&x<r.left+r.width/2)return {card,after:false};
  previous=card
 }
 return previous?{card:previous,after:true}:null
}
function blankDrop(e){
 if(!dragId||e.target.closest('.card'))return;
 const inner=!!originFolder&&!outside;
 if(inner?!mini.contains(e.target):!$('#scroll').contains(e.target))return;
 const slot=blankSlot(inner?mini:apps,e.clientX,e.clientY);
 if(!slot)return;
 e.preventDefault();e.stopPropagation();
 const {card,after}=slot,to=cardKey(card);
 if(e.type==='dragover'){
  e.dataTransfer.dropEffect='move';
  const cls=after?'insertAfter':'insertBefore';
  showTarget(card,cls)
 }else{
  if(to===dragId){dragEnd();return}
  finishDrop({op:outside?'extract':'move',from:dragId,to,after,folder:inner?activeGroup:undefined})
 }
}
document.addEventListener('dragleave',e=>{if(!e.relatedTarget&&!e.clientX&&!e.clientY)clearTargets()});
document.addEventListener('dragover',blankDrop,true);
document.addEventListener('drop',blankDrop,true);
function dropZone(c,target){
 c.addEventListener('dragover',e=>{
  const action=targetAction(c,e,target);if(!action){clearTargets();return}
  e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';
  showTarget(c,action.op==='move'||action.op==='extract'?(action.after?'insertAfter':'insertBefore'):'folderTarget')
 });

 c.addEventListener('drop',e=>{
  const action=targetAction(c,e,target);if(!action)return;
  e.preventDefault();e.stopPropagation();finishDrop(action)
 })
}
async function finishDrop(action){
 const source=dragId,from=model.items.find(t=>'a:'+t.path.toLowerCase()===source)?.id,stay=action.op==='move'&&action.folder;
 dragEnd();folderBusy=true;
 try{
  let name='Новая папка',i=2;
  while(groupList().some(g=>g.name.toLowerCase()===name.toLowerCase()))name='Новая папка '+i++;
  const request=action.op==='merge'?{op:'save',name,members:[action.item,from]}:action.op==='assign'?{...action,item:from}:action;
  const result=await api.groups(request);
  if(result.error)throw Error(result.error);
  Object.assign(model,result);if(!stay)activeGroup='';
  drawGroups();drawCards();
  if(action.op==='merge'||action.op==='assign'){
   const id=action.groups?.[0]||result.groups.at(-1)?.id;
   const card=[...apps.children].find(x=>x.dataset.folder===id);
   if(card&&!noMotion&&!reduced.matches)card.animate([{scale:.84,opacity:.65},{scale:1.035,offset:.65},{scale:1,opacity:1}],{duration:390,easing:'ease-out'})
  }
 }catch(err){toast(err.message)}finally{folderBusy=false}
}
function orderCards(){
 const order=model.order||[],positions=new Map(order.map((k,i)=>[k,i]));
 const group=groupList().find(g=>g.id===activeGroup);
 const inner=new Map((group?.members||[]).map((p,i)=>['a:'+p,i]));
 for(const [container,rank] of [[apps,positions],[mini,inner]]){
  const children=[...container.children],ordered=[...children].sort((a,b)=>(rank.get(cardKey(a))??1e6)-(rank.get(cardKey(b))??1e6));
  if(ordered.some((c,i)=>c!==children[i]))for(const c of ordered)container.append(c)
 }
}
function cardRects(){
 if(noMotion||reduced.matches||dragId)return new Map();
 return new Map([...apps.children,...mini.children].filter(c=>!c.hidden&&c.getClientRects().length).map(c=>[c,c.getBoundingClientRect()]))
}
function animateCards(rects){
 if(noMotion||reduced.matches)return;
 for(const [c,b] of rects){
  if(!c.isConnected||c.hidden||!c.getClientRects().length)continue;
  const a=c.getBoundingClientRect(),x=b.left-a.left,y=b.top-a.top;
  if(Math.abs(x)+Math.abs(y)>3)c.animate([{translate:x+'px '+y+'px'},{translate:'0 0'}],{duration:270,easing:'cubic-bezier(.2,.75,.2,1)'})
 }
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
  Object.assign(model,result);
  if(!submit.isConnected)return;
  dismiss();
  if(action.op==='save'){
   query.value='';filterGroup(action.id||result.groups.at(-1)?.id||'')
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
