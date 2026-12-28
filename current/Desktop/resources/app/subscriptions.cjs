'use strict';
function unwrap(raw){
 let s=raw.trim().replace(/[\u200b\ufeff]/g,'');
 if(/^https?%3A%2F%2F/i.test(s))s=decodeURIComponent(s);
 if(/^(karing|clash|v2rayng|hiddify|sing-box|happ|streisand):\/\//i.test(s)){
  const u=new URL(s);
  s=(u.searchParams.get('url')?.replace(/ /g,'+'))||s.replace(/^[\w-]+:\/\/(?:install-config|install-sub|import|add)\//i,'');
  if(/^https?%3A/i.test(s))s=decodeURIComponent(s)
 }
 if(!/[\r\n]/.test(s))s=s.split('#',1)[0].trim();
 if(!/^https?:\/\/\S+$/i.test(s))return null;
 let u;try{u=new URL(s)}catch{throw Error('Проверьте адрес подписки')}
 if(u.username||u.password)throw Error('Используйте ссылку без логина и пароля в адресе');
 u.hash='';return u.href
}
async function download(n,s,parse){
 const url=unwrap(s.url);if(!url)throw Error('Нужна ссылка HTTP или HTTPS');
 const errors=[];
 for(const [client,ua] of [[n.fetch,'sing-box/1.14.11'],[n.altFetch||n.fetch,'v2rayNG/1.10.0'],[n.fetch,'Clash.Meta/1.19.0']]){
  try{
   const response=await client(url,{headers:{'User-Agent':ua,Accept:'*/*'},signal:AbortSignal.timeout(15000),redirect:'follow'});
   if(!response.ok){await response.body?.cancel().catch(()=>{});errors.push('HTTP '+response.status);if([401,404,410,429].includes(response.status))break;continue}
   const reader=response.body.getReader(),parts=[];let total=0;
   try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>8388608)break;parts.push(Buffer.from(value))}}finally{await reader.cancel().catch(()=>{})}
   if(total>8388608)throw Error('limit');
   const body=Buffer.concat(parts).toString('utf8').trim();
   if(/^</.test(body)){errors.push('Сайт вернул HTML. Нужна прямая ссылка подписки');continue}
   let r;try{r=parse(body)}catch{}
   if(!r?.nodes.length){errors.push(r?.note||(body?'В ответе нет поддерживаемых серверов':'Сервер вернул пустой ответ'));continue}
   return r
  }catch(e){const code=e.cause?.code||e.code;errors.push(e.message==='limit'?'Ответ больше 8 МБ':e.name==='TimeoutError'?'Истекло время ожидания':typeof code==='string'&&/^[A-Z0-9_]+$/.test(code)?code:'Не удалось скачать подписку');if(!n.altFetch||client===n.altFetch)break}
 }
 throw Error([...new Set(errors)].join(' · '))
}
module.exports={unwrap,download}
