'use strict';
const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {EventEmitter}=require('node:events');
const src=file=>fs.readFileSync(path.join(__dirname,'../Desktop/resources/app',file),'utf8');
const {windowSize}=require('../Desktop/resources/app/window-size.cjs');
module.exports=async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pl-window-'));
 try{
  const display={width:1500,height:1000},first=windowSize(dir,display);
  const w=Object.assign(new EventEmitter(),{getNormalBounds:()=>({width:1050,height:790}),isDestroyed:()=>false,isMinimized:()=>false,show(){},focus(){}});
  first.attach(w);first.show();w.emit('resize');w.emit('close');
  assert.deepEqual(windowSize(dir,display).bounds,{width:1050,height:790,minWidth:660,minHeight:510});
  w.emit('maximize');let max=false;
  const other=windowSize(dir,{width:800,height:600});
  assert.equal(other.bounds.width,800);assert.equal(other.bounds.height,600);
  other.attach({...w,on(){},maximize(){max=true}});other.show();assert(max)
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
 let listen,timer,denied=true,requests=[],heading;
 const make=()=>({nodes:[],append(...a){this.nodes.push(...a)}});
 const ctx={dialogKind:'',api:{listen:f=>listen=f},make,modal:make(),nwTimer:null,document:{hidden:false},clearInterval,clearTimeout:()=>timer=null,setTimeout:f=>timer=f,
  panel(k,h){ctx.dialogKind=k;heading=h;ctx.modal.nodes=[];ctx.modal.open=true},
  dismiss(){ctx.dialogKind='';ctx.modal.open=false},toast(){},nwText:make,nwAction:(text,click)=>({text,click}),
  nwCall:async op=>{requests.push(op);if(op==='wlanScan'&&denied)throw Error('access denied');return {rows:[{ssid:'Test',signal:80}]}}};
 vm.runInNewContext(src('wireless.js'),ctx);
 const off={options:[]},on={options:[{up:true}],selected:{name:'WLAN'}},net=wifi=>listen('networkChanged',{wifi});
 net(on);assert(!timer);net(off);timer();await new Promise(setImmediate);
 assert.equal(heading,'Сначала подключитесь к Wi-Fi');assert.deepEqual(requests,['wlanScan']);
 assert.equal(ctx.modal.nodes[0].nodes.length,1);
 ctx.dismiss();net(off);assert(!timer);assert(!ctx.modal.open);
 const main=src('main.cjs');
 const t={state:0,path:'test.exe'};let shown=0;
 const launch=vm.runInNewContext(main.slice(main.indexOf('function needWifi('),main.indexOf('const sessionNames='))+';launch',
 {engine:{inspectWifi:async()=>off},network:{st:{}},io:{existsSync:()=>true},updates:{installing:()=>false},confirming:false,quitting:false,items:[t],appear:()=>shown++,render(){},emit:listen});
 await launch(t);assert.equal(shown,1);assert.equal(t.state,0);assert(ctx.modal.open);
 const button=ctx.modal.nodes[0].nodes[0];assert.equal(button.text,'Подключиться');await button.click();
 assert.deepEqual(requests,['wlanScan','wlanSettings']);
 net(on);assert(!ctx.modal.open);denied=false;net(off);timer();await new Promise(setImmediate);
 assert.equal(ctx.modal.nodes[1].nodes.length,1);net(on);assert(!ctx.modal.open);
 assert(!src('network-ui.js').includes('openWireless'));assert(!src('network-ui.js').includes("'chain'"));
 console.log('PASS window size, maximize, display limits, denied scan, dismiss, launch retry, manual Windows panel and reconnect')
}
