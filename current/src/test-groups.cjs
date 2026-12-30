'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const src=path.resolve(__dirname,'../Desktop/resources/app');
const {Groups}=require(path.join(src,'app-groups.cjs'));
module.exports=()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pl89-'));
 try{
  const items=[{id:2,path:'C:\\Work\\Test.exe'},{id:3,path:'D:\\Other\\Test.exe'}];
  const g=new Groups(root);
  assert.equal(g.list.length,0);
  const [a]=g.change({op:'save',name:' Работа ',members:[2]},items);
  const [,b]=g.change({op:'save',name:'Музыка',members:[]},items);
  assert.throws(()=>g.change({op:'save',name:'РАБОТА',members:[]},items));
  assert.throws(()=>g.change({op:'save',name:'',members:[]},items));
  assert.throws(()=>g.change({op:'save',name:'Игры',members:[99]},items));
  g.change({op:'assign',item:2,groups:[a.id,b.id]},items);
  const copy=new Groups(root);assert.equal(copy.list.length,2);
  for(const x of copy.list)assert.deepEqual(x.members,['c:\\work\\test.exe']);
  copy.change({op:'save',id:a.id,name:'Рабочая',members:[2,3]},items);
  copy.change({op:'remove',id:b.id},items);
  assert.equal(new Groups(root).list[0].members.length,2);
  assert.equal(items.length,2);
  const main=fs.readFileSync(path.join(src,'main.cjs'),'utf8');
  assert(!/siteAddress|web-apps\.json|WebProfiles|webApps|powershell/i.test(main));
  assert(!fs.readFileSync(path.join(src,'renderer.js'),'utf8').includes('siteAddress'));
  console.log('PASS optional groups, multiple membership, duplicates, persistence, removal, no site importer')
 }finally{fs.rmSync(root,{recursive:true,force:true})}
}
