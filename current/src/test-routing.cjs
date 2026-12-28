'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {Network,build,allNodes}=require('../Desktop/resources/app/network.cjs');
const {Lists,larger,counts,week,seed}=require('../Desktop/resources/app/routing.cjs');
const {extract}=require('../Desktop/resources/app/karing-rules.cjs');
(async()=>{
 const root=await fs.mkdtemp(path.join(require('node:os').tmpdir(),'plroute-'));
 try{
  await fs.cp(path.resolve(__dirname,'../Rules'),root+'/Rules',{recursive:true});
  const n=new Network(root,{exe:path.resolve(process.argv[2]||'Core/sing-box.exe')});
  await n.init();const lists=new Lists(n);await lists.init();
  assert.equal(n.st.lists.current.source,'Re:filter');
  assert.deepEqual(counts({rules:[{domain:['ABC.test','abc.test.'],domain_suffix:['.abc.test'],ip_cidr:['1.1.1.0/24','1.1.1.0/24']}]}),{domains:1,ips:1});
  assert.equal(larger({domains:seed.domains+1,ips:seed.ips},seed),false);
  assert.equal(larger({domains:seed.domains,ips:seed.ips+10000},seed),false);
  await n.action('localImport',[{name:'Test',nodes:require('../Desktop/resources/app/network.cjs').parsePayload('anytls://example@server.example.org:443?sni=server.example.org#Test').nodes}]);
  await n.action('renameSource',{id:n.st.sources[0].id,name:'Новый профиль'});
  await n.action('favorite',n.public().nodes[0].id);
  const docs=[{items:[{groupid:'custom',groups:[{name:'block list',domain_suffix:['*.blocked.test']},{name:'custom',domain:['user.test']},{name:'local',ip_cidr:['192.168.1.0/24']},{name:'skip',domain:['unsupported.test'],invert:true}]}]},{diversion_group:[{diversion_name:'block list',diversion_groupid:'custom',server_groupid:'block'},{diversion_name:'local',server_groupid:'direct'}]}];
  const r=extract(docs,allNodes(n.st),n.st.rules,'selected');assert.equal(r.rules.length,3);assert.equal(r.skipped,1);assert.equal(r.unassigned,1);
  await n.action('rulesOnly',r.rules);assert.equal(extract(docs,allNodes(n.st),n.st.rules).duplicates,3);
  let cfg=build(n.st);assert.equal(cfg.route.rules[1].action,'reject');assert.equal(cfg.route.rules[3].outbound,'direct');assert.equal(cfg.route.rules[4].rule_set.length,2);assert.equal(cfg.route.final,'USB_Direct');
  assert.equal(cfg.outbounds.find(x=>x.type==='anytls').detour,'USB_Direct');
  assert.equal((await lists.lookup('https://www.youtube.com/')).found,true);assert.equal((await lists.lookup('example.org')).found,false);
  await n.action('routeMode','custom');cfg=build(n.st);assert(!cfg.route.rule_set);assert.equal(cfg.route.rules.length,4);assert.equal(cfg.route.final,'USB_Direct');
  await n.action('routeMode','global');cfg=build(n.st);assert.equal(cfg.route.final,'selected');assert.equal(cfg.route.rules.length,1);
  await n.action('routeMode','plain');assert.equal(build(n.st).route.final,'USB_Direct');
  await n.action('chain',false);assert.equal(build(n.st).route.final,'direct');
  await n.action('routeMode','smart');assert.equal(build(n.st).route.final,'direct');
  let attempts=0;lists.candidate=async b=>{attempts++;if(!b)throw Error('offline');return {...seed,domains:seed.domains+1,source:'Antizapret'}};
  n.st.lists.last=Date.now()-week+20000;await lists.update();assert.equal(attempts,0);
  n.st.lists.last=Date.now()-week;await lists.update();assert.equal(attempts,2);assert.equal(n.st.lists.current.source,'Re:filter');
  const restart=new Network(root);await restart.init();await new Lists(restart).init();
  assert.equal(restart.public().nodes[0].favorite,true);assert.equal(restart.st.sources[0].name,'Новый профиль');assert.equal(restart.st.rules.length,3);
  console.log('PASS modes, priority, Karing import, duplicates, rename, weekly compare, persistence')
 }finally{await fs.rm(root,{recursive:true,force:true})}
})()
