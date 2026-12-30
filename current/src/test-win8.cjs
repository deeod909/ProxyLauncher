'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn,execFileSync}=require('node:child_process');
const wifi=require('../Desktop/resources/app/wifi.cjs');
const {defaults,build,standard}=require('../Desktop/resources/app/network.cjs');
const {socks,port}=require('../Desktop/resources/app/engine.cjs');
const {xray}=require('../Desktop/resources/app/xray.cjs');
(async()=>{
 const rows=wifi.adapters();
 const host=rows.find(a=>a.up&&a.ip&&a.dns);
 assert(host,'Windows runner has no active IPv4 + DNS');
 assert(os.networkInterfaces()[host.name]?.some(x=>x.address===host.ip),'IPv4 mismatch');
 console.log('Windows API verified against Node. Runner type',host.type);
 assert.equal(wifi.select(rows.filter(a=>a.type!==71)).selected,null);
 const st=defaults();st.routeMode='plain';
 st.manual=[standard({type:'anytls',tag:'Test',server:'example.invalid',server_port:443,password:'test'}),standard({type:'vless',uuid:'11111111-1111-4111-8111-111111111111',server:'example.invalid',server_port:443,transport:{type:'xhttp',path:'/'}})];
 const ports={mixed:await port(),updates:await port(),api:await port(),bridge:await port(),[st.manual[1].id]:await port()};
 // CI uses a synthetic adapter selection to test real Windows socket binding without Wi-Fi hardware.
 const cfg=build(st,ports,host),xr=xray(st.manual,ports,ports.bridge);
 require('../Desktop/resources/app/audit.cjs').binding(cfg,host,xr);
 const {snapshot}=require('../Desktop/resources/app/win.cjs');
 const core=path.resolve('Core/sing-box.exe'),x=path.resolve('Core/Xray/xray.exe');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'win-smoke-'));
 const run=(exe,args)=>execFileSync(exe,args,{cwd:dir,stdio:'inherit',timeout:30000});
 let child;
 const http=require('node:http');
 let seen=false;
 const echo=http.createServer((req,res)=>{
  if(!seen)seen=snapshot().some(row=>row.pid===child.pid&&row.local===host.ip&&row.remote===host.ip);
 res.setHeader('Connection','close');res.end(req.socket.remoteAddress)});
 await new Promise((ok,no)=>echo.once('error',no).listen(0,host.ip,ok));
 try{
  fs.writeFileSync(path.join(dir,'core.json'),JSON.stringify(cfg));fs.writeFileSync(path.join(dir,'x.json'),JSON.stringify(xr));
  run(core,['check','-c','core.json']);run(x,['run','-test','-config','x.json']);
  child=spawn(core,['run','-c','core.json'],{cwd:dir,stdio:'inherit'});
  for(let k=0;k<60;k++){
   if(child.exitCode!==null)throw Error('sing-box exited '+child.exitCode);
   if(await socks(ports.mixed)&&await socks(ports.bridge)&&await socks(ports.updates)){
    console.log('PASS Windows sing-box, application, Xray and updater listeners');
    const url='http://127.0.0.1:'+ports.api+'/proxies/auto',headers={Authorization:'Bearer '+st.secret,'Content-Type':'application/json'};
    const change=await fetch(url,{method:'PUT',headers,body:JSON.stringify({name:st.manual[1].id})});
    assert(change.ok,'Selector HTTP '+change.status);
    assert.equal((await (await fetch(url,{headers})).json()).now,st.manual[1].id);
    console.log('PASS live auto selector');
    const dest=host.ip+':'+echo.address().port;
    const request=()=>new Promise((ok,no)=>{
     const req=http.get({host:'127.0.0.1',port:ports.mixed,path:'http://'+dest+'/check',headers:{Host:dest,Connection:'close'},signal:AbortSignal.timeout(8000)},res=>{
      let data='';res.on('data',chunk=>data+=chunk);res.on('end',()=>ok(data))
     });req.on('error',no)
    });
    assert.equal(await request(),host.ip);
    assert(seen,'Core connection missing from Windows TCP owner table');
    console.log('PASS live owner PID and TCP source IP');
    const start=Date.now(),duration=Number(process.env.PL_WINDOWS_SECONDS||180)*1000;
    let requests=0;
    do{
     assert.equal(await request(),host.ip);requests++;
     if(requests%10===0){
      assert.equal(child.exitCode,null);
      const probe=await fetch(url,{headers,signal:AbortSignal.timeout(5000)});
      assert.equal((await probe.json()).now,st.manual[1].id)
     }
     await new Promise(resolve=>setTimeout(resolve,500))
    }while(Date.now()-start<duration);
    console.log('PASS sustained Windows core seconds',Math.round((Date.now()-start)/1000),'bound HTTP requests',requests);
    const counters=await (await fetch('http://127.0.0.1:'+ports.api+'/connections',{headers})).json();
    const meter=new (require('../Desktop/resources/app/traffic.cjs').Traffic)(st.manual);
    meter.sample(counters);
    console.log('PASS live Windows traffic counter format');
    console.log('PASS direct HTTP through mixed inbound: source IPv4 equals the bound adapter');
    return
   }
   await new Promise(r=>setTimeout(r,150))
  }
  throw Error('Core startup timed out')
 }finally{echo.close();if(child){child.kill();await new Promise(r=>setTimeout(r,300))}fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
