'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events');
const {service,journal}=require('../Desktop/resources/app/wifi-host.cjs');
async function test(){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'pl-host-'));
 try{
  let fallback=0,logs=[],child;
  const fake=()=>{child=new EventEmitter();child.postMessage=({seq})=>setImmediate(()=>child.emit('exit',0xc0000409));return child};
  const host=service('WLAN',s=>{logs.push(s);journal(tmp)(s)},()=>fallback++,fake);
  await assert.rejects(host.call('wlanScan'),/Windows/);
  assert.equal(fallback,1);assert.match(fs.readFileSync(path.join(tmp,'crash.log'),'utf8'),/0xc0000409/);
  await assert.rejects(host.call('wlanScan'),/временно/i);
  assert.equal(fallback,1);host.close();
  const monitor=service('adapters',()=>{},null,()=>{const c=new EventEmitter();c.kill=()=>{};c.postMessage=({seq})=>setImmediate(()=>c.emit('message',{seq,result:[1]}));return c});
  assert.deepEqual(await Promise.all([monitor.call('adapters'),monitor.call('adapters')]),[[1],[1]]);
  monitor.close();
  console.log('PASS isolated failure, fallback, cooldown and concurrent polls');
  if(process.platform!=='win32')return;
  const before=path.join(tmp,'original'),after=path.join(tmp,'Новая папка 84');
  fs.cpSync(path.resolve(__dirname,'../Desktop'),path.join(before,'Desktop'),{recursive:true});
  fs.renameSync(before,after);
  const app=path.join(after,'Desktop/resources/app');
  fs.writeFileSync(path.join(app,'package.json'),JSON.stringify({name:'pl-relocation-test',main:'verify.cjs'}));
  fs.writeFileSync(path.join(app,'verify.cjs'),"("+electronTest.toString()+")()");
  const result=require('node:child_process').spawnSync(path.join(after,'Desktop/ProxyShell.exe'),[],{cwd:tmp,timeout:55000,windowsHide:true,encoding:'utf8'});
  const out=path.join(after,'result.txt');
  assert.equal(fs.existsSync(out)?fs.readFileSync(out,'utf8'):String(result.error||result.stderr).slice(-500),'ok');
  assert.equal(result.status,0);
  console.log('PASS Windows Electron relocation, native memory copy, adapter polling and helper exit')
 }finally{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:250})}
}
function electronTest(){
 const {app,utilityProcess}=require('electron'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
 app.disableHardwareAcceleration();
 const out=path.resolve(__dirname,'../../../result.txt');
 app.setPath('userData',path.dirname(out));
 app.whenReady().then(async()=>{
  const {service}=require('./wifi-host.cjs'),k=require('./native-local.cjs');
  assert(Object.keys(require.cache).some(p=>p.toLowerCase()===path.join(__dirname,'node_modules/koffi/build/koffi/win32_x64/koffi.node').toLowerCase()));
  const copy=k.load('msvcrt.dll').func('void *memcpy(void*,void*,size_t)');
  const a=Buffer.from('1234'),b=Buffer.alloc(4);copy(b,a,4);assert(a.equals(b));
  require('./wlan.cjs').native();
  const {windowSize}=require('./window-size.cjs'),{BrowserWindow,screen}=require('electron');
  const area=screen.getPrimaryDisplay().workAreaSize;
  const size=windowSize(path.dirname(out),area);
  const w=new BrowserWindow({...size.bounds,frame:false,show:false});
  size.attach(w);size.show();
  w.setSize(Math.min(770,area.width),Math.min(570,area.height));
  await new Promise(resolve=>setTimeout(resolve,400));
  const original=w.getSize();w.hide();
  const restored=windowSize(path.dirname(out),area);
  const second=new BrowserWindow({...restored.bounds,frame:false,show:false});
  assert.deepEqual(second.getSize(),original);
  console.log('PASS restored Electron window size');
  const monitor=service('adapters',console.log);
  assert((await monitor.call('adapters')).length);
  let opened=0;
  fs.writeFileSync(path.join(__dirname,'stop.cjs'),"process.parentPort.once('message',()=>process.exit(17))");
  const host=service('WLAN',console.log,()=>opened++,()=>utilityProcess.fork(path.join(__dirname,'stop.cjs')));
  await assert.rejects(host.call('wlanScan'),/Windows/);
  assert.equal(opened,1);
  assert((await monitor.call('adapters')).length);
  host.close();monitor.close();
  fs.writeFileSync(out,'ok');app.exit(0)
 }).catch(e=>{fs.writeFileSync(out,String(e.stack));app.exit(1)})
}
module.exports=test
