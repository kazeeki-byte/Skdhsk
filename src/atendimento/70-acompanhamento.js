// Values never leave memory. Compare live controls after a fresh CRM read; never treat a dirty form as clean solely because no user event was seen.
function quickFormSignature(f){if(!f||!f.isConnected)return null;const es=all('input:not([type=hidden]),textarea,select',f);if(!es.length||es.some(e=>e.type==='file'))return null;return JSON.stringify(es.map(e=>[e.tagName,e.type,e.name,e.id,!!e.disabled,!!e.readOnly,e.tagName==='SELECT'?[...e.selectedOptions].map(o=>o.value):e.value,e.matches('input[type=checkbox],input[type=radio]')?e.checked:null]));}
function quickCleanOwnerForm(d){const f=one('#crm360-occ-edit-form',d);if(!f)return false;const proof=quickFreshProofs.get(f);if(proof&&!quickEditedForms.has(f)&&quickFormSignature(f)===proof)return true;return all('input:not([type=hidden]),textarea,select',f).every(e=>{if(e.matches('input[type=checkbox],input[type=radio]'))return e.checked===e.defaultChecked;if(e.tagName==='SELECT'){const defs=[...e.options].filter(o=>o.defaultSelected);if(!defs.length&&!e.multiple)return e.selectedIndex===0;return JSON.stringify([...e.selectedOptions].map(o=>o.value))===JSON.stringify(defs.map(o=>o.value));}return e.value===e.defaultValue;});}
const meChecked=ME_TAG?'Responsável e tag '+sanTagCatalog[ME_TAG]:'Responsável e tags';
async function quickClaim(r,p){
 traffic.guard('proof');
 if(scanning||busy||quickRunning||activePipeline()!==p)throw Error('Aguarde a operação atual.');assertCardFree(p,r.id);if(!navigator.locks?.request)throw Error('Bloqueio entre abas indisponível.');checkAlert();
 await executionLock(async lock=>{
  if(!lock)throw Error('Outra aba está executando.');if(scanning||busy||activePipeline()!==p)throw Error('Estado mudou. Tente novamente.');assertCardFree(p,r.id);checkAlert();
  await settleClaimCard(r);
  const d=verifyDrawer(r),f=one('#crm360-occ-edit-form',d);let fresh=null;if(!quickCleanOwnerForm(d)){if(!f||quickEditedForms.has(f)||!noDraft(d))throw Error('Há edições no CRM. Salve ou descarte manualmente antes de assumir.');const sig=quickFormSignature(f);if(!sig)throw Error('Campos não confirmados. Use o saneamento após conferir o card.');const req=quickFreshRequests.get(f);if(!req||req.id!==r.id||req.p!==p||req.sig!==sig){quickFreshRequests.set(f,{id:r.id,p,sig});throw Error('Valores iniciais divergentes. Se não houver edição pendente, clique em Conferir e assumir.');}fresh=sig;quickFreshRequests.delete(f);}
  if(pid!==p||!rows.some(x=>x.id===r.id))scan();if(pid!==p||!rows.some(x=>x.id===r.id)||!liveCard(r))throw Error('Card não localizado no Kanban.');
  const before=sanSnapshot(r),steps=sanBuild(before,{owner:ME_ID,tag:'sync',stage:'',add:'',remove:''});if(!steps.length){quickMessage(r,p,'Responsável e tag já estão corretos.','ok');return;}
  // Em uma correção avulsa, uma resposta tardia pode ter aplicado a tag.
  // Revalidar antes de clicar e nunca usar uma tela desatualizada para repetir a ação.
  if(steps[0].kind==='tag'||traffic.slow('proof')){
   const b=await quickServerCheck(r,p,d,before);
   checkAlert();checkOperationAccess();assertCardFree(p,r.id);
   if(b.opportunity.status&&!['open','aberto'].includes(fold(b.opportunity.status)))throw Error('Oportunidade não está aberta no servidor.');
   if(activePipeline()!==p||verifyDrawer(r)!==d||!sanEqual(sanSnapshot(r),before)||!sanAgendaSame(sanSnapshot(r),before)||centerWriting(r))
    throw Error('Card mudou durante a consulta. Confira antes de prosseguir.');
   const want=steps[steps.length-1].after;
   if(savedClaimMatches(b,want,false)){
    quickMessage(r,p,'Responsável e tag já conferidos no servidor. Atualize o card para ver a alteração.','ok');return;
   }
   if(!savedClaimMatches(b,before,false))
    throw Error('Responsável, etapa ou tags sem confirmação no servidor. Confira no CRM. Nenhuma alteração enviada.');
  }
  const tagNames=a=>a.map(t=>sanTagCatalog[t]||'#'+t).join(', ')||'nenhuma';
  if(!confirm((steps[0].kind==='tag'?'Corrigir a tag do card #':'Assumir o card #')+r.id+'?\nResponsável atual '+(SAN_OWNERS[before.owner]||'outro')+' → '+ME_SHORT+'\nTags '+tagNames(before.tags)+' → '+tagNames(steps[steps.length-1].after.tags)))return;
  const prior=lastScan;quickRunning=true;quickFeedback=null;scanning=true;stopScan=false;pauseScan=false;pausedAt=0;pausedTotal=0;scanStarted=Date.now();popupAllowed=autoPopup.checked;popupLimit=+popupCap.value;popupClosed=0;lastScan={requested:steps.length,read:0,manualPauses:0,manualResumes:0};scanContext='Assumir card · #'+r.id;const controls=all('input,select,textarea',body),was=controls.map(e=>e.disabled);controls.forEach(e=>{e.disabled=true;});sanInvalidate();quickSync();
  let item=null;try{
   if(fresh!==null){await scanGate();const current=verifyDrawer(r),form=one('#crm360-occ-edit-form',current);if(form!==f||quickEditedForms.has(form)||quickFormSignature(form)!==fresh||!noDraft(current))throw Error('Formulário mudou; nada gravado.');scanContext='Conferência de formulário · #'+r.id;
    const native=rescheduleNative(current,r,true);
    if(!rescheduleFormClean(native,current))throw Error('Confira as alterações pendentes. Card preservado.');
    const deadline=Date.now()+15000;
    await closeForExec(r,false,deadline);const reopened=await openForExec(r,deadline);const rf=one('#crm360-occ-edit-form',reopened),sig=quickFormSignature(rf);const snap=sanSnapshot(r);if(!sig||sig!==fresh||quickEditedForms.has(rf)||!sanEqual(snap,before)||!sanAgendaSame(snap,before))throw Error('Valores diferentes após reabrir. Nada gravado; confira os campos no CRM.');quickFreshProofs.set(rf,sig);scanContext='Assumir card · #'+r.id;}
   replaceSanLog({pipeline:p,mode:'quick_claim',startedAt:new Date().toISOString(),items:[{id:r.id,name:sanReportName(r,p)||r.name,status:'pending',total:steps.length,completed:0,steps}]});item=sanLog.items[0];
   let observed=before;for(const step of steps){await scanGate();await settleLiveState(r);const live=sanSnapshot(r);const actual={...step,before:{...step.before,slot:observed.slot,state:observed.state,pendingEvidence:observed.pendingEvidence}};if(!sanEqual(live,actual.before)||!sanAgendaSame(live,actual.before))throw Error('Card mudou desde a conferência.');if(step.kind==='owner'&&!quickCleanOwnerForm(verifyDrawer(r)))throw Error('Formulário contém alterações não confirmadas.');item.status='writing';sanPersist();sanInvalidateAgenda(r);const st=Date.now();let next;try{next=await sanWrite(r,actual,step);}catch(e){step.issue=issueCode(e.message);throw e;}finally{step.elapsedMs=Date.now()-st;}sanRecordVerified(item,step,actual.before,next,step.kind);observed=next;item.completed++;item.status=item.completed===item.total?'done':'partial';sanPersist();lastScan.read=item.completed;updateProgress();}
   quickMessage(r,p,item.agendaReview?.ownerChange?meChecked+' conferidos. A agenda mudou ao assumir; confira o compromisso no card.':item.agendaReview?meChecked+' conferidos. Agenda anterior não comprovada; confira o compromisso vencido.':'Concluído: '+meChecked.replace('R','r')+' conferidos.',item.agendaReview?'warning':'ok');
  }catch(e){if(item){item.status=['writing','partial'].includes(item.status)?'uncertain':'skipped';item.error=e.message;if(e.verifiedAfter&&item.steps[item.completed]){item.steps[item.completed].verifiedBefore=e.verifiedBefore;item.steps[item.completed].verifiedAfter=e.verifiedAfter;item.steps[item.completed].writeConfirmed=true;}try{sanPersist();}catch(e){fault('saneamento','registro','gravar_pendencia','critica',e,{recoverable:true});}}quickMessage(r,p,(item?.completed?'Responsável confirmado. Tag pendente de conferência. ':item?.status==='uncertain'?'Gravação sem confirmação. Não repita. ':'Interrompido: ')+e.message+' Confira no CRM.','error');}
  finally{if(item){sanLog.finishedAt=new Date().toISOString();sanLog.popupTemporaryCloses=popupClosed;try{sanPersist();}catch(e){fault('saneamento','registro','gravar_pendencia','critica',e,{recoverable:true});}}lastScan=prior;scanning=false;quickRunning=false;stopScan=false;pauseScan=false;pausedAt=0;popupAllowed=false;scanContext='';controls.forEach((e,i)=>{e.disabled=was[i];});sanRender();syncBoardMarks();quickSync();}
 },5000);
}
// 0.8.5.2: logo após uma gravação a Central fica alguns instantes ocupada. Esperar até 3 s antes de ler o card; rascunho real continua bloqueando.
async function settleClaimCard(r){const end=Date.now()+3000;while(Date.now()<end){const d=drawer();if(d&&!hasOtherModal()&&!centerWriting(r)&&!busyInside(d))return;await wait(250);}}
const quickStyle=document.createElement('style');quickStyle.textContent='.sphubs-quick-claim.sphubs-quick-paused{opacity:.55;pointer-events:none}.sphubs-quick-claim{display:flex;align-items:center;flex-wrap:wrap;gap:7px;padding:6px 18px;border-bottom:1px solid #e2e8f0;background:#f8fafc}.sphubs-claim-btn{padding:5px 10px!important;border:1px solid #246492!important;border-radius:5px;background:#286b98!important;color:white!important;font:600 12px/1.3 Arial,sans-serif!important;cursor:pointer}.sphubs-claim-btn:disabled{background:#e4edf4!important;color:#52677a!important;border-color:#c8d5df!important;cursor:default}.sphubs-company-link{display:inline-flex;align-items:center;padding:5px 9px;border:1px solid #a8c0d5;border-radius:5px;background:#eef5fc;color:#245579!important;font:600 12px/1.3 Arial,sans-serif!important;text-decoration:none!important;white-space:nowrap}.sphubs-company-link:hover{background:#dbeafa}.sphubs-claim-status{font:11px/1.4 Arial,sans-serif;color:#52677a}.sphubs-claim-status[data-kind=ok]{color:#17743e}.sphubs-claim-status[data-kind=error]{color:#a42626}.sphubs-claim-status[data-kind=warning]{color:#855500}';document.head.append(quickStyle);

