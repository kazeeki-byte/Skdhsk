// 0.9.0.0: Sentinela do CRM. Confere, só olhando a página, os encaixes do CRM de que o Gerenciador depende.
// Quando o CRM muda um deles, avisa no card e no painel em vez de travar no meio de uma gravação. Não clica, não consulta e não grava nada.
const SENTINEL=[
 ['kanban','#crm360-kanban-board','Quadro do Kanban','seleção, vencidos e lote'],
 ['kanban','.crm360-card-task-signal','Sinal de agenda nos cards','vencidos e leitura da agenda',()=>!!document.querySelector('#crm360-kanban-board .crm360-card')],
 // As janelas e as funções da Central só existem depois que o CRM abre o primeiro card da página.
 ['kanban','#crm360-modal-postpone #crm360-postpone-date','Janela Reagendar','reagendar compromisso',()=>!!window.crm360CenterState?.centerBooted],
 ['kanban','#crm360-modal-lost','Janela Perdido','marcar perdido',()=>!!window.crm360CenterState?.centerBooted],
 ['kanban',()=>typeof window.Crm360Occ?.resetOpportunityCenterDirtyAfterActivitySave==='function','Limpeza do card após Reagendar','fechar o Reagendar sem prender o card',()=>!!window.crm360CenterState?.centerBooted],
 ['card','header.crm360-center-header','Cabeçalho do card','faixa do SPHubs no card'],
 ['card','#crm360-occ-edit-form','Formulário do card','Assumir card e tag'],
 ['card','#crm360-occ-tag-select','Lista de tags','Assumir card e Corrigir minha tag'],
 ['card','#crm360-occ-interaction-form','Formulário de atendimento','registrar resultado e cadência'],
 ['card','#crm360-occ-next-date','Data do próximo compromisso','agendar pela cadência'],
 ['card',d=>!!d.querySelector('.crm360-center-owner-row')||window.crm360CenterState?.bootstrap?.opportunity?.owner_id!==undefined,'Responsável do card','reconhecer os seus cards'],
 ['card',()=>!!window.crm360CenterState?.bootstrap?.opportunity,'Dados do card no CRM','leitura do card e do contrato'],
];
const sentinel={missing:[],seen:new Map(),checked:0,at:0,card:'',cardSince:0};
// <pure:sentinel> 0.9.1.0: regra da Sentinela sem DOM, testada em tests/unit.cjs.
// Cada encaixe tem um identificador estável (onde:rótulo). Antes, a mudança era detectada com missing.join('|') sobre objetos,
// que vira "[object Object]|…": trocar um ausente por outro com a mesma quantidade não atualizava o aviso do card nem o mini.
const sentinelId=x=>Array.isArray(x)?x[0]+':'+x[2]:x.id||x.where+':'+x.label;
const sentinelSig=list=>list.map(sentinelId).sort().join('|');
function sentinelStep(prev,list,{now,kanban,card,probe}){
 const st={...prev,seen:new Map(prev.seen)};
 if(card!==st.card){st.card=card;st.cardSince=now;}
 // O card precisa estar aberto há 3 s: o CRM monta a Central aos poucos.
 const cardReady=!!card&&now-st.cardSince>=3000;
 const miss=new Set();let checked=0;
 for(const x of list){
  if(x[0]==='kanban'&&!kanban||x[0]==='card'&&!cardReady)continue;
  // probe devolve null quando o encaixe ainda não deve existir (CRM sem o primeiro card aberto): não conta.
  const ok=probe(x);if(ok===null)continue;
  checked++;if(!ok)miss.add(sentinelId(x));
 }
 // Só avisa depois de duas conferências seguidas, para não acusar um redesenho passageiro.
 const confirmed=new Set();
 for(const k of miss){const n=(st.seen.get(k)||0)+1;st.seen.set(k,n);if(n>=2)confirmed.add(k);}
 for(const k of [...st.seen.keys()])if(!miss.has(k))st.seen.delete(k);
 st.missing=list.filter(x=>confirmed.has(sentinelId(x))).map(x=>({id:sentinelId(x),where:x[0],label:x[2],impact:x[3]}));
 st.checked=checked;st.at=now;st.changed=sentinelSig(st.missing)!==sentinelSig(prev.missing);
 return st;
}
// </pure:sentinel>
function sentinelCheck(){
 const d=drawer(),now=Date.now(),kanban=/\/crm_kanban360\/kanban/.test(location.pathname);
 const card=d?(quickContext()?.r?.id||'?'):'';
 const probe=([where,test,,,cond])=>{
  try{if(cond&&!cond())return null;}catch{return null;}
  // Um seletor que dá erro conta como ausente: é justamente o que a Sentinela precisa mostrar.
  try{return typeof test==='function'?!!test(d):!!(where==='card'?d.querySelector(test)||document.querySelector(test):document.querySelector(test));}catch{return false;}
 };
 const st=sentinelStep(sentinel,SENTINEL,{now,kanban,card,probe});
 const changed=st.changed;delete st.changed;Object.assign(sentinel,st);
 if(changed){sentinelRender();try{quickSync();}catch(e){fault('diagnostico','sentinela','aviso_card','visual',e);}try{syncMini();}catch{}}
 return sentinel.missing;
}
function sentinelText(where){
 const list=sentinel.missing.filter(x=>!where||x.where===where);
 if(!list.length)return '';
 return '⚠ O CRM mudou ('+list.map(x=>x.label).join(', ')+'). Evite por enquanto: '+[...new Set(list.map(x=>x.impact))].join(', ')+'. Detalhes em Ajustes → Diagnóstico.';
}
const sentinelBox=el('div',undefined,diagView,'section');diagView.insertBefore(sentinelBox,diagBox);
el('h4','Compatibilidade com o CRM',sentinelBox);
const sentinelStatus=el('p','',sentinelBox,'counter');sentinelStatus.setAttribute('role','status');
const sentinelList=el('div',undefined,sentinelBox);sentinelList.style.cssText='display:grid;gap:3px';
const faultLine=el('p','',sentinelBox,'muted');
// 0.9.3.0: histórico comercial. A conferência lê os eventos gravados neste navegador e confere a estrutura de cada um.
const evLine=el('p','',sentinelBox,'muted');evLine.dataset.sphubsEventos='';
const evAuditOut=el('p','',sentinelBox,'muted');evAuditOut.hidden=true;
btn(sentinelBox,'Conferir histórico comercial',async()=>{
 evAuditOut.hidden=false;evAuditOut.textContent='Conferindo…';
 try{const a=await evAudit();evAuditOut.textContent=a.total?a.valid+' de '+a.total+' eventos íntegros · '+a.cards+(a.cards===1?' card':' cards')+' · '+Object.entries(a.byType).map(([t,n])=>t.replace(/_/g,' ')+' '+n).join(' · ')+(a.invalid?' · ⚠ '+a.invalid+' com problema ('+Object.keys(a.bad).join(', ')+')':''):'Nenhum evento gravado ainda neste navegador.';}
 catch(e){evAuditOut.textContent='Não consegui ler o histórico comercial: '+faultHint(e);fault('eventos','conferir','ler','operacional',e);}
});
btn(sentinelBox,'Conferir agora',()=>{sentinel.seen.clear();sentinelCheck();sentinelCheck();sentinelRender();say(sentinel.missing.length?sentinelText():'Todos os encaixes conferidos estão no lugar.');});
el('p','O Gerenciador confere sozinho, a cada 4 s, os pontos do CRM de que depende: o quadro e as janelas no Kanban e, com um card aberto, o cabeçalho, as tags, o responsável e os formulários. Só olha a página.',sentinelBox,'muted');
function sentinelRender(){
 const n=sentinel.missing.length;
 sentinelStatus.textContent=n?n+(n===1?' encaixe do CRM mudou':' encaixes do CRM mudaram'):sentinel.at?'Tudo no lugar · '+sentinel.checked+' pontos conferidos às '+new Date(sentinel.at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):'Aguardando a primeira conferência.';
 sentinelStatus.dataset.kind=n?'warn':'';
 sentinelList.replaceChildren();
 for(const x of sentinel.missing)el('p','✖ '+x.label+' · afeta '+x.impact+' ('+(x.where==='card'?'card aberto':'Kanban')+')',sentinelList,'muted');
 if(n)areas.mais.dataset.sentinel='1';else delete areas.mais.dataset.sentinel;
 // 0.9.1.0: resumo do registro central de falhas. O detalhe vai no diagnóstico único.
 {const fl=faultList(),c=fl.filter(x=>x.cat==='critica').length,t=fl.length?fl.length+(fl.length===1?' tipo de falha registrado':' tipos de falha registrados')+(c?' · '+c+(c===1?' crítica':' críticas'):'')+' · detalhes no diagnóstico único':'Nenhuma falha registrada.';if(faultLine.textContent!==t)faultLine.textContent=t;}
 {const t=evLineText();if(evLine.textContent!==t)evLine.textContent=t;}
}
// 0.9.1.0: com a aba em segundo plano a Sentinela não confere; ao voltar, a próxima volta (até 4 s) confere de novo.
setInterval(()=>{if(document.hidden)return;try{sentinelCheck();if(!body.hidden&&currentTab==='diag')sentinelRender();}catch(e){fault('diagnostico','sentinela','conferir','operacional',e);}},4000);
setTimeout(()=>{try{sentinelCheck();sentinelRender();}catch{}},1500);
function diagRefresh(){diagStatus.textContent=`${diagRecords.length} capturas · ${diagArmed?'ativo':'desativado'}`;diagToggle.textContent=diagArmed?'Desativar captura técnica':'Ativar captura técnica';diagCaptureBtn.disabled=!diagArmed;diagLog.replaceChildren();for(const [i,r] of diagRecords.entries())el('p',`${i+1}. ${r.kind} · ${r.controls} controles · ${r.menus} menus${r.drawerOpen?' · card aberto':''}`,diagLog,'muted');}
const diagWords={owner:/respons[aá]vel|assignee|assigned|staff|owner/i,tags:/\btags?\b|tag[_-]|[_-]tag|etiqueta/i,stage:/etapa|est[aá]gio|stage|status do lead/i,queue:/\bfila\b|queue|pipeline|funil/i,save:/salvar altera[cç][oõ]es|salvar|save|cancelar|cancel/i};
function diagHint(e){if(!e)return '';const parts=[e.id,e.getAttribute('name'),e.getAttribute('class'),e.getAttribute('aria-label'),e.getAttribute('title'),e.getAttribute('data-id'),e.getAttribute('data-field')];if(e.labels)for(const l of e.labels)parts.push(l.textContent);for(let n=e,i=0;n&&i<3;n=n.parentElement,i++){parts.push(n.id,n.getAttribute('class'));for(const l of [...n.children].filter(c=>c.tagName==='LABEL'))parts.push(l.textContent);const p=n.previousElementSibling;if(p?.tagName==='LABEL')parts.push(p.textContent);}if(e.matches('button,a,[role="button"]'))parts.push(norm(e.textContent).slice(0,120));return parts.join(' ');}
function diagGroups(e){const h=diagHint(e);return Object.entries(diagWords).filter(([,re])=>re.test(h)).map(([k])=>k);}
function diagCapture(){if(!diagArmed)throw Error('Ative a captura técnica primeiro.');if(scanning||busy)throw Error('Aguarde a operação atual.');if(diagRecords.length>=30)throw Error('Limite de 30 capturas. Exporte e limpe antes de continuar.');const k=diagKind.value,d=drawer(),a=alertDialogs(),hover=diagHover?.isConnected?diagHover:null;const current=activePipeline();if(!DEFAULTS[current])throw Error('Abra Comercial ou Renovações.');if(!d&&k!=='alert'&&k!=='queue')throw Error('Abra um card no CRM antes de capturar.');
 let controls=0;const roots=d?[d]:[];if(k==='alert')roots.push(...a);if(k==='queue'&&!d){const b=paginationBoard();if(b)roots.push(b);}
 for(const r of roots){const candidates=all('select,button,input,textarea,[role="button"],[role="combobox"],a[data-toggle],a[data-action],.crm360-stage-node',r);for(const e of candidates){if(controls>=180)break;if(e.closest('[data-sphubs-board-mark]'))continue;const groups=diagGroups(e);const focusRelated=hover&&(e===hover||e.contains(hover)||hover.contains(e));if(!groups.length&&!focusRelated&&e.tagName!=='SELECT'&&!(k==='alert'&&e.tagName==='BUTTON'))continue;controls++;}}
 const menuCandidates=all('[role="listbox"], [role="menu"], .dropdown-menu.show, .dropdown-menu.open, .bootstrap-select.open .dropdown-menu, .bootstrap-select.show .dropdown-menu, .select2-results, .choices__list--dropdown.is-active, .selectize-dropdown, .ts-dropdown').filter(e=>alertVisible(e)&&!e.closest('#sphubs-carteira-v02')&&!e.closest('[data-sphubs-board-mark]'));
 diagRecords.push({kind:k,pipelineId:current,at:new Date().toISOString(),drawerOpen:!!d,ownerCategory:d?ownerOf(d):undefined,controls,menus:menuCandidates.length});diagRefresh();say(`Diagnóstico ${diagRecords.length} registrado · ${k} · nenhuma alteração realizada.`);}
// Track pointer only while armed. Keyboard capture does not click, focus or mutate any CRM control.
document.addEventListener('pointerover',e=>{if(!diagArmed)return;const t=e.target;if(t instanceof Element&&!t.closest('#sphubs-carteira-v02,[data-sphubs-board-mark]'))diagHover=t;},{passive:true,capture:true});
document.addEventListener('keydown',e=>{if(!diagArmed||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!=='KeyD'||e.repeat)return;e.preventDefault();e.stopPropagation();try{diagCapture();}catch(err){say('Diagnóstico: '+err.message);}},true);
diagRefresh();

