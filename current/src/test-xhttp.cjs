const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process');
const {Network,build,standard}=require('../Desktop/resources/app/network.cjs'),{socks,port}=require('../Desktop/resources/app/engine.cjs'),{xray}=require('../Desktop/resources/app/xray.cjs');
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'plx-')),n=new Network(root,{exe:path.resolve(process.argv[2]),xexe:path.resolve(process.argv[3])});let child;
 try{
 const orig=n.checkX.bind(n);n.checkX=async c=>{try{await orig(c)}catch(e){console.error(e.stdout);throw e}}
 await n.action('add',{content:'vless://11111111-1111-4111-8111-111111111111@example.com:443?security=tls&type=xhttp&path=%2Fa#One'});
 const next=structuredClone(n.st);next.chain=true;
 next.manual.push(standard({...next.manual[0].config,transport:{type:'bad-transport'}}));
 await n.commit(next);assert.equal(n.st.manual.length,1);const id=n.st.manual[0].id;
 const ports={[id]:await port()},a=xray(n.st.manual,ports,1080);
 assert.equal(a.outbounds[0].streamSettings.sockopt.dialerProxy,'USB_Direct');
 assert.equal(build(n.st,ports).outbounds.find(x=>x.tag===id).server_port,ports[id]);
 const f=path.join(root,'x.json');fs.writeFileSync(f,JSON.stringify(a));child=spawn(n.xexe,['run','-config',f],{stdio:'inherit'});
 for(let i=0;i<50;i++){if(await socks(ports[id])){console.log('PASS XHTTP SOCKS handshake, chain, skip bad node');return}await new Promise(r=>setTimeout(r,100))}
 throw Error('SOCKS failed')
 }finally{child?.kill();fs.rmSync(root,{recursive:true,force:true})}
})()
