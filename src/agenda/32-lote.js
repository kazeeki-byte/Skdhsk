// 0.6.9.3.0: reagendamento em lote. Prévia somente leitura -> aprovação única -> por card: abrir,
// idempotência (prazo já igual = already_done, sem POST), modal nativo direto, prova, /load com
// formulário limpo e fechamento normal. Para no primeiro item incerto. Nunca repete POST.
const RB_LIMIT=20;
var rbUI=null;
let rbPlan=null,rbRunning=false,rbStopRequested=false;
let rbPauseRequested=false;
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
function rbOptions(){return {date:rbUI.date.value,keepTime:rbUI.timeMode.value==='keep',time:rbUI.time.value,cap:+rbUI.cap.value||0,skipWeekend:rbUI.weekend.checked,mineOnly:!!+rbUI.cap.value&&!!rbUI.mineOnly?.checked&&rbUI.existing.checked,countExisting:rbUI.existing?.checked!==false};}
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
function rbCapacity(p,x){
 const o=rbOptions();
 if(o.skipWeekend&&rbWeekend(x.date))return false;
 if(!o.cap||!o.countExisting)return true;
 const occ=rbOccupancy(p);
 for(const item of rbPlan?.items||[]){
  if(!item.read||occ.byId.has(item.id))continue;
  const day=item.oldDue.slice(0,10);
  occ.byId.set(item.id,day);occ.counts.set(day,(occ.counts.get(day)||0)+1);
 }
 return (occ.counts.get(x.date)||0)-(occ.byId.get(x.id)===x.date?1:0)<o.cap;
}




