'use strict';
let wirelessManual=false,wirelessOff=false,wirelessTimer,wirelessSerial=0;
function openWireless(back=false){
 clearTimeout(wirelessTimer);
 const serial=++wirelessSerial;wirelessManual=back;
 clearInterval(nwTimer);
 panel('wireless',back?'Сети Wi-Fi':'Wi-Fi не подключён','wirelessPanel');
 const status=nwText('Ищем доступные сети…'),list=make('div','nwBody'),actions=make('div','nwBar');
 const live=()=>dialogKind==='wireless'&&serial===wirelessSerial;
 const close=()=>back?openNetwork('chain'):dismiss();
 async function settings(){
  try{await nwCall('wlanSettings')}catch{if(live())status.textContent='Откройте параметры Wi-Fi в Windows.'}
 }
 const refresh=nwAction('Обновить',()=>openWireless(back),'RefreshCw');
 refresh.disabled=true;
 actions.append(refresh,nwAction('Wi-Fi в Windows',settings),nwAction(back?'Назад':'Позже',close));
 modal.append(status,list,actions);
 async function connect(row){
  if(!row.saved){status.textContent='Выберите «'+row.ssid+'» в панели Windows и подключитесь.';return settings()}
  const lock=flag=>{refresh.disabled=flag;for(const b of list.querySelectorAll('button'))b.disabled=flag};
  lock(true);status.textContent='Подключаемся к «'+row.ssid+'»…';
  try{
   await nwCall('wlanJoin',row.key);
   if(live()){status.textContent='Подключено. Ожидаем IP-адрес…';if(back)close()}
  }catch(e){if(live())status.textContent=e.message}
  finally{if(live())lock(false)}
 }
 nwCall('wlanScan').then(({rows,warning})=>{
  if(!live())return;
  status.textContent=warning||(rows.length?'Выберите сеть для подключения.':'Сетей не найдено. Включите Wi-Fi и повторите поиск.');
  for(const row of rows){
   const line=make('div','wirelessRow'),label=make('div','nwName'),title=make('b','',row.ssid);
   title.title=row.ssid;title.dir='auto';
   label.append(title,make('small','',[row.signal+'%',row.secure?'Защищённая':'Открытая',row.adapter].filter(Boolean).join(' · ')));
   line.append(label,row.connected?make('small','','Подключено'):nwAction(row.saved?'Подключиться':'Открыть в Windows',()=>connect(row),null,row.saved));list.append(line)
  }
 }).catch(e=>{if(live())status.textContent=e.message}).finally(()=>{if(live())refresh.disabled=false})
}
api.listen((name,data)=>{
 if(name!=='networkChanged'||!data.wifi)return;
 const w=data.wifi;
 if(w.unavailable){clearTimeout(wirelessTimer);wirelessOff=false;return}
 const off=!w.selected&&!(w.options||[]).some(a=>a.up&&(!w.id||w.id===a.id));
 if(!off){
  clearTimeout(wirelessTimer);wirelessOff=false;
  if(dialogKind==='wireless'&&!wirelessManual&&w.selected){dismiss();toast('Wi-Fi подключён · '+w.selected.name)}
  return
 }
 if(wirelessOff)return;
 wirelessOff=true;
 function prompt(){
  if(!wirelessOff)return;
  if(dialogKind==='wireless'||dialogKind==='network'&&nwTab==='chain')return;
  if(modal.open||document.hidden){wirelessTimer=setTimeout(prompt,1500);return}
  openWireless()
 }
 wirelessTimer=setTimeout(prompt,1800)
})
