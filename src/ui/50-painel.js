// 0.8.8.0: Pausar/Parar só aparecem durante uma execução; o último resultado (ex.: carteira carregada) continua visível em uma linha.
function syncRun(){const t=progress.textContent||'';runButtons.hidden=!scanning;bar.hidden=!scanning;runControls.hidden=body.hidden||!(scanning||t&&t!==IDLE_PROGRESS);}
setInterval(()=>{if(!body.hidden)syncRun();},500);
const views={}, tabs={}, areas={};let currentTab='wallet';
// 0.8.8.0: 11 abas viram 5 áreas por objetivo. Cada área lembra a última subárea aberta; as subáreas só aparecem na área ativa.
const AREAS=[['day','Meu dia',[['day','Meu dia']]],['cad','Cadência',[['cad','Cadência']]],['cart','Carteira',[['wallet','Seleção'],['agenda','Agenda'],['scan','Leitura'],['review','Revisão']]],['lote','Lote',[['resched','Reagendar lote'],['san','Saneamento'],['perdlote','Perdidos']]],['mais','Ajustes',[['settings','Preferências'],['holds','Pendências'],['diag','Diagnóstico']]],['perdas','Perdas',[['perdas','Motivos de perda']]],['desemp','Desempenho',[['desemp','Desempenho']]]];
const areaOf={},areaLast={};
const subnav=el('div',undefined,panel,'subnav');subnav.hidden=true;panel.insertBefore(subnav,runControls);
// 0.8.8.0: painel recolhido fica estreito e mostra o resumo do dia; um clique abre o Meu dia.
const mini=el('button','',panel,'miniDay');mini.type='button';mini.hidden=true;panel.insertBefore(mini,head.nextSibling);mini.onclick=()=>{if(rbRunning)return;if(body.hidden)toggle.click();showTab(rbJob?'resched':'day');};
function syncMini(){const closed=body.hidden;panel.classList.toggle('collapsed',closed);size.hidden=closed;let t='';if(closed){try{const p=activePipeline();if(DEFAULTS[p]){const c=cadDueIds(p).length,h=holdEntries().filter(e=>e.pipeline===p&&e.blocked).length;t=(p==='1'?'Comercial':'Renovações')+' · '+c+(c===1?' retomada':' retomadas')+' para hoje'+(h?' · '+h+(h===1?' pendência':' pendências'):'')+' · abrir Meu dia ›';}}catch{}}try{if(closed&&sentinel.missing.length)t=(t?t.replace(/ · abrir Meu dia ›$/,''):'SPHubs')+' · ⚠ CRM mudou · ver Ajustes ›';}catch{}try{const n=monState.groups.length;if(closed&&n)t=n+(n===1?' pagamento novo':' pagamentos novos')+' · '+(t||'abrir Meu dia ›');}catch{}try{if(closed)t=rbMiniText()||t;}catch{}mini.textContent=t;mini.hidden=!t;mini.classList.toggle('warn',/pendênc|CRM mudou|pausado/.test(t));}
setInterval(()=>{if(body.hidden)syncMini();},15000);setTimeout(syncMini,1200);subnav.setAttribute('aria-label','Seções da área');
// Preserve intro text as help, not permanent clutter.
const intro=body.firstElementChild;intro.remove();
for(const [a,label,subs] of AREAS){const b=el('button',label,nav);b.type='button';b.setAttribute('aria-selected','false');b.onclick=()=>showTab(areaLast[a]);areas[a]=b;areaLast[a]=subs[0][0];
 for(const [k,sl] of subs){areaOf[k]=a;const s=el('button',sl,subnav);s.type='button';s.dataset.area=a;s.dataset.view=k;s.setAttribute('aria-selected','false');s.onclick=()=>showTab(k);tabs[k]=s;views[k]=el('div',undefined,body,'tabView');}}
