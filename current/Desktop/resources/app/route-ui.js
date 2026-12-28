'use strict';
function sourceRow(s){
 const card=make('div','nwForm sourceItem'),head=make('div','nwBar'),title=make('div','nwName');
 title.append(make('b','',s.name||'Без названия'),make('small','',(s.local?'Файл':'Подписка')+' · Серверов '+s.count+' · '+(s.updated?new Date(s.updated).toLocaleString('ru-RU'):'Без обновлений')));
 const rename=nwField('Название профиля',s.name),edit=make('div','nwBar');
 edit.hidden=true;edit.append(rename,nwAction('Сохранить',()=>nwDo('renameSource',{id:s.id,name:rename.value}),'Check',true));
 const buttonEdit=nwAction('Переименовать',()=>{edit.hidden=!edit.hidden;if(!edit.hidden){rename.focus();rename.select()}});
 rename.onkeydown=e=>{if(e.key==='Enter')edit.lastElementChild.click()};
 head.append(title,buttonEdit,nwAction(s.enabled?'Вкл':'Выкл',()=>nwDo('sourceToggle',{id:s.id,enabled:!s.enabled})));
 if(!s.local)head.append(nwAction('',()=>nwDo('refresh',s.id),'RefreshCw'));
 const rm=button('','nwRemove',()=>nwDo('sourceRemove',s.id),'Trash2');rm.title='Удалить подписку';head.append(rm);card.append(head,edit);
 if(s.error)card.append(nwText(s.error,'nwError'));
 if(s.local){const url=nwField('URL источника для автообновления'),line=make('div','nwBar');line.append(url,nwAction('Привязать ссылку',()=>nwDo('localLink',{id:s.id,url:url.value})));card.append(line)}
 return card
}
function updateLog(){
 const box=$('#routeLog');if(!box||!box.parentNode.open)return;
 const top=box.scrollTop;const rows=(nwStatus.recent||[]).slice().reverse();
 box.replaceChildren(nwText('Последние 40 соединений, замеченных при опросе ядра каждые 4 с. Короткие подключения могут отсутствовать. Журнал хранится в памяти.'));
 for(const x of rows){const line=make('div','logline');line.append(make('small','',new Date(x.time).toLocaleTimeString('ru-RU')),make('b','',x.host),make('span','',x.route));box.append(line)}
 if(!rows.length)box.append(nwText('Соединений пока нет.'));box.scrollTop=top
}
function routesPanel(body,d){
 const info=d.routing,mode=info.mode,base=d.chain?'USB_Direct':'прямое подключение';
 const options=[['selected','Выбранный сервер'],['USB_Direct','USB_Direct'],['direct','Напрямую'],['block','Блокировать'],...d.nodes.map(n=>[n.id,n.name])];
 const modes=[['smart','Умный','Совпадения со списком идут через выбранный сервер. Остальное — '+base+'.'],['custom','Свои правила','Обход по спискам выключен. Действуют только ваши правила и маршрут по умолчанию.'],['global','Глобальный','Весь трафик лаунчера идёт через выбранный сервер. Правила приостановлены.'],['plain','Прямой','Весь трафик лаунчера идёт через '+base+'. Правила приостановлены.']];
 const bar=make('div','routeModes');
 for(const [id,name] of modes){
  const b=button(name,id===mode?'active':'',()=>{if(id!==mode)nwDo('routeMode',id)});
  b.setAttribute('aria-pressed',id===mode);bar.append(b)
 }
 body.append(bar,nwText(modes.find(x=>x[0]===mode)[2]));
 const card=make('div','nwForm routeCard'),head=make('div','nwBar'),badge=make('span','routeBadge',mode==='smart'&&info.source?'Включены':'Отключены');
 head.append(make('h3','','Списки блокировок'),badge);
 const refresh=nwAction(info.updating?'Проверяем…':'Обновить списки',()=>nwDo('updateLists'),'RefreshCw');refresh.id='listUpdate';refresh.disabled=!!info.updating;head.append(refresh);
 const metrics=make('div','nwMetrics');
 const count=v=>v==null?'—':v.toLocaleString('ru-RU'),date=v=>v?new Date(v).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'}):'—';
 metrics.append(nwMetric('Источник',info.source||'Нет базы'),nwMetric('Домены',count(info.domains)),nwMetric('IP-диапазоны',count(info.ips)),nwMetric('Обновление',date(info.date)));
 card.append(head,metrics);
 const when=mode==='smart'?'Следующая проверка '+date(info.next):'Автопроверка приостановлена';
 const label=nwText('Раз в 7 дней · '+when+' · Резерв — Antizapret');label.title='Последняя попытка '+date(info.last)+'. Резерв принимается, только когда в нём больше и доменов, и IP-диапазонов.';card.append(label);
 if(info.error)card.append(nwText(info.error,'nwWarn'));
 const search=make('div','nwBar'),query=nwField('Домен, URL или IP-адрес'),result=nwText('');
 const check=nwAction('Проверить адрес',async()=>{
  check.disabled=true;result.hidden=false;result.textContent='Ищем в локальной базе…';
  try{const r=await nwCall('checkAddress',query.value);result.textContent=r.host+(r.found?' есть в списке ':' отсутствует в списке ')+r.source+'. Пользовательские правила учитываются отдельно.'}
  catch(e){result.textContent=e.message}finally{check.disabled=false}
 },'Search',true);
 result.hidden=true;query.onkeydown=e=>{if(e.key==='Enter')check.click()};search.append(query,check);card.append(search,result);body.append(card);
 const log=make('details','nwForm routeDetails'),logBody=make('div');log.dataset.key='log';logBody.id='routeLog';log.append(make('summary','','Журнал маршрутизации'),logBody);log.ontoggle=updateLog;body.append(log);
 if(!['smart','custom'].includes(mode))return;
 const h=make('div','nwBar');h.append(make('h3','','Мои правила · '+d.rules.length));body.append(h);
 if(mode==='custom'){
  const final=nwSelect(options.slice(0,4),d.final);final.onchange=()=>nwDo('final',final.value);h.append(make('small','','Остальной трафик'),final)
 }
 body.append(nwText('Срабатывает первое совпадение. Ваши правила имеют приоритет над списками.'));
 const imp=make('div','nwForm'),line=make('div','nwBar'),fallback=nwSelect(options.slice(0,4),'selected');
 line.append(make('small','','Если не указан маршрут'),fallback,nwAction('Импорт правил Karing',()=>nwDo('rulesFile',fallback.value),'FolderOpen'));
 imp.append(line,nwText('Выберите karing_routing_group.json. Для переноса назначений добавьте karing_subscribe_use.json в том же окне.'));body.append(imp);
 if(d.rulesReport)imp.append(nwText(d.rulesReport));
 const form=make('div','nwForm'),name=nwField('Название'),field=nwSelect([['domain_suffix','Домен и поддомены'],['domain','Точный домен'],['domain_keyword','Часть домена'],['ip_cidr','IP / CIDR'],['process_name','Имя процесса (.exe)'],['process_path','Полный путь к процессу']], 'domain_suffix'),values=nwField('Значения через запятую или с новой строки','','textarea'),target=nwSelect(options,'selected');
 form.append(make('h3','','Новое правило'),name,field,values,target,nwAction('Добавить правило',()=>nwDo('ruleAdd',{name:name.value,field:field.value,values:values.value,target:target.value}),'Plus',true));body.append(form);
 for(const r of d.rules){
  const row=make('details','nwForm routeDetails'),desc=make('summary','',(r.name||r.field)+' · '+(options.find(a=>a[0]===r.target)?.[1]||'Сервер недоступен')+' · '+r.values.length);
  row.dataset.key='rule-'+r.id;row.append(desc);row.ontoggle=()=>{if(!row.open||row.children.length>1)return;
   const label=nwField('Название',r.name),vals=nwField('По одному значению в строке',r.values.join('\n'),'textarea'),dest=nwSelect(options,r.target);
   const buttons=make('div','nwBar');buttons.append(nwAction('Сохранить',()=>nwDo('ruleEdit',{id:r.id,name:label.value,values:vals.value,target:dest.value}),'Check',true),nwAction('Удалить',()=>nwDo('ruleRemove',r.id),'Trash2'));
   row.append(nwText(r.field+' · По одному значению в строке'),label,vals,dest,buttons)
  };body.append(row)
 }
}
