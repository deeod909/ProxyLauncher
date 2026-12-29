'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const app=path.resolve(__dirname,'../Desktop/resources/app');
const src=f=>fs.readFileSync(path.join(app,f),'utf8');
module.exports=async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'pl86-'));
 try{
  const {Network}=require(path.join(app,'network.cjs'));
  const n=new Network(tmp);
  n.st.importWarnings=['stale'];
  await n.writeAtomic(n.file,n.st);await n.init();
  assert.deepEqual(n.st.importWarnings,[]);
  const report=await n.action('import',[{items:[{remark:'test',url:'https://example.org/feed'}]}]);
  assert(report.importReport[0].includes('подписок 1'));
  assert(!n.public().importReport&&!n.public().importWarnings);
  assert.deepEqual(JSON.parse(fs.readFileSync(n.file)).importWarnings,[]);
  const code=src('main.cjs');
  let starts=0;
  n.running=true;
  const engine={stop(){n.running=false},inspectWifi:async()=>({}),ensure:async()=>{starts++;n.running=true}};
  const ctx={engine,network:n,allNodes:()=>[{}],promptWifi:()=>false,quitting:false,confirming:false,updates:{installing:()=>false},render(){}};
  vm.runInNewContext(code.slice(code.indexOf('let powerBusy='),code.indexOf('function emit(')),ctx);
  await ctx.power(false);assert(engine.paused&&!n.running);await ctx.applyServers();assert.equal(starts,0);
  await ctx.power(true);assert(n.running&&!engine.paused);assert.equal(starts,1);
  const ui=src('network-ui.js');
  assert(!/Пинг активного сервера|Обновление идёт в фоне|Переносятся поддерживаемые|Применяется только к соединениям|Чтобы применить маршруты сейчас|d\.importWarnings/.test(ui));
  let calls=0;
  const test={model:{items:[{state:2}]},nwData:{routing:{mode:'plain'}},nwBusy:false,dialogKind:'',nwError:'', $:()=>null,toast:(msg,restart)=>{assert(restart);calls++},nwCall:async()=>({running:true,routing:{mode:'smart',pending:true}})};
  vm.runInNewContext(ui.slice(ui.indexOf('async function nwDo('),ui.indexOf('function fillMetrics'))+ui.slice(ui.indexOf('function routeKey'),ui.indexOf('const nwPositions')),test);
  await test.nwDo('routeMode','smart');await test.nwDo('routeMode','smart');assert.equal(calls,1);
  const {ThemeIcons}=require(path.join(app,'theme-icons.cjs'));
  const {token}=require(path.join(app,'shortcut-launch.cjs'));
  const exe=path.join(tmp,'launcher.exe'),item={id:3,path:path.join(tmp,'test.exe')};
  const links=new Map();
  for(const name of ['a','b','own','other']){
   const f=path.join(tmp,name+'.lnk');fs.writeFileSync(f,'');
   links.set(f,{target:name==='other'?'unrelated':exe,args:token(item),icon:name==='own'?'custom.ico':item.path})
  }
  let retry=true;
  const shell={readShortcutLink:f=>({...links.get(f)}),writeShortcutLink(f,op,v){if(retry){retry=false;return false}Object.assign(links.get(f),v);return true}};
  const theme=new ThemeIcons({app:{getPath:()=>tmp},shell},exe,()=>[item],s=>assert.fail(s));
  theme.iconFor=async()=>path.join(tmp,'ShortcutIcons','blue.ico');
  await theme.refresh(0);
  const icons=[...links.values()].map(v=>v.icon);
  assert(icons[0].endsWith('blue.ico')&&icons[1]===icons[0]);assert.equal(icons[2],'custom.ico');assert.equal(icons[3],item.path);
  console.log('PASS power, transient import report, route change notification, shortcut retries and custom icons')
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}
