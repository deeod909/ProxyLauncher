const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {Network}=require('../Desktop/resources/app/network.cjs'),{Probes}=require('../Desktop/resources/app/profiles.cjs');
(async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'pl43-')),exe=path.resolve(process.argv[2]);
 const server=http.createServer((req,res)=>{
 if(req.url==='/bad'){res.writeHead(401);return res.end()}
 if(req.url==='/start'){res.writeHead(302,{Location:'/sub?a=1&b=2'});return res.end()}
 if(req.headers['user-agent'].includes('sing-box'))return res.end('<html></html>');
 if(req.url==='/other')return res.end('trojan://c@c.example.org:443#Charlie');
 assert.equal(req.url,'/sub?a=1&b=2');
 res.end(Buffer.from('trojan://a@a.example.org:443#Alpha\ntrojan://b@b.example.org:443#Beta').toString('base64'))
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
 const base='http://127.0.0.1:'+server.address().port,n=new Network(root,{exe});
 await n.init();await n.action('add',{name:'Europe',content:'clash://install-config?url='+encodeURIComponent(base+'/start')});
 await n.action('add',{name:'Asia',content:base+'/other'});
 await assert.rejects(n.action('add',{content:base+'/bad'}),/401/);
 const {nodes,profiles}=n.public();assert.equal(profiles.length,2);assert.equal(nodes.length,3);
 const [a,b,c]=nodes.map(x=>x.id),calls=[];
 n.running=true;n.metrics={delays:{}};
 n.api=async route=>{const id=route.split('/')[2];calls.push(id);if(id===c)throw Error('timeout');return {delay:id===a?300:299}};
 n.probes=new Probes(n,nodes,'https://test.invalid/',console.error);
 await n.action('probe',profiles[0].id);assert.deepEqual(calls,[a,b]);
 const all=await n.action('probe','all');assert.equal(all.ok,2);assert.equal(calls.length,5);
 assert.deepEqual(n.public().nodes.map(x=>x.weight),[1,2,0]);
 const t=n.ratings.items[a].at;assert(!n.ratings.record(a,40,t+7199999));assert(n.ratings.record(a,40,t+7200000));
 await n.action('favorite',a);await n.refresh(true);
 const restored=new Network(root,{exe});await restored.init();assert.equal(restored.public().nodes[0].weight,3);assert(restored.public().nodes[0].favorite);
 console.log('PASS HTTP, redirect, alternate format, profiles, manual probe, weights, favorites, restart');
 await new Promise(r=>setTimeout(r,1100));await n.ratings.saving
 }finally{server.close();await fs.rm(root,{recursive:true,force:true})}
})()
