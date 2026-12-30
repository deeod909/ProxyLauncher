'use strict';
const assert=require('node:assert/strict');
const {Traffic}=require('../Desktop/resources/app/traffic.cjs');
const t=new Traffic([{id:'a'},{id:'b'}]);
const c={downloadTotal:100,uploadTotal:100,connections:[{chains:['selected','auto','a'],download:20,upload:10},{chains:['direct'],download:10,upload:2}]};
assert.equal(t.sample(c,0).rate,null);
c.downloadTotal+=8000;c.uploadTotal+=40;
const x=t.sample(c,4000);
assert.deepEqual(x.rate,{down:2000,up:10});
assert.deepEqual(x.active.a,{count:1,down:20,up:10});
assert(!x.active.direct);
c.connections=[];assert(!t.sample(c,8000).active.a);
c.downloadTotal=1;assert.equal(t.sample(c,12000).rate,null);
assert.equal(t.sample(c,40000).rate,null);
for(let i=1;i<=20;i++)assert.equal(t.sample(c,40000+i*4000).points.length,Math.min(i,15));
console.log('PASS traffic timing, route attribution, reset, idle and bounded charts')
