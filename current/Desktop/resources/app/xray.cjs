'use strict';
function isX(n){return ['xhttp','splithttp'].includes(n.config.transport?.type)}
function xray(nodes,ports,bridge){
 const inbounds=[],outbounds=[],rules=[];
 for(const n of nodes.filter(isX)){
 const c=n.config,t=c.transport,l=c.tls||{},r=l.reality,tag=n.id;
 if(!['vless','vmess','trojan'].includes(c.type))throw Error('XHTTP: неизвестный протокол');
 const host=t.host||t.headers?.Host||'';
 const xhttpSettings={host:Array.isArray(host)?host[0]:host,path:t.path||'/',mode:t.mode||'auto'};
 if(t.extra){const e=typeof t.extra==='string'?JSON.parse(t.extra):t.extra;xhttpSettings.extra=Object.fromEntries(Object.entries(e).filter(([k])=>['scMaxEachPostBytes','scMinPostsIntervalMs','xPaddingBytes','noGRPCHeader','xmux','noSSEHeader'].includes(k)))}
 const streamSettings={network:'xhttp',xhttpSettings,security:r?.enabled?'reality':l.enabled?'tls':'none'};
 if(r?.enabled)streamSettings.realitySettings={serverName:l.server_name,fingerprint:l.utls?.fingerprint||'chrome',publicKey:r.public_key,shortId:r.short_id||''};
 else if(l.enabled)streamSettings.tlsSettings={serverName:l.server_name,alpn:l.alpn,fingerprint:l.utls?.fingerprint,allowInsecure:!!l.insecure};
 if(!bridge)throw Error('Не задан локальный порт Wi-Fi для Xray');
 streamSettings.sockopt={dialerProxy:'USB_Direct'};
 const ep={address:c.server,port:c.server_port};
 const settings=c.type==='trojan'?{...ep,password:c.password}:{...ep,id:c.uuid,...(c.type==='vless'?{encryption:'none',flow:c.flow||''}:{security:c.security||'auto'})};
 inbounds.push({listen:'127.0.0.1',port:ports[tag],protocol:'socks',settings:{udp:true},tag:'in-'+tag});
 outbounds.push({protocol:c.type,tag,settings,streamSettings});rules.push({type:'field',inboundTag:['in-'+tag],outboundTag:tag});
 }
 if(!inbounds.length)return null;
 outbounds.push({protocol:'socks',tag:'USB_Direct',settings:{address:'127.0.0.1',port:bridge}});
 return {log:{loglevel:'warning'},inbounds,outbounds,routing:{rules}}
}
module.exports={isX,xray};
