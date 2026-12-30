'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const src=path.resolve(__dirname,'../Desktop/resources/app');
const {Groups}=require(path.join(src,'app-groups.cjs'));
module.exports=()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pl12-'));
 try{
  const items=['a','b','c','d'].map((name,i)=>({id:i+2,path:'C:\\Work\\'+name+'.exe'}));
  const [A,B,C,D]=items.map(t=>'a:'+t.path.toLowerCase());
  const g=new Groups(root);g.sync(items);
  assert.deepEqual(g.order,[A,B,C,D]);
  g.change({op:'move',from:A,to:B,after:true},items);
  assert.deepEqual(g.order,[B,A,C,D]);
  const {groups:[folder]}=g.change({op:'save',name:'Work',members:[2,4]},items);
  const F='f:'+folder.id;
  assert.deepEqual(g.order,[B,F,D]);
  g.change({op:'move',from:F,to:D,after:true},items);
  assert.deepEqual(g.order,[B,D,F]);
  g.change({op:'move',from:A,to:C,after:true,folder:folder.id},items);
  assert.deepEqual(g.list[0].members,[C.slice(2),A.slice(2)]);
  g.change({op:'extract',from:A,to:B,after:false},items);
  assert.deepEqual(g.order,[A,B,D,C]);
  assert.equal(g.list.length,0);
  const copy=new Groups(root);assert.deepEqual(copy.order,g.order);
  assert.throws(()=>copy.change({op:'save',name:'Empty',members:[2]},items));
  copy.change({op:'save',name:'Other',members:[3,5]},items);
  copy.sync(items.filter(t=>t.id!==5));
  assert.equal(copy.list.length,0);assert.deepEqual(copy.order,[A,B,C]);
  fs.rmSync(copy.file);
  fs.writeFileSync(path.join(root,'app-groups.json'),JSON.stringify([{id:'legacy',name:'Old',members:[items[0].path.toLowerCase(),items[1].path.toLowerCase()]}]));
  const migrated=new Groups(root);migrated.sync(items);assert.deepEqual(migrated.order,['f:legacy',C,D]);
  assert(!/siteAddress|web-apps\.json|WebProfiles|webApps|powershell/i.test(fs.readFileSync(path.join(src,'main.cjs'),'utf8')));
  console.log('PASS folder migration, ordering, extraction, dissolution, app removal and persistence')
 }finally{fs.rmSync(root,{recursive:true,force:true})}
}
