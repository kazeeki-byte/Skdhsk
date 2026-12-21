// Saneamento piloto: interface nativa, autorização explícita e verificação por reabertura.
const SAN_OWNERS={[ME_ID]:ME_NAME,'1':'Paulo Santos','24':'Thiago Lopes'};
const SAN_TAGS={'11':'Caio','2':'PAULO','4':'Thiago'};
const SAN_OWNER_TAG={[ME_ID]:'11','1':'2','24':'4'};
const SAN_STAGES={'1':'Novo Lead','5':'Negociação','15':'Janela 24h','2':'Quente','3':'AG. ASS./PAG'};
const SAN_LIMIT=10;
let sanStagePipeline='',sanRenewalStages={};
const SAN_KEY='sphubs-saneamento-journal-v050';
let sanPlan=null,sanLog=read(localStorage,SAN_KEY);if(!Array.isArray(sanLog.items))sanLog=null;
const HOLD_KEY='sphubs-card-holds-v063',AGENDA_HOLD_KEY='sphubs-agenda-holds-v063';
const sanHeld=i=>['writing','uncertain','partial'].includes(i?.status);
const agendaHeld=i=>!!i&&!['done','skipped'].includes(i.status);
function holdArchive(){const v=read(localStorage,HOLD_KEY);return Array.isArray(v.entries)?v.entries:[];}
function holdToken(source,p,i){return source+':'+p+':'+i.id;}
function archiveUnresolved(source,log){
 if(!log?.items?.length)return;
 const entries=holdArchive();let changed=false;
 for(const i of log.items){const uncertain=source==='san'?sanHeld(i):agendaHeld(i)&&i.status!=='pending';const pending=i.status==='pending';if(!uncertain&&!pending)continue;
  const token=holdToken(source,log.pipeline,i);if(entries.some(e=>e.token===token&&e.blocked))throw Error('Já existe pendência arquivada para #'+i.id+'. Confira antes de substituir o relatório.');
  entries.push({token,source,pipeline:log.pipeline,blocked:uncertain,item:recordOnly(i),at:new Date().toISOString()});changed=true;
 }
 if(changed)storeEntries(HOLD_KEY,entries);
}
function currentSanLog(){return read(localStorage,SAN_KEY);}
function agendaMirrors(){const v=read(localStorage,AGENDA_HOLD_KEY);return Array.isArray(v.entries)?v.entries:[];}
function syncAgendaHolds(log){if(!log?.items)return;if(!log.holdRun)log.holdRun=globalThis.crypto?.randomUUID?.()||String(log.started||Date.now())+'-'+Math.random().toString(36).slice(2);const old=agendaMirrors();const entries=old.filter(e=>e.run!==log.holdRun);for(const i of log.items)if(agendaHeld(i)&&i.status!=='pending')entries.push({run:log.holdRun,pipeline:log.pipeline,item:recordOnly(i),source:'agenda',blocked:true});storeEntries(AGENDA_HOLD_KEY,entries);}

function cardBlocked(p,k,{ignoreSan=false,ignoreAgenda=false}={}){
 if(storageFault||!DEFAULTS[p]||!id(k))return true;
 if(rescheduleHistoryPending(p,k))return true;
 if(holdArchive().some(e=>e.blocked&&e.pipeline===p&&e.item.id===k))return true;
 if(agendaMirrors().some(e=>e.pipeline===p&&e.item.id===k&&!(ignoreAgenda&&e.run===journal?.holdRun)))return true;
 const l=currentSanLog();if(!ignoreSan&&l.pipeline===p&&l.items?.some(i=>i.id===k&&sanHeld(i)))return true;
 if(!ignoreAgenda&&journal?.pipeline===p&&journal.items.some(i=>i.id===k&&agendaHeld(i)))return true;
 return false;
}
function assertCardFree(p,k,opts){if(rescheduleHistoryPending(p,k))throw Error(RESCHEDULE_HISTORY_PENDING);if(cardBlocked(p,k,opts))throw Error('Card #'+k+' tem pendência de execução. Confira na aba Pendências.');}
function replaceSanLog(log){checkStorage();archiveUnresolved('san',currentSanLog());sanLog=log;sanPersist();}
function archiveAgenda(){
 if(journal&&!journal.restored)rememberRun(journal,'agenda');
 if(!priorPending())return;
 const previous=journal.restored&&journal.holdRun?{...journal,items:journal.items.filter(i=>i.status==='pending')}:journal;
 archiveUnresolved('agenda',previous);
 if(!journal.restored&&journal.holdRun)storeEntries(AGENDA_HOLD_KEY,agendaMirrors().filter(e=>e.run!==journal.holdRun));
}

const sanView=views.san;
const sanHeader=el('div',undefined,sanView,'sanHero');el('h4','Saneamento da carteira',sanHeader);const sanCount=el('p','0 marcados no Kanban',sanHeader,'sanCount');el('p','Responsáveis · tags · etapas',sanHeader,'muted');
const sanNav=el('div',undefined,sanView,'row');btn(sanNav,'Voltar ao Kanban',()=>showTab('wallet'));btn(sanNav,'Limpar marcações',()=>{ensureBoardIdle();clearRound(activePipeline());boardSelection.clear();syncBoardMarks();sanInvalidate();});
const sanConfig=el('details',undefined,sanView,'section');sanConfig.open=true;el('summary','1 · Escolha as alterações',sanConfig);
const sanOwner=field(sanConfig,'Responsável da oportunidade','select',[['','Manter atual'],[ME_ID,'Caio'],['1','Paulo']]);
const sanTag=field(sanConfig,'Tag de responsável','select',[['','Manter tags'],['sync','Sincronizar com o responsável final'],['add','Adicionar tag correspondente (sem remover)']]);
const sanStage=field(sanConfig,'Etapa do funil','select',[['','Manter atual']]);
const sanStageRead=btn(sanConfig,'Ler etapas do RNV (sem gravar)',sanDiscoverStages);sanStageRead.hidden=true;
function sanStageMap(p=activePipeline()){return p==='1'?SAN_STAGES:p==='2'?sanRenewalStages:{};}
function sanStageOptions(){const p=activePipeline(),map=sanStageMap(p),opts=Object.entries(map);if(p==='1')opts.sort((a,b)=>['1','5','15','2','3'].indexOf(a[0])-['1','5','15','2','3'].indexOf(b[0]));const old=sanStage.value,changed=sanStagePipeline!==p;if(changed||JSON.stringify([...sanStage.options].slice(1).map(o=>[o.value,o.textContent]))!==JSON.stringify(opts)){sanStage.replaceChildren(new Option('Manter atual',''));for(const [k,n] of opts)sanStage.add(new Option(n,k));if(!changed&&map[old])sanStage.value=old;sanStagePipeline=p;}sanStageRead.hidden=p!=='2'||opts.length>0;sanStageRead.disabled=scanning||busy||!boardSelection.size;}
function sanReadStageCatalog(d){const ss=sanSelect(d,'select.crm360-occ-stage-select'),out={};const nodes=all('#crm360-stage-pipeline .crm360-stage-node[data-stage-id]',d);for(const o of ss.options){const k=id(o.value),n=norm(o.textContent);if(!k||!n||o.disabled)continue;const matches=nodes.filter(e=>id(e.getAttribute('data-stage-id'))===k&&fold(e.getAttribute('data-stage-name')||e.innerText)===fold(n));if(matches.length!==1||out[k])throw Error('Etapas do RNV não conferem entre lista e cabeçalho.');out[k]=n;}if(Object.keys(out).length<2||!out[ss.value])throw Error('Catálogo de etapas incompleto.');return out;}
async function sanDiscoverStages(){const keys=checkedBoardSelection();if(activePipeline()!=='2')throw Error('Abra o RNV.');const r=rows.find(x=>x.id===[...keys][0]);await sanSession([r],async()=>{const d=await openForExec(r);try{sanRenewalStages=sanReadStageCatalog(d);}finally{await closeForExec(r);}lastScan.read=1;updateProgress();});sanStageOptions();sanInvalidate();say('Etapas do RNV identificadas. Escolha o destino, se necessário.');}

