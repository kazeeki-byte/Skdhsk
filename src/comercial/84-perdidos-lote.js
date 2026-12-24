// 0.10.5.0: perdidos em lote, sem abrir os cards. É o mesmo pedido do botão Perdido do CRM (POST opportunity_center/mark_lost/ID).
// Um motivo vale para o lote e pode ser trocado card a card. Cada grupo é relido antes de gravar e conferido depois; nada é reenviado.
// 0.10.13.0: vale também para cards de outros responsáveis. A consulta em bloco não mostra esses cards: eles são lidos um a um, 3 por vez.
const PL_GROUP=15,PL_READS=3;
const PL_REASONS=[['1','Preço'],['2','Sem orçamento'],['3','Fechou com concorrente'],['4','Sem retorno'],['5','Serviço não atendido'],['6','Prazo'],['7','Desistência'],['8','Duplicidade'],['9','Outro']];
let plPlan=null,plLast='';
// <pure:perdidosLote>
const plFold=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
// Motivo final de um card: o dele ou o do lote. error = o que falta preencher.
function plReason(x,lot,reasons){
 const own=!!x.reason,key=own?x.reason:lot.reason,name=(reasons.find(r=>r[0]===key)||[])[1]||'',needs=plFold(name).includes('outro'),other=needs?String((own?x.other:lot.other)||'').trim():'';
 return {id:key||'',name,other,error:!name?'Escolha o motivo.':needs&&other.length<3?'Descreva o motivo (3 letras ou mais).':''};
}
// Card liberado na prévia: aberto, no funil e com a versão informada pelo CRM. Devolve o motivo do bloqueio em reason.
function plBefore(c,{k,p,me}){
 if(!c)return {reason:'O CRM não mostrou este card para você ou a leitura falhou.'};
 if(String(c.id)!==k||String(c.pipeline_id)!==p)return {reason:'Card ou funil diferente do esperado.'};
 if(c.status!=='open'||c.won_at||c.lost_at)return {reason:'Card já fechado.'};
 if(c.can_lose===false)return {reason:'Sua conta não tem permissão para marcar perdido neste card.'};
 if(!/^\d+$/.test(String(c.lock_version??''))||!/^[1-9]\d*$/.test(String(c.stage_id??''))||!('last_interaction_at' in c)||!('next_activity_id' in c))return {reason:'O CRM não informou os dados para conferir este card.'};
 const due=String(c.next_due_at||'').replace('T',' ').slice(0,16);
 return {lock:String(c.lock_version),stage:String(c.stage_id),stageName:String(c.stage_name||'').trim(),due:/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(due)?due:'',amount:Number(c.amount)||0,
    mine:String(c.owner_id)===me,owner:/^[1-9]\d*$/.test(String(c.owner_id??''))?String(c.owner_id):'',ownerName:String(c.owner_name||'').trim(),closer:String(c.closer??c.owner_id??''),
  sign:[c.lock_version,c.stage_id,c.last_interaction_at||'-',c.next_activity_id||'-',due||'-'].join('|')};
}
// Card aberto um a um no mesmo formato da consulta em bloco. O próximo compromisso vem do histórico, porque o CRM não o informa no card dos outros.
// closer = responsável pelo fechamento que a janela Perdido do CRM já traz: o dono do card, ou vazio se ele não está mais na lista de responsáveis.
function plFromLoad(b){
 const o=b.opportunity,items=Array.isArray(b.timeline?.items)?b.timeline.items:null,staff=(Array.isArray(b.staff)?b.staff:[]).find(x=>String(x?.id)===String(o.owner_id));
 const next=(items||[]).filter(i=>i?.kind==='activity'&&!i.completed_at&&['pending','overdue'].includes(i.status)&&i.due_at).sort((x,y)=>String(x.due_at)<String(y.due_at)?-1:1)[0];
 const out={...o,id:o.id??o.opportunity_id,owner_name:o.owner_name||staff?.name||'',closer:staff?String(o.owner_id):'',can_lose:b.permissions?.mark_lost===true};
 if(items||'next_activity_id' in o){out.next_activity_id=o.next_activity_id??next?.activity_id??null;out.next_due_at=o.next_due_at??next?.due_at??null;}
 return out;
}
// Os mesmos campos do formulário de perda do CRM, com a data local (a janela do CRM usa a data em UTC).
function plFields({lock,reason,note,date,time,owner,cancel,key}){
 return {lock_version:lock,loss_reason_id:reason.id,loss_reason_other:reason.other,loss_notes:note,closing_notes:note,lost_date:date,lost_time:time,closed_owner_id:owner,competitor:'',cancel_pending_activities:cancel?'1':'0',idempotency_key:key};
}
// Situação no servidor: 'lost' (perdido com o motivo pedido), 'reason' (perdido com outro motivo), 'open' ou '' (não dá para saber).
function plState(o,{k,p,name}){
 if(!o||String(o.id??o.opportunity_id??'')!==k||String(o.pipeline_id)!==p)return '';
 if(o.status==='lost'&&o.lost_at)return !name||plFold(o.loss_reason_snapshot)===plFold(name)?'lost':'reason';
 return o.status==='open'&&!o.lost_at&&!o.won_at?'open':'';
}
// </pure:perdidosLote>
function plLot(){const u=plUI;return {reason:u.reason.value,other:u.other.value,note:u.note.value.trim(),cancel:u.cancel.checked};}
function plCurrent(){const live=plPlan?liveMarkMap():null;return !!plPlan&&plPlan.p===activePipeline()&&boardPid===plPlan.p&&plPlan.ids.length===boardSelection.size&&plPlan.ids.every(k=>boardSelection.has(k)&&live.has(k));}
const plChosen=()=>(plPlan?.items||[]).filter(x=>x.ok&&x.include);
async function plLoad(k,p){
 const b=(await readFinancialJSON('/admin/crm_kanban360/opportunity_center/load/'+k,{cache:'no-store',timeoutMs:25000},'proof'))?.data?.bootstrap,o=b?.opportunity;
 if(!o||id(o.id??o.opportunity_id)!==k||id(o.pipeline_id)!==p||id(b.current_staff_id)!==ME_ID)throw Error('Confirme o usuário, o card e o funil no CRM.');
 return b;
}
async function plBlock(p,ids){
 let last;
 for(const ms of [0,3000,6000]){
  if(ms)await wait(ms);await sanCalm();if(stopScan)throw rbPauseError('Parado por você.','user');
  try{return await crmBlock(p,ids,'proof');}catch(e){last=e;if(rbSessionLost())throw rbPauseError(rbReloadText(),'reload');}
 }
 throw rbPauseError('O CRM não respondeu a conferência: '+last.message,'other');
}
// Cards de qualquer responsável: o bloco traz os seus; os que faltarem são abertos um a um. Quem falhar fica de fora do resultado.
async function plRead(p,ids,note){
 const out=await plBlock(p,ids);
 // Quem é administrador recebe no bloco também os cards dos outros, sem o responsável pelo fechamento: esses são abertos um a um.
 for(const [k,c] of out)if(String(c.owner_id)!==ME_ID)out.delete(k);
 const rest=ids.filter(k=>!out.has(k));
 for(let n=0;n<rest.length;n+=PL_READS){
  await sanCalm();if(stopScan)throw rbPauseError('Parado por você.','user');
  note?.(n,rest.length);const ks=rest.slice(n,n+PL_READS);
  const got=await traffic.read(()=>Promise.allSettled(ks.map(k=>performRead('/admin/crm_kanban360/opportunity_center/load/'+k,{cache:'no-store',timeoutMs:25000},'batch'))),'proof',JN_GROUP_SLOW_MS);
  got.forEach((g,i)=>{
   const b=g.value?.data?.bootstrap,o=b?.opportunity;
   if(o&&id(o.id??o.opportunity_id)===ks[i]&&id(b.current_staff_id)===ME_ID)out.set(ks[i],plFromLoad(b));
  });
  if(rbSessionLost())throw rbPauseError(rbReloadText(),'reload');
 }
 return out;
}
function plRunning(on,label=''){sanRunning(on);if(on)followGlobalStop.textContent=label;}
async function plPrepare(){
 const keys=[...checkedBoardSelection()],p=pid;sanGuard();plPlan=null;plLast='';let failed='';
 await sanSession(keys,async()=>{
  plRunning(true,'Parar conferência');
  try{
   scanContext='Perdidos · conferindo '+keys.length+' cards';say(scanContext+'. Nada é gravado.');
   const got=await plRead(p,keys,(n,t)=>say(scanContext+'. Lendo os de outros responsáveis: '+n+' de '+t+'. Nada é gravado.')),items=keys.map(k=>{
    const name=rows.find(r=>r.id===k)?.name||'',before=plBefore(got.get(k),{k,p,me:ME_ID}),reason=cardBlocked(p,k)?'Pendência de execução deste card. Confira em Ajustes → Pendências.':before.reason||'';
    return {id:k,name,before,ok:!reason,include:!reason,why:reason,reason:'',other:'',cad:dueInCadence(p,k)};
   });
   const first=items.find(x=>x.ok);
   // Uma leitura completa confirma o usuário, a permissão e a lista de motivos do CRM.
   if(first){
    const b=await plLoad(first.id,p),list=Array.isArray(b.loss_reasons)?b.loss_reasons:[];
    if(b.permissions?.mark_lost!==true)throw Error('Sua conta não tem permissão para marcar perdido neste card.');
    if(PL_REASONS.some(([k,n])=>!list.some(r=>String(r.id)===k&&plFold(r.name)===plFold(n))))throw Error('A lista de motivos do CRM mudou. O lote precisa ser atualizado.');
   }
   if(stopScan)throw Error('Conferência interrompida.');
   plPlan={p,ids:keys,items};say('Conferência concluída. Nada foi gravado. Revise a lista e confirme.');
  }catch(e){failed=e.message;}finally{plRunning(false);}
 });
 plRender();if(failed)throw Error(failed+' Nada foi gravado.');
 plUI.review.scrollIntoView({block:'nearest'});
}
// O que muda no Gerenciador depois que o CRM confirmou a perda. Uma falha aqui não muda o resultado do card.
function plAfter(p,x,card,json){
 const k=x.id,safe=(step,fn)=>{try{fn();}catch(e){fault('perdas','lote',step,'operacional',e,{recoverable:true});}};
 safe('cadencia',()=>cadEnd(p,k,'perdido',{crm:true}));
 // Perda de card de outro responsável não entra nos seus números de Perdas e Desempenho.
 if(x.before.mine!==false){
 safe('evento',()=>evRecord({pipe:p,opp:k,type:'oportunidade_perdida',status:'confirmado_crm',source:'perdido',occurredAt:new Date().toISOString(),key:followDate(0)}));
 safe('motivo',()=>lossRecord({...card,id:k,pipeline_id:p,loss_reason_other:x.sent.other,closing_notes:x.sent.note},{stageName:x.before.stageName}));
 safe('resultado',()=>resultSet(p,k,'perdido'));
 }
 boardSelection.delete(k);
 try{const c=json?.card||json?.data?.card||card;if(typeof window.crm360KanbanUpdateCard==='function')window.crm360KanbanUpdateCard(c,{opportunityId:k,moveStage:true});}catch{}
}
// Relê um card sem prova. Só leitura.
async function plSettle(p,x,waits){
 let state='',card=null;
 for(const ms of waits){
  if(ms)await wait(ms);
  if(rbSessionLost())break;
  try{card=(await plLoad(x.id,p)).opportunity;state=plState(card,{k:x.id,p,name:x.sent?.name});if(state==='lost'||state==='reason')break;}catch(e){if(!e.transient)break;}
 }
 return {state,card};
}
function plClose(p,x,item,state,card,json){
 const step=item.steps[0];
 if(state==='lost'){item.status='done';item.completed=1;step.writeConfirmed=true;delete item.error;sanPersist();plAfter(p,x,card,json);return true;}
 item.status='uncertain';item.error=state==='reason'?'O CRM marcou como perdido, mas com outro motivo. Confira o card.':'O CRM não confirmou a perda. Confira o card antes de repetir.';sanPersist();return false;
}
async function plConfirmGroup(p,sent){
 if(!sent.size)return;
 const waiting=[...sent.values()];let got=new Map(),bad=0;
 try{got=await plRead(p,waiting.map(v=>v.x.id));}catch(e){fault('perdas','lote','conferir_bloco','operacional',e,{recoverable:true});}
 for(const {x,item,json} of waiting){
  let card=got.get(x.id),state=plState(card,{k:x.id,p,name:x.sent.name});
  if(state!=='lost')({state,card}=await plSettle(p,x,[0,1500,3000,6000]));
  sent.delete(x.id);if(!plClose(p,x,item,state,card,json))bad++;
  if(rbSessionLost())throw rbPauseError(rbReloadText(),'reload');
 }
 if(bad>=2)throw rbPauseError(bad+' cards deste grupo ficaram sem confirmação.','other');
}
// Um card aprovado. 'sent' = aceito, falta a conferência do grupo.
async function plSend(p,x,item,lot,sent){
 const step=item.steps[0],now=new Date(),date=followDate(0,now),time=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0'),reason=plReason(x,lot,PL_REASONS);
 x.sent={...reason,note:lot.note};
 const fields=plFields({lock:x.before.lock,reason,note:lot.note,date,time,owner:x.before.mine?ME_ID:x.before.closer,cancel:lot.cancel,key:'occ_'+x.id+'_'+Date.now()+'_'+Math.random().toString(36).slice(2,10)}),started=Date.now();
 const res=await crmPost('/admin/crm_kanban360/opportunity_center/mark_lost/'+x.id,fields,()=>{item.status='writing';sanPersist();});
 step.postMs=Date.now()-started;item.status='uncertain';
 // Card de outro responsável recusado: se ele abre e continua como estava, é falta de permissão, não sessão vencida.
 if(res.status===403&&!x.before.mine){
  const {state}=await plSettle(p,x,[0]);
  if(state==='open'){step.httpStatus=403;item.status='skipped';item.error='O CRM não deixa sua conta perder card de outro responsável (HTTP 403). O card continua aberto.';sanPersist();return 'denied';}
 }
 if(res.reply==='reload'){step.httpStatus=res.status;item.error='O CRM recusou a gravação (HTTP '+res.status+').';sanPersist();throw rbPauseError(rbReloadText(res.status),'reload');}
 sanPersist();
 if(res.reply==='ok'){sent.set(x.id,{x,item,json:res.json});return 'sent';}
 // Recusa ou resposta perdida: só o servidor diz se gravou. Nunca reenvia.
 const refused=res.reply==='refused'||res.status===409,{state,card}=await plSettle(p,x,refused?[0]:[0,3000,6000,10000]);
 if(refused&&state==='open'){
  item.status='skipped';item.error='O CRM não aceitou'+(res.json?.message?': '+norm(String(res.json.message)).slice(0,120).replace(/\.$/,''):res.status===409?': o card mudou':'')+'. O card continua aberto.';sanPersist();return 'skipped';
 }
 return plClose(p,x,item,state,card,res.json)?'done':'uncertain';
}
const plHeldItems=()=>sanLog?.mode==='batch_lost'?sanLog.items.filter(sanHeld):[];
function plSummary(batch,lot){
 const by=new Map();for(const x of batch){const r=plReason(x,lot,PL_REASONS),n=r.name+(r.other?' ('+r.other+')':'');by.set(n,(by.get(n)||0)+1);}
 return [...by].sort((a,b)=>b[1]-a[1]).map(([n,c])=>n+': '+c);
}
async function plExecute(){
 if(!plCurrent())throw Error('A seleção mudou. Confira os marcados de novo.');
 const issue=compatibilityProblem();if(issue)throw Error(issue);
 if(plHeldItems().length)throw Error('Há perdas sem confirmação do lote anterior. Use "Conferir de novo no CRM" antes.');
 const batch=plChosen(),plan=plPlan,p=plan.p,lot=plLot();if(!batch.length)throw Error('Nenhum card escolhido.');
 const wrong=batch.find(x=>plReason(x,lot,PL_REASONS).error);if(wrong)throw Error('#'+wrong.id+': '+plReason(wrong,lot,PL_REASONS).error);
 const others=batch.filter(x=>!x.before.mine).length,n=batch.length,what=n===1?'1 card':n+' cards';
 if(!confirm('Marcar '+what+' como PERDIDO'+(n===1?'':'S')+' no CRM?\n\n'+plSummary(batch,lot).join('\n')+(others?'\n\nDe outros responsáveis: '+others+' (o responsável não muda)':'')+'\n\nObservação: '+(lot.note||'nenhuma')+'\nTarefas abertas: '+(lot.cancel?'serão encerradas':'continuam abertas')+'\n\nPara desfazer, só reabrindo um por um no CRM.'))return;
 let text='';
 await sanSession(batch,async()=>{
  if(plPlan!==plan||!plCurrent())throw Error('A seleção mudou. Confira os marcados de novo.');
  const started=Date.now(),sent=new Map(),fresh=new Map();let stop='',bad=0,denied=false;
  replaceSanLog({pipeline:p,mode:'batch_lost',startedAt:new Date(started).toISOString(),items:batch.map(x=>({id:x.id,name:x.name,mine:x.before.mine,status:'pending',total:1,completed:0,steps:[{kind:'lost'}]}))});
  plRunning(true,'Parar perdidos');
  try{
   for(const [i,x] of batch.entries()){
    scanContext='Perdidos · '+(i+1)+' de '+n+' · #'+x.id;
    await sanCalm();if(stopScan){stop='Parado por você.';break;}
    say(scanContext+'. Pode usar outra aba; só não feche esta.');
    if(denied&&!x.before.mine){const item=sanLog.items.find(v=>v.id===x.id);item.status='skipped';item.error='Não enviado: o CRM recusou a perda em card de outro responsável.';sanPersist();lastScan.read=i+1;updateProgress();continue;}
    if(!fresh.has(x.id)){fresh.clear();const ids=batch.slice(i,i+PL_GROUP).map(v=>v.id),got=await plRead(p,ids);for(const k of ids)fresh.set(k,plBefore(got.get(k),{k,p,me:ME_ID}));}
    const item=sanLog.items.find(v=>v.id===x.id),now=fresh.get(x.id),t=Date.now();let state='skipped';
    if(cardBlocked(p,x.id,{ignoreSan:true})){item.status='skipped';item.error='Pendência individual; nada enviado.';sanPersist();}
    else if(now.reason||now.sign!==x.before.sign){item.status='skipped';item.error=now.reason||'O card mudou depois da conferência; nada enviado.';sanPersist();}
    else{sanInvalidateAgenda({id:x.id});state=await plSend(p,x,item,lot,sent);}
    if(state==='denied')denied=true;
    item.elapsedMs=Date.now()-t;sanPersist();
    bad=state==='uncertain'?bad+1:0;if(bad>=2)throw rbPauseError('2 cards seguidos ficaram sem confirmação.','other');
    lastScan.read=i+1;updateProgress();
    if(sent.size>=PL_GROUP)await plConfirmGroup(p,sent);
   }
  }catch(e){stop=e.message;}
  // O que o CRM já aceitou é conferido mesmo depois de uma parada.
  if(sent.size&&!rbSessionLost())try{scanContext='Perdidos · conferindo no servidor';say(scanContext);await plConfirmGroup(p,sent);}catch(e){stop=stop||e.message;}
  for(const {item} of sent.values())item.error='Enviado, mas sem conferência. Confira antes de repetir.';
  plRunning(false);
  const count=f=>sanLog.items.filter(f).length,done=count(v=>v.status==='done'),skipped=count(v=>v.status==='skipped'),held=count(sanHeld),left=count(v=>v.status==='pending'),secs=Math.round((Date.now()-started)/1000);
  sanLog.finishedAt=new Date().toISOString();sanLog.lastRun={elapsedSeconds:secs};sanPersist();plPlan=null;
  text=(stop?'Lote de perdidos parado: '+stop+' ':'Lote de perdidos finalizado. ')+done+' de '+n+' confirmados em '+Math.floor(secs/60)+' min '+secs%60+' s'+(skipped?' · '+skipped+' pulados':'')+(left?' · '+left+' não iniciados':'')+(held?' · '+held+' sem confirmação':'')+'.';
  plLast=text;
 }).finally(()=>{if(sanDirect)plRunning(false);});
 if(!drawer()&&activePipeline()===p){try{scan();}catch{}}
 plRender();if(text)say(text);
}
// Perdas enviadas sem prova: relê no servidor. Perdido = conta como feito; aberto mais de 1 min depois = liberado para um novo lote.
async function plRecheck(){
 const p=sanLog?.pipeline,held=plHeldItems();if(!held.length)throw Error('Nenhuma perda para conferir.');
 if(activePipeline()!==p)throw Error('Abra o funil '+(p==='1'?'Comercial':'Renovações')+' para conferir.');
 await sanSession(held,async()=>{
  for(const item of held){
   const x={id:item.id,before:{stageName:'',mine:item.mine!==false},sent:{name:'',other:'',note:''}},{state,card}=await plSettle(p,x,[0,3000]);
   if(state==='lost'){x.sent.other=String(card.loss_reason_other||'');x.sent.note=String(card.closing_notes||'');plClose(p,x,item,state,card,null);}
   else if(state==='open'&&Date.now()-Date.parse(sanLog.finishedAt||sanLog.startedAt)>60000){item.status='skipped';item.error='O card continua aberto no CRM: a perda não foi gravada.';sanPersist();}
  }
 });
 const left=plHeldItems().length;plRender();say(left?left+' ainda sem confirmação. Espere 1 minuto e confira de novo.':'Conferido no CRM. Nada foi gravado agora.');
}
function plOptions(select,first){for(const [v,n] of [['',first],...PL_REASONS])select.add(new Option(n,v));}
function plRefresh(){
 const u=plUI;if(!u)return;
 const p=activePipeline(),n=boardPid===p?boardSelection.size:0,lot=plLot(),current=plCurrent(),batch=current?plChosen():[],missing=batch.filter(x=>plReason(x,lot,PL_REASONS).error);
 u.count.textContent=n+(n===1?' marcado':' marcados')+' no Kanban';u.otherRow.hidden=lot.reason!=='9';
 u.check.disabled=scanning||busy||!n||!DEFAULTS[p];
 u.info.textContent=!plPlan?'Nenhuma conferência feita.':!current?'A seleção mudou. Confira os marcados de novo.':batch.length+' para perder'+(batch.some(x=>!x.before.mine)?' ('+batch.filter(x=>!x.before.mine).length+' de outros responsáveis)':'')+' · '+plPlan.items.filter(x=>!x.ok).length+' bloqueados'+(batch.length?' · '+(missing.length?missing.length+' sem motivo completo':plSummary(batch,lot).join(', ')):'');
 u.exec.disabled=scanning||busy||!batch.length||!!missing.length;u.exec.textContent=batch.length?'Marcar '+(batch.length===1?'1 card como perdido':batch.length+' cards como perdidos'):'Marcar como perdidos';
 u.recheck.hidden=!plHeldItems().length;u.recheck.disabled=scanning||busy;
}
function plRender(){
 const u=plUI;if(!u)return;u.list.replaceChildren();u.result.replaceChildren();
 for(const x of plPlan?.items||[]){
  const c=el('div',undefined,u.list,'sanItem'),l=el('label',undefined,c);
  if(x.ok){const cb=el('input',undefined,l);cb.type='checkbox';cb.checked=x.include;cb.setAttribute('aria-label','Incluir '+x.id+' nos perdidos');cb.onchange=()=>{x.include=cb.checked;plRefresh();};}
  l.append(document.createTextNode(' '+x.name+' #'+x.id));
  if(!x.ok){el('p',x.why,c,'warn');continue;}
  el('p',[x.before.mine?'':'Responsável: '+(x.before.ownerName||(x.before.owner?'nº '+x.before.owner:'nenhum')),x.before.stageName,x.before.amount?x.before.amount.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'',x.cad?'em cadência':''].filter(Boolean).join(' · '),c,'muted');
  if(x.before.due&&x.before.due.slice(0,10)>=followDate(0))el('p','Tem compromisso marcado para '+dm(x.before.due.slice(0,10))+' '+x.before.due.slice(11)+'.',c,'warn');
  const s=field(c,'Motivo deste card','select');plOptions(s,'O mesmo do lote');s.value=x.reason;s.dataset.plReason=x.id;
  const o=field(c,'Descreva o motivo','text');o.maxLength=200;o.value=x.other;o.parentElement.hidden=x.reason!=='9';o.oninput=()=>{x.other=o.value;plRefresh();};
  s.onchange=()=>{x.reason=s.value;o.parentElement.hidden=x.reason!=='9';plRefresh();};
 }
 const log=sanLog?.mode==='batch_lost'?sanLog:null;
 if(plLast)el('p',plLast,u.result,'muted');else if(!log)el('p','Nenhum lote de perdidos ainda.',u.result,'muted');
 const labels={done:'Perdido e conferido',skipped:'Pulado, continua aberto',pending:'Não iniciado',manual_review:'Conferido manualmente'};
 for(const i of [...(log?.items||[])].sort((a,b)=>(a.status==='done')-(b.status==='done'))){
  const c=el('div',undefined,u.result,'sanItem');el('strong',(sanReportName(i,log.pipeline)||'Card')+' #'+i.id,c);el('p',labels[i.status]||'Sem confirmação, não repita',c,i.status==='done'?'good':'muted');if(i.error)el('p',i.error,c,'warn');
 }
 plRefresh();
}
{
 const v=views.perdlote,u={};
 const hero=el('div',undefined,v,'sanHero');el('h4','Perdidos em lote',hero);u.count=el('p','',hero,'sanCount');el('p','Marque os cards no Kanban, escolha o motivo, confira a lista e confirme uma vez.',hero,'muted');
 const nav=el('div',undefined,v,'row');btn(nav,'Marcar cards no Kanban',()=>showTab('wallet'));
 const cfg=el('div',undefined,v,'section');el('h4','1 · Motivo do lote',cfg);
 u.reason=field(cfg,'Motivo','select');plOptions(u.reason,'Escolha o motivo');u.reason.id='pl-reason';
 u.other=field(cfg,'Descreva o motivo','text');u.other.maxLength=200;u.otherRow=u.other.parentElement;u.otherRow.hidden=true;
 u.note=field(cfg,'Observação (opcional, vai em todos)','textarea');u.note.maxLength=1000;
 const cl=el('label',undefined,cfg);u.cancel=el('input',undefined,cl);u.cancel.type='checkbox';u.cancel.checked=true;cl.append(document.createTextNode(' Encerrar as tarefas abertas dos cards'));
 u.check=btn(cfg,'Conferir a lista (sem gravar)',plPrepare);u.check.classList.add('primary');
 u.review=el('div',undefined,v,'section');el('h4','2 · Confira a lista',u.review);u.info=el('p','',u.review,'muted');u.list=el('div',undefined,u.review,'sanList');
 u.exec=btn(u.review,'Marcar como perdidos',plExecute);u.exec.classList.add('primary');
 const rep=el('div',undefined,v,'section');el('h4','3 · Último resultado',rep);u.recheck=btn(rep,'Conferir de novo no CRM',plRecheck);u.recheck.classList.add('primary');u.result=el('div',undefined,rep,'sanList');
 u.reason.onchange=u.other.oninput=()=>plRefresh();
 plUI=u;
 btn(boardBox,'Enviar para perdidos',()=>{checkedBoardSelection();showTab('perdlote');});
 plRender();
}
