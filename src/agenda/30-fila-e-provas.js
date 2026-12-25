// Uma aba duplicada recebe uma cópia de sessionStorage. Ela nunca herda autorização.
let journal=read(sessionStorage,EKEY);
journal=journal.items?{...logOnly(journal),restored:true,stop:'Fila anterior apenas para conferência. Gere uma nova prévia para os itens não iniciados.'}:null;
const execBox=el('div',undefined,planBox,'section');el('h4','Execução automática · lote autorizado',execBox);
el('p','Confira as atividades antes de autorizar o lote. Após a aprovação, só os registros que continuarem iguais serão alterados. Novo compromisso antes de concluir o antigo. Não registra perdas.',execBox,'muted');
const execConsent=el('input',undefined,el('label',undefined,execBox));execConsent.type='checkbox';execConsent.parentElement.append(document.createTextNode(' Revisei a fila e autorizo registrar as notas e concluir exclusivamente os compromissos vencidos correspondentes.'));
const execLine=el('p','Nenhuma execução registrada.',execBox,'warn');
const execDetails=el('div',undefined,execBox);execDetails.style.cssText='max-height:150px;overflow:auto';
btn(execBox,'Executar fila planejada',startExecution);btn(execBox,'Retomar fila salva',resumeExecution);
btn(execBox,'Encerrar fila após revisão manual',()=>executionLock(async()=>{
 if(!journal)return;
 if(journal.items.some(i=>!['pending','done','skipped'].includes(i.status)))throw Error('Confira cada card incerto na aba Pendências.');
 if(!confirm('Encerrar esta fila local? Itens não iniciados exigirão uma nova prévia.'))return;
 rememberRun(journal,'agenda');sessionStorage.removeItem(EKEY);journal=null;renderExecution();renderHolds();
}));
function renderExecution(){execDetails.replaceChildren();refreshExecutionUI();if(!journal){execLine.textContent='Nenhuma execução registrada.';return;}const uncertain=journal.items.filter(x=>!['pending','done','skipped'].includes(x.status));for(const x of uncertain)el('p',`Revisão necessária: #${x.id} · ${x.date} às ${x.time}. Feche e reabra este card, confira o novo compromisso e a conclusão anterior. Revise na aba Pendências. Não repita a gravação.`,execDetails,'warn');const done=journal.items.filter(x=>x.status==='done').length,skipped=journal.items.filter(x=>x.status==='skipped').length;execLine.textContent=`Funil ${journal.pipeline} · ${done}/${journal.items.length} confirmados · ${skipped} ignorados${journal.stop?' · '+journal.stop:''}`;for(const x of journal.items){el('p',`#${x.id} · ${x.date} ${x.time} · ${x.status}${x.error?' · '+x.error:''}`,execDetails,'muted');}}
// Reconciliation is read-only in CRM, and only acknowledges a fully verified item.
function recoverableProof(x){return !x.keep&&['save_requested','save_observed','new_verified','completion_requested','final_verification'].includes(x.phase||x.status);}
function reconciliationProof(d,r,x){
 if(!d||!x.note||!noDraft(d)||busyInside(d)||ownerOf(d)!=='mine'||!isOpenOpportunity(d)||stageOf(d)!==x.stage||currentSlot(d)!==x.date+' '+x.time)return null;
 const a=exactNew(d,r,x),acts=activityRows(d,r),open=acts.filter(y=>y.open);
 if(!a||!taskIdentity(d,r,a.key)||(x.newKey&&x.newKey!==a.key)||open.length!==1||open[0].key!==a.key)return null;
 if(replacesOld(x)&&(!x.oldKey||!x.oldSlot||!completedTaskProof(d,r,x.approvedOld||{key:x.oldKey})))return null;
 return a;
}
function reconcileVerified(){if(journal?.restored)throw Error('Confira o card na aba Pendências.');
 if(scanning||busy||!journal||journal.pipeline!==pid||activePipeline()!==pid)throw Error('Abra o mesmo funil da fila e pare qualquer execução.');
 const uncertain=journal.items.filter(x=>!['pending','done','skipped'].includes(x.status));
 if(uncertain.length!==1||!recoverableProof(uncertain[0]))throw Error('Não há exatamente um salvamento verificável.');
 const x=uncertain[0],r=rows.find(y=>y.id===x.id);if(!r)throw Error('Leia o Kanban primeiro.');
 checkAlert();const d=verifyDrawer(r);if(hasOtherModal()||!readyCard(r)||!reconciliationProof(d,r,x))throw Error('Ainda não foi possível confirmar nota, agenda e atividade anterior. Feche e reabra o mesmo card e confira o histórico. Não registre outra nota.');
 if(!confirm('Você reabriu o card #'+x.id+' e conferiu no histórico o novo compromisso '+x.date+' às '+x.time+(replacesOld(x)?' e a conclusão da atividade anterior':'')+'? Isso apenas confirma o item na fila local, sem gravar nada no CRM.'))return;
 checkAlert();const fresh=verifyDrawer(r),a=reconciliationProof(fresh,r,x);if(hasOtherModal()||!readyCard(r)||!a)throw Error('Dados mudaram durante a conferência.');
 x.newKey=a.key;journal.stop='';mark(x,'done');clearCardWarnings(pid,r.id);const saved=resultTouch(pid,r.id);quickSync();if(!saved)return;say('Item confirmado sem nova gravação. Feche o card e use Retomar fila salva para os demais.');
}
function persistJournal(){
 if(journal){
  if(!executionOwned)throw Error('Fila sem trava de execução.');
  if(!journal.restored)syncAgendaHolds(journal);
  persistChecked(sessionStorage,EKEY,logOnly(journal));
  if(!journal.restored&&journal.items.some(i=>i.status==='uncertain'))rememberRun(journal,'agenda');
 }
 renderExecution();
}
function mark(x,status,error=''){x.status=status;delete x.phase;x.error=error;x.updatedAt=Date.now();persistJournal();}
function parsedSlot(text){const input=String(text||'');const re=/\b(\d{2})\/(\d{2})\/(\d{4})\s+(?:às\s+)?(\d{2}):(\d{2})(?::\d{2})?\b/gi;const slots=new Set();let m;while((m=re.exec(input))!==null){slots.add(`${m[3]}-${m[2]}-${m[1]} ${m[4]}:${m[5]}`);if(slots.size>1)return '';}return slots.size===1?slots.values().next().value:'';}
function currentSlot(d){const n=one('#crm360-occ-next-wrap',d);if(!alertVisible(n))return '';const text=parsedSlot(n.innerText),a=all('.crm360-occ-next[data-activity-id]',n).filter(alertVisible);return a.length>1?'':a.length===1?corroborateSlot(text,a[0].getAttribute('data-due-date'),a[0].getAttribute('data-due-time')):text;}
function currentNone(d){const n=one('#crm360-occ-next-wrap',d);return alertVisible(n)&&fold(n.innerText).includes('sem proxima atividade')&&!currentSlot(d);}
function isOpenOpportunity(d){const b=one('header .crm360-center-status-btn.is-active[data-status]',d);return alertVisible(b)&&b.dataset.status==='open'&&fold(b.innerText)==='em andamento';}
function activityRows(d,r){return all('input.crm360-occ-complete-activity[data-activity-id][data-opportunity-id]',d).filter(e=>alertVisible(e)&&id(e.getAttribute('data-opportunity-id'))===r.id).map(e=>{const li=e.closest('li.crm360-occ-timeline-item.crm360-history-card'),text=li?.innerText||'';const lines=text.split(/\r?\n/).map(norm).filter(Boolean);const due=lines.filter(t=>/^Previst[ao]\s+para\s*:/i.test(t));const owners=lines.filter(t=>/^Respons[aá]vel pelo pr[oó]ximo passo\s*:/i.test(t));return {e,li,key:id(e.getAttribute('data-activity-id')),text,lines,due:due.length===1&&(!li?.getAttribute('data-activity-id')||id(li.getAttribute('data-activity-id'))===id(e.getAttribute('data-activity-id')))?corroborateSlot(parsedSlot(due[0]),li?.getAttribute('data-due-date'),li?.getAttribute('data-due-time')):'',mine:owners.length===1&&fold(owners[0])==='responsavel pelo proximo passo: '+fold(ME_NAME)&&(!li?.getAttribute('data-owner-id')||li.getAttribute('data-owner-id')===ME_ID)&&(!li?.getAttribute('data-kind')||li.getAttribute('data-kind')==='activity'),open:!e.checked&&!e.disabled,checked:e.checked};}).filter(a=>a.li&&a.key);}
function exactOld(d,r,slot,allowFuture=false,key=''){const a=activityRows(d,r).filter(x=>x.open&&x.mine&&x.due===slot&&(!key||x.key===key)&&x.lines.some(t=>allowFuture?/^atividade (vencida|agendada):/.test(fold(t)):fold(t).startsWith('atividade vencida:')));return a.length===1?a[0]:null;}
function replacesOld(x){return x.state==='overdue'||(x.state==='ok'&&x.replaceFuture===true);}
function approvedOldRow(d,r,x,slot){return exactOld(d,r,slot,x.state==='ok'&&(x.replaceFuture===true||x.keep===true),x.oldKey||'');}
function plannedSlotConflict(acts,x,old){const planned=x.date+' '+x.time;return acts.some(a=>a.due===planned&&(!old||a.key!==old.key));}
const QUICK_CHANNELS={note:{label:'Nota',save:['registrar nota'],titles:['retorno referente a nota']},call:{label:'Ligação',save:['registrar ligacao'],titles:['retorno referente a ligacao','retorno por ligacao','retorno de ligacao','retorno telefonico','realizar ligacao']},whatsapp:{label:'WhatsApp',save:['registrar whatsapp','registrar contato por whatsapp','registrar contato whatsapp'],titles:['retorno por whatsapp','retorno referente a whatsapp','retorno referente ao whatsapp']},proposal:{label:'Proposta',save:['registrar proposta'],titles:['retorno referente a proposta','retorno sobre proposta','retorno de proposta','acompanhar proposta','realizar acompanhamento da proposta','retorno referente a proposta comercial','retorno por proposta','acompanhar proposta comercial']}};
function allowedChannel(c){return typeof c==='string'&&Object.prototype.hasOwnProperty.call(QUICK_CHANNELS,c);}
function noteInLines(lines,note){const target=norm(note);if(!target)return false;for(let i=0;i<lines.length;i++){let t='';for(let j=i;j<lines.length;j++){t=norm(t+' '+lines[j]);if(t===target)return true;if(t.length>=target.length)break;}}return false;}
// Exact task identity first; a linked interaction can establish the channel when the native task title differs.
function linkedChannelProof(d,a,x){
 const links=a.lines.map(fold).map(t=>t.match(/^vinculada a interacao #(\d+)$/)).filter(Boolean);
 if(links.length!==1)return false;
 const linked=all('li.crm360-occ-timeline-item.crm360-history-card[data-interaction-id]',d).filter(li=>alertVisible(li)&&id(li.getAttribute('data-interaction-id'))===links[0][1]);
 if(linked.length!==1||linked[0]===a.li)return false;
 const lines=String(linked[0].innerText||'').split(/\r?\n/).map(norm).filter(Boolean);
 const heading={note:'nota registrada',call:'ligacao registrada',whatsapp:'whatsapp registrado',proposal:'proposta registrada'}[x.channel||'note'];
 if(!heading||!(fold(lines[0])===heading||fold(lines[0]).startsWith(heading+' '))||!noteInLines(lines,x.note))return false;
 const next=lines.map((t,i)=>/^proximo passo\s*:/.test(fold(t))?i:-1).filter(i=>i>=0);
 if(next.length!==1)return false;
 const i=next[0],parts=[lines[i]];for(let j=i+1;j<Math.min(i+4,lines.length);j++){if(/^responsavel pelo proximo passo\s*:/.test(fold(lines[j])))break;parts.push(lines[j]);}
 const owners=lines.filter(t=>/^responsavel pelo proximo passo\s*:/.test(fold(t)));
 return parsedSlot(parts.join(' '))===x.date+' '+x.time&&owners.length===1&&fold(owners[0])==='responsavel pelo proximo passo: '+fold(ME_NAME);
}
function taskProofMode(d,a,x){const c=x.channel||'note';if(!allowedChannel(c))return '';const titles=a.lines.map(fold).filter(t=>t.startsWith('atividade agendada:'));if(titles.length!==1)return '';const exact=QUICK_CHANNELS[c].titles.includes(titles[0].replace(/^atividade agendada:\s*/,''));if(exact&&noteInLines(a.lines,x.note))return 'native_title';return linkedChannelProof(d,a,x)?'linked_interaction':'';}
function exactNew(d,r,x){if(!allowedChannel(x.channel||'note'))return null;const matches=activityRows(d,r).filter(a=>a.open&&a.mine&&a.due===x.date+' '+x.time&&a.key!==x.oldKey&&!(x.preexistingKeys||[]).includes(a.key)).map(a=>({...a,proofMode:taskProofMode(d,a,x)})).filter(a=>a.proofMode);return matches.length===1?matches[0]:null;}
function proofSummary(d,r,x){const acts=activityRows(d,r),planned=acts.filter(a=>a.open&&a.due===x.date+' '+x.time),c=x.channel||'note';return {open:acts.filter(a=>a.open).length,planned:planned.length,plannedMine:planned.filter(a=>a.mine).length,knownTitle:planned.filter(a=>a.lines.some(t=>QUICK_CHANNELS[c]?.titles.includes(fold(t).replace(/^atividade agendada:\s*/,''))&&fold(t).startsWith('atividade agendada:'))).length,matchingNote:planned.filter(a=>noteInLines(a.lines,x.note)).length,linked:planned.filter(a=>a.lines.some(t=>/^vinculada a interacao #\d+$/.test(fold(t)))).length,matching:planned.filter(a=>a.mine&&a.key!==x.oldKey&&!(x.preexistingKeys||[]).includes(a.key)&&taskProofMode(d,a,x)).length,headerMatches:currentSlot(d)===x.date+' '+x.time};}
function channelTab(d,c){if(!allowedChannel(c))return null;const ids=drawerIdentity(d);if(ids.length!==1)return null;const b=one('button.crm360-occ-channel-btn[role="tab"]#crm360-channel-tab-'+c+'-'+ids[0],d);return b&&alertVisible(b)&&!b.disabled&&fold(b.innerText)===fold(QUICK_CHANNELS[c].label)?b:null;}
function activeQuickChannel(d){const tabs=all('button.crm360-occ-channel-btn[role="tab"]',d).filter(b=>alertVisible(b)&&(b.classList.contains('is-active')||b.classList.contains('active')||b.getAttribute('aria-selected')==='true'));if(tabs.length!==1)return '';return Object.keys(QUICK_CHANNELS).find(c=>channelTab(d,c)===tabs[0])||'';}

function liveState(r){const a=liveCard(r);if(!a)return 'unknown';const s=all('.crm360-card-task-signal',a.closest('.crm360-card')||a);return classify(s.length===1?s[0]:null);}
// Kanban updates the signal class and data-color-state separately; re-read briefly before treating a mismatch as a change.
async function settleLiveState(r,expected,tries=4){let s=liveState(r);for(let i=0;i<tries&&s==='unknown'&&s!==expected;i++){await wait(300);s=liveState(r);}return s;}
function checkedLive(r){assertScan();const d=verifyDrawer(r);if(ownerOf(d)!=='mine'||!isOpenOpportunity(d))throw Error('Responsável ou status da oportunidade mudou.');rescheduleNative(d,r);return d;}
function noDraft(d){const b=one('#crm360-occ-body',d),f=one('#crm360-occ-interaction-form',d);return !!b&&!norm(b.value)&&!!f&&!all('textarea',f).some(e=>norm(e.value))&&!all('input[type=file]',f).some(e=>e.files?.length);}
function fieldsFor(d,c='note'){const f=one('#crm360-occ-interaction-form',d),save=f&&one('.crm360-occ-save-btn',f),bo=f&&one('#crm360-occ-body',f),da=f&&one('#crm360-occ-next-date',f),ti=f&&one('#crm360-occ-next-time',f),ow=f&&one('#crm360-occ-next-owner',f),tg=f&&one('#crm360-occ-next-step-toggle',f);if(!f||!alertVisible(save)||save.disabled||(!allowedChannel(c)||!QUICK_CHANNELS[c].save.includes(fold(save.innerText))||(c!=='note'&&activeQuickChannel(d)!==c))||!alertVisible(bo)||bo.disabled||bo.readOnly||!da||!ti||!ow||ow.disabled||ow.value!==ME_ID||!tg||fold(ow.selectedOptions[0]?.textContent)!==fold(ME_NAME))return null;return {f,save,bo,da,ti,ow,tg};}
function hasOtherModal(allowed=null){return all('.modal.show,.modal.in,[role="dialog"][aria-modal="true"]').some(e=>alertVisible(e)&&!e.closest('#crm360-overdue-commitment-dialog')&&e!==drawer()&&e!==allowed&&e.id!=='crm360-opp-center-overlay');}
async function openForExec(r,deadline=0){const t=performance.now();try{return await openForExecImpl(r,deadline);}finally{if(lastScan){lastScan.openCalls=(lastScan.openCalls||0)+1;lastScan.openMs=Math.round((lastScan.openMs||0)+performance.now()-t);}}}
async function openForExecImpl(r,deadline=0){await scanGate(deadline);if(drawer())throw Error('Feche o card aberto antes de executar.');const a=await until(()=>{if(drawer())throw Error('Outro card foi aberto.');return liveCard(r);},'card disponível',0,deadline);assertScan();if(!a.isConnected||drawer()||liveCard(r)!==a)throw Error('Card mudou antes da abertura.');a.click();await until(()=>readyCard(r),'card e histórico estabilizarem',700,deadline);return verifyDrawer(r);}
// 0.10.12.0: a resposta do próprio CRM ("salvo com sucesso") é a prova da gravação quando traz os números e a data certos.
// Recusada = o CRM disse que não gravou. Qualquer dúvida = unknown, e a conferência pelo histórico continua como antes.
// <pure:respostaGravacao>
const replyId=v=>/^[1-9]\d*$/.test(String(v??''))?String(v):'';
function replyDue(a){
 const raw=a?.due_at||(a?.due_date?a.due_date+' '+(a.due_time||''):'');
 const m=String(raw||'').replace('T',' ').match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})(?::\d{2})?/);
 return m?m[1]+' '+m[2]:raw?'invalid':'';
}
// w: {kind,opp,planned,me,oldKey,newKey,known:[tarefas que já existiam]}
function writeReply(w,status,j){
 const out=(verdict,reason,key='')=>({verdict,reason,key});
 if([400,401,403,404,405,409,419,422,429].includes(status))return out('refused','http_refused');
 if(status!==200)return out('unknown',status?'http_error':'connection_lost');
 if(!j||typeof j!=='object'||Array.isArray(j))return out('unknown','unreadable');
 const key=replyId(j.activity_id),next=j.next_activity||null,nextKey=replyId(next?.id??next?.activity_id);
 if(j.success===false)return key||replyId(j.interaction_id)?out('unknown','contradictory'):out('refused','crm_refused');
 if(j.success!==true)return out('unknown','no_success');
 const opps=[j.opportunity_id,j.opportunity?.id,j.activity?.opportunity_id,j.interaction?.opportunity_id,j.card?.opportunity_id,next?.opportunity_id].filter(v=>v!=null&&v!=='');
 if(opps.some(v=>String(v)!==w.opp))return out('unknown','other_card');
 // Registro sem próximo contato (ligação avulsa): não nasce compromisso. A prova é o número do registro novo.
 if(w.kind==='save_interaction'&&!w.planned)return replyId(j.interaction_id)?out('confirmed','confirmed'):out('unknown','no_interaction_id');
 if(!key)return out('unknown','no_activity_id');
 const wrongOwner=a=>[a?.owner_id,a?.assigned_to].some(v=>v!=null&&v!==''&&String(v)!==w.me);
 if(w.kind==='complete_activity'){
  if(key!==w.oldKey)return out('unknown','other_activity');
  if(!w.newKey||nextKey!==w.newKey)return out('unknown','next_not_matching');
  if(replyDue(next)!==w.planned)return out('unknown','other_date');
  return wrongOwner(next)?out('unknown','other_owner'):out('confirmed','confirmed',w.newKey);
 }
 if(key===w.oldKey||w.known.includes(key))return out('unknown','not_new');
 if(!replyId(j.interaction_id))return out('unknown','no_interaction_id');
 if(j.activity&&replyId(j.activity.id)&&replyId(j.activity.id)!==key)return out('unknown','other_activity');
 const dues=[replyDue(j.activity),nextKey===key?replyDue(next):''].filter(Boolean);
 if(dues.some(v=>v!==w.planned))return out('unknown','other_date');
 if(wrongOwner(j.activity)||nextKey===key&&wrongOwner(next))return out('unknown','other_owner');
 // Sem compromisso anterior, a data precisa vir agora. Com anterior, ela é provada de novo na resposta da conclusão.
 if(!dues.length&&!w.oldKey)return out('unknown','no_date');
 return out('confirmed','confirmed',key);
}
// </pure:respostaGravacao>
// Acompanha somente o POST que nasce do nosso clique. Não envia, não repete e não cancela nada.
function watchReply(r,x,kind){
 const jq=window.jQuery,ns='ajaxSend.sphubsReply',begun=Date.now();let xhr=null,odd=false;
 const observe=(_e,req,opts)=>{
  const route=shadowRoute(opts?.url);
  if(!route||!['save_interaction','complete_activity','postpone_activity','cancel_activity'].includes(route.name))return;
  const activity=shadowParam(opts.data,'activity_id');
  if(xhr||route.name!==kind||route.pathId!==r.id||String(opts.type||opts.method).toUpperCase()!=='POST'||
     kind==='complete_activity'&&activity.present&&activity.value!==x.oldKey)odd=true;
  xhr=req;
 };
 jq(document).on(ns,observe);
 return {
  stop(){jq(document).off(ns,observe);},
  async result(){
   while(true){
    assertScan();
    if(odd)return {verdict:'unknown',reason:'other_request',key:''};
    if(!xhr&&Date.now()-begun>=1500)return {verdict:'unknown',reason:'not_observed',key:''};
    if(xhr?.readyState===4)break;
    if(Date.now()-begun>=60000)return {verdict:'unknown',reason:'no_reply',key:''};
    await wait(40);
   }
   let j=xhr.responseJSON;if(!j){try{j=JSON.parse(xhr.responseText);}catch{j=null;}}
   return writeReply({kind,opp:r.id,planned:x.date+' '+x.time,me:ME_ID,oldKey:x.oldKey||'',newKey:x.newKey||'',known:x.preexistingKeys||[]},Number(xhr.status)||0,j);
  }
 };
}
// Espera curta para a tela do CRM aplicar a própria resposta. null = não aplicou; quem chamou volta à conferência pelo histórico.
async function replyApplied(r,check,ms=6000){
 const end=Date.now()+ms;
 while(Date.now()<end){
  assertScan();
  try{
   if(drawer()&&!hasOtherModal()&&!alertDialogs().length&&!centerWriting(r)){const d=checkedLive(r);if(!busyInside(d)&&noDraft(d)&&check(d))return d;}
  }catch{}
  await wait(60);
 }
 return null;
}
// Releitura no servidor depois de liberar o card. Só consulta; se não bater, avisa e não corrige nada.
const replyLatest=new Map();
function replyRecheck(r,x){
 const p=pid;let tries=0;replyLatest.set(r.id,x);
 const note=v=>{x.recheck=v;if(journal?.items?.includes(x)){try{persistJournal();}catch{}}};
 const run=async()=>{
  if(replyLatest.get(r.id)!==x)return;
  if(scanning||busy||traffic.paused()){if(++tries<8)setTimeout(run,4000);else note('not_read');return;}
  try{
   const b=await rbLoadJSON(r,p);
   if(replyLatest.get(r.id)!==x)return;
   if(savedReturnMatches(b,r,x,x.newKey)){note('match');return;}
   note('mismatch');
   followMessage(r,p,'Confira o card #'+r.id+': ao reler, o CRM mostrou um próximo compromisso diferente do que foi gravado. Se não foi você que mudou, corrija no card.','error');
  }catch{note('not_read');}
 };
 setTimeout(run,4000);
}
// Após uma gravação, o CRM pode ocultar ou recriar o drawer. A recuperação é
// exclusivamente de navegação/leitura; jamais repete o clique de gravação.
function writeProofDrawer(r){
 let missingSince=null,reopened=false;
 return ()=>{
  assertScan();
  if(hasOtherModal())return null;
  const d=drawer();
  if(!d){
   if(missingSince===null)missingSince=Date.now();
   if(!reopened&&Date.now()-missingSince>=1200){
    const a=liveCard(r);
    if(a&&a.isConnected&&!drawer()&&!alertDialogs().length&&!hasOtherModal()&&liveCard(r)===a){
     assertScan();reopened=true;
     if(lastScan)lastScan.verificationReopens=(lastScan.verificationReopens||0)+1;
     say(scanContext+' · Card fechado durante a confirmação. Reabrindo para conferir, sem repetir a gravação.');
     a.click();
    }
   }
   return null;
  }
  missingSince=null;
  const ids=drawerIdentity(d);
  if(ids.length===1&&ids[0]!==r.id)throw Error('Outro card aberto durante a verificação. Operação mantida para revisão.');
  if(ids.length!==1||busyInside(d)||centerWriting(r)||!readyCard(r))return null;
  return checkedLive(r);
 };
}
// One extra read-only refresh per proof phase, even when the drawer stays open.
// The delay triggers a refresh, not failure or retry of a write.
async function waitWriteProof(r,predicate,label,stableMs){
 const deadline=Date.now()+60000,begun=Date.now();
 const reopenStart=lastScan?.verificationReopens||0,reloadStart=lastScan?.serverReloads||0;
 const isFresh=()=>(lastScan?.verificationReopens||0)>reopenStart||(lastScan?.serverReloads||0)>reloadStart;
 let refreshed=false,readySince=null,proof=writeProofDrawer(r),idleSince=0;
 while(true){
  const result=await until(()=>{
   const d=proof();
   if(!d||!noDraft(d)){readySince=null;return null;}
   if(predicate(d))return 'verified';
   if(readySince===null)readySince=Date.now();
   // 0.6.9.5.2: resposta nativa já chegou (nenhuma requisição da Central há 400 ms, 1 s após o clique) -> atualizar pelo servidor.
   if(!refreshed&&Date.now()-begun>=1000&&occIdle()){if(!idleSince)idleSince=Date.now();if(Date.now()-idleSince>=400)return 'refresh';}else idleSince=0;
   return !refreshed&&Date.now()-readySince>=6000?'refresh':null;
  },label,stableMs,deadline);
  if(result==='verified')return {fresh:isFresh()};
  refreshed=true;readySince=null;
  // Recheck after the last asynchronous wait; never close a draft or wrong drawer.
  await scanGate(deadline);const d=drawer();
  if(d){checkedLive(r);if(!noDraft(d)||hasOtherModal())throw Error('Card com rascunho ou modal; confira a operação sem repetir a gravação.');
   if(predicate(d))return {fresh:isFresh()};
   // 0.6.9.5.2: primeiro tenta o histórico do servidor (só com formulário limpo); senão, fecha e reabre como antes.
   let sr=null;try{sr=await centerServerReload(r,deadline);}catch{sr={ok:false,result:'reload_unverified'}}
   if(lastScan)(lastScan.proofRefreshes=lastScan.proofRefreshes||[]).push({mode:sr.ok?'server_reload':'blocked',result:sr.result,ms:sr.ms||0});
   if(sr.ok){if(lastScan)lastScan.serverReloads=(lastScan.serverReloads||0)+1;proof=writeProofDrawer(r);continue;}
   throw Error('Histórico não confirmado ('+sr.result+'). Card preservado. Não repita a operação.');

  }
  if(lastScan)lastScan.verificationReopens=(lastScan.verificationReopens||0)+1;
  say(scanContext+' · Atualizando o histórico por reabertura, sem repetir a gravação.');
  await openForExec(r,deadline);proof=writeProofDrawer(r);
 }
}
async function closeForExec(r,allowAbsent=false,deadline=0,afterClickCheck=null){const t=performance.now();try{return await closeForExecImpl(r,allowAbsent,deadline,afterClickCheck);}finally{if(lastScan){lastScan.closeCalls=(lastScan.closeCalls||0)+1;lastScan.closeMs=Math.round((lastScan.closeMs||0)+performance.now()-t);}}}
async function closeForExecImpl(r,allowAbsent=false,deadline=0,afterClickCheck=null){
 while(true){
  const b=await until(()=>{const d=drawer();if(!d&&allowAbsent)return {key:'closed',value:{alreadyClosed:true}};if(!d)throw Error('Abra o card selecionado no CRM.');const ids=drawerIdentity(d);if(ids.length===1&&ids[0]!==r.id)throw Error('Card diferente do selecionado.');if(ids.length!==1)return null;if(!noDraft(d))throw Error('Rascunho presente; card mantido aberto.');const x=one('header .crm360-occ-close[data-crm360-close-opportunity-center]',d);return alertVisible(x)&&!x.disabled&&!busyInside(d)?x:null;},'controle de fechamento',300,deadline);
  assertScan();if(b.alreadyClosed)return;
  if(!drawer()&&allowAbsent)continue;
  const d=verifyDrawer(r);if(!b.isConnected||!d.contains(b)){if(allowAbsent)continue;throw Error('Controle de fechamento mudou.');}
  if(afterClickCheck){
   if(hasOtherModal()||rescheduleUnsavedPresent())throw Error('Fechamento não iniciado: modal aberto. Preserve o card.');
   // The history pencil may have scrolled the header outside the visible drawer.
   if(!rescheduleHit(b)){b.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});const hitUntil=Date.now()+2500;do{await wait(150);await scanGate(deadline);}while(b.isConnected&&!rescheduleHit(b)&&Date.now()<hitUntil);}
   assertScan();proofDeadline(deadline);
   if(verifyDrawer(r)!==d||!b.isConnected||one('header .crm360-occ-close[data-crm360-close-opportunity-center]',d)!==b||!noDraft(d)||quickEditedForms.has(one('#crm360-occ-edit-form',d))||busyInside(d))throw Error('Fechamento não iniciado: card, controle ou rascunho mudou. Preserve o card.');
   if(hasOtherModal()||rescheduleUnsavedPresent())throw Error('Fechamento não iniciado: modal aberto. Preserve o card.');
   if(!rescheduleHit(b)){const e=Error('Fechamento não iniciado: '+rescheduleHitReason(b)+'. Preserve o card.');e.closeHit=rescheduleHitDetails(b);throw e;}
  }
  if(rescheduleHistoryPending(activePipeline(),r.id))throw Error(RESCHEDULE_HISTORY_PENDING);
  b.click();await until(()=>{const d=drawer();if(afterClickCheck)afterClickCheck(d);if(d){const ids=drawerIdentity(d);if(ids.length===1&&ids[0]!==r.id)throw Error('Card diferente do selecionado.');return null;}return true;},'fechar card',300,deadline);return;
 }
}

async function askActivity(r,old,x,slot){
 let decision='';
 approvalTitle.textContent='Confirme a atividade vencida';
 approvalCompany.textContent=r.name+' · #'+r.id;
 approvalOld.textContent=(old.lines.find(t=>fold(t).startsWith('atividade vencida:'))||'Atividade vencida')+' · '+slot;
 approvalNew.textContent='Novo: '+x.date+' às '+x.time;
 approvalNote.textContent='Nota: '+x.note;
 approvalBox.hidden=false;approveBtn.disabled=false;skipBtn.disabled=false;haltBtn.disabled=false;
 const choose=v=>{if(!decision){decision=v;approveBtn.disabled=skipBtn.disabled=haltBtn.disabled=true;}};
 approveBtn.onclick=()=>choose('approve');skipBtn.onclick=()=>choose('skip');haltBtn.onclick=()=>choose('stop');
 try{while(!decision){assertScan();verifyDrawer(r);updateProgress();await wait(200);}
  assertScan();if(decision==='stop')throw Error('Fila interrompida a seu pedido antes de gravar este card.');
  return decision;
 }finally{approvalBox.hidden=true;approveBtn.onclick=skipBtn.onclick=haltBtn.onclick=null;}
}
function retryDenied(){throw Error('Selecione os cards e gere uma nova prévia antes de executar.');}










// Preflight is read-only: one confirmed snapshot per opportunity; never chooses between multiple pending activities.
function batchProof(d,r,x){
 const fail=reason=>({ok:false,reason});
 if(!d||ownerOf(d)!=='mine'||!isOpenOpportunity(d)||stageOf(d)!==x.stage)return fail('Responsável, status ou etapa mudou.');
 if(liveState(r)!==x.state||!future(x.date,x.time))return fail('Agenda mudou ou data deixou de ser futura.');
 const acts=activityRows(d,r),open=acts.filter(a=>a.open),slot=currentSlot(d),planned=x.date+' '+x.time;
 let old=null;
 if(replacesOld(x)||x.keep){
  old=approvedOldRow(d,r,x,slot);
  if(!slot||future(...slot.split(' '))!==(x.state==='ok')||!old||open.length!==1)return fail('Atividade ambígua ou data mudou: '+open.length+' atividade(s) pendente(s) visível(is). Revise no CRM; nenhuma será concluída.');
 }else if(x.state!=='none'||!currentNone(d)||open.length)return fail('Ausência de compromisso não confirmada.');
 if(plannedSlotConflict(acts,x,old))return fail('Já existe outra atividade no horário planejado.');
 return {ok:true,proof:{id:r.id,state:x.state,stage:x.stage,date:x.date,time:x.time,note:x.note,channel:x.channel||'note',oldKey:old?.key||'',oldSlot:old?slot:'',oldText:old?.text||''},label:old?.lines.find(t=>/^atividade (vencida|agendada):/.test(fold(t)))||'Sem compromisso anterior'};
}
function applyAgendaPrefs(k){const p=prefs[k]||{};plTime.value=/^([01]\d|2[0-3]):[0-5]\d$/.test(p.time||'')?p.time:'09:00';plCap.value=validInt(p.cap,1,100)?String(p.cap):'20';plInterval.value=validInt(p.interval,1,120)?String(p.interval):'15';}
function saveAgendaPrefs(){try{prefs[pid]={time:plTime.value,cap:+plCap.value,interval:+plInterval.value};lastNotes[pid]=plNote.value.trim().slice(0,4000);localStorage.setItem(AGENDA_PREF,JSON.stringify(prefs));}catch{/* preferences optional */}}
function priorPending(){return !!journal&&journal.items.some(x=>!['done','skipped'].includes(x.status));}
function preparedCurrent(){return !!prepared&&prepared.complete&&prepared.plan===plan&&prepared.pid===pid&&planPid===pid&&activePipeline()===pid;}
function refreshPreparedButtons(){const n=preparedCurrent()?prepared.results.filter(x=>x.ok&&x.include).length:0;preparedCount.textContent=preparedCurrent()?`${n} liberados para executar · ${prepared.results.filter(x=>!x.ok).length} exigem revisão manual`:'Confira as atividades antes de executar.';execAction.disabled=scanning||priorPending()||!n||!execConsent.checked;preflightBtn.disabled=scanning||priorPending()||!plan.length;const recovery=!!journal&&journal.pipeline===pid&&journal.items.some(retryableDenied);execConsent.disabled=scanning||(!priorPending()&&!n&&!recovery);execConsent.parentElement.hidden=!n&&!priorPending()&&!recovery;execAction.hidden=!n;}
function renderPrepared(){
 preparedList.replaceChildren();
 if(preparedCurrent())for(const x of prepared.results){const row=el('div',undefined,preparedList,'section');const title=el('label',undefined,row);if(x.ok){const cb=el('input',undefined,title);cb.type='checkbox';cb.checked=x.include;cb.disabled=scanning;cb.onchange=()=>{if(scanning)return;x.include=cb.checked;execConsent.checked=false;refreshPreparedButtons();};title.append(' '+x.name+' #'+x.id);}else title.textContent=x.name+' #'+x.id;
  el('p',x.ok?`${x.label}${x.proof.oldSlot?' · '+x.proof.oldSlot:''} → ${x.date} ${x.time}`:x.reason,row,x.ok?'good':'warn');
  if(x.ok&&x.proof.oldText){const details=el('details',undefined,row);el('summary','Ver atividade anterior',details);el('p',x.proof.oldText,details,'muted').style.whiteSpace='pre-wrap';}
 }
 refreshPreparedButtons();
}
async function prepareBatch(){
 if(scanning||busy||drawer()||priorPending())throw Error('Feche o card e resolva a fila anterior antes de conferir.');
 if(planPid!==pid||activePipeline()!==pid||!validBatchSize(plan.length,+execLimit.value))throw Error('Gere a prévia primeiro.');
 if(!navigator.locks?.request)throw Error('Bloqueio entre abas indisponível.');
 const source=plan, startPid=pid, items=source.map(x=>{const r=rows.find(y=>y.id===x.id),o=r&&observations.get(reviewKey(r));if(!r||!planEligible(r)||!o?.stage||!future(x.date,x.time))throw Error('Prévia mudou; gere novamente.');return {...x,stage:o.stage,name:r.name};});
 prepared=null;execConsent.checked=false;renderPrepared();
 await executionLock(async lock=>{
  if(!lock)throw Error('Outra aba está executando uma fila.');
  const priorScan=lastScan, results=[];scanning=true;stopScan=false;pauseScan=false;pausedAt=0;pausedTotal=0;scanStarted=Date.now();popupAllowed=autoPopup.checked;popupLimit=+popupCap.value;popupClosed=0;
  lastScan={requested:items.length,read:0,manualPauses:0,manualResumes:0};const controls=all('input,select,textarea',body),was=controls.map(e=>e.disabled);controls.forEach(e=>{e.disabled=true;});refreshPreparedButtons();
  try{
   for(const x of items){scanContext=`Conferência ${results.length+1}/${items.length} · #${x.id}`;await scanGate();const r=rows.find(r=>r.id===x.id);let result;
    if(cardBlocked(pid,x.id))result={ok:false,reason:'Pendência de execução deste card.'};else if(!r||!liveCard(r)||(await settleLiveState(r,x.state))!==x.state)result={ok:false,reason:'Card ausente ou agenda mudou.'};
    else{const d=await openForExec(r);if(!noDraft(d)||hasOtherModal())throw Error('Rascunho ou janela aberta; confira o card.');result=batchProof(d,r,x);await closeForExec(r);}
    results.push({...x,...result,include:result.ok});lastScan.read=results.length;updateProgress();
   }
   assertScan();if(plan!==source||pid!==startPid)throw Error('Prévia mudou durante a conferência.');prepared={pid:startPid,plan:source,results,complete:true};say('Conferência concluída. Revise as atividades e autorize uma única vez. Nenhuma nota foi registrada.');
  }catch(e){prepared=null;say('Conferência interrompida: '+e.message+' · nenhuma gravação realizada.');}
  finally{lastScan=priorScan;scanning=false;stopScan=false;pauseScan=false;popupAllowed=false;pausedAt=0;scanContext='';controls.forEach((e,i)=>{e.disabled=was[i];});renderPrepared();showTab('agenda');if(preparedCurrent())preparedBox.scrollIntoView({block:'nearest'});}
 });
}