const sanExtra=el('details',undefined,sanConfig);el('summary','Tags adicionais (opcional)',sanExtra);
const sanTagCatalog={'5':'Amanda','9':'Ana','11':'Caio','3':'Delmar','1':'Indicação','6':'Jessica','10':'Juliana','2':'PAULO','8':'Presão_2','7':'Pressão','4':'Thiago'};
const sanAdd=field(sanExtra,'Adicionar uma tag','select',[['','Nenhuma'],...Object.entries(sanTagCatalog)]);
const sanRemove=field(sanExtra,'Remover uma tag','select',[['','Nenhuma'],...Object.entries(sanTagCatalog)]);
el('p','Sincroniza Caio/PAULO/Thiago sem remover tags comerciais. Transferir para Paulo preserva tags por padrão. As atividades não são alteradas.',sanConfig,'muted');
const sanWarn=el('p','Até 10 cards por execução · Comercial e RNV. Tags agrupadas quando o card permite. Agenda antes oculta pode ficar a conferir, sem concluir tarefas.',sanConfig,'warn');
const sanPreview=btn(sanConfig,'Conferir marcados (sem gravar)',sanPrepare);sanPreview.classList.add('primary');
const sanReview=el('div',undefined,sanView,'section');el('h4','2 · Revise o antes e o depois',sanReview);const sanInfo=el('p','Nenhuma conferência realizada.',sanReview,'muted');const sanList=el('div',undefined,sanReview,'sanList');
const sanConsentLabel=el('label',undefined,sanReview);const sanConsent=el('input',undefined,sanConsentLabel);sanConsent.type='checkbox';sanConsentLabel.append(document.createTextNode(' Autorizo as alterações exibidas nos cards liberados.'));
const sanExec=btn(sanReview,'Executar saneamento aprovado',sanExecute);sanExec.classList.add('primary');sanConsent.onchange=()=>sanRefresh();
const sanReport=el('div',undefined,sanView,'section');el('h4','3 · Último resultado',sanReport);const sanResult=el('div',undefined,sanReport,'sanList');
function sanSelectRetry(includeReviewed=false){
 ensureBoardIdle();
 const log=read(localStorage,SAN_KEY);if(log.pipeline!==activePipeline()||!DEFAULTS[log.pipeline])throw Error('Abra o funil do relatório.');
 const ids=log.items?.filter(i=>(i.status==='pending'&&i.completed===0)||(includeReviewed&&i.status==='manual_review'&&i.completed<i.total)).map(i=>i.id)||[];
 if(!ids.length||new Set(ids).size!==ids.length||ids.length>50)throw Error('Nenhum lote não iniciado válido.');
 const live=liveMarkMap();if(ids.some(k=>!live.has(k)))throw Error('Carregue a carteira completa e remova filtros antes de selecionar.');
 scan();if(ids.some(k=>!rows.some(r=>r.id===k)))throw Error('Cards pendentes não localizados.');
 boardSelection.clear();for(const k of ids)boardSelection.add(k);boardPid=log.pipeline;boardMode=true;
 sanInvalidate();syncBoardMarks();showTab('san');say(ids.length+' cards selecionados para nova conferência. Configure e confira uma nova prévia. Nenhuma gravação.');
}
const sanPending=btn(sanReport,'Selecionar não iniciados do relatório',()=>sanSelectRetry(false));
const sanRetry=btn(sanReport,'Selecionar pendentes e revisados para nova conferência',()=>sanSelectRetry(true));
const sanAck=btn(sanReport,'Conferir cada card em Pendências',()=>showTab('holds'));
sanOwner.id='san-owner';sanTag.id='san-tag';sanStage.id='san-stage';const sanFields=[sanOwner,sanTag,sanStage,sanAdd,sanRemove];for(const f of sanFields)f.addEventListener('change',sanInvalidate);sanOwner.addEventListener('change',()=>{sanTag.value=sanOwner.value===ME_ID?'sync':'';sanInvalidate();});
function sanOptions(){return {owner:sanOwner.value,tag:sanTag.value,stage:sanStage.value,add:sanAdd.value,remove:sanRemove.value};}
function sanPersist(){
 if(!executionOwned)throw Error('Sem trava de execução.');
 persistChecked(localStorage,SAN_KEY,logOnly(sanLog));
 if(sanLog.finishedAt&&!sanLog.items.some(i=>i.reviewedAt))rememberRun(sanLog,'san');
}
function sanUncertain(){const x=currentSanLog();return Array.isArray(x.items)&&x.items.some(sanHeld);}
function sanInvalidate(){sanPlan=null;sanConfig.open=true;sanConsent.checked=false;sanRender();}
function sanCurrent(){const live=sanPlan?liveMarkMap():new Map();return !!sanPlan&&sanPlan.pipeline===activePipeline()&&boardPid===sanPlan.pipeline&&JSON.stringify(sanPlan.options)===JSON.stringify(sanOptions())&&sanPlan.ids.length===boardSelection.size&&sanPlan.ids.every(k=>boardSelection.has(k)&&live.has(k));}
function sanRefresh(){sanStageOptions();const n=boardPid===activePipeline()?boardSelection.size:0;sanCount.textContent=`${n} marcados no Kanban`;sanPreview.disabled=scanning||!n||!DEFAULTS[activePipeline()];const current=sanCurrent();if(!current)sanConsent.checked=false;const eligible=current?sanPlan.items.filter(x=>x.ok&&x.include).length:0;sanConsent.disabled=scanning||!eligible;sanExec.disabled=scanning||!eligible||eligible>SAN_LIMIT||!sanConsent.checked;sanExec.textContent=eligible?`Executar ${eligible} cards aprovados`:'Executar saneamento aprovado';if(eligible>SAN_LIMIT)sanExec.textContent='Reduza a aprovação para até '+SAN_LIMIT+' cards';sanInfo.textContent=!sanPlan?'Nenhuma conferência realizada.':!current?'Seleção ou configuração mudou. Faça nova conferência.':`${sanPlan.items.filter(x=>x.ok).length} liberados · ${sanPlan.items.filter(x=>!x.ok).length} sem alteração ou bloqueados · ${eligible} aprováveis (máx. ${SAN_LIMIT})`;sanAck.hidden=!sanUncertain();sanPending.hidden=!sanLog?.items?.some(i=>i.status==='pending'&&i.completed===0);sanPending.disabled=scanning||busy;sanRetry.hidden=!sanLog?.items?.some(i=>i.status==='manual_review'&&i.completed<i.total);sanRetry.disabled=scanning||busy;rbRefresh();}
function sanRender(){sanList.replaceChildren();for(const x of sanPlan?.items||[]){const card=el('div',undefined,sanList,'sanItem');const l=el('label',undefined,card);if(x.ok){const cb=el('input',undefined,l);cb.type='checkbox';cb.checked=x.include;cb.onchange=()=>{x.include=cb.checked;sanConsent.checked=false;sanRefresh();};}l.append(document.createTextNode(' '+x.name+' #'+x.id));if(!x.ok){el('p',x.reason,card,'warn');continue;}for(const step of x.steps){el('p',step.kind==='owner'?`Responsável: ${SAN_OWNERS[step.before.owner]||step.before.owner} → ${SAN_OWNERS[step.after.owner]}`:step.kind==='stage'?`Etapa: ${step.before.stageName} → ${step.after.stageName}`:`Tags: ${step.before.tags.map(k=>sanTagCatalog[k]||k).join(', ')||'nenhuma'} → ${step.after.tags.map(k=>sanTagCatalog[k]||k).join(', ')||'nenhuma'}`,card,'good');}el('p',x.before.slot?'Compromisso atual: '+x.before.slot:x.before.pendingEvidence?.length?'Cabeçalho sem horário · histórico pendente: '+x.before.pendingEvidence.map(a=>a.slot).join(', '):'Sem horário de compromisso identificado · conferir após transferência.',card,'muted');if(x.before.owner!==ME_ID&&x.before.state==='overdue'&&!x.before.slot&&x.steps.some(st=>st.kind==='owner'&&st.after.owner===ME_ID))el('p','Se o horário vencido antes oculto aparecer após assumir, a agenda poderá ficar a conferir sem bloquear as tags. Nenhuma atividade será concluída.',card,'warn');}sanRenderResults();sanRefresh();}
function sanReportName(i,p){return norm(i.name)|| (activePipeline()===p?norm(liveCard({id:i.id})?.textContent):'');}
function sanOpenReport(i,p){ensureBoardIdle();checkAlert();if(activePipeline()!==p)throw Error('Abra o funil do relatório ('+(p==='1'?'Comercial':'Renovações')+').');const a=liveCard({id:i.id});if(!a)throw Error('Card não carregado ou filtrado. Remova filtros e use Carregar carteira completa.');if(!a.isConnected||drawer()||liveCard({id:i.id})!==a)throw Error('Card mudou; tente novamente.');a.click();say('Aberto para conferência manual: '+(sanReportName(i,p)||'#'+i.id)+'. Nenhuma gravação.');}
function sanRenderResults(){sanResult.replaceChildren();const log=sanLog;if(!log?.items?.length)return;const counts=log.items.reduce((a,i)=>{a[i.status]=(a[i.status]||0)+1;return a;},{});el('p',`${log.items.length} cards · ${counts.done||0} concluídos · ${(counts.uncertain||0)+(counts.writing||0)+(counts.partial||0)} incertos · ${counts.pending||0} não iniciados · ${log.items.filter(i=>i.agendaReview).length} agendas a conferir`,sanResult,'muted');const labels={done:'Concluído',uncertain:'Conferência necessária',writing:'Gravação incerta',partial:'Parcial',pending:'Não iniciado',skipped:'Ignorado',manual_review:'Conferido manualmente',already_done:'Já estava no prazo (nada enviado)'};for(const i of log.items){const card=el('div',undefined,sanResult,'sanItem');el('strong',(sanReportName(i,log.pipeline)||'Nome não carregado')+' #'+i.id,card);el('p',`${labels[i.status]||i.status} · ${i.completed||0}/${i.total} operações`,card,i.status==='done'?'good':'muted');if(i.error)el('p',i.error,card,'warn');if(i.agendaReview)el('p','Agenda a conferir: '+i.agendaReview.reason+' Horário visível: '+i.agendaReview.after+'.',card,'warn');for(const st of i.steps||[]){if(st.writeConfirmed&&st.verifiedAfter&&!st.agendaOutcome)el('p','Gravação confirmada; agenda antes: '+(st.verifiedBefore?.slot||'não visível')+' → depois: '+(st.verifiedAfter.slot||'não visível')+'. Não repetir a alteração sem revisar.',card,'warn');}if(i.steps?.some(x=>x.visibilityChanged))el('p','Horário passou a ser exibido/ocultado; evidência pendente coincidente no histórico.',card,'muted');btn(card,'Abrir card #'+i.id,()=>sanOpenReport(i,log.pipeline));}}
function sanSelect(d,selector){const s=one(selector,d);if(!s||s.tagName!=='SELECT')throw Error('Controle não identificado de modo único: '+selector);return s;}
// 0.8.12.1: o CRM marca tags desativadas como "Nome (Tag inativa)" (ex.: Thiago). O ID continua o mesmo; aceitar só esse sufixo exato.
function sanTagLabel(text,label){const t=fold(text),l=fold(label);return t===l||t===l+' (tag inativa)';}
function sanOption(s,k,label){const opts=[...s.options].filter(o=>o.value===k&&!o.disabled);return opts.length===1&&(!label||sanTagLabel(opts[0].textContent,label));}
// A hidden header is not proof of no pending activity. Read only explicit pending history labels/dates.
// Read interaction evidence without depending on the title being the first rendered line.
function sanInteractionEvidence(text,key=''){
 const lines=String(text||'').split(/\r?\n/).map(norm).filter(Boolean);
 const titles=lines.slice(0,5).map(fold).join(' ');
 if(/atividade (concluida|cancelada|vencida|agendada)\s*:/.test(titles))return null;
 const types=[...new Set(titles.match(/\b(?:whatsapp registrado|proposta registrada|nota registrada|ligacao registrada|e-mail registrado|reuniao registrada|visita registrada)\b/g)||[])];
 if(types.length!==1)return null;
 // Status must be in the heading/status area, not a free-text note.
 const status=lines.slice(0,5).map(fold).some(t=>/^(?:atrasad[ao]|vencid[ao]|pendente|agendad[ao])(?:\s|$|—|:)/.test(t)||/\b(?:whatsapp registrado|proposta registrada|nota registrada|ligacao registrada|e-mail registrado|reuniao registrada|visita registrada)\s+(?:atrasad[ao]|vencid[ao]|pendente|agendad[ao])\b/.test(t));
 if(!status)return null;
 const matches=lines.reduce((a,t,i)=>/^proximo passo\s*:/i.test(fold(t))?[...a,i]:a,[]);
 if(matches.length!==1)return null;
 const i=matches[0],parts=[lines[i]];for(let j=i+1;j<Math.min(i+4,lines.length);j++){if(/^responsavel pelo proximo passo\s*:/.test(fold(lines[j])))break;parts.push(lines[j]);}
 const slot=parsedSlot(parts.join(' '));if(!slot)return null;
 return {kind:types[0],slot,key:id(key)||''};
}
function sanAgendaEvidence(d,r){
 const out=[];
 for(const li of all('li.crm360-occ-timeline-item.crm360-history-card',d).filter(visible)){
  const x=sanInteractionEvidence(li.innerText||'',li.getAttribute('data-interaction-id'));
  if(x)out.push(x);
 }
 return out.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
}
function sanAgendaSame(a,b){return !!a&&!!b&&a.slot===b.slot&&a.state===b.state&&JSON.stringify(a.pendingEvidence||[])===JSON.stringify(b.pendingEvidence||[]);}
function sanVisibilityChange(a,b,kind){
 if(kind!=='owner'||a.owner===b.owner||![a.owner,b.owner].includes(ME_ID)||a.state!==b.state||!['overdue','ok'].includes(a.state)||!!a.slot===!!b.slot)return false;
 const known=a.slot||b.slot,ea=a.pendingEvidence||[],eb=b.pendingEvidence||[];
 // All explicit pending interaction evidence must agree; the newly visible slot must have a unique source.
 return ea.length>0&&ea.filter(x=>x.slot===known).length===1&&eb.filter(x=>x.slot===known).length===1&&JSON.stringify(ea)===JSON.stringify(eb);
}
// a confirmed transfer is not an agenda write. An unknown previous slot is not proof of a changed date.
// Permit only the observed incoming-transfer case; report unresolved agenda separately, never conclude an activity here.
function sanVisibilityReview(a,b,kind,now=new Date()){
 if(kind!=='owner'||!a||!b||!['24','1'].includes(a.owner)||b.owner!==ME_ID||a.slot!==''||a.state!=='overdue'||b.state!=='overdue')return false;
 if(!Array.isArray(a.pendingEvidence)||!Array.isArray(b.pendingEvidence)||a.pendingEvidence.length||b.pendingEvidence.length)return false;
 if(!/^\d{4}-\d{2}-\d{2} (?:[01]\d|2[0-3]):[0-5]\d$/.test(b.slot||''))return false;
 const dt=new Date(b.slot.replace(' ','T')+':00');
 return Number.isFinite(+dt)&&dateKey(dt)===b.slot.slice(0,10)&&dt<now;
}
function sanAgendaOutcome(a,b,kind,now=new Date()){
 if(sanAgendaSame(a,b))return 'same';
 if(sanVisibilityChange(a,b,kind))return 'visibility_verified';
 if(sanVisibilityReview(a,b,kind,now))return 'review_required';
 return 'diverged';
}
function sanRecordVerified(item,record,before,after,kind){
 record.verifiedBefore=before;record.verifiedAfter=after;record.writeConfirmed=true;if(kind==='tag')record.tagChanges=[...new Set([...before.tags,...after.tags])].filter(k=>before.tags.includes(k)!==after.tags.includes(k)).length;
 record.agendaOutcome=sanAgendaOutcome(before,after,kind);
 record.visibilityChanged=record.agendaOutcome==='visibility_verified';
 if(record.agendaOutcome==='diverged'&&kind==='owner'&&quickRunning)item.agendaReview={reason:'A agenda visível mudou depois de trocar o responsável. O script não alterou nenhuma atividade.',before:before.slot,after:after.slot||'sem horário',state:after.state,ownerChange:true};
 if(record.agendaOutcome==='review_required')item.agendaReview={reason:'Horário anterior não identificado; compromisso vencido passou a aparecer após assumir. Data original não comprovada. Nenhuma atividade alterada pelo script.',before:before.slot,after:after.slot,state:after.state};
}
function sanSnapshot(r){const d=verifyDrawer(r);if(!isOpenOpportunity(d)||!noDraft(d)||hasOtherModal()||busyInside(d))throw Error('Card fechado, ocupado ou com rascunho.');const os=sanSelect(d,'#crm360-occ-edit-form select[name="owner_id"]'),ts=sanSelect(d,'#crm360-occ-tag-select'),ss=sanSelect(d,'select.crm360-occ-stage-select');const owner=os.value,stage=ss.value;const h=one('header.crm360-center-header',d);const line=String(headerText(h)).split(/\r?\n/).map(norm).filter(t=>/^Respons[aá]vel pela oportunidade\s*:/i.test(t));const name=line.length===1?norm(line[0].split(':').slice(1).join(':')):'';const stageName=stageOf(d);if(!SAN_OWNERS[owner]||fold(name)!==fold(SAN_OWNERS[owner])||!sanOption(os,owner,SAN_OWNERS[owner]))throw Error('Responsável não confirmado entre cabeçalho e formulário.');const stageExpected=activePipeline()==='1'?SAN_STAGES[stage]:norm(ss.selectedOptions[0]?.textContent);if(!id(stage)||!stageExpected||fold(stageName)!==fold(stageExpected)||!sanOption(ss,stage,stageExpected))throw Error('Etapa não confirmada entre cabeçalho e lista.');if(!ts.multiple)throw Error('Controle de tags não é multisseleção.');const tags=[...ts.selectedOptions].map(o=>o.value).sort();if(new Set(tags).size!==tags.length||tags.some(k=>!id(k)))throw Error('Tags atuais ambíguas.');return {owner,stage,stageName,tags,slot:currentSlot(d)||'',state:liveState(r),pendingEvidence:sanAgendaEvidence(d,r)};}
function sanEqual(a,b){return !!a&&!!b&&a.owner===b.owner&&a.stage===b.stage&&JSON.stringify(a.tags)===JSON.stringify(b.tags);}
function sanBuild(before,opt){const target=opt.owner||before.owner;const tags=new Set(before.tags);if(opt.tag){const t=SAN_OWNER_TAG[target];if(!t)throw Error('Tag do responsável final desconhecida.');if(opt.tag==='sync')for(const k of Object.keys(SAN_TAGS))if(k!==t)tags.delete(k);tags.add(t);}if(opt.add&&opt.remove===opt.add)throw Error('A mesma tag foi solicitada para inclusão e remoção.');if(opt.add)tags.add(opt.add);if(opt.remove){if(opt.tag&&opt.remove===SAN_OWNER_TAG[target])throw Error('Remoção conflita com sincronização.');tags.delete(opt.remove);}const targetTags=[...tags].sort();const steps=[];let cur={...before};function push(kind,patch){const after={...cur,...patch};steps.push({kind,before:cur,after});cur=after;}if(before.owner!==ME_ID&&target===ME_ID)push('owner',{owner:target});const tagDiff=JSON.stringify(cur.tags)!==JSON.stringify(targetTags);const stageDiff=!!opt.stage&&cur.stage!==opt.stage;if((tagDiff||stageDiff)&&cur.owner!==ME_ID)throw Error('Tags/etapa exigem card seu neste piloto. Não assumiremos temporariamente outro card.');if(tagDiff)push('tag',{tags:targetTags});if(stageDiff){const name=sanStageMap()[opt.stage];if(!name)throw Error('Etapa de destino não identificada no funil atual.');push('stage',{stage:opt.stage,stageName:name});}if(cur.owner!==target)push('owner',{owner:target});return steps;}
function sanGuard(){if(!DEFAULTS[pid]||activePipeline()!==pid)throw Error('Leia o funil atual antes do saneamento.');}
async function sanSession(items,fn){ensureBoardIdle();sanGuard();if(!navigator.locks?.request)throw Error('Bloqueio entre abas indisponível.');await executionLock(async lock=>{if(!lock)throw Error('Outra aba está executando.');ensureBoardIdle();sanGuard();const prior=lastScan;scanning=true;stopScan=false;pauseScan=false;pausedAt=0;pausedTotal=0;scanStarted=Date.now();popupAllowed=autoPopup.checked;popupLimit=+popupCap.value;popupClosed=0;lastScan={requested:items.length,read:0,manualPauses:0,manualResumes:0};const controls=all('input,select,textarea',body),was=controls.map(e=>e.disabled);controls.forEach(e=>{e.disabled=true;});syncBoardMarks();sanRefresh();try{await fn();}finally{lastScan=prior;scanning=false;stopScan=false;pauseScan=false;pausedAt=0;popupAllowed=false;scanContext='';controls.forEach((e,i)=>{e.disabled=was[i];});sanConsent.checked=false;sanRender();syncBoardMarks();}});}
async function sanPrepare(){const preparationStarted=Date.now();const keys=checkedBoardSelection();sanGuard();const opt=sanOptions();if(!Object.values(opt).some(Boolean))throw Error('Escolha ao menos uma alteração.');if(keys.size>50)throw Error('Limite de 50 cards para conferência.');sanInvalidate();const items=[],ids=[...keys];await sanSession(ids,async()=>{for(const k of ids){const r=rows.find(x=>x.id===k);scanContext=`Saneamento · conferência #${k}`;await scanGate();if(cardBlocked(pid,k)){items.push({id:k,name:r.name,ok:false,reason:"Pendência de execução deste card. Confira na aba Pendências."});lastScan.read=items.length;updateProgress();continue;}await openForExec(r);let result;try{const before=sanSnapshot(r);if(opt.stage&&activePipeline()==='2'){const catalog=sanReadStageCatalog(verifyDrawer(r));if(fold(catalog[opt.stage])!==fold(sanStageMap()[opt.stage])||!catalog[opt.stage])throw Error('Etapa de destino não confirmada neste card.');}const steps=sanBuild(before,opt);result={id:k,name:r.name,before,steps,ok:!!steps.length,include:!!steps.length,reason:steps.length?'':'Já está conforme a configuração.'};}catch(e){result={id:k,name:r.name,ok:false,reason:e.message};}await closeForExec(r);items.push(result);lastScan.read=items.length;updateProgress();}sanPlan={pipeline:pid,ids,options:opt,items,preflightMs:Date.now()-preparationStarted};say('Conferência concluída. Nenhuma alteração gravada. Revise e autorize até '+SAN_LIMIT+' cards.');});if(sanPlan?.items.some(x=>x.ok)){sanConfig.open=false;sanReview.scrollIntoView({block:'nearest'});}}
function sanWritable(e){return alertVisible(e)&&!e.disabled&&!e.readOnly&&e.getAttribute('aria-disabled')!=='true'&&!e.closest('[inert],[aria-hidden="true"]');}
function sanChange(s,k){s.value=k;if(s.value!==k)throw Error('Não foi possível selecionar a opção.');s.dispatchEvent(new Event('change',{bubbles:true}));}
function sanStageConfirmation(step){
 const dialogs=all('.modal.show,.modal.in,[role="dialog"][aria-modal="true"]').filter(e=>alertVisible(e)&&!e.closest('#crm360-overdue-commitment-dialog')&&e!==drawer()&&e.id!=='crm360-opp-center-overlay');
 const roots=dialogs.filter(e=>!dialogs.some(x=>x!==e&&x.contains(e)));if(roots.length!==1)return null;
 const m=roots[0],text=fold(m.innerText).replace(/[“”]/g,'"');const from=fold(step.before.stageName),to=fold(step.after.stageName);
 if(!from||!to||from===to||!text.includes('confirmar mudanca de etapa')||!text.includes(`voce esta prestes a mover esta oportunidade da etapa "${from}" para "${to}". deseja continuar?`))return null;
 const buttons=all('button',m).filter(sanWritable);const move=buttons.filter(e=>fold(e.innerText)==='mover'),cancel=buttons.filter(e=>fold(e.innerText)==='cancelar');return move.length===1&&cancel.length===1?{m,b:move[0]}:null;
}
async function sanConfirmStage(r,step){
 // Only this code path may accept the native modal. Never accept a pre-existing or unknown dialog.
 const started=Date.now();while(Date.now()-started<10000){assertScan();await scanGate();if(hasOtherModal()){const x=sanStageConfirmation(step);if(!x)throw Error('Confirmação de etapa não corresponde à prévia. Confira manualmente.');const d=verifyDrawer(r);if(ownerOf(d)!=='mine'||!isOpenOpportunity(d)||!noDraft(d)||fold(stageOf(d))!==fold(step.before.stageName)||sanStageConfirmation(step)?.b!==x.b||alertDialogs().length)throw Error('Card ou etapa mudou antes da confirmação.');assertIntent(r);rescheduleNative(d,r);assertScan();x.b.click();const clicked=Date.now();while(Date.now()-clicked<20000){assertScan();await scanGate();if(!hasOtherModal())return;await wait(150);}throw Error('Confirmação enviada, mas a janela continua aberta. Não repita.');}const d=drawer();if(!d)return;verifyDrawer(r);if(fold(stageOf(d))===fold(step.after.stageName))return;await wait(150);}throw Error('Confirmação de etapa não identificada. Confira sem repetir.');
}
// Resolve only the active native tag picker, not similarly named options elsewhere.
function sanTagMenu(toggle,s){
 const wrap=toggle.closest('.bootstrap-select');if(!wrap||!wrap.contains(s))return null;
 const ids=(toggle.getAttribute('aria-owns')||toggle.getAttribute('aria-controls')||'').trim().split(/\s+/).filter(Boolean);
 let list=null;
 if(ids.length===1){const matches=all('[role="listbox"]').filter(e=>e.id===ids[0]);if(matches.length===1)list=matches[0];else return null;}
 else if(!ids.length){const matches=all('[role="listbox"]',wrap).filter(alertVisible);if(matches.length===1)list=matches[0];}
 if(!list||!alertVisible(list)||list.getAttribute('aria-multiselectable')!=='true')return null;
 const menu=list.closest('.dropdown-menu');if(!menu||!wrap.contains(menu)||!alertVisible(menu))return null;
 return {list,menu};
}
function sanTagCandidates(list,label,selected){
 const opts=all('a[role="option"],button[role="option"],[role="option"]',list).filter(e=>{
  if(!sanWritable(e)||e.closest('[role="listbox"]')!==list)return false;
  const texts=all('.text',e);const name=texts.length===1?texts[0].textContent:e.textContent;
  return sanTagLabel(name,label)&&e.getAttribute('aria-selected')===String(selected);
 });
 return opts;
}
async function sanWrite(r,step,metrics={}){const begun=Date.now();metrics.verificationReopens=0;await scanGate();await settleLiveState(r);const d=verifyDrawer(r);const current=sanSnapshot(r);
 const ctx=mutationContext(d,r,stageOf(d),{allowOther:step.kind==='owner'});
 if(String(ctx.s.bootstrap.opportunity.owner_id||'')!==current.owner&&!(current.owner===''&&+ctx.s.bootstrap.opportunity.owner_id===0)||String(ctx.s.bootstrap.opportunity.stage_id)!==current.stage)throw Error('Dados da Central divergiram da prévia.');
 assertIntent(r);if(!sanEqual(current,step.before)||!sanAgendaSame(current,step.before))throw Error('Dados mudaram desde a conferência; não gravado.');if(step.kind==='owner'){if(!quickCleanOwnerForm(d)||quickEditedForms.has(one("#crm360-occ-edit-form",d)))throw Error('Formulário mudou antes de salvar.');const f=one('#crm360-occ-edit-form',d),s=sanSelect(d,'#crm360-occ-edit-form select[name="owner_id"]'),save=one('button[type="submit"]',f);if(!sanWritable(f)||!sanWritable(save)||fold(save.innerText)!=='salvar alteracoes'||s.disabled||!sanOption(s,step.after.owner,SAN_OWNERS[step.after.owner]))throw Error('Formulário de responsável indisponível.');const controls=all('input,select,textarea',f).filter(e=>e!==s);const vals=controls.map(e=>[e,e.value,e.checked]);sanChange(s,step.after.owner);if(!save.isConnected||!d.contains(save)||!sanWritable(save)||s.value!==step.after.owner||vals.some(([e,v,c])=>!e.isConnected||e.value!==v||e.checked!==c))throw Error('Outros campos mudaram no formulário; confira manualmente.');assertScan();assertIntent(r);rescheduleNative(d,r,true);if(hasOtherModal()||fold(stageOf(d))!==fold(step.before.stageName))throw Error("A etapa ou o formulário mudou.");save.click();}else if(step.kind==='stage'){if(current.owner!==ME_ID)throw Error('Etapa: card não pertence a você.');if(activePipeline()==='2'&&fold(sanReadStageCatalog(d)[step.after.stage])!==fold(step.after.stageName))throw Error('Etapa do RNV não confirmada.');const s=sanSelect(d,'select.crm360-occ-stage-select');if(!sanWritable(s)||!sanOption(s,step.after.stage,step.after.stageName)||hasOtherModal())throw Error('Etapa indisponível.');sanChange(s,step.after.stage);await sanConfirmStage(r,step);}else if(step.kind==='tag'){
 if(current.owner!==ME_ID)throw Error('Tag: card não pertence a você.');
 const changes=[...step.after.tags.filter(k=>!current.tags.includes(k)),...current.tags.filter(k=>!step.after.tags.includes(k))];
 if(!changes.length||changes.some(k=>!sanTagCatalog[k]))throw Error('Tags não confirmadas.');
 let expected=current;
 for(let j=0;j<changes.length;j++){
  await scanGate();const card=verifyDrawer(r),live=sanSnapshot(r);if(!sanEqual(live,expected)||!sanAgendaSame(live,expected))throw Error('Estado mudou durante agrupamento de tags. Confira sem repetir.');
  const k=changes[j],label=sanTagCatalog[k];const deadline=Date.now()+9000;let clicked=false,opened=null,searched=null,reason='menu não aberto';
  while(Date.now()<deadline){
   await scanGate();assertScan();const root=verifyDrawer(r),snapshot=sanSnapshot(r);
   if(!sanEqual(snapshot,expected)||!sanAgendaSame(snapshot,expected)||ownerOf(root)!=='mine'||hasOtherModal())throw Error('Estado mudou antes de selecionar a tag. Confira sem repetir.');
   const s=sanSelect(root,'#crm360-occ-tag-select');if(s.disabled||!s.multiple||!sanOption(s,k,label))throw Error('Tag não confirmada: '+k);
   const toggle=one('button[data-id="crm360-occ-tag-select"]',root);
   if(!sanWritable(toggle)){reason='botão de tags indisponível';await wait(180);continue;}
   if(toggle.getAttribute('aria-expanded')!=='true'){
    reason='menu não aberto';if(opened!==toggle){opened=toggle;toggle.scrollIntoView({block:'nearest',inline:'nearest'});toggle.click();}await wait(200);continue;
   }
   const context=sanTagMenu(toggle,s);
   if(!context){reason='lista ativa não identificada';await wait(180);continue;}
   const {list,menu}=context;const opts=sanTagCandidates(list,label,expected.tags.includes(k));
   if(opts.length!==1){
    reason=opts.length?'opções duplicadas':'opção não renderizada ou seleção divergente';
    const search=one('.bs-searchbox input',menu);
    if(search&&sanWritable(search)&&searched!==search){searched=search;search.value=label;search.dispatchEvent(new Event('input',{bubbles:true}));}
    await wait(180);continue;
   }
   if(!toggle.isConnected||!root.isConnected||alertDialogs().length){await wait(180);continue;}
   const candidate=opts[0];candidate.scrollIntoView({block:'nearest',inline:'nearest'});
   if(!sanEqual(sanSnapshot(r),expected)||!sanAgendaSame(sanSnapshot(r),expected)||hasOtherModal()||alertDialogs().length)throw Error('Estado mudou antes do clique de tag.');
   if(!candidate.isConnected||sanTagMenu(toggle,s)?.list!==list||sanTagCandidates(list,label,expected.tags.includes(k))[0]!==candidate||sanTagCandidates(list,label,expected.tags.includes(k)).length!==1){await wait(180);continue;}
   mutationContext(root,r,stageOf(root));assertIntent(r);
   const tags=expected.tags.includes(k)?expected.tags.filter(t=>t!==k):[...expected.tags,k].sort();
   const evidence=await sanTagSettle(r,candidate,{...expected,tags});
   metrics.tagSettle=(metrics.tagSettle||[]).concat(evidence);clicked=true;break;
  }
  if(!clicked)throw Error('Tag '+label+' não identificada: '+reason+'. Nenhum clique adicional solicitado para essa opção.');
  expected={...expected,tags:expected.tags.includes(k)?expected.tags.filter(t=>t!==k):[...expected.tags,k].sort()};
  {
   // Preserve the native save path; wait for UI settling, never dispatch simultaneous writes.
   await scanGate();if(hasOtherModal())throw Error('Janela adicional após tag. Não repita a gravação.');
   if(!drawer()){if(!liveCard(r))throw Error('Card não visível após tag.');metrics.verificationReopens++;await openForExec(r);}
   await until(()=>centerWriting(r)?null:readyCard(r),'card estabilizar após tag',700,Date.now()+15000);const intermediate=sanSnapshot(r);
   if(!sanEqual(intermediate,expected)||!sanAgendaSame(intermediate,expected))throw Error('Alteração intermediária da tag não confirmada. Confira antes de repetir.');
  }
 }
}else throw Error('Operação desconhecida.');
 // No atalho, conferir a gravação na própria Central.
 metrics.interactionMs=Date.now()-begun;const verificationStarted=Date.now();
 // A native close can already have completed while handling an alert. Keep the settle window otherwise.
 let after;
 if(quickRunning&&['owner','tag'].includes(step.kind)){
  after=await confirmClaim(r,step,metrics);
 }else{
 const settleStarted=Date.now();await scanGate();if(drawer()||hasOtherModal()||alertDialogs().length)await wait(Math.max(0,1800-(Date.now()-settleStarted)));else{await wait(350);if(drawer()||hasOtherModal()||alertDialogs().length)await wait(Math.max(0,1800-(Date.now()-settleStarted)));}
 metrics.settleMs=Date.now()-settleStarted;await scanGate();if(hasOtherModal())throw Error('CRM exibiu uma janela adicional. Confira sem repetir a gravação.');if(drawer()){verifyDrawer(r);if(busyInside(drawer()))await until(()=>{const x=verifyDrawer(r);return !busyInside(x)&&true;},'CRM finalizar a alteração',500);const tagToggle=one('button[data-id="crm360-occ-tag-select"]',drawer());if(tagToggle?.getAttribute('aria-expanded')==='true'&&sanWritable(tagToggle))tagToggle.click();await closeForExec(r,true);}if(!liveCard(r))throw Error('Card não está mais visível após a alteração. Revele-o no Kanban e confira manualmente.');metrics.verificationReopens++;await openForExec(r);after=sanSnapshot(r);
 const opp=rescheduleNative(verifyDrawer(r),r,true).s.bootstrap.opportunity;
 if(String(opp.owner_id)!==after.owner||String(opp.stage_id)!==after.stage)throw Error('Identidade após a alteração não confirmada.'); }
 metrics.verificationMs=Date.now()-verificationStarted;if(!sanEqual(after,step.after))throw Error('Resultado não confirmado após reabrir. Não repita automaticamente.');
 // 0.8.5.2: ao trocar o responsável, o CRM redesenha o card do Kanban e a Central. O sinal da agenda fica alguns instantes sem leitura. Reler antes de concluir.
 if(quickRunning&&['owner','tag'].includes(step.kind)&&sanAgendaOutcome(current,after,step.kind)==='diverged'){
  for(const ms of [300,600,900,1200]){
   await wait(ms);assertScan();
   if(hasOtherModal()||!drawer()||centerWriting(r))continue;
   await settleLiveState(r,current.state);
   let again;try{again=sanSnapshot(r);}catch{continue;}
   if(!sanEqual(again,step.after))continue;
   after=again;if(sanAgendaOutcome(current,after,step.kind)!=='diverged')break;
  }
 }
 // Trocar o responsável não grava agenda. No atalho Assumir, a tag segue e o card fica marcado para conferir a agenda.
 if(sanAgendaOutcome(current,after,step.kind)==='diverged'&&!(quickRunning&&step.kind==='owner')){const e=Error('Alteração confirmada, mas a agenda divergiu ou não pôde ser comprovada. Confira o histórico antes de continuar.');e.verifiedBefore=current;e.verifiedAfter=after;throw e;}return after;}
