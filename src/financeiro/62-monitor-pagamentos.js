// 0.10.1.0: Monitor de pagamentos no topo do Meu dia. Só leitura: as listagens Pagamentos e Faturas do CRM (as mesmas consultas das páginas),
// a busca de Oportunidades, o GET /load do card e os contratos do cliente. Nada é gravado no CRM.
// No navegador ficam só os números dos pagamentos já vistos (sphubs-monitor-pagamentos-v1); nomes e valores ficam na memória da aba.
// Pagamento novo é reconhecido pelo NÚMERO: a data não tem hora e o número não segue a ordem das datas.
// 0.12.0.0: uma aba confere e passa o resultado às outras (antes, cada aba à vista baixava as duas listagens inteiras a cada 15 min). Linha fora do padrão é
// pulada e avisada; antes, uma só derrubava o monitor inteiro e fazia baixar tudo de novo a cada 5 min.
// <pure:monitor>
const MON_FIRST_DAYS=7,MON_OPEN=['vencido','nao pago','parcialmente pago'];
function monDays(a,b){return Math.round((Date.parse(a+'T12:00:00Z')-Date.parse(b+'T12:00:00Z'))/864e5);}
// Primeira vez neste navegador: só os últimos 7 dias entram como novos; o que é mais antigo já conta como visto.
function monBaseline(pays,today){return pays.filter(x=>monDays(today,x.day)>MON_FIRST_DAYS).map(x=>x.id);}
// Pagamentos ainda não vistos, um grupo por cliente e dia (cartão parcelado lança todas as parcelas de uma vez). Atrasados primeiro.
function monGroups(pays,invoices,done){
 const byInv=new Map(invoices.map(x=>[x.key,x])),map=new Map();
 for(const x of pays){
  if(done.has(x.id))continue;
  const k=x.client+'|'+x.day,g=map.get(k)||{key:k,client:x.client,name:x.name,day:x.day,ids:[],total:0,late:0,sold:''},i=byInv.get(x.inv);
  g.ids.push(x.id);g.total=Math.round((g.total+x.amount)*100)/100;
  if(i){g.late=Math.max(g.late,monDays(x.day,i.due));if(!g.sold||i.date<g.sold)g.sold=i.date;}
  map.set(k,g);
 }
 return [...map.values()].sort((a,b)=>b.late-a.late||b.day.localeCompare(a.day)||a.name.localeCompare(b.name));
}
// Quem ainda não pagou: faturas vencidas e as que vencem até hoje, por cliente, da mais antiga para a mais nova. Fatura paga em parte entra pelo que falta.
function monLate(invoices,today,pays=[]){
 const map=new Map(),paid=new Map();for(const x of pays)if(x.inv)paid.set(x.inv,(paid.get(x.inv)||0)+x.amount);
 for(const x of invoices){
  if(!MON_OPEN.includes(x.status)||x.status!=='vencido'&&x.due>today)continue;
  const g=map.get(x.client)||{client:x.client,name:x.name,n:0,total:0,due:x.due,partial:false};
  const part=x.status==='parcialmente pago',left=part?x.amount-(paid.get(x.key)||0):x.amount;
  g.n++;g.total=Math.round((g.total+(left>0?left:x.amount))*100)/100;if(x.due<g.due)g.due=x.due;if(part)g.partial=true;
  map.set(x.client,g);
 }
 return [...map.values()].sort((a,b)=>a.due.localeCompare(b.due)||a.name.localeCompare(b.name));
}
// O que falta fazer num pagamento. found = {cards,partial}; contract = 'signed' | 'unsigned' | 'none' | 'unknown'.
// Sai sozinho só com certeza: um Ganho marcado no dia do pagamento ou depois, nenhum card aberto e contrato assinado.
function monCard(g,cards){
 const last=a=>a.slice().sort((x,y)=>(y.won||y.created).localeCompare(x.won||x.created))[0];
 return last(cards.filter(c=>c.status==='won'&&c.won>=g.day))||last(cards.filter(c=>c.status==='open'))||last(cards.filter(c=>c.status==='won'))||last(cards)||null;
}
function monVerdict(g,found,contract){
 if(!found.cards.length)return {auto:false,kind:'',text:'Não achei card deste cliente no Kanban. Confira e clique em Visto.'};
 const c=monCard(g,found.cards),open=found.cards.filter(x=>x.status==='open'),unsigned=contract==='unsigned'?' · contrato não assinado':contract==='none'?' · sem contrato na venda':contract==='unknown'?' · confira o contrato':'';
 if(c.status==='won'&&c.won>=g.day){
  if(open.length)return {auto:false,kind:'warn',text:'Card em Ganho, mas há outro card aberto deste cliente (#'+open[0].id+')'+unsigned};
  if(contract==='signed'&&!found.partial)return {auto:true,kind:'ok',text:'Card em Ganho e contrato assinado'};
  return {auto:false,kind:'warn',text:'Card em Ganho'+(unsigned||' · confira se é o card desta venda')};
 }
 if(c.status==='open'){
  if(g.sold&&c.created&&monDays(c.created,g.sold)>7)return {auto:false,kind:'',text:'Pagamento de venda anterior ao card aberto'};
  return {auto:false,kind:'warn',text:'Falta marcar Ganho'+unsigned};
 }
 if(c.status==='won')return {auto:false,kind:'',text:'Venda já estava em Ganho antes deste pagamento'+unsigned};
 return {auto:false,kind:'warn',text:'O card está em Perdido. Confira no CRM.'};
}
// </pure:monitor>
const MON_KEY='sphubs-monitor-pagamentos-v1',MON_AUTO='sphubs-monitor-auto-v1',MON_EVERY=15*60000,MON_RETRY=5*60000,MON_MAX_CARDS=4;
const monState={busy:false,note:'',err:'',at:'',pays:null,inv:null,groups:[],late:[],auto:[],undo:null,next:0,round:0,bad:0,rev:0};
const monFound=new Map(),monVerdicts=new Map();// só na memória da aba
let monDoneMemory=null;
// Lista guardada estragada ou ausente vale como primeira vez: volta a mostrar os últimos 7 dias, nunca esconde.
function monDone(){
 try{const v=JSON.parse(localStorage.getItem(MON_KEY)||'null');if(Array.isArray(v?.done)&&v.done.every(x=>/^\d+$/.test(x)))return new Set(v.done);}catch{}
 return monDoneMemory&&new Set(monDoneMemory);
}
function monSave(set){
 monDoneMemory=[...set];
 try{localStorage.setItem(MON_KEY,JSON.stringify({done:monDoneMemory}));}catch(e){fault('monitor','pagamentos','salvar','operacional',e);}
}
// Relê antes de gravar: outra aba pode ter marcado outros pagamentos.
function monMark(ids,seen=true){const s=monDone()||new Set();for(const k of ids)seen?s.add(k):s.delete(k);monSave(s);}
const monAuto=()=>{try{return localStorage.getItem(MON_AUTO)!=='off';}catch{return true;}};
function monName(html){
 const t=document.createElement('template');t.innerHTML=String(html??'');
 return norm([...t.content.querySelectorAll('a[href]')].find(a=>/clients\/client\/\d+/.test(a.getAttribute('href')))?.textContent);
}
async function monPayments(bad){
 return payEach(await payTable('payments/table',7,'pagamentos','batch'),({html,cells})=>{
  const key=(html.match(/\/payments\/payment\/(\d+)/)||[])[1],inv=(html.match(/\/invoices\/(?:list_invoices|invoice|view)\/(\d+)/)||[])[1]||'';
  const amount=payNum(cells[5]),day=payDates(cells[6])[0];
  if(!key||!day||!Number.isFinite(amount))throw Error('Pagamento sem número, valor ou data. Confira a listagem no CRM.');
  const client=requireClient(html);
  return {id:key,inv,client,name:monName(html)||'Cliente '+client,amount,day};
 },bad);
}
function monCompute(){
 const done=monDone();if(!done||!monState.pays)return;
 monState.groups=monGroups(monState.pays,monState.inv,done);monState.late=monLate(monState.inv,followDate(0),monState.pays);
}
// O que esta aba conferiu serve para as outras. Vai pela memória do navegador; nada além do número do pagamento é salvo.
function monShare(full=false){cpSoon();const {round,at,next,bad,auto,pays,inv}=monState;jnTell('pagamentos',{round,at,next,bad,auto,verdicts:[...monVerdicts],found:[...monFound],...(full?{pays,inv}:{})});}
function monHear(m){
 if(!(m.round>=monState.round)||!m.pays&&m.round!==monState.round)return;
 const {round,at,next,bad,auto}=m;Object.assign(monState,{round,at,next,bad,auto,err:'',...(m.pays?{pays:m.pays,inv:m.inv}:{})});
 for(const [k,v] of m.verdicts)monVerdicts.set(k,v);for(const [k,v] of m.found)monFound.set(k,v);
 monCompute();monRender();
}
window.addEventListener('storage',e=>{const k=storageKey(e);if((k===null||k===MON_KEY)&&monState.pays){monCompute();monRender();}});
const monLock=(opt,fn)=>navigator.locks.request('sphubs-monitor',opt,fn);
// Card do cliente: a busca é pelo nome, mas só vale o card cujo código de cliente no CRM é o mesmo do pagamento.
async function monSearch(name){
 const url='/admin/crm_kanban360/opportunities?q='+encodeURIComponent(name);
 const html=await readPage(url);
 return lossListIds(html).ids;
}
async function monLoad(k){
 const j=await crmCardJSON(k,{},'batch',['rnv_panel']),o=j?.data?.bootstrap?.opportunity;
 if(!o||[o.id,o.opportunity_id].some(v=>v!=null&&String(v)!==k))throw Error('Identificação do card divergente na leitura do CRM.');
 const day=v=>/^\d{4}-\d{2}-\d{2}/.test(v||'')?v.slice(0,10):'',nc=id(j.data.bootstrap.rnv_panel?.new_contract_id),rc=id(o.renewal_contract_id);
 return {id:k,client:id(o.client_id),p:id(o.pipeline_id),status:String(o.status||''),won:day(o.won_at),created:day(o.created_at),owner:id(o.owner_id),rc:rc!=='0'&&rc!==nc?rc:''};
}
async function monFind(client,name,again=false){
 const old=monFound.get(client);
 if(old){
  for(let i=0;i<old.cards.length;i++)old.cards[i]=await monLoad(old.cards[i].id);
  old.cards=old.cards.filter(c=>c.client===client);
  // Só cards fechados: a venda de agora pode estar num card novo. Procura de novo uma vez por hora, ou quando a pessoa pede para conferir.
  if(old.cards.some(c=>c.status==='open')||!again&&Date.now()-old.at<3600000)return old;
 }
 const base=norm(name).replace(/[\s.,-]+(ltda|me|epp|eireli|s\/?a|ss)\.?$/i,''),short=base.split(' ').slice(0,3).join(' ');
 let ids=await monSearch(base);if(!ids.length&&short!==base)ids=await monSearch(short);
 const cards=old?old.cards.slice():[];
 for(const k of ids.slice(0,MON_MAX_CARDS))if(!cards.some(c=>c.id===k)){const c=await monLoad(k);if(c.client===client)cards.push(c);}
 const found={cards,partial:ids.length>MON_MAX_CARDS,at:Date.now()};monFound.set(client,found);return found;
}
async function monContract(client,card){
 if(!card?.created)return 'unknown';
 const list=saleContracts({client,created:card.created,rc:card.rc},await payContracts(client,'batch'));
 return !list.length?'none':list.some(x=>x.signed===false)?'unsigned':list.every(x=>x.signed===true)?'signed':'unknown';
}
const monBlocked=()=>document.hidden||scanning||busy||rbRunning||followRunning||quickRunning||resultRunning||payState.busy||jnRun.running||jnRead.running||!!drawer();
// Um cliente por vez, com pausa, e só com o Kanban livre: card aberto, lote, leitura ou fila da janela Cadência têm a vez.
async function monResolve(again=false){
 for(const g of monState.groups.slice()){
  if(monVerdicts.get(g.key)?.round===monState.round)continue;
  if(monBlocked())return false;
  monState.note='Conferindo o card de '+g.name+'…';monRender();
  let v;
  try{
   const found=await monFind(g.client,g.name,again),card=monCard(g,found.cards);
   v=monVerdict(g,found,card?await monContract(g.client,card):'none');v.card=card;if(+card?.owner&&card.owner!==ME_ID)v.text+=' · card de '+ifWho(card.owner);
  }catch(e){v={auto:false,kind:'warn',text:'Card não conferido: '+e.message};if(traffic.paused('batch')){monVerdicts.set(g.key,{...v,round:monState.round});throw e;}}
  v.round=monState.round;monVerdicts.set(g.key,v);
  if(v.auto){monMark(g.ids);monState.auto.unshift({...g,card:v.card});monCompute();}
  monRender();monShare();await wait(1500);
 }
 return true;
}
// auto = conferência de 15 em 15 min: se outra aba já está conferindo, ou acabou de conferir, o resultado dela serve.
async function monCheck(auto=false){
 if(monState.busy)return;const asked=Date.now();
 monState.busy=true;monState.err='';monState.note='Lendo pagamentos e faturas…';monRender();
 try{
  if(auto&&!monState.pays)await jnAsk();
  await monLock(auto?{ifAvailable:true}:{},async lock=>{
   if(!lock){monState.next=Date.now()+30000;return;}
   if(monState.round>=asked||auto&&Date.now()<monState.next)return;
   const bad=[],pays=await monPayments(bad),inv=await payInvoices('','batch',bad);
   if(!monDone())monSave(new Set(monBaseline(pays,followDate(0))));
   Object.assign(monState,{pays,inv,bad:bad.length,round:Date.now(),at:new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}),next:Date.now()+MON_EVERY});
   if(bad.length)fault('monitor','pagamentos','linha','operacional',Error(bad[0]),{recoverable:true});
   monCompute();monRender();monShare(true);await monResolve(!auto);
  });
 }catch(e){monState.err=e.message;monState.next=Date.now()+MON_RETRY;}
 finally{monState.busy=false;monState.note='';monRender();}
}
// A carteira vem primeiro: enquanto esta aba lê os cards (os da pessoa e, depois, os de todos), a conferência que anda sozinha espera, no máximo 2 min. Juntas,
// elas se revezavam no CRM e a leitura terminava 3 a 4 s mais tarde (visto no CRM real em 24/12/2026).
const monYields=()=>!!ifV.feeding&&Date.now()<monState.next+12e4;
function monTick(){
 if(monState.busy||!monAuto()||monBlocked()||monYields()||traffic.paused('batch'))return;
 if(Date.now()>=monState.next){monCheck(true);return;}
 // Cards que ficaram por conferir porque havia um card aberto ou um lote andando.
 if(monState.pays&&!monState.err&&monState.groups.some(g=>monVerdicts.get(g.key)?.round!==monState.round)){
  monState.busy=true;
  monLock({ifAvailable:true},lock=>lock&&monResolve()).catch(e=>{monState.err=e.message;monState.next=Date.now()+MON_RETRY;}).finally(()=>{monState.busy=false;monState.note='';monRender();});
 }
}
const monUrl=c=>'/admin/crm_kanban360/kanban?pipeline_id='+c.p+'&opportunity_id='+c.id;
function monOpen(c){
 if(activePipeline()===c.p&&!drawer()&&liveCard({id:c.id})){sanOpenReport({id:c.id},c.p);return;}
 if(!window.open(monUrl(c),'_blank'))say('O Chrome bloqueou a nova aba. Clique de novo em Abrir card #'+c.id+'.');
}
const monUI={};
{
 const s=el('div',undefined,null,'section');s.dataset.monitor='';monUI.box=s;el('h4','Monitor de pagamentos',s);
 const row=el('div',undefined,s,'row');monUI.btn=btn(row,'Conferir agora',()=>monCheck());monUI.status=el('span','',row,'muted');
 monUI.newHead=el('h4','',s);monUI.news=el('div',undefined,s,'sanList');
 monUI.undo=btn(s,'',()=>{if(!monState.undo)return;monMark(monState.undo.ids,false);monState.undo=null;monCompute();monRender();});
 monUI.auto=el('p','',s,'muted');
 monUI.lateHead=el('h4','',s);monUI.late=el('div',undefined,s,'sanList');
 const lab=el('label',undefined,s),cb=el('input',undefined,lab);cb.type='checkbox';cb.checked=monAuto();lab.append(' Conferir sozinho a cada 15 minutos com o Kanban aberto');
 cb.onchange=()=>{try{localStorage.setItem(MON_AUTO,cb.checked?'on':'off');}catch{say('Não foi possível guardar esta preferência.');}};
 dayView.insertBefore(s,dayView.children[1]||null); // acima de Pagamentos e contratos
}
// O que dizer da conferência, nas duas telas: a hora da última e, se a de agora falhou, por quê.
function monSays(){
 const st=monState;if(st.busy)return st.note||'Conferindo…';
 if(st.err)return 'Não conferido. '+st.err+(st.at?' A última conferência foi às '+st.at+'.':'');
 return st.at?'Conferido às '+st.at+'.'+monBad():monAuto()?'A primeira conferência começa em alguns segundos.':'Ainda não conferido.';
}
const monBad=()=>!monState.bad?'':monState.bad===1?' Uma linha das listas do CRM não pôde ser lida e ficou de fora.':' '+monState.bad+' linhas das listas do CRM não puderam ser lidas e ficaram de fora.';
function monRender(day=true){
 const st=monState,today=followDate(0);st.rev++;const ago=d=>{const n=monDays(today,d);return n===0?'hoje':n===1?'ontem':'em '+dm(d);},s=n=>n===1?'':'s';
 monUI.btn.disabled=st.busy;
 monUI.status.textContent=monSays();
 monUI.status.className=st.err&&!st.busy?'warn':'muted';
 const ready=!!st.pays;for(const k of ['newHead','news','lateHead','late'])monUI[k].hidden=!ready;
 monUI.undo.hidden=!st.undo;if(st.undo)monUI.undo.textContent='Desfazer Visto de '+st.undo.name;
 monUI.auto.hidden=!st.auto.length;monUI.auto.textContent='Saíram sozinhos (card em Ganho e contrato assinado): '+st.auto.map(g=>g.name+' · '+payMoney(g.total)).join('; ')+'.';
 monUI.news.replaceChildren();monUI.late.replaceChildren();
 if(ready){
  monUI.newHead.textContent='Pagou e você ainda não viu ('+st.groups.length+')';
  if(!st.groups.length)el('p','Nenhum pagamento novo.',monUI.news,'muted');
  for(const g of st.groups){
   const c=el('div',undefined,monUI.news,'sanItem'),v=monVerdicts.get(g.key);
   el('strong',g.name+' · '+payMoney(g.total),c);
   el('p','Pagou '+ago(g.day)+(g.late>0?', '+g.late+' dia'+s(g.late)+' após o vencimento':'')+(g.ids.length>1?' · '+g.ids.length+' pagamentos':''),c,g.late>0?'warn':'muted');
   el('p',v?v.text:'Card ainda não conferido',c,v?.kind==='warn'?'warn':v?.kind==='ok'?'good':'muted');
   const row=el('div',undefined,c,'row');if(v?.card)btn(row,'Abrir card #'+v.card.id,()=>monOpen(v.card));
   btn(row,'Visto',()=>{if(uiTwice)return;monMark(g.ids);st.undo=g;monCompute();monRender();});
  }
  const total=st.late.reduce((a,x)=>a+x.total,0);
  monUI.lateHead.textContent='Ainda não pagou ('+st.late.length+')'+(st.late.length?' · '+payMoney(total):'');
  if(!st.late.length)el('p','Nenhuma fatura vencida ou vencendo hoje.',monUI.late,'muted');
  for(const x of st.late){
   const c=el('div',undefined,monUI.late,'sanItem'),n=monDays(today,x.due);el('strong',x.name+' · '+payMoney(x.total),c);
   el('p',(n>0?'Vencida há '+n+' dia'+s(n)+' ('+dm(x.due)+')':'Vence hoje')+(x.n>1?' · '+x.n+' faturas':'')+(x.partial?' · parte já paga':''),c,n>0?'warn':'muted');
   const found=monFound.get(x.client),card=found&&monCard({day:'9999'},found.cards);
   if(card)btn(c,'Abrir card #'+card.id,()=>monOpen(card));
   else btn(c,'Achar e abrir o card',async()=>{
    say('Procurando o card de '+x.name+'…');monFound.delete(x.client);
    const hit=monCard({day:'9999'},(await monFind(x.client,x.name)).cards);monRender();
    if(!hit)throw Error('Card não encontrado pelo cliente. Confira no CRM.');
    monOpen(hit);
   });
  }
 }
 if(day)try{dayRender();syncMini();}catch(e){fault('monitor','pagamentos','desenhar','operacional',e);}
}
// Aba aberta direto num card (link do próprio monitor): espera 2 minutos, para não repetir a leitura da aba principal.
monState.next=Date.now()+(new URLSearchParams(location.search).get('opportunity_id')?120000:8000);
// Na carga desenha só a própria seção: o Meu dia usa partes montadas depois deste arquivo (renovações) e se desenha ao ser aberto e a cada conferência.
monRender(false);setInterval(monTick,5000);