// Primeiro acompanhamento: ação explícita de um único card, sem enviar WhatsApp.
const FIRST_NOTE='MENSAGEM DE ABERTURA ENVIADA - ACOMPANHANDO RETORNO DO CLIENTE';
const NEXT_NOTE='ACOMPANHAMENTO REALIZADO - AGUARDANDO RETORNO DO CLIENTE';
const FOLLOW_CATALOG={note:[['Abertura',FIRST_NOTE],['Acompanhamento',NEXT_NOTE],['Aguardando retorno','Aguardando retorno do cliente para continuidade do atendimento.']],call:[['Cliente atendeu','Contato telefônico realizado com sucesso. Atendimento em andamento.'],['Não atendeu','Tentativa de contato telefônico realizada, porém o cliente não atendeu.'],['Retornar posteriormente','Cliente solicitou novo contato posteriormente.']],whatsapp:[['Mensagem enviada','Mensagem enviada pelo WhatsApp. Aguardando retorno do cliente.'],['Abrir lead','Tentando abrir lead para enviar proposta novamente.'],['Último template','Intimar o cliente com ultimo template.'],['Retorno de ligação','Já liguei para o cliente esperando retorno. Ligar agora']],proposal:[['Apresentada','Proposta apresentada ao cliente. Aguardando análise e retorno.'],['Enviada','Proposta enviada ao cliente para análise.'],['Em negociação','Proposta em negociação com o cliente.'],['Aguardando aprovação','Aguardando aprovação da proposta pelo cliente.']]};
const FOLLOW_TEMPLATE_KEY='sphubs-follow-templates-v065';
const sessionModels=read(localStorage,FOLLOW_TEMPLATE_KEY);

if(Object.keys(sessionModels).length){
 const oldModelInfo=el('div',undefined,config,'section');
 el('p','Há modelos de versões anteriores salvos neste navegador. Os novos modelos duram até recarregar a aba.',oldModelInfo,'muted');
 btn(oldModelInfo,'Remover a cópia permanente dos modelos antigos',()=>{
  if(!confirm('Copiou os modelos que quer manter? Eles ficarão disponíveis nesta aba até a próxima recarga.'))return;
  localStorage.removeItem(FOLLOW_TEMPLATE_KEY);oldModelInfo.remove();
 });
}
function followModels(c){const custom=sessionModels;const a=Array.isArray(custom[c])?custom[c].filter(v=>followNoteValid(v?.text)&&typeof v?.label==='string'&&v.label.trim()&&v.label.length<=60).slice(0,12):[];const models=[...FOLLOW_CATALOG[c],...a.map(v=>[v.label,v.text])];if(c==='whatsapp'){const i=models.findIndex(v=>fold(v[0])==='aguardando retorno');if(i>=0){const preferred=models.splice(i,1)[0];models.unshift(preferred);}else models.unshift(['Aguardando retorno',NEXT_NOTE]);}return models;}
function followModelOptions(model,c,note){model.replaceChildren();for(const [label,v] of [...followModels(c),['Personalizada','']]){const o=document.createElement('option');o.value=v;o.textContent=label;model.append(o);}model.value=followModels(c).some(a=>a[1]===note)?note:'';}
function followSaveModel(c,note){if(!allowedChannel(c)||!followNoteValid(note))throw Error('Informe um texto válido.');if(!confirm('Usar como modelo até recarregar esta página? Não inclua nomes, telefones ou dados de clientes.'))return false;const label=prompt('Nome curto do modelo (até 60 caracteres):');if(!label?.trim())return false;if(label.trim().length>60)throw Error('Nome muito longo.');const data=sessionModels;const a=Array.isArray(data[c])?data[c]:[];const exists=a.findIndex(v=>v.label===label.trim());if(exists<0&&a.length>=12)throw Error('Limite de 12 modelos personalizados por canal.');if(exists>=0&&!confirm('Substituir o modelo local com esse nome?'))return false;const item={label:label.trim(),text:note.trim()};if(exists>=0)a[exists]=item;else a.push(item);data[c]=a;return true;}
function followDeleteModel(c,note){const data=sessionModels,a=Array.isArray(data[c])?data[c]:[];const matches=a.filter(v=>v.text===note);if(matches.length!==1)throw Error('Selecione um modelo personalizado identificável.');if(!confirm('Excluir o modelo local '+matches[0].label+'?'))return false;data[c]=a.filter(v=>v!==matches[0]);return true;}

