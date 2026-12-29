'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {AppNames,original,validName,createShortcut}=require('../Desktop/resources/app/app-names.cjs');
const {token,parse}=require('../Desktop/resources/app/shortcut-launch.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'plnames-'));
try{
 const chrome={id:1,path:'C:\\Browser\\chrome.exe',mode:0},t={id:2,path:'D:\\Моя папка\\MyApp.EXE',mode:2};
 const exe=path.join(dir,'ProxyLauncher.exe'),shell={writeShortcutLink(file,op,v){assert.equal(op,fs.existsSync(file)?'update':'create');fs.writeFileSync(file,JSON.stringify(v));return true},readShortcutLink(file){return JSON.parse(fs.readFileSync(file))}};
 const a=new AppNames(dir);assert.equal(a.get(chrome),'Ungoogled Chromium');assert.equal(a.get(t),'MyApp');
 for(const name of ['..','  ','NUL','NUL.test','COM1','abc.', 'A/B','A\\B','A:B','a?','*','..\\Fake','камера\n'])assert.throws(()=>validName(name));
 const name='Работа и музыка 🎵';a.set(t,name);a.set(chrome,'Браузер');const after=new AppNames(dir);
 assert.equal(after.get({...t,id:45,path:t.path.toLowerCase()}),name);assert.equal(after.get(chrome),'Браузер');
 createShortcut(shell,dir,exe,t,after.get(t));
 const lnk=path.join(dir,name+'.lnk');assert(fs.existsSync(lnk));const read=shell.readShortcutLink(lnk);
 assert.equal(read.target,exe);assert.equal(read.args,token(t));assert.equal(parse([read.args],[chrome,t]).item,t);assert.equal(parse(['--launch',t.path,'2'],[chrome,t]).item,t);assert.equal(read.icon,t.path);
 assert.match(createShortcut(shell,dir,exe,t,name),/обновлён/);
 assert.match(createShortcut(shell,dir,exe,chrome,name),/другой ярлык/);assert.deepEqual(shell.readShortcutLink(lnk),read);
 assert.deepEqual(fs.readdirSync(dir).filter(x=>x.endsWith('.lnk')),[name+'.lnk']);
 after.set(t,null);assert.equal(new AppNames(dir).get(t),original(t));assert.equal(new AppNames(dir).get(chrome),'Браузер');
 console.log('PASS stored names, reset, exact shortcut name, arguments, validation and conflict handling (mock shell)')
}finally{fs.rmSync(dir,{recursive:true,force:true})}
