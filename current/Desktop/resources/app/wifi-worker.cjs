'use strict';
const port=process.parentPort;
let wlan;
port.on('message',async ({data:{seq,op,key,id}})=>{
 try{
  let result;
  if(op==='adapters')result=require('./wifi.cjs').adapters();
  else if(op==='wlanScan'||op==='wlanJoin'){
   wlan??=require('./wlan.cjs').controller();
   result=await wlan(op,key,id)
  }else throw Error('Неизвестный запрос Wi-Fi');
  port.postMessage({seq,result})
 }catch(e){port.postMessage({seq,error:e.message||'Ошибка Wi-Fi',code:Number(e.wlanCode)||0})}
})
