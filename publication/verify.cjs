const fs=require('node:fs'),path=require('node:path');
const app='current/Desktop/resources/app';
const {unpack}=require('../'+app+'/update-format.cjs');
const target=require('../'+app+'/package.json').version;
const index=require('../release.json'),{sources}=index;
if(index.version!==target||!sources.length)throw Error('A matching signed release index is required');
const keys=['demo.pem','publisher.pem'].filter(name=>fs.existsSync(app+'/'+name)).map(name=>fs.readFileSync(app+'/'+name));
for(const from of sources){
 const file='updates/ProxyLauncher-'+from+'-to-'+target+'.zip';
 if(index.sizes?.[from]!==fs.statSync(file).size)throw Error('Size mismatch: '+file);
 const manifest=unpack(file,from,keys,(name,bytes)=>{
  if(!bytes.equals(fs.readFileSync(path.join('current',name))))throw Error('Patch does not match current source: '+name);
 });
 console.log(file,manifest.files.length,'verified');
}