// 0.9.0.0: painel enxuto. Ficam à vista Meu dia e Ajustes; Cadência, Carteira e Lote aparecem em Mais ▾ (e ficam à vista enquanto uma delas estiver aberta).
const EXTRA_AREAS=['cad','cart','lote','perdas','desemp'];let navMore=false;
const moreBtn=el('button','Mais ▾',nav,'navMore');moreBtn.type='button';moreBtn.setAttribute('aria-expanded','false');moreBtn.title='Cadência, Carteira, Lote, Perdas e Desempenho';
moreBtn.onclick=()=>{if(moreBtn.getAttribute('aria-expanded')!=='true'){navMore=true;syncNav();return;}navMore=false;if(EXTRA_AREAS.includes(areaOf[currentTab]))showTab('day');else syncNav();};
el('style',`.nav{grid-template-columns:repeat(3,minmax(0,1fr))!important}.nav>button{order:3}.nav>button:nth-child(1){order:0}.nav>button:nth-child(5){order:1}.nav>button.navMore{order:2;font-weight:600}.nav>button[hidden]{display:none!important}.nav>button[data-sentinel]::before{content:'⚠ ';color:#b26a00}`,sh);
function syncNav(){const a=areaOf[currentTab];{const open=navMore||EXTRA_AREAS.includes(a);for(const k of EXTRA_AREAS)if(areas[k])areas[k].hidden=!open;const t=open?'Menos ▴':'Mais ▾';if(moreBtn.textContent!==t)moreBtn.textContent=t;moreBtn.setAttribute('aria-expanded',String(open));}if(a)areaLast[a]=currentTab;for(const [k,b] of Object.entries(areas))b.setAttribute('aria-selected',String(k===a));let any=false;for(const s of subnav.children){const on=s.dataset.area===a&&(s.dataset.view!=='review'||currentTab==='review');s.hidden=!on;any=any||on&&s.dataset.view!==currentTab;}subnav.hidden=nav.hidden||!any;}
function syncHoldBadge(){let n=0;try{n=holdEntries().filter(e=>e.blocked).length;}catch{}if(n)areas.mais.dataset.badge=String(n);else delete areas.mais.dataset.badge;areas.mais.title=n?n+' pendência(s) de execução para conferir em Ajustes → Pendências':'';}
const wallet=views.wallet, agenda=views.agenda, scanView=views.scan, reviewView=views.review, config=views.settings;
el('h4','1. Selecione as oportunidades',wallet);wallet.append(count);
// 0.10.3.0: ao lado do Ler Kanban, no topo de todas as abas, com a mesma largura.
const loadAllBtn=btn(top,'Carregar carteira completa',loadFullBoard);loadAllBtn.title='Carrega todos os cards do funil, respeitando os filtros do CRM, e lê o Kanban ao terminar';
top.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr))';top.firstElementChild.classList.add('primary');
el('p','Carregar carteira completa, no topo, carrega filas em paralelo, uma página por vez em cada fila, e lê o Kanban ao terminar. Respeita os filtros do CRM; se aparecer um aviso, feche-o ou autorize nas opções avançadas de Avisos do CRM. Nenhum compromisso é alterado.',wallet,'muted');
const boardBox=el('div',undefined,wallet,'section');el('h4','Seleção direta no Kanban',boardBox);const boardStatus=el('p','0 marcados',boardBox,'counter');const boardToggle=btn(boardBox,'Ativar seleção no Kanban',()=>{if(boardMode){boardMode=false;syncBoardMarks();say('Modo de seleção desativado. Marcações mantidas nesta aba.');return;}ensureBoardIdle();scan();if(!DEFAULTS[pid])throw Error('Abra o Kanban primeiro.');boardMode=true;boardPid=pid;syncBoardMarks();say('Marque as caixas nos cards do próprio CRM.');});boardToggle.classList.add('primary');
const boardTools=el('div',undefined,boardBox,'row');const boardAttend=btn(boardTools,'Atender marcados',startMarked);boardAttend.classList.add('primary');
const boardContinue=btn(boardTools,'Continuar',()=>resumeMarked('resume'));
const boardSkip=btn(boardTools,'Pular este card',()=>resumeMarked('skip'));
const boardRestart=btn(boardTools,'Recomeçar',()=>resumeMarked('restart'));
boardContinue.classList.add('primary');
const boardRead=btn(boardTools,'Ler marcados',readBoardSelection);const boardSend=btn(boardTools,'Enviar para agenda',sendBoardSelection);const boardClear=btn(boardBox,'Limpar marcações do Kanban',()=>{ensureBoardIdle();clearRound(activePipeline());boardSelection.clear();syncBoardMarks();say('Marcações do Kanban limpas; fila de agenda não alterada.');});el('p','Atender marcados abre um card por vez, na ordem em que você marcou. Cada avanço depende do seu clique. A leitura não grava dados. A fila de agenda só recebe pendências elegíveis, após envio explícito. Enviar para perdidos abre a conferência do lote; nada é gravado antes da sua confirmação.',boardBox,'muted');
const quick=btn(wallet,'Minhas pendências',()=>{search.value='';filter.value='pending';ownerFilter.value='mine';render();});quick.classList.add('primary');
wallet.append(frow,ownerFilter.parentElement,execLimit.parentElement,selectTools);
const selectionUI=el('p','0 selecionados',wallet,'counter');
wallet.append(list);list.style.maxHeight='360px';
const next=btn(wallet,'Continuar para agendamento',()=>{if(!selection.size)throw Error('Marque as oportunidades que deseja acompanhar.');showTab('agenda');});next.classList.add('primary');
el('p','Caixas indisponíveis: agenda válida, outro responsável ou leitura ainda necessária. Use Leitura para identificar os responsáveis.',wallet,'muted');
el('h4','2. Configure os agendamentos',agenda);
const back=btn(agenda,'Voltar à seleção',()=>showTab('wallet'));btn(agenda,'Meus sem compromisso',myNoAppointment).title='Junta seus cards sem compromisso do Kanban carregado na fila (até 50)';
agenda.append(planBox);planBox.open=true;planBox.querySelector('summary').hidden=true;
// Preview appears before the authorization / execution controls.
planBox.insertBefore(plList,execBox);plList.style.maxHeight='280px';
const execAction=all('button',execBox).find(b=>b.textContent==='Executar fila planejada');execAction.classList.add('primary');execAction.textContent='Executar lote aprovado';
const preparedBox=el('div',undefined,planBox,'section');planBox.insertBefore(preparedBox,execBox);el('h4','3. Conferir atividades',preparedBox);el('p','O script abre os cards para conferir a atividade exata. Sem gravações nesta etapa.',preparedBox,'muted');
const preflightBtn=btn(preparedBox,'Conferir atividades do lote',prepareBatch);preflightBtn.classList.add('primary');const preparedCount=el('p','',preparedBox,'counter');const preparedList=el('div',undefined,preparedBox);preparedList.style.cssText='display:grid;gap:5px;max-height:340px;overflow:auto';
execConsent.addEventListener('change',refreshPreparedButtons);

