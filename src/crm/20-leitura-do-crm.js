// Dicas de leitura, nunca autorização para uma gravação.
const ownerHints=new Map(),deltaCache=new Map();
const hintOwner=(p,k)=>ownerHints.get(p+':'+k)?.owner;
const rowData=r=>({...r,...review(r)});
const persist=()=>{try{sessionStorage.setItem(RKEY,JSON.stringify(reviews));return true;}catch{return false;}};
const el=(tag,text,parent,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;if(parent)parent.append(e);return e;};
let rescheduleActive=false;
const root=el('div',undefined,document.body);root.id='sphubs-carteira-v02';root.style.cssText='position:fixed;right:12px;bottom:12px;z-index:2147483600;font:13px/1.4 Arial,sans-serif;color:#e5edf7';
const sh=root.attachShadow({mode:'open'});el('style',`*{box-sizing:border-box}button,input,select,textarea{font:inherit;color:#e5edf7;background:#19283b;border:1px solid #52627b;border-radius:6px;padding:7px}button{cursor:pointer;background:#304760}button:hover{background:#405c78}button:disabled{opacity:.45;cursor:default}h3,h4,p{margin:0}label{display:block;font-size:12px;color:#bacce2}input,select,textarea{width:100%;min-width:0}input[type=checkbox]{width:auto}textarea{resize:vertical} [hidden]{display:none!important}.panel{background:#142132;border:1px solid #52627b;border-radius:10px;padding:12px;width:min(490px,calc(100vw - 24px));max-height:85vh;max-height:min(85dvh,calc(100dvh - 24px));display:flex;flex-direction:column;overflow:hidden;box-shadow:0 6px 25px #0007}.row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.row>*{flex:1;min-width:0}.muted{color:#b7c7db;font-size:12px}.section{border:1px solid #40516a;border-radius:7px;padding:9px;display:grid;gap:7px}table{width:100%;border-collapse:collapse;font-size:12px}td,th{padding:5px;text-align:left;border-bottom:1px solid #40516a;overflow-wrap:anywhere}th{position:sticky;top:0;background:#22354c}td button{padding:4px 6px} .warn{color:#fcd28a} .good{color:#a7e7b7}`,sh);
const panel=el('section',undefined,sh,'panel'),head=el('div',undefined,panel,'row');el('h3','SPHubs v'+VERSION,head);head.style.flexShrink='0';const side=el('button','Mover',head);side.type='button';side.style.flex='0 0 auto';side.title='Mover painel para o outro lado';side.onclick=()=>{const left=root.style.left==='12px';root.style.left=left?'auto':'12px';root.style.right=left?'12px':'auto';};const toggle=el('button','Abrir',head);toggle.type='button';toggle.style.flex='0 0 auto';
healthBanner=el('div','',panel,'warn');panel.insertBefore(healthBanner,head.nextSibling);
healthBanner.style.cssText='padding:6px 10px;background:#fff1cc;color:#603900;font-size:12px';
showHealth(storageFault);
const msg=el('p','Clique em Ler Kanban.',panel,'warn');msg.style.cssText='flex-shrink:0;font-size:12px;margin-top:6px;max-height:90px;overflow:auto;overflow-wrap:anywhere';msg.setAttribute('aria-live','polite');msg.hidden=true;
const body=el('div',undefined,panel);body.style.cssText='display:grid;align-content:start;grid-auto-rows:max-content;gap:9px;margin-top:9px;min-height:0;overflow:auto;overscroll-behavior:contain;padding-right:3px';body.hidden=true;
el('p','Modo assistido e execução em lote: apenas a fila expressamente autorizada salva notas e conclui compromissos. Nenhum perdimento automático.',body,'muted');
function say(t){msg.textContent=t;}
function btn(parent,t,fn){const b=el('button',t,parent);b.type='button';b.onclick=async()=>{try{if(scanning&&!['Parar leitura','Pausar / Retomar'].includes(t))throw Error('Varredura em andamento.');await fn();}catch(e){say('Interrompido: '+e.message);}};return b;}
function field(parent,t,type,opts=[]){const l=el('label',t,parent);const e=el(type==='select'?'select':type==='textarea'?'textarea':'input',undefined,l);if(type==='select')for(const [v,n] of opts){const o=el('option',n,e);o.value=v;}else if(type!=='textarea')e.type=type;return e;}
const top=el('div',undefined,body,'row');btn(top,'Ler Kanban',scan).title='Lê os cards visíveis no Kanban, sem alterar nada';const diagExportBtn=btn(top,'Baixar diagnóstico único',exportReport);
const scanBox=el('div',undefined,body,'section');el('h4','Leitura automática (sem alterações no CRM)',scanBox);el('p','Varredura dos cards carregados, sem prazo máximo de espera. Não registra perdas, notas ou conclusões. Pause ou pare quando necessário. Histórico parcial: não equivale a tentativas reais.',scanBox,'muted');const batchN=field(scanBox,'Quantidade por varredura','select',[['3','3'],['5','5'],['10','10'],['25','25'],['50','50'],['100','100'],['all','Todos os elegíveis']]);batchN.value='25';const scanScope=field(scanBox,'Escopo da varredura','select',[['pending','Vencidos e sem compromisso'],['all','Todos os cards carregados']]);const popupCap=field(scanBox,'Limite de fechamentos de avisos por execução','select',[['30','30'],['100','100 (padrão)'],['200','200']]);popupCap.value='100';const popupLabel=el('label',undefined,scanBox);const autoPopup=el('input',undefined,popupLabel);autoPopup.type='checkbox';autoPopup.checked=true;popupLabel.append(document.createTextNode(' Fechar temporariamente avisos durante operações do gerenciador (padrão ativo). Desmarque para aguardar fechamento manual. Não altera a data do compromisso.'));const batchRow=el('div',undefined,scanBox,'row');btn(batchRow,'Ler próximos cards',batchRead);btn(batchRow,'Pausar / Retomar',()=>{if(!scanning){say('Nenhuma varredura em andamento.');return;}pauseScan=!pauseScan;if(pauseScan){pausedAt=Date.now();say('Pausa solicitada. Aguarde o painel indicar PAUSADO antes de interagir. Não troque o card.');}else{pausedTotal+=Date.now()-pausedAt;pausedAt=0;say('Retomando varredura...');}updateProgress();});btn(batchRow,'Parar leitura',()=>{if(!scanning)return;stopScan=true;say('Parada solicitada; nenhum novo card será aberto.');});const progress=el('p','Nenhuma varredura em andamento.',scanBox,'muted');const bar=el('progress',undefined,scanBox);bar.max=1;bar.value=0;bar.style.width='100%';const queueInfo=el('p','Leia o Kanban para calcular a fila.',scanBox,'muted');btn(scanBox,'Reiniciar leituras deste funil',()=>{if(!DEFAULTS[pid]||activePipeline()!==pid)throw Error('Leia o Kanban primeiro.');if(!confirm('Limpar somente as leituras automáticas salvas deste funil? Revisões manuais e configurações serão preservadas.'))return;for(const k of observations.keys())if(k.startsWith(pid+':'))observations.delete(k);persistObservations();render();say('Leituras automáticas reiniciadas. Revisões locais preservadas.');});
const settings=el('details',undefined,body,'section');el('summary','Configuração dos dois funis',settings);
const inputs={};for(const k of ['1','2']){el('h4',k==='1'?'Comercial':'Renovações',settings);const rr=el('div',undefined,settings,'row');inputs[k]={};for(const [key,label] of [['days','Dias sem retorno'],['attempts','Tentativas mín.'],['overdue','Atraso prioritário']]){const e=field(rr,label,'number');e.min=key==='attempts'?'0':'1';e.max=key==='attempts'?'1000':'3650';e.step='1';e.value=profiles[k][key];inputs[k][key]=e;}}
el('p','Proteção fixa nesta versão: somente responsável confirmado como você; negociação avançada ou desconhecida não recebe sugestão de perda.',settings,'muted');
btn(settings,'Salvar configurações',()=>{const next={};for(const k of ['1','2']){next[k]={};for(const key of ['days','attempts','overdue']){const e=inputs[k][key],v=Number(e.value);if(!e.value||!validInt(v,+e.min,+e.max))throw Error('Configuração inválida.');next[k][key]=v;}}localStorage.setItem(PKEY,JSON.stringify(next));profiles=next;render();say('Configurações salvas neste navegador.');});
const count=el('p','',body),frow=el('div',undefined,body,'row');const search=field(frow,'Buscar empresa/ID','text'),filter=field(frow,'Filtrar','select',[['all','Todos'],['pending','Pendências (vencidos e sem compromisso)'],['overdue','Vencidos'],['none','Sem compromisso'],['ok','Válidos'],['candidate','Candidatos a perda'],['priority','Atraso prioritário'],['mine','Minhas oportunidades'],['unknown','Agenda não validada'],['review','Revisão necessária'],['protected','Negociação protegida']]);const ownerFilter=field(body,'Filtrar responsável (lista, não altera a fila)','select',[['all','Todos'],['mine',ME_SHORT],['other','Outros responsáveis'],['unassigned','Sem responsável'],['unknown','Ainda não identificado']]);
const selection=new Set();let plan=[],planPid='',prepared=null;
const boardSelection=new Set();let boardMode=false,boardPid='',boardTimer=0;
const AGENDA_PREF='sphubs-agenda-preferences-v047';let prefs=read(localStorage,AGENDA_PREF);
const lastNotes={};
for(const k of ['1','2'])if(prefs[k])delete prefs[k].lastNote;
if(Object.keys(prefs).length)try{persistChecked(localStorage,AGENDA_PREF,prefs);}catch{}
const execLimit=field(body,'Limite do lote de compromissos','select',EXEC_LIMITS.map(n=>[String(n),String(n)]));execLimit.value='5';
const selectTools=el('div',undefined,body,'row');btn(selectTools,'Selecionar filtrados até o limite',()=>{if(!DEFAULTS[pid]||activePipeline()!==pid)throw Error('Leia o Kanban primeiro.');const found=filteredRows().filter(planEligible);const next=addFilteredSelection(selection,found.map(r=>r.id),+execLimit.value);selection.clear();for(const k of next)selection.add(k);invalidatePlan();render();say(`${selection.size} selecionados. Revise individualmente as oportunidades e a observação antes de gerar a prévia.`);});btn(selectTools,'Limpar seleção da fila',()=>{selection.clear();invalidatePlan();render();say('Seleção limpa.');});
execLimit.onchange=()=>{invalidatePlan();render();};
const planBox=el('details',undefined,body,'section');el('summary','Fila de compromissos · planejamento',planBox);
el('p','Datas sugeridas para suas pendências. A prévia não altera o CRM nem consulta a agenda existente. Horário, intervalo e limite diário ficam salvos por funil.',planBox,'muted');
const plInfo=el('p','0 selecionados',planBox,'muted');
const pr1=el('div',undefined,planBox,'row');const plDate=field(pr1,'Data inicial','date'),plTime=field(pr1,'Primeiro horário','time');const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1);plDate.value=dateKey(tomorrow);plTime.value='09:00';
const pr2=el('div',undefined,planBox,'row');const plCap=field(pr2,'Máximo deste lote/dia','number'),plInterval=field(pr2,'Intervalo (min)','number');plCap.value='20';plCap.min='1';plCap.max='100';plInterval.value='15';plInterval.min='1';plInterval.max='120';
const plSkip=field(planBox,'Datas a excluir (AAAA-MM-DD, separadas por vírgula; opcional)','text');const plNote=field(planBox,'Observação padrão (confirme se corresponde ao atendimento)','textarea');plNote.placeholder='Informe a próxima ação real';
btn(planBox,'Usar última observação deste funil',()=>{if(!DEFAULTS[pid]||activePipeline()!==pid)throw Error('Leia o Kanban atual primeiro.');const v=lastNotes[pid];if(typeof v!=='string'||!v.trim())throw Error('Nenhuma observação anterior salva nesta versão.');plNote.value=v;invalidatePlan();renderPlan();say('Última observação recuperada. Confira se corresponde a este atendimento.');});
const pr3=el('div',undefined,planBox,'row');btn(pr3,'Gerar prévia da fila',makePlan);btn(pr3,'Limpar seleção',()=>{selection.clear();invalidatePlan();render();say('Seleção e prévia limpas.');});
const plList=el('div',undefined,planBox);plList.style.cssText='max-height:230px;overflow:auto';
function planEligible(r){return canSchedule(rowData(r))&&!!observations.get(reviewKey(r))&&observations.get(reviewKey(r)).owner==='mine';}
function invalidatePlan(){plan=[];planPid='';prepared=null;execConsent.checked=false;}
function makePlan(){if(!DEFAULTS[pid]||activePipeline()!==pid)throw Error('Leia o Kanban atual.');if(!validBatchSize(selection.size,+execLimit.value))throw Error('Marque de 1 até '+execLimit.value+' oportunidades na lista.');const chosenRows=rows.filter(r=>selection.has(r.id));if(chosenRows.length!==selection.size||chosenRows.some(r=>!planEligible(r)))throw Error('Seleção mudou ou contém oportunidade não elegível. Refaça a seleção.');const noteText=plNote.value.trim();if(!noteText)throw Error('Informe uma observação real para o lote.');const skip=plSkip.value.split(',').map(x=>x.trim()).filter(Boolean);if(skip.some(x=>!/^\d{4}-\d{2}-\d{2}$/.test(x)||!Number.isFinite(+new Date(x+'T12:00:00'))||dateKey(new Date(x+'T12:00:00'))!==x))throw Error('Data de exclusão inválida.');const slots=planSlots(chosenRows.length,plDate.value,plTime.value,+plCap.value,+plInterval.value,new Date(),skip);prepared=null;execConsent.checked=false;saveAgendaPrefs();plan=chosenRows.map((r,i)=>({...slots[i],id:r.id,note:noteText,state:r.state}));planPid=pid;renderPlan();say('Prévia pronta. Confira datas e horários; nenhuma atividade foi criada.');}
function renderPlan(){updateSelectionUI();renderPrepared();plInfo.textContent=`${selection.size} selecionados · ${plan.length} na prévia. Segunda a sexta; feriados somente se excluídos manualmente.`;plList.replaceChildren();if(!plan.length)return;for(const p of plan){const r=rows.find(x=>x.id===p.id);const x=el('div',undefined,plList,'section');el('p',`${r?.name||'Card não carregado'} #${p.id}`,x);el('p',`${p.date.split('-').reverse().join('/')} ${p.time} · ${LABEL[p.state]}${p.state==='overdue'?' · atividade vencida a regularizar':''}`,x,'muted');btn(x,'Abrir e carregar dados',()=>loadPlan(p));}}
function loadPlan(p){if(planPid!==pid||activePipeline()!==pid||!plan.includes(p))throw Error('Prévia não corresponde ao funil atual.');const r=rows.find(x=>x.id===p.id);if(!r||!planEligible(r)||!future(p.date,p.time))throw Error('Card ou data não elegíveis. Refaça a prévia.');checkAlert();if(drawer())throw Error('Feche o card atual antes de abrir o próximo.');if(chosen&&!detail.hidden&&JSON.stringify(formReview())!==JSON.stringify(review(getChosen())))throw Error('Salve ou descarte a revisão aberta antes de continuar.');selectRow(p.id);if(chosen!==p.id)throw Error('Seleção não confirmada.');date.value=p.date;time.value=p.time;note.value=p.note;sched.open=true;openCard();say('Dados da fila carregados. Confira o card; se vencido, conclua somente a atividade correta. Abra Programar próximo passo e clique em Preencher próximo compromisso. Confirme manualmente no CRM.');}
for(const e of [plDate,plTime,plCap,plInterval,plSkip,plNote])e.addEventListener('input',()=>{invalidatePlan();renderPlan();});
const list=el('div',undefined,body);list.style.cssText='max-height:240px;overflow:auto';
const detail=el('div',undefined,body,'section');detail.hidden=true;
const title=el('h4','',detail);const owner=field(detail,'Responsável da oportunidade (verifique no card, não o dono do compromisso)','select',[['unknown','Não conferido'],['mine',ME_NAME],['other','Outro'],['unassigned','Sem responsável']]);
const adv=field(detail,'Negociação avançada, assinatura/pagamento ou retorno futuro combinado?','select',[['unknown','Não conferido'],['yes','Sim — proteger'],['no','Não']]);
const ev=el('div',undefined,detail,'row');const days=field(ev,'Dias sem retorno real','number'),attempts=field(ev,'Tentativas reais','number'),late=field(ev,'Dias de atraso','number');for(const e of [days,attempts,late]){e.min='0';e.step='1';}
const evLabel=el('label','',detail);const evidence=el('input',undefined,evLabel);evidence.type='checkbox';evLabel.append(' Conferi o histórico/WhatsApp: não contei notas automáticas como contato.');
const verdict=el('p','',detail,'warn');const rr=el('div',undefined,detail,'row');btn(rr,'Salvar revisão local',saveReview);btn(rr,'Abrir card no CRM',openCard);btn(detail,'Ler card aberto',readSelected);const historyInfo=el('p','',detail,'muted');
const loss=el('details',undefined,detail,'section');el('summary','Preparar perdimento (sem confirmar)',loss);
el('p','Revise o card. Escolha o motivo e confirme a perda no formulário do CRM.',loss,'muted');btn(loss,'Abrir formulário de perda',prepareLoss);


