// Reagendamento individual: somente modal nativo dedicado, nenhum POST manual.
const QUICK_ATTEMPT_KEY='sphubs-quick-attempts-v0691';
let rescheduleDraft=null,rescheduleFeedback=null,rescheduleCollapsed=false;
function recordQuickAttempt(p,k,kind,message){try{const prev=read(sessionStorage,QUICK_ATTEMPT_KEY);const entries=Array.isArray(prev.entries)?prev.entries:[];entries.push({pipeline:p,id:k,kind,at:new Date().toISOString(),status:'not_started',category:issueCode(message)});sessionStorage.setItem(QUICK_ATTEMPT_KEY,JSON.stringify({entries:entries.slice(-40)}));}catch{}}
function rescheduleTitle(s){return fold(s).replace(/^atividade (vencida|agendada):\s*/,'');}
function rescheduleMatch(before,after,desired){return !!before&&!!after&&before.key===after.key&&after.due===desired&&rescheduleTitle(before.title)===rescheduleTitle(after.title)&&before.link===after.link;}
// 0.8.11.0: agendar/reagendar num botão só. scheduleTarget lê o card e decide: sem compromisso → novo (registro com compromisso);
// uma atividade pendente → reagenda; várias → reagenda só a próxima ação do cabeçalho, se ela for única e identificada.
function headerTask(d,tasks){const slot=currentSlot(d),hits=slot?tasks.filter(t=>t.due===slot):[];return hits.length===1?hits[0]:null;}
function scheduleTarget(d,r){
 const tasks=pendingTasks(d,r);
 if(!tasks.length){if(liveState(r)==='none'&&currentNone(d))return {mode:'new'};throw Error('Compromisso do card não confirmado. Aguarde o card carregar e tente de novo.');}
 if(tasks.length===1)return {mode:'reschedule',task:tasks[0],others:0};
 const a=headerTask(d,tasks);if(!a)throw Error('Há '+tasks.length+' atividades pendentes e a próxima ação do card não está identificada. Conclua no CRM as que sobraram e tente de novo.');
 return {mode:'reschedule',task:a,others:tasks.length-1};
}
function rescheduleTarget(d,r,many=false){const tasks=pendingTasks(d,r);const a=tasks.length===1?tasks[0]:many&&tasks.length>1?headerTask(d,tasks):null;if(!a)throw Error(tasks.length?'Há '+tasks.length+' atividades pendentes e a próxima ação do card não está identificada. Conclua no CRM as que sobraram e tente de novo.':'Card sem compromisso pendente para reagendar.');if(currentSlot(d)!==a.due)throw Error('Próxima atividade não coincide com o histórico.');const rows=activityRows(d,r).filter(v=>v.key===a.key&&v.open&&v.mine);if(rows.length!==1)throw Error('Atividade não identificada.');const li=rows[0].li;const buttons=all('button.crm360-occ-act-postpone[data-activity-id]',li).filter(b=>id(b.getAttribute('data-activity-id'))===a.key);return {task:a,button:buttons.length===1?buttons[0]:null,li};}
// The native pencil is visibility:hidden until the row actions are revealed.
// Discover by exact identity, never by visibility alone. Keep visibility/hit-test at click time.

