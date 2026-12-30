'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const {manifestCandidate,setup}=require('../Desktop/resources/app/updates.cjs');
const from='4.0.0-alpha.9.2',doc={version:'4.0.0-beta.1.0',sources:[from],sizes:{[from]:333}};
assert.equal(manifestCandidate(doc,'alpha',from).size,333);
assert.equal(manifestCandidate(doc,'beta',from).size,333);
assert.equal(manifestCandidate(doc,'stable',from),null);
assert.equal(manifestCandidate({...doc,version:from},'alpha',from),null);
assert.throws(()=>manifestCandidate({...doc,sizes:{}},'alpha',from));
assert.throws(()=>manifestCandidate({...doc,version:'../bad'},'alpha',from));
const load=Module._load;let calls=[],blocked=false;
Module._load=function(id,...args){
 if(id!=='electron')return load.call(this,id,...args);
 return {session:{fromPartition:partition=>({
  setProxy:async()=>{},closeAllConnections:async()=>{},fetch:async url=>{
   calls.push([url,partition]);
   if(url.includes('api.github.com')||(blocked&&partition==='pl-update-direct'))return new Response('',{status:403});
   return Response.json(doc)
  }
 })}}
};
(async()=>{
 const root=fs.mkdtempSync(path.join(require('os').tmpdir(),'pl8-'));
 try{
  const dir=path.join(root,'Desktop/resources/app');fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({version:from}));
  const u=setup({root,active:()=>false,emit:()=>{},proxyPort:async()=>3068});
  let state=await u.action('check');assert.equal(state.offer.version,doc.version);
  assert.equal(calls.length,1);assert(calls[0][0].includes('raw.githubusercontent.com'));
  blocked=true;state=await u.action('check');assert.equal(state.offer.version,doc.version);assert.equal(state.transport,'через прокси');
  console.log('PASS manifest validation, raw index without API, fallback via proxy')
 }finally{Module._load=load;fs.rmSync(root,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