const sched=el('details',undefined,detail,'section');el('summary','Preparar compromisso (sem registrar)',sched);const dr=el('div',undefined,sched,'row');const date=field(dr,'Data','date'),time=field(dr,'Horário','time');const note=field(sched,'Descrição da próxima ação','textarea');
el('p','Conclua manualmente apenas a atividade anterior correta, feche o alerta se surgir e deixe a aba Nota aberta com Programar próximo passo expandido. Este preenchimento assistido não conclui atividades.',sched,'muted');btn(sched,'Preencher próximo compromisso',prepareSchedule);
const audit=el('p','',detail,'muted');
function getChosen(){if(activePipeline()!==pid||!DEFAULTS[pid])throw Error('O funil mudou. Leia o Kanban novamente.');const r=rows.find(x=>x.id===chosen);if(!r)throw Error('Selecione uma oportunidade.');return r;}
function scan(){if(scanning)throw Error('Pare a varredura antes de reler.');const next=activePipeline(),board=one('#crm360-kanban-board');if(!board||!DEFAULTS[next]){rows=[];chosen='';detail.hidden=true;pid='';selection.clear();invalidatePlan();render();say('Abra o Kanban Comercial ou Renovações.');return;}if(pid!==next){chosen='';detail.hidden=true;selection.clear();invalidatePlan();applyAgendaPrefs(next);}pid=next;
const candidates=all('.crm360-card.crm360-kanban-card',board).filter(visible);const map=new Map(),dup=new Set();let unknownIds=0;
for(const c of candidates){const sig=all('.crm360-card-task-signal',c),a=one('a.crm360-card-title.crm360-kanban-card-title',c);const ids=[...new Set([c.getAttribute('data-opportunity-id'),...sig.map(x=>x.getAttribute('data-opportunity-id')),a?.getAttribute('data-crm360-open-opportunity')].map(id).filter(Boolean))];if(ids.length!==1){unknownIds++;continue;}const k=ids[0];if(map.has(k)){dup.add(k);continue;}const stage=c.closest('[id^="crm360-stage-"]');map.set(k,{id:k,name:norm(a?.textContent)||'Nome não identificado',stage:stage?.id?.match(/^crm360-stage-(\d+)$/)?.[1]||'?',state:classify(sig.length===1?sig[0]:null)});}
rows=[...map.values()].filter(x=>!dup.has(x.id));for(const k of selection)if(!rows.some(r=>r.id===k&&planEligible(r))){selection.delete(k);invalidatePlan();}if(chosen&&!rows.some(x=>x.id===chosen)){chosen='';detail.hidden=true;}render();say(`${pid==='1'?'Comercial':'Renovações'}: ${rows.length} cards lidos. ${unknownIds} sem ID seguro; ${dup.size} IDs duplicados excluídos. ${all('button.crm360-kanban-load-more',board).filter(visible).length} botões Carregar mais.`);}
function eligibleRows(){return rows.filter(r=>(scanScope.value==='all'||['overdue','none'].includes(r.state))&&!observations.has(reviewKey(r)));}
function updateProgress(){if(loadingBoard&&lastLoad){bar.removeAttribute('value');progress.textContent=`Carregando carteira · ${lastLoad.loaded} cards · ${lastLoad.clicks} páginas solicitadas · ${lastLoad.inFlight||0} fila(s) aguardando · ${Math.floor((Date.now()-scanStarted)/1000)} s${pauseScan?' · pausa solicitada':''}`;return;}if(!lastScan)return;const elapsed=Math.max(0,(Date.now()-scanStarted)/1000);const active=Math.max(0,elapsed-(pausedTotal+(pausedAt?Date.now()-pausedAt:0))/1000);const speed=active>0?lastScan.read*60/active:0;bar.max=Math.max(1,lastScan.requested);bar.value=lastScan.read;progress.textContent=`${lastScan.read}/${lastScan.requested} · ${Math.floor(elapsed/60)}m ${Math.floor(elapsed%60)}s · ${speed.toFixed(1)} cards/min (sem pausa voluntária)${pauseScan?' · pausa solicitada':''}`;}
function filteredRows(){const p=profiles[pid];const q=fold(search.value),f=filter.value;return rows.filter(r=>{const x=rowData(r);return (ownerFilter.value==='all'||(observations.get(reviewKey(r))?.owner||hintOwner(pid,r.id)||x.owner)===ownerFilter.value)&&(!q||fold(r.name).includes(q)||r.id.includes(q))&&(f==='all'||f==='pending'&&['overdue','none'].includes(r.state)||f===r.state||f==='mine'&&x.owner==='mine'||['candidate','review','protected'].includes(f)&&p&&evaluate(x,p)===f||f==='priority'&&p&&priority(x,p));});}
function render(){refreshExecutionUI();renderPlan();list.replaceChildren();queueInfo.textContent=`${eligibleRows().length} cards carregados ainda não lidos no escopo escolhido. Filtros da lista abaixo não alteram a fila.`;const p=profiles[pid];const counts={overdue:0,none:0,ok:0,unknown:0};for(const r of rows)counts[r.state]++;const n=p?rows.filter(r=>evaluate(rowData(r),p)==='candidate').length:0;count.textContent=`${rows.length} cards · ${counts.overdue} vencidos · ${counts.none} sem compromisso · ${counts.ok} válidos · ${counts.unknown} não validados · ${n} candidatos revisados · ${rows.filter(r=>observations.has(reviewKey(r))).length} lidos automaticamente`;
const found=filteredRows();
const table=el('table',undefined,list);const hr=el('tr',undefined,el('thead',undefined,table));for(const t of ['Fila','Empresa / ID','Etapa / Agenda','Revisão'])el('th',t,hr);const tb=el('tbody',undefined,table);for(const r of found){const tr=el('tr',undefined,tb);const pc=el('td',undefined,tr);if(planEligible(r)){const cb=el('input',undefined,pc);cb.type='checkbox';cb.checked=selection.has(r.id);cb.disabled=scanning;cb.title='Selecionar para fila de compromissos';cb.setAttribute('aria-label','Selecionar '+r.name);cb.onchange=()=>{if(scanning)return;if(cb.checked){if(selection.size>=+execLimit.value){cb.checked=false;say('Limite do lote atingido.');return;}selection.add(r.id);}else selection.delete(r.id);invalidatePlan();renderPlan();};}else{const cb=el('input',undefined,pc);cb.type='checkbox';cb.disabled=true;const why=!['overdue','none'].includes(r.state)?'Agenda em dia ou não validada':rowData(r).owner==='other'?'Outro responsável':rowData(r).owner==='unassigned'?'Sem responsável':'Leitura ou confirmação do responsável pendente';cb.title=why;cb.setAttribute('aria-label',why);pc.title=why;}el('td',r.name+' #'+r.id,tr);el('td',r.stage+' · '+LABEL[r.state],tr);const cell=el('td',undefined,tr);const x=rowData(r),v=p?evaluate(x,p):'review';btn(cell,(v==='candidate'?'Candidato':x.owner==='mine'?'Minha':x.owner==='other'?'Outro':x.owner==='unassigned'?'Sem resp.':'Não lido'),()=>selectRow(r.id));}if(!found.length)el('p','Nenhum resultado.',list,'muted');}
function selectRow(k){if(chosen&&!detail.hidden){const old=rows.find(x=>x.id===chosen);if(old&&JSON.stringify(formReview())!==JSON.stringify(review(old))&&!window.confirm('Descartar revisão não salva do card anterior?'))return;}chosen=k;const r=getChosen(),x=review(r);detail.hidden=false;title.textContent=r.name+' · #'+r.id+' · '+LABEL[r.state];owner.value=x.owner;adv.value=x.advanced;days.value=x.days??'';attempts.value=x.attempts??'';late.value=x.late??'';evidence.checked=x.evidence===true;note.value='';date.value='';time.value='';audit.textContent='';showObservation(r);updateVerdict();showTab('review');}
function val(e){return e.value.trim()===''?null:Number(e.value);}
function formReview(){return {owner:owner.value,advanced:adv.value,days:val(days),attempts:val(attempts),late:val(late),evidence:evidence.checked};}
function updateVerdict(){const r=rows.find(x=>x.id===chosen);if(!r)return;const x={...r,...formReview()},v=evaluate(x,profiles[pid]);verdict.textContent=({awaiting_owner:'Responsável ainda não identificado; aguarda leitura.',excluded:'Fora do escopo: outro responsável ou sem responsável.',protected:'Protegido contra sugestão de perda.',review:'Dados insuficientes sobre contato ou negociação para sugerir perda.',candidate:'Candidato a perdimento — requer decisão humana.',keep:'Não atingiu os critérios de perda.'})[v]+(priority(x,profiles[pid])?' · Atraso prioritário.':'');}
function saveReview(){const r=getChosen(),x=formReview();for(const k of ['days','attempts','late'])if(x[k]!==null&&!validInt(x[k],0,k==='attempts'?10000:36500))throw Error('Informe números inteiros válidos.');reviews[reviewKey(r)]=x;const ok=persist();render();updateVerdict();say(ok?'Revisão salva apenas nesta aba.':'Revisão em memória; armazenamento indisponível.');}
function liveCard(r){const board=one('#crm360-kanban-board');if(!board)return null;const a=all('a.crm360-card-title.crm360-kanban-card-title',board).filter(x=>id(x.getAttribute('data-crm360-open-opportunity'))===r.id||id(x.closest('.crm360-card')?.getAttribute('data-opportunity-id'))===r.id||all('.crm360-card-task-signal',x.closest('.crm360-card')||x).some(y=>id(y.getAttribute('data-opportunity-id'))===r.id));return a.length===1&&visible(a[0])?a[0]:null;}
function drawer(){const d=one('#crm360-opp-center-overlay .crm360-occ-drawer');return visible(d)?d:null;}
function verifyDrawer(r){const d=drawer();if(!d)throw Error('Abra o card selecionado no CRM.');const ids=[...new Set(all('.crm360-occ-mark-lost[data-id],.crm360-occ-mark-won[data-id]',d).map(x=>id(x.getAttribute('data-id'))).filter(Boolean))];if(ids.length!==1||ids[0]!==r.id)throw Error('Card aberto não corresponde ao ID selecionado.');return d;}
// 0.8.13.2: o CRM passou a esconder o resumo do cabeçalho (#crm360-occ-header-summary oculto). O responsável continua no HTML;
// quando ele não aparece no texto visível, lê só a linha "Responsável pela oportunidade" desse resumo.
function headerText(h){if(!h)return '';const t=h.innerText||'';if(/respons[aá]vel pela oportunidade/i.test(t))return t;const rows=all('.crm360-center-owner-row',h).map(r=>norm((r.querySelector('strong')?.parentElement||r).textContent)).filter(x=>/^Respons[aá]vel pela oportunidade\s*:/i.test(x));return rows.length?t+'\n'+rows.join('\n'):t;}
function ownerOf(d){const h=one('header.crm360-center-header',d);return h?parseOwner(headerText(h)):'unknown';}
function stageOf(d){const n=one('#crm360-stage-pipeline .crm360-stage-node.is-current',d);return n?norm(n.getAttribute('data-stage-name')||n.innerText):'';}
function readInfo(r){if(!scanning)checkAlert();const d=verifyDrawer(r);const own=ownerOf(d),stage=stageOf(d);const items=all('li.crm360-occ-timeline-item.crm360-history-card',d).filter(visible);const hist=summarizeHistory(items.map(x=>x.innerText));const obs={owner:own,stage,history:hist,readAt:Date.now()};observations.set(reviewKey(r),obs);persistObservations();const prev=review(r);reviews[reviewKey(r)]={...prev,owner:own,advanced:advancedStage(stage)?'yes':prev.advanced};persist();return obs;}
function showObservation(r){const o=observations.get(reviewKey(r));historyInfo.textContent=o?`Leitura do card: responsável ${o.owner==='mine'?ME_SHORT:o.owner==='other'?'outro':o.owner==='unassigned'?'sem responsável':'não identificado'}; etapa ${o.stage||'não identificada'}. Histórico visível (parcial): ${o.history.notes} notas, ${o.history.scheduled} atividades agendadas, ${o.history.other} outros registros. Não equivale a tentativas reais.`:'Ainda não houve leitura automática deste card.';}
function readSelected(){if(scanning)throw Error('Varredura em andamento.');const r=getChosen();if(JSON.stringify(formReview())!==JSON.stringify(review(r)))throw Error('Salve ou descarte a revisão antes da leitura.');const o=readInfo(r);const x=review(r);owner.value=x.owner;adv.value=x.advanced;showObservation(r);render();updateVerdict();say(o.owner==='unknown'?'Responsável não identificado: não classificado.':'Dados do card lidos; confira histórico real quando necessário.');}
// Restrito ao alerta nativo. Nunca usa botões de agendamento, conclusão ou adiamento.
// Detecta também shells em transição, mas não considera uma janela invisível um alerta ativo.
function alertVisible(e){
 if(!e?.isConnected||!e.getClientRects().length)return false;
 for(let n=e;n&&n.nodeType===1;n=n.parentElement){const st=getComputedStyle(n);if(n.hidden||st.display==='none'||st.visibility==='hidden'||st.visibility==='collapse'||Number(st.opacity)===0)return false;}
 return true;
}
function alertDialogs(){return all('#crm360-overdue-commitment-dialog').filter(alertVisible);}
function temporaryCloseButton(dialog){
 if(dialog.getAttribute('aria-busy')==='true'||all('[aria-busy="true"],.spinner,.spinner-border,.spinner-grow,.fa-spin,.loading-spinner,[role="progressbar"]',dialog).some(alertVisible))return null;
 const usable=b=>b.isConnected&&alertVisible(b)&&!b.disabled&&b.getAttribute('aria-disabled')!=='true'&&!b.closest('[aria-hidden="true"], [inert]')&&getComputedStyle(b).pointerEvents!=='none';
 const label=b=>[b.innerText,b.textContent,b.getAttribute('aria-label'),b.getAttribute('title')].some(t=>fold(t)==='fechar por enquanto');
 const buttons=all('button[data-crm360-alert-action]',dialog).filter(usable);
 const bottom=buttons.filter(b=>b.getAttribute('data-crm360-alert-action')==='temporary_close'&&b.classList.contains('crm360-overdue-commitment-btn')&&b.classList.contains('crm360-overdue-commitment-btn-soft')&&label(b));
 if(bottom.length===1)return bottom[0];
 const cross=buttons.filter(b=>b.getAttribute('data-crm360-alert-action')==='temporary_close'&&b.classList.contains('crm360-commitment-temp-close-x')&&b.classList.contains('crm360-overdue-commitment-icon-btn'));
 return bottom.length===0&&cross.length===1?cross[0]:null;
}
// Só registra metadados técnicos; nenhum texto do cliente, valor de atributo ou ID comercial.
function alertSnapshot(){return {dialogs:alertDialogs().length,controls:alertDialogs().slice(0,3).map(d=>({buttons:all('button',d).length,actionButtons:all('button[data-crm360-alert-action]',d).length,soft:all('button.crm360-overdue-commitment-btn-soft',d).length,cross:all('button.crm360-commitment-temp-close-x',d).length,disabled:all('button:disabled',d).length,eligible:!!temporaryCloseButton(d)}))};}
// Esperas indefinidas somente para leitura. Não repete cliques por decurso de tempo.
function checkOperationAccess(){
 if(currentExecution?.denied)throw Error('HTTP 403. Acesso recusado nesta operação. Confira o card antes de prosseguir.');
}
function assertScan(){checkOperationAccess();traffic.guard(loadingBoard?'board':quickRunning||followRunning||resultRunning?'all':'native');if(document.hidden&&!rbRunning&&!sanDirect)throw Error('A aba saiu da tela. Confira o card antes de continuar.');if(stopScan)throw Error('Leitura interrompida.');if(!scanning||activePipeline()!==pid||location.pathname.replace(/\/$/,'')!=='/admin/crm_kanban360/kanban')throw Error('Funil ou página alterados.');}
function proofDeadline(deadline){if(deadline&&Date.now()>=deadline)throw Error('Prazo de confirmação atingido; a gravação pode ter ocorrido. Confira o histórico e a aba Pendências. Não repita a operação.');}
const gateQuiet=quietWindow();let gateRun=null;
const gateAlertSelector='#crm360-commitment-alert-host,#crm360-overdue-commitment-dialog,.crm360-overdue-commitment-dialog';
function gateTouchesAlert(records){return records.some(m=>{if(m.type==='attributes'&&m.oldValue===m.target.getAttribute?.(m.attributeName))return false;const t=m.target.nodeType===1?m.target:m.target.parentElement;return !!t?.closest(gateAlertSelector)||[...m.addedNodes,...m.removedNodes].some(n=>n.nodeType===1&&(n.matches(gateAlertSelector)||n.querySelector(gateAlertSelector)));});}
const gateObserver=new MutationObserver(records=>{if(scanning&&gateTouchesAlert(records))gateQuiet.reset();});
let gateObserving=false;
function gateObserve(on){if(on&&!gateObserving){gateObserver.observe(document.body,{subtree:true,childList:true,attributes:true,attributeOldValue:true,attributeFilter:['class','style','hidden','aria-hidden','aria-busy','open']});gateObserving=true;gateQuiet.reset();}else if(!on&&gateObserving){gateObserver.takeRecords();gateObserver.disconnect();gateObserving=false;gateQuiet.reset();}}
setInterval(()=>{if(!scanning)gateObserve(false);},2000);
document.addEventListener('visibilitychange',()=>gateQuiet.reset());
async function scanGate(deadline=0){
 const started=performance.now(),metrics=lastScan;
 try{return await scanGateInner(deadline);}finally{if(metrics){metrics.gateCalls=(metrics.gateCalls||0)+1;metrics.gateWaitMs=Math.round((metrics.gateWaitMs||0)+performance.now()-started);}}
}
async function scanGateInner(deadline=0){
 if(!scanning){checkAlert();return;}
 gateObserve(true);
 if(gateRun!==lastScan){gateRun=lastScan;gateQuiet.reset();}
 let burst=0,missingSince=0,lastButton=null,lastClick=0,waiting=false,displayed='';
 while(true){
  assertScan();proofDeadline(deadline);updateProgress();if(pauseScan){gateQuiet.reset();say(scanContext+' · PAUSADO por você. Use Pausar / Retomar para continuar. Não troque o card.');await wait(250);continue;}const dialogs=alertDialogs();
  if(!dialogs.length){
   missingSince=0;if(gateTouchesAlert(gateObserver.takeRecords()))gateQuiet.reset();
   if(gateQuiet.sample(false,performance.now())){if(waiting){lastScan.manualResumes++;say(scanContext+' · Aviso liberado. Retomando...');}return;}
   await wait(100);continue;
  }
  gateQuiet.reset();
  const d=dialogs.length===1?dialogs[0]:null,b=d?temporaryCloseButton(d):null;
  let reason='';
  if(traffic.alertError(d)||traffic.paused('alerts'))reason='Avisos automáticos pausados';
  else if(!popupAllowed)reason='Fechamento automático não autorizado';
  else if(popupClosed>=popupLimit||burst>=POPUP_BURST)reason='Limite de fechamento automático atingido';
  else if(!b){if(!missingSince)missingSince=Date.now();if(Date.now()-missingSince>=2400)reason='Botão de fechamento ainda indisponível';}
  else if(b===lastButton&&Date.now()-lastClick>=1800)reason='Aguardando liberação do aviso após clique';
  if(reason){
   if(!waiting){waiting=true;lastScan.manualPauses++;}
   if(displayed!==reason){displayed=reason;lastScan.lastAlertDiagnostic=alertSnapshot();say(scanContext+' · AGUARDANDO · '+reason+'. Se necessário, feche o aviso no CRM. Retomada automática, sem prazo máximo. Não troque o card.');}
   await wait(250);continue;
  }
  // Se um botão inequívoco aparecer depois, reavaliamos; não ficamos presos no estado manual.
  if(!b){await wait(150);continue;}missingSince=0;
  if(b===lastButton){await wait(150);continue;}
  assertScan();if(!d.isConnected||!b.isConnected||!alertVisible(d)||!alertVisible(b)||temporaryCloseButton(d)!==b)continue;
  if(!traffic.allow(d)){say('Aviso protegido. Confira manualmente no CRM.');await wait(350);continue;}
  lastButton=b;lastClick=Date.now();b.click();popupClosed++;burst++;
  say(scanContext+` · Fechamentos temporários: ${popupClosed}/${popupLimit}. Aguardando liberação...`);
  await wait(400);
 }
}
// O tempo só serve para informar o usuário e espaçar consultas, nunca como condição de falha.
// 0.6.9.4.0: espera reativa. Acorda quando o CRM muda a página (ignora o próprio painel) ou após maxMs.
// Não muda nenhuma conferência: só o intervalo entre duas conferências (mínimo 40 ms, máximo 200 ms).
const domSettle=(()=>{const waiters=new Set();let on=false;const ignore='#sphubs-carteira-v02,[data-sphubs-quick-claim],[data-sphubs-copy-phone],[data-sphubs-board-mark]';
 const mo=new MutationObserver(recs=>{if(!waiters.size)return;if(!recs.some(m=>{const t=m.target.nodeType===1?m.target:m.target.parentElement;return !(t&&t.closest&&t.closest(ignore));}))return;for(const w of [...waiters])w();});
 return maxMs=>new Promise(res=>{const t0=performance.now();let timer=0,done=false;
  const fin=()=>{if(done)return;done=true;clearTimeout(timer);waiters.delete(wake);if(!waiters.size&&on){mo.disconnect();on=false;}res();};
  const wake=()=>{waiters.delete(wake);clearTimeout(timer);timer=setTimeout(fin,Math.max(0,40-(performance.now()-t0)));};
  timer=setTimeout(fin,Math.max(0,maxMs));waiters.add(wake);
  if(!on){try{mo.observe(document.documentElement,{subtree:true,childList:true,attributes:true,characterData:true});on=true;}catch{}}
 });
})();
async function until(fn,label,stableMs=0,deadline=0){
 if(!deadline&&(quickRunning||followRunning))deadline=Date.now()+15000;
 const started=Date.now();let previous=null,since=0,lastNotice=0;
 while(true){
  assertScan();proofDeadline(deadline);await scanGate(deadline);assertScan();proofDeadline(deadline);const v=fn();
  if(v){const wrapped=typeof v==='object'&&Object.prototype.hasOwnProperty.call(v,'key')&&Object.prototype.hasOwnProperty.call(v,'value');const key=wrapped?v.key:v;if(key!==previous){previous=key;since=Date.now();}if(Date.now()-since>=stableMs)return wrapped?v.value:v;}
  else{previous=null;since=0;}
  if(!lastNotice||Date.now()-lastNotice>=2000){lastNotice=Date.now();say(scanContext+' · Aguardando '+label+' ('+Math.floor((Date.now()-started)/1000)+' s). '+(deadline?'Confirmação limitada; não repita o registro.':'Sem prazo máximo; Parar leitura disponível.'));}
  await domSettle(previous!==null&&stableMs>0?Math.min(200,Math.max(20,stableMs-(Date.now()-since))):200);
 }
}
function drawerIdentity(d){return [...new Set(all('.crm360-occ-mark-lost[data-id],.crm360-occ-mark-won[data-id]',d).map(x=>id(x.getAttribute('data-id'))).filter(Boolean))];}
function busyInside(d){return (d.matches('[aria-busy="true"]')||all('[aria-busy="true"]',d).some(alertVisible));}
function readyCard(r){
 const d=drawer();if(!d)return null;const ids=drawerIdentity(d);
 if(ids.length===1&&ids[0]!==r.id)throw Error('Card diferente do selecionado; leitura interrompida por segurança.');
 if(ids.length!==1||busyInside(d))return null;
 const h=one('header.crm360-center-header',d),f=one('#crm360-occ-timeline-filter',d),t=one('#crm360-history-tab-all',d),bo=one('#crm360-occ-body',d),close=one('header .crm360-occ-close[data-crm360-close-opportunity-center]',d);
 if(!visible(h)||!visible(f)||!visible(t)||!visible(bo)||!visible(close)||close.disabled||!stageOf(d)||!f.options.length)return null;
 if(!/respons[aá]vel pela oportunidade/i.test(headerText(h)))return null;
 // Estado estrutural + histórico visível estável; não é prova de carregamento integral do histórico.
 const texts=all('li.crm360-occ-timeline-item.crm360-history-card',d).filter(visible).map(x=>x.textContent); // 0.6.9.4.0: textContent não força recálculo de layout
 const label=f.selectedOptions[0]?.textContent||'';
 // O número da opção pode refletir mais itens do que a página renderiza; não inferir completude.
 return {key:JSON.stringify([r.id,h.innerText,stageOf(d),label,texts]),value:d};
}
async function batchRead(explicitIds=null){
 if(scanning||busy)throw Error('Já há operação em andamento.');
 if(!DEFAULTS[pid]||activePipeline()!==pid)throw Error('Clique em Ler Kanban primeiro.');if(drawer())throw Error('Feche o card atual antes da varredura.');
 if(chosen&&!detail.hidden&&JSON.stringify(formReview())!==JSON.stringify(review(getChosen())))throw Error('Salve a revisão antes da varredura.');
 const n=batchN.value==='all'?rows.length:+batchN.value;if(batchN.value!=='all'&&![3,5,10,25,50,100].includes(n))throw Error('Quantidade inválida.');const startPid=pid;const cap=+popupCap.value;if(![30,100,200].includes(cap))throw Error('Limite inválido.');
 const queue=explicitIds===null?eligibleRows().slice(0,n):rows.filter(r=>explicitIds.has(r.id));
 if(explicitIds!==null&&queue.length!==explicitIds.size)throw Error('Algum card marcado deixou de estar disponível. Releia o Kanban.');
 if(!queue.length){say('Sem pendências ainda não lidas entre os cards carregados.');return;}
 if(!confirm(`Ler ${queue.length} cards do funil atual? Nenhum compromisso, perdimento ou responsável será alterado.${autoPopup.checked?` Avisos poderão ser fechados temporariamente (até ${cap}).`:''} As esperas não têm prazo máximo; use Parar leitura quando precisar.`))return;
 scanning=true;stopScan=false;pauseScan=false;pausedAt=0;pausedTotal=0;scanStarted=Date.now();popupLimit=cap;popupAllowed=autoPopup.checked;popupClosed=0;for(const e of [batchN,scanScope,popupCap,autoPopup])e.disabled=true;let done=0;
 lastScan={requested:queue.length,read:0,popupTemporaryCloses:0,manualPauses:0,manualResumes:0,completed:false,waitMode:'condition_no_deadline',historyCoverage:'visible_partial',scanScope:explicitIds===null?scanScope.value:'kanban_selected',popupLimit};updateProgress();
 try{
  for(const r of queue){
   assertScan();scanContext=`Card ${done+1}/${queue.length} · #${r.id}`;await scanGate();if(drawer())throw Error('Outro card está aberto.');
   const a=await until(()=>{if(drawer())throw Error('Outro card está aberto.');return liveCard(r);},'card disponível no Kanban');
   assertScan();if(!a.isConnected||drawer()||liveCard(r)!==a)throw Error('Card mudou antes da abertura; releia o Kanban.');a.click();
   await until(()=>readyCard(r),'card, responsável e controles do histórico',600);
   assertScan();if(!readyCard(r))await until(()=>readyCard(r),'card estabilizar',600);
   const d=verifyDrawer(r);readInfo(r);done++;lastScan.read=done;updateProgress();if(done%10===0)render();
   const close=await until(()=>{const live=drawer();if(!live)throw Error('Card fechado externamente.');verifyDrawer(r);const bo=one('#crm360-occ-body',live);if(norm(bo?.value))throw Error('Rascunho encontrado; card mantido aberto.');const b=one('header .crm360-occ-close[data-crm360-close-opportunity-center]',live);return visible(b)&&!b.disabled&&!busyInside(live)?b:null;},'controle de fechar o card');
   assertScan();verifyDrawer(r);if(!close.isConnected)throw Error('Controle de fechamento mudou.');close.click();
   await until(()=>{const live=drawer();if(live){const ids=drawerIdentity(live);if(ids.length===1&&ids[0]!==r.id)throw Error('Outro card foi aberto durante o fechamento.');return null;}return true;},'fechamento do card',300);
  }
  lastScan.completed=true;say(`Varredura concluída: ${done}/${queue.length} cards lidos; ${popupClosed} cliques de fechamento temporário. Nenhum compromisso alterado.`);
 }catch(e){lastScan.stopReason=e.message;say(`Varredura parada após ${done}/${queue.length}: ${e.message}`);}
 finally{lastScan.read=done;lastScan.popupTemporaryCloses=popupClosed;lastScan.elapsedSeconds=Math.round((Date.now()-scanStarted)/1000);lastScan.voluntaryPauseSeconds=Math.round((pausedTotal+(pausedAt?Date.now()-pausedAt:0))/1000);updateProgress();pauseScan=false;pausedAt=0;popupAllowed=false;for(const e of [batchN,scanScope,popupCap,autoPopup])e.disabled=false;scanning=false;stopScan=false;scanContext='';if(chosen&&activePipeline()===startPid&&rows.some(x=>x.id===chosen)){const r=getChosen(),x=review(r);owner.value=x.owner;adv.value=x.advanced;showObservation(r);updateVerdict();}render();}
}
function checkAlert(){traffic.guard();if(alertDialogs().length)throw Error('Feche temporariamente a notificação do CRM e tente novamente.');}
function openCard(){if(scanning)throw Error('Varredura em andamento.');const r=getChosen();checkAlert();if(drawer())throw Error('Feche o card atual antes de abrir outro.');const a=liveCard(r);if(!a)throw Error('Card não localizado de forma única. Faça nova leitura.');a.click();say('Card solicitado: #'+r.id+'. Confira responsável e histórico no CRM.');}
function checkReview(r){if(scanning)throw Error('Varredura em andamento.');const d=verifyDrawer(r);const liveOwner=ownerOf(d);if(liveOwner!=='mine')throw Error('Responsável do card não confirmado automaticamente como '+ME_SHORT+'.');const x=review(r);if(JSON.stringify(x)!==JSON.stringify(formReview()))throw Error('Salve a revisão local primeiro.');if(x.owner!=='mine')throw Error('Somente oportunidade confirmada como sua.');return {...r,...x};}
function checkedField(s,scope,allowHidden=false){const e=one(s,scope);if(!e||e.disabled||e.readOnly||(!allowHidden&&!visible(e)))throw Error('Campo indisponível: '+s);return e;}

