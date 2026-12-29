const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{spawn}=require('node:child_process'),net=require('node:net'),http=require('node:http');
const {Network,build,defaults,parsePayload,importKaring}=require('../Desktop/resources/app/network.cjs');
const listen=(srv,p)=>new Promise((r,j)=>srv.on('error',j).listen(p,'127.0.0.1',r));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const root=await fs.mkdtemp(require('node:os').tmpdir()+'/pl4-'),exe=path.resolve(process.argv[2]||'Core/sing-box.exe');
 let payload='trojan://test@example.org:443#First',core;
 const n=new Network(root,{exe,fetch:async(url,opt)=>String(url).startsWith('https://test.invalid')?new Response(payload):fetch(url,opt)});
 const servers=[],hops=[];
 try{
 await n.init();await n.action('add',{name:'test',content:'https://test.invalid/test'});
 payload='not good';await n.refresh(true);assert(n.st.sources[0].error);assert.equal(n.public().nodes[0].name,'First');
 payload=Buffer.from('trojan://test@example.org:443#Second').toString('base64');await n.refresh(true);assert.equal(n.public().nodes[0].name,'Second');
 const d=importKaring(defaults(),[{chain_proxy:['USB_Direct'],proxy:{},auto_select:{}},{items:[{groupid:'test',remark:'test',servers:[{type:'socks',server:'127.0.0.1',server_port:1080,tag:'USB_Direct'},{type:'socks',server:'example.org',server_port:12345,tag:'mock'}]}]},{diversion_group:[{diversion_name:'testing',server_groupid:'block'}]},{items:[{groups:[{name:'testing',domain_suffix:['blocked.test']}]}]}]);
 d.testUrl='http://127.0.0.1:19876/check';const cfg=build(d);
 assert.equal(cfg.outbounds.find(x=>x.tag==='auto').outbounds.length,1);assert.equal(cfg.outbounds.find(x=>x.tag==='auto').outbounds[0],d.manual[0].id);assert.equal(cfg.outbounds.find(x=>x.tag===d.manual[0].id).detour,undefined);assert.equal(cfg.route.rules[1].action,'reject');
 await n.commit(d);
 console.log('PASS subscription refresh + rollback, Karing, USB exclusion and config validation');
 if(process.argv.includes('--check-only'))return;
 for(const p of [12345]){
  const srv=net.createServer(c=>{c.on('error',()=>{});c.once('data',()=>{c.write(Buffer.from([5,0]));c.once('data',b=>{
   const port=b.readUInt16BE(b.length-2);if(port!==19876)return c.destroy();
   hops.push(p);const upstream=net.connect(port,'127.0.0.1',()=>{c.write(Buffer.from([5,0,0,1,127,0,0,1,0,0]));c.pipe(upstream).pipe(c)});upstream.on('error',()=>c.destroy());
  });});});await listen(srv,p);servers.push(srv);
 }
 const site=http.createServer((req,res)=>{res.end('Alpha OK')});await listen(site,19876);servers.push(site);
 cfg.outbounds.find(x=>x.tag===d.manual[0].id).server='127.0.0.1';
 await n.writeAtomic(n.cfg,cfg);
 core=spawn(exe,['run','-c','core-config.json'],{cwd:root,stdio:'inherit'});n.running=true;
 for(let i=0;i<50;i++){if(!(await n.action('status')).unavailable)break;await wait(100);}
 const s=await n.action('status');assert.equal(s.selected,'auto');await n.action('select',d.manual[0].id);assert.equal((await n.action('status')).selected,d.manual[0].id);
 const response=await new Promise((resolve,reject)=>{http.get({host:'127.0.0.1',port:3067,path:'http://127.0.0.1:19876/ok',headers:{Host:'127.0.0.1:19876'},signal:AbortSignal.timeout(6000)},r=>{let b='';r.on('data',x=>b+=x);r.on('end',()=>resolve(b));}).on('error',reject)});
 assert.equal(response,'Alpha OK');assert(hops.includes(12345));console.log('PASS subscription recovery, Karing, selection, SOCKS5 + mixed HTTP',hops)
 }finally{core?.kill();for(const s of servers)s.close();await fs.rm(root,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exit(1)});