function followNoteValid(note){return typeof note==='string'&&!!note.trim()&&note.trim().length<=1000;}
let followRunning=false,followFeedback=null,followDraft=null,followCollapsed=false;
const followGlobalStop=el('button','Parar acompanhamento',head);followGlobalStop.type='button';followGlobalStop.hidden=true;followGlobalStop.style.flex='0 0 auto';followGlobalStop.onclick=()=>{if(sanDirect){stopScan=true;followGlobalStop.textContent='Parando após este card…';}if(followRunning){stopScan=true;say('Parada solicitada; confira o card antes de repetir.');}};
// Horizonte técnico apenas para barrar datas digitadas por engano (ex.: ano 20270).
const FOLLOW_MAX_DAYS=3650;
function followDate(offset,now=new Date()){const d=new Date(now);d.setDate(d.getDate()+offset);return dateKey(d);}
function followValid(date,time,now=new Date()){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))return false;
 const d=new Date(date+'T12:00:00');return Number.isFinite(+d)&&dateKey(d)===date&&date>=followDate(0,now)&&date<=followDate(FOLLOW_MAX_DAYS,now)&&future(date,time,now);
}
function followPlan(d,r,date,time,note,replace,c='note',keep=false){
 const fail=reason=>({ok:false,reason});
 if(ownerOf(d)!=='mine')return fail('Assuma o card antes de registrar.');
 if(!isOpenOpportunity(d))return fail('Oportunidade não está em andamento.');
 if(!noDraft(d)||quickEditedForms.has(one('#crm360-occ-edit-form',d)))return fail('Há edição ou rascunho aberto no CRM.');
 if(!allowedChannel(c)||!channelTab(d,c)||!activeQuickChannel(d)||!fieldsFor(d,activeQuickChannel(d)))return fail('Abra Nota, Ligação, WhatsApp ou Proposta sem rascunho, com '+ME_SHORT+' como responsável.');
 if(!(keep?future(date,time):followValid(date,time))||!followNoteValid(note))return fail('Informe uma observação e data/hora futura.');
 const state=liveState(r),x={id:r.id,state,stage:stageOf(d),date,time,note:note.trim(),channel:c,status:'pending',keep,replaceFuture:!keep&&state==='ok'&&replace===true};
 if(keep&&(state!=='ok'||c==='note'||currentSlot(d)!==date+' '+time))return fail('Compromisso futuro mudou. Confira o card.');
 let oldTask=null;
 if(state==='none'){
  if(!currentNone(d)||activityRows(d,r).some(a=>a.open)||sanAgendaEvidence(d,r).length>0)return fail('Ausência de compromisso não confirmada.');
 }else if(state==='overdue'||state==='ok'){
  if(!replace)return fail('Marque a conclusão do compromisso anterior ou conclua-o manualmente.');
  let tasks;try{tasks=pendingTasks(d,r);}catch(e){return fail(e.message);}
  const old=approvedOldRow(d,r,x,currentSlot(d));
  if(tasks.length!==1||!old||tasks[0].key!==old.key)return fail('Somente um compromisso identificado com segurança pode ser substituído. Revise múltiplas atividades manualmente.');
  oldTask=tasks[0];
 }else return fail('Estado do compromisso não confirmado. Use a agenda manual para alterar.');
 const proof=batchProof(d,r,x);if(!proof.ok)return proof;
 return {ok:true,x:{...x,approval:proof.proof,approvedOld:oldTask},oldTask};
}
function sameFollowPlan(a,b){return !!a?.ok&&!!b?.ok&&!!a.x.keep===!!b.x.keep&&sameApproval(a.x.approval,b.x.approval)&&((!a.oldTask&&!b.oldTask)||(!!a.oldTask&&!!b.oldTask&&taskSame(a.oldTask,b.oldTask)));}
let completionPreview=null,completionRunning=false;
function pendingTasks(d,r){
 if(ownerOf(d)!=='mine'||!isOpenOpportunity(d)||!noDraft(d)||quickEditedForms.has(one('#crm360-occ-edit-form',d))||hasOtherModal()||busyInside(d))throw Error('Card não elegível ou contém edição pendente.');
 const list=activityRows(d,r).filter(a=>a.open),keys=new Set(list.map(a=>a.key));
 const raw=all('input.crm360-occ-complete-activity[data-activity-id][data-opportunity-id]',d).filter(e=>alertVisible(e)&&!e.checked);
 if(raw.length!==list.length||keys.size!==list.length||list.some(a=>!a.mine||!a.due||!a.lines.some(t=>/^atividade (vencida|agendada):/.test(fold(t)))))throw Error('Há atividades sem identificação segura. Confira manualmente.');
 const header=currentSlot(d);if(header&&!list.some(a=>a.due===header))throw Error('A próxima ação não está identificada no histórico visível.');
 const out=list.map(a=>({key:a.key,due:a.due,title:a.lines.find(t=>/^atividade (vencida|agendada):/.test(fold(t))),link:a.lines.find(t=>/^vinculada a interacao #\d+$/i.test(fold(t)))||'',text:a.text}));
 if(out.some(a=>a.link&&(completedLinkCount(d,a)>0||out.filter(b=>b.link===a.link&&fold(b.title).replace(/^atividade (vencida|agendada):\s*/,'')===fold(a.title).replace(/^atividade (vencida|agendada):\s*/,'')).length!==1)))throw Error('Identidade de atividade ambígua no histórico. Confira manualmente.');return out;
}
function taskSame(a,b){return a.key===b.key&&a.due===b.due&&a.title===b.title&&a.link===b.link&&a.text===b.text;}
function completedLinkCount(d,a){if(!a.link)return 0;const title=fold(a.title).replace(/^atividade (vencida|agendada):\s*/,'');return all('li.crm360-occ-timeline-item.crm360-history-card',d).filter(alertVisible).filter(li=>{const l=li.innerText.split(/\r?\n/).map(fold);return l.includes('atividade concluida: '+title)&&l.includes(fold(a.link));}).length;}
function completedTaskProof(d,r,a){
 if(verifyDrawer(r)!==d||ownerOf(d)!=='mine'||!isOpenOpportunity(d))return false;
 const row=taskIdentity(d,r,a.key);
 return !!row&&row.dataset.activityState==='completed'&&!activityRows(d,r).some(x=>x.key===a.key&&x.open);
}

// 0.6.9.5.0: atualização do card pelo servidor no lugar de fechar e reabrir (Concluir pendências e Novo atendimento).
// Mesmas condições do reagendamento: formulário comprovadamente limpo, histórico no filtro padrão, sem modal,
// sem requisição nativa pendente. Não grava nada. Se qualquer condição falhar antes do GET, devolve ok:false e
// Uma falha de recarga mantém o card aberto para revisão.
// 0.6.9.5.1: o CRM mantém consultas contínuas abertas (jQuery.active nunca zera). Conta só as da Central.
// 0.10.9.0: a lista de textos rápidos (templates/ID) fica de fora. É só leitura, o CRM a pede a cada abertura do card e ela já levou 13 s,
// o que fazia a conferência desistir depois de uma gravação que tinha dado certo.
const occInflight=new Set();let occTrackOn=false;
function occTrackInstall(){const jq=window.jQuery;if(occTrackOn||typeof jq!=='function')return occTrackOn;try{jq(document).on('ajaxSend.sphubsOccTrack',(_e,x,o)=>{if(/\/opportunity_center\/(?!templates(?:[\/?]|$))/.test(String(o?.url||'')))occInflight.add(x);}).on('ajaxComplete.sphubsOccTrack',(_e,x)=>{occInflight.delete(x);});occTrackOn=true;}catch(e){fault('crm','central','observar_requisicoes','operacional',e);}return occTrackOn;}
function occIdle(){for(const x of [...occInflight])if(!x||x.readyState===4)occInflight.delete(x);const jq=window.jQuery;return occTrackOn&&occInflight.size===0&&jq?.ajaxSettings?.global!==false;}
// 0.10.10.0: a cada abertura ou atualização do card, o CRM pede os "Textos rápidos" (templates/ID) 3 ou 4 vezes iguais e só responde um por vez: até 18 s de fila,
// e a gravação do Gerenciador espera atrás dela. Aqui sai um pedido só por card e canal; os repetidos recebem a mesma resposta por 5 min. Só leitura; erro não é guardado.
// <pure:textosRapidos>
const QT_TTL=300000,QT_MAX=60;
function qtKey(o,origin){
 try{
  if(String(o.type||o.method||'GET').toUpperCase()!=='GET')return '';
  const u=new URL(o.url,origin),m=u.origin===new URL(origin).origin&&u.pathname.match(/\/crm_kanban360\/opportunity_center\/templates\/([1-9]\d*)$/),c=u.searchParams.get('channel');
  return m&&/^[a-z_]+$/.test(c||'')?m[1]+':'+c:'';
 }catch{return '';}
}
function qtTransport(origin,newXHR,now){
 const saved=new Map();
 return o=>{
  const key=qtKey(o,origin);if(!key)return;
  let off=false;
  return {
   send(headers,done){
    let e=saved.get(key);
    if(!e||now()-e.at>QT_TTL){
     const x=newXHR();e={at:now()};
     e.wait=new Promise(ok=>{
      const end=()=>{let good=false;try{good=x.status===200&&JSON.parse(x.responseText).success!==false;}catch{}
       if(!good&&saved.get(key)===e)saved.delete(key);
       ok([x.status||0,x.statusText||'error',x.status?{text:x.responseText}:undefined,x.status?x.getAllResponseHeaders():'']);};
      x.onload=x.onerror=x.ontimeout=x.onabort=end;x.open('GET',o.url,true);x.timeout=40000;
      for(const [k,v] of Object.entries(headers))x.setRequestHeader(k,v);
      saved.set(key,e);if(saved.size>QT_MAX)saved.delete(saved.keys().next().value);
      x.send();
     });
    }
    e.wait.then(r=>{if(!off)done(...r);});
   },
   abort(){off=true;}
  };
 };
}
// </pure:textosRapidos>
// 0.10.11.0: o atendimento de WhatsApp do card (zpro_attendance/bootstrap) consulta o Z-PRO e leva 12 a 18 s. Enquanto isso o CRM não responde mais nada:
// medido, o mesmo load leva 0,6 s sozinho e 12,2 s junto. O CRM faz essa consulta a cada abertura do card e a repete a cada 15 s sem ticket, mesmo com o painel recolhido.
// Agora ela só sai com o painel de WhatsApp aberto, e nunca durante uma gravação do Gerenciador. Ao abrir o painel, o próprio CRM pede de novo.
// <pure:whatsappPainel>
const WA_OPEN_MS=900,WA_CLOSED_MS=600,WA_WRITE_MS=90000;
function waBootstrap(o,origin){try{const u=new URL(o.url,origin);return String(o.type||o.method||'GET').toUpperCase()==='GET'&&u.origin===new URL(origin).origin&&/\/crm_kanban360\/zpro_attendance\/bootstrap\/[1-9]\d*$/.test(u.pathname);}catch{return false;}}
// state(): {open: painel aberto, user: você abriu, writing: Gerenciador gravando}. Devolve 'send', 'drop' ou '' (esperar).
function waDecide(m,s,now){
 if(!s.open&&!s.user){m.open=0;if(!m.closed)m.closed=now;return now-m.closed>=WA_CLOSED_MS?'drop':'';}
 m.closed=0;if(!m.open)m.open=now;
 if(s.writing&&now-m.at<WA_WRITE_MS)return '';
 return s.user||now-m.open>=WA_OPEN_MS?'send':'';
}
function waTransport(origin,newXHR,now,state){
 return o=>{
  if(!waBootstrap(o,origin))return;
  let off=false,x=null;
  return {
   send(headers,done){
    const m={at:now(),open:0,closed:0};
    const go=()=>{
     if(off)return;const act=waDecide(m,state(),now());
     if(!act){setTimeout(go,150);return;}
     if(act==='drop'){off=true;done(0,'abort');return;}
     x=newXHR();x.onload=x.onerror=x.ontimeout=()=>{if(!off)done(x.status||0,x.statusText||'error',x.status?{text:x.responseText}:undefined,x.status?x.getAllResponseHeaders():'');};
     x.open('GET',o.url,true);for(const [k,v] of Object.entries(headers))x.setRequestHeader(k,v);x.send();
    };
    go();
   },
   abort(){off=true;try{x?.abort();}catch{}}
  };
 };
}
// </pure:whatsappPainel>
function waState(){const r=one('#crm360-zpro-att-root');let user=false;try{user=panelFold.userWa;}catch{}return {open:!!r&&r.classList.contains('is-open'),user,writing:quickRunning||followRunning||!!jnRun.job};}
let qtOn=false;
function qtInstall(){const jq=window.jQuery;if(qtOn||typeof jq?.ajaxTransport!=='function')return;try{const t=qtTransport(location.origin,()=>new XMLHttpRequest(),()=>Date.now());const w=waTransport(location.origin,()=>new XMLHttpRequest(),()=>Date.now(),waState);jq.ajaxTransport('+*',o=>t(o)||w(o));qtOn=true;}catch(e){fault('crm','central','textos_rapidos','operacional',e);}}
qtInstall();
occTrackInstall();
async function centerAjaxIdle(maxMs,stableMs=300){
 const t0=Date.now();let since=0;occTrackInstall();qtInstall();
 while(Date.now()-t0<maxMs){assertScan();const s=window.crm360CenterState;
  const idle=occIdle()&&!(s&&(s.processing||s.saving));
  if(idle){if(!since)since=Date.now();if(Date.now()-since>=stableMs)return true;}else since=0;
  await wait(50);}
 return false;
}
// 0.10.9.1: o CRM responde um pedido por vez. Ao abrir ou atualizar o card ele pede os textos rápidos várias vezes (medido: até 18 s) e o load fica na fila.
// Com prazo de quem chama, espera a resposta até lá (no máximo 40 s) em vez de desistir em 12 s com tudo gravado.
const OCC_RELOAD_MS=40000;
async function centerServerReload(r,deadline,ownerStep=null){
 const t0=Date.now(),end=Math.min(deadline||t0+12000,t0+OCC_RELOAD_MS);let xhr=null,seen=0,g=null,n=null;const ns='ajaxSend.sphubs06950Reload';
 const onNavigate=()=>{try{if(xhr&&xhr.readyState!==4)xhr.abort();}catch{}};
 const listener=(_e,x,opts)=>{const route=shadowRoute(opts.url);if(route?.name==='load'&&route.pathId===r.id&&String(opts.type||opts.method).toUpperCase()==='GET'){seen++;if(seen===1)xhr=x;}};
 try{
  if(!(await centerAjaxIdle(Math.min(20000,Math.max(0,end-Date.now())))))return {ok:false,result:'native_request_pending'};
  await scanGate(end);
  const d=verifyDrawer(r);n=rescheduleNative(d,r,!!ownerStep);
  if(ownerStep){
   assertIntent(r);
   const local=n.s.bootstrap.opportunity;
   if(!quickRunning||ownerStep.kind!=='owner'||ownerStep.after.owner!==ME_ID||
      ![ownerStep.before.owner,ownerStep.after.owner].includes(id(local.owner_id))||
      id(local.stage_id)!==ownerStep.after.stage)return {ok:false,result:'claim_changed'};
  }
  if(!rescheduleFormClean(n,d))return {ok:false,result:'form_not_clean'};
  if(!rescheduleHistoryViewDefault(d,n.s))return {ok:false,result:'custom_history_view'};
  if(hasOtherModal()||rescheduleModal()||rescheduleUnsavedPresent()||busyInside(d)||!noDraft(d)||quickEditedForms.has(one('#crm360-occ-edit-form',d)))return {ok:false,result:'busy'};
  const content=one('#crm360-opp-center-content');if(!content||n.jq.ajaxSettings?.global===false)return {ok:false,result:'shell_unverified'};const old=one('.crm360-opportunity-center',content);if(!old)return {ok:false,result:'shell_unverified'};
  assertScan();g=rescheduleInteractionGuard();window.addEventListener('popstate',onNavigate,true);n.jq(document).on(ns,listener);
  // Última conferência síncrona: nenhum await entre ela e o GET nativo.
  if(!rescheduleFormClean(n,d)||verifyDrawer(r)!==d||!occIdle())return {ok:false,result:'form_not_clean'};
  const started=Date.now();n.api.reloadCenterShell();
  if(seen!==1||!xhr)return {ok:false,result:'load_observer_unverified',reloaded:true};
  let stable=null,since=0;
  while(Date.now()<end){
   if(stopScan)return {ok:false,result:'refresh_stopped',reloaded:true};
   if(seen!==1)return {ok:false,result:'multiple_loads',reloaded:true};
   if(xhr.readyState===4&&xhr.status!==200)return {ok:false,result:'load_http_failure',reloaded:true};
   const current=one('.crm360-opportunity-center',content);
   const ready=current&&current!==old&&xhr.readyState===4&&readyCard(r);
   if(ready){if(stable!==current){stable=current;since=Date.now();}if(Date.now()-since>=400){
    const d2=verifyDrawer(r),n2=rescheduleNative(d2,r),ms=Date.now()-started;
    if(!rescheduleFormClean(n2,d2))return {ok:false,result:'dirty_after_reload',reloaded:true,ms};
    return {ok:true,result:'server_reload',d:d2,ms,userInteractionBlocked:g.interrupted};
   }}else{stable=null;since=0;}
   await domSettle(100);
  }
  return {ok:false,result:'load_timeout',reloaded:true};
 }catch(e){return {ok:false,result:'reload_unverified',reloaded:seen>0};}
 finally{try{if(xhr&&xhr.readyState!==4&&typeof xhr.abort==='function')xhr.abort();}catch{}try{n?.jq(document).off(ns,listener);}catch{}window.removeEventListener('popstate',onNavigate,true);g?.stop();}
}
// Atualiza pelo servidor; sem isso, fecha e reabre como antes. Registra só o modo e o tempo (sem dados de cliente).
async function refreshOrReopen(r,deadline,rec){
 assertScan();
 // Com a Conferência pausada (por exemplo, HTTP 503), não reabrir o card: a reabertura gera novas consultas
 // ao servidor instável e não comprova a gravação. O card fica em Pendências com a orientação abaixo.
 if(traffic.paused('proof')&&!traffic.paused()){
  if(rec)rec.refreshes=(rec.refreshes||[]).concat({mode:'paused',result:'proof_paused',ms:0});
  throw Error('Gravação enviada, mas a Conferência está pausada pelo CRM. Card preservado em Pendências. Depois do contador, confira o histórico (ou use Pendências → Conferir retorno no servidor). Não repita a gravação.');
 }
 traffic.guard('proof');
 const t0=Date.now();let res;try{res=await centerServerReload(r,deadline);}catch{res={ok:false,result:'reload_unverified'};}
 if(rec){rec.refreshes=(rec.refreshes||[]).concat({mode:res.ok?'server_reload':'blocked',result:res.result,ms:Date.now()-t0});}
 if(res.ok){if(lastScan)lastScan.serverReloads=(lastScan.serverReloads||0)+1;return res.d;}
 throw Error('Não foi possível confirmar o histórico ('+res.result+'). Preserve o card e confira sem repetir.');




}
// Conclusão nativa: espera a resposta do CRM (activityCompletionToggling some) e nenhuma requisição em andamento.
// Teto de 8 s; depois disso segue para a conferência (que nunca repete o clique).
async function completionSettle(key){
 const t0=Date.now();await wait(300);
 while(Date.now()-t0<8000){assertScan();const s=window.crm360CenterState,tog=s&&s.activityCompletionToggling;
  if(!(tog&&tog[Number(key)])&&(await centerAjaxIdle(Math.max(0,8000-(Date.now()-t0)),250)))return Date.now()-t0;
  await wait(50);}
 return Date.now()-t0;
}
async function completePending(r,p,approved,stage){
 if(scanning||busy||completionRunning||activePipeline()!==p)throw Error('Aguarde a operação atual.');assertCardFree(p,r.id);if(!navigator.locks?.request)throw Error('Trava entre abas indisponível.');
 await executionLock(async lock=>{if(!lock||scanning||busy||activePipeline()!==p)throw Error('Outra operação em andamento.');assertCardFree(p,r.id);checkAlert();let d=verifyDrawer(r),live=pendingTasks(d,r);mutationContext(d,r,stage,{pipeline:p});if(!approved.length||approved.length>20||live.length!==approved.length||!approved.every(a=>live.some(b=>taskSame(a,b))))throw Error('Pendências mudaram; gere nova conferência.');
 if(pid!==p||!rows.some(x=>x.id===r.id))scan();if(pid!==p||!rows.some(x=>x.id===r.id))throw Error('Card não carregado.');
 const prior=lastScan,started=Date.now();let item=null;completionRunning=true;scanning=true;stopScan=false;pauseScan=false;pausedAt=0;pausedTotal=0;scanStarted=started;popupAllowed=autoPopup.checked;popupLimit=+popupCap.value;popupClosed=0;lastScan={requested:approved.length,read:0,manualPauses:0,manualResumes:0};scanContext='Concluir pendências · #'+r.id;
 try{replaceSanLog({pipeline:p,mode:'quick_complete',startedAt:new Date().toISOString(),items:[{id:r.id,name:r.name,status:'pending',total:approved.length,completed:0,steps:approved.map(a=>({kind:'complete',activityId:a.key,due:a.due,title:a.title}))}]});item=sanLog.items[0];sanInvalidateAgenda(r);
 for(const a of approved){await scanGate();d=checkedLive(r);const current=pendingTasks(d,r);const remaining=approved.slice(item.completed);if(current.length!==remaining.length||!remaining.every(v=>current.some(b=>taskSame(v,b))))throw Error('Lista de pendências mudou; confira antes de continuar.');const x=activityRows(d,r).find(v=>v.key===a.key&&v.open&&v.mine);if(!x||!sanWritable(x.e))throw Error('Atividade não identificada.');const record=item.steps[item.completed],st=Date.now();item.status='writing';sanPersist();assertScan();mutationContext(d,r,stage);requireTask(d,r,a.key);assertIntent(r);x.e.click();
 record.settleMs=await completionSettle(a.key);await scanGate();if(hasOtherModal())throw Error('Janela adicional ao concluir; confira sem repetir.');d=await refreshOrReopen(r,Date.now()+40000,record);d=checkedLive(r);if(stageOf(d)!==stage||!approved.slice(0,item.completed+1).every(v=>completedTaskProof(d,r,v)))throw Error('Etapa ou conclusão não comprovada pelo ID da atividade. Confira o card sem repetir.');record.writeConfirmed=true;record.elapsedMs=Date.now()-st;item.completed++;item.status=item.completed===item.total?'done':'partial';sanPersist();lastScan.read=item.completed;updateProgress();}
 say('Pendências aprovadas concluídas e conferidas. Registre novo acompanhamento se necessário.');
 }catch(e){sanItemError(item,e);if(item)sanPersist();say('Conclusão interrompida: '+e.message+' · confira na aba Pendências.');}
 finally{if(item){sanLog.finishedAt=new Date().toISOString();sanLog.popupTemporaryCloses=popupClosed;try{sanPersist();}catch(e){fault('saneamento','registro','gravar_pendencia','critica',e,{recoverable:true});}}completionPreview=null;completionRunning=false;scanning=false;stopScan=false;pauseScan=false;pausedAt=0;popupAllowed=false;scanContext='';lastScan=prior;try{scan();}catch{}sanRender();quickSync();}
 });
}
function completionSync(ctx,h){const {d,r,p}=ctx;const b=h.querySelector('.sphubs-complete-btn'),cancel=h.querySelector('.sphubs-complete-cancel'),details=h.querySelector('.sphubs-complete-preview');let tasks=[],why='';try{tasks=pendingTasks(d,r);}catch(e){why=e.message;}if(cardBlocked(p,r.id))why=rescheduleHistoryPending(p,r.id)?RESCHEDULE_HISTORY_PENDING:'Pendência de execução deste card.';const prev=completionPreview?.p===p&&completionPreview.id===r.id?completionPreview:null;const label=prev?'Confirmar conclusão ('+prev.tasks.length+')':'Concluir atividades ('+tasks.length+')';if(b.textContent!==label)b.textContent=label;b.disabled=scanning||busy||!!why||!tasks.length||tasks.length>20;cancel.hidden=!prev;const content=prev?prev.tasks.map(a=>a.title+' · '+a.due).join(' | ')+' — Isso encerra as atividades listadas, inclusive futuras, sem criar outra.':why||'';if(details.textContent!==content)details.textContent=content;details.hidden=!content;
 b.onclick=async()=>{try{if(!prev){completionPreview={p,id:r.id,tasks,stage:stageOf(d)};completionSync(ctx,h);return;}await completePending(r,p,prev.tasks,prev.stage);}catch(e){say('Não iniciado: '+e.message);completionPreview=null;completionSync(ctx,h);}};cancel.onclick=()=>{completionPreview=null;completionSync(ctx,h);};}
function followSync(ctx,host){
 if(!ctx||!host)return;
 const {d,r,p}=ctx;let h=host.querySelector('[data-sphubs-follow]');
 if(!followDraft||followDraft.id!==r.id||followDraft.p!==p)followDraft={id:r.id,p,date:followDate(5),time:'09:00',note:followModels('whatsapp')[0][1],channel:'whatsapp',replace:true};
 if(!h){
  h=document.createElement('div');h.dataset.sphubsFollow='';h.className='sphubs-follow';
  const title=document.createElement('button');title.type='button';title.className='sphubs-follow-toggle';title.textContent='Novo atendimento ▾';title.setAttribute('aria-expanded','true');
  const desc=document.createElement('span');desc.className='sphubs-follow-note';desc.textContent='Registra contatos já realizados. Não envia mensagens nem e-mails.';
  const model=document.createElement('select');model.className='sphubs-follow-model';model.setAttribute('aria-label','Modelo de observação');
  const channel=document.createElement('select');channel.className='sphubs-follow-channel';channel.setAttribute('aria-label','Canal do registro');for(const [v,item] of Object.entries(QUICK_CHANNELS)){const o=document.createElement('option');o.value=v;o.textContent=item.label;channel.append(o);}channel.value=followDraft.channel||'whatsapp';followModelOptions(model,channel.value,followDraft.note);
  const tools=document.createElement('div');tools.className='sphubs-follow-controls';const mk=(label,cls)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.className=cls;return b;};const importBtn=mk('Usar texto nativo','sphubs-follow-import'),saveModel=mk('Usar modelo nesta aba','sphubs-follow-save-model'),deleteModel=mk('Excluir modelo','sphubs-follow-delete-model');tools.append(importBtn,saveModel,deleteModel);
  const note=document.createElement('textarea');note.className='sphubs-follow-text';note.rows=2;note.maxLength=1000;note.value=followDraft.note;note.setAttribute('aria-label','Observação do acompanhamento');
  const replaceLabel=document.createElement('label');replaceLabel.className='sphubs-follow-replace';const replace=document.createElement('input');replace.type='checkbox';replace.className='sphubs-follow-replace-check';replace.checked=followDraft.replace;replaceLabel.append(replace,' Concluir compromisso anterior após confirmar o novo');
  const previous=document.createElement('span');previous.className='sphubs-follow-old sphubs-follow-status';previous.style.width='100%';
  const controls=document.createElement('div');controls.className='sphubs-follow-controls';
  const dt=document.createElement('input');dt.type='date';dt.setAttribute('aria-label','Data do primeiro acompanhamento');dt.value=followDraft.date;
  const tm=document.createElement('input');tm.type='time';tm.setAttribute('aria-label','Horário do primeiro acompanhamento');tm.value=followDraft.time;
  const b=document.createElement('button');b.type='button';b.className='sphubs-follow-btn';b.textContent='Registrar acompanhamento';b.title='Use somente após realizar o contato; registra nota e compromisso, não envia mensagem.';
  const stop=document.createElement('button');stop.type='button';stop.className='sphubs-follow-stop';stop.textContent='Parar';stop.hidden=true;
  const reset=document.createElement('button');reset.type='button';reset.className='sphubs-follow-reset';reset.textContent='+5 dias';reset.title='Restaurar retorno em cinco dias corridos';
  const info=document.createElement('span');info.className='sphubs-follow-status sphubs-follow-result';info.setAttribute('role','status');
  const cb=document.createElement('button');cb.type='button';cb.className='sphubs-complete-btn';cb.style.cssText='background:#9b681e;color:white';const cc=document.createElement('button');cc.type='button';cc.className='sphubs-complete-cancel';cc.textContent='Cancelar conclusão';cc.hidden=true;const cp=document.createElement('span');cp.className='sphubs-complete-preview sphubs-follow-status';cp.style.width='100%';const presets=document.createElement('div');presets.className='sphubs-follow-controls';for(const n of [1,2,3,5,7,15,30]){const q=mk('+'+n+'d','sphubs-follow-preset');q.onclick=()=>{dt.value=followDate(n);change();};presets.append(q);}controls.append(dt,tm,reset,b,cb,cc,stop);const inner=document.createElement('div');inner.className='sphubs-follow-inner';inner.append(desc,channel,model,note,tools,replaceLabel,previous,presets,controls,info,cp);h.append(title,inner);host.append(h);
  const setCollapsed=v=>{inner.hidden=v;title.setAttribute('aria-expanded',String(!v));title.textContent='Novo atendimento '+(v?'▸':'▾');};setCollapsed(followCollapsed);title.onclick=()=>{if(scanning||busy||followRunning||completionRunning)return;followCollapsed=!inner.hidden;setCollapsed(followCollapsed);};
  for(const ev of ['pointerdown','mousedown','dblclick','keydown','click'])h.addEventListener(ev,e=>e.stopPropagation());
  const change=()=>{followDraft={id:r.id,p,date:dt.value,time:tm.value,note:note.value,channel:channel.value,replace:replace.checked};followFeedback=null;followSync(ctx,host);};dt.addEventListener('input',change);tm.addEventListener('input',change);replace.addEventListener('change',change);note.addEventListener('input',()=>{model.value=followModels(channel.value).some(a=>a[1]===note.value)?note.value:'';change();});model.onchange=()=>{if(model.value)note.value=model.value;else{note.value='';note.focus();}change();};
  channel.onchange=()=>{note.value=channel.value==='note'?(['overdue','ok'].includes(liveState(r))?NEXT_NOTE:FIRST_NOTE):followModels(channel.value)[0][1];followModelOptions(model,channel.value,note.value);change();};
  saveModel.onclick=()=>{try{if(followSaveModel(channel.value,note.value)){followModelOptions(model,channel.value,note.value.trim());change();}}catch(e){followMessage(r,p,e.message,'error');}};
  deleteModel.onclick=()=>{try{if(followDeleteModel(channel.value,model.value)){note.value='';followModelOptions(model,channel.value,note.value);change();}}catch(e){followMessage(r,p,e.message,'error');}};
  importBtn.onclick=()=>{try{if(scanning||busy||followRunning)throw Error('Aguarde a operação.');const live=verifyDrawer(r),c=activeQuickChannel(live),f=one('#crm360-occ-interaction-form',live),bo=f&&one('#crm360-occ-body',f);if(!allowedChannel(c)||!bo||!alertVisible(bo)||!followNoteValid(bo.value)||all('textarea',f).some(e=>e!==bo&&norm(e.value))||all('input[type=file]',f).some(e=>e.files?.length))throw Error('Use um texto rápido na aba nativa Nota, Ligação, WhatsApp ou Proposta, sem outros rascunhos ou anexos.');const original=bo.value;if(norm(note.value)&&!confirm('Mover o texto do formulário nativo para o registro rápido, substituindo a observação rápida atual? Nada será gravado.'))return;if(verifyDrawer(r)!==live||bo.value!==original||activeQuickChannel(live)!==c)throw Error('Formulário mudou.');setField(bo,'');channel.value=c;note.value=original;followModelOptions(model,c,note.value);change();}catch(e){followMessage(r,p,e.message,'error');}};
  reset.onclick=()=>{dt.value=followDate(5);tm.value='09:00';change();};
  stop.onclick=()=>{if(followRunning)stopScan=true;};
 }
 const dt=h.querySelector('input[type=date]'),tm=h.querySelector('input[type=time]'),b=h.querySelector('.sphubs-follow-btn'),reset=h.querySelector('.sphubs-follow-reset'),stop=h.querySelector('.sphubs-follow-stop'),info=h.querySelector('.sphubs-follow-result');
 dt.min=followDate(0);dt.max=followDate(FOLLOW_MAX_DAYS);
 const running=followRunning||scanning||busy;const foldBtn=h.querySelector('.sphubs-follow-toggle');if(foldBtn.disabled!==running)foldBtn.disabled=running;let why='',plan=null;
 const note=h.querySelector('.sphubs-follow-text'),model=h.querySelector('select[aria-label="Modelo de observação"]'),channel=h.querySelector('.sphubs-follow-channel'),replace=h.querySelector('.sphubs-follow-replace-check'),previous=h.querySelector('.sphubs-follow-old');
 if(!running){try{plan=followPlan(d,r,dt.value,tm.value,note.value,replace.checked,channel.value);why=plan.ok?'':plan.reason;}catch{why='Aguardando controles do CRM.';}if(cardBlocked(p,r.id))why=rescheduleHistoryPending(p,r.id)?RESCHEDULE_HISTORY_PENDING:'Pendência deste card · confira na aba Pendências.';}
 const old=plan?.oldTask;const oldText=old?(plan.x.state==='ok'?'Compromisso FUTURO a substituir: ':'Anterior a concluir: ')+old.title+' · '+old.due:'';if(previous.textContent!==oldText)previous.textContent=oldText;previous.hidden=!oldText;
 const buttonText=old?(plan.x.state==='ok'?'Registrar e substituir futuro':'Registrar e concluir anterior'):'Registrar acompanhamento';if(b.textContent!==buttonText)b.textContent=buttonText;
 b.onclick=async()=>{try{if(!plan?.ok||why||running)throw Error('Revise a prévia do acompanhamento.');await followRegister(r,p,dt.value,tm.value,note.value,replace.checked,plan,channel.value);}catch(e){recordQuickAttempt(p,r.id,'followup',e.message);followMessage(r,p,'Não iniciado: '+e.message,'error');}};
 const feedback=followFeedback?.id===r.id&&followFeedback.p===p?followFeedback:null;
 const text=followRunning?'Registrando e conferindo. Não troque de card.':feedback?.text||why||'Após realizar o contato, registre aqui. Retorno padrão: 5 dias corridos.';
 for(const e of [dt,tm,reset,note,model,channel,replace,...h.querySelectorAll('.sphubs-follow-preset,.sphubs-follow-import,.sphubs-follow-save-model,.sphubs-follow-delete-model')])if(e.disabled!==running)e.disabled=running;
 if(b.disabled!==(running||!!why))b.disabled=running||!!why;
 if(stop.hidden===followRunning)stop.hidden=!followRunning;
 if(info.textContent!==text)info.textContent=text;
 const kind=feedback?.kind||'';if(info.dataset.kind!==kind)info.dataset.kind=kind;completionSync(ctx,h);
}
function followMessage(r,p,text,kind=''){followFeedback={id:r.id,p,text,kind};quickSync();say(text);}
// O CRM permite contato sem novo próximo passo nos canais abaixo. Nunca use Nota aqui.
// A atividade já combinada continua aberta. A prova exige um NOVO ID de interação
// retornado pelo CRM, a interação no histórico e a MESMA atividade após releitura.
function verifyKeepForm(d,r,x,f){
 const state=window.crm360CenterState,cs=state?.scheduleState?.[x.channel];
 const flag=one('#crm360-occ-schedule-enabled',d);
 if(!f||!['call','whatsapp','proposal'].includes(x.channel)||activeQuickChannel(d)!==x.channel||
    !flag||flag.value!=='0'||cs?.editingExisting||cs?.scheduleActive||state.scheduleEditMode!==false||
    alertVisible(f.da)||alertVisible(f.ti)||f.ow.value!==ME_ID||userInteractionForms.has(f.f)||
    all('input[type=file]',f.f).some(e=>e.files?.length))throw Error('Programação do CRM não confirmada como desligada. Confira o próximo passo.');
 requireTask(d,r,x.approvedOld.key);
 if(!rescheduleHeaderMatches(d,x.approvedOld.key)||!future(x.date,x.time)||!sameApproval(x.approval,batchProof(d,r,x).proof))throw Error('O compromisso futuro mudou. Nada registrado.');
}
async function registerKeeping(r,x,outcome){
 if(!x.keep||!outcome?.keep||!x.approvedOld||x.approvedOld.due!==x.date+' '+x.time)throw Error('Confira a prévia do compromisso.');
 await scanGate();let d=checkedLive(r);mutationContext(d,r,x.stage);
 const c=x.channel;
 if(activeQuickChannel(d)!==c){
  const tab=channelTab(d,c);if(!tab)throw Error('Canal não disponível.');
  tab.click();await until(()=>activeQuickChannel(checkedLive(r))===c&&noDraft(d)&&!!fieldsFor(d,c),'canal estabilizar',200,Date.now()+10000);
 }
 d=checkedLive(r);mutationContext(d,r,x.stage);
 const f=fieldsFor(d,c);verifyKeepForm(d,r,x,f);
 const seen=new Set(all('li[data-interaction-id]',d).map(e=>e.dataset.interactionId));
 const prior=pendingTasks(d,r);
 if(prior.length!==1||!taskSame(prior[0],x.approvedOld))throw Error('Atividade alterada antes do contato.');
 const form=one('#crm360-occ-edit-form',d),signature=quickFormSignature(form);
 mark(x,'preparing');setField(f.bo,x.note);await scanGate();
 const current=fieldsFor(checkedLive(r),c);
 verifyKeepForm(d,r,x,current);
 if(current.f!==f.f||current.save!==f.save||!f.save.isConnected||current.bo.value!==x.note||!signature||
    one('#crm360-occ-edit-form',d)!==form||quickFormSignature(form)!==signature||resultStamp(pid,r.id)!==outcome.stamp)
  throw Error('O card ou a interação mudou. Confira o rascunho.');
 let xhr=null,invalid=false;
 function observe(_e,req,opts){
  try{
   const route=shadowRoute(opts.url);
   if(!route||!['save_interaction','complete_activity','postpone_activity','cancel_activity'].includes(route.name))return;
   const data=opts.data;
   if(xhr||route.name!=='save_interaction'||route.pathId!==r.id||String(opts.type).toUpperCase()!=='POST'||
      !(data instanceof FormData)||data.get('schedule_enabled')!=='0'||data.has('next_date')||data.has('next_time')||
      data.get('channel')!==c||norm(data.get('body'))!==norm(x.note))invalid=true;
   xhr=req;
  }catch{invalid=true;}
 }
 function confirmed(view){
  if(invalid||xhr?.readyState!==4||xhr.status!==200||xhr.responseJSON?.success!==true)return false;
  const res=xhr.responseJSON,interaction=res.interaction;
  const key=shadowId(res.interaction_id||interaction?.id);
  if(!key||seen.has(key)||shadowIdentity([res.interaction_id,interaction?.id],key)!=='match'||
     shadowIdentity([res.opportunity_id,interaction?.opportunity_id],r.id)==='conflict'||
     currentSlot(view)!==x.approvedOld.due||!rescheduleHeaderMatches(view,x.approvedOld.key)||stageOf(view)!==x.stage)return false;
  const row=one('li.crm360-occ-timeline-item.crm360-history-card[data-interaction-id="'+key+'"]',view);
  if(!row||!alertVisible(row)||row.dataset.opportunityId&&row.dataset.opportunityId!==r.id)return false;
  const lines=row.innerText.split(/\r?\n/).map(norm).filter(Boolean);
  const title={call:'ligacao registrada',proposal:'proposta registrada',whatsapp:'whatsapp registrado'}[c];
  if(!lines.length||!(fold(lines[0])===title||fold(lines[0]).startsWith(title+' '))||!noteInLines(lines,x.note))return false;
  const tasks=pendingTasks(view,r);
  return tasks.length===1&&taskSame(tasks[0],x.approvedOld)&&!!taskIdentity(view,r,x.approvedOld.key);
 }
 const jq=window.jQuery;
 jq(document).on('ajaxSend.sphubsKeep',observe);
 try{
  mark(x,'save_requested');assertScan();mutationContext(d,r,x.stage,{filled:true});
  verifyKeepForm(d,r,x,f);assertAgendaIntent(x);f.save.click();
  if(!xhr||invalid)throw Error('O CRM não confirmou o contato sem reagendamento. Não repita.');
  const proof=await waitWriteProof(r,confirmed,'conferência da interação e do compromisso preservado',400);
  mark(x,'save_observed');
  if(!proof.fresh){
   const refresh=await centerServerReload(r,Date.now()+40000);
   if(!refresh.ok)throw Error('Histórico não confirmado após o contato. Não repita.');
  }
  d=checkedLive(r);
  if(!confirmed(d))throw Error('Confira a interação e a atividade original no CRM. Não repita.');
  mark(x,'done');return resultTouch(pid,r.id,outcome);
 }finally{jq(document).off('ajaxSend.sphubsKeep',observe);}
}
async function followRegister(r,p,date,time,note,replace,displayed,c='note',confirmed=false,outcome=null){
 traffic.guard('proof');
 if(scanning||busy||quickRunning||followRunning||activePipeline()!==p)throw Error('Aguarde a operação atual.');
 assertCardFree(p,r.id);
 const keep=outcome?.keep===true;
 if(!(keep?future(date,time):followValid(date,time))||!followNoteValid(note))throw Error('Observação ou data/hora inválida.');
 await settleLiveState(r);const approved=followPlan(verifyDrawer(r),r,date,time,note,replace,c,keep);if(!sameFollowPlan(displayed,approved))throw Error(approved.reason||'Prévia mudou; confira antes de clicar novamente.');
 if(!confirmed&&approved.x.state==='ok'&&!confirm('Substituir compromisso FUTURO de #'+r.id+'?\nAnterior: '+approved.oldTask.title+' · '+approved.oldTask.due+'\nNovo: '+date+' '+time+'\nO anterior só será concluído após confirmação do novo registro.'))return 'cancelled';
 if(!confirmed&&approved.x.state!=='ok'&&!confirm('Registrar '+QUICK_CHANNELS[c].label+' no card #'+r.id+'?\n'+note+'\nPróximo compromisso em '+date+' '+time+(approved.oldTask?'\nConcluir o anterior #'+approved.oldTask.key+' de '+approved.oldTask.due:'')+' após conferir o registro.'))return;
 if(!navigator.locks?.request)throw Error('Bloqueio entre abas indisponível.');
 return executionLock(async lock=>{
  if(!lock)throw Error('Outra aba está executando.');
  if(scanning||busy||quickRunning||followRunning||activePipeline()!==p)throw Error('Estado mudou.');assertCardFree(p,r.id);
  if(outcome&&resultStamp(p,r.id)!==outcome.stamp)throw Error('O resultado deste card mudou. Revise a classificação antes de registrar.');
  let d=verifyDrawer(r);if(hasOtherModal())throw Error('Feche o modal do CRM.');
  await settleLiveState(r);d=verifyDrawer(r);const initial=followPlan(d,r,date,time,note,replace,c,keep);if(!sameFollowPlan(approved,initial))throw Error(initial.reason||'Compromisso mudou desde o clique.');const editForm=one('#crm360-occ-edit-form',d),editSignature=quickFormSignature(editForm);if(!editSignature)throw Error('Formulário de oportunidade não identificado.');
  if(pid!==p||!rows.some(x=>x.id===r.id))scan();if(pid!==p||!rows.some(x=>x.id===r.id))throw Error('Card não localizado no Kanban.');
  const prior=lastScan,started=Date.now(),controls=all('input,select,textarea',body),was=controls.map(e=>e.disabled);
  followRunning=true;followGlobalStop.hidden=false;followFeedback=null;scanning=true;stopScan=false;pauseScan=false;pausedAt=0;pausedTotal=0;scanStarted=started;popupAllowed=autoPopup.checked;popupLimit=+popupCap.value;popupClosed=0;lastScan={requested:1,read:0,manualPauses:0,manualResumes:0};scanContext='Acompanhamento rápido · #'+r.id;controls.forEach(e=>{e.disabled=true;});quickSync();
  let x=null;try{
   await scanGate();d=await until(()=>readyCard(r),'card estabilizar',500);await settleLiveState(r);d=verifyDrawer(r);const current=followPlan(d,r,date,time,note,replace,c,keep);if(!sameFollowPlan(approved,current))throw Error(current.reason||'Compromisso mudou desde o clique.');if(one('#crm360-occ-edit-form',d)!==editForm||quickFormSignature(editForm)!==editSignature)throw Error('Formulário mudou durante a conferência. Nada registrado.');
   x=current.x;
   x.localDay=followDate(0);x.localResult=outcome?.kind||null;x.localCad=outcome?.cad||null;
   archiveAgenda();journal={pipeline:p,mode:'quick_followup',started,items:[x],stop:'',limit:1};persistJournal();
   sanInvalidateAgenda(r);const localSaved=keep?await registerKeeping(r,x,outcome):await runOne(r,x,{alreadyOpen:true,keepOpen:true,outcome});
   if(x.status==='done'){
    if(!localSaved){followMessage(r,p,'CRM conferido. O resultado local não foi salvo. Não repita o atendimento.','error');return false;}
    lastScan.read=1;updateProgress();followMessage(r,p,(keep?'Contato registrado. Retorno mantido em ':'Acompanhamento confirmado: ')+date.split('-').reverse().join('/')+' às '+time+'.'+(x.oldKey?' Anterior concluído e conferido.':''),'ok');return true;}
   else followMessage(r,p,'Não registrado: '+(x.error||'estado alterado')+'.','error');
  }catch(e){
   if(x&&journal?.items?.includes(x)&&!stopScan&&recoverableProof(x)&&await confirmReturn(r,x).catch(()=>false)){
    mark(x,'done');const saved=resultTouch(p,r.id,outcome);lastScan.read=1;
    followMessage(r,p,saved?'Retorno confirmado pelo servidor e histórico.':'CRM confirmado. Falha ao salvar o resultado local. Não repita.',saved?'ok':'error');
    return saved;
   }
   if(x&&journal?.items?.includes(x)){if(x.status==='pending')mark(x,'skipped',e.message);else{if(x.keep&&x.status!=='done')mark(x,'uncertain',e.message);x.error=e.message;journal.stop=e.message;persistJournal();}}followMessage(r,p,(x&&recoverableProof(x)?'Gravação sem confirmação. ':'Interrompido: ')+e.message+' Confira o card e a Agenda; não repita sem conferir.','error');if(body.hidden)toggle.click();}
  finally{if(x&&journal?.items?.includes(x)){journal.lastRun={elapsedSeconds:Math.round((Date.now()-started)/1000),popupTemporaryCloses:popupClosed,verificationReopens:lastScan?.verificationReopens||0,gateCalls:lastScan?.gateCalls||0,gateWaitMs:lastScan?.gateWaitMs||0,openCalls:lastScan?.openCalls||0,openMs:lastScan?.openMs||0,closeCalls:lastScan?.closeCalls||0,closeMs:lastScan?.closeMs||0,manualPauses:lastScan?.manualPauses||0,manualResumes:lastScan?.manualResumes||0};try{persistJournal();}catch(e){fault('agenda','fila','gravar_pendencia','critica',e,{recoverable:true});}}lastScan=prior;scanning=false;followRunning=false;followGlobalStop.hidden=true;stopScan=false;pauseScan=false;pausedAt=0;popupAllowed=false;scanContext='';controls.forEach((e,i)=>{e.disabled=was[i];});if(activePipeline()===p){const message=msg.textContent;try{scan();say(message);}catch{}}quickSync();}
 });
}

