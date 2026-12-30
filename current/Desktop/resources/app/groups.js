'use strict';
let activeGroup='',groupSignature='';
const groupList=()=>model.groups||[];
const containsApp=(g,t)=>g.members.includes(t.path.toLowerCase());
function inGroup(t){
 if(!activeGroup)return true;
 if(activeGroup==='none')return !groupList().some(g=>containsApp(g,t));
 return groupList().some(g=>g.id===activeGroup&&containsApp(g,t))
}
function filterGroup(id){
 activeGroup=id;drawGroups();drawCards();$('#scroll').scrollTop=0;
 $('#groupFilters [aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})
}
function drawGroups(){
 const groups=groupList(),bar=$('#groupStrip'),filters=$('#groupFilters');
 if(!groups.length||activeGroup!=='none'&&!groups.some(g=>g.id===activeGroup))activeGroup='';
 const sig=JSON.stringify([groups,activeGroup,model.items.map(t=>t.path)]);
 if(sig===groupSignature)return;
 groupSignature=sig;
 bar.hidden=!groups.length;
 if(bar.hidden){filters.replaceChildren();return}
 const left=filters.scrollLeft;
 const entries=[['','Все',model.items.length],...groups.map(g=>[g.id,g.name,model.items.filter(t=>containsApp(g,t)).length]),
 ['none','Без группы',model.items.filter(t=>!groups.some(g=>containsApp(g,t))).length]];
 filters.replaceChildren(...entries.map(([id,label,n])=>{
  const b=button('','groupFilter',()=>filterGroup(id));
  b.append(make('span','',label),make('small','',n));b.title=label;b.setAttribute('aria-pressed',String(id===activeGroup));return b
 }));
 filters.scrollLeft=left;
 $('#editGroup').hidden=!activeGroup||activeGroup==='none'
}
$('#editGroup').onclick=()=>editGroup(groupList().find(g=>g.id===activeGroup));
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
 panel('groups','Группы приложения','groupPanel');
 const list=groupRows(groupList().map(g=>[g.id,g.name,containsApp(g,t)]));
 const error=make('p','nwError'),bar=make('div','row');
 const save=button('Сохранить','primary',()=>changeGroups({op:'assign',item:t.id,groups:checkedGroups(list)},save,error));
 bar.append(button('Новая группа','groupNew',()=>editGroup(null,t),'Plus'),save);
 modal.append(make('b','',displayName(t)),list,error,bar)
}
function editGroup(group=null,initial=null){
 panel('groups',group?'Изменить группу':'Новая группа','groupPanel');
 const name=make('input','nwInput');name.placeholder='Название группы';name.setAttribute('aria-label',name.placeholder);
 name.maxLength=48;name.value=group?.name||'';
 const list=groupRows(model.items.map(t=>[t.id,displayName(t),group?containsApp(group,t):initial?.id===t.id,appName(t.path)+'.exe']));
 const error=make('p','nwError'),bar=make('div','row');
 error.role='alert';
 const save=button(group?'Сохранить':'Создать','primary',()=>changeGroups({op:'save',id:group?.id,name:name.value,members:checkedGroups(list).map(Number)},save,error));
 if(group)bar.append(button('Удалить','groupDelete',()=>{
  panel('groups','Удалить группу?','groupPanel');
  const msg=make('p','nwError'),actions=make('div','row');
  const remove=button('Удалить группу','primary danger',()=>changeGroups({op:'remove',id:group.id},remove,msg));
  actions.append(button('Назад','secondary',()=>editGroup(group)),remove);
  modal.append(make('p','','Приложения из группы «'+group.name+'» и их ярлыки сохранятся.'),msg,actions)
 },'Trash2'));
 bar.append(button('Отмена','secondary',dismiss),save);
 modal.append(name);
 if(model.items.length)modal.append(list);
 modal.append(error,bar);
 name.oninput=()=>{save.disabled=!name.value.trim();error.textContent=''};
 name.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)save.click()};
 name.oninput();name.focus();name.select()
}
