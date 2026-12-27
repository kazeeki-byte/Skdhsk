// 0.8.13.0: painéis novos do card (Atendimento WhatsApp à esquerda e Assistente Comercial à direita) começam recolhidos,
// para o card ficar como antes. Só clica nos botões de recolher do próprio CRM; nada é gravado. Se você abrir um deles
// (Atender pelo WhatsApp, Expandir, a seta do assistente), ele fica aberto até trocar de card. Por alguns segundos depois
// de abrir o card, recolhe de novo se o CRM reabrir sozinho (o WhatsApp reabre ao terminar de conectar).
// 0.8.13.1: o CRM redesenha o card depois de registrar uma atividade e reabre os painéis com o estado trocado (a tela parecia
// congelada até clicar em Atender pelo WhatsApp). Agora cada redesenho do card arma de novo o recolher por 12 s; se o WhatsApp
// ficou pela metade ("Preparando atendimento…" parado, ou coluna aberta sem o painel) por mais de 1,2 s, clica em Atender pelo WhatsApp para o CRM se acertar e recolhe em seguida.
// A seta do Assistente é clicada até a coluna e a seta concordarem (recolhida).
// 0.8.14.0: recolhe no quadro seguinte a cada mudança do card, sem esperar o CRM parar de mexer (antes podia levar até 0,75 s).
// Entre dois cliques no mesmo painel espera 350 ms, para a seta do Assistente (que alterna) não reabrir antes de o CRM atualizar.
const panelFold={card:'',ws:null,until:0,userWa:false,userAssist:false,waClicks:0,iaClicks:0,resets:0,waAt:0,iaAt:0};let panelFoldFrame=0;
function panelFoldCard(d){const ids=drawerIdentity(d);if(ids.length===1)return ids[0];try{return id(new URL(location.href).searchParams.get('opportunity_id'))||'';}catch{return '';}}
function panelFoldArm(){panelFold.until=Date.now()+12000;panelFold.since=Date.now();panelFold.waEl=null;panelFold.iaEl=null;panelFold.userWa=false;panelFold.userAssist=false;panelFold.waClicks=0;panelFold.iaClicks=0;panelFold.resets=0;panelFold.stuckSince=0;}
// 0.9.6.0: o CRM passou a ter dois botões Atender pelo WhatsApp no card (o do cabeçalho e outro escondido na barra de ações).
// Com dois, o Gerenciador não achava "o" botão e o WhatsApp ficava em "Preparando atendimento…". Agora usa o do cabeçalho
// visível ou, sem ele, o único visível e habilitado.
function panelFoldAttend(d){const v=all('[data-crm360-zpro-attend]',d).filter(x=>!x.disabled&&visible(x));return v.find(x=>x.matches('.crm360-zpro-header-wa-btn'))||(v.length===1?v[0]:null);}
function panelFoldSync(){
 const d=drawer();if(!d){panelFold.card='';panelFold.ws=null;return;}
 const k=panelFoldCard(d);if(!k)return;
 const ws=one('#crm360-occ-workspace',d);
 if(k!==panelFold.card||ws!==panelFold.ws){panelFold.card=k;panelFold.ws=ws;panelFoldArm();}
 // 0.9.6.2: com uma leitura longa em andamento (Desempenho, Perdas, Renovações) o CRM demora a montar os painéis do card e
 // eles chegavam depois dos 12 s. Agora o prazo conta a partir de quando cada painel aparece (ou é trocado pelo CRM) e,
 // enquanto o card ainda carrega, a vigia continua por até 60 s desde a abertura.
 const waEl=one('#crm360-zpro-att-root',d)||one('#crm360-occ-wa-placeholder',d),iaEl=one('#crm360-occ-assist-toggle',d),now=Date.now();
 if(ws&&(waEl&&waEl!==panelFold.waEl||iaEl&&iaEl!==panelFold.iaEl)){if(waEl)panelFold.waEl=waEl;if(iaEl)panelFold.iaEl=iaEl;panelFold.until=Math.max(panelFold.until,now+12000);}
 if(now>panelFold.until&&now-panelFold.since<60000&&(!ws||!waEl||!iaEl||busyInside(d)))panelFold.until=now+1500;
 if(now>panelFold.until||!ws)return;
 if(!panelFold.userWa&&panelFold.waClicks<8){
  const root=one('#crm360-zpro-att-root',d),open=!!root&&root.classList.contains('is-open');
  const colOpen=ws.classList.contains('is-wa-open')||!!ws.closest('.crm360-occ-wa-open');
  const collapse=open&&one('[data-zpro-collapse]',root);
  if(collapse&&!collapse.disabled&&Date.now()-panelFold.waAt>=350){panelFold.waClicks++;panelFold.waAt=Date.now();collapse.click();}
  // Travado: coluna aberta sem o painel, ou o aviso "Preparando atendimento…" sem painel e sem a coluna recolhida.
  const stuck=!open&&(colOpen||!ws.classList.contains('is-wa-collapsed')&&!!one('#crm360-occ-wa-placeholder',ws));
  if(!stuck)panelFold.stuckSince=0;else if(!panelFold.stuckSince)panelFold.stuckSince=Date.now();
  else if(Date.now()-panelFold.stuckSince>=1200&&panelFold.resets<2){const at=panelFoldAttend(d);if(at){panelFold.resets++;panelFold.waClicks++;panelFold.waAt=Date.now();panelFold.stuckSince=0;at.click();}}
 }
 if(!panelFold.userAssist&&panelFold.iaClicks<4){const t=one('#crm360-occ-assist-toggle',d);if(t&&!t.disabled&&Date.now()-panelFold.iaAt>=350&&(t.getAttribute('aria-expanded')!=='false'||!ws.classList.contains('is-assist-collapsed'))){panelFold.iaClicks++;panelFold.iaAt=Date.now();t.click();}}
}
document.addEventListener('click',e=>{if(!e.isTrusted||!panelFold.card)return;const t=e.target?.closest?.('button,a,[role=button]');if(!t||!t.closest('#crm360-opp-center-overlay')||t.closest('[data-sphubs-result],.sphubs-result'))return;
 // A escolha da pessoa vale desde o clique. Só depois dele, com o computador ocupado, o recolher automático passava na frente e fechava o que ela abriu.
 if(t.matches('#crm360-occ-assist-toggle')){panelFold.userAssist=t.getAttribute('aria-expanded')!=='true';setTimeout(()=>{panelFold.userAssist=t.getAttribute('aria-expanded')==='true';},0);}
 else if(t.matches('[data-zpro-collapse]'))panelFold.userWa=false;
 else if(t.matches('[data-crm360-zpro-attend],[data-zpro-expand],[data-zpro-phone],.crm360-zpro-phone-link'))panelFold.userWa=true;},true);