function sanInvalidateAgenda(r){const key=reviewKey(r);observations.delete(key);delete reviews[key];selection.delete(r.id);invalidatePlan();persistObservations();persist();}
function sanItemError(item,e){if(!item)return;if(['writing','partial'].includes(item.status))item.status='uncertain';else if(item.status==='pending')item.status='skipped';item.error=e.message;if(e.verifiedAfter&&item.steps[item.completed]){item.steps[item.completed].verifiedBefore=e.verifiedBefore;item.steps[item.completed].verifiedAfter=e.verifiedAfter;item.steps[item.completed].writeConfirmed=true;}}
// A seleção nativa aguarda 350 ms. Observe a resposta do próprio CRM, inclusive na última tag.
// Apenas conjuntos explicitamente vinculados. Nunca interpretar o catálogo como seleção.
function savedTagsMatch(b,expected){
 // A Central atual devolve as tags do card em bootstrap.tags, como objetos {id,name}. Versões antigas usam listas de IDs.
 const own=Array.isArray(b.tags)?b.tags.map(t=>t&&typeof t==='object'?t.id:t):null;
 const sets=[b.selected_tag_ids,b.opportunity.tag_ids,own].filter(v=>v!=null);
 if(!sets.length)return null;
 return sets.every(raw=>{
  const v=typeof raw==='string'?(raw.trim()?raw.split(','):[]):raw;
  return Array.isArray(v)&&v.every(k=>['string','number'].includes(typeof k)&&id(k)&&id(k)!=='0')&&
   JSON.stringify(v.map(k=>id(k)).sort())===JSON.stringify([...expected].sort());
 });
}
function savedClaimMatches(b,want,nativeTag){
 const o=b.opportunity;
 if(id(o.owner_id)!==want.owner||id(o.stage_id)!==want.stage||o.won_at||o.lost_at)return false;
 const tags=savedTagsMatch(b,want.tags);
 return tags===true||(tags===null&&nativeTag);
}
function savedReturnMatches(b,r,x,key){
 const a=b.next_activity,o=b.opportunity;
 if(!key||!a||a.completed_at||o.won_at||o.lost_at||id(o.owner_id)!==ME_ID||id(o.stage_id)!==x.stageId)return false;
 const owners=[a.owner_id,a.assigned_to,a.staff_id].filter(v=>v!=null);
 return owners.length>0&&owners.every(v=>id(v)===ME_ID)&&id(a.id??a.activity_id)===key&&
  [a.id,a.activity_id].every(v=>v==null||id(v)===key)&&(a.opportunity_id==null||id(a.opportunity_id)===r.id)&&
  [x.date+' '+x.time,x.date+' '+x.time+':00'].includes(norm(a.due_at).replace('T',' '));
}
async function confirmReturn(r,x){
 if(!recoverableProof(x)||!Array.isArray(x.preexistingKeys)||!x.stageId||x.serverConflict)return false;
 for(const ms of [150,600,1200]){
  await wait(ms);assertScan();
  if(hasOtherModal()||rescheduleUnsavedPresent()||!drawer())return false;
  if(centerWriting(r))continue;
  const a=reconciliationProof(checkedLive(r),r,x);
  if(!a)continue;
  const b=await rbLoadJSON(r,pid,true);
  assertScan();
  if(!savedReturnMatches(b,r,x,a.key)){
   if(b.next_activity||id(b.opportunity.owner_id)!==ME_ID||id(b.opportunity.stage_id)!==x.stageId)x.serverConflict=true;
   continue;
  }
  if(centerWriting(r))continue;
  if(hasOtherModal()||rescheduleUnsavedPresent()||reconciliationProof(checkedLive(r),r,x)?.key!==a.key)return false;
  delete x.serverConflict;x.newKey=a.key;x.serverConfirmed=true;return true;
 }
 return false;
}
function centerWriting(r){
 const s=window.crm360CenterState;
 return !!(s&&String(s.oppId)===r.id&&(s.processing||s.saving)&&!s.sessionExpired&&!s.unsavedModalOpen&&!s.centerConfirmOpen&&!s.pendingUnsavedAction);
}
// O cabeçalho e a cópia interna da Central podem mudar em momentos diferentes.
// Uma nova leitura da Central só é permitida após confirmar o dono pelo GET.
async function confirmOwner(r,step,metrics){
 const want=step.after,end=Date.now()+18000;
 let confirmed=false,refreshed=false;
 for(const ms of [180,400,750,1200,1800,2200,2500]){
  await wait(ms);assertScan();assertIntent(r);
  if(Date.now()>=end||hasOtherModal()||rescheduleUnsavedPresent()||!drawer())break;
  if(centerWriting(r)||busyInside(verifyDrawer(r)))continue;
  const b=await rbLoadJSON(r,pid,true),o=b.opportunity;
  assertScan();assertIntent(r);
  if(id(o.stage_id)!==want.stage||o.won_at||o.lost_at||o.status&& !['open','aberto'].includes(fold(o.status)))
   throw Error('Etapa ou situação mudou. Confira o card antes de ajustar a tag.');
  if(id(o.owner_id)!==want.owner){
   if(confirmed||id(o.owner_id)!==step.before.owner)throw Error('Responsável divergente no servidor. Tag preservada.');
   continue;
  }
  confirmed=true;
  if(savedTagsMatch(b,want.tags)===false)throw Error('Responsável confirmado. Tags diferentes da prévia. Confira antes de continuar.');
  if(centerWriting(r))continue;
  const d=verifyDrawer(r);
  if(hasOtherModal()||rescheduleUnsavedPresent()||!noDraft(d)||quickEditedForms.has(one('#crm360-occ-edit-form',d)))break;
  if(busyInside(d))continue;
  const n=rescheduleNative(d,r,true),local=n.s.bootstrap.opportunity;
  if(id(local.stage_id)!==want.stage)break;
  if(id(local.owner_id)===want.owner&&ownerOf(d)==='mine'&&rescheduleFormClean(n,d)){
   const after=sanSnapshot(r);
   if(sanEqual(after,want)){metrics.serverConfirmed=true;return after;}
  }
  if(refreshed||!rescheduleFormClean(n,d))continue;
  say('Responsável salvo. Atualizando os dados do card antes de conferir a tag.');
  const result=await centerServerReload(r,end,step);
  if(!result.ok||result.userInteractionBlocked)break;
  refreshed=true;
 }
 throw Error(confirmed?'Responsável salvo. Central ainda divergente ou com edição pendente. Confira a tag.':'Responsável ainda sem confirmação no servidor. Não repita antes de conferir.');
}
async function confirmClaim(r,step,metrics){
 if(step.kind==='owner')return confirmOwner(r,step,metrics);
 const native=metrics.tagSettle?.every(e=>e.mode==='native_response');
 for(const ms of [200,600,1200]){
  await wait(ms);assertScan();
  if(hasOtherModal()||rescheduleUnsavedPresent()||!drawer())break;
  if(centerWriting(r)||busyInside(verifyDrawer(r)))continue;
  const b=await rbLoadJSON(r,pid,true);
  assertScan();
  if(!savedClaimMatches(b,step.after,native)||centerWriting(r))continue;
  const d=verifyDrawer(r);
  if(hasOtherModal()||!noDraft(d)||busyInside(d))continue;
  const opp=rescheduleNative(d,r,true).s.bootstrap.opportunity;
  if(id(opp.owner_id)!==step.after.owner||id(opp.stage_id)!==step.after.stage)continue;
  const after=sanSnapshot(r);
  if(sanEqual(after,step.after)){
   const toggle=one('button[data-id="crm360-occ-tag-select"]',d);
   if(step.kind==='tag'&&toggle?.getAttribute('aria-expanded')==='true'&&sanWritable(toggle))toggle.click();
   metrics.serverConfirmed=true;return after;
  }
 }
 throw Error((step.kind==='owner'?'Responsável':'Tag')+' sem confirmação. Card preservado. Não repita antes de conferir.');
}
async function sanTagSettle(r,candidate,want){
 const jq=window.jQuery,start=Date.now(),ns='.sphubsTagProof';
 let xhr=null,count=0,reads=0;
 const guard=rescheduleInteractionGuard();
 try{
  jq(document).on('ajaxSend'+ns,(_event,x,opts)=>{
   const u=new URL(opts.url,location.href);
   if(u.origin===location.origin&&u.pathname.endsWith('/opportunity_center/sync_tags/'+r.id)&&String(opts.type).toUpperCase()==='POST'){count++;xhr=x;}
  });
  candidate.click();
  while(Date.now()-start<15000){
   assertScan();
   if(count>1)throw Error('Mais de uma solicitação de tag. Confira sem repetir.');
   if(guard.interrupted)throw Error('Interação durante a gravação de tag. Confira o card.');
   if(xhr?.status===403)throw Error('HTTP 403. O CRM recusou a alteração da tag.');
   if(xhr?.readyState===4&&xhr.responseJSON?.success===false)throw Error('O CRM recusou a alteração da tag.');
   if(xhr?.readyState===4&&xhr.status===200&&xhr.responseJSON?.success){
    await wait(300);
    if(count!==1||guard.interrupted)throw Error('Interação durante a gravação de tag. Confira o card.');
    return {mode:'native_response',ms:Date.now()-start};
   }
   if(quickRunning&&reads<2&&Date.now()-start>1800+reads*3000&&(!xhr||xhr.readyState===4)){
    reads++;
    const b=await rbLoadJSON(r,pid,true);
    assertScan();
    if((!xhr||xhr.readyState===4&&xhr.responseJSON?.success!==false)&&!guard.interrupted&&count<=1&&savedClaimMatches(b,want,false))
     return {mode:'server_read',ms:Date.now()-start};
    if(reads===2)break;
   }
   await wait(60);
  }
  throw Error('Resposta de tag não confirmada. Confira antes de prosseguir.');
 }finally{jq(document).off(ns);guard.stop();}
}



















