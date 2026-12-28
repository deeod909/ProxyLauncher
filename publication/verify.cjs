const fs=require('node:fs'),path=require('node:path');
const app='current/Desktop/resources/app';
const {unpack}=require('../'+app+'/update-format.cjs');
const target=require('../'+app+'/package.json').version;
const {sources}=require('../release.json');
for(const from of sources){
 const file='updates/ProxyLauncher-'+from+'-to-'+target+'.zip';
 const manifest=unpack(file,from,[fs.readFileSync(app+'/demo.pem')],(name,bytes)=>{
  if(!bytes.equals(fs.readFileSync(path.join('current',name))))throw Error('Patch does not match current source: '+name);
 });
 console.log(file,manifest.files.length,'verified');
}
