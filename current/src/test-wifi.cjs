'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const wifi=require('../Desktop/resources/app/wifi.cjs');
const {Network,defaults,standard,build,importKaring}=require('../Desktop/resources/app/network.cjs');
const {Engine}=require('../Desktop/resources/app/engine.cjs');
const {xray}=require('../Desktop/resources/app/xray.cjs');
const lan={name:'Wi-Fi fake',type:6,id:'lan',ip:'192.168.1.8',dns:'192.168.1.1',up:true,index:1};
const a={type:71,name:'Беспроводная сеть',id:'wifi',ip:'192.168.7.9',dns:'192.168.7.1',up:true,index:5};
const b={...a,id:'b',name:'WLAN 2',index:7};
assert(!wifi.select([lan]).selected);
assert(!wifi.select([lan,a,b]).selected);
assert(!wifi.select([lan,b],'wifi').selected);
assert(!wifi.select([lan,{...a,up:false}]).selected);
assert(!wifi.select([lan,{...a,dns:''}]).selected);
assert.deepEqual(wifi.select([lan,a,b],'wifi').selected,a);
assert.deepEqual(wifi.select([lan,a]).selected,a);
const buf=Buffer.alloc(768),ptr=(offset,p)=>buf.writeBigUInt64LE(4096n+BigInt(p),offset);
ptr(16,300);buf.write('WIFI',300);ptr(72,320);buf.write(a.name,320,'utf16le');
buf.writeUInt32LE(448);buf.writeUInt32LE(5,4);buf.writeUInt32LE(71,100);buf.writeUInt32LE(1,104);
for(const [field,start,ip] of [[24,480,a.ip],[48,580,a.dns]]){
 ptr(field,start);buf.writeUInt32LE(64,start);buf.writeUInt32LE(4,start+40);
 ptr(start+16,start+64);buf.writeUInt32LE(16,start+24);buf.writeUInt16LE(2,start+64);
 Buffer.from(ip.split('.').map(Number)).copy(buf,start+68)
}
assert.deepEqual(wifi.decode(buf,4096n),[a]);
const st=defaults();
st.manual=[standard({type:'anytls',tag:'Test',server:'example.org',server_port:443,password:'test'}),standard({type:'vless',uuid:'11111111-1111-4111-8111-111111111111',server:'example.org',server_port:443,transport:{type:'xhttp',path:'/'}})];
const ports={mixed:41055,updates:41056,api:41057,bridge:41058,[st.manual[1].id]:41059};
assert.throws(()=>build(st,ports),/Wi-Fi/);
for(const mode of ['smart','custom','global','plain']){
 st.routeMode=mode;st.lists={current:{files:[['domains.srs'],['ips.srs']]}};
 st.rules=[{field:'domain_suffix',values:['example.test'],target:'direct'}];
 const config=build(st,ports,a);
 assert.equal(config.route.rules[0].outbound,'USB_Direct');
 assert.equal(config.route.rules[1].outbound,'selected');
 for(const s of [...config.dns.servers,...config.outbounds.filter(x=>['anytls','direct'].includes(x.type))]){
  assert.equal(s.bind_interface,a.name);assert.equal(s.inet4_bind_address,a.ip);assert(!s.detour)
 }
 assert.equal(config.dns.servers[0].server,a.dns);
 assert(!config.outbounds.find(x=>x.tag==='auto').outbounds.includes('USB_Direct'));
 assert.equal(config.outbounds.find(x=>x.tag==='USB_Direct').type,'direct');
 assert(config.inbounds.every(x=>x.listen==='127.0.0.1'));
 const x=xray(st.manual,ports,ports.bridge);
 const {binding}=require('../Desktop/resources/app/audit.cjs');
 binding(config,a,x);
 assert.throws(()=>binding(config,{...a,ip:lan.ip},x));
 const changed=structuredClone(config);changed.dns.servers[0].server=lan.dns;
 assert.throws(()=>binding(changed,a,x));
 assert.equal(config.route.find_process,false);
 assert.equal(x.outbounds[0].streamSettings.sockopt.dialerProxy,'USB_Direct');
 assert.equal(x.outbounds[1].settings.port,config.inbounds.find(i=>i.tag==='xray-wifi').listen_port);
}
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pl-wifi-'));
 try{
  const n=new Network(root);
  fs.writeFileSync(n.file,JSON.stringify({...st,chain:false,usb:{port:1080}}));await n.init();
  assert.equal(n.st.usb,undefined);assert.equal(n.st.chain,true);
  let adapters=[lan,a],launches=0;
  const engine=new Engine(n,{},()=>{});engine.readAdapters=()=>adapters;engine.hasClients=()=>true;
  n.ports={mixed:3067};await engine.inspectWifi();await n.action('wifi','wifi');
  await assert.rejects(n.action('wifi','lan'));
  engine.launch=async(state,force,pinned)=>{assert.equal(pinned,3067);launches++;n.running=true;engine.bound=wifi.key(n.wifi.selected)};
  await engine.ensure();adapters=[lan,b];await engine.watchWifi();
  assert(!n.running);assert.equal(launches,1);await assert.rejects(engine.ensure(),/Wi-Fi/);
  adapters=[lan,a];await engine.watchWifi();assert(n.running);assert.equal(launches,2);
  adapters=[lan,{...a,ip:'192.168.7.20'}];await engine.watchWifi();assert.equal(launches,3);
  engine.paused=true;engine.stop();await engine.watchWifi();assert(!n.running);
  console.log('PASS Wi-Fi only, migration, scopes, adapter loss, rebind, pinned application port, pause')
 }finally{fs.rmSync(root,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