async function sanExecute(){
 if(!sanCurrent()||!sanConsent.checked)throw Error('Revise e autorize a prévia atual.');const batch=sanPlan.items.filter(x=>x.ok&&x.include);if(!batch.length||batch.length>SAN_LIMIT)throw Error('Deixe de 1 a '+SAN_LIMIT+' cards aprovados.');const planRef=sanPlan;
 await sanSession(batch,async()=>{if(sanPlan!==planRef||!sanCurrent())throw Error('Prévia mudou.');replaceSanLog({pipeline:pid,startedAt:new Date().toISOString(),preflightMs:planRef.preflightMs,items:batch.map(x=>({id:x.id,name:x.name,status:'pending',total:x.steps.length,completed:0,steps:x.steps.map(s=>({kind:s.kind,before:s.before,after:s.after}))}))});
 let item=null;try{for(const x of batch){item=sanLog.items.find(i=>i.id===x.id);const r=rows.find(r=>r.id===x.id);const cardStart=Date.now();scanContext=`Saneamento · #${x.id}`;
  try{await scanGate();if(cardBlocked(pid,x.id,{ignoreSan:true})){item.status='skipped';item.error='Pendência individual; não gravado.';continue;}const openStart=Date.now();await openForExec(r);item.openMs=Date.now()-openStart;await settleLiveState(r);const live=sanSnapshot(r);if(!sanEqual(live,x.before)||!sanAgendaSame(live,x.before)){item.status='skipped';item.error='Dados mudaram após a prévia.';sanPersist();await closeForExec(r);continue;}
   let observed=live;for(const step of x.steps){const actual={...step,before:{...step.before,slot:observed.slot,state:observed.state,pendingEvidence:observed.pendingEvidence}};item.status='writing';sanPersist();sanInvalidateAgenda(r);const st=Date.now(),record=item.steps[item.completed];let next;try{next=await sanWrite(r,actual,record);}catch(e){record.issue=issueCode(e.message);throw e;}finally{record.elapsedMs=Date.now()-st;}sanRecordVerified(item,record,actual.before,next,step.kind);observed=next;item.completed++;item.status=item.completed===item.total?'done':'partial';sanPersist();}await closeForExec(r);
  }catch(e){sanItemError(item,e);sanPersist();throw e;}
  finally{item.elapsedMs=Date.now()-cardStart;sanPersist();lastScan.read=sanLog.items.filter(i=>i.status!=='pending').length;updateProgress();}
 }const reviewCount=sanLog.items.filter(i=>i.agendaReview).length,holds=sanLog.items.filter(i=>sanHeld(i)).length;say('Saneamento finalizado. '+(holds?holds+' card(s) isolado(s) na aba Pendências. ':'')+(reviewCount?reviewCount+' agenda(s) a conferir. ':'')+'Nenhuma atividade concluída. Confira o relatório.');}
 catch(e){sanItemError(item,e);sanPersist();say('Saneamento interrompido: '+e.message+' · confira o CRM antes de continuar.');}
 finally{sanLog.finishedAt=new Date().toISOString();sanLog.popupTemporaryCloses=popupClosed;sanPersist();sanPlan=null;}});if(!drawer()&&activePipeline()===pid){const m=msg.textContent;scan();say(m);}}
