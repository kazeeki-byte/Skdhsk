// 0.12.0.0: todo pedido do Gerenciador ao CRM sai daqui. São quatro portas: dados (JSON), página (HTML), situação de um card e gravação.
// Todas passam pela fila única entre abas (traffic), têm limite de tempo e avisam a proteção quando o CRM recusa ou demora. Até a 0.11.1.1 três
// leituras de página não tinham limite: uma resposta que não chegasse segurava as leituras e gravações de todas as abas.
const CRM_CENTER='/admin/crm_kanban360/opportunity_center/',CRM_SAVE_MS=60000;
async function readFinancialJSON(url,opts={},scope='batch'){return traffic.read(()=>performRead(url,opts,scope),scope);}
// Página do CRM como texto. Quem chama monta o HTML, já fora da fila.
async function readPage(url,scope='batch',timeoutMs=25000){return traffic.read(()=>performRead(url,{timeoutMs},scope,'text'),scope);}
async function performRead(url,opts,scope,as='json'){
 const {timeoutMs,...init}=opts,abort=new AbortController(),timer=setTimeout(()=>abort.abort(),timeoutMs||(opts.cache==='no-store'?8000:20000));
 try{
  const response=await fetch(url,{...init,credentials:'same-origin',redirect:'error',signal:abort.signal,headers:as==='json'?{'X-Requested-With':'XMLHttpRequest'}:{}});
  if(response.ok===false)traffic.failure(response.status,response.headers?.get?.('Retry-After')||'',scope,url,opts.method);
  if(response.status===403){
   if(scope==='proof'&&currentExecution)currentExecution.denied=true;
   throw Error('HTTP 403. Acesso recusado nesta consulta. Confira suas permissões no CRM.');
  }
  if([401,419].includes(response.status))throw Error(traffic.reloadText());
  if(response.redirected)throw Error('Sessão expirada. Entre de novo e recarregue a página (F5).');
  if(!response.ok)throw Object.assign(Error('Falha de leitura no CRM. Código '+response.status+'.'),{status:response.status,transient:[429,500,502,503,504].includes(response.status)});
  traffic.answered();
  if(as==='text')return await response.text();
  const data=await response.json();
  if(!data||data.error||data.success===false){traffic.failure(6,'',scope);throw Error('Leitura recusada. Confira sua sessão e recarregue a página.');}
  return data;
 }catch(e){
  if(e.name==='TypeError'&&navigator.onLine!==false&&await crmLoggedOut(url)){traffic.failure(401,'',scope,url,opts.method);throw Error(traffic.reloadText());}
  if(['AbortError','SyntaxError','TypeError'].includes(e.name))traffic.failure(({AbortError:3,SyntaxError:5,TypeError:4})[e.name],'',scope);
  if(e.name==='AbortError')throw Object.assign(Error('O CRM demorou para responder.'),{transient:true});
  if(e.name==='SyntaxError'||e.name==='TypeError')throw Object.assign(Error('Falha de rede ou sessão expirada. Confira a conexão e recarregue a página.'),{transient:e.name==='TypeError'});
  throw e;
 }finally{clearTimeout(timer);}
}
// Sessão encerrada pode vir como desvio para a tela de entrada, e aí o navegador só diz "falha de rede": a fila ficava esperando uma internet que não
// tinha caído. Um pedido que não segue o desvio mostra a diferença. Só leitura, e só depois de uma falha.
async function crmLoggedOut(url){
 try{return (await fetch(url,{credentials:'same-origin',redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(8000)})).type==='opaqueredirect';}catch{return false;}
}
// Situação de um card, com histórico, permissões e listas. A rota bootstrap devolve os mesmos dados da load, sem o HTML da tela: 10 a 29 KB contra
// 70 a 117 KB no mesmo tempo (medido em 24/12/2026, só leitura). Se um dia ela deixar de existir, vale a load.
// need = partes que quem chama precisa (ex.: rnv_panel, do contrato). Na primeira vez que faltar, confere na load se é o card que não tem ou a rota.
let crmCardRoute='bootstrap';const crmLightHas={};
const crmBootOf=j=>j?.data?.bootstrap||j?.bootstrap||(j?.data?.opportunity?j.data:null);
async function crmCardJSON(k,opts={},scope='batch',need=[]){
 const get=route=>readFinancialJSON(CRM_CENTER+route+'/'+k,opts,scope);
 let miss=[];
 if(crmCardRoute==='bootstrap'&&!need.some(n=>crmLightHas[n]===false)){
  let j=null,b=null;try{j=await get('bootstrap');b=crmBootOf(j);}catch(e){if(![400,404,405].includes(e.status))throw e;}
  if(!b?.opportunity)crmCardRoute='load';
  else if(!(miss=need.filter(n=>!(n in b)&&!crmLightHas[n])).length)return {...j,data:{...j.data,bootstrap:b}};
 }
 const j=await get('load'),b=crmBootOf(j)||{};for(const n of miss)crmLightHas[n]=!(n in b);
 return j;
}
async function crmCard(k,p,scope='proof',timeoutMs=25000){
 const b=crmBootOf(await crmCardJSON(k,{cache:'no-store',timeoutMs},scope)),o=b?.opportunity;
 if(!o||id(o.id??o.opportunity_id)!==k||p&&id(o.pipeline_id)!==p||id(b.current_staff_id)!==ME_ID)throw Error('Confirme o usuário, o card e o funil no CRM.');
 return b;
}
// Gravação: o mesmo pedido que o botão do CRM envia. fields = pares de campos ou FormData. onSend roda imediatamente antes de sair. Nunca repete.
// Sem internet nem chega a sair: assim nada fica em dúvida.
async function crmPost(url,fields,onSend=()=>{}){
 const c=window.csrfData;if(!c?.token_name||!c.hash)throw Error('Token do CRM não encontrado. Recarregue a página.');
 return traffic.read(async()=>{
  if(navigator.onLine===false)throw Object.assign(Error('Sem internet. Nada foi enviado.'),{held:true});
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),CRM_SAVE_MS),body=fields instanceof FormData?fields:new URLSearchParams(fields);body.set(c.token_name,c.hash);
  onSend();
  try{
   const r=await fetch(url,{method:'POST',body,credentials:'same-origin',redirect:'error',signal:abort.signal,headers:{'X-Requested-With':'XMLHttpRequest',Accept:'application/json'}});
   if(r.ok)traffic.answered();else traffic.failure(r.status,r.headers.get('Retry-After')||'','proof',url,'POST');
   let j=null;try{j=await r.json();}catch{}
   return {reply:rbReply(r.status,j),status:r.status,json:j};
  }catch{return {reply:'lost',status:0,json:null};}
  finally{clearTimeout(timer);}
 },'proof');
}
