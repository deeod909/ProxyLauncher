'use strict';
// Dedicated connection workspace, retaining the launcher palette and typography.
let nwTab='servers',nwData=null,nwStatus={},nwBusy=false,nwError='',nwFilter='',nwTimer;
const nwTabs=[['servers','Серверы','Layers'],['subs','Подписки','RefreshCw'],['rules','Маршрутизация','List'],['import','Импорт','FolderOpen']];
const nwCall=async(op,v)=>{const r=await api.network(op,v);if(r.error)throw Error(r.error);return r.data};
const nwText=(txt,cls='nwMuted')=>make('p',cls,txt);
function nwField(placeholder,value='',kind='input'){const el=make(kind,'nwInput');el.placeholder=placeholder;el.value=value;if(kind==='textarea')el.rows=4;el.setAttribute('aria-label',placeholder);return el}
function nwSelect(options,value){const s=make('select','nwInput');for(const [v,label] of options){const o=make('option','',label);o.value=v;s.append(o);}s.value=value;return s}
function nwAction(label,fn,icon,primary=false){return button(label,primary?'primary':'secondary',fn,icon)}
function nwMetric(label,value){const e=make('div','nwMetric');e.append(make('small','',label),make('strong','',value));return e}
function nwStatText(n){return n<1024?Math.round(n)+" Б":n>=1073741824?(n/1073741824).toFixed(2)+' ГБ':n>=1048576?(n/1048576).toFixed(1)+' МБ':Math.round(n/1024)+' КБ'}
let graphStart=0,graphAnchor=null;
function graphPoints(points){
 if(!points.length){graphAnchor=null;return []}
 if(graphAnchor===null){
  const before=points.filter(p=>p.stamp<=graphStart);
  graphAnchor=before.at(-20)?.t??points[0].t
 }
 if(points.at(-1).t<graphAnchor)graphAnchor=points[0].t;
 return points.filter(p=>p.t>=graphAnchor).slice(-100)
}
async function openNetwork(tab=nwTab){
 graphStart=Date.now();graphAnchor=null;
 nwPositions.clear();nwTab=tab;nwError='';nwFilter='';nwData=null;nwStatus={};clearInterval(nwTimer);
 panel('network','Подключение','networkPanel');modal.append(nwText('Загрузка…'));
 try{nwData=await nwCall('state');if(dialogKind!=='network')return;renderNetwork();pollNet();nwTimer=setInterval(pollNet,2500);}catch(e){if(dialogKind==='network')modal.append(nwText(e.message,'nwError'));}
}
async function pollNet(){
 if(dialogKind!=='network'){clearInterval(nwTimer);return;}
 try{if(nwBusy||document.hidden||nwTab==='import')return;const data=await nwCall('state');if(nwBusy||dialogKind!=='network')return;const changed=data.running!==nwData?.running||data.lastError!==nwData?.lastError||(nwTab==='servers'&&JSON.stringify(data.wifi)!==JSON.stringify(nwData?.wifi));nwData=data;if(changed&&nwTab==='servers')renderNetwork();
  nwStatus=data.running&&nwTab!=='subs'?await nwCall('status'):{};
  if(dialogKind==='network'){const q=$('#nwMetrics');if(q)fillMetrics(q);if(nwTab==='servers')updateServerRows();if(nwTab==='rules')updateLog();const s=$('#nwRefresh');if(s)s.textContent=data.refreshing?'Обновление…':'Обновить все';}
 }catch{}
}
async function nwDo(op,v){
 if(nwBusy)return;nwBusy=true;nwError='';const action=$('#nwNotice');if(action){action.textContent=op==='restart'?'Перезапускаем подключение…':'Выполняется…';action.className='nwNotice';}
 const was=routeKey(nwData);
 try{nwData=await nwCall(op,v);
 if(['routeMode','ruleAdd','ruleEdit','ruleRemove','rulesFile','final'].includes(op)&&was!==routeKey(nwData)){
  if(nwData.routing?.pending&&!model.items.some(t=>t.state))toast('Для применения изменений прокси перезапустится автоматически.');
  else if(nwData.routing?.pending)toast('Чтобы изменения вступили в силу, перезапустите прокси.',true);
  else if(!nwData.running)toast('Новые маршруты вступят в силу при включении прокси.');
 }
 
 if(op==='localFiles'||op==='localDrop'){if(nwData.imported){draftName='';nwTab='servers';nwFilter='';nwStatus={}}}if(op==='add'){draftName=draftLink='';nwTab='servers';nwFilter='';nwStatus={}}
 if(['select','restart','add','localFiles','localDrop','refresh','sourceToggle','sourceRemove','nodeRemove'].includes(op)&&nwData.running)nwStatus=await nwCall('status');}catch(e){nwError=e.message;try{nwData=await nwCall('state')}catch{}}
 finally{nwBusy=false;if(dialogKind==='network')renderNetwork();}
}
function fillMetrics(metrics){
 const s=nwStatus,d=nwData,id=s.selected==='auto'?s.auto:s.selected;
 const data=liveTraffic();
 const connection=nwMetric(d.running?'Соединения':'Подключение',d.running?(data?s.connections:'—'):'Ожидание');
 const server=nwMetric(s.selected==='auto'?'Автовыбор':'Сервер',d.nodes.find(n=>n.id===(d.running?id:d.selection))?.name||'—');
 server.title=server.textContent;
 function flow(k,label,total){
  const card=nwMetric(label,data?.rate?nwStatText(data.rate[k])+'/с':'—');
  const graph=make('div','flowGraph '+k),points=graphPoints(data?.points||[]);
  const max=Math.max(1,...points.map(p=>p[k]));
  if(points.length>50)graph.classList.add('dense');
  graph.title=points.length+' из 100 замеров · каждые 3 с';
  graph.style.gridTemplateColumns='repeat('+Math.max(20,points.length)+',minmax(0,1fr))';
  for(const p of points){
   const bar=make('i');bar.style.height=Math.max(5,p[k]*100/max)+'%';bar.title=nwStatText(p[k])+'/с';if(!graph.childElementCount)bar.style.gridColumnStart=String(Math.max(1,21-points.length));graph.append(bar)
  }
  card.append(graph,make('small','',d.running&&Number.isFinite(total)?'За сеанс '+nwStatText(total):'За сеанс —'));
  return card
 }
 metrics.replaceChildren(connection,server,flow('down','↓ Приём',s.download),flow('up','↑ Отдача',s.upload))
}
function liveTraffic(){
 const s=nwStatus;
 return nwData.running&&!s.apiFailures&&Date.now()-s.traffic?.at<12000?s.traffic:null
}
function serverDetails(n,group){
 const box=historyPanel(n.id,n.health),status=liveTraffic(),a=status?.active[n.id];
 const current=nwStatus.selected==='auto'?nwStatus.auto:nwStatus.selected;
 const info=make('div','details91');
 const port=n.port?' · '+n.port:'';
 info.append(nwMetric(status&&current===n.id?'Активный сервер':'Профиль',group),
  nwMetric('Протокол и порт',n.type.toUpperCase()+port),
  nwMetric('Транспорт',n.transport||'По умолчанию'),
  nwMetric('TLS',n.insecure?'Без проверки':n.tls?'Включён':'—'));
 for(const el of info.children)el.title=el.lastChild.textContent;
 const line=make('p','active91',status?'Открытых соединений '+(a?.count||0)+'   ·   ↓ '+nwStatText(a?.down||0)+'   ↑ '+nwStatText(a?.up||0):'Нет текущих данных о соединениях');
 line.title='Объём трафика только по открытым соединениям сервера';
 box.prepend(info,line);return box
}
let showWeight=false,checking=false,lastRows='',draftName='',draftLink='';
const collapsed=new Set(JSON.parse(localStorage.collapsedProfiles||'[]'));
async function runProbe(id,single=false){
 if(checking)return;
 checking=true;updateServerRows(true);const info=$('#nwNotice');if(info)info.textContent='Проверяем задержку…';
 try{
  const result=await nwCall(single?'delay':'probe',id);
  if(dialogKind==='network'){await pollNet();if(info)info.textContent='Ответили '+result.ok+' из '+result.total}
 }catch(e){if(info)info.textContent=e.message}
 finally{checking=false;updateServerRows(true)}
}
async function toggleFavorite(id){
 try{nwData=await nwCall('favorite',id);updateServerRows(true)}catch(e){toast(e.message)}
}
let historyKey='';
function historyPanel(id,h){
 const box=make('div','healthBox');
 box.append(make('b','',h.total?'Ответов '+h.ok+' из '+h.total+' · Среднее время '+(h.avg?h.avg+' мс':'—'):'Проверок пока нет'));
 const bars=make('div','healthBars'),hint=make('small','','24 часа · Выберите час для подробностей');
 box.append(bars,hint);
 nwCall('history',id).then(data=>{
  const now=Math.floor(Date.now()/3600000);
  for(let t=now-23;t<=now;t++){
   const x=data.find(b=>b.h===t),rate=x?x.ok/x.total:0;
   const label=new Date(t*3600000).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+' · '+(x?x.ok+' из '+x.total+(x.ok?' · '+Math.round(x.sum/x.ok)+' мс':''):'Нет проверок');
   const bar=button('','healthBar',()=>hint.textContent=label);
   bar.title=label;bar.setAttribute('aria-label',label);bar.onmouseenter=bar.onfocus=()=>hint.textContent=label;
   if(x)bar.style.background='linear-gradient(to top, var(--accent) '+(rate*100)+'%, #ed7785 '+(rate*100)+'%)';
   bars.append(bar)
  }
 }).catch(e=>hint.textContent=e.message);
 return box
}
function updateServerRows(force=false){
 const diag=$('#nwDiagnosis');if(diag&&nwData)diag.textContent='Диагностика · '+nwData.diagnosis;
 const list=$('#nwServers');if(!list||!nwData)return;
 const d=nwData,q=nwFilter.trim().toLowerCase(),delays=d.running?nwStatus.delays||{}:{};
 const key=JSON.stringify([q,d.running,d.selection,d.nodes,d.profiles,delays,checking,showWeight,historyKey&&liveTraffic()?.at,historyKey&&nwStatus.auto]);
 if(!force&&lastRows===key&&list.childElementCount)return;
 lastRows=key;
 const check=$('#checkAll');if(check){check.disabled=checking||!d.running||!d.nodes.length;check.textContent=checking?'Проверяем…':'Проверить все'}
 const frag=document.createDocumentFragment(),byId=new Map(d.nodes.map(x=>[x.id,x]));
 const selected=id=>nwAction(d.selection===id?'Выбрано':'Выбрать',()=>nwDo('select',id),null,d.selection===id);
 if(!q||'автовыбор'.includes(q)){
  const row=make('div','nwServer '+(d.selection==='auto'?'chosen':'')),title=make('div','nwName');
  title.append(make('b','','Автовыбор'),make('small','','Задержка и стабильность'));row.append(svg('RefreshCw'),title,selected('auto'));frag.append(row)
 }
 const favorites=d.nodes.filter(x=>x.favorite).map(x=>x.id);
 const profiles=[...(favorites.length?[{id:'favorites',name:'Избранное',ids:favorites}]:[]),...(d.profiles||[{id:'manual',name:'Серверы',ids:[...byId.keys()]}])];
 const ms=x=>delays[x.id]>0?delays[x.id]:Infinity;
 for(const g of profiles){
  const match=g.name.toLowerCase().includes(q);
  const nodes=g.ids.map(id=>byId.get(id)).filter(x=>x&&(match||x.name.toLowerCase().includes(q)||x.type.includes(q)));
  if(!nodes.length)continue;
  const closed=!q&&collapsed.has(g.id);
  const section=make('section','profile'+(g.id==='favorites'?' favorites':'')),head=make('div','profileHead');
  const fold=button('','fold',()=>{if(q){nwFilter='';const field=$('.probeTools input');if(field)field.value=''}if(closed)collapsed.delete(g.id);else collapsed.add(g.id);localStorage.collapsedProfiles=JSON.stringify([...collapsed]);updateServerRows(true)},closed?'ChevronRight':'ChevronDown');
  fold.setAttribute('aria-expanded',String(!closed));fold.append(make('b','',g.name),make('span','count',String(nodes.length)));fold.title=g.name;
  const probe=nwAction('Проверить',()=>runProbe(g.id),'Activity');probe.disabled=checking||!d.running;probe.title='Проверить весь профиль';
  head.append(fold,probe);section.append(head);
  if(!closed)for(const n of nodes.sort((a,b)=>b.weight-a.weight||ms(a)-ms(b)||a.name.localeCompare(b.name,'ru'))){
   const row=make('div','nwServer '+(d.selection===n.id?'chosen':''));row.dataset.id=n.id;
   const star=button(n.favorite?'★':'☆','star'+(n.favorite?' marked':''),()=>toggleFavorite(n.id));
   star.title=n.favorite?'Убрать из избранного':'В избранное';star.setAttribute('aria-label',star.title);star.setAttribute('aria-pressed',String(!!n.favorite));
   const title=make('div','nwName');title.title=n.name;title.append(make('b','',n.name),make('small','',n.type.toUpperCase()+(n.insecure?' · TLS без проверки сертификата':'')));
   const hk=JSON.stringify([g.id,n.id]),hist=nwAction(n.health?.total?n.health.rate+'%':'История',()=>{historyKey=historyKey===hk?'':hk;updateServerRows(true)});
   hist.title='Сведения о сервере и история за 24 часа';hist.textContent+=' '+(historyKey===hk?'⌃':'⌄');hist.setAttribute('aria-expanded',String(historyKey===hk));
   row.append(star,title,hist);if(showWeight)row.append(make('span','score','Вес '+(n.weight||0)));
   const t=delays[n.id],ping=nwAction(t>0?t+' мс':t<0?'Таймаут':d.running?'…':'Пинг',()=>runProbe(n.id,true));
   ping.classList.add('nwPing',t<0?'slow':t>=300?'medium':t>0?'fast':'idle');ping.disabled=checking||!d.running;
   row.append(ping,selected(n.id));
   if(g.id.startsWith('m:')){const rm=button('','nwRemove',()=>nwDo('nodeRemove',n.id),'Trash2');rm.title='Убрать сервер';row.append(rm)}
   section.append(row);if(historyKey===hk)section.append(serverDetails(n,d.profiles.find(p=>p.ids.includes(n.id))?.name||g.name))
  }
  frag.append(section)
 }
 if(!frag.childElementCount||!d.nodes.length){
  frag.append(nwText(q?'Серверы не найдены':'Добавьте подписку или перенесите серверы из Karing.'));
  if(!q){const bar=make('div','nwBar');bar.append(nwAction('Добавить подписку',()=>{nwTab='subs';renderNetwork()},'Plus',true),nwAction('Импорт из Karing',()=>{nwTab='import';renderNetwork()},'FolderOpen'));frag.append(bar)}
 }
 const body=list.closest('.nwBody'),top=body.scrollTop;
 const oldFavorites=list.querySelector('.favorites')?.offsetHeight||0;
 list.replaceChildren(frag);
 const delta=(list.querySelector('.favorites')?.offsetHeight||0)-oldFavorites;
 body.scrollTop=top>list.offsetTop-body.offsetTop+oldFavorites+70?top+delta:top
}
function routeKey(d){return JSON.stringify([d?.routing?.mode,d?.final,d?.rules])}
const nwPositions=new Map();
function rememberPosition(body){
 if(!body?.dataset.tab)return;
 const details=[...body.querySelectorAll('details[open]')].map(x=>x.dataset.key);
 nwPositions.set(body.dataset.tab,{top:body.scrollTop,details,log:body.querySelector('#routeLog')?.scrollTop||0});
}
function restorePosition(body){
 const pos=nwPositions.get(body.dataset.tab);
 if(!pos)return;
 for(const item of body.querySelectorAll('details')){
  if(!pos.details.includes(item.dataset.key))continue;
  item.open=true;item.ontoggle?.();
 }
 const log=body.querySelector('#routeLog');if(log)log.scrollTop=pos.log;
 body.scrollTop=pos.top;
}
function renderNetwork(){
 rememberPosition(modal.querySelector('.nwBody'));
 drawNetwork();
 const body=modal.querySelector('.nwBody');if(body)restorePosition(body);
}
function drawNetwork(){
 const d=nwData;if(!d||dialogKind!=='network')return;
 panel('network','Подключение','networkPanel');
 const nav=make('div','nwNav');for(const [id,title,icon] of nwTabs){const b=button(title,id===nwTab?'active':'',()=>{if(id==='servers'&&nwTab!==id){nwStatus={};graphStart=Date.now();graphAnchor=null}nwTab=id;nwFilter='';nwError='';renderNetwork();},icon);nav.append(b);}modal.append(nav);
 const msg=nwError||(nwTab==='servers'&&d.lastError)||'';
 const notice=make('p',msg?'nwNotice error':'nwNotice',msg);notice.id='nwNotice';modal.append(notice);
 const body=make('div','nwBody');body.dataset.tab=nwTab;modal.append(body);
 if(nwTab==='servers'){
  const wifi=d.wifi||{};
  if(wifi.id||wifi.options?.length>1){
   const row=make('div','nwBar');
  const list=[['','Автовыбор Wi-Fi'],...(wifi.options||[]).map(a=>[a.id,a.name+' · '+(a.up&&a.ip?a.ip:'отключён')])];
  if(wifi.id&&!list.some(([id])=>id===wifi.id))list.push([wifi.id,'Выбранный адаптер недоступен']);
  const choose=nwSelect(list,wifi.id||'');choose.setAttribute('aria-label','Адаптер Wi-Fi');
  choose.onchange=()=>nwDo('wifi',choose.value);choose.disabled=nwBusy;
  row.append(make('h3','','Адаптер Wi-Fi'),choose);
   body.append(row)
  }
  if(!d.running){const bar=make('div','nwBar');if(d.nodes.length)bar.append(nwAction('Подключиться',()=>nwDo('restart'),'RefreshCw',true));bar.append(nwAction('Открыть журнал',()=>nwDo('log'),'FolderOpen'));body.append(bar)}
  const metrics=make('div','nwMetrics');metrics.id='nwMetrics';fillMetrics(metrics);body.append(metrics);const diag=nwText('');diag.id='nwDiagnosis';body.append(diag);
  const search=nwField('Поиск серверов',nwFilter);search.oninput=()=>{nwFilter=search.value;updateServerRows()};const tools=make('div','nwBar probeTools');
  const all=nwAction('Проверить все',()=>runProbe('all'),null,true);all.id='checkAll';
  const weights=nwAction(showWeight?'Скрыть вес':'Отображать вес',()=>{showWeight=!showWeight;weights.textContent=showWeight?'Скрыть вес':'Отображать вес';weights.setAttribute('aria-pressed',String(showWeight));updateServerRows(true)});
  weights.title='Баллы каждые 2 часа. До 300 мс — 2, от 300 мс — 1, нет ответа — 0';
  tools.append(search,all,weights);
  if(d.running){
   const restart=nwAction('Перезапустить',()=>nwDo('restart'),'RefreshCw');
   restart.id='restartCore';restart.title='Перезапустить ядро без закрытия приложений';
   const audit=nwAction('Проверить TCP',async()=>{
    audit.disabled=true;
    try{
     const a=await nwCall('audit');
     const info=[a.adapter+' · '+new Date().toLocaleTimeString('ru-RU'),
      a.total?'Соединений ядра вне локального хоста — '+a.total+'. С другим исходным адресом — '+a.wrong+'.':'У ядра нет открытых внешних TCP-соединений.',
      a.direct.length?'Прямые TCP-соединения приложений (включая локальную сеть) — '+a.direct.map(([name,count])=>name+' × '+count).join(', ')+'.':'Прямых TCP-соединений отслеживаемых приложений сейчас не видно.',
      a.partial?'Часть дочерних процессов недоступна для проверки.':'',
      'Проверяются только установленные TCP-соединения. UDP и DNS-запросы не проверяются.'];
     result.textContent=info.filter(Boolean).join(' ');
     result.className=a.wrong||a.direct.length?'nwError':'nwMuted'
    }catch(e){result.textContent=e.message}finally{audit.disabled=false}
   },'Activity');
   const result=nwText('');result.setAttribute('aria-live','polite');
   body.append(result);tools.append(restart,audit);tools.style.flexWrap='wrap'
  }
  body.append(tools);
  const list=make('div','nwList');list.id='nwServers';body.append(list);updateServerRows();
 }else if(nwTab==='subs'){
  const actions=make('div','nwBar'),refresh=nwAction(d.refreshing?'Обновление…':'Обновить все',()=>nwDo('refresh'),'RefreshCw',true);refresh.id='nwRefresh';refresh.disabled=d.refreshing;
  const freq=nwSelect([[1,'Каждый час'],[3,'Каждые 3 часа'],[6,'Каждые 6 часов'],[12,'Каждые 12 часов'],[24,'Раз в сутки'],[168,'Раз в неделю']],String(d.interval));freq.onchange=()=>nwDo('interval',Number(freq.value));actions.append(refresh,freq);body.append(actions);
  for(const s of d.sources)body.append(sourceRow(s));
  const form=make('div','nwForm');form.append(make('h3','','Добавить подписку или сервер'));
  const name=nwField('Название подписки или файла (необязательно)'),content=nwField('URL подписки, AnyTLS / VLESS / VMess / HY2 / Trojan / SS или JSON / Clash YAML','','textarea');
  name.value=draftName;content.value=draftLink;name.oninput=()=>draftName=name.value;content.oninput=()=>draftLink=content.value;
  const plus=nwAction(nwBusy?'Загрузка…':'Добавить',()=>{if(!content.value.trim()||nwBusy)return;plus.disabled=true;plus.textContent='Загрузка…';nwDo('add',{name:name.value,content:content.value})},'Plus',true);
  form.append(name,content,plus,nwAction('Импорт из файла',()=>nwDo('localFiles',{name:name.value}),'FolderOpen'));form.append(nwText('YAML, JSON, TXT · Можно перетащить файлы в окно подписок.'));body.insertBefore(form,actions.nextSibling);
 }else if(nwTab==='rules'){
  routesPanel(body,d);
 }else{
  const backup=make('div','nwBar');
  const run=async op=>{
   if(nwBusy)return;
   nwBusy=true;
   try{const result=await nwCall(op);if(result){nwData=await nwCall('state');renderNetwork();toast(result)}}
   catch(e){toast(e.message)}finally{nwBusy=false}
  };
  backup.append(nwAction('Создать копию',()=>run('backup'),'FolderOpen',true),nwAction('Восстановить',()=>run('restore')),nwAction(d.protected?'Отключить защиту':'Включить защиту',()=>run('protect')));
  body.append(make('h3','','Настройки подключения'),nwText('Копия доступна текущему пользователю Windows на этом ПК. Защита файла настроек '+(d.protected?'включена.':'отключена.')),backup);
  body.append(make('h3','','Перенос из Karing'),nwText('Выберите папку profiles или отдельные JSON-файлы. Оригинальные настройки Karing останутся без изменений.'));
  const a=make('div','nwBar');a.append(nwAction('Выбрать папку',()=>nwDo('importFolder'),'FolderOpen',true),nwAction('Выбрать файлы',()=>nwDo('importFiles'),'AppWindow'));body.append(a);
 }
}

api.listen((name,data)=>{if(name==='networkChanged'&&dialogKind==='network'&&!nwBusy){const changed=nwData?.running!==data.running||nwData?.lastError!==data.lastError||(nwTab==='servers'&&JSON.stringify(data.wifi)!==JSON.stringify(nwData?.wifi));nwData=data;if(changed&&nwTab==='servers')renderNetwork();if(nwTab==='subs'&&!draftLink&&!draftName&&![...modal.querySelectorAll('input')].some(x=>x.value)&&!document.activeElement?.matches('input,textarea,select'))renderNetwork();}});

window.addEventListener('proxy-profile-drop',e=>{if(dialogKind==='network'&&nwTab==='subs')nwDo('localDrop',{files:e.detail,name:draftName})});