// Select a loaded column without moving any cards; no silent truncation.
const sanColBox=el('div',undefined,boardBox,'section');el('h4','Seleção por coluna',sanColBox);const sanCol=field(sanColBox,'Etapa carregada','select',[['','Escolha uma etapa']]);btn(sanColBox,'Marcar coluna',()=>{ensureBoardIdle();if(!boardMode||activePipeline()!==boardPid)throw Error('Ative a seleção no Kanban.');const key=sanCol.value;if(!key)throw Error('Escolha a coluna.');const ids=[...liveMarkMap()].filter(([k,c])=>c.closest('[id^="crm360-stage-"]')?.id==='crm360-stage-'+key).map(([k])=>k);if(!ids.length)throw Error('Coluna sem cards carregados.');const next=new Set([...boardSelection,...ids]);if(next.size>50)throw Error('A coluna excede o limite de 50 marcações. Marque um lote menor manualmente.');for(const k of ids)boardSelection.add(k);syncBoardMarks();});btn(sanColBox,'Desmarcar coluna',()=>{ensureBoardIdle();const key=sanCol.value;if(!key)throw Error('Escolha a coluna.');for(const [k,c] of liveMarkMap())if(c.closest('[id^="crm360-stage-"]')?.id==='crm360-stage-'+key)boardSelection.delete(k);syncBoardMarks();});
function sanColumns(getLive=liveMarkMap){const p=activePipeline();const ids=[...new Set([...getLive().values()].map(c=>c.closest('[id^="crm360-stage-"]')?.id?.match(/^crm360-stage-(\d+)$/)?.[1]).filter(Boolean))];const opts=ids.map(k=>[k,sanStageMap(p)[k]||'Etapa '+k]);const old=sanCol.value;if(JSON.stringify([...sanCol.options].slice(1).map(o=>[o.value,o.textContent]))!==JSON.stringify(opts)){sanCol.replaceChildren(new Option('Escolha uma etapa',''));for(const [k,t] of opts)sanCol.add(new Option(t,k));if(ids.includes(old))sanCol.value=old;}sanColBox.hidden=!boardMode;}
btn(boardBox,'Enviar para saneamento',()=>{checkedBoardSelection();showTab('san');sanRefresh();}).classList.add('primary');
el('style',`.nav{grid-template-columns:repeat(5,minmax(0,1fr))}.nav button{font-size:12px;white-space:nowrap}.section>summary{cursor:pointer;font-weight:700;color:#e5edf7;padding:3px 0}.sanHero{background:#203a54;border:1px solid #466b91;border-radius:9px;padding:12px;display:grid;gap:4px}.sanCount{font-size:22px;font-weight:700;color:#e1efff}.sanList{display:grid;gap:6px;max-height:310px;overflow:auto}.sanItem{display:grid;gap:5px;background:#192b40;padding:9px;border:1px solid #405b77;border-radius:7px}.sanItem label{font-weight:600;color:#e5edf7}.sanItem p{font-size:12px}.sanItem input{margin-right:5px}.tabView button:focus-visible{outline:2px solid #acd3ff;outline-offset:2px}`,sh);
sanRender();
const holdView=views.holds;el('h4','Pendências de execução por oportunidade',holdView);el('p','Outros cards continuam liberados. Confira a gravação no CRM antes de liberar o card. Itens não iniciados arquivados são apenas referência para nova seleção.',holdView,'muted');
const holdList=el('div',undefined,holdView,'sanList');btn(holdView,'Atualizar pendências',renderHolds);
function holdEntries(){const result=holdArchive().filter(e=>e.blocked||e.item.status==='pending'&&!e.reviewedAt).map((e)=>({...e,where:'archive'}));for(const e of agendaMirrors())if(e.run!==journal?.holdRun)result.push({...e,where:'mirror',token:holdToken('agenda',e.pipeline,e.item)});const log=currentSanLog();for(const [source,l] of [['san',log],['agenda',journal]])if(l?.items)for(const i of l.items){if(source==='san'?!sanHeld(i):!agendaHeld(i))continue;result.push({source,pipeline:l.pipeline,item:i,blocked:true,generation:l.startedAt||l.started,where:'current',token:holdToken(source,l.pipeline,i)});}return result;}
function clearCardWarnings(p,k){
 const same=m=>m?.p===p&&m.id===k;
 if(same(quickFeedback))quickFeedback=null;
 if(same(followFeedback))followFeedback=null;
 if(same(resultMsg))resultMsg=null;
 if(same(rescheduleFeedback))rescheduleFeedback=null;
}
// Recuperação local da mesma sessão, sem reabrir, reagendar ou repetir o clique.
async function reviewReturn(p,x){
 return executionLock(async()=>{
  const r={id:x.id},stamp=resultStamp(p,x.id);
  function inspect(){
   if(scanning||busy||document.hidden||pid!==p||activePipeline()!==p||journal?.pipeline!==p||
      journal.restored||journal.mode!=='quick_followup'||!journal.items.includes(x)||!recoverableProof(x)||
      x.localDay!==followDate(0)||resultStamp(p,x.id)!==stamp||hasOtherModal()||rescheduleUnsavedPresent())
    throw Error('Contexto alterado. Confira o card e a agenda.');
   assertAgendaIntent(x);checkAlert();
   const d=verifyDrawer(r);rescheduleNative(d,r);
   const a=reconciliationProof(d,r,x);
   if(!a)throw Error('Abra o mesmo card e confira o histórico. Nenhum registro repetido.');
   return a.key;
  }
  const key=inspect(),b=await rbLoadJSON(r,p,true);
  if(inspect()!==key||!savedReturnMatches(b,r,x,key))throw Error('Retorno ainda não confirmado. Pendência mantida.');
  x.newKey=key;x.serverConfirmed=true;delete x.serverConflict;journal.stop='';
  mark(x,'done');clearCardWarnings(p,x.id);
  const saved=resultTouch(p,x.id,x.localResult?{kind:x.localResult,date:x.date,time:x.time,cad:x.localCad||null}:null);
  renderHolds();quickSync();
  if(saved)say('Atendimento confirmado no histórico e no servidor. Nenhuma nova gravação no CRM.');
 });
}
function renderHolds(){holdList.replaceChildren();const entries=holdEntries();el('p',entries.length?entries.filter(e=>e.blocked).length+' bloqueio(s) individual(is) · '+entries.length+' registro(s)':'Nenhuma pendência de execução.',holdList,'muted');for(const e of entries){const i=e.item,p=e.pipeline,c=el('div',undefined,holdList,'sanItem');el('strong',(i.name||'#'+i.id)+' · #'+i.id,c);el('p',(p==='1'?'Comercial':'Renovações')+' · '+(e.source==='san'?'Saneamento / atalhos':'Agenda')+' · '+(e.blocked&&e.item.status!=='pending'?'Conferência necessária':'Não iniciado (referência)'),c,e.blocked?'warn':'muted');if(i.error)el('p',i.error,c,'muted');btn(c,'Abrir card #'+i.id,()=>sanOpenReport(i,p));
 if(e.where==='current'&&e.source==='agenda'&&journal?.mode==='quick_followup'&&!journal.restored&&i.localDay===followDate(0)&&recoverableProof(i))
  btn(c,'Conferir retorno no servidor',()=>reviewReturn(p,i));
 btn(c,e.item.status==='pending'?'Retirar da fila local':e.blocked?'Conferi este card · liberar':'Arquivar referência',()=>reviewHold(e));}}
