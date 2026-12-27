// 0.10.4.0: saneamento sem abrir os cards. São os mesmos pedidos dos botões do CRM: Salvar alterações (update_opportunity), tags (sync_tags) e etapa (move_stage).
// Cada card é relido antes de cada gravação e só conta como concluído depois da conferência no servidor. Nenhuma atividade é enviada.
const SAN_GROUP=15,SAN_KEEP=['title','amount','probability','priority','source','expected_close_date','description'];
let sanDirect=false;
// <pure:sanDireto>
const sanIds=v=>(Array.isArray(v)?v:[]).map(t=>String(t&&typeof t==='object'?t.id:t)).sort();
function sanDue(a){return {agendaKey:String(a?.id??a?.activity_id??'')||'',slot:String(a?.due_at||'').replace('T',' ').slice(0,16)};}
// Card da leitura em bloco no formato da prévia. null = faltou dado: o card é lido por inteiro.
function sanFromBlock(c,p,k){
 if(!c||String(c.id)!==k||String(c.pipeline_id)!==p||c.status!=='open'||c.won_at||c.lost_at||!Array.isArray(c.tags)||!/^[1-9]\d*$/.test(String(c.owner_id))||!/^[1-9]\d*$/.test(String(c.stage_id))||!c.stage_name||!('next_activity_id' in c))return null;
 const key=String(c.next_activity_id||'');
 return {owner:String(c.owner_id),stage:String(c.stage_id),stageName:String(c.stage_name).trim(),tags:sanIds(c.tags),pendingEvidence:[],agendaKey:key==='0'?'':key,slot:key&&key!=='0'?String(c.next_due_at||'').replace('T',' ').slice(0,16):''};
}
// O formulário inteiro, como o botão Salvar alterações envia: só o responsável muda.
function sanOwnerFields(pairs,owner,lock){
 // Responsável inativo vem como opção desabilitada e fica fora dos campos: o novo entra no lugar.
 if(!pairs.length||pairs.filter(([n])=>n==='owner_id').length>1)throw Error('Formulário de responsável indisponível.');
 return [...pairs.filter(([n])=>n!=='owner_id').map(([n,v])=>[n,String(v).replace(/\r?\n/g,'\r\n')]),['owner_id',owner],['lock_version',String(lock)]];
}
// Campos do card que a troca de responsável não pode mudar. Devolve o nome do primeiro que mudou.
function sanFieldChanged(a,b,keep){
 const same=(x,y)=>{x=String(x??'').replace(/\r\n/g,'\n').trim();y=String(y??'').replace(/\r\n/g,'\n').trim();return x===y||x!==''&&y!==''&&Number.isFinite(+x)&&+x===+y;};
 return keep.find(f=>!same(a?.[f],b?.[f]))||'';
}
// 0.12.0.0: o card que vem na resposta de uma gravação, no formato da leitura. null = faltou campo ou não é o que foi pedido: quem chamou relê o servidor.
function sanFromReply(live,step,c,keep=SAN_KEEP){
 const num=v=>/^[1-9]\d*$/.test(String(v??'')),a=step.after;
 if(!c||String(c.id)!==String(live.opp.id??live.opp.opportunity_id)||c.status!=='open'||!num(c.owner_id)||!num(c.stage_id)||!Array.isArray(c.tags)||c.lock_version==null||!Number.isFinite(Number(c.lock_version)))return null;
 const view={...live.view,owner:String(c.owner_id),stage:String(c.stage_id),stageName:a.stageName,tags:sanIds(c.tags)};
 if(view.owner!==a.owner||view.stage!==a.stage||JSON.stringify(view.tags)!==JSON.stringify([...a.tags].sort()))return null;
 if(step.kind==='owner'&&(keep.some(f=>!(f in c))||sanFieldChanged(live.opp,c,keep)))return null;
 return {...live,view,opp:{...live.opp,...c},lock:Number(c.lock_version)};
}
// </pure:sanDireto>
const sanAgendaMoved=(a,b)=>!!a.slot&&(a.agendaKey!==b.agendaKey||a.slot!==b.slot);
// Estado do card no servidor: dados da Central conferidos com o formulário que o CRM monta para ela.
async function sanReadServer(k,p){
 const j=await readFinancialJSON('/admin/crm_kanban360/opportunity_center/load/'+k,{cache:'no-store',timeoutMs:25000},'proof'),b=j.data?.bootstrap,o=b?.opportunity;
 if(!o||id(o.id??o.opportunity_id)!==k||id(o.pipeline_id)!==p||id(b.current_staff_id)!==ME_ID)throw Error('Confirme o usuário, o card e o funil no CRM.');
 if(o.won_at||o.lost_at||!['open','aberto'].includes(fold(o.status)))throw Error('Card fechado.');
 const doc=new DOMParser().parseFromString(String(j.data.html||''),'text/html'),form=one('#crm360-occ-edit-form',doc),os=sanSelect(doc,'#crm360-occ-edit-form select[name="owner_id"]'),ts=sanSelect(doc,'#crm360-occ-tag-select'),ss=sanSelect(doc,'select.crm360-occ-stage-select');
 const owner=id(o.owner_id),stage=id(o.stage_id),stageName=norm(ss.selectedOptions[0]?.textContent),tags=[...ts.selectedOptions].map(t=>t.value).sort(),lock=Number(o.lock_version);
 // De outro dono: o nome vem do próprio CRM e o card só entra com a confirmação separada (sanOutside).
 const outside=!SAN_OWNERS[owner],ownerName=outside?norm(os.selectedOptions[0]?.textContent):SAN_OWNERS[owner];
 if(!owner||owner==='0'||os.value!==owner||!ownerName||!outside&&!sanOption(os,owner,ownerName))throw Error('Responsável não confirmado entre os dados e o formulário.');
 // 0.12.0.0: o nome vem do CRM. A comparação com a lista de etapas escrita no script recusava todo card de uma etapa criada ou renomeada depois.
 if(!stage||ss.value!==stage||!stageName)throw Error('Etapa não confirmada entre os dados e a lista.');
 if(!ts.multiple||new Set(tags).size!==tags.length||savedTagsMatch(b,tags)!==true)throw Error('Tags atuais ambíguas.');
 if(!Number.isFinite(lock))throw Error('Versão do card não informada pelo CRM.');
 return {view:{owner,ownerName,stage,stageName,tags,pendingEvidence:[],...sanDue(b.next_activity)},opp:o,lock,form,os,ts,ss,can:b.permissions||{}};
}
async function sanReadRetry(k,p,waits=[0,3000,6000]){
 let last;
 for(const ms of waits){
  if(ms)await wait(ms);
  if(rbSessionLost())throw rbPauseError(rbReloadText(),'reload');
  try{return await sanReadServer(k,p);}catch(e){last=e;if(!e.transient)throw e;}
 }
 throw last;
}
function sanStepRequest(live,step,k){
 const path='/admin/crm_kanban360/opportunity_center/';
 if(step.kind==='owner'){
  if(live.can.can_change_owner===false||live.os.disabled||!sanOption(live.os,step.after.owner,SAN_OWNERS[step.after.owner]))throw Error('Formulário de responsável indisponível.');
  return [path+'update_opportunity/'+k,sanOwnerFields([...new FormData(live.form)],step.after.owner,live.lock)];
 }
 if(live.view.owner!==ME_ID)throw Error('Tags/etapa: card não pertence a você.');
 if(step.kind==='tag'){
  if(live.ts.disabled||step.after.tags.some(t=>!step.before.tags.includes(t)&&(!sanTagCatalog[t]||!sanOption(live.ts,t,sanTagCatalog[t]))))throw Error('Tag não confirmada neste card.');
  return [path+'sync_tags/'+k,step.after.tags.map(t=>['tag_ids[]',t])];
 }
 if(step.kind==='stage'){
  if(live.can.can_move===false||live.ss.disabled||!sanOption(live.ss,step.after.stage,step.after.stageName))throw Error('Etapa indisponível neste card.');
  return [path+'move_stage/'+k,[['stage_id',step.after.stage],['lock_version',String(live.lock)],['expected_stage_id',live.view.stage]]];
 }
 throw Error('Operação desconhecida.');
}
// Anota a prova de uma operação. Compromisso que mudou de horário vai para conferência; o que só passou a aparecer, não.
function sanProof(item,n,x,view,mode){
 const rec=item.steps[n];rec.writeConfirmed=true;rec.confirmationMode=mode;rec.agendaOutcome=sanAgendaMoved(x.before,view)?'diverged':'same';delete rec.issue;
 if(rec.agendaOutcome==='diverged')item.agendaReview={reason:'O compromisso visível mudou durante o saneamento. O script não alterou nenhuma atividade.',before:x.before.slot,after:view.slot||'sem horário',state:''};
 item.completed=Math.max(item.completed,n+1);
}
// Um card aprovado. Volta 'sent' (aceito, falta a conferência do grupo) ou o estado final já anotado no item.
async function sanSendCard(p,x,item){
 let base=null,json=null;
 for(let n=0;n<x.steps.length;n++){
  const step=x.steps[n],rec=item.steps[n],started=Date.now();
  let live,request;
  try{
   live=await sanReadRetry(x.id,p);
   if(!sanEqual(live.view,step.before)||n===0&&sanAgendaMoved(x.before,live.view)){
    if(n===0){item.status='skipped';item.error='Dados mudaram após a prévia; nada gravado.';sanPersist();return 'skipped';}
    throw Error('O CRM não confirmou a alteração anterior. Confira o card antes de repetir.');
   }
   if(n>0){sanProof(item,n-1,x,live.view,'server_reread');item.status='partial';sanPersist();sanCheckFields(x.steps[n-1],base,live.opp);}
   request=sanStepRequest(live,step,x.id);
  }catch(e){
   if(n===0){item.status=e.transient||e.rbPause?'pending':'skipped';item.error=e.message;}else{if(item.status!=='partial')item.status='uncertain';item.error=e.message;}
   sanPersist();throw e;
  }
  base=live.opp;
  const res=await crmPost(request[0],request[1],()=>{item.status='writing';sanPersist();});
  rec.postMs=Date.now()-started;item.status='uncertain';sanPersist();json=res.json;
  if(res.reply==='reload'){rec.httpStatus=res.status;item.error='O CRM recusou a gravação (HTTP '+res.status+').';sanPersist();throw rbPauseError(rbReloadText(res.status),'reload');}
  if(res.reply==='ok')continue;
  // Sem resposta clara: só o servidor diz se gravou. Nunca reenvia.
  let after=null;
  for(const ms of res.reply==='lost'?[0,3000,6000,10000]:[0]){
   if(ms)await wait(ms);
   try{after=(await sanReadRetry(x.id,p)).view;}catch(e){if(e.rbPause){item.error=e.message;sanPersist();throw e;}}
   if(after&&sanEqual(after,step.after))break;
  }
  if(after&&sanEqual(after,step.after))continue;
  const why='O CRM não aceitou a alteração'+(res.json?.message?': '+norm(String(res.json.message)).slice(0,120):'')+'.';
  if(res.reply==='refused'&&after&&sanEqual(after,step.before)){item.status=item.completed?'partial':'skipped';item.error=why;sanPersist();return item.status;}
  item.error='O CRM não confirmou a alteração. Confira o card antes de repetir.';sanPersist();return 'uncertain';
 }
 sanSent.set(x.id,{x,item,base,json});return 'sent';
}
const sanSent=new Map();
function sanCheckFields(step,before,after){
 if(step.kind!=='owner')return;const f=sanFieldChanged(before,after,SAN_KEEP);
 if(f)throw rbPauseError('O campo "'+f+'" mudou junto com o responsável. Confira o card antes de continuar.','other');
}
// Fecha o grupo: em bloco quando o card termina com você; um a um quando não, quando o último passo foi o responsável ou quando o bloco não confirma.
async function sanConfirmGroup(p){
 const waiting=[...sanSent.values()];if(!waiting.length)return;
 let got=new Map(),bad=0,stop=null;
 const blockIds=waiting.filter(({x})=>x.steps.at(-1).kind!=='owner'&&x.steps.at(-1).after.owner===ME_ID).map(({x})=>x.id);
 if(blockIds.length)try{got=await crmBlock(p,blockIds,'proof');}catch(e){fault('saneamento','direto','conferir_bloco','operacional',e,{recoverable:true});}
 for(const {x,item,base,json} of waiting){
  const last=x.steps.at(-1),n=x.steps.length-1;let view=sanFromBlock(got.get(x.id),p,x.id),mode='server_block';
  if(!view||!sanEqual(view,last.after)){
   view=null;mode='server_reread';
   for(const ms of [0,1500,3000,6000]){
    if(ms)await wait(ms);
    try{const live=await sanReadRetry(x.id,p);if(sanEqual(live.view,last.after)){view=live.view;sanCheckFields(last,base,live.opp);break;}}
    catch(e){if(e.rbPause){stop=stop||e;break;}if(!e.transient)break;}
   }
  }
  sanSent.delete(x.id);
  if(view){sanProof(item,n,x,view,mode);item.status='done';delete item.error;if(stop)item.error=stop.message;sanPersist();rbBoardCard(x.id,json);}
  else{item.status='uncertain';item.error='O CRM não confirmou a alteração. Confira o card antes de repetir.';sanPersist();bad++;}
  if(stop)break;
 }
 if(stop)throw stop;
 if(bad>=2)throw rbPauseError('O CRM não confirmou '+bad+' cards deste grupo.','other');
}
// O botão Parar do topo vale para a conferência e para a execução.
function sanRunning(on){sanDirect=on;if(on)followGlobalStop.dataset.label=followGlobalStop.textContent;followGlobalStop.textContent=on?'Parar saneamento':followGlobalStop.dataset.label;followGlobalStop.hidden=!on;}
// Pausa pedida, proteção do CRM (429, 503) e sessão. Não depende da aba estar na tela.
async function sanCalm(){
 const started=Date.now();
 while(!stopScan){
  if(rbSessionLost())throw rbPauseError(rbReloadText(),'reload');
  if(activePipeline()!==pid)throw rbPauseError('O funil mudou.','other');
  const held=['all','native','proof'].some(s=>traffic.paused(s));if(!held&&!pauseScan)return;
  if(held&&Date.now()-started>300000)throw rbPauseError('O CRM continua instável depois de 5 minutos.','other');
  say(scanContext+(pauseScan?' · PAUSADO por você. Use Pausar / Retomar para continuar.':' · CRM instável, continuo em '+traffic.snapshot().waitSeconds+' s'));await wait(250);
 }
}
// Aprovados da prévia. Card de outro dono só conta com a confirmação própria marcada.
function sanApproved(){return (sanPlan?.items||[]).filter(x=>x.ok&&x.include&&(!x.outside||sanOutside.checked));}
async function sanPrepare(){
 const started=Date.now(),keys=checkedBoardSelection();sanGuard();const opt=sanOptions();
 if(!Object.values(opt).some(Boolean))throw Error('Escolha ao menos uma alteração.');
 sanInvalidate();const items=[],ids=[...keys],p=pid;let stopped='';
 await sanSession(ids,async()=>{
  sanRunning(true);
  try{
   scanContext='Saneamento · conferindo '+ids.length+' cards';say(scanContext+'. Nada é gravado.');
   let got=new Map();try{got=await crmBlock(p,ids,'proof');}catch(e){fault('saneamento','direto','ler_bloco','operacional',e,{recoverable:true});}
   for(const k of ids){
    await sanCalm();if(stopScan)throw Error('Conferência interrompida. Nada foi gravado.');
    const name=rows.find(x=>x.id===k)?.name||'';let result;
    if(cardBlocked(p,k))result={id:k,name,ok:false,reason:'Pendência de execução deste card. Confira na aba Pendências.'};
    else try{
     let before=sanFromBlock(got.get(k),p,k);
     if(!before||!SAN_OWNERS[before.owner]||p==='1'&&fold(before.stageName)!==fold(SAN_STAGES[before.stage]))before=(await sanReadRetry(k,p)).view;
     const steps=sanBuild(before,opt);
     result={id:k,name,before,steps,outside:!SAN_OWNERS[before.owner],ok:!!steps.length,include:!!steps.length,reason:steps.length?'':'Já está conforme a configuração.'};
    }catch(e){if(e.rbPause)throw e;result={id:k,name,ok:false,reason:e.message};}
    items.push(result);lastScan.read=items.length;updateProgress();
   }
   sanPlan={pipeline:p,ids,options:opt,items,preflightMs:Date.now()-started};
   say('Conferência concluída. Nenhuma alteração gravada. Revise e autorize.');
  }catch(e){stopped=e.message;}finally{sanRunning(false);}
 });
 if(stopped)throw Error(stopped);
 if(sanPlan?.items.some(x=>x.ok)){sanConfig.open=false;sanReview.scrollIntoView({block:'nearest'});}
}
async function sanExecute(){
 if(!sanCurrent()||!sanConsent.checked)throw Error('Revise e autorize a prévia atual.');
 const issue=compatibilityProblem();if(issue)throw Error(issue);
 const batch=sanApproved(),plan=sanPlan,p=pid;if(!batch.length)throw Error('Nenhum card aprovado.');
 let text='';
 await sanSession(batch,async()=>{
  if(sanPlan!==plan||!sanCurrent())throw Error('Prévia mudou.');
  const started=Date.now();let stop=null,bad=0;
  replaceSanLog({pipeline:p,startedAt:new Date(started).toISOString(),preflightMs:plan.preflightMs,items:batch.map(x=>({id:x.id,name:x.name,status:'pending',total:x.steps.length,completed:0,steps:x.steps.map(s=>({kind:s.kind,before:s.before,after:s.after}))}))});
  sanRunning(true);sanSent.clear();
  try{
   for(const [n,x] of batch.entries()){
    scanContext='Saneamento · '+(n+1)+' de '+batch.length+' · #'+x.id;
    await sanCalm();if(stopScan){stop='Parado por você.';break;}
    say(scanContext+'. Pode usar outra aba; só não feche esta.');
    const item=sanLog.items.find(i=>i.id===x.id),t=Date.now();
    if(cardBlocked(p,x.id,{ignoreSan:true})){item.status='skipped';item.error='Pendência individual; não gravado.';sanPersist();}
    else{
     sanInvalidateAgenda({id:x.id});let state;
     try{state=await sanSendCard(p,x,item);}
     catch(e){if(e.rbPause)throw e;state=sanHeld(item)?'uncertain':item.status==='pending'?'unread':'skipped';}
     finally{item.elapsedMs=Date.now()-t;sanPersist();}
     bad=['uncertain','partial','unread'].includes(state)?bad+1:0;
     if(bad>=2)throw rbPauseError('2 cards seguidos ficaram sem confirmação.','other');
    }
    lastScan.read=n+1;updateProgress();
    if(sanSent.size>=SAN_GROUP)await sanConfirmGroup(p);
   }
  }catch(e){stop=e.message;}
  // O que o CRM já aceitou é conferido mesmo depois de uma parada.
  if(sanSent.size&&!rbSessionLost())try{scanContext='Saneamento · conferindo no servidor';say(scanContext);await sanConfirmGroup(p);}catch(e){stop=stop||e.message;}
  for(const {item} of sanSent.values())item.error='Enviado, mas sem conferência. Confira o card antes de repetir.';
  sanSent.clear();sanRunning(false);
  const count=f=>sanLog.items.filter(f).length,done=count(i=>i.status==='done'),held=count(sanHeld),left=count(i=>i.status==='pending'),skipped=count(i=>i.status==='skipped'),agenda=count(i=>i.agendaReview),secs=Math.round((Date.now()-started)/1000);
  sanLog.finishedAt=new Date().toISOString();sanLog.lastRun={elapsedSeconds:secs};sanPersist();sanPlan=null;
  text=(stop?'Saneamento parado: '+stop+' ':'Saneamento finalizado. ')+done+' de '+batch.length+' concluídos em '+Math.floor(secs/60)+' min '+secs%60+' s'+(skipped?' · '+skipped+' pulados':'')+(left?' · '+left+' não iniciados':'')+(held?' · '+held+' em Pendências':'')+(agenda?' · '+agenda+' agenda(s) a conferir':'')+'. Nenhuma atividade concluída.';
  say(text);
 }).finally(()=>{if(sanDirect)sanRunning(false);});
 if(!drawer()&&activePipeline()===p&&text){try{scan();}catch{}say(text);}
}
