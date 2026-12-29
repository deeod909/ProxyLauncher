'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const mod=path.resolve(__dirname,'../Desktop/resources/app');
const webApps=require(path.join(mod,'web-app.cjs'));
const {token,parse}=require(path.join(mod,'shortcut-launch.cjs'));
const {AppNames}=require(path.join(mod,'app-names.cjs'));
module.exports=async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pl-site-'));
 try{
  const file='C:\\Program Files\\Chrome\\chrome.exe',url='https://example.org/a?test=1&x=2';
  for(const encoding of ['utf16le','utf8'])assert.equal(webApps.internetShortcut(Buffer.from('\ufeff[InternetShortcut]\r\nURL='+url+'\r\nIconIndex=1',encoding)),url);
  for(const invalid of ['https://user:pass@example.org','file:///C:/bad','javascript:alert(1)','--user-data-dir=C:/bad','https://example.org/\nabc'])assert.throws(()=>webApps.address(invalid));
  assert.equal(webApps.parse(file,'--profile-directory="Profile 1"'),null);
  assert.equal(webApps.parse(file,url,true),null);
  assert.equal(webApps.parse(file,url).url,url);
  const id=webApps.parse(file.replace('chrome.exe','chrome_proxy.exe'),'--profile-directory=Default --app-id=abcdef');
  assert.equal(id.browser,file);assert.equal(id.url,'');
  const info=webApps.parse(file,'--app="'+url+'" --proxy-server=other --user-data-dir=other');
  const web=webApps.make({...info,name:'Test'}),other=webApps.make({...info,url:url+'z'});
  const flags=webApps.args(web,root,1234);
  assert(flags.includes('--app='+url));assert(flags.includes('--proxy-server=socks5://127.0.0.1:1234'));
  assert(!flags.some(x=>x.includes('other')));assert.notEqual(flags[0],webApps.args(other,root,1234)[0]);
  assert.equal(flags[0],webApps.args(webApps.make(JSON.parse(JSON.stringify(web))),root,3456)[0]);
  const item={web,path:'web:'+web.id,state:0,id:2,mode:0},normal={path:file,id:3};
  assert.notEqual(token(item),token(normal));assert.equal(parse([token(item)],[normal,item]).item,item);
  const names=new AppNames(root);names.set(item,'Site');assert.equal(names.get(normal),'chrome');
  const source=fs.readFileSync(path.join(mod,'main.cjs'),'utf8');
  let called=false;
  const ctx={webApps,root,path,io:{existsSync:()=>true},engine:{inspectWifi:async()=>({selected:{}}),ensure:async()=>{}},network:{running:true,ports:{mixed:1234},st:{}},updates:{installing:()=>false},confirming:false,quitting:false,items:[item],render(){},manualOff:false,allNodes:()=>[{}],process:{env:{}},win32:{track:()=>({})},loadSiteIcon:async()=>{},spawn:(exe,args)=>{assert.equal(exe,file);assert.deepEqual([...args],flags);called=true;return {pid:1,on(){}}}};
  await vm.runInNewContext(source.slice(source.indexOf('function needWifi('),source.indexOf('const sessionNames='))+';launch',ctx)(item);
  assert(called);assert.equal(item.state,2);
  console.log('PASS URL, LNK, app-id, isolated profile, shortcut, browser-independent launch')
 }finally{fs.rmSync(root,{recursive:true,force:true})}
}
