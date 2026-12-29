'use strict';
let wirelessOff=false,wirelessTimer,wirelessSerial=0,wirelessBlocked=false,wirelessScan;
function openWireless(){
 if(!wirelessOff)return;
 clearTimeout(wirelessTimer);clearInterval(nwTimer);
 const serial=++wirelessSerial;
 const live=()=>dialogKind==='wireless'&&serial===wirelessSerial&&wirelessOff;
 async function settings(){
  if(!live())return;
  try{await nwCall('wlanSettings')}catch{if(live())toast('Откройте параметры Wi-Fi в Windows.')}
 }
 function simple(){
  if(!wirelessOff||serial!==wirelessSerial)return;
  wirelessBlocked=true;
  panel('wireless','Сначала подключитесь к Wi-Fi','wirelessPanel');
  const bar=make('div','nwBar');
  bar.append(nwAction('Подключиться',settings,null,true));
  modal.append(bar)
 }
 if(wirelessBlocked)return simple();
 panel('wireless','Wi-Fi не подключён','wirelessPanel');
 const status=nwText('Ищем доступные сети…'),list=make('div','nwBody'),actions=make('div','nwBar');
 const refresh=nwAction('Обновить',openWireless,'RefreshCw');
 refresh.disabled=true;
 actions.append(refresh,nwAction('Wi-Fi в Windows',settings),nwAction('Позже',dismiss));
 modal.append(status,list,actions);
 async function connect(row){
  if(!live())return;
  if(!row.saved){status.textContent='Выберите «'+row.ssid+'» в панели Windows и подключитесь.';return settings()}
  const lock=flag=>{refresh.disabled=flag;for(const b of list.querySelectorAll('button'))b.disabled=flag};
  lock(true);status.textContent='Подключаемся к «'+row.ssid+'»…';
  try{
   await nwCall('wlanJoin',row.key);
   if(live())status.textContent='Подключено. Ожидаем IP-адрес…'
  }catch{if(live())simple()}
  finally{if(live())lock(false)}
 }
 if(!wirelessScan){
  const scan=nwCall('wlanScan').finally(()=>{if(wirelessScan===scan)wirelessScan=null});
  wirelessScan=scan
 }
 wirelessScan.then(({rows,warning})=>{
  if(!live())return;
  if(!rows.length&&warning)return simple();
  status.textContent=rows.length?'Выберите сеть для подключения.':'Сетей не найдено. Включите Wi-Fi и повторите поиск.';
  for(const row of rows){
   const line=make('div','wirelessRow'),label=make('div','nwName'),title=make('b','',row.ssid);
   title.title=row.ssid;title.dir='auto';
   label.append(title,make('small','',[row.signal+'%',row.secure?'Защищённая':'Открытая',row.adapter].filter(Boolean).join(' · ')));
   line.append(label,row.connected?make('small','','Подключено'):nwAction(row.saved?'Подключиться':'Открыть в Windows',()=>connect(row),null,row.saved));list.append(line)
  }
 }).catch(()=>{if(live())simple()}).finally(()=>{if(live())refresh.disabled=false})
}
api.listen((name,data)=>{
 const required=name==='wifiRequired';
 const w=required?data:name==='networkChanged'?data.wifi:null;
 if(!w)return;
 if(w.selected||(w.options||[]).some(a=>a.up&&(!w.id||w.id===a.id))){
  clearTimeout(wirelessTimer);wirelessOff=false;wirelessBlocked=false;wirelessSerial++;wirelessScan=null;
  if(dialogKind==='wireless'){dismiss();toast('Wi-Fi подключён')}
  return
 }
 if(w.unavailable)wirelessBlocked=true;
 if(wirelessOff&&!required)return;
 wirelessOff=true;
 clearTimeout(wirelessTimer);
 function prompt(){
  if(!wirelessOff||dialogKind==='wireless')return;
  if(!required&&(modal.open||document.hidden)){wirelessTimer=setTimeout(prompt,1500);return}
  openWireless()
 }
 if(required)prompt();else wirelessTimer=setTimeout(prompt,1800)
})
