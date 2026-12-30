'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),{execFile}=require('node:child_process'),{promisify}=require('node:util');
const exec=promisify(execFile), hash=v=>crypto.createHash('sha256').update(v).digest('hex').slice(0,20);
const {Ratings,groups}=require('./profiles.cjs'),{unwrap,download}=require('./subscriptions.cjs');
const {isX,xray}=require('./xray.cjs');
const {ruleSets,defaultTarget,summary}=require('./routing.cjs');
const TEST='https://www.gstatic.com/generate_204',USB='USB_Direct',MAX=2000;
const TYPES=new Set(['anytls','vless','vmess','trojan','shadowsocks','hysteria2','hysteria','tuic','socks','http']);
const clone=v=>JSON.parse(JSON.stringify(v));
const clean=s=>String(s??'').replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,180);
const b64=s=>Buffer.from(s.replace(/-/g,'+').replace(/_/g,'/'),'base64').toString('utf8');
const dec=s=>{if(s==null)return '';try{return decodeURIComponent(s)}catch{return s}};
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
const validPort=x=>Number.isInteger(Number(x))&&Number(x)>0&&Number(x)<65536;
const localHost=s=>/^(localhost|127\.|0\.|169\.254\.|::1$|\[::1\]$|10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/i.test(s);
function picked(o,keys){const out={};for(const k of keys.split(' '))if(o[k]!==undefined)out[k]=clone(o[k]);return out}
function standard(raw){
 if(!obj(raw)||!TYPES.has(raw.type)||typeof raw.server!=='string'||!validPort(raw.server_port))throw Error('Неподдерживаемый тип или адрес сервера');
 const name=clean(raw.tag||raw.name||raw.server);
 if(!name||name.toLowerCase()===USB.toLowerCase()||localHost(raw.server))throw Error('Локальные прокси добавляются отдельно');
 let o=picked(raw,'type server server_port uuid password username version method security alter_id flow packet_encoding network udp_over_tcp congestion_control udp_relay_mode zero_rtt_handshake heartbeat up_mbps down_mbps auth_str auth obfs recv_window_conn recv_window disable_mtu_discovery');
 o.server=o.server.replace(/^\[|\]$/g,'');o.server_port=Number(o.server_port);
 if(obj(raw.tls)){
  o.tls=picked(raw.tls,'enabled server_name insecure alpn min_version max_version cipher_suites disable_sni');
  if(obj(raw.tls.utls))o.tls.utls=picked(raw.tls.utls,'enabled fingerprint');
  if(obj(raw.tls.reality))o.tls.reality=picked(raw.tls.reality,'enabled public_key short_id');
  // Never import certificate/private-key paths or arbitrary local file references.
  if(Array.isArray(raw.tls.certificate)&&raw.tls.certificate.every(v=>typeof v==='string'))o.tls.certificate=raw.tls.certificate;
 }
 if(obj(raw.transport))o.transport=picked(raw.transport,'type path mode extra headers host method service_name idle_timeout ping_timeout permit_without_stream early_data_header_name max_early_data');
 if(o.type==='anytls'){
  if(typeof o.password!=='string'||!o.password.length)throw Error('AnyTLS требует пароль');
  if(!o.tls)o.tls={};
  o.tls.enabled=true;
  if(!o.tls.server_name&&!o.tls.disable_sni)o.tls.server_name=raw.sni||o.server;
  Object.assign(o,picked(raw,'idle_session_check_interval idle_session_timeout min_idle_session client_metadata'));
 }
 return {id:'s-'+hash(JSON.stringify(o)),name,config:o};
}
function transport(q){
 let t=q.get('type')||q.get('net')||'tcp';
 if(['tcp','none','raw'].includes(t))return undefined;
 if(t==='xhttp'||t==='splithttp')return {type:'xhttp',host:q.get('host')||'',path:q.get('path')||'/',mode:q.get('mode')||'auto',extra:q.get('extra')||undefined};
 if(t==='ws'||t==='httpupgrade')return {type:t,path:q.get('path')||'/',...(q.get('host')?{headers:{Host:q.get('host')}}:{})};
 if(t==='grpc')return {type:t,service_name:q.get('serviceName')||q.get('service_name')||''};
 if(t==='http'||t==='h2')return {type:'http',path:q.get('path')||'/',...(q.get('host')?{host:q.get('host').split(',')}:{})};
 throw Error('Транспорт '+t+' не поддерживается');
}
function tlsFor(q,always=false){
 let sec=q.get('security'),on=always||['tls','reality'].includes(sec)||q.get('tls')==='tls';
 if(!on)return undefined;
 let tls={enabled:true};
 let s=q.get('sni')||q.get('peer')||q.get('servername');if(s)tls.server_name=s;
 if(q.get('alpn'))tls.alpn=q.get('alpn').split(',');
 if(q.get('allowInsecure')==='1'||q.get('insecure')==='1')tls.insecure=true;
 if(q.get('fp'))tls.utls={enabled:true,fingerprint:q.get('fp')};
 if(sec==='reality'){tls.reality={enabled:true,public_key:q.get('pbk')||'',short_id:q.get('sid')||''};if(!tls.utls)tls.utls={enabled:true,fingerprint:'chrome'};}
 return tls;
}
function parseLink(input){
 const str=input.trim();
 if(/^vmess:\/\//i.test(str)){
  try{
   const v=JSON.parse(b64(str.slice(8)));const q=new URLSearchParams({type:v.net||'tcp',host:v.host||'',path:v.path||'',serviceName:v.path||'',security:v.tls==='tls'?'tls':'none',sni:v.sni||v.host||'',alpn:v.alpn||'',fp:v.fp||''});
   return standard({type:'vmess',tag:v.ps,server:v.add,server_port:Number(v.port),uuid:v.id,security:v.scy||'auto',alter_id:Number(v.aid||0),tls:tlsFor(q),transport:transport(q)});
  }catch(e){if(!str.includes('@'))throw e;}
 }
 if(/^ss:\/\//i.test(str)){
  const [base,frag]=str.slice(5).split('#',2), [body,query]=base.split('?',2);
  if(query&&new URLSearchParams(query).get('plugin'))throw Error('SIP003 plugin не поддерживается');
  const raw=body.includes('@')?body:b64(body);const at=raw.lastIndexOf('@');if(at<1)throw Error('Некорректный Shadowsocks');
  let auth=dec(raw.slice(0,at));if(!auth.includes(':'))auth=b64(auth);
  const sep=auth.indexOf(':');if(sep<1)throw Error('Нет метода Shadowsocks');
  const u=new URL('http://'+raw.slice(at+1));
  return standard({type:'shadowsocks',tag:dec(frag),server:u.hostname,server_port:Number(u.port),method:auth.slice(0,sep),password:auth.slice(sep+1)});
 }
 let u=new URL(str),t=u.protocol.slice(0,-1).toLowerCase(),q=u.searchParams;
 if(t==='hy2')t='hysteria2';if(t==='socks5'||t==='socks4')t='socks';
 if(t==='https')t='http';
 let data={type:t,tag:dec(u.hash.slice(1)),server:u.hostname,server_port:Number(u.port|| (u.protocol==='https:'?443:u.protocol==='http:'?80:0))};
 const user=dec(u.username),password=dec(u.password);
 if(['vless','vmess','tuic'].includes(t))data.uuid=user;
 if(t==='anytls'){
  if(!['tls',''].includes((q.get('security')||'').toLowerCase())||!['tcp','raw',''].includes(q.get('type')||''))throw Error('Проверьте транспорт AnyTLS');
  data.password=password||user||q.get('password')||'';
  data.server_port=Number(u.port||443);
  if(!q.get('sni')&&q.get('serverName'))q.set('sni',q.get('serverName'));
  if(!q.get('fp')&&q.get('fingerprint'))q.set('fp',q.get('fingerprint'));
  if(['allowInsecure','insecure','skip-cert-verify'].some(k=>/^(1|true)$/i.test(q.get(k)||'')))q.set('insecure','1');
 }
 if(t==='vless'){if(q.get('flow'))data.flow=q.get('flow');data.packet_encoding='xudp'}
 if(t==='vmess'){data.security=q.get('encryption')||'auto';data.alter_id=0;}
 if(['hysteria2','trojan'].includes(t))data.password=user+(password?':'+password:'');
 if(t==='tuic'){data.password=password;if(q.get('congestion_control'))data.congestion_control=q.get('congestion_control');if(q.get('udp_relay_mode'))data.udp_relay_mode=q.get('udp_relay_mode');}
 if(t==='hysteria'){data.auth_str=q.get('auth')||user;data.up_mbps=Number(q.get('upmbps')||10);data.down_mbps=Number(q.get('downmbps')||50);}
 if(['socks','http'].includes(t)){if(user)data.username=user;if(password)data.password=password;if(t==='socks')data.version=u.protocol==='socks4:'?'4':'5';}
 if(t==='hysteria2'&&q.get('obfs'))data.obfs={type:q.get('obfs'),password:q.get('obfs-password')||''};
 data.tls=tlsFor(q,['anytls','trojan','hysteria','hysteria2','tuic'].includes(t)||u.protocol==='https:');
 if(['vless','vmess','trojan'].includes(t))data.transport=transport(q);
 return standard(data);
}
function clash(raw){
 if(!obj(raw))throw Error('Invalid Clash node');
 const t=raw.type==='ss'?'shadowsocks':raw.type==='socks5'?'socks':raw.type==='hy2'?'hysteria2':raw.type;
 const data={type:t,tag:raw.name,server:raw.server,server_port:Number(raw.port),uuid:raw.uuid,password:raw.password,username:raw.username,method:raw.cipher,security:t==='vmess'?raw.cipher:undefined,alter_id:t==='vmess'?Number(raw.alterId||0):undefined,flow:raw.flow,congestion_control:raw['congestion-controller'],udp_relay_mode:raw['udp-relay-mode']};
 if(t==='socks')data.version='5';
 if(t==='anytls'){
  data.password=raw.password==null?'':String(raw.password);
  for(const key of ['idle-session-check-interval','idle-session-timeout','min-idle-session']){
   if(raw[key]==null)continue;
   data[key.replaceAll('-','_')]=key==='min-idle-session'?Number(raw[key]):/^\d+$/.test(raw[key])?raw[key]+'s':raw[key]
  }
 }
 if(raw.tls||['anytls','trojan','hysteria2','tuic','hysteria'].includes(t)){
  data.tls={enabled:true,server_name:raw.servername||raw.sni||undefined,insecure:/^(true|1)$/i.test(String(raw['skip-cert-verify'])),alpn:raw.alpn};
  if(raw['client-fingerprint'])data.tls.utls={enabled:true,fingerprint:raw['client-fingerprint']};
  if(raw['reality-opts']){data.tls.reality={enabled:true,public_key:raw['reality-opts']['public-key'],short_id:raw['reality-opts']['short-id']||''};if(!data.tls.utls)data.tls.utls={enabled:true,fingerprint:'chrome'};}
 }
 if(t==='hysteria2'&&raw.obfs)data.obfs={type:raw.obfs,password:raw['obfs-password']||''};
 if(t==='hysteria'){data.auth_str=raw['auth-str']||raw.auth;data.up_mbps=parseInt(raw.up)||10;data.down_mbps=parseInt(raw.down)||50;}
 const q=new URLSearchParams({type:raw.network||'tcp'});if(raw['xhttp-opts'])for(const [k,v] of Object.entries(raw['xhttp-opts']))q.set(k,typeof v==='string'?v:JSON.stringify(v));if(raw['ws-opts']){q.set('path',raw['ws-opts'].path||'/');q.set('host',raw['ws-opts'].headers?.Host||'');}if(raw['grpc-opts'])q.set('serviceName',raw['grpc-opts']['grpc-service-name']||'');
 if(['vless','vmess','trojan'].includes(t))data.transport=transport(q);
 if(raw.plugin)throw Error('Plugin не поддерживается');
 return standard(data);
}
function xrayNodes(o){
 const t=o.protocol,st=o.streamSettings||{},sec=st.security||'none',ts=st.tlsSettings||st.realitySettings||{};
 const endpoints=o.settings?.vnext||o.settings?.servers||[];
 if(!['vless','vmess','trojan','shadowsocks','socks','http'].includes(t)||!endpoints.length)throw Error('Неподдерживаемый Xray outbound');
 return endpoints.flatMap(e=>(e.users?.length?e.users:[e]).map(u=>{
 const q=new URLSearchParams({type:st.network||'tcp',security:sec,sni:ts.serverName||'',fp:ts.fingerprint||'',pbk:ts.publicKey||'',sid:ts.shortId||''});
 const ws=st.wsSettings||st.xhttpSettings||st.splithttpSettings||st.httpupgradeSettings||{};
 for(const [k,v] of Object.entries({path:ws.path,host:ws.host||ws.headers?.Host,mode:ws.mode,extra:ws.extra,serviceName:st.grpcSettings?.serviceName}))if(v!=null)q.set(k,typeof v==='string'?v:JSON.stringify(v));
 const tls=tlsFor(q);if(tls&&ts.allowInsecure)tls.insecure=true;if(tls&&Array.isArray(ts.alpn))tls.alpn=ts.alpn;
 return {type:t,tag:o.tag,server:e.address,server_port:e.port,uuid:u.id,password:u.password,username:u.user,method:u.method,security:t==='vmess'?(u.security||'auto'):undefined,alter_id:t==='vmess'?Number(u.alterId||0):undefined,flow:u.flow,tls,transport:transport(q)};
 }));
}
function parsePayload(text){
 let errors=0,nodes=[];const unknown=new Set();let badAny=false;
 const add=x=>{
  try{
   if(x?.protocol){for(const n of xrayNodes(x))nodes.push(standard(n));return}
   nodes.push(typeof x==='string'?parseLink(x):x?.port&&!x?.server_port?clash(x):standard(x))
  }catch{
   errors++;
   const kind=String(typeof x==='string'?x.match(/^([a-z0-9+.-]+):\/\//i)?.[1]||'':x?.type||x?.protocol||'').toLowerCase();
   if(kind==='anytls')badAny=true;
   else if(/^[a-z][a-z0-9+.-]{0,24}$/.test(kind)&&!TYPES.has(kind)&&!['socks4','socks5','ss','https','hy2','direct','block','dns','selector','urltest','freedom','blackhole'].includes(kind)&&unknown.size<5)unknown.add(kind)
  }
 };
 let s=String(text).replace(/^\uFEFF/,'').trim();
 if(/^https?%3A|^(?:anytls|vless|vmess|trojan|ss|hy2)%3A/i.test(s))s=dec(s);
 if(!s.includes('://')&&!s.startsWith('{')&&!s.startsWith('[')&&/^[A-Za-z0-9+/_=\-\s]+$/.test(s))s=b64(s.replace(/\s/g,'')).trim();
 if(s.startsWith('{')||s.startsWith('[')){
  const j=JSON.parse(s);let ar=Array.isArray(j)?j.flatMap(x=>x?.outbounds||x?.proxies||x):j.outbounds||j.proxies||j.servers||[...(j.recent||[]),...(j.fav||[]),...(j.type?[j]:[])];
  if(!Array.isArray(ar))throw Error('Нет массива outbounds');ar.forEach(add);
 } else if(/^\s*proxies\s*:/m.test(s)||/^\s*proxy-groups\s*:/m.test(s)){const j=require('yaml').parse(s,{maxAliasCount:30,uniqueKeys:true});if(!Array.isArray(j?.proxies))throw Error('Нет списка proxies');j.proxies.forEach(add);}
 else if(s.includes('://'))s.split(/[\r\n]+/).map(x=>x.trim()).filter(x=>x&&!x.startsWith('#')).forEach(add);
 else throw Error('Формат подписки не распознан. Нужен список ссылок, Base64, Clash YAML или JSON sing-box.');
 nodes=[...new Map(nodes.map(n=>[n.id,n])).values()];
 if(nodes.length>MAX)throw Error('Более '+MAX+' серверов в подписке');
 const note=[badAny?'AnyTLS — проверьте адрес, порт, пароль и TLS':'',unknown.size?'Неподдерживаемый протокол — '+[...unknown].join(', '):''].filter(Boolean).join(' · ');
 return {nodes,errors,note};
}
function defaults(){return {version:1,secret:crypto.randomBytes(32).toString('hex'),sources:[],manual:[],rules:[],chain:true,selection:'auto',final:'selected',interval:6,testUrl:TEST,wifiId:'',importWarnings:[]}}
function allNodes(st){return [...new Map([...st.manual,...st.sources.filter(s=>s.enabled!==false).flatMap(s=>s.nodes||[])].map(n=>[n.id,n])).values()];}
const targets=['selected','USB_Direct','direct','block'];
const ruleFields=['domain','domain_suffix','domain_keyword','domain_regex','ip_cidr','process_name','process_path'];
function build(st,ports={},wifi){
 // An offline configuration is only used by sing-box check during profile import.
 if(!wifi&&ports.mixed)throw Error('Нет привязки к Wi-Fi');
 const bind=wifi?{bind_interface:wifi.name,inet4_bind_address:wifi.ip}:{};
 const dns={type:'udp',tag:'wifi-dns',server:wifi?.dns||'192.0.2.1',...bind};
 const nodes=allNodes(st);if(!nodes.length)throw Error('Добавьте хотя бы один удалённый сервер.');
 if(nodes.length>MAX)throw Error('Лимит '+MAX+' серверов');
 const tags=nodes.map(n=>n.id),allowed=new Set([...targets,...tags]);
 const outbounds=[{type:'direct',tag:USB,...bind},{type:'direct',tag:'direct',...bind},...nodes.map(n=>{
  if(isX(n))return {type:'socks',server:'127.0.0.1',server_port:ports[n.id]||20000,tag:n.id,version:'5'};
  const config={...n.config,tag:n.id,...bind};
  delete config.detour;
  return config
 }),
 {type:'selector',tag:'auto',outbounds:tags,interrupt_exist_connections:false},
 {type:'selector',tag:'selected',outbounds:['auto',...tags],default:tags.includes(st.selection)?st.selection:'auto',interrupt_exist_connections:false}];
 const sets=ruleSets(st),final=defaultTarget(st);
 let rules=[...(ports.bridge?[{inbound:['xray-wifi'],action:'route',outbound:USB}]:[]),...(ports.updates?[{inbound:['updates'],action:'route',outbound:'selected'}]:[]),{action:'sniff'},...(ports.mixed?[{inbound:['local'],port:53,action:'hijack-dns'}]:[])];
 if(!['global','plain'].includes(st.routeMode))for(const r of st.rules){
  if(!ruleFields.includes(r.field)||!Array.isArray(r.values)||!r.values.length)continue;
  const target=allowed.has(r.target)?r.target:'block';
  rules.push({[r.field]:r.values,action:target==='block'?'reject':'route',...(target==='block'?{}:{outbound:target})});
 }
 if(sets.length)rules.push({rule_set:sets.map(r=>r.tag),action:'route',outbound:'selected'});
 if(final==='block')rules.push({action:'reject'});
 return {log:{level:'warn',timestamp:true},dns:{servers:[dns],final:'wifi-dns',strategy:'ipv4_only'},inbounds:[{type:'mixed',tag:'local',listen:'127.0.0.1',listen_port:ports.mixed||3067},...(ports.bridge?[{type:'socks',tag:'xray-wifi',listen:'127.0.0.1',listen_port:ports.bridge}]:[]),...(ports.updates?[{type:'mixed',tag:'updates',listen:'127.0.0.1',listen_port:ports.updates}]:[])],outbounds,
 route:{rules,...(sets.length?{rule_set:sets}:{}),final:final==='block'?'selected':allowed.has(final)?final:'selected',default_domain_resolver:'wifi-dns',find_process:rules.some(r=>r.process_name||r.process_path||r.process_path_regex)},
 experimental:{clash_api:{external_controller:'127.0.0.1:'+(ports.api||3097),secret:st.secret}}};
}
function importKaring(st,docs){
 if(!Array.isArray(docs)||!docs.length)throw Error('Не найдены настройки Karing');
 const result=clone(st),warnings=[],cached=[];
 docs=docs.flatMap(d=>Array.isArray(d)?[{items:d}]:[d]).filter(obj);
 const use=docs.find(d=>Array.isArray(d.diversion_group)||d.select_default!==undefined)||{};
 const settings=docs.find(d=>d.proxy&&d.auto_select)||{};
 const serverArray=g=>Object.values(g).find(v=>Array.isArray(v)&&v.some(x=>x&&TYPES.has(x.type)))||[];
 const suburl=g=>[g.url_or_path,g.urlorpath,g.urlOrPath,g.url,g.link,g.path,g.subscribe_url,g.subscription_url,g.subscribe,g.url_or_file].find(v=>typeof v==='string'&&/^https?:\/\//i.test(v));
 const profileDocs=docs.flatMap(d=>[d.items,d.profiles,d.subscriptions,d.groups,[d]].filter(Array.isArray).map(items=>({items:items.filter(i=>obj(i)&&!i.recent&&!i.fav&&!i.groups&&!i.type?.includes?.('rule')&&(serverArray(i).length||suburl(i)&&('groupid' in i||'remark' in i||'servers' in i)))}))).filter(d=>d.items.length);
 const parseNodes=(a)=>{const ret=[];for(const x of (Array.isArray(a)?a:[])){if(!x||!TYPES.has(x.type))continue;try{ret.push(standard(x))}catch{if(clean(x.tag)!==USB)warnings.push('Пропущен несовместимый сервер: '+clean(x.tag||x.type));}}return ret;};
 for(const doc of profileDocs)for(const g of doc.items){
  if(g.enable===false||g.enabled===false)continue;
  const members=parseNodes(serverArray(g));
  const url=suburl(g);
  if(typeof url==='string'&&/^https?:\/\//i.test(url)){
   const id='u-'+hash(url),existing=result.sources.find(s=>s.id===id);
   if(existing&&members.length&&!existing.nodes.length)existing.nodes=members;
   if(!existing)result.sources.push({id,name:clean(g.remark||g.name||'Karing'),url,nodes:members,enabled:true,updated:0,error:'',interval:Math.max(1,Math.min(168,Math.round(Number(g.update_duration||0)/3600)||result.interval))});
  }else cached.push(...members.map(n=>({...n,profile:clean(g.remark||g.name||g.groupid)||'Karing'})));
 }
 if(!cached.length&&!allNodes(result).length){cached.push(...parseNodes([...(use.recent||[]),...(use.fav||[])]));if(cached.length)warnings.push('Импортирован кэш недавних и избранных серверов. Для всех подписок нужен файл профилей Karing.');}
 result.chain=true;
 if(typeof settings.url_test==='string'&&/^https:\/\//.test(settings.url_test))result.testUrl=settings.url_test;
 if(settings.auto_select?.interval)result.testMinutes=Math.max(1,Math.round(settings.auto_select.interval/60));
 result.manual=[...new Map([...result.manual,...cached].map(n=>[n.id,n])).values()];
 const found=allNodes(result).find(n=>n.name===use.select_default);if(found)warnings.push('Сохранённый сервер доступен в списке. По умолчанию используется автовыбор.');
 const mappings=new Map((use.diversion_group||use.routing_group||[]).map(r=>[r.diversion_name||r.routing_name,r]));
 const ruleDocs=docs.filter(d=>Array.isArray(d.items)&&d.items.some(g=>Array.isArray(g.groups)));
 let skipped=0;for(const rd of ruleDocs)for(const item of rd.items)for(const group of (item.groups||[])){
  const label=group.name||group.remark||group.tag||group.diversion_name||'';const m=mappings.get(label)||group.outbound&&{server_groupid:group.outbound};if(!m||group.enable===false||group.invert||group.enabled===false){skipped++;continue;}
  let target=m.server_groupid==='block'?'block':m.server_groupid==='direct'?'direct':m.server_name===USB?USB:['currentSelected','urltest','selector'].includes(m.server_groupid)?'selected':allNodes(result).find(n=>n.name===m.server_name)?.id;
  if(!target){skipped++;continue;}
  const aliases={domain:'domain',domain_suffix:'domain_suffix',domain_keyword:'domain_keyword',ip_cidr:'ip_cidr',process_name_windows:'process_name',process_name:'process_name',process_path_windows:'process_path',process_path:'process_path'};
  let count=0;if(Object.keys(aliases).filter(k=>Array.isArray(group[k])&&group[k].length).length>1&&group.or!==true){skipped++;continue;}
  const unsupported=Object.keys(group).some(k=>!Object.hasOwn(aliases,k)&&Array.isArray(group[k])&&group[k].length);if(unsupported){skipped++;continue;}
  for(const [k,f] of Object.entries(aliases))if(Array.isArray(group[k])&&group[k].length){result.rules.push({id:crypto.randomUUID(),field:f,values:group[k].map(clean).filter(Boolean),target,name:clean(label)});count++;}
  if(!count||group.rule_set||group.geoip||group.geosite||group.domain_regex)skipped++;
 }
 if(use.diversion_group?.length&&!ruleDocs.length)warnings.push('Назначения маршрутов найдены, но отсутствуют определения правил. Выберите также karing_routing_group.json.');
 if(skipped)warnings.push('Неперенесённых или частичных групп правил: '+skipped+'. Проверьте список маршрутов.');
 if(use.diversion_group?.some(x=>x.diversion_groupid==='final'&&x.server_name===USB))warnings.push('Финальное правило Karing не меняет режим лаунчера. Проверьте его во вкладке «Маршрутизация».');
 if(settings.tun?.enable||settings.dns||settings.rule_sets)warnings.push('TUN, системный прокси, специальные DNS и удалённые rule-set требуют отдельной настройки и не импортированы.');
 result.rules=[...new Map(result.rules.map(r=>[JSON.stringify([r.field,r.values,r.target]),r])).values()];
 warnings.unshift('После импорта в лаунчере — серверов '+allNodes(result).length+', подписок '+result.sources.length+', правил '+result.rules.length+'.');
 if(!profileDocs.length&&!use.recent&&!use.fav)warnings.push('В выбранных файлах нет списка серверов. Выберите папку profiles или добавьте URL вручную.');
 result.importWarnings=[...new Set(warnings)].slice(0,30);
 return result;
}
class Network {
 constructor(root,opts={}){this.xexe=opts.xexe||path.join(root,'Core','Xray','xray.exe');this.root=root;this.health=new (require('./health.cjs').Health)(this);this.ratings=new Ratings(this);this.altFetch=opts.altFetch;this.file=path.join(root,'network-state.json');this.cfg=path.join(root,'core-config.json');this.exe=opts.exe||path.join(root,'Core','sing-box.exe');this.st=defaults();this.lock=Promise.resolve();this.refreshing=false;this.running=false;this.fetch=opts.fetch||globalThis.fetch;this.lastError='';}
 async init(){await this.health.load();await this.ratings.load();try{const raw=JSON.parse(await fs.readFile(this.file,'utf8'));this.protected=raw.format==='ProxyLauncher-1';const d=this.protected?require('./vault.cjs').open(raw,'state'):raw;if(d.version===1&&Array.isArray(d.sources)&&Array.isArray(d.manual)&&Array.isArray(d.rules)&&/^[a-f0-9]{64}$/.test(d.secret)){d.wifiId=typeof d.wifiId==='string'?d.wifiId:'';d.chain=true;d.importWarnings=[];delete d.usb;this.st=d;}else throw Error('Некорректное хранилище');}catch(e){if(e.code!=='ENOENT')throw e;} }
 async writeAtomic(file,data,protect=this.protected){if(file===this.file&&protect)data=require('./vault.cjs').seal(data,'state');const tmp=file+'.'+crypto.randomBytes(6).toString('hex')+'.tmp';try{await fs.writeFile(tmp,JSON.stringify(data,null,2),{mode:0o600});await fs.rename(tmp,file)}finally{await fs.rm(tmp,{force:true}).catch(()=>{})}}
 async validate(cfg){const f=path.join(this.root,'check-'+crypto.randomBytes(5).toString('hex')+'.json');try{await fs.writeFile(f,JSON.stringify(cfg),{mode:0o600});await exec(this.exe,['check','-c',f],{cwd:this.root,windowsHide:true,timeout:25000,maxBuffer:128*1024})}finally{await fs.rm(f,{force:true}).catch(()=>{})}}
 async checkX(config){
  if(!config)return;
  const f=path.join(this.root,'xcheck-'+crypto.randomUUID()+'.json');
  try{await this.writeAtomic(f,config);await exec(this.xexe,['run','-test','-config',f],{cwd:this.root,windowsHide:true,timeout:25000})}finally{await fs.rm(f,{force:true}).catch(()=>{})}
 }
 async commit(next){
  const nodes=allNodes(next),bad=new Set();
  if(nodes.length>MAX)throw Error('Слишком много серверов');
  const validate=async batch=>{
   if(!batch.length)return;
   const tmp={...next,routeMode:'global',manual:batch,sources:[],rules:[],final:'selected'};
   const ports=Object.fromEntries(batch.map((n,i)=>[n.id,20000+i]));
   try{await this.checkX(xray(batch,ports,19999));await this.validate(build(tmp,ports))}
   catch(e){
    if(e.code==='ENOENT'||e.code==='EACCES'||e.killed)throw Error('Ядро недоступно или проверка прервана');
    if(batch.length===1){bad.add(batch[0].id);return}
    const m=batch.length>>1;await validate(batch.slice(0,m));await validate(batch.slice(m));
   }
  };
  await validate(nodes);
  if(bad.size){
   if(bad.size===nodes.length&&(!next.sources.some(x=>x.url&&!x.updated)||allNodes(this.st).length))throw Error('Все серверы отклонены ядром. Сохранены прежние настройки.');
   const ok=n=>!bad.has(n.id);
   next.manual=next.manual.filter(ok);
   for(const src of next.sources){const filtered=src.nodes.filter(ok);if(src.nodes.length&&!filtered.length){const prior=this.st.sources.find(s=>s.id===src.id);if(prior?.nodes.length||src.id.startsWith('f-'))throw Error('В профиле нет серверов, прошедших проверку ядра');src.error='Серверы отклонены ядром'}src.nodes=filtered}
   next.importWarnings.unshift('Исключено несовместимых серверов: '+bad.size);
  }
  if(!allNodes(next).some(n=>n.id===next.selection))next.selection='auto';
  if(allNodes(next).length||next.rules.length)try{
   const check=allNodes(next).length?next:{...next,manual:[standard({type:'socks',server:'proxy.example.org',server_port:1080})]};
   await this.validate(build(check));
  }catch{throw Error('Проверьте значения правил маршрутизации. Настройки не изменены.')}
  const report=next.importWarnings||[];next.importWarnings=[];
  await this.writeAtomic(this.file,next);this.st=next;
  return report
 }
 queue(fn){const run=this.lock.then(fn,fn);this.lock=run.catch(()=>{});return run;}
 async download(s){return download(this,s,parsePayload)}
 async refresh(force=false,only=null){
  if(this.refreshing)return;
  this.refreshing=true;
  try{const candidates=this.st.sources.filter(s=>s.url&&s.enabled!==false&&(!only||s.id===only)&&(force||!s.attempt||Date.now()-Math.max(s.attempt||0,s.updated||0)>=3600000*(s.interval||this.st.interval))).map(s=>clone(s));
  for(const s of candidates){let parsed,error='';try{parsed=await this.download(s)}catch(e){error=clean(e.message).replace(/https?:\/\/\S+/g,'[URL]');}
   await this.queue(async()=>{const next=clone(this.st),n=next.sources.find(x=>x.id===s.id&&x.url===s.url);if(!n||n.enabled===false)return;
    n.attempt=Date.now();if(parsed){n.nodes=parsed.nodes;n.updated=Date.now();n.error=parsed.errors?'Пропущено записей: '+parsed.errors+(parsed.note?' · '+parsed.note:''):'';}else n.error=error||'Ошибка обновления';
    try{await this.commit(next)}catch(e){const old=clone(this.st),x=old.sources.find(a=>a.id===s.id);if(x){x.attempt=Date.now();x.error='Новая конфигурация не прошла проверку ядра. Сохранена прежняя.';await this.commit(old);}}
   });
  }}finally{this.refreshing=false}
 }
 public(){let s=this.st;return {protected:!!this.protected,diagnosis:this.health.diagnose(allNodes(s).map(x=>x.id)),routing:{...summary(s),pending:!!this.pendingRoutes?.(),updating:!!this.lists?.busy},profiles:groups(s),wifi:{...this.wifi,id:s.wifiId||''},ports:this.running?{mixed:this.ports?.mixed}:{},sources:s.sources.map(x=>({id:x.id,name:x.name,enabled:x.enabled!==false,local:!x.url,count:x.nodes?.length||0,updated:x.updated||0,error:x.error||''})),nodes:allNodes(s).map(x=>({id:x.id,name:x.name,port:x.config.server_port,tls:!!x.config.tls?.enabled,transport:x.config.transport?.type,health:this.health.summary(x.id),weight:this.ratings.items[x.id]?.weight||0,favorite:!!this.ratings.items[x.id]?.favorite,type:x.config.type,insecure:!!x.config.tls?.insecure,manual:s.manual.some(n=>n.id===x.id)})),rules:s.rules,chain:s.chain,selection:s.selection,final:s.customFinal||s.final,interval:s.interval,refreshing:this.refreshing,running:this.running,lastError:this.lastError};}
 async api(route,opts={}){if(!this.running)throw Error('Запустите приложение через лаунчер');const r=await this.fetch('http://127.0.0.1:'+(this.ports?.api||3097)+route,{...opts,headers:{Authorization:'Bearer '+this.st.secret,'Content-Type':'application/json'},signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('Ядро: HTTP '+r.status);return r.status===204?{}:r.json();}
 async action(op,v){
  if(op==='state')return this.public();
  if(op==='refresh'){await this.refresh(true,typeof v==='string'?v:null);return this.public();}
  if(op==='status'&&this.metrics){const {liveHealth,...snapshot}=this.metrics;return snapshot}
  if(op==='status'){if(!this.running)return {};try{const [p,c]=await Promise.all([this.api('/proxies'),this.api('/connections')]);return {selected:p.proxies?.selected?.now,auto:p.proxies?.auto?.now,delays:Object.fromEntries(Object.entries(p.proxies||{}).filter(([k])=>k.startsWith('s-')).map(([k,x])=>[k,x.history?.at(-1)?.delay||0])),download:c.downloadTotal||0,upload:c.uploadTotal||0,connections:c.connections?.length||0};}catch{return {unavailable:true}}}
  if(op==='favorite'){
   if(!allNodes(this.st).some(x=>x.id===v))throw Error('Сервер уже удалён');
   await this.ratings.toggle(v);return this.public()
  }
  if(op==='probe'||op==='delay'){
   if(!this.running||!this.probes)throw Error('Подключите ядро');
   const nodes=allNodes(this.st);
   const ids=op==='delay'?nodes.filter(x=>x.id===v).map(x=>x.id):v==='all'?nodes.map(x=>x.id):v==='favorites'?nodes.filter(x=>this.ratings.items[x.id]?.favorite).map(x=>x.id):groups(this.st).find(g=>g.id===v)?.ids;
   if(!ids?.length)throw Error('Нет серверов для проверки');
   const result=await this.probes.check(ids,true);
   return {...result,delay:this.metrics?.delays[v]}
  }
  return this.queue(async()=>{const next=clone(this.st);this.lastError='';
   switch(op){
    case 'add':{const name=clean(v.name)||'Подписка',content=String(v.content||'').trim();if(content.length>8*1024*1024)throw Error('Слишком большой ввод');
     const url=unwrap(content);
     if(url){const id='u-'+hash(url);if(next.sources.some(s=>s.id===id||(s.url&&unwrap(s.url)===url)))throw Error('Подписка уже добавлена');let s={id,name:clean(v.name)||new URL(url).hostname,url,nodes:[],updated:0,error:'',enabled:true};const r=await this.download(s);s.nodes=r.nodes;s.updated=s.attempt=Date.now();s.error=r.errors?'Пропущено записей: '+r.errors+(r.note?' · '+r.note:''):'';next.sources.push(s);}
     else{const r=parsePayload(content);if(!r.nodes.length)throw Error(r.note||'Нет поддерживаемых серверов');next.manual=[...new Map([...next.manual,...r.nodes.map(x=>({...x,profile:clean(v.name)||'Добавленные вручную'}))].map(x=>[x.id,x])).values()];next.importWarnings=r.errors?['Пропущено записей: '+r.errors+(r.note?' · '+r.note:'')]:[];}break;}
    case 'localImport':{for(const f of v){const id='f-'+hash(JSON.stringify(f.nodes.map(n=>n.id).sort()));if(next.sources.some(s=>s.id===id))continue;next.sources.push({id,name:clean(f.name)||'Файл',url:'',nodes:f.nodes,updated:Date.now(),enabled:true,error:f.errors?'Пропущено записей: '+f.errors+(f.note?' · '+f.note:''):''});}break;}
    case 'localLink':{const s=next.sources.find(x=>x.id===v.id&&!x.url);if(!s)throw Error('Нет локального профиля');const url=unwrap(String(v.url||''));if(!url)throw Error('Нужна ссылка HTTP или HTTPS');if(next.sources.some(x=>x.url&&unwrap(x.url)===url))throw Error('Подписка уже добавлена');s.url=url;s.attempt=0;break;}
    case 'sourceToggle':{const s=next.sources.find(s=>s.id===v.id);if(!s)throw Error('Нет подписки');s.enabled=!!v.enabled;break;}
    case 'sourceRemove':next.sources=next.sources.filter(s=>s.id!==v);break;
    case 'nodeRemove':next.manual=next.manual.filter(s=>s.id!==v);break;
    case 'wifi':{
     if(typeof v!=='string'||(v&&!this.wifi?.options.some(a=>a.id===v)))throw Error('Выберите доступный адаптер Wi-Fi');
     next.wifiId=v;await this.writeAtomic(this.file,next);this.st=next;return this.public()
    }
    case 'select':if(v!=='auto'&&!allNodes(next).some(s=>s.id===v))throw Error('Нет сервера');next.selection=v;break;
    case 'interval':if(!Number.isInteger(v)||v<1||v>168)throw Error('Интервал от 1 до 168 часов');next.interval=v;for(const s of next.sources)delete s.interval;break;
    case 'routeMode':if(!['smart','custom','global','plain'].includes(v))throw Error('Неизвестный режим');next.routeMode=v;break;
    case 'renameSource':{const src=next.sources.find(s=>s.id===v.id);if(!src||!clean(v.name))throw Error('Укажите название');src.name=clean(v.name);break}
    case 'rulesOnly':{
     const keys=new Set(next.rules.map(r=>JSON.stringify([r.field,r.values,r.target])));
     for(const rule of v){if(!keys.has(JSON.stringify([rule.field,rule.values,rule.target])))next.rules.push(rule)}
     break}
    case 'ruleEdit':{const r=next.rules.find(x=>x.id===v.id);if(!r||![...targets,...allNodes(next).map(n=>n.id)].includes(v.target))throw Error('Проверьте маршрут');
     const values=String(v.values).split(/\r?\n/).map(x=>x.trim()).filter(Boolean);if(!values.length)throw Error('Укажите хотя бы одно значение');
     Object.assign(r,{name:clean(v.name),values,target:v.target});break}
    case 'final':if(!targets.includes(v))throw Error('Недопустимый маршрут');next.customFinal=next.final=v;break;
    case 'ruleAdd':{if(!ruleFields.includes(v.field)||![...targets,...allNodes(next).map(x=>x.id)].includes(v.target))throw Error('Неизвестное поле правила');const values=String(v.values||'').split(/[\n,]+/).map(clean).filter(Boolean);if(!values.length||values.length>1000)throw Error('Укажите значения (до 1000)');next.rules.push({id:crypto.randomUUID(),field:v.field,target:v.target,values,name:clean(v.name)});break;}
    case 'ruleRemove':next.rules=next.rules.filter(r=>r.id!==v);break;
    case 'import':{const imported=importKaring(next,v);const report=await this.commit(imported);
     const summary='После импорта в лаунчере — серверов '+allNodes(this.st).length+', подписок '+this.st.sources.length+', правил '+this.st.rules.length+'.';
     return {...this.public(),importReport:[summary,...report.filter(s=>!s.startsWith('После импорта'))]};}
    default:throw Error('Неизвестное действие');
   }
   await this.commit(next);
   if(op==='select'&&this.running){try{await this.api('/proxies/selected',{method:'PUT',body:JSON.stringify({name:v})});this.selectionFailed=false;if(this.metrics)this.metrics.selected=v;}catch{this.selectionFailed=true;}}
   return this.public();
  });
 }
}
module.exports={Network,parseLink,parsePayload,build,defaults,allNodes,importKaring,standard};
