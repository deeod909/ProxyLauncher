'use strict';
const fs=require('node:fs/promises');
function seal(data,kind){
 const storage=require('electron').safeStorage;
 if(!storage.isEncryptionAvailable())throw Error('Защита Windows недоступна');
 const bytes=storage.encryptString(JSON.stringify({kind,data}));
 return {format:'ProxyLauncher-1',payload:bytes.toString('base64')}
}
function open(doc,kind){
 try{
  if(doc.format!=='ProxyLauncher-1')throw Error();
  const {safeStorage}=require('electron');
  const result=JSON.parse(safeStorage.decryptString(Buffer.from(doc.payload,'base64')));
  if(result.kind!==kind||result.data?.version!==1)throw Error();
  return result.data
 }catch{throw Error('Файл повреждён или защищён другой учётной записью Windows.')}
}
async function manage(op,n,win){
 const {dialog}=require('electron');
 const confirm=async(message,detail,label)=>(await dialog.showMessageBox(win,{type:'warning',message,detail,buttons:['Назад',label],defaultId:0,cancelId:0})).response===1;
 if(op==='protect'){
  const enable=!n.protected;
  if(!await confirm(enable?'Включить защиту Windows?':'Отключить защиту Windows?',enable?'Файл настроек будет доступен текущему пользователю на этом ПК. Перед возвратом к Alpha 9.1 отключите защиту.':'Подписки и данные серверов будут сохранены в открытом виде.',enable?'Включить':'Отключить'))return;
  await n.queue(async()=>{await n.writeAtomic(n.file,n.st,enable);n.protected=enable});
  return enable?'Защита включена':'Защита отключена'
 }
 const filters=[{name:'ProxyLauncher',extensions:['plbackup']}];
 if(op==='backup'){
  const {filePath}=await dialog.showSaveDialog(win,{filters,defaultPath:'ProxyLauncher-'+new Date().toISOString().slice(0,10)+'.plbackup'});
  if(!filePath)return;
  if(!/\.plbackup$/i.test(filePath))throw Error('Выберите расширение .plbackup');
  await n.writeAtomic(filePath,seal(n.st,'backup'));
  return 'Резервная копия сохранена'
 }
 const {filePaths}=await dialog.showOpenDialog(win,{filters,properties:['openFile']});
 if(!filePaths.length)return;
 const file=filePaths[0];
 if((await fs.stat(file)).size>67108864)throw Error('Размер копии больше 64 МБ');
 const state=open(JSON.parse(await fs.readFile(file,'utf8')),'backup');
 if(!await confirm('Восстановить настройки подключения?', 'Будут заменены подписки, серверы, правила и выбор Wi-Fi. Подписок в копии — '+state.sources.length+'.','Восстановить'))return;
 await n.queue(async()=>{
  state.secret=n.st.secret;state.lists=n.st.lists;
  await n.commit(state)
 });
 return 'Настройки восстановлены'
}
module.exports={seal,open,manage}
