'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),z=require('node:zlib');
const [key,source,from,notes,out,...paths]=process.argv.slice(2);
if(key==='init'){
 const pair=crypto.generateKeyPairSync('ed25519');
 fs.writeFileSync('signing-private.pem',pair.privateKey.export({type:'pkcs8',format:'pem'}),{flag:'wx',mode:0o600});
 fs.writeFileSync('publisher.pem',pair.publicKey.export({type:'spki',format:'pem'}),{flag:'wx'});process.exit()
}
if(!paths.includes('Desktop/resources/app/package.json'))throw Error('Include Desktop/resources/app/package.json');
const files=paths.map(name=>({name,bytes:fs.readFileSync(path.join(source,name))}));
const version=JSON.parse(files.find(x=>x.name.endsWith('/app/package.json')).bytes).version;
const body=JSON.stringify({product:'ProxyLauncher-win-x64',version,from,notes:fs.readFileSync(notes,'utf8'),files:files.map(({name,bytes})=>({name,size:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')}))});
const signature=crypto.sign(null,Buffer.from(body),process.env.PL_KEY_FILE?{key:fs.readFileSync(key),passphrase:fs.readFileSync(process.env.PL_KEY_FILE,'utf8').trim()}:fs.readFileSync(key)).toString('base64');
files.unshift({name:'release.json',bytes:Buffer.from(JSON.stringify({body,signature}))});
const parts=[],directory=[];let offset=0;
for(const {name,bytes} of files){
 const nb=Buffer.from(name),packed=z.deflateRawSync(bytes),h=Buffer.alloc(30);
 h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(2048,6);h.writeUInt16LE(8,8);h.writeUInt16LE(33,12);
 h.writeUInt32LE(z.crc32(bytes),14);h.writeUInt32LE(packed.length,18);h.writeUInt32LE(bytes.length,22);h.writeUInt16LE(nb.length,26);
 const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);h.copy(c,6,4);c.writeUInt32LE(offset,42);
 directory.push(c,nb);parts.push(h,nb,packed);offset+=30+nb.length+packed.length
}
const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);
end.writeUInt32LE(directory.reduce((s,x)=>s+x.length,0),12);end.writeUInt32LE(offset,16);
fs.writeFileSync(out,Buffer.concat([...parts,...directory,end]));
