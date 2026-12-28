'use strict';
const {randomUUID}=require('node:crypto');
const fields={domain:'domain',domain_suffix:'domain_suffix',domain_keyword:'domain_keyword',domain_regex:'domain_regex',ip_cidr:'ip_cidr',process_name_windows:'process_name',process_path_windows:'process_path',process_name:'process_name',process_path:'process_path'};
const clean=x=>String(x??'').replace(/[\u0000-\u001f]/g,'').trim();
const list=v=>Array.isArray(v)?v:typeof v==='string'?v.split(/\r?\n/):[];
function extract(docs,nodes,existing,defaultRoute='selected'){
 const maps=[],items=[];
 for(const doc of docs){
  if(!doc||typeof doc!=='object')continue;
  maps.push(...list(doc.diversion_group||doc.routing_group));
  for(const item of Array.isArray(doc)?doc:doc.items||(doc.diversion_group||doc.routing_group||doc.recent||doc.fav?[]:[doc])){
   if(!item||item.enabled===false||item.enable===false)continue;
   for(const g of item.groups||item.rules||item.route?.rules||[item])if(g&&typeof g==='object')items.push({g,parent:item.groupid})
  }
 }
 function dest(id,name){
  if(name==='USB_Direct'||id==='USB_Direct')return 'USB_Direct';
  if(['block','reject','blackhole'].includes(id))return 'block';
  if(['currentSelected','urltest','selector','selected','auto','proxy'].includes(id))return 'selected';
  if(id==='direct')return 'direct';
  return nodes.find(n=>n.name===name||n.id===id||n.name===id)?.id
 }
 const rules=[],seen=new Set(existing.map(r=>JSON.stringify([r.field,r.values,r.target])));
 let skipped=0,duplicates=0,unassigned=0;
 for(const {g,parent} of items){
  const name=clean(g.name||g.remark||g.tag||g.diversion_name||g.routing_name).slice(0,160);
  const mapping=maps.find(m=>name&&name===(m.diversion_name||m.routing_name)&&(!parent||!(m.diversion_groupid||m.routing_groupid)||parent===(m.diversion_groupid||m.routing_groupid)));
  const id=mapping?.server_groupid||g.server_groupid||g.outbound||(g.action==='reject'?'block':null);
  const server=mapping?.server_name||g.server_name;
  const target=id||server?dest(id,server):defaultRoute;
  const keys=Object.keys(fields).filter(k=>list(g[k]).length);
  if(!target||g.enable===false||g.enabled===false||g.invert||!keys.length||g.type==='logical'||
     Object.keys(g).some(k=>!Object.hasOwn(fields,k)&&(Array.isArray(g[k])&&g[k].length||/^(rule_set|geoip|geosite|source_|port|protocol|network|ip_is_private|package_name|inbound|wifi_|process_dir)/.test(k)&&!Array.isArray(g[k])&&g[k]))||
     keys.length>1&&!g.or&&!keys.every(k=>k.startsWith('domain'))){skipped++;continue}
  if(!id&&!server)unassigned++;
  for(const key of keys){
   const field=fields[key];
   const values=[...new Set(list(g[key]).filter(v=>typeof v==='string').map(clean).filter(Boolean).map(s=>field==='domain_suffix'?s.replace(/^\*?\./,''):s))];
   if(!values.length){skipped++;continue}
   const sig=JSON.stringify([field,values,target]);if(seen.has(sig)){duplicates++;continue}
   seen.add(sig);rules.push({name:name||'Karing',field,values,target,id:randomUUID()})
  }
 }
 return {rules,duplicates,skipped,unassigned}
}
module.exports={extract}
