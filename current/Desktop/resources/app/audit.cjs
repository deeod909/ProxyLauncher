'use strict';
// Windows MIB_TCPROW_OWNER_PID and MIB_TCP6ROW_OWNER_PID, established rows only.
function rows(buf,v6){
 const result=[],stride=v6?56:24,count=buf.readUInt32LE();
 if(count>(buf.length-4)/stride)throw Error('Неполная таблица TCP');
 function address(off){
  if(!v6)return buf.subarray(off,off+4).join('.');
  const a=buf.subarray(off,off+16);
  if(a.subarray(0,12).toString('hex')==='00000000000000000000ffff')return a.subarray(12).join('.');
  return a.equals(Buffer.from('00000000000000000000000000000001','hex'))?'::1':'IPv6'
 }
 for(let i=0;i<count;i++){
  const o=4+stride*i;
  if(buf.readUInt32LE(o+(v6?48:0))!==5)continue;
  result.push({pid:buf.readUInt32LE(o+stride-4),local:address(o+(v6?0:4)),remote:address(o+(v6?24:12))})
 }
 return result
}
function snapshot(tcp){
 return [2,23].flatMap(family=>{
  const size=new Uint32Array([65536]);
  for(let i=0;i<4&&size[0]<=16777216;i++){
   const b=Buffer.alloc(size[0]),code=tcp(b,size,0,family,4,0);
   if(code===122)continue;
   if(code)throw Error('Windows TCP '+code);
   return rows(b,family===23)
  }
  throw Error('Не удалось получить таблицу TCP')
 })
}
function inspect(table,core,apps,ip){
 let total=0,wrong=0;
 const direct=new Map();
 for(const {pid,local,remote} of table){
  if(remote==='::1'||remote.startsWith('127.'))continue;
  if(core.has(pid)){total++;if(local!==ip)wrong++}
  else if(apps.has(pid)){
   const name=apps.get(pid);direct.set(name,(direct.get(name)||0)+1)
  }
 }
 return {total,wrong,direct:[...direct]}
}
function binding(cfg,link,xr){
 const local='127.0.0.1',bound=x=>x.bind_interface===link.name&&x.inet4_bind_address===link.ip&&!x.detour;
 const dns=cfg.dns.servers;
 const bridge=cfg.inbounds.find(x=>x.tag==='xray-wifi');
 const ok=link.ip&&link.name&&link.dns&&dns.length===1&&dns[0].server===link.dns&&bound(dns[0])&&
 cfg.dns.final==='wifi-dns'&&cfg.route.default_domain_resolver==='wifi-dns'&&
 cfg.inbounds.every(x=>x.listen===local)&&cfg.experimental.clash_api.external_controller.startsWith(local+':')&&
 cfg.outbounds.every(x=>x.type==='selector'||bound(x)||(x.type==='socks'&&x.server===local&&xr?.inbounds.some(y=>y.port===x.server_port&&y.listen===local)))&&
 (!xr||(bridge&&xr.inbounds.every(x=>x.listen===local)&&xr.outbounds.every(x=>x.tag==='USB_Direct'?x.settings.address===local&&x.settings.port===bridge.listen_port:x.streamSettings?.sockopt?.dialerProxy==='USB_Direct')));
 if(!ok)throw Error('Не подтверждена привязка ядра и DNS к Wi-Fi. Запуск остановлен.')
}
module.exports={rows,snapshot,inspect,binding}