function setField(e,v){e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));if(e.value!==v)throw Error('Campo rejeitou o preenchimento.');}

// Fora da tela, o Chrome atrasa os temporizadores da página. Um worker mantém o ritmo; sem ele, vale o temporizador comum.
const bgTimer={worker:null,failed:false,seq:0,waiting:new Map()};
function bgWait(ms){
 return new Promise(done=>{
  const n=++bgTimer.seq,end=()=>{if(bgTimer.waiting.delete(n))done();};bgTimer.waiting.set(n,end);setTimeout(end,ms);
  try{
   if(!bgTimer.worker&&!bgTimer.failed){
    const url=URL.createObjectURL(new Blob(['onmessage=e=>setTimeout(()=>postMessage(e.data[0]),e.data[1])'],{type:'text/javascript'}));
    bgTimer.worker=new Worker(url);bgTimer.worker.onmessage=e=>bgTimer.waiting.get(e.data)?.();bgTimer.worker.onerror=()=>{bgTimer.failed=true;bgTimer.worker=null;};
   }
   bgTimer.worker?.postMessage([n,ms]);
  }catch{bgTimer.failed=true;bgTimer.worker=null;}
 });
}
const wait=ms=>document.hidden?bgWait(ms):new Promise(r=>setTimeout(r,ms));
async function prepareLoss(){
 if(busy||scanning)throw Error('Operação em andamento.');
 const r=getChosen(),x=checkReview(r),d=verifyDrawer(r),stage=stageOf(d);
 if(x.advanced!=='no'||advancedStage(stage))throw Error('Oportunidade protegida ou não conferida.');
 if(!confirm('Abrir o formulário de perda do card #'+r.id+'? Você escolhe o motivo e confirma no CRM.'+nativeDateWarning()))return;
 await openLoss(r,pid,stage);
}


