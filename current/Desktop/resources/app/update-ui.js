'use strict';
(()=>{
 const trigger=$('#updates');
 const label=v=>v.replace('4.0.0-alpha.','Alpha ').replace('4.0.0-beta.','Beta ');
 let snapshot,step='',lastMessage='';
 const action=async(op,v)=>{
  try{const s=await api.updateApp(op,v);if(s)receive(s)}
  catch{toast('Не удалось открыть обновления')}
 };
 function receive(s){
  snapshot=s;trigger.classList.toggle('available',!!(s.ready||s.offer));
  trigger.title=s.ready?'Обновление готово':s.offer?'Доступна новая версия':'Обновления';
  if(dialogKind==='updates')draw();else if(!s.busy&&s.message&&s.message!==lastMessage&&!modal.open)toast(s.message);lastMessage=s.message
 }
 function draw(){
  const s=snapshot;if(!s)return;
  const old=modal.querySelector('.upBody')?.scrollTop||0;
  panel('updates','Обновления','upPanel');
  const body=make('div','upBody'),item=s.ready||s.offer;
  const b=(title,fn,primary=false)=>{const el=button(title,primary?'primary':'secondary',fn);el.disabled=!!s.busy;return el};
  const card=make('div','upCard'),bar=make('div','upActions');
  card.append(make('small','', 'PROXY LAUNCHER  /  '+label(s.from)+'  ·  Windows x64'));
  if(step){
   const rollback=step==='rollback';
   card.append(make('h3','',(rollback?'Вернуться на ':'Установить ')+label(rollback?s.previous:s.ready.version)+'?'),make('p','','Лаунчер перезапустится. Подписки, настройки и список программ сохранятся.'));
   bar.append(b('Назад',()=>{step='';draw()}),b('Перезапустить',()=>{const op=step;step='';action(op)},true))
  }else{
   card.append(make('h3','',s.busy||(item?(s.ready?'Готово к установке · ':'Доступно · ')+label(item.version):'Проверка обновлений')));
   if(s.busy==='Скачивание'){const meter=make('progress');meter.max=100;meter.value=s.progress;card.append(meter)}
   if(item)card.append(make('p','',item.notes),make('small','',Math.ceil(item.size/1024)+' КБ'));
   if(s.transport)card.append(make('small','','GitHub: '+s.transport));
   if(s.message)card.append(make('p','upMessage',s.message));
   if(s.active&&s.ready)card.append(make('small','','Перед установкой появится запрос на закрытие приложений.'));
   if(s.ready){
    const install=b('Установить',()=>{if(s.active)action('install');else{step='install';draw()}},true);
    bar.append(install,b('Убрать пакет',()=>action('discard')))
   }else if(s.offer)bar.append(b('Скачать',()=>action('download'),true));
   else bar.append(b('Проверить',()=>action('check'),true));
   bar.append(b('Подписанный ZIP',()=>action('local')))
  }
  card.append(bar);body.append(card);
  if(s.checked)body.append(make('p','','Последняя проверка · '+new Date(s.checked).toLocaleString('ru-RU')));
  const row=(text,el)=>{const r=make('label','upRow');r.append(make('span','',text),el);body.append(r)};
  const channel=nwSelect([['stable','Стабильный'],['beta','Beta'],['alpha','Alpha']],s.prefs.channel);
  channel.disabled=!!s.busy||!!step;channel.onchange=()=>action('prefs',{key:'channel',value:channel.value});row('Канал обновлений',channel);
  for(const [key,title] of [['auto','Проверять при запуске и каждые 6 часов'],['download','Скачивать автоматически'],['onExit','Установить при выходе']]){
   const sw=button('','toggle',()=>action('prefs',{key,value:!s.prefs[key]}));sw.setAttribute('role','switch');sw.setAttribute('aria-checked',s.prefs[key]);sw.setAttribute('aria-label',title);sw.disabled=!!s.busy||!!step;row(title,sw)
  }
  if(s.previous&&!step){const undo=b('Вернуться на '+label(s.previous),()=>{step='rollback';draw()});row('Резервная копия',undo)}
  if(s.history.length){body.append(make('h3','','История'));for(const x of s.history)body.append(make('p','',new Date(x.date).toLocaleDateString('ru-RU')+' · '+label(x.from)+' → '+label(x.to)))}
  modal.append(body);body.scrollTop=old
 }
 trigger.onclick=()=>{if(modal.open)return;step='';panel('updates','Обновления','upPanel');action('state')};
 api.listen((event,data)=>{
  if(event==='updates')receive(data);
  if(event==='state'&&snapshot&&dialogKind==='updates'){
   const active=data.items.some(t=>t.state);if(snapshot.active!==active){snapshot.active=active;draw()}
  }
 });
 window.launcherReady=typeof state==='function'&&typeof openNetwork==='function'&&typeof settings==='function'
})();
