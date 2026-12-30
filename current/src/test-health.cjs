'use strict';
const assert=require('node:assert/strict');
const {Health}=require('../Desktop/resources/app/health.cjs');
(async()=>{
 const a='s-'+'1'.repeat(20),b='s-'+'2'.repeat(20),ids=[a,b,'USB_Direct'];
 const m={auto:a,selected:'auto'},writes=[],calls=[];
 const n={root:'.',metrics:m,running:true,st:{selection:'auto',sources:[]},writeAtomic:async(f,d)=>writes.push(JSON.stringify(d)),api:async(url,o)=>calls.push([url,JSON.parse(o.body).name])};
 const h=new Health(n),t=Date.now();
 h.record(m,a,200,t);h.record(m,b,170,t);h.record(m,'USB_Direct',1,t);
 assert.equal(h.choose(m,ids,t),undefined);
 h.record(m,b,10,t);assert.equal(h.choose(m,ids,t),b);
 m.switchedAt=t;assert.equal(h.choose(m,ids,t),undefined);
 h.record(m,a,-1,t);assert.equal(h.choose(m,ids,t),undefined);
 h.record(m,a,-1,t);assert.equal(h.choose(m,ids,t),b);
 assert.match(h.diagnose(ids),/дважды/);
 n.st.selection=a;await h.update(m,ids);assert.equal(calls.length,0);
 n.st.selection='auto';await h.update(m,ids);assert.deepEqual(calls,[['/proxies/auto',b]]);
 assert.equal(h.summary(a,t).total,3);assert.equal(h.summary(a,t).rate,33.3);
 await h.flush();assert(!writes[0].includes('USB_Direct'));
 assert.equal(h.summary(a,t+86400000).total,0);
 assert.equal(h.choose(m,ids,t+100000),undefined);
 const p=new Health(n),l={auto:a};
 p.record(l,a,180,t);p.record(l,b,-1,t);p.record(l,b,50,t);
 assert.equal(p.choose(l,ids,t),undefined);
 console.log('PASS health history, reliability, manual selection, cooldown, failover and expiry')
})().catch(e=>{console.error(e);process.exitCode=1})