try{window.jQuery?.(document).on('crm360:opportunity-center:loaded crm360:opportunityCenterLoaded crm360OpportunityCenterLoaded',()=>{panelFoldArm();setTimeout(panelFoldSync,50);setTimeout(panelFoldSync,600);});}catch{}
// 0.8.14.0: Reagendar do próprio CRM deixava o card preso. Ao abrir Reagendar, o CRM abre o bloco "Programar próximo passo" em modo
// de edição do compromisso (scheduleEditMode) e, depois de reagendar ou cancelar, não desfaz: o card fica com "alterações não salvas",
// o bloco aberto e as rotinas do Gerenciador recusam o card. Quando a janela Reagendar fecha, o Gerenciador espera o CRM terminar e,
// se o formulário de interação está vazio (nada digitado, nenhum anexo), chama a limpeza do próprio CRM usada depois de registrar
// uma atividade (Crm360Occ.resetOpportunityCenterDirtyAfterActivitySave). Com algo digitado, não mexe. Não envia nada ao CRM.
const postponeFix={until:0,timer:0,resets:0};
function postponeFormEmpty(){const f=one('#crm360-occ-interaction-form');if(!f)return false;if(all('input[type=file]',f).some(i=>i.files?.length))return false;return all('textarea,input',f).filter(i=>!['hidden','button','submit','reset','search','date','time','file','checkbox','radio'].includes(i.type)).every(i=>!String(i.value||'').trim());}
function postponeFixRun(){
 clearTimeout(postponeFix.timer);postponeFix.timer=0;if(Date.now()>postponeFix.until)return;
 const s=window.crm360CenterState,api=window.Crm360Occ;if(!s||typeof api?.resetOpportunityCenterDirtyAfterActivitySave!=='function')return;
 if(all('#crm360-modal-postpone.in,#crm360-modal-postpone.show').length)return;
 if(s.processing||s.saving||!occIdle()){postponeFix.timer=setTimeout(postponeFixRun,250);return;}
 if(scanning||busy||quickRunning||followRunning||resultRunning)return;
 if(s.scheduleEditMode!==true||!postponeFormEmpty())return;
 try{api.resetOpportunityCenterDirtyAfterActivitySave();postponeFix.resets++;}catch(e){fault('crm','reagendar','limpar_card','operacional',e);}
}
// 0.8.14.0: a janela Reagendar do CRM às vezes abre com hoje às 09:00 em vez da data do compromisso clicado (o cabeçalho
// "Próxima ação" chega com data-due-date vazio). Ao abrir, o Gerenciador confere com o compromisso que o CRM marcou para
// reagendar (crm360CenterState.pendingActivityId): data e hora vêm do item do histórico desse compromisso ou, se for a próxima
// ação, do texto do cabeçalho. Se a janela veio diferente, corrige os dois campos e avisa na própria janela. Não salva nada.
function postponeDueOf(actId){
 const k=id(actId);if(!k)return null;
 for(const e of all('#crm360-opp-center-overlay [data-activity-id="'+k+'"][data-due-date]')){const d=e.getAttribute('data-due-date')||'',t=(e.getAttribute('data-due-time')||'').slice(0,5);if(/^\d{4}-\d{2}-\d{2}$/.test(d)&&/^\d{2}:\d{2}$/.test(t))return {date:d,time:t};}
 const n=one('#crm360-opp-center-overlay .crm360-occ-next[data-activity-id="'+k+'"]'),m=n&&/(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/.exec(n.innerText||'');
 return m?{date:m[3]+'-'+m[2]+'-'+m[1],time:m[4]+':'+m[5]}:null;
}
function postponePrefillCheck(modal,fresh){
 if(fresh)for(const h of all('[data-sphubs-postpone-hint]',modal))h.remove();
 if(scanning||busy||quickRunning||followRunning||resultRunning)return;
 const due=postponeDueOf(window.crm360CenterState?.pendingActivityId);const date=one('#crm360-postpone-date',modal),time=one('#crm360-postpone-time',modal);
 if(!due||!date||!time||date.value===due.date&&time.value===due.time)return;
 const was=(date.value?date.value.split('-').reverse().join('/'):'sem data')+' '+(time.value||'');
 for(const [e,v] of [[date,due.date],[time,due.time]]){e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}
 const h=document.createElement('p');h.dataset.sphubsPostponeHint='';h.style.cssText='margin:6px 0 0;font:12px/1.35 Arial,sans-serif;color:#245579';h.textContent='SPHubs: data do compromisso conferida ('+due.date.split('-').reverse().join('/')+' '+due.time+'). O CRM tinha preenchido '+was.trim()+'.';
 for(const o of all('[data-sphubs-postpone-hint]',modal))o.remove();(time.closest('.form-group')||time.parentElement).after(h);
}
try{window.jQuery?.(document).on('show.bs.modal.sphubsPostpone shown.bs.modal.sphubsPostpone','#crm360-modal-postpone',function(e){if(e.target===this)try{postponePrefillCheck(this,e.type==='show');}catch(err){fault('crm','reagendar','conferir_data','operacional',err);}});}catch(e){fault('crm','reagendar','observar_janela','operacional',e);}
try{window.jQuery?.(document).on('hidden.bs.modal.sphubsPostpone','#crm360-modal-postpone',()=>{postponeFix.until=Date.now()+15000;clearTimeout(postponeFix.timer);postponeFix.timer=setTimeout(postponeFixRun,200);});}catch(e){fault('crm','reagendar','observar_fechamento','operacional',e);}
// 0.12.0.0: a faixa do painel antigo é conferida uma vez por volta. Antes ela se mantinha em dia por acaso, pelo laço que redesenhava o card ~8 vezes por segundo.
observeCRM();setInterval(()=>{if(document.hidden)return;try{panelFoldSync();}catch(e){fault('crm','paineis','recolher','operacional',e);}try{observeCRM();if(!document.documentElement.classList.contains('sphubs-nova')&&drawer())quickSync();}catch(e){fault('crm','observar','card','operacional',e);}},750);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){observeCRM();if(boardSyncLate&&boardNeedsSync())boardSyncNow();else boardSyncLate=false;if(!body.hidden&&currentTab==='day'){dayRender();}}});
document.addEventListener('change',e=>{if(e.target?.id==='crm360-pipeline-select'){endLossWatch(resultLostWatch);resultPending=null;payClientCache.clear();setTimeout(()=>syncBoardMarks(),250);setTimeout(()=>{if(!body.hidden&&currentTab==='day'){dayRender();}},200);}});


