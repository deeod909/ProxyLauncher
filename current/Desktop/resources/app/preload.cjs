const {contextBridge,ipcRenderer,webUtils}=require('electron');
contextBridge.exposeInMainWorld('launcher',{
 updateApp:(op,v)=>ipcRenderer.invoke('updateApp',op,v),
 send:(command,value,mode)=>{if(command!=='files')ipcRenderer.send('action',command,value,mode);},
 groups:action=>ipcRenderer.invoke('app-groups',action),
 rename:(id,value)=>ipcRenderer.invoke('rename-app',id,value),
 network:(op,v)=>ipcRenderer.invoke('network',op,v),
 icon:p=>ipcRenderer.invoke('get-icon',p),
 listen:fn=>ipcRenderer.on('update',(_,name,data)=>fn(name,data))
});

// Read native File objects here so paths never have to cross contextBridge.
window.addEventListener('drop',event=>{
 event.preventDefault();
 if(!event.isTrusted)return;
 const files=Array.from(event.dataTransfer?.files||[],f=>webUtils.getPathForFile(f));
 if(document.querySelector('dialog[open]')){if(files.length&&files.every(f=>/\.(yaml|yml|json|txt)$/i.test(f)))window.dispatchEvent(new CustomEvent('proxy-profile-drop',{detail:files}));return;}
 if(files.length)ipcRenderer.send('action','files',files);
},true);
