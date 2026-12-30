'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Health}=require('../Desktop/resources/app/health.cjs'),{Traffic}=require('../Desktop/resources/app/traffic.cjs');
const {Probes}=require('../Desktop/resources/app/profiles.cjs');
async function soak(seconds){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pl-soak-'));
 const nodes=Array.from({length:64},(_,i)=>({id:'s-'+i.toString(16).padStart(20,'0')}));
 const m={auto:nodes[0].id,selected:'auto',delays:{}};
 const n={root,metrics:m,st:{selection:'auto'},running:true,api:async()=>({delay:120}),ratings:{record:()=>false},writeAtomic:async(f,v)=>fs.promises.writeFile(f,JSON.stringify(v))};
 const h=n.health=new Health(n),traffic=new Traffic(nodes),probe=new Probes(n,nodes,'https://example.invalid/',console.error);
 const start=performance.now(),base=Date.now()-48*3600000;
 const c={connections:nodes.map(x=>({chains:[x.id],download:20,upload:10})),downloadTotal:0,uploadTotal:0};
 try{
  if(seconds){
   for(let i=0;i<seconds;i++){
    if(i%3===0){c.downloadTotal+=3500;traffic.sample(c)}
    if(i%5===0)await probe.check(i%30===0?nodes.map(x=>x.id):[m.auto]);
    await new Promise(r=>setTimeout(r,1000))
   }
   assert.equal(probe.pending.size,0);assert.equal(h.rows.size,64);
   console.log('PASS wall seconds',Math.round((performance.now()-start)/1000),'sample count',traffic.points.length)
  }else{
   for(let i=0;i<=48*3600;i+=3){
    c.downloadTotal+=500;traffic.sample(c,i*1000);
    if(i%30===0)for(const node of nodes)h.record(m,node.id,i%600?130:-1,base+i*1000)
   }
   assert.equal(traffic.points.length,100);
   for(const node of nodes)assert.equal(h.trim(node.id,base+48*3600000).length,24);
   console.log('PASS simulated 48h, 64 servers, 57601 snapshots, history limits')
  }
  await h.flush();assert(!h.error)
 }finally{clearTimeout(h.timer);fs.rmSync(root,{recursive:true,force:true})}
}
soak(Number(process.env.PL_SOAK_SECONDS)||0).catch(e=>{console.error(e);process.exitCode=1})