async function reviewHold(e){if(scanning||busy||!navigator.locks?.request)throw Error('Aguarde a operação atual.');await executionLock(async lock=>{if(!lock||scanning||busy)throw Error('Outra operação está em andamento.');if(e.blocked&&!(e.source==='agenda'&&e.item.status==='pending')){if(activePipeline()!==e.pipeline)throw Error('Abra o funil do card.');checkAlert();const d=verifyDrawer({id:e.item.id});if(!readyCard({id:e.item.id})||!noDraft(d)||hasOtherModal()||busyInside(d))throw Error('Abra o card correto e confira os dados.');if(!confirm('Conferiu no CRM o resultado da operação de #'+e.item.id+'? Liberar este card não grava nem repete nenhuma alteração.'))return;}if(e.source==='agenda'&&e.item.status==='pending'&&!confirm('Retirar este card da fila local sem gravar? Ele exigirá nova prévia.'))return;
 if(e.blocked&&e.item.status!=='pending'){const d=verifyDrawer({id:e.item.id});if(activePipeline()!==e.pipeline||hasOtherModal()||!noDraft(d)||busyInside(d))throw Error('Card mudou. Confira de novo.');}
 if(e.where==='archive'){const entries=holdArchive();const v=entries.find(x=>x.token===e.token&&x.at===e.at);if(!v||v.blocked!==e.blocked)throw Error('Pendência mudou; atualize a lista.');v.blocked=false;v.reviewedAt=new Date().toISOString();storeEntries(HOLD_KEY,entries);}else if(e.where==='mirror'){const entries=agendaMirrors();if(!entries.some(x=>x.run===e.run&&x.item.id===e.item.id&&x.pipeline===e.pipeline))throw Error('Pendência mudou; atualize.');storeEntries(AGENDA_HOLD_KEY,entries.filter(x=>!(x.run===e.run&&x.item.id===e.item.id&&x.pipeline===e.pipeline)));}else if(e.source==='san'){const l=currentSanLog(),i=l.startedAt===e.generation&&l.pipeline===e.pipeline&&l.items?.find(i=>i.id===e.item.id&&sanHeld(i));if(!i)throw Error('Registro mudou; atualize a lista.');i.status='manual_review';i.reviewedAt=new Date().toISOString();sanLog=l;sanPersist();}else{const i=journal?.started===e.generation&&journal?.pipeline===e.pipeline&&journal.items.find(i=>i.id===e.item.id&&agendaHeld(i));if(!i)throw Error('Registro mudou; atualize a lista.');if(journal.restored&&journal.holdRun)storeEntries(AGENDA_HOLD_KEY,agendaMirrors().filter(x=>!(x.run===journal.holdRun&&x.item.id===i.id&&x.pipeline===e.pipeline)));
 mark(i,'skipped','Conferido manualmente; nova prévia necessária.');}rescheduleHistoryChecks.delete(e.pipeline+':'+e.item.id);clearCardWarnings(e.pipeline,e.item.id);renderHolds();sanRenderResults();sanRefresh();quickSync();say('Conferência registrada. Nenhuma alteração feita no CRM.');if(e.source==='san'&&e.blocked)rbReleased(e.pipeline,e.item.id);});}