function rescheduleHit(b){if(!sanWritable(b))return false;const q=b.getBoundingClientRect(),x=q.left+q.width/2,y=q.top+q.height/2;if(x<0||y<0||x>=innerWidth||y>=innerHeight)return false;const t=document.elementFromPoint(x,y);return !!t&&(t===b||b.contains(t));}
function rescheduleHitDetails(b){try{const q=b.getBoundingClientRect(),x=q.left+q.width/2,y=q.top+q.height/2,t=document.elementFromPoint(x,y);const tech=v=>[...v?.classList||[]].filter(c=>/^(crm360-[a-z0-9_-]+|modal(?:-[a-z0-9_-]+)?|sphubs-[a-z0-9_-]+)$/i.test(c)).slice(0,8);return {x:Math.round(x),y:Math.round(y),viewport:[innerWidth,innerHeight],targetTag:b.tagName,hitTag:t?.tagName,hitClasses:tech(t),parentClasses:tech(t?.parentElement),hitOwn:!!t&&(t===b||b.contains(t))};}catch{return {unavailable:true};}}
function rescheduleHitReason(b){if(!sanWritable(b))return 'controle invisível ou desabilitado';const q=b.getBoundingClientRect(),x=q.left+q.width/2,y=q.top+q.height/2;if(x<0||y<0||x>=innerWidth||y>=innerHeight)return 'fora da área visível';const t=document.elementFromPoint(x,y);if(t?.closest('#sphubs-carteira-v02'))return 'painel sobre o controle';if(t?.closest('#crm360-overdue-commitment-dialog,.modal-backdrop,.modal.show,.modal.in'))return 'modal ou aviso sobre o controle';return 'controle encoberto por outra camada';}
function rescheduleModal(){const ms=all('#crm360-modal-postpone').filter(alertVisible);if(ms.length>1)throw Error('Mais de um modal de reagendamento aberto.');return ms[0]||null;}
// Only used by the reschedule verification path. Never click discard or retry closing.
function rescheduleUnsavedPresent(){return all('#crm360-unsaved-changes-modal').some(alertVisible)||document.body.classList.contains('crm360-unsaved-modal-open');}
function rescheduleUnsavedModal(){const ms=all('#crm360-unsaved-changes-modal.is-open[role="dialog"][aria-modal="true"]').filter(alertVisible);if(ms.length!==1||all('#crm360-unsaved-changes-modal').length!==1)return null;const m=ms[0],titles=all('#crm360-unsaved-title',m);return titles.length===1&&fold(titles[0].textContent)==='descartar alteracoes?'?m:null;}
function rescheduleKeepButton(m){if(!m||rescheduleUnsavedModal()!==m)return null;const bs=all('button.crm360-btn-secondary[data-crm360-unsaved-keep]',m);if(bs.length!==1)return null;const b=bs[0];return b.type==='button'&&!b.hasAttribute('data-crm360-unsaved-discard')&&fold(b.textContent)==='continuar editando'&&rescheduleHit(b)?b:null;}
async function rescheduleCloseForProof(r,step,deadline){
 let blocked=null;
 try{await closeForExec(r,true,deadline,d=>{if(!rescheduleUnsavedPresent())return;step.discardWarning=true;blocked=rescheduleUnsavedModal();throw Error('CRM solicitou confirmação de descarte ao fechar.');});}
 catch(e){if(!step.discardWarning)throw e;
  step.keepEditing='not_clicked';
  if(blocked&&verifyDrawer(r)&&rescheduleKeepButton(blocked)){const b=rescheduleKeepButton(blocked);assertScan();if(b&&rescheduleKeepButton(blocked)===b&&verifyDrawer(r)){b.click();step.keepEditing='clicked';const end=Math.min(deadline,Date.now()+3000);while(rescheduleUnsavedPresent()&&Date.now()<end){assertScan();await wait(100);}if(!rescheduleUnsavedPresent()){verifyDrawer(r);step.keepEditing='confirmed_closed';}}}
  throw Error(step.keepEditing==='confirmed_closed'?'CRM pediu descarte. Mantive o card aberto sem descartar dados. Confira o prazo após fechar e reabrir manualmente.':'CRM pediu descarte. Preserve as alterações e use Continuar editando se o aviso estiver aberto. Confira o prazo após reabrir manualmente.');
 }
}
// Acceptance is distinct from verification. Never treat an HTTP 200 alone as confirmation.
// <pure:activityProof> 0.9.1.1: prova de uma atividade específica pelo GET da Central (bootstrap.timeline.items).
// Conferido no CRM real em 20/12/2026 (card 1848, teste autorizado): cada atividade vem com activity_id, opportunity_id, owner_id,
// status (pending/completed), completed_at e due_at "AAAA-MM-DD HH:MM:SS". A próxima ação (next_activity) é sempre a mais cedo.
// Resultado: match | mismatch | missing (fora da página do histórico ou sem itens) | ambiguous. Só match confirma.
function activityItemProof(b,{opp,key,due,owner}){
 const items=b?.timeline?.items;
 if(!Array.isArray(items))return 'missing';
 const hits=items.filter(i=>i&&i.kind==='activity'&&String(i.activity_id??i.id)===String(key));
 if(!hits.length)return 'missing';
 if(hits.length>1)return 'ambiguous';
 const a=hits[0],o=b.opportunity||{};
 if(o.won_at||o.lost_at||String(o.id??opp)!==String(opp))return 'mismatch';
 if(String(a.opportunity_id)!==String(opp)||String(a.owner_id)!==String(owner))return 'mismatch';
 if(a.completed_at||a.status!=='pending')return 'mismatch';
 if(String(a.due_at||'').replace('T',' ').slice(0,16)!==due)return 'mismatch';
 return 'match';
}
// Com várias atividades, a próxima ação do card deve ser outra atividade pendente, com prazo até o novo prazo.
// Se a próxima ação for a própria reagendada, vale a prova normal; se for posterior ou desconhecida, não confirma.
function otherHeaderProof(b,key,due){
 const n=b?.next_activity,nk=String(n?.id??'');
 if(!nk||nk===String(key))return false;
 const items=Array.isArray(b?.timeline?.items)?b.timeline.items.filter(i=>i&&i.kind==='activity'&&String(i.activity_id??i.id)===nk):[];
 if(items.length!==1||items[0].completed_at||items[0].status!=='pending')return false;
 const nd=String(n.due_at||items[0].due_at||'').replace('T',' ').slice(0,16);
 return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(nd)&&nd<=due;
}
// 0.9.7.0: estado do prazo no servidor quando a tela não provou a gravação: 'done' (novo prazo), 'old' (prazo antigo) ou 'unknown'.
function rbServerState(b,{opp,key,old,desired,owner}){
 const n=b?.next_activity,at=due=>{
  if(activityItemProof(b,{opp,key,due,owner})==='match')return true;
  return !!n&&!n.completed_at&&!b.opportunity?.won_at&&!b.opportunity?.lost_at&&String(n.id??n.activity_id)===String(key)&&(n.owner_id==null||String(n.owner_id)===String(owner))&&String(n.due_at||'').replace('T',' ').slice(0,16)===due;
 };
 return at(desired)?'done':at(old)?'old':'unknown';
}
// </pure:activityProof>
// 0.9.1.1: opts.many aceita a resposta do POST sem exigir que a próxima ação seja a reagendada (no CRM real, com outro compromisso
// anterior, postpone_activity devolve activity_id = a reagendada e next_activity = a anterior). A prova do prazo vem depois, do GET.
function rescheduleServerEvidence(t,desired,opts={}){if(!t||t.dropped||t.transport?.overflow||t.transport?.handlerErrors)return false;const es=t.events||[],alias=t.activityAliases?.filter(a=>a.role==='rescheduled');if(alias?.length!==1)return false;const a=alias[0].alias,sends=es.filter(e=>/^net:send:(save_interaction|complete_activity|postpone_activity|cancel_activity)$/.test(e.event));if(sends.length!==1)return false;const q=sends[0];if(q.event!=='net:send:postpone_activity'||q.phase!=='reschedule_click'||q.method!=='POST'||!q.pathMatchesOpportunity||!['match','missing'].includes(q.requestOpportunity)||q.requestActivity!==a)return false;const replies=es.filter(e=>['net:direct:postpone_activity','net:done:postpone_activity'].includes(e.event)&&e.requestId===q.requestId);return replies.length>0&&replies.every(e=>e.status>=200&&e.status<300&&e.success===true&&e.responseActivity===a&&(opts.many===true||e.nextActivity===a&&e.nextDue===desired));}
// Strict fast verification is only for reschedule, not save_interaction or complete_activity.
function rescheduleCorrelatedEvidence(t,desired){
 if(!rescheduleServerEvidence(t,desired)||!t.net||!t.listener||!t.transport||t.transport.handlerErrors!==0||t.transport.overflow!==0||t.transport.unmatchedGlobal!==0)return false;
 const es=t.events||[],a=t.activityAliases.find(v=>v.role==='rescheduled').alias;
 const writes=t.transport.requests?.filter(v=>['save_interaction','complete_activity','postpone_activity','cancel_activity'].includes(v.kind));
 const q=es.find(v=>v.event==='net:send:postpone_activity');
 if(writes?.length!==1||!q||writes[0].requestId!==q.requestId||writes[0].kind!=='postpone_activity'||writes[0].phase!=='reschedule_click'||writes[0].category!=='success'||!writes[0].direct||writes[0].pendingAtStop||q.drawerSame!==true)return false;
 const replies=es.filter(v=>['net:direct:postpone_activity','net:done:postpone_activity'].includes(v.event));
 if(!replies.some(v=>v.event==='net:direct:postpone_activity')||replies.some(v=>v.requestId!==q.requestId||v.drawerSame!==true||!['match','missing'].includes(v.responseOpportunity)))return false;
 const posted=es.filter(v=>v.event==='crm360:opportunity-center:activity-postponed');
 const next=es.filter(v=>v.event==='crm360:opportunity:next-step-saved');
 return posted.length===1&&posted.every(v=>v.eventOpportunity==='match'&&v.eventSuccess===true&&v.activity===a&&v.drawerSame===true)&&next.length>=1&&next.every(v=>v.eventOpportunity==='match'&&v.activity===a&&v.due===desired&&v.naActivity===a&&v.drawerSame===true)&&!es.some(v=>v.event==='crm360:opportunity-center:closed');
}
function rescheduleLiveProof(r,origin,stage,approved,desired,trace){
 try{
  const d=verifyDrawer(r);rescheduleNative(d,r);
  if(d!==origin||ownerOf(d)!=='mine'||!isOpenOpportunity(d)||stageOf(d)!==stage||busyInside(d)||hasOtherModal()||rescheduleModal()||rescheduleUnsavedPresent())return 'context_unverified';
  if(!rescheduleCorrelatedEvidence(trace?.finish(),desired))return 'correlation_unverified';
  if(currentSlot(d)!==desired||traceSnapshot(r).cardDue!==desired)return 'next_due_unverified';
  return rescheduleVisibleHistory(d,r,approved,desired);
 }catch{return 'history_or_context_unverified';}
}
function rescheduleVisibleHistory(d,r,approved,desired){
 const tasks=pendingTasks(d,r);
 if(tasks.length!==1||!rescheduleMatch(approved,tasks[0],desired))return 'history_unverified';
 const raw=shadowProjection(d),matches=raw?.filter(v=>v.key===approved.key);
 if(matches?.length!==1)return 'structured_id_unverified';
 const a=matches[0];
 if(!a.valid||a.state!=='scheduled'||a.owner!==ME_ID||a.due!==desired||shadowIdentity(a.opps,r.id)!=='match')return 'structured_state_unverified';
 return 'match';
}
// Local to this tab. Re-opening alone does not prove the history is current.
function rescheduleHistoryPending(p,k){
 const key=p+':'+k,check=rescheduleHistoryChecks.get(key);
 if(!check)return false;
 try{
  const r={id:k};
  if(activePipeline()!==p||hasOtherModal()||rescheduleUnsavedPresent()||rescheduleModal())return true;
  const d=verifyDrawer(r);
  if(stageOf(d)!==check.stage||currentSlot(d)!==check.desired||traceSnapshot(r).cardDue!==check.desired)return true;
  if(rescheduleVisibleHistory(d,r,check.activity,check.desired)!=='match')return true;
  rescheduleHistoryChecks.delete(key);
  return false;
 }catch{return true;}
}
// Independent native GET proof, only if the visible next action and original drawer also agree.
function rescheduleTimelineProof(r,origin,stage,approved,desired,trace,source='get'){
 const read=(source==='post'?trace?.readReschedulePost?.(approved.key,desired):trace?.readRescheduleTimeline?.(approved.key,desired))||{result:'read_observer_unavailable'};
 if(read.result!=='match')return read;
 try{const d=verifyDrawer(r);rescheduleNative(d,r);if(d!==origin||ownerOf(d)!=='mine'||!isOpenOpportunity(d)||stageOf(d)!==stage||busyInside(d)||hasOtherModal()||rescheduleModal()||rescheduleUnsavedPresent()||!noDraft(d)||quickEditedForms.has(one('#crm360-occ-edit-form',d)))return {...read,result:'drawer_context_unverified'};if(!rescheduleCorrelatedEvidence(trace.finish(),desired))return {...read,result:'correlation_unverified'};if(currentSlot(d)!==desired||traceSnapshot(r).cardDue!==desired)return {...read,result:'next_due_unverified'};return read;}catch{return {...read,result:'drawer_context_unverified'};}
}
async function rescheduleObserveLive(r,origin,stage,approved,desired,trace,step,deadline,windowMs=1800){
 const start=Date.now(),end=Math.min(deadline,start+windowMs);let stable=0,source='';
 do{
  assertScan();proofDeadline(deadline);
  step.liveProof=rescheduleLiveProof(r,origin,stage,approved,desired,trace);
  step.timelineRead=rescheduleTimelineProof(r,origin,stage,approved,desired,trace);
  step.postRead=rescheduleTimelineProof(r,origin,stage,approved,desired,trace,'post');
  const match=step.liveProof==='match'?'correlated_live_history':step.postRead.result==='match'?'correlated_native_post':step.timelineRead.result==='match'?'correlated_native_get':'';
  if(match){if(!stable||source!==match){stable=Date.now();source=match;}if(Date.now()-stable>=300){step.liveProofMs=Date.now()-start;step.liveProofSource=match;return true;}}else{stable=0;source='';}
  if(Date.now()>=end)break;await wait(100);
 }while(true);
 step.liveProofMs=Date.now()-start;return false;
}
function rescheduleSync(ctx,host){const {d,r,p}=ctx;let h=host.querySelector('[data-sphubs-reschedule]');if(!h){h=document.createElement('details');h.dataset.sphubsReschedule='';h.open=!rescheduleCollapsed;h.addEventListener('toggle',()=>{if(h.isConnected)rescheduleCollapsed=!h.open;});const title=el('summary','Reagendar compromisso',h);const inner=el('div',undefined,h,'sphubs-reschedule-inner');const prev=el('p','',inner);prev.className='rs-prev';el('p','Altera apenas o prazo. Mantém a atividade original, sem novo atendimento.',inner,'sphubs-reschedule-note');const presets=el('div',undefined,inner,'sphubs-follow-controls sphubs-reschedule-presets');const controls=el('div',undefined,inner,'sphubs-follow-controls sphubs-reschedule-date');const dt=el('input',undefined,controls);dt.type='date';dt.setAttribute('aria-label','Nova data do reagendamento');const tm=el('input',undefined,controls);tm.type='time';tm.setAttribute('aria-label','Novo horário do reagendamento');const b=el('button','Reagendar sem novo registro',controls);b.type='button';b.className='sphubs-follow-btn';const info=el('p','',inner,'sphubs-follow-status');info.setAttribute('role','status');for(const n of [1,2,3,5,7,15,30]){const q=el('button','+'+n+'d',presets);q.type='button';q.onclick=()=>{dt.value=followDate(n);change();};}const change=()=>{if(rescheduleDraft){rescheduleDraft.date=dt.value;rescheduleDraft.time=tm.value;rescheduleFeedback=null;}rescheduleSync(ctx,host);};dt.oninput=change;tm.oninput=change;for(const ev of ['pointerdown','mousedown','dblclick','keydown','click'])h.addEventListener(ev,e=>e.stopPropagation());host.append(h);}
 const dt=h.querySelector('input[type=date]'),tm=h.querySelector('input[type=time]'),b=h.querySelector('.sphubs-follow-btn'),prev=h.querySelector('.rs-prev'),info=h.querySelector('[role=status]');let a=null,why='';try{if(scanning||busy)throw Error('Outra operação em andamento.');if(cardBlocked(p,r.id))throw Error(rescheduleHistoryPending(p,r.id)?RESCHEDULE_HISTORY_PENDING:'Pendência deste card: confira antes de reagendar.');a=rescheduleTarget(d,r).task;}catch(e){why=e.message;}
 if(a&&(!rescheduleDraft||rescheduleDraft.p!==p||rescheduleDraft.id!==r.id||rescheduleDraft.key!==a.key||rescheduleDraft.oldDue!==a.due)){rescheduleDraft={p,id:r.id,key:a.key,oldDue:a.due,date:followDate(5),time:a.due.slice(11)};}
 if(rescheduleDraft?.p===p&&rescheduleDraft.id===r.id){if(dt.value!==rescheduleDraft.date)dt.value=rescheduleDraft.date;if(tm.value!==rescheduleDraft.time)tm.value=rescheduleDraft.time;}dt.min=followDate(0);dt.max=followDate(FOLLOW_MAX_DAYS);
 const expectedStage=stageOf(d),desired=dt.value+' '+tm.value,valid=!!a&&followValid(dt.value,tm.value)&&desired!==a.due;const label=a?'Atual: '+a.title+' · '+a.due:cardBlocked(p,r.id)?'Conferência pendente · não repita o reagendamento.': 'Selecione um card com compromisso pendente.';if(prev.textContent!==label)prev.textContent=label;if(b.disabled!==(!!why||!valid))b.disabled=!!why||!valid;for(const e of [dt,tm,...h.querySelectorAll('button:not(.sphubs-follow-btn)')])if(e.disabled!==!!why)e.disabled=!!why;const f=rescheduleFeedback?.p===p&&rescheduleFeedback.id===r.id?rescheduleFeedback.text:'';const text=f&&rescheduleHistoryPending(p,r.id)?f+' '+RESCHEDULE_HISTORY_PENDING:f||why||(a?'Mantém o ID e o horário original por padrão. Não registra novo contato.':'');if(info.textContent!==text)info.textContent=text;const statusKind=f?(f.startsWith('Reagendado e conferido:')?'ok':'error'):'';if(info.dataset.kind!==statusKind)info.dataset.kind=statusKind;b.onclick=async()=>{try{if(!a||!valid||why)throw Error('Confira o prazo antes de reagendar.');await rescheduleRun(r,p,a,dt.value,tm.value,expectedStage);}catch(e){recordQuickAttempt(p,r.id,'reschedule',e.message);rescheduleFeedback={p,id:r.id,text:'Não iniciado: '+e.message};say(rescheduleFeedback.text);quickSync();}};
}
// 0.6.9.2.1: avoid the native dirty-state bug at its source. No dirty reset or direct POST.
const OCC_BUILD='occ-kanban-no-dom-autopen-fix-20260828';
function compatibilityProblem(){
 if(storageFault)return storageFault;
 if(!navigator.locks?.request)return 'Trava entre abas indisponível.';
 if(![OCC_BUILD,'kanban-live-2e-20261015'].includes(window.CRM360_JS_BUILD))return 'Versão do CRM ainda não conferida.';
 if(!one('#crm360-kanban-board')||!DEFAULTS[activePipeline()])return 'Aguardando um funil reconhecido.';
 if(typeof window.jQuery!=='function')return 'Biblioteca nativa indisponível.';
 if(new Date().getTimezoneOffset()!==180)return 'Confira o fuso horário de Brasília no computador.';
 if(drawer()){
  const api=window.Crm360Occ;
  if(window.CRM360_JS_BUILD!==OCC_BUILD||!window.crm360CenterState||typeof window.jQuery.fn?.modal!=='function'||!api||['oppId','hasUnsavedChanges','isEditFormDirty','isInlineValueDirty','captureInteractionFormSnapshot','reloadCenterShell'].some(k=>typeof api[k]!=='function'))return 'Controles da Central não reconhecidos.';
  if(!one('#crm360-occ-interaction-form',drawer())||!stageOf(drawer()))return 'Aguardando o formulário e a etapa da Central.';
 }
 return '';
}
function mutationContext(d,r,stage,options={}){
 const issue=compatibilityProblem();showHealth(issue);if(issue)throw Error(issue);
 if(document.hidden||!executionOwned||stopScan||activePipeline()!==String(options.pipeline||pid))throw Error('Aba, trava ou funil mudou.');
 checkStorage();
 const n=rescheduleNative(d,r,options.allowOther);
 if(!liveCard(r))throw Error('Card ausente ou duplicado no Kanban.');
 if(!stage||stageOf(d)!==stage||hasOtherModal(options.modal)||alertDialogs().length||busyInside(d))throw Error('Etapa, janela ou estado do card mudou.');
 if(!options.filled&&!rescheduleFormClean(n,d))throw Error('Preserve as alterações da Central. Formulário não confirmado como limpo.');
 if(options.filled&&(n.api.isEditFormDirty()||n.api.isInlineValueDirty()||quickEditedForms.has(one('#crm360-occ-edit-form',d))))throw Error('Há outras edições no card.');
 return n;
}
function assertIntent(r){
 const item=currentSanLog().items?.find(i=>i.id===r.id);
 if(!item||currentSanLog().pipeline!==sanLog.pipeline||currentSanLog().startedAt!==sanLog.startedAt||item.status!=='writing'||JSON.stringify(recordOnly(item))!==JSON.stringify(recordOnly(sanLog.items.find(i=>i.id===r.id))))throw Error('Gravação suspensa. O registro de segurança mudou.');
}
function taskIdentity(d,r,key){
 const a=all('li[data-kind="activity"][data-activity-id]',d).filter(v=>v.dataset.activityId===key);
 if(a.length!==1||a[0].dataset.ownerId!==ME_ID||(a[0].hasAttribute('data-opportunity-id')&&a[0].dataset.opportunityId!==r.id))return null;
 return a[0];
}
function requireTask(d,r,key){
 const a=taskIdentity(d,r,key);
 if(!a||!['scheduled','pending','overdue','today','upcoming'].includes(a.dataset.activityState)||!one('input.crm360-occ-complete-activity[data-activity-id="'+key+'"][data-opportunity-id="'+r.id+'"]',a))throw Error('Identidade ou responsável da atividade divergente.');
}

