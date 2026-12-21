// 0.9.7.0: Reagendar em lote com um botão. Escolha a data e o máximo por dia, confirme uma vez e ele roda todos em sequência.
// Por baixo, cada card continua sendo conferido: leitura no servidor -> data com vaga -> modal nativo do CRM -> prova da gravação.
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
// Lê os vencidos do Kanban carregado (sem consultar o CRM) e já deixa marcados os seus fora da cadência.
function dueLoad(){
 const p=pid,items=dueItems(p),old=overdueQueue&&overdueQueue.p===p&&overdueQueue.today===followDate(0)?overdueQueue:null;
 const picked=new Set(items.filter(x=>dueSelectable(x)&&(old?.items.some(y=>y.id===x.id)?old.picked.has(x.id):dueAuto(x))).map(x=>x.id));
 overdueQueue={p,today:followDate(0),items,picked};
}
function myOverdue(){
 ensureBoardIdle();if(!DEFAULTS[activePipeline()])throw Error('Abra o Kanban de um funil para ler os vencidos.');scan();sanGuard();
 rbUI.source='due';dueLoad();showTab('resched');applyDueFocus();
}
function dueRender(){
 const u=rbUI,q=overdueQueue;if(!u)return;u.dueList.replaceChildren();
 if(!q||q.p!==activePipeline()){u.dueInfo.textContent='Os vencidos do Kanban carregado aparecem aqui. Os de outros responsáveis não entram.';u.dueTools.hidden=true;return;}
 for(const k of [...q.picked])if(!q.items.some(x=>x.id===k&&dueSelectable(x)))q.picked.delete(k);
 const mine=q.items.filter(x=>x.owner==='mine'),unknown=q.items.filter(x=>!x.owner),others=q.items.length-mine.length-unknown.length;
 const inCad=mine.filter(x=>x.cad).length,blocked=mine.filter(x=>x.blocked).length;
 u.dueInfo.textContent=mine.length+' vencidos seus: '+(mine.length-inCad)+' fora da cadência e '+inCad+' em cadência (não marcados)'+(blocked?' · '+blocked+' com pendência':'')+'. '+others+' de outros · '+unknown.length+' sem responsável identificado.';
 u.dueTools.hidden=false;u.lookupDue.hidden=!unknown.length;u.lookupDue.textContent='Identificar o responsável de '+unknown.length+' vencidos (só leitura)';
 const shown=dueVisible(q),label={mine:'Seu',other:'Outro responsável',unassigned:'Sem responsável','':'Responsável não identificado'};
 for(const x of shown){
  const card=el('div',undefined,u.dueList,'sanItem'),l=el('label',undefined,card),cb=el('input',undefined,l);cb.type='checkbox';
  cb.checked=q.picked.has(x.id);cb.disabled=!dueSelectable(x);cb.setAttribute('aria-label','Selecionar vencido '+x.id);
  cb.onchange=()=>{if(cb.checked)q.picked.add(x.id);else q.picked.delete(x.id);rbRefresh();};
  l.append(document.createTextNode(' '+x.name+' #'+x.id));
  el('p',(x.late!=null?'Vencido há '+x.late+(x.late===1?' dia':' dias'):'Vencido')+(x.day?' ('+dm(x.day)+')':'')+' · '+(x.blocked?'pendência de execução':label[x.owner]||label[''])+(x.src==='kanban'?' (pelo card)':x.src==='tag'?' (pela tag Caio)':'')+(x.cad?' · em cadência: reagendar aqui tira o card do ritmo':''),card,x.blocked||x.cad||x.owner&&x.owner!=='mine'?'warn':'muted');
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
async function lookupOverdue(){
 ensureBoardIdle();scan();sanGuard();
 const p=pid,live=liveMarkMap(),list=rows.filter(r=>r.state==='overdue'&&live.has(r.id)&&!dueOwner(p,r.id,live.get(r.id)).owner);
 if(driveBusy||renewJob)throw Error('Aguarde a leitura atual.');
 if(!list.length){myOverdue();say('Todos os vencidos carregados já têm responsável identificado.');return;}
 await sanSession(list,async()=>{
  for(const r of list){
   assertScan();if(p!==activePipeline())throw Error('O funil mudou.');
   const b=await rbLoadJSON(r,p),o=b.opportunity;
   rememberCard({key:p+':'+r.id,owner:id(o.owner_id)===ME_ID?'Meu':'Outro',next:driveDate(b.next_activity?.due_at)},driveTime());
   rbUI.dueInfo.textContent='Conferindo responsáveis · '+(++lastScan.read)+' de '+list.length;
   updateProgress();
  }
 });
 myOverdue();
}
async function rbReadServer(r,p){
 const b=await rbLoadJSON(r,p),o=b.opportunity,a=b.next_activity;
 if(id(o.owner_id)!==ME_ID||o.won_at||o.lost_at||!['open','aberto'].includes(fold(o.status)))throw Error('Card fora da sua carteira aberta.');
 const key=id(a?.id??a?.activity_id),stageId=id(o.stage_id);
 const parts=norm(a?.due_at).split(/[ T]/),oldDue=structuredSlot(parts[0],parts[1]);
 if(!key||key==='0'||!stageId||!oldDue||parts.length!==2||a.completed_at||
   [a.id,a.activity_id].some(v=>v!=null&&id(v)!==key)||a.opportunity_id!=null&&id(a.opportunity_id)!==r.id||
   [a.owner_id,a.assigned_to,a.staff_id].some(v=>v!=null&&id(v)!==ME_ID)||
   r.stage!=='?'&&r.stage!==stageId)throw Error('Atividade, etapa ou prazo sem confirmação. Confira pelo card.');
 const j=await readFinancialJSON('/admin/crm_kanban360/opportunity_center/timeline/'+r.id+'?page=1&limit=20&type=all_records&sort=newest',{},'due');
 const t=j.data||j;
 if(!Array.isArray(t.items)||[t.opportunity_id,j.opportunity_id,...t.items.map(i=>i?.opportunity_id)].some(v=>v!=null&&id(v)!==r.id)||
    Number(t.counts?.activity_pending)!==1||Number(t.counts?.activity_overdue)>1)throw Error('Histórico sem confirmação de uma única pendência. Confira pelo card.');
 const current=liveMarkMap().get(r.id);
 if(!current||current.dataset.nextDueAt&&driveDate(current.dataset.nextDueAt)!==driveDate(a.due_at))throw Error('Prazo mudou no Kanban.');
 if(r.state==='overdue'&&(driveDate(a.due_at)>=driveTime()||Number(t.counts.activity_overdue)!==1))throw Error('Vencimento não confirmado pelo servidor.');
 return {id:r.id,name:r.name,read:true,ok:false,include:true,key,oldDue,stageId,server:true,
  title:norm(a.title||a.subject),link:id(a.interaction_id)};
}
// Fecha pelo X nativo. Se o CRM pedir descarte: "Continuar editando", nunca descartar.
let rbOpenOn=null; // card que a troca direta já deixou aberto na Central
async function rbClose(r,step,deadline,next=null){if(await rbSwitch(r,next,step,deadline)){step.closeDiagnostic='switched_to_next';return;}rbOpenOn=null;const t=Date.now();await rescheduleCloseForProof(r,step,deadline);step.closeMs=Date.now()-t;step.closeDiagnostic='closed_normally';}
// 0.6.9.6.0: troca direta. Só com o formulário limpo, sem modal e sem histórico pendente; senão devolve false (fecha pelo X).
// O clique é o mesmo do Kanban: o CRM chama a própria abertura da Central, que pede confirmação se houver alteração.
async function rbSwitch(r,next,step,deadline){
 if(!next?.row||!next.x||rbPauseRequested||rbStopRequested||stopScan)return false;
 const p=activePipeline();let d,n;
 try{d=verifyDrawer(r);n=rescheduleNative(d,r);}catch{return false;}
 const clean=()=>rescheduleFormClean(n,d)&&!busyInside(d)&&!hasOtherModal()&&!rescheduleUnsavedPresent()&&!rescheduleModal()&&!rescheduleHistoryPending(p,r.id);
 if(!clean()||cardBlocked(p,next.x.id,{ignoreSan:true})||!followValid(next.x.date,next.x.time))return false;
 const a=liveCard(next.row);if(!a)return false;
 assertScan();if(verifyDrawer(r)!==d||!clean()||liveCard(next.row)!==a||rbPauseRequested||rbStopRequested)return false;
 const t=Date.now();step.switchClicked=true;a.click();
 const unsaved=()=>{if(!rescheduleUnsavedPresent())return;step.discardWarning=true;throw Error('CRM pediu confirmação de descarte ao trocar de card.');};
 try{
  await until(()=>{unsaved();const dd=drawer();if(!dd)throw Error('A Central fechou durante a troca de card.');return drawerIdentity(dd).includes(r.id)?null:true;},'sair do card anterior',0,deadline);
  await until(()=>{unsaved();return readyCard(next.row);},'próximo card e histórico estabilizarem',700,deadline);
  verifyDrawer(next.row);
 }catch(e){
  if(step.discardWarning){step.keepEditing='not_clicked';const m=rescheduleUnsavedModal(),b=rescheduleKeepButton(m);if(b){assertScan();b.click();step.keepEditing='clicked';const end=Math.min(deadline,Date.now()+3000);while(rescheduleUnsavedPresent()&&Date.now()<end){await wait(100);}if(!rescheduleUnsavedPresent())step.keepEditing='confirmed_closed';}
   e.message+=step.keepEditing==='confirmed_closed'?' Mantive o card aberto, sem descartar nada.':' Use "Continuar editando" no aviso; não descarte.';}
  rbOpenOn=null;e.message='Troca de card: '+e.message;throw e;
 }
 step.switchMs=Date.now()-t;rbOpenOn=next.row.id;
 if(lastScan){lastScan.switchCalls=(lastScan.switchCalls||0)+1;lastScan.switchMs=(lastScan.switchMs||0)+step.switchMs;}
 return true;
}
// Um card do lote. Retorna 'next' para seguir ou 'stop' quando o card precisa de decisão (rbRun relê no servidor antes de parar). Nunca repete POST.
const RB_SLOW_MS=60000;
async function rbOne(r,p,x,item,next=null){
 const step=item.steps[0],started=Date.now();let deadline=started+60000;let d=null,trace=null,clicked=false,n=null,modalGuard=null,modalCtx={},approved=null;
 const skip=async reason=>{item.status='skipped';item.error=reason;sanPersist();await rbClose(r,step,deadline,next);return 'next';};
 const early=async reason=>{item.status='skipped';item.error=reason;sanPersist();if(rbOpenOn===r.id&&drawer())await rbClose(r,step,deadline,next);rbOpenOn=null;return 'next';};
 try{
  await scanGate(deadline);
  if(cardBlocked(p,x.id,{ignoreSan:true}))return await early('Pendência individual deste card; nada enviado.');
  if(!followValid(x.date,x.time))return await early('O novo prazo deixou de ser válido (data no passado); nada enviado.');
  const t0=Date.now();if(rbOpenOn===r.id&&drawer()){rbOpenOn=null;await until(()=>readyCard(r),'card e histórico estabilizarem',300,deadline);d=verifyDrawer(r);step.openedBySwitch=true;}else{rbOpenOn=null;d=await openForExec(r,deadline);}step.openMs=Date.now()-t0;
  // Idempotência: só leitura. Prazo já igual ao desejado = already_done, sem POST.
  let tasks;try{tasks=pendingTasks(d,r);}catch(e){return await skip(e.message);}
  if(tasks.length!==1)return await skip('O card não tem exatamente 1 atividade pendente minha agora.');
  const live=tasks[0];
  if(live.key!==x.key)return await skip('A atividade pendente mudou desde a prévia.');
  if(x.server){
   const b=window.crm360CenterState?.bootstrap,o=b?.opportunity;
   if(!o||id(o.id??o.opportunity_id)!==x.id||id(o.stage_id)!==x.stageId||id(o.pipeline_id)!==p||id(o.owner_id)!==ME_ID||id(b.current_staff_id)!==ME_ID||!stageOf(d))return await skip('Etapa, card ou responsável divergente.');
   if(x.title&&rescheduleTitle(live.title)!==rescheduleTitle(x.title)||x.link&&x.link!=='0'&&live.link.match(/#([0-9]+)$/)?.[1]!==x.link)return await skip('A atividade mudou desde a prévia.');
  }else if(rescheduleTitle(live.title)!==rescheduleTitle(x.title)||live.link!==x.link)return await skip('A atividade mudou desde a prévia.');


  if(!x.server&&stageOf(d)!==x.stage)return await skip('A etapa mudou desde a prévia.');
  const target=rescheduleTarget(d,r);if(!taskSame(live,target.task))return await skip('Atividade não identificada de forma única.');
  approved=live;const stage=x.server?stageOf(d):x.stage,date=x.date,time=x.time,desired=x.desired;
  const form=one('#crm360-occ-edit-form',d),sig=quickFormSignature(form),interactionForm=one('#crm360-occ-interaction-form',d),interactionSig=quickFormSignature(interactionForm);if(!sig)return await skip('Formulário não identificado.');
  n=rescheduleNative(d,r);
  // Logo após abrir, o CRM ainda pode estar regravando a linha de base do formulário: espera até 1,5 s (só leitura).
  if(!rescheduleFormClean(n,d)){const tw=Date.now();try{await until(()=>rescheduleFormClean(rescheduleNative(verifyDrawer(r),r),d)?true:null,'formulário limpo',0,Math.min(deadline,Date.now()+1500));}catch{}step.formCleanWaitMs=Date.now()-tw;n=rescheduleNative(d,r);}
  if(!rescheduleFormClean(n,d)){item.status='skipped';item.error='Formulário nativo não está limpo. Card mantido aberto, sem descartar nada.';step.notSent=true;return 'stop';}
  if(!rescheduleHeaderMatches(d,approved.key))return await skip('Próxima ação não corresponde à atividade alvo.');
  if(live.due===x.desired){item.status='already_done';item.completed=1;step.idempotent=true;sanPersist();rbLedgerPut(p,x.id,x.date);await rbClose(r,step,deadline,next);return 'next';}
  if(live.due!==x.oldDue)return await skip('O prazo mudou desde a prévia ('+live.due+').');
  if(!rbCapacity(p,x))return await skip('Dia sem vaga na conferência atual. Refaça a prévia.');
  // Daqui em diante: mesmo caminho validado do reagendamento individual (v0.6.9.2.1).
  assertScan();const opened=performance.now();modalGuard=rescheduleInteractionGuard();rescheduleOpenModalDirect(n,approved.key,modalCtx);
  const modal=await until(()=>{const m=rescheduleModal();return m===modalCtx.modal&&(m.classList.contains('in')||m.classList.contains('show'))?m:null;},'modal Reagendar',250,deadline);const dt=one('#crm360-postpone-date',modal),tm=one('#crm360-postpone-time',modal),note=one('#crm360-postpone-note',modal),save=one('#crm360-postpone-confirm',modal);if(![dt,tm,note,save].every(sanWritable)||norm(note.value))throw Error('Modal não identificado ou observação já preenchida.');step.modalMs=Math.round(performance.now()-opened);setField(dt,date);setField(tm,time);await scanGate(deadline);
  const same=activityRows(verifyDrawer(r),r).filter(v=>v.key===approved.key&&v.open&&v.mine&&v.due===approved.due&&v.text===approved.text);if(modalGuard.interrupted||!rescheduleFormClean(rescheduleNative(d,r),d)||String(n.s.pendingActivityId)!==approved.key||n.s.pendingActivityAction!=='postpone'||!rescheduleHeaderMatches(d,approved.key)||same.length!==1||verifyDrawer(r)!==d||ownerOf(d)!=='mine'||!isOpenOpportunity(d)||stageOf(d)!==stage||!noDraft(d)||quickFormSignature(form)!==sig||rescheduleModal()!==modal||one('#crm360-postpone-date',modal)!==dt||one('#crm360-postpone-time',modal)!==tm||one('#crm360-postpone-note',modal)!==note||one('#crm360-postpone-confirm',modal)!==save||dt.value!==date||tm.value!==time||norm(note.value)||!rescheduleHit(save)||!followValid(date,time))throw Error('Alvo, formulário ou prazo mudou; nada enviado pelo gerenciador.');
  // Journal persistido ANTES do clique.
  sanInvalidateAgenda(r);try{trace=startNativeTrace(r,{oldKey:approved.key,newKey:approved.key,date,time,stage});trace.mark('reschedule_click');}catch{}item.status='writing';sanPersist();assertScan();
  mutationContext(d,r,stage,{modal,pipeline:p});assertIntent(r);requireTask(d,r,approved.key);
 if(!rbCapacity(p,x)||modalGuard.interrupted||!rescheduleFormClean(rescheduleNative(d,r),d)||String(n.s.pendingActivityId)!==approved.key||n.s.pendingActivityAction!=='postpone'||!rescheduleHit(save)||rescheduleModal()!==modal)throw Error('Estado mudou antes do envio. Nenhum POST autorizado.');
  // 0.9.7.0: no CRM lento a resposta passou de 12 s (card real de 21/12) e o lote parava com tudo salvo. Agora espera até 60 s.
  const sentAt=performance.now();deadline=Date.now()+RB_SLOW_MS+30000;clicked=true;save.click();
  await until(()=>{const code=rbRefusedStatus(trace?.finish());if(code){step.httpStatus=code;throw Error('O CRM recusou a gravação (HTTP '+code+').');}return !rescheduleModal()&&!hasOtherModal();},'o CRM salvar o novo prazo',300,Date.now()+RB_SLOW_MS);step.clickToModalClosedMs=Math.round(performance.now()-sentAt);modalGuard.stop();modalGuard=null;
  await scanGate(deadline);const liveOK=await rescheduleObserveLive(r,d,stage,approved,desired,trace,step,deadline);
  step.formDiagnostic={editFormSame:one('#crm360-occ-edit-form',d)===form,editSignatureUnchanged:quickFormSignature(form)===sig,interactionFormSame:one('#crm360-occ-interaction-form',d)===interactionForm,interactionSignatureUnchanged:interactionSig===null?null:quickFormSignature(interactionForm)===interactionSig,editTracked:quickEditedForms.has(form),draftEmpty:noDraft(d),unsavedModalVisible:rescheduleUnsavedPresent()};
  if(!liveOK)throw Error('Prova da gravação insuficiente. Card mantido aberto; confira o prazo manualmente.');
  rescheduleHistoryChecks.set(p+':'+r.id,{activity:{key:approved.key,title:approved.title,link:approved.link},desired,stage});
  step.historyStatusAtConfirmation='pending';step.writeConfirmed=true;step.confirmationMode=step.liveProofSource;step.serverAccepted=rescheduleServerEvidence(trace?.finish(),desired);item.status='uncertain';sanPersist();rbLedgerPut(p,x.id,x.date);trace?.mark('reschedule_verified');
  step.dirtyAfterPost=n.api.hasUnsavedChanges();step.scheduleEditModeAfterPost=n.s.scheduleEditMode;
  if(step.dirtyAfterPost!==false||step.scheduleEditModeAfterPost!==false||!rescheduleFormClean(n,verifyDrawer(r)))step.historyRefresh={result:'form_not_clean_preserved'};
  else if(step.liveProof==='match')step.historyRefresh={result:'match',source:'live_history'};
  else step.historyRefresh=await rescheduleServerRefresh(n,r,stage,approved,desired,trace,deadline);
  if(step.historyRefresh.result!=='match'){
   // Gravação confirmada, mas sem histórico conferido: não fecha, bloqueia o card e para o lote.
   item.status='uncertain';item.error='Gravação confirmada, mas o histórico não foi conferido ('+step.historyRefresh.result+'). Card mantido aberto. Confira o prazo e libere na aba Pendências. Não repita.';sanPersist();return 'stop';
  }
  step.historyStatusAtConfirmation=step.historyRefresh.source==='live_history'?'matched':'matched_server_reload';item.status='done';item.completed=1;rescheduleHistoryChecks.delete(p+':'+r.id);sanPersist();
  await rbClose(r,step,deadline,next);sanPersist();return 'next';
 }catch(e){
  if(!clicked&&modalCtx.prev)step.modalAbort=rescheduleAbortModal(n,modalCtx,r,d);
  if(clicked){try{const t=trace?.finish();step.serverAccepted=rescheduleServerEvidence(t,x.desired);const code=rbRefusedStatus(t);if(code)step.httpStatus=code;}catch{}if(!step.writeConfirmed){step.confirmationMode='manual_pending';item.status='uncertain';}}
  else if(item.status==='pending'||item.status==='writing'){item.status='skipped';step.notSent=true;} // nada foi clicado: nenhum POST
  if(item.status==='done'&&e.closeHit)step.closeHit=e.closeHit;
  item.error=(item.error?item.error+' ':'')+e.message;sanPersist();return 'stop';
 }finally{
  try{modalGuard?.stop();}catch{}
  try{trace?.mark('end');trace?.stop();if(trace){const t=trace.finish();step.serverAccepted=clicked?rescheduleServerEvidence(t,x.desired):step.serverAccepted;
   // Mantém o rastreio completo apenas quando há algo a conferir (economiza espaço local).
   step.nativeTrace=item.status==='done'?{events:t?.events?.length||0,dropped:t?.dropped||0}:t;}}catch{}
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
// Recusa definitiva do POST de reagendamento (token, sessão ou permissão): o CRM respondeu sem gravar.
function rbRefusedStatus(t){
 const es=t?.events||[],sends=es.filter(e=>e.event==='net:send:postpone_activity');
 if(sends.length!==1)return 0;
 const replies=es.filter(e=>/^net:(direct|done):postpone_activity$/.test(e.event)&&e.requestId===sends[0].requestId).map(e=>e.status);
 return replies.length&&replies.every(s=>s===replies[0])&&[401,403,419].includes(replies[0])?replies[0]:0;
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
 if(state==='done'){
  item.status='done';item.completed=1;delete item.error;delete item.issue;step.writeConfirmed=true;step.confirmationMode='server_reread';
  rescheduleHistoryChecks.delete(p+':'+r.id);rbLedgerPut(p,r.id,desired.slice(0,10));sanPersist();
 }
 return state;
}
// Espera a pausa de proteção do CRM (429, 503, 403 repetidos) e a aba voltar para a tela, sem perder a fila.
async function rbCalm(){
 const started=Date.now();
 while(!rbStopRequested&&!stopScan){
  if(rbSessionLost())throw rbPauseError(rbReloadText(),'reload');
  const held=['all','native','due','proof'].some(s=>traffic.paused(s));
  if(!held&&!document.hidden&&!rbPauseRequested){rbNote='';return;}
  if(held&&Date.now()-started>300000)throw rbPauseError('O CRM continua instável depois de 5 minutos. Retome quando ele voltar.','reload');
  rbNote=rbPauseRequested?'pausado':held?'CRM instável, continuo em '+traffic.snapshot().waitSeconds+' s':'aba fora da tela, continuo quando você voltar';
  syncMini();await wait(250);
 }
}
async function rbCloseCard(r){
 rbOpenOn=null;
 try{if(!drawer())return true;if(rescheduleModal()||hasOtherModal()||rescheduleUnsavedPresent())return false;await rescheduleCloseForProof(r,{},Date.now()+20000);return !drawer();}catch{return false;}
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
  delete rbJob.reason;delete rbJob.kind;let bad=0;const again=new Set();
  const count=()=>{lastScan.read=rbStartLeft-rbLeft();updateProgress();syncMini();};
  const drop=(k,field)=>{rbJob.queue=rbJob.queue.filter(v=>v!==k);if(field)rbJob[field]++;rbJobSave();count();};
  const skip=(k,x,reason)=>{const i=rbLogItem({id:k,name:x?.name||rows.find(v=>v.id===k)?.name||'',key:x?.key,oldDue:x?.oldDue,desired:x?.desired});i.status='skipped';i.error=reason;rbPlaced.delete(k);sanPersist();drop(k,'skipped');};
  try{
   scanContext='Reagendamento em lote · conferindo os cards da pausa';
   if(rbJob.check.length)await rbRecheck(p);
   replaceSanLog({pipeline:p,mode:'batch_reschedule',startedAt:new Date(started).toISOString(),items:[]});
   let ahead=null;
   while(rbJob.queue.length){
    await rbCalm();
    if(rbStopRequested||stopScan){stop={kind:'user',text:'Parado por você.'};break;}
    if(activePipeline()!==p){stop={kind:'other',text:'O funil mudou.'};break;}
    if(JSON.stringify(rbOptions())!==settings){stop={kind:'other',text:'A configuração mudou.'};break;}
    const k=rbJob.queue[0],row=rows.find(v=>v.id===k);
    followGlobalStop.textContent='Parar lote ('+(rbStartLeft-rbLeft()+1)+'/'+rbStartLeft+')';scanContext='Reagendamento em lote · '+(rbStartLeft-rbLeft()+1)+'/'+rbStartLeft+' · #'+k;syncMini();
    const leave=async(x,reason)=>{if(rbOpenOn===k&&drawer()&&!await rbCloseCard(row))throw rbPauseError(reason+' O card ficou aberto; feche e retome.');skip(k,x,reason);};
    if(!row||!liveMarkMap().has(k)){skip(k,null,'Card não está no Kanban carregado (filtro, etapa ou responsável mudou).');continue;}
    if(cardBlocked(p,k)){await leave(null,'Pendência de execução neste card. Confira em Pendências.');continue;}
    const x=ahead?.id===k?ahead:await rbNext(p,k,row);ahead=null;
    if(!x)continue; // parada pedida durante a espera
    if(!x.ok){if(x.read&&x.desired&&x.desired===x.oldDue){if(rbOpenOn===k&&drawer())await rbCloseCard(row);drop(k,'already');}else await leave(x,x.reason);continue;}
    // Adianta a conferência do próximo para trocar de card direto. Se falhar, ela é refeita na vez dele.
    const k2=rbJob.queue[1],row2=k2&&rows.find(v=>v.id===k2);
    if(row2&&!cardBlocked(p,k2)&&liveMarkMap().has(k2)){try{ahead=await rbReadServer(row2,p);rbPlaced.delete(k2);rbAssign({pipeline:p,items:[ahead]});if(ahead.ok)rbPlaced.set(k2,ahead.date);else ahead=null;}catch{ahead=null;}}
    const item=rbLogItem(x);sanPersist();
    const res=await rbOne(row,p,x,item,ahead?.ok?{row:row2,x:ahead}:null),step=item.steps[0];
    if(item.status==='done'||item.status==='already_done'){bad=0;drop(k,item.status==='done'?'done':'already');
     if(res==='stop'&&!await rbCloseCard(row)){if(rbSessionLost()||currentExecution?.denied)throw rbPauseError(rbReloadText(),'reload');throw rbPauseError('O card #'+k+' foi reagendado, mas não fechou. Feche o card e retome.');}
     continue;}
    if(res==='next'){ // nada enviado
     if(/^Dia sem vaga/.test(item.error||'')&&!again.has(k)){again.add(k);rbPlaced.delete(k);sanLog.items=sanLog.items.filter(v=>v!==item);sanPersist();continue;}
     rbPlaced.delete(k);drop(k,'skipped');continue;
    }
    const lost=rbSessionLost()||!!currentExecution?.denied||!!step.httpStatus;
    if(sanHeld(item)){ // o CRM recebeu o clique, mas a tela não provou a gravação
     if(lost){rbJob.check.push(k);drop(k);throw rbPauseError(rbReloadText(step.httpStatus),'reload');}
     say(scanContext+' · CRM demorou. Relendo o card no servidor antes de decidir…');
     const state=await rbSettle(row,p,item);
     if(state==='done')drop(k,'done');else{rbJob.check.push(k);drop(k);bad++;}
     if(rbSessionLost()||currentExecution?.denied)throw rbPauseError(rbReloadText(),'reload');
     if(!await rbCloseCard(row))throw rbPauseError(state==='done'?'O card #'+k+' foi salvo, mas a janela do CRM ficou presa. Recarregue a página para continuar.':'O CRM não confirmou o card #'+k+'. Recarregue a página: eu releio esse card e continuo.','reload');
     if(state==='done')bad=0;else if(bad>=2)throw rbPauseError('O CRM não confirmou 2 cards seguidos. Recarregue a página: eu releio os dois e continuo.','reload');
     continue;
    }
    // Nada foi enviado neste card.
    if(lost)throw rbPauseError(rbReloadText(),'reload');
    if(document.hidden)await rbCalm();
    if(stopScan||rbStopRequested){await rbCloseCard(row);continue;}
    const closed=await rbCloseCard(row),why=/gravação pode ter ocorrido/.test(item.error||'')?'O CRM demorou para abrir o card. Nada foi enviado.':item.error||'Card não reagendado. Nada foi enviado.';
    if(!closed)throw rbPauseError(why+' O card #'+k+' ficou aberto; feche e retome.');
    if(!again.has(k)){again.add(k);rbPlaced.delete(k);rbJob.queue=[...rbJob.queue.filter(v=>v!==k),k];rbJobSave();if(++bad>=3)throw rbPauseError('3 cards seguidos não abriram direito no CRM. Recarregue a página para continuar.','reload');continue;}
    item.error=why;sanPersist();rbPlaced.delete(k);drop(k,'skipped');
   }
   if(!stop&&rbJob.queue.length&&(rbStopRequested||stopScan))stop={kind:'user',text:'Parado por você.'};
  }catch(e){stop={kind:e.rbPause||(rbFaultKind(e.message,{session:rbSessionLost(),denied:!!currentExecution?.denied})==='card'?'other':'reload'),text:e.message};}
  finally{
   if(rbOpenOn&&drawer()){const r=rows.find(v=>v.id===rbOpenOn);if(r&&!rbSessionLost())await rbCloseCard(r);}
   const processed=rbStartLeft-rbLeft();
   if(sanLog?.mode==='batch_reschedule'){
    sanLog.finishedAt=new Date().toISOString();if(stop)sanLog.stoppedReason=stop.text;
    sanLog.lastRun={elapsedSeconds:Math.round((Date.now()-started)/1000),elapsedMs:Date.now()-started,cards:rbStartLeft,switchCalls:lastScan.switchCalls||0,switchMs:lastScan.switchMs||0,processed,avgMsPerCard:Math.round((Date.now()-started)/Math.max(1,processed)),popupTemporaryCloses:popupClosed,gateCalls:lastScan.gateCalls||0,gateWaitMs:lastScan.gateWaitMs||0,openCalls:lastScan.openCalls||0,openMs:lastScan.openMs||0,closeCalls:lastScan.closeCalls||0,closeMs:lastScan.closeMs||0};
    try{sanPersist();}catch(e){fault('saneamento','registro','gravar_pendencia','critica',e,{recoverable:true});}
   }
   lastScan=prior;rbOpenOn=null;scanning=false;rbRunning=false;rbStopRequested=false;rbPauseRequested=false;rbNote='';rescheduleActive=false;followGlobalStop.hidden=true;followGlobalStop.textContent=stopLabel;stopScan=false;pauseScan=false;pausedAt=0;popupAllowed=false;scanContext='';rbPauseButton.hidden=true;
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
 if(stop||j.check.length){j.kind=stop?.kind||'check';j.reason=stop?.text||'O CRM não confirmou '+j.check.length+' card(s). Os demais foram concluídos.';j.pageAt=rbPageAt;try{rbJobSave();}catch{}}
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
 if(!confirm('Reagendar '+n+(n===1?' card':' cards')+' a partir de '+rbDay(o.date)+(o.cap?', até '+o.cap+' por dia':'')+'?\n\nÚltimo dia previsto: '+rbDay(last)+'. Só o prazo muda, sem novo atendimento.\nDeixe esta aba aberta na tela. Você pode pausar ou parar quando quiser.'))return;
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
 if(rbRunning){const did=rbStartLeft-rbLeft(),min=did>1?Math.ceil((Date.now()-rbStarted)/did*rbLeft()/60000):0;return 'Reagendando '+Math.min(did+1,rbStartLeft)+' de '+rbStartLeft+(rbNote?' · '+rbNote:min?' · faltam ~'+min+' min':'');}
 return rbJob&&rbLeft()?'Reagendamento pausado · faltam '+rbLeft()+' · retomar ›':'';
}
function rbRefresh(){
 if(!rbUI)return;const u=rbUI,p=activePipeline(),j=rbJob&&rbLeft()&&!rbRunning?rbJob:null;
 u.state.hidden=!j;u.setup.hidden=!!j;
 if(j){
  const n=rbLeft(),reload=j.kind==='reload';
  u.stateTitle.textContent='Pausado · faltam '+n+' de '+j.total;u.stateText.textContent=j.reason||'A fila ficou guardada.';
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
 u.info.className=v.error||n&&!v.days.length?'warn':'muted';
 let more=0;try{more=paginationButtons(paginationBoard()).length;}catch{}
 u.more.hidden=!more||u.source==='marks';
 u.exec.disabled=scanning||busy||!n||!v.days.length||!!v.error;u.exec.textContent=n?'Reagendar '+(n===1?'1 card':n+' cards'):'Reagendar';
 u.timeRow.hidden=u.timeMode.value==='keep';u.mineOnly.disabled=!u.existing.checked||!+u.cap.value;
 u.pickBox.hidden=u.source==='marks';
}
const rbPageAt=Date.now();
function rbRender(){
 if(!rbUI)return;const p=activePipeline();
 // Abrir a tela já conta os vencidos do Kanban carregado; não consulta o CRM.
 if(!rbRunning&&!scanning&&DEFAULTS[p]&&rbUI.source!=='marks'&&(pid!==p||overdueQueue?.p!==p||overdueQueue.today!==followDate(0)))try{if(pid!==p||!rows.length)scan();dueLoad();}catch{}
 dueRender();rbRenderResults();rbRefresh();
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