// Global silence shares its preference across all CRM admin pages.
const silentButton=el('button','',head);silentButton.type='button';silentButton.style.cssText='flex:0 0 auto;font-size:11px;padding:6px;white-space:nowrap;color:#fff';head.insertBefore(silentButton,side);
const netBanner=el('div','',panel,'muted');netBanner.style.flexShrink='0';panel.insertBefore(netBanner,msg);
function renderTraffic(){
 const n=traffic.snapshot();
 const details=n.holds.map(h=>traffic.names[h.scope]+' em pausa · '+h.reason+' · '+h.waitSeconds+' s');
 if(n.reload){
  const text='CRM · Sessão expirou (HTTP '+n.reload+') · Recarregue a página (F5) para continuar';
  netBanner.hidden=false;netBanner.className='warn';
  if(netBanner.textContent!==text)netBanner.textContent=text;
  return;
 }
 if(netBanner.className!=='muted')netBanner.className='muted';
 const label='CRM · '+n.state+' · '+n.reads+' consultas · '+n.historyHits+' históricos reutilizados'+(details.length?' · '+details.join(' | '):'');
 if(!traffic.paused()){
  const stale=t=>{
   const label=/^(?:Não iniciado: )?Proteção ativa · ([^·]+) · /.exec(t||'')?.[1];
   return label&&!n.holds.some(h=>traffic.names[h.scope]===label);
  };
  let update=false;
  if(stale(quickFeedback?.text)){quickFeedback=null;update=true;}
  if(stale(followFeedback?.text)){followFeedback=null;update=true;}
  if(stale(resultMsg?.text)){resultMsg=null;update=true;}
  if(stale(msg.textContent))say('Pausa encerrada. Nenhuma ação foi repetida.');
  if(update)quickSync();
 }
 netBanner.hidden=body.hidden&&!n.waitSeconds;
 if(netBanner.textContent!==label)netBanner.textContent=label;
}
renderTraffic();setInterval(()=>{if(!document.hidden)renderTraffic();},1000);
const silentSettings=el('div',undefined,config,'section');el('h4','Modo silencioso global do CRM',silentSettings);
const silentSelect=el('select',undefined,silentSettings);silentSelect.setAttribute('aria-label','Ação do modo silencioso');
const silentInfo=el('p','',silentSettings,'muted');el('p','Silêncio · 1h prioriza Adiar 1 hora. Se essa opção não aparecer, fecha o aviso temporariamente. Se estiver bloqueada ou duplicada, aguarda. Fechar por enquanto dispensa o aviso diretamente. OFF restaura o áudio. A preferência vale nas outras abas. As filas de leitura têm autorização própria.',silentSettings,'muted');config.insertBefore(silentSettings,settings);
const silentModule=startGlobalSilence(silentButton,silentInfo,()=>scanning||busy||diagArmed,silentSelect);

showTab('day');updateSelectionUI();refreshExecutionUI();renderExecution();
protectOldRecords();
rbBoot().catch(e=>say('Reagendamento pausado: '+e.message));
const updateHealth=()=>showHealth(compatibilityProblem());
updateHealth();document.addEventListener('visibilitychange',updateHealth);
setInterval(()=>{if(!document.hidden)updateHealth();},4500);
})();
