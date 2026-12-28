'use strict';
// Run locally; keep the private key outside the repository.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const [key,oldRoot,newRoot,notes,out]=process.argv.slice(2);
if(!out)throw Error('Usage: node pack-diff.cjs PRIVATE_KEY OLD_ROOT NEW_ROOT NOTES OUTPUT_ZIP');
function scan(root){
 const files=new Map();
 function walk(file){
  const absolute=path.join(root,file),s=fs.lstatSync(absolute);
  if(s.isSymbolicLink())throw Error('Symlink: '+file);
  if(s.isDirectory())for(const item of fs.readdirSync(absolute))walk(file+'/'+item);
  else if(s.isFile())files.set(file,crypto.createHash('sha256').update(fs.readFileSync(absolute)).digest('hex'));
 }
 for(const prefix of ['Desktop','Core','ProxyLauncher.exe'])walk(prefix);
 return files;
}
const old=scan(oldRoot),next=scan(newRoot);
const changed=[...next.keys()].filter(f=>old.get(f)!==next.get(f)).sort();
for(const name of old.keys())if(!next.has(name))throw Error('Removed file needs a supported migration: '+name);
const version=JSON.parse(fs.readFileSync(path.join(oldRoot,'Desktop/resources/app/package.json'))).version;
const result=spawnSync(process.execPath,[path.join(__dirname,'pack.cjs'),key,newRoot,version,notes,out,...changed],{stdio:'inherit'});
if(result.status!==0)process.exit(result.status||1);
console.log(changed.length+' changed files');
