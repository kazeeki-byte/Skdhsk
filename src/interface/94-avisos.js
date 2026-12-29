// 0.16.0.0: central de avisos. O sino da janela mostra só o que interessa das notificações do CRM: contrato assinado pelo cliente e pagamento de fatura.
// Lê a mesma lista da página "Visualizar todas as notificações" (POST staff/notifications, 15 por página, 0,5 s; visto no CRM real em 29/12/2026). Ler não marca
// nada como lido. "Visto" é a bolinha do próprio CRM (isread_inline): o que se marca aqui fica lido lá, e o que se marca lá some daqui. Nada além dos avisos
// mostrados é marcado; tarefa, comentário e fatura visualizada ficam como estão no CRM.
// No navegador ficam só números e horas (sphubs-avisos-v1). Nome, valor e assunto vêm das listagens do CRM e ficam na memória da aba.
// <pure:avisos>
const AV_DAYS=7;
// Um aviso do CRM → {id,k,ref,at,seen}, ou null quando o assunto não interessa. k: 'pag' = pagamento, 'ass' = assinatura.
function avOf(x){
 const m=/(?:^|\/)(payments\/payment|contracts\/contract)\/(\d+)\/?$/.exec(String(x?.link||'')),d=/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}:\d{2})/.exec(String(x?.full_date||''));
 if(!m||!d||m[1]==='contracts/contract'&&!/assinad[oa]\b/i.test(String(x.description||'')))return null;
 return {id:String(x.id),k:m[1]==='contracts/contract'?'ass':'pag',ref:m[2],at:d[3]+'-'+d[2]+'-'+d[1]+' '+d[4],seen:String(x.isread_inline)==='1'};
}
// Junta o que já se sabia com o que acabou de ser lido. Visto não volta a ser não visto. Sai o que passou de 7 dias.
function avMerge(old,got,since){
 const map=new Map(old.map(x=>[x.id,x]));for(const x of got)map.set(x.id,{...x,seen:x.seen||!!map.get(x.id)?.seen});
 return [...map.values()].filter(x=>x.at.slice(0,10)>=since).sort((a,b)=>b.at.localeCompare(a.at)||+b.id-+a.id);
}
// Linhas da tela: um contrato é uma linha só (o CRM às vezes repete o aviso); pagamentos do mesmo cliente no mesmo dia também (parcelas).
function avGroups(list,names){
 const map=new Map();
 for(const x of list){
  const who=names.get(x.k+x.ref),k=x.k==='pag'&&who?.client?'pag|'+who.client+'|'+x.at.slice(0,10)+'|'+x.seen:x.k+x.ref+'|'+x.seen,g=map.get(k);
  if(!g){map.set(k,{key:k,k:x.k,ref:x.ref,at:x.at,seen:x.seen,ids:[x.id],refs:[x.ref],who,total:who?.value||0});continue;}
  g.ids.push(x.id);if(!g.refs.includes(x.ref)){g.refs.push(x.ref);g.total=Math.round((g.total+(who?.value||0))*100)/100;}
 }
 return [...map.values()];
}
const avCount=list=>new Set(list.filter(x=>!x.seen).map(x=>x.k+x.ref)).size;
// </pure:avisos>
const AV_KEY='sphubs-avisos-v1',AV_SENT='sphubs-avisos-enviar-v1',AV_EVERY=12e4,AV_FULL=18e5,AV_PAGES=40;
const av={busy:false,err:'',next:Date.now()+6000,more:false,tries:new Map(),sent:new Set(),asked:new Set(),looking:false,sending:false};
const avNames=new Map(); // 'pag3765' → {client,name,value,doc}
let avRaw=null,avValue=null;
// Registro estragado vale como primeira vez: lê os 7 dias de novo, nunca esconde.
function avData(){
 const raw=localStorage.getItem(AV_KEY);if(avValue&&raw===avRaw)return avValue;let v=null;
 try{v=JSON.parse(raw||'null');}catch{}
 const ok=v&&Array.isArray(v.list)&&v.list.every(x=>/^\d+$/.test(x?.id)&&/^\d+$/.test(x.ref)&&['pag','ass'].includes(x.k)&&/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(x.at));
 avRaw=raw;return avValue=ok?{at:+v.at||0,full:+v.full||0,top:+v.top||0,list:v.list}:{at:0,full:0,top:0,list:[]};
}
function avSave(v){try{localStorage.setItem(AV_KEY,JSON.stringify(v));}catch(e){avRaw=localStorage.getItem(AV_KEY);avValue=v;fault('avisos','lista','salvar','operacional',e,{recoverable:true});}}
// Vistos aqui que o CRM ainda não confirmou.
function avSent(){try{const v=JSON.parse(localStorage.getItem(AV_SENT)||'[]');return Array.isArray(v)?v.filter(x=>/^\d+$/.test(x)):[];}catch{return [];}}
function avSentPut(ids){try{localStorage.setItem(AV_SENT,JSON.stringify([...new Set(ids)]));}catch(e){fault('avisos','visto','salvar','operacional',e,{recoverable:true});}}
async function avPage(page){
 const c=window.csrfData;if(!c?.token_name||!c.hash)throw Error('Token do CRM não encontrado. Recarregue a página.');
 const j=await readFinancialJSON('/admin/staff/notifications',{method:'POST',body:new URLSearchParams({page:String(page),[c.token_name]:c.hash})},'auto');
 if(!Array.isArray(j)||j.some(x=>!/^\d+$/.test(String(x?.id))||!('link' in x)||!('isread_inline' in x)||!('full_date' in x)))throw Error('O CRM mudou a lista de notificações.');
 return j;
}
// Lê do mais novo para trás. Conferência comum: até o último aviso já conhecido. De meia em meia hora (ou no Atualizar): até o mais antigo ainda não visto, para
// saber o que foi marcado direto no CRM. Primeira vez: os 7 dias, umas 20 páginas, com respiro entre elas para não segurar as outras leituras.
async function avRead(force){
 const v=avData(),since=followDate(-AV_DAYS),full=force||Date.now()-v.full>AV_FULL,ids=[...avSent(),...(full?v.list.filter(x=>!x.seen).map(x=>x.id):[])],stop=v.at?Math.min(v.top,...ids.map(Number)):0,got=[],seen=new Set(),sent=[...av.sent];let top=v.top;
 for(let page=0;page<AV_PAGES;page++){
  const rows=await avPage(page);
  for(const x of rows){top=Math.max(top,+x.id);if(String(x.isread_inline)==='1')seen.add(String(x.id));const a=avOf(x);if(a)got.push(a);}
  if(!rows.length||rows.some(x=>+x.id<=stop))break;
  const d=/^(\d{2})\/(\d{2})\/(\d{4})/.exec(rows.at(-1).full_date);if(d&&d[3]+'-'+d[2]+'-'+d[1]<since)break;
  if(page>1)await wait(500);
 }
 // Lê de novo antes de gravar: a pessoa pode ter marcado algum como visto enquanto a leitura andava.
 const now=avData();avSave({at:Date.now(),full:full?Date.now():now.full,top,list:avMerge(now.list,got,since)});
 const left=avSent().filter(k=>!seen.has(k)&&now.list.some(x=>x.id===k&&x.at.slice(0,10)>=since)&&(av.tries.get(k)||0)<3);avSentPut(left);for(const k of sent)av.sent.delete(k);
}
// Avisa o CRM dos vistos, um por um, pelo mesmo pedido da bolinha de lá. Quem confirma é a leitura seguinte; sem confirmação, tenta até 3 vezes.
async function avSend(){
 if(av.sending)return;av.sending=true;
 try{
  await navigator.locks.request('sphubs-avisos-envio',{ifAvailable:true},async lock=>{
   if(!lock)return;
   for(let k;(k=avSent().find(x=>!av.sent.has(x)&&(av.tries.get(x)||0)<3));){
    if(traffic.paused('auto'))return;av.sent.add(k);av.tries.set(k,(av.tries.get(k)||0)+1);
    await traffic.read(()=>performRead('/admin/misc/set_notification_read_inline/'+k,{},'auto','text'),'auto');avBell([k]);
   }
  });
 }catch(e){fault('avisos','visto','enviar','operacional',e,{recoverable:true});}
 finally{av.sending=false;}
}
// O menu do sino do CRM, nesta aba, acompanha.
function avBell(ids){for(const k of ids)for(const e of document.querySelectorAll('.notification-wrapper[data-notification-id="'+k+'"]')){e.querySelector('.notification-handler')?.classList.remove('unread-notification');e.querySelector('.not-mark-as-read-inline')?.remove();}}
function avSee(ids,tell=true){
 const v=avData(),set=new Set(ids),hit=v.list.filter(x=>set.has(x.id)&&!x.seen).map(x=>x.id);if(!hit.length)return;
 avSave({...v,list:v.list.map(x=>set.has(x.id)?{...x,seen:true}:x)});
 if(tell){avSentPut([...avSent(),...hit]);avSend();}
 ifDrawNow();
}
async function avRun(force=false){
 if(av.busy)return;av.busy=true;ifDraw();
 try{
  await navigator.locks.request('sphubs-avisos',force?{}:{ifAvailable:true},async lock=>{
   if(!lock||!force&&Date.now()-avData().at<AV_EVERY)return;
   await avRead(force);av.err='';
  });
  av.next=Date.now()+5000;if(avSent().length)avSend();
 }catch(e){av.err=e.message;av.next=Date.now()+3e5;fault('avisos','lista','ler','operacional',e,{recoverable:true});}
 finally{av.busy=false;ifDraw();}
}
// Quem pagou e quem assinou: o aviso do CRM não diz. Vem das 100 linhas mais novas de Pagamentos e de Contratos; o que não estiver lá aparece sem o nome.
async function avLook(){
 if(av.looking)return;const need=k=>avData().list.filter(x=>x.k===k&&!avNames.has(k+x.ref)&&!av.asked.has(k+x.ref));
 for(const p of monState.pays||[])avNames.set('pag'+p.id,{client:p.client,name:p.name,value:p.amount,doc:''});
 if(!need('pag').length&&!need('ass').length)return;av.looking=true;
 try{
  for(const [k,path,n] of [['pag','payments/table',7],['ass','contracts/table',9]]){
   const miss=need(k);if(!miss.length)continue;
   for(const {html,cells} of (await payTablePage(path,n,0,'auto',100)).rows){
    const ref=k==='pag'?(html.match(/\/payments\/payment\/(\d+)/)||[])[1]:id(cells[0]),client=payClientOf(html);if(!ref||!client)continue;
    const t=document.createElement('template');t.innerHTML=html;const doc=k==='ass'?norm([...t.content.querySelectorAll('a[href]')].find(a=>/\/admin\/contracts\/contract\/\d+$/.test(a.getAttribute('href')))?.textContent):'';
    avNames.set(k+ref,{client,name:monName(html)||'Cliente '+client,value:payNum(cells.find(c=>/R\$/.test(c))||'')||0,doc});
   }
   for(const x of miss)av.asked.add(k+x.ref);
  }
 }catch(e){av.lookAt=Date.now()+6e4;fault('avisos','nomes','ler','operacional',e,{recoverable:true});}
 finally{av.looking=false;ifDraw();}
}
// Uma aba confere por todas: a hora da última fica no registro. Aba escondida só entra quando nenhuma à vista conferiu.
function avTick(){
 if(!ifOn()||!ifUI||av.busy||Date.now()<av.next||traffic.paused('auto')||scanning||busy||jnRun.running||ifV.feeding&&Date.now()<av.next+12e4)return;
 if(Date.now()-avData().at>=AV_EVERY+(document.hidden?18e4:0))avRun();
}
setInterval(avTick,5000);
window.addEventListener('storage',e=>{const k=storageKey(e);if(k===null||k===AV_KEY)ifDraw();});
// Bolinha ou "Marcar todas como lidas" clicadas no próprio CRM: somem daqui na hora.
if(typeof window.jQuery==='function')window.jQuery(document).on('ajaxSuccess.sphubsAvisos',(_e,_x,opts)=>{
 try{const m=/\/admin\/misc\/(?:set_notification_read_inline\/(\d+)|(mark_all_notifications_as_read_inline))\/?$/.exec(new URL(opts.url,location.href).pathname);if(m)avSee(m[2]?avData().list.map(x=>x.id):[m[1]],false);}catch{}
});
// ---------- Tela ----------
function avSays(){const at=avData().at;return av.busy?'Conferindo as notificações do CRM…':av.err?'Não conferido. '+av.err:at?'Conferido às '+new Date(at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):'A primeira conferência começa em alguns segundos.';}
function avBadge(){
 const n=avCount(avData().list),b=ifUI.bellN,t=n>99?'99+':String(n);b.hidden=!n;ifText(b,t);
 const label=n?ifS(n,'aviso sem ver','avisos sem ver'):'Avisos';if(ifUI.bell.title!==label){ifUI.bell.title=label;ifUI.bell.setAttribute('aria-label',label);}
}
function avOpen(){if(ifV.min)ifFold();ifTab('avisos');}
function avCrm(g){avSee(g.ids);if(!window.open('/admin/'+(g.k==='ass'?'contracts/contract/':'payments/payment/')+g.ref,'_blank'))throw Error('O Chrome bloqueou a nova aba. Permita pop-ups do CRM e tente de novo.');}
async function avCard(g){
 ifSay('Procurando o card de '+g.who.name+'…');const c=monCard({day:'9999'},(await monFind(g.who.client,g.who.name)).cards);
 if(!c)throw Error('Não achei o card deste cliente no Kanban. Toque no nome para ver '+(g.k==='ass'?'o contrato.':'o pagamento.'));avSee(g.ids);await ifOpenCard(c.id,c.p);
}
function avRow(m,g){
 const day=g.at.slice(0,10),n=ifGap(followDate(0),day),r=el('div',undefined,m,'cad'),t=el('div',undefined,r,'row0'),what=g.k==='ass'?'Assinou o contrato':g.refs.length>1?'Pagou '+g.refs.length+' faturas':'Pagou',b=ifB(t,'',()=>avCrm(g),'nm','v'+g.ids[0]);
 b.title=g.k==='ass'?'Ver o contrato no CRM':'Ver o pagamento no CRM';
 el('strong',g.who?.name||(g.k==='ass'?'Contrato nº '+g.ref:'Pagamento nº '+g.ref),b);el('small',what+(g.k==='ass'?g.who?.doc?': '+g.who.doc:'':g.total?', '+payMoney(g.total):''),b);
 el('span',(n===0?'Hoje':n===1?'Ontem':dm(day))+', '+g.at.slice(11),t,'when');
 if(g.seen&&!g.who)return;const w=el('div',undefined,r,'two');
 if(g.who)ifB(w,'Abrir card',()=>avCard(g),'sec','vc'+g.ids[0]);else ifB(w,'Ver no CRM',()=>avCrm(g),'sec','vc'+g.ids[0]);
 if(!g.seen)ifB(w,'Visto',()=>{if(!uiTwice)avSee(g.ids);},'sec','vv'+g.ids[0]);
}
function ifAvisos(m){
 const v=avData(),news=v.list.filter(x=>!x.seen),old=avGroups(v.list.filter(x=>x.seen),avNames),n=avCount(v.list);if(!(av.lookAt>Date.now()))avLook();
 if(!v.at){el('p',av.err?'Não consegui ler as notificações do CRM. Toque em Atualizar para tentar de novo.':'Lendo as notificações dos últimos 7 dias…',m);return;}
 const h=el('div',undefined,m,'hd line');el('strong',n?n+' sem ver':'Nenhum aviso novo',h);
 if(n)ifB(h,'Marcar todas como vistas',()=>{if(!uiTwice)avSee(news.map(x=>x.id));},'sec','all');
 for(const g of avGroups(news,avNames))avRow(m,g);
 if(!old.length)return;el('h2','Já vistos, últimos 7 dias',m);for(const g of old.slice(0,av.more?old.length:5))avRow(m,g);
 if(old.length>5)ifB(ifWrap(m),av.more?'Mostrar menos':'Ver todos os '+old.length,()=>{av.more=!av.more;ifDrawNow();});
}