function prepareSchedule(){return executionLock(async()=>{const r=getChosen(),x=checkReview(r);checkAlert();const d=verifyDrawer(r);if(!canSchedule(x))throw Error('Somente cards lidos como vencidos ou sem compromisso; releia se necessário.');const live=liveCard(r);const sig=live?all('.crm360-card-task-signal',live.closest('.crm360-card')||live):[];if(sig.length!==1||!['overdue','none'].includes(classify(sig[0])))throw Error('Estado atual do card mudou ou não foi validado. Releia o Kanban.');if(!future(date.value,time.value)||!note.value.trim())throw Error('Informe descrição e data/hora futuras.');const form=one('#crm360-occ-interaction-form',d),save=one('.crm360-occ-save-btn',form||d);if(!form||!visible(save)||fold(save.textContent)!=='registrar nota')throw Error('Abra a aba Nota (não WhatsApp ou outro canal).');const bo=checkedField('#crm360-occ-body',form),da=checkedField('#crm360-occ-next-date',form),ti=checkedField('#crm360-occ-next-time',form),ow=checkedField('#crm360-occ-next-owner',form,true);if(ow.value!==ME_ID||fold(ow.selectedOptions[0]?.textContent)!==fold(ME_NAME))throw Error('Selecione você como responsável pelo próximo compromisso no CRM.');if(norm(bo.value))throw Error('Existe texto no formulário. Não vou sobrescrever.');if(!window.confirm(`Preencher próximo compromisso de ${r.name} #${r.id} para ${date.value} às ${time.value}? Confira se a atividade anterior correta já foi concluída. Nada será registrado.`))return;assertCardFree(pid,r.id);mutationContext(d,r,stageOf(d));if(da.value||ti.value||norm(bo.value))throw Error('Revise o prazo e o texto existentes no card.');setField(bo,note.value.trim());setField(da,date.value);setField(ti,time.value);audit.textContent='Campos preenchidos; ainda não salvo.';say('Confira os campos e clique manualmente em Registrar nota. Depois, faça nova leitura do Kanban.');body.hidden=true;msg.hidden=true;toggle.textContent='Abrir';});}
// pilot of up to three explicitly selected commitments. No automatic losses.
const EKEY='sphubs-carteira-execution-v040';

