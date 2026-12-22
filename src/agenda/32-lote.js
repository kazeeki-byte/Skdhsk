// 0.9.7.0: Reagendar em lote com um botão. Escolha a data e o máximo por dia, confirme uma vez e ele roda todos em sequência.
// Por baixo, cada card continua sendo conferido: leitura no servidor -> data com vaga -> envio direto (sem abrir o card, 0.9.8.0) -> releitura no servidor.
// Se o CRM demora, espera e relê o card antes de decidir. HTTP 401/403/419: pausa, pede para recarregar e retoma de onde parou.
// Só reenvia um card depois de ler no servidor que o prazo antigo continua lá, e só se o CRM recusou o envio ou a página foi recarregada.
var rbUI=null;
let rbRunning=false,rbStopRequested=false,rbPauseRequested=false,rbNote='';
const rbPlaced=new Map(); // card -> dia já reservado ou gravado por esta execução
const rbPauseButton=el('button','Pausar lote',head);rbPauseButton.type='button';rbPauseButton.hidden=true;
rbPauseButton.onclick=()=>{
 if(!rbRunning||rbStopRequested)return;
 rbPauseRequested=!rbPauseRequested;
 rbPauseButton.textContent=rbPauseRequested?'Retomar lote':'Pausar lote';
 say(rbPauseRequested?'Pausa após concluir a conferência deste card.':'Lote retomado.');
};
// Parada do lote: termina o card atual com segurança e não inicia o próximo (não interrompe a prova).
followGlobalStop.addEventListener('click',()=>{if(rbRunning&&!rbStopRequested){rbStopRequested=true;followGlobalStop.textContent='Parando após este card…';}});
function rbAddDays(day,n){return followDate(n,new Date(day+'T12:00:00'));}
function rbWeekend(day){const w=new Date(day+'T12:00:00').getDay();return w===0||w===6;}
// Feriados nacionais de data fixa: o lote pula junto com sábado e domingo. A cadência continua como estava.
const RB_HOLIDAYS=['01-01','04-21','05-01','09-07','10-12','11-02','11-15','11-20','12-25'];
function rbOff(day){return rbWeekend(day)||RB_HOLIDAYS.includes(day.slice(5));}
function rbOptions(){return {date:rbUI.date.value,keepTime:rbUI.timeMode.value==='keep',time:rbUI.time.value,cap:+rbUI.cap.value||0,skipWeekend:rbUI.weekend.checked,mineOnly:!!+rbUI.cap.value&&!!rbUI.mineOnly?.checked&&rbUI.existing.checked,countExisting:rbUI.existing?.checked!==false};}
// A cadência usa o limite diário só quando ele foi escolhido nesta página (como antes); o valor lembrado não a afeta.
function rbCadenceCap(){return rbUI?.capTouched?+rbUI.cap.value||0:0;}
// Ajustes lembrados neste navegador (menos a data). Nada de cliente.
const RB_PREFS_KEY='sphubs-rb-ajustes-v097';
function rbSavePrefs(){try{localStorage.setItem(RB_PREFS_KEY,JSON.stringify({cap:rbUI.cap.value,timeMode:rbUI.timeMode.value,time:rbUI.time.value,weekend:rbUI.weekend.checked,existing:rbUI.existing.checked,mineOnly:rbUI.mineOnly.checked}));}catch{}}
function rbApply(o){
 const u=rbUI,set=(e,v)=>{if(typeof v==='string'&&[...e.options].some(x=>x.value===v))e.value=v;};
 set(u.cap,o.cap);set(u.timeMode,o.timeMode);if(/^([01]\d|2[0-3]):[0-5]\d$/.test(o.time||''))u.time.value=o.time;
 for(const k of ['weekend','existing','mineOnly'])if(typeof o[k]==='boolean')u[k].checked=o[k];
}
// 0.6.9.7.0: memória local do que cada lote gravou (card -> dia), por funil. Só datas e números de card; some quando o dia passa.
const RB_LEDGER_KEY='sphubs-rb-ocupacao-v0697';
function rbLedger(){const v=read(localStorage,RB_LEDGER_KEY),today=followDate(0),out={};for(const [p,m] of Object.entries(v||{})){if(!['1','2'].includes(p)||!m||typeof m!=='object')continue;for(const [k,e] of Object.entries(m)){if(id(k)&&e&&validDay(e.day)&&/^\d{4}-\d{2}-\d{2}$/.test(e.day||'')&&e.day>=today)(out[p]||(out[p]={}))[k]={day:e.day};}}return out;}
function rbLedgerPut(p,k,day){const v=rbLedger();(v[p]||(v[p]={}))[k]={day};persistChecked(localStorage,RB_LEDGER_KEY,v);}
// Um compromisso ocupa a data original até sua mudança efetiva.
function rbOccupancy(p){
 const mineOnly=rbOptions().mineOnly;
 const cards=liveMarkMap();
 const tagged=new Set();
 if(mineOnly)for(const [k,c] of cards){
  const tags=all('[data-tag-id],.crm360-card-tag,.crm360-tag,.crm360-tag-chip,[class*="tag"]',c);
  if(tags.some(t=>t.dataset.tagId==='11'||[t.textContent,t.title,t.getAttribute('data-original-title')].some(v=>fold(v)==='caio')))tagged.add(k);
 }
 if(mineOnly&&!tagged.size)throw Error('Tag Caio não reconhecida. Confira os cards ou desmarque o filtro de tag.');
 const counts=new Map(),byId=new Map(),src={kanban:0,ledger:0};
 for(const [k,c] of cards){if(mineOnly&&!tagged.has(k))continue;
  const day=(c.closest('.crm360-card')||c).getAttribute('data-next-due-at')?.split(/[ T]/)[0]||'';
  if(/^\d{4}-\d{2}-\d{2}$/.test(day)){byId.set(k,day);src.kanban++;}
 }
 for(const [k,e] of Object.entries(rbLedger()[p]||{}))if(!byId.has(k)&&(!mineOnly||!cards.has(k)||tagged.has(k))){byId.set(k,e.day);src.ledger++;}
 for(const day of byId.values())counts.set(day,(counts.get(day)||0)+1);
 return {counts,src,byId};
}
function rbPlacedInto(occ,skip=new Set()){
 for(const [k,day] of rbPlaced){if(skip.has(k))continue;const old=occ.byId.get(k);if(old===day)continue;
  if(old)occ.counts.set(old,Math.max(0,(occ.counts.get(old)||0)-1));occ.byId.set(k,day);occ.counts.set(day,(occ.counts.get(day)||0)+1);}
 return occ;
}
function rbCapacity(p,x){
 const o=rbOptions();
 if(o.skipWeekend&&rbOff(x.date))return false;
 if(!o.cap||!o.countExisting)return true;
 const occ=rbPlacedInto(rbOccupancy(p),new Set([x.id]));
 return (occ.counts.get(x.date)||0)-(occ.byId.get(x.id)===x.date?1:0)<o.cap;
}
// Distribui somente os itens lidos e incluídos; mais atrasados primeiro. Nenhuma leitura no CRM.
function rbAssign(plan){
 if(!plan)return;const o=rbOptions(),max=followDate(FOLLOW_MAX_DAYS);
 const list=plan.items.filter(x=>x.read).sort((a,b)=>a.oldDue.localeCompare(b.oldDue)||(+a.id)-(+b.id));
 const occ=rbPlacedInto(o.cap&&o.countExisting?rbOccupancy(plan.pipeline):{counts:new Map(),byId:new Map(),src:{kanban:0,ledger:0}},new Set(list.map(x=>x.id)));
 if(o.cap&&o.countExisting)for(const item of list){
  const day=item.oldDue.slice(0,10);
  if(!occ.byId.has(item.id)&&validDay(day)){
   occ.byId.set(item.id,day);
   occ.counts.set(day,(occ.counts.get(day)||0)+1);
  }
 }
 const counts=new Map(occ.counts);plan.base=occ;
 for(const x of list){
  x.ok=false;x.reason='';x.date='';x.time='';x.desired='';if(x.include===false)continue;
  const time=o.keepTime?x.oldDue.slice(11):o.time;
  if(!validDay(o.date)||!/^\d{4}-\d{2}-\d{2}$/.test(o.date)){x.reason='Escolha a nova data.';continue;}
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)){x.reason='Escolha o horário.';continue;}
  let day=o.date;
  while(day<=max){if(o.skipWeekend&&rbOff(day)){day=rbAddDays(day,1);continue;}if(o.cap&&x.include&&(counts.get(day)||0)-(occ.byId.get(x.id)===day?1:0)>=o.cap){day=rbAddDays(day,1);continue;}break;}
  x.date=day;x.time=time;x.desired=day+' '+time;
  if(day>max){x.reason='Data fora do intervalo permitido. Escolha uma data mais próxima.';continue;}
  if(!followValid(day,time)){x.reason='Prazo no passado (o horário já passou hoje).';continue;}
  if(x.desired===x.oldDue){if(o.cap&&!o.countExisting&&x.include)counts.set(day,(counts.get(day)||0)+1);x.reason='Já está nesse prazo.';continue;}
  x.ok=true;
  if(x.include){
   const old=occ.byId.get(x.id);
   if(old)counts.set(old,Math.max(0,(counts.get(old)||0)-1));
   counts.set(day,(counts.get(day)||0)+1);
  }
 }
 plan.projected=counts;
}
// 0.8.10.0: Meus sem compromisso → agenda. Reconhece os seus cards sem compromisso como o Meus vencidos
// (leitura, consulta, data-owner-id ou tag Caio). Os reconhecidos só pela tag ou pela consulta passam antes pela
// Leitura (abre o card, não grava) para a fila de compromissos ter responsável e etapa confirmados no card.
// Depois disso nada muda: observação, prévia, conferência no card aberto e aprovação única antes de gravar.
function noneItems(p){const live=liveMarkMap();return rows.filter(r=>r.state==='none'&&live.has(r.id)).map(r=>({r,o:dueOwner(p,r.id,live.get(r.id)),blocked:!!cardBlocked(p,r.id)}));}
async function myNoAppointment(){
 ensureBoardIdle();scan();if(!DEFAULTS[pid])throw Error('Abra o Kanban Comercial ou Renovações.');
 if(priorPending())throw Error('Existe execução anterior pendente. Resolva-a antes de montar outro lote.');
 const p=pid;let items=noneItems(p);
 const toRead=items.filter(x=>!x.blocked&&x.o.owner==='mine'&&!planEligible(x.r)).map(x=>x.r.id);
 if(toRead.length){
  if(!navigator.locks?.request)throw Error('Bloqueio entre abas indisponível.');
  showTab('scan');
  await executionLock(async lock=>{if(!lock)throw Error('Outra aba está executando uma operação.');ensureBoardIdle();if(activePipeline()!==p)throw Error('Funil mudou.');await batchRead(new Set(toRead));});
  if(activePipeline()!==p)throw Error('Funil mudou durante a leitura.');
  scan();items=noneItems(p);
 }
 const ready=items.filter(x=>!x.blocked&&planEligible(x.r)).map(x=>x.r.id);
 const unread=items.filter(x=>!x.blocked&&x.o.owner==='mine'&&!planEligible(x.r)).length;
 const unknown=items.filter(x=>!x.blocked&&!x.o.owner).length,blocked=items.filter(x=>x.blocked).length;
 const tail=(unread?' · '+unread+' seus ainda sem leitura (leitura parada ou cancelada)':'')+(blocked?' · '+blocked+' com pendência de execução':'')+(unknown?' · '+unknown+' sem compromisso com responsável não identificado (Leitura → Vencidos e sem compromisso inclui esses)':'');
 if(!ready.length){showTab('agenda');say('Nenhum card seu sem compromisso pronto para a agenda'+(items.length?'':' entre os cards carregados')+tail+'.');return;}
 const other=[...selection].filter(k=>!ready.includes(k));
 if(other.length)throw Error('A fila de compromissos já tem '+other.length+' card(s) de outra seleção. Use Limpar seleção antes.');
 const max=EXEC_LIMITS[EXEC_LIMITS.length-1],take=ready.slice(0,max);
 execLimit.value=String(EXEC_LIMITS.find(n=>n>=take.length));
 selection.clear();for(const k of take)selection.add(k);invalidatePlan();render();showTab('agenda');
 say(take.length+' seus sem compromisso na fila de compromissos'+(ready.length>take.length?' · '+(ready.length-take.length)+' ficam para o próximo bloco':'')+tail+'. Preencha a observação e gere a prévia; nada foi gravado.');
}
// Meus vencidos: leitura passiva do Kanban (sinal vencido + prazo do card). O responsável vem da leitura
// automática, da consulta direta, do JSON do Google, do atributo data-owner-id (se o CRM o expuser) ou da tag Caio no card.
// O lote sempre reconfere o responsável no servidor antes de qualquer gravação.
let overdueQueue=null;
function dueOwner(p,k,card){
 const seen=observations.get(p+':'+k)?.owner;if(seen&&seen!=='unknown')return {owner:seen,src:'leitura'};
 const server=dueServerOwner(p,k);if(server)return {owner:server,src:'crm'};
 const hint=hintOwner(p,k);if(hint&&hint!=='unknown')return {owner:hint,src:'consulta'};
 const raw=norm(card?.getAttribute?.('data-owner-id'));
 if(/^\d{1,9}$/.test(raw))return {owner:raw===ME_ID?'mine':raw==='0'?'unassigned':'other',src:'kanban'};
 // A tag Caio (id 11) acompanha o responsável 137 no fluxo do gerenciador. Serve só para pré-selecionar.
 if(card&&all('.crm360-card-tag',card).some(t=>t.getAttribute('data-tag-id')==='11'||fold(t.getAttribute('title')||t.textContent)==='caio'))return {owner:'mine',src:'tag'};
 return {owner:'',src:''};
}
// 0.9.5.1: card com cadência ativa no Gerenciador. Reagendar pelo lote tiraria o card do ritmo da cadência.
function dueInCadence(p,k){try{return cadGet(p,k)?.st==='ativa';}catch{return false;}}
function dueItems(p){
 const live=liveMarkMap(),now=driveTime(),out=[];
 for(const r of rows){
  if(r.state!=='overdue'||!live.has(r.id))continue;
  const c=live.get(r.id),o=dueOwner(p,r.id,c),raw=norm(c.dataset.nextDueAt);
  const at=driveDate(raw)||ownerHints.get(p+':'+r.id)?.next||'';
  out.push({id:r.id,name:r.name,stage:r.stage,owner:o.owner,src:o.src,at,day:/^\d{4}-\d\d-\d\d/.test(raw)?raw.slice(0,10):'',
   late:at?Math.max(0,Math.floor(now-at)):null,blocked:!!cardBlocked(p,r.id),cad:dueInCadence(p,r.id)});
 }
 return out.sort((a,b)=>(a.at||Infinity)-(b.at||Infinity)||+a.id- +b.id);
}
const dueSelectable=x=>x.owner==='mine'&&!x.blocked;
// Marcação automática (Meus vencidos e Marcar todos): só os seus fora da cadência. Os em cadência você ainda pode marcar à mão.
const dueAuto=x=>dueSelectable(x)&&!x.cad;
function dueVisible(q){
 const u=rbUI,min=+u.dueMin.value||0,who=u.dueWho.value;
 return q.items.filter(x=>(min?x.late!=null&&x.late>=min:true)&&
  (who==='all'||who==='mine'&&x.owner==='mine'||who==='free'&&x.owner==='mine'&&!x.cad||who==='unknown'&&!x.owner));
}
// Lê os vencidos do Kanban carregado (sem consultar o CRM) e já deixa marcados os seus fora da cadência. O que você desmarcou continua desmarcado.
function dueLoad(){
 const p=pid,items=dueItems(p),old=overdueQueue&&overdueQueue.p===p&&overdueQueue.today===followDate(0)?overdueQueue:null;
 const picked=new Set(items.filter(x=>dueSelectable(x)&&(old?.items.some(y=>y.id===x.id&&y.owner==='mine')?old.picked.has(x.id):dueAuto(x))).map(x=>x.id));
 overdueQueue={p,today:followDate(0),items,picked};
}
function myOverdue(){
 ensureBoardIdle();if(!DEFAULTS[activePipeline()])throw Error('Abra o Kanban de um funil para ler os vencidos.');scan();sanGuard();
 rbUI.source='due';dueAskError='';dueLoad();showTab('resched');applyDueFocus();
}
function dueRender(){
 const u=rbUI,q=overdueQueue;if(!u)return;u.dueList.replaceChildren();
 if(!q||q.p!==activePipeline()){u.dueInfo.textContent='Os vencidos do Kanban carregado aparecem aqui. Os de outros responsáveis não entram.';u.dueTools.hidden=true;return;}
 for(const k of [...q.picked])if(!q.items.some(x=>x.id===k&&dueSelectable(x)))q.picked.delete(k);
 const mine=q.items.filter(x=>x.owner==='mine'),unknown=q.items.filter(x=>!x.owner),others=q.items.length-mine.length-unknown.length;
 const inCad=mine.filter(x=>x.cad).length,blocked=mine.filter(x=>x.blocked).length;
 u.dueInfo.textContent=mine.length+' vencidos seus: '+(mine.length-inCad)+' fora da cadência e '+inCad+' em cadência (não marcados)'+(blocked?' · '+blocked+' com pendência':'')+'. '+others+' de outros · '+unknown.length+' sem responsável identificado.'+(dueAsking?' Conferindo no CRM quais são seus…':dueAskError?' '+dueAskError:'');
 u.dueTools.hidden=false;u.lookupDue.hidden=dueAsking||!unknown.length;u.lookupDue.textContent='Identificar o responsável de '+unknown.length+' vencidos (só leitura)';
 const shown=dueVisible(q),label={mine:'Seu',other:'Outro responsável',unassigned:'Sem responsável','':'Responsável não identificado'};
 for(const x of shown){
  const card=el('div',undefined,u.dueList,'sanItem'),l=el('label',undefined,card),cb=el('input',undefined,l);cb.type='checkbox';
  cb.checked=q.picked.has(x.id);cb.disabled=!dueSelectable(x);cb.setAttribute('aria-label','Selecionar vencido '+x.id);
  cb.onchange=()=>{if(cb.checked)q.picked.add(x.id);else q.picked.delete(x.id);rbRefresh();};
  l.append(document.createTextNode(' '+x.name+' #'+x.id));
  el('p',(x.late!=null?'Vencido há '+x.late+(x.late===1?' dia':' dias'):'Vencido')+(x.day?' ('+dm(x.day)+')':'')+' · '+(x.blocked?'pendência de execução':label[x.owner]||label[''])+(x.src==='kanban'?' (pelo card)':x.src==='tag'?' (pela tag Caio)':x.src==='crm'?' (conferido no CRM)':'')+(x.cad?' · em cadência: reagendar aqui tira o card do ritmo':''),card,x.blocked||x.cad||x.owner&&x.owner!=='mine'?'warn':'muted');
 }
 if(!shown.length)el('p','Nenhum vencido neste filtro.',u.dueList,'muted');
}
function duePick(on){
 const q=overdueQueue;if(!q)throw Error('Clique em Meus vencidos.');
 for(const x of dueVisible(q))if(on?dueAuto(x):dueSelectable(x)){if(on)q.picked.add(x.id);else q.picked.delete(x.id);}
 dueRender();rbRefresh();
}
// Destaque visual no Kanban: só estilo local, sem cliques nem requisições.
function applyDueFocus(getLive=liveMarkMap){
 const on=!!rbUI?.dueFocus?.checked,q=overdueQueue,p=activePipeline();
 if(!one('#sphubs-due-focus-style')){const st=document.createElement('style');st.id='sphubs-due-focus-style';st.textContent='[data-sphubs-due-focus="dim"]{opacity:.28;transition:opacity .15s}[data-sphubs-due-focus="dim"]:hover{opacity:.7}[data-sphubs-due-focus="mine"]{outline:2px solid #c0392b;outline-offset:-2px}[data-sphubs-due-focus="picked"]{outline:3px solid #326c9d;outline-offset:-2px}';document.head.append(st);}
 const mine=new Set(),picked=new Set();
 if(on&&q&&q.p===p)for(const x of q.items)if(x.owner==='mine'&&!x.cad)(q.picked.has(x.id)?picked:mine).add(x.id);
 const live=on?getLive():new Map(),seen=new Set();
 for(const [k,c] of live){const v=picked.has(k)?'picked':mine.has(k)?'mine':boardSelection.has(k)?'':'dim';seen.add(c);if(v){if(c.getAttribute('data-sphubs-due-focus')!==v)c.setAttribute('data-sphubs-due-focus',v);}else if(c.hasAttribute('data-sphubs-due-focus'))c.removeAttribute('data-sphubs-due-focus');}
 for(const c of all('[data-sphubs-due-focus]'))if(!seen.has(c))c.removeAttribute('data-sphubs-due-focus');
}
// Conferência antes de corrigir a tag: até duas consultas GET. Nunca envia gravação.
async function quickServerCheck(r,p,d,before){
 const why=e=>{const m=fold(e?.message),c=m.match(/codigo (\d{3})/);return /demorou/.test(m)?'tempo esgotado':/rede/.test(m)?'falha de rede':c?'HTTP '+c[1]:'resposta inválida';};
 for(let attempt=1;;attempt++){
  try{return await rbLoadJSON(r,p,true);}catch(e){
   if(!e.transient)throw e;
   if(attempt>=2||traffic.paused('proof'))throw Error('Conferência da tag sem resposta do servidor após '+attempt+(attempt>1?' tentativas':' tentativa')+' ('+why(e)+'). Nada foi enviado ao CRM. Aguarde alguns segundos e clique de novo em Corrigir minha tag.');
   traffic.stats.proofRetries++;
   await wait(1500);
   checkAlert();checkOperationAccess();traffic.guard('proof');
   if(activePipeline()!==p||verifyDrawer(r)!==d||!sanEqual(sanSnapshot(r),before)||centerWriting(r))
    throw Error('Card mudou durante a conferência. Nada foi enviado. Confira antes de prosseguir.');
  }
 }
}
async function rbLoadJSON(r,p,confirmation=false){
 if(confirmation){
  checkOperationAccess();
  if(currentExecution?.proofFailure)throw currentExecution.proofFailure;
 }
 const read=()=>readFinancialJSON('/admin/crm_kanban360/opportunity_center/load/'+r.id,confirmation?{cache:'no-store'}:{},confirmation?'proof':'due');
 let j;
 try{j=await read();}catch(e){
  // Uma segunda consulta GET somente após falha de transporte. Nunca repete o clique.
  if(!confirmation||!e.transient||traffic.paused('proof')||!scanning||(!quickRunning&&!followRunning))throw e;
  await wait(1100);assertScan();
  if(activePipeline()!==p||hasOtherModal()||rescheduleUnsavedPresent()||!drawer()||centerWriting(r))throw e;
  verifyDrawer(r);traffic.stats.proofRetries++;
  try{j=await read();}catch(second){
   if(currentExecution)currentExecution.proofFailure=second;
   throw second;
  }
  assertScan();verifyDrawer(r);
 }
 const b=j.data?.bootstrap,o=b?.opportunity;
 if(!o||id(o.id??o.opportunity_id)!==r.id||[o.id,o.opportunity_id,j.data.opportunity_id].some(v=>v!=null&&String(v)!==r.id)||id(o.pipeline_id)!==p||id(b.current_staff_id)!==ME_ID)throw Error('Confirme o usuário, o card e o funil no CRM.');
 return b;
}
// 0.10.2.0: o Kanban não diz quem é o responsável, só a tag. Esta consulta em bloco (a mesma que o CRM faz para atualizar o quadro, não grava)
// devolve os cards que você pode ver com o responsável de cada um. Card de outra pessoa não vem na resposta.
const DUE_OWNER_MS=600000,dueServer=new Map();
let dueAsking=false,dueAskError='';
const dueServerOwner=(p,k)=>{const s=dueServer.get(p+':'+k);return s&&Date.now()-s.at<DUE_OWNER_MS?s.owner:'';};
function dueToAsk(p){
 const live=liveMarkMap();
 return rows.filter(r=>r.state==='overdue'&&live.has(r.id)&&!dueServerOwner(p,r.id)&&!['leitura','kanban'].includes(dueOwner(p,r.id,live.get(r.id)).src)).map(r=>r.id);
}
async function dueAsk(p){
 if(dueAsking||rbRunning||scanning||busy||pid!==p||activePipeline()!==p||rbSessionLost())return;
 const ids=dueToAsk(p);if(!ids.length)return;
 dueAsking=true;dueAskError='';dueRender();rbRefresh();
 try{
  for(let n=0;n<ids.length;n+=100){
   const part=ids.slice(n,n+100),cards=await crmBlock(p,part,'due');
   const at=Date.now();for(const [k,owner] of dueOwnersFrom(part,[...cards].map(([id,card])=>({id,card})),ME_ID))dueServer.set(p+':'+k,{owner,at});
  }
  // Sobrou card sem resposta: não insiste sozinho; o botão tenta de novo.
  if(activePipeline()===p&&pid===p&&dueToAsk(p).length)dueAskError='O CRM não informou o responsável de alguns cards.';
 }catch(e){dueAskError=e.message;}
 finally{dueAsking=false;}
 if(!rbRunning&&!scanning&&pid===p&&activePipeline()===p){try{dueLoad();applyDueFocus();}catch{}}
 dueRender();rbRefresh();
}
async function lookupOverdue(){ensureBoardIdle();scan();sanGuard();dueAskError='';dueLoad();await dueAsk(pid);}
// 0.10.3.0: o lote lê os próximos cards em bloco. O histórico continua sendo lido card a card, porque só ele conta as pendências.
const RB_GROUP=15,RB_BLOCK_MS=120000,rbBlock=new Map(),rbSent=new Map();
let rbUserOk=false; // o primeiro card de cada execução passa pela leitura completa, que confirma o usuário da sessão
async function rbWarm(p){
 const k=rbJob.queue[0],old=rbBlock.get(k);
 if(!rbUserOk||old&&Date.now()-old.at<RB_BLOCK_MS)return;
 const ids=rbJob.queue.slice(0,RB_GROUP);let got=new Map();
 try{got=await crmBlock(p,ids,'due');}catch(e){fault('agenda','lote','ler_bloco','operacional',e,{recoverable:true});}
 rbBlock.clear();const at=Date.now();for(const v of ids)rbBlock.set(v,{card:got.get(v)||null,at}); // sem resposta: leitura completa
}
async function rbTimelineDue(k){
 const j=await readFinancialJSON('/admin/crm_kanban360/opportunity_center/timeline/'+k+'?page=1&limit=20&type=all_records&sort=newest',{},'due');
 return {j,t:j.data||j};
}
function rbTimelineCheck(r,j,t){
 if(!Array.isArray(t.items)||[t.opportunity_id,j.opportunity_id,...t.items.map(i=>i?.opportunity_id)].some(v=>v!=null&&id(v)!==r.id)||
    Number(t.counts?.activity_pending)!==1||Number(t.counts?.activity_overdue)>1)throw Error('Histórico sem confirmação de uma única pendência. Confira pelo card.');
}
function rbDueCheck(r,t,dueAt){
 const current=liveMarkMap().get(r.id);
 if(!current||current.dataset.nextDueAt&&driveDate(current.dataset.nextDueAt)!==driveDate(dueAt))throw Error('Prazo mudou no Kanban.');
 if(r.state==='overdue'&&(driveDate(dueAt)>=driveTime()||Number(t.counts.activity_overdue)!==1))throw Error('Vencimento não confirmado pelo servidor.');
}
async function rbReadServer(r,p){
 const quick=rbUserOk?rbBlock.get(r.id)?.card:null;
 if(quick){
  const {j,t}=await rbTimelineDue(r.id),a=blockPending(quick,t.items,{opp:r.id,p,me:ME_ID});
  if(a&&(r.stage==='?'||r.stage===a.stageId)){
   rbTimelineCheck(r,j,t);rbDueCheck(r,t,a.dueAt);
   return {id:r.id,name:r.name,read:true,ok:false,include:true,key:a.key,oldDue:a.oldDue,stageId:a.stageId,server:true,title:norm(a.title),link:''};
  }
 }
 const b=await rbLoadJSON(r,p),o=b.opportunity,a=b.next_activity;rbUserOk=true;
 if(id(o.owner_id)!==ME_ID||o.won_at||o.lost_at||!['open','aberto'].includes(fold(o.status)))throw Error('Card fora da sua carteira aberta.');
 const key=id(a?.id??a?.activity_id),stageId=id(o.stage_id);
 const parts=norm(a?.due_at).split(/[ T]/),oldDue=structuredSlot(parts[0],parts[1]);
 if(!key||key==='0'||!stageId||!oldDue||parts.length!==2||a.completed_at||
   [a.id,a.activity_id].some(v=>v!=null&&id(v)!==key)||a.opportunity_id!=null&&id(a.opportunity_id)!==r.id||
   [a.owner_id,a.assigned_to,a.staff_id].some(v=>v!=null&&id(v)!==ME_ID)||
   r.stage!=='?'&&r.stage!==stageId)throw Error('Atividade, etapa ou prazo sem confirmação. Confira pelo card.');
 const {j,t}=await rbTimelineDue(r.id);rbTimelineCheck(r,j,t);rbDueCheck(r,t,a.due_at);
 return {id:r.id,name:r.name,read:true,ok:false,include:true,key,oldDue,stageId,server:true,
  title:norm(a.title||a.subject),link:id(a.interaction_id)};
}
// 0.9.8.0: grava sem abrir o card. É o mesmo pedido do botão Reagendar do CRM (atividade, data, hora, observação vazia), então não espera
// a tela do card nem o painel de WhatsApp. O registro é salvo ANTES do envio e nada é reenviado sem reler o servidor.
const RB_SLOW_MS=60000;
async function rbPost(k,x,step,onSend){
 const c=window.csrfData;if(!c?.token_name||!c.hash)throw Error('Token do CRM não encontrado. Recarregue a página.');
 const url='/admin/crm_kanban360/opportunity_center/postpone_activity/'+k;
 return traffic.read(async()=>{
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),RB_SLOW_MS),body=new URLSearchParams({activity_id:x.key,next_date:x.date,next_time:x.time,notes:x.note||''});body.set(c.token_name,c.hash);
  onSend();
  try{
   const r=await fetch(url,{method:'POST',body,credentials:'same-origin',redirect:'error',signal:abort.signal,headers:{'X-Requested-With':'XMLHttpRequest',Accept:'application/json'}});
   if(!r.ok)traffic.failure(r.status,r.headers.get('Retry-After')||'','proof',url,'POST');
   let j=null;try{j=await r.json();}catch{}
   return {reply:rbReply(r.status,j),status:r.status,json:j};
  }catch{return {reply:'lost',status:0,json:null};}
  finally{clearTimeout(timer);}
 },'proof');
}
// Mostra o novo prazo no Kanban com a função do próprio CRM. Só visual: uma falha aqui não muda o resultado.
function rbBoardCard(k,json){
 try{const card=json?.card||json?.data?.card;
  if(card&&typeof window.crm360KanbanUpdateCard==='function')window.crm360KanbanUpdateCard(card,{opportunityId:k});
  else if(typeof window.crm360KanbanRefreshCard==='function')window.crm360KanbanRefreshCard(k);
 }catch{}
}
// Um card do lote, já lido e com data (rbNext). Aceito pelo CRM, fica em rbSent até a conferência do grupo (rbConfirm). Senão termina em done, skipped (nada gravado; notSent = dá para tentar de novo) ou uncertain.
async function rbOne(r,p,x,item){
 const step=item.steps[0],started=Date.now();let sent=false;
 const skip=reason=>{item.status='skipped';item.error=reason;sanPersist();};
 try{
  assertScan();
  if(cardBlocked(p,x.id,{ignoreSan:true}))return skip('Pendência individual deste card; nada enviado.');
  if(!followValid(x.date,x.time))return skip('O novo prazo deixou de ser válido (data no passado); nada enviado.');
  if(!rbCapacity(p,x))return skip('Dia sem vaga na conferência atual. Refaça a prévia.');
  sanInvalidateAgenda(r);
  const res=await rbPost(x.id,x,step,()=>{item.status='writing';sanPersist();sent=true;});
  step.postMs=Date.now()-started;
  if(res.reply==='reload'){step.httpStatus=res.status;throw Error('O CRM recusou a gravação (HTTP '+res.status+').');}
  item.status='uncertain';sanPersist();
  if(res.reply==='ok'){rbSent.set(x.id,res.json);return;}
  const state=await rbSettle(r,p,item,[0,3000,6000,10000]);
  if(state==='done'){rbBoardCard(x.id,res.json);return;}
  if(res.reply==='refused'&&state==='old')return skip('O CRM não aceitou o novo prazo'+(res.json?.message?': '+norm(String(res.json.message)).slice(0,120):'')+'. O prazo antigo continua.');
  throw Error('O CRM não confirmou o novo prazo. Confira o card antes de repetir.');
 }catch(e){
  if(sent)item.status='uncertain';else{item.status='skipped';step.notSent=true;}
  item.error=e.message;sanPersist();
 }finally{
  step.elapsedMs=Date.now()-started;try{sanPersist();}catch(e){fault('saneamento','registro','gravar_pendencia','critica',e,{recoverable:true});}
 }
}
// <pure:rbRules> Regras puras do lote em um botão.
// O que fazer com uma falha de leitura ou de gravação: 'reload' pede recarga; 'wait' espera e tenta de novo; 'card' é só deste card.
function rbFaultKind(message,{transient=false,session=false,denied=false,status=0}={}){
 const m=String(message||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 if(session||denied||[401,403,419].includes(status))return 'reload';
 if(transient||/protecao ativa|demorou para responder|prazo de confirmacao|codigo (429|5\d\d)/.test(m))return 'wait';
 if(/http (401|403|419)|sessao|recarregue a pagina/.test(m))return 'reload';
 if(/falha de leitura|falha de rede|conexao/.test(m))return 'wait';
 return 'card';
}
// Resposta do POST de reagendamento: 'ok', 'refused' (o CRM respondeu que não aceitou), 'reload' (sessão, token ou permissão) ou 'lost' (não dá para saber).
function rbReply(status,j){
 if([401,403,419].includes(status))return 'reload';
 if(status<200||status>299||!j||typeof j!=='object')return 'lost';
 return j.success===true?'ok':j.success===false?'refused':'lost';
}
// Responsáveis a partir da consulta em bloco. Quem não veio não é seu, mas só quando a resposta trouxe algum card; resposta vazia não prova nada.
function dueOwnersFrom(ids,changed,me){
 if(!Array.isArray(changed))throw Error('O CRM não informou os responsáveis.');
 const got=new Map(changed.map(e=>[String(e?.id??e?.card?.id??''),e?.card])),out=new Map();
 for(const k of ids){
  if(!got.has(k)){if(ids.some(v=>got.has(v)))out.set(k,'other');continue;}
  const o=got.get(k)?.owner_id;if(o==null||!/^\d+$/.test(String(o)))continue;
  out.set(k,String(o)===String(me)?'mine':String(o)==='0'?'unassigned':'other');
 }
 return out;
}
// Fila guardada no navegador: só números de card, datas e contagens.
function rbJobValid(j){
 const ids=a=>Array.isArray(a)&&a.length<=5000&&a.every(k=>typeof k==='string'&&/^[1-9]\d*$/.test(k))&&new Set(a).size===a.length;
 return !!j&&typeof j==='object'&&['1','2'].includes(j.p)&&ids(j.queue)&&ids(j.check)&&!!j.opts&&/^\d{4}-\d{2}-\d{2}$/.test(j.opts.date||'')&&
  ['total','done','already','skipped'].every(k=>Number.isInteger(j[k])&&j[k]>=0)&&!!j.placed&&typeof j.placed==='object';
}
// </pure:rbRules>
const RB_JOB_KEY='sphubs-rb-fila-v097',RB_GO_KEY='sphubs-rb-retomar-v097';
let rbJob=null;
function rbJobLoad(){try{const j=JSON.parse(localStorage.getItem(RB_JOB_KEY)||'null');return rbJobValid(j)?j:null;}catch{return null;}}
function rbJobSave(){if(rbJob)persistChecked(localStorage,RB_JOB_KEY,{...rbJob,placed:Object.fromEntries(rbPlaced)});}
function rbJobClear(){rbJob=null;try{localStorage.removeItem(RB_JOB_KEY);sessionStorage.removeItem(RB_GO_KEY);}catch{}}
// O que falta enviar: os já aceitos, à espera da conferência do grupo, contam como andados.
function rbTodo(){return rbLeft()-(rbJob?rbJob.check.filter(k=>rbSent.has(k)).length:0);}
function rbLeft(){return rbJob?new Set([...rbJob.queue,...rbJob.check]).size:0;}
const rbSessionLost=()=>!!traffic.snapshot().reload;
function rbPauseError(message,kind='other'){return Object.assign(Error(message),{rbPause:kind});}
function rbReloadText(code=0){const n=code||traffic.snapshot().reload;return 'O CRM recusou a operação'+(n?' (HTTP '+n+')':'')+'. Recarregue a página para continuar de onde parou.';}

// Leitura do prazo atual no servidor quando a gravação ficou sem prova na tela. Só GET.
async function rbSettle(r,p,item,waits=[0,3000,6000,10000]){
 const step=item.steps?.[0]||{},key=String(step.activityId||''),old=String(step.due||''),desired=String(step.desiredDue||'');let state='unknown';
 if(!id(key)||!desired)return state;
 for(const ms of waits){
  if(ms){rbNote='relendo o card no servidor';await wait(ms);}
  if(stopScan||rbSessionLost()||traffic.paused('proof'))break;
  try{
   const j=await readFinancialJSON('/admin/crm_kanban360/opportunity_center/load/'+r.id,{cache:'no-store',timeoutMs:25000},'proof'),b=j.data?.bootstrap,o=b?.opportunity;
   if(!o||id(o.id??o.opportunity_id)!==r.id||id(o.pipeline_id)!==p||id(b.current_staff_id)!==ME_ID)break;
   state=rbServerState(b,{opp:r.id,key,old,desired,owner:ME_ID});
   if(state==='done'||state==='old'&&step.httpStatus)break;
  }catch(e){if(!e.transient)break;}
 }
 rbNote='';
 if(state==='done')rbMarkDone(p,r.id,item,'server_reread');
 return state;
}
function rbMarkDone(p,k,item,mode){
 const step=item.steps[0];
 item.status='done';item.completed=1;delete item.error;delete item.issue;step.writeConfirmed=true;step.confirmationMode=mode;
 rescheduleHistoryChecks.delete(p+':'+k);rbLedgerPut(p,k,String(step.desiredDue).slice(0,10));sanPersist();
}
// Confere em bloco os cards informados e devolve os que já mostram o novo prazo. Só leitura; sem prova, nada muda.
async function rbConfirmBlock(p,ks){
 const done=new Set();if(!ks.length)return done;
 rbNote='conferindo '+ks.length+(ks.length===1?' card':' cards')+' no servidor';syncMini();
 try{
  const got=await crmBlock(p,ks,'proof');
  for(const k of ks){
   const item=sanLog.items.find(i=>i.id===k),step=item?.steps?.[0];
   if(!step||!sanHeld(item)||!blockSaved(got.get(k),{opp:k,key:step.activityId,desired:step.desiredDue,me:ME_ID}))continue;
   rbMarkDone(p,k,item,'server_block');rbJob.check=rbJob.check.filter(v=>v!==k);rbJob.done++;rbJobSave();done.add(k);
  }
 }catch(e){fault('agenda','lote','conferir_bloco','operacional',e,{recoverable:true});if(rbSessionLost())throw rbPauseError(rbReloadText(),'reload');}
 finally{rbNote='';}
 return done;
}
// Fecha o grupo enviado: primeiro em bloco; quem não apareceu com o novo prazo é relido um a um, como antes.
async function rbConfirm(p){
 const ks=[...rbSent.keys()];if(!ks.length)return;
 const done=await rbConfirmBlock(p,ks);let bad=0;
 for(const k of ks){
  const json=rbSent.get(k),item=sanLog.items.find(i=>i.id===k);
  if(!done.has(k)){
   const state=await rbSettle({id:k},p,item,[0,1500,3000,6000]);
   if(state==='done'){rbJob.check=rbJob.check.filter(v=>v!==k);rbJob.done++;rbJobSave();done.add(k);}
   else{item.error='O CRM não confirmou o novo prazo. Confira o card antes de repetir.';sanPersist();bad++;}
  }
  rbSent.delete(k);if(done.has(k))rbBoardCard(k,json);
  if(rbSessionLost())throw rbPauseError(rbReloadText(),'reload');
  if(bad>=2)throw rbPauseError('O CRM não confirmou 2 cards deste grupo. Recarregue a página: eu releio e continuo.','reload');
 }
}
// Espera a pausa de proteção do CRM (429, 503, 403 repetidos), sem perder a fila. Desde a 0.10.3.0 o lote segue com a aba fora da tela.
async function rbCalm(){
 const started=Date.now();
 while(!rbStopRequested&&!stopScan){
  if(rbSessionLost())throw rbPauseError(rbReloadText(),'reload');
  const held=['all','native','due','proof'].some(s=>traffic.paused(s));
  if(!held&&!rbPauseRequested){rbNote='';return;}
  if(held&&Date.now()-started>300000)throw rbPauseError('O CRM continua instável depois de 5 minutos. Retome quando ele voltar.','reload');
  rbNote=rbPauseRequested?'pausado':'CRM instável, continuo em '+traffic.snapshot().waitSeconds+' s';
  syncMini();await wait(250);
 }
}
// Confere um card no servidor e escolhe a data com vaga. Falha passageira: espera e tenta de novo, sem envolver você.
async function rbNext(p,k,row){
 for(let n=0;;n++){
  await rbCalm();if(rbStopRequested||stopScan)return null;
  try{
   const x=await rbReadServer(row,p);rbPlaced.delete(k);rbAssign({pipeline:p,items:[x]});
   if(x.ok)rbPlaced.set(k,x.date);return x;
  }catch(e){
   const kind=rbFaultKind(e.message,{transient:!!e.transient,session:rbSessionLost(),denied:!!currentExecution?.denied});
   if(kind==='card')return {id:k,name:row.name,read:false,ok:false,reason:e.message};
   if(kind==='reload')throw rbPauseError(rbReloadText(+(e.message.match(/HTTP (\d{3})/)||[])[1]||0),'reload');
   if(n>=3)throw rbPauseError('O CRM não respondeu depois de 4 tentativas. Recarregue a página para continuar de onde parou.','reload');
   rbNote='CRM lento, tentando de novo';await wait(2000*(n+1));
  }
 }
}
function rbLogItem(x){
 const fresh={id:x.id,name:x.name,status:'pending',total:1,completed:0,steps:[{kind:'reschedule',activityId:x.key||'',due:x.oldDue||'',desiredDue:x.desired||''}]};
 const i=sanLog.items.findIndex(v=>v.id===x.id);if(i<0)sanLog.items.push(fresh);else sanLog.items[i]=fresh;return fresh;
}
// Cards que ficaram sem prova antes da pausa: relê no servidor. Salvo = conta; prazo antigo no servidor = volta para a fila.
async function rbRecheck(p){
 {const log=currentSanLog();if(log.mode==='batch_reschedule'&&log.pipeline===p&&Array.isArray(log.items)){sanLog=log;await rbConfirmBlock(p,rbJob.check.filter(k=>sanHeld(log.items.find(i=>i.id===k))));}}
 for(const k of [...rbJob.check]){
  const log=currentSanLog(),item=log.mode==='batch_reschedule'&&log.pipeline===p?log.items?.find(i=>i.id===k):null;
  if(!item||!sanHeld(item)){rbJob.check=rbJob.check.filter(v=>v!==k);rbJobSave();continue;}
  sanLog=log;const row=rows.find(v=>v.id===k)||{id:k};await rbCalm();if(rbStopRequested||stopScan)return;
  const state=await rbSettle(row,p,item,[0,3000]);
  if(rbSessionLost()||currentExecution?.denied)throw rbPauseError(rbReloadText(),'reload');
  if(state==='done')rbJob.done++;
  // Recusado, ou página recarregada mais de 1 min depois do envio.
  else if(state==='old'&&(item.steps[0].httpStatus||rbJob.pageAt!==rbPageAt)){item.status='skipped';item.error='O CRM não gravou'+(item.steps[0].httpStatus?' (HTTP '+item.steps[0].httpStatus+')':'')+': o prazo antigo continua no servidor. Voltou para a fila.';rescheduleHistoryChecks.delete(p+':'+k);rbPlaced.delete(k);sanPersist();if(!rbJob.queue.includes(k))rbJob.queue.unshift(k);}
  else continue; // continua em Pendências, sem repetir
  rbJob.check=rbJob.check.filter(v=>v!==k);rbJobSave();
 }
}
async function rbRun(){
 if(!rbJob||!rbLeft())throw Error('Nenhum reagendamento para continuar.');
 if(scanning||busy||!navigator.locks?.request)throw Error('Aguarde a operação atual ou verifique a trava entre abas.');
 if(activePipeline()!==rbJob.p)throw Error('Abra o funil '+(rbJob.p==='1'?'Comercial':'Renovações')+' para continuar.');
 if(rbSessionLost())throw Error(rbReloadText());
 const issue=compatibilityProblem();if(issue)throw Error(issue);
 ensureBoardIdle();scan();sanGuard();
 // Depois de recarregar, o Kanban volta só com a primeira página: carrega o resto sozinho se faltar card da fila.
 if(rbJob.queue.some(k=>!liveMarkMap().has(k))&&paginationButtons(paginationBoard()).length){
  await loadFullBoard();if(!lastLoad?.completed)throw Error('O carregamento do Kanban parou antes do fim. Clique em Retomar para tentar de novo.');scan();
 }
 await rbUnpaused();
 const p=rbJob.p,settings=JSON.stringify(rbOptions());let stop=null;
 await executionLock(async lock=>{
  if(!lock)throw Error('Outra aba está executando.');ensureBoardIdle();sanGuard();
  const prior=lastScan,started=Date.now(),wasOpen=!body.hidden,stopLabel=followGlobalStop.textContent;
  scanning=true;rbRunning=true;rbStopRequested=false;rbPauseRequested=false;stopScan=false;pauseScan=false;pausedAt=0;pausedTotal=0;scanStarted=started;popupAllowed=autoPopup.checked;popupLimit=+popupCap.value;popupClosed=0;
  lastScan={requested:rbLeft(),read:0,manualPauses:0,manualResumes:0};rbStarted=started;rbStartLeft=rbLeft();
  if(wasOpen)toggle.click();rescheduleActive=true;followGlobalStop.hidden=false;rbPauseButton.hidden=false;rbPauseButton.textContent='Pausar lote';quickSync();
  rbSent.clear();rbBlock.clear();rbUserOk=false;
  delete rbJob.reason;delete rbJob.kind;let bad=0;const again=new Set();
  const count=()=>{lastScan.read=rbStartLeft-rbTodo();updateProgress();syncMini();};
  const drop=(k,field)=>{rbJob.queue=rbJob.queue.filter(v=>v!==k);if(field)rbJob[field]++;rbJobSave();count();};
  const skip=(k,x,reason)=>{const i=rbLogItem({id:k,name:x?.name||rows.find(v=>v.id===k)?.name||'',key:x?.key,oldDue:x?.oldDue,desired:x?.desired});i.status='skipped';i.error=reason;rbPlaced.delete(k);sanPersist();drop(k,'skipped');};
  try{
   scanContext='Reagendamento em lote · conferindo os cards da pausa';
   if(rbJob.check.length)await rbRecheck(p);
   replaceSanLog({pipeline:p,mode:'batch_reschedule',startedAt:new Date(started).toISOString(),items:[]});
   while(rbJob.queue.length){
    await rbCalm();
    if(rbStopRequested||stopScan){stop={kind:'user',text:'Parado por você.'};break;}
    if(activePipeline()!==p){stop={kind:'other',text:'O funil mudou.'};break;}
    if(JSON.stringify(rbOptions())!==settings){stop={kind:'other',text:'A configuração mudou.'};break;}
    const k=rbJob.queue[0],row=rows.find(v=>v.id===k);
    followGlobalStop.textContent='Parar lote ('+(rbStartLeft-rbTodo()+1)+'/'+rbStartLeft+')';scanContext='Reagendamento em lote · '+(rbStartLeft-rbTodo()+1)+'/'+rbStartLeft+' · #'+k;syncMini();
    if(!row||!liveMarkMap().has(k)){skip(k,null,'Card não está no Kanban carregado (filtro, etapa ou responsável mudou).');continue;}
    if(cardBlocked(p,k)){skip(k,null,'Pendência de execução neste card. Confira em Pendências.');continue;}
    await rbWarm(p);
    const x=await rbNext(p,k,row);
    if(!x)continue; // parada pedida durante a espera
    if(!x.ok){if(x.read&&x.desired&&x.desired===x.oldDue)drop(k,'already');else skip(k,x,x.reason);continue;}
    const item=rbLogItem(x);sanPersist();
    await rbOne(row,p,x,item);const step=item.steps[0];
    if(item.status==='done'){bad=0;drop(k,'done');continue;}
    if(rbSent.has(k)){bad=0;rbJob.check.push(k);drop(k);if(rbSent.size>=RB_GROUP)await rbConfirm(p);continue;}
    const lost=rbSessionLost()||!!currentExecution?.denied||!!step.httpStatus;
    if(sanHeld(item)){ // enviado, mas o servidor não confirmou: fica a conferir, sem repetir
     rbJob.check.push(k);drop(k);
     if(lost)throw rbPauseError(rbReloadText(step.httpStatus),'reload');
     if(++bad>=2)throw rbPauseError('O CRM não confirmou 2 cards seguidos. Recarregue a página: eu releio os dois e continuo.','reload');
     continue;
    }
    rbPlaced.delete(k);
    if(/^Dia sem vaga/.test(item.error||'')&&!again.has(k)){again.add(k);sanLog.items=sanLog.items.filter(v=>v!==item);sanPersist();continue;}
    if(!step.notSent){drop(k,'skipped');continue;}
    // Nada foi enviado neste card.
    if(lost)throw rbPauseError(rbReloadText(),'reload');
    if(stopScan||rbStopRequested)continue; // a parada é tratada no começo da volta
    if(!again.has(k)){again.add(k);rbJob.queue=[...rbJob.queue.filter(v=>v!==k),k];rbJobSave();if(++bad>=3)throw rbPauseError('3 cards seguidos falharam antes do envio. Recarregue a página para continuar.','reload');continue;}
    drop(k,'skipped');
   }
   if(!stop&&rbJob.queue.length&&(rbStopRequested||stopScan))stop={kind:'user',text:'Parado por você.'};
   await rbConfirm(p);
  }catch(e){stop={kind:e.rbPause||(rbFaultKind(e.message,{session:rbSessionLost(),denied:!!currentExecution?.denied})==='card'?'other':'reload'),text:e.message};
   // O que o CRM já tinha aceitado antes da pausa é conferido agora, se a sessão ainda responde.
   if(rbSent.size&&!rbSessionLost())try{await rbConfirmBlock(p,[...rbSent.keys()]);}catch{}
  }
  finally{
   rbSent.clear();rbBlock.clear();
   const processed=rbStartLeft-rbLeft();
   if(sanLog?.mode==='batch_reschedule'){
    sanLog.finishedAt=new Date().toISOString();if(stop)sanLog.stoppedReason=stop.text;
    sanLog.lastRun={elapsedSeconds:Math.round((Date.now()-started)/1000),elapsedMs:Date.now()-started,cards:rbStartLeft,processed,avgMsPerCard:Math.round((Date.now()-started)/Math.max(1,processed))};
    try{sanPersist();}catch(e){fault('saneamento','registro','gravar_pendencia','critica',e,{recoverable:true});}
   }
   lastScan=prior;scanning=false;rbRunning=false;rbStopRequested=false;rbPauseRequested=false;rbNote='';rescheduleActive=false;followGlobalStop.hidden=true;followGlobalStop.textContent=stopLabel;stopScan=false;pauseScan=false;pausedAt=0;popupAllowed=false;scanContext='';rbPauseButton.hidden=true;
   rbFinish(stop,p);
  }
 });
}
let rbStarted=0,rbStartLeft=0;
function rbSummary(j){return j.done+' reagendados'+(j.already?' · '+j.already+' já estavam na data':'')+(j.skipped?' · '+j.skipped+' pulados':'')+(j.check.length?' · '+j.check.length+' a conferir':'');}
function rbFinish(stop,p){
 const j=rbJob;for(const k of [...boardSelection])if(boardPid===p&&!j.queue.includes(k))boardSelection.delete(k);
 rbLast={text:rbSummary(j),stop:stop?.text||''};
 // Sem parada e só com cards a conferir: a fila acabou; eles ficam em Pendências, mas podem ser relidos pelo mesmo botão.
 if(stop||j.check.length){j.kind=stop?.kind||'reload';j.reason=stop?.text||'O CRM não confirmou '+j.check.length+' card(s). Os demais foram concluídos.';j.pageAt=rbPageAt;try{rbJobSave();}catch{}}
 else{rbJobClear();rbPlaced.clear();}
 if(body.hidden)toggle.click();
 try{if(!drawer()){scan();if(rbUI.source==='due'||!boardSelection.size)dueLoad();}}catch{}
 try{syncBoardMarks();}catch{}
 showTab('resched');sanRenderResults();quickSync();syncMini();
 say((stop?'Reagendamento pausado: '+stop.text+' ':'Reagendamento concluído: ')+rbSummary(j)+(stop?' · faltam '+rbLeft():'')+'.');
}
let rbLast=null;
// Antes de pegar a trava: a pausa de proteção pode ter sobrado de antes da recarga.
async function rbUnpaused(){
 const end=Date.now()+300000;
 while(traffic.paused('all')||traffic.paused('native')||traffic.paused('due')){
  if(rbSessionLost())throw Error(rbReloadText());
  if(Date.now()>end)throw Error('O CRM continua em pausa de proteção. Tente de novo em alguns minutos.');
  say('CRM em pausa de proteção. O reagendamento começa sozinho em '+traffic.snapshot().waitSeconds+' s.');await wait(500);
 }
}
function rbChosen(){
 const p=activePipeline(),live=liveMarkMap(),q=overdueQueue;
 const ids=rbUI.source==='marks'?boardPid===p?[...boardSelection]:[]:q?.p===p?[...q.picked]:[];
 const due=k=>{const raw=norm((live.get(k)?.closest('.crm360-card')||live.get(k))?.getAttribute('data-next-due-at')).split(/[ T]/);return structuredSlot(raw[0],raw[1]||'00:00');};
 return ids.filter(k=>live.has(k)).map(k=>({id:k,name:'',read:true,include:true,oldDue:due(k)})).sort((a,b)=>(a.oldDue||'9').localeCompare(b.oldDue||'9')||+a.id- +b.id);
}
// Previsão por dia com o que está no Kanban. As datas finais saem na hora, card a card.
function rbPreview(){
 const items=rbChosen(),plan={pipeline:activePipeline(),items};let error='';
 try{rbAssign(plan);}catch(e){error=e.message;}
 const days=new Map();for(const x of items)if(x.ok)days.set(x.date,(days.get(x.date)||0)+1);
 return {items,error,days:[...days].sort(([a],[b])=>a.localeCompare(b)),bad:items.filter(x=>!x.ok)};
}
const rbDay=d=>['dom','seg','ter','qua','qui','sex','sáb'][new Date(d+'T12:00:00').getDay()]+' '+d.slice(8,10)+'/'+d.slice(5,7);
async function rbStart(){
 ensureBoardIdle();scan();sanGuard();
 if(rbLeft())throw Error('Há um reagendamento pausado. Retome ou descarte antes de começar outro.');
 const v=rbPreview();if(v.error)throw Error(v.error);if(!v.items.length)throw Error('Nenhum card escolhido.');if(!v.days.length)throw Error(v.bad[0]?.reason||'Confira a data.');
 const n=v.items.length,o=rbOptions(),last=v.days[v.days.length-1][0];
 if(!confirm('Reagendar '+n+(n===1?' card':' cards')+' a partir de '+rbDay(o.date)+(o.cap?', até '+o.cap+' por dia':'')+'?\n\nÚltimo dia previsto: '+rbDay(last)+'. Só o prazo muda, sem novo atendimento.\nPode usar outra aba enquanto isso; só não feche esta. Você pode pausar ou parar quando quiser.'))return;
 rbPlaced.clear();rbSavePrefs();
 rbJob={p:activePipeline(),queue:v.items.map(x=>x.id),check:[],opts:rbJobOpts(),total:n,done:0,already:0,skipped:0,placed:{},at:Date.now()};
 rbJobSave();await rbGo();
}
function rbJobOpts(){const u=rbUI;return {date:u.date.value,cap:u.cap.value,timeMode:u.timeMode.value,time:u.time.value,weekend:u.weekend.checked,existing:u.existing.checked,mineOnly:u.mineOnly.checked};}
async function rbGo(){try{await rbRun();}catch(e){if(rbJob&&!rbRunning&&!rbJob.reason){rbJob.kind=rbSessionLost()?'reload':'other';rbJob.reason=e.message;rbJob.pageAt=rbPageAt;try{rbJobSave();}catch{}}rbRender();throw e;}}
async function rbResume(){
 const saved=rbJobLoad();if(!saved){rbJobClear();rbRender();throw Error('Nenhum reagendamento pausado.');}
 if(drawer()&&!hasOtherModal()){const r={id:drawerIdentity(drawer())[0]||''};if(r.id&&saved.p===activePipeline()&&noDraft(drawer()))one('header .crm360-occ-close[data-crm360-close-opportunity-center]',drawer())?.click();for(let n=0;drawer()&&n<30;n++)await wait(100);}
 rbJob=saved;rbPlaced.clear();for(const [k,day] of Object.entries(saved.placed))if(id(k)&&validDay(day))rbPlaced.set(k,day);
 rbApply(saved.opts);rbUI.date.value=saved.opts.date>=followDate(0)?saved.opts.date:followDate(1);
 await rbGo();
}
function rbDiscard(){if(!confirm('Descartar o que falta ('+rbLeft()+' cards)? O que já foi reagendado continua valendo.'))return;rbJobClear();rbPlaced.clear();rbLast=null;try{scan();dueLoad();}catch{}rbRender();syncMini();say('Fila descartada. Nada foi alterado no CRM.');}
function rbReload(){try{sessionStorage.setItem(RB_GO_KEY,String(Date.now()));}catch{}location.reload();}
// Liberar em Pendências um card do lote tira a trava dele e o lote continua sozinho.
function rbReleased(p,k){
 const j=rbJobLoad();if(!j||j.p!==p||!j.check.includes(k))return;
 rbJob=j;j.check=j.check.filter(v=>v!==k);j.done++;rbPlaced.clear();for(const [a,d] of Object.entries(j.placed))rbPlaced.set(a,d);
 if(!rbLeft()){rbJobClear();rbPlaced.clear();syncMini();return;}
 rbJobSave();setTimeout(()=>rbResume().catch(e=>say('Reagendamento pausado: '+e.message)),300);
}
// Ao abrir a página com fila pausada: mostra o Retomar. Se a recarga veio do botão, continua sozinho quando o Kanban estiver pronto.
async function rbBoot(){
 rbJob=rbJobLoad();if(!rbJob)return;
 let auto=false;try{const at=+sessionStorage.getItem(RB_GO_KEY)||0;auto=at>0&&Date.now()-at<600000;sessionStorage.removeItem(RB_GO_KEY);}catch{}
 for(let n=0;n<120&&!(activePipeline()===rbJob?.p&&liveMarkMap().size&&!compatibilityProblem());n++)await wait(500);
 if(!rbJob||activePipeline()!==rbJob.p||!liveMarkMap().size||rbRunning||scanning||drawer())return;
 if(body.hidden)toggle.click();try{scan();}catch{}showTab('resched');
 if(auto){say('Página recarregada. Continuando o reagendamento…');await wait(800);try{await rbResume();}catch(e){say('Reagendamento pausado: '+e.message);}}
}
function rbMiniText(){
 if(rbRunning){const left=rbTodo(),did=rbStartLeft-left,min=did>1?Math.ceil((Date.now()-rbStarted)/did*left/60000):0;return 'Reagendando '+Math.min(did+1,rbStartLeft)+' de '+rbStartLeft+(rbNote?' · '+rbNote:min?' · faltam ~'+min+' min':'');}
 return rbJob&&rbLeft()?'Reagendamento pausado · faltam '+rbLeft()+' · retomar ›':'';
}
function rbRefresh(){
 if(!rbUI)return;const u=rbUI,p=activePipeline(),j=rbJob&&rbLeft()&&!rbRunning?rbJob:null;
 u.state.hidden=!j;u.setup.hidden=!!j;
 if(j){
  const n=rbLeft(),reload=j.kind==='reload';
  u.stateTitle.textContent='Pausado · faltam '+j.queue.length+' de '+j.total+(j.check.length?' · '+j.check.length+' para conferir':'');u.stateText.textContent=j.reason||'A fila ficou guardada.';
  u.stateSub.textContent=rbSummary(j)+'.'+(j.p!==p?' Abra o funil '+(j.p==='1'?'Comercial':'Renovações')+' para continuar.':'');
  // Depois da recarga a sessão está em dia: aí o botão principal passa a ser Retomar.
  const needs=reload&&(rbSessionLost()||j.pageAt===rbPageAt);
  u.reload.hidden=!needs;u.resume.hidden=needs;u.resume.textContent='Retomar ('+n+')';u.resume.disabled=scanning||busy||j.p!==p;
  return;
 }
 const v=DEFAULTS[p]?rbPreview():{items:[],days:[],bad:[],error:''},n=v.items.length,q=overdueQueue?.p===p?overdueQueue:null;
 u.srcDue.textContent='Meus atrasados ('+(q?q.picked.size:0)+')';u.srcMarks.textContent='Marcados no Kanban ('+(boardPid===p?boardSelection.size:0)+')';
 u.srcDue.setAttribute('aria-pressed',String(u.source!=='marks'));u.srcMarks.setAttribute('aria-pressed',String(u.source==='marks'));
 u.srcDue.classList.toggle('primary',u.source!=='marks');u.srcMarks.classList.toggle('primary',u.source==='marks');
 u.count.textContent=!DEFAULTS[p]?'Abra o Kanban de um funil':n?n+(n===1?' card':' cards')+' para reagendar':u.source==='marks'?'Nenhum card marcado no Kanban':q?.items.some(x=>dueSelectable(x)&&dueAuto(x))?'Nenhum card marcado em Escolher cards':'Nenhum atrasado seu fora da cadência';
 u.info.textContent=v.error||(v.days.length?'Previsão: '+v.days.slice(0,8).map(([d,c])=>rbDay(d)+' · '+c).join('  |  ')+(v.days.length>8?'  |  … até '+rbDay(v.days[v.days.length-1][0]):''):n?v.bad[0]?.reason||'':'');
 if(dueAsking&&u.source!=='marks')u.info.textContent='Conferindo no CRM quais atrasados são seus…';
 else if(dueAskError&&u.source!=='marks'&&!v.error)u.info.textContent=(u.info.textContent?u.info.textContent+' · ':'')+'Não consegui conferir todos os responsáveis: '+dueAskError;
 u.info.className=v.error||n&&!v.days.length?'warn':'muted';
 let more=0;try{more=paginationButtons(paginationBoard()).length;}catch{}
 u.more.hidden=!more||u.source==='marks';
 u.exec.disabled=scanning||busy||dueAsking&&u.source!=='marks'||!n||!v.days.length||!!v.error;u.exec.textContent=n?'Reagendar '+(n===1?'1 card':n+' cards'):'Reagendar';
 u.timeRow.hidden=u.timeMode.value==='keep';u.mineOnly.disabled=!u.existing.checked||!+u.cap.value;
 u.pickBox.hidden=u.source==='marks';
}
const rbPageAt=Date.now();
function rbRender(){
 if(!rbUI)return;const p=activePipeline();
 // Abrir a tela conta os vencidos do Kanban carregado e confere no CRM, em bloco, quais são seus (com ou sem a tag).
 if(!rbRunning&&!scanning&&DEFAULTS[p]&&rbUI.source!=='marks'&&(pid!==p||overdueQueue?.p!==p||overdueQueue.today!==followDate(0)))try{if(pid!==p||!rows.length)scan();dueLoad();}catch{}
 dueRender();rbRenderResults();rbRefresh();
 if(!dueAskError&&!body.hidden&&rbUI.source!=='marks'&&overdueQueue?.p===p&&!(rbJob&&rbLeft()))dueAsk(p);
}
function rbRenderResults(){
 if(!rbUI)return;const u=rbUI;u.result.replaceChildren();const log=sanLog;
 if(rbLast)el('p',rbLast.text+'.',u.result,'muted');
 if(!log?.items?.length||log.mode!=='batch_reschedule'){if(!rbLast)el('p','Nenhum lote executado ainda.',u.result,'muted');return;}
 const labels={done:'Reagendado e conferido',already_done:'Já estava no novo prazo (nada enviado)',uncertain:'Conferir no CRM (não repita)',writing:'Gravação incerta (não repita)',pending:'Não iniciado',skipped:'Pulado (nada enviado)',manual_review:'Conferido manualmente'};
 const fmt=s=>/^\d{4}-/.test(s||'')?dm(s.slice(0,10))+' '+s.slice(11,16):'?',rank=i=>['done','already_done'].includes(i.status)?1:0;
 for(const i of [...log.items].sort((a,b)=>rank(a)-rank(b))){const card=el('div',undefined,u.result,'sanItem');const st=i.steps?.[0]||{};el('strong',(sanReportName(i,log.pipeline)||'Nome não carregado')+' #'+i.id,card);el('p',(labels[i.status]||i.status)+(st.desiredDue?' · '+fmt(st.due)+' → '+fmt(st.desiredDue):''),card,rank(i)?'good':'muted');if(i.error)el('p',i.error,card,'warn');if(!rank(i))btn(card,'Abrir card #'+i.id,()=>sanOpenReport(i,log.pipeline));}
}
{
 const v=views.resched,u={source:'due'};
 // Fila pausada: um botão para continuar.
 u.state=el('div',undefined,v,'section');u.state.hidden=true;u.stateTitle=el('p','',u.state,'sanCount');u.stateText=el('p','',u.state,'warn');u.stateText.setAttribute('role','status');u.stateSub=el('p','',u.state,'muted');
 const sr=el('div',undefined,u.state,'row');u.reload=btn(sr,'Recarregar e continuar',rbReload);u.reload.classList.add('primary');u.resume=btn(sr,'Retomar',rbResume);u.resume.classList.add('primary');btn(sr,'Descartar o que falta',rbDiscard);
 // Tela única: quais cards, a partir de quando, quantos por dia e o botão.
 u.setup=el('div',undefined,v,'section');
 const src=el('div',undefined,u.setup,'row');u.srcDue=btn(src,'Meus atrasados',myOverdue);u.srcMarks=btn(src,'Marcados no Kanban',()=>{rbUI.source='marks';rbRender();});
 u.count=el('p','',u.setup,'sanCount');
 const main=el('div',undefined,u.setup,'row');
 u.date=field(main,'A partir de','date');u.date.value=followDate(1);u.date.min=followDate(0);u.date.max=followDate(FOLLOW_MAX_DAYS);
 u.cap=field(main,'Máximo por dia','select',[['0','Sem limite'],['3','3'],['5','5'],['8','8'],['10','10'],['15','15'],['20','20'],['30','30']]);u.cap.value='10';
 u.info=el('p','',u.setup,'muted');
 u.exec=btn(u.setup,'Reagendar',rbStart);u.exec.classList.add('primary');
 u.more=btn(u.setup,'Há mais cards no Kanban: carregar todos e contar de novo',async()=>{await loadFullBoard();myOverdue();});u.more.hidden=true;
 btn(wallet,'Reagendar meus atrasados',myOverdue);btn(wallet,'Meus sem compromisso → agenda',myNoAppointment);
 const pick=el('details',undefined,u.setup);u.pickBox=pick;el('summary','Escolher cards',pick);
 u.dueInfo=el('p','',pick,'muted');u.dueTools=el('div',undefined,pick);u.dueTools.hidden=true;
 const df=el('div',undefined,u.dueTools,'row');
 u.dueWho=field(df,'Mostrar','select',[['free','Meus fora da cadência'],['mine','Todos os meus (inclui cadência)'],['unknown','Sem responsável identificado'],['all','Todos os vencidos']]);
 u.dueMin=field(df,'Atraso mínimo','select',[['0','Qualquer atraso'],['1','1 dia ou mais'],['3','3 dias ou mais'],['7','7 dias ou mais'],['15','15 dias ou mais'],['30','30 dias ou mais']]);
 u.dueWho.onchange=u.dueMin.onchange=()=>dueRender();
 const dr=el('div',undefined,u.dueTools,'row');btn(dr,'Marcar os da lista',()=>duePick(true));btn(dr,'Desmarcar os da lista',()=>duePick(false));
 u.dueList=el('div',undefined,pick,'sanList');u.dueList.style.maxHeight='220px';
 const fl=el('label',undefined,u.dueTools);u.dueFocus=el('input',undefined,fl);u.dueFocus.type='checkbox';fl.append(document.createTextNode(' Destacar no Kanban (esmaece os demais)'));
 u.dueFocus.onchange=()=>{try{applyDueFocus();}catch(e){say(e.message);}};
 u.lookupDue=btn(pick,'Identificar responsáveis',lookupOverdue);
 const cfg=el('details',undefined,u.setup);u.cfg=u.setup;el('summary','Mais opções',cfg);
 u.timeMode=field(cfg,'Horário','select',[['keep','Manter o horário de cada compromisso'],['fixed','Usar um horário fixo']]);
 u.timeRow=el('div',undefined,cfg);u.time=field(u.timeRow,'Horário fixo','time');u.time.value='09:00';
 const check=(text,on)=>{const l=el('label',undefined,cfg),c=el('input',undefined,l);c.type='checkbox';c.checked=on;l.append(document.createTextNode(' '+text));return c;};
 u.weekend=check('Pular sábado, domingo e feriados nacionais de data fixa',true);
 u.existing=check('No máximo por dia, contar o que já está agendado em cada dia',true);
 u.mineOnly=check('Contar só os cards com a tag Caio',false);
 const res=el('details',undefined,v,'section');el('summary','Último lote',res);u.result=el('div',undefined,res,'sanList');
 rbUI=u;
 try{rbApply(JSON.parse(localStorage.getItem(RB_PREFS_KEY)||'{}')||{});}catch{}
 u.cap.addEventListener('change',()=>{u.capTouched=true;});
 for(const e of [u.date,u.time,u.timeMode,u.cap,u.weekend,u.existing,u.mineOnly])e.addEventListener('change',()=>{rbSavePrefs();rbRefresh();});
 btn(boardBox,'Reagendar os marcados',()=>{checkedBoardSelection();rbUI.source='marks';showTab('resched');}).classList.add('primary');
}

