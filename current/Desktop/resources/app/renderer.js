'use strict';
const $=q=>document.querySelector(q),api=window.launcher,send=(...a)=>api.send(...a);
const make=(tag,cls='',text='')=>{let node=document.createElement(tag);node.className=cls;node.textContent=text;return node;};
const svg=(name,size=19)=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg');
 for(const [k,v] of Object.entries({width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))s.setAttribute(k,v);
 s.innerHTML=paths[name]||'';return s;
};
for(const el of document.querySelectorAll('[data-i]')){el.append(svg(el.dataset.i));if(el.title)el.setAttribute('aria-label',el.title);}
function button(text,cls,fn,icon){
 const b=make('button',cls);if(icon)b.append(svg(icon));if(text)b.append(text);b.onclick=fn;return b;
}
const menu=$('#menu'),modal=$('#modal'),query=$('#query'),apps=$('#apps');
let model={items:[],phase:0},layout=localStorage.layout==='list'?'list':'grid',tone=['mint','violet','orange','blue','red'].includes(localStorage.tone)?localStorage.tone:'mint';
let noMotion=localStorage.motion==='off',popupAnchor,toastTimer,dialogKind='',processItems=[],wanted=-1,previousFocus=null;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let lastIconTheme;
function preferences(){
 document.documentElement.dataset.tone=tone;document.documentElement.classList.toggle('still',noMotion);
 if(lastIconTheme!==tone){send('iconTheme',tone);lastIconTheme=tone}
 localStorage.tone=tone;localStorage.motion=noMotion?'off':'on';window.updateWave(model.phase===5);
}
preferences();
const appName=p=>p.split('\\').pop().replace(/\.exe$/i,'');
const modes=['Chromium','ALL_PROXY','Универсальный'];
const cache=new Map(),swatches=['132,142,255','62,190,255','116,206,187','222,121,186','237,160,103'];
// Keep separate hues from cancelling each other on multicolour icons.
function iconGlow(data){
 const bins=Array.from({length:24},()=>[0,0,0,0]);
 let area=0;
 for(let i=0;i<data.length;i+=4){
  const r=data[i],g=data[i+1],b=data[i+2],a=data[i+3]/255;
  if(a<.24)continue;
  area+=a;
  const hi=Math.max(r,g,b),diff=hi-Math.min(r,g,b);
  if(diff<22||hi<42)continue;
  const hue=hi===r?(g-b)/diff:hi===g?2+(b-r)/diff:4+(r-g)/diff;
  const k=(Math.round(hue*4)+24)%24,w=a*a*diff/255;
  for(let j=-1;j<=1;j++){
   const bin=bins[(k+j+24)%24],v=j?w*.52:w;
   bin[0]+=v;bin[1]+=v*r;bin[2]+=v*g;bin[3]+=v*b;
  }
 }
 const [w,...rgb]=bins.reduce((a,b)=>a[0]>=b[0]?a:b);
 if(!area)return '';
 if(w<area*.007)return '192,202,215';
 const scale=Math.max(1/w,190/Math.max(...rgb));
 return rgb.map(x=>Math.round(x*scale)).join(',');
}
function appIcon(path,parent){
 const name=appName(path),el=make('div','appIcon',Array.from(name)[0]?.toUpperCase()||'•');
 el.title=path;
 const guess=swatches[name.charCodeAt(0)%swatches.length];el.style.setProperty('--glow',guess);parent?.style.setProperty('--glow',guess);
 if(!cache.has(path))cache.set(path,api.icon(path).catch(()=>''));
 cache.get(path).then(url=>{
  if(!url)cache.delete(path);
  if(!url||!el.isConnected||!url.startsWith('data:image/'))return;
  const im=new Image();im.alt='';im.onload=()=>{
   el.classList.add('loaded');
   // Avoid stretching tiny window icons to fill a full-size card.
   const cap=Math.max(im.naturalWidth,im.naturalHeight);
   if(cap&&cap<58){im.style.maxWidth=im.style.maxHeight=Math.round(cap*1.25)+'px'}
   el.replaceChildren(im);
   if(!parent)return;
   try{
    const c=document.createElement('canvas');c.width=c.height=20;
    const g=c.getContext('2d');g.drawImage(im,0,0,20,20);
    const glow=iconGlow(g.getImageData(0,0,20,20).data);
    if(glow){parent.style.setProperty('--glow',glow);el.style.setProperty('--glow',glow)}
   }catch{}
  };im.src=url;
 });
 return el;
}
function toast(text,restart=false){
 const t=$('#toast');clearTimeout(toastTimer);t.textContent=text;t.hidden=false;
 if(restart){
  t.append(button('Перезапустить','',async()=>{
   t.hidden=true;
   if(!model.routing?.pending)return;
   if(dialogKind==='network')await nwDo('restart');
   else try{await nwCall('restart')}catch(e){toast(e.message)}
  },'RefreshCw'));
 }
 t.dataset.restart=String(restart);
 toastTimer=setTimeout(()=>t.hidden=true,restart?8000:3000);
}
function closeMenu(focus=false){
 if(menu.hidden)return;
 menu.hidden=true;popupAnchor?.setAttribute('aria-expanded','false');
 if(focus)popupAnchor?.focus();popupAnchor=null;
}
function openMenu(anchor,items){
 if(popupAnchor===anchor&&!menu.hidden){closeMenu();return;}
 closeMenu();popupAnchor=anchor;anchor.setAttribute('aria-expanded','true');menu.replaceChildren();
 for(const opt of items){
  if(!opt){menu.append(make('hr'));continue;}
  const b=button('',opt.danger?'danger':'',()=>{closeMenu(true);opt.go();},opt.icon);
  b.role=opt.checked==null?'menuitem':'menuitemradio';
  const label=make('div','',opt.text);if(opt.note)label.append(make('small','',opt.note));b.append(label);
  if(opt.checked!=null)b.setAttribute('aria-checked',opt.checked);
  if(opt.checked){const ok=svg('Check');ok.classList.add('check');b.append(ok);}
  b.disabled=!!opt.disabled;menu.append(b);
 }
 menu.hidden=false;
 const r=anchor.getBoundingClientRect(),width=menu.offsetWidth,h=menu.offsetHeight;
 const above=r.bottom+h+13>innerHeight&&r.top>h;
 menu.style.left=Math.max(9,Math.min(innerWidth-width-10,anchor.matches('.mode')?r.left:r.right-width))+'px';
 menu.style.top=Math.max(8,Math.min(innerHeight-h-8,above?r.top-h-7:r.bottom+7))+'px';
 menu.style.setProperty('--origin',(above?'bottom ':'top ')+(anchor.matches('.mode')?'left':'right'));
 if(anchor.matches(':focus-visible'))menu.querySelector('[aria-checked=true],button:not(:disabled)')?.focus();
}
document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target)&&!popupAnchor?.contains(e.target))closeMenu();});
window.addEventListener('blur',()=>{closeMenu();$('#drop').hidden=true;});
window.addEventListener('resize',()=>closeMenu());
$('#scroll').addEventListener('scroll',()=>closeMenu());
function setLayout(next){
 if(layout!==next&&!noMotion&&!reduced.matches&&document.startViewTransition){
  document.startViewTransition(()=>applyLayout(next));
 }else applyLayout(next);
}
function applyLayout(next){
 layout=next;localStorage.layout=layout;apps.classList.toggle('rows',layout==='list');
 for(const x of ['grid','list'])$('#'+x).setAttribute('aria-pressed',layout===x);
}
applyLayout(layout);
function drawBypass(info){
 if(!info)return;
 const label={smart:'Умный',custom:'Свои правила',global:'Глобальный',plain:'Выкл.'};
 const {appliedMode,selectedMode,pending}=info;
 const current=appliedMode||selectedMode, next=appliedMode&&appliedMode!==selectedMode;
 const chip=$('#bypass'),extra=chip.querySelector('small');
 const text='Обход · '+label[current];
 chip.querySelector('span').textContent=text;
 chip.dataset.active=appliedMode?(current==='plain'?'off':'on'):'idle';
 extra.hidden=!pending;extra.textContent=next?'→ '+label[selectedMode]:'•';
 const hint=appliedMode?(current==='plain'?'Прямой режим':'Активный режим — '+label[current]):'Ядро остановлено. При запуске — '+label[selectedMode];
 chip.title=hint+(pending?'\nПосле перезапуска ядра — '+label[selectedMode]+' с новыми настройками.':'')+'\nОткрыть маршрутизацию';
 chip.setAttribute('aria-label','Обход. '+chip.title)
}
$('#bypass').onclick=()=>openNetwork('rules');
const displayName=t=>t.name||t.original||(t.id===1?'Ungoogled Chromium':appName(t.path));
function renameApp(t){
 panel('rename','Переименовать приложение','renamePanel');
 const input=make('input','nwInput'),original=t.original||(t.id===1?'Ungoogled Chromium':appName(t.path));
 input.type='text';input.value=displayName(t);input.placeholder=original;input.maxLength=251;input.spellcheck=false;
 input.setAttribute('aria-label','Название приложения и ярлыка');
 const hint=make('small','','Так же будет называться новый ярлык на рабочем столе.');
 const message=make('p','renameError');message.setAttribute('role','alert');message.hidden=true;
 const reset=button('По умолчанию','resetName',()=>{input.value=original;refresh();input.focus();input.select()},'RotateCw');
 const cancel=button('Отмена','secondary',dismiss);
 const save=button('Сохранить','primary',submit);
 const actions=make('div','row');actions.append(reset,cancel,save);
 modal.append(input,hint,message,actions);
 function refresh(){message.hidden=true;reset.disabled=input.value===original;save.disabled=!input.value.trim()}
 async function submit(){
  if(save.disabled)return;
  save.disabled=true;input.disabled=true;reset.disabled=true;
  let result;
  try{result=await api.rename(t.id,input.value===original?null:input.value)}catch{result={error:'Не удалось сохранить имя.'}}
  if(!input.isConnected||dialogKind!=='rename')return;
  if(result.error){input.disabled=false;refresh();message.textContent=result.error;message.hidden=false;input.focus();return}
  dismiss()
 }
 input.oninput=refresh;input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();submit()}};
 refresh();input.focus();input.select()
}
function createCard(item,i){
 const c=make('article','card'),name=displayName(item);
 c.id='app'+item.id;c.style.animationDelay=Math.min(i,8)*45+'ms';c.style.viewTransitionName='app-'+item.id;
 const top=make('div','cardTop'),meta=make('div','meta'),h=make('h3','',name);
 h.title=item.site||item.path;
 const more=button('','more',()=>{const t=c.entry;
  openMenu(more,[{text:'Переименовать',icon:'RenamePencil',go:()=>renameApp(c.entry)},{text:'Создать ярлык',note:'На рабочем столе',icon:'SquareArrowOutUpRight',go:()=>send('link',t.id)},
   null,{text:'Убрать из списка',icon:'Trash2',danger:true,disabled:!!t.state||!!model.reload,go:()=>send('remove',t.id)}]);
 },'Ellipsis');more.title='Действия';more.setAttribute('aria-label','Действия — '+name);more.setAttribute('aria-haspopup','menu');
 top.append(appIcon(item.path,c),make('span','stateLabel','Запущено'),more);
 const mode=button('','mode',()=>{
  const t=c.entry;
  openMenu(mode,[2,0,1].map(m=>({text:modes[m],note:['Только параметр --proxy-server','Только переменная ALL_PROXY','Параметр запуска и переменные'][m],icon:['AppWindow','SlidersHorizontal','Layers'][m],checked:t.mode===m,go:()=>send('mode',t.id,m)})));
 });
 mode.title='Режим прокси';mode.setAttribute('aria-haspopup','menu');
 const run=button('','run',()=>{const t=c.entry;if(!t.state||t.state===2)send(t.state?'stopOne':'run',t.id);});
 meta.append(h,mode);c.append(top,meta,run);
 c.onpointermove=e=>{if(noMotion||reduced.matches)return;const r=c.getBoundingClientRect();c.style.setProperty('--x',e.clientX-r.left+'px');c.style.setProperty('--y',e.clientY-r.top+'px');};
 return c;
}
function drawCards(){
 const q=query.value.toLocaleLowerCase().trim(),keep=new Set(),frag=document.createDocumentFragment();
 let shown=0;const same=new Map();
 for(const t of model.items){const n=displayName(t).toLowerCase();same.set(n,(same.get(n)||0)+1);}
 for(const t of model.items){
  let c=document.getElementById('app'+t.id);
  if(!c){c=createCard(t,shown);frag.append(c);}
  const old=c.entry;c.entry=t;keep.add(c);
  const name=displayName(t);
  c.hidden=!!q&&!name.toLowerCase().includes(q)&&!appName(t.path).toLowerCase().includes(q);
  if(!c.hidden)shown++;
  const run=c.querySelector('.run'),mode=c.querySelector('.mode');
  const label=['Запустить','Запуск…','Закрыть','Закрытие…'][t.state];
  if(!old||displayName(old)!==name){
   const h=c.querySelector('h3');h.textContent=name;h.title=name+'\n'+(t.site||t.path);
   c.querySelector('.more').setAttribute('aria-label','Действия — '+name);
   run.setAttribute('aria-label',label+' — '+name);
   const badge=c.querySelector('.appIcon');if(!badge.classList.contains('loaded'))badge.textContent=Array.from(name)[0]?.toUpperCase()||'•'
  }
  run.disabled=t.state===1||t.state===3||!!model.quitting;
  if(!old||t.state!==old.state){
   const g=svg(['Play','LoaderCircle','Square','LoaderCircle'][t.state]);
   if(t.state%2)g.classList.add('spin');
   run.replaceChildren(g,label);run.setAttribute('aria-label',label+' — '+name);
   c.classList.toggle('live',t.state===2);
  }
  if(t.site){
   mode.textContent='Веб-приложение';mode.disabled=true;mode.removeAttribute('aria-haspopup');mode.title=t.site;
   c.querySelector('.appIcon').title=t.site
  }else if(!old||old.mode!==t.mode)mode.replaceChildren(modes[t.mode],svg('ChevronDown'));
  const duplicate=same.get(name.toLowerCase())>1;
  let sub=c.querySelector('.sub');
  if(duplicate&&!sub){sub=make('small','sub',t.site||t.path);sub.title=t.site||t.path;c.querySelector('h3').after(sub);}
  if(!duplicate)sub?.remove();
 }
 for(const c of [...apps.children])if(!keep.has(c))c.remove();
 apps.append(frag);apps.classList.toggle('few',shown<=2);$('#num').textContent=model.items.length;$('#empty').hidden=shown>0;
}
$('#power').onclick=()=>{
 if(model.powerBusy)return;
 send('power',!model.karing)
};
function serviceStates(){
 if(model.manualOff)return ['',''];
 if(model.dirty&&model.phase===5)return ['',''];
 let k=model.phase===5||model.phase===4||model.keep||model.karing,px=model.proxy;
 return [model.reload||model.phase===3?'pending':k?'on':'',model.phase===2?'pending':px?'on':''];
}
function state(data){
 const added=model.items.length&&data.items.length>model.items.length;
 model=data;drawBypass(model.routing);
 const power=$('#power');
 power.disabled=!!(model.powerBusy||model.quitting||model.items.some(x=>x.state===1));
 power.setAttribute('aria-pressed',String(!!model.karing));
 power.setAttribute('aria-busy',String(!!model.powerBusy));
 power.title=model.karing?'Выключить прокси, оставив приложения открытыми':'Включить прокси';
 power.setAttribute('aria-label',power.title);
 const banner=$('#toast');
 if(banner.dataset.restart==='true'&&!model.routing?.pending)banner.hidden=true;
 const heading=model.powerBusy?'Переключение…':model.manualOff?'Прокси выключен':model.wifiError&&!model.quitting?'Ожидание Wi-Fi':model.dirty&&model.phase===5?'Прокси недоступен':model.quitting?'Завершение…':model.reload?'Перезапуск sing-box':model.phase===0?(model.karing?'Прокси включён':'Готов к запуску'):model.phase===5?'Сеанс активен':model.phase===6?'Отключение…':'Подключение…';
 if($('#summary').textContent!==heading){$('#summary').textContent=heading;
  if(!noMotion&&!reduced.matches)$('#summary').animate([{opacity:0,translate:'0 5px'},{opacity:1,translate:'0 0'}],{duration:280,easing:'ease-out'});}
 const st=serviceStates();
 ['karing','proxy'].forEach((id,i)=>{$('#'+id).className=st[i];$('#'+id).title=st[i]==='on'?'В сеансе':st[i]==='pending'?'Запуск…':'Вне сеанса';});
 $('#proxy').title=model.wifiError||model.wifi||'Адаптер Wi-Fi';
 if(dialogKind==='session')serviceDetails();
 window.updateWave(model.phase===5);
 if(added&&query.value){query.value='';$('#searchBox').classList.remove('expanded');query.hidden=$('#clear').hidden=true;}
 drawCards();
 if(added)apps.lastElementChild?.scrollIntoView({block:'nearest',behavior:noMotion||reduced.matches?'instant':'smooth'});
}
let suspendedNetwork=null;
function dismiss(){
 if(dialogKind==='siteAddress')send('siteAddress',null);
 if(dialogKind==='settings'&&suspendedNetwork){
  const saved=suspendedNetwork;suspendedNetwork=null;
  modal.className='networkPanel';dialogKind='network';modal.replaceChildren(...saved.nodes);
  const body=modal.querySelector('.nwBody');if(body)body.scrollTop=saved.top;
  clearInterval(nwTimer);nwTimer=setInterval(pollNet,2500);
  if(!nwData){openNetwork(nwTab);return}
  if(saved.data!==nwData||saved.busy!==nwBusy||saved.tab!==nwTab)renderNetwork();
  pollNet();return
 }
 suspendedNetwork=null;
 if(dialogKind==='confirm')send('reply',false);
 dialogKind='';$('#updates').inert=false;$('#settings').inert=false;modal.close();document.body.classList.remove('panelOpen');for(const el of document.querySelectorAll('body > .hero,body > main,body > footer'))el.inert=false;previousFocus?.focus?.({preventScroll:true});
}
function panel(kind,heading,cls=''){
 closeMenu();
 if(!modal.open)previousFocus=document.activeElement;
 if(kind!=='settings')suspendedNetwork=null;
 $('#updates').inert=true;$('#settings').inert=kind!=='network'&&kind!=='settings';
 dialogKind=kind;modal.className=cls;modal.replaceChildren();
 const h=make('div','hgroup'),x=button('','',dismiss,'X');x.setAttribute('aria-label','Закрыть');
 const title=make('h2','',heading);title.id='dialogTitle';h.append(title,x);modal.append(h);
 modal.setAttribute('aria-labelledby','dialogTitle');
 if(!modal.open){
  document.body.classList.add('panelOpen');
  for(const el of document.querySelectorAll('body > .hero,body > main,body > footer'))el.inert=true;
  modal.show()
 }
}
document.querySelector('#scrim').onclick=dismiss;
modal.oncancel=e=>{e.preventDefault();dismiss();};
modal.onclick=e=>{if(e.target!==modal)return;const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss();};
function confirmation({kind,text,promptId}){
 if(kind>=2&&kind<=6){
  const titles={2:'Завершить принудительно?',3:'Остановить сеанс?',4:'Приложение уже запущено',5:'Закрыть приложение?',6:'Закрыть приложения для обновления?'};
  const actions={2:'Завершить принудительно',3:'Остановить всё',4:'Завершить и запустить',5:'Закрыть приложение',6:'Закрыть и обновить'};
  panel('confirm',titles[kind],'renamePanel checkPanel');
  const list=make('div','closeTargets');
  for(const label of kind===4?[text.name+' · процессов: '+text.count]:text)list.append(make('div','',label));
  const line=make('label','checkLine'),box=make('input');box.type='checkbox';box.checked=false;
  const warning=kind===2||kind===4;
  if(warning)modal.append(make('p','','При принудительном завершении несохранённые изменения могут пропасть.'));
  line.append(box,make('span','',warning?'Подтверждаю принудительное завершение':kind===6?'Закрыть приложения и перезапустить лаунчер':'Подтверждаю закрытие'));
  const bar=make('div','row'),cancel=button('Назад','secondary',dismiss);
  const ok=button(actions[kind],warning?'secondary forceChoice':'primary',()=>{
   if(!box.checked||dialogKind!=='confirm')return;
   send('reply',{checked:true},promptId);dialogKind='';dismiss()
  });
  ok.disabled=true;box.onchange=()=>{ok.disabled=!box.checked};
  bar.append(ok,cancel);modal.append(list,line,bar);cancel.focus();return
 }
 panel('confirm',['Proxy Launcher','Убрать из списка?','Завершить принудительно?','Остановить всё?'][kind]);
 if(kind===1)modal.append(make('b','',text),make('p','','Связанные ярлыки исчезнут с рабочего стола. Программа останется на компьютере.'));
 else modal.append(make('p','',kind===3?'Приложения сеанса, сетевые службы будут закрыты принудительно. Несохранённые изменения могут пропасть. Лаунчер останется открыт.':text));
 const bar=make('div','row'),cancel=button('Отмена','secondary',dismiss);
 if(kind)bar.append(cancel);
 const ok=button(['Понятно','Убрать','Завершить','Остановить'][kind],kind?'primary danger':'primary',()=>{send('reply',true);dialogKind='';dismiss();});
 bar.append(ok);modal.append(bar);(kind?cancel:ok).focus();
}
function serviceDetails(){
 panel('session','Текущий сеанс');
 const st=serviceStates();
 ['sing-box','Wi-Fi'].forEach((name,i)=>{
  const row=make('div','serviceRow '+st[i]);row.append(make('i'),make('b','',name),make('small','',st[i]==='on'?'В сеансе':st[i]==='pending'?'Запуск…':'Вне сеанса'));modal.append(row);
 });
 modal.append(make('hr'),make('p','',model.phase===0?'Выберите приложение. Лаунчер запустит нужные службы автоматически.':'Здесь показано состояние приложений лаунчера. Маршрут интернет-трафика не проверяется.'));
}
function settings(){
 if(dialogKind==='network'){
  clearInterval(nwTimer);
  suspendedNetwork={nodes:[...modal.childNodes],top:modal.querySelector('.nwBody')?.scrollTop||0,data:nwData,busy:nwBusy,tab:nwTab};
 }
 panel('settings','Оформление');
 if(suspendedNetwork)modal.append(button('Назад к подключению','secondary',dismiss));
 const row=make('div','serviceRow'),choices=make('div','swatches');
 for(const [id,color,label] of [['mint','#73f5ce','Мята'],['violet','#c5afff','Сирень'],['orange','#ffbd7d','Персик'],['blue','#7cbaff','Синий'],['red','#ff777e','Красный']]){
  const b=button('','',()=>{tone=id;preferences();settings();},id===tone?'Check':null);
  b.style.setProperty('--color',color);b.title=label;b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',id===tone);choices.append(b);
 }
 row.append(make('b','','Цвет акцента'),choices);modal.append(row,make('hr'));
 const motion=make('div','serviceRow'),sw=button('','toggle',()=>{noMotion=!noMotion;preferences();sw.setAttribute('aria-checked',!noMotion);});
 sw.role='switch';sw.setAttribute('aria-checked',!noMotion&&!reduced.matches);sw.setAttribute('aria-label','Анимации');sw.disabled=reduced.matches;
 motion.append(make('b','',reduced.matches?'Анимации отключены в Windows':'Анимации'),sw);modal.append(motion,make('hr'),make('small','','Proxy Launcher 4.0 Alpha 8.8   ·   Windows x64'));
}
function askSiteAddress({name}){
 panel('siteAddress','Адрес сайта','sitePrompt');
 const input=make('input','nwInput');input.type='url';input.placeholder='https://example.com';input.setAttribute('aria-label','Адрес сайта');
 const warn=make('small','nwError'),bar=make('div','row');
 function submit(){
  let url;
  try{
   url=new URL(input.value.trim());
   if(!/^https?:$/.test(url.protocol)||url.username||url.password||url.href.length>4096)throw Error()
  }catch{warn.textContent='Введите адрес сайта с https:// или http://';input.focus();return}
  dialogKind='';dismiss();send('siteAddress',url.href)
 }
 input.onkeydown=e=>{if(e.key==='Enter')submit()};
 bar.append(button('Отмена','secondary',dismiss),button('Добавить','primary',submit));
 modal.append(make('p','','В ярлыке «'+name+'» указан только идентификатор приложения. Введите адрес один раз для отдельного профиля.'),input,warn,bar);
 input.focus()
}
const processSites=new Map();
function pick(){
 panel('pick','Запущенные приложения','process');
 const box=make('div','lookup'),filter=make('input');filter.placeholder='Поиск по названию';filter.autocomplete='off';filter.setAttribute('aria-label',filter.placeholder);
 box.append(svg('Search'),filter);
 const list=make('div');list.id='processList';list.role='listbox';
 const bottom=make('div','row'),add=button('Добавить','primary',()=>{
  if(wanted<0)return;send('process',processItems[wanted]);dismiss();
 },'Plus'),refresh=button('','secondary',()=>{send('list');},'RefreshCw');
 refresh.title='Обновить';refresh.setAttribute('aria-label',refresh.title);
 bottom.append(refresh,button('Выбрать из файла','secondary',()=>{dismiss();send('browse');},'FolderOpen'),add);
 modal.append(box,list,make('small','','Если сайт отображается как браузер, выберите его ярлык из файла.'),bottom);filter.focus();
 list.append(make('p','empty','Поиск приложений…'));add.disabled=true;
 function select(n){
  list.querySelector('[aria-selected=true]')?.setAttribute('aria-selected','false');
  wanted=n;add.disabled=n<0;
  if(n>=0){list.children[n].setAttribute('aria-selected','true');list.children[n].scrollIntoView({block:'nearest'});}
 }
 function update(previous){
  processItems=modal.entries.filter(p=>(processSites.has(p)?processSites.get(p).name+' '+processSites.get(p).host:appName(p)).toLowerCase().includes(filter.value.toLowerCase().trim()));
  list.replaceChildren();list.scrollTop=0;
  for(const [index,path] of processItems.entries()){
   const row=button('','item',()=>select(index));row.role='option';row.tabIndex=-1;
   row.ondblclick=()=>{select(index);add.click();};
   const site=processSites.get(path);
   const info=make('div');info.append(make('b','',site?.name||appName(path)),make('small','',site?('Веб-приложение · '+site.host):path));row.title=site?.host||path;
   row.append(appIcon(path),info);list.append(row);
  }
  if(!processItems.length)list.append(make('div','empty',filter.value?'Совпадений нет':'Нет новых приложений'));
  select(processItems.length?Math.max(0,processItems.indexOf(previous)):-1);
 }
 modal.entries=[];modal.refresh=update;filter.oninput=update;
 filter.onkeydown=e=>{
  if(e.key==='Enter'){e.preventDefault();add.click();}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(processItems.length)select(Math.min(processItems.length-1,Math.max(0,wanted+(e.key==='ArrowDown'?1:-1))));}
 };
 send('list');
}
function search(on){
 $('#searchBox').classList.toggle('expanded',on);query.hidden=$('#clear').hidden=!on;
 if(on)query.focus();else{query.value='';drawCards();}
}
$('#grid').onclick=()=>setLayout('grid');$('#list').onclick=()=>setLayout('list');
$('#add').onclick=()=>openMenu($('#add'),[
 {text:'Выбрать из файла',icon:'FolderOpen',go:()=>send('browse')},
 {text:'Из запущенных',icon:'AppWindow',go:pick}]);