// Distribui somente os itens lidos e incluídos; mais atrasados primeiro. Nenhuma leitura no CRM.
function rbAssign(plan){
 if(!plan)return;const o=rbOptions(),max=followDate(FOLLOW_MAX_DAYS);
 const list=plan.items.filter(x=>x.read).sort((a,b)=>a.oldDue.localeCompare(b.oldDue)||(+a.id)-(+b.id));
 const occ=o.cap&&o.countExisting?rbOccupancy(plan.pipeline):{counts:new Map(),byId:new Map(),src:{kanban:0,ledger:0}};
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
  while(day<=max){if(o.skipWeekend&&rbWeekend(day)){day=rbAddDays(day,1);continue;}if(o.cap&&x.include&&(counts.get(day)||0)-(occ.byId.get(x.id)===day?1:0)>=o.cap){day=rbAddDays(day,1);continue;}break;}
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
function rbCurrent(){if(!rbPlan||rbPlan.pipeline!==activePipeline()||boardPid!==rbPlan.pipeline||rbPlan.ids.length!==boardSelection.size)return false;const live=liveMarkMap();return rbPlan.ids.every(k=>boardSelection.has(k)&&live.has(k));}
function rbApproved(){return rbCurrent()?rbPlan.items.filter(x=>x.ok&&x.include).sort((a,b)=>a.oldDue.localeCompare(b.oldDue)||(+a.id)-(+b.id)):[];}
function rbRefresh(){
 if(!rbUI)return;const u=rbUI,n=boardPid===activePipeline()?boardSelection.size:0,current=rbCurrent(),approved=rbApproved().length;
 u.count.textContent=`${n} marcados no Kanban`;u.preview.disabled=scanning||busy||!n||!DEFAULTS[activePipeline()];
 if(!current)u.consent.checked=false;u.consent.disabled=scanning||!approved||approved>RB_LIMIT;
 u.exec.disabled=scanning||busy||!approved||approved>RB_LIMIT||!u.consent.checked;
 u.exec.textContent=approved>RB_LIMIT?'Reduza a aprovação para até '+RB_LIMIT+' cards':approved?`Reagendar ${approved} cards aprovados`:'Reagendar cards aprovados';
 u.info.textContent=!rbPlan?'Nenhuma conferência realizada.':!current?'Marcações mudaram. Faça nova conferência.':`${rbPlan.items.filter(x=>x.ok).length} liberados · ${rbPlan.items.filter(x=>!x.ok).length} bloqueados ou sem mudança · ${approved} aprovados (máx. ${RB_LIMIT})`;
 u.time.disabled=scanning||u.timeMode.value==='keep';u.mineOnly.disabled=scanning||!u.existing.checked||!+u.cap.value;
}
function rbRender(){
 if(!rbUI)return;const u=rbUI;u.list.replaceChildren();
 const fmt=s=>s?s.slice(8,10)+'/'+s.slice(5,7)+' '+s.slice(11):'';
 const items=[...(rbPlan?.items||[])].sort((a,b)=>(b.ok-a.ok)||String(a.oldDue||'').localeCompare(String(b.oldDue||''))||(+a.id)-(+b.id));
 if(rbPlan){const o=rbOptions(),b=rbPlan.base;if(o.cap&&o.countExisting&&b){const days=rbPlan.projected||b.counts;const from=o.date,list=[...days].filter(([d])=>d>=from).sort(([a],[c])=>a.localeCompare(c)).slice(0,10);
  const batchCount=rbPlan.items.filter(x=>x.read&&x.include&&b.byId.has(x.id)).length;
  el('p','Antes da mudança, '+b.byId.size+' prazos contabilizados ('+batchCount+' da seleção e '+(b.byId.size-batchCount)+' fora dela). Previsão por dia após o lote · '+(list.length?list.map(([d,c])=>fmt(d+' ').trim()+' · '+c+(c>o.cap?' (acima do limite)':'')).join(' | '):'nenhum'),u.list,'muted');}
  else if(o.cap&&!o.countExisting)el('p','Contando só os cards deste lote no máximo por dia.',u.list,'muted');}
 for(const x of items){const card=el('div',undefined,u.list,'sanItem');const l=el('label',undefined,card);if(x.ok||x.read&&x.include===false){const cb=el('input',undefined,l);cb.type='checkbox';cb.checked=x.include;cb.onchange=()=>{x.include=cb.checked;u.consent.checked=false;try{rbAssign(rbPlan);rbRender();}catch(e){rbPlan=null;rbRender();say(e.message);}};}l.append(document.createTextNode(' '+x.name+' #'+x.id));
  if(x.server)el('p','Atividade #'+x.key+(x.title?' · '+x.title:''),card,'muted');
  if(x.read)el('p','Prazo atual: '+fmt(x.oldDue)+(!x.include?' · fora do lote':x.ok&&x.desired?' → novo: '+fmt(x.desired)+' ('+['dom','seg','ter','qua','qui','sex','sáb'][new Date(x.date+'T12:00:00').getDay()]+')':''),card,x.ok&&x.include?'good':'muted');
  if(!x.ok&&x.reason)el('p',x.reason,card,'warn');}
 rbRenderResults();rbRefresh();
}
function rbRenderResults(){
 if(!rbUI)return;const u=rbUI;u.result.replaceChildren();const log=sanLog;if(!log?.items?.length||log.mode!=='batch_reschedule'){el('p','Nenhum lote executado ainda.',u.result,'muted');return;}
 const c=log.items.reduce((a,i)=>{a[i.status]=(a[i.status]||0)+1;return a;},{});
 el('p',`${log.items.length} cards · ${c.done||0} reagendados · ${c.already_done||0} já estavam no prazo · ${(c.uncertain||0)+(c.writing||0)} a conferir · ${c.skipped||0} pulados · ${c.pending||0} não iniciados`+(log.lastRun?` · ${log.lastRun.elapsedSeconds} s`:''),u.result,'muted');
 if(log.stoppedReason)el('p','Lote parado: '+log.stoppedReason,u.result,'warn');
 const labels={done:'Reagendado e conferido',already_done:'Já estava no novo prazo (nada enviado)',uncertain:'Conferir no CRM (não repita)',writing:'Gravação incerta (não repita)',pending:'Não iniciado',skipped:'Pulado (nada enviado)',manual_review:'Conferido manualmente'};
 for(const i of log.items){const card=el('div',undefined,u.result,'sanItem');const st=i.steps?.[0]||{};el('strong',(sanReportName(i,log.pipeline)||'Nome não carregado')+' #'+i.id,card);el('p',(labels[i.status]||i.status)+' · '+(st.due||'?')+' → '+(st.desiredDue||'?'),card,['done','already_done'].includes(i.status)?'good':'muted');if(i.error)el('p',i.error,card,'warn');if(['uncertain','writing','pending','skipped'].includes(i.status))btn(card,'Abrir card #'+i.id,()=>sanOpenReport(i,log.pipeline));}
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
// A prévia do lote sempre reconfere o responsável no servidor antes de qualquer gravação.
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
 return q.items.filter(x=>!q.sent.has(x.id)&&(min?x.late!=null&&x.late>=min:true)&&
  (who==='all'||who==='mine'&&x.owner==='mine'||who==='free'&&x.owner==='mine'&&!x.cad||who==='unknown'&&!x.owner));
}
function myOverdue(){
 ensureBoardIdle();if(!DEFAULTS[activePipeline()])throw Error('Abra o Kanban de um funil para ler os vencidos.');scan();sanGuard();
 const p=pid,items=dueItems(p),old=overdueQueue&&overdueQueue.p===p&&overdueQueue.today===followDate(0)?overdueQueue:null;
 const sent=new Set(old?[...old.sent].filter(k=>items.some(x=>x.id===k)):[]);
 const picked=new Set(items.filter(x=>dueAuto(x)&&!sent.has(x.id)&&(!old||old.picked.has(x.id)||!old.items.some(y=>y.id===x.id))).map(x=>x.id));
 overdueQueue={p,today:followDate(0),items,picked,sent};
 showTab('resched');dueRender();applyDueFocus();
}
function dueRender(){
 const u=rbUI,q=overdueQueue;if(!u)return;u.dueList.replaceChildren();
 if(!q||q.p!==activePipeline()){u.dueInfo.textContent='Clique em Meus vencidos para ler o Kanban carregado. Vencidos de outros responsáveis não entram no lote.';u.selectDue.hidden=true;u.dueTools.hidden=true;return;}
 for(const k of [...q.picked])if(!q.items.some(x=>x.id===k&&dueSelectable(x))||q.sent.has(k))q.picked.delete(k);
 const mine=q.items.filter(x=>x.owner==='mine'),unknown=q.items.filter(x=>!x.owner),others=q.items.length-mine.length-unknown.length;
 const inCad=mine.filter(x=>x.cad).length,fromBoard=mine.filter(x=>x.src==='kanban').length,fromTag=mine.filter(x=>x.src==='tag').length;
 u.dueInfo.textContent=mine.length+' seus vencidos ('+(mine.length-inCad)+' fora da cadência · '+inCad+' em cadência, não marcados) · '+q.items.length+' vencidos no Kanban carregado · '+others+' de outros · '+unknown.length+' sem responsável identificado'+(fromBoard?' · '+fromBoard+' identificados pelo card':'')+(fromTag?' · '+fromTag+' pela tag Caio':'')+(q.sent.size?' · '+q.sent.size+' já levados ao lote':'')+'.'+(unknown.length?' Use Consultar responsáveis para incluir os não identificados.':'');
 u.dueTools.hidden=false;u.lookupDue.textContent='Consultar responsáveis dos vencidos ('+unknown.length+' sem identificação)';
 const shown=dueVisible(q),label={mine:'Seu',other:'Outro responsável',unassigned:'Sem responsável','':'Responsável não identificado'};
 for(const x of shown){
  const card=el('div',undefined,u.dueList,'sanItem'),l=el('label',undefined,card),cb=el('input',undefined,l);cb.type='checkbox';
  cb.checked=q.picked.has(x.id);cb.disabled=!dueSelectable(x);cb.setAttribute('aria-label','Selecionar vencido '+x.id);
  cb.onchange=()=>{if(cb.checked)q.picked.add(x.id);else q.picked.delete(x.id);dueCount();};
  l.append(document.createTextNode(' '+x.name+' #'+x.id));
  el('p',(x.late!=null?'Vencido há '+x.late+(x.late===1?' dia':' dias'):'Vencido')+(x.day?' ('+dm(x.day)+')':'')+' · '+(x.blocked?'pendência de execução':label[x.owner]||label[''])+(x.src==='kanban'?' (pelo card)':x.src==='tag'?' (pela tag Caio)':'')+(x.cad?' · em cadência: reagendar aqui tira o card do ritmo':''),card,x.blocked||x.cad||x.owner&&x.owner!=='mine'?'warn':'muted');
 }
 if(!shown.length)el('p','Nenhum vencido neste filtro.',u.dueList,'muted');
 dueCount();
}
function dueCount(){
 const u=rbUI,q=overdueQueue;if(!u||!q)return;const n=q.picked.size;
 u.selectDue.hidden=!n;u.selectDue.textContent='Levar '+Math.min(n,RB_LIMIT)+' ao lote'+(n>RB_LIMIT?' ('+(n-RB_LIMIT)+' ficam para o próximo bloco)':'');
 u.dueSel.textContent=n+' selecionados';
}
function duePick(on){
 const q=overdueQueue;if(!q)throw Error('Clique em Meus vencidos.');
 for(const x of dueVisible(q))if(on?dueAuto(x):dueSelectable(x)){if(on)q.picked.add(x.id);else q.picked.delete(x.id);}
 dueRender();
}
function markOverdueBlock(){
 ensureBoardIdle();
 const q=overdueQueue;
 if(!q||q.p!==activePipeline()||q.today!==followDate(0))throw Error('Atualize Meus vencidos.');
 scan();
 const live=liveMarkMap(),eligible=new Set(rows.filter(r=>r.state==='overdue').map(r=>r.id));
 const batch=q.items.filter(x=>q.picked.has(x.id)&&dueSelectable(x)&&eligible.has(x.id)&&live.has(x.id)&&!cardBlocked(q.p,x.id)).slice(0,RB_LIMIT).map(x=>x.id);
 if(!batch.length)throw Error('Nenhum vencido seu selecionado continua vencido no Kanban. Atualize Meus vencidos.');
 if(boardSelection.size&&!confirm('Substituir as marcações do Kanban por '+batch.length+' vencidos para conferência?'))return;
 for(const k of batch){q.picked.delete(k);q.sent.add(k);}
 boardMode=true;boardPid=q.p;boardSelection.clear();batch.forEach(k=>boardSelection.add(k));
 rbPlan=null;rbUI.consent.checked=false;sanInvalidate();syncBoardMarks();showTab('resched');rbRender();dueRender();
 say(batch.length+' vencidos seus marcados no Kanban. Escolha o novo prazo e prepare a prévia; nada foi gravado.'+(q.picked.size?' '+q.picked.size+' continuam selecionados para o próximo bloco.':''));
}
// Destaque visual no Kanban: só estilo local, sem cliques nem requisições.
function applyDueFocus(getLive=liveMarkMap){
 const on=!!rbUI?.dueFocus?.checked,q=overdueQueue,p=activePipeline();
 if(!one('#sphubs-due-focus-style')){const st=document.createElement('style');st.id='sphubs-due-focus-style';st.textContent='[data-sphubs-due-focus="dim"]{opacity:.28;transition:opacity .15s}[data-sphubs-due-focus="dim"]:hover{opacity:.7}[data-sphubs-due-focus="mine"]{outline:2px solid #c0392b;outline-offset:-2px}[data-sphubs-due-focus="picked"]{outline:3px solid #326c9d;outline-offset:-2px}';document.head.append(st);}
 const mine=new Set(),picked=new Set();
 if(on&&q&&q.p===p)for(const x of q.items)if(x.owner==='mine'&&!x.cad&&!q.sent.has(x.id))(q.picked.has(x.id)?picked:mine).add(x.id);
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
async function rbPrepareServer(){
 if(driveBusy||renewJob)throw Error('Aguarde a leitura atual.');
 const ids=[...checkedBoardSelection()],p=pid,items=[],started=Date.now();
 if(ids.length>50)throw Error('Selecione até 50 cards para conferência.');
 rbPlan=null;rbUI.consent.checked=false;rbRender();
 await sanSession(ids,async()=>{
  for(const k of ids){
   assertScan();if(p!==activePipeline())throw Error('Funil alterado.');
   const r=rows.find(r=>r.id===k);
   try{
    if(cardBlocked(p,k))throw Error('Pendência de execução. Consulte Pendências.');
    items.push(await rbReadServer(r,p));
   }catch(e){
    if(/sessão|Falha de leitura|conexão|demorou/i.test(e.message))throw e;
    items.push({id:k,name:r.name,read:false,ok:false,include:false,reason:e.message});
   }
   rbUI.info.textContent='Consulta direta · '+(++lastScan.read)+' de '+ids.length;updateProgress();
  }
  assertScan();
  rbPlan={pipeline:p,ids,items,preflightMs:Date.now()-started};
  try{rbAssign(rbPlan);}catch(e){rbPlan=null;throw e;}
 });
 rbRender();say('Prévia do servidor pronta. Confira as exceções e as datas. Nada foi gravado.');
}
async function rbPrepare(){
 rbUI.consent.checked=false;
 const started=Date.now(),keys=checkedBoardSelection();sanGuard();if(keys.size>50)throw Error('Limite de 50 cards para conferência.');
 rbPlan=null;rbRender();const ids=[...keys],items=[];
 await sanSession(ids,async()=>{for(const k of ids){const r=rows.find(x=>x.id===k);scanContext=`Reagendamento em lote · conferência #${k}`;await scanGate();
  if(cardBlocked(pid,k)){items.push({id:k,name:r.name,read:false,ok:false,include:false,reason:'Pendência de execução deste card. Confira na aba Pendências.'});lastScan.read=items.length;updateProgress();continue;}
  await openForExec(r);let x;
  try{const d=verifyDrawer(r),n=rescheduleNative(d,r);if(!rescheduleFormClean(n,d))throw Error('Card com rascunho ou edição não salva. Resolva manualmente.');const t=rescheduleTarget(d,r).task;if(!rescheduleHeaderMatches(d,t.key))throw Error('Próxima ação do cabeçalho não é a atividade pendente.');
   x={id:k,name:r.name,read:true,ok:false,include:true,key:t.key,oldDue:t.due,title:t.title,link:t.link,stage:stageOf(d)};}
  catch(e){x={id:k,name:r.name,read:false,ok:false,include:false,reason:e.message};}
  await closeForExec(r);items.push(x);lastScan.read=items.length;updateProgress();}
  rbPlan={pipeline:pid,ids,items,preflightMs:Date.now()-started};try{rbAssign(rbPlan);}catch(e){rbPlan=null;throw e;}
  say('Conferência concluída. Nada foi gravado. Revise as datas e autorize até '+RB_LIMIT+' cards.');});
 rbRender();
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
// Um card do lote. Retorna 'next' para seguir ou 'stop' para parar o lote. Nunca repete POST.
async function rbOne(r,p,x,item,next=null){
 const step=item.steps[0],started=Date.now(),deadline=started+45000;let d=null,trace=null,clicked=false,n=null,modalGuard=null,modalCtx={},approved=null;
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
  if(!rescheduleFormClean(n,d)){item.status='skipped';item.error='Formulário nativo não está limpo. Card mantido aberto, sem descartar nada.';return 'stop';}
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
  const sentAt=performance.now();clicked=true;save.click();await until(()=>!rescheduleModal()&&!hasOtherModal(),'fechar modal de reagendamento',300,Math.min(deadline,Date.now()+12000));step.clickToModalClosedMs=Math.round(performance.now()-sentAt);modalGuard.stop();modalGuard=null;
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
  if(clicked){try{step.serverAccepted=rescheduleServerEvidence(trace?.finish(),x.desired);}catch{}if(!step.writeConfirmed){step.confirmationMode='manual_pending';item.status='uncertain';}}
  else if(item.status==='pending'||item.status==='writing')item.status='skipped'; // nada foi clicado: nenhum POST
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
async function rbExecute(){
 const batch=rbApproved();if(!rbCurrent()||!rbUI.consent.checked)throw Error('Revise e autorize a prévia atual.');if(!batch.length||batch.length>RB_LIMIT)throw Error('Deixe de 1 a '+RB_LIMIT+' cards aprovados.');
 if(scanning||busy||!navigator.locks?.request)throw Error('Aguarde a operação atual ou verifique a trava entre abas.');ensureBoardIdle();sanGuard();
 if(batch.some(x=>!followValid(x.date,x.time)))throw Error('Algum prazo deixou de ser válido. Faça nova conferência.');
 if(!confirm('Reagendar '+batch.length+' compromisso(s) pelo botão nativo do CRM?\nCada card: abre, reagenda só a atividade conferida, confere o histórico e passa ao próximo (ou fecha).\nO lote para no primeiro resultado incerto. Nenhum atendimento novo é criado.'))return;
 const planRef=rbPlan,batchSnapshot=JSON.stringify(batch),settingsSnapshot=JSON.stringify(rbOptions());
 await executionLock(async lock=>{
  if(!lock)throw Error('Outra aba está executando.');ensureBoardIdle();sanGuard();if(!rbUI.consent.checked||JSON.stringify(rbApproved())!==batchSnapshot||JSON.stringify(rbOptions())!==settingsSnapshot||rbPlan!==planRef||!rbCurrent())throw Error('Prévia mudou.');
  const p=pid,prior=lastScan,started=Date.now(),wasOpen=!body.hidden,stopLabel=followGlobalStop.textContent;
  replaceSanLog({pipeline:p,mode:'batch_reschedule',startedAt:new Date(started).toISOString(),preflightMs:planRef.preflightMs,items:batch.map(x=>({id:x.id,name:x.name,status:'pending',total:1,completed:0,steps:[{kind:'reschedule',activityId:x.key,due:x.oldDue,desiredDue:x.desired}]}))});
  scanning=true;rbRunning=true;rbStopRequested=false;stopScan=false;pauseScan=false;pausedAt=0;pausedTotal=0;scanStarted=started;popupAllowed=autoPopup.checked;popupLimit=+popupCap.value;popupClosed=0;lastScan={requested:batch.length,read:0,manualPauses:0,manualResumes:0};
  if(wasOpen)toggle.click();rescheduleActive=true;followGlobalStop.hidden=false;quickSync();rbPauseRequested=false;rbPauseButton.hidden=false;rbPauseButton.textContent='Pausar lote';
  let stopReason='';
  try{
   for(let k=0;k<batch.length;k++){const x=batch[k],item=sanLog.items[k],r=rows.find(v=>v.id===x.id);
    while(rbPauseRequested&&!rbStopRequested&&!stopScan){followGlobalStop.textContent='Parar lote · pausado';await wait(180);}
    if(document.hidden||activePipeline()!==p){stopReason='Aba ou funil mudou. Gere uma nova prévia.';break;}
    if(JSON.stringify(rbOptions())!==settingsSnapshot){stopReason='Configuração mudou. Gere outra prévia.';break;}
    if(!rbStopRequested)followGlobalStop.textContent=`Parar lote (${k+1}/${batch.length})`;scanContext=`Reagendamento em lote · ${k+1}/${batch.length} · #${x.id}`;
    if(rbStopRequested||stopScan){stopReason='Parada solicitada por você.';if(r&&rbOpenOn===x.id&&drawer()){rbOpenOn=null;try{await rescheduleCloseForProof(r,{},Date.now()+20000);}catch{}}break;}
    if(!r){item.status='skipped';item.error='Card não carregado no Kanban.';sanPersist();continue;}
    const nx=batch[k+1],nr=nx&&rows.find(v=>v.id===nx.id),next=nr?{row:nr,x:nx}:null;
    const res=await rbOne(r,p,x,item,next);lastScan.read=k+1;updateProgress();
    if(res==='stop'){stopReason=item.error||'Resultado incerto.';break;}
   }
  }catch(e){stopReason=e.message;}
  finally{
   sanLog.finishedAt=new Date().toISOString();if(stopReason)sanLog.stoppedReason=stopReason;
   sanLog.lastRun={elapsedSeconds:Math.round((Date.now()-started)/1000),elapsedMs:Date.now()-started,cards:batch.length,switchCalls:lastScan.switchCalls||0,switchMs:lastScan.switchMs||0,processed:sanLog.items.filter(i=>i.status!=='pending').length,avgMsPerCard:Math.round((Date.now()-started)/Math.max(1,sanLog.items.filter(i=>i.status!=='pending').length)),popupTemporaryCloses:popupClosed,gateCalls:lastScan.gateCalls||0,gateWaitMs:lastScan.gateWaitMs||0,openCalls:lastScan.openCalls||0,openMs:lastScan.openMs||0,closeCalls:lastScan.closeCalls||0,closeMs:lastScan.closeMs||0};
   try{sanPersist();}catch(e){fault('saneamento','registro','gravar_pendencia','critica',e,{recoverable:true});}
   lastScan=prior;rbOpenOn=null;scanning=false;rbRunning=false;rbStopRequested=false;rescheduleActive=false;followGlobalStop.hidden=true;followGlobalStop.textContent=stopLabel;stopScan=false;pauseScan=false;pausedAt=0;popupAllowed=false;scanContext='';rbPauseRequested=false;rbPauseButton.hidden=true;
   rbPlan=null;if(rbUI)rbUI.consent.checked=false;
   if(wasOpen&&body.hidden)toggle.click();
   try{if(!drawer())scan();}catch{}
   const c=sanLog.items.reduce((a,i)=>{a[i.status]=(a[i.status]||0)+1;return a;},{});
   say('Lote de reagendamento: '+(c.done||0)+' reagendados, '+(c.already_done||0)+' já no prazo, '+(c.skipped||0)+' pulados'+((c.uncertain||0)+(c.writing||0)?', '+((c.uncertain||0)+(c.writing||0))+' a conferir na aba Pendências':'')+'.'+(stopReason?' Parado: '+stopReason:''));
   showTab('resched');sanRenderResults();quickSync();
  }
 });
}
{
 const v=views.resched,u={};
 const hero=el('div',undefined,v,'sanHero');el('h4','Reagendamento em lote',hero);u.count=el('p','0 marcados no Kanban',hero,'sanCount');el('p','Muda só o prazo da atividade pendente. Não cria atendimento novo.',hero,'muted');
 const nav2=el('div',undefined,v,'row');btn(nav2,'Voltar ao Kanban',()=>showTab('wallet'));
 const dueBox=el('div',undefined,v,'section');
 btn(nav2,'Meus vencidos',myOverdue);btn(wallet,'Meus vencidos → lote',myOverdue);btn(wallet,'Meus sem compromisso → agenda',myNoAppointment);
 el('h4','Vencidos no Kanban carregado',dueBox);
 u.dueInfo=el('p','Clique em Meus vencidos para ler o Kanban carregado. Vencidos de outros responsáveis não entram no lote.',dueBox,'muted');
 u.dueTools=el('div',undefined,dueBox);u.dueTools.hidden=true;
 const df=el('div',undefined,u.dueTools,'row');
 u.dueWho=field(df,'Mostrar','select',[['free','Meus fora da cadência'],['mine','Todos os meus (inclui cadência)'],['unknown','Sem responsável identificado'],['all','Todos os vencidos']]);
 u.dueMin=field(df,'Atraso mínimo','select',[['0','Qualquer atraso'],['1','1 dia ou mais'],['3','3 dias ou mais'],['7','7 dias ou mais'],['15','15 dias ou mais'],['30','30 dias ou mais']]);
 u.dueWho.onchange=u.dueMin.onchange=()=>dueRender();
 const fl=el('label',undefined,u.dueTools);u.dueFocus=el('input',undefined,fl);u.dueFocus.type='checkbox';fl.append(document.createTextNode(' Destacar meus vencidos no Kanban (esmaece os demais)'));
 u.dueFocus.onchange=()=>{try{applyDueFocus();}catch(e){say(e.message);}};
 const dr=el('div',undefined,u.dueTools,'row');btn(dr,'Marcar todos do filtro',()=>duePick(true));btn(dr,'Desmarcar do filtro',()=>duePick(false));u.dueSel=el('span','',dr,'muted');
 u.dueList=el('div',undefined,dueBox,'sanList');u.dueList.style.maxHeight='220px';
 u.selectDue=btn(dueBox,'Levar ao lote',markOverdueBlock);u.selectDue.hidden=true;u.selectDue.classList.add('primary');
 u.lookupDue=btn(dueBox,'Consultar responsáveis dos vencidos',lookupOverdue);
 const cfg=el('details',undefined,v,'section');u.cfg=cfg;cfg.open=true;el('summary','1 · Escolha o novo prazo',cfg);
 u.date=field(cfg,'Nova data (a partir de)','date');u.date.value=followDate(1);u.date.min=followDate(0);u.date.max=followDate(FOLLOW_MAX_DAYS);
 const presets=el('div',undefined,cfg,'row');for(const d of [1,2,3,5,7,15])btn(presets,'+'+d+'d',()=>{u.date.value=followDate(d);rbChanged();});
 u.timeMode=field(cfg,'Horário','select',[['keep','Manter o horário de cada compromisso'],['fixed','Usar um horário fixo']]);
 u.time=field(cfg,'Horário fixo','time');u.time.value='09:00';
 u.cap=field(cfg,'Máximo de compromissos por dia','select',[['0','Sem limite (todos na mesma data)'],['3','3 por dia'],['5','5 por dia'],['8','8 por dia'],['10','10 por dia'],['15','15 por dia']]);
 const wl=el('label',undefined,cfg);u.weekend=el('input',undefined,wl);u.weekend.type='checkbox';u.weekend.checked=true;wl.append(document.createTextNode(' Pular sábado e domingo'));
 const xl=el('label',undefined,cfg);u.existing=el('input',undefined,xl);u.existing.type='checkbox';u.existing.checked=true;xl.append(document.createTextNode(' No máximo por dia, contar o que já está em cada dia (Kanban e lotes anteriores)'));
 const mine=el('label',undefined,cfg);u.mineOnly=el('input',undefined,mine);u.mineOnly.type='checkbox';
 mine.append(' Contar só os cards com a tag Caio no Kanban. Os itens do lote e as reservas fora da tela continuam na conta.');
 el('p','Os mais atrasados recebem as primeiras datas. Limite: até '+RB_LIMIT+' cards por execução.',cfg,'muted');
 u.preview=btn(cfg,'Conferir pelo servidor (sem gravar)',rbPrepareServer);
 btn(cfg,'Conferir marcados (sem gravar)',rbPrepare).title='Alternativa com abertura dos cards. Substitui a prévia anterior.';
 el('p','A consulta direta não abre cards. Se houver dados incompletos, use a segunda opção só nos casos que desejar conferir pelo CRM. A execução usa o formulário nativo.',cfg,'muted');u.preview.classList.add('primary');
 const rev=el('div',undefined,v,'section');el('h4','2 · Revise e autorize',rev);u.info=el('p','Nenhuma conferência realizada.',rev,'muted');u.list=el('div',undefined,rev,'sanList');
 const cl=el('label',undefined,rev);u.consent=el('input',undefined,cl);u.consent.type='checkbox';cl.append(document.createTextNode(' Autorizo reagendar os cards marcados acima, com os prazos exibidos.'));u.consent.onchange=()=>rbRefresh();
 u.exec=btn(rev,'Reagendar cards aprovados',rbExecute);u.exec.classList.add('primary');
 el('p','Durante o lote o painel fica recolhido. Use o botão "Parar lote" no topo para interromper (o card atual termina com segurança).',rev,'muted');
 const res=el('div',undefined,v,'section');el('h4','3 · Último lote',res);u.result=el('div',undefined,res,'sanList');
 const rbChanged=()=>{if(u.consent)u.consent.checked=false;if(rbPlan){try{rbAssign(rbPlan);rbRender();}catch(e){rbPlan=null;rbRender();say(e.message);}}else rbRefresh();};
 for(const e of [u.date,u.time,u.timeMode,u.cap,u.weekend,u.existing,u.mineOnly])e.addEventListener('change',rbChanged);u.date.addEventListener('input',rbChanged);
 rbUI=u;
 btn(boardBox,'Enviar para reagendamento em lote',()=>{checkedBoardSelection();showTab('resched');rbRefresh();}).classList.add('primary');
 rbRender();
}

