'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os'),fs=require('node:fs/promises');
const {readProfile}=require('../Desktop/resources/app/file-import.cjs');
const {Network,parsePayload,build,allNodes,defaults,importKaring}=require('../Desktop/resources/app/network.cjs');
const {Probes}=require('../Desktop/resources/app/profiles.cjs');
(async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'anytls-'));
 try{
 const exe=path.resolve(process.argv[2]||'Core/sing-box.exe');
 const sample='anytls://demo%3A%2B%40pass@proxy.example.org:443?sni=sni.example.org&security=tls#Test%20server';
 const file=process.argv[3]||path.join(root,'test.txt');
 if(!process.argv[3])await fs.writeFile(file,sample);
 const r=await readProfile(file),u=new URL((await fs.readFile(file,'utf8')).trim());
 assert.equal(r.nodes.length,1);const x=r.nodes[0],cfg=x.config;
 assert(cfg.type==='anytls'&&cfg.server===u.hostname&&cfg.server_port===Number(u.port));
 assert(cfg.password===decodeURIComponent(u.username)&&cfg.tls.enabled&&cfg.tls.server_name===u.searchParams.get('sni'));
 assert(x.name===decodeURIComponent(u.hash.slice(1))&&!cfg.tls.insecure);
 const n=new Network(root,{exe,fetch:async()=>new Response(Buffer.from(sample).toString('base64'))});
 await n.init();await n.action('localImport',[r]);await n.action('localImport',[r]);
 assert.equal(n.public().sources.length,1);
 const conf=build(n.st),out=tag=>conf.outbounds.find(x=>x.tag===tag);
 assert.deepEqual(out('auto').outbounds,[x.id]);assert.equal(out(x.id).detour,undefined);assert(!out('selected').outbounds.includes('USB_Direct'));
 await n.validate(conf);await n.validate(build({...n.st,chain:false}));
 console.log('PASS TXT, duplicate, name, SNI, password, sing-box check using the built-in direct route');
 n.running=true;n.metrics={delays:{}};n.probes=new Probes(n,allNodes(n.st),n.st.testUrl,()=>{});
 n.api=async route=>{assert(route.includes(x.id));return {delay:112}};
 const result=await n.action('probe',n.st.sources[0].id);assert.equal(result.ok,1);
 await n.action('favorite',x.id);
 const fresh=new Network(root,{exe});await fresh.init();
 assert(fresh.public().nodes[0].favorite&&fresh.public().nodes[0].weight===2);
 console.log('PASS mocked delay, profile, favorite and weight after restart');
 n.running=false;
 const raw={type:'anytls',server:'demo.example.com',server_port:8443,password:'demo',tag:'sample',tls:{enabled:true,server_name:'demo.example.com'}};
 const formats=[sample,encodeURIComponent(sample),Buffer.from(sample).toString('base64'),JSON.stringify({outbounds:[raw]}),
 'proxies:\n  - {type: anytls, name: example, server: proxy.example.com, port: 443, password: xyz, sni: demo.example.com, idle-session-timeout: 30, min-idle-session: 1}'];
 for(const str of formats){const a=parsePayload(str);assert.equal(a.nodes.length,1);assert(a.nodes[0].config.tls.enabled);await n.validate(build({...defaults(),manual:a.nodes}))}
 assert.equal(parsePayload(sample).nodes[0].config.password,'demo:+@pass');
 const k=importKaring(defaults(),[{items:[{groupid:'group',servers:[raw]}]}]);assert.equal(allNodes(k).length,1);
 await n.action('add',{content:'https://test.invalid/subscription'});await n.refresh(true);assert.equal(n.st.sources[1].nodes[0].config.type,'anytls');
 const bad='unsupportedproto://private@demo.example:443';
 await fs.writeFile(path.join(root,'bad.txt'),bad);await assert.rejects(readProfile(path.join(root,'bad.txt')),e=>e.display&&e.message.includes('unsupportedproto')&&!e.message.includes('private'));
 assert.equal(parsePayload(bad+'\n'+sample).nodes.length,1);
 assert.equal(parsePayload('anytls://proxy.example.org:443').nodes.length,0);
 assert.equal(parsePayload(sample.split('#')[0]+'#USB_Direct').nodes.length,0);
 console.log('PASS base64, YAML, JSON, Karing, URL fixture, unknown/mixed input');
 await new Promise(r=>setTimeout(r,1050));await n.ratings.saving
 }finally{await fs.rm(root,{recursive:true,force:true})}
})()
