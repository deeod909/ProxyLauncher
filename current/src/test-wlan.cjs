const assert=require('node:assert/strict');
const {parse,controller,native,guid,check}=require('../Desktop/resources/app/wlan.cjs');
const b=Buffer.alloc(8+628*2);b.writeUInt32LE(2);
for(const [i,name] of ['Дом','Open'].entries()){
 const p=8+628*i;
 b.write('Home',p,'utf16le');b.writeUInt32LE(Buffer.byteLength(name),p+512);b.write(name,p+516);
 for(const [offset,n] of [[548,1],[556,1],[604,95-i*20],[608,1-i],[620,i?0:2]])b.writeUInt32LE(n,p+offset);
}
const rows=parse(b);assert.equal(rows[0].ssid,'Дом');assert.equal(rows[0].profile,'Home');assert.equal(rows[1].profile,'');
assert.throws(()=>parse(b.subarray(0,35)));assert.throws(()=>check(5),/местоположения/);
assert.equal(guid(Buffer.from('78563412bc9af0de1122334455667788','hex')),'{12345678-9abc-def0-1122-334455667788}');
(async()=>{
 await require("./test-isolation.cjs")();
 await require("./test-ui85.cjs")();
 await require("./test-ui86.cjs")();
 require("./test-groups.cjs")();
 let scans=0;const blocked=controller({session:f=>f([{list(){check(5)},scan(){scans++}}])},async()=>{});
 await assert.rejects(blocked("wlanScan"),/местоположения/);assert.equal(scans,0);
 let joins=0;
 const a={id:'wifi',name:'WLAN',scan(){},list:()=>rows,join:p=>{assert.equal(p,'Home');joins++;rows[0].connected=true}};
 const call=controller({session:f=>f([a])},async()=>{});
 const list=await call('wlanScan');assert.equal(joins,0);assert.equal(list.rows.length,2);
 await assert.rejects(call('wlanJoin',list.rows[1].key));await assert.rejects(call('wlanJoin','madeup'));
 assert(await call('wlanJoin',list.rows[0].key));assert.equal(joins,1);
 await assert.rejects(call('wlanScan',null,'other'));
 if(process.platform==='win32'){
  const api=native();
  try{await api.session(async adapters=>console.log('WLAN adapters',adapters.length))}
  catch(e){if(!/Служба|Windows запретила|Ошибка Wi-Fi в Windows/.test(e.message))throw e;console.log(e.message)}
 }
 console.log('PASS WLAN parsing, consent, profile selection and adapter filtering')
})().catch(e=>{console.error(e);process.exitCode=1})
require('./test-health.cjs')
require('./test-traffic.cjs')
require('./test-audit.cjs')
require('./test-soak.cjs')
