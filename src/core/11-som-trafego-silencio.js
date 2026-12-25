// Som do Agenda360: mesma supressão seletiva do script antigo, agora reversível.
// Não altera Notification, Web Audio, outras mídias, permissões ou o CRM no servidor.
function isAgendaAudio(media,base){
 if(String(media?.tagName||'').toUpperCase()!=='AUDIO')return false;
 const src=media.currentSrc||media.src||'';if(!src)return false;
 try{const u=new URL(src,base);if(!/^https?:$/.test(u.protocol))return false;
  return /agenda360/i.test(u.pathname)||u.origin===new URL(base).origin&&/\/alerta1\.wav$/i.test(u.pathname);
 }catch{return false;}
}
function createAgendaAudioMute(proto,doc,base){
 let enabled=false,blocked=0,available=false;const tracked=new Set(),seen=new WeakSet(),muted=new Map(),cleanupBound=new WeakSet();
 const matches=m=>isAgendaAudio(m,base);
 function remember(m){if(typeof WeakRef!=='function'||seen.has(m))return;seen.add(m);tracked.add(new WeakRef(m));if(tracked.size%64===0)for(const r of tracked)if(!r.deref())tracked.delete(r);}
 function restore(m){if(!muted.has(m))return;const previous=muted.get(m);muted.delete(m);try{m.muted=previous;}catch{}}
 function silencePlaying(m){if(!enabled||!matches(m)||m.paused||muted.has(m))return;try{if(!cleanupBound.has(m)&&typeof m.addEventListener==='function'){const cleanup=()=>restore(m);m.addEventListener('ended',cleanup);m.addEventListener('pause',cleanup);cleanupBound.add(m);}muted.set(m,m.muted);m.muted=true;}catch{muted.delete(m);}}
 function onMedia(e){const m=e.target;if(!matches(m)){restore(m);return;}remember(m);silencePlaying(m);}
 // Captures native autoplay / media play events as a fallback for attached audio.
 doc.addEventListener('play',onMedia,true);doc.addEventListener('playing',onMedia,true);doc.addEventListener('loadstart',onMedia,true);
 doc.addEventListener('ended',e=>restore(e.target),true);doc.addEventListener('pause',e=>restore(e.target),true);
 const original=proto?.play;
 if(typeof original==='function')try{
  const wrapped=function(){if(matches(this)){remember(this);if(enabled){silencePlaying(this);blocked++;return Promise.resolve();}}else restore(this);return original.apply(this,arguments);};
  proto.play=wrapped;available=proto.play===wrapped;
 }catch{}
 return {setEnabled(value){enabled=!!value;if(!enabled){for(const m of muted.keys())restore(m);return;}for(const m of doc.querySelectorAll('audio')){if(matches(m)){remember(m);silencePlaying(m);}}for(const ref of tracked){const m=ref.deref();if(!m)tracked.delete(ref);else silencePlaying(m);}},get metrics(){return {audioMuteEnabled:enabled,audioPlayHook:available,audioPlayBlocked:blocked,audioCurrentlyMuted:muted.size};}};
}
// Pure functions exported only in a Node test environment, never in Chrome.
if(typeof module==='object'&&module.exports&&typeof document==='undefined'){module.exports={DEFAULTS,classify,evaluate,priority,canSchedule,checkProfile,future,parseOwner,advancedStage,summarizeHistory,planSlots,validBatchSize,addFilteredSelection,retryableDenied,sameApproval,structuredSlot,corroborateSlot,quietWindow,isAgendaAudio,createAgendaAudioMute};return;}
const agendaAudioMute=createAgendaAudioMute(window.HTMLMediaElement?.prototype,document,location.href);
try{agendaAudioMute.setEnabled(localStorage.getItem('sphubs-silent-alerts-v058')!=='off');}catch{agendaAudioMute.setEnabled(true);}
const recentHistory=new Map();
const IGNORED_PATHS=/^\/admin\/crm_kanban360\/referrals\//;
let currentExecution=null;
// Proteção compartilhada entre abas da mesma origem. Nenhum conteúdo de card no armazenamento.
const traffic=(()=>{
 const stats={proofRetries:0,deniedBursts:0,reads:0,failures:0,limited:0,historyHits:0,alertClicks:0,duplicates:0,ignoredDenied:0};
 // Últimos 403 desta aba: método, rotina e caminho sem números nem parâmetros (sem IDs reais).
 const deniedLog=[];
 const safePath=u=>{try{return new URL(u,location.href).pathname.replace(/\/\d+(?=\/|$)/g,'/:id').slice(0,160);}catch{return '';}};
 const memory=new Map(),recent=new Map(),handled=new WeakMap(),failed=new WeakSet();
 const get=k=>{try{return Number(localStorage.getItem('sphubs-net-'+k)??memory.get(k))||0;}catch{return memory.get(k)||0;}};
 const put=(k,n)=>{memory.set(k,n);try{localStorage.setItem('sphubs-net-'+k,String(n));}catch{}};
 // auto (0.12.0.0): consultas que o CRM repete sozinho em cada aba (cards novos, situação dos cards, avisos). Falha delas não para nada do Gerenciador:
 // antes contavam como 'native' e um erro 500 a cada 30 s deixava a fila de gravação parada enquanto durasse.
 const names={all:'CRM',alerts:'Avisos',auto:'Consultas automáticas do CRM',board:'Carteira',batch:'Leitura',finance:'Financeiro',due:'Vencidos',native:'Kanban',proof:'Conferência'};
 const scopes=Object.keys(names);
 const reasons={1:'erro HTTP no aviso',2:'sem progresso por 45 s',3:'tempo de espera esgotado',4:'falha de rede',5:'resposta inválida',6:'leitura recusada',7:'recusas HTTP 403 repetidas'};
 const describe=n=>reasons[n]||(n>=100&&n<=599?'HTTP '+n:'espera da versão anterior');
 const key=(s,k)=>s==='all'?k:'827-'+s+'-'+k;
 const until=s=>get(key(s,'until'));
 // Limpeza única das pausas de Conferência gravadas indevidamente pela 0.8.2.7.
 // Depois dela, toda pausa de Conferência volta a valer, inclusive por 403 repetido.
 if(!get('829-cleanup')){
  if([3,4,5,6,403,500,502,504].includes(get(key('proof','cause'))))for(const f of ['until','cause','slow'])put(key('proof',f),0);
  put('829-cleanup',Date.now());
 }
 // 0.8.6.1: 419 (token vencido) e 401 (sessão encerrada) só se resolvem recarregando a página. Sem contador.
 // 0.12.0.0: a marca guarda quando a página que recebeu o erro foi aberta. Ela vale para essa página e para as abertas antes dela; as mais novas
 // descobrem sozinhas. Antes valia para todas: uma aba esquecida desde a véspera derrubava, a cada 30 s, a aba recém-aberta.
 const loadedAt=Date.now();
 const SESSION=[401,419];
 // Marca "do futuro": o relógio do computador foi acertado para trás depois dela. Sem apagar, toda página nova nasceria com a sessão expirada.
 if(get('reload')>loadedAt)put('reload',0);
 const expired=()=>get('reload')>=loadedAt;
 const reloadText=()=>'Sessão do CRM expirou (HTTP '+(get('reload-status')||419)+'). Recarregue a página (F5) para continuar. Nenhuma ação foi repetida.';
 // Pausas com contador gravadas por versões anteriores para 401/419 não servem para nada: apagar.
 if(SESSION.includes(get(key('all','cause'))))for(const f of ['until','cause','slow'])put(key('all',f),0);
 const DENIED_LIMIT=3;
 // Resposta demorada só vira sinal de CRM em dificuldade perto do limite. Até a 0.11.1.1 eram 2 s, e a consulta normal do Kanban com 100 cards leva
 // de 2,3 a 3,9 s (medido em 24/12/2026): o intervalo de 1 s entre consultas ficava ligado quase o dia todo.
 const SLOW_MS=15000;
 const paused=(s='all')=>expired()||until('all')>Date.now()||until(s)>Date.now();
 const slow=(s='all')=>get('slow')>Date.now()||get(key(s,'slow'))>Date.now();
 const guard=(s='all')=>{
  if(expired())throw Error(reloadText());
  const blocked=paused()?'all':s;
  if(paused(s))throw Object.assign(Error('Proteção ativa · '+names[blocked]+' · '+describe(get(key(blocked,'cause')))+'. Aguarde o contador.'),{held:true});
 };
 function caution(s='all'){const k=key(s,'slow');put(k,Math.max(get(k),Date.now()+60000));}
 function failure(status=4,retry='',scope='native',url='',method='GET'){
  stats.failures++;
  const now=Date.now();
  if(SESSION.includes(status)){put('reload',Math.max(get('reload'),loadedAt));put('reload-status',status);put(key(scope,'failure'),now);put(key(scope,'last'),status);return;}
  if(status===403){deniedLog.push({at:new Date(now).toISOString(),method:String(method||'GET').toUpperCase(),scope,path:safePath(url)});if(deniedLog.length>10)deniedLog.shift();}
  // Uma recusa isolada afeta só a operação. Várias em um minuto, em qualquer aba, pausam todas as rotinas. 0.12.0.0: só contam os pedidos do
  // Gerenciador. O que o próprio CRM pede e recusa (consulta repetida sozinha, tela sem permissão) não diz nada sobre as gravações.
  let denied=false;
  if(status===403&&!['auto','native'].includes(scope)){
   const fresh=now-get('403-since')>=60000;
   if(fresh)put('403-since',now);
   const n=fresh?1:get('403-count')+1;put('403-count',n);
   if(n>=DENIED_LIMIT){denied=true;put('403-count',0);put('403-since',0);stats.deniedBursts++;}
  }
  const global=status===429||!!retry||denied;
  const s=global?'all':scope,k=field=>key(s,field);
  const again=now-get(k('failure'))<60000;
  put(k('failure'),now);put(k('last'),status);
  caution(s);
  if(status===429)stats.limited++;
  if(global||status===503||status===1||status===2||(again&&s!=='proof')){
   const end=/^\d+$/.test(retry)?now+Number(retry)*1000:Date.parse(retry);
   const deadline=Math.max(now+60000,Number.isFinite(end)?end:0);
   if(deadline>=until(s)){
    put(k('cause'),denied?7:status);put(k('until'),deadline);
    put(k('slow'),deadline+60000);
   }
  }
 }
 function snapshot(){
  const now=Date.now(),holds=scopes.filter(s=>until(s)>now).map(s=>({
   scope:s,reason:describe(get(key(s,'cause'))),waitSeconds:Math.ceil((until(s)-now)/1000)
  }));
  const recentErrors=scopes.filter(s=>get(key(s,'failure'))>now-60000).map(s=>({scope:s,reason:describe(get(key(s,'last')))}));
  return {...stats,deniedRecent:deniedLog.slice(),reload:expired()?get('reload-status')||419:0,state:expired()?'Recarregue a página':paused()?'Instabilidade':holds.length||scopes.some(s=>slow(s))?'Atenção':'Normal',
   waitSeconds:Math.max(0,...holds.map(h=>h.waitSeconds)),holds,recentErrors};
 }
 // Leitura de fundo (escopo Leitura: carteira, Desempenho, Perdas, pagamentos) dá a vez ao que a pessoa está esperando: gravações, conferências e o
 // card aberto. 0.12.0.0: vale entre abas. A marca 'front' vence sozinha em 8 s se a aba que a escreveu for fechada; a espera tem teto de 30 s.
 let front=0;const free=new Set();
 const frontMark=ms=>put('front',Date.now()+ms);
 async function first(fn){
  front++;frontMark(8000);
  try{return await fn();}finally{if(!--front){frontMark(0);for(const go of [...free])go();}}
 }
 async function yieldFront(){
  const end=Date.now()+30000;
  while(Date.now()<end&&(front>0||get('front')>Date.now())){
   let go;await Promise.race([new Promise(r=>{go=r;free.add(r);}),wait(250)]);free.delete(go);
  }
 }
 async function read(fn,scope){
  guard(scope);
  if(!navigator.locks?.request)throw Error('Trava de leitura indisponível.');
  if(scope!=='batch')return first(()=>locked(fn,scope));
  await yieldFront();guard(scope);return locked(fn,scope);
 }
 function locked(fn,scope){
  return navigator.locks.request('sphubs-reads-826',async()=>{
   guard(scope);
   while(true){
    const delay=get('read')+(slow(scope)?1000:125)-Date.now();
    if(delay<=0||delay>1000)break;
    await wait(delay);guard(scope);
   }
   guard(scope);const start=Date.now();put('read',start);stats.reads++;if(scope!=='batch')frontMark(8000);
   try{
    const result=await fn();
    if(get(key(scope,'failure'))>=start-60000)put(key(scope,'failure'),0);
    return result;
   }finally{if(Date.now()-start>=SLOW_MS)caution(scope);}
  });
 }
 function alertError(d){
  if(!d||!/(erro\s+http|http\s*(429|5\d\d)|falha de (rede|conexão)|too many requests)/i.test(d.innerText))return false;
  if(!failed.has(d)){
   failed.add(d);failure(/http\s*429|too many requests/i.test(d.innerText)?429:1,'','alerts');
  }
  return true;
 }
 function alertKey(d){
  const el=d.matches('[data-commitment-id],[data-task-id],[data-activity-id]')?d:d.querySelector('[data-commitment-id],[data-task-id],[data-activity-id]');
  const id=el?.dataset.commitmentId||el?.dataset.taskId||el?.dataset.activityId;
  if(id)return 'id:'+id;
  const copy=d.cloneNode(true);
  copy.querySelectorAll('button,svg,script,style').forEach(x=>x.remove());
  return 'text:'+copy.textContent.replace(/\s+/g,' ').trim().slice(0,512);
 }
 function allow(d){
  if(alertError(d)||paused('alerts'))return false;
  const now=Date.now(),key=alertKey(d);
  if(handled.get(d)===key)return false;
  for(const [tag,end] of recent)if(end<=now)recent.delete(tag);
  if(recent.has(key)){stats.duplicates++;handled.set(d,key);return false;}
  if(now-get('alert')<(slow('alerts')?1500:350))return false;
  put('alert',now);recent.set(key,now+60000);handled.set(d,key);stats.alertClicks++;return true;
 }
 // Recusa provada como só daquele card (a leitura dele veio em seguida): não é bloqueio da conta.
 const absolve=()=>{put('403-count',0);put('403-since',0);};
 // Última vez que o CRM respondeu bem a alguma coisa nesta aba, inclusive aos pedidos dele mesmo. Separa "CRM fora do ar" de "problema neste card".
 let okAt=-1;const answered=()=>{okAt=performance.now();},lastOk=()=>okAt;
 // Quando a pausa deste escopo termina (0 = não há pausa).
 const freeAt=s=>Math.max(until('all'),until(s));
 return {names,reloadText,guard,slow,paused,freeAt,absolve,answered,lastOk,read,first,alertError,allow,caution,failure,snapshot,stats,safePath,SLOW_MS};
})();
// Escuta passiva. Nunca cancela cliques manuais nem repete gravações do CRM.
if(typeof window.jQuery==='function'){
 const started=new WeakMap(),ignored=new WeakSet();
 window.jQuery(document).on('ajaxSend.sphubsTraffic',(_e,x,opts)=>{
  try{
   const u=new URL(opts.url,location.href);
   if(u.origin===location.origin&&u.pathname.startsWith('/admin/crm_kanban360/')){
    // Painéis opcionais da Central que o gerenciador não usa. Sem permissão, o CRM responde 403 a cada card aberto.
    if(IGNORED_PATHS.test(u.pathname)){ignored.add(x);return;}
    const scope=/commitment|snooze|overdue/i.test(u.pathname)?'alerts':/load_more|load_stage|load_column|\/kanban\/(?:data|stage_cards)$/i.test(u.pathname)?'board':/\/kanban\/(?:cards-status|new_opportunities)$|\/task_alerts\//.test(u.pathname)?'auto':'native';
    const write=scope==='native'&&u.pathname.includes('/opportunity_center/')&&!/^GET$/i.test(opts.type||opts.method||'GET');
    // Número do card: gravação pelos botões do CRM avisa a janela e as outras abas; leitura do card diz de quando é o que está na tela.
    const card=scope==='native'&&/\/opportunity_center\/\w+\/(\d+)\/?$/.exec(u.pathname)?.[1]||'';
    started.set(x,{at:performance.now(),scope,operation:write?currentExecution:null,url:u.pathname,method:opts.type||opts.method||'GET',write,card});
    if(card)jnCrmDid(card,write,null);
    if(!/^GET$/i.test(opts.type||opts.method||'GET'))recentHistory.clear();
   }
  }catch{}
 }).on('ajaxComplete.sphubsTraffic',(_e,x)=>{
  if(ignored.has(x)){ignored.delete(x);if(x.status===403)traffic.stats.ignoredDenied++;return;}
  if(!started.has(x))return;
  const {at,scope,operation,url,method,write,card}=started.get(x),ms=performance.now()-at;started.delete(x);
  if(card&&write)try{jnCrmDid(card,true,x.status>=200&&x.status<300);}catch{}
  if(operation&&x.status===403)operation.denied=true;
  if(x.status>=200&&x.status<300)traffic.answered();
  if(ms>=traffic.SLOW_MS)traffic.caution(scope);
  if(x.status===429||x.status>=500||[401,403,419].includes(x.status)){
   traffic.failure(x.status,x.getResponseHeader?.('Retry-After')||'',scope,url,method);
  }
 });
}
// Global silence uses only the native alert, never generic modals.
function startGlobalSilence(button,info,isBusy,select=null){
 const key='sphubs-silent-alerts-v058',lockName='sphubs-execution-v040';
 const q=(sel,r=document)=>[...r.querySelectorAll(sel)];
 const vis=e=>{if(!e?.isConnected||!e.getClientRects().length)return false;for(let n=e;n;n=n.parentElement){const st=getComputedStyle(n);if(n.hidden||st.display==='none'||st.visibility==='hidden'||st.visibility==='collapse'||Number(st.opacity)===0)return false;}return true;};
 const usable=e=>vis(e)&&!e.disabled&&e.getAttribute('aria-disabled')!=='true'&&!e.closest('[inert],[aria-hidden="true"]')&&getComputedStyle(e).pointerEvents!=='none';
 const label=(e,rx)=>[e.innerText,e.textContent,e.getAttribute('aria-label'),e.title].some(t=>rx.test(fold(t)));
 const selector='#crm360-overdue-commitment-dialog,.crm360-overdue-commitment-dialog';
 const dialogs=()=>q(selector).filter(vis);
 const source=selector+',#crm360-commitment-alert-host';
 const detected=new WeakMap();
 let scheduled=null,due=Infinity,actionTotal=0,maxAction=0;
 function wake(ms=0){
  if(stopped||!enabled||document.hidden)return;
  const at=performance.now()+ms;
  if(scheduled!==null&&due<=at)return;
  clearTimeout(scheduled);due=at;
  scheduled=setTimeout(()=>{scheduled=null;due=Infinity;tick().catch(()=>status('Falha no monitoramento'));},ms);
 }
 // A native agenda dialog may be inside a modal wrapper, or above another open modal.
 // Require the actual target to be on top, rather than blocking every background modal.
 const front=b=>{const r=b.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2;if(x<0||y<0||x>=innerWidth||y>=innerHeight)return false;const hit=document.elementFromPoint(x,y);return !!hit&&(hit===b||b.contains(hit));};
 const loading=d=>d.getAttribute('aria-busy')==='true'||q('[aria-busy="true"],.spinner,.spinner-border,.spinner-grow,.fa-spin,.glyphicon-refresh.spin,.loading-spinner,.crm360-loading,[role="progressbar"]',d).some(vis);
 // O CRM pode montar o rodapé antes de inserir as opções de adiamento.
 let fallback=null;
 const choose=d=>{
  if(loading(d)){fallback=null;return {why:'CRM processando'};}
  const controls=q('button',d),buttons=controls.filter(vis);
  const native=b=>b.hasAttribute('data-crm360-alert-action')||b.classList.contains('crm360-overdue-commitment-btn')||b.classList.contains('crm360-commitment-snooze');
  const decide=(a,kind)=>a.length!==1?{why:'Controle ambíguo'}:!usable(a[0])||a[0].type==='submit'&&a[0].form?{why:'Botão indisponível'}:!front(a[0])?{why:'Aviso encoberto por outra janela'}:{b:a[0],kind};
  let assembling=false;
  if(mode==='snooze'){
   const exact=/^(?:adiar\s*(?:por\s*)?)?(?:1\s*h(?:ora)?|60\s*min(?:utos)?)$/;
   const isHour=b=>native(b)&&(b.dataset.minutes==='60'||label(b,exact)||/^(snooze|adiar|postpone)[_-](60|1h)$/.test(b.dataset.crm360AlertAction||''));
   const hour=buttons.filter(isHour);
   assembling=controls.some(b=>!buttons.includes(b)&&isHour(b));
   if(hour.length){
    fallback=null;
    const b=hour[0],action=b.dataset.crm360AlertAction||'',text=fold(b.innerText||b.getAttribute('aria-label')||b.title);
    if((action&&!/^(?:snooze|adiar|postpone)(?:[_-](?:60|1h|minutes))?$/.test(action))||
       (b.hasAttribute('data-minutes')&&b.dataset.minutes!=='60')||
       (text&&!exact.test(text)&&text!=='adiar'))return {why:'Confira o prazo do aviso'};
    return decide(hour,'snooze');
   }
  }
  const soft=buttons.filter(b=>native(b)&&!b.matches('.crm360-commitment-temp-close-x')&&(!b.hasAttribute('data-crm360-alert-action')||b.dataset.crm360AlertAction==='temporary_close')&&
   (b.classList.contains('crm360-overdue-commitment-btn-soft')||b.dataset.crm360AlertAction==='temporary_close')&&
   /^fechar(?: por enquanto)?$/.test(fold(b.innerText||b.getAttribute('aria-label')||b.title)));
  const cross=buttons.filter(b=>b.dataset.crm360AlertAction==='temporary_close'&&b.matches('.crm360-commitment-temp-close-x.crm360-overdue-commitment-icon-btn'));
  const close=soft.length?decide(soft,'close'):cross.length?decide(cross,'close'):{why:'Botão de agenda não reconhecido'};
  if(mode!=='snooze'||!close.b){fallback=null;return close;}
  if(fallback?.dialog!==d||fallback.button!==close.b)fallback={dialog:d,button:close.b,since:performance.now()};
  const remaining=(assembling?950:200)-(performance.now()-fallback.since);
  if(remaining>0){wake(Math.ceil(remaining));return {why:'Aguardando opção de 1 hora'};}
  return close;
 };
 const pref=()=>{try{const v=localStorage.getItem(key);return v==='off'||v==='close'?v:'snooze';}catch{return 'off';}};
 let mode=pref();
 if(select)for(const [value,text] of [['snooze','Preferir 1 hora ou fechar'],['close','Fechar por enquanto'],['off','Desativado']])select.add(new Option(text,value));
 let enabled=mode!=='off',clicks=0,snoozes=0,pending=false,seen=null,quietAt=0,last=0,stopped=false,waiting=false,confirmed=0,waitTotal=0,maxWait=0,reason='Monitorando avisos';
 function render(){const message=(enabled?(agendaAudioMute.metrics.audioPlayHook?'Ligado · Áudio Agenda360 mudo':'Ligado · Bloqueio de áudio parcial'):'Desligado · Áudio normal')+' · '+snoozes+' adiamento(s) solicitado(s) · '+(clicks-snoozes)+' fechamento(s) nesta página. '+reason;if(select)select.value=mode;button.textContent=enabled?(mode==='close'?'Silêncio · Fechar':'Silêncio · 1h'):'Silêncio OFF';button.setAttribute('aria-pressed',String(enabled));button.style.background=enabled?'#24574e':'#304760';button.title=message;if(info)info.textContent=message;if(button.id==='sphubs-global-silence'){button.setAttribute('data-sphubs-status',reason);button.setAttribute('aria-label',button.textContent+' — '+reason);}}
 function status(v){if(v!==reason){reason=v;render();}}
 agendaAudioMute.setEnabled(enabled);
 function setMode(next,persist){
  fallback=null;mode=next;enabled=next!=='off';reason=enabled?'Monitorando avisos':'Desligado';
  if(persist)try{
   if(enabled)localStorage.setItem(key+'-last',mode);
   localStorage.setItem(key,mode);
  }catch{reason='Preferência válida só nesta página';}
  agendaAudioMute.setEnabled(enabled);render();wake();
 }
 button.onclick=()=>{
  let last='snooze';try{if(localStorage.getItem(key+'-last')==='close')last='close';}catch{}
  setMode(enabled?'off':last,true);
 };
 if(select)select.onchange=()=>setMode(select.value,true);
 window.addEventListener('storage',e=>{const k=storageKey(e);if(k===key||k===null)setMode(pref(),false);});
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 async function tick(owned=null){
  if(stopped||document.hidden||!enabled){fallback=null;return;}
  if(pending)return;
  const ds=dialogs();if(ds.length!==1)fallback=null;
  if(ds.length===1&&!detected.has(ds[0]))detected.set(ds[0],performance.now());
  if(!ds.length){if(!quietAt)quietAt=Date.now();if(Date.now()-quietAt>=400)seen=null;status('Monitorando avisos');return;}
  if(quietAt&&Date.now()-quietAt>=400)seen=null;quietAt=0;
  if(isBusy()){fallback=null;status('Gerenciador executando operação');return;}if(ds.length!==1){status('Mais de um aviso visível');return;}
  const d=ds[0];if(traffic.alertError(d)||traffic.paused('alerts')){status('Automação suspensa. Confira o aviso no CRM.');return;}if(seen===d){status('Aviso já tratado; aguardando desaparecer');return;}
  const a=choose(d);if(!a.b){status(a.why);if(performance.now()-detected.get(d)<1200&&a.why!=='Aguardando opção de 1 hora')wake(50);return;}if(!navigator.locks?.request){status('Trava de segurança indisponível');return;}
  const handle=async lock=>{
   if(!lock){status('Outra aba ou operação está utilizando a trava');return;}
   if(stopped||document.hidden||!enabled||isBusy()||dialogs().length!==1||dialogs()[0]!==d||seen===d)return;
   const action=choose(d);if(!action.b){status(action.why);return;}
   const delay=(traffic.slow('alerts')?1500:350)-(Date.now()-last);if(delay>0){wake(delay);return;}
   if(!traffic.allow(d)){status('Aviso protegido. Confira manualmente se persistir.');return;}
   const reaction=Math.round(performance.now()-detected.get(d));
   actionTotal+=reaction;maxAction=Math.max(maxAction,reaction);
   fallback=null;seen=d;last=Date.now();waiting=true;status(action.kind==='snooze'?'Solicitando adiamento de 1 hora':'Fechando aviso temporariamente');action.b.click();clicks++;if(action.kind==='snooze')snoozes++;render();
   // Uma janela persistente nunca recebe novo clique. Não atrasar outra janela independente.
   let absentSince=0;
   while(!stopped&&enabled&&Date.now()-last<(owned?1800:45000)){
    if(traffic.alertError(d)||traffic.paused('alerts'))break;
    const elapsed=Date.now()-last;
    if(!d.isConnected||!vis(d)){
     if(!absentSince)absentSince=Date.now();
     if(Date.now()-absentSince>=60){
      // O mesmo nó que apenas piscou continua protegido por 400 ms.
      quietAt=absentSince;
      detected.delete(d);confirmed++;waitTotal+=elapsed;maxWait=Math.max(maxWait,elapsed);break;
     }
    }else absentSince=0;
    await sleep(absentSince||elapsed<400?20:80);
   }
   status(seen===d?'Aviso já tratado; aguardando desaparecer':'Monitorando avisos');
  };
  pending=true;
  try{
   if(owned?.name===lockName&&owned.mode==='exclusive')await handle(owned);
   else await navigator.locks.request(lockName,{ifAvailable:true},handle);
  }catch(e){status('Falha ao tratar aviso; confira manualmente');}finally{pending=false;waiting=false;render();if(enabled&&!stopped&&dialogs().some(x=>x!==d))wake();}
 }
 // Observar apenas o que pode afetar a agenda. Um único disparo por lote de mudanças.
 const observer=new MutationObserver(records=>{
  if(!enabled||pending||document.hidden||stopped)return;
  for(const m of records){
   const e=m.target.nodeType===1?m.target:m.target.parentElement;
   if(e?.closest(source)){wake();return;}
   if(m.type==='childList')for(const n of m.addedNodes){
    if(n.nodeType===1&&(n.matches(source)||n.querySelector(source))){wake();return;}
   }
  }
 });
 observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,
  attributeFilter:['hidden','class','style','disabled','aria-disabled','aria-hidden','aria-busy','data-minutes','data-crm360-alert-action']});
 const visibleAgain=()=>wake();
 document.addEventListener('visibilitychange',visibleAgain);
 const timer=setInterval(visibleAgain,650);
 window.addEventListener('pagehide',e=>{if(!e.persisted){
  stopped=true;clearInterval(timer);clearTimeout(scheduled);observer.disconnect();
  document.removeEventListener('visibilitychange',visibleAgain);
 }});
 render();wake();
 return {duringMove:tick,get enabled(){return enabled;},get clicks(){return clicks;},get snoozes(){return snoozes;},get metrics(){return {confirmedDisappearances:confirmed,meanActionMs:clicks?Math.round(actionTotal/clicks):0,maxActionMs:maxAction,meanWaitMs:confirmed?Math.round(waitTotal/confirmed):0,maxWaitMs:maxWait,...agendaAudioMute.metrics};}};

}
function makeSilenceDraggable(b){
 const path=location.pathname.replace(/\/\d+(?=\/|$)/g,'/:id').replace(/\/$/,'');
 const key='sphubs-silence-position-v061:'+path;let drag=null,suppress=false;
 const clamp=(x,y)=>({x:Math.max(0,Math.min(x,Math.max(0,innerWidth-b.offsetWidth))),y:Math.max(0,Math.min(y,Math.max(0,innerHeight-b.offsetHeight)))});
 function place(x,y){const p=clamp(x,y);Object.assign(b.style,{left:p.x+'px',top:p.y+'px',right:'auto',bottom:'auto'});return p;}
 function save(){try{const r=b.getBoundingClientRect();localStorage.setItem(key,JSON.stringify({x:r.left,y:r.top}));}catch{}}
 try{const p=JSON.parse(localStorage.getItem(key)||'null');if(p&&Number.isFinite(p.x)&&Number.isFinite(p.y))place(p.x,p.y);}catch{}
 b.style.touchAction='none';b.style.userSelect='none';b.style.cursor='grab';
 b.addEventListener('pointerdown',e=>{if(!e.isPrimary||e.button!==0)return;suppress=false;const r=b.getBoundingClientRect();drag={id:e.pointerId,x:e.clientX,y:e.clientY,l:r.left,t:r.top,moved:false};b.setPointerCapture(e.pointerId);});
 b.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.moved&&Math.hypot(dx,dy)<5)return;drag.moved=true;b.style.cursor='grabbing';place(drag.l+dx,drag.t+dy);e.preventDefault();});
 function end(e){if(!drag||drag.id!==e.pointerId)return;suppress=drag.moved;if(drag.moved)save();drag=null;b.style.cursor='grab';}
 b.addEventListener('pointerup',end);b.addEventListener('pointercancel',end);b.addEventListener('lostpointercapture',end);
 b.addEventListener('click',e=>{if(suppress){suppress=false;e.preventDefault();e.stopImmediatePropagation();}},true);
 window.addEventListener('resize',()=>{if(b.style.left!==''){const r=b.getBoundingClientRect();place(r.left,r.top);}});
}
if(location.pathname.replace(/\/$/,'')!=='/admin/crm_kanban360/kanban'){
 if(document.getElementById('sphubs-global-silence'))return;
 const b=document.createElement('button');b.id='sphubs-global-silence';b.type='button';b.style.cssText='position:fixed;bottom:12px;right:12px;z-index:2147483600;color:#fff;border:1px solid #69a99b;border-radius:6px;padding:7px 10px;font:600 12px Arial;cursor:pointer';document.body.append(b);startGlobalSilence(b,null,()=>false);makeSilenceDraggable(b);return;
}
if(document.getElementById('sphubs-carteira-v02'))return;
const PKEY='sphubs-carteira-profiles-v02', RKEY='sphubs-carteira-review-v02';
