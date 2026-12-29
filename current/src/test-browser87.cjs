'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {spawn}=require('node:child_process');
const web=require('../Desktop/resources/app/web-app.cjs');
const win=require('../Desktop/resources/app/win.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(fn,label){
 for(let i=0;i<150;i++){if(fn())return;await sleep(100)}
 throw Error('Browser test timeout: '+label)
}
module.exports=async(dest,port)=>{
 const browser=web.installed('chrome.exe');
 assert(browser,'No Chromium browser on runner');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'web test-'));
 const seen=[],jobs=[];
 const site=http.createServer((req,res)=>{
  const route=req.url;
  if(route==='/normal'||route==='/app'){
   seen.push({route,cookie:req.headers.cookie||'',source:req.socket.remoteAddress});
   res.setHeader('Set-Cookie','demo='+(route==='/normal'?'normal':'app')+'; Max-Age=3600; Path=/');
  }
  res.setHeader('Content-Type','text/html');
  res.setHeader('Cache-Control','no-store');
  res.end('<title>ProxyLauncher Local Test</title>test')
 });
 try{
  await new Promise((ok,no)=>site.once('error',no).listen(0,dest,ok));
  const origin='http://'+dest+':'+site.address().port;
  const entry=web.make({browser,url:origin+'/app',name:'Local Test'});
  const open=args=>{
   const c=spawn(browser,[...args,'--disable-background-networking','--no-first-run','--no-default-browser-check','--disable-sync'],{stdio:'ignore'});
   const job=win.track(c.pid,true);jobs.push({c,job});return c
  };
  const normal=open(['--user-data-dir='+path.join(root,'ordinary'),'--no-proxy-server',origin+'/normal']);
  await waitFor(()=>seen.some(r=>r.route==='/normal'),'ordinary');
  for(let i=1;i<=2;i++){
   const child=open(web.args(entry,root,port));
   await waitFor(()=>seen.filter(r=>r.route==='/app').length>=i,'app '+i);
   assert.equal(normal.exitCode,null);
   const visit=seen.filter(r=>r.route==='/app').at(-1);
   assert.equal(visit.source,dest);assert.equal(visit.cookie,i===1?'':'demo=app');
   await sleep(900);
   if(i===1){
    const choices=await web.scan([{pid:child.pid,path:browser},{pid:normal.pid,path:browser}],info=>console.log('Web process scan',info));
    assert.equal(choices.length,1,'Expected one web application');
    assert.equal(choices[0].pid,child.pid);
    assert.equal(choices[0].url,entry.url);
    console.log('Web process detected:',choices.some(v=>v.url===entry.url))
   }
   await win.closeWeb(child,()=>child.exitCode===null);await waitFor(()=>child.exitCode!==null,'close '+i);
   assert.equal(normal.exitCode,null)
  }
  console.log('PASS Windows Chromium separate browser, proxy, persisted cookie after app relaunch')
 }finally{
  for(const {c,job} of jobs){if(job)job.release();else if(c.exitCode===null)c.kill()}
  site.close();site.closeAllConnections();await sleep(600);
  fs.rmSync(root,{recursive:true,force:true,maxRetries:6,retryDelay:250})
 }
}