const reportBox=el('details',undefined,execBox,'section');const reportTitle=el('summary','Última execução / retomar',reportBox);
const resumeBtn=all('button',execBox).find(b=>b.textContent==='Retomar fila salva');const closeJournalBtn=all('button',execBox).find(b=>b.textContent==='Encerrar fila após revisão manual');
const retryBtn=btn(reportBox,'Revisar os ignorados por falta de confirmação',retryDenied);retryBtn.classList.add('primary');
const reconcileBtn=btn(reportBox,'Conferir item incerto (sem gravar)',()=>executionLock(reconcileVerified));reconcileBtn.classList.add('primary');
reportBox.append(execLine,execDetails,reconcileBtn,resumeBtn,retryBtn,closeJournalBtn);
const approvalBox=el('div',undefined,panel,'section');approvalBox.style.cssText='flex-shrink:0;margin-top:7px;background:#263950;border-color:#e2b969;max-height:45vh;overflow:auto';approvalBox.hidden=true;approvalBox.setAttribute('role','region');approvalBox.setAttribute('aria-label','Confirmação da atividade');
const approvalTitle=el('h4','Confirme a atividade vencida',approvalBox,'warn');const approvalCompany=el('p','',approvalBox);const approvalOld=el('p','',approvalBox,'muted');const approvalNew=el('p','',approvalBox,'good');const approvalNote=el('p','',approvalBox,'muted');el('p','A fila aguarda sua decisão. Confira se a atividade e a nota correspondem ao atendimento.',approvalBox,'muted');
const approvalActions=el('div',undefined,approvalBox,'row');const approveBtn=el('button','Aprovar e continuar',approvalActions,'primary');const skipBtn=el('button','Ignorar este card',approvalActions);const haltBtn=el('button','Parar fila',approvalActions);for(const b of [approveBtn,skipBtn,haltBtn])b.type='button';panel.insertBefore(approvalBox,body);
// The same notification settings serve both scanning and execution. They remain inside body for execution locks.
const notices=el('details',undefined,agenda,'section');el('summary','Avisos do CRM · opções avançadas',notices);notices.append(popupLabel,popupCap.parentElement);
agenda.insertBefore(notices,planBox);notices.open=false;
el('h4','Leitura dos cards',scanView);scanView.append(scanBox);scanBox.querySelector('h4').hidden=true;
const reset=all('button',scanBox).find(b=>b.textContent==='Reiniciar leituras deste funil');const advancedRead=el('details',undefined,scanBox,'section');el('summary','Avançado · reiniciar leituras',advancedRead);advancedRead.append(reset);
const readButton=batchRow.firstElementChild;readButton.classList.add('primary');
el('h4','Revisão individual',reviewView);el('p','Selecione uma empresa em Carteira para revisar dados, preparar um perdimento ou preencher um compromisso individual.',reviewView,'muted');btn(reviewView,'Voltar à carteira',()=>showTab('wallet'));reviewView.append(detail);
el('h4','Critérios e configurações',config);config.append(settings,intro);settings.open=true;settings.querySelector('summary').hidden=true;
const size=el('button','Ampliar',head);size.type='button';size.style.flex='0 0 auto';size.onclick=()=>{const wide=panel.classList.toggle('wide');size.textContent=wide?'Compactar':'Ampliar';};head.insertBefore(size,toggle);
function showTab(k){if(!views[k])return;currentTab=k;for(const [key,v] of Object.entries(views)){v.hidden=key!==k;tabs[key].setAttribute('aria-selected',String(key===k));}syncNav();syncHoldBadge();if(k==='scan')scanView.insertBefore(notices,scanBox);else if(k==='agenda')agenda.insertBefore(notices,planBox);else if(k==='san'){sanView.insertBefore(notices,sanConfig);sanRenderResults();sanRefresh();}else if(k==='holds')renderHolds();else if(k==='day'){dayRender();}else if(k==='cad'){cadTabRender();}else if(k==='resched'&&rbUI){views.resched.append(notices);rbRender();}else if(k==='wallet')ffRefresh();else if(k==='perdlote'&&plUI){views.perdlote.append(notices);plRender();}body.scrollTop=0;}
function updateSelectionUI(){syncBoardMarks();selectionUI.textContent=`${selection.size} selecionados de até ${execLimit.value} · ${plan.length} na prévia`;next.disabled=selection.size===0;}
function refreshExecutionUI(){const pending=journal&&journal.items.some(x=>!['done','skipped'].includes(x.status));const current=journal&&journal.pipeline===pid;reportTitle.textContent=pending?'Fila anterior pendente · revisar ou retomar':'Última execução · detalhes';resumeBtn.hidden=!!journal?.restored||!pending||!current||journal?.mode==='quick_followup';resumeBtn.disabled=!!(journal&&journal.items.some(x=>!['pending','done','skipped'].includes(x.status)));resumeBtn.title=resumeBtn.disabled?'Confira a operação incerta no CRM antes de encerrar a fila.':'Retomar itens pendentes';closeJournalBtn.hidden=!journal;const uncertain=current?journal.items.filter(x=>!['pending','done','skipped'].includes(x.status)):[];reconcileBtn.hidden=!!journal?.restored||uncertain.length!==1||!recoverableProof(uncertain[0]);reconcileBtn.disabled=scanning;const recoverable=current&&!pending?journal.items.filter(retryableDenied).length:0;retryBtn.hidden=!recoverable;retryBtn.textContent='Revisar '+recoverable+' ignorados';if(pending||recoverable)reportBox.open=true;refreshPreparedButtons();}
// Separate, non-writing selection for future sanitation actions; scheduling retains its original guardrails.
function ensureBoardIdle(){if(scanning||busy||resultRunning||drawer()||hasOtherModal())throw Error('Feche o card ou formulário e aguarde a operação em andamento.');}
function cardMarkId(c){const a=one('a.crm360-card-title.crm360-kanban-card-title',c),sig=all('.crm360-card-task-signal',c);const keys=[...new Set([c.getAttribute('data-opportunity-id'),a?.getAttribute('data-crm360-open-opportunity'),...sig.map(x=>x.getAttribute('data-opportunity-id'))].map(id).filter(Boolean))];return keys.length===1?keys[0]:'';}
function liveMarkMap(){const board=paginationBoard(),out=new Map(),duplicates=new Set();if(!board)return out;for(const c of paginationCards(board)){const k=cardMarkId(c);if(!k)continue;if(out.has(k))duplicates.add(k);else out.set(k,c);}for(const k of duplicates)out.delete(k);return out;}
function syncBoardMarks(){
 const current=activePipeline();if(boardPid&&boardPid!==current){boardSelection.clear();boardMode=false;boardPid='';}
 // 0.8.14.0: uma única leitura dos cards por sincronização, reaproveitada pelo destaque de vencidos e pelas etapas do saneamento.
 let live=null;const getLive=()=>live||(live=liveMarkMap());
 const map=boardMode&&DEFAULTS[current]&&current===boardPid?getLive():new Map();
 const enabled=boardMode&&current===boardPid&&!scanning&&!busy&&!drawer()&&!hasOtherModal();
 for(const host of all('[data-sphubs-board-mark]')){const card=host.closest('.crm360-card.crm360-kanban-card');const key=host.getAttribute('data-sphubs-board-mark');if(!boardMode||map.get(key)!==card){host.remove();}}
 for(const [k,c] of map){
  let host=one('[data-sphubs-board-mark]',c);
  if(!host){host=el('div',undefined);host.setAttribute('data-sphubs-board-mark',k);host.style.cssText='display:flex;align-items:center;gap:6px;padding:3px 6px;margin:2px 0 4px;border:1px solid #91a4b5;border-radius:5px;background:#eaf0f7;color:#22374c;font:12px/1.35 Arial,sans-serif;cursor:default;';host.draggable=false;
   const lab=el('label',undefined,host);lab.style.cssText='display:flex;align-items:center;gap:5px;margin:0;cursor:pointer;';const cb=el('input',undefined,lab);cb.type='checkbox';cb.style.cssText='margin:0;width:15px;height:15px;accent-color:#326c9d;cursor:pointer;';cb.setAttribute('aria-label','Marcar oportunidade '+k+' no SPHubs');lab.append(document.createTextNode('Selecionar'));const mark=el('span','',host);mark.style.cssText='margin-left:auto;font-size:11px';
   for(const ev of ['click','dblclick','pointerdown','pointerup','mousedown','mouseup','touchstart','touchend','keydown','keyup','change'])host.addEventListener(ev,e=>e.stopPropagation());host.addEventListener('dragstart',e=>{e.preventDefault();e.stopPropagation();});
   cb.addEventListener('change',()=>{try{ensureBoardIdle();if(!boardMode||activePipeline()!==boardPid||liveMarkMap().get(k)!==c)throw Error('Card mudou. Marque novamente.');if(cb.checked){if(boardSelection.size>=BOARD_MAX)throw Error('Limite de '+BOARD_MAX+' marcações atingido.');boardSelection.add(k);}else boardSelection.delete(k);sanInvalidate();syncBoardMarks();}catch(e){cb.checked=boardSelection.has(k);say(e.message);}});
   c.prepend(host);
  }
  const cb=one('input[type=checkbox]',host),mark=one('span',host);const checked=boardSelection.has(k);if(cb){if(cb.checked!==checked)cb.checked=checked;if(cb.disabled===enabled)cb.disabled=!enabled;}if(host.dataset.sphubsChecked!==String(checked)){host.dataset.sphubsChecked=String(checked);host.style.background=checked?'#c9e1fa':'#eaf0f7';host.style.borderColor=checked?'#326c9d':'#91a4b5';}if(mark){const text=selection.has(k)?'Na agenda':checked?'Marcado':'';if(mark.textContent!==text)mark.textContent=text;}
 }
 const active=boardPid===current&&DEFAULTS[current];const n=active?boardSelection.size:0;const ready=active?rows.filter(r=>boardSelection.has(r.id)&&planEligible(r)).length:0;const hidden=boardMode?[...boardSelection].filter(k=>!map.has(k)).length:0;
 try{applyDueFocus(getLive);}catch{}
 boardStatus.textContent=`${n} marcados · ${ready} elegíveis para agenda${hidden?' · '+hidden+' não visíveis':''}`;boardToggle.textContent=boardMode?'Desativar seleção no Kanban':'Ativar seleção no Kanban';boardToggle.disabled=scanning||busy;boardAttend.disabled=!n||scanning||busy||cardMoving;boardRead.disabled=boardSend.disabled=!n||scanning||busy;boardClear.disabled=!n||scanning||busy;sanColumns(getLive);sanRefresh();
 roundOptions();
}
function checkedBoardSelection(){ensureBoardIdle();if(!DEFAULTS[boardPid]||activePipeline()!==boardPid||!boardSelection.size)throw Error('Marque cards no funil atual.');const keys=new Set(boardSelection),live=liveMarkMap();if([...keys].some(k=>!live.has(k)))throw Error('Há marcações não visíveis ou IDs ambíguos. Revele os cards ou limpe as marcações.');scan();if([...keys].some(k=>!rows.some(r=>r.id===k)))throw Error('Cards marcados não localizados de forma única.');return keys;}
async function readBoardSelection(){const keys=checkedBoardSelection();if(!navigator.locks?.request)throw Error('Bloqueio entre abas indisponível.');await executionLock(async lock=>{if(!lock)throw Error('Outra aba está executando uma operação.');ensureBoardIdle();if(activePipeline()!==boardPid||[...keys].some(k=>!boardSelection.has(k)||!liveMarkMap().has(k)))throw Error('Seleção mudou.');showTab('scan');await batchRead(keys);});}
function sendBoardSelection(){const keys=checkedBoardSelection(),chosenRows=rows.filter(r=>keys.has(r.id));const eligible=chosenRows.filter(planEligible);if(eligible.length!==keys.size)throw Error(`${keys.size-eligible.length} marcados não elegíveis. Leia os responsáveis e desmarque agenda válida, outros responsáveis ou pendências não confirmadas.`);if(!validBatchSize(keys.size,+execLimit.value))throw Error('Aumente o limite do lote ou reduza a seleção.');if(selection.size&&([...selection].some(k=>!keys.has(k))||selection.size!==keys.size))throw Error('Já existe outra seleção na agenda. Limpe a fila de compromissos antes de enviar a nova.');if(priorPending())throw Error('Existe execução anterior pendente. Resolva-a antes de enviar outro lote.');selection.clear();for(const k of keys)selection.add(k);invalidatePlan();render();showTab('agenda');say(`${selection.size} marcados enviados à agenda. Configure e confira o lote; nenhuma gravação realizada.`);}
// Only observe native board mutations; our own controls never trigger a refresh loop.
// 0.8.14.0: o CRM atualiza os cards do Kanban (sinal da agenda, redesenho, Carregar mais). A sincronização só roda quando há algo
// do Gerenciador desenhado no Kanban (seleção ativa ou destaque de vencidos), ignora as próprias caixas Selecionar e, com a aba
// em segundo plano, espera a aba voltar para sincronizar uma vez.
let boardSyncLate=false;
function boardNeedsSync(){return boardMode||!!boardPid&&!!rbUI?.dueFocus?.checked;}
function boardSyncNow(){boardSyncLate=false;try{syncBoardMarks();}catch(e){say('Seleção Kanban: '+e.message);}}
const boardObserver=new MutationObserver(records=>{if(!boardNeedsSync())return;if(!records.some(r=>{const t=r.target.nodeType===1?r.target:r.target.parentElement;if(t?.closest('#sphubs-carteira-v02,[data-sphubs-board-mark]'))return false;if(r.type==='attributes')return !!t?.closest('#crm360-kanban-board,#crm360-pipeline-select');const nodes=[...r.addedNodes,...r.removedNodes];if(nodes.length&&nodes.every(n=>n.nodeType===1&&n.matches('[data-sphubs-board-mark]')))return false;return nodes.some(n=>n.nodeType===1)||!!t?.closest('#crm360-kanban-board');}))return;clearTimeout(boardTimer);boardTimer=setTimeout(()=>{if(document.hidden){boardSyncLate=true;return;}boardSyncNow();},180);});
// Diagnostic module: passive DOM inspection only. No CRM clicks, requests, changes or persistence.
const diagView=views.diag;diagView.append(diagExportBtn);diagExportBtn.classList.add('primary');
el('p','Shadow Mode ativo: a nova confirmação é apenas observacional. O fluxo de gravação, conclusão e verificação continua igual ao da v0.6.8.1. Exporte o resumo após cada atendimento para comparar as provas.',diagView,'muted');
const diagBox=el('div',undefined,diagView,'section');el('h4','Diagnóstico de saneamento',diagBox);
el('p','Somente leitura. Abra um card manualmente, escolha o tipo de captura e abra o campo correspondente. Com o mouse sobre o controle, pressione Alt + Shift + D. Não é necessário selecionar outra opção nem salvar.',diagBox,'muted');
const diagKind=field(diagBox,'Tipo de captura','select',[['base','Card aberto · visão geral'],['owner','Responsável · lista aberta'],['tags','Tags · lista aberta'],['stage','Etapa do funil · lista aberta'],['queue','Fila · lista aberta'],['alert','Aviso do CRM (se aparecer)']]);
const diagStatus=el('p','0 capturas · desativado',diagBox,'counter');
let diagArmed=false,diagHover=null;const diagRecords=[];
const diagToggle=btn(diagBox,'Ativar captura técnica',()=>{if(scanning||busy)throw Error('Aguarde a operação atual.');diagArmed=!diagArmed;diagHover=null;diagRefresh();say(diagArmed?'Diagnóstico ativo. Abra o campo no CRM e pressione Alt + Shift + D.':'Diagnóstico desativado.');});diagToggle.classList.add('primary');
const diagCaptureBtn=btn(diagBox,'Registrar tela atual (sem alterar)',()=>diagCapture());
const diagLog=el('div',undefined,diagBox);diagLog.style.cssText='display:grid;gap:5px;max-height:240px;overflow:auto';
btn(diagBox,'Limpar capturas',()=>{diagRecords.length=0;diagRefresh();say('Capturas locais limpas.');});
el('p','Use Baixar diagnóstico único no topo. Inclui apenas o resumo das capturas desta página, sem nomes ou valores dos campos.',diagBox,'muted');