window.addEventListener('storage',e=>{
 if(executionOwned||scanning)return;
 if(e.key===null||[SAN_KEY,HOLD_KEY,AGENDA_HOLD_KEY].includes(e.key)){
  const log=currentSanLog();sanLog=Array.isArray(log.items)?log:null;
  if(e.key===null||e.key===SAN_KEY||e.key===AGENDA_HOLD_KEY){
   // Uma alteração feita em outra aba invalida aprovações antigas.
   prepared=null;sanPlan=null;sanList.replaceChildren();completionPreview=null;resultPending=null;
   execConsent.checked=false;sanConsent.checked=false;
   if(currentTab==='resched')rbRender();
   if(currentTab==='agenda')renderPrepared();
  }
  if(currentTab==='holds')renderHolds();
  syncHoldBadge();
  if(currentTab==='san'){sanRenderResults();sanRefresh();}
  quickSync();
 }
 if(e.key===RESULT_KEY){
  const ctx=quickContext();
  if(ctx&&resultPending?.stamp&&resultPending.stamp!==resultStamp(ctx.p,ctx.r.id)){
   resultPending=null;resultResumeOpen=null;
   resultMsg={p:ctx.p,id:ctx.r.id,kind:'warn',text:'Resultado atualizado em outra aba. Confira antes de continuar.'};
  }
  quickSync();
 }
 if(!body.hidden&&currentTab==='day'&&[null,SAN_KEY,HOLD_KEY,AGENDA_HOLD_KEY,RESULT_KEY,RB_LEDGER_KEY,'sphubs-cadencia-v085'].includes(e.key))dayRender();
});

