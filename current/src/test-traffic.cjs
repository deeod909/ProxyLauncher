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
for(let i=1;i<=125;i++)assert.equal(t.sample(c,40000+i*3000).points.length,Math.min(i,100));
console.log('PASS traffic timing, route attribution, reset, idle and bounded charts')
const ui=require('node:fs').readFileSync(require('node:path').join(__dirname,'../Desktop/resources/app/network-ui.js'),'utf8');
const chart=require('node:vm').runInNewContext(ui.slice(ui.indexOf('let graphStart='),ui.indexOf('async function openNetwork'))+'; (start,points)=>{if(start){graphStart=start;graphAnchor=null}return graphPoints(points)}');
const samples=Array.from({length:200},(_,i)=>({stamp:i*3000,t:i*3000}));
assert.equal(chart(297000,samples.slice(0,100)).length,20);
assert.equal(chart(0,samples.slice(1,101)).length,21);
assert.equal(chart(0,samples.slice(80,180)).length,100);
assert.equal(chart(0,samples.slice(100,200))[0].t,300000);
assert.equal(chart(597000,samples.slice(100,200)).length,20);
assert.equal(chart(500,samples.slice(0,1)).length,1);
console.log('PASS charts 20 to 100, sliding window, reopen, cold start')
