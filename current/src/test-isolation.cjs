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
  console.log('PASS Windows encrypted settings and backup, Electron relocation, native memory copy, adapter polling, helper exit, two real shortcuts, power UI and versioned folder, drop glow, compact sizes, reload, empty space grid/list/folder, ordering, folder drag, cancel, dissolution and rename')
 }finally{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:250})}
}
function electronTest(){
 const {app,utilityProcess}=require('electron'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
 app.disableHardwareAcceleration();
 const out=path.resolve(__dirname,'../../../result.txt');
 app.setPath('userData',path.dirname(out));
 app.whenReady().then(async()=>{
  const vault=require('./vault.cjs'),{Network}=require('./network.cjs');
  const net92=new Network(path.dirname(out));
  net92.st.sources=[{id:'fixture',url:'https://test.invalid/private-url',nodes:[]}];
  const sealed=vault.seal(net92.st,'backup');
  assert.deepEqual(vault.open(sealed,'backup'),net92.st);
  assert.throws(()=>vault.open(sealed,'state'));
  await net92.writeAtomic(net92.file,net92.st,true);
  assert(!fs.readFileSync(net92.file,'utf8').includes('private-url'));
  const reopened=new Network(path.dirname(out));await reopened.init();
  assert(reopened.protected);assert.equal(reopened.st.sources[0].url,net92.st.sources[0].url);
  await reopened.writeAtomic(reopened.file,reopened.st,false);
  assert.equal(JSON.parse(fs.readFileSync(reopened.file,'utf8')).version,1);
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
  const second=new BrowserWindow({...restored.bounds,frame:false,show:false,webPreferences:{preload:path.join(__dirname,'preload.cjs')}});
  assert.deepEqual(second.getSize(),original);
  console.log('PASS restored Electron window size');
  const {shell,nativeImage}=require('electron');
  const folder=path.join(path.dirname(out),'Тест ярлыков');
  fs.mkdirSync(folder);
  const {ThemeIcons}=require('./theme-icons.cjs');
  const {token}=require('./shortcut-launch.cjs');
  const item={id:2,path:process.execPath};
  const themed=new ThemeIcons({shell,nativeImage,app:{getPath:()=>folder}},process.execPath,()=>[item],s=>assert.fail(s));
  const ico=await themed.iconFor(item);
  const shortcuts=['Первый','Второй'].map(s=>path.join(folder,s+'.lnk'));
  for(const f of shortcuts)assert(shell.writeShortcutLink(f,'create',{target:process.execPath,args:token(item),icon:ico,iconIndex:0}));
  themed.tone='orange';await themed.refresh(0);
  const updated=await themed.iconFor(item);
  assert.notEqual(updated,ico);
  for(const f of shortcuts){
   const l=shell.readShortcutLink(f);assert.equal(l.args,token(item));assert.notEqual(l.icon.toLowerCase(),ico.toLowerCase(),JSON.stringify({link:l,exe:process.execPath,ico,updated}));assert.equal(fs.realpathSync.native(l.icon).toLowerCase(),fs.realpathSync.native(updated).toLowerCase(),JSON.stringify({link:l,exe:process.execPath,ico,updated}))
  }
  const relocation=require('./relocate.cjs');
  const oldDir=path.join(folder,'ProxyLauncher-4.0-Alpha8'),newDir=relocation.destination(oldDir,'4.0.0-beta.1.1');
  fs.mkdirSync(oldDir);
  const oldTarget=path.join(oldDir,'ProxyLauncher.exe'),lnk=path.join(folder,'Launcher.lnk');
  fs.copyFileSync(process.execPath,oldTarget);
  assert(shell.writeShortcutLink(lnk,'create',{target:oldTarget,cwd:oldDir,args:token(item)}));
  assert.equal(relocation.move(shell,folder,oldDir,newDir),0);
  assert.equal(shell.readShortcutLink(lnk).args,token(item));
  assert.equal(fs.realpathSync.native(shell.readShortcutLink(lnk).target).toLowerCase(),fs.realpathSync.native(path.join(newDir,'ProxyLauncher.exe')).toLowerCase());
  assert.throws(()=>relocation.move(shell,folder,newDir,folder));
  await second.loadFile(path.join(__dirname,'index.html'));
  const ui=await second.webContents.executeJavaScript(`(async()=>{
   state({phase:0,items:[],karing:true,routing:{pending:true,selectedMode:'smart',appliedMode:'plain'}});
   const power=document.querySelector('#power');
   const on=power.getAttribute('aria-pressed')==='true'&&!!power.querySelector('svg path')&&!power.disabled;
   state({phase:0,items:[],karing:false,manualOff:true});
   return on&&power.getAttribute('aria-pressed')==='false'&&document.querySelector('#summary').textContent==='Прокси выключен'
  })()`);
  assert(ui);
  const entries=[{id:2,path:'C:\\Demo\\A.exe',name:'Test A',state:0,mode:0},{id:3,path:'D:\\Demo\\B.exe',name:'Test B',state:0,mode:0}];
  const groups=new (require('./app-groups.cjs').Groups)(folder);
  require('electron').ipcMain.handle('app-groups',(_,request)=>groups.change(request,entries));
  require('electron').ipcMain.handle('get-icon',()=> '');
  const grouped=await second.webContents.executeJavaScript(`(async()=>{
   const rows=${JSON.stringify(entries)};
   applyLayout('grid');noMotion=true;state({items:rows,phase:0,groups:[]});
   const wait=async()=>{for(let i=0;i<100&&modal.open;i++)await new Promise(ok=>setTimeout(ok,20));if(modal.open)throw Error('Group dialog still open')};
   if(!$('#groupStrip').hidden)throw Error('Initial overlay');
   const drag=(node,type,dt,x=0,y=0)=>node.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:dt,clientX:x,clientY:y}));
   const done=async()=>{for(let i=0;i<150&&folderBusy;i++)await new Promise(ok=>setTimeout(ok,20));if(folderBusy)throw Error('Folder operation timeout')};
   const hit=(node,type,dt,f=.5)=>{const r=node.getBoundingClientRect();drag(node,type,dt,r.left+r.width*f,r.top+r.height/2)};
   const previewSource=$('#app2'),previewTarget=$('#app3'),testDrag=new DataTransfer();
   drag(previewSource,'dragstart',testDrag);hit(previewTarget,'dragover',testDrag,.9);
   if(!reduced.matches&&!document.documentElement.classList.contains('still')){
    const layer=previewTarget.querySelector('.dropAura');
    if(!parseFloat(getComputedStyle(layer).transitionDuration)||!parseFloat(getComputedStyle(layer,'::before').transitionDuration))throw Error('Missing glow transition');
   }
   drag(previewSource,'dragend',testDrag);
   document.documentElement.classList.add('still');
   const aura=(card,direction)=>{
    const layer=card.querySelector('.dropAura');
    if(!layer||getComputedStyle(layer).opacity!=='1'||getComputedStyle(layer).pointerEvents!=='none')throw Error('Missing glow');
    const css=getComputedStyle(layer,'::before');
    if(!css.backgroundImage.includes('radial-gradient')||css.transitionDuration!=='0s')throw Error('Reduced motion glow');
    const m=new DOMMatrix(css.transform);
    if(direction==='right'&&m.m41<=0||direction==='bottom'&&m.m42<=0||direction==='center'&&(m.m41||m.m42))throw Error('Glow direction '+direction);
   };
   let dt=new DataTransfer();
   drag($('#app2'),'dragstart',dt);hit($('#app3'),'dragover',dt,.9);
   if(!$('#app3').classList.contains('insertAfter'))throw Error('Missing insertion');
   aura($('#app3'),'right');
   if($('#app3').style.getPropertyValue('--drop-rgb')!==getComputedStyle($('#app2')).getPropertyValue('--glow').trim())throw Error('Tint mismatch');
   hit($('#app3'),'drop',dt,.9);await done();
   if($('#apps').firstElementChild.id!=='app3')throw Error('Ordering failed');
   const gap=async(source,target,container)=>{
    const data=new DataTransfer(),r=target.getBoundingClientRect();
    const list=layout==='list'&&container!==mini;
    const x=list?r.left+20:r.right+5,y=list?r.bottom+4:r.top+30;
    drag(source,'dragstart',data);drag(container,'dragover',data,x,y);
    if(!target.classList.contains('insertAfter'))throw Error('Gap missing marker');
    aura(target,list?'bottom':'right');
    drag(container,'drop',data,x,y);await done();
    if(document.querySelector('.draggingCards,.insertAfter,.insertBefore,.makeRoomAfter,.makeRoomBefore,.folderTarget'))throw Error('Stale preview')
   };
   await gap($('#app3'),$('#app2'),$('#scroll'));
   if(apps.firstElementChild.id!=='app2')throw Error('Grid end failed');
   applyLayout('list');await gap($('#app2'),$('#app3'),apps);
   if(apps.firstElementChild.id!=='app3')throw Error('List end failed');
   $('#compact').click();
   if(layout!=='compact'||!apps.classList.contains('compact')||$('#compact').getAttribute('aria-pressed')!=='true')throw Error('Compact layout');
   const dims=node=>[node.offsetWidth,node.offsetHeight].join('x');
   const small=dims($('#app2'));
   await gap($('#app3'),$('#app2'),apps);
   if(apps.firstElementChild.id!=='app2')throw Error('Compact gap');
   dt=new DataTransfer();drag($('#app2'),'dragstart',dt);hit($('#app3'),'dragover',dt);
   if(!$('#app3').classList.contains('folderTarget'))throw Error('Missing target');
   aura($('#app3'),'center');
   hit($('#app3'),'drop',dt);await done();
   if(!$('#app2').hidden||!$('#app3').hidden||document.querySelectorAll('.folderPreview .appIcon').length!==2)throw Error('Missing folder icons');
   if(dims($('.folderCard'))!==small)throw Error('Compact folder size');
   $('#list').click();await new Promise(ok=>setTimeout(ok,350));
   if(getComputedStyle($('.folderPreview')).display!=='flex')throw Error('List icons');
   $('#grid').click();await new Promise(ok=>setTimeout(ok,350));
   $('.folderOpen').click();
   if($('#groupStrip').hidden||$('#app2').hidden||$('#folderApps').children.length!==2)throw Error('Folder overlay');
   await new Promise(ok=>setTimeout(ok,550));
   if(dims(mini.firstElementChild)!==small)throw Error('Compact size mismatch '+small+' '+dims(mini.firstElementChild));
   await gap(mini.firstElementChild,mini.lastElementChild,mini);
   if(mini.firstElementChild.id!=='app2')throw Error('Folder end failed');
   $('#folderTitle').click();
   const input=modal.querySelector('.nwInput');
   input.value='Мои программы';input.dispatchEvent(new Event('input'));
   modal.querySelector('.primary').click();await wait();
   if($('#folderTitle').textContent!=='Мои программы')throw Error('Rename failed');
   dt=new DataTransfer();drag($('#app2'),'dragstart',dt);drag($('#groupStrip'),'dragover',dt);
   if(!$('#groupStrip').classList.contains('dragOutside'))throw Error('Did not collapse');
   drag($('#app2'),'dragend',dt);
   if($('#folderApps').children.length!==2)throw Error('Cancelled extraction');
   dt=new DataTransfer();drag($('#app2'),'dragstart',dt);drag($('#groupStrip'),'dragover',dt);drag($('#scroll'),'drop',dt,20,2000);await done();
   $('#compact').click();
   return $('#groupStrip').hidden&&!$('#app2').hidden&&!$('#app3').hidden&&!$('.folderCard')&&$('#apps').firstElementChild.id==='app3'
  })()`);
  assert(grouped);
  await second.loadFile(path.join(__dirname,'index.html'));
  assert(await second.webContents.executeJavaScript("layout==='compact'&&apps.classList.contains('compact')&&document.querySelectorAll('#layout [aria-pressed=true]').length===1"));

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