// local contact shortcut; never updates CRM or stores copied numbers.
function phoneBase(raw){
 const str=String(raw??'').trim();
 if(!str||!/^\+?[\d\s().-]+$/.test(str))return '';
 let digits=str.replace(/\D/g,'');
 if(str.startsWith('+')&&!digits.startsWith('55'))return '';
 if(digits.length===12||digits.length===13){if(!digits.startsWith('55'))return '';digits=digits.slice(2);}
 if(digits.length===10||digits.length===11){if(!/^[1-9][1-9]/.test(digits))return '';digits=digits.slice(2);}
 if(digits.length===9){if(digits[0]!=='9')return '';digits=digits.slice(1);}
 return /^\d{8}$/.test(digits)?digits:'';
}
// explicit one-card shortcut. Uses the same verified writes and journal as sanitation.
const quickSelector='[data-sphubs-quick-claim]';
let quickRunning=false,quickFeedback=null;
const quickEditedForms=new WeakSet(),quickFreshRequests=new WeakMap(),quickFreshProofs=new WeakMap();
for(const kind of ['input','change'])document.addEventListener(kind,e=>{if(!e.isTrusted)return;const f=e.target instanceof Element?e.target.closest('#crm360-occ-edit-form'):null;if(f){quickEditedForms.add(f);quickFreshRequests.delete(f);quickFreshProofs.delete(f);}},true);
// A Central sugere datas por conta própria ao abrir a agenda. Edições do vendedor têm prioridade.
const userInteractionForms=new WeakSet();
for(const type of ['beforeinput','input','change','paste','drop'])document.addEventListener(type,e=>{
 if(!e.isTrusted||!(e.target instanceof Element))return;
 const form=e.target.closest('#crm360-occ-interaction-form');
 if(form)userInteractionForms.add(form);
},true);
function quickContext(){
 const p=activePipeline(),d=drawer();if(!d||!DEFAULTS[p])return null;
 const ids=drawerIdentity(d);if(ids.length!==1)return null;
 const r={id:ids[0]};const a=liveCard(r);if(!a)return null;
 r.name=norm(a.textContent)||'#'+r.id;return {p,d,r};
}
function quickMessage(r,p,text,kind=''){quickFeedback={id:r.id,p,text,kind};quickSync();say(text);}
// Read-only shortcut: reuse the native company link, never derive a client ID from an opportunity ID.
function linkedCompanyUrl(d){
 if(!d)return null;
 const panels=all('#crm360-occ-entity-panel.crm360-occ-panel-company',d);if(panels.length!==1)return null;
 const urls=new Set();for(const a of all('a.crm360-occ-entity-action[href]',panels[0])){
  if(a.closest('[aria-disabled="true"],.disabled'))continue;
  try{const u=new URL(a.getAttribute('href'),location.href);if(u.origin!==location.origin||u.username||u.password||!/^\/admin\/clients\/client\/\d+\/?$/.test(u.pathname))continue;urls.add(u.href);}catch{}
 }
 if(urls.size!==1)return null;const url=[...urls][0],clientId=new URL(url).pathname.match(/\d+\/?$/)[0].replace(/\/$/,'');
 const contactIds=new Set(all('#crm360-rnv-add-contact-btn[data-client-id]',d).map(a=>id(a.getAttribute('data-client-id'))).filter(Boolean));if(contactIds.size&&(contactIds.size!==1||!contactIds.has(clientId)))return null;
 return url;
}
function companyShortcutSync(ctx,host){
 let a=host.querySelector('[data-sphubs-company-link]');const url=linkedCompanyUrl(ctx.d);if(!url){a?.remove();return;}
 if(!a){a=document.createElement('a');a.dataset.sphubsCompanyLink='';a.className='sphubs-company-link';a.textContent='Abrir cadastro ↗';a.title='Abrir cadastro do cliente em outra aba, sem fechar a oportunidade';a.target='_blank';a.rel='noopener noreferrer';
  for(const event of ['pointerdown','mousedown','dblclick'])a.addEventListener(event,e=>e.stopPropagation());
  for(const event of ['click','auxclick'])a.addEventListener(event,e=>{e.stopPropagation();const live=quickContext(),fresh=live&&live.d===ctx.d&&live.p===ctx.p&&live.r.id===ctx.r.id&&linkedCompanyUrl(live.d);if(!fresh||fresh!==a.href){e.preventDefault();a.remove();say('Cadastro não confirmado neste card. Use o acesso nativo do CRM.');}});
  host.querySelector('.sphubs-claim-btn')?.after(a);
 }
 if(a.href!==url)a.href=url;
}
