// ==UserScript==
// @name         SPHubs - Contatos no Z-PRO
// @namespace    caio-sp-segmed
// @version      0.1.1
// @description  Ao lado da conversa do Z-PRO, mostra a empresa do contato no CRM e põe a empresa no nome do contato com um clique
// @match        https://app.sphubs.com.br/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        unsafeWindow
// @connect      app.crmsphubs.com.br
// @noframes
// @updateURL    https://raw.githubusercontent.com/kazeeki-byte/Skdhsk/main/sphubs-zpro.user.js
// @downloadURL  https://raw.githubusercontent.com/kazeeki-byte/Skdhsk/main/sphubs-zpro.user.js
// ==/UserScript==
// Separado do Gerenciador de propósito: roda no Z-PRO, e se der problema é só desligar este.
// Única gravação: o nome do contato no Z-PRO, depois do clique. No CRM ele só lê, direto do Tampermonkey, sem abrir nenhuma página do CRM.
// Nunca envia mensagem, não abre conversa e não marca nada como lido. Só olha a conversa que a pessoa já abriu.
(()=>{
'use strict';
const API='https://api1.sphubs.com.br',CRM='https://app.crmsphubs.com.br/admin/';
// <pure>
// Telefone brasileiro: DDD e os 8 últimos dígitos. O nono dígito e o 55 variam de um cadastro para outro.
function phoneKey(raw){
 let d=String(raw??'').replace(/\D/g,'');
 if((d.length===12||d.length===13)&&d.startsWith('55'))d=d.slice(2);
 if(d.length===10||d.length===11)return {ddd:d.slice(0,2),n:d.slice(-8)};
 if(d.length===8||d.length===9)return {ddd:'',n:d.slice(-8)};
 return null;
}
function samePhone(a,b){const x=phoneKey(a),y=phoneKey(b);return !!x&&!!y&&x.n===y.n&&(!x.ddd||!y.ddd||x.ddd===y.ddd);}
// O CRM procura o texto como foi digitado: "8888" acha "9999-8888", mas não acha "9 9998-888", que é como ele guarda número de 10 dígitos.
function phoneSearches(raw){const k=phoneKey(raw);return k?[k.n.slice(-4),k.n.slice(-4,-3)+'-'+k.n.slice(-3)]:[];}
const tidy=s=>String(s??'').replace(/\s+/g,' ').trim();
const plain=s=>tidy(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
// Nome da empresa para usar no contato: sem CNPJ ou CPF grudado e sem LTDA, ME e parecidos no fim.
function companyName(raw){
 let s=tidy(raw).replace(/^\d{2}\.?\d{3}\.?\d{3}(\/?\d{4}-?\d{2})?\s*[-–]?\s+/,'').replace(/\s+\d{11}$/,''),before;
 do{before=s;s=s.replace(/[\s,.-]+(ltda|me|epp|eireli|s\/?a|mei)\.?$/i,'');}while(s!==before);
 return tidy(s)||tidy(raw);
}
// "Joana | Hotel" -> pessoa "Joana". Se o nome salvo é o da própria empresa, a pessoa vem do CRM.
function personName(zproName,company,crmName){
 const own=tidy(String(zproName??'').split('|')[0]);
 return own&&/[a-zà-ú]/i.test(own)&&plain(own)!==plain(company)&&plain(own)!==plain(companyName(company))?own:tidy(crmName);
}
const joinName=(person,company)=>[tidy(person).replace(/\|/g,' '),tidy(company).replace(/\|/g,' ')].map(tidy).filter(Boolean).join(' | ');
const hasCompany=(name,company)=>!!plain(companyName(company))&&plain(name).includes(plain(companyName(company)));
// </pure>

// ---- Z-PRO: usa a sessão de quem está logado, do mesmo jeito que a própria página.
async function zpro(path,body){
 let token='';try{token=JSON.parse(localStorage.getItem('token')||'""');}catch{}
 if(!token)throw Error('Entre no Z-PRO e recarregue a página.');
 let r;
 try{r=await fetch(API+path,{method:body?'POST':'GET',cache:'no-store',signal:AbortSignal.timeout(20000),body:body&&JSON.stringify(body),
  headers:{Authorization:'Bearer '+token,'X-Requested-With':'XMLHttpRequest',...(body?{'Content-Type':'application/json'}:{})}});}
 catch{throw Error('O Z-PRO não respondeu. Tente de novo.');}
 if(r.status===401||r.status===403)throw Error('O Z-PRO recusou o acesso. Recarregue a página e tente de novo.');
 if(!r.ok)throw Error('O Z-PRO devolveu um erro ('+r.status+').');
 return r.json().catch(()=>null);
}
// O Z-PRO não avisa a própria tela quando o nome muda. Aqui o nome já conferido entra na lista e no topo da conversa, pela função que a página usa.
// Só mexe no que está na tela. Se o site mudar por dentro, devolve false e o painel pede o F5.
function showName(contactId,name){
 try{
  let need;unsafeWindow.webpackChunk_N_E.push([[Symbol()],{},r=>{need=r;}]);
  const id=Object.keys(need.m).find(i=>{const t=String(need.m[i]);return t.includes('updateTicket:')&&t.includes('signalTicketListRefresh:');});
  const store=Object.values(need(id)).find(x=>typeof x?.getState?.()?.updateTicket==='function'),mine=t=>t?.contactId===contactId;
  const s=store.getState(),tickets=new Map([...s.tickets,s.currentTicket].filter(mine).map(t=>[t.id,t]));
  for(const t of tickets.values())s.updateTicket({id:t.id,name,contact:{...t.contact,name}});
  const now=store.getState();return tickets.size>0&&[...now.tickets,now.currentTicket].filter(mine).every(t=>t.contact.name===name);
 }catch{return false;}
}
// ---- CRM: um pedido por vez, porque ele atende em fila.
let line=Promise.resolve();
const crm=(path,form)=>{const run=line.then(()=>crmSend(path,form));line=run.catch(()=>{});return run;};
function crmSend(path,form){
 return new Promise((ok,no)=>GM_xmlhttpRequest({
  method:form?'POST':'GET',url:CRM+path,data:form&&String(form),timeout:25000,
  headers:{'X-Requested-With':'XMLHttpRequest',...(form?{'Content-Type':'application/x-www-form-urlencoded; charset=UTF-8'}:{})},
  onload:r=>{
   if([401,403,419].includes(r.status)||/\/authentication/.test(r.finalUrl||''))return no(Object.assign(Error('Entre no CRM neste navegador e tente de novo.'),{login:true}));
   if(r.status<200||r.status>299)return no(Error('O CRM devolveu um erro ('+r.status+').'));
   ok(r.responseText);
  },
  onerror:()=>no(Error('Não consegui falar com o CRM.')),ontimeout:()=>no(Error('O CRM demorou para responder. Tente de novo.')),
 }));
}
const asJSON=t=>{try{return JSON.parse(t);}catch{throw Error('Entre no CRM neste navegador e tente de novo.');}};
const html=t=>new DOMParser().parseFromString(t,'text/html').body;
// As listas do CRM pedem o código de segurança da sessão. Esta é a consulta mais leve que o devolve.
let csrf=null;
async function crmTable(path,search,columns){
 const send=async()=>{
  if(!csrf){const c=asJSON(await crm('crm_kanban360/kanban/cards-status')).csrf;if(!c?.hash)throw Error('Entre no CRM neste navegador e tente de novo.');csrf=c;}
  const f=new URLSearchParams({draw:1,start:0,length:200,'search[value]':search,'search[regex]':'false','order[0][column]':0,'order[0][dir]':'asc'});
  for(let i=0;i<columns;i++){f.set(`columns[${i}][data]`,i);f.set(`columns[${i}][searchable]`,'true');f.set(`columns[${i}][orderable]`,'true');f.set(`columns[${i}][search][value]`,'');}
  f.set(csrf.token_name||csrf.name,csrf.hash);
  return asJSON(await crm(path,f)).aaData;
 };
 let rows;
 try{rows=await send();}catch(e){if(!e.login||!csrf)throw e;csrf=null;rows=await send();}
 if(!Array.isArray(rows))throw Error('O CRM respondeu num formato diferente do esperado.');
 return rows;
}
// Contatos de empresas com este telefone.
async function contactsByPhone(number){
 for(const q of phoneSearches(number)){
  const found=(await crmTable('clients/all_contacts',q,12)).map(r=>{
   const a=html(r[0]),ids=/contact\((\d+),\s*(\d+)\)/.exec(a.innerHTML)||[];
   return {client:ids[1],contact:ids[2],name:tidy(a.textContent+' '+html(r[1]).textContent),email:tidy(html(r[2]).textContent),company:tidy(html(r[3]).textContent),phone:tidy(html(r[4]).textContent),active:/checked/.test(r[7])};
  }).filter(c=>c.client&&samePhone(c.phone,number));
  if(found.length)return found;
 }
 return [];
}
async function searchCompanies(text){
 return (await crmTable('clients/table',text,15)).map(r=>{const a=html(r[2]).querySelector('a[href*="clients/client/"]');return {client:/client\/(\d+)/.exec(a?.getAttribute('href')||'')?.[1],company:tidy(a?.textContent)};}).filter(c=>c.client&&c.company);
}
// Cards com este telefone, abertos ou não. Serve para o lead que ainda não virou cliente.
async function cardsByPhone(number){
 const k=phoneKey(number);if(!k)return [];
 return [...html(await crm('crm_kanban360/opportunities?per_page=75&q='+k.n)).querySelectorAll('table tbody tr')].map(tr=>{
  const a=tr.querySelector('a[href*="opportunities/detail/"]'),t=i=>tidy(tr.children[i]?.textContent);
  return {id:/detail\/(\d+)/.exec(a?.getAttribute('href')||'')?.[1],title:t(0),funnel:t(1),stage:t(2),status:t(3),owner:t(4)};
 }).filter(c=>c.id);
}

// ---- Qual conversa está aberta: o clique na lista, o endereço da página ou as mensagens que a própria página acabou de pedir.
let openTicket=0,openAt=0;
function sawTicket(idText,at){const n=Number(idText);if(!n||at<openAt)return;openAt=at;if(n!==openTicket){openTicket=n;if(on())load();}}
new PerformanceObserver(l=>{for(const e of l.getEntries()){const m=e.name.startsWith(API+'/messages/')&&/^\/messages\/(\d+)$/.exec(new URL(e.name).pathname);if(m)sawTicket(m[1],e.startTime);}}).observe({type:'resource',buffered:true});
document.addEventListener('click',e=>{const m=/#(\d{4,8})\b/.exec(e.target.closest?.('[role="button"]')?.innerText||'');if(m)sawTicket(m[1],performance.now());},true);

// ---- Painel
const host=document.createElement('div');host.id='sphubs-zpro-contatos';
const root=host.attachShadow({mode:'closed'});
const style=document.createElement('style');style.textContent=`
*{box-sizing:border-box}:host{all:initial}
.p{position:fixed;top:0;right:0;bottom:0;width:360px;background:#fff;color:#14211f;font:15px/1.45 Inter,system-ui,sans-serif;display:flex;flex-direction:column;z-index:2147483000;box-shadow:-4px 0 18px rgba(0,0,0,.35)}
.p.away{top:auto;left:auto;bottom:96px;right:12px;width:auto;border-radius:12px;overflow:hidden}
header{background:#14211f;color:#fff;padding-left:18px;display:flex;align-items:center;flex:none}header strong{flex:1}
main{padding:16px 18px 24px;overflow:auto;display:flex;flex-direction:column;gap:14px}
button,a.b{font:inherit;font-weight:700;border:0;border-radius:12px;min-height:46px;padding:0 14px;cursor:pointer;background:#e3efed;color:#0b4a42;text-align:center;text-decoration:none;display:grid;place-items:center}
header button{background:none;color:#fff}.go{background:#0b5d52;color:#fff;min-height:50px}button:disabled{background:#dfe5e4;color:#55615f;cursor:default}
button.pick{display:block;text-align:left;padding:10px 14px;background:#fff;border:1.5px solid #9aa8a5;color:#14211f;width:100%}
:focus-visible{outline:3px solid #f2a516;outline-offset:2px}
.box{border-radius:14px;padding:14px 16px;background:#eef2f1}.box.ok{background:#e3efed}.box.warn{background:#fdf0d3}.box strong{display:block;font-size:18px;line-height:1.3}
table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{text-align:left;vertical-align:top;padding:8px 8px 8px 0;border-bottom:1px solid #e6ebea;overflow-wrap:anywhere}th{font-weight:400;color:#55615f}td{font-weight:600}th:first-child{width:78px}
label{display:block;font-weight:600}input{font:inherit;width:100%;min-height:46px;margin-top:4px;padding:0 12px;border:1.5px solid #9aa8a5;border-radius:12px;background:#fff;color:#14211f}
small{font-size:14px;color:#55615f}h2{font-size:16px;margin:6px 0 0}p{margin:0}`;
const box=document.createElement('section');box.className='p';box.setAttribute('aria-label','Contato no CRM');root.append(style,box);
function el(tag,props={},...kids){const e=document.createElement(tag);for(const[k,v]of Object.entries(props))if(k in e&&typeof v!=='string'||k==='className'||k==='textContent'||k==='value')e[k]=v;else e.setAttribute(k,v);e.append(...kids.flat().filter(x=>x!=null&&x!==false));return e;}
const btn=(text,onclick,className='')=>el('button',{type:'button',textContent:text,onclick,className});
const note=(kind,title,text)=>el('div',{className:'box '+kind,role:'status'},el('strong',{},title),text);

let S={view:'empty'},seq=0,folded=GM_getValue('recolhido',false);
const on=()=>location.pathname.startsWith('/atendimento')&&!folded;
function set(next){S={...S,...next};draw();}
// Lê o contato da conversa aberta e procura o telefone no CRM.
async function load(){
 const run=++seq,ticket=openTicket;
 if(!ticket)return set({view:'empty'});
 S={view:'loading'};draw();
 try{
  const t=await zpro('/tickets/'+ticket);if(run!==seq)return;
  if(t?.isGroup)return set({view:'group'});
  if(!t?.contactId)throw Error('O Z-PRO não informou o contato desta conversa.');
  const c=await zpro('/contacts/'+t.contactId);if(run!==seq)return;
  if(!c?.id||!phoneKey(c.number))return set({view:'nophone',contact:c});
  S={view:'loading',contact:c};draw();
  const found=await contactsByPhone(c.number);if(run!==seq)return;
  const clients=[...new Map(found.map(f=>[f.client,f])).values()],saved=GM_getValue('empresa-'+c.id,null);
  const known=saved&&clients.find(f=>f.client===saved.client)||(clients.length===1?clients[0]:!clients.length&&saved);
  set({view:'ready',found,clients,cards:null,cardsError:''});
  if(known)choose(known,false);
  const cards=await cardsByPhone(c.number).catch(e=>e);if(run!==seq)return;
  set(cards instanceof Error?{cardsError:cards.message}:{cards});
 }catch(e){if(run===seq)set({view:'error',error:e.message});}
}
function choose(c,remember=true){
 const crmName=S.found.find(f=>f.client===c.client)?.name||'';
 if(remember)GM_setValue('empresa-'+S.contact.id,{client:c.client,company:c.company});
 set({company:c,person:personName(S.contact.name,c.company,crmName),label:companyName(c.company),result:null,options:null,changing:false,copied:false});
}
// Grava o nome e só diz que gravou depois de reler. Se alguém mudou o contato nesse meio tempo, não grava.
async function rename(name,undoing){
 const run=seq,was=S.contact;set({saving:true,result:null});
 try{
  const now=await zpro('/contacts/'+was.id);
  if(now?.name!==was.name||now?.number!==was.number)throw Error('O contato mudou enquanto você via. Nada foi gravado. Abra a conversa de novo.');
  let failed='';await zpro('/contactsUpdateName/'+was.id,{name}).catch(e=>{failed=e.message;});
  const after=await zpro('/contacts/'+was.id).catch(()=>null);
  if(!after)throw Error('Não deu para confirmar se gravou. Confira o nome no Z-PRO.');
  if(after.name!==name)throw Error(failed||'O Z-PRO não gravou o nome novo. Ele continua como estava.');
  const shown=showName(was.id,name);if(run!==seq)return;
  set({saving:false,contact:after,result:{ok:true,shown,undone:undoing,before:undoing?null:was.name}});
 }catch(e){if(run===seq)set({saving:false,result:{ok:false,text:e.message}});}
}
async function findCompany(text){
 const run=seq;set({searching:true,options:null,searchError:'',searchText:text});
 try{const options=await searchCompanies(text);if(run===seq)set({searching:false,options});}
 catch(e){if(run===seq)set({searching:false,searchError:e.message});}
}
function searchForm(){
 const input=el('input',{type:'search',value:S.searchText||'',placeholder:'Nome da empresa',oninput:()=>{S.searchText=input.value;}});
 return el('form',{onsubmit:e=>{e.preventDefault();const t=tidy(input.value);if(t.length>2)findCompany(t);}},el('label',{},'Procurar a empresa no CRM',input),
  el('button',{type:'submit',disabled:!!S.searching,style:'width:100%;margin-top:8px'},S.searching?'Procurando…':'Procurar'),
  S.searchError&&el('p',{role:'alert'},S.searchError),
  S.options&&el('div',{style:'display:grid;gap:8px;margin-top:8px'},S.options.length?S.options.slice(0,8).map(c=>el('button',{type:'button',className:'pick',onclick:()=>choose(c)},c.company)):'Nenhuma empresa com esse nome.',
   S.options.length>8&&el('small',{},'Mostrando 8 de '+S.options.length+'. Escreva mais do nome.')));
}
function readyView(){
 const c=S.contact,k=S.company,out=[];
 if(!k){
  out.push(S.changing?note('ok','Escolha a empresa',c.name+', '+c.number):S.clients.length?note('warn','Este telefone está em '+S.clients.length+' empresas','Escolha com qual você está falando.'):note('warn','Este telefone não está em nenhuma empresa do CRM',c.name+', '+c.number));
  out.push(...S.clients.map(x=>el('button',{type:'button',className:'pick',onclick:()=>choose(x)},x.company,el('br'),el('small',{},x.name))));
  if(!S.clients.length||S.changing)out.push(searchForm());
  return [...out,...cardsView()];
 }
 const inCrm=S.found.filter(f=>f.client===k.client),p=inCrm[0],right=hasCompany(c.name,k.company),r=S.result;
 if(r)out.push(r.ok?note('ok',r.undone?'Nome antigo de volta':'Nome atualizado no Z-PRO',c.name+(r.shown?'':'. Aperte F5 para ver o nome novo na lista.')):note('warn','Não gravei',r.text));
 if(r?.ok&&r.before)out.push(btn('Desfazer',()=>rename(r.before,true)));
 if(!r)out.push(right&&inCrm.length?note('ok','Os dois cadastros batem',''):note('warn','Falta acertar o cadastro',[!right&&'O nome no Z-PRO está sem a empresa.',!inCrm.length&&'Este telefone ainda não está nesta empresa no CRM.'].filter(Boolean).join(' ')));
 const line=(h,a,b)=>el('tr',{},el('th',{scope:'row'},h),el('td',{},a||'Não consta'),el('td',{},b||'Não consta'));
 out.push(el('table',{},el('tr',{},el('th'),el('th',{scope:'col'},'No Z-PRO'),el('th',{scope:'col'},'No CRM')),
  line('Nome',c.name,p?.name&&p.name+(p.active?'':' (inativo)')),line('Empresa',right?companyName(k.company):'',k.company),line('E-mail',c.email,p?.email)));
 const person=el('input',{value:S.person}),label=el('input',{value:S.label}),show=el('p'),save=btn('',()=>rename(joinName(S.person,S.label)),'go');
 const fresh=()=>{S.person=person.value;S.label=label.value;const n=joinName(S.person,S.label);show.textContent='Vai ficar: '+n;save.textContent=S.saving?'Gravando…':n===c.name?'O nome já está assim':'Atualizar no Z-PRO';save.disabled=!!S.saving||!tidy(S.person)||!tidy(S.label)||n===c.name;};
 person.oninput=label.oninput=fresh;fresh();
 out.push(el('label',{},'Pessoa',person),el('label',{},'Empresa',label),show,save,el('small',{},'O nome muda para todos que usam o Z-PRO.'));
 if(!inCrm.length)out.push(el('h2',{},'No CRM'),el('p',{},'Inclua a pessoa nos contatos da empresa. O CRM pede o e-mail.'),
  btn(S.copied?'Copiado':'Copiar nome e telefone',async()=>{try{await navigator.clipboard.writeText(tidy(S.person)+'\t'+c.number);set({copied:true});}catch{set({copied:false});}}));
 out.push(el('a',{className:'b',href:CRM+'clients/client/'+k.client+'?group=contacts',target:'_blank',rel:'noopener noreferrer'},'Abrir contatos da empresa no CRM'),
  btn('Trocar a empresa',()=>{GM_setValue('empresa-'+c.id,null);set({company:null,result:null,changing:true});}));
 return [...out,...cardsView()];
}
function cardsView(){
 if(S.cardsError)return [el('h2',{},'Cards com este telefone'),el('p',{},S.cardsError)];
 if(!S.cards)return [el('small',{},'Procurando os cards…')];
 return [el('h2',{},'Cards com este telefone'),...(S.cards.length?S.cards.slice(0,5).map(x=>el('div',{className:'box'},el('strong',{style:'font-size:15px'},x.title),[x.funnel,x.stage,x.status,x.owner].filter(Boolean).join(', '))):[el('p',{},'Nenhum.')])];
}
// Abre espaço ao lado, em vez de cobrir a conversa e o botão de enviar.
function makeRoom(){document.body.style.marginRight=on()&&innerWidth>=1100?'360px':'';}
function draw(){
 const here=location.pathname.startsWith('/atendimento');host.style.display=here?'':'none';
 makeRoom();
 box.classList.toggle('away',folded);
 const head=el('header',{},folded?null:el('strong',{},'Contato no CRM'),btn(folded?'Contato no CRM':'Recolher',()=>{folded=!folded;GM_setValue('recolhido',folded);draw();if(!folded)load();}));
 if(folded)return box.replaceChildren(head);
 const v=S.view,body=v==='ready'?readyView():v==='loading'?[el('p',{role:'status'},(S.contact?.name?S.contact.name+'. ':'')+'Procurando no CRM…')]
  :v==='error'?[note('warn','Não consegui conferir',S.error),btn('Tentar de novo',load,'go'),/Entre no CRM/.test(S.error)&&el('a',{className:'b',href:CRM,target:'_blank',rel:'noopener noreferrer'},'Abrir o CRM')]
  :v==='group'?[el('p',{},'Conversa em grupo. Abra a conversa de uma pessoa para ver o cadastro.')]
  :v==='nophone'?[el('p',{},'Este contato não tem um telefone brasileiro que dê para procurar no CRM.')]
  :[el('p',{},'Abra uma conversa para ver o cadastro no CRM.')];
 // Uma resposta que chega no meio da digitação não pode tirar o cursor do campo.
 const top=box.querySelector('main')?.scrollTop||0,at=[...box.querySelectorAll('input')].indexOf(root.activeElement),caret=root.activeElement?.selectionStart;
 box.replaceChildren(head,el('main',{},body));box.querySelector('main').scrollTop=top;
 const again=at>=0&&box.querySelectorAll('input')[at];if(again){again.focus();again.setSelectionRange(caret,caret);}
}
document.body.append(host);draw();if(on()&&openTicket)load();
// O Z-PRO troca de tela sem recarregar.
let path=location.pathname;setInterval(()=>{if(location.pathname!==path){path=location.pathname;draw();}if(!host.isConnected)document.body.append(host);},1000);
addEventListener('resize',makeRoom);
})();