$('#openSearch').onclick=()=>search(true);query.oninput=drawCards;
$('#reset').onclick=$('#clear').onclick=()=>search(false);
$('#settings').onclick=settings;$('#karing').onclick=()=>openNetwork('servers');$('#proxy').onclick=()=>openNetwork('servers');$('#network').onclick=()=>openNetwork('servers');
for(const id of ['min','max','close','mainLink','stop'])$('#'+id).onclick=()=>send(id);
document.addEventListener('keydown',e=>{
 if(modal.open){
  if(e.key==='Escape'){e.preventDefault();dismiss();return}
  if(e.key==='F5'&&dialogKind==='pick'){e.preventDefault();send('list');}
  return;
 }
 if(!menu.hidden){
  if(e.key==='Escape'){e.preventDefault();closeMenu(true);return;}
  if(e.key==='Tab'){closeMenu();return;}
  const options=[...menu.querySelectorAll('button:not(:disabled)')];
  if(options.length&&['ArrowDown','ArrowUp'].includes(e.key)){
   e.preventDefault();let i=options.indexOf(document.activeElement);
   options[i===-1?(e.key==='ArrowUp'?options.length-1:0):(i+(e.key==='ArrowUp'?-1:1)+options.length)%options.length].focus();
  }
  return;
 }
 if(e.key==='Escape'&&!query.hidden)search(false);
 if(e.ctrlKey&&e.code==='KeyF'){e.preventDefault();search(true);}
 if(e.ctrlKey&&e.code==='KeyO'){e.preventDefault();send('browse');}
 if(e.key==='F5'||(e.ctrlKey&&e.code==='KeyR'))e.preventDefault();
});
let dragTimer;
document.addEventListener('dragover',e=>{
 e.preventDefault();if(modal.open||!e.dataTransfer.types.includes('Files'))return;
 closeMenu();$('#drop').hidden=false;e.dataTransfer.dropEffect='copy';clearTimeout(dragTimer);
 dragTimer=setTimeout(()=>$('#drop').hidden=true,390);
});
document.addEventListener('drop',e=>{
 e.preventDefault();$('#drop').hidden=true;
});
api.listen((name,data)=>{
 if(name==='serverInfo'){
  const label=$('#serverName'),ping=$('#serverPing');
  label.textContent=data.name;
  ping.textContent=data.ping;ping.hidden=!data.ping;
  ping.dataset.failed=String(data.ping==='Нет ответа');
  $('#network').title=[data.name,data.live?data.ping:'Нет подключения','Серверы, подписки и маршрутизация'].filter(Boolean).join(' · ');
 }
 if(name==='state')state(data);
 if(name==='siteAddress')askSiteAddress(data);
 if(name==='siteProcesses'&&dialogKind==='pick'){
  const selected=processItems[wanted];
  for(const site of data)processSites.set(site.key,site);
  modal.entries=[...processSites.keys(),...modal.entries];
  modal.refresh(selected)
 }
 if(name==='processes'&&dialogKind==='pick'){
  for(const key of processSites.keys())cache.delete(key);
  processSites.clear();for(const site of data.sites)processSites.set(site.key,site);
  for(const path of data.paths)cache.delete(path);
  modal.entries=[...processSites.keys(),...data.paths];modal.refresh()
 }
 if(name==='siteIcon'){
  cache.delete(data);
  const t=model.items.find(x=>x.path===data),card=t&&document.getElementById('app'+t.id);
  if(card)card.querySelector('.appIcon').replaceWith(appIcon(data,card))
 }
 if(name==='dialog')confirmation(data);
 if(name==='cancel'&&modal.open)dismiss();
 if(name==='toast')toast(data);
 if(name==='max'){$('#max').replaceChildren(svg(data?'Copy':'Square',14));$('#max').title=data?'Восстановить':'Развернуть';$('#max').setAttribute('aria-label',$('#max').title);}
});
