'use strict';
const fs=require('node:fs'),path=require('node:path'),win=path.win32;
const {createHash}=require('node:crypto');
const {execFile}=require('node:child_process');
const browserRE=/^(chrome|chromium|msedge|brave|vivaldi)\.exe$/i;
function address(value){
 const raw=String(value||'').trim();
 if(!/^https?:\/\//i.test(raw)||raw.length>4096||/[\x00-\x1f"\\]/.test(raw))throw Error('Укажите адрес сайта с https:// или http://');
 const u=new URL(raw);
 if(u.username||u.password)throw Error('Адрес сайта не должен содержать логин или пароль');
 return u.href
}
function browser(file){
 if(!/^[a-z]:\\/i.test(file)||/[\x00-\x1f"]/.test(file))return '';
 const name=win.basename(file).replace(/^(chrome|msedge|brave|vivaldi)_proxy\.exe$/i,'$1.exe');
 return browserRE.test(name)?win.join(win.dirname(file),name):''
}
function installed(preferred=''){
 const names=['Microsoft/Edge/Application/msedge.exe','Google/Chrome/Application/chrome.exe','BraveSoftware/Brave-Browser/Application/brave.exe','Chromium/Application/chrome.exe','Vivaldi/Application/vivaldi.exe'];
 names.sort((a,b)=>Number(b.endsWith('/'+preferred))-Number(a.endsWith('/'+preferred)));
 for(const sub of names)for(const dir of [process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA]){
  if(dir&&fs.existsSync(win.join(dir,sub)))return win.join(dir,sub)
 }
 return ''
}
function internetShortcut(buffer){
 const text=buffer.toString(buffer[0]===255&&buffer[1]===254?'utf16le':'utf8').replace(/^\uFEFF/,'');
 let section=false;
 for(const line of text.split(/\r?\n/)){
  if(/^\s*\[/.test(line))section=/^\s*\[InternetShortcut\]\s*$/i.test(line);
  const m=section&&/^\s*URL\s*=\s*(.+)$/i.exec(line);
  if(m)return address(m[1])
 }
 throw Error('В ярлыке нет адреса сайта')
}
function parse(target,args='',processOnly=false){
 const file=browser(target);
 const parts=String(args).match(/(?:[^\s"]+|"[^"]*")+/g)?.map(s=>s.replaceAll('"',''))||[];
 const get=key=>{const i=parts.findIndex(p=>p===key||p.startsWith(key+'='));return i<0?'':parts[i]===key?parts[i+1]||'':parts[i].slice(key.length+1)};
 const app=parts.some(s=>/^--app(?:-id|-url|-launch-url-for-shortcuts-menu-item)?(?:=|$)/i.test(s))||/_proxy\.exe$/i.test(target)&&!!file;
 if(!file){
  if(app&&!processOnly)throw Error('Этот браузер не поддерживается. Используйте ярлык .url.');
  return null
 }
 if(!app&&processOnly)return null;
 const raw=get('--app')||get('--app-url')||get('--app-launch-url-for-shortcuts-menu-item')||parts.find(x=>/^https?:\/\//i.test(x));
 if(!app&&!raw)return null;
 return {browser:file,url:raw?address(raw):'',appId:get('--app-id')}
}
function make(info){
 const url=address(info.url),file=browser(info.browser);
 if(!file)throw Error('Не найден браузер Chromium. Установите Edge или Chrome.');
 const name=String(info.name||'').replace(/[\x00-\x1f<>:"/\\|?*]/g,'').trim().slice(0,120)||new URL(url).hostname;
 const id=createHash('sha256').update(JSON.stringify([file.toLowerCase(),url])).digest('hex');
 return {url,browser:file,name,id}
}
function args(web,root,port){
 const checked=make(web);
 if(checked.id!==web.id||!Number.isInteger(port)||port<1||port>65535)throw Error('Ошибка профиля веб-приложения');
 return ['--user-data-dir='+path.resolve(root,'WebProfiles',checked.id),'--app='+checked.url,'--proxy-server=socks5://127.0.0.1:'+port,'--disable-quic','--force-webrtc-ip-handling-policy=disable_non_proxied_udp','--no-first-run','--no-default-browser-check','--disable-background-mode']
}
function scan(running,diagnostic=()=>{}){
 const byPid=new Map(running.filter(x=>browser(x.path)).map(x=>[x.pid,x.path]));
 if(!byPid.size)return Promise.resolve([]);
 // Return only explicit web-app switches from top-level browser processes.
 const script=String.raw`[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding($false)
 $visible=@{}
 Get-Process -Name chrome,msedge,chromium,brave,vivaldi -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | ForEach-Object {$visible[$_.Id]=$_.MainWindowTitle}
 Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe' OR Name='chromium.exe' OR Name='brave.exe' OR Name='vivaldi.exe'" | ForEach-Object {
 if($_.CommandLine -notmatch '(?:^|\s)--type=' -and $_.CommandLine -match '(?i)(?:^|\s)"?(--app(?:-id)?=(?:"[^"]+"|[^"\s]+))'){
 [pscustomobject]@{pid=$_.ProcessId;flag=$Matches[1];title=$visible[[int]$_.ProcessId]} | ConvertTo-Json -Compress
 }}`;
 return new Promise(resolve=>execFile(win.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoProfile','-NonInteractive','-Command',script],{timeout:15000,windowsHide:true,maxBuffer:131072},(err,out)=>{
  diagnostic({code:err?.code||0,bytes:out?.length||0});
  const result=[];
  if(!err)for(const line of out.split(/\r?\n/))try{
   const {pid,flag,title}=JSON.parse(line.trim()),file=byPid.get(Number(pid));
   if(!file)continue;
   const info=parse(file,flag,true);
   if(info)result.push({...info,name:title||(info.url?new URL(info.url).hostname:'Веб-приложение'),pid})
  }catch{}
  resolve(result)
 }))
}
module.exports={address,browser,installed,internetShortcut,parse,make,args,scan}
// Preserve the .lnk itself. Standard Windows file pickers can resolve it to the EXE.
module.exports.pick=()=>new Promise((resolve,reject)=>{
 const script=`$ErrorActionPreference='Stop'
 [Console]::OutputEncoding=New-Object System.Text.UTF8Encoding($false)
 Add-Type -AssemblyName System.Windows.Forms
 $d=New-Object System.Windows.Forms.OpenFileDialog
 $d.DereferenceLinks=$false
 $d.Multiselect=$true
 $d.Filter='Приложения и ярлыки|*.exe;*.lnk;*.url'
 try{if($d.ShowDialog() -eq 'OK'){$d.FileNames | ForEach-Object {[Console]::WriteLine($_)}}}finally{$d.Dispose()}`;
 execFile(win.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoProfile','-STA','-Command',script],{windowsHide:true},(e,text)=>e?reject(e):resolve(text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(Boolean)))
});