function rescheduleNative(d,r,allowOther=false){
 const api=window.Crm360Occ,s=window.crm360CenterState,jq=window.jQuery;
 if(window.CRM360_JS_BUILD!==OCC_BUILD)throw Error('Build da Central mudou; reagendamento rápido bloqueado.');
 if(!api||!s||typeof jq!=='function'||typeof jq.fn?.modal!=='function'||['oppId','hasUnsavedChanges','isEditFormDirty','isInlineValueDirty','captureInteractionFormSnapshot','reloadCenterShell'].some(k=>typeof api[k]!=='function'))throw Error('API nativa da Central indisponível.');
 if(!s.open||String(s.oppId)!==r.id||String(api.oppId())!==r.id||verifyDrawer(r)!==d||(!allowOther&&ownerOf(d)!=='mine')||!isOpenOpportunity(d))throw Error('Identidade, responsável ou estado da Central não conferem.');
 assertSameUser(s.bootstrap);
 const opp=s.bootstrap?.opportunity,stageNode=one('#crm360-stage-pipeline .crm360-stage-node.is-current',d);
 if(!opp||!stageNode||!stageOf(d)||!id(opp.stage_id)||(!allowOther&&String(opp.owner_id)!==ME_ID)||(opp.id!=null&&String(opp.id)!==r.id)||(opp.pipeline_id!=null&&String(opp.pipeline_id)!==activePipeline())||(stageNode.dataset.stageId&&stageNode.dataset.stageId!==String(opp.stage_id))||(opp.stage_name&&fold(opp.stage_name)!==fold(stageOf(d))))throw Error('ID, etapa, funil ou responsável diverge da Central.');
 if(s.processing||s.saving||s.sessionExpired||s.unsavedModalOpen||s.centerConfirmOpen||s.pendingUnsavedAction)throw Error('CRM ocupado ou com confirmação pendente.');
 return {api,s,jq};
}
function rescheduleFormClean(n,d){
 try{const raw=n.api.captureInteractionFormSnapshot(),snap=JSON.parse(raw),s=n.s;
 return n.api.hasUnsavedChanges()===false&&n.api.isEditFormDirty()===false&&n.api.isInlineValueDirty()===false&&raw===s.interactionBaseline&&s.scheduleEditMode===false&&!s.dirty&&!s.editFormDirty&&!s.scheduleProgrammaticUpdate&&!s.suppressDirtyTracking&&!s.suppressDirtyDepth&&!s.scheduleDirtyChannel&&!Object.keys(s.dirtyChannels||{}).length&&!Object.values(s.channelBodyDrafts||{}).some(v=>String(v||'').trim())&&snap.body===''&&snap.attachment==='0'&&snap.scheduleEnabled==='0'&&noDraft(d)&&!userInteractionForms.has(one('#crm360-occ-interaction-form',d))&&!quickEditedForms.has(one('#crm360-occ-edit-form',d));
 }catch{return false;}
}
function rescheduleHeaderMatches(d,key){const a=all('.crm360-occ-next[data-activity-id]',d);return a.length===1&&id(a[0].getAttribute('data-activity-id'))===key;}
function rescheduleHistoryViewDefault(d,s){
 // Defaults verified in the uploaded native source, not inferred from option order.
 return s.historyView==='all'&&one('#crm360-occ-timeline-filter',d)?.value==='commercial_activity'&&one('#crm360-occ-timeline-sort',d)?.value==='newest';
}
// Freeze trusted page interactions only during a bounded automated modal/reload. Synthetic native calls still work.
// In particular, prevent a manual confirm or a new draft while a native /load replaces the shell.
function rescheduleInteractionGuard(){
 const g={interrupted:false,stop:()=>{}};const types=['pointerdown','mousedown','click','dblclick','keydown','beforeinput','paste','drop','touchstart','submit'];
 const handler=e=>{if(!e.isTrusted)return;if(e.composedPath().includes(followGlobalStop)||e.composedPath().includes(rbPauseButton))return;g.interrupted=true;e.preventDefault();e.stopImmediatePropagation();};
 for(const t of types)window.addEventListener(t,handler,{capture:true,passive:false});
 g.stop=()=>{for(const t of types)window.removeEventListener(t,handler,true);};return g;
}
function rescheduleOpenModalDirect(n,key,ctx){
 if(rescheduleModal()||hasOtherModal()||rescheduleUnsavedPresent()||all('#crm360-modal-postpone').length!==1)throw Error('Modal nativo ausente ou outra janela aberta.');
 if(n.s.processing)throw Error('CRM processando outra ação.');
 const modal=one('#crm360-modal-postpone'),note=one('#crm360-postpone-note',modal);
 if(!note||norm(note.value))throw Error('Observação anterior no modal; preserve e confira manualmente.');
 ctx.modal=modal;ctx.prev={id:n.s.pendingActivityId??null,action:n.s.pendingActivityAction??null};ctx.key=key;
 n.s.pendingActivityId=Number(key);n.s.pendingActivityAction='postpone';
 n.jq(modal).modal('show');
}
function rescheduleAbortModal(n,ctx,r,d){
 if(!n||!ctx.prev||!ctx.modal)return 'not_opened';
 try{if(window.crm360CenterState!==n.s||verifyDrawer(r)!==d||n.s.processing||String(n.s.pendingActivityId)!==ctx.key||n.s.pendingActivityAction!=='postpone')return 'context_changed_preserved';
 if(rescheduleModal()===ctx.modal){const buttons=all('.modal-footer button[data-dismiss="modal"]',ctx.modal);if(buttons.length!==1||fold(buttons[0].textContent)!=='cancelar'||!sanWritable(buttons[0]))return 'cancel_unverified_preserved';buttons[0].click();}
 else if(rescheduleModal())return 'other_modal_preserved';
 n.s.pendingActivityId=ctx.prev.id;n.s.pendingActivityAction=ctx.prev.action;return 'restored';
 }catch{return 'abort_unverified_preserved';}
}
async function rescheduleServerRefresh(n,r,stage,approved,desired,trace,deadline){
 const t0=Date.now(),end=Math.min(deadline,t0+8000);let xhr=null,seen=0,g=null;const ns='ajaxSend.sphubs06920Reload';
 const onNavigate=()=>{try{if(xhr&&xhr.readyState!==4) xhr.abort();}catch{}};
 const listener=(_e,x,opts)=>{const route=shadowRoute(opts.url);if(route?.name==='load'&&route.pathId===r.id&&String(opts.type||opts.method).toUpperCase()==='GET'){seen++;if(seen===1)xhr=x;}};
 try{
 if(!trace?.timelineSettled)return {result:'timeline_observer_unavailable'};
 while(!trace.timelineSettled()){assertScan();if(Date.now()-t0>5000||Date.now()>=end)return {result:'native_timeline_get_pending'};await wait(100);}
 const d=verifyDrawer(r);n=rescheduleNative(d,r);if(stageOf(d)!==stage||currentSlot(d)!==desired||traceSnapshot(r).cardDue!==desired)return {result:'context_changed'};
 if(!rescheduleFormClean(n,d))return {result:'form_not_clean_preserved'};
 if(!rescheduleHistoryViewDefault(d,n.s))return {result:'custom_history_view_preserved'};
 if(hasOtherModal()||rescheduleModal()||rescheduleUnsavedPresent()||busyInside(d))return {result:'busy'};
 const content=one('#crm360-opp-center-content');if(!content||n.jq.ajaxSettings?.global===false)return {result:'shell_or_observer_unverified'};const old=one('.crm360-opportunity-center',content);if(!old)return {result:'shell_unverified'};
 assertScan();proofDeadline(end);g=rescheduleInteractionGuard();window.addEventListener('popstate',onNavigate,true);n.jq(document).on(ns,listener);
 // Final synchronous guard: no await between this check and the native read.
 if(!rescheduleFormClean(n,d)||verifyDrawer(r)!==d)return {result:'form_not_clean_preserved'};
 trace.mark('reschedule_refresh');const started=Date.now();n.api.reloadCenterShell();
 if(seen!==1||!xhr)return {result:'load_observer_unverified'};
 let stable=null,since=0;
 while(Date.now()<end){
  if(stopScan)return {result:'refresh_stopped'};
  if(seen!==1)return {result:'multiple_loads'};
  if(xhr.readyState===4&&xhr.status!==200)return {result:'load_http_failure'};
  const current=one('.crm360-opportunity-center',content);
  const ready=current&&current!==old&&xhr.readyState===4&&readyCard(r);
  if(ready){if(stable!==current){stable=current;since=Date.now();}if(Date.now()-since>=400){
   const d2=verifyDrawer(r),n2=rescheduleNative(d2,r),out={reloadMs:Date.now()-started,userInteractionBlocked:g.interrupted};
   if(!rescheduleFormClean(n2,d2))return {...out,result:'dirty_after_reload'};
   if(stageOf(d2)!==stage||currentSlot(d2)!==desired||traceSnapshot(r).cardDue!==desired||!rescheduleHeaderMatches(d2,approved.key))return {...out,result:'next_due_mismatch'};
   return {...out,result:rescheduleVisibleHistory(d2,r,approved,desired)};
  }}else{stable=null;since=0;}
  await wait(100);
 }
 return {result:'load_timeout'};
 }catch{return {result:'reload_unverified'};}
 finally{try{if(xhr&&xhr.readyState!==4&&typeof xhr.abort==='function')xhr.abort();}catch{}try{n.jq(document).off(ns,listener);}catch{}window.removeEventListener('popstate',onNavigate,true);g?.stop();}
}
async function rescheduleRun(r,p,approved,date,time,expectedStage=stageOf(verifyDrawer(r)),opts={}){const many=opts.many===true,memo=typeof opts.note==="string"?opts.note.trim().slice(0,500):"";
 if(scanning||busy||activePipeline()!==p||!navigator.locks?.request)throw Error('Aguarde a operação atual ou verifique a trava entre abas.');assertCardFree(p,r.id);const desired=date+' '+time;if(!followValid(date,time)||approved.due===desired)throw Error('Escolha outro prazo futuro válido.');if(!confirm('Reagendar somente a atividade #'+approved.key+' do card #'+r.id+'?\nAnterior: '+approved.due+'\nNovo: '+desired+'\nNão cria outro atendimento.'))return;
 return await executionLock(async lock=>{if(!lock)throw Error('Outra aba está executando.');if(scanning||busy||activePipeline()!==p)throw Error('Estado mudou.');assertCardFree(p,r.id);checkAlert();let d=verifyDrawer(r),target=rescheduleTarget(d,r,many);if(stageOf(d)!==expectedStage||!taskSame(approved,target.task)||rescheduleModal())throw Error('Atividade ou modal mudou.');const stage=stageOf(d),form=one('#crm360-occ-edit-form',d),sig=quickFormSignature(form),interactionForm=one('#crm360-occ-interaction-form',d),interactionSig=quickFormSignature(interactionForm);if(!sig)throw Error('Formulário não identificado.');if(pid!==p||!rows.some(v=>v.id===r.id))scan();if(pid!==p||!rows.some(v=>v.id===r.id))throw Error('Card não carregado.');
 const prior=lastScan,started=Date.now(),deadline=started+40000;let item=null,step=null,trace=null,clicked=false,n=null,modalGuard=null,modalCtx={};scanning=true;followRunning=true;followGlobalStop.hidden=false;stopScan=false;pauseScan=false;pausedAt=0;pausedTotal=0;scanStarted=started;popupAllowed=autoPopup.checked;popupLimit=+popupCap.value;popupClosed=0;lastScan={requested:1,read:0,manualPauses:0,manualResumes:0};scanContext='Reagendamento · #'+r.id;rescheduleActive=true;
 try{if(!body.hidden)toggle.click();quickSync();await scanGate(deadline);d=verifyDrawer(r);target=rescheduleTarget(d,r,many);if(!taskSame(approved,target.task)||stageOf(d)!==stage||one('#crm360-occ-edit-form',d)!==form||quickFormSignature(form)!==sig||rescheduleModal())throw Error('Estado mudou antes de abrir o modal.');n=rescheduleNative(d,r);if(!rescheduleFormClean(n,d))throw Error('Formulário nativo não está comprovadamente limpo. Preserve as alterações.');if(!rescheduleHeaderMatches(d,approved.key))throw Error('Próxima ação não corresponde à atividade alvo.');assertScan();const opened=performance.now();modalGuard=rescheduleInteractionGuard();rescheduleOpenModalDirect(n,approved.key,modalCtx);
 const modal=await until(()=>{const m=rescheduleModal();return m===modalCtx.modal&&(m.classList.contains('in')||m.classList.contains('show'))?m:null;},'modal Reagendar',250,deadline);const dt=one('#crm360-postpone-date',modal),tm=one('#crm360-postpone-time',modal),note=one('#crm360-postpone-note',modal),save=one('#crm360-postpone-confirm',modal);if(![dt,tm,note,save].every(sanWritable)||norm(note.value))throw Error('Modal não identificado ou observação já preenchida.');const modalMs=Math.round(performance.now()-opened);setField(dt,date);setField(tm,time);if(memo)setField(note,memo);await scanGate(deadline);
 // Do not use pendingTasks here: the intended native modal is open. Validate exact original line directly.
 const same=activityRows(verifyDrawer(r),r).filter(v=>v.key===approved.key&&v.open&&v.mine&&v.due===approved.due&&v.text===approved.text);if(modalGuard.interrupted||!rescheduleFormClean(rescheduleNative(d,r),d)||String(n.s.pendingActivityId)!==approved.key||n.s.pendingActivityAction!=='postpone'||!rescheduleHeaderMatches(d,approved.key)||same.length!==1||verifyDrawer(r)!==d||ownerOf(d)!=='mine'||!isOpenOpportunity(d)||stageOf(d)!==stage||!noDraft(d)||quickFormSignature(form)!==sig||rescheduleModal()!==modal||one('#crm360-postpone-date',modal)!==dt||one('#crm360-postpone-time',modal)!==tm||one('#crm360-postpone-note',modal)!==note||one('#crm360-postpone-confirm',modal)!==save||dt.value!==date||tm.value!==time||norm(note.value)!==norm(memo)||!rescheduleHit(save)||!followValid(date,time))throw Error('Alvo, formulário ou prazo mudou; nada enviado pelo gerenciador.');
 step={kind:'reschedule',activityId:approved.key,due:approved.due,desiredDue:desired,modalMs};replaceSanLog({pipeline:p,mode:'quick_reschedule',startedAt:new Date(started).toISOString(),items:[{id:r.id,name:r.name,status:'pending',total:1,completed:0,steps:[step]}]});item=sanLog.items[0];sanInvalidateAgenda(r);try{trace=startNativeTrace(r,{oldKey:approved.key,newKey:approved.key,date,time,stage});trace.mark('reschedule_click');}catch{}item.status='writing';sanPersist();assertScan();mutationContext(d,r,stage,{modal,pipeline:p});assertIntent(r);requireTask(d,r,approved.key);
 if(modalGuard.interrupted||!rescheduleFormClean(rescheduleNative(d,r),d)||String(n.s.pendingActivityId)!==approved.key||n.s.pendingActivityAction!=='postpone'||!rescheduleHit(save)||rescheduleModal()!==modal)throw Error('Estado mudou antes do envio. Nenhum POST autorizado.');const sentAt=performance.now();clicked=true;save.click();await until(()=>!rescheduleModal()&&!hasOtherModal(),'fechar modal de reagendamento',300,Math.min(deadline,Date.now()+12000));step.clickToModalClosedMs=Math.round(performance.now()-sentAt);modalGuard.stop();modalGuard=null;
 // First seek exact updated activity + correlated response + native events in the original drawer.
 await scanGate(deadline);let liveOK=await rescheduleObserveLive(r,d,stage,approved,desired,trace,step,deadline);
 // 0.9.1.1: com várias atividades, o cabeçalho continua mostrando a mais cedo e o histórico da tela só mostra a reagendada depois de
 // recarregar. Prova alternativa, uma leitura só: resposta do POST com a mesma atividade + GET da Central com essa atividade
 // pendente, sua, no novo prazo, e a próxima ação sendo outra pendente anterior. Sem isso, continua pendência como antes.
 if(!liveOK&&many){
  step.manyAccepted=rescheduleServerEvidence(trace?.finish(),desired,{many:true});
  if(step.manyAccepted){
   let b=null;try{b=await rbLoadJSON(r,p,true);}catch(e){step.manyServerItem='read_failed';fault('agenda','reagendar','prova_varias','operacional',e,{recoverable:true,state:'nao_confirmado'});}
   if(b){step.manyServerItem=activityItemProof(b,{opp:r.id,key:approved.key,due:desired,owner:ME_ID});step.manyHeader=otherHeaderProof(b,approved.key,desired);
    if(step.manyServerItem==='match'&&step.manyHeader){liveOK=true;step.liveProofSource='server_timeline_item';step.liveProof='server_item';}}
  }
 }
 // Read-only diagnostic: native forms may be changed by the CRM itself after a successful POST.
 step.formDiagnostic={editFormSame:one('#crm360-occ-edit-form',d)===form,editSignatureUnchanged:quickFormSignature(form)===sig,interactionFormSame:one('#crm360-occ-interaction-form',d)===interactionForm,interactionSignatureUnchanged:interactionSig===null?null:quickFormSignature(interactionForm)===interactionSig,editTracked:quickEditedForms.has(form),draftEmpty:noDraft(d),unsavedModalVisible:rescheduleUnsavedPresent()};
 if(!liveOK){step.closeDiagnostic='Fechamento automático suspenso nesta versão de teste.';throw Error('Prova do histórico insuficiente. Central preservada; confira manualmente em Pendências.');}
 // Persist the confirmed write before any optional UI refresh. No retry on refresh failure.
 rescheduleHistoryChecks.set(p+':'+r.id,{activity:{key:approved.key,title:approved.title,link:approved.link},desired,stage});
 step.historyStatusAtConfirmation='pending';step.writeConfirmed=true;step.confirmationMode=step.liveProofSource;step.serverAccepted=rescheduleServerEvidence(trace?.finish(),desired);item.status='uncertain';sanPersist();lastScan.read=1;trace?.mark('reschedule_verified');rbLedgerPut(p,r.id,date);
 evRecord({pipe:p,opp:r.id,type:'compromisso_reagendado',status:'confirmado_crm',source:'reagendar',activityId:/^\d+$/.test(String(approved.key))?approved.key:null,dueAt:String(desired).replace(' ','T'),occurredAt:new Date().toISOString(),key:String(approved.key).replace(/\D/g,'').slice(0,12)+'.'+String(desired).replace(/\D/g,'')});
 step.dirtyAfterPost=n.api.hasUnsavedChanges();step.scheduleEditModeAfterPost=n.s.scheduleEditMode;
 if(step.dirtyAfterPost!==false||step.scheduleEditModeAfterPost!==false||!rescheduleFormClean(n,verifyDrawer(r))){step.historyRefresh={result:'form_not_clean_preserved'};}
 else if(step.liveProof==='match'){step.historyRefresh={result:'match',source:'live_history'};}
 else if(step.liveProof==='server_item'){step.historyRefresh={result:'match',source:'server_timeline_item'};}
 else{step.historyRefresh=await rescheduleServerRefresh(n,r,stage,approved,desired,trace,deadline);}
 if(step.historyRefresh.result==='match'){step.historyStatusAtConfirmation=step.historyRefresh.source==='live_history'?'matched':step.historyRefresh.source==='server_timeline_item'?'matched_server_item':'matched_server_reload';item.status='done';item.completed=1;rescheduleHistoryChecks.delete(p+':'+r.id);}
 step.closeDiagnostic='Fechamento manual; nunca descarte automaticamente.';sanPersist();
 const verified=item.status==='done';
 rescheduleFeedback={p,id:r.id,text:verified?'Reagendado e conferido: '+desired+'. Mesmo ID preservado. Histórico atualizado.':'Histórico não conferido. Preserve o card e confira em Pendências. Não repita.'};
 return {confirmed:verified,historyVerified:verified};
 }catch(e){if(!clicked&&modalCtx.prev){const result=rescheduleAbortModal(n,modalCtx,r,d);if(step)step.modalAbort=result;}if(step&&clicked){try{step.serverAccepted=rescheduleServerEvidence(trace?.finish(),desired);}catch{}if(!step.writeConfirmed)step.confirmationMode='manual_pending';}if(item){if(item.status!=='done')item.status=clicked?'uncertain':'skipped';item.error=e.message;try{sanPersist();}catch(e){fault('saneamento','registro','gravar_pendencia','critica',e,{recoverable:true});}}else recordQuickAttempt(p,r.id,'reschedule',e.message);rescheduleFeedback={p,id:r.id,text:(clicked?(step?.writeConfirmed?'Histórico ainda pendente: ':step?.serverAccepted?'Servidor respondeu com sucesso · conferência pendente: ':'Resultado incerto: '):'Não iniciado: ')+e.message+' Não repita sem conferir.'};say(rescheduleFeedback.text);return {confirmed:false,historyVerified:false};
 }finally{try{modalGuard?.stop();}catch{}try{trace?.mark('end');trace?.stop();if(step&&trace){step.nativeTrace=trace.finish();step.serverAccepted=rescheduleServerEvidence(step.nativeTrace,desired);}}catch{}if(item){sanLog.finishedAt=new Date().toISOString();sanLog.lastRun={elapsedSeconds:Math.round((Date.now()-started)/1000),elapsedMs:Date.now()-started,popupTemporaryCloses:popupClosed,verificationReopens:lastScan.verificationReopens||0,gateCalls:lastScan.gateCalls||0,gateWaitMs:lastScan.gateWaitMs||0,openCalls:lastScan.openCalls||0,openMs:lastScan.openMs||0,closeCalls:lastScan.closeCalls||0,closeMs:lastScan.closeMs||0};try{sanPersist();}catch(e){fault('saneamento','registro','gravar_pendencia','critica',e,{recoverable:true});}}lastScan=prior;scanning=false;followRunning=false;rescheduleActive=false;followGlobalStop.hidden=true;stopScan=false;pauseScan=false;pausedAt=0;popupAllowed=false;scanContext='';try{sanRender();scan();}catch{}if(rescheduleFeedback)say(rescheduleFeedback.text+(rescheduleHistoryPending(p,r.id)?' '+RESCHEDULE_HISTORY_PENDING:''));quickSync();}
 });
}

