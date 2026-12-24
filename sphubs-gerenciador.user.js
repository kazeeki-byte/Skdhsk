// ==UserScript==
// @name         SPHubs - Gerenciador de Carteira
// @namespace    caio-sp-segmed
// @version      0.12.0.0
// @description  Atendimento por card com cadência de retomadas, retomada de marcados, preservação do retorno, rascunhos e conferência financeira
// @match        https://app.crmsphubs.com.br/admin/*
// @run-at       document-idle
// @grant        none
// @noframes
// @updateURL    https://raw.githubusercontent.com/kazeeki-byte/Skdhsk/main/sphubs-gerenciador.user.js
// @downloadURL  https://raw.githubusercontent.com/kazeeki-byte/Skdhsk/main/sphubs-gerenciador.user.js
// ==/UserScript==
(() => {
'use strict';
// O que mudou em cada versão está em docs/HISTORICO-VERSOES.md, no repositório.
// 0.10.15.0: quem está usando o Gerenciador vem do login do CRM. Nome, filtro "Eu", Assumir card, tag e mensagens saem daqui.
// Quem pode usar: só os números desta lista. Para liberar alguém, com o ok do Caio, acrescente uma linha com o número do CRM,
// o nome igual ao do CRM, o nome curto, como a pessoa se apresenta nas mensagens (intro) e o número da tag da pessoa (tag:'' quando não tiver).
// É uma trava de uso, não de segurança: o que cada um vê e grava continua sendo decidido pelas permissões do CRM.
const USERS={
 '137':{name:'Caio Nunes Amelotti',short:'Caio',intro:'o Caio',tag:'11'},
 '1':{name:'Paulo Santos',short:'Paulo',intro:'o Paulo',tag:'2'},
};
// <pure:usuario>
// O CRM escreve o número do usuário em mais de um lugar da página. Todos os que existirem precisam concordar; na dúvida, ninguém.
function pickUser(values){
 const seen=values.filter(v=>v!=null&&v!=='').map(String);
 return seen.length&&seen.every(v=>/^[1-9]\d*$/.test(v)&&v===seen[0])?seen[0]:'';
}
// Dados salvos no navegador: os do Caio continuam com os nomes de sempre; os de qualquer outro usuário ganham o número dele.
function userKey(me,key){return !me||me==='137'?key:'sphubs-u'+me+'|'+key;}
// Caminho de volta, para os avisos entre abas. Chave de outro usuário vira '-', que não é nome de nada.
function ownKey(me,raw){
 if(raw===null||!me||me==='137')return raw;
 const mark='sphubs-u'+me+'|';return raw.startsWith(mark)?raw.slice(mark.length):'-';
}
function userStorage(me,get){
 return {
  getItem:k=>get().getItem(userKey(me,k)),
  setItem:(k,v)=>get().setItem(userKey(me,k),v),
  removeItem:k=>get().removeItem(userKey(me,k)),
  keys:()=>Object.keys(get()).map(k=>ownKey(me,k)),
 };
}
// </pure:usuario>
const ME_ID=pickUser([window.app?.user_id,window.crm360Config?.staffId,window.crm360KanbanConfig?.currentStaffId]);
if(ME_ID?!Object.hasOwn(USERS,ME_ID):/\/crm_kanban360\/kanban\/?$/.test(location.pathname)){
 // Sem usuário reconhecido ou liberado, o Gerenciador não liga: nada é lido nem gravado. O aviso aparece só no Kanban.
 if(/\/crm_kanban360\/kanban\/?$/.test(location.pathname)&&!document.getElementById('sphubs-sem-acesso')){
  const n=document.createElement('div');n.id='sphubs-sem-acesso';n.setAttribute('role','status');
  n.style.cssText='position:fixed;bottom:12px;right:12px;z-index:2147483600;max-width:300px;background:#12332c;color:#fff;border-radius:8px;padding:10px 12px;font:13px/1.4 Arial';
  n.textContent=ME_ID?'Gerenciador SPHubs: seu usuário (nº '+ME_ID+') ainda não foi liberado. Fale com o Caio.':'Gerenciador SPHubs: o CRM não informou quem está logado. Recarregue a página.';
  document.body.append(n);
 }
 return;
}
const ME=USERS[ME_ID]||{name:'',short:'',tag:''},ME_SHORT=ME.short,ME_TAG=ME.tag,ME_HELLO='Aqui é '+(ME.intro||ME_SHORT)+', da SP Segmed.';
const ME_NAME=(()=>{const o=[...document.querySelectorAll('#crm360-filter-owner option')].find(o=>ME_ID&&o.value===ME_ID);return String(o?.textContent||'').trim().replace(/\s+/g,' ')||ME.name;})();
// Daqui para baixo, localStorage e sessionStorage já são os do usuário logado.
const localStorage=userStorage(ME_ID,()=>window.localStorage),sessionStorage=userStorage(ME_ID,()=>window.sessionStorage);
const storageKey=e=>ownKey(ME_ID,e.key);
// Se alguém trocou de login em outra aba, esta página ainda é do usuário anterior: não grava.
function assertSameUser(b){if(b?.current_staff_id!=null&&String(b.current_staff_id)!==ME_ID)throw Error('O login do CRM mudou. Recarregue a página.');}
// 0.9.1.0: configuração central. Versão num lugar só (a identidade do usuário fica em 09-usuario.js); as conferências de identidade continuam onde estavam.
const VERSION='0.12.0.0';
// 0.9.1.0: registro central de falhas. Guarda só o que ajuda a diagnosticar: quando, versão, módulo, operação, etapa,
// categoria (critica | operacional | visual), um código técnico, se a operação pode ser recuperada e quantas vezes repetiu.
// Não guarda nomes, telefones, valores, respostas do CRM nem tokens: o texto do erro perde números, aspas e trechos longos.
// Até 60 tipos de falha (as mais antigas saem), gravação no navegador no máximo a cada 5 s. Nunca interrompe a operação que chamou.
// 0.12.0.0: cada aba soma o que registrou ao que já está salvo (antes, a última a salvar apagava as falhas das outras), o código HTTP é mantido
// (todo número virava 0, então 403, 500 e 503 pareciam iguais) e erros sem código técnico deixam de ser juntados num só.
const FAULT_KEY='sphubs-falhas-v1',FAULT_MAX=60;
const faultLog={add:new Map(),timer:0}; // o que esta aba registrou e ainda não salvou
// <pure:falhas>
function faultHint(e){
 return String(e?.message||e||'').replace(/(["'«“]).*?(["'»”])/g,'…').replace(/[A-Za-z0-9_\-]{24,}/g,'…')
  .replace(/\b(HTTP|C[oó]digo)\s+([1-5]\d{2})\b|\d+/gi,(_,word,n)=>word?word+' '+n:'0').replace(/\s+/g,' ').trim().slice(0,120);
}
// </pure:falhas>
// O que está salvo, por qualquer aba, mais o que esta ainda não salvou. As mais recentes por último.
function faultList(){
 let saved=[];try{const v=JSON.parse(localStorage.getItem(FAULT_KEY)||'[]');if(Array.isArray(v))saved=v.filter(x=>x&&typeof x.k==='string');}catch{}
 const out=new Map(saved.map(x=>[x.k,x]));
 for(const [k,f] of faultLog.add){const old=out.get(k);out.delete(k);out.set(k,old?{...old,...f,first:old.first||f.first,n:(Number(old.n)||0)+f.n}:f);}
 return [...out.values()].slice(-FAULT_MAX);
}
function faultFlush(){
 faultLog.timer=0;if(!faultLog.add.size)return;
 // Falha ao gravar o próprio registro não pode virar outra falha: fica só na memória desta aba.
 try{localStorage.setItem(FAULT_KEY,JSON.stringify(faultList()));faultLog.add.clear();}catch{}
}
function fault(module,op,step,cat,err,extra={}){
 try{
  const hint=faultHint(err),code=typeof issueCode==='function'?issueCode(hint):'',now=new Date().toISOString();
  const k=[module,op,step,cat,code&&code!=='precondition_or_ui'?code:hint].join('|'),add=faultLog.add;
  const f=add.get(k)||{k,module,op,step,cat,code,hint,first:now,last:now,n:0,v:VERSION,recoverable:extra.recoverable??null,state:''};
  f.n++;f.last=now;if(extra.state)f.state=extra.state;
  add.delete(k);add.set(k,f);if(add.size>FAULT_MAX)add.delete(add.keys().next().value);
  if(!faultLog.timer)faultLog.timer=setTimeout(faultFlush,5000);
  return f;
 }catch{return null;}
}
window.addEventListener('pagehide',()=>{try{faultFlush();}catch{}});
const DEFAULTS={1:{days:20,attempts:5,overdue:7},2:{days:60,attempts:4,overdue:15}};
const rescheduleHistoryChecks=new Map();
const RESCHEDULE_HISTORY_PENDING='Histórico ainda sem o novo prazo. Preserve qualquer rascunho e reabra a Central manualmente para conferir.';
const EXEC_LIMITS=[3,5,10,25,50];
function sameApproval(a,b){return !!a&&!!b&&(a.channel||'note')===(b.channel||'note')&&['id','state','stage','date','time','note','oldKey','oldSlot','oldText'].every(k=>typeof a[k]==='string'&&a[k]===b[k]);}
function retryableDenied(x){return x?.status==='skipped'&&x.error==='Atividade não autorizada no piloto.'&&!x.oldKey&&!x.newKey;}
function validBatchSize(n,limit){return EXEC_LIMITS.includes(limit)&&Number.isInteger(n)&&n>=1&&n<=limit;}
function addFilteredSelection(existing,eligible,limit){const out=new Set(existing);if(!EXEC_LIMITS.includes(limit)||out.size>limit)throw Error('Seleção excede o limite. Reduza ou limpe a seleção.');for(const k of eligible){if(out.size>=limit)break;out.add(k);}return out;}
const LABEL={overdue:'Vencido',ok:'Próxima ação válida',none:'Sinal sem compromisso',unknown:'Não validado'};
const norm=x=>String(x??'').trim().replace(/\s+/g,' ');
const fold=x=>norm(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const id=x=>/^\d+$/.test(norm(x))?norm(x):'';
const validInt=(x,min,max)=>typeof x==='number'&&Number.isInteger(x)&&x>=min&&x<=max;
function structuredSlot(date,time){if(!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||!/^\d{2}:\d{2}(?::\d{2})?$/.test(time||''))return '';const t=time.slice(0,5),v=new Date(date+'T'+t+':00');return Number.isFinite(+v)&&dateKey(v)===date&&t===String(v.getHours()).padStart(2,'0')+':'+String(v.getMinutes()).padStart(2,'0')?date+' '+t:'';}
function corroborateSlot(textSlot,date,time){const a=structuredSlot(date,time);return a&&textSlot&&a!==textSlot?'':textSlot;}
function quietWindow(){let since=null;return {reset(){since=null;},sample(hasAlert,now){if(hasAlert){since=null;return false;}if(since===null)since=now;return now-since>=400;}};}
function classify(signal){if(!signal||!signal.classList)return 'unknown';const states=['overdue','ok','none'].filter(k=>signal.classList.contains('crm360-card-task-signal--'+k));const state=states.length===1&&signal.getAttribute('data-task-signal-status')===states[0]?states[0]:'unknown';const native=signal.closest?.('.crm360-card')?.getAttribute('data-color-state');const expected={on_time:'ok',overdue:'overdue',no_schedule:'none'}[native];return expected&&expected!==state?'unknown':state;}
function evaluate(r,p){
 if(!r||r.owner==='unknown'||!r.owner)return 'awaiting_owner';
 if(r.owner!=='mine')return 'excluded';
 if(r.advanced==='yes')return 'protected';
 if(r.advanced!=='no')return 'review';
 if(!validInt(r.days,0,36500)||!validInt(r.attempts,0,10000)||r.evidence!==true)return 'review';
 return r.days>=p.days&&r.attempts>=p.attempts?'candidate':'keep';
}
function priority(r,p){return r?.state==='overdue'&&validInt(r.late,0,36500)&&r.late>=p.overdue;}
function canSchedule(r){return r?.owner==='mine'&&['overdue','none'].includes(r.state);}
function checkProfile(p,fallback){return {days:validInt(p?.days,1,3650)?p.days:fallback.days,attempts:validInt(p?.attempts,0,1000)?p.attempts:fallback.attempts,overdue:validInt(p?.overdue,1,3650)?p.overdue:fallback.overdue};}
function future(d,t,now=new Date()){if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!/^\d{2}:\d{2}$/.test(t))return false;const x=new Date(d+'T'+t+':00');return Number.isFinite(+x)&&dateKey(x)===d&&x.getHours()===+t.slice(0,2)&&x.getMinutes()===+t.slice(3)&&x>now;}
function parseOwner(text){
 const lines=String(text||'').split(/\r?\n/).map(norm).filter(Boolean);
 const hits=[];for(let i=0;i<lines.length;i++){const m=lines[i].match(/^Respons[aá]vel pela oportunidade\s*:\s*(.*)$/i);if(m)hits.push(norm(m[1]||lines[i+1]||''));}
 if(hits.length!==1||!hits[0])return 'unknown';const n=fold(hits[0]);
 if(n===fold(ME_NAME))return 'mine';if(['sem responsavel','nao atribuido','nao definido','-','—'].includes(n))return 'unassigned';
 if(/^[\p{L}][\p{L} .'-]{2,100}$/u.test(hits[0])&&!/^(lead|empresa|cliente|responsavel|funil)\b/i.test(n))return 'other';return 'unknown';
}
function advancedStage(text){return /^(quente|ag\.?\s*ass\.?\s*\/\s*pag\.?|aguardando (assinatura|pagamento))$/i.test(fold(text));}
function summarizeHistory(texts){const counts={notes:0,scheduled:0,other:0};for(const t of texts){const first=fold(String(t||'').split(/\r?\n/).find(x=>norm(x))||'');if(first.startsWith('nota registrada'))counts.notes++;else if(first.startsWith('atividade agendada:'))counts.scheduled++;else counts.other++;}return counts;}
// 0.9.6.1: o CRM troca String.prototype.matchAll por uma versão que não funciona; todas as buscas repetidas usam este laço com exec.
function reAll(text,re){const out=[],g=new RegExp(re.source,re.flags.includes('g')?re.flags:re.flags+'g');let m;while((m=g.exec(String(text??'')))!==null){out.push(m);if(m[0]==='')g.lastIndex++;}return out;}
function dateKey(d){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function planSlots(count,start,first,cap,interval,now=new Date(),skip=[]){
 if(!validInt(count,1,2000)||!validInt(cap,1,100)||!validInt(interval,1,120)||!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{2}:\d{2}$/.test(first))throw Error('Configuração de distribuição inválida.');
 const day=new Date(start+'T12:00:00'),[h,m]=first.split(':').map(Number),base=h*60+m;
 if(!Number.isFinite(+day)||dateKey(day)!==start||h>23||m>59||base+(cap-1)*interval>=1440)throw Error('Os horários excedem o mesmo dia; diminua a quantidade ou intervalo.');
 if(start<dateKey(now))throw Error('Escolha uma data inicial de hoje em diante.');
 const out=[],excluded=new Set(skip);let safety=0;
 while(out.length<count){if(++safety>10000)throw Error('Não foi possível distribuir as datas.');const d=dateKey(day);if(day.getDay()!==0&&day.getDay()!==6&&!excluded.has(d))for(let i=0;i<cap&&out.length<count;i++){const mins=base+i*interval,t=String(Math.floor(mins/60)).padStart(2,'0')+':'+String(mins%60).padStart(2,'0');if(future(d,t,now))out.push({date:d,time:t});}day.setDate(day.getDate()+1);}
 return out;
}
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
  // Uma recusa isolada afeta só a operação. Várias em um minuto, em qualquer aba, pausam todas as rotinas.
  let denied=false;
  if(status===403){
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
 // Quando a pausa deste escopo termina (0 = não há pausa).
 const freeAt=s=>Math.max(until('all'),until(s));
 return {names,reloadText,guard,slow,paused,freeAt,read,first,alertError,allow,caution,failure,snapshot,stats,safePath,SLOW_MS};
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
    started.set(x,{at:performance.now(),scope,operation:write?currentExecution:null,url:u.pathname,method:opts.type||opts.method||'GET'});
    if(!/^GET$/i.test(opts.type||opts.method||'GET'))recentHistory.clear();
   }
  }catch{}
 }).on('ajaxComplete.sphubsTraffic',(_e,x)=>{
  if(ignored.has(x)){ignored.delete(x);if(x.status===403)traffic.stats.ignoredDenied++;return;}
  if(!started.has(x))return;
  const {at,scope,operation,url,method}=started.get(x),ms=performance.now()-at;started.delete(x);
  if(operation&&x.status===403)operation.denied=true;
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
// Uma aba nunca troca o objeto da fila enquanto outra rotina ainda o está atualizando.
let executionOwned=false,storageFault='',healthBanner=null;
function storageBlocked(){
 storageFault='Não foi possível validar o registro local de operações. Preserve os dados e confira as pendências antes de gravar.';
 showHealth(storageFault);
}
let delayedHealth=0;
function showHealth(reason,delayed=false){
 clearTimeout(delayedHealth);
 if(!delayed&&reason==='Aguardando o formulário e a etapa da Central.'){
  delayedHealth=setTimeout(()=>showHealth(compatibilityProblem(),true),800);return;
 }
 if(!healthBanner)return;
 healthBanner.hidden=!reason;
 healthBanner.textContent=reason?'Só leitura · '+reason:'';
}
function read(storage,key){
 try{
  const raw=storage.getItem(key);
  if(raw===null)return {};
  const data=JSON.parse(raw);
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error();
  if(['sphubs-saneamento-journal-v050','sphubs-carteira-execution-v040'].includes(key)){
   if(!['1','2'].includes(data.pipeline)||!Array.isArray(data.items)||data.items.some(i=>!validRecord(i)||key.includes('saneamento')&&!['writing','partial','uncertain','manual_review','skipped','done','already_done','pending'].includes(i.status)))throw Error();
   if(new Set(data.items.map(i=>i.id)).size!==data.items.length)throw Error();
  }
  if(['sphubs-card-holds-v063','sphubs-agenda-holds-v063'].includes(key)){
   if(!Array.isArray(data.entries)||data.entries.some(e=>!['1','2'].includes(e?.pipeline)||!validRecord(e.item)||typeof e.blocked!=='boolean'||(key.includes('agenda')&&!e.run)))throw Error();
  }
  return data;
 }catch{storageBlocked();return {};}
}
function validRecord(i){
 return i&&(!('steps' in i)||Array.isArray(i.steps)&&i.steps.every(t=>!!t&&typeof t==='object'))&&typeof i.id==='string'&&/^[1-9]\d*$/.test(i.id)&&['pending','preparing','writing','uncertain','partial','done','manual_review','already_done','skipped','save_requested','save_observed','new_verified','completion_requested','final_verification'].includes(i.status);
}
function persistChecked(storage,key,value){
 if(storageFault)throw Error(storageFault);
 const raw=JSON.stringify(value);
 try{if(storage.getItem(key)!==raw)storage.setItem(key,raw);if(storage.getItem(key)!==raw)throw Error();}
 catch{storageBlocked();throw Error(storageFault);}
}
// 0.12.0.0: guarda o resultado de ler e conferir um registro enquanto o texto gravado e o dia forem os mesmos; outra aba gravou, lê de novo. Com 300 cards
// na cadência, montar a lista relia e conferia tudo milhares de vezes (6,4 s de tela parada, medido). Quem recebe não altera o resultado: copia antes.
function storedOnce(keys,build){
 let last=null,day='',value;
 return ()=>{
  const now=keys.map(k=>localStorage.getItem(k)),today=dateKey(new Date());
  if(!last||today!==day||now.some((t,i)=>t!==last[i])){value=build();last=now;day=today;}
  return value;
 };
}
async function executionLock(fn,waitMs=0){
 traffic.guard();
 if(!navigator.locks?.request)throw Error('Trava entre abas indisponível.');
 const controller=waitMs?new AbortController():null;
 const timer=controller?setTimeout(()=>controller.abort(),waitMs):0;
 try{return await navigator.locks.request('sphubs-execution-v040',controller?{signal:controller.signal}:{ifAvailable:true},async token=>{
  clearTimeout(timer);
  if(!token)throw Error('Outra aba ou operação está em andamento.');
  traffic.guard();executionOwned=true;currentExecution={denied:false};
  try{return await fn(token);}finally{currentExecution=null;executionOwned=false;}
 });
 }catch(e){if(controller?.signal.aborted)throw Error('Outra aba ou operação ainda está em andamento. Aguarde antes de continuar.');throw e;}
 finally{clearTimeout(timer);}
}
// Apenas identificadores técnicos, prazos e estados. Nunca copie todo o objeto do CRM.
function safeFields(obj,keys){
 const out={};
 for(const key of keys.split(' ')){
  const v=obj?.[key];
  if(typeof v==='boolean'||Number.isFinite(v)||typeof v==='string'&&(/^[\dT .:+Z-]{1,35}$/.test(v)||/^[a-z_]{1,42}$/.test(v)&&!['date','time','id','due','desiredDue'].includes(key)))out[key]=v;
 }
 return out;
}
function recordOnly(i){
 const obj=safeFields(i,'id status issue saveProofMs completionProofMs serverConfirmed serverConflict reusedSaveProof reusedCompletionProof newProofMode saveReply completionReply recheck phase total completed updatedAt reviewedAt date time channel state oldKey newKey oldSlot elapsedMs openMs replaceFuture keep mine');
 if(i.error&&!obj.issue)obj.issue=issueCode(i.error);
 if(Array.isArray(i.steps))obj.steps=i.steps.map(t=>{
  const step=safeFields(t,'kind issue activityId due desiredDue httpStatus notSent writeConfirmed confirmationMode historyStatusAtConfirmation liveProofMs modalMs openMs closeMs elapsedMs postMs idempotent dirtyAfterPost scheduleEditModeAfterPost discardWarning');
  if(t.historyRefresh)step.historyRefresh=safeFields(t.historyRefresh,'result source ms userInteractionBlocked reloaded');
  return step;
 });
 return obj;
}
function logOnly(l){
 if(!l?.items)return {};
 const clean={...safeFields(l,'pipeline mode started startedAt finishedAt limit preflightMs popupTemporaryCloses'),items:l.items.map(recordOnly)};
 if(typeof l.holdRun==='string'&&/^[a-z0-9-]{5,80}$/i.test(l.holdRun))clean.holdRun=l.holdRun;
 if(l.lastRun)clean.lastRun=safeFields(l.lastRun,'elapsedSeconds popupTemporaryCloses verificationReopens gateCalls gateWaitMs openCalls openMs closeCalls closeMs manualPauses manualResumes');
 return clean;
}
function entriesOnly(entries){
 return entries.map(e=>{
  const source=e.source==='san'?'san':'agenda',item=recordOnly(e.item);
  const obj={...safeFields(e,'pipeline at reviewedAt blocked'),item,source,token:holdToken(source,e.pipeline,item)};
  if(e.run){if(!/^[a-z0-9-]{5,80}$/i.test(e.run)){storageBlocked();throw Error(storageFault);}obj.run=e.run;}
  return obj;
 });
}
function storeEntries(key,entries){persistChecked(localStorage,key,{entries:entriesOnly(entries)});}
function checkStorage(){
 currentSanLog();holdArchive();agendaMirrors();read(sessionStorage,EKEY);
 if(storageFault)throw Error(storageFault);
}
async function protectOldRecords(){
 if(!navigator.locks?.request)return;
 try{
  await executionLock(async()=>{
   checkStorage();
   if(journal){
    if(journal.restored&&!journal.holdRun&&journal.items.some(i=>agendaHeld(i)&&i.status!=='pending'))syncAgendaHolds(journal);
    persistChecked(sessionStorage,EKEY,logOnly(journal));
   }
   const log=currentSanLog();
   if(log.items){const clean=logOnly(log);persistChecked(localStorage,SAN_KEY,clean);if(!scanning)sanLog=clean;}
   if(localStorage.getItem(HOLD_KEY)!==null)storeEntries(HOLD_KEY,holdArchive());
   if(localStorage.getItem(AGENDA_HOLD_KEY)!==null)storeEntries(AGENDA_HOLD_KEY,agendaMirrors());
  });
 }catch{if(!storageFault)setTimeout(()=>protectOldRecords(),5000);}
}
function assertAgendaIntent(x){
 const stored=read(sessionStorage,EKEY),list=agendaMirrors();
 if(storageFault||!journal?.holdRun||journal.holdRun!==stored.holdRun||stored.pipeline!==pid||
  !stored.items.some(i=>i.id===x.id&&i.status===x.status)||
  !list.some(e=>e.pipeline===pid&&e.run===journal.holdRun&&e.item.id===x.id&&e.item.status===x.status)){
  throw Error('Registro de segurança da agenda divergente. Confira o card.');
 }
}
let saved=read(localStorage,PKEY),profiles={1:checkProfile(saved[1],DEFAULTS[1]),2:checkProfile(saved[2],DEFAULTS[2])};
let reviews=read(sessionStorage,RKEY),rows=[],pid='',chosen='',busy=false,scanning=false,stopScan=false;const OKEY='sphubs-carteira-observations-v033';const observations=new Map(Object.entries(read(sessionStorage,OKEY)).filter(([k,v])=>/^[12]:\d+$/.test(k)&&v&&['mine','other','unassigned','unknown'].includes(v.owner)&&v.history&&typeof v.readAt==='number'));const persistObservations=()=>{try{sessionStorage.setItem(OKEY,JSON.stringify(Object.fromEntries(Array.from(observations,([k,v])=>[k,{owner:v.owner,stage:v.stage,readAt:v.readAt,history:safeFields(v.history,'notes scheduled other')}])) ));return true;}catch{return false;}};let lastLoad=null,loadingBoard=false;let popupAllowed=false,popupClosed=0,lastScan=null,scanContext="",pauseScan=false,pausedAt=0,pausedTotal=0,scanStarted=0,popupLimit=100;
const POPUP_BURST=12;
const visible=e=>{if(!e||!e.getClientRects().length)return false;const st=getComputedStyle(e);return st.visibility!=='hidden'&&st.display!=='none';};
const all=(s,r=document)=>[...r.querySelectorAll(s)];
const one=(s,r=document)=>{const a=all(s,r);return a.length===1?a[0]:null;};
const activePipeline=()=>{const s=one('#crm360-pipeline-select');const a=id(s?.value),b=id(new URLSearchParams(location.search).get('pipeline_id'));return a&&b&&a!==b?'':a||b;};
const reviewKey=r=>pid+':'+r.id;
const blank=()=>({owner:'unknown',advanced:'unknown',days:null,attempts:null,late:null,evidence:false});
const review=r=>({...blank(),...(reviews[reviewKey(r)]||{})});
// 0.9.3.0: histórico de eventos comerciais (seção 5 do plano). Só grava o que o CRM confirmou ou o que o usuário informou
// no Gerenciador; abrir card, abrir proposta ou reler contrato nunca vira evento novo. Fica no IndexedDB deste navegador
// (banco sphubs-eventos), sem sincronização externa. Cada evento tem um id determinístico (tipo:funil:card:chave): repetir a
// mesma confirmação, recarregar a página ou processar de novo uma fila cai no mesmo id e o banco recusa a cópia (add, não put),
// o que também resolve duas abas gravando ao mesmo tempo. Falha aqui nunca desfaz nem bloqueia uma gravação já confirmada no CRM:
// vai para o registro de falhas (módulo eventos) e aparece em Ajustes → Diagnóstico.
// <pure:eventos>
const EV_SCHEMA=1;
const EV_TYPES=['cadencia_iniciada','tentativa_realizada','compromisso_programado','compromisso_reagendado','resposta_confirmada','proposta_enviada','negociacao_iniciada','cobranca_assinatura','cobranca_pagamento','contrato_assinado','venda_ganha','oportunidade_perdida','cadencia_encerrada','atendimento_registrado','motivo_perda_identificado','etapa_alterada','oportunidade_criada'];
// confirmado_crm: o CRM respondeu à gravação feita pelo Gerenciador. observado_crm: o CRM avisou (evento da página ou leitura).
// informado_usuario: o usuário escolheu o resultado no Gerenciador. inferido_local: regra do Gerenciador (ex.: cadência encerrada por proposta).
const EV_STATUS=['confirmado_crm','observado_crm','informado_usuario','inferido_local'];
const EV_CHANNELS=['call','whatsapp','proposal','email','meeting','presencial'];
function evIso(v){return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(v)?v:null;}
// Monta o evento só com os campos permitidos. Nada de nomes, telefones, documentos, textos de conversa ou respostas do servidor.
function evBuild(x,ctx){
 if(!x||!EV_TYPES.includes(x.type))return {ok:false,why:'tipo'};
 const opp=String(x.opp??''),pipe=String(x.pipe??'');
 if(!/^\d{1,12}$/.test(opp)||!/^\d{1,4}$/.test(pipe))return {ok:false,why:'ids'};
 const key=String(x.key??'').replace(/[^\w:.\-]/g,'').slice(0,80);
 if(!key)return {ok:false,why:'chave'};
 if(!EV_STATUS.includes(x.status))return {ok:false,why:'status'};
 const ev={eventId:x.type+':'+pipe+':'+opp+':'+key,schemaVersion:EV_SCHEMA,scriptVersion:String(ctx?.version||''),opportunityId:opp,pipelineId:pipe,cycleId:pipe+':'+opp,eventType:x.type,
  occurredAt:evIso(x.occurredAt),recordedAt:new Date(ctx?.now??Date.now()).toISOString(),source:String(x.source||'gerenciador').replace(/[^\w]/g,'').slice(0,40)||'gerenciador',confirmationStatus:x.status};
 if(x.activityId!=null&&/^\d{1,12}$/.test(String(x.activityId)))ev.activityId=String(x.activityId);
 if(typeof x.cadenceType==='string'&&/^[a-z_]{1,24}$/.test(x.cadenceType))ev.cadenceType=x.cadenceType;
 if(Number.isInteger(x.attemptNumber)&&x.attemptNumber>=0&&x.attemptNumber<=30)ev.attemptNumber=x.attemptNumber;
 if(EV_CHANNELS.includes(x.channel))ev.channel=x.channel;
 if(evIso(x.dueAt))ev.dueAt=x.dueAt;
 if(['respondeu','perdido','removida'].includes(x.result))ev.result=x.result;
 if(x.contractId!=null&&/^\d{1,12}$/.test(String(x.contractId)))ev.contractId=String(x.contractId);
 // 0.9.4.0: motivo de perda. Só o nome do motivo da lista do CRM, a categoria e a etapa; o texto livre do "Outro" e a observação nunca entram.
 if(typeof x.lossReason==='string'){const r=x.lossReason.replace(/[^\p{L} ]/gu,'').replace(/\s+/g,' ').trim().slice(0,40);if(r)ev.lossReason=r;}
 if(typeof x.lossCategory==='string'&&/^[a-z_]{1,24}$/.test(x.lossCategory))ev.lossCategory=x.lossCategory;
 if(['nativo','texto','sem_texto'].includes(x.lossVia))ev.lossVia=x.lossVia;
 if(typeof x.stageName==='string'){const t=x.stageName.replace(/[^\p{L}\d .\/+-]/gu,'').replace(/\s+/g,' ').trim().slice(0,30);if(t)ev.stageName=t;}
 if(typeof x.amount==='number'&&Number.isFinite(x.amount)&&x.amount>=0&&x.amount<1e7)ev.amount=Math.round(x.amount*100)/100;
 // 0.9.5.0: mudança de etapa lida do histórico do próprio CRM (ids das etapas de origem e destino).
 if(x.fromStage!=null&&/^\d{1,6}$/.test(String(x.fromStage)))ev.fromStage=String(x.fromStage);
 if(x.toStage!=null&&/^\d{1,6}$/.test(String(x.toStage)))ev.toStage=String(x.toStage);
 return {ok:true,ev};
}
// Conferência de qualidade de um evento já gravado (usada em Diagnóstico → Conferir histórico comercial).
function evCheck(e){
 if(!e||typeof e!=='object')return 'formato';
 if(e.schemaVersion!==EV_SCHEMA)return 'esquema';
 if(!EV_TYPES.includes(e.eventType))return 'tipo';
 if(!/^\d{1,12}$/.test(e.opportunityId||'')||!/^\d{1,4}$/.test(e.pipelineId||''))return 'ids';
 if(!e.eventId?.startsWith(e.eventType+':'+e.pipelineId+':'+e.opportunityId+':'))return 'id';
 if(!EV_STATUS.includes(e.confirmationStatus))return 'status';
 if(!evIso(e.recordedAt)||e.occurredAt!==null&&!evIso(e.occurredAt))return 'datas';
 const allowed=new Set(['eventId','schemaVersion','scriptVersion','opportunityId','pipelineId','cycleId','eventType','occurredAt','recordedAt','source','confirmationStatus','activityId','cadenceType','attemptNumber','channel','dueAt','result','contractId','lossReason','lossCategory','lossVia','stageName','amount','fromStage','toStage']);
 if(Object.keys(e).some(k=>!allowed.has(k)))return 'campos';
 return '';
}
// </pure:eventos>
const EV_DB=ME_ID==='137'?'sphubs-eventos':'sphubs-eventos-u'+ME_ID,EV_STORE='eventos',EV_META_KEY='sphubs-eventos-meta-v1';
const evState={db:null,opening:null,seen:new Set(),saved:0,dup:0,fail:0,warned:false};
// 0.9.3.1: a versão do banco é independente da versão do esquema do evento. Se o banco já existir sem a store (criado vazio
// por outra ferramenta ou aberto por fora sem versão), reabre numa versão acima para criá-la, em vez de falhar para sempre.
const EV_DB_VERSION=1;
function evUpgrade(db){
 if(!db.objectStoreNames.contains(EV_STORE)){const s=db.createObjectStore(EV_STORE,{keyPath:'eventId'});s.createIndex('ciclo','cycleId');s.createIndex('gravado','recordedAt');s.createIndex('tipo','eventType');}
}
function evOpenAt(ver){
 return new Promise((res,rej)=>{
  if(typeof indexedDB==='undefined'||!indexedDB)return rej(Error('IndexedDB indisponível neste navegador.'));
  const q=ver?indexedDB.open(EV_DB,ver):indexedDB.open(EV_DB);
  // Migrações: cada versão do banco só acrescenta o que falta, sem apagar eventos.
  q.onupgradeneeded=()=>evUpgrade(q.result);
  q.onsuccess=()=>res(q.result);
  q.onerror=e=>{const err=q.error;if(err?.name==='VersionError'){e.preventDefault();res(null);}else rej(err||Error('IndexedDB não abriu.'));};
  q.onblocked=()=>rej(Error('IndexedDB bloqueado por outra aba.'));
 });
}
async function evOpenFresh(){
 let db=await evOpenAt(EV_DB_VERSION);
 if(!db)db=await evOpenAt(0);// banco já numa versão maior (de uma versão futura do Gerenciador): abre como está
 if(!db.objectStoreNames.contains(EV_STORE)){const v=db.version+1;db.close();db=await evOpenAt(v);}
 if(!db||!db.objectStoreNames.contains(EV_STORE))throw Error('Histórico comercial sem a área de eventos.');
 db.onversionchange=()=>{try{db.close();}catch{}if(evState.db===db)evState.db=null;};
 db.onclose=()=>{if(evState.db===db)evState.db=null;};
 return db;
}
function evOpen(){
 if(evState.db)return Promise.resolve(evState.db);
 if(evState.opening)return evState.opening;
 evState.opening=evOpenFresh().then(db=>{evState.db=db;evState.opening=null;return db;},err=>{evState.opening=null;throw err;});
 return evState.opening;
}
function evMeta(){try{const v=JSON.parse(localStorage.getItem(EV_META_KEY)||'null');return v&&typeof v==='object'&&v.byType&&typeof v.byType==='object'?v:{since:'',last:'',n:0,byType:{},fail:0,lastFail:''};}catch{return {since:'',last:'',n:0,byType:{},fail:0,lastFail:''};}}
function evMetaPut(f){try{const m=evMeta();f(m);localStorage.setItem(EV_META_KEY,JSON.stringify(m));}catch{}}
// Grava um evento. Nunca lança erro e nunca é aguardada por quem grava no CRM. Devolve gravado | repetido | invalido | falhou.
function evRecord(x){
 let ev;
 try{
  const b=evBuild(x,{now:Date.now(),version:VERSION});
  if(!b.ok){fault('eventos','registrar','validar','operacional',Error('Evento inválido: '+b.why),{recoverable:false});return Promise.resolve('invalido');}
  ev=b.ev;
 }catch(e){fault('eventos','registrar','montar','operacional',e);return Promise.resolve('invalido');}
 if(evState.seen.has(ev.eventId)){evState.dup++;return Promise.resolve('repetido');}
 return evOpen().then(db=>new Promise((res,rej)=>{
  let out='gravado';
  const t=db.transaction(EV_STORE,'readwrite'),q=t.objectStore(EV_STORE).add(ev);
  // ConstraintError = este id já existe (outra aba, recarga ou repetição): não é falha, é a deduplicação funcionando.
  q.onerror=e=>{if(q.error?.name==='ConstraintError'){out='repetido';e.preventDefault();e.stopPropagation();}};
  t.oncomplete=()=>res(out);
  t.onabort=()=>out==='repetido'?res(out):rej(t.error||q.error||Error('Gravação do evento cancelada.'));
 })).then(out=>{
  evState.seen.add(ev.eventId);if(evState.seen.size>500)evState.seen.delete(evState.seen.values().next().value);
  if(out==='repetido')evState.dup++;
  else{evState.saved++;evMetaPut(m=>{const day=dateKey(new Date());m.n=(m.n||0)+1;m.since=m.since||day;m.last=ev.recordedAt;m.byType[ev.eventType]=(m.byType[ev.eventType]||0)+1;});}
  return out;
 }).catch(err=>{
  evState.fail++;fault('eventos','registrar','gravar','operacional',err,{recoverable:true});
  evMetaPut(m=>{m.fail=(m.fail||0)+1;m.lastFail=new Date().toISOString();});
  if(!evState.warned){evState.warned=true;try{say('O CRM já está salvo. Só o histórico comercial deste navegador não gravou o evento; detalhes em Ajustes → Diagnóstico.');}catch{}}
  return 'falhou';
 });
}
// Tudo o que está gravado, para a conferência de qualidade e para os painéis futuros. Só leitura.
function evAll(){
 return evOpen().then(db=>new Promise((res,rej)=>{const q=db.transaction(EV_STORE,'readonly').objectStore(EV_STORE).getAll();q.onsuccess=()=>res(q.result||[]);q.onerror=()=>rej(q.error);}));
}
async function evAudit(){
 const list=await evAll(),bad={},byType={};let invalid=0;
 for(const e of list){const w=evCheck(e);if(w){invalid++;bad[w]=(bad[w]||0)+1;}else byType[e.eventType]=(byType[e.eventType]||0)+1;}
 const cards=new Set(list.map(e=>e.cycleId)).size,first=list.map(e=>e.recordedAt).sort()[0]||'';
 return {total:list.length,valid:list.length-invalid,invalid,bad,byType,cards,first};
}
// Resumo para o diagnóstico único: só contagens, sem ids de card.
function evSummary(){const m=evMeta();return {schema:EV_SCHEMA,since:m.since||'',recorded:m.n||0,byType:m.byType||{},fail:m.fail||0,lastFail:m.lastFail||'',tab:{saved:evState.saved,dup:evState.dup,fail:evState.fail}};}
function evLineText(){
 const m=evMeta();
 const base=m.n?'Histórico comercial: '+m.n+(m.n===1?' evento registrado':' eventos registrados')+' desde '+m.since.slice(8,10)+'/'+m.since.slice(5,7)+' neste navegador.':'Histórico comercial: nenhum evento registrado ainda neste navegador.';
 return base+(m.fail?' ⚠ '+m.fail+(m.fail===1?' gravação falhou':' gravações falharam')+' (última '+new Date(m.lastFail).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})+').':'');
}
// Tradução dos resultados do Gerenciador em eventos. O resultado "assinatura" é cobrança de assinatura, não contrato assinado;
// "pagamento" é cobrança, não pagamento confirmado. Proposta enviada não conta como resposta do cliente.
const EV_FROM_RESULT={sem_resposta:['tentativa_realizada','call'],whatsapp:['tentativa_realizada','whatsapp'],proposta:['proposta_enviada','proposal'],negociacao:['negociacao_iniciada','whatsapp'],assinatura:['cobranca_assinatura','whatsapp'],pagamento:['cobranca_pagamento','whatsapp']};
// Chamada por resultTouch depois que o CRM confirmou a gravação e o resultado local foi salvo.
function evFromResult(p,k,outcome,kindBefore){
 try{
  // Chave por dia: um tipo de tentativa por card por dia. Recuperar a confirmação, reprocessar a fila ou repetir no mesmo
  // dia cai no mesmo evento (preferimos perder uma 2ª ligação no mesmo dia a contar em dobro).
  const now=new Date(),day=followDate(0);
  const kind=outcome?.kind||null,slot=outcome?.date?outcome.date+' '+(outcome.time||''):'';
  const at=now.toISOString(),base={pipe:p,opp:k,occurredAt:at,status:'confirmado_crm',source:'atendimento'};
  // A tentativa da cadência é registrada pela própria cadência (cadEvents), com o número da tentativa; aqui não repete.
  if(kind&&EV_FROM_RESULT[kind]&&!outcome?.cad){const [type,channel]=EV_FROM_RESULT[kind];evRecord({...base,type,channel,key:day+'.'+kind});}
  else if(!kind&&!kindBefore)evRecord({...base,type:'atendimento_registrado',key:day});
  if(slot.trim())evRecord({...base,type:'compromisso_programado',dueAt:slot.trim().replace(' ','T'),key:day+'.'+(outcome.date||'')+'.'+String(outcome.time||'').replace(':','')});
 }catch(e){fault('eventos','resultado','traduzir','operacional',e);}
}
// Mudanças da cadência local: início, tentativa (avanço de n) e encerramento. Chamada por cadPut depois de salvar.
function evFromCadence(p,k,old,s,meta={}){
 try{
  if(!s||!s.c)return;const base={pipe:p,opp:k,cadenceType:s.c,occurredAt:new Date().toISOString(),source:'cadencia'},cyc=s.c+'.'+(s.start||'');
  const wasActive=old?.st==='ativa'&&old.c===s.c&&old.start===s.start;
  if(s.st==='ativa'&&!wasActive)evRecord({...base,type:'cadencia_iniciada',status:'informado_usuario',attemptNumber:s.n,key:cyc});
  if(s.st==='ativa'&&wasActive&&Number.isInteger(s.n)&&s.n>old.n)evRecord({...base,type:'tentativa_realizada',status:'confirmado_crm',attemptNumber:s.n,key:cyc+'.'+s.n});
  if(old?.st==='ativa'&&s.st!=='ativa'&&['respondeu','perdido','removida'].includes(s.st)){
   evRecord({...base,type:'cadencia_encerrada',status:meta.auto?'inferido_local':s.st==='perdido'&&meta.crm?'confirmado_crm':'informado_usuario',result:s.st,attemptNumber:s.n,key:cyc});
   // Resposta só quando o usuário marcou "respondeu"; o encerramento automático por proposta/negociação/cobrança não é prova de resposta.
   if(s.st==='respondeu'&&!meta.auto)evRecord({...base,type:'resposta_confirmada',status:'informado_usuario',attemptNumber:s.n,key:cyc});
  }
 }catch(e){fault('eventos','cadencia','traduzir','operacional',e);}
}
// 0.12.0.0: todo pedido do Gerenciador ao CRM sai daqui. São quatro portas: dados (JSON), página (HTML), situação de um card e gravação.
// Todas passam pela fila única entre abas (traffic), têm limite de tempo e avisam a proteção quando o CRM recusa ou demora. Até a 0.11.1.1 três
// leituras de página não tinham limite: uma resposta que não chegasse segurava as leituras e gravações de todas as abas.
const CRM_CENTER='/admin/crm_kanban360/opportunity_center/',CRM_SAVE_MS=60000;
async function readFinancialJSON(url,opts={},scope='batch'){return traffic.read(()=>performRead(url,opts,scope),scope);}
// Página do CRM como texto. Quem chama monta o HTML, já fora da fila.
async function readPage(url,scope='batch',timeoutMs=25000){return traffic.read(()=>performRead(url,{timeoutMs},scope,'text'),scope);}
async function performRead(url,opts,scope,as='json'){
 const {timeoutMs,...init}=opts,abort=new AbortController(),timer=setTimeout(()=>abort.abort(),timeoutMs||(opts.cache==='no-store'?8000:20000));
 try{
  const response=await fetch(url,{...init,credentials:'same-origin',redirect:'error',signal:abort.signal,headers:as==='json'?{'X-Requested-With':'XMLHttpRequest'}:{}});
  if(response.ok===false)traffic.failure(response.status,response.headers?.get?.('Retry-After')||'',scope,url,opts.method);
  if(response.status===403){
   if(scope==='proof'&&currentExecution)currentExecution.denied=true;
   throw Error('HTTP 403. Acesso recusado nesta consulta. Confira suas permissões no CRM.');
  }
  if([401,419].includes(response.status))throw Error(traffic.reloadText());
  if(response.redirected)throw Error('Sessão expirada. Entre de novo e recarregue a página (F5).');
  if(!response.ok)throw Object.assign(Error('Falha de leitura no CRM. Código '+response.status+'.'),{status:response.status,transient:[429,500,502,503,504].includes(response.status)});
  if(as==='text')return await response.text();
  const data=await response.json();
  if(!data||data.error||data.success===false){traffic.failure(6,'',scope);throw Error('Leitura recusada. Confira sua sessão e recarregue a página.');}
  return data;
 }catch(e){
  if(['AbortError','SyntaxError','TypeError'].includes(e.name))traffic.failure(({AbortError:3,SyntaxError:5,TypeError:4})[e.name],'',scope);
  if(e.name==='AbortError')throw Object.assign(Error('O CRM demorou para responder.'),{transient:true});
  if(e.name==='SyntaxError'||e.name==='TypeError')throw Object.assign(Error('Falha de rede ou sessão expirada. Confira a conexão e recarregue a página.'),{transient:e.name==='TypeError',net:e.name==='TypeError'});
  throw e;
 }finally{clearTimeout(timer);}
}
// Situação de um card, com histórico, permissões e listas. A rota bootstrap devolve os mesmos dados da load, sem o HTML da tela: 10 a 29 KB contra
// 70 a 117 KB no mesmo tempo (medido em 24/12/2026, só leitura). Se um dia ela deixar de existir, vale a load.
// need = partes que quem chama precisa (ex.: rnv_panel, do contrato). Na primeira vez que faltar, confere na load se é o card que não tem ou a rota.
let crmCardRoute='bootstrap';const crmLightHas={};
const crmBootOf=j=>j?.data?.bootstrap||j?.bootstrap||(j?.data?.opportunity?j.data:null);
async function crmCardJSON(k,opts={},scope='batch',need=[]){
 const get=route=>readFinancialJSON(CRM_CENTER+route+'/'+k,opts,scope);
 let miss=[];
 if(crmCardRoute==='bootstrap'&&!need.some(n=>crmLightHas[n]===false)){
  let j=null,b=null;try{j=await get('bootstrap');b=crmBootOf(j);}catch(e){if(![400,404,405].includes(e.status))throw e;}
  if(!b?.opportunity)crmCardRoute='load';
  else if(!(miss=need.filter(n=>!(n in b)&&!crmLightHas[n])).length)return {...j,data:{...j.data,bootstrap:b}};
 }
 const j=await get('load'),b=crmBootOf(j)||{};for(const n of miss)crmLightHas[n]=!(n in b);
 return j;
}
async function crmCard(k,p,scope='proof',timeoutMs=25000){
 const b=crmBootOf(await crmCardJSON(k,{cache:'no-store',timeoutMs},scope)),o=b?.opportunity;
 if(!o||id(o.id??o.opportunity_id)!==k||p&&id(o.pipeline_id)!==p||id(b.current_staff_id)!==ME_ID)throw Error('Confirme o usuário, o card e o funil no CRM.');
 return b;
}
// Gravação: o mesmo pedido que o botão do CRM envia. fields = pares de campos ou FormData. onSend roda imediatamente antes de sair. Nunca repete.
// Sem internet nem chega a sair: assim nada fica em dúvida.
async function crmPost(url,fields,onSend=()=>{}){
 const c=window.csrfData;if(!c?.token_name||!c.hash)throw Error('Token do CRM não encontrado. Recarregue a página.');
 return traffic.read(async()=>{
  if(navigator.onLine===false)throw Object.assign(Error('Sem internet. Nada foi enviado.'),{held:true});
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),CRM_SAVE_MS),body=fields instanceof FormData?fields:new URLSearchParams(fields);body.set(c.token_name,c.hash);
  onSend();
  try{
   const r=await fetch(url,{method:'POST',body,credentials:'same-origin',redirect:'error',signal:abort.signal,headers:{'X-Requested-With':'XMLHttpRequest',Accept:'application/json'}});
   if(!r.ok)traffic.failure(r.status,r.headers.get('Retry-After')||'','proof',url,'POST');
   let j=null;try{j=await r.json();}catch{}
   return {reply:rbReply(r.status,j),status:r.status,json:j};
  }catch{return {reply:'lost',status:0,json:null};}
  finally{clearTimeout(timer);}
 },'proof');
}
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

// 0.10.3.0: leitura em bloco. É a consulta que o próprio Kanban faz para se atualizar (POST kanban/cards-status, até 100 cards, não grava).
// Devolve o card inteiro: responsável, etapa, próxima atividade, prazo e última interação. Card que você não pode ver não vem na resposta.
const BLOCK_MAX=100;
async function crmBlock(p,ids,scope='batch'){
 const out=new Map();
 for(let n=0;n<ids.length;n+=BLOCK_MAX){
  const c=window.csrfData;if(!c?.token_name||!c.hash)throw Error('Token do CRM não encontrado. Recarregue a página.');
  const body=new URLSearchParams({pipeline_id:p});for(const k of ids.slice(n,n+BLOCK_MAX))body.append('opportunity_ids[]',k);body.set(c.token_name,c.hash);
  const j=await readFinancialJSON('/admin/crm_kanban360/kanban/cards-status',{method:'POST',body,cache:'no-store',timeoutMs:25000},scope);
  for(const [k,card] of blockCards(ids,j.data?.changed))out.set(k,card);
 }
 return out;
}
// <pure:bloco>
function blockCards(ids,changed){
 if(!Array.isArray(changed))throw Error('O CRM não respondeu a leitura em bloco.');
 const out=new Map();
 for(const e of changed){const k=String(e?.id??e?.card?.id??'');if(ids.includes(k)&&e?.card&&typeof e.card==='object'&&(e.card.id==null||String(e.card.id)===k))out.set(k,e.card);}
 return out;
}
const blockSlot=v=>{const s=String(v||'').replace('T',' ').slice(0,16);return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(s)?s:'';};
const blockId=v=>/^[1-9]\d*$/.test(String(v??''))?String(v):'';
// Assinatura do que muda quando alguém mexe no histórico ou no compromisso do card. Vazia = o CRM não mandou os campos: não dá para comparar.
// Conferido no CRM real em 22/12/2026: em 12 de 12 cards, a última interação e a próxima atividade eram iguais às do histórico.
function blockSign(c){
 if(!c||!('last_interaction_at' in c)||!('next_activity_id' in c)||!('next_due_at' in c))return '';
 return [String(c.last_interaction_at||'-').slice(0,19),blockId(c.next_activity_id)||'-',blockSlot(c.next_due_at)||'-'].join('|');
}
// Pendência única do lote a partir do bloco e do histórico. Qualquer diferença devolve null: o lote cai na leitura completa do card.
function blockPending(c,items,{opp,p,me}){
 const key=blockId(c?.next_activity_id),due=blockSlot(c?.next_due_at),stageId=blockId(c?.stage_id);
 if(!key||!due||!stageId||String(c.id)!==opp||String(c.pipeline_id)!==p||String(c.owner_id)!==me||c.won_at||c.lost_at||c.status!=='open')return null;
 const hits=(Array.isArray(items)?items:[]).filter(i=>i?.kind==='activity'&&String(i.activity_id)===key);
 if(hits.length!==1)return null;
 const a=hits[0];
 if(a.completed_at||!['pending','overdue'].includes(a.status)||String(a.owner_id)!==me||String(a.opportunity_id)!==opp||blockSlot(a.due_at)!==due)return null;
 return {key,oldDue:due,stageId,dueAt:a.due_at,title:String(a.title||'')};
}
// Prova do novo prazo: a mesma atividade, no card aberto e seu, com o prazo pedido.
function blockSaved(c,{opp,key,desired,me}){
 return !!c&&String(c.id)===opp&&String(c.owner_id)===me&&c.status==='open'&&!c.won_at&&!c.lost_at&&!!blockId(key)&&blockId(c.next_activity_id)===String(key)&&!!desired&&blockSlot(c.next_due_at)===desired;
}
// </pure:bloco>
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
 if([401,403,419,422,429].includes(status))return out('refused','http_refused');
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

// 0.6.9: read-only shadow proof. No result from this module is used by the write path.
const shadowId=v=>{const s=id(v);return s&&s!=='0'?s:'';};
function shadowRoute(url,base=location.href){try{const u=new URL(url,base),b=new URL(base);if(u.origin!==b.origin)return null;const m=u.pathname.match(/\/opportunity_center\/(save_interaction|complete_activity|timeline|load|bootstrap|postpone_activity|cancel_activity)\/(\d+)\/?$/);return m&&shadowId(m[2])?{name:m[1],pathId:m[2]}:null;}catch{return null;}}
// Extract only allowlisted numeric identifiers. Never store form bodies, token values or URL strings.
// Only the native read route and the observed functional query are eligible. Never retain URLs or token values.
function rescheduleTimelineRoute(url,opp,base=location.href){try{const u=new URL(url,base),b=new URL(base);if(u.origin!==b.origin||u.pathname!==('/admin/crm_kanban360/opportunity_center/timeline/'+opp))return false;return Object.entries({page:'1',limit:'20',type:'commercial_activity',sort:'newest'}).every(([k,v])=>{const a=u.searchParams.getAll(k);return a.length===1&&a[0]===v;});}catch{return false;}}
// Inert parsing of a bounded response. Only structured result metadata escapes this function.
function rescheduleResponseShape(j){
 const allowed=new Set(['success','data','result','payload','response','timeline','timeline_html','timeline_item','timeline_items','html','items','rows','activities','activity','records','history','content','markup','list','entries','pagination','meta','page','limit','total','count','has_more','next_page','opportunity','opportunity_id','activity_id','id','kind','type','state','status','owner_id','responsible_id','due_date','due_time','due_at','next_activity','next_action','card','message','errors','csrf','body','rendered','rendered_html']);
 const fields=[];let budget=40;const kind=v=>v===null?'null':Array.isArray(v)?'array':typeof v;
 function walk(v,path,depth){if(depth>4||budget<=0||!v||typeof v!=='object')return;if(Array.isArray(v)){fields.push({path,type:'array',count:v.length});budget--;if(v.length)walk(v[0],path+'[]',depth+1);return;}
  const keys=Object.keys(v);fields.push({path,type:'object',unknownFields:keys.filter(k=>!allowed.has(k)).length});budget--;
  for(const k of keys){if(budget<=0)break;if(!allowed.has(k))continue;const a=v[k],p=path+'.'+k;if(a&&typeof a==='object')walk(a,p,depth+1);else{fields.push({path:p,type:kind(a),...(typeof a==='string'?{length:a.length}:{})});budget--;}}
 }
 walk(j,'$',0);return fields;
}
function rescheduleTimelineBody(xhr,opp,key,desired){
 const out={result:'not_ready',readyState:Number.isInteger(xhr?.readyState)?xhr.readyState:null,httpStatus:Number.isInteger(xhr?.status)?xhr.status:null};
 if(out.readyState!==4)return out;if(out.httpStatus!==200){out.result='http_not_success';return out;}
 try{let j=xhr.responseJSON,raw=null,format='json';if(j===undefined||j===null){const text=xhr.responseText;if(typeof text!=='string'||!text.trim())return {...out,result:'body_unavailable'};if(text.length>1000000)return {...out,result:'body_too_large'};if(text.trimStart().startsWith('<')){raw=text;format='html';}else{try{j=JSON.parse(text);}catch{return {...out,result:'unsupported_body'};}}}
 if(raw===null){if(!j||typeof j!=='object'||Array.isArray(j))return {...out,result:'unsupported_json',format};if(j.success===false||j.data?.success===false)return {...out,result:'response_failure',format};if(shadowIdentity([j.opportunity_id,j.opportunity?.id,j.data?.opportunity_id],opp)==='conflict')return {...out,result:'opportunity_conflict',format};const values=[j.timeline_html,j.html,j.data?.timeline_html,j.data?.html,typeof j.data==='string'?j.data:null].filter(v=>typeof v==='string'&&v.trim());const unique=[...new Set(values)];if(unique.length!==1)return {...out,result:unique.length?'ambiguous_html':'html_not_found',format,shape:rescheduleResponseShape(j)};raw=unique[0];}
 if(typeof raw!=='string'||raw.length>1000000)return {...out,result:'body_too_large',format};const t=document.createElement('template');t.innerHTML=raw;const lines=[...t.content.querySelectorAll('li[data-kind="activity"]')];const matches=lines.filter(li=>shadowId(li.getAttribute('data-activity-id'))===key);const summary={...out,format,activityRows:lines.length,matchingRows:matches.length};if(lines.length>250)return {...summary,result:'too_many_rows'};if(matches.length!==1)return {...summary,result:matches.length?'duplicate_id':'target_not_found'};const li=matches[0],rows=shadowProjection(t.content),a=rows?.find(v=>v.key===key);if(!a?.valid||li.hasAttribute('data-id')&&shadowId(li.getAttribute('data-id'))!==key)return {...summary,result:'invalid_target'};if(shadowIdentity(a.opps,opp)!=='match')return {...summary,result:'row_opportunity_unverified'};if(a.state!=='scheduled'||a.owner!==ME_ID||a.due!==desired)return {...summary,result:'state_due_owner_mismatch'};if(rows.filter(v=>['scheduled','overdue'].includes(v.state)).length!==1)return {...summary,result:'multiple_pending_rows'};return {...summary,result:'match'};
 }catch{return {...out,result:'body_read_error'};}
}
function shadowParam(data,key){try{let vals;if(typeof data==='string')vals=new URLSearchParams(data).getAll(key);else if(data&&typeof data.getAll==='function')vals=data.getAll(key);else if(data&&typeof data==='object'&&Object.prototype.hasOwnProperty.call(data,key))vals=Array.isArray(data[key])?data[key]:[data[key]];else vals=[];return {present:vals.length>0,value:vals.length===1?shadowId(vals[0]):'',invalid:vals.length>1||vals.length===1&&!shadowId(vals[0])};}catch{return {present:true,value:'',invalid:true};}}
function shadowIdentity(values,expected){const present=values.filter(v=>v!==undefined&&v!==null&&v!=='');if(!present.length)return 'missing';return present.every(v=>shadowId(v)===expected)?'match':'conflict';}
function shadowProjection(root){const nodes=[...root.querySelectorAll('li[data-kind="activity"]')];if(nodes.length>250)return null;return nodes.map(li=>{const k=shadowId(li.getAttribute('data-activity-id')),checks=[...li.querySelectorAll('input.crm360-occ-complete-activity[data-activity-id][data-opportunity-id]')];const opps=[li.getAttribute('data-opportunity-id'),...checks.map(e=>e.getAttribute('data-opportunity-id'))].filter(v=>v!==null&&v!=='');const title=fold(li.querySelector('.crm360-history-card-title')?.textContent||'');return {key:k,state:li.getAttribute('data-activity-state')||'',due:structuredSlot(li.getAttribute('data-due-date'),li.getAttribute('data-due-time')),owner:shadowId(li.getAttribute('data-owner-id')),opps,valid:!!k&&checks.length<=1&&checks.every(e=>shadowId(e.getAttribute('data-activity-id'))===k),channelTitle:title};});}
function shadowHtmlProjection(html){if(typeof html!=='string'||!html.trim()||html.length>1000000)return null;const t=document.createElement('template');t.innerHTML=html;return shadowProjection(t.content);}
function shadowMarkupStats(html,key){if(typeof html!=='string'||!html.trim()||html.length>1000000)return null;const t=document.createElement('template');t.innerHTML=html;const lines=[...t.content.querySelectorAll('li[data-kind="activity"]')];const nodes=[...t.content.querySelectorAll('[data-activity-id]')];return {activityLines:lines.length,linesWithId:lines.filter(n=>!!shadowId(n.getAttribute('data-activity-id'))).length,matchingLines:lines.filter(n=>shadowId(n.getAttribute('data-activity-id'))===key).length,matchingDescendants:nodes.filter(n=>!n.matches('li[data-kind="activity"]')&&n.closest('li[data-kind="activity"]')&&shadowId(n.getAttribute('data-activity-id'))===key).length,matchingOtherNodes:nodes.filter(n=>!n.closest('li[data-kind="activity"]')&&shadowId(n.getAttribute('data-activity-id'))===key).length};}
function shadowEvaluate(p,rows,x,opp){if(!Array.isArray(rows))return 'no_structured_history';const planned=x.date+' '+x.time;const pick=k=>rows.filter(a=>a.key===k);const fresh=pick(p.newKey);if(fresh.length!==1)return fresh.length?'duplicate_new':'new_not_visible';const a=fresh[0];if(!a.valid||shadowIdentity(a.opps,opp)==='conflict')return 'new_identity_conflict';if(a.state!=='scheduled'||a.due!==planned||a.owner!==ME_ID)return 'new_state_due_owner_mismatch';const titles=QUICK_CHANNELS[x.channel||'note']?.titles||[];if(!titles.includes(a.channelTitle.replace(/^atividade agendada:\s*/,'')))return 'new_channel_title_unverified';if(p.kind==='complete_activity'){const old=pick(p.oldKey);if(old.length!==1)return old.length?'duplicate_old':'old_not_visible';const o=old[0];if(!o.valid||shadowIdentity(o.opps,opp)==='conflict'||o.state!=='completed'||o.owner!==ME_ID||o.due!==x.oldSlot)return 'old_completion_unverified';}return 'match';}
function createShadowProof(r,x,log,now){const phases={save:null,completion:null};let phase=null,errors=0;const keys=()=>({save:'save_interaction',completion:'complete_activity'});const context=d=>{try{return !!d&&drawer()===d&&drawerIdentity(d).length===1&&drawerIdentity(d)[0]===r.id&&ownerOf(d)==='mine'&&isOpenOpportunity(d)&&stageOf(d)===x.stage;}catch{return false;}};
 const invalidate=(p,why)=>{if(!p)return;p.invalid=why;p.candidate=null;};
 function mark(name){try{if(name==='save_click'||name==='completion_click'){phase=name==='save_click'?'save':'completion';const d=drawer();phases[phase]={kind:keys()[phase],origin:d,armedAt:now(),count:0,reason:context(d)?'waiting_for_request':'context_unverified',invalid:context(d)?'':'context_unverified',candidate:null,oldKey:shadowId(x.oldKey),known:new Set((x.preexistingKeys||[]).map(shadowId).filter(Boolean)),newKey:phase==='completion'?shadowId(x.newKey):'',legacyAt:null};}else if(name==='save_proof'&&phases.save)phases.save.legacyAt=now();else if(name==='completion_wait_end'&&phases.completion)phases.completion.legacyAt=now();}catch{errors++;}}
 function sent(rec){try{const p=phases[phase];if(!p||!['save_interaction','complete_activity','postpone_activity','cancel_activity'].includes(rec.kind.name))return;if(rec.kind.name!==p.kind){invalidate(p,'overlapping_mutation');return;}p.count++;if(p.count!==1){invalidate(p,'multiple_requests');return;}p.rec=rec;if(rec.method!=='POST'||!context(p.origin)){invalidate(p,'method_or_context_unverified');return;}if(rec.opp.invalid||rec.opp.present&&rec.opp.value!==r.id){invalidate(p,'request_opportunity_conflict');return;}if(p.kind==='complete_activity'&&(!p.oldKey||rec.activity.invalid||rec.activity.value!==p.oldKey)){invalidate(p,'completion_target_unverified');return;}p.reason='waiting_for_response';}catch{errors++;}}
 function inspect(p,rows,source){if(!p||p.invalid||p.candidate||!p.responseOK)return;try{if(p.departed||!context(p.origin)){p.reason='original_drawer_not_available';return;}const why=shadowEvaluate(p,rows,x,r.id);p.reason=why;if(source==='response_html')p.htmlResult=why;else p.domResult=why;if(why==='match'){p.candidate={source,at:now(),key:p.newKey,oldKey:p.oldKey};log('shadow:candidate',{},{proofPhase:p.kind,source});}}catch{errors++;}}
 function response(rec,j,status){try{const p=Object.values(phases).find(v=>v?.rec===rec);if(!p||p.invalid||p.responseOK)return;if(status<200||status>=300||j?.success!==true){p.reason='response_not_success';return;}const v=[rec.opp.value,j.opportunity_id,j.opportunity?.id,j.activity?.opportunity_id,j.card?.opportunity_id,j.interaction?.opportunity_id];const identity=shadowIdentity(v,r.id);p.identity=identity;p.markup=shadowMarkupStats(j.timeline_html,p.kind==='save_interaction'?shadowId(j.activity_id):p.newKey);p.itemShape={type:typeof j.timeline_item,hasActivityId:typeof j.timeline_item==='object'&&j.timeline_item!==null&&!!shadowId(j.timeline_item.activity_id)};p.identityEvidence={routeNumberMatches:rec.kind.pathId===r.id,requestActivityMatches:!!p.oldKey&&rec.activity.value===p.oldKey,returnedActivityMatches:!!p.oldKey&&shadowId(j.activity_id)===p.oldKey,cardHasId:!!shadowId(j.card?.id),cardIdMatches:shadowId(j.card?.id)===r.id,explicitFields:v.map((value,i)=>value!==undefined&&value!==null&&value!==''?i:null).filter(i=>i!==null)};if(identity!=='match'){p.reason='response_opportunity_'+identity;return;}const k=shadowId(j.activity_id);if(p.kind==='save_interaction'){if(!k||k===p.oldKey||p.known.has(k)||j.activity?.id!==undefined&&shadowId(j.activity.id)!==k){p.reason='created_id_unverified';return;}p.newKey=k;}else if(!p.newKey||!k||k!==p.oldKey||j.activity?.id!==undefined&&shadowId(j.activity.id)!==k){p.reason='completed_id_unverified';return;}p.responseOK=true;p.responseAt=now();p.reason='waiting_for_structured_history';inspect(p,shadowHtmlProjection(j.timeline_html),'response_html');if(!p.candidate&&context(p.origin))inspect(p,shadowProjection(p.origin),'live_dom');}catch{errors++;}}
 function observe(){try{const p=phases[phase];if(!p||p.candidate||p.invalid||!p.responseOK||p.departed)return;if(!context(p.origin)){p.departed=true;return;}inspect(p,shadowProjection(p.origin),'live_dom');}catch{errors++;}}
 function left(){const p=phases[phase];if(p)p.departed=true;}
 function reconcile(d){try{const p=phases[phase];if(!p||!p.departed||!context(d)||!p.newKey)return;p.reconciliation={at:now(),result:shadowEvaluate(p,shadowProjection(d),x,r.id),source:'reopened_dom',countsAsCandidate:false};}catch{errors++;}}
 function finish(){const out={mode:'observe_only',affectsWrites:false,errors};for(const [name,p] of Object.entries(phases)){if(!p)continue;const legacyConfirmed=!!x.newKey&&p.legacyAt!==null&&(name==='save'||x.status==='done');const agrees=legacyConfirmed&&p.candidate? p.candidate.key===x.newKey&&(name!=='completion'||p.candidate.oldKey===x.oldKey):null;out[name]={requestCount:p.count,requestId:p.rec?.seq,identity:p.identity||'unverified',identityEvidence:p.identityEvidence,markup:p.markup,itemShape:p.itemShape,reconciliation:p.reconciliation,responseOK:!!p.responseOK,responseAtMs:p.responseAt??null,htmlResult:p.htmlResult||'not_tested',domResult:p.domResult||'not_tested',candidate:!!p.candidate&&!p.invalid,reason:p.invalid||p.reason,source:p.candidate?.source||null,readyAtMs:p.candidate?.at??null,legacyAtMs:p.legacyAt,legacyConfirmed,agreement:agrees,phasePotentialMs:agrees===true?Math.max(0,p.legacyAt-p.candidate.at):null};}return out;}
 function failure(rec){const p=Object.values(phases).find(v=>v?.rec===rec);invalidate(p,'transport_failure');}
 function overflow(){invalidate(phases[phase],'request_limit_reached');}
 return {mark,sent,response,observe,left,finish,failure,overflow,reconcile};
}

let currentTrace=null;
function traceSnapshot(r){try{const a=liveCard(r),c=a?.closest('.crm360-card'),d=drawer(),same=d&&drawerIdentity(d).length===1&&drawerIdentity(d)[0]===r.id;return {lockVersion:id(c?.getAttribute('data-lock-version'))||undefined,cardDue:structuredSlot((c?.getAttribute('data-next-due-at')||'').split(' ')[0],(c?.getAttribute('data-next-due-at')||'').split(' ')[1])||undefined,drawerSame:!!same,activityRows:same?all('li[data-kind="activity"]',d).length:undefined};}catch{return {};}}
function startNativeTrace(r,x){const trace={started:performance.now(),events:[],dropped:0,listener:false,net:false,cardObserver:false,phase:'start',stop:()=>{}};const ids=new Map();const alias=v=>{const k=id(v);if(!k||k==='0')return undefined;if(!ids.has(k))ids.set(k,'activity_'+(ids.size+1));return ids.get(k);};
 const slotOf=v=>{const p=String(v??'').replace('T',' ').split(' ');return structuredSlot(p[0],p[1])||undefined;};
 const log=(event,data={},extra={})=>{if(trace.events.length>=200){trace.dropped++;return;}trace.events.push({ms:Math.round(performance.now()-trace.started),phase:trace.phase,event,activity:alias(data.activityId??data.activity_id),due:slotOf(data.dueAt??data.due_at),...extra,...traceSnapshot(r)});};
 const now=()=>Math.round(performance.now()-trace.started);const shadow=createShadowProof(r,x,log,now);
 trace.mark=phase=>{trace.phase=phase;log('script:'+phase);shadow.mark(phase);};
 const stops=[];
 // History: watch the overlay, not a single drawer node, so a drawer recreated by a reopen is still observed. Read-only.
 try{const ho=new MutationObserver(records=>{try{if(!['save_click','save_proof','completion_click','completion_wait_end','reschedule_click','reschedule_verified','end'].includes(trace.phase))return;const d=drawer();if(!d||drawerIdentity(d).length!==1||drawerIdentity(d)[0]!==r.id)return;const sel='li.crm360-occ-timeline-item';const lis=new Set();for(const m of records){const t=m.target.nodeType===1?m.target:m.target.parentElement;if(!d.contains(t))continue;const own=t?.closest(sel);if(own)lis.add(own);for(const n of [...m.addedNodes])if(n.nodeType===1){if(n.matches(sel))lis.add(n);n.querySelectorAll?.(sel).forEach(e=>lis.add(e));}}if(!lis.size)return;const acts=[...lis].filter(li=>li.isConnected&&li.getAttribute('data-kind')==='activity').slice(0,6).map(li=>({activity:alias(li.getAttribute('data-activity-id')),state:li.getAttribute('data-activity-state')||undefined,due:structuredSlot(li.getAttribute('data-due-date'),li.getAttribute('data-due-time'))||undefined,mine:li.getAttribute('data-owner-id')===ME_ID}));log('dom:timeline_changed',{},{items:lis.size,activities:acts});shadow.observe();shadow.reconcile(d);}catch{}});ho.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-activity-state','data-status','data-completed','data-activity-id','data-due-date','data-due-time','data-owner-id']});stops.push(()=>ho.disconnect());trace.historyObserver=true;}catch{}
 // Kanban card attributes updated from server data (lock version, next due, colour). Read-only.
 try{const board=one('#crm360-kanban-board');if(board){const co=new MutationObserver(records=>{try{for(const m of records){const t=m.target;if(m.type!=='attributes'||!t.classList?.contains('crm360-kanban-card')||id(t.getAttribute('data-opportunity-id'))!==r.id)continue;const to=t.getAttribute(m.attributeName);if(to===m.oldValue)continue;const norm=v=>m.attributeName==='data-next-due-at'?slotOf(v):m.attributeName==='data-lock-version'?id(v)||v:v||undefined;log('card:'+m.attributeName.replace('data-',''),{},{from:norm(m.oldValue),to:norm(to)});}}catch{}});co.observe(board,{subtree:true,attributes:true,attributeOldValue:true,attributeFilter:['data-lock-version','data-next-due-at','data-updated-at','data-color-state']});stops.push(()=>co.disconnect());trace.cardObserver=true;}}catch{}
 try{const jq=window.jQuery;if(typeof jq==='function'){
  const names=['crm360:opportunity:next-step-saved','crm360:opportunity-center:loaded','crm360:opportunity-center:closed','crm360:opportunity-center:activity-postponed','crm360:kanban:card-updated','crm360:kanban:card-color-changed'].map(n=>n+'.sphubs068Trace').join(' ');
  const handler=(e,data)=>{try{const opp=data&&id(data.opportunityId??data.opportunity_id);if(opp&&opp!==r.id)return;if(opp===r.id&&e.type==='crm360:opportunity-center:closed')shadow.left();log(e.type,data||{},{eventOpportunity:shadowIdentity([data?.opportunityId,data?.opportunity_id],r.id),eventSuccess:typeof data?.success==='boolean'?data.success:undefined,naActivity:alias(data?.next_activity?.id),fields:data&&typeof data==='object'?Object.keys(data).slice(0,15):undefined});}catch{}};
  jq(document).on(names,handler);stops.push(()=>jq(document).off(names,handler));trace.listener=true;
  // Correlate transport by the exact jqXHR object, including local completion callbacks.
  const sent=new WeakMap(),requests=[];let active=true,seq=0,handlerErrors=0,unmatchedGlobal=0,overflow=0;
  const finishRequest=(rec,xhr,origin,category)=>{if(!active)return;try{if(origin==='direct'){if(rec.direct)return;rec.direct=true;rec.category=category;}else{if(rec.global)return;rec.global=true;}const dur=Math.max(0,now()-rec.start);if(origin==='direct')rec.directMs=dur;else rec.globalMs=dur;rec.status=Number(xhr.status)||0;
   let j=xhr.responseJSON;if(!j&&['save_interaction','complete_activity'].includes(rec.kind.name)){try{j=JSON.parse(xhr.responseText);}catch{j=null;}}
   if(['save_interaction','complete_activity'].includes(rec.kind.name)){if(origin==='direct'&&category!=='success')shadow.failure(rec);else if(!rec.category||rec.category==='success')shadow.response(rec,j,rec.status);}
   const na=j&&(j.next_activity||j.next_action);const event=origin==='direct'?'net:direct:':'net:done:';
   log(event+rec.kind.name,{},{requestId:rec.seq,status:rec.status,durMs:dur,category:origin==='direct'?category:undefined,success:typeof j?.success==='boolean'?j.success:undefined,responseActivity:alias(j?.activity_id),responseOpportunity:rec.kind.name==='postpone_activity'?shadowIdentity([j?.opportunity_id,j?.opportunity?.id,j?.activity?.opportunity_id,j?.card?.opportunity_id,j?.card?.id],r.id):undefined,completedActivity:rec.kind.name==='complete_activity'?alias(rec.activity.value):undefined,nextActivity:alias(na?.id||na?.activity_id),nextDue:slotOf(na?.due_at||(na?.due_date?na.due_date+' '+(na.due_time||''):'')),cardLock:id(j?.card?.lock_version)||undefined,cardNext:slotOf(j?.card?.next_due_at),fields:j&&typeof j==='object'?Object.keys(j).filter(k=>/^[a-zA-Z_][a-zA-Z_0-9]{0,60}$/.test(k)).slice(0,25):undefined});
  }catch{handlerErrors++;}};
  const onSend=(e,xhr,s)=>{try{const k=shadowRoute(s.url);if(!k)return;if(!['save_interaction','complete_activity','postpone_activity','cancel_activity'].includes(k.name)&&k.pathId!==r.id)return;if(requests.length>=200){overflow++;shadow.overflow();return;}const rec={seq:++seq,kind:k,start:now(),phase:trace.phase,method:String(s.type||s.method||'').toUpperCase(),opp:shadowParam(s.data,'opportunity_id'),activity:shadowParam(s.data,'activity_id'),direct:false,global:false,hasDone:typeof xhr.done==='function',hasFail:typeof xhr.fail==='function',callbacksInstalled:false,xhr,timelineQueryOK:k.name==='timeline'&&rescheduleTimelineRoute(s.url,r.id)};sent.set(xhr,rec);requests.push(rec);log('net:send:'+k.name,{},{requestId:rec.seq,method:rec.method==='POST'?'POST':rec.method==='GET'?'GET':'other',requestOpportunity:rec.opp.invalid?'invalid':rec.opp.present?(rec.opp.value===r.id?'match':'other'):'missing',pathMatchesOpportunity:k.pathId===r.id,requestActivity:alias(rec.activity.value)});shadow.sent(rec);
   // Add callbacks only; never abort, retry, change settings or send requests.
   if(typeof xhr.done==='function'&&typeof xhr.fail==='function'){xhr.done(()=>finishRequest(rec,xhr,'direct','success'));xhr.fail((_jq,textStatus)=>finishRequest(rec,xhr,'direct',['abort','timeout','parsererror','error','canceled'].includes(textStatus)?textStatus:'other_failure'));rec.callbacksInstalled=true;}
  }catch{handlerErrors++;}};
  const onDone=(e,xhr,s)=>{try{const rec=sent.get(xhr);if(rec)finishRequest(rec,xhr,'global');else if(shadowRoute(s.url))unmatchedGlobal++;}catch{handlerErrors++;}};
  jq(document).on('ajaxSend.sphubs069Trace',onSend).on('ajaxComplete.sphubs069Trace',onDone);stops.push(()=>{active=false;jq(document).off('ajaxSend.sphubs069Trace',onSend).off('ajaxComplete.sphubs069Trace',onDone);});trace.net=true;
  trace.timelineSettled=()=>{const reads=requests.filter(q=>q.kind.name==='timeline'&&q.phase==='reschedule_click');return reads.length===1&&reads[0].xhr?.readyState===4;};
  trace.readRescheduleTimeline=(key,desired)=>{try{const reads=requests.filter(q=>q.kind.name==='timeline'&&q.phase==='reschedule_click');if(reads.length!==1)return {result:reads.length?'multiple_timeline_requests':'timeline_not_observed',requestCount:reads.length};const q=reads[0],posted=trace.events.filter(e=>e.event==='crm360:opportunity-center:activity-postponed');if(q.method!=='GET'||q.kind.pathId!==r.id||!q.timelineQueryOK||q.opp.invalid||q.opp.present&&q.opp.value!==r.id||posted.length!==1||posted[0].ms>q.start)return {result:'read_context_unverified',requestId:q.seq};if(q.category&&q.category!=='success')return {result:'read_callback_failure',requestId:q.seq};if(!q.timelineResult||['not_ready','body_unavailable'].includes(q.timelineResult.result))q.timelineResult=rescheduleTimelineBody(q.xhr,r.id,key,desired);return {...q.timelineResult,requestId:q.seq};}catch{return {result:'read_observer_error'};}};
  trace.readReschedulePost=(key,desired)=>{try{
   const writes=requests.filter(q=>['save_interaction','complete_activity','postpone_activity','cancel_activity'].includes(q.kind.name));
   if(writes.length!==1)return {result:'write_count_unverified',requestCount:writes.length};
   const q=writes[0];if(q.kind.name!=='postpone_activity'||q.phase!=='reschedule_click'||q.method!=='POST'||q.kind.pathId!==r.id||q.activity.invalid||q.activity.value!==key||q.opp.invalid||q.opp.present&&q.opp.value!==r.id||q.category!=='success'||!q.direct)return {result:'post_context_unverified',requestId:q.seq};
   const j=q.xhr?.responseJSON;if(!j||j.success!==true||shadowId(j.activity_id)!==key||shadowIdentity([j.opportunity_id,j.opportunity?.id,j.activity?.opportunity_id,j.card?.opportunity_id,j.card?.id],r.id)!=='match')return {result:'post_identity_unverified',requestId:q.seq};
   if(typeof j.timeline_html!=='string'||!j.timeline_html.trim())return {result:'post_html_not_found',requestId:q.seq,shape:rescheduleResponseShape(j)};
   // Use only the observed timeline_html field, not unrelated fragments in the POST.
   if(!q.postResult)q.postResult=rescheduleTimelineBody({readyState:q.xhr.readyState,status:q.xhr.status,responseJSON:{success:true,opportunity_id:r.id,timeline_html:j.timeline_html}},r.id,key,desired);
   return {...q.postResult,requestId:q.seq};
  }catch{return {result:'post_observer_error'};}};
  trace.transport=()=>({handlerErrors,unmatchedGlobal,overflow,requests:requests.map(q=>({requestId:q.seq,kind:q.kind.name,phase:q.phase,startMs:q.start,direct:q.direct,global:q.global,directMs:q.directMs,globalMs:q.globalMs,status:q.status,category:q.category||null,pendingAtStop:!q.direct&&!q.global,hasDone:q.hasDone,hasFail:q.hasFail,callbacksInstalled:q.callbacksInstalled,readyStateAtStop:Number.isInteger(q.xhr?.readyState)?q.xhr.readyState:null,httpStatusAtStop:Number.isInteger(q.xhr?.status)?q.xhr.status:null}))});
 }}catch{}
 trace.stop=()=>{for(const s of stops){try{s();}catch{}}};
 trace.finish=()=>({shadow:shadow.finish(),transport:trace.transport?.()||null,listener:trace.listener,net:trace.net,historyObserver:!!trace.historyObserver,cardObserver:trace.cardObserver,events:trace.events,dropped:trace.dropped,activityAliases:[...ids].map(([k,v])=>({alias:v,role:k===x.oldKey&&k===x.newKey?'rescheduled':k===x.oldKey?'old':k===x.newKey?'new':'other'}))});return trace;
}
function traceMark(phase){try{currentTrace?.mark(phase);}catch{}}
async function runOne(r,x,options={}){let trace=null;try{trace=startNativeTrace(r,x);}catch{}currentTrace=trace;try{traceMark('start');return await runOneImpl(r,x,options);}catch(e){
 if(!['done','skipped','pending','uncertain'].includes(x.status)){
  x.phase=x.status;x.status='uncertain';x.error=e.message;
  try{persistJournal();}catch(e){fault('agenda','fila','gravar_pendencia','critica',e,{recoverable:true});}
 }
 throw e;
}finally{traceMark('end');try{trace?.stop();if(trace)x.nativeTrace=trace.finish();}catch{}currentTrace=null;try{persistJournal();}catch(e){fault('agenda','fila','gravar_pendencia','critica',e,{recoverable:true});}}}
async function runOneImpl(r,x,options={}){
 if(!future(x.date,x.time)){mark(x,'skipped','Data planejada não é mais futura.');return;}
 if(!liveCard(r)||(await settleLiveState(r,x.state))!==x.state){mark(x,'skipped','Card ausente ou agenda alterada desde a prévia.');return;}
 let d=options.alreadyOpen?checkedLive(r):await openForExec(r);
 if(ownerOf(d)!=='mine'||!isOpenOpportunity(d)){mark(x,'skipped','Responsável ou status mudou.');if(!options.keepOpen)await closeForExec(r);return;}
 if(!noDraft(d))throw Error('Existe rascunho; não vou sobrescrever.');
 if(stageOf(d)!==x.stage){mark(x,'skipped','Etapa mudou desde a leitura.');if(!options.keepOpen)await closeForExec(r);return;}
 await settleLiveState(r,x.state);const slot=currentSlot(d),planned=x.date+' '+x.time;
 const collective=journal?.mode==='collective'||journal?.mode==='quick_followup';
 if(collective){const proof=batchProof(d,r,x);if(!proof.ok||!sameApproval(x.approval,proof.proof)){mark(x,'skipped',proof.ok?'Atividade mudou após aprovação coletiva; confira novamente.':proof.reason);if(!options.keepOpen)await closeForExec(r);return;}}
 if(replacesOld(x)){
  const old=approvedOldRow(d,r,x,slot);const others=activityRows(d,r).filter(a=>a.open);
  if(!slot||future(...slot.split(' '))!==(x.state==='ok')||!old||others.length!==1){mark(x,'skipped','Atividade anterior não identificada de modo único.');if(!options.keepOpen)await closeForExec(r);return;}
  const decision=collective?'approve':await askActivity(r,old,x,slot);
  if(decision==='skip'){mark(x,'skipped','Ignorada por escolha explícita no painel.');if(!options.keepOpen)await closeForExec(r);return;}
  await scanGate();await settleLiveState(r,x.state);d=checkedLive(r);const rechecked=approvedOldRow(d,r,x,slot);
  if(!rechecked||rechecked.key!==old.key||rechecked.text!==old.text||currentSlot(d)!==slot||liveState(r)!==x.state||stageOf(d)!==x.stage||activityRows(d,r).filter(a=>a.open).length!==1||!noDraft(d)||!future(x.date,x.time))throw Error('Atividade mudou durante a aprovação; nenhuma gravação iniciada neste card.');
  x.oldKey=old.key;x.oldSlot=slot;
 }else if(!currentNone(d)||activityRows(d,r).some(a=>a.open)){mark(x,'skipped','Card já possui atividade ou estado não confirmado.');if(!options.keepOpen)await closeForExec(r);return;}
 if(plannedSlotConflict(activityRows(d,r),x,x.oldKey?{key:x.oldKey}:null)){mark(x,'skipped','Já existe outra atividade no horário planejado.');if(!options.keepOpen)await closeForExec(r);return;}
 const c=x.channel||'note';if(!allowedChannel(c))throw Error('Canal não autorizado.');
 mutationContext(d,r,x.stage);
 if(userInteractionForms.has(one('#crm360-occ-interaction-form',d)))throw Error('Formulário editado. Confira o card antes de registrar.');
 if(x.oldKey)requireTask(d,r,x.oldKey);
 if(journal?.mode==='quick_followup'&&activeQuickChannel(d)!==c){const tab=channelTab(d,c);if(!tab||!activeQuickChannel(d)||!noDraft(d)||hasOtherModal())throw Error('Canal ou rascunho não confirmado; nada registrado.');tab.click();await until(()=>{const live=checkedLive(r);return activeQuickChannel(live)===c&&noDraft(live)&&fieldsFor(live,c)?true:null;},'canal '+QUICK_CHANNELS[c].label+' estabilizar',200);d=checkedLive(r);}
 let f=fieldsFor(d,c);if(!f)throw Error('Formulário do canal ou responsável do compromisso não confirmado.');
 const allowedDates=[f.da.value,f.ti.value],sourceForm=f.f;
 if(userInteractionForms.has(sourceForm)||(allowedDates[0]||allowedDates[1])&&allowedDates.join(' ')!==slot)throw Error('Revise a data ou hora já preenchida no CRM.');
 if(!alertVisible(f.da)||!alertVisible(f.ti)){if(!alertVisible(f.tg)||f.tg.disabled)throw Error('Controle Programar próximo passo indisponível.');f.tg.click();}
 await until(()=>{const d=checkedLive(r),f=fieldsFor(d,c);return f&&alertVisible(f.da)&&alertVisible(f.ti)&&!f.da.disabled&&!f.ti.disabled&&!f.da.readOnly&&!f.ti.readOnly?f:null;},'campos do próximo passo');
 await settleLiveState(r,x.state);d=checkedLive(r);f=fieldsFor(d,c);if(!f||!noDraft(d)||hasOtherModal()||!alertVisible(f.da)||!alertVisible(f.ti)||!future(x.date,x.time)||currentSlot(d)!==slot||liveState(r)!==x.state||stageOf(d)!==x.stage)throw Error('Estado mudou antes de preencher.');
 if(x.oldKey&&approvedOldRow(d,r,x,slot)?.key!==x.oldKey)throw Error('Atividade original mudou.');
 if(collective&&!sameApproval(x.approval,batchProof(d,r,x).proof))throw Error('Dados mudaram antes de preparar a nota.');
 if(f.f!==sourceForm||userInteractionForms.has(sourceForm)||quickEditedForms.has(one('#crm360-occ-edit-form',d)))throw Error('O formulário foi alterado durante a preparação.');
 mark(x,'preparing');setField(f.bo,x.note);setField(f.da,x.date);setField(f.ti,x.time);
 await scanGate();await settleLiveState(r,x.state);d=checkedLive(r);f=fieldsFor(d,c);
 if(!f||f.bo.value!==x.note||f.da.value!==x.date||f.ti.value!==x.time||!future(x.date,x.time)||currentSlot(d)!==slot||liveState(r)!==x.state||stageOf(d)!==x.stage||hasOtherModal()||!alertVisible(f.da)||!alertVisible(f.ti)||all('input[type=file]',f.f).some(e=>e.files?.length)||x.oldKey&&approvedOldRow(d,r,x,slot)?.key!==x.oldKey)throw Error('Dados divergiram antes de registrar.');
 if(collective&&!sameApproval(x.approval,batchProof(d,r,x).proof))throw Error('Dados mudaram antes de gravar; não repita sem revisar o rascunho.');
 // Persist the write intent BEFORE clicking. Never retry an uncertain write automatically.
 x.stageId=id(window.crm360CenterState?.bootstrap?.opportunity?.stage_id);
 x.preexistingKeys=activityRows(d,r).map(a=>a.key);const saveStarted=Date.now();mark(x,'save_requested');assertScan();mutationContext(d,r,x.stage,{filled:true});
 if(x.oldKey)requireTask(d,r,x.oldKey);
 if(f.f!==sourceForm||userInteractionForms.has(sourceForm)||!f.save.isConnected||f.ow.value!==ME_ID||f.da.value!==x.date||f.ti.value!==x.time||f.bo.value!==x.note)throw Error('Formulário mudou. Revise os campos.');
 // Pronto para concluir o anterior mesmo que o histórico ainda não mostre o novo (o número dele veio na resposta).
 const oldReady=d=>{
  const open=activityRows(d,r).filter(a=>a.open);
  if(approvedOldRow(d,r,x,x.oldSlot)?.key!==x.oldKey||open.some(a=>a.key!==x.oldKey&&a.key!==x.newKey)||![x.oldSlot,planned].includes(currentSlot(d))||!rescheduleFormClean(rescheduleNative(d,r),d))return false;
  if(!x.approvedOld)return true;
  const task=pendingTasks(d,r).find(t=>t.key===x.oldKey);return !!task&&taskSame(task,x.approvedOld);
 };
 const quick=journal?.mode==='quick_followup',saveWatch=quick?watchReply(r,x,'save_interaction'):null;let reply=null,fast=false;
 try{assertAgendaIntent(x);traceMark('save_click');f.save.click();if(saveWatch)reply=await saveWatch.result();}finally{saveWatch?.stop();}
 if(reply)x.saveReply=reply.reason;
 if(reply?.verdict==='refused'){x.saveProofMs=Date.now()-saveStarted;mark(x,'skipped','o CRM recusou e nada foi gravado. Veja o aviso do CRM; o texto continua no card');return;}
 if(reply?.verdict==='confirmed'){
  x.newKey=reply.key;
  fast=!!await replyApplied(r,d=>stageOf(d)===x.stage&&(x.oldKey?oldReady(d):currentSlot(d)===planned));
  if(!fast)delete x.newKey;
 }
 if(fast){
  x.saveProofMs=Date.now()-saveStarted;x.newProofMode='server_reply';
  traceMark('save_proof');mark(x,'save_observed');mark(x,'new_verified');d=checkedLive(r);
 }else{
  let savedProof;try{savedProof=await waitWriteProof(r,d=>{const found=stageOf(d)===x.stage&&exactNew(d,r,x);if(!found)x.proofDiagnostic=proofSummary(d,r,x);return !!found;},'confirmação do registro no histórico (não clique novamente)',500);}finally{x.saveProofMs=Date.now()-saveStarted;persistJournal();}
  traceMark('save_proof');mark(x,'save_observed');if(journal?.mode==='quick_followup'&&(savedProof?.fresh||(!x.oldKey&&await confirmReturn(r,x).catch(()=>false)))){x.reusedSaveProof=true;}else{if(x.serverConflict)throw Error('Servidor e histórico divergem. Confira o compromisso sem repetir.');d=await refreshOrReopen(r,Date.now()+40000,x);}d=checkedLive(r);
  const created=exactNew(d,r,x);if(stageOf(d)!==x.stage||!created||!taskIdentity(d,r,created.key))throw Error('Novo compromisso não localizado no card reaberto. Confira manualmente; não haverá novo registro.');
  x.newKey=created.key;x.newProofMode=created.proofMode;delete x.proofDiagnostic;mark(x,'new_verified');
 }
 let completionProof=null;
 if(x.oldKey){
  const old=approvedOldRow(d,r,x,x.oldSlot);
  if(!fast&&(!old||old.key!==x.oldKey||![x.oldSlot,planned].includes(currentSlot(d))||activityRows(d,r).filter(a=>a.open).length!==2))throw Error('Atividade antiga ou próxima ação mudou; confira manualmente.');
  // O CRM pode estar redesenhando o histórico neste instante: espera ele assentar em vez de travar o card.
  await scanGate();if(fast&&!await replyApplied(r,oldReady,12000))throw Error('O novo compromisso foi gravado, mas o anterior não apareceu para concluir. Conclua o anterior no card, sem registrar de novo.');
  d=checkedLive(r);const before=approvedOldRow(d,r,x,x.oldSlot);const again=exactNew(d,r,x);
  if(!before||before.key!==x.oldKey||(fast?!oldReady(d):again?.key!==x.newKey||activityRows(d,r).filter(a=>a.open).length!==2)||![x.oldSlot,planned].includes(currentSlot(d))||stageOf(d)!==x.stage||hasOtherModal()||!future(x.date,x.time))throw Error('Estado mudou antes da conclusão.');
  if(x.approvedOld){const tasks=pendingTasks(d,r);const approved=tasks.find(t=>t.key===x.oldKey);if(!approved||!taskSame(approved,x.approvedOld))throw Error('Atividade anterior não corresponde à aprovação. Novo registro preservado; confira manualmente.');}
  const completionStarted=Date.now();mark(x,'completion_requested');assertScan();mutationContext(d,r,x.stage);requireTask(d,r,x.oldKey);
  const doneWatch=quick?watchReply(r,x,'complete_activity'):null;let doneReply=null;
  try{assertAgendaIntent(x);traceMark('completion_click');before.e.click();if(doneWatch)doneReply=await doneWatch.result();}finally{doneWatch?.stop();}
  if(doneReply)x.completionReply=doneReply.reason;
  if(doneReply?.verdict==='refused')throw Error('O novo compromisso foi gravado, mas o CRM recusou concluir o anterior. Conclua o anterior no card, sem registrar de novo.');
  fast=doneReply?.verdict==='confirmed'&&!!await replyApplied(r,d=>stageOf(d)===x.stage&&currentSlot(d)===planned);
  if(fast){x.completionProofMs=Date.now()-completionStarted;traceMark('completion_wait_end');persistJournal();}
  else try{completionProof=await waitWriteProof(r,d=>{return stageOf(d)===x.stage&&currentSlot(d)===planned&&exactNew(d,r,x)?.key===x.newKey&&completedTaskProof(d,r,x.approvedOld||{key:x.oldKey})&&!busyInside(d);},'confirmação da conclusão e próxima ação',600);}finally{x.completionProofMs=Date.now()-completionStarted;traceMark('completion_wait_end');persistJournal();}
 }
 mark(x,'final_verification');
 if(fast){
  mark(x,'done');const localSaved=resultTouch(pid,r.id,options.outcome);replyRecheck(r,x);
  if(!options.keepOpen)await closeForExec(r,true);return localSaved;
 }
 // First follow-up was already verified after a fresh reopen, with no subsequent write.
 // Keep the second reopen for replacements (completion is a separate write).
 if(journal?.mode==='quick_followup'&&x.oldKey&&completionProof?.fresh){d=checkedLive(r);x.reusedCompletionProof=true;}else if(x.oldKey||journal?.mode!=='quick_followup'){d=await refreshOrReopen(r,Date.now()+40000,x);d=checkedLive(r);}else{d=checkedLive(r);x.redundantReopenAvoided=true;}

 const saved=exactNew(d,r,x);if(stageOf(d)!==x.stage||saved?.key!==x.newKey||currentSlot(d)!==planned||activityRows(d,r).filter(a=>a.open).length!==1||activityRows(d,r).some(a=>a.key===x.oldKey&&a.open)||!taskIdentity(d,r,x.newKey)||x.oldKey&&!completedTaskProof(d,r,x.approvedOld||{key:x.oldKey}))throw Error('Verificação final divergente. Revise manualmente.');
 mark(x,'done');const localSaved=resultTouch(pid,r.id,options.outcome);if(!options.keepOpen)await closeForExec(r,true);return localSaved;
}
async function startExecution(){
 if(priorPending())throw Error('Resolva a fila anterior antes de iniciar outra.');
 if(scanning||busy||drawer())throw Error('Feche o card atual e aguarde a operação.');
 if(!preparedCurrent()||!execConsent.checked)throw Error('Conclua a conferência e marque a autorização coletiva.');
 const chosen=prepared.results.filter(x=>x.ok&&x.include);
 if(!validBatchSize(chosen.length,+execLimit.value)||chosen.some(x=>!future(x.date,x.time)||!x.proof))throw Error('Conferência vencida ou seleção inválida. Gere novamente.');
 const items=chosen.map(x=>({id:x.id,state:x.state,stage:x.stage,date:x.date,time:x.time,note:x.note,approval:{...x.proof},status:'pending'}));
 const nextJournal={pipeline:pid,items,stop:'',started:Date.now(),limit:+execLimit.value,mode:'collective'};
 await executeJournal(nextJournal);
}
async function resumeExecution(){if(journal?.restored)throw Error('A autorização anterior expirou. Confira as pendências e faça uma nova prévia.');if(journal?.mode==='quick_followup')throw Error('Confira o acompanhamento no card; não retome automaticamente.');if(!journal||journal.pipeline!==pid||activePipeline()!==pid)throw Error('Leia o mesmo funil da fila salva.');if(journal.items.some(x=>!['pending','done','skipped'].includes(x.status)))throw Error('Existe operação incerta. Confira no CRM e encerre a fila após revisão; não será repetida automaticamente.');if(!execConsent.checked)throw Error('Marque a autorização para retomar.');if(journal.mode!=='collective'&&!confirm('Retomar somente itens ainda pendentes da fila?'))return;await executeJournal();}
async function executeJournal(nextJournal=null){if(scanning||busy||drawer())throw Error('Feche o card e aguarde outras operações.');if(!navigator.locks?.request)throw Error('Bloqueio entre abas indisponível; piloto não iniciado.');await executionLock(async lock=>{if(!lock)throw Error('Outra aba está executando uma fila.');checkStorage();
 if(scanning||busy||drawer()||activePipeline()!==pid||!execConsent.checked)throw Error('Estado da fila mudou.');
 if(nextJournal){
  if(priorPending()||!preparedCurrent()||nextJournal.pipeline!==pid)throw Error('Prévia mudou. Confira a fila novamente.');
  journal=nextJournal;persistJournal();prepared=null;renderPrepared();
 }
 if(!journal||journal.restored)throw Error('Faça nova conferência.');
 const priorScan=lastScan;let x=null;const executionStarted=Date.now();scanning=true;stopScan=false;pauseScan=false;pausedAt=0;pausedTotal=0;scanStarted=Date.now();popupAllowed=autoPopup.checked;popupLimit=+popupCap.value;popupClosed=0;lastScan={requested:journal.items.length,read:journal.items.filter(i=>['done','skipped'].includes(i.status)).length,manualPauses:0,manualResumes:0};journal.stop='';const controls=all('input,select,textarea',body);const was=controls.map(e=>e.disabled);controls.forEach(e=>{e.disabled=true;});try{persistJournal();for(const item of journal.items){x=item;if(x.status!=='pending')continue;scanContext='Execução · #'+x.id;await scanGate();const r=rows.find(r=>r.id===x.id);if(!r||cardBlocked(pid,x.id,{ignoreAgenda:true})){mark(x,'skipped',!r?'Card não carregado.':'Pendência individual; não gravado.');lastScan.read=journal.items.filter(i=>['done','skipped'].includes(i.status)).length;updateProgress();continue;}await runOne(r,x);lastScan.read=journal.items.filter(i=>['done','skipped'].includes(i.status)).length;updateProgress();}say('Fila finalizada. Confira o relatório de execução.');}catch(e){journal.stop=e.message;if(x&&!['pending','done','skipped'].includes(x.status))x.error=e.message;try{persistJournal();}catch(e){fault('agenda','fila','gravar_pendencia','critica',e,{recoverable:true});}say('Execução interrompida: '+e.message+' · confira o card antes de prosseguir.');}finally{journal.lastRun={elapsedSeconds:Math.round((Date.now()-executionStarted)/1000),popupTemporaryCloses:popupClosed,verificationReopens:lastScan?.verificationReopens||0,gateCalls:lastScan?.gateCalls||0,gateWaitMs:lastScan?.gateWaitMs||0,openCalls:lastScan?.openCalls||0,openMs:lastScan?.openMs||0,closeCalls:lastScan?.closeCalls||0,closeMs:lastScan?.closeMs||0,manualPauses:lastScan?.manualPauses||0,manualResumes:lastScan?.manualResumes||0};try{persistJournal();}catch(e){fault('agenda','fila','gravar_pendencia','critica',e,{recoverable:true});}lastScan=priorScan;scanning=false;stopScan=false;pauseScan=false;popupAllowed=false;pausedAt=0;scanContext='';controls.forEach((e,i)=>{e.disabled=was[i];});execConsent.checked=false;renderExecution();if(!drawer()&&activePipeline()===pid){const m=msg.textContent;try{scan();say(m+' · Indicadores relidos do Kanban.');}catch(e){say(m+' · Releia o Kanban manualmente.');}}else render();}});}
planBox.insertBefore(execBox,plList);


// load only the documented native pagination buttons, sequentially.
// No direct requests, no filter changes, no write operations or retries on elapsed time.
const LOAD_SELECTOR='button.crm360-kanban-load-more';
const LOAD_LIMIT=250;
function paginationBoard(){const b=one('#crm360-kanban-board');return alertVisible(b)?b:null;}
function paginationCards(b){return all('.crm360-card.crm360-kanban-card',b).filter(visible);}
function paginationIds(b){return paginationCards(b).map(c=>{const a=one('a.crm360-card-title.crm360-kanban-card-title',c),sig=all('.crm360-card-task-signal',c);const keys=[...new Set([c.getAttribute('data-opportunity-id'),a?.getAttribute('data-crm360-open-opportunity'),...sig.map(x=>x.getAttribute('data-opportunity-id'))].map(id).filter(Boolean))];return keys.length===1?keys[0]:'';});}
function paginationSnapshot(b){const ids=paginationIds(b);if(ids.some(x=>!x)||new Set(ids).size!==ids.length)throw Error('Cards sem ID único durante carregamento. Releia o Kanban.');return new Set(ids);}
function paginationButtons(b){return all(LOAD_SELECTOR,b).filter(alertVisible);}
function loadControl(b,board){const column=b.closest('.crm360-kanban-column'),stage=id(b.getAttribute('data-stage-id'));if(!stage||!column||!board.contains(column)||!b.closest('.crm360-kanban-load-more-wrap')||b.type!=='button')throw Error('Controle de Carregar mais não reconhecido com segurança.');if(paginationButtons(board).filter(e=>id(e.getAttribute('data-stage-id'))===stage).length!==1)throw Error('Mais de um controle para a mesma etapa.');return {column,stage};}
function canClickLoad(b){return alertVisible(b)&&!b.disabled&&b.getAttribute('aria-disabled')!=='true'&&!b.closest('[inert],[aria-hidden="true"],[aria-busy="true"]')&&getComputedStyle(b).pointerEvents!=='none'&&fold(b.innerText||b.textContent)==='carregar mais';}
async function loadFullBoard(){
 if(scanning||busy||drawer()||hasOtherModal())throw Error('Feche o card ou formulário aberto antes de carregar a carteira.');
 const start=activePipeline(),board=paginationBoard();if(!DEFAULTS[start]||!board)throw Error('Abra o Kanban Comercial ou Renovações.');
 if(!navigator.locks?.request)throw Error('Bloqueio entre abas indisponível; carregamento não iniciado.');
 await executionLock(async lock=>{
  if(!lock)throw Error('Outra aba está executando uma operação.');
  if(scanning||busy||drawer()||hasOtherModal()||activePipeline()!==start||paginationBoard()!==board)throw Error('A página mudou. Tente novamente.');
  scan();const beforeScan=lastScan;let expected=paginationSnapshot(board);const begun=Date.now();lastLoad={pipelineId:start,initial:expected.size,loaded:expected.size,clicks:0,completed:false,remainingButtons:paginationButtons(board).length};
  scanning=true;loadingBoard=true;stopScan=false;pauseScan=false;pausedAt=0;pausedTotal=0;scanStarted=begun;popupAllowed=autoPopup.checked;popupLimit=+popupCap.value;popupClosed=0;lastScan={requested:1,read:0,manualPauses:0,manualResumes:0};scanContext='Carregamento da carteira';
  const controls=all('input,select,textarea',body),was=controls.map(e=>e.disabled);controls.forEach(e=>{e.disabled=true;});loadAllBtn.disabled=true;
  function context(){assertScan();if(paginationBoard()!==board||drawer()||hasOtherModal())throw Error('Kanban ou janela mudou; carregamento interrompido.');const now=paginationSnapshot(board);if([...expected].some(k=>!now.has(k)))throw Error('Cards desapareceram (filtro ou atualização da carteira). Releia o Kanban.');lastLoad.loaded=now.size;lastLoad.remainingButtons=paginationButtons(board).length;return now;}
  const pending=new Map(),stages=new Map();let lastPage=-Infinity;
  const globalBusy=()=>board.matches('[aria-busy="true"]')||all('[aria-busy="true"]',board).some(e=>!e.closest('.crm360-kanban-column')&&alertVisible(e));
  let summary='',endSince=0,lastProgress=performance.now();
  lastLoad.peakParallel=0;
  try{
   while(true){
    const gateStart=performance.now();
    await scanGate();
    lastProgress+=performance.now()-gateStart;
    const now=context(),time=performance.now();
    if(now.size!==expected.size){endSince=0;lastProgress=time;}
    expected=now;
    const buttons=paginationButtons(board),byStage=new Map(),columns=new Set();
    for(const button of buttons){
     const {stage,column}=loadControl(button,board);
     if(columns.has(column)||stages.has(stage)&&stages.get(stage)!==column)throw Error('Fila de paginação ambígua ou substituída.');
     columns.add(column);stages.set(stage,column);byStage.set(stage,{button,column});
    }
    const blocked=globalBusy();
    // O crescimento de uma coluna nunca libera o próximo clique de outra.
    for(const [stage,job] of pending){
     const {column,baseline}=job;if(time-job.began>3000&&!job.slow){job.slow=true;traffic.caution('board');}
     if(!board.contains(column))throw Error('Coluna mudou durante o carregamento. Releia o Kanban.');
     const local=paginationSnapshot(column);
     if([...baseline].some(k=>!local.has(k)))throw Error('A coluna foi substituída ou filtrada.');
     const next=byStage.get(stage);
     if(blocked||busyInside(column)||local.size<=baseline.size||now.size<=job.total||next&&!canClickLoad(next.button)){
      job.stable=0;continue;
     }
     if(job.size!==local.size||!job.stable){job.size=local.size;job.stable=time;continue;}
     if(time-job.stable>=100){pending.delete(stage);lastProgress=time;}
    }
    if(!buttons.length&&!pending.size&&!busyInside(board)){
     if(!endSince)endSince=time;
     if(time-endSince>=600){
      lastLoad.completed=true;summary=`Carregamento concluído: ${now.size} cards no filtro atual. Nenhum botão Carregar mais visível.`;break;
     }
    }else endSince=0;
    if(time-lastProgress>45000){traffic.failure(2,'','board');throw Error('Sem novos cards há 45 s. Confira o Kanban antes de retomar.');}
    if(!blocked)for(const [stage,{button,column}] of byStage){
     traffic.guard('board');
     const slowPage=traffic.slow('board')||traffic.slow('native');
     if(pending.size>=(slowPage?1:2)||time-lastPage<(slowPage?1500:250))break;
     if(pending.has(stage)||!canClickLoad(button)||busyInside(column)||[...pending.values()].some(j=>j.column===column))continue;
     if(lastLoad.clicks>=LOAD_LIMIT)throw Error('Limite de páginas atingido. Clique em Carregar carteira novamente para continuar.');
     assertScan();
     if(pauseScan||alertDialogs().length||globalBusy())break;
     if(!board.contains(button)||loadControl(button,board).column!==column||id(button.dataset.stageId)!==stage)continue;
     const before=context();
     if(!canClickLoad(button))continue;
     expected=before;
     lastPage=time;pending.set(stage,{column,began:time,baseline:paginationSnapshot(column),total:before.size,stable:0});
     button.click();lastLoad.clicks++;lastProgress=performance.now();
     lastLoad.peakParallel=Math.max(lastLoad.peakParallel,pending.size);
    }
    lastLoad.inFlight=pending.size;
    await domSettle(140);
   }
  }catch(e){lastLoad.stopReason=e.message;summary='Carregamento interrompido: '+e.message;}
  finally{lastLoad.elapsedSeconds=Math.round((Date.now()-begun)/1000);lastLoad.popupTemporaryCloses=popupClosed;lastLoad.manualPauses=lastScan.manualPauses;lastLoad.manualResumes=lastScan.manualResumes;lastScan=beforeScan;loadingBoard=false;scanning=false;stopScan=false;pauseScan=false;pausedAt=0;popupAllowed=false;scanContext='';controls.forEach((e,i)=>{e.disabled=was[i];});loadAllBtn.disabled=false;bar.max=1;bar.value=lastLoad.completed?1:0;progress.textContent=`Carteira: ${lastLoad.loaded} cards · ${lastLoad.clicks} páginas · ${lastLoad.completed?'concluído':'interrompido'}`;if(activePipeline()===start&&!drawer()){try{scan();}catch(e){summary+=' · Releia o Kanban: '+e.message;}}if(activePipeline()===start)dayRender();say(summary);}
 });
}

function issueCode(message){
 const m=fold(message);
 if(/http 403/.test(m))return 'access_denied';
 for(const [rx,code] of [
  [/sem resposta do servidor/,'proof_unavailable'],
  [/conferencia esta pausada/,'proof_paused'],
  [/demorou para responder|prazo de confirma|timeout/,'timeout'],
  [/outra aba|outra operacao/,'lock_busy'],[/sessao expirada/,'session_expired'],
  [/falha de rede/,'network'],[/rascunho|edicao pendente/,'draft'],
  [/pendencia de execucao/,'pending_review'],[/responsavel/,'owner_check'],
  [/tag/,'tag_check'],[/diverg/,'mismatch'],[/ocupado|janela|modal/,'busy']
 ])if(rx.test(m))return code;
 return 'precondition_or_ui';
}
// Histórico apenas para diagnóstico. Nunca restaurar uma fila a partir desta chave.
function recentRuns(p){
 try{
  const a=JSON.parse(sessionStorage.getItem('sphubs-diag-runs-v1-'+p)||'[]');
  return Array.isArray(a)?a.filter(l=>l?.pipeline===p&&Array.isArray(l.items)&&l.items.every(validRecord)).slice(-12):[];
 }catch{return [];}
}
function rememberRun(log,source){
 try{
  if(!log?.items?.length||!DEFAULTS[log.pipeline])return;
  const clean=logOnly(log),p=clean.pipeline;
  clean.source=source;
  const a=recentRuns(p).filter(l=>l.source!==source||(l.startedAt||l.started)!==(clean.startedAt||clean.started));
  sessionStorage.setItem('sphubs-diag-runs-v1-'+p,JSON.stringify([...a,clean].slice(-12)));
 }catch{} // Nunca interromper uma gravação por falha do diagnóstico.
}
function exportReport(){
 const p=activePipeline();
 if(!DEFAULTS[p])throw Error('Abra um funil do Kanban.');
 const aliases=new Map();
 function card(k){
  if(!id(k))return undefined;
  if(!aliases.has(k))aliases.set(k,'C'+(aliases.size+1));
  return aliases.get(k);
 }
 function item(i){
  const out={card:card(i.id),...safeFields(i,'status phase issue total completed updatedAt reviewedAt channel state elapsedMs openMs serverConfirmed serverConflict saveProofMs completionProofMs newProofMode reusedSaveProof reusedCompletionProof saveReply completionReply recheck')};
  if(i.steps?.length)out.steps=i.steps.map(t=>{
   const step=safeFields(t,'kind issue elapsedMs writeConfirmed serverConfirmed confirmationMode historyStatusAtConfirmation verificationMs interactionMs verificationReopens liveProofMs modalMs closeMs discardWarning dirtyAfterPost');
   if(t.historyRefresh)step.refresh=safeFields(t.historyRefresh,'result source ms reloaded');
   return step;
  });
  return out;
 }
 const runs=new Map();
 function include(log,source){
  if(log?.pipeline!==p||!log.items?.length)return;
  const l=logOnly(log),key=source+':'+(l.startedAt||l.started);
  const run={source,...safeFields(l,'mode started startedAt finishedAt preflightMs popupTemporaryCloses'),items:l.items.map(item)};
  if(l.lastRun)run.timing=l.lastRun;
  const prior=runs.get(key);
  if(prior?.items.some(i=>i.issue)&&run.items.some(i=>['manual_review','done','skipped'].includes(i.status)||i.reviewedAt)&&!run.items.some(i=>i.issue))run.beforeReview=prior.items.filter(i=>i.issue);
  runs.set(key,run);
 }
 for(const l of recentRuns(p))include(l,l.source==='agenda'?'agenda':'san');
 include(currentSanLog(),'san');include(journal,'agenda');
 const data={format:'sphubs-diagnostico',version:VERSION,pipelineId:p,generatedAt:new Date().toISOString(),
  traffic:traffic.snapshot(),health:{jquery:typeof window.jQuery==='function',webLocks:!!navigator.locks?.request,board:!!one('#crm360-kanban-board'),storageFault:!!storageFault},
  silentMode:{enabled:silentModule.enabled,manualCloseRequests:silentModule.clicks-silentModule.snoozes,manualSnoozeRequests:silentModule.snoozes,...silentModule.metrics}};
 if(pid===p&&rows.length){
  const states={overdue:0,none:0,ok:0,unknown:0};
  for(const r of rows)states[Object.hasOwn(states,r.state)?r.state:'unknown']++;
  data.board={cards:rows.length,states,autoRead:rows.filter(r=>observations.has(reviewKey(r))).length,selected:selection.size,marked:boardPid===p?boardSelection.size:0};
  const scan=safeFields(lastScan,'requested read manualPauses manualResumes popupTemporaryCloses verificationReopens elapsedSeconds');
  if(Object.keys(scan).length)data.lastScan=scan;
 }
 if(lastLoad?.pipelineId===p)data.lastLoad=safeFields(lastLoad,'clicks initial loaded elapsedSeconds completed peakParallel remainingButtons');
 if(runs.size)data.operations=[...runs.values()];
 const attempts=read(sessionStorage,QUICK_ATTEMPT_KEY).entries;
 if(Array.isArray(attempts)){
  const list=attempts.filter(v=>v?.pipeline===p).slice(-20).map(v=>({card:card(v.id),...safeFields(v,'kind at status category')}));
  if(list.length)data.attempts=list;
 }
 const holds=holdEntries().filter(e=>e.pipeline===p);
 if(holds.length)data.pending=holds.map(e=>({source:e.source,where:e.where,blocked:e.blocked,...item(e.item)}));
 const archived=holdArchive().filter(e=>e.pipeline===p&&!e.blocked&&e.reviewedAt).slice(-12);
 if(archived.length)data.reviewed=archived.map(e=>({source:e.source==='san'?'san':'agenda',...safeFields(e,'reviewedAt'),...item(e.item)}));
 const captures=diagRecords.filter(c=>c.pipelineId===p);
 if(sentinel.missing.length)data.sentinel={checked:sentinel.checked,missing:sentinel.missing.map(x=>x.label)};
 // 0.9.1.0: falhas registradas (sem dados do cliente), as 30 mais recentes.
 {const fl=faultList().slice(-30).map(({k,...x})=>x);if(fl.length)data.faults=fl;}
 // 0.9.3.0: histórico comercial só em contagens (sem ids de card).
 data.events=evSummary();
 if(captures.length)data.captures=captures.map(c=>({...safeFields(c,'kind at drawerOpen ownerCategory'),controls:c.controls,menus:c.menus}));
 const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
 const a=el('a',undefined,document.body);a.href=url;a.download='SPHubs_DIAGNOSTICO_v'+VERSION+'_funil_'+p+'.json';
 a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 say('Diagnóstico único do funil baixado. Não inclui nomes, mensagens ou IDs reais.');
}

toggle.onclick=()=>{if(rescheduleActive&&body.hidden)return;body.hidden=!body.hidden;msg.hidden=body.hidden;nav.hidden=body.hidden;toolbar.hidden=body.hidden;syncNav();syncRun();syncMini();toggle.textContent=body.hidden?'Abrir':'Recolher';};search.oninput=render;filter.onchange=render;ownerFilter.onchange=render;scanScope.onchange=render;for(const e of [owner,adv,days,attempts,late,evidence])e.onchange=updateVerdict;

// presentation only; all original controls are moved, not duplicated.
el('style',`.panel{width:min(570px,calc(100vw - 24px));max-height:min(92vh,calc(100dvh - 24px));padding:13px;border-radius:13px}.panel.wide{width:min(800px,calc(100vw - 24px))}.nav{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;margin-top:8px;flex-shrink:0}.nav button{padding:8px 3px;font-size:12px;background:#1b2b40;white-space:nowrap}.nav button[aria-selected=true]{background:#375c86;border-color:#92b9e7;color:white;font-weight:bold}.tabView{display:grid;gap:9px;align-content:start}.section{padding:10px}.primary{background:#326c9d;border-color:#679bd0;font-weight:bold}.primary:hover{background:#4080b7}.toolbar{display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-top:7px;flex-shrink:0}.toolbar button{padding:6px}.runControls{margin-top:6px;display:grid;gap:5px;flex-shrink:0}.runControls progress{height:7px;accent-color:#68b997}.runControls .row button{padding:5px}.smallTitle{font-size:13px;font-weight:bold;color:#dceafa}.counter{background:#1f3550;border:1px solid #496788;border-radius:7px;padding:8px;font-weight:bold}.section summary{cursor:pointer;color:#e2edfc}table th:first-child,table td:first-child{width:32px}table th:last-child,table td:last-child{width:76px}table td button{font-size:11px;white-space:normal;width:100%}table input[type=checkbox]{accent-color:#6aa6e4}input[type=checkbox]:disabled{opacity:.42}.section p{overflow-wrap:anywhere}.tabView .section{min-width:0}.muted{line-height:1.4}.wide #unused{display:none}`,sh);
const nav=el('nav',undefined,panel,'nav');nav.setAttribute('aria-label','Áreas do gerenciador');nav.hidden=true;
const toolbar=top;toolbar.className='toolbar';toolbar.hidden=true;panel.insertBefore(toolbar,body);
panel.insertBefore(nav,body);
const runControls=el('div',undefined,panel,'runControls');runControls.hidden=true;panel.insertBefore(runControls,body);
const runButtons=el('div',undefined,runControls,'row');runButtons.append(batchRow.children[1]);runButtons.append(batchRow.children[1]);runControls.append(progress,bar);progress.style.fontSize='11px';runButtons.lastElementChild.textContent='Parar operação';
const IDLE_PROGRESS='Nenhuma varredura em andamento.';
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

// Saneamento piloto: interface nativa, autorização explícita e verificação por reabertura.
const TEAM={...USERS,'24':{name:'Thiago Lopes',short:'Thiago',tag:'4'},[ME_ID]:{...ME,name:ME_NAME}};
const SAN_OWNERS=Object.fromEntries(Object.entries(TEAM).map(([k,u])=>[k,u.name]));
const SAN_OWNER_TAG=Object.fromEntries(Object.entries(TEAM).filter(([,u])=>u.tag).map(([k,u])=>[k,u.tag]));
// Tags que dizem de quem é o card. Sincronizar tira as dos outros e deixa a do responsável final.
const SAN_TAGS=Object.fromEntries(Object.values(TEAM).filter(u=>u.tag).map(u=>[u.tag,u.short]));
const SAN_STAGES={'1':'Novo Lead','5':'Negociação','15':'Janela 24h','2':'Quente','3':'AG. ASS./PAG'};
const BOARD_MAX=600; // marcações por vez no Kanban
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
const sanOwner=field(sanConfig,'Responsável da oportunidade','select',[['','Manter atual'],[ME_ID,ME_SHORT],...Object.entries(USERS).filter(([k])=>k!==ME_ID).map(([k,u])=>[k,u.short])]);
const sanTag=field(sanConfig,'Tag de responsável','select',[['','Manter tags'],['sync','Sincronizar com o responsável final'],['add','Adicionar tag correspondente (sem remover)']]);
const sanStage=field(sanConfig,'Etapa do funil','select',[['','Manter atual']]);
const sanStageRead=btn(sanConfig,'Ler etapas do RNV (sem gravar)',sanDiscoverStages);sanStageRead.hidden=true;
function sanStageMap(p=activePipeline()){return p==='1'?SAN_STAGES:p==='2'?sanRenewalStages:{};}
function sanStageOptions(){const p=activePipeline(),map=sanStageMap(p),opts=Object.entries(map);if(p==='1')opts.sort((a,b)=>['1','5','15','2','3'].indexOf(a[0])-['1','5','15','2','3'].indexOf(b[0]));const old=sanStage.value,changed=sanStagePipeline!==p;if(changed||JSON.stringify([...sanStage.options].slice(1).map(o=>[o.value,o.textContent]))!==JSON.stringify(opts)){sanStage.replaceChildren(new Option('Manter atual',''));for(const [k,n] of opts)sanStage.add(new Option(n,k));if(!changed&&map[old])sanStage.value=old;sanStagePipeline=p;}sanStageRead.hidden=p!=='2'||opts.length>0;sanStageRead.disabled=scanning||busy||!boardSelection.size;}
function sanReadStageCatalog(d){const ss=sanSelect(d,'select.crm360-occ-stage-select'),out={};const nodes=all('#crm360-stage-pipeline .crm360-stage-node[data-stage-id]',d);for(const o of ss.options){const k=id(o.value),n=norm(o.textContent);if(!k||!n||o.disabled)continue;const matches=nodes.filter(e=>id(e.getAttribute('data-stage-id'))===k&&fold(e.getAttribute('data-stage-name')||e.innerText)===fold(n));if(matches.length!==1||out[k])throw Error('Etapas do RNV não conferem entre lista e cabeçalho.');out[k]=n;}if(Object.keys(out).length<2||!out[ss.value])throw Error('Catálogo de etapas incompleto.');return out;}
async function sanDiscoverStages(){const keys=checkedBoardSelection();if(activePipeline()!=='2')throw Error('Abra o RNV.');const r=rows.find(x=>x.id===[...keys][0]);await sanSession([r],async()=>{const d=await openForExec(r);try{sanRenewalStages=sanReadStageCatalog(d);}finally{await closeForExec(r);}lastScan.read=1;updateProgress();});sanStageOptions();sanInvalidate();say('Etapas do RNV identificadas. Escolha o destino, se necessário.');}

const sanExtra=el('details',undefined,sanConfig);el('summary','Tags adicionais (opcional)',sanExtra);
const sanTagCatalog={'5':'Amanda','9':'Ana','11':'Caio','3':'Delmar','1':'Indicação','6':'Jessica','10':'Juliana','2':'PAULO','8':'Presão_2','7':'Pressão','4':'Thiago'};
for(const [k,n] of Object.entries(SAN_TAGS))sanTagCatalog[k]??=n;
const sanAdd=field(sanExtra,'Adicionar uma tag','select',[['','Nenhuma'],...Object.entries(sanTagCatalog)]);
const sanRemove=field(sanExtra,'Remover uma tag','select',[['','Nenhuma'],...Object.entries(sanTagCatalog)]);
el('p','Sincroniza as tags de responsável sem remover tags comerciais. Transferir para outra pessoa preserva tags por padrão. As atividades não são alteradas.',sanConfig,'muted');
const sanWarn=el('p','Todos os marcados de uma vez · Comercial e RNV. Grava sem abrir os cards e continua se você for para outra aba. Cada card é relido antes de gravar e conferido depois.',sanConfig,'warn');
const sanPreview=btn(sanConfig,'Conferir marcados (sem gravar)',sanPrepare);sanPreview.classList.add('primary');
const sanReview=el('div',undefined,sanView,'section');el('h4','2 · Revise o antes e o depois',sanReview);const sanInfo=el('p','Nenhuma conferência realizada.',sanReview,'muted');const sanList=el('div',undefined,sanReview,'sanList');
// 0.10.4.0: cards de donos fora de TEAM só entram com esta confirmação, separada da autorização geral.
const sanOutsideLabel=el('label',undefined,sanReview);sanOutsideLabel.hidden=true;const sanOutside=el('input',undefined,sanOutsideLabel);sanOutside.type='checkbox';const sanOutsideText=el('strong','',sanOutsideLabel);sanOutside.onchange=()=>{sanConsent.checked=false;sanRefresh();};
const sanConsentLabel=el('label',undefined,sanReview);const sanConsent=el('input',undefined,sanConsentLabel);sanConsent.type='checkbox';sanConsentLabel.append(document.createTextNode(' Autorizo as alterações exibidas nos cards liberados.'));
const sanExec=btn(sanReview,'Executar saneamento aprovado',sanExecute);sanExec.classList.add('primary');sanConsent.onchange=()=>sanRefresh();
const sanReport=el('div',undefined,sanView,'section');el('h4','3 · Último resultado',sanReport);const sanResult=el('div',undefined,sanReport,'sanList');
function sanSelectRetry(includeReviewed=false){
 ensureBoardIdle();
 const log=read(localStorage,SAN_KEY);if(log.pipeline!==activePipeline()||!DEFAULTS[log.pipeline])throw Error('Abra o funil do relatório.');
 const ids=log.items?.filter(i=>(i.status==='pending'&&i.completed===0)||(includeReviewed&&i.status==='manual_review'&&i.completed<i.total)).map(i=>i.id)||[];
 if(!ids.length||new Set(ids).size!==ids.length||ids.length>BOARD_MAX)throw Error('Nenhum lote não iniciado válido.');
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
function sanInvalidate(){sanPlan=null;sanOutside.checked=false;sanConfig.open=true;sanConsent.checked=false;sanRender();}
function sanCurrent(){const live=sanPlan?liveMarkMap():new Map();return !!sanPlan&&sanPlan.pipeline===activePipeline()&&boardPid===sanPlan.pipeline&&JSON.stringify(sanPlan.options)===JSON.stringify(sanOptions())&&sanPlan.ids.length===boardSelection.size&&sanPlan.ids.every(k=>boardSelection.has(k)&&live.has(k));}
function sanRefresh(){sanStageOptions();const n=boardPid===activePipeline()?boardSelection.size:0;sanCount.textContent=`${n} marcados no Kanban`;sanPreview.disabled=scanning||!n||!DEFAULTS[activePipeline()];const current=sanCurrent();if(!current)sanConsent.checked=sanOutside.checked=false;const others=current?sanPlan.items.filter(x=>x.ok&&x.include&&x.outside):[];sanOutsideLabel.hidden=!others.length;sanOutside.disabled=scanning;sanOutsideText.textContent=others.length?` Confirmo alterar ${others.length} card${others.length>1?'s':''} de outros donos: ${sanOutsideNames(others)}. Sem esta confirmação, ${others.length>1?'eles ficam':'ele fica'} fora.`:'';const eligible=current?sanApproved().length:0;sanConsent.disabled=scanning||!eligible;sanExec.disabled=scanning||!eligible||!sanConsent.checked;sanExec.textContent=eligible?`Executar ${eligible} cards aprovados`:'Executar saneamento aprovado';sanInfo.textContent=!sanPlan?'Nenhuma conferência realizada.':!current?'Seleção ou configuração mudou. Faça nova conferência.':`${sanPlan.items.filter(x=>x.ok).length} liberados · ${sanPlan.items.filter(x=>!x.ok).length} sem alteração ou bloqueados · ${eligible} aprovados`;sanAck.hidden=!sanUncertain();sanPending.hidden=!sanLog?.items?.some(i=>i.status==='pending'&&i.completed===0);sanPending.disabled=scanning||busy;sanRetry.hidden=!sanLog?.items?.some(i=>i.status==='manual_review'&&i.completed<i.total);sanRetry.disabled=scanning||busy;rbRefresh();plRefresh();}
function sanOutsideNames(list){const by={};for(const x of list)by[x.before.ownerName]=(by[x.before.ownerName]||0)+1;return Object.entries(by).map(([n,c])=>n+' ('+c+')').join(', ');}
function sanRender(){sanList.replaceChildren();for(const x of sanPlan?.items||[]){const card=el('div',undefined,sanList,'sanItem');const l=el('label',undefined,card);if(x.ok){const cb=el('input',undefined,l);cb.type='checkbox';cb.checked=x.include;cb.onchange=()=>{x.include=cb.checked;sanConsent.checked=false;sanRefresh();};}l.append(document.createTextNode(' '+x.name+' #'+x.id));if(x.ok&&x.outside)el('p','De outro dono: '+x.before.ownerName+'. Precisa da confirmação separada, abaixo da lista.',card,'warn');if(!x.ok){el('p',x.reason,card,'warn');continue;}for(const step of x.steps){el('p',step.kind==='owner'?`Responsável: ${SAN_OWNERS[step.before.owner]||step.before.ownerName||step.before.owner} → ${SAN_OWNERS[step.after.owner]}`:step.kind==='stage'?`Etapa: ${step.before.stageName} → ${step.after.stageName}`:`Tags: ${step.before.tags.map(k=>sanTagCatalog[k]||k).join(', ')||'nenhuma'} → ${step.after.tags.map(k=>sanTagCatalog[k]||k).join(', ')||'nenhuma'}`,card,'good');}el('p',x.before.slot?'Compromisso atual: '+x.before.slot:x.before.pendingEvidence?.length?'Cabeçalho sem horário · histórico pendente: '+x.before.pendingEvidence.map(a=>a.slot).join(', '):'Sem horário de compromisso identificado · conferir após transferência.',card,'muted');if(x.before.owner!==ME_ID&&x.before.state==='overdue'&&!x.before.slot&&x.steps.some(st=>st.kind==='owner'&&st.after.owner===ME_ID))el('p','Se o horário vencido antes oculto aparecer após assumir, a agenda poderá ficar a conferir sem bloquear as tags. Nenhuma atividade será concluída.',card,'warn');}sanRenderResults();sanRefresh();}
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
 if(kind!=='owner'||!a||!b||a.owner===ME_ID||!SAN_OWNERS[a.owner]||b.owner!==ME_ID||a.slot!==''||a.state!=='overdue'||b.state!=='overdue')return false;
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
function sanBuild(before,opt){const target=opt.owner||before.owner;const tags=new Set(before.tags);if(opt.tag){const t=SAN_OWNER_TAG[target];if(!t&&(target!==ME_ID||opt.tag!=='sync'))throw Error('Tag do responsável final desconhecida.');if(opt.tag==='sync')for(const k of Object.keys(SAN_TAGS))if(k!==t)tags.delete(k);if(t)tags.add(t);}if(opt.add&&opt.remove===opt.add)throw Error('A mesma tag foi solicitada para inclusão e remoção.');if(opt.add)tags.add(opt.add);if(opt.remove){if(opt.tag&&opt.remove===SAN_OWNER_TAG[target])throw Error('Remoção conflita com sincronização.');tags.delete(opt.remove);}const targetTags=[...tags].sort();const steps=[];let cur={...before};function push(kind,patch){const after={...cur,...patch};steps.push({kind,before:cur,after});cur=after;}if(before.owner!==ME_ID&&target===ME_ID)push('owner',{owner:target});const tagDiff=JSON.stringify(cur.tags)!==JSON.stringify(targetTags);const stageDiff=!!opt.stage&&cur.stage!==opt.stage;if((tagDiff||stageDiff)&&cur.owner!==ME_ID)throw Error('Tags/etapa exigem card seu neste piloto. Não assumiremos temporariamente outro card.');if(tagDiff)push('tag',{tags:targetTags});if(stageDiff){const name=sanStageMap()[opt.stage];if(!name)throw Error('Etapa de destino não identificada no funil atual.');push('stage',{stage:opt.stage,stageName:name});}if(cur.owner!==target)push('owner',{owner:target});return steps;}
function sanGuard(){if(!DEFAULTS[pid]||activePipeline()!==pid)throw Error('Leia o funil atual antes do saneamento.');}
async function sanSession(items,fn){ensureBoardIdle();sanGuard();if(!navigator.locks?.request)throw Error('Bloqueio entre abas indisponível.');await executionLock(async lock=>{if(!lock)throw Error('Outra aba está executando.');ensureBoardIdle();sanGuard();const prior=lastScan;scanning=true;stopScan=false;pauseScan=false;pausedAt=0;pausedTotal=0;scanStarted=Date.now();popupAllowed=autoPopup.checked;popupLimit=+popupCap.value;popupClosed=0;lastScan={requested:items.length,read:0,manualPauses:0,manualResumes:0};const controls=all('input,select,textarea',body),was=controls.map(e=>e.disabled);controls.forEach(e=>{e.disabled=true;});syncBoardMarks();sanRefresh();try{await fn();}finally{lastScan=prior;scanning=false;stopScan=false;pauseScan=false;pausedAt=0;popupAllowed=false;scanContext='';controls.forEach((e,i)=>{e.disabled=was[i];});sanConsent.checked=false;sanRender();syncBoardMarks();}});}
// A conferência e a execução ficam em 24-saneamento-direto.js. sanWrite, abaixo, atende o Assumir card, que trabalha com o card aberto.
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



















// Select a loaded column without moving any cards; no silent truncation.
const sanColBox=el('div',undefined,boardBox,'section');el('h4','Seleção por coluna',sanColBox);const sanCol=field(sanColBox,'Etapa carregada','select',[['','Escolha uma etapa']]);btn(sanColBox,'Marcar coluna',()=>{ensureBoardIdle();if(!boardMode||activePipeline()!==boardPid)throw Error('Ative a seleção no Kanban.');const key=sanCol.value;if(!key)throw Error('Escolha a coluna.');const ids=[...liveMarkMap()].filter(([k,c])=>c.closest('[id^="crm360-stage-"]')?.id==='crm360-stage-'+key).map(([k])=>k);if(!ids.length)throw Error('Coluna sem cards carregados.');const next=new Set([...boardSelection,...ids]);if(next.size>BOARD_MAX)throw Error('A coluna excede o limite de '+BOARD_MAX+' marcações. Marque um lote menor manualmente.');for(const k of ids)boardSelection.add(k);syncBoardMarks();});btn(sanColBox,'Desmarcar coluna',()=>{ensureBoardIdle();const key=sanCol.value;if(!key)throw Error('Escolha a coluna.');for(const [k,c] of liveMarkMap())if(c.closest('[id^="crm360-stage-"]')?.id==='crm360-stage-'+key)boardSelection.delete(k);syncBoardMarks();});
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
 if(executionOwned||scanning)return;const k=storageKey(e);
 if(k===null||[SAN_KEY,HOLD_KEY,AGENDA_HOLD_KEY].includes(k)){
  const log=currentSanLog();sanLog=Array.isArray(log.items)?log:null;
  if(k===null||k===SAN_KEY||k===AGENDA_HOLD_KEY){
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
 if(k===RESULT_KEY){
  const ctx=quickContext();
  if(ctx&&resultPending?.stamp&&resultPending.stamp!==resultStamp(ctx.p,ctx.r.id)){
   resultPending=null;resultResumeOpen=null;
   resultMsg={p:ctx.p,id:ctx.r.id,kind:'warn',text:'Resultado atualizado em outra aba. Confira antes de continuar.'};
  }
  quickSync();
 }
 if(!body.hidden&&currentTab==='day'&&[null,SAN_KEY,HOLD_KEY,AGENDA_HOLD_KEY,RESULT_KEY,RB_LEDGER_KEY,'sphubs-cadencia-v085'].includes(k))dayRender();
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
 const r={id:ids[0]};const a=liveCard(r);
 if(!a){
  // 0.11.0.2: card aberto pelo link, que o Kanban desta aba não carregou. Na interface nova, vale a identidade informada pelo próprio card.
  const s=window.crm360CenterState,o=s?.bootstrap?.opportunity;
  if(!document.documentElement.classList.contains('sphubs-nova')||String(s?.oppId)!==r.id||id(o?.id??o?.opportunity_id)!==r.id||id(o.pipeline_id)!==p)return null;
  r.name=norm(o.title)||'#'+r.id;return {p,d,r};
 }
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
// 0.8.6.0: Contrato no card de renovação. Ao abrir um card do funil de renovações, lê o contrato vinculado (página do contrato no
// admin para a assinatura e a visualização do contrato para os dados já preenchidos) e mostra só assinado/não assinado.
// "Copiar dados do atendimento" leva para a área de transferência apenas os campos usados no atendimento e no fechamento.
// Nada é gravado no CRM nem no navegador: os dados ficam só na memória desta aba por até 5 minutos.
// 0.9.0.0: a leitura do contrato vale 15 min na memória da aba (era 5). Copiar dados relê se der erro.
const CTR_TTL=900000,ctrInfo=new Map();
const ctrVal=s=>{const v=norm(s);return !v||/^\{[a-z0-9_]+\}$/i.test(v)||/^[-—–]$/.test(v)?'':v;};
function ctrLines(cell){
 if(!cell)return [];
 const c=cell.cloneNode(true);
 for(const e of c.querySelectorAll('br,p,div,li,tr'))e.after(c.ownerDocument.createTextNode('\n'));
 return c.textContent.split('\n').map(ctrVal).filter(Boolean);
}
function ctrKey(label){
 const f=fold(label).replace(/[^a-z0-9]+/g,' ').trim();
 if(!f)return '';
 if(f==='contratante')return 'razao';
 if(f==='contratada')return 'contratada';
 if(f==='cnpj')return 'cnpj';
 if(f==='whatsapp')return 'whats';
 if(f==='e mail'||f==='email')return 'email';
 if(f==='cidade')return 'cidade';
 if(f==='estado'||f==='uf')return 'uf';
 if(f==='telefone')return 'tel';
 if(/^nome do responsavel/.test(f))return 'resp';
 if(/^(dados finais|data final|data de termino|data fim)$/.test(f))return 'fim';
 if(/^tipo de contrato/.test(f))return 'tipo';
 if(/funcionario/.test(f))return 'func';
 if(/^valor do contrato/.test(f))return 'valor';
 if(f==='pagamento'||/^forma de pagamento/.test(f))return 'pag';
 if(/^proveniente/.test(f))return 'servicos';
 return 'outro';
}
const CTR_PARTY=new Set(['razao','cnpj','whats','email','cidade','uf','tel','resp']);
// Lê o cabeçalho em pares rótulo/valor. Os dados da CONTRATADA (SP Segmed) são ignorados.
function ctrParse(root){
 const out={};if(!root)return out;
 let party='a';
 const rows=[...root.querySelectorAll('tr')];
 rows.forEach((tr,ri)=>{
  const cells=[...tr.cells];
  for(let i=0;i<cells.length;i+=2){
   const k=ctrKey(cells[i].textContent);
   if(!k||k==='outro')continue;
   if(k==='contratada'){party='b';continue;}
   if(k==='razao')party='a';
   if(CTR_PARTY.has(k)&&party!=='a')continue;
   if(out[k]!=null)continue;
   let lines=ctrLines(cells[i+1]);
   // "Proveniente à:" às vezes vem vazio e a lista de serviços fica na linha seguinte.
   if(k==='servicos'&&!lines.length){const nx=rows[ri+1];if(nx&&nx.cells.length===1&&['','outro'].includes(ctrKey(nx.cells[0].textContent)))lines=ctrLines(nx.cells[0]);}
   out[k]=k==='servicos'?lines.join(' / ').slice(0,600):lines.join(' ');
  }
 });
 return out;
}
async function ctrPage(url,scope='finance',raw=false){
 const html=await readPage(url,scope,20000);
 return raw?html:new DOMParser().parseFromString(html,'text/html');
}
// 0.9.0.0: leitura do contrato mais rápida.
// 1) Com o card aberto, usa os dados que o próprio CRM já carregou (crm360CenterState), sem pedir de novo (no CRM real essa consulta leva de 0,4 a 10 s).
// 2) A página do contrato no admin é lida como texto: só o trecho do cliente vira HTML. O selo aparece assim que a assinatura é lida.
// 3) O JSON do card não traz o link de visualização nem uma assinatura confiável (renewal_contract_signed_at vem preenchido em contratos não assinados), então o admin continua necessário.
function ctrBootstrap(k){
 try{
  const st=window.crm360CenterState,b=st?.bootstrap,o=b?.opportunity;
  if(st?.open&&String(st.oppId)===String(k)&&o&&String(o.id??o.opportunity_id)===String(k)&&b.rnv_panel)return {data:{bootstrap:b}};
 }catch{}
 return null;
}
// Contratos vinculados ao card, sem o contrato novo da renovação. Usado na leitura e para notar troca de contrato no mesmo card.
function ctrIds(o,r={}){const nc=id(r.new_contract_id);return [...new Set([o?.renewal_contract_id,r.contract_id,r.card_block?.contract_id].map(id).filter(x=>x&&x!=='0'&&x!==nc))];}
function ctrSignedFromHtml(h){
 if(/href="[^"]*\/contracts\/(?:clear_signature|unmark_as_signed)\//.test(h))return true;
 if(/href="[^"]*\/contracts\/mark_as_signed\//.test(h))return false;
 const alerts=h.match(/<div[^>]*class="[^"]*\balert\b[^"]*"[^>]*>[\s\S]{0,600}?<\/div>/gi)||[];
 return alerts.some(a=>/este documento est[aá] assinado|contract is signed/i.test(a))?true:null;
}
async function ctrLoad(k,onSigned){
 const j=ctrBootstrap(k)||await crmCardJSON(k,{},'finance',['rnv_panel']);
 const b=j?.data?.bootstrap,o=b?.opportunity,r=b?.rnv_panel||{};
 if(!o||[o.id,o.opportunity_id,j?.data?.opportunity_id].some(v=>v!=null&&String(v)!==String(k))||o.pipeline_id!=null&&String(o.pipeline_id)!=='2')throw Error('Identificação do card divergente.');
 const ids=ctrIds(o,r);
 if(!ids.length)throw Error('Card sem contrato vinculado.');
 if(ids.length>1)throw Error('Contratos divergentes no card: #'+ids.join(', #')+'.');
 const cid=ids[0],client=id(r.client_id)||id(o.client_id);
 const html=await ctrPage('/admin/contracts/contract/'+cid,'finance',true);
 const selHtml=html.match(/<select[^>]*(?:name="client"|id="clientid")[^>]*>[\s\S]*?<\/select>/i)?.[0];
 const sel=selHtml?new DOMParser().parseFromString('<form>'+selHtml+'</form>','text/html').querySelector('select'):null;
 const chosen=sel?[...sel.selectedOptions].map(x=>x.value).filter(x=>x&&x!=='0'):[];
 if(client&&client!=='0'&&chosen.length&&!chosen.includes(client))throw Error('O contrato #'+cid+' é de outro cliente. Confira o card.');
 const signed=ctrSignedFromHtml(html);
 try{onSigned?.(cid,signed);}catch{}
 // A visualização do contrato traz os campos já preenchidos; no admin o texto pode estar com {campos}.
 let view=null;
 for(const m of reAll(html,/href="([^"]+)"/g)){
  try{const u=new URL(m[1].replace(/&amp;/g,'&'),location.href);if(u.origin===location.origin&&new RegExp('^/contract/'+cid+'/[A-Za-z0-9]+/?$').test(u.pathname)){view=u.href;break;}}catch{}
 }
 let f={};
 if(view)f=ctrParse((await ctrPage(view)).querySelector('.tc-content'));
 if(!f.razao){const g=ctrParse(new DOMParser().parseFromString(html,'text/html').querySelector('.tc-content'));for(const [x,v] of Object.entries(g))if(v&&!f[x])f[x]=v;}
 const cb=r.card_block||{};
 return {cid,signed,f,name:norm(o.header_company_name||o.client_company||o.lead_company),
  end:/^\d{4}-\d{2}-\d{2}$/.test(cb.end_date||'')?cb.end_date:'',expires:norm(cb.expires_line),value:norm(cb.value_display),type:norm(cb.type),
 };
}
function ctrText(x){
 const f=x.f,L=[],add=(k,v)=>{v=norm(v);if(v)L.push(k+': '+v);};
 L.push('Renovação · contrato #'+x.cid+' · '+(x.signed===true?'assinado':x.signed===false?'NÃO assinado':'assinatura não identificada'));
 add('Razão social',f.razao||x.name);
 const uf=norm(f.uf).replace(/\s*-\s*BR$/i,'');
 add('Cidade/UF',[f.cidade,uf].filter(Boolean).join('/'));
 const endCard=x.end?saleBR(x.end):'';
 let fim=f.fim||endCard;
 if(fim){
  if(endCard&&fim===endCard&&x.expires)fim+=' ('+x.expires+')';
  else if(endCard&&fim!==endCard)fim+=' (no card: '+endCard+(x.expires?', '+x.expires:'')+')';
 }
 add('Data final',fim);
 add('Tipo de contrato',f.tipo||x.type);
 add('Serviços',f.servicos);
 add('Valor',f.valor||x.value);
 add('Pagamento',f.pag);
 add('Nº de funcionários',f.func);
 // O contato é confirmado por você antes de colar: a linha vai em branco para preencher.
 L.push('Contato com: ');
 L.push('','Fechamento (tarefa do CRM e nota fiscal)');
 const n0=L.length;
 add('CNPJ',f.cnpj);
 add('WhatsApp',f.whats);
 if(f.tel&&f.tel.replace(/\D/g,'')!==String(f.whats||'').replace(/\D/g,''))add('Telefone',f.tel);
 add('E-mail',f.email);
 add('Responsável no contrato',f.resp);
 if(L.length===n0)L.push('(sem dados no contrato)');
 return L.join('\n');
}
// 0.9.1.0: cada leitura guarda o horário da última consulta que deu certo (okAt). Uma releitura que falha mantém a leitura
// anterior à vista (marcada como não atualizada), em vez de apagar. Uma leitura em andamento nunca é duplicada.
function ctrStart(k){
 const prev=ctrInfo.get(k);
 if(prev?.state==='loading')return prev;
 const last=prev?.state==='ok'?{value:prev.value,okAt:prev.okAt||prev.at}:prev?.last||null;
 const e={at:Date.now(),state:'loading',last};ctrInfo.delete(k);ctrInfo.set(k,e);
 if(ctrInfo.size>30)ctrInfo.delete(ctrInfo.keys().next().value);
 e.promise=ctrLoad(k,(cid,signed)=>{if(e.state==='loading'){e.early={cid,signed};try{quickSync();}catch{}}}).then(v=>{e.state='ok';e.value=v;e.at=e.okAt=Date.now();e.last=null;
  // 0.9.3.0: contrato assinado entra uma vez por contrato (a chave é o id do contrato); a data real da assinatura é desconhecida.
  if(v?.signed===true)evRecord({pipe:'2',opp:k,type:'contrato_assinado',status:'observado_crm',source:'leitura_contrato',contractId:v.cid,occurredAt:null,key:String(v.cid)});},err=>{e.state='error';e.error=err?.message||'Falha ao ler o contrato.';e.at=Date.now();fault('financeiro','contrato','ler','operacional',err,{recoverable:true});})
  .finally(()=>{try{quickSync();}catch{}});
 return e;
}
// <pure:ctrAge>
// "10h03" até 5 min; depois "há 8 min". Acima de 10 min a leitura é marcada como possivelmente desatualizada.
const CTR_STALE=600000;
function ctrAge(at,now=Date.now()){
 const ms=Math.max(0,now-at),min=Math.floor(ms/60000);
 if(ms<300000){const d=new Date(at);return String(d.getHours()).padStart(2,'0')+'h'+String(d.getMinutes()).padStart(2,'0');}
 return min<60?'há '+min+' min':'há '+Math.floor(min/60)+' h';
}
// </pure:ctrAge>
function ctrSignText(v){return v.signed===true?'✔ Contrato assinado':v.signed===false?'✖ Não assinado':'? Assinatura não identificada';}
function ctrSignKind(v){return v.signed===true?'yes':v.signed===false?'no':'unk';}
function ctrSync(ctx,host){
 let box=host.querySelector(':scope > [data-sphubs-contract]');
 if(ctx.p!=='2'){box?.remove();return;}
 const k=ctx.r.id;let e=ctrInfo.get(k);
 const paused=scanning||busy;
 // 0.9.1.0: a chave do cache é o card. Se a Central já mostra outro contrato vinculado ao mesmo card, a leitura guardada não vale mais.
 if(!paused&&e?.state==='ok'){const j=ctrBootstrap(k),ids=j?ctrIds(j.data.bootstrap.opportunity,j.data.bootstrap.rnv_panel||{}):[];if(ids.length&&!ids.includes(e.value.cid))e=ctrStart(k);}
 if(!paused&&(!e||e.state==='ok'&&Date.now()-e.at>CTR_TTL))e=ctrStart(k);
 if(!box){
  box=document.createElement('span');box.dataset.sphubsContract='';box.className='sphubs-ctr';
  const sig=document.createElement('span');sig.className='sphubs-ctr-sig';sig.setAttribute('role','status');box.append(sig);
  // 0.9.1.0: ↻ consulta de novo só o contrato deste card, sem fechar o card. Desativado enquanto uma leitura está em andamento.
  const rf=document.createElement('button');rf.type='button';rf.className='sphubs-ctr-refresh';rf.textContent='↻';rf.title='Consultar o contrato de novo';rf.setAttribute('aria-label','Consultar o contrato de novo');box.append(rf);
  rf.addEventListener('click',ev=>{
   ev.preventDefault();ev.stopPropagation();
   const card=box.closest(quickSelector)?.dataset.card;if(!card||rf.disabled)return;
   if(scanning||busy){say('Aguarde a operação em andamento.');return;}
   ctrStart(card);try{quickSync();}catch{}
  });
  const b=document.createElement('button');b.type='button';b.className='sphubs-ctr-copy';b.textContent='Copiar dados';b.title='Copiar dados do atendimento: razão social, cidade, contrato, valor e contatos';box.append(b);
  for(const event of ['pointerdown','mousedown','dblclick'])box.addEventListener(event,ev=>ev.stopPropagation());
  b.addEventListener('click',async ev=>{
   ev.preventDefault();ev.stopPropagation();
   const card=box.closest(quickSelector)?.dataset.card;if(!card)return;
   let x=ctrInfo.get(card);
   if(!x||x.state==='error'||x.state==='ok'&&Date.now()-x.at>CTR_TTL){if(scanning||busy){say('Aguarde a operação em andamento.');return;}x=ctrStart(card);}
   if(x.state==='loading'){b.textContent='Lendo contrato…';await x.promise;}
   if(!b.isConnected)return;
   if(x.state!=='ok'){b.textContent='Copiar dados';b.title=x.error;try{quickSync();}catch{}return;}
   const live=quickContext();if(!live||live.r.id!==card){b.textContent='Card mudou';return;}
   const ok=await copyPhoneText(ctrText(x.value),()=>b.isConnected);
   if(!b.isConnected)return;
   b.textContent=ok?'Copiado!':'Falhou ao copiar';
   setTimeout(()=>{if(b.isConnected)b.textContent='Copiar dados';},2500);
  });
  const after=host.querySelector('[data-sphubs-company-link]')||host.querySelector('.sphubs-claim-status');
  if(after)after.after(box);else host.append(box);
 }
 const sig=box.querySelector('.sphubs-ctr-sig'),rf=box.querySelector('.sphubs-ctr-refresh');
 let kind='load',text='Contrato…',title='Lendo o contrato vinculado',okAt=0,stale=false;
 const hhmm=t=>{const d=new Date(t);return String(d.getHours()).padStart(2,'0')+'h'+String(d.getMinutes()).padStart(2,'0');};
 if(!e){kind='load';text='Contrato · aguardando';title='A leitura começa quando a operação em andamento terminar.';}
 else if(e.state==='loading'&&e.early){const v=e.early;kind=ctrSignKind(v);text=ctrSignText(v);title='Contrato #'+v.cid+' · lendo os dados do atendimento';}
 else if(e.state==='loading'&&e.last){const v=e.last.value;kind=ctrSignKind(v);text=ctrSignText(v)+' · consultando…';title='Consultando de novo. Leitura anterior das '+hhmm(e.last.okAt)+'.';}
 else if(e.state==='ok'){const v=e.value;kind=ctrSignKind(v);okAt=e.okAt||e.at;text=ctrSignText(v);title='Contrato #'+v.cid+(v.end?' · fim '+saleBR(v.end):'')+' · consultado às '+hhmm(okAt)+'. ↻ consulta de novo.';}
 else if(e.state==='error'&&e.last){const v=e.last.value;kind=ctrSignKind(v);okAt=e.last.okAt;stale=true;text=ctrSignText(v);title='A nova consulta falhou ('+e.error+'). Mostrando a leitura das '+hhmm(okAt)+'. ↻ tenta de novo.';}
 else if(e.state==='error'){kind='unk';text='? Consulta indisponível';title=e.error+' ↻ tenta de novo.';}
 if(okAt){text+=' · '+ctrAge(okAt);if(Date.now()-okAt>CTR_STALE)stale=true;}
 if(sig.dataset.okAt!==String(okAt||''))sig.dataset.okAt=okAt||'';
 if((sig.dataset.stale==='1')!==stale){if(stale)sig.dataset.stale='1';else delete sig.dataset.stale;}
 if(rf){const loading=e?.state==='loading';if(rf.disabled!==(loading||paused))rf.disabled=loading||paused;const t=e?.state==='error'?'Tentar de novo':'↻';if(rf.textContent!==t)rf.textContent=t;}
 if(sig.dataset.kind!==kind)sig.dataset.kind=kind;
 const state=e?.state||'wait';if(box.dataset.state!==state)box.dataset.state=state;
 // 0.9.0.0: com a fila de marcados, lê já o contrato do próximo card (a página do contrato no admin chegou a levar 18 s no CRM real).
 {let next='';if(state==='ok'&&!paused){try{const q=currentRound(ctx),nk=q&&q.keys[q.i+1];if(nk&&nk!==k&&!ctrInfo.has(nk))ctrStart(nk);next=nk&&ctrInfo.get(nk)?.state||'';}catch{}}if((box.dataset.next||'')!==next)box.dataset.next=next;}
 if(sig.textContent!==text)sig.textContent=text;
 if(sig.title!==title)sig.title=title;
}
const ctrStyle=document.createElement('style');ctrStyle.textContent='.sphubs-ctr{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}.sphubs-ctr-sig{display:inline-flex;align-items:center;padding:4px 8px;border-radius:5px;font:700 11.5px/1.3 Arial,sans-serif;border:1px solid #c8d5df;background:#eef2f6;color:#52677a;white-space:nowrap}.sphubs-ctr-sig[data-kind=yes]{background:#e3f5ea;border-color:#7cc39a;color:#17743e}.sphubs-ctr-sig[data-kind=no]{background:#fde8e8;border-color:#e59a9a;color:#a42626}.sphubs-ctr-copy{padding:5px 9px!important;border:1px solid #a8c0d5!important;border-radius:5px;background:#fff!important;color:#245579!important;font:600 12px/1.3 Arial,sans-serif!important;cursor:pointer;white-space:nowrap}.sphubs-ctr-copy:hover{background:#eef5fc!important}.sphubs-ctr-refresh{padding:2px 7px!important;border:1px solid #c8d5df!important;border-radius:5px;background:#fff!important;color:#245579!important;font:600 12px/1.3 Arial,sans-serif!important;cursor:pointer;white-space:nowrap}.sphubs-ctr-refresh:disabled{opacity:.5;cursor:default}.sphubs-ctr-sig[data-stale]{border-style:dashed!important;opacity:.85}';document.head.append(ctrStyle);
// 0.9.1.0: a idade da leitura do contrato ("há 8 min") se atualiza a cada 30 s, sem consultar o CRM.
setInterval(()=>{if(document.hidden)return;for(const sig of document.querySelectorAll('.sphubs-ctr-sig[data-ok-at]')){const at=+sig.dataset.okAt;if(!at)continue;const t=sig.textContent.replace(/ · (\d{2}h\d{2}|há \d+ (min|h))$/,'')+' · '+ctrAge(at);if(sig.textContent!==t)sig.textContent=t;if(Date.now()-at>CTR_STALE&&!sig.dataset.stale)sig.dataset.stale='1';}},30000);
function quickActionsHost(host){
 let actions=one(':scope > .sphubs-quick-actions',host);
 if(!actions){actions=document.createElement('div');actions.className='sphubs-quick-actions';host.append(actions);}
 for(const child of [...host.children])if(child!==actions&&child.matches('[data-sphubs-follow],[data-sphubs-reschedule]'))actions.append(child);
 return actions;
}
// 0.10.8.0: número do card no quadro Cliente do CRM, para ler e copiar sem procurar no endereço.
function cardNumberSync({d,r}){
 const box=all('#crm360-occ-data-strip .crm360-occ-data-card',d).find(x=>fold(one('h5',x)?.textContent)==='cliente');if(!box)return;
 let row=one('[data-sphubs-card-number]',box);
 if(!row){row=el('div',undefined,box,'crm360-occ-data-kv');row.dataset.sphubsCardNumber='';el('span','Número do card',row);el('strong','',row).style.userSelect='all';}
 const n=one('strong',row),t='#'+r.id;if(n.textContent!==t)n.textContent=t;
}
let quickPauseTimer=0;
let lastDrawerPanel=null;
function quickSync(){
 const openDrawer=drawer();
 if(openDrawer!==lastDrawerPanel){
  lastDrawerPanel=openDrawer;
  if(!openDrawer&&boardMode&&!scanning&&!busy&&!cardMoving)syncBoardMarks();
  if(openDrawer&&!body.hidden&&!scanning&&!busy&&panel.getBoundingClientRect().right>openDrawer.getBoundingClientRect().left&&panel.getBoundingClientRect().left<openDrawer.getBoundingClientRect().right)toggle.click();
 }
 // 0.6.9.4.0: durante operações o painel do card aberto fica travado (inert, sem clique), em vez de ser apagado e recriado.
 if(scanning&&!quickRunning){let ctx0=null;try{ctx0=quickContext();}catch{}for(const h of all(quickSelector)){if(ctx0&&ctx0.d.contains(h)&&h.dataset.card===ctx0.r.id){if(!h.inert){h.inert=true;h.classList.add('sphubs-quick-paused');}}else h.remove();}
  if(!quickPauseTimer)quickPauseTimer=setInterval(()=>{if(!scanning||quickRunning){clearInterval(quickPauseTimer);quickPauseTimer=0;try{quickSync();}catch{}}},300);return;}
 for(const h of all(quickSelector))if(h.inert){h.inert=false;h.classList.remove('sphubs-quick-paused');}
 const ctx=quickContext();for(const h of all(quickSelector)){if(!ctx||!ctx.d.contains(h)||h.dataset.card!==ctx.r.id||h.dataset.pipeline!==ctx.p)h.remove();}
 if(!ctx){completionPreview=null;resultPending=null;resultResumeOpen=null;return;}const {d,r,p}=ctx;if(completionPreview&&(completionPreview.p!==p||completionPreview.id!==r.id))completionPreview=null;const header=one('header.crm360-center-header',d);if(!header)return;
 let host=one(quickSelector,d);if(!host){host=document.createElement('div');host.dataset.sphubsQuickClaim='';host.dataset.card=r.id;host.dataset.pipeline=p;
  for(const ev of ['input','change'])host.addEventListener(ev,e=>{if(e.target.closest('.sphubs-quick-actions'))host.dataset.edited='yes';});
  host.className='sphubs-quick-claim';const b=document.createElement('button');b.type='button';b.className='sphubs-claim-btn';b.textContent='Assumir card';b.title='Atribuir a '+ME_SHORT+' e sincronizar a tag de responsável, sem alterar etapa ou agenda';host.append(b);const info=document.createElement('span');info.className='sphubs-claim-status';info.setAttribute('role','status');host.append(info);header.after(host);for(const event of ['pointerdown','mousedown','dblclick'])b.addEventListener(event,e=>e.stopPropagation());b.addEventListener('click',async e=>{e.preventDefault();e.stopPropagation();try{await quickClaim(r,p);}catch(err){recordQuickAttempt(p,r.id,'claim',err.message);quickMessage(r,p,'Não iniciado: '+err.message,'error');}});}
 const b=host.querySelector('.sphubs-claim-btn'),info=host.querySelector('.sphubs-claim-status');let label='Assumir card',hint='Responsável'+(ME_TAG?' + tag '+sanTagCatalog[ME_TAG]:'');let disabled=quickRunning||scanning||busy;
 try{const snap=sanSnapshot(r),steps=sanBuild(snap,{owner:ME_ID,tag:'sync',stage:'',add:'',remove:''});if(!steps.length){label='Card já é seu';hint=ME_TAG?'Tag '+sanTagCatalog[ME_TAG]+' conferida':'Responsável conferido';disabled=true;}else if(snap.owner===ME_ID){label='Corrigir minha tag';hint=ME_TAG?'Sincronizar tag '+sanTagCatalog[ME_TAG]:'Tirar a tag de outro responsável';}}catch{disabled=true;const own=ownerOf(d);if(own==='mine'){label='Card já é seu';hint=!noDraft(d)||quickEditedForms.has(one('#crm360-occ-edit-form',d))?'Rascunho aberto no CRM · gravações bloqueadas':'Aguardando conferência dos controles';}else{label='Responsável a conferir';hint='Aguardando controles do CRM';}}
 if(!quickRunning&&cardBlocked(p,r.id)){disabled=true;hint=rescheduleHistoryPending(p,r.id)?RESCHEDULE_HISTORY_PENDING:'Pendência deste card · confira na aba Pendências.';}if(quickRunning){label='Processando…';hint='Não troque de card';}else if(!cardBlocked(p,r.id)&&quickFeedback?.id===r.id&&quickFeedback.p===p){hint=quickFeedback.text;}
 const f=one('#crm360-occ-edit-form',d),req=f&&quickFreshRequests.get(f);if(!disabled&&req?.id===r.id&&req.p===p&&!quickEditedForms.has(f)){label='Conferir e assumir';hint='Somente sem edições pendentes: reabre e compara os campos antes de gravar.';}
 if(b.textContent!==label)b.textContent=label;if(b.disabled!==disabled)b.disabled=disabled;if(info.textContent!==hint)info.textContent=hint;if(info.title!==hint)info.title=hint;const kind=quickFeedback?.id===r.id&&quickFeedback.p===p?quickFeedback.kind:'';if(info.dataset.kind!==kind)info.dataset.kind=kind;
 companyShortcutSync(ctx,host);
 try{cardNumberSync(ctx);}catch(e){console.warn('SPHubs número do card',e);}
 try{ctrSync(ctx,host);}catch(e){console.warn('SPHubs contrato',e);}
 const actions=quickActionsHost(host);
 resultSync(ctx,host);if(actions.hidden===quickMoreOpen)actions.hidden=!quickMoreOpen;
 if(quickMoreOpen){followSync(ctx,actions);rescheduleSync(ctx,actions);}

}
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

// Reagendamento individual: somente modal nativo dedicado, nenhum POST manual.
const QUICK_ATTEMPT_KEY='sphubs-quick-attempts-v0691';
let rescheduleDraft=null,rescheduleFeedback=null,rescheduleCollapsed=false;
function recordQuickAttempt(p,k,kind,message){try{const prev=read(sessionStorage,QUICK_ATTEMPT_KEY);const entries=Array.isArray(prev.entries)?prev.entries:[];entries.push({pipeline:p,id:k,kind,at:new Date().toISOString(),status:'not_started',category:issueCode(message)});sessionStorage.setItem(QUICK_ATTEMPT_KEY,JSON.stringify({entries:entries.slice(-40)}));}catch{}}
function rescheduleTitle(s){return fold(s).replace(/^atividade (vencida|agendada):\s*/,'');}
function rescheduleMatch(before,after,desired){return !!before&&!!after&&before.key===after.key&&after.due===desired&&rescheduleTitle(before.title)===rescheduleTitle(after.title)&&before.link===after.link;}
// 0.8.11.0: agendar/reagendar num botão só. scheduleTarget lê o card e decide: sem compromisso → novo (registro com compromisso);
// uma atividade pendente → reagenda; várias → reagenda só a próxima ação do cabeçalho, se ela for única e identificada.
function headerTask(d,tasks){const slot=currentSlot(d),hits=slot?tasks.filter(t=>t.due===slot):[];return hits.length===1?hits[0]:null;}
function scheduleTarget(d,r){
 const tasks=pendingTasks(d,r);
 if(!tasks.length){if(liveState(r)==='none'&&currentNone(d))return {mode:'new'};throw Error('Compromisso do card não confirmado. Aguarde o card carregar e tente de novo.');}
 if(tasks.length===1)return {mode:'reschedule',task:tasks[0],others:0};
 const a=headerTask(d,tasks);if(!a)throw Error('Há '+tasks.length+' atividades pendentes e a próxima ação do card não está identificada. Conclua no CRM as que sobraram e tente de novo.');
 return {mode:'reschedule',task:a,others:tasks.length-1};
}
function rescheduleTarget(d,r,many=false){const tasks=pendingTasks(d,r);const a=tasks.length===1?tasks[0]:many&&tasks.length>1?headerTask(d,tasks):null;if(!a)throw Error(tasks.length?'Há '+tasks.length+' atividades pendentes e a próxima ação do card não está identificada. Conclua no CRM as que sobraram e tente de novo.':'Card sem compromisso pendente para reagendar.');if(currentSlot(d)!==a.due)throw Error('Próxima atividade não coincide com o histórico.');const rows=activityRows(d,r).filter(v=>v.key===a.key&&v.open&&v.mine);if(rows.length!==1)throw Error('Atividade não identificada.');const li=rows[0].li;const buttons=all('button.crm360-occ-act-postpone[data-activity-id]',li).filter(b=>id(b.getAttribute('data-activity-id'))===a.key);return {task:a,button:buttons.length===1?buttons[0]:null,li};}
// The native pencil is visibility:hidden until the row actions are revealed.
// Discover by exact identity, never by visibility alone. Keep visibility/hit-test at click time.

function rescheduleHit(b){if(!sanWritable(b))return false;const q=b.getBoundingClientRect(),x=q.left+q.width/2,y=q.top+q.height/2;if(x<0||y<0||x>=innerWidth||y>=innerHeight)return false;const t=document.elementFromPoint(x,y);return !!t&&(t===b||b.contains(t));}
function rescheduleHitDetails(b){try{const q=b.getBoundingClientRect(),x=q.left+q.width/2,y=q.top+q.height/2,t=document.elementFromPoint(x,y);const tech=v=>[...v?.classList||[]].filter(c=>/^(crm360-[a-z0-9_-]+|modal(?:-[a-z0-9_-]+)?|sphubs-[a-z0-9_-]+)$/i.test(c)).slice(0,8);return {x:Math.round(x),y:Math.round(y),viewport:[innerWidth,innerHeight],targetTag:b.tagName,hitTag:t?.tagName,hitClasses:tech(t),parentClasses:tech(t?.parentElement),hitOwn:!!t&&(t===b||b.contains(t))};}catch{return {unavailable:true};}}
function rescheduleHitReason(b){if(!sanWritable(b))return 'controle invisível ou desabilitado';const q=b.getBoundingClientRect(),x=q.left+q.width/2,y=q.top+q.height/2;if(x<0||y<0||x>=innerWidth||y>=innerHeight)return 'fora da área visível';const t=document.elementFromPoint(x,y);if(t?.closest('#sphubs-carteira-v02'))return 'painel sobre o controle';if(t?.closest('#crm360-overdue-commitment-dialog,.modal-backdrop,.modal.show,.modal.in'))return 'modal ou aviso sobre o controle';return 'controle encoberto por outra camada';}
function rescheduleModal(){const ms=all('#crm360-modal-postpone').filter(alertVisible);if(ms.length>1)throw Error('Mais de um modal de reagendamento aberto.');return ms[0]||null;}
// Only used by the reschedule verification path. Never click discard or retry closing.
function rescheduleUnsavedPresent(){return all('#crm360-unsaved-changes-modal').some(alertVisible)||document.body.classList.contains('crm360-unsaved-modal-open');}
function rescheduleUnsavedModal(){const ms=all('#crm360-unsaved-changes-modal.is-open[role="dialog"][aria-modal="true"]').filter(alertVisible);if(ms.length!==1||all('#crm360-unsaved-changes-modal').length!==1)return null;const m=ms[0],titles=all('#crm360-unsaved-title',m);return titles.length===1&&fold(titles[0].textContent)==='descartar alteracoes?'?m:null;}
function rescheduleKeepButton(m){if(!m||rescheduleUnsavedModal()!==m)return null;const bs=all('button.crm360-btn-secondary[data-crm360-unsaved-keep]',m);if(bs.length!==1)return null;const b=bs[0];return b.type==='button'&&!b.hasAttribute('data-crm360-unsaved-discard')&&fold(b.textContent)==='continuar editando'&&rescheduleHit(b)?b:null;}
async function rescheduleCloseForProof(r,step,deadline){
 let blocked=null;
 try{await closeForExec(r,true,deadline,d=>{if(!rescheduleUnsavedPresent())return;step.discardWarning=true;blocked=rescheduleUnsavedModal();throw Error('CRM solicitou confirmação de descarte ao fechar.');});}
 catch(e){if(!step.discardWarning)throw e;
  step.keepEditing='not_clicked';
  if(blocked&&verifyDrawer(r)&&rescheduleKeepButton(blocked)){const b=rescheduleKeepButton(blocked);assertScan();if(b&&rescheduleKeepButton(blocked)===b&&verifyDrawer(r)){b.click();step.keepEditing='clicked';const end=Math.min(deadline,Date.now()+3000);while(rescheduleUnsavedPresent()&&Date.now()<end){assertScan();await wait(100);}if(!rescheduleUnsavedPresent()){verifyDrawer(r);step.keepEditing='confirmed_closed';}}}
  throw Error(step.keepEditing==='confirmed_closed'?'CRM pediu descarte. Mantive o card aberto sem descartar dados. Confira o prazo após fechar e reabrir manualmente.':'CRM pediu descarte. Preserve as alterações e use Continuar editando se o aviso estiver aberto. Confira o prazo após reabrir manualmente.');
 }
}
// Acceptance is distinct from verification. Never treat an HTTP 200 alone as confirmation.
// <pure:activityProof> 0.9.1.1: prova de uma atividade específica pelo GET da Central (bootstrap.timeline.items).
// Conferido no CRM real em 20/12/2026 (card 1848, teste autorizado): cada atividade vem com activity_id, opportunity_id, owner_id,
// status (pending/completed), completed_at e due_at "AAAA-MM-DD HH:MM:SS". A próxima ação (next_activity) é sempre a mais cedo.
// Resultado: match | mismatch | missing (fora da página do histórico ou sem itens) | ambiguous. Só match confirma.
function activityItemProof(b,{opp,key,due,owner}){
 const items=b?.timeline?.items;
 if(!Array.isArray(items))return 'missing';
 const hits=items.filter(i=>i&&i.kind==='activity'&&String(i.activity_id??i.id)===String(key));
 if(!hits.length)return 'missing';
 if(hits.length>1)return 'ambiguous';
 const a=hits[0],o=b.opportunity||{};
 if(o.won_at||o.lost_at||String(o.id??opp)!==String(opp))return 'mismatch';
 if(String(a.opportunity_id)!==String(opp)||String(a.owner_id)!==String(owner))return 'mismatch';
 if(a.completed_at||a.status!=='pending')return 'mismatch';
 if(String(a.due_at||'').replace('T',' ').slice(0,16)!==due)return 'mismatch';
 return 'match';
}
// Com várias atividades, a próxima ação do card deve ser outra atividade pendente, com prazo até o novo prazo.
// Se a próxima ação for a própria reagendada, vale a prova normal; se for posterior ou desconhecida, não confirma.
function otherHeaderProof(b,key,due){
 const n=b?.next_activity,nk=String(n?.id??'');
 if(!nk||nk===String(key))return false;
 const items=Array.isArray(b?.timeline?.items)?b.timeline.items.filter(i=>i&&i.kind==='activity'&&String(i.activity_id??i.id)===nk):[];
 if(items.length!==1||items[0].completed_at||items[0].status!=='pending')return false;
 const nd=String(n.due_at||items[0].due_at||'').replace('T',' ').slice(0,16);
 return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(nd)&&nd<=due;
}
// 0.9.7.0: estado do prazo no servidor quando a tela não provou a gravação: 'done' (novo prazo), 'old' (prazo antigo) ou 'unknown'.
function rbServerState(b,{opp,key,old,desired,owner}){
 const n=b?.next_activity,at=due=>{
  if(activityItemProof(b,{opp,key,due,owner})==='match')return true;
  return !!n&&!n.completed_at&&!b.opportunity?.won_at&&!b.opportunity?.lost_at&&String(n.id??n.activity_id)===String(key)&&(n.owner_id==null||String(n.owner_id)===String(owner))&&String(n.due_at||'').replace('T',' ').slice(0,16)===due;
 };
 return at(desired)?'done':at(old)?'old':'unknown';
}
// </pure:activityProof>
// 0.9.1.1: opts.many aceita a resposta do POST sem exigir que a próxima ação seja a reagendada (no CRM real, com outro compromisso
// anterior, postpone_activity devolve activity_id = a reagendada e next_activity = a anterior). A prova do prazo vem depois, do GET.
function rescheduleServerEvidence(t,desired,opts={}){if(!t||t.dropped||t.transport?.overflow||t.transport?.handlerErrors)return false;const es=t.events||[],alias=t.activityAliases?.filter(a=>a.role==='rescheduled');if(alias?.length!==1)return false;const a=alias[0].alias,sends=es.filter(e=>/^net:send:(save_interaction|complete_activity|postpone_activity|cancel_activity)$/.test(e.event));if(sends.length!==1)return false;const q=sends[0];if(q.event!=='net:send:postpone_activity'||q.phase!=='reschedule_click'||q.method!=='POST'||!q.pathMatchesOpportunity||!['match','missing'].includes(q.requestOpportunity)||q.requestActivity!==a)return false;const replies=es.filter(e=>['net:direct:postpone_activity','net:done:postpone_activity'].includes(e.event)&&e.requestId===q.requestId);return replies.length>0&&replies.every(e=>e.status>=200&&e.status<300&&e.success===true&&e.responseActivity===a&&(opts.many===true||e.nextActivity===a&&e.nextDue===desired));}
// Strict fast verification is only for reschedule, not save_interaction or complete_activity.
function rescheduleCorrelatedEvidence(t,desired){
 if(!rescheduleServerEvidence(t,desired)||!t.net||!t.listener||!t.transport||t.transport.handlerErrors!==0||t.transport.overflow!==0||t.transport.unmatchedGlobal!==0)return false;
 const es=t.events||[],a=t.activityAliases.find(v=>v.role==='rescheduled').alias;
 const writes=t.transport.requests?.filter(v=>['save_interaction','complete_activity','postpone_activity','cancel_activity'].includes(v.kind));
 const q=es.find(v=>v.event==='net:send:postpone_activity');
 if(writes?.length!==1||!q||writes[0].requestId!==q.requestId||writes[0].kind!=='postpone_activity'||writes[0].phase!=='reschedule_click'||writes[0].category!=='success'||!writes[0].direct||writes[0].pendingAtStop||q.drawerSame!==true)return false;
 const replies=es.filter(v=>['net:direct:postpone_activity','net:done:postpone_activity'].includes(v.event));
 if(!replies.some(v=>v.event==='net:direct:postpone_activity')||replies.some(v=>v.requestId!==q.requestId||v.drawerSame!==true||!['match','missing'].includes(v.responseOpportunity)))return false;
 const posted=es.filter(v=>v.event==='crm360:opportunity-center:activity-postponed');
 const next=es.filter(v=>v.event==='crm360:opportunity:next-step-saved');
 return posted.length===1&&posted.every(v=>v.eventOpportunity==='match'&&v.eventSuccess===true&&v.activity===a&&v.drawerSame===true)&&next.length>=1&&next.every(v=>v.eventOpportunity==='match'&&v.activity===a&&v.due===desired&&v.naActivity===a&&v.drawerSame===true)&&!es.some(v=>v.event==='crm360:opportunity-center:closed');
}
function rescheduleLiveProof(r,origin,stage,approved,desired,trace){
 try{
  const d=verifyDrawer(r);rescheduleNative(d,r);
  if(d!==origin||ownerOf(d)!=='mine'||!isOpenOpportunity(d)||stageOf(d)!==stage||busyInside(d)||hasOtherModal()||rescheduleModal()||rescheduleUnsavedPresent())return 'context_unverified';
  if(!rescheduleCorrelatedEvidence(trace?.finish(),desired))return 'correlation_unverified';
  if(currentSlot(d)!==desired||traceSnapshot(r).cardDue!==desired)return 'next_due_unverified';
  return rescheduleVisibleHistory(d,r,approved,desired);
 }catch{return 'history_or_context_unverified';}
}
function rescheduleVisibleHistory(d,r,approved,desired){
 const tasks=pendingTasks(d,r);
 if(tasks.length!==1||!rescheduleMatch(approved,tasks[0],desired))return 'history_unverified';
 const raw=shadowProjection(d),matches=raw?.filter(v=>v.key===approved.key);
 if(matches?.length!==1)return 'structured_id_unverified';
 const a=matches[0];
 if(!a.valid||a.state!=='scheduled'||a.owner!==ME_ID||a.due!==desired||shadowIdentity(a.opps,r.id)!=='match')return 'structured_state_unverified';
 return 'match';
}
// Local to this tab. Re-opening alone does not prove the history is current.
function rescheduleHistoryPending(p,k){
 const key=p+':'+k,check=rescheduleHistoryChecks.get(key);
 if(!check)return false;
 try{
  const r={id:k};
  if(activePipeline()!==p||hasOtherModal()||rescheduleUnsavedPresent()||rescheduleModal())return true;
  const d=verifyDrawer(r);
  if(stageOf(d)!==check.stage||currentSlot(d)!==check.desired||traceSnapshot(r).cardDue!==check.desired)return true;
  if(rescheduleVisibleHistory(d,r,check.activity,check.desired)!=='match')return true;
  rescheduleHistoryChecks.delete(key);
  return false;
 }catch{return true;}
}
// Independent native GET proof, only if the visible next action and original drawer also agree.
function rescheduleTimelineProof(r,origin,stage,approved,desired,trace,source='get'){
 const read=(source==='post'?trace?.readReschedulePost?.(approved.key,desired):trace?.readRescheduleTimeline?.(approved.key,desired))||{result:'read_observer_unavailable'};
 if(read.result!=='match')return read;
 try{const d=verifyDrawer(r);rescheduleNative(d,r);if(d!==origin||ownerOf(d)!=='mine'||!isOpenOpportunity(d)||stageOf(d)!==stage||busyInside(d)||hasOtherModal()||rescheduleModal()||rescheduleUnsavedPresent()||!noDraft(d)||quickEditedForms.has(one('#crm360-occ-edit-form',d)))return {...read,result:'drawer_context_unverified'};if(!rescheduleCorrelatedEvidence(trace.finish(),desired))return {...read,result:'correlation_unverified'};if(currentSlot(d)!==desired||traceSnapshot(r).cardDue!==desired)return {...read,result:'next_due_unverified'};return read;}catch{return {...read,result:'drawer_context_unverified'};}
}
async function rescheduleObserveLive(r,origin,stage,approved,desired,trace,step,deadline,windowMs=1800){
 const start=Date.now(),end=Math.min(deadline,start+windowMs);let stable=0,source='';
 do{
  assertScan();proofDeadline(deadline);
  step.liveProof=rescheduleLiveProof(r,origin,stage,approved,desired,trace);
  step.timelineRead=rescheduleTimelineProof(r,origin,stage,approved,desired,trace);
  step.postRead=rescheduleTimelineProof(r,origin,stage,approved,desired,trace,'post');
  const match=step.liveProof==='match'?'correlated_live_history':step.postRead.result==='match'?'correlated_native_post':step.timelineRead.result==='match'?'correlated_native_get':'';
  if(match){if(!stable||source!==match){stable=Date.now();source=match;}if(Date.now()-stable>=300){step.liveProofMs=Date.now()-start;step.liveProofSource=match;return true;}}else{stable=0;source='';}
  if(Date.now()>=end)break;await wait(100);
 }while(true);
 step.liveProofMs=Date.now()-start;return false;
}
function rescheduleSync(ctx,host){const {d,r,p}=ctx;let h=host.querySelector('[data-sphubs-reschedule]');if(!h){h=document.createElement('details');h.dataset.sphubsReschedule='';h.open=!rescheduleCollapsed;h.addEventListener('toggle',()=>{if(h.isConnected)rescheduleCollapsed=!h.open;});const title=el('summary','Reagendar compromisso',h);const inner=el('div',undefined,h,'sphubs-reschedule-inner');const prev=el('p','',inner);prev.className='rs-prev';el('p','Altera apenas o prazo. Mantém a atividade original, sem novo atendimento.',inner,'sphubs-reschedule-note');const presets=el('div',undefined,inner,'sphubs-follow-controls sphubs-reschedule-presets');const controls=el('div',undefined,inner,'sphubs-follow-controls sphubs-reschedule-date');const dt=el('input',undefined,controls);dt.type='date';dt.setAttribute('aria-label','Nova data do reagendamento');const tm=el('input',undefined,controls);tm.type='time';tm.setAttribute('aria-label','Novo horário do reagendamento');const b=el('button','Reagendar sem novo registro',controls);b.type='button';b.className='sphubs-follow-btn';const info=el('p','',inner,'sphubs-follow-status');info.setAttribute('role','status');for(const n of [1,2,3,5,7,15,30]){const q=el('button','+'+n+'d',presets);q.type='button';q.onclick=()=>{dt.value=followDate(n);change();};}const change=()=>{if(rescheduleDraft){rescheduleDraft.date=dt.value;rescheduleDraft.time=tm.value;rescheduleFeedback=null;}rescheduleSync(ctx,host);};dt.oninput=change;tm.oninput=change;for(const ev of ['pointerdown','mousedown','dblclick','keydown','click'])h.addEventListener(ev,e=>e.stopPropagation());host.append(h);}
 const dt=h.querySelector('input[type=date]'),tm=h.querySelector('input[type=time]'),b=h.querySelector('.sphubs-follow-btn'),prev=h.querySelector('.rs-prev'),info=h.querySelector('[role=status]');let a=null,why='';try{if(scanning||busy)throw Error('Outra operação em andamento.');if(cardBlocked(p,r.id))throw Error(rescheduleHistoryPending(p,r.id)?RESCHEDULE_HISTORY_PENDING:'Pendência deste card: confira antes de reagendar.');a=rescheduleTarget(d,r).task;}catch(e){why=e.message;}
 if(a&&(!rescheduleDraft||rescheduleDraft.p!==p||rescheduleDraft.id!==r.id||rescheduleDraft.key!==a.key||rescheduleDraft.oldDue!==a.due)){rescheduleDraft={p,id:r.id,key:a.key,oldDue:a.due,date:followDate(5),time:a.due.slice(11)};}
 if(rescheduleDraft?.p===p&&rescheduleDraft.id===r.id){if(dt.value!==rescheduleDraft.date)dt.value=rescheduleDraft.date;if(tm.value!==rescheduleDraft.time)tm.value=rescheduleDraft.time;}dt.min=followDate(0);dt.max=followDate(FOLLOW_MAX_DAYS);
 const expectedStage=stageOf(d),desired=dt.value+' '+tm.value,valid=!!a&&followValid(dt.value,tm.value)&&desired!==a.due;const label=a?'Atual: '+a.title+' · '+a.due:cardBlocked(p,r.id)?'Conferência pendente · não repita o reagendamento.': 'Selecione um card com compromisso pendente.';if(prev.textContent!==label)prev.textContent=label;if(b.disabled!==(!!why||!valid))b.disabled=!!why||!valid;for(const e of [dt,tm,...h.querySelectorAll('button:not(.sphubs-follow-btn)')])if(e.disabled!==!!why)e.disabled=!!why;const f=rescheduleFeedback?.p===p&&rescheduleFeedback.id===r.id?rescheduleFeedback.text:'';const text=f&&rescheduleHistoryPending(p,r.id)?f+' '+RESCHEDULE_HISTORY_PENDING:f||why||(a?'Mantém o ID e o horário original por padrão. Não registra novo contato.':'');if(info.textContent!==text)info.textContent=text;const statusKind=f?(f.startsWith('Reagendado e conferido:')?'ok':'error'):'';if(info.dataset.kind!==statusKind)info.dataset.kind=statusKind;b.onclick=async()=>{try{if(!a||!valid||why)throw Error('Confira o prazo antes de reagendar.');await rescheduleRun(r,p,a,dt.value,tm.value,expectedStage);}catch(e){recordQuickAttempt(p,r.id,'reschedule',e.message);rescheduleFeedback={p,id:r.id,text:'Não iniciado: '+e.message};say(rescheduleFeedback.text);quickSync();}};
}
// 0.6.9.2.1: avoid the native dirty-state bug at its source. No dirty reset or direct POST.
const OCC_BUILD='occ-kanban-no-dom-autopen-fix-20260828';
function compatibilityProblem(){
 if(storageFault)return storageFault;
 if(!navigator.locks?.request)return 'Trava entre abas indisponível.';
 if(![OCC_BUILD,'kanban-live-2e-20261015'].includes(window.CRM360_JS_BUILD))return 'Versão do CRM ainda não conferida.';
 if(!one('#crm360-kanban-board')||!DEFAULTS[activePipeline()])return 'Aguardando um funil reconhecido.';
 if(typeof window.jQuery!=='function')return 'Biblioteca nativa indisponível.';
 if(new Date().getTimezoneOffset()!==180)return 'Confira o fuso horário de Brasília no computador.';
 if(drawer()){
  const api=window.Crm360Occ;
  if(window.CRM360_JS_BUILD!==OCC_BUILD||!window.crm360CenterState||typeof window.jQuery.fn?.modal!=='function'||!api||['oppId','hasUnsavedChanges','isEditFormDirty','isInlineValueDirty','captureInteractionFormSnapshot','reloadCenterShell'].some(k=>typeof api[k]!=='function'))return 'Controles da Central não reconhecidos.';
  if(!one('#crm360-occ-interaction-form',drawer())||!stageOf(drawer()))return 'Aguardando o formulário e a etapa da Central.';
 }
 return '';
}
function mutationContext(d,r,stage,options={}){
 const issue=compatibilityProblem();showHealth(issue);if(issue)throw Error(issue);
 if(document.hidden||!executionOwned||stopScan||activePipeline()!==String(options.pipeline||pid))throw Error('Aba, trava ou funil mudou.');
 checkStorage();
 const n=rescheduleNative(d,r,options.allowOther);
 if(!liveCard(r))throw Error('Card ausente ou duplicado no Kanban.');
 if(!stage||stageOf(d)!==stage||hasOtherModal(options.modal)||alertDialogs().length||busyInside(d))throw Error('Etapa, janela ou estado do card mudou.');
 if(!options.filled&&!rescheduleFormClean(n,d))throw Error('Preserve as alterações da Central. Formulário não confirmado como limpo.');
 if(options.filled&&(n.api.isEditFormDirty()||n.api.isInlineValueDirty()||quickEditedForms.has(one('#crm360-occ-edit-form',d))))throw Error('Há outras edições no card.');
 return n;
}
function assertIntent(r){
 const item=currentSanLog().items?.find(i=>i.id===r.id);
 if(!item||currentSanLog().pipeline!==sanLog.pipeline||currentSanLog().startedAt!==sanLog.startedAt||item.status!=='writing'||JSON.stringify(recordOnly(item))!==JSON.stringify(recordOnly(sanLog.items.find(i=>i.id===r.id))))throw Error('Gravação suspensa. O registro de segurança mudou.');
}
function taskIdentity(d,r,key){
 const a=all('li[data-kind="activity"][data-activity-id]',d).filter(v=>v.dataset.activityId===key);
 if(a.length!==1||a[0].dataset.ownerId!==ME_ID||(a[0].hasAttribute('data-opportunity-id')&&a[0].dataset.opportunityId!==r.id))return null;
 return a[0];
}
function requireTask(d,r,key){
 const a=taskIdentity(d,r,key);
 if(!a||!['scheduled','pending','overdue','today','upcoming'].includes(a.dataset.activityState)||!one('input.crm360-occ-complete-activity[data-activity-id="'+key+'"][data-opportunity-id="'+r.id+'"]',a))throw Error('Identidade ou responsável da atividade divergente.');
}

function rescheduleNative(d,r,allowOther=false){
 const api=window.Crm360Occ,s=window.crm360CenterState,jq=window.jQuery;
 if(window.CRM360_JS_BUILD!==OCC_BUILD)throw Error('Build da Central mudou; reagendamento rápido bloqueado.');
 if(!api||!s||typeof jq!=='function'||typeof jq.fn?.modal!=='function'||['oppId','hasUnsavedChanges','isEditFormDirty','isInlineValueDirty','captureInteractionFormSnapshot','reloadCenterShell'].some(k=>typeof api[k]!=='function'))throw Error('API nativa da Central indisponível.');
 if(!s.open||String(s.oppId)!==r.id||String(api.oppId())!==r.id||verifyDrawer(r)!==d||(!allowOther&&ownerOf(d)!=='mine')||!isOpenOpportunity(d))throw Error('Identidade, responsável ou estado da Central não conferem.');
 assertSameUser(s.bootstrap);
 const opp=s.bootstrap?.opportunity,stageNode=one('#crm360-stage-pipeline .crm360-stage-node.is-current',d);
 if(!opp||!stageNode||!stageOf(d)||!id(opp.stage_id)||(!allowOther&&String(opp.owner_id)!==ME_ID)||(opp.id!=null&&String(opp.id)!==r.id)||(opp.pipeline_id!=null&&String(opp.pipeline_id)!==activePipeline())||(stageNode.dataset.stageId&&stageNode.dataset.stageId!==String(opp.stage_id))||(opp.stage_name&&fold(opp.stage_name)!==fold(stageOf(d))))throw Error('ID, etapa, funil ou responsável diverge da Central.');
 if(s.processing||s.saving||s.sessionExpired||s.unsavedModalOpen||s.centerConfirmOpen||s.pendingUnsavedAction)throw Error('CRM ocupado ou com confirmação pendente.');
 return {api,s,jq};
}
function rescheduleFormClean(n,d){
 try{const raw=n.api.captureInteractionFormSnapshot(),snap=JSON.parse(raw),s=n.s;
 return n.api.hasUnsavedChanges()===false&&n.api.isEditFormDirty()===false&&n.api.isInlineValueDirty()===false&&raw===s.interactionBaseline&&s.scheduleEditMode===false&&!s.dirty&&!s.editFormDirty&&!s.scheduleProgrammaticUpdate&&!s.suppressDirtyTracking&&!s.suppressDirtyDepth&&!s.scheduleDirtyChannel&&!Object.keys(s.dirtyChannels||{}).length&&!Object.values(s.channelBodyDrafts||{}).some(v=>String(v||'').trim())&&snap.body===''&&snap.attachment==='0'&&snap.scheduleEnabled==='0'&&noDraft(d)&&!userInteractionForms.has(one('#crm360-occ-interaction-form',d))&&!quickEditedForms.has(one('#crm360-occ-edit-form',d));
 }catch{return false;}
}
function rescheduleHeaderMatches(d,key){const a=all('.crm360-occ-next[data-activity-id]',d);return a.length===1&&id(a[0].getAttribute('data-activity-id'))===key;}
function rescheduleHistoryViewDefault(d,s){
 // Defaults verified in the uploaded native source, not inferred from option order.
 return s.historyView==='all'&&one('#crm360-occ-timeline-filter',d)?.value==='commercial_activity'&&one('#crm360-occ-timeline-sort',d)?.value==='newest';
}
// Freeze trusted page interactions only during a bounded automated modal/reload. Synthetic native calls still work.
// In particular, prevent a manual confirm or a new draft while a native /load replaces the shell.
function rescheduleInteractionGuard(){
 const g={interrupted:false,stop:()=>{}};const types=['pointerdown','mousedown','click','dblclick','keydown','beforeinput','paste','drop','touchstart','submit'];
 const handler=e=>{if(!e.isTrusted)return;if(e.composedPath().includes(followGlobalStop)||e.composedPath().includes(rbPauseButton))return;g.interrupted=true;e.preventDefault();e.stopImmediatePropagation();};
 for(const t of types)window.addEventListener(t,handler,{capture:true,passive:false});
 g.stop=()=>{for(const t of types)window.removeEventListener(t,handler,true);};return g;
}
function rescheduleOpenModalDirect(n,key,ctx){
 if(rescheduleModal()||hasOtherModal()||rescheduleUnsavedPresent()||all('#crm360-modal-postpone').length!==1)throw Error('Modal nativo ausente ou outra janela aberta.');
 if(n.s.processing)throw Error('CRM processando outra ação.');
 const modal=one('#crm360-modal-postpone'),note=one('#crm360-postpone-note',modal);
 if(!note||norm(note.value))throw Error('Observação anterior no modal; preserve e confira manualmente.');
 ctx.modal=modal;ctx.prev={id:n.s.pendingActivityId??null,action:n.s.pendingActivityAction??null};ctx.key=key;
 n.s.pendingActivityId=Number(key);n.s.pendingActivityAction='postpone';
 n.jq(modal).modal('show');
}
function rescheduleAbortModal(n,ctx,r,d){
 if(!n||!ctx.prev||!ctx.modal)return 'not_opened';
 try{if(window.crm360CenterState!==n.s||verifyDrawer(r)!==d||n.s.processing||String(n.s.pendingActivityId)!==ctx.key||n.s.pendingActivityAction!=='postpone')return 'context_changed_preserved';
 if(rescheduleModal()===ctx.modal){const buttons=all('.modal-footer button[data-dismiss="modal"]',ctx.modal);if(buttons.length!==1||fold(buttons[0].textContent)!=='cancelar'||!sanWritable(buttons[0]))return 'cancel_unverified_preserved';buttons[0].click();}
 else if(rescheduleModal())return 'other_modal_preserved';
 n.s.pendingActivityId=ctx.prev.id;n.s.pendingActivityAction=ctx.prev.action;return 'restored';
 }catch{return 'abort_unverified_preserved';}
}
async function rescheduleServerRefresh(n,r,stage,approved,desired,trace,deadline){
 const t0=Date.now(),end=Math.min(deadline,t0+8000);let xhr=null,seen=0,g=null;const ns='ajaxSend.sphubs06920Reload';
 const onNavigate=()=>{try{if(xhr&&xhr.readyState!==4) xhr.abort();}catch{}};
 const listener=(_e,x,opts)=>{const route=shadowRoute(opts.url);if(route?.name==='load'&&route.pathId===r.id&&String(opts.type||opts.method).toUpperCase()==='GET'){seen++;if(seen===1)xhr=x;}};
 try{
 if(!trace?.timelineSettled)return {result:'timeline_observer_unavailable'};
 while(!trace.timelineSettled()){assertScan();if(Date.now()-t0>5000||Date.now()>=end)return {result:'native_timeline_get_pending'};await wait(100);}
 const d=verifyDrawer(r);n=rescheduleNative(d,r);if(stageOf(d)!==stage||currentSlot(d)!==desired||traceSnapshot(r).cardDue!==desired)return {result:'context_changed'};
 if(!rescheduleFormClean(n,d))return {result:'form_not_clean_preserved'};
 if(!rescheduleHistoryViewDefault(d,n.s))return {result:'custom_history_view_preserved'};
 if(hasOtherModal()||rescheduleModal()||rescheduleUnsavedPresent()||busyInside(d))return {result:'busy'};
 const content=one('#crm360-opp-center-content');if(!content||n.jq.ajaxSettings?.global===false)return {result:'shell_or_observer_unverified'};const old=one('.crm360-opportunity-center',content);if(!old)return {result:'shell_unverified'};
 assertScan();proofDeadline(end);g=rescheduleInteractionGuard();window.addEventListener('popstate',onNavigate,true);n.jq(document).on(ns,listener);
 // Final synchronous guard: no await between this check and the native read.
 if(!rescheduleFormClean(n,d)||verifyDrawer(r)!==d)return {result:'form_not_clean_preserved'};
 trace.mark('reschedule_refresh');const started=Date.now();n.api.reloadCenterShell();
 if(seen!==1||!xhr)return {result:'load_observer_unverified'};
 let stable=null,since=0;
 while(Date.now()<end){
  if(stopScan)return {result:'refresh_stopped'};
  if(seen!==1)return {result:'multiple_loads'};
  if(xhr.readyState===4&&xhr.status!==200)return {result:'load_http_failure'};
  const current=one('.crm360-opportunity-center',content);
  const ready=current&&current!==old&&xhr.readyState===4&&readyCard(r);
  if(ready){if(stable!==current){stable=current;since=Date.now();}if(Date.now()-since>=400){
   const d2=verifyDrawer(r),n2=rescheduleNative(d2,r),out={reloadMs:Date.now()-started,userInteractionBlocked:g.interrupted};
   if(!rescheduleFormClean(n2,d2))return {...out,result:'dirty_after_reload'};
   if(stageOf(d2)!==stage||currentSlot(d2)!==desired||traceSnapshot(r).cardDue!==desired||!rescheduleHeaderMatches(d2,approved.key))return {...out,result:'next_due_mismatch'};
   return {...out,result:rescheduleVisibleHistory(d2,r,approved,desired)};
  }}else{stable=null;since=0;}
  await wait(100);
 }
 return {result:'load_timeout'};
 }catch{return {result:'reload_unverified'};}
 finally{try{if(xhr&&xhr.readyState!==4&&typeof xhr.abort==='function')xhr.abort();}catch{}try{n.jq(document).off(ns,listener);}catch{}window.removeEventListener('popstate',onNavigate,true);g?.stop();}
}
async function rescheduleRun(r,p,approved,date,time,expectedStage=stageOf(verifyDrawer(r)),opts={}){const many=opts.many===true,memo=typeof opts.note==="string"?opts.note.trim().slice(0,500):"";
 if(scanning||busy||activePipeline()!==p||!navigator.locks?.request)throw Error('Aguarde a operação atual ou verifique a trava entre abas.');assertCardFree(p,r.id);const desired=date+' '+time;if(!followValid(date,time)||approved.due===desired)throw Error('Escolha outro prazo futuro válido.');if(!confirm('Reagendar somente a atividade #'+approved.key+' do card #'+r.id+'?\nAnterior: '+approved.due+'\nNovo: '+desired+'\nNão cria outro atendimento.'))return;
 return await executionLock(async lock=>{if(!lock)throw Error('Outra aba está executando.');if(scanning||busy||activePipeline()!==p)throw Error('Estado mudou.');assertCardFree(p,r.id);checkAlert();let d=verifyDrawer(r),target=rescheduleTarget(d,r,many);if(stageOf(d)!==expectedStage||!taskSame(approved,target.task)||rescheduleModal())throw Error('Atividade ou modal mudou.');const stage=stageOf(d),form=one('#crm360-occ-edit-form',d),sig=quickFormSignature(form),interactionForm=one('#crm360-occ-interaction-form',d),interactionSig=quickFormSignature(interactionForm);if(!sig)throw Error('Formulário não identificado.');if(pid!==p||!rows.some(v=>v.id===r.id))scan();if(pid!==p||!rows.some(v=>v.id===r.id))throw Error('Card não carregado.');
 const prior=lastScan,started=Date.now(),deadline=started+40000;let item=null,step=null,trace=null,clicked=false,n=null,modalGuard=null,modalCtx={};scanning=true;followRunning=true;followGlobalStop.hidden=false;stopScan=false;pauseScan=false;pausedAt=0;pausedTotal=0;scanStarted=started;popupAllowed=autoPopup.checked;popupLimit=+popupCap.value;popupClosed=0;lastScan={requested:1,read:0,manualPauses:0,manualResumes:0};scanContext='Reagendamento · #'+r.id;rescheduleActive=true;
 try{if(!body.hidden)toggle.click();quickSync();await scanGate(deadline);d=verifyDrawer(r);target=rescheduleTarget(d,r,many);if(!taskSame(approved,target.task)||stageOf(d)!==stage||one('#crm360-occ-edit-form',d)!==form||quickFormSignature(form)!==sig||rescheduleModal())throw Error('Estado mudou antes de abrir o modal.');n=rescheduleNative(d,r);if(!rescheduleFormClean(n,d))throw Error('Formulário nativo não está comprovadamente limpo. Preserve as alterações.');if(!rescheduleHeaderMatches(d,approved.key))throw Error('Próxima ação não corresponde à atividade alvo.');assertScan();const opened=performance.now();modalGuard=rescheduleInteractionGuard();rescheduleOpenModalDirect(n,approved.key,modalCtx);
 const modal=await until(()=>{const m=rescheduleModal();return m===modalCtx.modal&&(m.classList.contains('in')||m.classList.contains('show'))?m:null;},'modal Reagendar',250,deadline);const dt=one('#crm360-postpone-date',modal),tm=one('#crm360-postpone-time',modal),note=one('#crm360-postpone-note',modal),save=one('#crm360-postpone-confirm',modal);if(![dt,tm,note,save].every(sanWritable)||norm(note.value))throw Error('Modal não identificado ou observação já preenchida.');const modalMs=Math.round(performance.now()-opened);setField(dt,date);setField(tm,time);if(memo)setField(note,memo);await scanGate(deadline);
 // Do not use pendingTasks here: the intended native modal is open. Validate exact original line directly.
 const same=activityRows(verifyDrawer(r),r).filter(v=>v.key===approved.key&&v.open&&v.mine&&v.due===approved.due&&v.text===approved.text);if(modalGuard.interrupted||!rescheduleFormClean(rescheduleNative(d,r),d)||String(n.s.pendingActivityId)!==approved.key||n.s.pendingActivityAction!=='postpone'||!rescheduleHeaderMatches(d,approved.key)||same.length!==1||verifyDrawer(r)!==d||ownerOf(d)!=='mine'||!isOpenOpportunity(d)||stageOf(d)!==stage||!noDraft(d)||quickFormSignature(form)!==sig||rescheduleModal()!==modal||one('#crm360-postpone-date',modal)!==dt||one('#crm360-postpone-time',modal)!==tm||one('#crm360-postpone-note',modal)!==note||one('#crm360-postpone-confirm',modal)!==save||dt.value!==date||tm.value!==time||norm(note.value)!==norm(memo)||!rescheduleHit(save)||!followValid(date,time))throw Error('Alvo, formulário ou prazo mudou; nada enviado pelo gerenciador.');
 step={kind:'reschedule',activityId:approved.key,due:approved.due,desiredDue:desired,modalMs};replaceSanLog({pipeline:p,mode:'quick_reschedule',startedAt:new Date(started).toISOString(),items:[{id:r.id,name:r.name,status:'pending',total:1,completed:0,steps:[step]}]});item=sanLog.items[0];sanInvalidateAgenda(r);try{trace=startNativeTrace(r,{oldKey:approved.key,newKey:approved.key,date,time,stage});trace.mark('reschedule_click');}catch{}item.status='writing';sanPersist();assertScan();mutationContext(d,r,stage,{modal,pipeline:p});assertIntent(r);requireTask(d,r,approved.key);
 if(modalGuard.interrupted||!rescheduleFormClean(rescheduleNative(d,r),d)||String(n.s.pendingActivityId)!==approved.key||n.s.pendingActivityAction!=='postpone'||!rescheduleHit(save)||rescheduleModal()!==modal)throw Error('Estado mudou antes do envio. Nenhum POST autorizado.');const sentAt=performance.now();clicked=true;save.click();await until(()=>!rescheduleModal()&&!hasOtherModal(),'fechar modal de reagendamento',300,Math.min(deadline,Date.now()+12000));step.clickToModalClosedMs=Math.round(performance.now()-sentAt);modalGuard.stop();modalGuard=null;
 // First seek exact updated activity + correlated response + native events in the original drawer.
 await scanGate(deadline);let liveOK=await rescheduleObserveLive(r,d,stage,approved,desired,trace,step,deadline);
 // 0.9.1.1: com várias atividades, o cabeçalho continua mostrando a mais cedo e o histórico da tela só mostra a reagendada depois de
 // recarregar. Prova alternativa, uma leitura só: resposta do POST com a mesma atividade + GET da Central com essa atividade
 // pendente, sua, no novo prazo, e a próxima ação sendo outra pendente anterior. Sem isso, continua pendência como antes.
 if(!liveOK&&many){
  step.manyAccepted=rescheduleServerEvidence(trace?.finish(),desired,{many:true});
  if(step.manyAccepted){
   let b=null;try{b=await rbLoadJSON(r,p,true);}catch(e){step.manyServerItem='read_failed';fault('agenda','reagendar','prova_varias','operacional',e,{recoverable:true,state:'nao_confirmado'});}
   if(b){step.manyServerItem=activityItemProof(b,{opp:r.id,key:approved.key,due:desired,owner:ME_ID});step.manyHeader=otherHeaderProof(b,approved.key,desired);
    if(step.manyServerItem==='match'&&step.manyHeader){liveOK=true;step.liveProofSource='server_timeline_item';step.liveProof='server_item';}}
  }
 }
 // Read-only diagnostic: native forms may be changed by the CRM itself after a successful POST.
 step.formDiagnostic={editFormSame:one('#crm360-occ-edit-form',d)===form,editSignatureUnchanged:quickFormSignature(form)===sig,interactionFormSame:one('#crm360-occ-interaction-form',d)===interactionForm,interactionSignatureUnchanged:interactionSig===null?null:quickFormSignature(interactionForm)===interactionSig,editTracked:quickEditedForms.has(form),draftEmpty:noDraft(d),unsavedModalVisible:rescheduleUnsavedPresent()};
 if(!liveOK){step.closeDiagnostic='Fechamento automático suspenso nesta versão de teste.';throw Error('Prova do histórico insuficiente. Central preservada; confira manualmente em Pendências.');}
 // Persist the confirmed write before any optional UI refresh. No retry on refresh failure.
 rescheduleHistoryChecks.set(p+':'+r.id,{activity:{key:approved.key,title:approved.title,link:approved.link},desired,stage});
 step.historyStatusAtConfirmation='pending';step.writeConfirmed=true;step.confirmationMode=step.liveProofSource;step.serverAccepted=rescheduleServerEvidence(trace?.finish(),desired);item.status='uncertain';sanPersist();lastScan.read=1;trace?.mark('reschedule_verified');rbLedgerPut(p,r.id,date);
 evRecord({pipe:p,opp:r.id,type:'compromisso_reagendado',status:'confirmado_crm',source:'reagendar',activityId:/^\d+$/.test(String(approved.key))?approved.key:null,dueAt:String(desired).replace(' ','T'),occurredAt:new Date().toISOString(),key:String(approved.key).replace(/\D/g,'').slice(0,12)+'.'+String(desired).replace(/\D/g,'')});
 step.dirtyAfterPost=n.api.hasUnsavedChanges();step.scheduleEditModeAfterPost=n.s.scheduleEditMode;
 if(step.dirtyAfterPost!==false||step.scheduleEditModeAfterPost!==false||!rescheduleFormClean(n,verifyDrawer(r))){step.historyRefresh={result:'form_not_clean_preserved'};}
 else if(step.liveProof==='match'){step.historyRefresh={result:'match',source:'live_history'};}
 else if(step.liveProof==='server_item'){step.historyRefresh={result:'match',source:'server_timeline_item'};}
 else{step.historyRefresh=await rescheduleServerRefresh(n,r,stage,approved,desired,trace,deadline);}
 if(step.historyRefresh.result==='match'){step.historyStatusAtConfirmation=step.historyRefresh.source==='live_history'?'matched':step.historyRefresh.source==='server_timeline_item'?'matched_server_item':'matched_server_reload';item.status='done';item.completed=1;rescheduleHistoryChecks.delete(p+':'+r.id);}
 step.closeDiagnostic='Fechamento manual; nunca descarte automaticamente.';sanPersist();
 const verified=item.status==='done';
 rescheduleFeedback={p,id:r.id,text:verified?'Reagendado e conferido: '+desired+'. Mesmo ID preservado. Histórico atualizado.':'Histórico não conferido. Preserve o card e confira em Pendências. Não repita.'};
 return {confirmed:verified,historyVerified:verified};
 }catch(e){if(!clicked&&modalCtx.prev){const result=rescheduleAbortModal(n,modalCtx,r,d);if(step)step.modalAbort=result;}if(step&&clicked){try{step.serverAccepted=rescheduleServerEvidence(trace?.finish(),desired);}catch{}if(!step.writeConfirmed)step.confirmationMode='manual_pending';}if(item){if(item.status!=='done')item.status=clicked?'uncertain':'skipped';item.error=e.message;try{sanPersist();}catch(e){fault('saneamento','registro','gravar_pendencia','critica',e,{recoverable:true});}}else recordQuickAttempt(p,r.id,'reschedule',e.message);rescheduleFeedback={p,id:r.id,text:(clicked?(step?.writeConfirmed?'Histórico ainda pendente: ':step?.serverAccepted?'Servidor respondeu com sucesso · conferência pendente: ':'Resultado incerto: '):'Não iniciado: ')+e.message+' Não repita sem conferir.'};say(rescheduleFeedback.text);return {confirmed:false,historyVerified:false};
 }finally{try{modalGuard?.stop();}catch{}try{trace?.mark('end');trace?.stop();if(step&&trace){step.nativeTrace=trace.finish();step.serverAccepted=rescheduleServerEvidence(step.nativeTrace,desired);}}catch{}if(item){sanLog.finishedAt=new Date().toISOString();sanLog.lastRun={elapsedSeconds:Math.round((Date.now()-started)/1000),elapsedMs:Date.now()-started,popupTemporaryCloses:popupClosed,verificationReopens:lastScan.verificationReopens||0,gateCalls:lastScan.gateCalls||0,gateWaitMs:lastScan.gateWaitMs||0,openCalls:lastScan.openCalls||0,openMs:lastScan.openMs||0,closeCalls:lastScan.closeCalls||0,closeMs:lastScan.closeMs||0};try{sanPersist();}catch(e){fault('saneamento','registro','gravar_pendencia','critica',e,{recoverable:true});}}lastScan=prior;scanning=false;followRunning=false;rescheduleActive=false;followGlobalStop.hidden=true;stopScan=false;pauseScan=false;pausedAt=0;popupAllowed=false;scanContext='';try{sanRender();scan();}catch{}if(rescheduleFeedback)say(rescheduleFeedback.text+(rescheduleHistoryPending(p,r.id)?' '+RESCHEDULE_HISTORY_PENDING:''));quickSync();}
 });
}

// 0.9.7.0: Reagendar em lote com um botão. Escolha a data, confirme uma vez e ele roda todos em sequência.
// Por baixo, cada card continua sendo conferido: leitura no servidor -> data escolhida (ou o próximo dia útil) -> envio direto (sem abrir o card, 0.9.8.0) -> releitura no servidor.
// Se o CRM demora, espera e relê o card antes de decidir. HTTP 401/403/419: pausa, pede para recarregar e retoma de onde parou.
// Só reenvia um card depois de ler no servidor que o prazo antigo continua lá, e só se o CRM recusou o envio ou a página foi recarregada.
var rbUI=null,plUI=null;
let rbRunning=false,rbStopRequested=false,rbPauseRequested=false,rbNote='';
const rbPauseButton=el('button','Pausar lote',head);rbPauseButton.type='button';rbPauseButton.hidden=true;
rbPauseButton.onclick=()=>{
 if(!rbRunning||rbStopRequested)return;
 rbPauseRequested=!rbPauseRequested;
 rbPauseButton.textContent=rbPauseRequested?'Retomar lote':'Pausar lote';
 say(rbPauseRequested?'Pausa após concluir a conferência deste card.':'Lote retomado.');
};
// Parada do lote: termina o card atual com segurança e não inicia o próximo (não interrompe a prova).
followGlobalStop.addEventListener('click',()=>{if(rbRunning&&!rbStopRequested){rbStopRequested=true;followGlobalStop.textContent='Parando após este card…';}});
function rbAddDays(day,n){return followDate(n,new Date(day+'T12:00:00'));}
function rbWeekend(day){const w=new Date(day+'T12:00:00').getDay();return w===0||w===6;}
// Feriados nacionais de data fixa: o lote pula junto com sábado e domingo. Desde a 0.10.9.0, a cadência e os prazos sugeridos dentro do card também.
const RB_HOLIDAYS=['01-01','04-21','05-01','09-07','10-12','11-02','11-15','11-20','12-25'];
function rbOff(day){return rbWeekend(day)||RB_HOLIDAYS.includes(day.slice(5));}
function rbOptions(){return {date:rbUI.date.value,keepTime:rbUI.timeMode.value==='keep',time:rbUI.time.value,skipWeekend:rbUI.weekend.checked};}
// Ajustes lembrados neste navegador (menos a data). Nada de cliente.
const RB_PREFS_KEY='sphubs-rb-ajustes-v097';
function rbSavePrefs(){try{localStorage.setItem(RB_PREFS_KEY,JSON.stringify({timeMode:rbUI.timeMode.value,time:rbUI.time.value,weekend:rbUI.weekend.checked}));}catch{}}
function rbApply(o){
 const u=rbUI,set=(e,v)=>{if(typeof v==='string'&&[...e.options].some(x=>x.value===v))e.value=v;};
 set(u.timeMode,o.timeMode);if(/^([01]\d|2[0-3]):[0-5]\d$/.test(o.time||''))u.time.value=o.time;
 if(typeof o.weekend==='boolean')u.weekend.checked=o.weekend;
}
// 0.6.9.7.0: memória local do que cada lote gravou (card -> dia), por funil. Só datas e números de card; some quando o dia passa.
const RB_LEDGER_KEY='sphubs-rb-ocupacao-v0697';
function rbLedger(){const v=read(localStorage,RB_LEDGER_KEY),today=followDate(0),out={};for(const [p,m] of Object.entries(v||{})){if(!['1','2'].includes(p)||!m||typeof m!=='object')continue;for(const [k,e] of Object.entries(m)){if(id(k)&&e&&validDay(e.day)&&/^\d{4}-\d{2}-\d{2}$/.test(e.day||'')&&e.day>=today)(out[p]||(out[p]={}))[k]={day:e.day};}}return out;}
function rbLedgerPut(p,k,day){const v=rbLedger();(v[p]||(v[p]={}))[k]={day};persistChecked(localStorage,RB_LEDGER_KEY,v);}
// Dá a data escolhida a cada item lido, pulando fim de semana e feriado se pedido. Não há limite de cards por dia (0.10.7.0). Nenhuma leitura no CRM.
function rbAssign(plan){
 if(!plan)return;const o=rbOptions(),max=followDate(FOLLOW_MAX_DAYS);
 for(const x of plan.items.filter(x=>x.read)){
  x.ok=false;x.reason='';x.date='';x.time='';x.desired='';if(x.include===false)continue;
  const time=o.keepTime?x.oldDue.slice(11):o.time;
  if(!validDay(o.date)||!/^\d{4}-\d{2}-\d{2}$/.test(o.date)){x.reason='Escolha a nova data.';continue;}
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)){x.reason='Escolha o horário.';continue;}
  let day=o.date;while(o.skipWeekend&&day<=max&&rbOff(day))day=rbAddDays(day,1);
  x.date=day;x.time=time;x.desired=day+' '+time;
  if(day>max){x.reason='Data fora do intervalo permitido. Escolha uma data mais próxima.';continue;}
  if(!followValid(day,time)){x.reason='Prazo no passado (o horário já passou hoje).';continue;}
  if(x.desired===x.oldDue){x.reason='Já está nesse prazo.';continue;}
  x.ok=true;
 }
}
// 0.8.10.0: Meus sem compromisso → agenda. Reconhece os seus cards sem compromisso como o Meus vencidos
// (leitura, consulta, data-owner-id ou tag Caio). Os reconhecidos só pela tag ou pela consulta passam antes pela
// Leitura (abre o card, não grava) para a fila de compromissos ter responsável e etapa confirmados no card.
// Depois disso nada muda: observação, prévia, conferência no card aberto e aprovação única antes de gravar.
function noneItems(p){const live=liveMarkMap();return rows.filter(r=>r.state==='none'&&live.has(r.id)).map(r=>({r,o:dueOwner(p,r.id,live.get(r.id)),blocked:!!cardBlocked(p,r.id)}));}
async function myNoAppointment(){
 ensureBoardIdle();scan();if(!DEFAULTS[pid])throw Error('Abra o Kanban Comercial ou Renovações.');
 if(priorPending())throw Error('Existe execução anterior pendente. Resolva-a antes de montar outro lote.');
 const p=pid;let items=noneItems(p);
 const toRead=items.filter(x=>!x.blocked&&x.o.owner==='mine'&&!planEligible(x.r)).map(x=>x.r.id);
 if(toRead.length){
  if(!navigator.locks?.request)throw Error('Bloqueio entre abas indisponível.');
  showTab('scan');
  await executionLock(async lock=>{if(!lock)throw Error('Outra aba está executando uma operação.');ensureBoardIdle();if(activePipeline()!==p)throw Error('Funil mudou.');await batchRead(new Set(toRead));});
  if(activePipeline()!==p)throw Error('Funil mudou durante a leitura.');
  scan();items=noneItems(p);
 }
 const ready=items.filter(x=>!x.blocked&&planEligible(x.r)).map(x=>x.r.id);
 const unread=items.filter(x=>!x.blocked&&x.o.owner==='mine'&&!planEligible(x.r)).length;
 const unknown=items.filter(x=>!x.blocked&&!x.o.owner).length,blocked=items.filter(x=>x.blocked).length;
 const tail=(unread?' · '+unread+' seus ainda sem leitura (leitura parada ou cancelada)':'')+(blocked?' · '+blocked+' com pendência de execução':'')+(unknown?' · '+unknown+' sem compromisso com responsável não identificado (Leitura → Vencidos e sem compromisso inclui esses)':'');
 if(!ready.length){showTab('agenda');say('Nenhum card seu sem compromisso pronto para a agenda'+(items.length?'':' entre os cards carregados')+tail+'.');return;}
 const other=[...selection].filter(k=>!ready.includes(k));
 if(other.length)throw Error('A fila de compromissos já tem '+other.length+' card(s) de outra seleção. Use Limpar seleção antes.');
 const max=EXEC_LIMITS[EXEC_LIMITS.length-1],take=ready.slice(0,max);
 execLimit.value=String(EXEC_LIMITS.find(n=>n>=take.length));
 selection.clear();for(const k of take)selection.add(k);invalidatePlan();render();showTab('agenda');
 say(take.length+' seus sem compromisso na fila de compromissos'+(ready.length>take.length?' · '+(ready.length-take.length)+' ficam para o próximo bloco':'')+tail+'. Preencha a observação e gere a prévia; nada foi gravado.');
}
// Meus vencidos: leitura passiva do Kanban (sinal vencido + prazo do card). O responsável vem da leitura
// automática, da consulta direta, do JSON do Google, do atributo data-owner-id (se o CRM o expuser) ou da tag Caio no card.
// O lote sempre reconfere o responsável no servidor antes de qualquer gravação.
let overdueQueue=null;
function dueOwner(p,k,card){
 const seen=observations.get(p+':'+k)?.owner;if(seen&&seen!=='unknown')return {owner:seen,src:'leitura'};
 const server=dueServerOwner(p,k);if(server)return {owner:server,src:'crm'};
 const hint=hintOwner(p,k);if(hint&&hint!=='unknown')return {owner:hint,src:'consulta'};
 const raw=norm(card?.getAttribute?.('data-owner-id'));
 if(/^\d{1,9}$/.test(raw))return {owner:raw===ME_ID?'mine':raw==='0'?'unassigned':'other',src:'kanban'};
 // A tag da pessoa (ME_TAG) acompanha o responsável no fluxo do gerenciador. Serve só para pré-selecionar.
 if(ME_TAG&&card&&all('.crm360-card-tag',card).some(t=>t.getAttribute('data-tag-id')===ME_TAG||fold(t.getAttribute('title')||t.textContent)===fold(ME_SHORT)))return {owner:'mine',src:'tag'};
 return {owner:'',src:''};
}
// 0.9.5.1: card com cadência ativa no Gerenciador. Reagendar pelo lote tiraria o card do ritmo da cadência.
function dueInCadence(p,k){try{return cadGet(p,k)?.st==='ativa';}catch{return false;}}
function dueItems(p){
 const live=liveMarkMap(),now=driveTime(),out=[];
 for(const r of rows){
  if(r.state!=='overdue'||!live.has(r.id))continue;
  const c=live.get(r.id),o=dueOwner(p,r.id,c),raw=norm(c.dataset.nextDueAt);
  const at=driveDate(raw)||ownerHints.get(p+':'+r.id)?.next||'';
  out.push({id:r.id,name:r.name,stage:r.stage,owner:o.owner,src:o.src,at,day:/^\d{4}-\d\d-\d\d/.test(raw)?raw.slice(0,10):'',
   late:at?Math.max(0,Math.floor(now-at)):null,blocked:!!cardBlocked(p,r.id),cad:dueInCadence(p,r.id)});
 }
 return out.sort((a,b)=>(a.at||Infinity)-(b.at||Infinity)||+a.id- +b.id);
}
const dueSelectable=x=>x.owner==='mine'&&!x.blocked;
// Marcação automática (Meus vencidos e Marcar todos): só os seus fora da cadência. Os em cadência você ainda pode marcar à mão.
const dueAuto=x=>dueSelectable(x)&&!x.cad;
function dueVisible(q){
 const u=rbUI,min=+u.dueMin.value||0,who=u.dueWho.value;
 return q.items.filter(x=>(min?x.late!=null&&x.late>=min:true)&&
  (who==='all'||who==='mine'&&x.owner==='mine'||who==='free'&&x.owner==='mine'&&!x.cad||who==='unknown'&&!x.owner));
}
// Lê os vencidos do Kanban carregado (sem consultar o CRM) e já deixa marcados os seus fora da cadência. O que você desmarcou continua desmarcado.
function dueLoad(){
 const p=pid,items=dueItems(p),old=overdueQueue&&overdueQueue.p===p&&overdueQueue.today===followDate(0)?overdueQueue:null;
 const picked=new Set(items.filter(x=>dueSelectable(x)&&(old?.items.some(y=>y.id===x.id&&y.owner==='mine')?old.picked.has(x.id):dueAuto(x))).map(x=>x.id));
 overdueQueue={p,today:followDate(0),items,picked};
}
function myOverdue(){
 ensureBoardIdle();if(!DEFAULTS[activePipeline()])throw Error('Abra o Kanban de um funil para ler os vencidos.');scan();sanGuard();
 rbUI.source='due';dueAskError='';dueLoad();showTab('resched');applyDueFocus();
}
function dueRender(){
 const u=rbUI,q=overdueQueue;if(!u)return;u.dueList.replaceChildren();
 if(!q||q.p!==activePipeline()){u.dueInfo.textContent='Os vencidos do Kanban carregado aparecem aqui. Os de outros responsáveis não entram.';u.dueTools.hidden=true;return;}
 for(const k of [...q.picked])if(!q.items.some(x=>x.id===k&&dueSelectable(x)))q.picked.delete(k);
 const mine=q.items.filter(x=>x.owner==='mine'),unknown=q.items.filter(x=>!x.owner),others=q.items.length-mine.length-unknown.length;
 const inCad=mine.filter(x=>x.cad).length,blocked=mine.filter(x=>x.blocked).length;
 u.dueInfo.textContent=mine.length+' vencidos seus: '+(mine.length-inCad)+' fora da cadência e '+inCad+' em cadência (não marcados)'+(blocked?' · '+blocked+' com pendência':'')+'. '+others+' de outros · '+unknown.length+' sem responsável identificado.'+(dueAsking?' Conferindo no CRM quais são seus…':dueAskError?' '+dueAskError:'');
 u.dueTools.hidden=false;u.lookupDue.hidden=dueAsking||!unknown.length;u.lookupDue.textContent='Identificar o responsável de '+unknown.length+' vencidos (só leitura)';
 const shown=dueVisible(q),label={mine:'Seu',other:'Outro responsável',unassigned:'Sem responsável','':'Responsável não identificado'};
 for(const x of shown){
  const card=el('div',undefined,u.dueList,'sanItem'),l=el('label',undefined,card),cb=el('input',undefined,l);cb.type='checkbox';
  cb.checked=q.picked.has(x.id);cb.disabled=!dueSelectable(x);cb.setAttribute('aria-label','Selecionar vencido '+x.id);
  cb.onchange=()=>{if(cb.checked)q.picked.add(x.id);else q.picked.delete(x.id);rbRefresh();};
  l.append(document.createTextNode(' '+x.name+' #'+x.id));
  el('p',(x.late!=null?'Vencido há '+x.late+(x.late===1?' dia':' dias'):'Vencido')+(x.day?' ('+dm(x.day)+')':'')+' · '+(x.blocked?'pendência de execução':label[x.owner]||label[''])+(x.src==='kanban'?' (pelo card)':x.src==='tag'?' (pela tag '+ME_SHORT+')':x.src==='crm'?' (conferido no CRM)':'')+(x.cad?' · em cadência: reagendar aqui tira o card do ritmo':''),card,x.blocked||x.cad||x.owner&&x.owner!=='mine'?'warn':'muted');
 }
 if(!shown.length)el('p','Nenhum vencido neste filtro.',u.dueList,'muted');
}
function duePick(on){
 const q=overdueQueue;if(!q)throw Error('Clique em Meus vencidos.');
 for(const x of dueVisible(q))if(on?dueAuto(x):dueSelectable(x)){if(on)q.picked.add(x.id);else q.picked.delete(x.id);}
 dueRender();rbRefresh();
}
// Destaque visual no Kanban: só estilo local, sem cliques nem requisições.
function applyDueFocus(getLive=liveMarkMap){
 const on=!!rbUI?.dueFocus?.checked,q=overdueQueue,p=activePipeline();
 if(!one('#sphubs-due-focus-style')){const st=document.createElement('style');st.id='sphubs-due-focus-style';st.textContent='[data-sphubs-due-focus="dim"]{opacity:.28;transition:opacity .15s}[data-sphubs-due-focus="dim"]:hover{opacity:.7}[data-sphubs-due-focus="mine"]{outline:2px solid #c0392b;outline-offset:-2px}[data-sphubs-due-focus="picked"]{outline:3px solid #326c9d;outline-offset:-2px}';document.head.append(st);}
 const mine=new Set(),picked=new Set();
 if(on&&q&&q.p===p)for(const x of q.items)if(x.owner==='mine'&&!x.cad)(q.picked.has(x.id)?picked:mine).add(x.id);
 const live=on?getLive():new Map(),seen=new Set();
 for(const [k,c] of live){const v=picked.has(k)?'picked':mine.has(k)?'mine':boardSelection.has(k)?'':'dim';seen.add(c);if(v){if(c.getAttribute('data-sphubs-due-focus')!==v)c.setAttribute('data-sphubs-due-focus',v);}else if(c.hasAttribute('data-sphubs-due-focus'))c.removeAttribute('data-sphubs-due-focus');}
 for(const c of all('[data-sphubs-due-focus]'))if(!seen.has(c))c.removeAttribute('data-sphubs-due-focus');
}
// Conferência antes de corrigir a tag: até duas consultas GET. Nunca envia gravação.
async function quickServerCheck(r,p,d,before){
 const why=e=>{const m=fold(e?.message),c=m.match(/codigo (\d{3})/);return /demorou/.test(m)?'tempo esgotado':/rede/.test(m)?'falha de rede':c?'HTTP '+c[1]:'resposta inválida';};
 for(let attempt=1;;attempt++){
  try{return await rbLoadJSON(r,p,true);}catch(e){
   if(!e.transient)throw e;
   if(attempt>=2||traffic.paused('proof'))throw Error('Conferência da tag sem resposta do servidor após '+attempt+(attempt>1?' tentativas':' tentativa')+' ('+why(e)+'). Nada foi enviado ao CRM. Aguarde alguns segundos e clique de novo em Corrigir minha tag.');
   traffic.stats.proofRetries++;
   await wait(1500);
   checkAlert();checkOperationAccess();traffic.guard('proof');
   if(activePipeline()!==p||verifyDrawer(r)!==d||!sanEqual(sanSnapshot(r),before)||centerWriting(r))
    throw Error('Card mudou durante a conferência. Nada foi enviado. Confira antes de prosseguir.');
  }
 }
}
async function rbLoadJSON(r,p,confirmation=false){
 if(confirmation){
  checkOperationAccess();
  if(currentExecution?.proofFailure)throw currentExecution.proofFailure;
 }
 const read=()=>crmCardJSON(r.id,confirmation?{cache:'no-store'}:{},confirmation?'proof':'due');
 let j;
 try{j=await read();}catch(e){
  // Uma segunda consulta GET somente após falha de transporte. Nunca repete o clique.
  if(!confirmation||!e.transient||traffic.paused('proof')||!scanning||(!quickRunning&&!followRunning))throw e;
  await wait(1100);assertScan();
  if(activePipeline()!==p||hasOtherModal()||rescheduleUnsavedPresent()||!drawer()||centerWriting(r))throw e;
  verifyDrawer(r);traffic.stats.proofRetries++;
  try{j=await read();}catch(second){
   if(currentExecution)currentExecution.proofFailure=second;
   throw second;
  }
  assertScan();verifyDrawer(r);
 }
 const b=j.data?.bootstrap,o=b?.opportunity;
 if(!o||id(o.id??o.opportunity_id)!==r.id||[o.id,o.opportunity_id,j.data.opportunity_id].some(v=>v!=null&&String(v)!==r.id)||id(o.pipeline_id)!==p||id(b.current_staff_id)!==ME_ID)throw Error('Confirme o usuário, o card e o funil no CRM.');
 return b;
}
// 0.10.2.0: o Kanban não diz quem é o responsável, só a tag. Esta consulta em bloco (a mesma que o CRM faz para atualizar o quadro, não grava)
// devolve os cards que você pode ver com o responsável de cada um. Card de outra pessoa não vem na resposta.
const DUE_OWNER_MS=600000,dueServer=new Map();
let dueAsking=false,dueAskError='';
const dueServerOwner=(p,k)=>{const s=dueServer.get(p+':'+k);return s&&Date.now()-s.at<DUE_OWNER_MS?s.owner:'';};
function dueToAsk(p){
 const live=liveMarkMap();
 return rows.filter(r=>r.state==='overdue'&&live.has(r.id)&&!dueServerOwner(p,r.id)&&!['leitura','kanban'].includes(dueOwner(p,r.id,live.get(r.id)).src)).map(r=>r.id);
}
async function dueAsk(p){
 if(dueAsking||rbRunning||scanning||busy||pid!==p||activePipeline()!==p||rbSessionLost())return;
 const ids=dueToAsk(p);if(!ids.length)return;
 dueAsking=true;dueAskError='';dueRender();rbRefresh();
 try{
  for(let n=0;n<ids.length;n+=100){
   const part=ids.slice(n,n+100),cards=await crmBlock(p,part,'due');
   const at=Date.now();for(const [k,owner] of dueOwnersFrom(part,[...cards].map(([id,card])=>({id,card})),ME_ID))dueServer.set(p+':'+k,{owner,at});
  }
  // Sobrou card sem resposta: não insiste sozinho; o botão tenta de novo.
  if(activePipeline()===p&&pid===p&&dueToAsk(p).length)dueAskError='O CRM não informou o responsável de alguns cards.';
 }catch(e){dueAskError=e.message;}
 finally{dueAsking=false;}
 if(!rbRunning&&!scanning&&pid===p&&activePipeline()===p){try{dueLoad();applyDueFocus();}catch{}}
 dueRender();rbRefresh();
}
async function lookupOverdue(){ensureBoardIdle();scan();sanGuard();dueAskError='';dueLoad();await dueAsk(pid);}
// 0.10.3.0: o lote lê os próximos cards em bloco. O histórico continua sendo lido card a card, porque só ele conta as pendências.
const RB_GROUP=15,RB_BLOCK_MS=120000,rbBlock=new Map(),rbSent=new Map();
let rbUserOk=false; // o primeiro card de cada execução passa pela leitura completa, que confirma o usuário da sessão
async function rbWarm(p){
 const k=rbJob.queue[0],old=rbBlock.get(k);
 if(!rbUserOk||old&&Date.now()-old.at<RB_BLOCK_MS)return;
 const ids=rbJob.queue.slice(0,RB_GROUP);let got=new Map();
 try{got=await crmBlock(p,ids,'due');}catch(e){fault('agenda','lote','ler_bloco','operacional',e,{recoverable:true});}
 rbBlock.clear();const at=Date.now();for(const v of ids)rbBlock.set(v,{card:got.get(v)||null,at}); // sem resposta: leitura completa
}
async function rbTimelineDue(k){
 const j=await readFinancialJSON('/admin/crm_kanban360/opportunity_center/timeline/'+k+'?page=1&limit=20&type=all_records&sort=newest',{},'due');
 return {j,t:j.data||j};
}
function rbTimelineCheck(r,j,t){
 if(!Array.isArray(t.items)||[t.opportunity_id,j.opportunity_id,...t.items.map(i=>i?.opportunity_id)].some(v=>v!=null&&id(v)!==r.id)||
    Number(t.counts?.activity_pending)!==1||Number(t.counts?.activity_overdue)>1)throw Error('Histórico sem confirmação de uma única pendência. Confira pelo card.');
}
function rbDueCheck(r,t,dueAt){
 const current=liveMarkMap().get(r.id);
 if(!current||current.dataset.nextDueAt&&driveDate(current.dataset.nextDueAt)!==driveDate(dueAt))throw Error('Prazo mudou no Kanban.');
 if(r.state==='overdue'&&(driveDate(dueAt)>=driveTime()||Number(t.counts.activity_overdue)!==1))throw Error('Vencimento não confirmado pelo servidor.');
}
async function rbReadServer(r,p){
 const quick=rbUserOk?rbBlock.get(r.id)?.card:null;
 if(quick){
  const {j,t}=await rbTimelineDue(r.id),a=blockPending(quick,t.items,{opp:r.id,p,me:ME_ID});
  if(a&&(r.stage==='?'||r.stage===a.stageId)){
   rbTimelineCheck(r,j,t);rbDueCheck(r,t,a.dueAt);
   return {id:r.id,name:r.name,read:true,ok:false,include:true,key:a.key,oldDue:a.oldDue,stageId:a.stageId,server:true,title:norm(a.title),link:''};
  }
 }
 const b=await rbLoadJSON(r,p),o=b.opportunity,a=b.next_activity;rbUserOk=true;
 if(id(o.owner_id)!==ME_ID||o.won_at||o.lost_at||!['open','aberto'].includes(fold(o.status)))throw Error('Card fora da sua carteira aberta.');
 const key=id(a?.id??a?.activity_id),stageId=id(o.stage_id);
 const parts=norm(a?.due_at).split(/[ T]/),oldDue=structuredSlot(parts[0],parts[1]);
 if(!key||key==='0'||!stageId||!oldDue||parts.length!==2||a.completed_at||
   [a.id,a.activity_id].some(v=>v!=null&&id(v)!==key)||a.opportunity_id!=null&&id(a.opportunity_id)!==r.id||
   [a.owner_id,a.assigned_to,a.staff_id].some(v=>v!=null&&id(v)!==ME_ID)||
   r.stage!=='?'&&r.stage!==stageId)throw Error('Atividade, etapa ou prazo sem confirmação. Confira pelo card.');
 const {j,t}=await rbTimelineDue(r.id);rbTimelineCheck(r,j,t);rbDueCheck(r,t,a.due_at);
 return {id:r.id,name:r.name,read:true,ok:false,include:true,key,oldDue,stageId,server:true,
  title:norm(a.title||a.subject),link:id(a.interaction_id)};
}
// 0.9.8.0: grava sem abrir o card. É o mesmo pedido do botão Reagendar do CRM (atividade, data, hora, observação vazia), então não espera
// a tela do card nem o painel de WhatsApp. O registro é salvo ANTES do envio e nada é reenviado sem reler o servidor.
function rbPost(k,x,step,onSend){
 return crmPost('/admin/crm_kanban360/opportunity_center/postpone_activity/'+k,{activity_id:x.key,next_date:x.date,next_time:x.time,notes:x.note||''},onSend);
}
// Mostra o novo prazo no Kanban com a função do próprio CRM. Só visual: uma falha aqui não muda o resultado.
function rbBoardCard(k,json){
 try{const card=json?.card||json?.data?.card;
  if(card&&typeof window.crm360KanbanUpdateCard==='function')window.crm360KanbanUpdateCard(card,{opportunityId:k});
  else if(typeof window.crm360KanbanRefreshCard==='function')window.crm360KanbanRefreshCard(k);
 }catch{}
}
// Um card do lote, já lido e com data (rbNext). Aceito pelo CRM, fica em rbSent até a conferência do grupo (rbConfirm). Senão termina em done, skipped (nada gravado; notSent = dá para tentar de novo) ou uncertain.
async function rbOne(r,p,x,item){
 const step=item.steps[0],started=Date.now();let sent=false;
 const skip=reason=>{item.status='skipped';item.error=reason;sanPersist();};
 try{
  assertScan();
  if(cardBlocked(p,x.id,{ignoreSan:true}))return skip('Pendência individual deste card; nada enviado.');
  if(!followValid(x.date,x.time))return skip('O novo prazo deixou de ser válido (data no passado); nada enviado.');
  sanInvalidateAgenda(r);
  const res=await rbPost(x.id,x,step,()=>{item.status='writing';sanPersist();sent=true;});
  step.postMs=Date.now()-started;
  if(res.reply==='reload'){step.httpStatus=res.status;throw Error('O CRM recusou a gravação (HTTP '+res.status+').');}
  item.status='uncertain';sanPersist();
  if(res.reply==='ok'){rbSent.set(x.id,res.json);return;}
  const state=await rbSettle(r,p,item,[0,3000,6000,10000]);
  if(state==='done'){rbBoardCard(x.id,res.json);return;}
  if(res.reply==='refused'&&state==='old')return skip('O CRM não aceitou o novo prazo'+(res.json?.message?': '+norm(String(res.json.message)).slice(0,120):'')+'. O prazo antigo continua.');
  throw Error('O CRM não confirmou o novo prazo. Confira o card antes de repetir.');
 }catch(e){
  if(sent)item.status='uncertain';else{item.status='skipped';step.notSent=true;}
  item.error=e.message;sanPersist();
 }finally{
  step.elapsedMs=Date.now()-started;try{sanPersist();}catch(e){fault('saneamento','registro','gravar_pendencia','critica',e,{recoverable:true});}
 }
}
// <pure:rbRules> Regras puras do lote em um botão.
// O que fazer com uma falha de leitura ou de gravação: 'reload' pede recarga; 'wait' espera e tenta de novo; 'card' é só deste card.
function rbFaultKind(message,{transient=false,session=false,denied=false,status=0}={}){
 const m=String(message||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 if(session||denied||[401,403,419].includes(status))return 'reload';
 if(transient||/protecao ativa|demorou para responder|prazo de confirmacao|codigo (429|5\d\d)/.test(m))return 'wait';
 if(/http (401|403|419)|sessao|recarregue a pagina/.test(m))return 'reload';
 if(/falha de leitura|falha de rede|conexao/.test(m))return 'wait';
 return 'card';
}
// Resposta do POST de reagendamento: 'ok', 'refused' (o CRM respondeu que não aceitou), 'reload' (sessão, token ou permissão) ou 'lost' (não dá para saber).
function rbReply(status,j){
 if([401,403,419].includes(status))return 'reload';
 if(status<200||status>299||!j||typeof j!=='object')return 'lost';
 return j.success===true?'ok':j.success===false?'refused':'lost';
}
// Responsáveis a partir da consulta em bloco. Quem não veio não é seu, mas só quando a resposta trouxe algum card; resposta vazia não prova nada.
function dueOwnersFrom(ids,changed,me){
 if(!Array.isArray(changed))throw Error('O CRM não informou os responsáveis.');
 const got=new Map(changed.map(e=>[String(e?.id??e?.card?.id??''),e?.card])),out=new Map();
 for(const k of ids){
  if(!got.has(k)){if(ids.some(v=>got.has(v)))out.set(k,'other');continue;}
  const o=got.get(k)?.owner_id;if(o==null||!/^\d+$/.test(String(o)))continue;
  out.set(k,String(o)===String(me)?'mine':String(o)==='0'?'unassigned':'other');
 }
 return out;
}
// Fila guardada no navegador: só números de card, datas e contagens.
function rbJobValid(j){
 const ids=a=>Array.isArray(a)&&a.length<=5000&&a.every(k=>typeof k==='string'&&/^[1-9]\d*$/.test(k))&&new Set(a).size===a.length;
 return !!j&&typeof j==='object'&&['1','2'].includes(j.p)&&ids(j.queue)&&ids(j.check)&&!!j.opts&&/^\d{4}-\d{2}-\d{2}$/.test(j.opts.date||'')&&
  ['total','done','already','skipped'].every(k=>Number.isInteger(j[k])&&j[k]>=0);
}
// </pure:rbRules>
const RB_JOB_KEY='sphubs-rb-fila-v097',RB_GO_KEY='sphubs-rb-retomar-v097';
let rbJob=null;
function rbJobLoad(){try{const j=JSON.parse(localStorage.getItem(RB_JOB_KEY)||'null');return rbJobValid(j)?j:null;}catch{return null;}}
function rbJobSave(){if(rbJob)persistChecked(localStorage,RB_JOB_KEY,rbJob);}
function rbJobClear(){rbJob=null;try{localStorage.removeItem(RB_JOB_KEY);sessionStorage.removeItem(RB_GO_KEY);}catch{}}
// O que falta enviar: os já aceitos, à espera da conferência do grupo, contam como andados.
function rbTodo(){return rbLeft()-(rbJob?rbJob.check.filter(k=>rbSent.has(k)).length:0);}
function rbLeft(){return rbJob?new Set([...rbJob.queue,...rbJob.check]).size:0;}
const rbSessionLost=()=>!!traffic.snapshot().reload;
function rbPauseError(message,kind='other'){return Object.assign(Error(message),{rbPause:kind});}
function rbReloadText(code=0){const n=code||traffic.snapshot().reload;return 'O CRM recusou a operação'+(n?' (HTTP '+n+')':'')+'. Recarregue a página para continuar de onde parou.';}

// Leitura do prazo atual no servidor quando a gravação ficou sem prova na tela. Só GET.
async function rbSettle(r,p,item,waits=[0,3000,6000,10000]){
 const step=item.steps?.[0]||{},key=String(step.activityId||''),old=String(step.due||''),desired=String(step.desiredDue||'');let state='unknown';
 if(!id(key)||!desired)return state;
 for(const ms of waits){
  if(ms){rbNote='relendo o card no servidor';await wait(ms);}
  if(stopScan||rbSessionLost()||traffic.paused('proof'))break;
  try{
   const j=await crmCardJSON(r.id,{cache:'no-store',timeoutMs:25000},'proof'),b=j.data?.bootstrap,o=b?.opportunity;
   if(!o||id(o.id??o.opportunity_id)!==r.id||id(o.pipeline_id)!==p||id(b.current_staff_id)!==ME_ID)break;
   state=rbServerState(b,{opp:r.id,key,old,desired,owner:ME_ID});
   if(state==='done'||state==='old'&&step.httpStatus)break;
  }catch(e){if(!e.transient)break;}
 }
 rbNote='';
 if(state==='done')rbMarkDone(p,r.id,item,'server_reread');
 return state;
}
function rbMarkDone(p,k,item,mode){
 const step=item.steps[0];
 item.status='done';item.completed=1;delete item.error;delete item.issue;step.writeConfirmed=true;step.confirmationMode=mode;
 rescheduleHistoryChecks.delete(p+':'+k);rbLedgerPut(p,k,String(step.desiredDue).slice(0,10));sanPersist();
}
// Confere em bloco os cards informados e devolve os que já mostram o novo prazo. Só leitura; sem prova, nada muda.
async function rbConfirmBlock(p,ks){
 const done=new Set();if(!ks.length)return done;
 rbNote='conferindo '+ks.length+(ks.length===1?' card':' cards')+' no servidor';syncMini();
 try{
  const got=await crmBlock(p,ks,'proof');
  for(const k of ks){
   const item=sanLog.items.find(i=>i.id===k),step=item?.steps?.[0];
   if(!step||!sanHeld(item)||!blockSaved(got.get(k),{opp:k,key:step.activityId,desired:step.desiredDue,me:ME_ID}))continue;
   rbMarkDone(p,k,item,'server_block');rbJob.check=rbJob.check.filter(v=>v!==k);rbJob.done++;rbJobSave();done.add(k);
  }
 }catch(e){fault('agenda','lote','conferir_bloco','operacional',e,{recoverable:true});if(rbSessionLost())throw rbPauseError(rbReloadText(),'reload');}
 finally{rbNote='';}
 return done;
}
// Fecha o grupo enviado: primeiro em bloco; quem não apareceu com o novo prazo é relido um a um, como antes.
async function rbConfirm(p){
 const ks=[...rbSent.keys()];if(!ks.length)return;
 const done=await rbConfirmBlock(p,ks);let bad=0;
 for(const k of ks){
  const json=rbSent.get(k),item=sanLog.items.find(i=>i.id===k);
  if(!done.has(k)){
   const state=await rbSettle({id:k},p,item,[0,1500,3000,6000]);
   if(state==='done'){rbJob.check=rbJob.check.filter(v=>v!==k);rbJob.done++;rbJobSave();done.add(k);}
   else{item.error='O CRM não confirmou o novo prazo. Confira o card antes de repetir.';sanPersist();bad++;}
  }
  rbSent.delete(k);if(done.has(k))rbBoardCard(k,json);
  if(rbSessionLost())throw rbPauseError(rbReloadText(),'reload');
  if(bad>=2)throw rbPauseError('O CRM não confirmou 2 cards deste grupo. Recarregue a página: eu releio e continuo.','reload');
 }
}
// Espera a pausa de proteção do CRM (429, 503, 403 repetidos), sem perder a fila. Desde a 0.10.3.0 o lote segue com a aba fora da tela.
async function rbCalm(){
 const started=Date.now();
 while(!rbStopRequested&&!stopScan){
  if(rbSessionLost())throw rbPauseError(rbReloadText(),'reload');
  const held=['all','native','due','proof'].some(s=>traffic.paused(s));
  if(!held&&!rbPauseRequested){rbNote='';return;}
  if(held&&Date.now()-started>300000)throw rbPauseError('O CRM continua instável depois de 5 minutos. Retome quando ele voltar.','reload');
  rbNote=rbPauseRequested?'pausado':'CRM instável, continuo em '+traffic.snapshot().waitSeconds+' s';
  syncMini();await wait(250);
 }
}
// Confere um card no servidor e calcula a data. Falha passageira: espera e tenta de novo, sem envolver você.
async function rbNext(p,k,row){
 for(let n=0;;n++){
  await rbCalm();if(rbStopRequested||stopScan)return null;
  try{
   const x=await rbReadServer(row,p);rbAssign({pipeline:p,items:[x]});return x;
  }catch(e){
   const kind=rbFaultKind(e.message,{transient:!!e.transient,session:rbSessionLost(),denied:!!currentExecution?.denied});
   if(kind==='card')return {id:k,name:row.name,read:false,ok:false,reason:e.message};
   if(kind==='reload')throw rbPauseError(rbReloadText(+(e.message.match(/HTTP (\d{3})/)||[])[1]||0),'reload');
   if(n>=3)throw rbPauseError('O CRM não respondeu depois de 4 tentativas. Recarregue a página para continuar de onde parou.','reload');
   rbNote='CRM lento, tentando de novo';await wait(2000*(n+1));
  }
 }
}
function rbLogItem(x){
 const fresh={id:x.id,name:x.name,status:'pending',total:1,completed:0,steps:[{kind:'reschedule',activityId:x.key||'',due:x.oldDue||'',desiredDue:x.desired||''}]};
 const i=sanLog.items.findIndex(v=>v.id===x.id);if(i<0)sanLog.items.push(fresh);else sanLog.items[i]=fresh;return fresh;
}
// Cards que ficaram sem prova antes da pausa: relê no servidor. Salvo = conta; prazo antigo no servidor = volta para a fila.
async function rbRecheck(p){
 {const log=currentSanLog();if(log.mode==='batch_reschedule'&&log.pipeline===p&&Array.isArray(log.items)){sanLog=log;await rbConfirmBlock(p,rbJob.check.filter(k=>sanHeld(log.items.find(i=>i.id===k))));}}
 for(const k of [...rbJob.check]){
  const log=currentSanLog(),item=log.mode==='batch_reschedule'&&log.pipeline===p?log.items?.find(i=>i.id===k):null;
  if(!item||!sanHeld(item)){rbJob.check=rbJob.check.filter(v=>v!==k);rbJobSave();continue;}
  sanLog=log;const row=rows.find(v=>v.id===k)||{id:k};await rbCalm();if(rbStopRequested||stopScan)return;
  const state=await rbSettle(row,p,item,[0,3000]);
  if(rbSessionLost()||currentExecution?.denied)throw rbPauseError(rbReloadText(),'reload');
  if(state==='done')rbJob.done++;
  // Recusado, ou página recarregada mais de 1 min depois do envio.
  else if(state==='old'&&(item.steps[0].httpStatus||rbJob.pageAt!==rbPageAt)){item.status='skipped';item.error='O CRM não gravou'+(item.steps[0].httpStatus?' (HTTP '+item.steps[0].httpStatus+')':'')+': o prazo antigo continua no servidor. Voltou para a fila.';rescheduleHistoryChecks.delete(p+':'+k);sanPersist();if(!rbJob.queue.includes(k))rbJob.queue.unshift(k);}
  else continue; // continua em Pendências, sem repetir
  rbJob.check=rbJob.check.filter(v=>v!==k);rbJobSave();
 }
}
async function rbRun(){
 if(!rbJob||!rbLeft())throw Error('Nenhum reagendamento para continuar.');
 if(scanning||busy||!navigator.locks?.request)throw Error('Aguarde a operação atual ou verifique a trava entre abas.');
 if(activePipeline()!==rbJob.p)throw Error('Abra o funil '+(rbJob.p==='1'?'Comercial':'Renovações')+' para continuar.');
 if(rbSessionLost())throw Error(rbReloadText());
 const issue=compatibilityProblem();if(issue)throw Error(issue);
 ensureBoardIdle();scan();sanGuard();
 // Depois de recarregar, o Kanban volta só com a primeira página: carrega o resto sozinho se faltar card da fila.
 if(rbJob.queue.some(k=>!liveMarkMap().has(k))&&paginationButtons(paginationBoard()).length){
  await loadFullBoard();if(!lastLoad?.completed)throw Error('O carregamento do Kanban parou antes do fim. Clique em Retomar para tentar de novo.');scan();
 }
 await rbUnpaused();
 const p=rbJob.p,settings=JSON.stringify(rbOptions());let stop=null;
 await executionLock(async lock=>{
  if(!lock)throw Error('Outra aba está executando.');ensureBoardIdle();sanGuard();
  const prior=lastScan,started=Date.now(),wasOpen=!body.hidden,stopLabel=followGlobalStop.textContent;
  scanning=true;rbRunning=true;rbStopRequested=false;rbPauseRequested=false;stopScan=false;pauseScan=false;pausedAt=0;pausedTotal=0;scanStarted=started;popupAllowed=autoPopup.checked;popupLimit=+popupCap.value;popupClosed=0;
  lastScan={requested:rbLeft(),read:0,manualPauses:0,manualResumes:0};rbStarted=started;rbStartLeft=rbLeft();
  if(wasOpen)toggle.click();rescheduleActive=true;followGlobalStop.hidden=false;rbPauseButton.hidden=false;rbPauseButton.textContent='Pausar lote';quickSync();
  rbSent.clear();rbBlock.clear();rbUserOk=false;
  delete rbJob.reason;delete rbJob.kind;let bad=0;const again=new Set();
  const count=()=>{lastScan.read=rbStartLeft-rbTodo();updateProgress();syncMini();};
  const drop=(k,field)=>{rbJob.queue=rbJob.queue.filter(v=>v!==k);if(field)rbJob[field]++;rbJobSave();count();};
  const skip=(k,x,reason)=>{const i=rbLogItem({id:k,name:x?.name||rows.find(v=>v.id===k)?.name||'',key:x?.key,oldDue:x?.oldDue,desired:x?.desired});i.status='skipped';i.error=reason;sanPersist();drop(k,'skipped');};
  try{
   scanContext='Reagendamento em lote · conferindo os cards da pausa';
   if(rbJob.check.length)await rbRecheck(p);
   replaceSanLog({pipeline:p,mode:'batch_reschedule',startedAt:new Date(started).toISOString(),items:[]});
   while(rbJob.queue.length){
    await rbCalm();
    if(rbStopRequested||stopScan){stop={kind:'user',text:'Parado por você.'};break;}
    if(activePipeline()!==p){stop={kind:'other',text:'O funil mudou.'};break;}
    if(JSON.stringify(rbOptions())!==settings){stop={kind:'other',text:'A configuração mudou.'};break;}
    const k=rbJob.queue[0],row=rows.find(v=>v.id===k);
    followGlobalStop.textContent='Parar lote ('+(rbStartLeft-rbTodo()+1)+'/'+rbStartLeft+')';scanContext='Reagendamento em lote · '+(rbStartLeft-rbTodo()+1)+'/'+rbStartLeft+' · #'+k;syncMini();
    if(!row||!liveMarkMap().has(k)){skip(k,null,'Card não está no Kanban carregado (filtro, etapa ou responsável mudou).');continue;}
    if(cardBlocked(p,k)){skip(k,null,'Pendência de execução neste card. Confira em Pendências.');continue;}
    await rbWarm(p);
    const x=await rbNext(p,k,row);
    if(!x)continue; // parada pedida durante a espera
    if(!x.ok){if(x.read&&x.desired&&x.desired===x.oldDue)drop(k,'already');else skip(k,x,x.reason);continue;}
    const item=rbLogItem(x);sanPersist();
    await rbOne(row,p,x,item);const step=item.steps[0];
    if(item.status==='done'){bad=0;drop(k,'done');continue;}
    if(rbSent.has(k)){bad=0;rbJob.check.push(k);drop(k);if(rbSent.size>=RB_GROUP)await rbConfirm(p);continue;}
    const lost=rbSessionLost()||!!currentExecution?.denied||!!step.httpStatus;
    if(sanHeld(item)){ // enviado, mas o servidor não confirmou: fica a conferir, sem repetir
     rbJob.check.push(k);drop(k);
     if(lost)throw rbPauseError(rbReloadText(step.httpStatus),'reload');
     if(++bad>=2)throw rbPauseError('O CRM não confirmou 2 cards seguidos. Recarregue a página: eu releio os dois e continuo.','reload');
     continue;
    }
    if(!step.notSent){drop(k,'skipped');continue;}
    // Nada foi enviado neste card.
    if(lost)throw rbPauseError(rbReloadText(),'reload');
    if(stopScan||rbStopRequested)continue; // a parada é tratada no começo da volta
    if(!again.has(k)){again.add(k);rbJob.queue=[...rbJob.queue.filter(v=>v!==k),k];rbJobSave();if(++bad>=3)throw rbPauseError('3 cards seguidos falharam antes do envio. Recarregue a página para continuar.','reload');continue;}
    drop(k,'skipped');
   }
   if(!stop&&rbJob.queue.length&&(rbStopRequested||stopScan))stop={kind:'user',text:'Parado por você.'};
   await rbConfirm(p);
  }catch(e){stop={kind:e.rbPause||(rbFaultKind(e.message,{session:rbSessionLost(),denied:!!currentExecution?.denied})==='card'?'other':'reload'),text:e.message};
   // O que o CRM já tinha aceitado antes da pausa é conferido agora, se a sessão ainda responde.
   if(rbSent.size&&!rbSessionLost())try{await rbConfirmBlock(p,[...rbSent.keys()]);}catch{}
  }
  finally{
   rbSent.clear();rbBlock.clear();
   const processed=rbStartLeft-rbLeft();
   if(sanLog?.mode==='batch_reschedule'){
    sanLog.finishedAt=new Date().toISOString();if(stop)sanLog.stoppedReason=stop.text;
    sanLog.lastRun={elapsedSeconds:Math.round((Date.now()-started)/1000),elapsedMs:Date.now()-started,cards:rbStartLeft,processed,avgMsPerCard:Math.round((Date.now()-started)/Math.max(1,processed))};
    try{sanPersist();}catch(e){fault('saneamento','registro','gravar_pendencia','critica',e,{recoverable:true});}
   }
   lastScan=prior;scanning=false;rbRunning=false;rbStopRequested=false;rbPauseRequested=false;rbNote='';rescheduleActive=false;followGlobalStop.hidden=true;followGlobalStop.textContent=stopLabel;stopScan=false;pauseScan=false;pausedAt=0;popupAllowed=false;scanContext='';rbPauseButton.hidden=true;
   rbFinish(stop,p);
  }
 });
}
let rbStarted=0,rbStartLeft=0;
function rbSummary(j){return j.done+' reagendados'+(j.already?' · '+j.already+' já estavam na data':'')+(j.skipped?' · '+j.skipped+' pulados':'')+(j.check.length?' · '+j.check.length+' a conferir':'');}
function rbFinish(stop,p){
 const j=rbJob;for(const k of [...boardSelection])if(boardPid===p&&!j.queue.includes(k))boardSelection.delete(k);
 rbLast={text:rbSummary(j),stop:stop?.text||''};
 // Sem parada e só com cards a conferir: a fila acabou; eles ficam em Pendências, mas podem ser relidos pelo mesmo botão.
 if(stop||j.check.length){j.kind=stop?.kind||'reload';j.reason=stop?.text||'O CRM não confirmou '+j.check.length+' card(s). Os demais foram concluídos.';j.pageAt=rbPageAt;try{rbJobSave();}catch{}}
 else rbJobClear();
 if(body.hidden)toggle.click();
 try{if(!drawer()){scan();if(rbUI.source==='due'||!boardSelection.size)dueLoad();}}catch{}
 try{syncBoardMarks();}catch{}
 showTab('resched');sanRenderResults();quickSync();syncMini();
 say((stop?'Reagendamento pausado: '+stop.text+' ':'Reagendamento concluído: ')+rbSummary(j)+(stop?' · faltam '+rbLeft():'')+'.');
}
let rbLast=null;
// Antes de pegar a trava: a pausa de proteção pode ter sobrado de antes da recarga.
async function rbUnpaused(){
 const end=Date.now()+300000;
 while(traffic.paused('all')||traffic.paused('native')||traffic.paused('due')){
  if(rbSessionLost())throw Error(rbReloadText());
  if(Date.now()>end)throw Error('O CRM continua em pausa de proteção. Tente de novo em alguns minutos.');
  say('CRM em pausa de proteção. O reagendamento começa sozinho em '+traffic.snapshot().waitSeconds+' s.');await wait(500);
 }
}
function rbChosen(){
 const p=activePipeline(),live=liveMarkMap(),q=overdueQueue;
 const ids=rbUI.source==='marks'?boardPid===p?[...boardSelection]:[]:q?.p===p?[...q.picked]:[];
 const due=k=>{const raw=norm((live.get(k)?.closest('.crm360-card')||live.get(k))?.getAttribute('data-next-due-at')).split(/[ T]/);return structuredSlot(raw[0],raw[1]||'00:00');};
 return ids.filter(k=>live.has(k)).map(k=>({id:k,name:'',read:true,include:true,oldDue:due(k)})).sort((a,b)=>(a.oldDue||'9').localeCompare(b.oldDue||'9')||+a.id- +b.id);
}
// Previsão com o que está no Kanban. A data final sai na hora, card a card.
function rbPreview(){
 const items=rbChosen(),plan={pipeline:activePipeline(),items};let error='';
 try{rbAssign(plan);}catch(e){error=e.message;}
 const days=new Map();for(const x of items)if(x.ok)days.set(x.date,(days.get(x.date)||0)+1);
 return {items,error,days:[...days].sort(([a],[b])=>a.localeCompare(b)),bad:items.filter(x=>!x.ok)};
}
const rbDay=d=>['dom','seg','ter','qua','qui','sex','sáb'][new Date(d+'T12:00:00').getDay()]+' '+d.slice(8,10)+'/'+d.slice(5,7);
async function rbStart(){
 ensureBoardIdle();scan();sanGuard();
 if(rbLeft())throw Error('Há um reagendamento pausado. Retome ou descarte antes de começar outro.');
 const v=rbPreview();if(v.error)throw Error(v.error);if(!v.items.length)throw Error('Nenhum card escolhido.');if(!v.days.length)throw Error(v.bad[0]?.reason||'Confira a data.');
 const n=v.items.length,o=rbOptions(),last=v.days[v.days.length-1][0];
 if(!confirm('Reagendar '+n+(n===1?' card':' cards')+' para '+rbDay(last)+'?\n\nTodos vão para esse mesmo dia. Só o prazo muda, sem novo atendimento.\nPode usar outra aba enquanto isso; só não feche esta. Você pode pausar ou parar quando quiser.'))return;
 rbSavePrefs();
 rbJob={p:activePipeline(),queue:v.items.map(x=>x.id),check:[],opts:rbJobOpts(),total:n,done:0,already:0,skipped:0,at:Date.now()};
 rbJobSave();await rbGo();
}
function rbJobOpts(){const u=rbUI;return {date:u.date.value,timeMode:u.timeMode.value,time:u.time.value,weekend:u.weekend.checked};}
async function rbGo(){try{await rbRun();}catch(e){if(rbJob&&!rbRunning&&!rbJob.reason){rbJob.kind=rbSessionLost()?'reload':'other';rbJob.reason=e.message;rbJob.pageAt=rbPageAt;try{rbJobSave();}catch{}}rbRender();throw e;}}
async function rbResume(){
 const saved=rbJobLoad();if(!saved){rbJobClear();rbRender();throw Error('Nenhum reagendamento pausado.');}
 if(drawer()&&!hasOtherModal()){const r={id:drawerIdentity(drawer())[0]||''};if(r.id&&saved.p===activePipeline()&&noDraft(drawer()))one('header .crm360-occ-close[data-crm360-close-opportunity-center]',drawer())?.click();for(let n=0;drawer()&&n<30;n++)await wait(100);}
 rbJob=saved;
 rbApply(saved.opts);rbUI.date.value=saved.opts.date>=followDate(0)?saved.opts.date:followDate(1);
 await rbGo();
}
function rbDiscard(){if(!confirm('Descartar o que falta ('+rbLeft()+' cards)? O que já foi reagendado continua valendo.'))return;rbJobClear();rbLast=null;try{scan();dueLoad();}catch{}rbRender();syncMini();say('Fila descartada. Nada foi alterado no CRM.');}
function rbReload(){try{sessionStorage.setItem(RB_GO_KEY,String(Date.now()));}catch{}location.reload();}
// Liberar em Pendências um card do lote tira a trava dele e o lote continua sozinho.
function rbReleased(p,k){
 const j=rbJobLoad();if(!j||j.p!==p||!j.check.includes(k))return;
 rbJob=j;j.check=j.check.filter(v=>v!==k);j.done++;
 if(!rbLeft()){rbJobClear();syncMini();return;}
 rbJobSave();setTimeout(()=>rbResume().catch(e=>say('Reagendamento pausado: '+e.message)),300);
}
// Ao abrir a página com fila pausada: mostra o Retomar. Se a recarga veio do botão, continua sozinho quando o Kanban estiver pronto.
async function rbBoot(){
 rbJob=rbJobLoad();if(!rbJob)return;
 let auto=false;try{const at=+sessionStorage.getItem(RB_GO_KEY)||0;auto=at>0&&Date.now()-at<600000;sessionStorage.removeItem(RB_GO_KEY);}catch{}
 for(let n=0;n<120&&!(activePipeline()===rbJob?.p&&liveMarkMap().size&&!compatibilityProblem());n++)await wait(500);
 if(!rbJob||activePipeline()!==rbJob.p||!liveMarkMap().size||rbRunning||scanning||drawer())return;
 if(body.hidden)toggle.click();try{scan();}catch{}showTab('resched');
 if(auto){say('Página recarregada. Continuando o reagendamento…');await wait(800);try{await rbResume();}catch(e){say('Reagendamento pausado: '+e.message);}}
}
function rbMiniText(){
 if(rbRunning){const left=rbTodo(),did=rbStartLeft-left,min=did>1?Math.ceil((Date.now()-rbStarted)/did*left/60000):0;return 'Reagendando '+Math.min(did+1,rbStartLeft)+' de '+rbStartLeft+(rbNote?' · '+rbNote:min?' · faltam ~'+min+' min':'');}
 return rbJob&&rbLeft()?'Reagendamento pausado · faltam '+rbLeft()+' · retomar ›':'';
}
function rbRefresh(){
 if(!rbUI)return;const u=rbUI,p=activePipeline(),j=rbJob&&rbLeft()&&!rbRunning?rbJob:null;
 u.state.hidden=!j;u.setup.hidden=!!j;
 if(j){
  const n=rbLeft(),reload=j.kind==='reload';
  u.stateTitle.textContent='Pausado · faltam '+j.queue.length+' de '+j.total+(j.check.length?' · '+j.check.length+' para conferir':'');u.stateText.textContent=j.reason||'A fila ficou guardada.';
  u.stateSub.textContent=rbSummary(j)+'.'+(j.p!==p?' Abra o funil '+(j.p==='1'?'Comercial':'Renovações')+' para continuar.':'');
  // Depois da recarga a sessão está em dia: aí o botão principal passa a ser Retomar.
  const needs=reload&&(rbSessionLost()||j.pageAt===rbPageAt);
  u.reload.hidden=!needs;u.resume.hidden=needs;u.resume.textContent='Retomar ('+n+')';u.resume.disabled=scanning||busy||j.p!==p;
  return;
 }
 const v=DEFAULTS[p]?rbPreview():{items:[],days:[],bad:[],error:''},n=v.items.length,q=overdueQueue?.p===p?overdueQueue:null;
 u.srcDue.textContent='Meus atrasados ('+(q?q.picked.size:0)+')';u.srcMarks.textContent='Marcados no Kanban ('+(boardPid===p?boardSelection.size:0)+')';
 u.srcDue.setAttribute('aria-pressed',String(u.source!=='marks'));u.srcMarks.setAttribute('aria-pressed',String(u.source==='marks'));
 u.srcDue.classList.toggle('primary',u.source!=='marks');u.srcMarks.classList.toggle('primary',u.source==='marks');
 u.count.textContent=!DEFAULTS[p]?'Abra o Kanban de um funil':n?n+(n===1?' card':' cards')+' para reagendar':u.source==='marks'?'Nenhum card marcado no Kanban':q?.items.some(x=>dueSelectable(x)&&dueAuto(x))?'Nenhum card marcado em Escolher cards':'Nenhum atrasado seu fora da cadência';
 u.info.textContent=v.error||(v.days.length?'Previsão: '+v.days.slice(0,8).map(([d,c])=>rbDay(d)+' · '+c).join('  |  ')+(v.days.length>8?'  |  … até '+rbDay(v.days[v.days.length-1][0]):''):n?v.bad[0]?.reason||'':'');
 if(dueAsking&&u.source!=='marks')u.info.textContent='Conferindo no CRM quais atrasados são seus…';
 else if(dueAskError&&u.source!=='marks'&&!v.error)u.info.textContent=(u.info.textContent?u.info.textContent+' · ':'')+'Não consegui conferir todos os responsáveis: '+dueAskError;
 u.info.className=v.error||n&&!v.days.length?'warn':'muted';
 let more=0;try{more=paginationButtons(paginationBoard()).length;}catch{}
 u.more.hidden=!more||u.source==='marks';
 u.exec.disabled=scanning||busy||dueAsking&&u.source!=='marks'||!n||!v.days.length||!!v.error;u.exec.textContent=n?'Reagendar '+(n===1?'1 card':n+' cards'):'Reagendar';
 u.timeRow.hidden=u.timeMode.value==='keep';
 u.pickBox.hidden=u.source==='marks';
}
const rbPageAt=Date.now();
function rbRender(){
 if(!rbUI)return;const p=activePipeline();
 // Abrir a tela conta os vencidos do Kanban carregado e confere no CRM, em bloco, quais são seus (com ou sem a tag).
 if(!rbRunning&&!scanning&&DEFAULTS[p]&&rbUI.source!=='marks'&&(pid!==p||overdueQueue?.p!==p||overdueQueue.today!==followDate(0)))try{if(pid!==p||!rows.length)scan();dueLoad();}catch{}
 dueRender();rbRenderResults();rbRefresh();
 if(!dueAskError&&!body.hidden&&rbUI.source!=='marks'&&overdueQueue?.p===p&&!(rbJob&&rbLeft()))dueAsk(p);
}
function rbRenderResults(){
 if(!rbUI)return;const u=rbUI;u.result.replaceChildren();const log=sanLog;
 if(rbLast)el('p',rbLast.text+'.',u.result,'muted');
 if(!log?.items?.length||log.mode!=='batch_reschedule'){if(!rbLast)el('p','Nenhum lote executado ainda.',u.result,'muted');return;}
 const labels={done:'Reagendado e conferido',already_done:'Já estava no novo prazo (nada enviado)',uncertain:'Conferir no CRM (não repita)',writing:'Gravação incerta (não repita)',pending:'Não iniciado',skipped:'Pulado (nada enviado)',manual_review:'Conferido manualmente'};
 const fmt=s=>/^\d{4}-/.test(s||'')?dm(s.slice(0,10))+' '+s.slice(11,16):'?',rank=i=>['done','already_done'].includes(i.status)?1:0;
 for(const i of [...log.items].sort((a,b)=>rank(a)-rank(b))){const card=el('div',undefined,u.result,'sanItem');const st=i.steps?.[0]||{};el('strong',(sanReportName(i,log.pipeline)||'Nome não carregado')+' #'+i.id,card);el('p',(labels[i.status]||i.status)+(st.desiredDue?' · '+fmt(st.due)+' → '+fmt(st.desiredDue):''),card,rank(i)?'good':'muted');if(i.error)el('p',i.error,card,'warn');if(!rank(i))btn(card,'Abrir card #'+i.id,()=>sanOpenReport(i,log.pipeline));}
}
{
 const v=views.resched,u={source:'due'};
 // Fila pausada: um botão para continuar.
 u.state=el('div',undefined,v,'section');u.state.hidden=true;u.stateTitle=el('p','',u.state,'sanCount');u.stateText=el('p','',u.state,'warn');u.stateText.setAttribute('role','status');u.stateSub=el('p','',u.state,'muted');
 const sr=el('div',undefined,u.state,'row');u.reload=btn(sr,'Recarregar e continuar',rbReload);u.reload.classList.add('primary');u.resume=btn(sr,'Retomar',rbResume);u.resume.classList.add('primary');btn(sr,'Descartar o que falta',rbDiscard);
 // Tela única: quais cards, para quando e o botão.
 u.setup=el('div',undefined,v,'section');
 const src=el('div',undefined,u.setup,'row');u.srcDue=btn(src,'Meus atrasados',myOverdue);u.srcMarks=btn(src,'Marcados no Kanban',()=>{rbUI.source='marks';rbRender();});
 u.count=el('p','',u.setup,'sanCount');
 const main=el('div',undefined,u.setup,'row');
 u.date=field(main,'Nova data','date');u.date.value=followDate(1);u.date.min=followDate(0);u.date.max=followDate(FOLLOW_MAX_DAYS);
 u.info=el('p','',u.setup,'muted');
 u.exec=btn(u.setup,'Reagendar',rbStart);u.exec.classList.add('primary');
 u.more=btn(u.setup,'Há mais cards no Kanban: carregar todos e contar de novo',async()=>{await loadFullBoard();myOverdue();});u.more.hidden=true;
 btn(wallet,'Reagendar meus atrasados',myOverdue);btn(wallet,'Meus sem compromisso → agenda',myNoAppointment);
 const pick=el('details',undefined,u.setup);u.pickBox=pick;el('summary','Escolher cards',pick);
 u.dueInfo=el('p','',pick,'muted');u.dueTools=el('div',undefined,pick);u.dueTools.hidden=true;
 const df=el('div',undefined,u.dueTools,'row');
 u.dueWho=field(df,'Mostrar','select',[['free','Meus fora da cadência'],['mine','Todos os meus (inclui cadência)'],['unknown','Sem responsável identificado'],['all','Todos os vencidos']]);
 u.dueMin=field(df,'Atraso mínimo','select',[['0','Qualquer atraso'],['1','1 dia ou mais'],['3','3 dias ou mais'],['7','7 dias ou mais'],['15','15 dias ou mais'],['30','30 dias ou mais']]);
 u.dueWho.onchange=u.dueMin.onchange=()=>dueRender();
 const dr=el('div',undefined,u.dueTools,'row');btn(dr,'Marcar os da lista',()=>duePick(true));btn(dr,'Desmarcar os da lista',()=>duePick(false));
 u.dueList=el('div',undefined,pick,'sanList');u.dueList.style.maxHeight='220px';
 const fl=el('label',undefined,u.dueTools);u.dueFocus=el('input',undefined,fl);u.dueFocus.type='checkbox';fl.append(document.createTextNode(' Destacar no Kanban (esmaece os demais)'));
 u.dueFocus.onchange=()=>{try{applyDueFocus();}catch(e){say(e.message);}};
 u.lookupDue=btn(pick,'Identificar responsáveis',lookupOverdue);
 const cfg=el('details',undefined,u.setup);u.cfg=u.setup;el('summary','Mais opções',cfg);
 u.timeMode=field(cfg,'Horário','select',[['keep','Manter o horário de cada compromisso'],['fixed','Usar um horário fixo']]);
 u.timeRow=el('div',undefined,cfg);u.time=field(u.timeRow,'Horário fixo','time');u.time.value='09:00';
 const check=(text,on)=>{const l=el('label',undefined,cfg),c=el('input',undefined,l);c.type='checkbox';c.checked=on;l.append(document.createTextNode(' '+text));return c;};
 u.weekend=check('Pular sábado, domingo e feriados nacionais de data fixa',true);
 const res=el('details',undefined,v,'section');el('summary','Último lote',res);u.result=el('div',undefined,res,'sanList');
 rbUI=u;
 try{rbApply(JSON.parse(localStorage.getItem(RB_PREFS_KEY)||'{}')||{});}catch{}
 for(const e of [u.date,u.time,u.timeMode,u.weekend])e.addEventListener('change',()=>{rbSavePrefs();rbRefresh();});
 btn(boardBox,'Reagendar os marcados',()=>{checkedBoardSelection();rbUI.source='marks';showTab('resched');}).classList.add('primary');
}

// 0.7.0: Meu dia · etapa 1 da central comercial. Resultado do atendimento no card, sem planilha.
// Memória local (card -> dia do atendimento e resultado). Só números de card, datas e o rótulo do resultado; nada de cliente.
// Gravações reaproveitam os caminhos já validados: registro de acompanhamento (followRegister), reagendamento (rescheduleRun)
// e o formulário de perda do próprio CRM (o gerenciador só abre; o motivo e a confirmação são seus, no CRM).
// Atalhos de registro. Os textos enviados ao CRM são fixos e independem da mensagem copiada.
const CARD_RESULTS={
 sem_resposta:{label:'Não atendeu',channel:'call',note:'Tentativa de contato por telefone sem atendimento.'},
 whatsapp:{label:'WhatsApp enviado',channel:'whatsapp',note:'Mensagem enviada por WhatsApp. Aguardando resposta do cliente.'},
 proposta:{label:'Proposta enviada',channel:'proposal',note:'Proposta comercial enviada ao cliente para análise.'},
 negociacao:{label:'Em negociação',channel:'whatsapp',note:'Negociação em andamento com o cliente pelo WhatsApp.'},
 assinatura:{label:'Cobrei assinatura',channel:'whatsapp',note:'Solicitado retorno pelo WhatsApp sobre a assinatura do contrato.'},
 pagamento:{label:'Cobrei pagamento',channel:'whatsapp',note:'Solicitado retorno pelo WhatsApp sobre o pagamento.'}
};
const CARD_TEMPLATES={
 contato:['Primeiro contato','Olá! '+ME_HELLO+' É com você que posso falar sobre o PGR, o PCMSO e os exames ocupacionais da empresa?'],
 ligacao:['Após ligação sem resposta','Olá! '+ME_HELLO+' Tentei ligar para conversarmos sobre saúde e segurança do trabalho. Prefere falar por aqui ou combinar um horário para a ligação?'],
 proposta:['Retorno de proposta','Olá! '+ME_HELLO+' Conseguiu avaliar a proposta? Se quiser, posso detalhar o que está incluído e como funciona o atendimento da sua equipe.'],
 assinatura:['Assinatura','Olá! '+ME_HELLO+' Conseguiu acessar o contrato para assinatura? Se precisar, posso ajudar com o acesso.'],
 pagamento:['Pagamento','Olá! '+ME_HELLO+' Você conseguiu acessar a cobrança? Se já realizou o pagamento, pode me avisar para eu conferir por aqui?'],
 renovacao:['Renovação','Olá! '+ME_HELLO+' Podemos revisar a renovação dos serviços de saúde e segurança do trabalho? Houve alguma mudança no quadro de funcionários ou nas atividades da empresa?']
};
function suggestedTemplate(ctx,rec){
 const key={sem_resposta:'ligacao',proposta:'proposta',assinatura:'assinatura',pagamento:'pagamento'}[rec?.result];
 if(key)return key;
 const stage=fold(stageOf(ctx.d)||'');
 if(stage.includes('ass')&&stage.includes('pag')){
  const found=recentPayment(ctx.p,ctx.r.id),client=id(window.crm360CenterState?.bootstrap?.opportunity?.client_id);
  if(found&&found.client===client&&found.signed===true)return 'pagamento';
  return 'assinatura';
 }
 if(stage.includes('proposta'))return 'proposta';
 if(stage.includes('assin')&&!stage.includes('pag'))return 'assinatura';
 if(stage.includes('pag')&&!stage.includes('ass'))return 'pagamento';
 return ctx.p==='2'?'renovacao':'contato';
}
function cardMatches(ctx,h){
 const live=quickContext(),host=h.closest(quickSelector);
 return host?.dataset.card===ctx.r.id&&host.dataset.pipeline===ctx.p&&h.isConnected&&live?.d===ctx.d&&live.d.contains(h)&&live.p===ctx.p&&live.r.id===ctx.r.id;
}
// Só em memória enquanto esta página estiver aberta. Nenhum texto no armazenamento do navegador.
// Venda pessoal. Catálogo e controle manual persistem por escolha do usuário.
const saleDrafts=new Map(),temporaryPrices=new Map();
function saleCents(raw){
 const s=String(raw).trim().replace(/^R\$\s*/,'');
 if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(s))throw Error('Use valores em reais, por exemplo 1.200,50.');
 const [whole,part='']=s.replace(/\./g,'').split(',');
 const n=Number(whole)*100+Number(part.padEnd(2,'0'));
 if(!Number.isSafeInteger(n)||n>99999999999)throw Error('Valor fora do limite.');
 return n;
}
const saleDecimal=n=>Math.floor(n/100)+','+String(n%100).padStart(2,'0');
const saleMoney=n=>payMoney(n/100);
const saleBR=d=>d.split('-').reverse().join('/');
function saleDates(first,n){
 if(!validDay(first)||first<followDate(0)||first>'9994-12-31')throw Error('Confira o primeiro vencimento.');
 const [y,m,d]=first.split('-').map(Number);
 return Array.from({length:n},(_,i)=>dateKey(new Date(y,m-1+i,Math.min(d,new Date(y,m+i,0).getDate()),12)));
}
function saleCalc(v){
 const items=[],seen=new Set();let gross=0;
 for(const line of v.lines){
  const name=norm(line.name);
  if(!name||name.length>100||seen.has(fold(name)))throw Error('Confira os serviços em branco ou repetidos.');
  seen.add(fold(name));
  if(!/^[1-9]\d{0,3}$/.test(line.qty))throw Error('Informe uma quantidade inteira de 1 a 9999.');
  if(!line.price.trim())throw Error('Informe o preço de cada serviço.');
  const unit=saleCents(line.price),subtotal=unit*Number(line.qty);
  if(!unit)throw Error('Informe o preço de cada serviço.');
  gross+=subtotal;
  if(gross>99999999999)throw Error('Total acima do limite.');
  items.push(line.qty+' × '+name+' a '+saleMoney(unit)+' = '+saleMoney(subtotal));
 }
 if(!items.length)throw Error('Adicione um serviço para começar.');
 const discount=saleCents(v.discount||'0'),total=gross-discount;
 if(total<=0)throw Error('O desconto precisa ser menor que o valor dos serviços.');
 return {items,gross,discount,total};
}
const MAX_SALE_PAYMENTS=4;
function salePlan(v,total){
 if(v.mode==='half'){
  if(total<2)throw Error('O total precisa permitir dois pagamentos.');
  const first=Math.ceil(total/2);
  return [{label:'50% na contratação',date:'',cents:first},{label:'50% na conclusão',date:'',cents:total-first}];
 }
 const prep=v.mode==='split',entry=prep?saleCents(v.entry||'0'):0,n=prep?Number(v.n):1;
 if(!Number.isInteger(n)||n<1||prep&&n===1&&!entry)throw Error('Confira a entrada e o número de parcelas.');
 if(n+(entry?1:0)>MAX_SALE_PAYMENTS)throw Error('Limite de '+MAX_SALE_PAYMENTS+' pagamentos, incluindo a entrada.');
 if(total-entry<n)throw Error('O saldo deve permitir ao menos um centavo por parcela.');
 const dates=saleDates(v.first,n),bills=[];
 if(entry){
  if(!validDay(v.entryDay)||v.entryDay<followDate(0)||v.entryDay>=v.first)throw Error('A entrada deve vencer antes da primeira parcela.');
  bills.push({label:'Entrada',date:v.entryDay,cents:entry});
 }
 const base=Math.floor((total-entry)/n),extra=(total-entry)%n;
 dates.forEach((date,i)=>bills.push({label:prep?'Parcela '+(i+1)+'/'+n:'À vista',date,cents:base+(i<extra?1:0)}));
 if(bills.reduce((s,x)=>s+x.cents,0)!==total)throw Error('Soma divergente. Revise os valores.');
 return bills;
}
// Acompanhamento pessoal separado dos rascunhos e das baixas oficiais.
function receiptKey(ctx){
 const state=window.crm360CenterState,b=state?.bootstrap,u=id(b?.current_staff_id);
 if(!u||u==='0'||String(state.oppId)!==ctx.r.id)return '';
 return ['sphubs-baixas-v1',u,ctx.p,ctx.r.id,id(b.opportunity?.client_id)||'0'].join(':');
}
function readReceipts(key){
 const raw=key&&localStorage.getItem(key);
 if(!raw)return null;
 const x=JSON.parse(raw);
 if(!Array.isArray(x?.amounts)||!x.amounts.length||x.amounts.length>MAX_SALE_PAYMENTS||
    !Array.isArray(x.paid)||x.paid.length!==x.amounts.length||x.paid.some(a=>typeof a!=='boolean')||
    x.amounts.some(a=>!Number.isSafeInteger(a)||a<=0||a>99999999999)||
    !['half','split','cash'].includes(x.mode)||(x.mode==='half'&&x.amounts.length!==2))
  throw Error('Controle local inválido. Confira a quitação no financeiro.');
 return x;
}
function receiptSummary(x){
 const balance=x.amounts.reduce((s,a,i)=>s+(x.paid[i]?0:a),0);
 return (x.mode==='half'?'50/50 · ':'')+x.paid.filter(Boolean).length+'/'+x.paid.length+
  ' · '+(balance?'Saldo '+saleMoney(balance)+' · Reter documentos':'Quitação confirmada manualmente · Documentos liberáveis');
}
function receiptBadge(ctx,h){
 const b=h.querySelector('.sr-receipt');if(!b)return;
 let label='';
 try{const x=readReceipts(receiptKey(ctx));if(x)label=receiptSummary(x);}
 catch{label='Conferir pagamentos · Reter documentos';}
 if(b.textContent!==label)b.textContent=label;
 if(b.hidden!==!label)b.hidden=!label;
}
window.addEventListener('storage',e=>{
 const k=storageKey(e);if(!k||k.startsWith('sphubs-baixas-v1:'))quickSync();
});
function openSale(ctx,h,initial=0){
 const {p,r,d}=ctx;
 const boot=()=>window.crm360CenterState?.bootstrap;
 const staff=()=>id(boot()?.current_staff_id);
 const user=staff(),opp=boot()?.opportunity;
 const customer=String(opp?.client_id||'');
 const safe=()=>cardMatches(ctx,h)&&!document.hidden&&!scanning&&!busy&&!cardMoving&&!resultRunning&&!quickRunning&&!followRunning&&
  String(window.crm360CenterState?.oppId)===r.id&&staff()===user&&String(boot()?.opportunity?.client_id||'')===customer&&
  (!boot()?.opportunity?.id||String(boot().opportunity.id)===r.id)&&(!boot()?.opportunity?.pipeline_id||String(boot().opportunity.pipeline_id)===p);
 if(!safe()||hasOtherModal()||resultPending||alertDialogs().length){say('Confira o card e termine a prévia antes de preparar a venda.');return;}
 const scope=user&&user!=='0'?user:'',key='sphubs-precos-v078-'+scope,ref=[scope,p,r.id,customer].join(':');
 const starters=['PGR','PCMSO','LTCAT','Gestão de eSocial','AET'];
 const readPrices=()=>scope?localStorage.getItem(key):temporaryPrices.get(key)||null;
 let snapshot,prices;
 try{
  snapshot=readPrices();prices=snapshot===null?starters.map(name=>({name,price:''})):JSON.parse(snapshot);
  if(!Array.isArray(prices)||prices.length>200||prices.some(x=>typeof x?.name!=='string'||!norm(x.name)||typeof x.price!=='string'||x.price&&!saleCents(x.price)))throw Error();
 }catch{say('Não foi possível ler os preços pessoais. Nenhum dado foi substituído.');return;}
 const v=saleDrafts.get(ref)||{lines:[],discount:'',mode:'cash',n:'2',first:followDate(0),entry:'',entryDay:followDate(0),
  company:norm(opp?.header_company_name||opp?.client_company||''),tax:'',contact:'',address:'',term:'',notes:'',method:''};
 saleDrafts.set(ref,v);
 const modal=el('dialog',undefined,document.body);modal.className='sphubs-sale';modal.setAttribute('aria-label','Preparar venda');
 modal.style.cssText='padding:0;border:0;border-radius:14px;width:min(740px,96vw);max-height:91vh;overflow:auto;box-shadow:0 16px 70px #0b23394d';
 const host=el('div',undefined,modal),root=host.attachShadow({mode:'open'});
 el('style',`
 *{box-sizing:border-box}section{background:#f5f8fb;color:#1b344b;font:14px/1.45 Arial,sans-serif;padding:16px}
 header,.row,nav{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
 header{justify-content:space-between}b{font-size:17px}small,summary{font-size:12px;color:#47657c}
 nav{margin:14px 0 10px;gap:6px}button,select,input,textarea{font:inherit;color:inherit;background:white;border:1px solid #bacdda;border-radius:6px;padding:7px;min-width:0}
 input,select,textarea{width:100%;display:block;margin-top:3px}textarea{resize:vertical}
 button,summary{cursor:pointer}button:hover{background:#e2f3f2}button[aria-pressed=true],button.primary{background:#096a64;color:white;border-color:#096a64}
 button:focus-visible,input:focus-visible{outline:2px solid #078980}
 label{display:block;font-size:13px;flex:1 1 120px;min-width:0}article,details{background:white;border:1px solid #d9e3eb;border-radius:9px;margin:9px 0;padding:12px}
 .line{display:grid;grid-template-columns:2fr 64px 1fr auto;align-items:end;gap:6px;margin:8px 0}
 .total{padding:10px;background:#deefed;border-radius:7px;font-weight:bold;color:#095750}
 pre{white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.6 Arial,sans-serif}
 .status{color:#923c1f;position:sticky;bottom:0;background:#fff6df;padding:8px;border-radius:6px}
 .status:empty,[hidden]{display:none!important}summary{font-weight:bold}
 @media(max-width:480px){section{padding:10px}.line{grid-template-columns:1fr 1fr}.line label:first-child{grid-column:1/-1}}
 `,root);
 const page=el('section',undefined,root),title=el('header',undefined,page);
 el('b','Preparar venda · #'+r.id,title);
 function button(parent,label,fn,cls){
  const b=el('button',label,parent,cls);b.type='button';b.onclick=async()=>{
   try{if(!safe())throw Error('Card ou usuário mudou. Reabra a venda.');status.textContent='';await fn();}
   catch(e){status.textContent=e.message;}
  };return b;
 }
 function field(parent,label,record,k,change=()=>{},type='text'){
  const l=el('label',label,parent),e=el(type==='textarea'?'textarea':'input',undefined,l);
  if(type!=='textarea')e.type=type;else e.rows=3;
  e.autocomplete='off';e.maxLength=type==='textarea'?2500:200;e.value=record[k]||'';
  e.oninput=()=>{record[k]=e.value;status.textContent='';change();};return e;
 }
 function copy(parent,label,value){
  button(parent,label,async()=>{
   const ok=await copyPhoneText(value,()=>safe()&&modal.open);
   status.textContent=ok?'Copiado. Confira o destino antes de colar.':'Selecione o texto e use Ctrl+C.';
  });
 }
 const close=el('button','Fechar',title);close.type='button';close.onclick=()=>modal.close();
 el('small','Prévia pessoal. Nada é gravado no CRM. O rascunho deste card dura até recarregar a página.',page);
 const nav=el('nav',undefined,page),totalBar=el('div','',page,'total'),body=el('div',undefined,page),status=el('div','',page,'status');
 status.setAttribute('role','status');
 const tabs=['Serviços','Contrato','Faturas','Dados do cliente','Meus preços','Recebimentos'];
 let dirty=false;
 function total(){
  try{
   const a=saleCalc(v);
   totalBar.textContent='Serviços '+saleMoney(a.gross)+'  −  desconto '+saleMoney(a.discount)+'  =  '+saleMoney(a.total);
  }catch(e){totalBar.textContent=e.message;}
 }
 function catalog(){
  el('p',scope?'Preços neste navegador, separados pelo usuário do CRM. Não inclua dados de clientes.':'Usuário não identificado. Os preços ficam apenas nesta página.',body);
  const rows=el('article',undefined,body);
  function draw(){
   rows.replaceChildren();
   prices.forEach((item,i)=>{
    const row=el('div',undefined,rows,'row'),change=()=>{dirty=true;};
    field(row,'Serviço',item,'name',change).maxLength=100;
    field(row,'Preço (R$)',item,'price',change).inputMode='decimal';
    button(row,'Remover',()=>{prices.splice(i,1);dirty=true;draw();});
   });
  }
  draw();
  button(body,'Adicionar serviço',()=>{if(prices.length>=200)throw Error('Limite de 200 serviços.');prices.push({name:'',price:''});dirty=true;draw();});
  button(body,'Salvar meus preços',()=>{
   if(readPrices()!==snapshot)throw Error('A tabela mudou em outra aba. Feche e abra de novo para conferir.');
   const names=new Set();
   const clean=prices.map(x=>{
    const name=norm(x.name);
    if(!name||name.length>100||names.has(fold(name)))throw Error('Use nomes distintos e preencha todas as linhas.');
    names.add(fold(name));
    const cents=x.price.trim()?saleCents(x.price):null;
    if(cents===0)throw Error('Use preço positivo ou deixe em branco.');
    return {name,price:cents===null?'':saleDecimal(cents)};
   });
   const data=JSON.stringify(clean);
   if(scope)localStorage.setItem(key,data);else temporaryPrices.set(key,data);
   snapshot=data;prices=clean;dirty=false;draw();
   status.textContent='Tabela pessoal salva. Vendas já preparadas mantêm os valores negociados.';
  },'primary');
 }
 function services(){
  const itemBox=el('article',undefined,body),bar=el('div',undefined,itemBox,'row');
  const menu=el('select',undefined,bar);menu.setAttribute('aria-label','Serviço da tabela');
  menu.style.flex='1 1 180px';
  prices.forEach((x,i)=>menu.add(new Option(x.name+(x.price?' · '+saleMoney(saleCents(x.price)):''),String(i))));
  const match=prices.findIndex(x=>fold(x.name)===fold(opp?.service_name||''));if(match>=0)menu.value=String(match);
  button(bar,'Adicionar',()=>{
   const x=prices[menu.value];if(!x)throw Error('Cadastre um serviço em Meus preços.');
   if(v.lines.some(l=>fold(l.name)===fold(x.name)))throw Error('Serviço já adicionado. Ajuste a quantidade.');
   v.lines.push({...x,qty:'1'});show(0);
  },'primary');
  button(bar,'Avulso',()=>{v.lines.push({name:'',price:'',qty:'1'});show(0);});
  v.lines.forEach((item,i)=>{
   const row=el('div',undefined,itemBox,'line');
   field(row,'Serviço',item,'name',total).maxLength=100;
   field(row,'Qtd.',item,'qty',total).inputMode='numeric';
   field(row,'Unitário (R$)',item,'price',total).inputMode='decimal';
   button(row,'Excluir',()=>{v.lines.splice(i,1);show(0);});
  });
  el('small','Ajustes aqui valem só para esta venda. Cadastre seus valores de referência em Meus preços.',itemBox);
  const terms=el('article',undefined,body),row=el('div',undefined,terms,'row');
  field(row,'Desconto (R$)',v,'discount',total).inputMode='decimal';
  field(row,'Forma de pagamento',v,'method');
  field(row,'Vigência combinada',v,'term');
  field(terms,'Escopo adicional e condições do contrato',v,'notes',()=>{},'textarea');
  const payment=el('article',undefined,body);
  function schedule(){
   payment.replaceChildren();const bar=el('div',undefined,payment,'row');
   for(const [key,label] of [['cash','À vista'],['split','Parcelado'],['half','50% + 50%']]){
    button(bar,label,()=>{v.mode=key;schedule();}).setAttribute('aria-pressed',String(v.mode===key));
   }
   const row=el('div',undefined,payment,'row');
   if(v.mode==='split'){
    field(row,'Entrada (R$)',v,'entry').inputMode='decimal';
    field(row,'Data da entrada',v,'entryDay',()=>{},'date');
    field(row,'Parcelas após entrada',v,'n').inputMode='numeric';
   }
   if(v.mode==='half'){
    el('small','Metade na contratação e metade na conclusão, sem data fixa. Entregue a documentação somente após confirmar os dois pagamentos.',payment);
    return;
   }
   field(row,v.mode==='split'?'1º vencimento':'Vencimento',v,'first',()=>{},'date');
   if(v.mode==='split')el('small','Até 4x sem entrada ou entrada + até 3 parcelas mensais. Meses mais curtos usam o último dia e os seguintes retomam o dia original.',payment);
  }
  schedule();const actions=el('div',undefined,body,'row');
  button(actions,'Preparar contrato',()=>show(1),'primary');button(actions,'Preparar faturas',()=>show(2));
  button(actions,'Copiar valor do card',async()=>{
   const amount=saleDecimal(saleCalc(v).total);
   status.textContent=await copyPhoneText(amount,()=>safe()&&modal.open)?'Total copiado para revisar e colar no campo de valor do card.':'Valor para copiar — '+amount;
  });
 }
 const fields=[['Empresa','company'],['CNPJ ou CPF','tax'],['Representante','contact'],['Endereço','address']];
 function client(){
  const panel=el('article',undefined,body);
  el('small','Confira os dados antes de copiar. Os campos vazios não são preenchidos por suposição.',panel);
  for(const [label,k] of fields){
   const row=el('div',undefined,panel,'row');field(row,label,v,k);
   button(row,'Copiar',async()=>{if(!v[k].trim())throw Error('Preencha o campo.');status.textContent=await copyPhoneText(v[k],()=>safe()&&modal.open)?'Copiado.':'Use Ctrl+C.';});
  }
 }
 function documents(invoice){
  const a=saleCalc(v),bills=salePlan(v,a.total);
  const identification=fields.filter(([,k])=>v[k].trim()).map(([label,k])=>label+' — '+v[k].trim()).join('\n');
  const scope=[...a.items,v.notes.trim()].filter(Boolean).join('\n');
  const due=b=>b.label+(b.date?' · '+saleBR(b.date):'')+' · '+saleMoney(b.cents);
  const text=['Minuta comercial · oportunidade #'+r.id,identification||'Empresa a conferir', 'Serviços contratados',scope,
   'Vigência — '+(v.term.trim()||'a definir'),'Subtotal '+saleMoney(a.gross)+' · Desconto '+saleMoney(a.discount),
   'Valor contratado '+saleMoney(a.total),'Pagamento — '+(v.method.trim()||'a definir'),...bills.map(due),
   ...(v.mode==='half'?['A documentação será entregue somente após a confirmação do segundo pagamento e a quitação integral do valor contratado.']:['A documentação será entregue somente após a confirmação da quitação integral do valor contratado.'])].join('\n');
  el('small',invoice?'Rascunhos para conferência. Confira as cobranças existentes antes de emitir no CRM.':'Use este escopo no modelo de contrato aprovado pela empresa. Confirme dados e cláusulas antes de assinar.',body);
  button(body,'Acompanhar pagamentos',()=>show(5));
  if(!invoice){
   const box=el('article',undefined,body);el('pre',text,box);
   const bar=el('div',undefined,box,'row');copy(bar,'Copiar minuta',text);copy(bar,'Copiar escopo',scope);
   button(bar,'Ver faturas',()=>show(2),'primary');return;
  }
  const summary=v.lines.map(l=>l.qty+' × '+norm(l.name)).join(', ');
  const descriptions=bills.map(b=>[v.company.trim()||'Empresa a conferir','Oportunidade #'+r.id,due(b),v.method.trim(),summary,v.notes.trim(),v.term.trim()?'Vigência — '+v.term.trim():''].filter(Boolean).join('\n'));
  copy(body,'Copiar todas as cobranças',descriptions.join('\n\n'));
  bills.forEach((b,i)=>{
   const box=el('article',undefined,body);el('strong',due(b),box);
   const detail=el('details',undefined,box);el('summary','Descrição',detail);el('pre',descriptions[i],detail);
   const bar=el('div',undefined,box,'row');
   copy(bar,'Copiar descrição',descriptions[i]);copy(bar,'Valor',saleDecimal(b.cents));if(b.date)copy(bar,'Vencimento',saleBR(b.date));
  });
 }
 function receipts(){
  const key=receiptKey(ctx);
  totalBar.textContent='Controle manual deste card · salvo apenas neste navegador';
  el('small','Confira cada recebimento integral no financeiro antes de confirmar. Este aviso não bloqueia envios nem registra baixas no CRM.',body);
  if(!key){el('p','Usuário não identificado. Confira os pagamentos no financeiro antes de liberar documentos.',body);return;}
  const x=readReceipts(key),snapshot=localStorage.getItem(key);
  function save(next){
   if(key!==receiptKey(ctx)||snapshot!==localStorage.getItem(key))throw Error('Controle alterado. Reabra Recebimentos.');
   if(next)localStorage.setItem(key,JSON.stringify(next));else localStorage.removeItem(key);
   receiptBadge(ctx,h);show(5);
  }
  if(x){
   const box=el('article',undefined,body);
   el('b',receiptSummary(x),box);
   el('p','Total acompanhado '+saleMoney(x.amounts.reduce((s,n)=>s+n,0)),box);
   x.amounts.forEach((n,i)=>{
    const label=x.mode==='half'?(i?'Conclusão':'Contratação'):x.mode==='cash'?'À vista':x.entry&&!i?'Entrada':'Parcela '+(i+1-Number(x.entry));
    const row=el('div',undefined,box,'row'),desc=label+' · '+saleMoney(n);
    el('span',desc+' · '+(x.paid[i]?'Confirmado':'Pendente'),row);
    button(row,x.paid[i]?'Desfazer confirmação':'Confirmar recebimento',()=>{
     if(!confirm((x.paid[i]?'Desfazer a confirmação local?':'Conferiu o pagamento integral no financeiro?')+' '+desc))return;
     save({...x,paid:x.paid.map((p,j)=>i===j?!p:p)});
    });
   });
   button(box,'Excluir controle local',()=>{if(confirm('Excluir o acompanhamento e todas as confirmações locais deste card?'))save(null);});
  }
  if(!v.lines.length){
   if(!x)el('p','Adicione os serviços e escolha o pagamento para iniciar o controle.',body);
   return;
  }
  const plan=el('article',undefined,body);
  el('b','Venda em preparação',plan);
  let bills;
  try{bills=salePlan(v,saleCalc(v).total);}catch(e){el('p',e.message,plan);return;}
  bills.forEach(b=>el('p',b.label+' · '+saleMoney(b.cents),plan));
  if(x)el('small','O controle acima é independente deste rascunho. Substituir zera as confirmações anteriores.',plan);
  button(plan,x?'Substituir controle':'Iniciar controle',()=>{
   if(x&&!confirm('Substituir o plano e zerar todas as confirmações deste card?'))return;
   save({mode:v.mode,entry:bills[0].label==='Entrada',amounts:bills.map(b=>b.cents),paid:bills.map(()=>false)});
  },'primary');
 }
 function show(i){
  if(dirty&&i!==4)throw Error('Salve os preços antes de sair da tabela.');
  [...nav.children].forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
  body.replaceChildren();total();
  try{[services,()=>documents(false),()=>documents(true),client,catalog,receipts][i]();}
  catch(e){el('p',e.message,body);button(body,'Revisar serviços',()=>show(0));}
  modal.scrollTop=0;
 }
 tabs.forEach((t,i)=>button(nav,t,()=>show(i)));
 const dismiss=()=>{if(!dirty||confirm('Fechar sem salvar as mudanças na tabela pessoal?'))modal.close();};
 close.onclick=dismiss;modal.oncancel=e=>{e.preventDefault();dismiss();};
 const guard=setInterval(()=>{if(!document.hidden&&!safe())modal.close();},350);
 const refresh=e=>{
  const k=storageKey(e);if(!k||k===receiptKey(ctx)){
   if(!safe()){modal.close();return;}
   if(nav.children[5].getAttribute('aria-pressed')==='true')show(5);
  }
 };
 window.addEventListener('storage',refresh);
 modal.onclose=()=>{window.removeEventListener('storage',refresh);clearInterval(guard);modal.remove();};
 show(initial);modal.showModal();
}

const messageDrafts=new Map();
function messageControls(h,mk,initial){
 const draftKey=initial.p+':'+initial.r.id;
 const toggle=h.querySelector('.sr-templates');
 const box=el('div',undefined,h,'sr-message');box.hidden=true;
 const menu=el('select',undefined,box);menu.setAttribute('aria-label','Modelo de mensagem');
 for(const [key,[title]] of Object.entries(CARD_TEMPLATES))menu.add(new Option(title,key));
 const copy=mk('Copiar mensagem','sr-copy',box),custom=mk('Personalizar','sr-personalize',box);
 const hint=el('span','',box,'sr-copy-info');hint.setAttribute('role','status');
 const area=el('textarea',undefined,box);area.rows=3;area.maxLength=1500;area.autocomplete='off';area.setAttribute('aria-label','Mensagem para copiar');
 const details=el('div',undefined,box,'sr-personal');details.hidden=true;
 const input=(label,type='text')=>{
  const e=el('input',undefined,details);e.type=type;e.placeholder=label;e.autocomplete='off';
  e.setAttribute('aria-label',label);e.maxLength=70;return e;
 };
 const contact=input('Nome do contato'),service=input('Serviço'),date=input('Data de referência','date');
 const apply=mk('Aplicar ao modelo','sr-apply',details);
 custom.onclick=()=>{
  details.hidden=!details.hidden;custom.setAttribute('aria-expanded',String(!details.hidden));
  if(!details.hidden){
   const opp=window.crm360CenterState?.bootstrap?.opportunity;
   if(String(opp?.id)===initial.r.id&&String(opp?.pipeline_id)===initial.p){
    if(!contact.value&&typeof opp.contact_firstname==='string')contact.value=norm(opp.contact_firstname).slice(0,60);
    if(!service.value&&typeof opp.service_name==='string')service.value=norm(opp.service_name).slice(0,70);
   }
  }
 };
 let selected='',copied='',copying=false;
 function refresh(){
  const changed=!!area.value.trim()&&area.value!==CARD_TEMPLATES[selected]?.[1]&&area.value!==copied;
  box.dataset.edited=changed?'yes':'no';
  if(changed)messageDrafts.set(draftKey,{selected,text:area.value});else messageDrafts.delete(draftKey);
  toggle.textContent=changed?'Mensagens · editada':'Mensagens';
  copy.disabled=copying||!area.value.trim();
  hint.textContent=copying?'Copiando…':area.value&&area.value===copied?'Copiada. Cole e envie manualmente.':changed?'Editada e não copiada. Disponível até recarregar a página.':'Apenas copia. Não envia nem registra.';
 }
 apply.onclick=()=>{
  const name=norm(contact.value),subject=norm(service.value),when=date.value;
  if(!name&&!subject&&!when){hint.textContent='Informe pelo menos um dado para personalizar.';return;}
  if(box.dataset.edited==='yes'&&!confirm('Aplicar os dados ao modelo e substituir a edição?'))return;
  const greeting='Olá'+(name?', '+name:'')+'! '+ME_HELLO;
  const reference=[subject,when?when.split('-').reverse().join('/'):''].filter(Boolean).join(' · ');
  area.value=CARD_TEMPLATES[selected][1].replace('Olá! '+ME_HELLO,()=>greeting+(reference?'\n'+reference+'\n':''));
  details.hidden=true;custom.setAttribute('aria-expanded','false');refresh();
 };
 function pick(key){selected=menu.value=key;area.value=CARD_TEMPLATES[key][1];copied='';refresh();}
 menu.onchange=()=>{
  if(box.dataset.edited==='yes'&&!confirm('Substituir o texto que você editou?')){menu.value=selected;return;}
  pick(menu.value);
 };
 area.oninput=refresh;
 const draft=messageDrafts.get(draftKey);
 if(draft){selected=menu.value=draft.selected;area.value=draft.text;refresh();}
 toggle.onclick=e=>{
  if(!cardMatches(initial,h)||cardMoving||resultRunning||scanning||busy)return;
  if(!selected)pick(suggestedTemplate(initial,resultGet(initial.p,initial.r.id)));
  box.hidden=!box.hidden;e.currentTarget.setAttribute('aria-expanded',String(!box.hidden));
 };
 copy.onclick=async()=>{
  const text=area.value;
  if(copying||!text.trim()||!cardMatches(initial,h)||hasOtherModal()||document.hidden||scanning||busy)return;
  copying=true;refresh();let ok=false;
  try{ok=await copyPhoneText(text,()=>cardMatches(initial,h)&&area.value===text&&!document.hidden);}
  finally{copying=false;copy.disabled=!area.value.trim();}
  if(!cardMatches(initial,h)||area.value!==text)return;
  if(ok)copied=text;refresh();
  if(!ok){area.select();hint.textContent='Use Ctrl+C para copiar o texto selecionado.';}
 };
}
// Somente os IDs marcados por Caio, na ordem de seleção desta aba. Nenhum avanço em segundo plano.
// Posição de navegação, sem dados de clientes. A retomada nunca registra um atendimento.
const ROUND_TTL=12*60*60*1000;
const roundKey=p=>'sphubs-marcados-v077-'+p;
let cardRound=null,cardMoving=false;
function validRound(q,p){
 const age=Date.now()-q?.startedAt;
 return !!q&&q.p===p&&!!DEFAULTS[p]&&Number.isSafeInteger(q.startedAt)&&age>=0&&age<ROUND_TTL&&
  Array.isArray(q.keys)&&q.keys.length>0&&q.keys.length<=BOARD_MAX&&q.keys.every(k=>typeof k==='string'&&/^[1-9]\d{0,18}$/.test(k))&&
  new Set(q.keys).size===q.keys.length&&Number.isInteger(q.i)&&q.i>=-1&&q.i<q.keys.length&&
  (q.failed==null?q.i>=0:Number.isInteger(q.failed)&&q.failed>q.i&&q.failed<q.keys.length);
}
function clearRound(p){
 if(cardRound?.p===p)cardRound=null;
 try{sessionStorage.removeItem(roundKey(p));}catch{}
}
function storedRound(p){
 if(!DEFAULTS[p])return null;
 if(validRound(cardRound,p))return cardRound;
 try{
  const q=JSON.parse(sessionStorage.getItem(roundKey(p))||'null');
  if(validRound(q,p))return q;
  if(q||cardRound?.p===p)clearRound(p);
 }catch{clearRound(p);}
 return null;
}
function rememberRound(q){
 const {p,keys,i,startedAt,failed=null}=q;
 if(!validRound(q,p))throw Error('Rodada vencida. Confira as marcações.');
 cardRound={p,keys:[...keys],i,startedAt,failed};
 try{sessionStorage.setItem(roundKey(p),JSON.stringify(cardRound));}
 catch{say('Rodada disponível apenas até recarregar esta página.');}
}
function sameMarks(round){
 return round.p===boardPid&&activePipeline()===round.p&&round.keys.length===boardSelection.size&&[...boardSelection].every((k,i)=>round.keys[i]===k);
}
function currentRound(ctx){
 return validRound(cardRound,ctx.p)&&cardRound.keys[cardRound.i]===ctx.r.id&&sameMarks(cardRound)?cardRound:null;
}
function roundOptions(){
 const p=activePipeline(),q=storedRound(p);
 if(q&&boardSelection.size&&!sameMarks(q))clearRound(p);
 const show=!!q&&(!boardSelection.size||sameMarks(q));
 const i=show?(q.failed??q.i+1):0,available=show&&i<q.keys.length;
 boardContinue.hidden=!available;boardSkip.hidden=!available||q.failed==null||i+1>=q.keys.length;
 boardAttend.hidden=show;boardRestart.hidden=!show;
 if(show){
  boardContinue.textContent=(q.failed!=null?'Tentar de novo · ':'Continuar do ')+'#'+(q.keys[i]||'')+' ('+(i+1)+' de '+q.keys.length+')';
  boardRestart.textContent='Recomeçar do #'+q.keys[0];
  boardContinue.disabled=boardRestart.disabled=boardSkip.disabled=scanning||busy||cardMoving;
  boardClear.disabled=scanning||busy||cardMoving;
 }
}
async function resumeMarked(action){
 ensureBoardIdle();
 const p=activePipeline(),q=storedRound(p);
 if(!q||cardMoving||boardSelection.size&&!sameMarks(q))throw Error('Rodada vencida ou seleção alterada.');
 const i=action==='restart'?0:action==='skip'?q.failed+1:(q.failed??q.i+1);
 if(!q.keys[i]||action==='skip'&&q.failed==null)throw Error('Confira a posição da rodada.');
 if(!boardSelection.size){
  boardPid=p;boardMode=true;
  for(const k of q.keys)boardSelection.add(k);
  cardRound=q;scan();syncBoardMarks();
 }
 const round=action==='restart'?{p,keys:q.keys,i:-1,startedAt:Date.now()}:q;
 await moveMarked(round,null,i);
}
function checkCardDrafts(ctx){
 if(resultPending||resultResumeOpen||completionPreview)throw Error('Termine ou cancele a prévia antes de avançar.');
 checkAdvanceDrafts(ctx);
}
function checkMessageDraft(ctx){
 const host=one(quickSelector,ctx.d);
 if(host?.querySelector('.sr-message[data-edited=yes]'))throw Error('Copie a mensagem editada antes de avançar.');
}
function checkAdvanceDrafts(ctx){
 checkMessageDraft(ctx);
 const host=one(quickSelector,ctx.d);
 if(host?.dataset.edited==='yes')throw Error('Há edições em Mais. Confira o card antes de sair pelo CRM.');
}
// Só a navegação aceita uma espera curta pela trava. Gravações continuam sem fila.
async function waitMarked(r,from,round,lock){
 const end=performance.now()+20000;
 let shell=null,form=null,since=0;
 while(performance.now()<end){
  if(document.hidden||!sameMarks(round)||scanning||busy)throw Error('Aba, seleção ou operação mudou.');
  const state=window.crm360CenterState;
  if(hasOtherModal()||rescheduleUnsavedPresent()||state?.pendingUnsavedAction||state?.sessionExpired||state?.centerConfirmOpen)throw Error('Resolva a janela ou confirmação do CRM antes de continuar.');
  const d=drawer(),ids=d?drawerIdentity(d):[];
  if(ids.length>1||ids.length===1&&ids[0]!==r.id&&ids[0]!==from?.r.id)throw Error('O CRM abriu outro card. Confira manualmente.');
  const current=ids[0]===r.id&&String(state?.oppId)===r.id&&one('#crm360-occ-interaction-form',d);
  // O avanço já detém a trava exclusiva. Reutilize-a só no destino confirmado.
  const alerts=all('#crm360-overdue-commitment-dialog,.crm360-overdue-commitment-dialog').filter(alertVisible);
  if(current&&alerts.length===1&&!state.processing&&!state.saving&&silentModule.enabled){
   await silentModule.duringMove(lock);
  }
  if(current&&!alerts.length&&!state.processing&&!state.saving&&readyCard(r)){
   if(shell!==d||form!==current){shell=d;form=current;since=performance.now();}
   if(performance.now()-since>=90){
    const n=rescheduleNative(d,r,true);
    if(!rescheduleFormClean(n,d))throw Error('Há uma edição no card aberto. Confira antes de continuar.');
    if(!liveCard(r))throw Error('Card de destino ausente ou duplicado.');
    assertCardFree(round.p,r.id);return;
   }
  }else{shell=form=null;}
  await domSettle(form?95:250);
 }
 throw Error('Abertura de #'+r.id+' não confirmada em 20 s. Confira o card e os avisos do CRM.');
}
async function moveMarked(round,from=null,i=round.i+1){
 if(cardMoving)throw Error('Aguarde a abertura do card.');
 const r={id:round.keys[i]},p=round.p;
 if(!r.id)throw Error('Fim dos marcados.');
 cardMoving=true;
 let attempted=false;
 try{
  await executionLock(async lock=>{
   if(document.hidden||scanning||busy||resultRunning||followRunning||quickRunning||hasOtherModal()||alertDialogs().length||rescheduleUnsavedPresent()||!sameMarks(round))throw Error('Seleção, janela ou operação mudou. Confira o Kanban.');
   const issue=compatibilityProblem();if(issue)throw Error(issue);
   if(from){
    if(!validRound(round,p)||cardRound!==round||![round.keys[round.i],round.keys[round.failed]].includes(from.r.id)||verifyDrawer(from.r)!==from.d)throw Error('Card de origem mudou.');
    checkCardDrafts(from);assertCardFree(p,from.r.id);
    mutationContext(from.d,from.r,stageOf(from.d),{pipeline:p,allowOther:true});
   }else if(drawer()||window.crm360CenterState?.open)throw Error('Feche o card atual antes de iniciar.');
   attempted=true;
   const card=liveMarkMap().get(r.id),link=liveCard(r);
   if(!card||!link||!card.contains(link))throw Error('Card #'+r.id+' ausente ou duplicado. Confira a seleção.');
   assertCardFree(p,r.id);
   // O destino já aberto após falha é apenas conferido, nunca reaberto.
   if(from?.r.id!==r.id)link.click();
   await waitMarked(r,from,round,lock);
   rememberRound({...round,i,failed:null});resultMsg=null;
  },3000);
 }catch(e){
  if(attempted&&sameMarks(round)&&Date.now()-round.startedAt<ROUND_TTL)rememberRound({...round,failed:i});
  throw e;
 }finally{
  cardMoving=false;boardAttend.disabled=!boardSelection.size||scanning||busy;
  roundOptions();quickSync();
 }
}
async function startMarked(){
 const keys=[...checkedBoardSelection()];
 await moveMarked({p:boardPid,keys,i:-1,startedAt:Date.now()});
}
async function nextMarked(round,ctx,saved=false,index=round.i+1){
 try{await moveMarked(round,ctx,index);}
 catch(e){
  const text=(saved?'Atendimento confirmado. Não repita. ':'')+'Sem avanço confirmado. '+e.message;
  say(text);const live=quickContext();
  if(live)resultMsg={p:live.p,id:live.r.id,kind:'error',text};
  quickSync();
 }
}
const RESULT_KEY='sphubs-resultados-v070';
const RESULT_LABEL={aguardando:'Aguardando retorno',retomar:'Retomar em',perdido:'Perdido',cadencia:'Retomada da cadência',...Object.fromEntries(Object.entries(CARD_RESULTS).map(([key,v])=>[key,v.label]))};
const RESULT_WAIT_NOTE='Aguardando retorno do cliente para continuidade do atendimento.';
const resultResumeNote=date=>'Cliente pediu retorno em '+date.split('-').reverse().slice(0,2).join('/')+'. Retomar o atendimento nessa data.';
let resultPending=null,resultResumeOpen=null,resultMsg=null,resultRunning=false,resultLostWatch=null,quickMoreOpen=false;
function resultAll(){const v=read(localStorage,RESULT_KEY),limit=followDate(-45),out={};for(const [p,m] of Object.entries(v||{})){if(!DEFAULTS[p]||!m||typeof m!=='object')continue;for(const [k,e] of Object.entries(m)){if(!/^\d+$/.test(k)||!e||!/^\d{4}-\d{2}-\d{2}$/.test(e.day||'')||e.day<limit)continue;(out[p]||(out[p]={}))[k]={day:e.day,slot:/^\d{4}-\d{2}-\d{2} ([01]\d|2[0-3]):[0-5]\d$/.test(e.slot||'')?e.slot:'',misses:Number.isInteger(e.misses)&&e.misses>0?Math.min(e.misses,3):0,attended:e.attended??(e.result!=='perdido'),result:Object.hasOwn(RESULT_LABEL,e.result)?e.result:null,until:/^\d{4}-\d{2}-\d{2}$/.test(e.until||'')?e.until:'',set:/^\d{4}-\d{2}-\d{2}$/.test(e.set||'')?e.set:''};}}return out;}
// resultAll() devolve uma cópia para quem vai gravar; resultNow() é só para consultar e não relê o que não mudou.
const resultNow=storedOnce([RESULT_KEY],resultAll);
function resultGet(p,k){return resultNow()[p]?.[k]||null;}
function resultSave(v,deferHidden=false){
 try{persistChecked(localStorage,RESULT_KEY,v);}
 catch{say('Não foi possível salvar o resultado local. Confira o card sem repetir o atendimento.');return false;}
 if(currentTab==='day'&&(!deferHidden||!body.hidden))dayRender();
 return true;
}
// Salva o resultado junto com o atendimento conferido, ainda sob a trava entre abas.
function resultTouch(p,k,outcome=null){
 const kindBefore=outcome?.kind||null;
 // 0.8.11.0: incluir/adiar na cadência criando compromisso não é tentativa nem resultado; a cadência local é gravada por quem chamou.
 if(outcome&&(outcome.kind==='cad_incluir'||outcome.kind==='cad_adiar'))outcome={...outcome,kind:null,cad:null};
 const v=resultAll(),day=followDate(0),result=outcome?.kind||null;
 (v[p]||(v[p]={}))[k]={day,attended:true,result,slot:outcome?.date?outcome.date+' '+outcome.time:'',misses:result==='sem_resposta'?Math.min(3,(v[p]?.[k]?.misses||0)+1):0,until:result==='retomar'?outcome.date:'',set:result?day:''};
 const saved=resultSave(v,true);
 if(saved&&outcome?.cad){try{if(!cadAdvance(p,k,outcome.cad,outcome.date))say('Atendimento conferido. A cadência deste card mudou em outra aba; confira a tentativa no card.');}catch(e){say('Atendimento conferido. '+e.message);}}
 // 0.9.3.0: histórico comercial depois do resultado salvo. Não é aguardado e não muda o retorno.
 if(saved)evFromResult(p,k,outcome,kindBefore);
 return saved;
}
function resultStamp(p,k){return JSON.stringify([followDate(0),resultGet(p,k)]);}
function resultSet(p,k,result,until=''){const v=resultAll(),old=v[p]?.[k];(v[p]||(v[p]={}))[k]={day:old?.day||followDate(0),slot:result==='retomar'?'':old?.slot||'',attended:old?.attended===true,result,misses:result==='sem_resposta'?old?.misses||1:0,until,set:followDate(0)};if(!resultSave(v,result!=='perdido'))throw Error('Resultado local não salvo. Confira sem repetir.');}
const dm=s=>s?s.slice(8,10)+'/'+s.slice(5,7):'';
function resultStatusText(rec){if(!rec)return 'Sem resultado registrado pelo gerenciador.';const today=followDate(0);
 if(!rec.result)return rec.day===today?'Atendido hoje · falta classificar.':'Atendido em '+dm(rec.day)+' · sem resultado (conta como Aguardando retorno).';
 if(rec.result==='retomar')return 'Retomar em '+dm(rec.until)+' (definido em '+dm(rec.set)+').';
 return RESULT_LABEL[rec.result]+' desde '+dm(rec.set||rec.day)+'.';}
function resultStageText(d){try{const b=one('header .crm360-center-status-btn.is-active[data-status]',d);return b&&alertVisible(b)?fold(b.innerText):'';}catch{return '';}}
// Prévia (nada gravado aqui). mode: register = novo atendimento com resultado; label = só marca no gerenciador; reschedule = só muda o prazo.
// Prazos relativos dos atalhos: pulam sábado, domingo e feriado nacional de data fixa. Não altera o calendário global nem datas digitadas.
function quickDay(days){
 let date=followDate(days);
 while(rbOff(date))date=rbAddDays(date,1);
 return date;
}
function quickSlot(ctx,date,exact){
 const {p,r}=ctx;
 const dates=new Map(),used=new Set();
 for(const [k,card] of liveMarkMap()){
  if(k===r.id)continue;
  const slot=(card.dataset.nextDueAt||'').replace('T',' ').slice(0,16);
  if(!validDay(slot.slice(0,10)))continue;
  dates.set(k,slot.slice(0,10));used.add(slot);
 }
 for(const [k,item] of Object.entries(rbLedger()[p]||{}))if(k!==r.id&&!dates.has(k))dates.set(k,item.day);
 for(const [k,item] of Object.entries(resultNow()[p]||{})){
  if(k===r.id||!item.slot||dates.has(k)||item.slot.slice(0,10)<followDate(0))continue;
  dates.set(k,item.slot.slice(0,10));used.add(item.slot);
 }
 const limit=followDate(FOLLOW_MAX_DAYS);
 if(!validDay(date)||date<followDate(1)||date>limit)return null;
 for(let day=date;day<=limit;day=rbAddDays(day,1)){
  if(exact&&day!==date)break;
  if(exact?rbWeekend(day):rbOff(day))continue;
  for(let minutes=540;minutes<1080;minutes+=15){
   const time=String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
   if(!used.has(day+' '+time))return {date:day,time};
  }
 }
 return null;
}
function resultPreview(ctx,kind,date,swap=false){
 const prev=buildPreview(ctx,kind,date,swap);
 return {...prev,stamp:resultStamp(ctx.p,ctx.r.id)};
}
function buildPreview(ctx,kind,date,swap){
 const {d,r,p}=ctx,rec=resultGet(p,r.id),attended=rec?.attended&&rec.day===followDate(0);
 if(kind==='retomar'&&(!validDay(date)||rbWeekend(date)))return {p,id:r.id,kind,ok:false,text:'Escolha um dia de segunda a sexta para o retorno.'};
 if(kind==='perdido'){const b=one('header .crm360-occ-mark-lost[data-id]',d);if(!b||!visible(b)||b.disabled||id(b.getAttribute('data-id'))!==r.id)return {p,id:r.id,kind,ok:false,text:'Botão de perda do CRM não encontrado neste card.'};
  return {p,id:r.id,kind,mode:'native',stage:stageOf(d),ok:true,text:'Abre o formulário de perda do próprio CRM. Você escolhe o motivo e confirma lá. O resultado só é marcado quando o CRM mostrar o card como perdido.'+nativeDateWarning()};}
 let cad=null;
 if(kind==='cadencia'){const c=cadPlan(p,r.id,date);if(!c.ok)return {p,id:r.id,kind,ok:false,text:c.text};cad=c.cad;date=c.date;}
 if(kind==='cad_adiar'){const c=cadGet(p,r.id);if(!c||c.st!=='ativa')return {p,id:r.id,kind,ok:false,text:'Card fora de cadência.'};if(!validDay(date)||rbOff(date))return {p,id:r.id,kind,ok:false,text:'Escolha um dia útil.'};const P=cadCfg()[c.c];cad={c:c.c,n:c.n,total:P.passos.length,ch:'note',note:'Cadência · '+P.nome+' · tentativa '+Math.min(c.n+1,P.passos.length)+'/'+P.passos.length+' adiada. '+cadNextLine(c.c,c.n)};}
 if(kind==='cad_incluir'){const c=cadDraft;if(!c||c.p!==p||c.id!==r.id||c.next!==date)return {p,id:r.id,kind,ok:false,text:'Confira a cadência e a data.'};if(cadGet(p,r.id)?.st==='ativa')return {p,id:r.id,kind,ok:false,text:'Card já está em cadência.'};const P=cadCfg()[c.c];cad={c:c.c,n:c.n,start:c.start,last:c.last,total:P.passos.length,ch:'note',note:(c.n?'Retomada '+c.n+'/'+P.passos.length+' · '+P.nome+' · incluído na cadência (tentativa '+c.n+' feita em '+dm(c.last)+'). ':'Cadência · '+P.nome+' · incluído na cadência. ')+cadNextLine(c.c,c.n)};}
 if(kind==='cadencia'&&rbOff(date))return {p,id:r.id,kind,ok:false,text:'Escolha um dia útil.'};
 const preset=Object.hasOwn(CARD_RESULTS,kind)?CARD_RESULTS[kind]:null;
 if((preset||kind==='aguardando')&&attended){
  const stage=stageOf(d);
  if(ownerOf(d)!=='mine'||!stage||!isOpenOpportunity(d)||!noDraft(d)||hasOtherModal())return {p,id:r.id,kind,ok:false,text:'Confira o responsável, o estado do card e os rascunhos no CRM.'};
  return {p,id:r.id,kind,mode:'label',stage,ok:true,text:'#'+r.id+' já foi atendido hoje. Marcar “'+RESULT_LABEL[kind]+'” só no gerenciador, sem novo registro ou alteração do prazo no CRM.'};
 }
 let fresh=false;
 if((kind==='retomar'||kind==='cadencia')&&attended||kind==='cad_adiar'||kind==='cad_incluir'){let t=null;try{t=scheduleTarget(d,r);}catch(e){return {p,id:r.id,kind,ok:false,text:e.message};}fresh=t.mode==='new'||kind==='cad_incluir'&&t.others===0;}
 // 0.8.11.2: incluir na cadência com um compromisso conclui o atual e registra o novo com a nota da cadência (caminho do atendimento). Só com várias atividades reagenda a próxima ação.
 if(!fresh&&((kind==='retomar'||kind==='cadencia')&&attended||kind==='cad_adiar'||kind==='cad_incluir')){let a=null,others=0;try{const t=scheduleTarget(d,r);a=t.task;others=t.others;}catch(e){return {p,id:r.id,kind,ok:false,text:e.message};}const time=a.due.slice(11);if(!followValid(date,time))return {p,id:r.id,kind,ok:false,text:'Escolha uma data futura.'};if(a.due===date+' '+time)return {p,id:r.id,kind,ok:false,text:'O compromisso já está nesse prazo.'};
  const why=kind==='cad_incluir'?', sem novo atendimento. Inclui na cadência '+cadCfg()[cad.c].nome+(cad.n?' com a tentativa '+cad.n+' feita em '+dm(cad.last):'')+'; a tentativa '+(cad.n+1)+' fica nessa data.':kind==='cad_adiar'?', sem novo atendimento. A tentativa da cadência passa para essa data.':kind==='cadencia'?', sem novo atendimento (o de hoje já foi registrado). Conta como a tentativa '+cad.n+' de '+cad.total+' só no Gerenciador.':', sem novo atendimento (o de hoje já foi registrado).';
  const memo=cad?.note||'';
  return {p,id:r.id,kind,stage:stageOf(d),mode:'reschedule',ok:true,date,time,task:a,cad,memo,many:others>0,text:'Muda o compromisso pendente de '+dm(a.due.slice(0,10))+' para '+dm(date)+' às '+time+why+(others?' As outras '+others+' atividades pendentes ficam como estão.':'')+(memo?' Observação no CRM: “'+memo+'”':'')};}
 if(!preset&&!['retomar','aguardando','cadencia','cad_adiar','cad_incluir'].includes(kind))return {p,id:r.id,kind,ok:false,text:'Resultado inválido.'};
 const channel=cad?.ch||preset?.channel||'whatsapp',days=kind==='sem_resposta'?(rec?.misses>=2?3:1):5;
 const hasFuture=liveState(r)==='ok',keep=hasFuture&&!swap&&!['retomar','cadencia','cad_adiar','cad_incluir'].includes(kind);
 const slot=currentSlot(d),requested=date||quickDay(days);
 const choice=keep?{date:slot.slice(0,10),time:slot.slice(11)}:quickSlot(ctx,requested,kind==='retomar');
 if(!choice){
  // 0.9.5.2: diz o motivo em vez de um aviso genérico (data antes de amanhã, inválida ou dia lotado pelo limite diário).
  const why=!validDay(requested)?'Data inválida. Escolha a data de novo.':requested<followDate(1)?'A data precisa ser a partir de amanhã ('+dm(followDate(1))+'). Escolha outra data.':kind==='retomar'?'Sem horário livre em '+dm(requested)+' (limite diário do Lote atingido ou horários das 09:00 às 17:45 ocupados). Escolha outra data.':'Sem horário disponível a partir de '+dm(requested)+'. Revise o limite diário ou escolha outra data.';
  return {p,id:r.id,kind,ok:false,text:why};
 }
 const {date:dt,time}=choice;
 const note=cad?.note||preset?.note||(kind==='retomar'?resultResumeNote(dt):RESULT_WAIT_NOTE);
 let plan;try{plan=followPlan(d,r,dt,time,note,true,channel,keep);}catch{return {p,id:r.id,kind,ok:false,text:'Aguardando controles do CRM.'};}
 if(!plan.ok)return {p,id:r.id,kind,ok:false,text:plan.reason};
 const old=plan.oldTask;
 if(keep)return {p,id:r.id,kind,mode:'register',ok:true,date:dt,time,note,plan,channel,stage:stageOf(d),keep:true,swap:false,
  text:'#'+r.id+' · '+QUICK_CHANNELS[channel].label+' · “'+note+'” Mantém o retorno de '+dm(dt)+' às '+time+' (#'+old.key+'). Registra só o contato.'};
 const detail=old?(hasFuture?' Substitui o compromisso FUTURO de ':' Após conferência, conclui o compromisso de ')+old.due+' (#'+old.key+').':'';
 if(hasFuture&&old.due===dt+' '+time)return {p,id:r.id,kind,mode:'register',ok:false,requested,hasFuture,swap,text:'O retorno já está neste horário. Mantenha a atividade ou escolha outro prazo.'};
 return {p,id:r.id,kind,mode:'register',ok:true,date:dt,time,note,plan,channel,keep:false,swap,requested,hasFuture,stage:stageOf(d),cad,text:'#'+r.id+' · '+QUICK_CHANNELS[channel].label+' · “'+note+'” '+((kind==='cad_incluir'||kind==='cad_adiar')&&!old?'Card sem compromisso: cria o compromisso da tentativa '+Math.min(cad.n+1,cad.total)+' em ':kind==='cad_incluir'?'Novo compromisso da tentativa '+Math.min(cad.n+1,cad.total)+' em ':cad?(cad.n<cad.total?'Próxima tentativa em ':'Conferência final em '):'Retorno em ')+dm(dt)+' às '+time+'.'+detail};
}
async function resultConfirm(ctx,prev){
 const {r,p}=ctx;if(cardMoving||resultRunning||scanning||busy||followRunning||quickRunning)throw Error('Aguarde a operação atual.');assertCardFree(p,r.id);
 checkMessageDraft(ctx);
 const live=quickContext();
 if(!live||live.d!==ctx.d||live.p!==p||live.r.id!==r.id)throw Error('Card mudou. Revise a prévia.');
 const fresh=resultPreview(live,prev.kind,prev.requested||prev.date,prev.swap);if(fresh.keep!==prev.keep||fresh.stamp!==prev.stamp||activePipeline()!==p||fresh.id!==r.id||prev.id!==r.id||prev.p!==p||prev.stage!==fresh.stage||prev.task&&(!fresh.task||!taskSame(prev.task,fresh.task))||prev.plan&&!sameFollowPlan(prev.plan,fresh.plan)||!fresh.ok||fresh.mode!==prev.mode||fresh.text!==prev.text)throw Error(fresh.ok?'O card mudou desde a prévia. Confira de novo.':fresh.text);
 resultRunning=true;resultPending=null;resultResumeOpen=null;resultMsg=null;quickSync();
 try{
  if(prev.mode==='label'){
   await executionLock(async()=>{
    assertCardFree(p,r.id);
    if(resultStamp(p,r.id)!==prev.stamp)throw Error('Resultado alterado em outra aba.');
    mutationContext(ctx.d,r,prev.stage,{pipeline:p});
    resultSet(p,r.id,prev.kind);
   });
   // 0.9.3.0: só a classificação local, sem gravação no CRM: o evento fica como informado pelo usuário.
   if(EV_FROM_RESULT[prev.kind]){const [type,channel]=EV_FROM_RESULT[prev.kind];evRecord({pipe:p,opp:r.id,type,channel,status:'informado_usuario',source:'classificacao',occurredAt:null,key:followDate(0)+'.'+prev.kind});}
   resultMsg={p,id:r.id,kind:'ok',text:'Classificação local atualizada · '+RESULT_LABEL[prev.kind]+'.'+cadAutoAnswer(p,r.id,prev.kind)};return true;
  }
  else if(prev.mode==='native'){await openLoss(r,p,prev.stage);}
  else if(prev.mode==='reschedule'){rescheduleFeedback=null;const outcome=await rescheduleRun(r,p,fresh.task,fresh.date,fresh.time,prev.stage,{many:fresh.many===true,note:fresh.memo||''});const ok=outcome?.confirmed&&outcome.historyVerified;let cadOk=true;if(ok){if(prev.kind==='cadencia')cadOk=cadAdvance(p,r.id,fresh.cad,fresh.date);else if(prev.kind==='cad_adiar')cadOk=cadDefer(p,r.id,fresh.date);else if(prev.kind==='cad_incluir'){const c=fresh.cad;cadOk=!cadGet(p,r.id)||cadGet(p,r.id).st!=='ativa';if(cadOk){cadPut(p,r.id,{c:c.c,n:c.n,start:c.start,next:fresh.date,st:'ativa',fim:'',resp:null,hist:c.last?[c.last]:[],set:followDate(0)});cadDraft=null;}}else resultSet(p,r.id,'retomar',fresh.date);}resultMsg={p,id:r.id,kind:ok&&cadOk?'ok':'error',text:ok?(prev.kind==='cad_incluir'?'Incluído na cadência. Próxima fase em ':prev.kind==='cad_adiar'?'Tentativa adiada para ':prev.kind==='cadencia'?'Tentativa '+fresh.cad.n+' contada. Próxima em ':'Retomar em ')+dm(fresh.date)+': prazo conferido.'+(cadOk?'':' A cadência local não foi atualizada; confira o card.'):(rescheduleFeedback?.id===r.id?rescheduleFeedback.text:'Reagendamento não feito.')};}
  else{
   followFeedback=null;
   const ok=await followRegister(r,p,fresh.date,fresh.time,fresh.note,true,fresh.plan,fresh.channel,true,fresh);
   if(ok==='cancelled'){resultMsg={p,id:r.id,text:'Cancelado. Compromisso preservado.'};return false;}
   if(prev.kind==='cad_incluir'||prev.kind==='cad_adiar'){
    let cadOk=false;
    if(ok===true){const c=fresh.cad;if(prev.kind==='cad_incluir'){cadOk=!cadGet(p,r.id)||cadGet(p,r.id).st!=='ativa';if(cadOk){cadPut(p,r.id,{c:c.c,n:c.n,start:c.start,next:fresh.date,st:'ativa',fim:'',resp:null,hist:c.last?[c.last]:[],set:followDate(0)});cadDraft=null;}}else cadOk=cadDefer(p,r.id,fresh.date);}
    resultMsg={p,id:r.id,kind:ok&&cadOk?'ok':'error',text:ok?(prev.kind==='cad_incluir'?'Incluído na cadência. '+(fresh.plan?.oldTask?'Compromisso anterior concluído e novo criado para ':'Compromisso criado para '):'Tentativa adiada. Compromisso criado para ')+dm(fresh.date)+' e conferido.'+(cadOk?'':' A cadência local não foi atualizada; confira o card.'):(followFeedback?.id===r.id?followFeedback.text:'Registro não confirmado. Confira o card antes de repetir.')};
    return ok===true;
   }
   // 0.9.6.0: na cadência, a confirmação diz a tentativa e o próximo contato (só depois de conferido no CRM).
   if(ok===true&&prev.kind==='cadencia'&&fresh.cad){resultMsg={p,id:r.id,kind:'ok',text:'✓ Tentativa '+fresh.cad.n+' registrada sem retorno. Próximo contato agendado para '+dm(fresh.date)+' às '+fresh.time+' (conferido no CRM).'+cadAutoAnswer(p,r.id,prev.kind)};return true;}
   resultMsg={p,id:r.id,kind:ok?'ok':'error',text:ok?RESULT_LABEL[prev.kind]+' registrado e conferido.'+(fresh.keep?' Retorno mantido em ':' Retorno em ')+dm(fresh.date)+'.'+(ok===true?cadAutoAnswer(p,r.id,prev.kind):''):(followFeedback?.id===r.id?followFeedback.text:'Registro não confirmado. Confira o card antes de repetir.')};
   return ok===true;
  }
 }finally{resultRunning=false;quickSync();}
}
// 0.9.4.1: põe Conferir ganho e Preparar venda logo depois do botão Ganho do cabeçalho do CRM.
// Se o CRM redesenhar o cabeçalho, volta a pôr; se o botão Ganho sumir, os dois voltam para o menu ⋯.
function headSync(d,h){
 const head=h._head,won=one('header .crm360-occ-mark-won[data-id]',d);
 // 0.12.0.0: classList.remove regrava o atributo mesmo sem a classe. O observador do card via uma mudança e refazia tudo, ~8 vezes por segundo com o card parado.
 const menu=on=>{if(head.classList.contains('sphubs-head-menu')!==on)head.classList.toggle('sphubs-head-menu',on);};
 if(won){if(head.previousElementSibling!==won)won.after(head);menu(false);}
 else{const box=h.querySelector('.sr-menu-card');if(box&&head.parentElement!==box)box.prepend(head);menu(true);}
}
function resultSync(ctx,host){
 const {d,r,p}=ctx;let h=host.querySelector(':scope > [data-sphubs-result]');
 if(!h){h=document.createElement('div');h.dataset.sphubsResult='';h.className='sphubs-result';
  const sen=el('div','',h,'sr-sentinel');sen.hidden=true;sen.setAttribute('role','alert');
  const st=el('span','',h,'sr-state');st.setAttribute('role','status');
  const row=el('div',undefined,h,'sr-row');const lab=el('span','',row,'sr-label');
  const mk=(t,cls,parent=row)=>{const b=el('button',t,parent,cls);b.type='button';return b;};
  for(const key of ['sem_resposta','whatsapp'])mk(CARD_RESULTS[key].label,'sr-btn sr-fast').dataset.result=key;
  mk('Aguardando','sr-btn sr-wait').title='Aguardando retorno';mk('Retomar em…','sr-btn sr-resume');
  const outcomes=el('select',undefined,row,'sr-outcome');outcomes.setAttribute('aria-label','Outros resultados do atendimento');
  outcomes.add(new Option('Outros…',''));
  for(const [key,item] of Object.entries(CARD_RESULTS).slice(2))outcomes.add(new Option(item.label,key));
  mk('Mais ▸','sr-more');
  // 0.8.9.0: faixa compacta. Perdido fica na linha do resultado; o que se usa pouco vai para o menu ⋯.
  mk('Perdido…','sr-btn sr-lost');
  const dots=mk('⋯','sr-dots');dots.title='Mais ações: Adiar, Sair da cadência, Mensagens';dots.setAttribute('aria-expanded','false');dots.setAttribute('aria-label','Mais ações');
  const menu=el('div',undefined,h,'sr-menu');menu.hidden=true;
  el('div',undefined,menu,'sr-menu-cad');
  const menuCard=el('div',undefined,menu,'sr-menu-card');
  dots.onclick=()=>{menu.hidden=!menu.hidden;dots.setAttribute('aria-expanded',String(!menu.hidden));};
  menuCard.addEventListener('click',e=>{if(e.target.closest('button')){menu.hidden=true;dots.setAttribute('aria-expanded','false');}});
  const tools=el('div',undefined,h,'sr-row sr-tools');
  // 0.9.4.1: Conferir ganho e Preparar venda saem do menu ⋯ e ficam no cabeçalho do CRM, ao lado do Ganho original (headSync).
  const head=document.createElement('span');head.className='sphubs-head';head.dataset.sphubsHead='';head.dataset.card=String(r.id);head.setAttribute('role','group');head.setAttribute('aria-label','Venda pelo Gerenciador');
  const won=mk('✓ Conferir ganho','sr-won',head);won.title='Confere contrato e faturas e mostra a prévia do Ganho na faixa do Gerenciador. Só grava depois de Confirmar.';
  const sale=mk('Preparar venda','sr-sale',head);sale.title='Monta itens, pagamento e textos do contrato e das cobranças. Não grava no CRM.';sale.onclick=()=>openSale(ctx,h);
  for(const ev of ['pointerdown','mousedown','dblclick','keydown','click'])head.addEventListener(ev,e=>e.stopPropagation());
  h._head=head;
  mk('Mensagens','sr-templates',menuCard).setAttribute('aria-expanded','false');
  const badge=mk('','sr-receipt',tools);badge.hidden=true;badge.onclick=()=>openSale(ctx,h,5);
  badge.style.cssText='white-space:normal;max-width:100%;font-weight:bold';
  const count=el('span','',tools,'sr-count');count.title='Cards distintos atendidos hoje pelo gerenciador neste funil e navegador. A contagem é local e não inclui outros dispositivos.';
  const pos=el('span','',tools,'sr-position');pos.hidden=true;
  mk('Próximo marcado','sr-next',tools).hidden=true;
  mk('Tentar de novo','sr-retry',tools).hidden=true;
  mk('Pular este card','sr-skip',tools).hidden=true;
  h.insertBefore(tools,st);
  messageControls(h,mk,ctx);
  const pre=el('div',undefined,h,'sr-row sr-presets');pre.hidden=true;for(const n of [1,2,3,7,15,30]){const b=mk('+'+n+'d','sr-preset',pre);b.dataset.days=String(n);}const dt=el('input',undefined,pre);dt.type='date';dt.setAttribute('aria-label','Data para retomar');
  const cf=el('div',undefined,h,'sr-confirm');cf.hidden=true;el('span','',cf,'sr-preview');const dates=el('select',undefined,cf,'sr-delay');dates.setAttribute('aria-label','Prazo do retorno');
  mk('Trocar data','sr-swap',cf).hidden=true;
  for(const n of [1,2,3,5,7,15,30]){
   const date=quickDay(n),o=new Option('+'+n+(n===1?' dia':' dias')+' · '+dm(date),String(n));
   o.disabled=date>followDate(FOLLOW_MAX_DAYS);dates.add(o);
  }
  mk('Confirmar','sr-btn sr-ok',cf);mk('Confirmar e próximo','sr-btn sr-go',cf);mk('Cancelar','sr-cancel',cf);
  h.append(menu);
  const help=lab;
  help.title='Atalhos: 1 Não atendeu · 2 WhatsApp · 3 Proposta · 4 Negociação · F Feito, sem resposta (cadência) · P Próximo marcado · C Copiar dados do contrato. Enter confirma o botão em foco. Esc cancela a prévia.';
  lab.textContent='Resultado';for(const ev of ['pointerdown','mousedown','dblclick','keydown','click'])h.addEventListener(ev,e=>e.stopPropagation());
  const actions=host.querySelector(':scope > .sphubs-quick-actions');if(actions)host.insertBefore(h,actions);else host.append(h);
 }
 headSync(d,h);
 receiptBadge(ctx,h);
 {const sen=h.querySelector('.sr-sentinel'),t=sentinelText('card')||sentinelText('kanban');if(sen&&sen.textContent!==t){sen.textContent=t;sen.hidden=!t;}}
 const results=resultNow()[p]||{},rec=results[r.id],today=followDate(0),attended=rec?.attended&&rec.day===today;
 const total=Object.values(results).filter(x=>x.attended&&x.day===today).length;
 const count=h.querySelector('.sr-count'),tally=total+(total===1?' card atendido hoje':' cards atendidos hoje');
 if(count.textContent!==tally)count.textContent=tally;
 if(resultLostWatch)try{resultLostCheck();}catch(e){say(e.message);}
 const mine=x=>x?.p===p&&x.id===r.id;if(resultPending&&!mine(resultPending))resultPending=null;if(resultResumeOpen&&!mine(resultResumeOpen))resultResumeOpen=null;
 const running=cardMoving||resultRunning||scanning||busy||followRunning||quickRunning,blocked=cardBlocked(p,r.id);
 const st=h.querySelector('.sr-state'),lab=h.querySelector('.sr-label'),pre=h.querySelector('.sr-presets'),dt=pre.querySelector('input'),cf=h.querySelector('.sr-confirm'),pv=h.querySelector('.sr-preview'),ok=h.querySelector('.sr-ok'),cancel=h.querySelector('.sr-cancel'),more=h.querySelector('.sr-more');
 const labelText=attended?'Classificar':rec?'Atualizar':'Resultado';if(lab.textContent!==labelText)lab.textContent=labelText;
 const m=mine(resultMsg)?resultMsg:null;const text=resultRunning||followRunning?'Gravando e conferindo. Não troque de card.':blocked?(rescheduleHistoryPending(p,r.id)?RESCHEDULE_HISTORY_PENDING:'Pendência deste card · confira na aba Pendências.'):m?.text||resultStatusText(rec);
 if(st.textContent!==text)st.textContent=text;const kind=m?.kind||(rec&&!rec.result&&attended?'warn':'');if(st.dataset.kind!==kind)st.dataset.kind=kind;
 for(const b of [...h.querySelectorAll('.sr-btn:not(.sr-ok),.sr-preset'),h._head.querySelector('.sr-won')])b.disabled=running||blocked;dt.disabled=running||blocked;
 for(const b of h.querySelectorAll('.sr-btn:not(.sr-ok)'))b.classList.toggle('sr-current',!!rec?.result&&(b.dataset.result===rec.result||b.classList.contains({aguardando:'sr-wait',retomar:'sr-resume',perdido:'sr-lost'}[rec.result])));
 pre.hidden=!resultResumeOpen;dt.min=followDate(1);dt.max=followDate(FOLLOW_MAX_DAYS);
 cf.hidden=!resultPending;if(resultPending){if(pv.textContent!==resultPending.text)pv.textContent=resultPending.text;pv.dataset.kind=resultPending.ok?'':'error';ok.hidden=!resultPending.ok;ok.disabled=running||blocked||!resultPending.ok;}
 more.textContent=quickMoreOpen?'Menos ▾':'Mais ▸';more.title='Novo atendimento completo, concluir atividades e reagendar';
 const ask=(kind,date,swap=false)=>{
  if(running||blocked||!cardMatches(ctx,h))return;
  resultMsg=null;resultPending=resultPreview(ctx,kind,date,swap);quickSync();
 };
 const menu=h.querySelector('.sr-outcome'),delay=h.querySelector('.sr-delay'),go=h.querySelector('.sr-go');
 menu.disabled=running||blocked;
 menu.onchange=()=>{const kind=menu.value;menu.value='';resultResumeOpen=null;if(kind)ask(kind);};
 for(const b of h.querySelectorAll('.sr-fast'))b.onclick=()=>{resultResumeOpen=null;ask(b.dataset.result);};
 const prev=resultPending,round=currentRound(ctx),next=h.querySelector('.sr-next'),pos=h.querySelector('.sr-position');
 const hasNext=round&&round.i+1<round.keys.length;
 pos.hidden=!round;next.hidden=!hasNext||!!prev||!!resultResumeOpen;next.disabled=running||blocked||!!prev||!!resultResumeOpen;
 const retry=h.querySelector('.sr-retry'),skip=h.querySelector('.sr-skip'),q=cardRound;
 const failed=validRound(q,p)&&q.failed!=null&&sameMarks(q)&&(q.keys[q.failed]===r.id||q.keys[q.i]===r.id);
 retry.hidden=!failed||!!prev;skip.hidden=retry.hidden||q.failed+1>=q.keys.length;
 retry.disabled=skip.disabled=running||blocked;
 if(failed){
  next.hidden=true;
  retry.onclick=()=>nextMarked(q,ctx,false,q.failed);
  skip.onclick=()=>nextMarked(q,ctx,false,q.failed+1);
 }
 if(round){
  pos.textContent=(round.i+1)+' de '+round.keys.length+' marcados'+(hasNext?' · próximo #'+round.keys[round.i+1]:' · fim dos marcados');
  next.onclick=()=>nextMarked(round,ctx);
 }
 go.hidden=failed||!hasNext||!prev?.ok||!['register','label'].includes(prev.mode);
 go.disabled=running||blocked||go.hidden;
 const swap=h.querySelector('.sr-swap');
 swap.hidden=!(prev?.keep||prev?.hasFuture&&prev.kind!=='retomar');
 swap.textContent=prev?.keep?'Trocar data…':'Manter retorno atual';
 swap.disabled=running||blocked;
 swap.onclick=()=>ask(prev.kind,undefined,prev.keep);
 delay.hidden=prev?.mode!=='register'||prev.kind==='retomar'||!!prev.keep;delay.disabled=running||blocked;
 if(!delay.hidden){
  delay.value=[...delay.options].find(o=>quickDay(+o.value)===(prev.requested||prev.date))?.value||'';
  delay.onchange=()=>ask(prev.kind,quickDay(+delay.value),prev.swap);
 }
 h.querySelector('.sr-wait').onclick=()=>{resultResumeOpen=null;ask('aguardando');};
 h.querySelector('.sr-resume').onclick=()=>{resultPending=null;resultResumeOpen=resultResumeOpen?null:{p,id:r.id};quickSync();};
 h.querySelector('.sr-lost').onclick=()=>{resultResumeOpen=null;ask('perdido');};
 h._head.querySelector('.sr-won').onclick=async()=>{resultResumeOpen=null;resultMsg=null;resultPending={p,id:r.id,ok:false,text:'Conferindo contrato e faturas…'};const request=resultPending;quickSync();let pv;try{pv={...await wonPreview(ctx),mode:'won'};}catch(e){pv={p,id:r.id,ok:false,text:'Não foi possível conferir: '+e.message};}if(resultPending===request&&activePipeline()===p&&drawer()===d&&drawerIdentity(d)[0]===r.id)resultPending=pv;quickSync();};
 for(const b of pre.querySelectorAll('.sr-preset')){
  b.disabled=running||blocked||quickDay(+b.dataset.days)>followDate(FOLLOW_MAX_DAYS);
  b.onclick=()=>{const v=quickDay(+b.dataset.days);dt.value=v;ask('retomar',v);};
 }
 dt.onchange=()=>{if(dt.value)ask('retomar',dt.value);};
 cancel.onclick=()=>{resultPending=null;resultResumeOpen=null;quickSync();};
 const approve=async advance=>{
  if(!prev?.ok||prev!==resultPending||!cardMatches(ctx,h)||running)return;
  try{
   if(advance){if(!hasNext||currentRound(ctx)!==round)throw Error('Seleção alterada.');checkAdvanceDrafts(ctx);}
   if(prev.mode==='won'){checkMessageDraft(ctx);resultPending=null;await wonConfirm(ctx,prev);quickSync();return;}
   const success=await resultConfirm(ctx,prev);
   if(success&&advance){
    const current=quickContext();
    if(!current||current.r.id!==r.id||current.p!==p){say('Atendimento confirmado. Card mudou, avanço cancelado.');return;}
    await nextMarked(round,current,true);
   }
  }catch(e){recordQuickAttempt(p,r.id,'result',e.message);resultMsg={p,id:r.id,kind:'error',text:e.message};resultPending=null;quickSync();}
 };
 ok.onclick=()=>approve(false);go.onclick=()=>approve(true);
 more.onclick=()=>{quickMoreOpen=!quickMoreOpen;quickSync();};
 try{cadSync(ctx,h);}catch(e){console.warn('SPHubs cadência',e);}
}
// 0.8.5.0: Cadência de retomadas. Organiza tentativas, agenda a próxima pelo caminho validado do atendimento e acompanha a carteira ativa.
// Não monta nem envia mensagens. Memória local: só número do card, cadência, tentativa e datas.
const CAD_KEY='sphubs-cadencia-v085',CAD_CFG_KEY='sphubs-cadencia-ajustes-v085';
const CAD_BASE={
 renovacao:{nome:'Renovação sem resposta',rot:'Renovação',curto:'REN',perdido:17,nomes:['Abertura','2º toque','Ligação','Risco','Decisão','Encerramento'],passos:[[0,'whatsapp','WhatsApp','Abertura padrão'],[1,'whatsapp','WhatsApp + ligação à tarde','2º toque: valor do ano anterior e fechar hoje'],[3,'call','Ligação','Ligar; se não atender, WhatsApp'],[6,'whatsapp','WhatsApp','Risco: defesa em ação trabalhista ou acidente'],[10,'call','Ligação + WhatsApp','Perguntar se vão renovar ou se fecharam com outra'],[14,'whatsapp','WhatsApp','Encerramento']]},
 novo:{nome:'Primeiro contato sem resposta',rot:'Novo Lead',curto:'NOVO',perdido:17,nomes:['Primeiro contato','Período oposto','Obrigação legal','Sim ou não','O que inclui','Encerramento'],passos:[[0,'call','Ligação + WhatsApp','Primeiro contato'],[1,'call','Ligação','Ligar no período oposto'],[3,'whatsapp','WhatsApp','Obrigação legal'],[6,'call','Ligação + WhatsApp','Pergunta de sim ou não'],[10,'whatsapp','WhatsApp','O que está incluso'],[14,'whatsapp','WhatsApp','Encerramento']]},
 proposta:{nome:'Sumiu depois da proposta',rot:'Pós-proposta',curto:'PROP',perdido:21,nomes:['Recebeu?','Dúvidas','Objeção','Decisão','Encerramento'],passos:[[1,'whatsapp','WhatsApp','Confirmar que recebeu'],[3,'call','Ligação','Tirar dúvidas'],[7,'whatsapp','WhatsApp','Descobrir a objeção'],[12,'call','Ligação + WhatsApp','Retomar a decisão'],[18,'whatsapp','WhatsApp','Encerramento']]}
};
const cadCfg=storedOnce([CAD_CFG_KEY],()=>{
 const saved=read(localStorage,CAD_CFG_KEY)||{},out={};
 for(const [c,b] of Object.entries(CAD_BASE)){
  const s=saved[c],days=Array.isArray(s?.dias)&&s.dias.length===b.passos.length&&s.dias.every((d,i)=>Number.isInteger(d)&&d>=0&&d<=120&&(i===0||d>s.dias[i-1]))?s.dias:null;
  const fim=days&&Number.isInteger(s.perdido)&&s.perdido>days.at(-1)&&s.perdido<=150?s.perdido:null;
  out[c]={...b,passos:b.passos.map((x,i)=>[days&&fim?days[i]:x[0],x[1],x[2],x[3]]),perdido:days&&fim?fim:b.perdido};
 }
 return out;
});
const cadAll=storedOnce([CAD_KEY,CAD_CFG_KEY],()=>{
 const v=read(localStorage,CAD_KEY)||{},out={},cfg=cadCfg(),old=followDate(-90);
 for(const [p,m] of Object.entries(v)){
  if(!DEFAULTS[p]||!m||typeof m!=='object')continue;
  for(const [k,s] of Object.entries(m)){
   const P=cfg[s?.c];
   if(!/^\d+$/.test(k)||!P||!validDay(s.start||'')||!validDay(s.next||'')||!Number.isInteger(s.n)||s.n<0||s.n>P.passos.length)continue;
   const st=['ativa','respondeu','perdido','removida'].includes(s.st)?s.st:'ativa';
   if(st!=='ativa'&&(s.fim||'')<old)continue;
   (out[p]||(out[p]={}))[k]={c:s.c,n:s.n,start:s.start,next:s.next,st,fim:validDay(s.fim||'')?s.fim:'',resp:Number.isInteger(s.resp)?s.resp:null,hist:Array.isArray(s.hist)?s.hist.filter(validDay).slice(-12):[],set:validDay(s.set||'')?s.set:s.start,...(validDay(s.fix||'')?{fix:s.fix}:{})};
  }
 }
 return out;
});
function cadGet(p,k){return cadAll()[p]?.[k]||null;}
function cadSave(v){try{persistChecked(localStorage,CAD_KEY,v);}catch{throw Error('Cadência local não salva. Confira o card sem repetir.');}if(currentTab==='day')try{dayRender();}catch{}if(currentTab==='cad')try{cadTabRender();}catch{}return true;}
// 0.9.3.0: cada mudança salva da cadência passa pelo histórico comercial (início, tentativa, encerramento).
function cadPut(p,k,s,meta){const all=cadAll(),old=all[p]?.[k]||null,ok=cadSave({...all,[p]:{...all[p],[k]:s}});if(ok)evFromCadence(p,k,old,s,meta);return ok;}
function cadStepDate(c,start,i){const P=cadCfg()[c],dia=i<P.passos.length?P.passos[i][0]:P.perdido;let d=rbAddDays(start,dia);while(rbOff(d))d=rbAddDays(d,1);return d;}
// Data do próximo compromisso depois de fazer a tentativa n+1 (ou da conferência final).
function cadNextDate(s){const d=cadStepDate(s.c,s.start,s.n+1),min=quickDay(1);return d<min?min:d;}
function cadSig(s){return s?[s.c,s.n,s.start,s.next,s.st].join('|'):'';}
function cadStart(p,k,c,step){
 const P=cadCfg()[c];if(!P)throw Error('Cadência inválida.');
 step=Math.max(1,Math.min(P.passos.length,+step||1));
 const today=followDate(0),start=rbAddDays(today,-P.passos[step-1][0]);
 cadPut(p,k,{c,n:step-1,start,next:today,st:'ativa',fim:'',resp:null,hist:[],set:today});
}
function cadEnd(p,k,st,meta){const s=cadGet(p,k);if(!s||s.st!=='ativa')return false;const x={...s,st,fim:followDate(0),resp:st==='respondeu'?s.n:s.resp};cadPut(p,k,x,meta);if(st!=='removida')cadLogPut(p,k,x);return true;}
// 0.8.7.0: registro dos resultados da cadência (só encerradas: respondeu ou perdido). Fica 400 dias, separado da carteira ativa.
const CAD_LOG_KEY='sphubs-cadencia-resultados-v087',CAD_LOG_DAYS=400;
function cadLogAll(){
 const v=read(localStorage,CAD_LOG_KEY),out={},old=followDate(-CAD_LOG_DAYS);if(!v||typeof v!=='object')return out;
 for(const [key,e] of Object.entries(v)){
  if(!e||!DEFAULTS[e.p]||!/^\d+$/.test(e.id||'')||!CAD_BASE[e.c]||!['respondeu','perdido'].includes(e.st)||!validDay(e.fim||'')||e.fim<old||!validDay(e.start||''))continue;
  if(!Number.isInteger(e.n)||!Number.isInteger(e.total)||e.total<1||e.n<0||e.n>e.total)continue;
  out[key]={p:e.p,id:e.id,c:e.c,st:e.st,n:e.n,total:e.total,resp:e.st==='respondeu'&&Number.isInteger(e.resp)?e.resp:null,start:e.start,fim:e.fim,dias:Array.isArray(e.dias)?e.dias.filter(Number.isInteger).slice(0,12):[],auto:e.auto===true};
 }
 return out;
}
function cadLogEntry(p,k,s,auto=false){const P=cadCfg()[s.c];return {p,id:k,c:s.c,st:s.st,n:s.n,total:P.passos.length,resp:s.st==='respondeu'?s.n:null,start:s.start,fim:s.fim||followDate(0),dias:P.passos.map(x=>x[0]),auto};}
function cadLogPut(p,k,s,auto=false){
 try{const v=cadLogAll();v[p+':'+k+':'+s.start]=cadLogEntry(p,k,s,auto);const list=Object.entries(v).sort((a,b)=>b[1].fim.localeCompare(a[1].fim)).slice(0,3000);persistChecked(localStorage,CAD_LOG_KEY,Object.fromEntries(list));}catch(e){fault('cadencia','resultados','gravar','operacional',e);}
}
// Uma vez: leva para o registro as encerradas que já estavam na carteira (versões 0.8.5.x).
function cadLogSeed(){
 try{const v=cadLogAll();let add=0;for(const [p,m] of Object.entries(cadAll()))for(const [k,s] of Object.entries(m)){if(!['respondeu','perdido'].includes(s.st)||!s.fim)continue;const key=p+':'+k+':'+s.start;if(v[key])continue;v[key]={...cadLogEntry(p,k,s),resp:s.st==='respondeu'?(Number.isInteger(s.resp)?s.resp:s.n):null};add++;}if(add)persistChecked(localStorage,CAD_LOG_KEY,v);}catch(e){fault('cadencia','resultados','migrar','operacional',e);}
}
// Resultado de atendimento que mostra resposta do cliente encerra a cadência como respondeu.
const CAD_ANSWER_KINDS=['proposta','negociacao','assinatura','pagamento'];
function cadAutoAnswer(p,k,kind){
 if(!CAD_ANSWER_KINDS.includes(kind))return '';
 try{const s=cadGet(p,k);if(!s||s.st!=='ativa')return '';const x={...s,st:'respondeu',fim:followDate(0),resp:s.n};cadPut(p,k,x,{auto:true});cadLogPut(p,k,x,true);return ' Cadência encerrada: respondeu depois da tentativa '+s.n+'.';}catch{return '';}
}
// Números da cadência c no período (dias). Taxa da tentativa i = responderam depois dela ÷ chegaram a fazê-la.
function cadStats(p,c,days){
 const from=followDate(-days),list=Object.values(cadLogAll()).filter(e=>e.p===p&&e.c===c&&e.fim>=from);
 const P=cadCfg()[c],total=P.passos.length,ans=list.filter(e=>e.st==='respondeu'),lost=list.filter(e=>e.st==='perdido');
 const at=Array.from({length:total},(_,i)=>ans.filter(e=>Math.max(1,Math.min(total,e.resp||0))===i+1).length);
 const reached=Array.from({length:total},(_,i)=>list.filter(e=>(e.st==='perdido'?e.total:Math.max(1,e.resp||0))>=i+1).length);
 const dur=ans.map(e=>Math.round((new Date(e.fim+'T12:00:00')-new Date(e.start+'T12:00:00'))/864e5)).filter(x=>x>=0).sort((a,b)=>a-b);
 const before=ans.filter(e=>!e.resp).length;
 return {list,ans:ans.length,lost:lost.length,at,reached,before,mid:dur.length?dur[Math.floor((dur.length-1)/2)]:null,P,total};
}
function cadStatsHint(st){
 if(st.list.length<10)return 'Poucos dados ainda ('+st.list.length+' encerrada'+(st.list.length===1?'':'s')+'). Com 10 ou mais a leitura fica confiável.';
 const out=[];
 if(st.ans){const best=st.at.indexOf(Math.max(...st.at));out.push('A maior parte respondeu depois da tentativa '+(best+1)+' (dia '+st.P.passos[best][0]+').');}
 let z=st.total;while(z>1&&st.at[z-1]===0)z--;
 if(z<st.total&&st.reached[z]>=5)out.push(z+1<st.total?'Da tentativa '+(z+1)+' em diante ninguém respondeu ('+st.reached[z]+' cards chegaram nela): dá para encurtar a cadência ou trocar o canal dessas tentativas.':'A tentativa '+(z+1)+' não trouxe resposta em '+st.reached[z]+' cards: dá para encurtar ou trocar o canal.');
 return out.join(' ')||'Respostas espalhadas entre as tentativas; mantenha os dias por enquanto.';
}
function cadAdvance(p,k,cad,date){
 const s=cadGet(p,k);if(!s||s.st!=='ativa'||s.c!==cad.c||s.n!==cad.n-1)return false;
 return cadPut(p,k,{...s,n:cad.n,next:date,hist:[...s.hist,followDate(0)].slice(-12)});
}
function cadDefer(p,k,date){const s=cadGet(p,k);if(!s||s.st!=='ativa')return false;return cadPut(p,k,{...s,next:date});}
// Lê no histórico visível do card a última "Retomada N/M · cadência" registrada (vale entre computadores).
// 0.8.12.0: guarda também o dia da nota; vale a nota mais recente (no mesmo dia, a de maior N).
// 0.9.5.2: a data da nota é a do registro (rodapé "· dd/mm/aaaa hh:mm:ss") ou a "tentativa N feita em dd/mm"; as datas de
// "Próximo passo" e "Previsto para" são do compromisso seguinte e não contam (antes viravam a data da tentativa).
function cadHistDay(text){
 const t=String(text||'').replace(/(?:Próximo passo|Previsto para)\s*:?\s*\d{2}\/\d{2}\/\d{4}(?:\s+(?:às\s+)?\d{2}:\d{2}(?::\d{2})?)?/gi,' ');
 const stamps=reAll(t,/(\d{2})\/(\d{2})\/(\d{4})\s+(?:às\s+)?\d{2}:\d{2}/g).map(m=>m[3]+'-'+m[2]+'-'+m[1]).filter(validDay);
 if(stamps.length)return stamps.at(-1);
 const f=/tentativa \d{1,2} feita em (\d{2})\/(\d{2})(?:\/(\d{4}))?/i.exec(t);
 if(f){const today=followDate(0);let d=(f[3]||today.slice(0,4))+'-'+f[2]+'-'+f[1];if(!f[3]&&d>today)d=(+today.slice(0,4)-1)+'-'+f[2]+'-'+f[1];if(validDay(d))return d;}
 return cadDayFrom(t);
}
function cadFromHistory(d){
 let best=null;const names=Object.entries(cadCfg()),today=followDate(0);
 for(const li of all('li.crm360-occ-timeline-item.crm360-history-card',d)){
  const text=li.innerText||li.textContent||'',m=/Retomada (\d{1,2})\/(\d{1,2}) · ([^·\n]+?) ·/.exec(text);if(!m)continue;
  const hit=names.find(([,P])=>P.nome===m[3].trim());if(!hit||+m[2]!==hit[1].passos.length||+m[1]<1||+m[1]>+m[2])continue;
  let day=cadHistDay(text);if(day>today)day='';
  const x={c:hit[0],n:+m[1],day};
  if(!best||(x.day&&best.day?x.day>best.day||x.day===best.day&&x.n>best.n:x.day?!best.day||x.n>=best.n:!best.day&&x.n>best.n))best=x;
 }
 return best;
}
// 0.8.12.0: o histórico do CRM manda quando está à frente deste navegador. Card sem registro local (ou encerrado antes da nota) entra
// na cadência na tentativa da nota; card em cadência atrás da nota avança. A data vem da nota; a próxima, do compromisso agendado no CRM
// quando ele existe depois da nota. Só grava no navegador; nada muda no CRM.
const cadHistSeen=new Map();
function cadAdoptHistory(p,k,hist,slot){
 if(!hist||!validDay(hist.day||''))return '';
 const s=cadGet(p,k),P=cadCfg()[hist.c];if(!P)return '';
 // 0.10.0.0: tentativa ajustada à mão na janela nova: notas até o dia do ajuste não desfazem a escolha.
 if(s?.fix&&hist.day<=s.fix)return '';
 if(s&&s.st==='ativa'&&(s.c!==hist.c||hist.n<=s.n||hist.day<(s.hist.at(-1)||s.set||s.start)))return '';
 if(s&&s.st!=='ativa'&&!(hist.day>(s.fim||'')))return '';
 const inc=cadInclusion(hist.c,hist.n,hist.day);if(!inc)return '';
 const sd=validDay(String(slot||'').slice(0,10))?String(slot).slice(0,10):'',next=sd&&sd>hist.day?sd:inc.next;
 const active=s&&s.st==='ativa';
 if(active)cadPut(p,k,{...s,n:inc.n,start:inc.start,next,hist:[...s.hist,hist.day].slice(-12)});
 else cadPut(p,k,{c:inc.c,n:inc.n,start:inc.start,next,st:'ativa',fim:'',resp:null,hist:[hist.day],set:followDate(0)});
 const how=active?'Fase atualizada pelo histórico do CRM':'Reconhecido pelo histórico do CRM';
 cadHistSeen.set(p+':'+k,how+': Retomada '+hist.n+'/'+P.passos.length+' em '+dm(hist.day)+'.');
 return how;
}
function cadDefault(p,d){if(p==='2')return 'renovacao';return /novo lead/.test(fold(stageOf(d)||''))?'novo':'proposta';}
// Prévia da tentativa: devolve nota, canal e data, ou motivo de bloqueio.
function cadPlan(p,k,date){
 const s=cadGet(p,k);if(!s||s.st!=='ativa')return {ok:false,text:'Card fora de cadência.'};
 const P=cadCfg()[s.c];if(s.n>=P.passos.length)return {ok:false,text:'Todas as tentativas já foram feitas. Use Respondeu ou Perdido….'};
 const step=P.passos[s.n],when=validDay(date)?date:cadNextDate(s);
 return {ok:true,date:when,cad:{c:s.c,n:s.n+1,total:P.passos.length,ch:step[1],note:'Retomada '+(s.n+1)+'/'+P.passos.length+' · '+P.nome+' · '+step[3]+'. '+cadNextLine(s.c,s.n+1)}};
}
// 0.8.11.0: texto da etapa seguinte, gravado na nota e no compromisso para a agenda do CRM mostrar o que fazer.
function cadNextLine(c,i){const P=cadCfg()[c];if(!P)return '';const x=P.passos[i];return x?'Próxima: tentativa '+(i+1)+'/'+P.passos.length+' · '+x[2]+' · '+x[3]+'.':'Próxima: conferência final ('+P.nome+'), perdido se não responder.';
}
function cadState(s,today=followDate(0)){
 const P=cadCfg()[s.c],done=s.n>=P.passos.length;
 if(done)return s.next<=today?{kind:'lost',text:'Perdido a confirmar desde '+dm(s.next)}:{kind:'final',text:'Conferência final em '+dm(s.next)};
 return s.next<today?{kind:'late',text:'Atrasada desde '+dm(s.next)}:s.next===today?{kind:'today',text:'Para hoje'}:{kind:'next',text:'Próxima em '+dm(s.next)};
}
// 0.8.5.1: inclusão manual de atendimentos em andamento. A data da última tentativa vem do registro do último compromisso
// (você confere e pode trocar); o Gerenciador calcula a próxima fase e só muda o compromisso no CRM depois da prévia.
let cadDraft=null;
// 0.9.5.2: data escolhida para a próxima tentativa (por card e fase) e Adiar aberto, para a faixa não perder a escolha ao se redesenhar.
const cadPick=new Map(),cadDeferOpen=new Set();
function cadDayFrom(text){const m=/(\d{2})\/(\d{2})\/(\d{4})/.exec(text||'');if(!m)return '';const d=m[3]+'-'+m[2]+'-'+m[1];return validDay(d)?d:'';}
function cadLastContact(d,r){
 const today=followDate(0),s=window.crm360CenterState,a=String(s?.oppId)===r.id?s?.bootstrap?.next_activity:null;
 const c=String(a?.created_at||'').slice(0,10);
 if(validDay(c)&&c<=today)return {day:c,src:'registro do compromisso pendente'};
 let tasks=[];try{tasks=pendingTasks(d,r);}catch{}
 if(tasks.length===1){
  const t=tasks[0],li=activityRows(d,r).find(x=>x.key===t.key)?.li;
  const ad=String(li?.getAttribute('data-created-at')||li?.getAttribute('data-created')||'').slice(0,10);
  if(validDay(ad)&&ad<=today)return {day:ad,src:'registro do compromisso pendente'};
  const link=/#(\d+)/.exec(t.link||'')?.[1];
  if(link){const il=one('li.crm360-occ-timeline-item.crm360-history-card[data-interaction-id="'+link+'"]',d),x=il&&cadDayFrom(il.innerText);if(x&&x<=today)return {day:x,src:'contato que gerou o compromisso pendente'};}
  const own=t.text.split(/\r?\n/).filter(l=>!/^\s*previst[ao]\s+para/i.test(l)).map(cadDayFrom).find(x=>x&&x<=today);
  if(own)return {day:own,src:'registro do compromisso pendente'};
 }
 for(const li of all('li.crm360-occ-timeline-item.crm360-history-card[data-kind="interaction"]',d)){const x=cadDayFrom(li.innerText);if(x&&x<=today)return {day:x,src:'último contato no histórico'};}
 return {day:'',src:''};
}
// n = última tentativa já feita (0 = nenhuma); last = dia dela. Devolve início e data da próxima fase.
function cadInclusion(c,n,last){
 const P=cadCfg()[c],today=followDate(0);
 if(!P||!Number.isInteger(n)||n<0||n>P.passos.length)return null;
 if(n===0)return {c,n:0,start:today,next:today,last:''};
 if(!validDay(last)||last>today)return null;
 const start=rbAddDays(last,-P.passos[n-1][0]);
 return {c,n,start,next:cadStepDate(c,start,n),last};
}
// 0.9.6.0: estado da tela do painel da cadência (consulta de etapa, menu, data, histórico). Só nesta aba; nada vai para o CRM.
const cadUiState=new Map(),cadUndo=new Map(),cadPvCache=new Map();
function cadUi(key){let u=cadUiState.get(key);if(!u){u={view:-1,menu:false,confirm:'',date:false,defer:false,reply:false,hist:false};cadUiState.set(key,u);}return u;}
const CAD_PREF_KEY='sphubs-cadencia-tela-v096';
function cadPrefs(){const v=read(localStorage,CAD_PREF_KEY);return v&&typeof v==='object'?v:{};}
function cadPrefSet(k,v){try{persistChecked(localStorage,CAD_PREF_KEY,{...cadPrefs(),[k]:v});}catch{}}
const CAD_ICONS={copy:'M9 9h11v12H9z M5 15H3V3h11v2',chat:'M21 11a9 9 0 0 1-13 8l-5 2 2-5a9 9 0 1 1 16-5Z M8 11h8 M8 14h5',call:'M4 3h4l2 5-3 2q2 5 7 7l2-3 5 2v4q-1 3-7 0Q4 16 3 6Z',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l4 2',arrow:'M4 12h16m-6-6 6 6-6 6',history:'M3 5v6h6 M3 11a9 9 0 1 1 2 7 M12 7v5l4 2',menu:'M5 12h.5m6 0h.5m6 0h.5',undo:'M9 14 4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3'};
function cadIcon(k){const ns='http://www.w3.org/2000/svg',s=document.createElementNS(ns,'svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');s.setAttribute('class','sr-cad-ico');const pa=document.createElementNS(ns,'path');pa.setAttribute('d',CAD_ICONS[k]||'');s.append(pa);return s;}
function cadToast(key,text,kind='ok'){const [p,id]=key.split(':');resultMsg={p,id,kind,text};queueMicrotask(quickSync);}
// Notas "Retomada N/M" do histórico do CRM, com a data do registro. Só leitura.
function cadHistNotes(d){
 const out=[],names=Object.entries(cadCfg()),seen=new Set();
 for(const li of all('li.crm360-occ-timeline-item.crm360-history-card',d)){
  const text=li.innerText||li.textContent||'',m=/Retomada (\d{1,2})\/(\d{1,2}) · ([^·\n]+?) · ([^.\n]*)/.exec(text);if(!m)continue;
  const hit=names.find(([,P])=>P.nome===m[3].trim());if(!hit)continue;
  const day=cadHistDay(text),k=hit[0]+m[1]+day;if(seen.has(k))continue;seen.add(k);
  out.push({c:hit[0],n:+m[1],total:+m[2],day,what:m[4].trim(),kind:/Atividade agendada/i.test(text)?'agenda':'nota'});
 }
 return out.filter(x=>x.kind==='nota').sort((a,b)=>(b.day||'').localeCompare(a.day||'')||b.n-a.n);
}
function cadPhone(d){
 const a=one('a[href^="tel:"]',d);if(a)return a.getAttribute('href').slice(4);
 for(const row of all('div,li,tr',d).slice(0,800)){const t=(row.innerText||'').trim();if(t.length>60)continue;const m=/^Telefone\s*\n?\s*([+()\d][\d\s()+-]{7,})$/.exec(t);if(m)return m[1].trim();}
 return '';
}
function cadOpenTemplate(h){const t=h.querySelector('.sr-templates');if(t)t.click();}
function cadOpenConfig(){const root=document.querySelector('#sphubs-carteira-v02')?.shadowRoot;const open=[...(root?.querySelectorAll('button')||[])].find(b=>b.textContent==='Abrir'&&b.getClientRects().length);if(open)open.click();showTab('cad');}
// Prévia da próxima etapa calculada antes do clique (mesmo caminho da prévia normal), guardada enquanto a faixa não muda.
function cadPreviewCache(ctx,want,sig){
 const k=ctx.p+':'+ctx.r.id+'|'+want+'|'+sig+'|'+new Date().getMinutes();
 if(cadPvCache.has(k))return cadPvCache.get(k);
 let v;try{const x=resultPreview(ctx,'cadencia',want);v={ok:!!x.ok,date:x.date,time:x.time,text:x.ok?'':x.text};}catch(e){v={ok:false,text:e.message};}
 if(cadPvCache.size>40)cadPvCache.clear();cadPvCache.set(k,v);return v;
}
// "Sem retorno · Próximo passo": um clique. Usa a mesma prévia e a mesma gravação conferida do Confirmar; se a prévia
// não fechar (data, horário, card mudou), mostra o motivo e não grava nada.
let cadGoing=false;
async function cadGo(ctx,h,key,want){
 if(cadGoing||resultRunning||followRunning||quickRunning||cardMoving||busy||scanning)return;
 cadGoing=true;
 try{
  resultMsg=null;resultResumeOpen=null;
  const pv=resultPreview(ctx,'cadencia',want);
  resultPending=pv;quickSync();
  if(!pv.ok)return;
  const ok=h.querySelector('.sr-ok');
  if(ok&&!ok.hidden&&!ok.disabled)ok.click();
 }finally{setTimeout(()=>{cadGoing=false;},800);}
}
function cadFooter(box,d,s,P,key,ui,redraw,mk){
 const f=el('div',undefined,box,'sr-cad-foot');
 const notes=cadHistNotes(d).filter(x=>x.c===s.c);
 const hb=mk('','sr-cad-link sr-cad-histbtn',f);hb.disabled=false;hb.append(cadIcon('history'),'Histórico ('+notes.length+') '+(ui.hist?'−':'+'));hb.setAttribute('aria-expanded',String(ui.hist));
 hb.onclick=()=>{ui.hist=!ui.hist;redraw();};
 const u=cadUndo.get(key);
 if(u&&u.until>Date.now()&&s&&s.st!=='ativa'){const b=mk('','sr-cad-link sr-cad-undo',f);b.append(cadIcon('undo'),'Desfazer');b.title='Volta a cadência como estava antes (só na memória local).';b.onclick=()=>cadRestore(key,redraw);}
 if(ui.hist){
  const list=el('ol',undefined,box,'sr-cad-hlist');
  if(!notes.length)el('li','Nenhuma nota “Retomada” no histórico carregado do CRM.',list);
  for(const x of notes){const li=el('li',undefined,list);el('b',x.day?dm(x.day):'sem data',li);el('span',' · Retomada '+x.n+'/'+x.total+' · '+(P.nomes?.[x.n-1]||P.passos[x.n-1]?.[3]||''),li);el('small',' · '+(P.passos[x.n-1]?.[2]||'')+' · sem resposta',li);}
 }
}
function cadRestore(key,redraw){
 const [p,k]=key.split(':'),u=cadUndo.get(key),cur=cadGet(p,k);
 if(!u||u.until<Date.now()){cadToast(key,'Não dá mais para desfazer.','warn');redraw();return;}
 if(cur&&cur.st==='ativa'){cadToast(key,'A cadência já está ativa.','warn');redraw();return;}
 try{
  cadPut(p,k,{...u.s,st:'ativa',fim:'',resp:null});
  const v=cadLogAll();if(v[p+':'+k+':'+u.s.start]){delete v[p+':'+k+':'+u.s.start];persistChecked(localStorage,CAD_LOG_KEY,v);}
  cadUndo.delete(key);const ui=cadUi(key);ui.reply=false;
  cadToast(key,'Desfeito: cadência ativa de novo na tentativa '+(u.s.n+1)+'.');
 }catch(e){cadToast(key,e.message,'error');}
 redraw();quickSync();
}
function cadSync(ctx,h){
 const {d,r,p}=ctx;if(!DEFAULTS[p])return;
 let box=h.querySelector(':scope > .sr-cad');
 const today=followDate(0),hist=cadFromHistory(d),slot=currentSlot(d);
 const running=cardMoving||resultRunning||scanning||busy||followRunning||quickRunning,blocked=cardBlocked(p,r.id);
 if(!running&&!blocked&&!resultPending)try{cadAdoptHistory(p,r.id,hist,slot);}catch(e){console.warn('SPHubs cadência pelo histórico',e);}
 const s=cadGet(p,r.id);
 const sig=[cadSig(s),today,hist?hist.c+hist.n:'',slot,running,blocked,!!resultPending,JSON.stringify(cadCfg())].join('#');
 if(box&&box.dataset.sig===sig)return;
 const keepOpen=box?.dataset.open==='1';
 if(!box){box=document.createElement('div');box.className='sr-cad';h.prepend(box);}
 box.dataset.sig=sig;box.replaceChildren();box.classList.remove('sr-cad-compact');{const x=h.querySelector('.sr-menu-cad');if(x)x.replaceChildren();}
 const mk=(t,cls,parent)=>{const b=el('button',t,parent,cls);b.type='button';b.disabled=running||blocked;return b;};
 const act=fn=>async()=>{try{await fn();}catch(e){resultMsg={p,id:r.id,kind:'error',text:e.message};}box.dataset.sig='';quickSync();};
 const toggle=(label)=>{const b=mk(keepOpen?'Fechar ▾':label,'sr-cad-toggle',head);b.disabled=false;b.onclick=()=>{box.dataset.open=keepOpen?'':'1';box.dataset.sig='';cadSync(ctx,h);};return b;};
 const ask=(kind,date)=>{if(running||blocked||!cardMatches(ctx,h))return;if(!validDay(date)||rbOff(date)){resultMsg={p,id:r.id,kind:'error',text:'Escolha um dia útil.'};quickSync();return;}resultMsg=null;resultResumeOpen=null;resultPending=resultPreview(ctx,kind,date);quickSync();};
 const head=el('div',undefined,box,'sr-cad-head');el('span','Cadência',head,'sr-cad-tag');
 const key=p+':'+r.id;
 box.dataset.open=keepOpen?'1':'';
 if(!s||s.st!=='ativa'){
  const P0=cadCfg();
  el('span',s?(s.st==='respondeu'?'Respondeu na tentativa '+(s.resp||s.n)+' · fora da cadência':s.st==='perdido'?'Cadência encerrada como perdido':'Fora da cadência')+' desde '+dm(s.fim):'Card fora de cadência',head,'sr-cad-sub');
  toggle('Incluir na cadência ▸');
  if(hist)el('span','Histórico do CRM: Retomada '+hist.n+'/'+P0[hist.c].passos.length+' · '+P0[hist.c].nome,head,'sr-cad-hint');
  // 0.9.6.0: depois do Respondeu, as opções ficam aqui mesmo. Cada uma abre o caminho que já existe (prévia, Retomar, Ganho, Perdido do CRM).
  const ui=cadUi(key),u=cadUndo.get(key);
  if(s&&['respondeu','removida'].includes(s.st)&&u&&u.until>Date.now()){const b=mk('','sr-cad-link sr-cad-undo',head);b.append(cadIcon('undo'),'Desfazer');b.title='Volta a cadência como estava antes (só na memória local).';b.onclick=()=>cadRestore(key,()=>{box.dataset.sig='';cadSync(ctx,h);});}
  if(s&&s.st==='respondeu'&&ui.reply&&!keepOpen){
   const rp=el('div',undefined,box,'sr-cad-reply');
   el('b','Cadência parada. Como o cliente respondeu?',rp);
   const opts=el('div',undefined,rp,'sr-cad-tools');
   const opt=(t,cls,fn,tip)=>{const b=mk(t,'sr-cad-opt '+cls,opts);b.title=tip;b.onclick=()=>{if(running||blocked||!cardMatches(ctx,h))return;ui.reply=false;fn();box.dataset.sig='';quickSync();};};
   opt('Em negociação','sr-cad-r-neg',()=>{resultMsg=null;resultResumeOpen=null;resultPending=resultPreview(ctx,'negociacao');},'Abre a prévia do resultado Em negociação (nota e retorno no CRM).');
   opt('Pediu retorno','sr-cad-r-ret',()=>{resultPending=null;resultResumeOpen={p,id:r.id};},'Mostra os prazos de Retomar em… para agendar o retorno pedido.');
   opt('Fechou negócio','sr-cad-r-won',()=>{(h._head?.querySelector('.sr-won')||h.querySelector('.sr-won'))?.click();},'Abre o Conferir ganho (contrato e faturas) antes de marcar Ganho.');
   opt('Já renovou','sr-cad-r-ren',()=>{(h._head?.querySelector('.sr-won')||h.querySelector('.sr-won'))?.click();},'Abre o Conferir ganho para conferir a renovação.');
   opt('Sem interesse','sr-cad-r-lost',()=>{h.querySelector('.sr-lost')?.click();},'Abre o formulário de perda do próprio CRM.');
   opt('Outro motivo','sr-cad-r-other',()=>{cadToast(key,'Fora da cadência. Se precisar, registre o motivo numa nota do CRM.');},'Só fecha as opções; a cadência continua parada.');
   const cl=mk('Fechar','sr-cad-link',rp);cl.disabled=false;cl.onclick=()=>{ui.reply=false;box.dataset.sig='';cadSync(ctx,h);};
  }
  if(!keepOpen)return;
  const found=cadLastContact(d,r);
  const row=el('div',undefined,box,'sr-row');
  const sel=el('select',undefined,row);sel.setAttribute('aria-label','Cadência');for(const [k,P] of Object.entries(P0))sel.add(new Option(P.nome,k));
  sel.value=cadDraft?.p===p&&cadDraft.id===r.id?cadDraft.c:hist?.c||cadDefault(p,d);
  el('span','Última tentativa feita:',row);
  const n=el('select',undefined,row);n.setAttribute('aria-label','Última tentativa feita');
  el('span','em',row);
  const lt=el('input',undefined,row);lt.type='date';lt.max=today;lt.setAttribute('aria-label','Data da última tentativa');
  // 0.8.11.0: sem data no histórico, a última tentativa vem com hoje (dá para trocar).
  lt.value=cadDraft?.p===p&&cadDraft.id===r.id&&cadDraft.last?cadDraft.last:found.day||today;
  const src=el('div','',box,'sr-cad-note');
  const out=el('div','',box,'sr-cad-today');
  const row2=el('div',undefined,box,'sr-row');
  const fix=mk('','sr-btn sr-cad-go',row2),only=mk('Só incluir, sem mexer no CRM','sr-cad-local',row2);
  const fillN=keep=>{const P=P0[sel.value],v=keep?n.value:'';n.replaceChildren();n.add(new Option('Nenhuma · começa hoje','0'));P.passos.forEach((x,i)=>n.add(new Option((i+1)+' · '+x[3],String(i+1))));
   n.value=v&&+v<=P.passos.length?v:cadDraft?.p===p&&cadDraft.id===r.id&&cadDraft.c===sel.value?String(cadDraft.n):hist&&hist.c===sel.value?String(hist.n):'1';};
  const update=()=>{
   const P=P0[sel.value],k=+n.value;lt.disabled=k===0;
   src.textContent=k===0?'A tentativa 1 fica para hoje.':found.day&&lt.value===found.day?'Data da última tentativa tirada do '+found.src+'. Confira e troque se precisar.':found.day?'Data informada por você (o '+found.src+' indica '+dm(found.day)+').':lt.value===today?'Não achei a data no histórico; usei hoje. Troque se a última tentativa foi em outro dia.':'Data informada por você.';
   const inc=cadInclusion(sel.value,k,lt.value);
   cadDraft=inc?{p,id:r.id,...inc}:null;
   out.replaceChildren();fix.hidden=true;only.disabled=running||blocked||!inc;
   if(!inc){el('b','Informe uma data até hoje para a última tentativa.',out);return;}
   if(k>=P.passos.length){el('b','Todas as tentativas feitas',out);el('span','· conferência final em '+dm(inc.next),out);return;}
   const step=P.passos[k],due=inc.next<today?'atrasada desde '+dm(inc.next):inc.next===today?'para hoje':'em '+dm(inc.next);
   el('b','Próxima fase: tentativa '+(k+1)+' · '+step[3],out);el('span',step[2]+' · '+due,out);
   if(inc.next>today){fix.hidden=false;fix.textContent='Incluir e agendar para '+dm(inc.next);fix.title='Abre a prévia. O Gerenciador lê o card: se já houver compromisso, muda o prazo dele (sem novo atendimento); se não houver, cria o compromisso com uma nota da cadência.';}
  };
  fillN(false);update();
  sel.onchange=()=>{fillN(false);update();};n.onchange=update;lt.onchange=update;lt.oninput=update;
  fix.onclick=()=>{update();if(cadDraft)ask('cad_incluir',cadDraft.next);};
  only.onclick=act(()=>{update();const x=cadDraft;if(!x||x.p!==p||x.id!==r.id)throw Error('Confira a cadência e a data.');const P=P0[x.c];
   cadPut(p,r.id,{c:x.c,n:x.n,start:x.start,next:x.next,st:'ativa',fim:'',resp:null,hist:x.last?[x.last]:[],set:today});cadDraft=null;box.dataset.open='';
   resultMsg={p,id:r.id,kind:'ok',text:'Incluído na cadência. '+(x.n>=P.passos.length?'Conferência final em '+dm(x.next):'Tentativa '+(x.n+1)+(x.next<=today?' para hoje':' em '+dm(x.next)))+'. Nada foi alterado no CRM.'};});
  return;
 }
 // 0.9.6.0: painel da cadência reformulado. Linha de etapas clicável (consulta não muda nada), a etapa atual no centro,
 // a próxima etapa com data e hora já calculadas e dois botões fixos: "Sem retorno · Próximo passo" (registra a tentativa,
 // agenda a próxima e só confirma depois que o CRM mostrar a gravação) e "Respondeu" (para a cadência e abre as opções aqui).
 const P=cadCfg()[s.c],total=P.passos.length,done=s.n>=total,state=cadState(s,today),ui=cadUi(key),compact=cadPrefs().compacto===true;
 box.classList.add('sr-cad-v3');box.classList.toggle('sr-cad-mini',compact);
 const redraw=()=>{box.dataset.sig='';cadSync(ctx,h);};
 const name=i=>P.nomes?.[i]||P.passos[i]?.[3]||'Tentativa '+(i+1);
 const doneDay=i=>{const j=i-(s.n-s.hist.length);return j>=0&&s.hist[j]?s.hist[j]:'';};
 const late=state.kind==='late',lost=state.kind==='lost';
 // Cabeçalho: nome da cadência, estado e menu de ações ocasionais.
 head.querySelector('.sr-cad-tag').remove();
 el('strong','Cadência · '+P.nome,head,'sr-cad-title');
 const pill=el('span',done?state.text:late?'Atrasada':state.kind==='today'?'Para hoje':'Ativa',head,'sr-cad-pill');pill.dataset.kind=state.kind;
 el('span',P.curto+' '+Math.min(s.n+1,total)+'/'+total,head,'sr-cad-count').title=done?'tentativas concluídas':'tentativa '+(s.n+1)+' de '+total;
 if(done)el('span','· tentativas concluídas',head,'sr-cad-sub');
 {const seen=cadHistSeen.get(key);if(seen)el('span',seen,head,'sr-cad-hint sr-cad-hist');}
 if(hist&&hist.c===s.c&&hist.n>s.n){
  const w=el('span','O histórico do CRM já tem a Retomada '+hist.n+'/'+total+'.',head,'sr-cad-hint');
  mk('Alinhar','sr-cad-align',head).onclick=act(()=>{const x=cadGet(p,r.id);if(!x||cadSig(x)!==cadSig(s))throw Error('Cadência mudou; confira.');cadPut(p,r.id,{...x,n:hist.n,next:hist.n>=total?cadStepDate(x.c,x.start,total):today});});
  w.title='Registrada em outro computador ou navegador.';
 }
 const more=mk('','sr-cad-more',head);more.append(cadIcon('menu'));more.setAttribute('aria-label','Mais ações da cadência');more.setAttribute('aria-expanded',String(ui.menu));more.disabled=false;
 more.onclick=()=>{ui.menu=!ui.menu;ui.confirm='';redraw();};
 // Linha de etapas: número, nome, data e estado. Clicar consulta; a etapa atual volta com o botão.
 const nav=el('div',undefined,box,'sr-cad-track');nav.setAttribute('role','list');nav.style.setProperty('--n',String(total+1));
 const view=ui.view>=0&&ui.view<=total&&ui.view!==Math.min(s.n,total)?ui.view:-1;
 const stepDate=i=>i<s.n?doneDay(i):i===s.n?s.next:cadStepDate(s.c,s.start,i);
 for(let i=0;i<=total;i++){
  const isEnd=i===total,cur=i===s.n&&!done,kind=isEnd?(done?(lost?'late':'now'):'end'):i<s.n?'ok':cur?(late?'late':'now'):'next';
  const b=el('button',undefined,nav,'sr-cad-node');b.type='button';b.dataset.kind=kind;b.setAttribute('role','listitem');if(i===view)b.dataset.view='1';
  const dot=el('b',isEnd?'⚑':i<s.n?'✓':cur&&late?'!':String(i+1),b);dot.setAttribute('aria-hidden','true');
  el('span',isEnd?'Perdido':name(i),b,'sr-cad-node-name');
  const dd=isEnd?(done?s.next:cadStepDate(s.c,s.start,total)):stepDate(i);
  el('small',isEnd?dm(dd):i<s.n?(dd?'feita '+dm(dd):'feita'):cur?(late?'atrasada':state.kind==='today'?'hoje':'atual · '+dm(dd)):dm(dd),b);
  b.title=isEnd?'Sem resposta até '+dm(dd)+': marcar Perdido':'Tentativa '+(i+1)+' · '+P.passos[i][2]+' · '+P.passos[i][3];
  b.setAttribute('aria-label',(isEnd?'Fim da cadência':'Etapa '+(i+1)+' '+name(i))+' · '+b.lastChild.textContent+(i===view?' · em consulta':''));
  b.onclick=()=>{ui.view=i===Math.min(s.n,total)||i===view?-1:i;redraw();};
 }
 // Etapa em destaque: a atual ou a consultada.
 const main=el('div',undefined,box,'sr-cad-main');
 const meta=el('div',undefined,main,'sr-cad-meta');
 const first=s.n>0?(s.hist.length>=s.n?s.hist[s.hist.length-s.n]:cadStepDate(s.c,s.start,0)):'';
 const lastDone=s.n>0?(s.hist.at(-1)||''):'';
 const ago=day=>{const n=Math.round((new Date(today+'T12:00:00')-new Date(day+'T12:00:00'))/864e5);return n<=0?'hoje':n===1?'ontem':'há '+n+' dias';};
 if(view>=0){
  const isEnd=view===total;
  el('span','Consulta · '+(isEnd?'fim da cadência':'etapa '+(view+1)+' de '+total),meta,'sr-cad-label');
  const dd=isEnd?(done?s.next:cadStepDate(s.c,s.start,total)):stepDate(view);
  el('span',(view<s.n?'Feita em ':'Prevista para ')+(dd?dm(dd):'data não registrada'),meta,'sr-cad-time');
  el('div',isEnd?'Perdido a confirmar':P.passos[view][3],main,'sr-cad-h');
  const histNote=isEnd?null:cadHistNotes(d).find(x=>x.c===s.c&&x.n===view+1);
  el('p',isEnd?'Se não houver resposta até '+dm(dd)+', marque Perdido e escolha o motivo no formulário do CRM.':view<s.n?'Canal previsto: '+P.passos[view][2]+'. '+(histNote?'No CRM: “Retomada '+(view+1)+'/'+total+'” registrada em '+dm(histNote.day)+'. Sem resposta.':'Sem resposta registrada.'):'Canal previsto: '+P.passos[view][2]+'. Contato previsto para '+dm(dd)+(view===s.n+1?', depois do “Sem retorno” da etapa atual.':'.'),main,'sr-cad-p');
  const back=mk('← Voltar à etapa atual','sr-btn sr-cad-back',main);back.disabled=false;back.onclick=()=>{ui.view=-1;redraw();};
 }else if(!done){
  const step=P.passos[s.n],at=slot&&slot.slice(0,10)===s.next?' às '+slot.slice(11):'';
  el('span','Etapa '+(s.n+1)+' de '+total,meta,'sr-cad-label');
  const tm=el('span',undefined,meta,'sr-cad-time');tm.append(cadIcon('clock'));tm.append(late?'Atrasada desde '+dm(s.next):state.kind==='today'?'Hoje'+at:dm(s.next)+at);tm.dataset.kind=state.kind;
  el('span',s.n>0?'Sem retorno desde o primeiro contato · '+dm(first):'Sem resposta registrada',meta,'sr-cad-ctx');
  el('div',step[3],main,'sr-cad-h');
  el('p',step[2]+(state.kind==='next'?' · dá para fazer antes da data':'')+(s.n>0&&lastDone?' · última tentativa '+ago(lastDone)+' ('+dm(lastDone)+')':''),main,'sr-cad-p');
  const none=!slot&&currentNone(d);
  if(none||state.kind==='next'&&slot&&slot.slice(0,10)!==s.next){const w=el('div',undefined,main,'sr-cad-warn');el('span',none?'O card está sem compromisso no CRM.':'O compromisso no CRM está em '+dm(slot.slice(0,10))+' '+slot.slice(11)+'.',w);const mv=mk('Agendar para '+dm(s.next),'sr-cad-move',w);mv.title='Abre a prévia. Muda o prazo do compromisso pendente (ou cria um, se o card estiver sem) para a data da tentativa.';mv.onclick=()=>ask('cad_adiar',s.next);}
  // Canais: só abrem o WhatsApp do CRM, a mensagem pronta ou o discador. Nada disso conta como tentativa feita.
  const tools=el('div',undefined,main,'sr-cad-tools');
  const wa=panelFoldAttend(d);
  if(wa){const b=mk('','sr-cad-chan',tools);b.append(cadIcon('chat'),'Abrir WhatsApp');b.title='Abre o atendimento do WhatsApp do próprio CRM. Não registra envio.';b.disabled=false;b.onclick=()=>{panelFold.userWa=true;wa.click();cadToast(key,'WhatsApp aberto. Envio não registrado: use Sem retorno ou Respondeu depois.');redraw();};}
  const tpl=h.querySelector('.sr-templates');
  if(tpl){const b=mk('','sr-cad-chan',tools);b.append(cadIcon('copy'),'Copiar mensagem');b.title='Abre os modelos de mensagem já no modelo da cadência. Você confere e copia.';b.disabled=false;b.onclick=()=>{cadOpenTemplate(h,p);};}
  const tel=cadPhone(d);
  if(tel){const a=el('a',undefined,tools,'sr-cad-chan');a.href='tel:'+tel.replace(/[^\d+]/g,'');a.append(cadIcon('call'),'Ligar');a.title='Abre o discador para '+tel+'. Não registra ligação.';}
 }else{
  el('span','Encerramento',meta,'sr-cad-label');
  const tm=el('span',undefined,meta,'sr-cad-time');tm.append(cadIcon('clock'));tm.append((lost?'Desde ':'Até ')+dm(s.next));tm.dataset.kind=lost?'late':'next';
  if(first)el('span','Sem retorno desde o primeiro contato · '+dm(first),meta,'sr-cad-ctx');
  el('div','Todas as '+total+' tentativas feitas',main,'sr-cad-h');
  el('p','Se não responder até '+dm(s.next)+', marque Perdido e escolha o motivo no formulário do CRM.',main,'sr-cad-p');
 }
 // Próxima etapa e as duas ações principais, sempre no mesmo lugar.
 const foot=el('div',undefined,box,'sr-cad-next');
 const left=el('div',undefined,foot,'sr-cad-nextinfo'),acts=el('div',undefined,foot,'sr-cad-actions');
 if(!done){
  const lastStep=s.n+1>=total,pick=cadPick.get(key);
  const want=pick&&pick.n===s.n&&pick.day>=followDate(1)?pick.day:cadNextDate(s);
  const pv=cadPreviewCache(ctx,want,sig);
  el('small',lastStep?'Depois desta tentativa':'Próxima etapa',left);
  const nx=el('b',undefined,left);
  const label=lastStep?'Conferência final':name(s.n+1);
  if(pv.ok){nx.textContent=label+' · '+dm(pv.date)+' às '+pv.time;if(pv.date!==want){el('span','Sem vaga em '+dm(want)+': primeira vaga livre.',left,'sr-cad-hint');}}
  else nx.textContent=label+' · '+dm(want);
  if(!pv.ok&&pv.text)el('span',pv.text,left,'sr-cad-hint');
  const ch=mk(ui.date?'Fechar data':'Alterar data','sr-cad-link sr-cad-date',left);ch.disabled=false;ch.onclick=()=>{ui.date=!ui.date;redraw();};
  if(ui.date){
   const dr=el('div',undefined,left,'sr-row');
   const dt=el('input',undefined,dr);dt.type='date';dt.min=followDate(1);dt.max=followDate(FOLLOW_MAX_DAYS);dt.value=want;dt.setAttribute('aria-label','Data da próxima tentativa');dt.title=lastStep?'Conferência final nesta data':'Tentativa '+(s.n+2)+' nesta data';
   dt.onchange=()=>{if(!validDay(dt.value))return;if(dt.value<followDate(1)){cadToast(key,'A data precisa ser a partir de amanhã ('+dm(followDate(1))+').');redraw();return;}if(rbOff(dt.value)){cadToast(key,'Escolha um dia útil.');redraw();return;}cadPick.set(key,{n:s.n,day:dt.value});redraw();};
  }
  const go=mk('','sr-btn sr-cad-go',acts);go.append(lastStep?'Sem retorno · Encerrar':'Sem retorno · Próximo passo',cadIcon('arrow'));
  go.title='Confirma que você fez a tentativa '+(s.n+1)+' e não teve resposta: registra no CRM a nota "Retomada '+(s.n+1)+'/'+total+'", conclui o compromisso atual e agenda '+(lastStep?'a conferência final':'a tentativa '+(s.n+2))+(pv.ok?' para '+dm(pv.date)+' às '+pv.time:'')+'. Só mostra sucesso depois de conferir no CRM.';
  go.onclick=()=>cadGo(ctx,h,key,want);
 }else{
  el('small','Desfecho',left);el('b','Perdido a confirmar em '+dm(s.next),left);
  const lostB=mk('Perdido…','sr-btn sr-cad-lost',acts);lostB.title='Abre o formulário de perda do próprio CRM.';lostB.onclick=()=>h.querySelector('.sr-lost')?.click();
 }
 const ansBtn=mk('✓ Respondeu','sr-cad-ans',acts);ansBtn.title='O cliente respondeu: a cadência para na hora (só na memória local) e as opções aparecem aqui.';
 ansBtn.onclick=act(()=>{const x=cadGet(p,r.id);if(!x||cadSig(x)!==cadSig(s))throw Error('Cadência mudou; confira.');cadUndo.set(key,{s:x,until:Date.now()+10*60*1000});if(!cadEnd(p,r.id,'respondeu'))throw Error('Cadência mudou; confira.');ui.reply=true;ui.view=-1;cadToast(key,'Fora da cadência: respondeu depois da tentativa '+s.n+'. Cadência parada; nada foi alterado no CRM.');});
 // Menu ⋯: ações ocasionais. As que mudam a cadência pedem um segundo clique.
 if(ui.menu){
  const m=el('div',undefined,box,'sr-cad-menu');
  const item=(t,cls,fn,needs)=>{const b=mk(ui.confirm===cls?'Confirmar: '+t.replace(/…$/,''):t,'sr-cad-mi '+cls,m);if(ui.confirm===cls)b.dataset.confirm='1';b.onclick=needs&&ui.confirm!==cls?()=>{ui.confirm=cls;redraw();}:fn;return b;};
  item('Reagendar / adiar…','sr-cad-defer-open',()=>{ui.defer=!ui.defer;ui.menu=false;redraw();});
  if(!done)item('Pular etapa '+(s.n+1)+'…','sr-cad-skip',act(()=>{const x=cadGet(p,r.id);if(!x||cadSig(x)!==cadSig(s))throw Error('Cadência mudou; confira.');const n=x.n+1;cadPut(p,r.id,{...x,n,next:n>=total?cadStepDate(x.c,x.start,total):cadStepDate(x.c,x.start,n)<today?today:cadStepDate(x.c,x.start,n)});ui.menu=false;ui.confirm='';cadToast(key,'Etapa '+(s.n+1)+' pulada só no Gerenciador. O compromisso no CRM continua como está.');}),true);
  if(s.n>0)item('Voltar etapa…','sr-cad-backstep',act(()=>{const x=cadGet(p,r.id);if(!x||cadSig(x)!==cadSig(s))throw Error('Cadência mudou; confira.');cadPut(p,r.id,{...x,n:x.n-1,next:today,hist:x.hist.slice(0,-1)});ui.menu=false;ui.confirm='';cadToast(key,'Voltou para a etapa '+s.n+' só no Gerenciador. Nada foi alterado no CRM.');}),true);
  item('Reiniciar cadência…','sr-cad-restart',act(()=>{const x=cadGet(p,r.id);if(!x||cadSig(x)!==cadSig(s))throw Error('Cadência mudou; confira.');cadEnd(p,r.id,'removida');cadStart(p,r.id,x.c,1);ui.menu=false;ui.confirm='';cadToast(key,'Cadência reiniciada: tentativa 1 para hoje. Nada foi alterado no CRM.');}),true);
  item('Sair da cadência…','sr-cad-out',act(()=>{cadUndo.set(key,{s:cadGet(p,r.id),until:Date.now()+10*60*1000});if(!cadEnd(p,r.id,'removida'))throw Error('Cadência mudou; confira.');ui.menu=false;ui.confirm='';cadToast(key,'Card retirado da cadência. Nada foi alterado no CRM.');}),true);
  item(compact?'Modo completo':'Modo compacto','sr-cad-compact-toggle',()=>{cadPrefSet('compacto',!compact);ui.menu=false;redraw();});
  item('Configurar cadências','sr-cad-config',()=>{ui.menu=false;try{cadOpenConfig();}catch{}redraw();});
 }
 if(ui.defer){
  const xr=el('div',undefined,box,'sr-row sr-cad-deferrow');
  el('span',done?'Adiar a conferência final para':'Adiar a tentativa '+(s.n+1)+' para',xr,'sr-cad-note');
  const ad=el('input',undefined,xr);ad.type='date';ad.value=quickDay(1)>s.next?quickDay(1):(()=>{let x=rbAddDays(s.next,1);while(rbOff(x))x=rbAddDays(x,1);return x;})();ad.min=followDate(1);ad.max=followDate(FOLLOW_MAX_DAYS);ad.setAttribute('aria-label','Adiar a tentativa para');
  const adBtn=mk('Adiar','sr-cad-defer',xr);adBtn.title='Muda o prazo do compromisso pendente no CRM (ou cria um, se o card estiver sem) e a data da tentativa. Abre a prévia.';
  adBtn.onclick=()=>ask('cad_adiar',ad.value);
  const cl=mk('Cancelar','sr-cad-link',xr);cl.disabled=false;cl.onclick=()=>{ui.defer=false;redraw();};
 }
 cadFooter(box,d,s,P,key,ui,redraw,mk);
}
// Listas para o Meu dia e a aba Cadência (somente memória local e Kanban carregado).
function cadItems(p){
 const today=followDate(0),cfg=cadCfg(),live=liveMarkMap();
 return Object.entries(cadAll()[p]||{}).map(([id,s])=>{const P=cfg[s.c];return {id,p,s,P,state:s.st==='ativa'?cadState(s,today):null,name:norm(live.get(id)?.querySelector('a.crm360-card-title')?.textContent)||'Card',loaded:live.has(id)};});
}
function cadDueIds(p){return cadItems(p).filter(x=>x.state&&['late','today','lost'].includes(x.state.kind)).sort((a,b)=>a.s.next.localeCompare(b.s.next)).map(x=>x.id);}
let cadDayUI=null;
function cadDayRender(){
 const v=views.day;if(!v)return;const p=activePipeline();
 if(!cadDayUI){
  const u={};u.box=el('div',undefined,null,'section');el('h4','Cadência · retomadas',u.box);
  u.sum=el('p','',u.box,'muted');const row=el('div',undefined,u.box,'row');
  btn(row,'Abrir a próxima retomada',()=>{const p=activePipeline(),live=liveMarkMap(),k=cadDueIds(p).find(k=>live.has(k)&&!cardBlocked(p,k));if(!k)throw Error('Nenhuma retomada pendente carregada no Kanban. Use Carregar carteira completa.');sanOpenReport({id:k},p);});
  btn(row,'Ver carteira da cadência',()=>showTab('cad'));
  u.res=el('p','',u.box,'muted');
  u.late=el('div',undefined,u.box,'sanList');u.today=el('div',undefined,u.box,'sanList');u.lost=el('div',undefined,u.box,'sanList');
  const hero=v.querySelector('.sanHero');if(hero)hero.after(u.box);else v.prepend(u.box);
  cadDayUI=u;
 }
 const u=cadDayUI,items=cadItems(p).filter(x=>x.state);
 const by=k=>items.filter(x=>x.state.kind===k).sort((a,b)=>a.s.next.localeCompare(b.s.next));
 const late=by('late'),today=by('today'),lost=by('lost');
 u.sum.textContent=DEFAULTS[p]?`${late.length+today.length} retomadas para hoje (${late.length} atrasadas) · ${lost.length} perdido a confirmar · ${items.length} cards em cadência neste funil`:'Abra o Kanban de um funil.';
 {const parts=[];if(DEFAULTS[p])for(const [c,P] of Object.entries(cadCfg())){const st=cadStats(p,c,30);if(!st.ans&&!st.lost)continue;const best=st.ans?st.at.indexOf(Math.max(...st.at))+1:0;parts.push(P.rot+': '+st.ans+' responderam'+(best?' (mais na '+best+'ª)':'')+', '+st.lost+' perdidos');}
  u.res.textContent=parts.length?'Últimos 30 dias · '+parts.join(' · '):'';u.res.hidden=!parts.length;}
 const fill=(box,list,title,line)=>{box.replaceChildren();if(!list.length)return;el('strong',title+' · '+list.length,box);for(const x of list.slice(0,40)){const c=el('div',undefined,box,'sanItem');el('strong',x.P.curto+' '+Math.min(x.s.n+1,x.P.passos.length)+'/'+x.P.passos.length+' · '+x.name+' #'+x.id,c);el('p',line(x)+(x.loaded?'':' · fora do Kanban carregado'),c,'muted');btn(c,'Abrir card #'+x.id,()=>sanOpenReport({id:x.id},p));}if(list.length>40)el('p','+ '+(list.length-40)+' cards',box,'muted');};
 const obj=x=>x.P.passos[Math.min(x.s.n,x.P.passos.length-1)];
 fill(u.late,late,'Atrasadas',x=>'Era para '+dm(x.s.next)+' · '+obj(x)[3]+' · '+obj(x)[2]);
 fill(u.today,today,'Para hoje',x=>obj(x)[3]+' · '+obj(x)[2]);
 fill(u.lost,lost,'Perdido a confirmar',x=>'Encerramento sem resposta · conferência em '+dm(x.s.next)+' · use Perdido… no card');
}
let cadStatsDays=90;
function cadTabRender(){
 const v=views.cad;if(!v)return;v.replaceChildren();const p=activePipeline(),cfg=cadCfg(),items=cadItems(p);
 const hero=el('div',undefined,v,'sanHero');el('h4','Cadência · carteira ativa',hero);
 const act=items.filter(x=>x.state);
 el('p',DEFAULTS[p]?act.length+' cards em cadência':'Abra o Kanban de um funil.',hero,'sanCount');
 el('p',(p==='1'?'Funil Comercial':p==='2'?'Funil Renovações':'')+' · registros deste navegador e do histórico dos cards abertos.',hero,'muted');
 const tbl=(box,head,rows)=>{const t=el('table',undefined,box),hr=el('tr',undefined,el('thead',undefined,t));for(const x of head)el('th',x,hr);const b=el('tbody',undefined,t);for(const r of rows){const tr=el('tr',undefined,b);for(const x of r)el('td',String(x),tr);tr.firstChild.style.whiteSpace='nowrap';}t.querySelector('th').style.minWidth='92px';};
 const now=el('div',undefined,v,'section');el('h4','Em que tentativa está cada card',now);
 const max=Math.max(...Object.values(cfg).map(P=>P.passos.length));
 tbl(now,['Cadência',...Array.from({length:max},(_,i)=>String(i+1)),'⚑'],Object.entries(cfg).map(([c,P])=>{const l=act.filter(x=>x.s.c===c);return [P.rot,...Array.from({length:max},(_,i)=>i<P.passos.length?l.filter(x=>x.s.n===i).length:'—'),l.filter(x=>x.s.n>=P.passos.length).length];}));
 el('p','Coluna = próxima tentativa a fazer. ⚑ = todas feitas, aguardando a conferência final ou o perdido.',now,'muted');
 const resp=el('div',undefined,v,'section');el('h4','Resultados da cadência',resp);
 const per=el('div',undefined,resp,'row');
 for(const [d,t] of [[30,'30 dias'],[90,'90 dias'],[365,'12 meses']]){const b=btn(per,t,()=>{cadStatsDays=d;cadTabRender();});b.setAttribute('aria-pressed',String(cadStatsDays===d));if(cadStatsDays===d)b.style.fontWeight='700';}
 el('p','Cadências encerradas nos últimos '+(cadStatsDays===365?'12 meses':cadStatsDays+' dias')+' neste navegador. Respondeu conta quando você usa Respondeu ou registra proposta, negociação, assinatura ou pagamento num card em cadência; perdido, quando o CRM confirma a perda pelo Perdido….',resp,'muted');
 const pct=(a,b)=>b?Math.round(100*a/b)+'%':'—';
 const stats=Object.entries(cfg).map(([c,P])=>[c,P,cadStats(p,c,cadStatsDays)]).filter(x=>x[2].ans+x[2].lost);
 if(!stats.length)el('p','Nenhuma cadência encerrada no período. Os números aparecem quando os cards saem da cadência por resposta ou perdido.',resp,'cadStatSum');
 for(const [c,P,st] of stats){
  const box=el('div',undefined,resp,'cadStat');
  el('strong',P.rot+' · '+P.nome,box);
  const n=st.ans+st.lost;
  el('p',n+' encerradas · '+st.ans+' responderam ('+pct(st.ans,n)+') · '+st.lost+' perdidos ('+pct(st.lost,n)+')'+(st.mid!==null?' · resposta em '+st.mid+' dias (mediana)':''),box,'cadStatSum');
  const max=Math.max(1,...st.at);
  tbl(box,['Tentativa','Dia','Canal','Responderam','Chegaram','Taxa'],P.passos.map((x,i)=>[String(i+1),String(x[0]),x[2],st.at[i],st.reached[i],pct(st.at[i],st.reached[i])]));
  const rows=box.querySelectorAll('tbody tr');rows.forEach((tr,i)=>{const td=tr.children[3],bar=el('span','',null,'cadBar');bar.style.width=Math.round(44*st.at[i]/max)+'px';td.prepend(bar);});
  if(st.before)el('p',st.before+' responderam antes da 1ª tentativa registrada; entram na tentativa 1.',box,'muted');
  el('p',cadStatsHint(st),box,'cadStatHint');
 }
 const adj=el('details',undefined,v,'section');el('summary','Ajustes da cadência (dias)',adj);
 el('p','Dia de cada tentativa contado a partir do início. Fins de semana passam para segunda. O horário segue o limite diário do Reagendar lote.',adj,'muted');
 const inputs={};
 for(const [c,P] of Object.entries(cfg)){
  const box=el('div',undefined,adj,'section');el('h4',P.nome,box);const t=el('table',undefined,box),hr=el('tr',undefined,el('thead',undefined,t));for(const x of ['#','Dia','Canal','Objetivo'])el('th',x,hr);const b=el('tbody',undefined,t);
  inputs[c]=[];
  P.passos.forEach((x,i)=>{const tr=el('tr',undefined,b);el('td',String(i+1),tr);const inp=el('input',undefined,el('td',undefined,tr));inp.type='number';inp.min='0';inp.max='120';inp.value=x[0];inp.style.width='56px';inputs[c].push(inp);el('td',x[2],tr);el('td',x[3],tr);});
  const tr=el('tr',undefined,b);el('td','⚑',tr);const inp=el('input',undefined,el('td',undefined,tr));inp.type='number';inp.min='1';inp.max='150';inp.value=P.perdido;inp.style.width='56px';inputs[c].push(inp);el('td','—',tr);el('td','Perdido a confirmar',tr);
 }
 const row=el('div',undefined,adj,'row');
 btn(row,'Salvar dias',()=>{const out={};for(const [c,l] of Object.entries(inputs)){const n=l.map(e=>+e.value);const dias=n.slice(0,-1),fim=n.at(-1);if(!dias.every((d,i)=>Number.isInteger(d)&&d>=0&&d<=120&&(i===0||d>dias[i-1]))||!Number.isInteger(fim)||fim<=dias.at(-1)||fim>150)throw Error(CAD_BASE[c].nome+': os dias precisam ser crescentes, e o perdido depois da última tentativa.');out[c]={dias,perdido:fim};}persistChecked(localStorage,CAD_CFG_KEY,out);say('Dias da cadência salvos. Valem para as próximas datas.');cadTabRender();});
 btn(row,'Voltar ao padrão',()=>{localStorage.removeItem(CAD_CFG_KEY);say('Dias da cadência no padrão.');cadTabRender();});
}
cadLogSeed();
el('style',`.cadStat{display:grid;gap:4px;margin:8px 0 12px;padding:8px;border:1px solid rgba(127,150,175,.45);border-radius:8px}.cadStatSum{margin:0;font-weight:700}.cadStatHint{margin:0;font-weight:700;color:#b26a00}.cadBar{display:inline-block;height:8px;margin-right:6px;border-radius:2px;background:#2f9e8f;vertical-align:middle}`,sh);
const cadStyle=document.createElement('style');cadStyle.textContent=`
.sphubs-result>.sr-cad{flex:0 0 100%;display:grid;gap:5px;padding:6px 8px;border:1px solid #b4d7d3;border-radius:6px;background:#f1faf9;box-sizing:border-box}
.sphubs-result .sr-cad-head{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px}
.sphubs-result .sr-cad-tag{font:700 10px Arial,sans-serif;letter-spacing:.04em;text-transform:uppercase;background:#11675e;color:#fff;border-radius:3px;padding:2px 6px}
.sphubs-result .sr-cad-title{font-weight:700;color:#24354a}
.sphubs-result .sr-cad-sub,.sphubs-result .sr-cad-note{font-size:11px;color:#52677a}
.sphubs-result .sr-cad-hint{font-size:11px;color:#9a5b00}
.sphubs-result .sr-cad-when{font-size:11px;font-weight:700;color:#185d59}
.sphubs-result .sr-cad-when[data-kind=late],.sphubs-result .sr-cad-when[data-kind=lost]{color:#a42626}
.sphubs-result .sr-cad-steps{display:flex;flex-wrap:wrap;gap:3px}
.sphubs-result .sr-cad-step{display:inline-flex;align-items:center;gap:3px;font-size:10.5px;color:#52677a;border:1px solid #cfdbe7;border-radius:10px;padding:1px 6px;background:#fff}
.sphubs-result .sr-cad-step b{font-size:10px}
.sphubs-result .sr-cad-step.ok{background:#11675e;border-color:#11675e;color:#fff}
.sphubs-result .sr-cad-step.now{border-color:#e0115f;color:#24354a;font-weight:700;box-shadow:0 0 0 2px #e0115f22}
.sphubs-result .sr-cad-step.end{border-style:dashed;border-color:#a42626;color:#a42626}
.sphubs-result .sr-cad-today{display:flex;flex-wrap:wrap;gap:4px 8px;font-size:12px}
.sphubs-result .sr-cad-today b{color:#11675e}
.sphubs-result .sr-cad input{font:12px Arial,sans-serif;border:1px solid #a7bbce;border-radius:4px;padding:3px 5px;color:#1e3c56;background:#fff}
.sphubs-result button.sr-cad-go{background:#11675e!important;border-color:#11675e!important;color:#fff!important}
.sphubs-result button.sr-cad-ans{color:#17743e!important;border-color:#9fd0b2!important}
.sphubs-result button.sr-cad-out{color:#53687c!important}
.sphubs-result>.sr-cad.sr-cad-v2{gap:6px;padding:7px 9px}
.sphubs-result .sr-cad-v2 .sr-cad-title{font-size:12px}
.sphubs-result .sr-cad-v2 .sr-cad-when{padding:1px 7px;border-radius:9px;background:#dff1ee}
.sphubs-result .sr-cad-v2 .sr-cad-when[data-kind=late],.sphubs-result .sr-cad-v2 .sr-cad-when[data-kind=lost]{background:#fbe4e4}
.sphubs-result .sr-cad-v2 .sr-cad-when[data-kind=today]{background:#fde7f0;color:#a10d45}
.sphubs-result .sr-cad-v2 .sr-cad-steps{gap:4px}
.sphubs-result .sr-cad-v2 .sr-cad-step{gap:4px;padding:2px 7px;font-size:11px}
.sphubs-result .sr-cad-v2 .sr-cad-step em{font-style:normal;font-weight:400;color:#7a1640}
.sphubs-result .sr-cad-v2 .sr-cad-step.ok span{opacity:.85}
.sphubs-result .sr-cad-silence{font-size:11.5px;font-weight:700;color:#8a4b00}
.sphubs-result .sr-cad-v2 .sr-cad-today{padding:5px 7px;border-left:3px solid #e0115f;background:#fff;border-radius:4px}
.sphubs-result .sr-cad-actions{align-items:center;gap:6px}
.sphubs-result .sr-cad-actions input[type=date]{width:122px}
.sphubs-result button.sr-cad-ans{font-weight:700!important}
.sphubs-result button.sr-cad-quiet{background:transparent!important;border-color:transparent!important;color:#4b6478!important;text-decoration:underline;padding-left:4px!important;padding-right:4px!important}
.sphubs-result button.sr-cad-lost{color:#a42626!important;border-color:#e3b4b4!important}

.sphubs-result>.sr-cad.sr-cad-v3{gap:0;padding:0;border:1px solid #d8e1e9;border-radius:10px;background:#fff;overflow:hidden;font:13px/1.4 Arial,sans-serif;color:#142b45;box-shadow:0 2px 8px #233c560d}
.sphubs-result .sr-cad-v3 button{font:600 12.5px Arial,sans-serif!important;border-radius:7px!important;transition:background .15s,border-color .15s,box-shadow .15s}
.sphubs-result .sr-cad-v3 button:focus-visible,.sphubs-result .sr-cad-v3 a:focus-visible{outline:2px solid #559de0;outline-offset:1px}
.sphubs-result .sr-cad-ico{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.sphubs-result .sr-cad-v3>.sr-cad-head{padding:7px 12px;border-bottom:1px solid #e6edf3;gap:6px 10px}
.sphubs-result .sr-cad-v3 .sr-cad-title{font-size:13.5px;color:#13294b;letter-spacing:-.2px}
.sphubs-result .sr-cad-pill{display:inline-flex;align-items:center;gap:5px;font:700 11px Arial,sans-serif;color:#006c60;background:#dcf6ed;border-radius:20px;padding:2px 9px}
.sphubs-result .sr-cad-pill:before{content:"";width:6px;height:6px;border-radius:50%;background:#009782}
.sphubs-result .sr-cad-pill[data-kind=late],.sphubs-result .sr-cad-pill[data-kind=lost]{color:#a42626;background:#fde8e8}.sphubs-result .sr-cad-pill[data-kind=late]:before,.sphubs-result .sr-cad-pill[data-kind=lost]:before{background:#d33}
.sphubs-result .sr-cad-pill[data-kind=today]{color:#8a4b00;background:#fff1d6}.sphubs-result .sr-cad-pill[data-kind=today]:before{background:#e08a00}
.sphubs-result .sr-cad-count{font:700 11px Arial,sans-serif;color:#53677c}
.sphubs-result button.sr-cad-more{margin-left:auto;display:inline-flex;align-items:center;padding:3px 8px!important;background:#fff!important;border:1px solid #d2dde6!important;color:#24354a!important}
.sphubs-result .sr-cad-track{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));padding:8px 6px 6px;background:#f8fafc;border-bottom:1px solid #e6edf3}
.sphubs-result button.sr-cad-node{position:relative;display:grid;justify-items:center;gap:1px;background:none!important;border:0!important;padding:2px!important;color:#53677c!important;cursor:pointer;min-width:0}
.sphubs-result .sr-cad-node:after{content:"";position:absolute;top:13px;left:calc(50% + 15px);width:calc(100% - 30px);height:2px;background:#dbe4ed}
.sphubs-result .sr-cad-node:last-child:after{display:none}
.sphubs-result .sr-cad-node b{display:grid;place-items:center;width:24px;height:24px;border-radius:50%;border:1.5px solid #cedae5;background:#fff;font-size:11.5px;color:#53677c}
.sphubs-result .sr-cad-node-name{font-weight:700;font-size:11.5px;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sphubs-result .sr-cad-node small{font-size:10.5px;font-weight:400;color:#6a7d90}
.sphubs-result .sr-cad-node[data-kind=ok]{color:#006f63!important}.sphubs-result .sr-cad-node[data-kind=ok] b{background:#c0e9de;border-color:#c0e9de;color:#00594f}.sphubs-result .sr-cad-node[data-kind=ok]:after{background:#9fdccd}
.sphubs-result .sr-cad-node[data-kind=now]{color:#006f63!important}.sphubs-result .sr-cad-node[data-kind=now] b{background:#00776a;border-color:#00776a;color:#fff;box-shadow:0 0 0 3px #d3efe9}
.sphubs-result .sr-cad-node[data-kind=late]{color:#a42626!important}.sphubs-result .sr-cad-node[data-kind=late] b{background:#c62828;border-color:#c62828;color:#fff;box-shadow:0 0 0 3px #f8d7d7}
.sphubs-result .sr-cad-node[data-kind=end] b{border-style:dashed;border-color:#c98d8d;color:#a42626}
.sphubs-result .sr-cad-node[data-view="1"] b{outline:2px solid #2856a3;outline-offset:2px}
.sphubs-result .sr-cad-node:hover b{border-color:#72b5aa}
.sphubs-result .sr-cad-main{display:grid;gap:4px;padding:9px 12px}
.sphubs-result .sr-cad-meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px}
.sphubs-result .sr-cad-label{font:700 10.5px Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;color:#006c60}
.sphubs-result .sr-cad-time{display:inline-flex;align-items:center;gap:5px;font-weight:700;font-size:12px;color:#2856a3;background:#eaf1ff;border-radius:6px;padding:2px 8px}
.sphubs-result .sr-cad-time[data-kind=late]{color:#a42626;background:#fde8e8}
.sphubs-result .sr-cad-ctx{margin-left:auto;font-size:11.5px;color:#855010;background:#fff4db;border-radius:6px;padding:2px 8px}
.sphubs-result .sr-cad-h{font-size:16px;font-weight:700;color:#13294b;letter-spacing:-.3px}
.sphubs-result .sr-cad-p{margin:0;font-size:12.5px;color:#53677b}
.sphubs-result .sr-cad-warn{display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:12px;color:#8a4b00;background:#fff5e2;border-radius:6px;padding:4px 8px}
.sphubs-result .sr-cad-tools{display:flex;flex-wrap:wrap;gap:6px;margin-top:2px}
.sphubs-result .sr-cad-chan,.sphubs-result button.sr-cad-opt{display:inline-flex;align-items:center;gap:6px;padding:5px 10px!important;border:1px solid #d2dde6!important;border-radius:7px;background:#fff!important;color:#142b45!important;font:600 12.5px Arial,sans-serif;text-decoration:none;cursor:pointer}
.sphubs-result .sr-cad-chan:hover,.sphubs-result button.sr-cad-opt:hover{background:#edf5f6!important}
.sphubs-result .sr-cad-next{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;padding:8px 12px;background:#f3faf8;border-top:1px solid #e1ece9}
.sphubs-result .sr-cad-nextinfo{display:grid;gap:1px;min-width:0}
.sphubs-result .sr-cad-nextinfo small{font-size:11px;color:#53677b}
.sphubs-result .sr-cad-nextinfo b{font-size:13px;color:#13294b}
.sphubs-result .sr-cad-v3 .sr-cad-actions{display:flex;flex-wrap:wrap;gap:8px;margin-left:auto}
.sphubs-result .sr-cad-v3 button.sr-cad-go{display:inline-flex;align-items:center;gap:8px;padding:8px 14px!important;background:#00776a!important;border:1px solid #00776a!important;color:#fff!important}
.sphubs-result .sr-cad-v3 button.sr-cad-go:hover:not(:disabled){background:#005e54!important}
.sphubs-result .sr-cad-v3 button.sr-cad-go:disabled{opacity:.6}
.sphubs-result .sr-cad-v3 button.sr-cad-ans{padding:8px 14px!important;background:#fff!important;border:1px solid #72b5aa!important;color:#00695d!important}
.sphubs-result .sr-cad-v3 button.sr-cad-lost{padding:8px 14px!important;background:#fff!important;border:1px solid #e3b4b4!important;color:#a42626!important}
.sphubs-result button.sr-cad-link,.sphubs-result button.sr-cad-back{display:inline-flex;align-items:center;gap:5px;justify-self:start;background:none!important;border:0!important;color:#006f63!important;padding:2px 0!important;cursor:pointer}
.sphubs-result button.sr-cad-back{background:#00776a!important;color:#fff!important;padding:5px 10px!important;margin-top:2px}
.sphubs-result .sr-cad-menu{display:flex;flex-wrap:wrap;gap:5px;padding:7px 12px;background:#f5f8fc;border-top:1px solid #e6edf3}
.sphubs-result button.sr-cad-mi{padding:4px 9px!important;background:#fff!important;border:1px solid #d2dde6!important;color:#24354a!important}
.sphubs-result button.sr-cad-mi[data-confirm="1"]{border-color:#c62828!important;color:#a42626!important;background:#fff5f5!important}
.sphubs-result .sr-cad-deferrow{padding:7px 12px;border-top:1px solid #e6edf3;background:#f5f8fc}
.sphubs-result .sr-cad-foot{display:flex;align-items:center;gap:12px;padding:4px 12px;border-top:1px solid #e6edf3}
.sphubs-result .sr-cad-hlist{margin:0;padding:4px 12px 8px 30px;font-size:12px;color:#24354a;display:grid;gap:2px}
.sphubs-result .sr-cad-hlist small{color:#6a7d90}
.sphubs-result .sr-cad-reply{display:grid;gap:6px;padding:7px 2px 2px}
.sphubs-result .sr-cad-v3 .sr-cad-nextinfo .sr-cad-hint{font-size:11px}
.sphubs-result .sr-cad-mini .sr-cad-node small,.sphubs-result .sr-cad-mini .sr-cad-p,.sphubs-result .sr-cad-mini .sr-cad-tools{display:none}
.sphubs-result .sr-cad-mini .sr-cad-main{padding:5px 12px}.sphubs-result .sr-cad-mini .sr-cad-h{font-size:13.5px}.sphubs-result .sr-cad-mini .sr-cad-track{padding:5px 6px 3px}
@media (max-width:700px){.sphubs-result .sr-cad-node-name{display:none}.sphubs-result .sr-cad-ctx{margin-left:0}}
`;document.head.append(cadStyle);
// Os atalhos numéricos abrem uma prévia. Enter só atua no botão com foco.
document.addEventListener('keydown',e=>{
 if(document.querySelector('dialog.sphubs-sale[open]'))return;
 if(e.defaultPrevented||e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||document.hidden)return;
 // 0.9.0.0: F = Feito, sem resposta (cadência, abre a prévia) · P = Próximo marcado · C = Copiar dados do contrato.
 const letter=['f','p','c'].includes(String(e.key).toLowerCase())?String(e.key).toLowerCase():'';
 if(!['1','2','3','4','Escape','Enter'].includes(e.key)&&!letter)return;
 const target=e.composedPath()[0];
 if(!(target instanceof Element)||target.isContentEditable||target.closest('input,select,textarea,[role=textbox],form,[contenteditable]'))return;
 if(e.key==='Enter'){
  if(e.repeat&&target.closest('.sr-confirm'))e.preventDefault();
  return;
 }
 if(e.repeat||busy||scanning||resultRunning||quickRunning||followRunning||cardMoving)return;
 const d=drawer(),h=d&&one('[data-sphubs-result]',d);
 // Só age no que está à vista: com a interface nova esta faixa fica escondida, e a tecla 1 a 4 abria nela uma prévia que ninguém via e que travava o card.
 if(!h||!h.isConnected||letter!=='c'&&!h.getClientRects().length||h.closest('[inert]')||!(target===document.body||h.contains(target))||hasOtherModal()||alertDialogs().length||rescheduleUnsavedPresent())return;
 const ctx=quickContext();if(!ctx||!cardMatches(ctx,h))return;
 if(e.key==='Escape'){
  if(!resultPending&&!resultResumeOpen)return;
  e.stopImmediatePropagation();e.preventDefault();one('.sr-cancel',h).click();return;
 }
 if(letter){
  const b=letter==='p'?one('.sr-next',h):letter==='c'?one('.sphubs-ctr-copy',d):one('.sr-cad-go',h);
  if(!b||b.hidden||b.disabled||!b.getClientRects().length||letter!=='c'&&(resultPending||resultResumeOpen||completionPreview))return;
  // 0.9.6.0: F só põe o foco em "Sem retorno · Próximo passo" (que grava em um clique); Enter confirma.
  e.stopImmediatePropagation();e.preventDefault();if(letter==='f')b.focus();else b.click();return;
 }
 if(!noDraft(d)||resultPending||resultResumeOpen||completionPreview||!one('.sr-message',h).hidden||one('.sr-outcome',h).disabled)return;
 e.stopImmediatePropagation();e.preventDefault();
 if(e.key==='1'||e.key==='2')one('[data-result="'+(e.key==='1'?'sem_resposta':'whatsapp')+'"]',h).click();
 else{const menu=one('.sr-outcome',h);menu.value=e.key==='3'?'proposta':'negociacao';menu.dispatchEvent(new Event('change'));}
 const go=one('.sr-go',h),ok=one('.sr-ok',h);
 if(resultPending?.ok)(go.hidden?ok:go).focus();
},true);
// Aba Meu dia: atendidos hoje, falta classificar e aguardando retorno há mais tempo.
const dayView=views.day;let dayUI=null;
{
 const v=dayView,u={};const hero=el('div',undefined,v,'sanHero');el('h4','Meu dia',hero);u.count=el('p','',hero,'sanCount');u.sub=el('p','',hero,'muted');
 const actions=el('div',undefined,hero,'row');
 u.chips=el('div',undefined,hero,'dayChips');u.nextBtn=btn(actions,'Próximo da fila',()=>dayNext());u.nextBtn.classList.add('primary');hero.insertBefore(u.chips,actions);
 btn(actions,'Reagendar marcados',()=>dayToBatch());
 u.queue=el('p','',hero,'muted');u.due=el('details',undefined,v,'section');
 u.dueHead=el('summary','Compromissos vencidos',u.due);
 // 0.9.5.1: atalho direto para reagendar em lote os seus vencidos que não estão em cadência.
 u.dueGo=btn(u.due,'Reagendar meus atrasados fora da cadência',()=>myOverdue());u.dueGo.classList.add('primary');
 u.dueList=el('div',undefined,u.due,'sanList');
 u.idle=el('details',undefined,v,'section');u.idleHead=el('summary','Sem atendimento recente',u.idle);
 u.days=field(u.idle,'Dias desde o último atendimento local','number');u.days.min=1;u.days.max=45;u.days.value=5;u.days.onchange=dayRender;
 u.idleList=el('div',undefined,u.idle,'sanList');
 const fc=el('div',undefined,v,'section');u.fc=fc;el('h4','Falta classificar',fc);el('p','Atendimentos registrados hoje pelo gerenciador e ainda sem resultado. Abra o card e use a faixa "Resultado".',fc,'muted');u.todo=el('div',undefined,fc,'sanList');
 const aw=el('div',undefined,v,'section');el('h4','Aguardando retorno há 5 dias ou mais',aw);el('p','Quando o cliente responder, abra o card e use "Atualizar resultado".',aw,'muted');u.wait=el('div',undefined,aw,'sanList');
 const rs=el('div',undefined,v,'section');el('h4','Retomar até hoje',rs);u.resume=el('div',undefined,rs,'sanList');
 el('p','O resumo considera atendimentos registrados pelo gerenciador, inclusive em lote. Contatos feitos diretamente no CRM podem faltar. Se houver várias atividades no mesmo card, escolha a correta no histórico do CRM.',v,'muted');
 el('p','Textos e modelos novos ficam nesta aba até a página ser recarregada. Operações incertas devem ser conferidas em Pendências.',v,'muted');
 dayUI=u;
}
let dayQueue=[];
function dayNext(){
 ensureBoardIdle();
 const p=activePipeline(),live=liveMarkMap();
 const x=dayQueue.find(x=>x.p===p&&live.has(x.id)&&!cardBlocked(p,x.id));
 if(!x)throw Error('Sem próximos cards disponíveis. Carregue o funil ou confira Pendências.');
 sanOpenReport(x,p);
 dayQueue=dayQueue.filter(y=>y!==x);dayQueue.push(x);
}
async function dayToBatch(){
 ensureBoardIdle();const p=activePipeline();
 if(p!==boardPid||!boardSelection.size)throw Error('Marque os cards desejados no Kanban primeiro.');
 scan();rbUI.source='marks';showTab('resched');
}
function dayRender(){
 renewVisibility();
 if(!dayUI)return;const u=dayUI,p=activePipeline(),today=followDate(0),m=(resultNow()[p])||{};
 const list=Object.entries(m).map(([id,e])=>({id,...e}));const live=liveMarkMap();
 const name=x=>(norm(live.get(x.id)?.querySelector('a.crm360-card-title')?.textContent)||'Card')+' #'+x.id;
 const todays=list.filter(x=>x.attended&&x.day===today),todo=todays.filter(x=>!x.result),wait=list.filter(x=>x.attended&&(x.result==='aguardando'||!x.result)&&x.day<today&&(x.set||x.day)<=followDate(-5)).sort((a,b)=>(a.set||a.day).localeCompare(b.set||b.day)),resume=list.filter(x=>x.result==='retomar'&&x.until&&x.until<=today).sort((a,b)=>a.until.localeCompare(b.until));
 u.count.textContent=DEFAULTS[p]?`${todays.length} atendidos hoje · ${todo.length} a classificar`:'Abra o Kanban de um funil.';
 u.sub.textContent=DEFAULTS[p]?(p==='1'?'Funil Comercial':'Funil Renovações')+' · '+dm(today):'';
 const fill=(box,items,line,empty)=>{box.replaceChildren();if(!items.length){el('p',empty,box,'muted');return;}for(const x of items){const c=el('div',undefined,box,'sanItem');el('strong',name(x),c);el('p',line(x),c,'muted');btn(c,'Abrir card #'+x.id,()=>sanOpenReport({id:x.id},p));}};
 fill(u.todo,todo,()=> 'Atendido hoje · sem resultado','Nada a classificar.');
 fill(u.wait,wait,x=>(x.result?'Aguardando retorno desde ':'Atendido sem resultado em ')+dm(x.set||x.day),'Ninguém aguardando há 5 dias ou mais.');
 fill(u.resume,resume,x=>'Retomar em '+dm(x.until),'Nenhum retorno vencido.');
 const due=[];
 for(const [k,c] of live){
  const signals=all('.crm360-card-task-signal',c);
  if(signals.length===1&&classify(signals[0])==='overdue')due.push({id:k,day:(c.dataset.nextDueAt||'').slice(0,10),mine:dueOwner(p,k,c).owner==='mine',cad:dueInCadence(p,k)});
 }
 due.sort((a,b)=>a.day.localeCompare(b.day));
 const idle=list.filter(x=>x.attended&&x.result!=='perdido'&&x.day<=followDate(-Math.min(45,Math.max(1,+u.days.value||5)))).sort((a,b)=>a.day.localeCompare(b.day));
 const blocked=holdEntries().filter(e=>e.pipeline===p&&e.blocked);
 const assigned=due.filter(x=>x.mine),free=assigned.filter(x=>!x.cad);
 let cadIds=[];try{cadIds=cadDueIds(p);}catch{}
 const ids=new Set([...cadIds,...todo,...resume,...assigned,...wait].map(x=>typeof x==='string'?x:x.id));
 const queued=dayQueue.filter(x=>x.p===p&&ids.delete(x.id));
 dayQueue=queued.concat(Array.from(ids,id=>({id,p})));
 u.queue.textContent=(p===boardPid&&boardSelection.size?boardSelection.size+' marcados no Kanban · ':'')+'Fila do dia: '+dayQueue.length+' card(s), na ordem retomadas, a classificar, retornos, vencidos seus e aguardando.';
 // 0.8.8.0: contadores do dia clicáveis, cada um leva ao lugar onde se resolve.
 u.nextBtn.textContent=dayQueue.length?'Próximo da fila ('+dayQueue.length+')':'Próximo da fila';
 u.chips.replaceChildren();
 const chip=(n,label,go,warn)=>{const b=el('button',undefined,u.chips,'dayChip'+(n&&warn?' warn':'')+(n?'':' zero'));b.type='button';el('strong',String(n),b);el('span',label,b);b.onclick=()=>{try{go();}catch(e){say(e.message);}};};
 const to=e=>{if(!e)return;if(e.tagName==='DETAILS')e.open=true;e.scrollIntoView({block:'start',behavior:'smooth'});};
 try{if(monState.pays)chip(monState.groups.length,'pagamentos novos',()=>to(monUI.box),true);}catch{/* monitor ainda não montado */}
 chip(cadIds.length,'retomadas',()=>to(cadDayUI?.box));
 chip(todo.length+resume.length,'a classificar / retornos',()=>to(todo.length||!resume.length?u.fc:u.resume.parentElement));
 chip(due.length,'vencidos'+(due.length?' ('+assigned.length+' seus · '+free.length+' fora da cadência)':''),()=>{if(free.length)myOverdue();else to(u.due);});
 chip(blocked.length,'pendências',()=>showTab('holds'),true);
 u.dueHead.textContent=due.length+' vencidos no Kanban carregado · '+assigned.length+' seus na última leitura · '+free.length+' fora da cadência';
 u.dueGo.textContent='Reagendar meus atrasados fora da cadência ('+free.length+')';u.dueGo.disabled=!free.length;
 u.idleHead.textContent=idle.length+' sem atendimento recente no gerenciador';
 fill(u.dueList,due,x=>(validDay(x.day)?dm(x.day)+' · ':'')+(x.mine?'Seu na última leitura'+(x.cad?' · em cadência':''):'Confira o responsável no CRM'),'Sem vencidos visíveis.');
 fill(u.idleList,idle,x=>'Último atendimento local em '+dm(x.day),'Sem cards neste intervalo.');
 try{payRender();}catch{/* seção de pagamentos ainda não montada */}
 try{cadDayRender();}catch(e){console.warn('SPHubs cadência',e);}
}
// 0.7.1.0: Pagamentos e contratos no Meu dia. Só leitura completa: as mesmas listagens que as páginas Faturas, Contratos e Clientes
// fazem ao abrir (POST /invoices/table, /contracts/table e /clients/table, todas as páginas) e o GET /load do card para saber o cliente.
// Nada é gravado; nada vai para a memória local (os dados ficam só na memória da aba até recarregar).
const PAY_MAX_CARDS=60,PAY_PAGE=1000,PAY_BACK_DAYS=180;
let payState={busy:false,p:'',at:'',err:'',items:null,note:'',sum:null,late:null};const payClientCache=new Map();
const payNum=s=>{
 const m=norm(s).match(/^R\$ *((?:\d{1,3}(?:\.\d{3})+|\d+)),(\d{2})$/);
 if(!m)return NaN;
 const cents=Number(m[1].replace(/\./g,'')+m[2]);
 return Number.isSafeInteger(cents)?cents/100:NaN;
};
function validDay(day){return typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&dateKey(new Date(day+'T12:00:00'))===day;}
const payDates=s=>(String(s).match(/\b\d{2}\/\d{2}\/\d{4}\b/g)||[]).map(t=>{
 const day=t.slice(6)+'-'+t.slice(3,5)+'-'+t.slice(0,2);
 if(!validDay(day))throw Error('Data financeira inválida. Confira no CRM.');
 return day;
});
function payText(h){
 const text=String(h??'');
 if(!/[<&]/.test(text))return norm(text);
 const t=document.createElement('template');t.innerHTML=text;
 return norm(t.content.textContent);
}
const payCents=v=>Math.round(v*100);
function payRowKey(path,html,cells,row){
 const kind=path.split('/')[0];
 if(kind==='contracts')return id(cells[0]);
 if(kind==='clients')return payClientOf(html)||id(cells[1]);
 if(kind==='invoices'){
  const m=html.match(/\/invoices\/(?:invoice|list_invoices|view)\/(\d+)\b/);
  return m?.[1]||String(row.DT_RowId||'')||cells.find(s=>/^(?:FAT|INV|FT)[\s#.-]*\d+/i.test(s))||cells[0]||cells[1];
 }
 return cells[0];
}
function requireClient(html,filter){
 const list=[...new Set((html.match(/clients\/client\/\d+/g)||[]).map(payClientOf))];
 if(list.length>1||filter&&list.length&&list[0]!==filter)throw Error('Vínculo financeiro divergente. Confira na ficha do cliente.');
 const k=list[0]||filter;
 if(!id(k)||k==='0')throw Error('Registro sem código de cliente. Confira a listagem no CRM.');
 return k;
}
function payProgress(message){if(payState.busy){payState.note=message;payUI.status.textContent=' '+message;}}


const payMoney=v=>Number.isFinite(v)?'R$ '+v.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
async function payTablePage(path,ncols,start,scope){
 const c=window.csrfData;if(!c?.token_name||!c.hash)throw Error('Token do CRM não encontrado. Recarregue a página.');
 const b=new URLSearchParams({draw:'1',start:String(start),length:String(PAY_PAGE),'search[value]':'','search[regex]':'false','order[0][column]':'0','order[0][dir]':'desc'});
 for(let i=0;i<ncols;i++){b.set(`columns[${i}][data]`,String(i));b.set(`columns[${i}][searchable]`,'true');b.set(`columns[${i}][orderable]`,'true');}
 b.set(c.token_name,c.hash);
 const j=await readFinancialJSON('/admin/'+path,{method:'POST',body:b},scope);
 const rows=j.aaData??j.data,count=j.iTotalDisplayRecords??j.recordsFiltered??j.iTotalRecords??j.recordsTotal;
 if(j.iTotalDisplayRecords!=null&&j.recordsFiltered!=null&&+j.iTotalDisplayRecords!==+j.recordsFiltered)throw Error('Totais da listagem divergentes.');
 if(!Array.isArray(rows)||!/^\d+$/.test(String(count))||!Number.isSafeInteger(+count)||+count>20*PAY_PAGE)throw Error('Total da listagem não confirmado. Confira no CRM.');
 if(rows.length!==Math.min(PAY_PAGE,+count-start))throw Error('Página financeira incompleta. Atualize a leitura.');
 return {total:+count,rows:rows.map(row=>{
  if(!row||typeof row!=='object')throw Error('Formato de linha alterado.');
  const keys=Object.keys(row).filter(k=>/^\d+$/.test(k));
  if(keys.length!==ncols||keys.some((k,i)=>String(i)!==k))throw Error('As colunas da listagem mudaram. Conferência financeira suspensa.');
  const raw=keys.map(k=>row[k]),html=raw.join(' '),cells=raw.map(payText),key=payRowKey(path,html,cells,row);
  if(path==='clients/table'){
   const t=document.createElement('template');t.innerHTML=String(raw[2]??'');
   t.content.querySelectorAll('.row-options,.dropdown-menu,button,script,style').forEach(e=>e.remove());
   cells[2]=norm(t.content.textContent).replace(/Ver\s*\|\s*Contatos\s*\|\s*(?:DELETE|Excluir)\s*$/i,'').trim();
  }
  if(!key||key==='0')throw Error('Registro financeiro sem identificação única.');
  return {html,cells,key};
 })};



}
// Leitura completa: página por página até o total que o próprio CRM informa (limite de segurança de 20 páginas).
async function payTable(path,ncols,label,scope='finance'){
 const out=[],seen=new Set();let total=null;
 for(let start=0;total===null||start<total;start+=PAY_PAGE){
  payProgress('Lendo '+label+'… '+out.length+(total!==null?' de '+total:''));
  const page=await payTablePage(path,ncols,start,scope);
  if(total!==null&&total!==page.total)throw Error('A lista de '+label+' mudou durante a leitura.');
  total=page.total;
  for(const row of page.rows){
   if(seen.has(row.key))throw Error('Registro repetido na lista de '+label+'. Atualize a leitura.');
   seen.add(row.key);out.push(row);
  }
 }
 if(out.length!==total)throw Error('Leitura incompleta de '+label+'.');
 return out;




}
const payClientOf=html=>(String(html).match(/clients\/client\/(\d+)/)||[])[1]||'';
// bad = lista que recebe o motivo de cada linha fora do padrão; ela é pulada e quem chamou avisa. Sem bad (conferência de uma venda), qualquer linha estranha
// interrompe: ali uma cobrança a menos daria um resultado errado.
function payEach(rows,read,bad=null){
 const out=[];for(const r of rows)try{out.push(read(r));}catch(e){if(!bad)throw e;bad.push(e.message);}
 if(bad?.length&&rows.length&&!out.length)throw Error(bad.at(-1));
 return out;
}
async function payInvoices(cid='',scope='finance',bad=null){
 return payEach(await payTable('invoices/table'+(cid?'/'+cid:''),11,'faturas',scope),({html,cells,key})=>{
  const ds=cells.flatMap(payDates),st=fold(cells[10]);
  if(!/^(pago|nao pago|vencido|parcialmente pago|cancelado|rascunho)$/.test(st))throw Error('Situação de fatura não reconhecida na última coluna. Confira a listagem.');
  const amount=payNum(cells.find(t=>/R\$/.test(t))||'');
  if(!st||!ds.length||!Number.isFinite(amount))throw Error('Valor, data ou situação de fatura não reconhecidos. Confira a listagem no CRM.');
  const client=requireClient(html,cid);
  return {key,client,name:monName(html)||'Cliente '+client,amount,date:ds[0],due:ds[ds.length-1],status:st};
 },bad);

}
async function payContracts(cid='',scope='finance'){
 return (await payTable('contracts/table'+(cid?'/'+cid:''),9,'contratos',scope)).map(({html,cells})=>{
  const ds=cells.flatMap(payDates),sig=cells.find(t=>/^(nao )?assinado$/.test(fold(t)));
  const value=payNum(cells.find(t=>/R\$/.test(t))||'');
  if(!id(cells[0])||!ds.length||!Number.isFinite(value))throw Error('Contrato sem número, data ou valor válido. Confira a listagem no CRM.');
  return {id:id(cells[0]),client:requireClient(html,cid),value,start:ds[0],signed:sig?fold(sig)==='assinado':null};
 });

}
// Clientes: guarda só número e nomes (razão social e fantasia), para ligar card sem cliente pelo nome e mostrar quem está vencido.
async function payClients(){
 const m=new Map();
 for(const {html,cells} of await payTable('clients/table',15,'clientes')){const cid=payClientOf(html)||id(cells[1]);if(!cid||m.has(cid)||id(cells[1])&&id(cells[1])!==cid)throw Error('Cliente não identificado de forma única.');m.set(cid,{name:cells[2]||'',alt:cells[12]||''});}
 return m;
}
const payKey=s=>fold(s).replace(/\b(ltda|me|epp|eireli|s\/?a|ss)\b/g,'').replace(/[^a-z0-9]+/g,' ').trim();
async function payCardInfo(cid,stamp){
 if(!id(cid)||String(cid)==='0')throw Error('Card inválido.');
 const k=cid+'|'+stamp,fresh=String(stamp).startsWith('won-'),cached=payClientCache.get(k);
 if(!fresh&&stamp&&cached&&Date.now()-cached.at<300000)return cached.value;
 const j=await crmCardJSON(cid,{},'finance',['rnv_panel']);
 const o=j?.data?.bootstrap?.opportunity;
 if(!o||[o.id,o.opportunity_id,j?.data?.opportunity_id].some(v=>v!=null&&String(v)!==String(cid))||o.pipeline_id!=null&&String(o.pipeline_id)!==activePipeline())throw Error('Identificação do card divergente na leitura do CRM.');



 if(o.renewal_contract_id&&!id(o.renewal_contract_id))throw Error('Contrato de renovação não identificado.');
 // 0.8.4.1: o contrato novo da renovação (rnv_panel.new_contract_id) nunca é tratado como o contrato anterior.
 const nc=id(j?.data?.bootstrap?.rnv_panel?.new_contract_id);
 const v={client:id(o.client_id)&&String(o.client_id)!=='0'?id(o.client_id):'',name:norm(o.header_company_name||o.client_company||o.lead_company),created:/^\d{4}-\d{2}-\d{2}/.test(o.created_at||'')?o.created_at.slice(0,10):'',rc:id(o.renewal_contract_id)&&String(o.renewal_contract_id)!=='0'&&id(o.renewal_contract_id)!==nc?id(o.renewal_contract_id):''};
 if(!validDay(v.created)||v.created>followDate(0))v.created='';
 if(!fresh&&stamp){
  if(payClientCache.size>=120)payClientCache.delete(payClientCache.keys().next().value);
  payClientCache.set(k,{at:Date.now(),value:v});
 }
 return v;
}
function payCandidates(){
 const board=one('#crm360-kanban-board');if(!board)return [];const out=[];
 for(const col of all('.crm360-kanban-column',board)){
  const head=col.querySelector('.crm360-kanban-column-header'),stage=norm(head?.innerText).replace(/\s+\d+\s+neg[oó]cios?.*$/i,'');
  if(!/quente|ass\.|\/\s*pag/.test(fold(stage)))continue;
  for(const c of all('.crm360-kanban-card[data-id]',col)){const cid=id(c.getAttribute('data-id'));if(!cid||c.getAttribute('data-status')!=='open')continue;
   out.push({id:cid,stage,amount:parseFloat(c.getAttribute('data-amount')),stamp:c.getAttribute('data-updated-at')||''});}
 }
 if(new Set(out.map(c=>c.id)).size!==out.length)throw Error('Há cards repetidos no Kanban. Atualize a tela.');return out;
}
// Venda atual = contratos e faturas a partir de 7 dias antes da criação do card (no máximo 180 dias para trás).
// Faturas em aberto mais antigas do mesmo cliente aparecem à parte, como pendência anterior.
function payClassify(card,since,invAll,ctrAll){
 const inv=invAll.filter(x=>x.date>=since),ctr=ctrAll.filter(x=>x.start>=since);
 const older=invAll.filter(x=>x.date<since&&(x.status==='vencido'||x.status==='nao pago'||x.status==='parcialmente pago'));
 const ctrSigned=ctr.filter(x=>x.signed===true),ctrOpen=ctr.filter(x=>x.signed===false),live=inv.filter(x=>x.status!=='cancelado'&&x.status!=='rascunho');
 const paid=live.filter(x=>x.status==='pago'&&x.amount>0&&x.date<=followDate(0)),late=live.filter(x=>x.status==='vencido'),pend=live.filter(x=>x.status!=='pago');
 const sum=a=>a.reduce((s,x)=>s+(x.amount||x.value||0),0),invTotal=sum(live),ctrTotal=sum(ctrSigned.length?ctrSigned:ctrOpen);
 const ref=ctrSigned.length?ctrTotal:live.length?invTotal:ctrOpen.length?ctrTotal:NaN;
 let rank,label,kind='';
 if(!live.length&&!ctr.length){rank=4;label='Sem contrato nem fatura desde '+dm(since);}
 else if(ctr.length>1){rank=0;kind='warn';label='Mais de um contrato no período. Confira o vínculo da venda.';}
 else if(ctr.some(x=>x.signed==null)){rank=0;kind='warn';label='Assinatura não identificada. Confira o contrato.';}
 else if(ctr.some(x=>!id(x.id)||x.id==='0')){rank=0;kind='warn';label='Contrato sem identificação segura.';}
 else if(live.some(x=>!Number.isFinite(x.amount)||!(x.amount>0)||!['pago','nao pago','parcialmente pago','vencido'].includes(x.status))){rank=0;kind='warn';label='Valor ou situação de fatura a conferir.';}
 else if(ctrOpen.length){rank=0;kind='warn';label='Contrato não assinado'+(paid.length?' · há pagamento para conferir':late.length?' · fatura vencida':'');}
 else if(!ctrSigned.length){rank=0;kind='warn';label=paid.length?'Pagamento sem contrato assinado no período':'Fatura sem contrato no período';}
 else if(!Number.isSafeInteger(payCents(ctrTotal))||payCents(ctrTotal)/100!==ctrTotal||!(ctrTotal>0)||live.some(x=>!(x.amount>0)||x.status==='pago'&&x.date>followDate(0))||payCents(invTotal)>payCents(ctrTotal)){rank=0;kind='warn';label='Valores ou datas divergentes. Confira antes de usar Ganho.';}
 else if(!live.length){rank=1;label='Contrato assinado · sem fatura ainda';}
 else if(!paid.length){rank=1;label=late.length?'Pagamento vencido desde '+dm(late.map(x=>x.due).sort()[0]):'Aguardando pagamento · vence '+dm(pend.map(x=>x.due).sort()[0]);kind=late.length?'error':'';}
 else{rank=2;kind='ok';label='Pagamento identificado · '+paid.length+' de '+live.length+' faturas pagas'+(late.length?' · '+late.length+' vencidas':'')+'. Confira o vínculo com o contrato e o encaminhamento da tarefa.';}
 const parts=['Card '+payMoney(card.amount)];
 if(ctr.length)parts.push('Contrato '+payMoney(ctrTotal)+(ctr.some(x=>x.signed==null)?' (assinatura a conferir)':ctrSigned.length?'':' (não assinado)')+(ctr.length>1?' · '+ctr.length+' contratos':''));
 if(live.length)parts.push('Faturas '+payMoney(invTotal)+' ('+live.length+')');
 const warn=[];if(Number.isFinite(ctr.length?ctrTotal:ref)&&Number.isFinite(card.amount)&&payCents(ctr.length?ctrTotal:ref)!==payCents(card.amount))warn.push('valor do card diferente do '+(ctr.length?'contrato':'faturado'));
 if(ctrSigned.length&&live.length&&payCents(ctrTotal)!==payCents(invTotal))warn.push('contrato e faturas não batem');
 if(ctrSigned.length&&live.length&&Number.isFinite(card.amount)&&payCents(card.amount)!==payCents(invTotal))warn.push('valor do card diferente do total faturado');
 if(ctr.length>1)warn.push('cliente com mais de um contrato no período: confira qual é deste card');
 if(older.length)warn.push('cliente tem '+older.length+' fatura'+(older.length>1?'s':'')+' anterior'+(older.length>1?'es':'')+' em aberto ('+payMoney(sum(older))+')');
 return {rank,label,kind,line:parts.join(' · '),warn:warn.join(' · ')};
}

async function payRefresh(){
 if(payState.busy)return;const p=activePipeline();
 if(!DEFAULTS[p]){payState={...payState,err:'Abra o Kanban de um funil.',items:null};dayRender();return;}
 if(scanning||busy||followRunning||quickRunning||resultRunning)throw Error('Aguarde a operação atual.');
 payState={busy:true,p,at:'',err:'',items:null,note:'Lendo…',sum:null,late:null};dayRender();
  const job=payState;
  const checkJob=()=>{if(payState!==job||activePipeline()!==p)throw Error('Funil alterado. Atualize a leitura do funil atual.');};
 try{
  const inv=await payInvoices();checkJob();const ctr=await payContracts();checkJob();const cli=await payClients();checkJob();
  const by=(a,k)=>{const m=new Map();for(const x of a)(m.get(x[k])||m.set(x[k],[]).get(x[k])).push(x);return m;},invBy=by(inv,'client'),ctrBy=by(ctr,'client');
  const byName=new Map();for(const [cid,c] of cli)for(const n of [c.name,c.alt]){const k=payKey(n);if(k.length<4)continue;byName.set(k,byName.has(k)&&byName.get(k)!==cid?'':cid);}
  const tot=st=>{const a=inv.filter(x=>x.status===st);return {n:a.length,v:a.reduce((s,x)=>s+x.amount,0)};};
  const sum={paid:tot('pago'),open:tot('nao pago'),late:tot('vencido'),inv:inv.length,ctr:ctr.length,unsigned:ctr.filter(x=>x.signed===false).length,cli:cli.size};
  const late=[...by(inv.filter(x=>x.status==='vencido'),'client')].map(([cid,a])=>({cid,name:cli.get(cid)?.name||'Cliente '+cid,v:a.reduce((s,x)=>s+x.amount,0),n:a.length,due:a.map(x=>x.due).sort()[0]})).sort((a,b)=>a.due.localeCompare(b.due));
  const cards=payCandidates(),items=[],cache=new Map();let n=0;
  const list=cards.slice(0,PAY_MAX_CARDS),infos=new Array(list.length);let next=0;
  let failed=false;
  const worker=async()=>{
   try{
    while(!failed&&next<list.length){
     checkJob();const i=next++;
     infos[i]=await payCardInfo(list[i].id,list[i].stamp);
     if(failed)return;
     checkJob();payProgress('Lendo cards… '+(++n)+' de '+list.length);
    }
   }catch(e){failed=true;throw e;}
  };
  await worker();checkJob();
  list.forEach((c,i)=>{const info=infos[i];let cid=info.client,byNameHit=false;
   if(!cid&&info.name){const hit=byName.get(payKey(info.name));if(hit){cid=hit;byNameHit=true;}}
   if(byNameHit||!cid||!info.created){
    items.push({...c,rank:3,kind:'warn',label:!info.client?'Card sem cliente vinculado':'Data de criação não confirmada',line:'Card '+payMoney(c.amount),warn:byNameHit?'Coincidência de nome. Confira o vínculo no CRM. Nenhum pagamento atribuído.':'Confira os dados do card no CRM.'});return;
   }
   const raw={client:cid,created:info.created,rc:info.rc,stamp:c.stamp,inv:invBy.get(cid)||[],ctr:ctrBy.get(cid)||[]};
   const {result:x,contract}=saleAssessment(c,info,raw.inv,raw.ctr);
   cache.set(c.id,{...raw,signed:contract?.signed});
   items.push({...c,...x});});
  items.sort((a,b)=>b.rank===2&&a.rank!==2?1:a.rank===2&&b.rank!==2?-1:a.rank-b.rank);

  payState={busy:false,p,at:new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}),err:'',items,sum,late,cache,day:followDate(0),readAt:Date.now(),note:cards.length>PAY_MAX_CARDS?'Mostrando os primeiros '+PAY_MAX_CARDS+' cards.':''};
 }catch(e){payState={busy:false,p,at:'',failedAt:Date.now(),err:e.message+' Use Atualizar pagamentos para tentar novamente.',items:null,note:'',sum:null,late:null};}
 finally{payState.busy=false;dayRender();}
}
// 0.7.2.0: Ganho pelo valor do contrato. O gerenciador só abre o formulário de Ganho do próprio CRM e preenche "Valor final"
// com o valor integral do contrato assinado (parcelado conta inteiro). Data, responsável e o Salvar ficam com você, no CRM.
// A prévia identifica o cliente. Ao confirmar o Ganho, todos os valores são consultados novamente.


async function payClientData(cid){const inv=await payInvoices(cid),ctr=await payContracts(cid);return {inv,ctr,at:Date.now()};}




// Mesma avaliação para Pagamentos e Ganho. A prévia pode usar a leitura recente do funil.
// A confirmação sempre relê o cliente e compara também o valor do card.
function saleSince(info){const floor=followDate(-PAY_BACK_DAYS),first=followDate(-7,new Date(info.created+'T12:00:00'));return first<floor?floor:first;}
// O contrato anterior da renovação começou antes do card. Contrato iniciado na criação do card ou depois é a venda nova.
const saleClientContracts=(info,ctrAll)=>ctrAll.filter(v=>v.client===info.client&&!(v.id===info.rc&&v.start<info.created));
const saleContracts=(info,ctrAll)=>saleClientContracts(info,ctrAll).filter(v=>v.start>=saleSince(info));
function saleAssessment(card,info,invAll,ctrAll){
 const since=saleSince(info);
 const invoices=invAll.filter(v=>v.client===info.client);
 const contracts=saleClientContracts(info,ctrAll);
 const result=payClassify(card,since,invoices,contracts);
 const active=saleContracts(info,ctrAll);
 const inv=invoices.filter(v=>v.date>=since&&!['cancelado','rascunho'].includes(v.status));
 const contract=active.length===1?active[0]:null;
 return {result,contract,inv};
}
function recentPayment(p,k){
 const age=Date.now()-payState.readAt;
 if(payState.busy||payState.err||payState.p!==p||!(age>=0&&age<600000)||payState.day!==followDate(0))return null;
 const hit=payState.cache?.get(k);
 if(!hit)return null;
 const card=liveCard({id:k})?.closest('.crm360-card');
 if(!card||card.dataset.updatedAt!==hit.stamp||!hit.stamp)return null;
 return {...hit,age};
}
async function wonPreview(ctx,force=false){
 const {r,p}=ctx,info=await payCardInfo(r.id,'won-'+Date.now());
 if(!info.created||!validDay(info.created)||info.created>followDate(0))return {p,id:r.id,ok:false,text:'Data de criação não confirmada. Confira o card no CRM.'};
 if(!info.client)return {p,id:r.id,ok:false,text:'Card sem cliente vinculado no CRM. Use o Ganho do próprio CRM.'};
 const hit=force?null:recentPayment(p,r.id);
 const cache=hit&&hit.client===info.client&&hit.created===info.created&&hit.rc===info.rc?hit:null;
 const raw=cache||await payClientData(info.client);
 const amount=parseFloat(liveCard(r)?.closest('.crm360-card')?.dataset.amount);
 const {result,contract,inv}=saleAssessment({amount},info,raw.inv,raw.ctr);
 const prefix=cache?'Pagamentos · leitura de '+Math.floor(cache.age/60000)+' min atrás. ':'';
 const summary=prefix+result.label+' · '+result.line+'. '+(result.warn?'Atenção, '+result.warn+'. ':'');
 if(result.rank!==2||!contract)return {p,id:r.id,ok:false,text:summary};
 const value=contract.value;
 const evidence=JSON.stringify([p,r.id,info.client,info.created,info.rc,contract.id,contract.start,payCents(value),payCents(amount),inv.map(x=>[x.key,x.date,x.due,x.status,payCents(x.amount)]).sort()]);
 return {p,id:r.id,ok:true,value,evidence,client:info.client,stage:ctx.d?stageOf(ctx.d):'',
  text:summary+'Contrato #'+contract.id+' assinado em vigor desde '+dm(contract.start)+'. Confira a venda antes de abrir Ganho pelo valor integral do contrato de '+payMoney(value)+'. A confirmação final é sua no CRM.'+nativeDateWarning()};
}
async function wonConfirm(ctx,prev){
 const {r,p,d}=ctx;
 if(resultRunning||scanning||busy||followRunning||quickRunning)throw Error('Aguarde a operação atual.');
 if(!prev.ok||prev.p!==p||prev.id!==r.id||!prev.evidence||!(prev.value>0)||!Number.isFinite(prev.value))throw Error('Prévia de Ganho inválida.');
 resultRunning=true;
 try{
  await executionLock(async()=>{
   function current(allowed=null){
    assertCardFree(p,r.id);
    const ctx=mutationContext(d,r,prev.stage,{pipeline:p,modal:allowed});
    if(String(ctx.s.bootstrap.opportunity.client_id)!==prev.client)throw Error('Cliente alterado. Confira o card.');
    return ctx;
   }
   current();
   const refreshed=await wonPreview(ctx,true);
   if(!refreshed.ok||refreshed.evidence!==prev.evidence||refreshed.value!==prev.value||refreshed.stage!==prev.stage)throw Error('Os dados da venda mudaram. Gere uma nova prévia.');
   const n=current(),b=one('header .crm360-occ-mark-won[data-id]',d);
   if(!b||!visible(b)||b.disabled||id(b.dataset.id)!==r.id||visible(one('#crm360-modal-won')))throw Error('Feche outras janelas e confira o card.');
   const original=String(n.s.bootstrap.opportunity.amount||'');
   b.click();
   let modal,field;
   for(let i=0;i<30;i++){
    modal=one('#crm360-modal-won');field=modal&&one('#crm360-won-amount',modal);
    if(visible(modal)&&visible(field))break;
    await wait(100);
   }
   current(modal);
   if(!visible(modal)||!visible(field)||field.disabled||field.readOnly||field.value!==original||field===document.activeElement)throw Error('Valor final indisponível ou já editado. Confira manualmente.');
   const txt=prev.value.toFixed(2);
   window.jQuery(field).val(txt).trigger('input').trigger('change');
   if(!field.isConnected||!/^\d+[.,]\d{2}$/.test(field.value)||payCents(Number(field.value.replace(',','.')))!==payCents(prev.value))throw Error('Confira o Valor final no formulário do CRM.');
   resultMsg={p,id:r.id,kind:'',text:'Ganho aberto com Valor final '+payMoney(prev.value)+'. Confira a data e salve no CRM.'};
  });
 }finally{resultRunning=false;}
}
const payUI={};
{
 const s=el('div',undefined,null,'section');el('h4','Pagamentos e contratos',s);
 el('p','Clique em Atualizar pagamentos para consultar as faturas, contratos e clientes do CRM e cruza com os cards em Quente e Ag. Ass./PAG pelo cliente. Só leitura: nada é gravado no CRM.',s,'muted');
 const row=el('div',undefined,s,'row');payUI.btn=btn(row,'Atualizar pagamentos',payRefresh);payUI.status=el('span','',row,'muted');
 payUI.sum=el('p','',s,'muted');payUI.list=el('div',undefined,s,'sanList');
 const lw=el('details',undefined,s);payUI.lateHead=el('summary','Faturas vencidas (todos os clientes)',lw);payUI.late=el('div',undefined,lw,'sanList');payUI.lateBox=lw;
 dayView.insertBefore(s,dayView.children[1]||null); // logo abaixo do resumo do dia
}
function payRender(){
 const st=payState,p=activePipeline();payUI.btn.disabled=st.busy;
 payUI.status.textContent=st.busy?' '+st.note:st.err?' Conferência financeira suspensa. '+st.err:st.at?(st.p===p?' Lido às '+st.at+'.':' Lido em outro funil; atualize.')+(st.note?' '+st.note:''):' Ainda não lido.';
 payUI.status.className=st.err?'warn':'muted';
 const box=payUI.list,lb=payUI.late;box.replaceChildren();lb.replaceChildren();payUI.sum.textContent='';payUI.lateBox.hidden=true;
 if(st.busy||!st.items||st.p!==p)return;
 const s=st.sum;payUI.sum.textContent=`${s.inv} faturas: ${s.paid.n} pagas (${payMoney(s.paid.v)}), ${s.open.n} a vencer (${payMoney(s.open.v)}), ${s.late.n} vencidas (${payMoney(s.late.v)}). ${s.ctr} contratos (${s.unsigned} não assinados) e ${s.cli} clientes lidos.`;
 if(!st.items.length)el('p','Nenhum card em Quente ou Ag. Ass./PAG.',box,'muted');
 const quiet=st.items.filter(x=>x.rank>=4),shown=st.items.filter(x=>x.rank<4);
 if(st.items.length&&!shown.length)el('p','Nenhum card com contrato ou fatura no período.',box,'muted');
 for(const x of shown){const c=el('div',undefined,box,'sanItem');el('strong',(sanReportName({id:x.id},p)||'Card')+' #'+x.id,c);
  const l=el('p',x.label+' · '+x.stage,c,x.kind==='ok'?'good':x.kind?'warn':'muted');if(x.kind==='error')l.style.color='#a42626';
  el('p',x.line,c,'muted');if(x.warn)el('p','Atenção: '+x.warn+'.',c,'warn');btn(c,'Abrir card #'+x.id,()=>sanOpenReport({id:x.id},p));
  if(x.rank===2)btn(c,'Conferir Ganho',async()=>{
   sanOpenReport({id:x.id},p);
   for(let i=0;i<60;i++){
    await wait(150);const ctx=quickContext();
    if(!ctx)continue;
    if(ctx.r.id!==x.id||ctx.p!==p)throw Error('O card mudou.');
    quickSync();const button=one('[data-sphubs-head] .sr-won',ctx.d);
    if(button&&!button.disabled){button.click();return;}
   }
   throw Error('Confira o botão Ganho na faixa Resultado do card.');
  });}
 if(quiet.length)el('p','Sem contrato nem fatura na venda atual ('+quiet.length+'): '+quiet.map(x=>'#'+x.id+(x.rank===5?' (sem cliente)':'')).join(', ')+'.',box,'muted');
 payUI.lateBox.hidden=!st.late.length;payUI.lateHead.textContent='Faturas vencidas (todos os clientes): '+st.late.length;
 for(const x of st.late.slice(0,50)){const c=el('div',undefined,lb,'sanItem');el('strong',x.name,c);el('p',x.n+' fatura'+(x.n>1?'s':'')+' · '+payMoney(x.v)+' · vencida desde '+dm(x.due),c,'muted');}
}
const resultStyle=document.createElement('style');resultStyle.textContent=`
.sphubs-quick-claim > .sphubs-result{flex:0 0 100%;display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;margin:0;font:12px/1.35 Arial,sans-serif;color:#24354a}
.sphubs-result .sr-state{flex:0 0 100%;font-size:11px;color:#52677a;overflow-wrap:anywhere}
.sphubs-result .sr-state[data-kind=ok]{color:#17743e}.sphubs-result .sr-state[data-kind=error]{color:#a42626}.sphubs-result .sr-state[data-kind=warn]{color:#9a5b00;font-weight:700}
.sphubs-result .sr-row{display:flex;flex-wrap:wrap;align-items:center;gap:4px}
.sphubs-result .sr-label{font-weight:700;color:#24354a}
.sphubs-result button{font:600 11px/1.25 Arial,sans-serif!important;border:1px solid #b7c8db!important;border-radius:4px!important;padding:4px 8px!important;background:#fff!important;color:#1f5a82!important;cursor:pointer;margin:0!important;min-height:24px}
.sphubs-result button.sr-current{background:#dbeafe!important;border-color:#2563eb!important}
.sphubs-result button.sr-lost{color:#a42626!important}
.sphubs-result button.sr-won{color:#17743e!important}
.sphubs-head{display:inline-flex;align-items:center;gap:4px;margin:0 4px;vertical-align:middle}
.sphubs-head button{font:600 12px/1.25 Arial,sans-serif!important;border:1px solid #87bf9c!important;border-radius:5px!important;padding:5px 9px!important;background:#effaf3!important;color:#17743e!important;cursor:pointer;margin:0!important;min-height:28px;white-space:nowrap}
.sphubs-head button.sr-sale{border-color:#b7c8db!important;background:#fff!important;color:#1f5a82!important}
.sphubs-head button:hover:not(:disabled){filter:brightness(.95)}
.sphubs-head button:disabled{opacity:.5;cursor:default}
.sphubs-head button:focus-visible{outline:2px solid #1d6595;outline-offset:2px}
.sphubs-head.sphubs-head-menu{display:flex;margin:0}
.sphubs-result button.sr-ok{background:#286b98!important;color:#fff!important;border-color:#246492!important}
.sphubs-result button:disabled{opacity:.5;cursor:default}
.sphubs-result .sr-presets input{font:12px Arial,sans-serif;border:1px solid #b7c8db;border-radius:4px;padding:3px 5px;width:auto}
.sphubs-result .sr-confirm{flex:0 0 100%;display:flex;flex-wrap:wrap;align-items:center;gap:5px;background:#fff8e6;border:1px solid #e2b969;border-radius:5px;padding:6px 8px}
.sphubs-result .sr-preview{flex:1 1 240px;font-size:11px;color:#5c4100}.sphubs-result .sr-preview[data-kind=error]{color:#a42626}
.sphubs-result .sr-tools{gap:6px;flex:1 0 100%}
.sphubs-result .sr-position,.sphubs-result .sr-copy-info{font-size:11px;color:#405c72}
.sphubs-result button.sr-next,.sphubs-result button.sr-copy,.sphubs-result button.sr-templates{color:#075c55!important;border-color:#87bbb4!important;background:#ebf8f5!important}
.sphubs-result button.sr-go{background:#11675e!important;border-color:#11675e!important;color:white!important}
.sphubs-result select,.sphubs-result textarea{box-sizing:border-box;font:12px/1.35 Arial,sans-serif;border:1px solid #a7bbce;border-radius:4px;padding:4px;background:white;color:#1e3c56;margin:0;width:auto;max-width:100%}
.sphubs-result .sr-message{display:flex;flex:1 0 100%;flex-wrap:wrap;align-items:center;gap:6px;padding:6px 8px;box-sizing:border-box;border:1px solid #b4d7d3;border-radius:6px;background:#f1faf9}
.sphubs-result .sr-message textarea{width:100%;resize:vertical;min-height:56px}
.sphubs-result :is(button,textarea,select):focus-visible{outline:2px solid #1d6595;outline-offset:2px}
.sphubs-result button:hover:not(:disabled){filter:brightness(.95)}
.sphubs-result .sr-count{font-size:11px;font-weight:bold;color:#185d59}
.sphubs-result .sr-confirm{box-sizing:border-box}
.sphubs-result .sr-preview{flex:0 0 100%;overflow-wrap:anywhere}
.sphubs-result .sr-row{max-width:100%}
.sphubs-result .sr-message textarea{min-width:0}
.sphubs-result .sr-closing{flex-basis:100%;border-top:1px solid #dce5ee;padding-top:4px;gap:6px}
.sphubs-result .sr-closing .sr-label,.sphubs-result .sr-shortcuts{font-size:11px;color:#53687c}
.sphubs-result .sr-shortcuts{margin-left:auto;cursor:help}
.sphubs-result .sr-tools .sr-position{font-weight:bold}
.sphubs-result .sr-tools .sr-count{margin-right:auto}
.sphubs-result .sr-personal{display:flex;flex-wrap:wrap;gap:5px;max-width:100%}
.sphubs-result .sr-personal input{flex:1 1 110px;width:110px;min-width:0;border:1px solid #a7bbce;border-radius:4px;padding:4px;font:12px Arial,sans-serif;color:#203645;background:white}
.sphubs-quick-claim > .sphubs-quick-actions[hidden],.sphubs-result [hidden]{display:none!important}
.sphubs-result>.sr-cad.sr-cad-compact{gap:4px;padding:5px 8px}
.sphubs-result .sr-cad-compact .sr-cad-steps{display:inline-flex;gap:3px;align-items:center;flex-wrap:nowrap}
.sphubs-result .sr-cad-compact .sr-cad-step{width:9px;height:9px;padding:0;border-radius:50%;border:1.5px solid #11675e;background:#fff;box-sizing:border-box;cursor:help}
.sphubs-result .sr-cad-compact .sr-cad-step>*{display:none}
.sphubs-result .sr-cad-compact .sr-cad-step.ok{background:#11675e}
.sphubs-result .sr-cad-compact .sr-cad-step.now{border-color:#e0115f;box-shadow:0 0 0 2px #e0115f33}
.sphubs-result .sr-cad-compact .sr-cad-step.end{border:1.5px dashed #a42626;border-radius:2px;background:#fff}
.sphubs-result .sr-cad-compact .sr-cad-today{font-size:12px;gap:4px}
.sphubs-result .sr-cad-compact>.sr-row input[type=date]{width:118px}
.sphubs-result .sr-sentinel{display:block;margin:0 0 6px;padding:6px 9px;border:1px solid #e0a13a;border-radius:6px;background:#fff6e5;color:#7a4b00;font:600 12px/1.35 Arial,sans-serif}.sphubs-result .sr-sentinel[hidden]{display:none}.sphubs-result button.sr-dots{font-size:13px!important;line-height:1!important;padding:3px 8px!important;color:#24354a!important}
.sphubs-result button.sr-dots[aria-expanded=true]{background:#dbeafe!important;border-color:#2563eb!important}
.sphubs-result .sr-menu{flex:0 0 100%;display:grid;gap:5px;padding:6px 8px;border:1px solid #c9d6e3;border-radius:6px;background:#fff;box-sizing:border-box}
.sphubs-result .sr-menu-card{display:flex;flex-wrap:wrap;gap:4px}
.sphubs-result .sr-menu input{font:12px Arial,sans-serif;border:1px solid #a7bbce;border-radius:4px;padding:3px 5px;color:#1e3c56;background:#fff}
.sphubs-result .sr-menu-cad:empty{display:none}
.sphubs-result .sr-menu-cad{display:grid;gap:4px;padding-bottom:5px;border-bottom:1px solid #e3eaf1}
.sphubs-result .sr-menu-title{font:700 10px Arial,sans-serif;letter-spacing:.04em;text-transform:uppercase;color:#53687c}
.sphubs-result .sr-tools{gap:6px}
`;document.head.append(resultStyle);
// 0.10.1.0: Monitor de pagamentos no topo do Meu dia. Só leitura: as listagens Pagamentos e Faturas do CRM (as mesmas consultas das páginas),
// a busca de Oportunidades, o GET /load do card e os contratos do cliente. Nada é gravado no CRM.
// No navegador ficam só os números dos pagamentos já vistos (sphubs-monitor-pagamentos-v1); nomes e valores ficam na memória da aba.
// Pagamento novo é reconhecido pelo NÚMERO: a data não tem hora e o número não segue a ordem das datas.
// 0.12.0.0: uma aba confere e passa o resultado às outras (antes, cada aba à vista baixava as duas listagens inteiras a cada 15 min). Linha fora do padrão é
// pulada e avisada; antes, uma só derrubava o monitor inteiro e fazia baixar tudo de novo a cada 5 min.
// <pure:monitor>
const MON_FIRST_DAYS=7,MON_OPEN=['vencido','nao pago','parcialmente pago'];
function monDays(a,b){return Math.round((Date.parse(a+'T12:00:00Z')-Date.parse(b+'T12:00:00Z'))/864e5);}
// Primeira vez neste navegador: só os últimos 7 dias entram como novos; o que é mais antigo já conta como visto.
function monBaseline(pays,today){return pays.filter(x=>monDays(today,x.day)>MON_FIRST_DAYS).map(x=>x.id);}
// Pagamentos ainda não vistos, um grupo por cliente e dia (cartão parcelado lança todas as parcelas de uma vez). Atrasados primeiro.
function monGroups(pays,invoices,done){
 const byInv=new Map(invoices.map(x=>[x.key,x])),map=new Map();
 for(const x of pays){
  if(done.has(x.id))continue;
  const k=x.client+'|'+x.day,g=map.get(k)||{key:k,client:x.client,name:x.name,day:x.day,ids:[],total:0,late:0,sold:''},i=byInv.get(x.inv);
  g.ids.push(x.id);g.total=Math.round((g.total+x.amount)*100)/100;
  if(i){g.late=Math.max(g.late,monDays(x.day,i.due));if(!g.sold||i.date<g.sold)g.sold=i.date;}
  map.set(k,g);
 }
 return [...map.values()].sort((a,b)=>b.late-a.late||b.day.localeCompare(a.day)||a.name.localeCompare(b.name));
}
// Quem ainda não pagou: faturas vencidas e as que vencem até hoje, por cliente, da mais antiga para a mais nova. Fatura paga em parte entra pelo que falta.
function monLate(invoices,today,pays=[]){
 const map=new Map(),paid=new Map();for(const x of pays)if(x.inv)paid.set(x.inv,(paid.get(x.inv)||0)+x.amount);
 for(const x of invoices){
  if(!MON_OPEN.includes(x.status)||x.status!=='vencido'&&x.due>today)continue;
  const g=map.get(x.client)||{client:x.client,name:x.name,n:0,total:0,due:x.due,partial:false};
  const part=x.status==='parcialmente pago',left=part?x.amount-(paid.get(x.key)||0):x.amount;
  g.n++;g.total=Math.round((g.total+(left>0?left:x.amount))*100)/100;if(x.due<g.due)g.due=x.due;if(part)g.partial=true;
  map.set(x.client,g);
 }
 return [...map.values()].sort((a,b)=>a.due.localeCompare(b.due)||a.name.localeCompare(b.name));
}
// O que falta fazer num pagamento. found = {cards,partial}; contract = 'signed' | 'unsigned' | 'none' | 'unknown'.
// Sai sozinho só com certeza: um Ganho marcado no dia do pagamento ou depois, nenhum card aberto e contrato assinado.
function monCard(g,cards){
 const last=a=>a.slice().sort((x,y)=>(y.won||y.created).localeCompare(x.won||x.created))[0];
 return last(cards.filter(c=>c.status==='won'&&c.won>=g.day))||last(cards.filter(c=>c.status==='open'))||last(cards.filter(c=>c.status==='won'))||last(cards)||null;
}
function monVerdict(g,found,contract){
 if(!found.cards.length)return {auto:false,kind:'',text:'Não achei card deste cliente no Kanban. Confira e clique em Visto.'};
 const c=monCard(g,found.cards),open=found.cards.filter(x=>x.status==='open'),unsigned=contract==='unsigned'?' · contrato não assinado':contract==='none'?' · sem contrato na venda':contract==='unknown'?' · confira o contrato':'';
 if(c.status==='won'&&c.won>=g.day){
  if(open.length)return {auto:false,kind:'warn',text:'Card em Ganho, mas há outro card aberto deste cliente (#'+open[0].id+')'+unsigned};
  if(contract==='signed'&&!found.partial)return {auto:true,kind:'ok',text:'Card em Ganho e contrato assinado'};
  return {auto:false,kind:'warn',text:'Card em Ganho'+(unsigned||' · confira se é o card desta venda')};
 }
 if(c.status==='open'){
  if(g.sold&&c.created&&monDays(c.created,g.sold)>7)return {auto:false,kind:'',text:'Pagamento de venda anterior ao card aberto'};
  return {auto:false,kind:'warn',text:'Falta marcar Ganho'+unsigned};
 }
 if(c.status==='won')return {auto:false,kind:'',text:'Venda já estava em Ganho antes deste pagamento'+unsigned};
 return {auto:false,kind:'warn',text:'O card está em Perdido. Confira no CRM.'};
}
// </pure:monitor>
const MON_KEY='sphubs-monitor-pagamentos-v1',MON_AUTO='sphubs-monitor-auto-v1',MON_EVERY=15*60000,MON_RETRY=5*60000,MON_MAX_CARDS=4;
const monState={busy:false,note:'',err:'',at:'',pays:null,inv:null,groups:[],late:[],auto:[],undo:null,next:0,round:0,bad:0,rev:0};
const monFound=new Map(),monVerdicts=new Map();// só na memória da aba
let monDoneMemory=null;
// Lista guardada estragada ou ausente vale como primeira vez: volta a mostrar os últimos 7 dias, nunca esconde.
function monDone(){
 try{const v=JSON.parse(localStorage.getItem(MON_KEY)||'null');if(Array.isArray(v?.done)&&v.done.every(x=>/^\d+$/.test(x)))return new Set(v.done);}catch{}
 return monDoneMemory&&new Set(monDoneMemory);
}
function monSave(set){
 monDoneMemory=[...set];
 try{localStorage.setItem(MON_KEY,JSON.stringify({done:monDoneMemory}));}catch(e){fault('monitor','pagamentos','salvar','operacional',e);}
}
// Relê antes de gravar: outra aba pode ter marcado outros pagamentos.
function monMark(ids,seen=true){const s=monDone()||new Set();for(const k of ids)seen?s.add(k):s.delete(k);monSave(s);}
const monAuto=()=>{try{return localStorage.getItem(MON_AUTO)!=='off';}catch{return true;}};
function monName(html){
 const t=document.createElement('template');t.innerHTML=String(html??'');
 return norm([...t.content.querySelectorAll('a[href]')].find(a=>/clients\/client\/\d+/.test(a.getAttribute('href')))?.textContent);
}
async function monPayments(bad){
 return payEach(await payTable('payments/table',7,'pagamentos','batch'),({html,cells})=>{
  const key=(html.match(/\/payments\/payment\/(\d+)/)||[])[1],inv=(html.match(/\/invoices\/(?:list_invoices|invoice|view)\/(\d+)/)||[])[1]||'';
  const amount=payNum(cells[5]),day=payDates(cells[6])[0];
  if(!key||!day||!Number.isFinite(amount))throw Error('Pagamento sem número, valor ou data. Confira a listagem no CRM.');
  const client=requireClient(html);
  return {id:key,inv,client,name:monName(html)||'Cliente '+client,amount,day};
 },bad);
}
function monCompute(){
 const done=monDone();if(!done||!monState.pays)return;
 monState.groups=monGroups(monState.pays,monState.inv,done);monState.late=monLate(monState.inv,followDate(0),monState.pays);
}
// O que esta aba conferiu serve para as outras. Vai pela memória do navegador; nada além do número do pagamento é salvo.
function monShare(full=false){const {round,at,next,bad,auto,pays,inv}=monState;jnTell('pagamentos',{round,at,next,bad,auto,verdicts:[...monVerdicts],found:[...monFound],...(full?{pays,inv}:{})});}
function monHear(m){
 if(!(m.round>=monState.round)||!m.pays&&m.round!==monState.round)return;
 const {round,at,next,bad,auto}=m;Object.assign(monState,{round,at,next,bad,auto,err:'',...(m.pays?{pays:m.pays,inv:m.inv}:{})});
 for(const [k,v] of m.verdicts)monVerdicts.set(k,v);for(const [k,v] of m.found)monFound.set(k,v);
 monCompute();monRender();
}
window.addEventListener('storage',e=>{const k=storageKey(e);if((k===null||k===MON_KEY)&&monState.pays){monCompute();monRender();}});
const monLock=(opt,fn)=>navigator.locks.request('sphubs-monitor',opt,fn);
// Card do cliente: a busca é pelo nome, mas só vale o card cujo código de cliente no CRM é o mesmo do pagamento.
async function monSearch(name){
 const url='/admin/crm_kanban360/opportunities?q='+encodeURIComponent(name);
 const html=await readPage(url);
 return lossListIds(html).ids;
}
async function monLoad(k){
 const j=await crmCardJSON(k,{},'batch',['rnv_panel']),o=j?.data?.bootstrap?.opportunity;
 if(!o||[o.id,o.opportunity_id].some(v=>v!=null&&String(v)!==k))throw Error('Identificação do card divergente na leitura do CRM.');
 const day=v=>/^\d{4}-\d{2}-\d{2}/.test(v||'')?v.slice(0,10):'',nc=id(j.data.bootstrap.rnv_panel?.new_contract_id),rc=id(o.renewal_contract_id);
 return {id:k,client:id(o.client_id),p:id(o.pipeline_id),status:String(o.status||''),won:day(o.won_at),created:day(o.created_at),rc:rc!=='0'&&rc!==nc?rc:''};
}
async function monFind(client,name){
 const old=monFound.get(client);
 if(old&&(old.cards.length||Date.now()-old.at<3600000)){
  for(let i=0;i<old.cards.length;i++)old.cards[i]=await monLoad(old.cards[i].id);
  old.cards=old.cards.filter(c=>c.client===client);if(old.cards.length||Date.now()-old.at<3600000)return old;
 }
 const base=norm(name).replace(/[\s.,-]+(ltda|me|epp|eireli|s\/?a|ss)\.?$/i,''),short=base.split(' ').slice(0,3).join(' ');
 let ids=await monSearch(base);if(!ids.length&&short!==base)ids=await monSearch(short);
 const cards=[];
 for(const k of ids.slice(0,MON_MAX_CARDS)){const c=await monLoad(k);if(c.client===client)cards.push(c);}
 const found={cards,partial:ids.length>MON_MAX_CARDS,at:Date.now()};monFound.set(client,found);return found;
}
async function monContract(client,card){
 if(!card?.created)return 'unknown';
 const list=saleContracts({client,created:card.created,rc:card.rc},await payContracts(client,'batch'));
 return !list.length?'none':list.some(x=>x.signed===false)?'unsigned':list.every(x=>x.signed===true)?'signed':'unknown';
}
const monBlocked=()=>document.hidden||scanning||busy||rbRunning||followRunning||quickRunning||resultRunning||payState.busy||jnRun.running||jnRead.running||!!drawer();
// Um cliente por vez, com pausa, e só com o Kanban livre: card aberto, lote, leitura ou fila da janela Cadência têm a vez.
async function monResolve(){
 for(const g of monState.groups.slice()){
  if(monVerdicts.get(g.key)?.round===monState.round)continue;
  if(monBlocked())return false;
  monState.note='Conferindo o card de '+g.name+'…';monRender();
  let v;
  try{
   const found=await monFind(g.client,g.name),card=monCard(g,found.cards);
   v=monVerdict(g,found,card?await monContract(g.client,card):'none');v.card=card;
  }catch(e){v={auto:false,kind:'warn',text:'Card não conferido: '+e.message};if(traffic.paused('batch')){monVerdicts.set(g.key,{...v,round:monState.round});throw e;}}
  v.round=monState.round;monVerdicts.set(g.key,v);
  if(v.auto){monMark(g.ids);monState.auto.unshift({...g,card:v.card});monCompute();}
  monRender();monShare();await wait(1500);
 }
 return true;
}
// auto = conferência de 15 em 15 min: se outra aba já está conferindo, ou acabou de conferir, o resultado dela serve.
async function monCheck(auto=false){
 if(monState.busy)return;const asked=Date.now();
 monState.busy=true;monState.err='';monState.note='Lendo pagamentos e faturas…';monRender();
 try{
  if(auto&&!monState.pays)await jnAsk();
  await monLock(auto?{ifAvailable:true}:{},async lock=>{
   if(!lock){monState.next=Date.now()+30000;return;}
   if(monState.round>=asked||auto&&Date.now()<monState.next)return;
   const bad=[],pays=await monPayments(bad),inv=await payInvoices('','batch',bad);
   if(!monDone())monSave(new Set(monBaseline(pays,followDate(0))));
   Object.assign(monState,{pays,inv,bad:bad.length,round:Date.now(),at:new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}),next:Date.now()+MON_EVERY});
   if(bad.length)fault('monitor','pagamentos','linha','operacional',Error(bad[0]),{recoverable:true});
   monCompute();monRender();monShare(true);await monResolve();
  });
 }catch(e){monState.err=e.message;monState.next=Date.now()+MON_RETRY;}
 finally{monState.busy=false;monState.note='';monRender();}
}
function monTick(){
 if(monState.busy||!monAuto()||monBlocked()||traffic.paused('batch'))return;
 if(Date.now()>=monState.next){monCheck(true);return;}
 // Cards que ficaram por conferir porque havia um card aberto ou um lote andando.
 if(monState.pays&&!monState.err&&monState.groups.some(g=>monVerdicts.get(g.key)?.round!==monState.round)){
  monState.busy=true;
  monLock({ifAvailable:true},lock=>lock&&monResolve()).catch(e=>{monState.err=e.message;monState.next=Date.now()+MON_RETRY;}).finally(()=>{monState.busy=false;monState.note='';monRender();});
 }
}
const monUrl=c=>'/admin/crm_kanban360/kanban?pipeline_id='+c.p+'&opportunity_id='+c.id;
function monOpen(c){
 if(activePipeline()===c.p&&!drawer()&&liveCard({id:c.id})){sanOpenReport({id:c.id},c.p);return;}
 if(!window.open(monUrl(c),'_blank'))say('O Chrome bloqueou a nova aba. Clique de novo em Abrir card #'+c.id+'.');
}
const monUI={};
{
 const s=el('div',undefined,null,'section');s.dataset.monitor='';monUI.box=s;el('h4','Monitor de pagamentos',s);
 const row=el('div',undefined,s,'row');monUI.btn=btn(row,'Conferir agora',()=>monCheck());monUI.status=el('span','',row,'muted');
 monUI.newHead=el('h4','',s);monUI.news=el('div',undefined,s,'sanList');
 monUI.undo=btn(s,'',()=>{if(!monState.undo)return;monMark(monState.undo.ids,false);monState.undo=null;monCompute();monRender();});
 monUI.auto=el('p','',s,'muted');
 monUI.lateHead=el('h4','',s);monUI.late=el('div',undefined,s,'sanList');
 const lab=el('label',undefined,s),cb=el('input',undefined,lab);cb.type='checkbox';cb.checked=monAuto();lab.append(' Conferir sozinho a cada 15 minutos com o Kanban aberto');
 cb.onchange=()=>{try{localStorage.setItem(MON_AUTO,cb.checked?'on':'off');}catch{say('Não foi possível guardar esta preferência.');}};
 dayView.insertBefore(s,dayView.children[1]||null); // acima de Pagamentos e contratos
}
const monBad=()=>!monState.bad?'':monState.bad===1?' Uma linha das listas do CRM não pôde ser lida e ficou de fora.':' '+monState.bad+' linhas das listas do CRM não puderam ser lidas e ficaram de fora.';
function monRender(day=true){
 const st=monState,today=followDate(0);st.rev++;const ago=d=>{const n=monDays(today,d);return n===0?'hoje':n===1?'ontem':'em '+dm(d);},s=n=>n===1?'':'s';
 monUI.btn.disabled=st.busy;
 monUI.status.textContent=st.busy?st.note:st.err?'Não conferido. '+st.err:st.at?'Conferido às '+st.at+'.'+monBad():monAuto()?'A primeira conferência começa em alguns segundos.':'Ainda não conferido.';
 monUI.status.className=st.err&&!st.busy?'warn':'muted';
 const ready=!!st.pays;for(const k of ['newHead','news','lateHead','late'])monUI[k].hidden=!ready;
 monUI.undo.hidden=!st.undo;if(st.undo)monUI.undo.textContent='Desfazer Visto de '+st.undo.name;
 monUI.auto.hidden=!st.auto.length;monUI.auto.textContent='Saíram sozinhos (card em Ganho e contrato assinado): '+st.auto.map(g=>g.name+' · '+payMoney(g.total)).join('; ')+'.';
 monUI.news.replaceChildren();monUI.late.replaceChildren();
 if(ready){
  monUI.newHead.textContent='Pagou e você ainda não viu ('+st.groups.length+')';
  if(!st.groups.length)el('p','Nenhum pagamento novo.',monUI.news,'muted');
  for(const g of st.groups){
   const c=el('div',undefined,monUI.news,'sanItem'),v=monVerdicts.get(g.key);
   el('strong',g.name+' · '+payMoney(g.total),c);
   el('p','Pagou '+ago(g.day)+(g.late>0?', '+g.late+' dia'+s(g.late)+' após o vencimento':'')+(g.ids.length>1?' · '+g.ids.length+' pagamentos':''),c,g.late>0?'warn':'muted');
   el('p',v?v.text:'Card ainda não conferido',c,v?.kind==='warn'?'warn':v?.kind==='ok'?'good':'muted');
   const row=el('div',undefined,c,'row');if(v?.card)btn(row,'Abrir card #'+v.card.id,()=>monOpen(v.card));
   btn(row,'Visto',()=>{monMark(g.ids);st.undo=g;monCompute();monRender();});
  }
  const total=st.late.reduce((a,x)=>a+x.total,0);
  monUI.lateHead.textContent='Ainda não pagou ('+st.late.length+')'+(st.late.length?' · '+payMoney(total):'');
  if(!st.late.length)el('p','Nenhuma fatura vencida ou vencendo hoje.',monUI.late,'muted');
  for(const x of st.late){
   const c=el('div',undefined,monUI.late,'sanItem'),n=monDays(today,x.due);el('strong',x.name+' · '+payMoney(x.total),c);
   el('p',(n>0?'Vencida há '+n+' dia'+s(n)+' ('+dm(x.due)+')':'Vence hoje')+(x.n>1?' · '+x.n+' faturas':'')+(x.partial?' · parte já paga':''),c,n>0?'warn':'muted');
   const found=monFound.get(x.client),card=found&&monCard({day:'9999'},found.cards);
   if(card)btn(c,'Abrir card #'+card.id,()=>monOpen(card));
   else btn(c,'Achar e abrir o card',async()=>{
    say('Procurando o card de '+x.name+'…');monFound.delete(x.client);
    const hit=monCard({day:'9999'},(await monFind(x.client,x.name)).cards);monRender();
    if(!hit)throw Error('Card não encontrado pelo cliente. Confira no CRM.');
    monOpen(hit);
   });
  }
 }
 if(day)try{dayRender();syncMini();}catch(e){fault('monitor','pagamentos','desenhar','operacional',e);}
}
// Aba aberta direto num card (link do próprio monitor): espera 2 minutos, para não repetir a leitura da aba principal.
monState.next=Date.now()+(new URLSearchParams(location.search).get('opportunity_id')?120000:8000);
// Na carga desenha só a própria seção: o Meu dia usa partes montadas depois deste arquivo (renovações) e se desenha ao ser aberto e a cada conferência.
monRender(false);setInterval(monTick,5000);
// 0.9.0.0: faixa única no card. Uma linha com o responsável e o contrato, a cadência, uma linha com o status e a fila, e o resultado. Só muda a disposição; nenhum botão saiu.
const stripStyle=document.createElement('style');stripStyle.textContent=`
.sphubs-quick-claim{gap:5px 7px!important;padding:5px 14px!important}
.sphubs-quick-claim>.sphubs-claim-btn{order:0;padding:3px 9px!important;font-size:11.5px!important}
.sphubs-quick-claim>[data-sphubs-company-link]{order:1}
.sphubs-quick-claim>.sphubs-ctr{order:1}
.sphubs-quick-claim>.sphubs-claim-status{order:2;flex:1 1 120px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sphubs-quick-claim>.sphubs-claim-status:not([data-kind=""]):not(:empty)[data-kind]{white-space:normal}
.sphubs-quick-claim>.sphubs-result{order:5}
.sphubs-quick-claim>*{order:4}
.sphubs-ctr-sig{padding:2px 7px!important;font-size:11px!important}
.sphubs-ctr-copy{padding:3px 8px!important;font-size:11.5px!important}
.sphubs-result{gap:3px 8px!important}
.sphubs-result>*{order:6}
.sphubs-result>.sr-cad{order:0}
.sphubs-result>.sr-sentinel{order:1;flex:0 0 100%}
.sphubs-result>.sr-state{order:2;flex:1 1 180px!important}
.sphubs-result>.sr-tools{order:3;flex:0 1 auto!important;margin-left:auto;font-size:11px}
.sphubs-result>.sr-tools .sr-next{padding:2px 8px!important}
.sphubs-result .sr-row .sr-btn,.sphubs-result .sr-row .sr-more,.sphubs-result .sr-row .sr-dots{padding:3px 7px!important}
`;document.head.append(stripStyle);
// Tema claro do painel (sobrepõe as cores antigas, sem mexer na estrutura).
el('style',`button,input,select,textarea{color:#1f2d3d;background:#fff;border-color:#c3cfdb}button{background:#eef3f8}button:hover{background:#dde7f1}label{color:#4a5d70}.panel{background:#f8fafc;border-color:#c3cfdb;box-shadow:0 6px 25px #0003;color:#1f2d3d}.muted{color:#5b6b7c}.section{border-color:#d5dee8;background:#fff}td,th{border-bottom-color:#d5dee8}th{background:#eef3f8}.warn{color:#9a5b00}.good{color:#1d7a3e}.nav button{background:#eef3f8}.nav button[aria-selected=true]{background:#286b98;border-color:#1f5a82;color:#fff}.primary{background:#286b98;border-color:#246492;color:#fff}.primary:hover{background:#1f5a82}.smallTitle{color:#1f2d3d}.counter{background:#e7f0f8;border-color:#b8cde0}.section summary,.section>summary{color:#1f2d3d}table input[type=checkbox]{accent-color:#286b98}.sanHero{background:#e7f0f8;border-color:#b8cde0}.sanCount{color:#1f3b57}.sanItem{background:#f8fafc;border-color:#d5dee8}.sanItem label{color:#1f2d3d}.tabView button:focus-visible{outline-color:#286b98}.runControls progress{accent-color:#286b98}`,sh);
el('style',`.nav{gap:3px;margin-top:6px;padding:3px;background:#e6edf4;border-radius:9px}.nav button{position:relative;border:0;background:transparent;padding:7px 2px;font-size:12.5px;color:#3b4f63}.nav button:hover{background:#d7e2ee}.nav button[aria-selected=true]{background:#fff;color:#1f5a82;font-weight:bold;box-shadow:0 1px 3px #0002;border:0}.nav button[data-badge]::after{content:attr(data-badge);position:absolute;top:-4px;right:-2px;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:#c0392b;color:#fff;font-size:10px;line-height:16px;font-weight:bold}.subnav{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px;flex-shrink:0}.subnav button{padding:4px 10px;font-size:12px;border-radius:14px;background:#fff;color:#3b4f63;border:1px solid #c3cfdb}.subnav button[aria-selected=true]{background:#1f5a82;border-color:#1f5a82;color:#fff}.panel.collapsed{width:auto;min-width:300px;max-width:380px}.panel.collapsed>.warn{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:12px}.miniDay{display:block;width:100%;margin-top:6px;padding:6px 9px;text-align:left;font-size:12px;border-radius:8px;background:#e9f1f8;border:1px solid #c3d6e8;color:#1f5a82;font-weight:bold}.miniDay[hidden]{display:none}.miniDay.warn{background:#fdf1ef;border-color:#d9a19a;color:#a3352a}.toolbar{grid-template-columns:1fr}.toolbar button{padding:5px;font-size:12px}.dayChips{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:8px 0}.dayChip{display:flex;flex-direction:column;align-items:flex-start;gap:1px;padding:7px 9px;border-radius:9px;background:#fff;border:1px solid #c3cfdb;text-align:left}.dayChip strong{font-size:19px;color:#1f5a82;line-height:1.1}.dayChip span{font-size:11px;color:#4a5d70;white-space:normal}.dayChip.zero strong{color:#9aa8b6}.dayChip.warn{border-color:#d9a19a;background:#fdf1ef}.dayChip.warn strong{color:#c0392b}`,sh);
root.style.color='#1f2d3d';approvalBox.style.background='#fff8e6';
// Pausar e Parar só durante uma execução; status com altura fixa e sempre visível.
msg.hidden=false;msg.style.height='36px';msg.style.maxHeight='36px';
// Leitura voluntária, somente no funil de Renovações. Nenhuma agenda ou fatura define validade.
const renewBox=el('div',undefined,null,'section');
dayView.insertBefore(renewBox,dayView.children[1]);
el('h4','Central de atendimento · Renovações',renewBox);
el('p','Card virgem = sem tag e sem compromisso, mesmo com responsável cadastrado. Padrão por 10 sugestões · 7 de hoje ou vencidas há até 30 dias, 1 de 31–59 e 2 de 60–120. Vagas livres são redistribuídas. Para incluir todas as páginas, use Carteira → Carregar carteira completa.',renewBox,'muted');
const renewActions=el('div',undefined,renewBox,'row');
const renewStart=btn(renewActions,'Analisar renovações',renewRead);
// 0.9.0.0: Parar termina o card em leitura e guarda o que já foi lido; Retomar análise continua dali.
const renewStop=btn(renewActions,'Parar análise',()=>{if(driveBatch?.running&&!driveBatch.ready)driveBatch.pause=true;else if(renewJob)renewJob.stop=true;});
renewStop.hidden=true;
const renewResume=btn(renewActions,'Retomar análise',()=>renewRun('sync',true));renewResume.hidden=true;
const renewDelta=btn(renewActions,'Reler só o que mudou',()=>renewRun('delta',false));renewDelta.hidden=true;
const renewProgress=el('p','',renewBox,'muted');renewProgress.hidden=true;renewProgress.setAttribute('role','status');
const renewNote=el('p','',renewBox,'muted'),renewList=el('div',undefined,renewBox);
renewNote.setAttribute('role','status');
let renewJob=null,renewDay='';
// 0.9.0.0: a sincronização com o Google Drive saiu. A análise das renovações continua local, nesta aba.
const drivePrefix='sphubs-drive-v1:';
// Apaga o que a sincronização deixava no navegador (endereço, registro e fila de envio). "Deixar para depois" (pref:) continua valendo.
try{for(const k of localStorage.keys())if(k.startsWith(drivePrefix)&&!k.startsWith(drivePrefix+'pref:'))localStorage.removeItem(k);}catch{}
const driveRules=[7,1,2];let driveBusy=false;
const driveTime=(d=new Date())=>Math.floor(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate(),d.getHours(),d.getMinutes(),d.getSeconds())/1000)/86400+25569;
const driveDay=s=>validDay(s)?Math.round(Date.parse(s+'T00:00:00Z')/86400000)+25569:'';
function driveDate(s){
 const m=String(s||'').match(/^(\d{4}-\d\d-\d\d)(?:[ T](\d\d):(\d\d)(?::(\d\d))?)?$/);
 if(!m||!validDay(m[1]))return '';
 return driveDay(m[1])+((+m[2]||0)*3600+(+m[3]||0)*60+(+m[4]||0))/86400;
}
function driveDecision(k,later){
 const key='2:'+k,row=[key,later?'Depois':'Fila',later?Math.floor(driveTime())+1:'',driveTime()];
 try{localStorage.setItem(drivePrefix+'pref:'+key,JSON.stringify(row));}catch{}
}
function driveLater(k){
 let row=null;try{row=JSON.parse(localStorage.getItem(drivePrefix+'pref:2:'+k)||'null');}catch{}
 return row?.[1]==='Depois'&&(!row[2]||row[2]>Math.floor(driveTime()));
}
function drivePacket(mode){
 const p=activePipeline();
 if(!['1','2'].includes(p))throw Error('Abra um funil.');
 return {v:1,p,mode,run:crypto.randomUUID(),at:driveTime(),scope:'',cards:[],events:[]};
}
// O lote pertence à aba. Nunca use referências de elementos vivos depois da captura.
function renewalSignals(card){
 const signals=all('.crm360-card-task-signal',card);
 const state=signals.length===1?classify(signals[0]):'unknown';
 const tagged=!!card.querySelector('[data-tag-id],.crm360-card-tag,.crm360-tag,.crm360-tag-chip,.crm360-card-tag-chip,.crm360-kanban-card-tag,.crm360-card-tags .label,.crm360-card-tags .badge,[class*="tag-pill"]')||
  all('.crm360-card-tags,.crm360-kanban-card-tags',card).some(t=>norm(t.textContent))||
  [card.dataset.tagIds,card.dataset.tags].some(x=>norm(x)&&norm(x)!=='[]');
 return {tagged,state,scheduled:!!norm(card.dataset.nextDueAt)||state==='ok'||state==='overdue'};
}
function renewalAvailability(card,o,b){
 const a=card.signals||renewalSignals(card);
 const present=v=>Array.isArray(v)?v.length>0:typeof v==='object'&&v!==null?Object.keys(v).length>0:!!v&&!['0','[]','{}','null',''].includes(norm(v));
 if(a.tagged||[b.tags,o.tags,o.tag_ids,o.selected_tags,b.opportunity_tags,b.selected_tag_ids,b.selected_tags].some(present))return 'Com tag';
 if(a.scheduled||+b.timeline?.counts?.activity_pending>0||+b.timeline?.counts?.activity_overdue>0||[b.next_activity,b.next_action,o.next_due_at,o.next_activity_at,o.next_activity_id,o.pending_activity_id,b.pending_activity].some(present))return 'Com compromisso';
 return a.state==='none'?'Virgem':'Agenda incerta';
}
function readSnapshot(){
 const board=paginationBoard();
 if(!board)throw Error('Carregue o Kanban primeiro.');
 const keys=[...paginationSnapshot(board)],visibleCards=liveMarkMap();
 if(!keys.length||keys.length>10000)throw Error('Carregue de 1 a 10.000 cards.');
 const cards=new Map();
 for(const k of keys){
  const card=visibleCards.get(k);
  if(!card)throw Error('Card sem identificação segura. Confira o Kanban.');
  const {contractEndDate,laudoExpiryDate}=card.dataset;
  const innerText=card.innerText.split(/\n/).filter(line=>/^(validade|vencimento|fim) /.test(fold(line))).join('\n');
  const signals=renewalSignals(card),d=card.dataset;
  const stamp=d.lockVersion&&d.updatedAt?JSON.stringify([d.lockVersion,d.updatedAt,d.colorState,d.nextDueAt,d.ownerId,d.stageId,card.closest('[data-stage-id]')?.dataset.stageId,
   d.tagIds,d.tags,signals,contractEndDate,laudoExpiryDate,innerText,card.querySelector('.crm360-rnv-card-block')?.textContent,
   all('[data-tag-id],[class*="tag"]',card).map(n=>[n.dataset.tagId,n.textContent])]):'';
  cards.set(k,{dataset:{contractEndDate,laudoExpiryDate,updatedAt:d.updatedAt},innerText,signals,stamp});
 }
 return {cards,scope:paginationButtons(board).length?'Parcial':'Filtro atual'};
}
let driveBatch=null;
function rememberCard(c,at){
 const owner={Meu:'mine',Outro:'other',Livre:'unassigned',Incerto:'unknown'}[c.owner];
 if(owner&&(!ownerHints.has(c.key)||ownerHints.get(c.key).at<=at))ownerHints.set(c.key,{owner,at,next:c.next});
}

function batchCache(batch,key,entry){
 (batch.cache??=new Map()).set(key,entry);
}
function driveGuard(batch){
 if(renewJob?.stop)throw Error('Análise interrompida.');
 if(activePipeline()!==batch.data.p)throw Error('Volte ao funil inicial para retomar.');
 if(batch.today!==followDate(0))throw Error('O dia mudou. Inicie uma nova leitura.');
}
function driveProgress(){
 const b=driveBatch;
 renewResume.hidden=!b||b.ready||driveBusy;
 renewDelta.hidden=!b?.ready||driveBusy;
 const t=!b?'':b.ready?'Leitura completa às '+b.started+' · '+b.cards.size+' cards'+(b.reused?' · '+b.reused+' reaproveitados':'')+'. Reler só o que mudou reaproveita os cards sem alteração há até 15 min.':
  (b.running?'Lendo ':'Leitura interrompida · ')+b.done.size+' de '+b.cards.size+' cards'+(b.running?'. Mantenha a aba aberta; você pode abrir cards enquanto ela avança.':'. Retomar análise continua sem reler os já lidos.');
 if(renewProgress.textContent!==t)renewProgress.textContent=t;renewProgress.hidden=!t;
}
async function driveCollect(mode,resume){
 if(mode==='read')return {v:1,mode};
 if(!resume||!driveBatch?.ready)traffic.guard('batch');
 if(!resume){
  const data=drivePacket(mode),{cards,scope}=readSnapshot();
  data.scope=scope;
  driveBatch={data,cards,results:[],reused:0,today:followDate(0),started:new Date().toLocaleTimeString('pt-BR'),done:new Set(),ready:false,contracts:null};
 }
 const batch=driveBatch;
 if(!batch)throw Error('Faça uma leitura primeiro.');
 const {data,cards:live,today,done}=batch;
 driveGuard(batch);
 if(batch.ready)return data;
 batch.running=true;batch.pause=false;
 driveProgress();
 const keys=[...live.keys()].filter(k=>!done.has(k));
 const check=()=>driveGuard(batch);
 if(data.p==='2'&&!batch.contracts){
  renewNote.textContent='Conferindo contratos…';
  const contracts=new Map();
  for(const row of await payTable('contracts/table',9,'contratos','batch')){
   check();
   let client='';try{client=requireClient(row.html,'');}catch(e){fault('financeiro','contratos','cliente_da_linha','operacional',e);}
   contracts.set(row.key,{client,end:renewEnd(row.cells)});
  }
  batch.contracts=contracts;
 }
 const contracts=batch.contracts;
 let index=0;
 async function worker(){
  while(index<keys.length){
   check();
   if(batch.pause)throw Error('Análise parada.');
   if(index&&index%30===0)await wait(0);
   const k=keys[index++],card=live.get(k),key=data.p+':'+k;
   const c={key,client:'',stage:'',state:'',owner:'Incerto',last:'',next:'',checked:'',changed:'',flag:'Revisar',reason:'Sem confirmação',date:'',kind:'',docs:[]};
   let closing;
   const receive=(o,b)=>{
    c.client=id(o.client_id);c.stage=id(o.stage_id);
    c.owner=[null,'','0',0].includes(o.owner_id)?'Livre':!id(o.owner_id)?'Incerto':id(o.owner_id)===(id(b.current_staff_id)||ME_ID)?'Meu':'Outro';
    c.last=driveDate(o.last_interaction_at);c.next=driveDate(b.next_activity?.due_at);c.changed=driveDate(o.updated_at||card.dataset.updatedAt);
    const won=driveDate(o.won_at),lost=driveDate(o.lost_at);
    c.state=won?'Ganho':lost?'Perdido':/^(open|aberto)$/.test(fold(o.status))?'Aberto':'Consultar CRM';
    if(won||lost)closing={key,id:key+':'+c.state,type:'Fechamento',result:c.state,channel:'',at:won||lost,source:'CRM'};
   };
   if(data.p==='2'){
    const cached=deltaCache.get(key);
    // Só reutiliza uma leitura da própria aba, com assinatura completa, no mesmo dia.
    if(mode==='delta'&&card.stamp&&cached?.stamp===card.stamp&&cached.today===today&&Date.now()-cached.at<900000&&
       !cardBlocked('2',k)&&!resultNow()['2']?.[k]?.attended&&cached.end===contracts.get(cached.contract)?.end&&cached.client===contracts.get(cached.contract)?.client){
     if(cached.item)batch.results.push(cached.item);
     batch.reused++;done.add(k);continue;
    }
    const ctx={receive,c};
    const item=await renewCheck(k,card,contracts,today,check,ctx);
    if(!c.owner||item?.why==='Identificação divergente')throw Error('Identificação do card divergente.');
    if(item?.due){c.flag='Sugerir';c.reason='Sem contato identificado';c.checked=driveTime();}
    else if(item?.why&&!item.blockOnly)c.reason=item.why;
    else{c.flag='Fora da fila';c.reason='Sem indicação';}
    if(c.availability){if(!c.reason.includes(c.availability))c.reason=c.availability+' · '+c.reason;delete c.availability;}
    if(item)batch.results.push(item);
    const contract=c.docs.find(x=>x[0]==='Contrato')?.[1];
    if(card.stamp&&contract&&contracts.get(contract)?.end&&c.state!=='Encerrado'&&!closing&&
       (c.flag==='Sugerir'||c.reason.includes('Com tag')||c.reason.includes('Com compromisso')))
     batchCache(batch,key,{item,flag:c.flag,date:c.date,stamp:card.stamp,today,at:Date.now(),contract,end:contracts.get(contract).end,client:contracts.get(contract).client});
    else deltaCache.delete(key);
   }else{
    const j=await crmCardJSON(k),b=j.data?.bootstrap,o=b?.opportunity;
    if(!o||String(o.id??o.opportunity_id??j.data.opportunity_id)!==k||String(o.pipeline_id)!==data.p)throw Error('Confira a identidade do card.');
    receive(o,b);c.flag='Comercial';c.reason='';
   }
   driveGuard(batch);
   if(closing&&!data.events.some(e=>e.id===closing.id))data.events.push(closing);
   data.cards.push(c);done.add(k);
   if(renewJob)renewNote.textContent='Conferindo '+done.size+' de '+live.size+' cards…';
   if(done.size%10===0)driveProgress();
  }
 }
 await worker();
 check();
 if(done.size!==live.size)throw Error('Leitura incompleta.');
 batch.ready=true;
 // 0.9.0.0: sem o retorno da planilha, a leitura completa nesta aba já vale para a próxima leitura de alterações.
 for(const [key,entry] of batch.cache||[])deltaCache.set(key,entry);
 for(const c of data.cards)rememberCard(c,data.at);
 if(data.p==='2')renderRenewals(batch.results,live.size,today,data.scope,contracts,'Leitura local');
 driveProgress();
 return data;
}


function renewVisibility(){
 renewBox.hidden=activePipeline()!=='2';
 if(renewBox.hidden||renewDay&&renewDay!==followDate(0)){
  if(renewJob)renewJob.stop=true;
  renewList.replaceChildren();renewDay='';renewNote.textContent='';
 }
}
renewVisibility();
function renewDate(raw){
 const s=norm(raw);
 if(!s||/^0000-00-00/.test(s))return '';
 const d=/^\d{2}\/\d{2}\/\d{4}$/.test(s)?s.split('/').reverse().join('-'):
  /^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?$/.test(s)?s.slice(0,10):'';
 return validDay(d)?d:'';
}
function renewEnd(cells){
 // Somente um par de colunas consecutivas de início e fim. Ignora datas no assunto.
 const dates=cells.map(renewDate),at=dates.findIndex(Boolean);
 return at>0&&dates.filter(Boolean).length===2&&dates[at+1]>=dates[at]?dates[at+1]:'';
}

document.addEventListener('click',e=>{if(e.target.closest?.('#crm360-opp-center-content, .crm360-occ, #crm360-opportunity-center, [data-crm360-open-opportunity], .sphubs-result'))recentHistory.clear();},true);
async function renewHistory(k){
 const j=await readFinancialJSON('/admin/crm_kanban360/opportunity_center/timeline/'+k+'?page=1&limit=20&type=all_records&sort=newest');
 const t=j.data||j;
 if(!Array.isArray(t.items)||[j.opportunity_id,t.opportunity_id,...t.items.map(a=>a?.opportunity_id)].some(v=>v!=null&&String(v)!==k))return 'unknown';
 const counts=t.counts||{};
 if(+counts.activity_pending>0||+counts.activity_overdue>0)return 'scheduled';
 if(t.items.some(a=>a?.kind==='interaction')||['email','whatsapp','call','visit','proposal','meeting','interaction','commercial_result','activity_completed'].some(key=>+counts[key]>0))return 'contact';
 const complete=counts.all_records!=null&&Number(counts.all_records)===t.items.length;
 if(![false,0,'0'].includes(t.more)&&!(t.more==null&&complete)||
    counts.all_records!=null&&!complete||
    t.items.some(a=>!['history','status_history','system_change'].includes(a?.kind)))return 'unknown';
 return 'clear';
}
async function renewCheck(k,card,contracts,today,check,sync=null){
 const j=await crmCardJSON(k,{},'batch',['rnv_panel']);
 check();
 const b=j.data?.bootstrap,o=b?.opportunity,r=b?.rnv_panel||{};
 let group='';
 const review=why=>({k,why,group});
 if(!o||![o.id,o.opportunity_id,j.data.opportunity_id].some(v=>String(v)===k)||
    [o.id,o.opportunity_id,j.data.opportunity_id].some(v=>v!=null&&String(v)!==k)||
    o.pipeline_id!=null&&String(o.pipeline_id)!=='2')return review('Identificação divergente');
 const owner=id(o.owner_id);
 sync?.receive(o,b);
 const mine=id(b.current_staff_id)||ME_ID;
 const availability=renewalAvailability(card,o,b);
 if(sync)sync.c.availability=availability;
 const closed=o.won_at||o.lost_at||+r.new_contract_id>0||
    ['won','lost','closed','ganho','perdido'].includes(fold(o.status));
 if(closed){
  if(sync&&!['Ganho','Perdido'].includes(sync.c.state))sync.c.state='Encerrado';
  return null;
 }
 const excluded=owner!=='0'&&owner===mine&&availability!=='Virgem';
 const ids=[...new Set([o.renewal_contract_id,r.contract_id,r.card_block?.contract_id].map(id).filter(x=>x&&x!=='0'))];

 const cid=id(o.client_id),linked=contracts?.get(ids[0]);
 group=cid&&cid!=='0'?'c'+cid:ids.length?'d'+ids[0]:'o'+k;
 if(excluded&&!sync)return {...review(availability),blockOnly:true};
 if(ids.length>1)return review('Contratos divergentes');
 if(linked&&(!cid||cid==='0'||linked.client!==cid))return review('Cliente do contrato divergente');
 const contract=[linked?.end,r.card_block?.end_date,r.contract?.dateend,r.contract_end,r.contract_dateend,r.contract_end_date,r.dateend,o.renewal_contract_end_date,o.contract_end_date,card.dataset.contractEndDate];
 const reports=[o.laudo_validade,r.laudo_validade,o.laudo_expiry_date,o.laudo_valid_until,r.laudo_expiry_date,r.laudo_valid_until,o.report_expiry_date,r.report_expiry_date,card.dataset.laudoExpiryDate];
 for(const line of card.innerText.split(/\n/)){
  const m=fold(line).match(/^(?:validade|vencimento|fim) (?:do )?(laudo|contrato)\s*[:–-]?\s*(\d{2}\/\d{2}\/\d{4})$/);
  if(m)(m[1]==='laudo'?reports:contract).push(m[2]);
 }
 const ends=[...new Set(contract.map(renewDate).filter(Boolean))],docs=reports.map(renewDate).filter(Boolean);
 if(ids.length&&!linked&&!ends.length&&!docs.length)return review('Confira o contrato vinculado');
 if(ends.length>1){
  const sources=[[linked?.end,'tabela'],[r.card_block?.end_date,'card'],[card.dataset.contractEndDate,'Kanban']];
  return review('Datas de contrato divergentes · '+ends.map(day=>(sources.find(([v])=>renewDate(v)===day)?.[1]||'CRM')+' '+saleBR(day)).join(' / '));
 }
 if(new Set(docs).size>1)return review('Datas de laudo divergentes');
 if(sync){
  if(ends.length)sync.c.docs.push(['Contrato',ids[0]||'',driveDay(ends[0])]);
  if(docs.length)sync.c.docs.push(['Laudo','',driveDay(docs[0])]);
 }
 const dates=[...ends,...docs].sort();
 const date=dates.filter(d=>d<=today).pop()||dates[0];
 if(!date){
  if(!ends.length&&(!docs.length||ids.length))return review('Validade não confirmada');
  return null;
 }
 // Dias civis locais, sem arredondar horas nem deslocar o vencimento por fuso.
 const age=(Date.parse(today+'T00:00:00Z')-Date.parse(date+'T00:00:00Z'))/86400000;
 const what=[ends.includes(date)&&('Contrato'+(ids.length?' #'+ids[0]:'')),docs.includes(date)&&'Laudo'].filter(Boolean).join(' e ');
 if(sync){sync.c.date=driveDay(date);sync.c.kind=what;}
 if(excluded)return {...review(availability),blockOnly:true};
 const due=what+(age?' · ':' ')+renewWhen(age);
 if(age < -30){
  if(availability!=='Virgem')return review(availability);
  if(o.last_interaction_at||resultNow()['2']?.[k]?.attended)return review('Atividade ou atendimento registrado');
  return null;
 }
 if(availability!=='Virgem')return review(due+' · '+availability+(owner&&owner!=='0'?' · já tem outro responsável':''));
 if(!owner&&!['',null].includes(o.owner_id))return review(due+' · responsável incerto');
 if(cardBlocked('2',k)||b.next_activity?.id||o.last_interaction_at||resultNow()['2']?.[k]?.attended)return review(due+' · atividade ou atendimento registrado');
 // Somente triagem. Abrir uma sugestão ou validar uma gravação sempre lê o CRM.
 const signature=sync&&card.stamp&&o.updated_at&&String(o.updated_at)===card.dataset.updatedAt?
  JSON.stringify([today,card.stamp,o.updated_at,owner,cid,b.current_staff_id,b.timeline?.counts]):'';
 const prior=recentHistory.get(k);
 let history;
 if(signature&&prior?.signature===signature&&Date.now()-prior.at<300000){
  history=prior.history;traffic.stats.historyHits++;
 }else{
  history=await renewHistory(k);
  if(signature&&history!=='unknown')recentHistory.set(k,{signature,history,at:Date.now()});
  else recentHistory.delete(k);
 }
 if(history==='scheduled'){
  if(sync)sync.c.availability='Com compromisso';
  return review(due+' · Com compromisso');
 }
 if(history==='contact')return review(due+' · interação registrada');
 if(history!=='clear')return review(due+' · conferir histórico');
 return {k,due,group,age,date,owner};
}
// A posição na fila é definida uma vez por análise. Abrir o primeiro não reinicia a distribuição.
function renewWhen(age){
 return age===0?'vence hoje':(age<0?'vence em ':'há ')+Math.abs(age)+(Math.abs(age)===1?' dia':' dias');
}
function byRenewal(a,b){
 const order=n=>n==null?Infinity:n<0?30-n/31:n;
 return order(a.age)-order(b.age)||+a.k- +b.k;
}
function renewRank(items){
 const recent=items.filter(x=>x.age>=0&&x.age<=30),middle=items.filter(x=>x.age>=31&&x.age<=59);
 const older=items.filter(x=>x.age>=60&&x.age<=120).sort((a,b)=>b.age-a.age||+a.k- +b.k);
 const bins=[recent,middle,older],left=driveRules.slice(),pattern=[];
 for(const i of [0,0,0,2,0,0,1,0,0,2]){
  const slot=left[i]?i:left.findIndex(n=>n>0);left[slot]--;pattern.push(bins[slot]);
 }
 const ordered=[];
 while(recent.length||middle.length||older.length){
  const preferred=pattern[ordered.length%pattern.length];
  const pool=preferred.length?preferred:recent.length?recent:middle.length?middle:older;
  ordered.push(pool.shift());
 }
 return ordered;
}
async function renewRead(){return renewRun('sync',false);}
async function renewRun(mode,resume){
 if(renewJob||driveBusy||activePipeline()!=='2')return;
 if(!resume&&driveBatch&&!driveBatch.ready&&!confirm('Descartar a leitura interrompida e começar de novo? Para continuar de onde parou, cancele e use Retomar análise.'))return;
 renewJob={stop:false};renewStart.disabled=true;renewStop.hidden=false;driveBusy=true;driveProgress();
 renewNote.textContent=resume?'Retomando a leitura…':'Conferindo contratos…';
 try{await driveCollect(mode,resume);}
 catch(e){renewNote.textContent=e.message+(driveBatch&&!driveBatch.ready?' Use Retomar análise para continuar sem reler.':'');}
 finally{if(driveBatch)driveBatch.running=false;driveBusy=false;renewStart.disabled=false;renewStop.hidden=true;renewJob=null;driveProgress();renewVisibility();}
}
function renderRenewals(results,done,today,scope,contracts,source){
 renewDay=today;renewList.replaceChildren();
 const check=()=>{if(activePipeline()!=='2'||today!==followDate(0))throw Error('Atualize a fila.');};
  const blocked=new Map(results.filter(x=>x.why&&x.group).map(x=>[x.group,x]));
  const groups=new Set(),suggestions=[],review=[];
  for(const x of results.sort(byRenewal)){
   if(x.blockOnly)continue;
   if(x.why)review.push(x);
   else if(blocked.has(x.group))review.push({...x,why:x.due+(/Com tag|Com compromisso|interação registrada|atendimento registrado/.test(blocked.get(x.group).why)?' · cliente em atendimento no card #':' · conferir outra renovação do cliente #')+blocked.get(x.group).k});
   else if(groups.has(x.group))review.push({...x,why:x.due+' · cliente já sugerido'});
   else{groups.add(x.group);suggestions.push(x);}
  }
  const ranked=renewRank(suggestions).concat(suggestions.filter(x=>x.age<0)),archive=suggestions.filter(x=>x.age>120);
  const queue=el('div',undefined,renewList),removed=new Set(),later=new Set(suggestions.filter(x=>driveLater(x.k)).map(x=>x.k));
  let selected='all',limit=10,opening=false;
  const filters=[
   ['all','Fila sugerida',x=>x.age>=0],['future','A vencer em 1–30 dias',x=>x.age<0],['today','Hoje',x=>x.age===0],
   ['recent','1–30 dias',x=>x.age>=1&&x.age<=30],
   ['middle','31–59 dias',x=>x.age>=31&&x.age<=59],
   ['older','60–120 dias',x=>x.age>=60]
  ];
  let names;
  function row(parent,x,first=false){
   const box=el('div',undefined,parent,'sanItem');
   if(first)box.style.borderLeft='4px solid #14796c';
   el('strong',(norm(names.get(x.k)?.querySelector('a.crm360-card-title')?.textContent)||'Card')+' #'+x.k,box);
   el('p',x.why||x.due+' · '+saleBR(x.date),box,'muted');
   if(!x.why){
    el('p',x.imported?'Sem contato na leitura de '+saleBR(new Date((Math.floor(x.stamp)-25569)*86400000).toISOString().slice(0,10))+' · confira no CRM.':'Virgem · sem tag nem compromisso · CRM: '+(x.owner&&x.owner!=='0'?(SAN_OWNERS[x.owner]||'outro responsável'):'sem responsável'),box,'muted');
    const hint=x.age<0?'Antecipe a renovação para evitar uma interrupção.':x.age>120?'Confira se já renovou em outro lugar antes de investir tempo.':
     x.age>=60?'Recuperação · confirme se a renovação continua pendente.':
     x.age>=31?'Retomada · pergunte se ainda precisa renovar.':
     'Prioridade · ofereça a renovação e confirme se houve mudanças.';
    el('p',hint,box);
   }
   const actions=el('div',undefined,box,'row');
   const openButton=btn(actions,'Conferir card #'+x.k,async()=>{
    if(opening||renewJob)return;
    ensureBoardIdle();checkAlert();
    const current=liveMarkMap().get(x.k);if(!current)throw Error('Carregue as páginas em Carteira → Carregar carteira completa e volte à Central. Não precisa analisar novamente.');
    if(activePipeline()!=='2'||today!==followDate(0))throw Error('Atualize a análise.');
    opening=true;openButton.disabled=true;
    try{
     if(!x.why){
      const fresh=await renewCheck(x.k,current,contracts,today,check);check();
      if(!openButton.isConnected||renewJob||liveMarkMap().get(x.k)!==current)return;
      if(!fresh?.due||(!x.imported&&(fresh.due!==x.due||fresh.owner!==x.owner))||fresh.group!==x.group||fresh.date!==x.date){
       removed.add(x.k);draw();el('p','Card #'+x.k+' mudou. Atualize a análise.',queue,'warn');return;
      }
     }
     sanOpenReport({id:x.k},'2');
     if(!x.why){removed.add(x.k);draw();}
    }finally{opening=false;openButton.disabled=false;}
   });
   if(!x.why&&x.age<=120){
    btn(actions,later.has(x.k)?'Voltar à fila':'Deixar para depois',()=>{
     if(opening)return;
     if(later.has(x.k)){later.delete(x.k);selected='all';}
     else later.add(x.k);
     driveDecision(x.k,later.has(x.k));
     draw();
    });
   }
  }
  function draw(){
   names=liveMarkMap();queue.replaceChildren();
   const attended=resultNow()['2']||{};
   const active=ranked.filter(x=>!removed.has(x.k)&&!later.has(x.k)&&!driveLater(x.k)&&!attended[x.k]?.attended);
   renewNote.textContent=dm(today)+' · '+done+' cards · '+active.length+(active.length===1?' sugestão':' sugestões')+
    (scope==='Parcial'?' · Kanban parcial':'')+' · '+source;
   const bar=el('div',undefined,queue,'row');
   for(const [key,label,test] of filters){
    const n=active.filter(test).length;
    const b=btn(bar,label+' ('+n+')',()=>{selected=key;limit=10;draw();});
    b.classList.toggle('primary',selected===key);b.setAttribute('aria-pressed',String(selected===key));
   }
   const current=active.filter(filters.find(([key])=>key===selected)[2]);
   if(current.length){
    el('p','Sem contato identificado. Confira o histórico antes de abordar. O responsável no CRM é preservado.',queue,'muted');
    const list=el('div',undefined,queue,'sanList renewQueue');
    const next=btn(queue,'Atender próximo sugerido',()=>list.querySelector('button')?.click());
    queue.insertBefore(next,list);
    current.slice(0,limit).forEach((x,i)=>row(list,x,i===0));
    if(current.length>limit)btn(queue,'Ver mais 10',()=>{limit+=10;const y=list.scrollTop;draw();queue.querySelector('.renewQueue').scrollTop=y;});
   }else el('p','Nenhuma sugestão nesta faixa.',queue,'muted');
   const skipped=ranked.filter(x=>!removed.has(x.k)&&later.has(x.k));
   if(skipped.length){
    const details=el('details',undefined,queue);
    el('summary','Para depois · '+skipped.length,details);
    el('p','Volta amanhã. Nenhum atendimento ou compromisso foi registrado.',details,'muted');
    const items=el('div',undefined,details,'sanList');
    details.ontoggle=()=>{if(details.open&&!items.childElementCount)for(const x of skipped)row(items,x);};
   }
   const old=archive.filter(x=>!removed.has(x.k));
   if(old.length){
    const details=el('details',undefined,queue);
    el('summary','Mais de 120 dias · avaliar separadamente ('+old.length+')',details);
    el('p','Fora da fila. Verifique se ainda há demanda ou se a documentação já foi renovada.',details,'muted');
    const items=el('div',undefined,details,'sanList');
    details.ontoggle=()=>{if(details.open&&!items.childElementCount)for(const x of old)row(items,x);};
   }
  }
  draw();
  if(review.length){
   const details=el('details',undefined,renewList);
   el('summary','Conferência manual · '+review.length,details);
   const items=el('div',undefined,details,'sanList');
   details.ontoggle=()=>{if(details.open&&!items.childElementCount)for(const x of review)row(items,x);};
  }
}

toggle.addEventListener('click',()=>{msg.hidden=false;if(!body.hidden&&currentTab==='day'){dayRender();}});
// Perda confirmada pelo CRM: a Central continua aberta no card, mas ele sai do Kanban e a faixa não é redesenhada.
function nativeDateWarning(){
 return new Date().toISOString().slice(0,10)!==followDate(0)?' Atenção, confira a data no CRM. O dia em UTC já virou.':'';
}
async function openLoss(r,p,stage){
 await executionLock(async()=>{
  assertCardFree(p,r.id);checkAlert();
  const d=verifyDrawer(r),b=one('header .crm360-occ-mark-lost[data-id]',d);
  mutationContext(d,r,stage,{pipeline:p});
  if(!visible(b)||b.disabled||id(b.dataset.id)!==r.id||visible(one('#crm360-modal-lost')))throw Error('Janela de perda já aberta ou botão não reconhecido.');
  const w={p,id:r.id,at:Date.now(),shown:false,stage:stage||''};
  resultLostWatch=w;
  b.click();
  w.shown=visible(one('#crm360-modal-lost'));
  resultMsg=w.message={p,id:r.id,kind:'',text:'Escolha o motivo e confirme a perda no CRM.'+nativeDateWarning()};
 });
}
function confirmLoss(w){
 if(!w||w!==resultLostWatch||activePipeline()!==w.p)return;
 resultLostWatch=null;
 try{cadEnd(w.p,w.id,'perdido',{crm:true});}catch(e){say(e.message);}
 evRecord({pipe:w.p,opp:w.id,type:'oportunidade_perdida',status:'confirmado_crm',source:'perdido',occurredAt:new Date().toISOString(),key:followDate(0)});
 // 0.9.4.0: motivo da perda lido do card logo depois (só leitura).
 lossCaptureOnce(w.p,w.id,w.stage||lossStageOfOpen(w.id));
 resultSet(w.p,w.id,'perdido');
 resultMsg={p:w.p,id:w.id,kind:'ok',text:'Perdido confirmado pelo CRM.'};
 say('Card #'+w.id+' marcado como perdido em Meu dia.');
}
function endLossWatch(w){
 if(!w||resultLostWatch!==w)return;
 resultLostWatch=null;
 if(resultMsg===w.message){resultMsg=null;queueMicrotask(quickSync);}
}
function resultLostCheck(){
 const w=resultLostWatch;if(!w)return;
 const d=drawer(),ids=d?drawerIdentity(d):[];
 if(activePipeline()!==w.p||Date.now()-w.at>180000||!d||ids.length!==1||ids[0]!==w.id){endLossWatch(w);return;}
 const status=one('header .crm360-center-status-btn.is-active[data-status]',d);
 if(w.shown&&status?.dataset.status==='lost'&&/^perdid[oa]\b/.test(resultStageText(d))){confirmLoss(w);return;}
 if(visible(one('#crm360-modal-lost'))){w.shown=true;w.closedAt=0;}
 else if(w.shown){w.closedAt=w.closedAt||Date.now();if(Date.now()-w.closedAt>1200)endLossWatch(w);}
 else if(Date.now()-w.at>3000)endLossWatch(w);
}
if(typeof window.jQuery==='function'){
 window.jQuery(document).on('crm360:opportunity:lost.sphubsResult',(_event,data)=>{
  const w=resultLostWatch;
  if(!w||data?.status!=='lost'||String(data.opportunity_id)!==w.id||Date.now()-w.at>180000)return;
  const d=drawer();
  if(d&&drawerIdentity(d).join(',')!==w.id)return;
  try{confirmLoss(w);}catch(e){say(e.message);}
 });
 // 0.9.3.0: Perdido e Ganho marcados direto no CRM (sem o Gerenciador) também entram no histórico, como observados.
 // O payload do Ganho não foi conferido no CRM real: só grava se trouxer o id numérico do card.
 window.jQuery(document).on('crm360:opportunity:lost.sphubsEventos crm360:opportunity:won.sphubsEventos',(event,data)=>{
  const p=activePipeline(),k=String(data?.opportunity_id??data?.id??'');
  if(!DEFAULTS[p]||!/^\d+$/.test(k))return;
  const won=event.type==='crm360:opportunity:won'||data?.status==='won';
  if(!won&&data?.status&&data.status!=='lost')return;
  evRecord({pipe:p,opp:k,type:won?'venda_ganha':'oportunidade_perdida',status:'observado_crm',source:'evento_crm',occurredAt:new Date().toISOString(),key:followDate(0)});
  if(!won)lossCaptureOnce(p,k,lossStageOfOpen(k));
 });
 window.jQuery(document).on('hidden.bs.modal.sphubsResult','#crm360-modal-lost',()=>{
  const w=resultLostWatch;
  if(w)setTimeout(()=>{if(resultLostWatch===w)endLossWatch(w);},400);
 });
}
setInterval(()=>{if(resultLostWatch)try{resultLostCheck();}catch(e){resultLostWatch=null;say(e.message);}const on=!!(scanning||loadingBoard);if(runButtons.hidden===on)runButtons.hidden=!on;if(bar.hidden===on)bar.hidden=!on;},400);

const followStyle=document.createElement('style');followStyle.textContent="\n.sphubs-quick-claim > .sphubs-quick-actions {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:8px;align-items:start;flex:0 0 100%;width:100%;min-width:0;box-sizing:border-box}\n.sphubs-quick-actions *, .sphubs-quick-actions *::before, .sphubs-quick-actions *::after {box-sizing:border-box}\n.sphubs-quick-actions > .sphubs-follow,.sphubs-quick-actions > [data-sphubs-reschedule] {display:block;min-width:0;width:100%;margin:0;border:1px solid var(--qa-border);border-radius:7px;background:var(--qa-bg);color:#24354a;padding:0;font:12px/1.35 Arial,sans-serif;overflow:hidden}\n.sphubs-quick-actions > .sphubs-follow {--qa-bg:#eff6ff;--qa-border:#a5c5ef;--qa-header:#dbeafe;--qa-ink:#1e40af;--qa-btn:#2563eb;--qa-btn-border:#1d4ed8}\n.sphubs-quick-actions > [data-sphubs-reschedule] {--qa-bg:#fff7ed;--qa-border:#fdba74;--qa-header:#ffedd5;--qa-ink:#9a3412;--qa-btn:#c2410c;--qa-btn-border:#9a3412}\n.sphubs-quick-actions .sphubs-follow-toggle,.sphubs-quick-actions > [data-sphubs-reschedule] > summary {display:block;width:100%;text-align:left;background:var(--qa-header);color:var(--qa-ink);border:0;border-radius:0;margin:0;padding:7px 9px;font:700 12px/1.3 Arial,sans-serif;cursor:pointer;min-height:29px;white-space:normal}\n.sphubs-quick-actions > [data-sphubs-reschedule] > summary::before {content:'▸ ';display:inline-block;margin-right:4px}\n.sphubs-quick-actions > [data-sphubs-reschedule][open] > summary::before {content:'▾ '}\n.sphubs-quick-actions > [data-sphubs-reschedule] > summary::-webkit-details-marker {display:none}\n.sphubs-quick-actions .sphubs-follow-inner,.sphubs-quick-actions .sphubs-reschedule-inner {display:flex;flex-wrap:wrap;align-items:center;gap:5px 6px;width:100%;min-width:0;padding:7px 9px;max-height:none;overflow:visible}\n.sphubs-quick-actions .sphubs-follow-inner[hidden],.sphubs-quick-actions [hidden] {display:none!important}\n.sphubs-quick-actions .sphubs-follow-note,.sphubs-quick-actions .sphubs-reschedule-note {font:11px/1.35 Arial,sans-serif;color:#475569;flex:0 0 100%;min-width:0;margin:0}\n.sphubs-quick-actions .sphubs-follow-controls {display:flex;flex-wrap:wrap;gap:4px;align-items:center;width:100%;min-width:0}\n.sphubs-quick-actions input:not([type=checkbox]),.sphubs-quick-actions select,.sphubs-quick-actions textarea {font:12px/1.3 Arial,sans-serif;border:1px solid var(--qa-border);border-radius:4px;padding:4px 6px;color:#24354a;background:#fff;min-width:0;max-width:100%;margin:0;height:auto}\n.sphubs-quick-actions input[type=date],.sphubs-quick-actions input[type=time] {width:auto;max-width:100%}\n.sphubs-quick-actions input[type=date] {flex:0 1 132px}\n.sphubs-quick-actions input[type=time] {flex:0 1 100px}\n.sphubs-quick-actions .sphubs-follow-channel {flex:1 1 88px}\n.sphubs-quick-actions .sphubs-follow-model {flex:2 1 135px}\n.sphubs-quick-actions .sphubs-follow-text {flex:0 0 100%;width:100%;resize:vertical;min-height:43px;line-height:1.35}\n.sphubs-quick-actions .sphubs-follow-controls button {font:600 11px/1.25 Arial,sans-serif;border:1px solid var(--qa-border);border-radius:4px;padding:4px 6px;background:#fff;color:var(--qa-ink);cursor:pointer;white-space:normal;margin:0;min-width:0;max-width:100%}\n.sphubs-quick-actions .sphubs-follow-controls .sphubs-follow-btn {flex:1 1 145px;min-height:29px;background:var(--qa-btn);color:#fff;border-color:var(--qa-btn-border);font-weight:700}\n.sphubs-quick-actions .sphubs-reschedule-date .sphubs-follow-btn {flex:0 0 100%}\n.sphubs-quick-actions button:disabled {opacity:.5;cursor:default}\n.sphubs-quick-actions .sphubs-follow-status {font:11px/1.35 Arial,sans-serif;color:#52677a;overflow-wrap:anywhere;margin:0}\n.sphubs-quick-actions .sphubs-follow-result,.sphubs-quick-actions .sphubs-reschedule-inner > [role=status] {width:100%;min-width:0}\n.sphubs-quick-actions .sphubs-follow-status[data-kind=ok] {color:#17743e}\n.sphubs-quick-actions .sphubs-follow-status[data-kind=error] {color:#a42626}\n.sphubs-quick-actions .sphubs-follow-replace {display:flex;align-items:center;gap:5px;font:11px/1.35 Arial,sans-serif;width:100%;margin:0;color:#1e40af}\n.sphubs-quick-actions .sphubs-follow-replace input {margin:0;flex-shrink:0}\n.sphubs-quick-actions .rs-prev {width:100%;background:#ffedd5;color:#9a3412;border-radius:4px;padding:7px;margin:0;font:600 11px/1.4 Arial,sans-serif;overflow-wrap:anywhere}\n/* Reveal the native interaction edit pencil only; reschedule does not click its pencil. */\n#crm360-opp-center-overlay li[data-kind=\"interaction\"] button.crm360-history-edit-btn[data-interaction-id][data-opportunity-id] {visibility:visible!important;opacity:1!important}\n";document.head.append(followStyle);

const phoneMarker='[data-sphubs-copy-phone]';
const phoneExcluded='form,textarea,input,select,button,[contenteditable="true"],#crm360-center-history-anchor,.crm360-history-section,.crm360-occ-timeline-item,.crm360-history-card,[role="listbox"],#sphubs-carteira-v02';
const phoneButtons=new Map();
function phoneText(n){let t=n.textContent||'';for(const b of n.querySelectorAll(phoneMarker))t=t.replace(b.textContent||'','');return t.trim();}
function phoneCandidate(n,d){
 // 0.6.9.4.0: descarta antes, sem cálculo de estilo, o que nunca seria telefone. Resultado igual ao anterior.
 if(!n||!d.contains(n))return '';
 if(!n.matches('a[href^="tel:" i]')){const tx=n.textContent||'';if(tx.length>120||!/telefone|celular|fone|whatsapp/i.test(tx))return '';}
 if(n.closest(phoneExcluded)||!visible(n))return '';
 if(n.matches('a[href^="tel:" i]'))return phoneBase(n.getAttribute('href').slice(4));
 if((n.textContent||'').length>120)return '';
 const m=phoneText(n).match(/^(?:telefone(?:\s+(?:celular|comercial|principal|fixo))?|celular|fone|whatsapp)(?:\s*:\s*|\s+)([+\d\s().-]+)$/i);
 return m?phoneBase(m[1]):'';
}
function legacyPhoneCopy(text){const t=document.createElement('textarea');t.value=text;t.setAttribute('readonly','');Object.assign(t.style,{position:'fixed',left:'-9999px',top:'0',opacity:'0'});const focus=document.activeElement;document.body.append(t);try{t.select();return document.execCommand('copy')===true;}finally{t.remove();if(focus?.isConnected)focus.focus({preventScroll:true});}}
async function copyPhoneText(text,active=()=>true){
 let timer;
 try{
  if(navigator.clipboard?.writeText){
   const ok=await Promise.race([navigator.clipboard.writeText(text).then(()=>true),new Promise(resolve=>{timer=setTimeout(()=>resolve(false),2000);})]);
   if(ok)return true;
  }
 }catch{}finally{clearTimeout(timer);}
 try{return active()&&legacyPhoneCopy(text);}catch{return false;}
}
function phoneSync(){
 const d=drawer(),found=new Map();
 if(d&&(!scanning||quickRunning)){const nodes=all('a[href^="tel:" i],div,p,span,small,li,dd,td,strong,label,b',d).reverse();
  for(const n of nodes){const base=phoneCandidate(n,d);if(!base)continue;if([...found.keys()].some(x=>n.contains(x)))continue;found.set(n,base);}
 }
 for(const [n,b] of phoneButtons){if(!found.has(n)||!b.isConnected){b.remove();phoneButtons.delete(n);}}
 for(const [n,base] of found){let b=phoneButtons.get(n);if(b)continue;
  b=document.createElement('button');b.type='button';b.dataset.sphubsCopyPhone='';b.className='sphubs-copy-phone';b.textContent='Copiar';b.title='Copiar somente os 8 dígitos finais do telefone';b.setAttribute('aria-label','Copiar os oito dígitos finais do telefone');
  for(const event of ['pointerdown','mousedown','dblclick'])b.addEventListener(event,e=>e.stopPropagation());
  b.addEventListener('click',async e=>{e.preventDefault();e.stopPropagation();const live=drawer(),number=live&&phoneCandidate(n,live);if(!number){b.textContent='Indisponível';return;}const ok=await copyPhoneText(number);if(!b.isConnected)return;b.textContent=ok?'Copiado!':'Falhou';b.title=ok?'8 dígitos copiados':'Não foi possível acessar a área de transferência';clearTimeout(b._phoneTimer);b._phoneTimer=setTimeout(()=>{if(b.isConnected){b.textContent='Copiar';b.title='Copiar somente os 8 dígitos finais do telefone';}},1400);});
  if(n.matches('a,span,small,strong,b,label')){const anchor=n.closest('a')||n;anchor.after(b);}else n.append(b);
  phoneButtons.set(n,b);
 }
}
const phoneStyle=document.createElement('style');phoneStyle.textContent='.sphubs-copy-phone{display:inline-flex!important;align-items:center;vertical-align:middle;margin:1px 0 1px 6px;padding:2px 6px!important;min-height:18px;border:1px solid #b7c8db!important;border-radius:4px;background:#eef5fc!important;color:#245579!important;font:600 10px/1.3 Arial,sans-serif!important;cursor:pointer;white-space:nowrap;box-shadow:none!important}.sphubs-copy-phone:hover{background:#dbeafa!important}.sphubs-copy-phone:focus-visible{outline:2px solid #34699b;outline-offset:2px}';document.head.append(phoneStyle);
let phoneTimer;
const phoneObserver=new MutationObserver(records=>{if(!records.some(r=>{const t=r.target.nodeType===1?r.target:r.target.parentElement;if(t?.closest(phoneMarker)||t?.closest(quickSelector)||t?.closest('#sphubs-carteira-v02'))return false;if(r.type==='childList'&&[...r.addedNodes,...r.removedNodes].length&&[...r.addedNodes,...r.removedNodes].every(n=>n.nodeType===1&&n.matches(phoneMarker+','+quickSelector)))return false;return !!t?.closest('#crm360-opp-center-overlay')||[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&(n.matches('#crm360-opp-center-overlay')||n.querySelector('#crm360-opp-center-overlay')));}))return;clearTimeout(phoneTimer);phoneTimer=setTimeout(()=>{try{panelFoldSync();}catch{}phoneSync();quickSync();},120);if(!panelFoldFrame)panelFoldFrame=requestAnimationFrame(()=>{panelFoldFrame=0;try{panelFoldSync();}catch{}});});
let observedCenter=null,observedBoard=null;
function observeCRM(){
 const center=one('#crm360-opp-center-overlay'),board=one('#crm360-kanban-board');
 if(observedCenter!==center){
  phoneObserver.disconnect();observedCenter=center;
  if(center)phoneObserver.observe(center,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class','style','hidden','href','open','aria-hidden']});
  phoneSync();quickSync();
 }
 if(observedBoard!==board){
  boardObserver.disconnect();observedBoard=board;
  if(board)boardObserver.observe(board,{childList:true,subtree:true,attributes:true,attributeFilter:['data-opportunity-id','data-crm360-open-opportunity','data-task-signal-status']});
  if(boardMode)try{syncBoardMarks();}catch(e){say(e.message);}
 }
}
// 0.9.4.0: motivos de perda (seção 4.4 do plano). Complementa o gráfico "Motivos de perda" da Central de Insights do CRM:
// lê o motivo que você já escolhe na janela Perdido (nada é pedido duas vezes), encaixa nas categorias comerciais e
// separa o "Outro" pelo texto. Guarda só o nome do motivo da lista do CRM e a categoria: o texto livre e a observação
// são lidos para classificar e descartados. Nada é gravado no CRM; a importação das perdas antigas é só leitura.
// <pure:perdas>
const LOSS_CATS={preco:'Preço',concorrente:'Fechou com concorrente',sem_retorno:'Sem retorno',empresa_encerrada:'Empresa encerrada',sem_atividade:'Empresa sem atividade',interno:'Serviço feito internamente',plano_assessoria:'Plano empresarial ou assessoria',insatisfacao:'Insatisfação com atendimento anterior',sem_necessidade:'Sem necessidade atual',prazo:'Prazo de entrega',contato_invalido:'Contato inválido',decisao_adiada:'Decisão adiada',mudanca_responsavel:'Mudança de responsável',outros:'Outros',nao_identificado:'Motivo não identificado'};
// Motivos da lista do CRM (bootstrap.loss_reasons, iguais nos dois funis em 20/12/2026). "Duplicidade" não é perda comercial: fica fora dos indicadores.
const LOSS_NATIVE={'preco':'preco','sem orcamento':'preco','fechou com concorrente':'concorrente','sem retorno':'sem_retorno','servico nao atendido':'outros','prazo':'prazo','desistencia':'sem_necessidade'};
// Motivos vagos: o texto (descrição do Outro e observação) decide a categoria quando reconhecido.
const LOSS_VAGUE=['outro','desistencia','servico nao atendido'];
const LOSS_RULES=[
 ['empresa_encerrada',/\bbaixad|encerr\w* (as )?atividades?|empresa (foi )?(fechad|encerrad|extint)|nao funciona(va)? mais|\binapta|fechou a empresa|cnpj (esta |consta )?(baixado|inativo)/],
 ['sem_atividade',/sem (atividade|funcionarios?|empregados?|colaboradores?)|nao tem (mais )?funcionarios?|empresa inativa|empresa parada/],
 ['concorrente',/concorr|outra (empresa|clinica|consultoria)|outro fornecedor|renov\w* com outr|(fez|fizeram|fechou|fecharam|contratou|contrataram) com outr|ja (fez|fizeram) (a )?(documentacao|renovacao)|ja renovou/],
 ['interno',/\binterno|internamente|propri[ao] (equipe|tecnico|sesmt|engenheir)|sesmt proprio|conta propria/],
 ['plano_assessoria',/assessoria|plano empresarial|contabilidade (faz|cuida)|sindicato|convenio/],
 ['insatisfacao',/insatisf|reclam|mal atendid|atendimento (ruim|anterior)|nao gostou/],
 ['sem_necessidade',/laudos? (ainda )?(valido|vigente)|ainda (valido|vigente)|vencendo so|vence so|nao (precisa|tem necessidade|ha necessidade)|sem necessidade|ja (possui|tem) (laudo|pgr|pcmso)/],
 ['preco',/preco|\bcaro\b|valor alto|mais barat|mais viavel|sem orcamento|sem verba/],
 ['prazo',/prazo|demora/],
 ['contato_invalido',/(numero|telefone|contato|e-?mail) (errado|invalido|inexistente)|nao existe|engano|\blixo\b|lead falso|spam/],
 ['mudanca_responsavel',/(mudou|trocou|troca de|novo) (o )?responsavel|saiu da empresa|nao trabalha mais/],
 ['decisao_adiada',/ano que vem|mais (pra|para) frente|adiou|adiar|proximo (mes|ano)|deixar para depois/],
 ['sem_retorno',/sem (retorno|resposta)|nao (respond|retorn|atend)|nunca respond|vacuo/],
];
function lossFold(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();}
// Encaixa o motivo do CRM numa categoria. via: nativo (o motivo da lista basta), texto (veio da descrição/observação) ou sem_texto.
function lossClassify(reason,other,notes){
 const n=lossFold(reason),text=lossFold((other||'')+' '+(notes||''));
 if(n==='duplicidade')return {cat:'duplicidade',via:'nativo'};
 if(LOSS_NATIVE[n]&&!LOSS_VAGUE.includes(n))return {cat:LOSS_NATIVE[n],via:'nativo'};
 for(const [c,re] of LOSS_RULES)if(re.test(text))return {cat:c,via:'texto'};
 if(LOSS_NATIVE[n])return {cat:LOSS_NATIVE[n],via:'nativo'};
 return text?{cat:'outros',via:'texto'}:{cat:'nao_identificado',via:'sem_texto'};
}
// Indicadores a partir do histórico comercial. Período = últimos `days` dias (0 = tudo), comparado com o período anterior de mesmo tamanho.
function lossIndicators(events,{now,days}){
 const day=864e5,to=now,from=days?now-days*day:-Infinity,prevFrom=days?now-2*days*day:-Infinity;
 const when=e=>Date.parse(String(e.occurredAt||e.recordedAt||'').replace(' ','T'))||0;
 const byCycle=new Map();for(const e of events){if(!byCycle.has(e.cycleId))byCycle.set(e.cycleId,[]);byCycle.get(e.cycleId).push(e);}
 // Um motivo por perda: se o mesmo card foi lido duas vezes para a mesma perda, vale o primeiro.
 const losses=[],seen=new Set();
 for(const e of events.filter(e=>e.eventType==='motivo_perda_identificado').sort((a,b)=>when(a)-when(b))){const k=e.cycleId+'|'+String(e.occurredAt||'').slice(0,10);if(seen.has(k))continue;seen.add(k);losses.push(e);}
 const cur=losses.filter(e=>{const t=when(e);return t>from&&t<=to;}),prev=days?losses.filter(e=>{const t=when(e);return t>prevFrom&&t<=from;}):[];
 const real=cur.filter(e=>e.lossCategory!=='duplicidade');
 const cats={};for(const k of Object.keys(LOSS_CATS))cats[k]={total:0,p1:0,p2:0,prev:0};
 for(const e of real){const c=cats[e.lossCategory]||cats.nao_identificado;c.total++;if(e.pipelineId==='1')c.p1++;else if(e.pipelineId==='2')c.p2++;}
 for(const e of prev)if(e.lossCategory!=='duplicidade')(cats[e.lossCategory]||cats.nao_identificado).prev++;
 const before=(e,type)=>(byCycle.get(e.cycleId)||[]).some(x=>x.eventType===type&&when(x)<=when(e));
 const stages={};for(const e of real)if(e.stageName)stages[e.stageName]=(stages[e.stageName]||0)+1;
 const value={p1:0,p2:0,n1:0,n2:0};for(const e of real)if(e.amount>0){if(e.pipelineId==='1'){value.p1+=e.amount;value.n1++;}else if(e.pipelineId==='2'){value.p2+=e.amount;value.n2++;}}
 return {total:real.length,prevTotal:prev.filter(e=>e.lossCategory!=='duplicidade').length,dup:cur.length-real.length,p1:real.filter(e=>e.pipelineId==='1').length,p2:real.filter(e=>e.pipelineId==='2').length,cats,
  afterProposal:real.filter(e=>before(e,'proposta_enviada')).length,noReply:cats.sem_retorno.total,noReplyCadence:real.filter(e=>e.lossCategory==='sem_retorno'&&before(e,'cadencia_iniciada')).length,
  competitor:cats.concorrente.total,byText:real.filter(e=>e.lossVia==='texto').length,stages,value:{p1:Math.round(value.p1*100)/100,p2:Math.round(value.p2*100)/100,n1:value.n1,n2:value.n2}};
}
// </pure:perdas>
// Evento a partir do card do CRM (bootstrap.opportunity de um card perdido). Devolve a promessa de evRecord ou null.
function lossRecord(o,{stageName='',source='perdido',status='confirmado_crm'}={}){
 if(!o||o.status!=='lost')return null;
 const p=String(o.pipeline_id??''),k=String(o.id??o.opportunity_id??'');
 if(!DEFAULTS[p]||!/^\d+$/.test(k))return null;
 const lostAt=String(o.lost_at||''),day=/^\d{4}-\d{2}-\d{2}/.test(lostAt)?lostAt.slice(0,10):'';
 const c=lossClassify(o.loss_reason_snapshot,o.loss_reason_other,o.closing_notes),amount=Number(o.lost_value??o.amount);
 const base={pipe:p,opp:k,occurredAt:lostAt||null,source,status};
 if(source==='importacao'&&day)evRecord({...base,type:'oportunidade_perdida',key:day});
 return evRecord({...base,type:'motivo_perda_identificado',lossReason:String(o.loss_reason_snapshot||''),lossCategory:c.cat,lossVia:c.via,stageName,amount:Number.isFinite(amount)?amount:undefined,key:(lostAt.replace(/\D/g,'').slice(0,12)||followDate(0).replace(/\D/g,''))});
}
// Depois que o CRM confirmou a perda, lê o card uma vez (duas se o motivo ainda não chegou) para pegar o motivo. Nunca grava no CRM.
async function lossCapture(p,k,stageName){
 try{
  for(const ms of [1500,4000]){
   await wait(ms);
   const o=(await crmCardJSON(k))?.data?.bootstrap?.opportunity;
   if(o&&String(o.id??k)===String(k)&&o.status==='lost'){lossRecord({...o,id:k,pipeline_id:o.pipeline_id??p},{stageName});return true;}
  }
 }catch(e){fault('perdas','capturar','ler','operacional',e,{recoverable:true});}
 return false;
}
const lossCapturing=new Set();
function lossCaptureOnce(p,k,stage){const key=p+':'+k;if(lossCapturing.has(key))return;lossCapturing.add(key);lossCapture(p,k,stage).finally(()=>setTimeout(()=>lossCapturing.delete(key),60000));}
function lossStageOfOpen(k){
 try{const b=window.crm360CenterState?.bootstrap,o=b?.opportunity;if(!o||String(o.id??o.opportunity_id)!==String(k))return '';const s=(b.stages||[]).find(x=>String(x.id)===String(o.stage_id));return s?norm(s.name):'';}catch{return '';}
}
// ---------- Importação das perdas antigas (só leitura) ----------
const LOSS_IMPORT_KEY='sphubs-perdas-importacao-v1';
const lossImport={running:false,stop:false,text:''};
function lossImportState(){const v=read(localStorage,LOSS_IMPORT_KEY);return v&&typeof v==='object'&&v.done&&typeof v.done==='object'?v:{done:{},skipped:0,total:0,at:''};}
function lossImportSave(s){try{localStorage.setItem(LOSS_IMPORT_KEY,JSON.stringify(s));}catch(e){fault('perdas','importar','salvar','operacional',e);}}
// Ids dos cards de uma página da lista de oportunidades (status perdido). A lista do CRM já vem filtrada pelas suas permissões.
function lossListIds(html){
 const d=new DOMParser().parseFromString(html,'text/html'),out=[];
 for(const tr of d.querySelectorAll('table tbody tr')){const k=lossRowId(tr);if(k&&!out.includes(k))out.push(k);}
 return {ids:out,rows:d.querySelectorAll('table tbody tr').length};
}
function lossRowId(tr){
  let k='';
  for(const a of tr.querySelectorAll('[data-opportunity-id],[data-id],a[href]')){
   k=a.getAttribute('data-opportunity-id')||'';
   if(!k){const h=a.getAttribute('href')||'';try{const u=new URL(h,location.origin);k=u.searchParams.get('opportunity_id')||'';if(!k){const m=reAll(u.pathname,/\/(\d+)(?=\/|$)/g).map(x=>x[1]).filter(x=>x!=='360');k=m.at(-1)||'';}}catch{}}
   if(!k)k=a.getAttribute('data-id')||'';
   if(/^\d+$/.test(k))break;k='';
  }
  return k;
}
async function lossListPage(page){
 const url='/admin/crm_kanban360/opportunities?status=lost&per_page=100&page='+page;
 return readPage(url);
}
async function lossImportRun(){
 if(lossImport.running){lossImport.stop=true;return;}
 if(scanning||busy||dsImport.running)throw Error('Aguarde a operação atual.');
 lossImport.running=true;lossImport.stop=false;lossSync();
 const st=lossImportState();let saved=0,other=0,failed=0;
 try{
  const ids=[];
  for(let page=1;page<=40&&!lossImport.stop;page++){
   lossImport.text='Lendo a lista de perdidas · página '+page+'…';lossSync();
   const {ids:got,rows}=lossListIds(await lossListPage(page));
   for(const k of got)if(!ids.includes(k))ids.push(k);
   if(rows<100||!got.length)break;
  }
  st.total=ids.length;
  const todo=ids.filter(k=>!st.done[k]);
  for(const [i,k] of todo.entries()){
   if(lossImport.stop)break;
   lossImport.text='Importando '+(i+1)+' de '+todo.length+' · só leitura';lossSync();
   try{
    const o=(await crmCardJSON(k))?.data?.bootstrap?.opportunity;
    if(o&&String(o.owner_id)===ME_ID&&o.status==='lost'){const r=await lossRecord({...o,id:k},{source:'importacao',status:'confirmado_crm'});if(r==='falhou')failed++;else saved++;}
    else other++;
    st.done[k]=1;
   }catch(e){failed++;fault('perdas','importar','ler','operacional',e,{recoverable:true});if(/Recarregue|Sessão|403/.test(e.message))throw e;}
   if(i%10===9){st.at=new Date().toISOString();lossImportSave(st);}
   await wait(200);
  }
  st.at=new Date().toISOString();st.skipped=(st.skipped||0)+other;lossImportSave(st);
  lossImport.text=(lossImport.stop?'Importação parada':'Importação concluída')+' · '+saved+' perdas lidas'+(other?' · '+other+' de outro responsável ou reabertas':'')+(failed?' · ⚠ '+failed+' com falha (pode retomar)':'')+'.';
 }catch(e){lossImport.text='Importação interrompida: '+e.message+' O que já foi lido fica salvo; retome depois.';lossImportSave(st);}
 finally{lossImport.running=false;lossImport.stop=false;lossSync();lossRender();}
}
// ---------- Área Perdas (Mais ▾) ----------
const lossView=views.perdas;
el('h4','Motivos de perda',lossView);
el('p','Complementa o gráfico do CRM: classifica o "Outro" pelo texto, compara Comercial e Renovação e mostra perdas depois de proposta e sem retorno. O texto do motivo é lido e descartado; fica só a categoria.',lossView,'muted');
const lossRow=el('div',undefined,lossView,'row');
const lossPeriod=el('select',undefined,lossRow);for(const [v,t] of [['30','Últimos 30 dias'],['90','Últimos 90 dias'],['365','Últimos 12 meses'],['0','Todo o histórico']]){const o=el('option',t,lossPeriod);o.value=v;}lossPeriod.value='90';lossPeriod.setAttribute('aria-label','Período das perdas');
lossPeriod.onchange=()=>lossRender();
const lossOut=el('div',undefined,lossView);lossOut.setAttribute('role','status');
const lossImpBox=el('div',undefined,lossView,'section');el('h4','Perdas antigas',lossImpBox);
const lossImpStatus=el('p','',lossImpBox,'counter');
const lossImpBtn=btn(lossImpBox,'Importar perdas antigas (só leitura)',lossImportRun);
el('p','Lê, uma vez, a lista de oportunidades perdidas e cada card seu (sem abrir nem alterar nada no CRM). Pode parar e retomar; o que já foi lido não é lido de novo.',lossImpBox,'muted');
function lossSync(){
 const st=lossImportState(),n=Object.keys(st.done).length;
 lossImpBtn.textContent=lossImport.running?'Parar importação':n&&n<st.total?'Retomar importação (só leitura)':n?'Ler perdas novas (só leitura)':'Importar perdas antigas (só leitura)';
 const t=lossImport.running||lossImport.text?lossImport.text:n?n+' de '+st.total+' cards perdidos lidos'+(st.at?' · última leitura '+new Date(st.at).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'')+'.':'Nenhuma perda antiga importada ainda.';
 if(lossImpStatus.textContent!==t)lossImpStatus.textContent=t;
}
const brl=v=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
async function lossRender(){
 lossSync();
 let evs;try{evs=await evAll();}catch(e){lossOut.replaceChildren(el('p','Não consegui ler o histórico comercial: '+faultHint(e),undefined,'muted'));return;}
 const days=+lossPeriod.value,x=lossIndicators(evs,{now:Date.now(),days});
 const box=document.createElement('div');
 if(!x.total){el('p',x.dup?'Só duplicidades neste período.':'Nenhuma perda com motivo neste período. Use a importação abaixo para trazer as antigas.',box,'muted');lossOut.replaceChildren(box);return;}
 el('p',x.total+(x.total===1?' perda':' perdas')+' · Comercial '+x.p1+' · Renovação '+x.p2+(days?' · período anterior '+x.prevTotal:'')+(x.dup?' · '+x.dup+' duplicidade(s) fora da conta':''),box,'counter');
 const tb=el('table',undefined,box,'lossTable');const hr=el('tr',undefined,el('thead',undefined,tb));for(const h of ['Motivo','Com.','Ren.','Total','%',days?'Antes':''])el('th',h,hr);
 const body=el('tbody',undefined,tb);
 for(const [k,c] of Object.entries(x.cats).filter(([,c])=>c.total||c.prev).sort((a,b)=>b[1].total-a[1].total)){
  const r=el('tr',undefined,body);r.dataset.cat=k;
  for(const v of [LOSS_CATS[k],c.p1,c.p2,c.total,Math.round(100*c.total/x.total)+'%',days?c.prev:''])el('td',String(v),r);
 }
 const pct=n=>n+' ('+Math.round(100*n/x.total)+'%)';
 el('p','Depois de proposta enviada: '+pct(x.afterProposal)+' · Sem retorno: '+pct(x.noReply)+(x.noReply?', '+x.noReplyCadence+' passaram pela cadência':'')+' · Para concorrente: '+pct(x.competitor),box,'muted');
 const st=Object.entries(x.stages).sort((a,b)=>b[1]-a[1]);
 el('p','Etapa antes da perda: '+(st.length?st.map(([s,n])=>s+' '+n).join(' · '):'ainda sem dado (o CRM não guarda; o Gerenciador anota nas perdas novas)'),box,'muted');
 el('p','Valor potencial (valor do card, não é receita perdida): Comercial '+brl(x.value.p1)+' em '+x.value.n1+' · Renovação '+brl(x.value.p2)+' em '+x.value.n2+'. Não há valor de proposta confiável no CRM.',box,'muted');
 if(x.byText)el('p',x.byText+' classificadas pelo texto do motivo (Outro, Desistência, Serviço não atendido).',box,'muted');
 lossOut.replaceChildren(box);
}
el('style','.lossTable{width:100%;border-collapse:collapse;font-size:12px;margin:6px 0}.lossTable th,.lossTable td{padding:3px 4px;border-bottom:1px solid #e2e8f0;text-align:right}.lossTable th:first-child,.lossTable td:first-child{text-align:left}',sh);
for(const b of [tabs.perdas,areas.perdas])b.addEventListener('click',()=>{lossRender().catch(e=>fault('perdas','painel','mostrar','visual',e));});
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
 return crmCard(k,p);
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
  const got=await traffic.read(()=>Promise.allSettled(ks.map(k=>performRead(CRM_CENTER+crmCardRoute+'/'+k,{cache:'no-store',timeoutMs:25000},'batch'))),'proof');
  got.forEach((g,i)=>{
   const b=crmBootOf(g.value),o=b?.opportunity;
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
 if(pid!==p)scan(); // depois do F5 o Kanban ainda não foi lido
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
// 0.10.6.0: filtrar e marcar. Conta no servidor os seus cards que se encaixam (tag, tempo e etapa), aplica o mesmo filtro no Kanban,
// carrega todos e marca só os que vieram na contagem. Nada é gravado: as ações em lote continuam com as próprias conferências.
// 0.10.14.0: escolha de atendente e de qualquer tag. O CRM devolve 0 quando o filtro pede outro dono (24/12/2026), então para os outros
// o pedido vai sem dono e cada card é separado aqui pelo responsável que o CRM informa.
const FF_OWNERS=[[ME_ID,'Eu ('+ME_SHORT+')'],...Object.entries({...USERS,'25':{short:'Amanda'},'136':{short:'Juliana'},'24':{short:'Thiago'},'31':{short:'Delmar'}}).filter(([k])=>k!==ME_ID).map(([k,u])=>[k,u.short]),['','Todos']];
const ffOwnerName=k=>k===ME_ID?ME_SHORT:(FF_OWNERS.find(x=>x[0]===k)||[])[1]||(k?'Responsável nº '+k:'Sem responsável');
const FF_LIMIT=100,FF_PAGES=30,FF_DAYS_MAX=3650;
let ffUI=null,ffPlan=null,ffPrev=null,ffBusy=false;
// <pure:filtrar>
// Filtros do pedido. "Sem a minha tag" não existe no CRM: o pedido vai sem tag e ffKeep separa pela tag de cada card.
function ffQuery(p,me,myTag,o){
 const q={pipeline_id:p};
 if((o.owner??me)===me)q.owner_id=me;
 if(o.stage)q.stage_id=o.stage;
 if(o.tag==='com')q['tag_ids[0]']=myTag;
 if(/^t\d+$/.test(o.tag))q['tag_ids[0]']=o.tag.slice(1);
 if(o.tag==='nenhuma')q.tags_none='1';
 if(o.time==='funil'&&o.days)q.created_days_ago=String(o.days);
 if(o.time==='etapa'&&o.days)q.stage_idle_days=String(o.days);
 return q;
}
// Intervalo digitado. Até vazio = sem limite. Devolve o que falta corrigir em error.
function ffDays(from,to,top){
 const a=String(from??'').trim(),b=String(to??'').trim(),days=a?Number(a):0,max=b?Number(b):null,ok=n=>Number.isInteger(n)&&n>=0&&n<=top;
 if(!a&&!b||!ok(days)||max!==null&&!ok(max)||!days&&max===null)return {error:'Informe os dias, de 1 a '+top+'.'};
 return max!==null&&max<days?{error:'O Até precisa ser igual ou maior que o De.'}:{days,max};
}
// O CRM só filtra "há N dias ou mais". O Até sai de um segundo pedido: quem já passou do limite.
const ffPast=o=>o.time&&o.max!=null?{...o,days:o.max+1}:null;
// O CRM devolve os filtros que usou. Se ignorou algum, a contagem não vale.
function ffApplied(q,a){
 if(!a||typeof a!=='object')return false;
 const num=k=>a[k]==null?'':String(a[k]);
 return ['owner_id','stage_id','created_days_ago','stage_idle_days'].every(k=>num(k)===(q[k]||''))&&
  [].concat(a.tag_ids||[]).map(String).join()===(q['tag_ids[0]']||'')&&!!+a.tags_none===!!q.tags_none;
}
// Confere cada card de novo: do atendente escolhido (vazio = todos), aberto e com a tag pedida. Sem a lista de tags não dá para decidir.
function ffKeep(c,me,myTag,o){
 if(!c||!/^[1-9]\d*$/.test(String(c.id))||c.status!=='open')return false;
 const owner=o.owner??me;if(owner&&String(c.owner_id)!==owner)return false;
 if(!o.tag)return true;
 if(!Array.isArray(c.tags))throw Error('O CRM não informou as tags dos cards.');
 const tags=c.tags.map(t=>String(t?.id));
 return /^t\d+$/.test(o.tag)?tags.includes(o.tag.slice(1)):o.tag==='com'?tags.includes(myTag):o.tag==='sem'?!tags.includes(myTag):!tags.length;
}
// O CRM guarda as tags do filtro como tag_ids[0], tag_ids[1]…; para devolver à tela ele espera uma lista.
function ffSnapshot(params){
 const out={tag_ids:[]};
 for(const [k,v] of Object.entries(params||{}))if(/^tag_ids\[\d+\]$/.test(k))out.tag_ids.push(String(v));else out[k]=v;
 return out;
}
// </pure:filtrar>
const ffTag=()=>SAN_OWNER_TAG[ME_ID];
function ffOptions(){
 const u=ffUI,o={owner:u.owner.value,tag:u.tag.value,time:u.time.value,days:0,max:null,stage:u.stage.value};
 if(o.time){const d=u.days.validity.badInput||u.max.validity.badInput?{error:'Informe os dias só com números.'}:ffDays(u.days.value,u.max.value,FF_DAYS_MAX);if(d.error)throw Error(d.error);Object.assign(o,d);}
 return o;
}
async function ffGet(path,q){
 return (await readFinancialJSON('/admin/crm_kanban360/kanban/'+path+'?'+new URLSearchParams(q),{cache:'no-store',timeoutMs:25000},'batch'))?.data;
}
// Todos os cards do funil que passam nos filtros q, por etapa: [{name,id,cards}]. O total de cada etapa tem de fechar com o do CRM.
async function boardStages(p,q,check,each){
 // Card que entrou ou saiu no meio da contagem: conta de novo uma vez antes de desistir.
 try{return await boardOnce(p,q,check,each);}catch(e){if(!e.moved)throw e;return boardOnce(p,q,check,each);}
}
async function boardOnce(p,q,check,each){
 await each?.();
 const d=await ffGet('data',{...q,limit:FF_LIMIT}),stages=d?.board?.stages;
 if(!Array.isArray(stages)||String(d.board.pipeline?.id)!==p)throw Error('O CRM não respondeu a contagem deste funil.');
 check(d.filters?.applied);
 const out=[];let pages=1;
 for(const s of stages){
  const seen=new Map((s.cards||[]).map(c=>[String(c.id),c]));let more=s.has_more,next=s.next_offset;
  while(more){
   if(++pages>FF_PAGES)throw Error('Lista grande demais. Escolha uma etapa.');
   await each?.();
   const before=seen.size,r=await ffGet('stage_cards',{...q,stage_id:s.stage.id,offset:next??before,limit:FF_LIMIT});
   if(!Array.isArray(r?.cards)||String(r.stage_id)!==String(s.stage.id))throw Error('O CRM não respondeu uma página da lista.');
   for(const c of r.cards)seen.set(String(c.id),c);
   if(r.has_more&&seen.size===before)throw Error('A lista do CRM parou de avançar. Tente de novo.');
   more=r.has_more;next=r.next_offset;
  }
  if(seen.size!==Number(s.count))throw Object.assign(Error('A carteira mudou durante a contagem. Conte de novo.'),{moved:true});
  out.push({id:s.stage.id,name:norm(s.stage.name)||'Etapa '+s.stage.id,cards:[...seen.values()]});
 }
 return out;
}
async function ffRead(p,o){
 const q=ffQuery(p,ME_ID,ffTag(),o),ids=new Set(),byStage=[],owners=new Map();
 const list=x=>boardStages(p,x,a=>{if(!ffApplied(x,a))throw Error('O CRM não aplicou todos os filtros. Nada foi marcado.');});
 const all=await list(q),late=ffPast(o),past=new Set();
 if(late)for(const s of await list(ffQuery(p,ME_ID,ffTag(),late)))for(const c of s.cards)past.add(String(c.id));
 for(const s of all){
  const mine=s.cards.filter(c=>!past.has(String(c.id))&&ffKeep(c,ME_ID,ffTag(),o)),kept=mine.map(c=>String(c.id));
  for(const c of mine){const k=+c.owner_id?String(c.owner_id):'';owners.set(k,(owners.get(k)||0)+1);}
  if(kept.length)byStage.push([s.name,kept.length]);
  for(const k of kept)ids.add(k);
 }
 return {p,o,q,ids,byStage,owners:[...owners].sort((a,b)=>b[1]-a[1])};
}
// Uma ação por vez nesta caixa, com os campos travados enquanto o CRM responde.
async function ffRun(text,fn){
 if(ffBusy)throw Error('Aguarde a contagem em andamento.');
 ensureBoardIdle();const p=activePipeline();if(!DEFAULTS[p])throw Error('Abra o Kanban Comercial ou Renovações.');
 ffBusy=true;ffUI.note.textContent=text;ffRefresh();
 try{return await fn(p);}catch(e){ffUI.note.textContent=e.message;throw e;}finally{ffBusy=false;ffRefresh();}
}
const ffCount=()=>ffRun('Contando no CRM…',async p=>{
 const o=ffOptions();ffPlan=null;
 const plan=await ffRead(p,o);if(activePipeline()!==p)throw Error('O funil mudou durante a contagem. Conte de novo.');
 ffPlan=plan;ffUI.note.textContent='';say(plan.ids.size+' cards se encaixam. Nada foi gravado.');
});
// Troca o filtro na própria tela do CRM e espera o Kanban redesenhar.
function ffNow(){
 const F=window.Crm360KanbanFilters,$=window.jQuery;
 if(!$||typeof F?.applyToUi!=='function'||typeof F.collectParams!=='function'||typeof window.crm360KanbanReload!=='function')throw Error('Os filtros do Kanban mudaram no CRM. Nada foi marcado.');
 return {filters:ffSnapshot(F.collectParams()),search:$('#crm360-kanban-search').val()||'',due:$('#crm360-kanban-renewal-due').val()||'all'};
}
async function ffBoard(filters,search,due){
 const F=window.Crm360KanbanFilters,$=window.jQuery,s=$('#crm360-kanban-search'),d=$('#crm360-kanban-renewal-due');
 F.applyToUi(filters);s.val(search);d.val(due);if($.fn.selectpicker&&d.hasClass('selectpicker'))d.selectpicker('refresh');
 await new Promise((ok,no)=>{
  const name='crm360:kanban:board-settled.sphubsFiltrar',timer=setTimeout(()=>{$(document).off(name);no(Error('O Kanban demorou para responder. Recarregue a página.'));},95000);
  $(document).off(name).one(name,()=>{clearTimeout(timer);ok();});
  try{window.crm360KanbanReload();}catch(e){clearTimeout(timer);$(document).off(name);no(e);}
 });
 if(one('#crm360-kanban-board .crm360-kanban-load-error'))throw Error('O Kanban não carregou com o filtro. Tente de novo.');
}
const ffMark=()=>ffRun('Aplicando o filtro e carregando os cards…',async p=>{
 const plan=ffPlan;if(!plan||plan.p!==p||!plan.ids.size)throw Error('Conte os cards primeiro.');
 if(plan.ids.size>BOARD_MAX)throw Error('São '+plan.ids.size+' cards e o limite é '+BOARD_MAX+'. Escolha uma etapa ou mais dias.');
 const before=ffNow();if(!ffPrev||ffPrev.p!==p)ffPrev={p,...before};
 await ffBoard(ffSnapshot(plan.q),'','all');
 await loadFullBoard();
 if(!lastLoad?.completed||lastLoad.pipelineId!==p)throw Error('Nem todos os cards carregaram, e nada foi marcado. '+(lastLoad?.stopReason||'')+' Tente de novo.');
 ensureBoardIdle();if(activePipeline()!==p||ffPlan!==plan)throw Error('O funil mudou. Conte de novo.');
 const live=liveMarkMap(),found=[...plan.ids].filter(k=>live.has(k)),missing=plan.ids.size-found.length;
 boardSelection.clear();for(const k of found)boardSelection.add(k);boardPid=p;boardMode=true;sanInvalidate();syncBoardMarks();
 ffUI.note.textContent=found.length+(found.length===1?' card marcado':' cards marcados')+'. Escolha a ação abaixo.'+(missing?' '+missing+' não apareceram no Kanban e ficaram de fora.':'');
 say(ffUI.note.textContent);ffUI.note.scrollIntoView({block:'start'});
});
const ffRestore=()=>ffRun('Voltando ao filtro de antes…',async p=>{
 const old=ffPrev;if(!old||old.p!==p)throw Error('Não há filtro anterior guardado neste funil.');
 await ffBoard(old.filters,old.search,old.due);ffPrev=null;scan();syncBoardMarks();
 ffUI.note.textContent='O Kanban voltou ao filtro de antes.'+(boardSelection.size?' As marcações continuam, mas o lote só roda com os cards carregados.':'');
});
function ffStages(){
 const list=all('#crm360-kanban-board .crm360-kanban-column[data-stage-id]').map(c=>[id(c.dataset.stageId),norm(one('.crm360-kanban-column-header',c)?.firstChild?.textContent)]).filter(([k,n])=>k&&n);
 const s=ffUI.stage,old=s.value,sig=JSON.stringify(list);if(!list.length||s.dataset.sig===sig)return;
 s.dataset.sig=sig;s.replaceChildren(new Option('Todas as etapas',''));for(const [k,n] of list)s.add(new Option(n,k));
 if(list.some(([k])=>k===old))s.value=old;
}
function ffRefresh(){
 const u=ffUI;if(!u)return;ffStages();
 const p=activePipeline();if(ffPlan&&ffPlan.p!==p)ffPlan=null;
 const n=ffPlan?.ids.size||0,off=ffBusy||scanning||busy;
 u.days.parentElement.hidden=u.max.parentElement.hidden=!u.time.value;
 for(const e of [u.owner,u.tag,u.time,u.days,u.max,u.stage])e.disabled=off;
 u.count.disabled=off||!DEFAULTS[p];
 u.info.textContent=!ffPlan?'':n?(n===1?'1 card se encaixa':n+' cards se encaixam')+' · '+ffPlan.byStage.map(([k,v])=>k+': '+v).join(', ')+(ffPlan.o.owner?'':'. Por atendente: '+ffPlan.owners.map(([k,v])=>ffOwnerName(k)+' '+v).join(', ')+'.'):'Nenhum card se encaixa.';
 u.info.hidden=!ffPlan;
 u.mark.hidden=!n;u.mark.disabled=off||n>BOARD_MAX;u.mark.textContent=n===1?'Marcar 1 card':'Marcar '+n+' cards';
 u.over.hidden=n<=BOARD_MAX;u.back.hidden=ffPrev?.p!==p;u.back.disabled=off;u.note.hidden=!u.note.textContent;
}
{
 const box=el('div',undefined,wallet,'section'),u={};wallet.insertBefore(box,boardBox);
 el('h4','Filtrar e marcar',box);el('p','Só cards abertos deste funil. Todos inclui os seus e os dos outros atendentes. Marcar troca o filtro do Kanban e substitui as marcações atuais.',box,'muted');
 u.owner=field(box,'Atendente','select',FF_OWNERS);
 u.tag=field(box,'Tag','select',[['','Com ou sem tag'],...(ffTag()?[['com','Com a minha tag'],['sem','Sem a minha tag']]:[]),['nenhuma','Sem nenhuma tag'],...Object.entries(sanTagCatalog).filter(([k])=>k!==ffTag()).map(([k,n])=>['t'+k,'Com a tag '+n]).sort((a,b)=>a[1].localeCompare(b[1],'pt-BR',{sensitivity:'base'}))]);
 u.time=field(box,'Tempo','select',[['','Qualquer tempo'],['funil','No funil há'],['etapa','Parado na etapa há']]);
 u.days=field(box,'De (dias)','number');u.max=field(box,'Até (dias) · vazio = sem limite','number');for(const e of [u.days,u.max]){e.min='0';e.max=String(FF_DAYS_MAX);e.step='1';}u.days.value='30';
 u.stage=field(box,'Etapa','select',[['','Todas as etapas']]);
 u.count=btn(box,'Ver quantos se encaixam',ffCount);u.count.classList.add('primary');
 u.info=el('p','',box,'counter');u.over=el('p','O limite é de '+BOARD_MAX+' marcados por vez. Escolha uma etapa ou mais dias.',box,'warn');
 u.mark=btn(box,'Marcar',ffMark);u.mark.classList.add('primary');u.note=el('p','',box,'muted');
 u.back=btn(box,'Voltar ao filtro de antes',ffRestore);
 for(const e of [u.owner,u.tag,u.time,u.days,u.max,u.stage])e.addEventListener('input',()=>{ffPlan=null;u.note.textContent='';ffRefresh();});
 for(const [e,t] of [[u.owner,'Atendente'],[u.tag,'Tag'],[u.time,'Tempo'],[u.stage,'Etapa']])e.setAttribute('aria-label',t);
 ffUI=u;ffRefresh();
 try{window.jQuery?.(document).on('crm360:kanban:board-settled.sphubsFiltrarTela',()=>ffRefresh());}catch(e){fault('filtrar','tela','iniciar','operacional',e);}
}
// 0.9.5.0: Desempenho e funil comercial (seção 4.1 do plano). Junta duas fontes, sem gravar nada no CRM:
// 1) o histórico comercial do Gerenciador (0.9.3): tentativas, respostas marcadas, propostas, negociações, ganho e perda;
// 2) o histórico de etapas do próprio CRM (timeline "Alterações do sistema", ação stage_changed), lido uma vez por card e
//    depois só quando o card muda de etapa ou de situação na lista de oportunidades. Cada mudança de etapa vira um evento
//    etapa_alterada com a data real do CRM. Assim o funil enxerga também o que foi arrastado direto no Kanban.
// Complementa a Central de Insights do CRM (ganhos x perdas por mês, receita, funil por etapa, consultor, produto, origem):
// aqui ficam a coorte por card único, as taxas entre ações, os tempos e a lista de cards por trás de cada número.
// <pure:desempenho>
// Etapas lidas no CRM em 21/12/2026, na ordem do funil. Ganho e Perdido ficam fora da lista de etapas abertas do CRM.
const DS_STAGES={'1':[['1','Novo Lead'],['5','Negociação'],['15','Janela 24h'],['2','Quente'],['3','AG. ASS./PAG']],'2':[['9','Renovação'],['10','Negociação'],['11','Quente'],['12','Ag. Ass./PAG']]};
const DS_WON={'1':'7','2':'13'},DS_LOST={'1':'8','2':'14'};
// Ações feitas pelo Gerenciador (o que conta como card "trabalhado"). Abrir card ou ler contrato nunca entra.
const DS_ACTS=['tentativa_realizada','atendimento_registrado','proposta_enviada','negociacao_iniciada','cobranca_assinatura','cobranca_pagamento','compromisso_programado','compromisso_reagendado'];
const DS_DAY=864e5;
function dsWhen(e){const v=String(e?.occurredAt||e?.recordedAt||'');const t=Date.parse(/^\d{4}-\d{2}-\d{2} /.test(v)?v.replace(' ','T'):v);return Number.isFinite(t)?t:0;}
function dsStart(d){const x=new Date(d);x.setHours(0,0,0,0);return x.getTime();}
// Período escolhido: [from, to) em ms, e o anterior de mesmo tamanho para comparar.
function dsPeriod(kind,now,custom={}){
 const today=dsStart(now),n=new Date(now);let from,to=now+1,label;
 if(kind==='hoje'){from=today;label='Hoje';}
 else if(kind==='ontem'){const y=new Date(today);y.setDate(y.getDate()-1);from=y.getTime();to=today;label='Ontem';}
 else if(kind==='7'||kind==='30'){const y=new Date(today);y.setDate(y.getDate()-(+kind-1));from=y.getTime();label='Últimos '+kind+' dias';}
 else if(kind==='mes'){from=new Date(n.getFullYear(),n.getMonth(),1).getTime();label='Mês atual';}
 else if(kind==='mes_anterior'){from=new Date(n.getFullYear(),n.getMonth()-1,1).getTime();to=new Date(n.getFullYear(),n.getMonth(),1).getTime();label='Mês anterior';}
 else{
  const a=Date.parse(String(custom.from||'')+'T00:00:00'),b=Date.parse(String(custom.to||'')+'T00:00:00');
  if(!Number.isFinite(a)||!Number.isFinite(b)||b<a)return null;
  const end=new Date(b);end.setDate(end.getDate()+1);from=a;to=end.getTime();label='Período escolhido';
 }
 return {from,to,prevFrom:from-(to-from),prevTo:from,label};
}
// Itens da timeline do CRM (type=system_change) → eventos. Só ids de etapa e datas; nunca título, descrição ou autor.
function dsTimelineEvents(items,{pipe,opp}){
 const out=[];
 for(const it of items||[]){
  const at=String(it?.event_at||it?.created_at||'');if(!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(at))continue;
  const base={pipe,opp,occurredAt:at,status:'observado_crm',source:'historico_crm'};
  if(it.action==='created')out.push({...base,type:'oportunidade_criada',key:'c'});
  else if(it.action==='stage_changed'&&/^\d+$/.test(String(it.new_value??''))){
   const k=/^\d+$/.test(String(it.id??''))?'s'+it.id:'s'+at.replace(/\D/g,'').slice(0,14)+'.'+it.new_value;
   out.push({...base,type:'etapa_alterada',fromStage:/^\d+$/.test(String(it.old_value??''))?String(it.old_value):undefined,toStage:String(it.new_value),key:k});
  }
 }
 return out;
}
function dsMedian(list){const a=list.filter(Number.isFinite).sort((x,y)=>x-y);if(!a.length)return null;const m=a.length>>1;return a.length%2?a[m]:(a[m-1]+a[m])/2;}
// Linha do tempo de cada card (ciclo) a partir dos eventos.
function dsCycles(events,pipe,current={}){
 const by=new Map();
 for(const e of events){if(pipe!=='all'&&e.pipelineId!==pipe)continue;if(!['1','2'].includes(e.pipelineId))continue;if(!by.has(e.cycleId))by.set(e.cycleId,[]);by.get(e.cycleId).push(e);}
 const out=[];
 for(const [cycle,list] of by){
  list.sort((a,b)=>dsWhen(a)-dsWhen(b));
  const p=list[0].pipelineId,order=(DS_STAGES[p]||[]).map(x=>x[0]);
  const first=t=>{const e=list.find(x=>x.eventType===t);return e?dsWhen(e):null;};
  const firstAny=ts=>{const e=list.find(x=>ts.includes(x.eventType));return e?dsWhen(e):null;};
  const moves=list.filter(e=>e.eventType==='etapa_alterada'&&e.toStage);
  const enter={};// etapa → primeira entrada
  const created=first('oportunidade_criada');
  if(moves[0]?.fromStage&&created!=null)enter[moves[0].fromStage]=created;
  for(const m of moves)if(enter[m.toStage]==null)enter[m.toStage]=dsWhen(m);
  // Card que nunca mudou de etapa: está desde a criação na etapa atual (lida na lista do CRM).
  if(!moves.length&&created!=null&&current[cycle]&&order.includes(current[cycle]))enter[current[cycle]]=created;
  // Fechamento: o último entre ganho, perda e reabertura vale (um card reaberto volta a ficar aberto).
  let state='open',closedAt=null,lostFrom='';
  for(const e of list){
   const won=e.eventType==='venda_ganha'||e.eventType==='etapa_alterada'&&e.toStage===DS_WON[p];
   const lost=e.eventType==='oportunidade_perdida'||e.eventType==='etapa_alterada'&&e.toStage===DS_LOST[p];
   if(won){if(state!=='won'||closedAt==null)closedAt=dsWhen(e);state='won';}
   else if(lost){if(state!=='lost'||closedAt==null)closedAt=dsWhen(e);state='lost';if(e.eventType==='etapa_alterada'&&e.fromStage)lostFrom=e.fromStage;}
   else if(e.eventType==='etapa_alterada'&&order.includes(e.toStage)&&[DS_WON[p],DS_LOST[p]].includes(e.fromStage)){state='open';closedAt=null;}
  }
  const reasonEv=list.filter(e=>e.eventType==='motivo_perda_identificado').at(-1);
  if(!lostFrom&&reasonEv?.stageName){const s=(DS_STAGES[p]||[]).find(x=>x[1].toLowerCase()===reasonEv.stageName.toLowerCase());lostFrom=s?s[0]:'';}
  // Etapa mais avançada alcançada (ganho conta como todas).
  let reach=-1;for(const [s] of Object.entries(enter)){const i=order.indexOf(s);if(i>reach)reach=i;}
  if(state==='won'||enter[DS_WON[p]]!=null)reach=order.length-1;
  const last=moves.at(-1);
  out.push({cycle,opp:list[0].opportunityId,p,list,created,enter,state,closedAt,reach,lostFrom,dup:reasonEv?.lossCategory==='duplicidade',
   stage:state==='won'?'Ganho':state==='lost'?'Perdido':last?(DS_STAGES[p]||[]).find(x=>x[0]===last.toStage)?.[1]||'':'',
   acts:list.filter(e=>DS_ACTS.includes(e.eventType)&&!['historico_crm','importacao','evento_crm'].includes(e.source)).map(dsWhen),
   firstOf:first,firstAny,
   negotiation:first('negociacao_iniciada')??Object.entries(enter).filter(([s])=>/negocia/i.test((DS_STAGES[p]||[]).find(x=>x[0]===s)?.[1]||'')).map(([,t])=>t).sort((a,b)=>a-b)[0]??null});
 }
 return out;
}
// Indicadores do período. Cada número leva a lista de cards (ids) que o formam. "n" de cada taxa é o denominador.
function dsIndicators(events,{from,to,prevFrom,prevTo,pipe='all',since=null,current={}}){
 const cyc=dsCycles(events,pipe,current),inP=(t,a=from,b=to)=>t!=null&&t>=a&&t<b;
 const ids=list=>list.map(c=>c.opp);
 const rate=(num,den)=>({num:num.length,den:den.length,pct:den.length?Math.round(1000*num.length/den.length)/10:null,ids:ids(num),denIds:ids(den)});
 // 1) Ações do Gerenciador no período.
 const evIn=t=>events.filter(e=>e.eventType===t&&(pipe==='all'||e.pipelineId===pipe)&&inP(dsWhen(e))&&!['historico_crm','importacao','evento_crm'].includes(e.source));
 const count=t=>{const l=evIn(t);return {n:l.length,ids:[...new Set(l.map(e=>e.opportunityId))]};};
 const worked=cyc.filter(c=>c.acts.some(t=>inP(t)));
 const prevWorked=cyc.filter(c=>c.acts.some(t=>inP(t,prevFrom,prevTo)));
 const acts={worked:{n:worked.length,ids:ids(worked),prev:prevWorked.length},tentativas:count('tentativa_realizada'),atendimentos:count('atendimento_registrado'),propostas:count('proposta_enviada'),negociacoes:count('negociacao_iniciada'),
  compromissos:(()=>{const a=evIn('compromisso_programado'),b=evIn('compromisso_reagendado');return {n:a.length+b.length,ids:[...new Set([...a,...b].map(e=>e.opportunityId))]};})(),
  cadencias:count('cadencia_iniciada'),respostas:count('resposta_confirmada')};
 // 2) Coorte dos cards trabalhados no período: até onde chegaram até agora.
 const has=(c,t)=>c.firstOf(t)!=null,tried=worked.filter(c=>has(c,'tentativa_realizada')||has(c,'cadencia_iniciada'));
 const replied=worked.filter(c=>has(c,'resposta_confirmada')),proposal=worked.filter(c=>has(c,'proposta_enviada')),neg=worked.filter(c=>c.negotiation!=null);
 const won=worked.filter(c=>c.state==='won'),lost=worked.filter(c=>c.state==='lost'&&!c.dup),open=worked.filter(c=>c.state==='open');
 const cohort={worked:ids(worked),tried:ids(tried),replied:ids(replied),proposal:ids(proposal),negotiation:ids(neg),won:ids(won),lost:ids(lost),open:ids(open),
  rates:{tentativaResposta:rate(tried.filter(c=>replied.includes(c)),tried),respostaProposta:rate(replied.filter(c=>proposal.includes(c)),replied),propostaNegociacao:rate(proposal.filter(c=>neg.includes(c)),proposal),
   propostaGanho:rate(proposal.filter(c=>c.state==='won'),proposal),negociacaoGanho:rate(neg.filter(c=>c.state==='won'),neg),geral:rate(won,worked),
   recuperacao:rate(worked.filter(c=>has(c,'cadencia_iniciada')&&(c.state==='won'||has(c,'resposta_confirmada'))),worked.filter(c=>has(c,'cadencia_iniciada')))}};
 // 3) Funil por etapas do CRM: cards criados no período e a etapa mais avançada que alcançaram até agora. Por funil, porque as etapas são diferentes.
 const stages={};
 for(const p of pipe==='all'?['1','2']:[pipe]){
  const order=DS_STAGES[p]||[],born=cyc.filter(c=>c.p===p&&inP(c.created));
  const rows=order.map(([s,name],i)=>{
   const reached=born.filter(c=>c.reach>=i),entered=cyc.filter(c=>c.p===p&&inP(c.enter[s]));
   // Tempo na etapa: da entrada até a próxima mudança, para quem já saiu dela.
   const stay=cyc.filter(c=>c.p===p&&inP(c.enter[s])).map(c=>{const t=c.enter[s],nx=c.list.find(e=>e.eventType==='etapa_alterada'&&dsWhen(e)>t&&e.fromStage===s);return nx?(dsWhen(nx)-t)/DS_DAY:NaN;});
   return {stage:s,name,reached:ids(reached),entered:ids(entered),stayDays:dsMedian(stay),stayN:stay.filter(Number.isFinite).length};
  });
  stages[p]={born:ids(born),rows,won:ids(born.filter(c=>c.state==='won')),lost:ids(born.filter(c=>c.state==='lost'&&!c.dup)),open:ids(born.filter(c=>c.state==='open'))};
 }
 // 4) Fechamentos no período (ganhos e perdas que aconteceram dentro dele), tempos e etapa antes da perda.
 const closed=(st,a,b)=>cyc.filter(c=>c.state===st&&!c.dup&&inP(c.closedAt,a,b));
 const wonP=closed('won',from,to),lostP=closed('lost',from,to),wonPrev=closed('won',prevFrom,prevTo),lostPrev=closed('lost',prevFrom,prevTo);
 const days=(list,start)=>list.map(c=>{const s=start(c);return s!=null&&c.closedAt!=null&&c.closedAt>=s?(c.closedAt-s)/DS_DAY:NaN;});
 const toWin=days(wonP,c=>c.created),toLoss=days(lostP,c=>c.created);
 const lostStage={};for(const c of lostP){const n=(DS_STAGES[c.p]||[]).find(x=>x[0]===c.lostFrom)?.[1]||'';const k=n?(pipe==='all'?(c.p==='1'?'Com. · ':'Ren. · '):'')+n:'Etapa desconhecida';(lostStage[k]=lostStage[k]||[]).push(c.opp);}
 const closes={won:ids(wonP),lost:ids(lostP),prevWon:wonPrev.length,prevLost:lostPrev.length,winRate:rate(wonP,[...wonP,...lostP]),
  daysToWin:dsMedian(toWin),daysToWinN:toWin.filter(Number.isFinite).length,daysToLoss:dsMedian(toLoss),daysToLossN:toLoss.filter(Number.isFinite).length,lostStage};
 // 5) Tempo até a primeira resposta marcada: da primeira tentativa (ou início da cadência) até "Respondeu", para as respostas do período.
 const resp=cyc.filter(c=>inP(c.firstOf('resposta_confirmada'))).map(c=>{const r=c.firstOf('resposta_confirmada'),s=c.firstAny(['tentativa_realizada','cadencia_iniciada']);return s!=null&&s<=r?(r-s)/DS_DAY:NaN;});
 const partial=since!=null&&from<since;
 return {acts,cohort,stages,closes,reply:{days:dsMedian(resp),n:resp.filter(Number.isFinite).length},partial};
}
// </pure:desempenho>
// ---------- Leitura do histórico de etapas e dos ganhos no CRM (só leitura) ----------
const DS_IMPORT_KEY='sphubs-funil-importacao-v1';
const dsImport={running:false,stop:false,text:''};
function dsState(){const v=read(localStorage,DS_IMPORT_KEY);return v&&typeof v==='object'&&v.cards&&typeof v.cards==='object'?v:{cards:{},at:''};}
function dsSave(s){try{localStorage.setItem(DS_IMPORT_KEY,JSON.stringify(s));}catch(e){fault('desempenho','importar','salvar','operacional',e);}}
// Linhas da lista de oportunidades: id, funil, etapa atual e responsável, pelos títulos das colunas (Funil, Etapa, Responsável).
// 0.9.6.2: lê a página uma vez só (antes cada linha era relida à parte, 100 vezes por página, pesando na tela enquanto você trabalha no card).
function dsListRows(html){
 const d=new DOMParser().parseFromString(html,'text/html'),heads=[...d.querySelectorAll('table thead th')].map(t=>fold(t.textContent));
 const col=re=>heads.findIndex(h=>re.test(h)),cF=col(/^funil/),cE=col(/^etapa/),cR=col(/^responsavel/);
 const trs=[...d.querySelectorAll('table tbody tr')],rows=trs.length,out=[],seen=new Set();
 for(const tr of trs){
  const k=lossRowId(tr);if(!k||seen.has(k))continue;seen.add(k);
  const cell=i=>i>=0?norm(tr.cells[i]?.textContent):'';
  const f=fold(cell(cF)),p=/rnv|renova/.test(f)?'2':/comercial/.test(f)?'1':cF<0?'?':'';
  out.push({id:k,p,stage:cell(cE),owner:cell(cR)});
 }
 return {list:out,rows};
}
async function dsListPage(status,page){
 const url='/admin/crm_kanban360/opportunities?status='+status+'&per_page=100&page='+page;
 return readPage(url);
}
async function dsTimeline(k){
 const items=[];
 for(let page=1;page<=5;page++){
  const j=await readFinancialJSON('/admin/crm_kanban360/opportunity_center/timeline/'+k+'?page='+page+'&limit=100&type=system_change&sort=oldest',{},'batch');
  const d=j?.data||j;items.push(...(d?.items||[]));if(!d?.more)break;
 }
 return items;
}
const dsMine=owner=>!owner||fold(owner)===fold(ME_NAME);
async function dsImportRun(){
 if(dsImport.running){dsImport.stop=true;return;}
 if(scanning||busy||lossImport.running)throw Error('Aguarde a operação atual.');
 dsImport.running=true;dsImport.stop=false;dsSync();
 const st=dsState(),lossSt=lossImportState();let nRead=0,events=0,other=0,failed=0;
 try{
  const seen={};
  for(const status of ['open','won','lost']){
   for(let page=1;page<=40&&!dsImport.stop;page++){
    dsImport.text='Lendo a lista do CRM · '+({open:'abertas',won:'ganhas',lost:'perdidas'})[status]+' · página '+page+'…';dsSync();
    const {list,rows}=dsListRows(await dsListPage(status,page));
    for(const r of list){if(!['1','2'].includes(r.p)){continue;}if(!dsMine(r.owner)){other++;continue;}seen[r.id]={p:r.p,s:status,stage:r.stage};}
    if(rows<100||!list.length)break;
   }
  }
  // Só lê de novo o card novo, o que mudou de etapa ou de situação. Fechados que não mudaram não são relidos.
  const todo=Object.entries(seen).filter(([k,v])=>{const o=st.cards[k];return !o||o.s!==v.s||o.stage!==v.stage||!o.ok;});
  for(const [i,[k,v]] of todo.entries()){
   if(dsImport.stop)break;
   dsImport.text='Lendo o histórico de etapas · '+(i+1)+' de '+todo.length+' · só leitura';dsSync();
   try{
    const items=await dsTimeline(k),evs=dsTimelineEvents(items,{pipe:v.p,opp:k});
    for(const e of evs){const r=await evRecord(e);if(r==='gravado')events++;else if(r==='falhou')failed++;}
    const old=st.cards[k];
    // Ganho novo: data e valor final lidos do card. Perdido novo: motivo pelo mesmo caminho da 0.9.4, agora com a etapa anterior.
    if(v.s==='won'&&old?.s!=='won'||v.s==='lost'&&!lossSt.done[k]){
     const o=(await crmCardJSON(k))?.data?.bootstrap?.opportunity;
     if(o&&String(o.owner_id)===ME_ID&&v.s==='won'&&o.status==='won'&&/^\d{4}-\d{2}-\d{2}/.test(String(o.won_at||''))){
      const amount=Number(o.final_amount??o.amount);
      const r=await evRecord({pipe:v.p,opp:k,type:'venda_ganha',status:'observado_crm',source:'importacao',occurredAt:String(o.won_at),amount:Number.isFinite(amount)?amount:undefined,key:String(o.won_at).slice(0,10)});if(r==='gravado')events++;
     }
     if(o&&String(o.owner_id)===ME_ID&&v.s==='lost'&&o.status==='lost'){
      const lostMove=evs.filter(e=>e.type==='etapa_alterada'&&e.toStage===DS_LOST[v.p]).at(-1);
      const name=(DS_STAGES[v.p]||[]).find(x=>x[0]===lostMove?.fromStage)?.[1]||'';
      const r=await lossRecord({...o,id:k},{source:'importacao',status:'confirmado_crm',stageName:name});if(r==='gravado')events++;
      lossSt.done[k]=1;
     }
    }
    st.cards[k]={p:v.p,s:v.s,stage:v.stage,ok:1};nRead++;
   }catch(e){failed++;fault('desempenho','importar','ler','operacional',e,{recoverable:true});if(/Recarregue|Sessão|403/.test(e.message))throw e;}
   if(i%10===9){st.at=new Date().toISOString();dsSave(st);lossImportSave(lossSt);}
   await wait(200);
  }
  // Situação atual também dos que não precisaram de releitura (etapa da lista).
  for(const [k,v] of Object.entries(seen))if(st.cards[k]?.ok)st.cards[k]={...st.cards[k],stage:v.stage,s:v.s};
  st.at=new Date().toISOString();st.total=Object.keys(seen).length;dsSave(st);lossImportSave(lossSt);
  dsImport.text=(dsImport.stop?'Leitura parada':'Histórico do CRM atualizado')+' · '+nRead+(nRead===1?' card lido':' cards lidos')+' · '+events+(events===1?' acontecimento novo':' acontecimentos novos')+(other?' · '+other+' de outro responsável ignorados':'')+(failed?' · ⚠ '+failed+' com falha (pode retomar)':'')+'.';
 }catch(e){dsImport.text='Leitura interrompida: '+e.message+' O que já foi lido fica salvo; retome depois.';dsSave(st);lossImportSave(lossSt);}
 finally{dsImport.running=false;dsImport.stop=false;dsSync();dsRender();}
}
// ---------- Área Desempenho (Mais ▾) ----------
const dsView=views.desemp;
el('h4','Desempenho e funil',dsView);
el('p','Cards únicos, não ações: um card com vários atendimentos conta uma vez. Complementa a Central de Insights do CRM (receita, ganhos x perdas por mês, consultor e produto). Clique num número para ver os cards.',dsView,'muted');
const dsRow=el('div',undefined,dsView,'row');
const dsPeriodSel=el('select',undefined,dsRow);for(const [v,t] of [['hoje','Hoje'],['ontem','Ontem'],['7','Últimos 7 dias'],['30','Últimos 30 dias'],['mes','Mês atual'],['mes_anterior','Mês anterior'],['custom','Período personalizado']]){const o=el('option',t,dsPeriodSel);o.value=v;}dsPeriodSel.value='30';dsPeriodSel.setAttribute('aria-label','Período do desempenho');
const dsPipeSel=el('select',undefined,dsRow);for(const [v,t] of [['all','Ambos os funis'],['1','Comercial'],['2','Renovação']]){const o=el('option',t,dsPipeSel);o.value=v;}dsPipeSel.setAttribute('aria-label','Funil do desempenho');
const dsCustom=el('div',undefined,dsView,'row');dsCustom.hidden=true;
const dsFrom=el('input',undefined,dsCustom);dsFrom.type='date';dsFrom.setAttribute('aria-label','Início do período');
const dsTo=el('input',undefined,dsCustom);dsTo.type='date';dsTo.setAttribute('aria-label','Fim do período');
dsPeriodSel.onchange=()=>{dsCustom.hidden=dsPeriodSel.value!=='custom';if(dsPeriodSel.value==='custom'&&!dsFrom.value){dsTo.value=followDate(0);dsFrom.value=followDate(-13);}dsRender();};
for(const x of [dsPipeSel,dsFrom,dsTo])x.onchange=()=>dsRender();
const dsQuality=el('p','',dsView,'muted');
const dsOut=el('div',undefined,dsView);dsOut.setAttribute('role','status');
const dsCards=el('div',undefined,dsView,'section');dsCards.hidden=true;
const dsImpBox=el('div',undefined,dsView,'section');el('h4','Histórico de etapas do CRM',dsImpBox);
const dsImpStatus=el('p','',dsImpBox,'counter');
const dsImpBtn=btn(dsImpBox,'Ler histórico do CRM (só leitura)',dsImportRun);
el('p','Lê a lista das suas oportunidades e, de cada card, as mudanças de etapa que o próprio CRM registra (com a data real), os ganhos e os motivos de perda. Nada é aberto nem alterado. Na primeira vez leva alguns minutos; depois só relê os cards que mudaram de etapa ou de situação. Pode parar e retomar.',dsImpBox,'muted');
function dsSync(){
 const st=dsState(),n=Object.keys(st.cards).length;
 dsImpBtn.textContent=dsImport.running?'Parar leitura':n?'Atualizar com o CRM (só leitura)':'Ler histórico do CRM (só leitura)';
 const t=dsImport.running||dsImport.text?dsImport.text:n?n+' cards com histórico lido · última atualização '+new Date(st.at).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})+'.':'Histórico do CRM ainda não lido: o funil por etapas e os ganhos antigos aparecem depois da primeira leitura.';
 if(dsImpStatus.textContent!==t)dsImpStatus.textContent=t;
}
const dsFmtDays=d=>d==null?'—':d<1?Math.round(d*24)+' h':(Math.round(d*10)/10).toLocaleString('pt-BR')+(d<1.05?' dia':' dias');
const dsPct=r=>r.pct==null?'—':r.pct.toLocaleString('pt-BR')+'%';
// Número clicável: abre abaixo a lista dos cards que o formam (id, funil e etapa atual, link para o card no CRM).
function dsNum(parent,label,list,extra='',title=label){
 const b=el('button',(label?label+' ':'')+list.length+extra,parent,'dsNum');b.type='button';b.dataset.ds=title;
 b.onclick=()=>dsShowCards(title,list);return b;
}
function dsShowCards(label,list){
 const st=dsState().cards;dsCards.replaceChildren();dsCards.hidden=false;
 const h=el('div',undefined,dsCards,'row');el('h4',label+' · '+list.length+(list.length===1?' card':' cards'),h);const x=el('button','Fechar',h);x.type='button';x.style.flex='0 0 auto';x.onclick=()=>{dsCards.hidden=true;};
 if(!list.length){el('p','Nenhum card.',dsCards,'muted');return;}
 const ul=el('div',undefined,dsCards,'dsList');
 for(const k of list.slice(0,200)){
  const r=el('div',undefined,ul,'row'),c=st[k];
  const a=el('a','#'+k,r);a.href='/admin/crm_kanban360/opportunities/detail/'+k;a.target='_blank';a.rel='noopener';a.style.flex='0 0 auto';
  el('span',(c?(c.p==='2'?'Renovação':'Comercial')+' · '+({won:'Ganho',lost:'Perdido'}[c.s]||c.stage||'Em andamento'):''),r,'muted');
 }
 if(list.length>200)el('p','Mostrando 200 de '+list.length+'.',dsCards,'muted');
 dsCards.scrollIntoView?.({block:'nearest'});
}
async function dsRender(){
 dsSync();
 let evs;try{evs=await evAll();}catch(e){dsOut.replaceChildren(el('p','Não consegui ler o histórico comercial: '+faultHint(e),undefined,'muted'));return;}
 const per=dsPeriod(dsPeriodSel.value,Date.now(),{from:dsFrom.value,to:dsTo.value});
 if(!per){dsOut.replaceChildren(el('p','Escolha um início e um fim válidos.',undefined,'warn'));return;}
 const mine=evs.filter(e=>!['historico_crm','importacao','evento_crm','leitura_contrato'].includes(e.source)),since=mine.map(e=>e.recordedAt).sort()[0]||'';
 const sinceMs=since?dsStart(Date.parse(since)):null,pipe=dsPipeSel.value;
 const st=dsState(),current={};
 for(const [k,c] of Object.entries(st.cards)){const s=(DS_STAGES[c.p]||[]).find(x=>fold(x[1])===fold(c.stage));if(s)current[c.p+':'+k]=s[0];}
 const x=dsIndicators(evs,{...per,pipe,since:sinceMs,current}),box=document.createElement('div');
 // Qualidade: de onde vem cada parte e desde quando.
 const sinceTxt=since?new Date(since).toLocaleDateString('pt-BR'):'';
 dsQuality.textContent=(since?'Ações do Gerenciador registradas desde '+sinceTxt+' neste navegador.':'Nenhuma ação do Gerenciador registrada ainda neste navegador.')+(x.partial?' ⚠ O período começa antes disso: as ações estão parciais.':'')+(Object.keys(st.cards).length?' Etapas, ganhos e perdas vêm do histórico do CRM.':' Etapas e ganhos antigos dependem da leitura do histórico do CRM (abaixo).');
 dsQuality.classList.toggle('warn',x.partial);
 const noActs=!since;
 // 1) Produtividade
 const s1=el('div',undefined,box,'section');el('h4','Produtividade · '+per.label,s1);
 if(noActs)el('p','Sem ações registradas pelo Gerenciador ainda (não é zero confirmado).',s1,'muted');
 else{
  const r1=el('div',undefined,s1,'dsGrid');
  dsNum(r1,'Cards trabalhados',x.acts.worked.ids,' (antes '+x.acts.worked.prev+')');
  for(const [k,l] of [['tentativas','Tentativas'],['atendimentos','Atendimentos sem resultado'],['propostas','Propostas'],['negociacoes','Negociações'],['compromissos','Compromissos'],['cadencias','Cadências iniciadas'],['respostas','Respostas marcadas']]){const b=dsNum(r1,l,x.acts[k].ids);b.textContent=l+' '+x.acts[k].n;b.title=x.acts[k].ids.length+(x.acts[k].ids.length===1?' card':' cards');}
  el('p','Ações contam cada registro; cards trabalhados contam cada card uma vez. "Antes" é o período anterior de mesmo tamanho.',s1,'muted');
 }
 // 2) Funil das ações (coorte dos trabalhados no período, situação até hoje)
 const s2=el('div',undefined,box,'section');el('h4','Funil dos cards trabalhados no período',s2);
 if(noActs||!x.cohort.worked.length)el('p',noActs?'Sem dados.':'Nenhum card trabalhado neste período.',s2,'muted');
 else{
  const r2=el('div',undefined,s2,'dsGrid');const c=x.cohort;
  for(const [k,l] of [['worked','Trabalhados'],['tried','Com tentativa'],['replied','Respondeu (marcado)'],['proposal','Proposta'],['negotiation','Negociação'],['won','Ganho'],['lost','Perdido'],['open','Em andamento']])dsNum(r2,l,c[k]);
  const tb=el('table',undefined,s2,'dsTable');const hr=el('tr',undefined,el('thead',undefined,tb));for(const h of ['Taxa','Conta','%'])el('th',h,hr);const body=el('tbody',undefined,tb);
  for(const [k,l] of [['tentativaResposta','Tentativa → resposta'],['respostaProposta','Resposta → proposta'],['propostaNegociacao','Proposta → negociação'],['propostaGanho','Proposta → ganho'],['negociacaoGanho','Negociação → ganho'],['geral','Conversão geral (ganho / trabalhados)'],['recuperacao','Recuperação pela cadência']]){
   const r=c.rates[k],tr=el('tr',undefined,body);tr.dataset.rate=k;el('td',l,tr);el('td',r.num+'/'+r.den,tr);el('td',dsPct(r),tr);tr.style.cursor='pointer';tr.onclick=()=>dsShowCards(l,r.ids);
  }
  el('p','Resposta só conta quando você marca "Respondeu"; proposta enviada não conta como resposta. Negociação inclui a etapa Negociação do CRM. Recuperação: cards que entraram na cadência e responderam ou fecharam.',s2,'muted');
 }
 // 3) Funil por etapas do CRM (coorte: cards criados no período)
 const s3=el('div',undefined,box,'section');el('h4','Funil por etapas do CRM · cards criados no período',s3);
 if(!Object.keys(st.cards).length)el('p','Leia o histórico do CRM (abaixo) para ver as etapas.',s3,'muted');
 for(const [p,f] of Object.entries(x.stages)){
  if(!Object.keys(st.cards).length)break;
  const head=el('div',undefined,s3,'dsGrid');el('strong',p==='1'?'Comercial':'Renovação',head);dsNum(head,'Criados',f.born);dsNum(head,'Ganhos',f.won);dsNum(head,'Perdidos',f.lost);dsNum(head,'Em andamento',f.open);
  if(!f.born.length&&!f.rows.some(r=>r.entered.length))continue;
  const tb=el('table',undefined,s3,'dsTable');tb.dataset.pipe=p;const hr=el('tr',undefined,el('thead',undefined,tb));for(const [h,t] of [['Etapa',''],['Chegaram','Criados no período que entraram na etapa ou passaram por ela'],['%','Dos criados no período'],['Entradas','Cards que entraram na etapa dentro do período'],['Tempo','Mediana do tempo na etapa, de quem já saiu dela']])el('th',h,hr).title=t;const body=el('tbody',undefined,tb);
  for(const r of f.rows){const tr=el('tr',undefined,body);tr.dataset.stage=r.stage;el('td',r.name,tr);const a=el('td',undefined,tr);dsNum(a,'',r.reached,'',r.name+' · chegaram');el('td',f.born.length?Math.round(100*r.reached.length/f.born.length)+'%':'—',tr);const b=el('td',undefined,tr);dsNum(b,'',r.entered,'',r.name+' · entradas no período');el('td',r.stayN?dsFmtDays(r.stayDays)+' (n '+r.stayN+')':'—',tr);}
 }
 if(Object.keys(st.cards).length)el('p','Chegaram = entraram na etapa ou passaram por ela (o ganho conta como todas). Um card perdido conta só as etapas em que esteve. Tempo na etapa é a mediana de quem já saiu dela.',s3,'muted');
 // 4) Fechamentos no período
 const s4=el('div',undefined,box,'section');el('h4','Ganhos e perdas no período',s4);const k=x.closes;
 const r4=el('div',undefined,s4,'dsGrid');dsNum(r4,'Ganhos',k.won,' (antes '+k.prevWon+')');dsNum(r4,'Perdidos',k.lost,' (antes '+k.prevLost+')');
 el('p','Taxa de ganho: '+dsPct(k.winRate)+' ('+k.winRate.num+'/'+k.winRate.den+') · Tempo até ganhar: '+dsFmtDays(k.daysToWin)+(k.daysToWinN?' (mediana de '+k.daysToWinN+')':'')+' · até perder: '+dsFmtDays(k.daysToLoss)+(k.daysToLossN?' (mediana de '+k.daysToLossN+')':'')+' · Até a primeira resposta: '+dsFmtDays(x.reply.days)+(x.reply.n?' (mediana de '+x.reply.n+')':''),s4,'muted');
 const ls=Object.entries(k.lostStage).sort((a,b)=>b[1].length-a[1].length);
 if(ls.length){const r5=el('div',undefined,s4,'dsGrid');el('span','Etapa antes da perda:',r5,'muted');for(const [n,l] of ls)dsNum(r5,n,l);}
 const lk=el('button','Ver motivos em Perdas ›',s4);lk.type='button';lk.onclick=()=>{showTab('perdas');lossRender().catch(()=>{});};
 el('p','Duplicidade fica fora. Tempos contam da criação do card no CRM. Sem receita: não há fonte confiável de valor recebido; o valor ganho está na Central de Insights do CRM.',s4,'muted');
 dsOut.replaceChildren(box);
}
el('style','.dsTable td:first-child,.dsTable th:first-child{white-space:nowrap}.dsGrid{display:flex;flex-wrap:wrap;gap:5px;align-items:center}.dsNum{padding:4px 7px;font-size:12px}.dsTable{margin:4px 0}.dsTable td,.dsTable th{padding:3px 4px}.dsTable td:not(:first-child),.dsTable th:not(:first-child){text-align:right}.dsTable td .dsNum{padding:1px 6px}.dsList{display:grid;gap:3px;max-height:220px;overflow:auto}.dsList a{color:#9fd0ff}',sh);
for(const b of [tabs.desemp,areas.desemp])b.addEventListener('click',()=>{dsRender().catch(e=>fault('desempenho','painel','mostrar','visual',e));});
// 0.10.0.0: Janela nova do Gerenciador, aba Cadência. Esta parte lê, direto do servidor do CRM, a lista de cards abertos do Caio e o
// histórico de cada um (só GET). A tentativa vem das notas "Retomada N/M" que o próprio Gerenciador grava no CRM, então a cadência
// aparece mesmo em outro computador. No navegador ficam só número do card, tentativa e datas; nomes e valores ficam na memória da aba.
// <pure:janela>
// Resume o histórico comercial de um card. dayOf devolve a data de uma nota de inclusão ("tentativa N feita em dd/mm"); text limpa HTML.
function jnReadTimeline(items,cfg,me,{text,dayOf}){
 const list=Array.isArray(items)?items.filter(Boolean):[],names=Object.entries(cfg);
 const num=v=>/^\d+$/.test(String(v??''))?String(v):'',slot=v=>String(v||'').replace('T',' ').slice(0,16);
 // Conferido no CRM real em 22/12/2026: o contato traz o próprio número em id (interaction_id só existe na atividade) e o
 // compromisso vencido vem com status overdue, não pending.
 const inter=list.filter(i=>i.kind==='interaction'&&num(i.id)).map(i=>({id:+i.id,at:slot(i.created_at),text:text(i.body||i.summary||'')})).sort((a,b)=>b.at.localeCompare(a.at)||b.id-a.id);
 const notes=[];let newer=false;
 for(const x of inter){
  const m=/Retomada (\d{1,2})\/(\d{1,2}) · ([^·\n]+?) ·/.exec(x.text),hit=m&&names.find(([,P])=>P.nome===m[3].trim());
  if(hit&&+m[2]===hit[1].passos.length&&+m[1]>=1&&+m[1]<=+m[2])notes.push({c:hit[0],n:+m[1],day:/feita em \d{2}\/\d{2}/.test(x.text)&&dayOf(x.text)||x.at.slice(0,10)});
  // Um contato mais novo que a última tentativa e que não é da cadência: o atendimento andou por outro caminho.
  else if(!notes.length&&!/^Cadência ·/.test(x.text.trim()))newer=true;
 }
 const last=notes[0]||null,days=[];
 if(last){let want=last.n;for(const x of notes){if(x.c!==last.c||x.n!==want)continue;days.unshift(x.day);if(--want<1)break;}}
 const newest=list.filter(i=>i.kind==='interaction'&&num(i.id)).reduce((m,i)=>{const t=String(i.created_at||'').replace('T',' ').slice(0,19);return t>m?t:m;},'');
 const pend=list.filter(i=>i.kind==='activity'&&num(i.activity_id)&&['pending','overdue'].includes(i.status)&&!i.completed_at).map(i=>({key:num(i.activity_id),due:slot(i.due_at),mine:num(i.owner_id)===String(me)})).sort((a,b)=>a.due.localeCompare(b.due));
 return {c:last?.c||'',n:last?.n||0,day:last?.day||'',days,newer:!!last&&newer,pend,base:inter.reduce((m,x)=>Math.max(m,x.id),0),last:newest,inter};
}
// O histórico depois de uma gravação que o CRM confirmou na resposta: o que foi lido antes mais o que acabou de entrar. Dá o mesmo resultado que reler o card.
// w = {inter,note,at} do registro novo, {newKey,due} do compromisso novo e {oldKey} do que saiu. exact = false: a cadência voltou para o meio e as datas
// das tentativas anteriores podem ser outras; quem guarda pede o histórico de novo na próxima leitura.
function jnAdvance(old,w,cfg,me,fns){
 const out={...old,exact:true};
 if(w.inter){
  const one=jnReadTimeline([{kind:'interaction',id:w.inter,created_at:w.at,body:w.note}],cfg,me,fns),first=(old.n||0)-old.days.length+1;
  if(one.c&&one.n>1&&(one.c!==old.c||one.n!==old.n+1))out.exact=false;
  if(one.c)Object.assign(out,{c:one.c,n:one.n,day:one.day,days:[...(one.c===old.c&&one.n<=old.n+1?old.days.filter((_,i)=>first+i<one.n):[]),one.day],newer:false});
  else if(old.c&&!/^Cadência ·/.test(fns.text(w.note).trim()))out.newer=true;
  out.base=Math.max(old.base||0,+w.inter);out.last=w.at;out.inter=[...one.inter,...(old.inter||[])];
 }
 out.pend=old.pend.filter(x=>x.key!==w.oldKey&&x.key!==w.newKey);
 if(w.newKey)out.pend.push({key:String(w.newKey),due:w.due,mine:true});
 out.pend.sort((a,b)=>a.due.localeCompare(b.due));return out;
}
// Marca da última mudança do card, como a lista do Kanban mostra. Muda com contato, compromisso, etapa e dono (conferido no CRM real em 24/12/2026,
// 157 de 157 cards iguais aos da leitura em bloco). Vazia = o CRM não informou: não dá para comparar.
function jnListSign(c){return c?.updated_at?[String(c.updated_at).slice(0,19),c.lock_version??'',String(c.next_due_at||'-').slice(0,16)].join('|'):'';}
// A mesma assinatura da leitura em bloco (blockSign), tirada do histórico.
function jnSignOf(r){return [r.last||'-',r.pend[0]?.key||'-',r.pend[0]?.due||'-'].join('|');}
// Decide, com o que o servidor mostra agora, em que ponto está uma gravação. Nunca supõe que gravou.
function jnJobState(job,snap){
 const target=job.date+' '+job.time,flat=s=>String(s||'').replace(/\s+/g,' ').trim(),pend=snap.pend;
 if(job.how==='adiar'){
  const a=pend.find(x=>x.key===job.key);
  if(a&&a.due===target)return 'feito';
  return a?'novo':'mudou';
 }
 const hit=job.base!=null&&snap.inter.find(x=>x.id>job.base&&flat(x.text).includes(flat(job.note).slice(0,80)));
 if(!hit)return 'novo';
 if(!job.date)return 'feito';
 if(!pend.some(x=>x.key!==job.key&&x.due===target))return 'semdata'; // o registro entrou, o próximo contato não
 return job.key&&pend.some(x=>x.key===job.key)?'concluir':'feito';
}
// Primeiro horário livre do dia, de 15 em 15 minutos, das 9h às 17h45. Mantém a hora preferida se ela estiver livre.
function jnFreeTime(day,used,prefer=''){
 if(/^\d{2}:\d{2}$/.test(prefer)&&!used.has(day+' '+prefer))return prefer;
 for(let m=540;m<1080;m+=15){const t=String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');if(!used.has(day+' '+t))return t;}
 return '';
}
// 0.10.7.0: a nota "Retomada N/M" só existe desde 16/12/2026. Card sem contato desde então não pode ter tentativa, e o CRM separa esses
// cards pelo filtro "sem contato há N dias". Passados 60 dias o corte acompanha a data: nenhuma cadência dura tanto.
function jnQuietDays(now){return Math.min(60,Math.max(1,Math.floor((now-Date.parse('2026-12-16T00:00:00-03:00'))/864e5)+1));}
// Card que não precisa do histórico: só o que a lista do Kanban mostra. lite = compromisso sem número; a gravação lê o card antes.
// Se o histórico já lido tem o mesmo compromisso, ele continua valendo. Devolve null quando não há o que trocar.
function jnLite(old,p,due,now,u=''){
 if(old&&(old.pend[0]?.due||'')===due)return null;
 return {p,pend:due?[{key:'',due,mine:true}]:[],others:0,days:[],c:'',n:0,newer:false,base:0,sig:'',u,lite:true,at:now};
}
// </pure:janela>
const JN_CARDS_KEY='sphubs-janela-cards-v1',JN_MAX_PAGES=40;
const JN_GROUP=3; // históricos por vez; medido em 23/12/2026: 3 juntos 0,32 s por card, 6 juntos 0,31 s
const JN_MANY=12; // a partir de quantos cards a separar compensa pedir a lista de parados ou a leitura em bloco, em vez de abrir os históricos
const jnRead={running:false,stop:false,text:'',done:0,total:0,error:'',at:0,complete:false};
const jnInfo=new Map(); // número do card → {p,nome,sub,stage,valor,u}. Só memória da aba.
// O que já foi lido de cada card, guardado no navegador e comum às abas. Cada aba grava só os cards em que mexeu; o resto vem do que estiver salvo.
// Até a 0.11.1.1 cada aba tinha a sua cópia e a última a salvar apagava o que a outra tinha lido.
let jnCache=null,jnCacheRaw=null;const jnDirty=new Set();
function jnMerge(){
 const raw=localStorage.getItem(JN_CARDS_KEY);if(jnCache&&raw===jnCacheRaw)return;
 const v=read(localStorage,JN_CARDS_KEY),disk={},old=Date.now()-7*864e5,mem=jnCache||(jnCache={});jnCacheRaw=raw;
 for(const [k,x] of Object.entries(v.cards||{}))if(id(k)&&x&&DEFAULTS[x.p]&&Array.isArray(x.pend)&&x.at>old)disk[k]=x;
 for(const k of Object.keys(mem))if(!disk[k]&&!jnDirty.has(k))delete mem[k];
 for(const [k,x] of Object.entries(disk))if(!jnDirty.has(k))mem[k]=x;
}
function jnCards(){if(!jnCache)jnMerge();return jnCache;}
function jnPutCard(k,x){jnCards()[k]=x;jnDirty.add(k);}
function jnCutCard(k){delete jnCards()[k];jnDirty.add(k);}
function jnSaveCards(){
 if(!jnDirty.size)return;
 try{jnMerge();const raw=JSON.stringify({cards:jnCards()});localStorage.setItem(JN_CARDS_KEY,raw);jnCacheRaw=raw;jnDirty.clear();}catch(e){fault('janela','leitura','salvar','operacional',e);}
}
function jnListRows(html){
 const d=new DOMParser().parseFromString(html,'text/html'),heads=[...d.querySelectorAll('table thead th')].map(t=>fold(t.textContent));
 const at=re=>heads.findIndex(h=>re.test(h)),cT=at(/^titulo/),cF=at(/^funil/),cE=at(/^etapa/),cR=at(/^responsavel/),cV=at(/^valor/);
 if(cT<0||cF<0||cR<0)throw Error('A lista de oportunidades do CRM mudou de formato.');
 const trs=[...d.querySelectorAll('table tbody tr')],out=[];
 for(const tr of trs){
  const k=lossRowId(tr);if(!k)continue;const cell=i=>i>=0?norm(tr.cells[i]?.textContent):'',f=fold(cell(cF));
  const t=tr.cells[cT],nome=norm(t?.querySelector('.crm360-opp-list-title,a')?.textContent)||cell(cT),sub=norm(t?.querySelector('.crm360-opp-list-sub')?.textContent);
  out.push({id:k,p:/rnv|renova/.test(f)?'2':/comercial/.test(f)?'1':'',nome,sub,stage:cell(cE),owner:cell(cR),valor:cell(cV)});
 }
 return {list:out,rows:trs.length};
}
// Carteira pela leitura do Kanban: menos pedidos que a lista de oportunidades e já com o compromisso e a última mudança de cada card.
const jnGate=async()=>{await jnWaitWriter();if(jnRead.stop)throw jnStop('',{halt:true});};
const jnOwnCard=c=>id(c?.id)&&String(c.owner_id)===ME_ID&&c.status==='open';
const jnOwnOnly=a=>{if(String(a?.owner_id)!==ME_ID)throw Error('O CRM não filtrou os seus cards.');};
async function jnBoard(){
 const seen=new Map();
 for(const p of Object.keys(DEFAULTS))for(const s of await boardStages(p,{pipeline_id:p,owner_id:ME_ID},jnOwnOnly,jnGate))for(const c of s.cards)if(jnOwnCard(c))
  seen.set(String(c.id),{id:String(c.id),p,nome:norm(c.title),sub:norm(c.lead_display_name||c.company_display_name),stage:s.name,owner:ME_NAME,valor:norm(c.amount_display),due:blockSlot(c.next_due_at),ownerId:ME_ID,stageId:id(s.id),tags:ifTagIds(c.tags),u:jnListSign(c)});
 return seen;
}
// Cards sem contato desde antes de existir a nota "Retomada": não têm tentativa e dispensam o histórico. Só vale a pena com muitos cards novos.
async function jnQuiet(funis){
 const quiet=new Set(),days=String(jnQuietDays(Date.now()));
 for(const p of funis)for(const s of await boardStages(p,{pipeline_id:p,owner_id:ME_ID,no_interaction_days:days},a=>{jnOwnOnly(a);if(String(a.no_interaction_days)!==days)throw Error('O CRM não separou os cards sem contato.');},jnGate))for(const c of s.cards)if(jnOwnCard(c))quiet.add(String(c.id));
 return quiet;
}
async function jnOldList(){
 const seen=new Map();
 for(let page=1;page<=JN_MAX_PAGES;page++){
  await jnGate();
  const {list,rows}=jnListRows(await dsListPage('open',page));
  for(const x of list)if(DEFAULTS[x.p]&&dsMine(x.owner))seen.set(x.id,x);
  if(rows<100||!list.length)return seen;
 }
 throw Error('Lista de cards maior que o previsto.');
}
const jnTimelineUrl=k=>'/admin/crm_kanban360/opportunity_center/timeline/'+k+'?page=1&limit=50&type=commercial_activity&sort=newest';
async function jnTimeline(k,scope='batch'){
 return jnTimelineOf(k,await readFinancialJSON(jnTimelineUrl(k),scope==='proof'?{cache:'no-store',timeoutMs:20000}:{},scope));
}
// Um grupo de históricos na mesma vez da fila de leituras. Só libera a fila quando todos terminam; cada um acerta ou falha sozinho.
function jnTimelines(ks){
 return traffic.read(()=>Promise.allSettled(ks.map(async k=>jnTimelineOf(k,await performRead(jnTimelineUrl(k),{},'batch')))),'batch');
}
function jnTimelineOf(k,j){
 const t=j?.data||j;
 if(!Array.isArray(t?.items)||t.items.some(i=>i?.opportunity_id!=null&&id(i.opportunity_id)!==k))throw Error('Histórico do card #'+k+' sem confirmação.');
 const r=jnReadTimeline(t.items,cadCfg(),ME_ID,{text:payText,dayOf:cadHistDay});
 r.others=Math.max(0,(Number(t.counts?.activity_pending)||0)-r.pend.length)+r.pend.filter(x=>!x.mine).length;
 return r;
}
// O card aberto e a conferência antes de gravar já trazem o histórico (os 15 registros mais novos). null = tem mais do que isso: é preciso pedir a lista.
function jnFromBoot(k,b){
 const t=b?.timeline;if(!Array.isArray(t?.items)||t.total==null||!(Number(t.total)<=t.items.length))return null;
 try{return jnTimelineOf(k,t);}catch{return null;}
}
// Leva o que o servidor mostra para a cadência deste navegador, pelas mesmas regras do card (cadAdoptHistory).
function jnAdopt(p,k,r){
 if(jnBusyCard(k))return;
 const mine=r.pend.filter(x=>x.mine),due=mine.length===1?mine[0].due.slice(0,10):'',before=cadGet(p,k);
 if(r.c&&!r.newer&&cadAdoptHistory(p,k,{c:r.c,n:r.n,day:r.day},due)&&!before){const s=cadGet(p,k);if(s&&r.days.length>1)cadPut(p,k,{...s,hist:r.days.slice(-12)});}
 // O compromisso do CRM é a data que vale: se ele mudou por fora (lote, card, outro computador), a cadência acompanha.
 const s=cadGet(p,k);
 if(s?.st==='ativa'&&validDay(due)&&due!==s.next&&!(s.hist.at(-1)>due))cadPut(p,k,{...s,next:due});
}
// sig = assinatura do card (leitura em bloco ou histórico); u = última mudança que a lista mostrava ANTES deste histórico. Sem u, a próxima leitura relê o card.
function jnStore(p,k,r,{sig='',u=''}={}){
 jnPutCard(k,{p,pend:r.pend.map(x=>({key:x.key,due:x.due,mine:x.mine})),others:r.others,days:r.days.slice(-12),c:r.c,n:r.n,day:r.day,newer:r.newer,base:r.base,last:r.last||'',sig:sig||jnSignOf(r),u,at:Date.now()});
 try{jnAdopt(p,k,r);}catch(e){fault('janela','leitura','cadencia','operacional',e);}
}
// 0.12.0.0: a lista do Kanban traz a hora da última mudança de cada card. Só quem mudou desde a última vez tem o histórico aberto de novo; antes, cada
// atualização repetia a lista inteira e uma leitura em bloco de todos (~13 s sem nada mudado, medido em 23/12/2026).
async function jnReadAll(force=false){
 if(jnRead.running)return;
 Object.assign(jnRead,{running:true,stop:false,error:'',done:0,total:0,text:'Lendo a lista de cards…'});jnDraw();
 try{
  if(force||!jnRead.complete||Date.now()-jnRead.at>6e5){
   let seen;const since=Date.now();
   try{seen=await jnBoard();jnRead.miss=0;}
   // A lista antiga, bem mais pesada, só entra quando o Kanban mudou de formato ou falhou três vezes seguidas. Com o CRM em dificuldade, ela só atrapalha.
   catch(e){if(e.halt||traffic.paused('batch')||e.transient&&(jnRead.miss=(jnRead.miss||0)+1)<3)throw e;fault('janela','leitura','kanban','operacional',e,{recoverable:true});seen=await jnOldList();}
   jnInfo.clear();for(const [k,x] of seen)jnInfo.set(k,x);
   ifRetouch(since);jnRead.complete=true;jnRead.at=Date.now();
   for(const k of Object.keys(jnCards()))if(!jnInfo.has(k))jnCutCard(k);
   jnTellList();jnDraw();
  }
  const cards=jnCards(),all=cadAll(),now=Date.now(),busy=new Set(jnQueue().map(j=>j.id)),cad=k=>all[jnInfo.get(k).p]?.[k],active=k=>cad(k)?.st==='ativa';
  // Sem a hora da mudança (lista antiga), vale a regra por tempo de antes.
  const same=k=>{const c=cards[k],u=jnInfo.get(k).u;return !!c&&!(c.lite&&active(k))&&(u?c.u===u:now-c.at<(active(k)?18e5:432e5));};
  let todo=[...jnInfo.keys()].filter(k=>!same(k)&&!busy.has(k));
  const keep=(k,patch)=>jnPutCard(k,{...cards[k],...patch});
  const drop=done=>{todo=todo.filter(k=>!done.has(k));};
  // Muitos cards que esta janela nunca leu, ou conhece só pela lista: os parados desde antes das notas de retomada entram sem abrir o histórico.
  const bare=todo.filter(k=>(!cards[k]||cards[k].lite)&&!active(k));
  if(bare.length>JN_MANY)try{
   jnRead.text='Separando os cards parados…';jnDrawFoot();
   const quiet=await jnQuiet(new Set(bare.map(k=>jnInfo.get(k).p))),done=new Set();
   for(const k of todo)if(quiet.has(k)&&!active(k)){const x=jnInfo.get(k),c=jnLite(cards[k],x.p,x.due,now,x.u);if(c)jnPutCard(k,c);else keep(k,{u:x.u});done.add(k);}
   drop(done);jnDraw();
  }catch(e){if(e.halt||traffic.paused('batch'))throw e;fault('janela','leitura','sem_contato','operacional',e,{recoverable:true});}
  // O robô do CRM mexe em todos os cards de Renovação de madrugada. A leitura em bloco separa quem mudou de verdade.
  const known=todo.filter(k=>cards[k]?.sig);
  if(known.length>JN_MANY)try{
   const done=new Set();
   for(let n=0;n<known.length;n+=BLOCK_MAX){
    await jnGate();jnRead.text='Vendo o que mudou: '+n+' de '+known.length;jnDrawFoot();
    for(const [k,c] of await crmBlock('1',known.slice(n,n+BLOCK_MAX))){const s=blockSign(c);if(s&&cards[k]?.sig===s){keep(k,{u:jnInfo.get(k).u,at:now});done.add(k);}}
   }
   drop(done);
  }catch(e){if(e.halt||traffic.paused('batch'))throw e;fault('janela','leitura','bloco','operacional',e,{recoverable:true});}
  jnSaveCards();
  // Primeiro quem já está na cadência, do mais urgente para o menos.
  const first=new Map(todo.map(k=>[k,active(k)?cad(k).next:'9']));todo.sort((a,b)=>first.get(a).localeCompare(first.get(b))||+b-+a);
  jnRead.total=todo.length;let failed=0,drawn=Date.now();
  for(let n=0;n<todo.length;n+=JN_GROUP){
   await jnGate();
   jnRead.text='Lendo a cadência no CRM: '+jnRead.done+' de '+todo.length;jnDrawFoot();
   const ks=todo.slice(n,n+JN_GROUP).filter(k=>jnInfo.has(k)),got=await jnTimelines(ks);
   got.forEach((g,i)=>{const k=ks[i],x=jnInfo.get(k);if(g.status!=='fulfilled')failed++;else if(x)jnStore(x.p,k,g.value,{u:x.u});});
   const bad=got.find(g=>g.status==='rejected');if(bad&&(traffic.paused('batch')||failed>=5))throw bad.reason;
   jnRead.done+=ks.length;jnSaveCards();
   if(Date.now()-drawn>2000){drawn=Date.now();jnDraw();}
  }
  if(failed)jnRead.error=failed+(failed===1?' card não foi lido.':' cards não foram lidos.');
 }catch(e){if(e.halt)return;jnRead.error=e.message;fault('janela','leitura','ler','operacional',e,{recoverable:true});}
 finally{jnRead.running=false;jnRead.text='';jnSaveCards();jnDraw();}
}
// 0.10.0.0: Gravação por trás. Cada pedido entra numa fila e é gravado sem ocupar a tela. Antes de gravar, confere o card no servidor; só dá como gravado
// com a confirmação do CRM. Se a resposta se perder, relê o histórico: o que já entrou não é repetido e o que ficou em dúvida para e espera uma decisão.
// 0.12.0.0: o atendimento vai direto ao CRM, com os mesmos campos do botão Registrar, e a resposta do CRM é a prova. São três pedidos (ler o card, registrar,
// concluir o compromisso anterior) no lugar de dez. O quadro escondido, com a página inteira do CRM, ficou só de reserva para o caso de recusa.
// Cada pedido tem o próprio registro no navegador: na lista única, duas abas gravando ao mesmo tempo podiam apagar o pedido uma da outra (medido: 10 de 200).
const JN_QUEUE_KEY='sphubs-janela-fila-v1',JN_JOB_KEY='sphubs-janela-pedido-',JN_DIRECT_KEY='sphubs-janela-direta-v1';
const JN_WAITS=[2000,5000,10000,20000,40000]; // repetições depois de queda de rede ou CRM fora do ar, sempre conferindo antes
const JN_PRE_MIN=6,JN_PRE_MS=120000; // lote: a partir de quantos pedidos vale a leitura em bloco, e por quanto tempo ela serve
const jnRun={running:false,mine:false,job:'',pause:'',step:'',leaving:false};
const jnJobOk=j=>!!j&&typeof j.jid==='string'&&!!id(j.id)&&!!DEFAULTS[j.p]&&['registrar','adiar','perder','dados'].includes(j.how)&&['fila','gravando','erro'].includes(j.st)&&typeof j.note==='string'&&(!j.date||validDay(j.date)&&/^\d{2}:\d{2}$/.test(j.time));
const jnOldQueue=()=>{const v=localStorage.getItem(JN_QUEUE_KEY)===null?{}:read(localStorage,JN_QUEUE_KEY);return Array.isArray(v.jobs)?v.jobs.filter(jnJobOk):[];};
function jnQueue(){
 const out=[];
 for(const key of localStorage.keys())if(key.startsWith(JN_JOB_KEY)){const j=read(localStorage,key);if(jnJobOk(j)&&key===JN_JOB_KEY+j.jid)out.push(j);}
 const has=new Set(out.map(j=>j.jid));for(const j of jnOldQueue())if(!has.has(j.jid))out.push(j);
 const at=j=>j.at||parseInt(j.jid,36)||0;
 return out.sort((a,b)=>at(a)-at(b)||(a.n||0)-(b.n||0));
}
const jnJobPut=job=>persistChecked(localStorage,JN_JOB_KEY+job.jid,job);
function jnQueueAdd(jobs){const at=Date.now();jobs.forEach((j,n)=>jnJobPut(Object.assign(j,{at,n})));}
function jnJobSet(job,patch){
 if(localStorage.getItem(JN_JOB_KEY+job.jid)===null&&!jnOldQueue().some(x=>x.jid===job.jid))throw Error('Pedido saiu da fila em outra aba.');
 Object.assign(job,patch);jnJobPut(job);jnDraw();
}
function jnJobDrop(jid){
 localStorage.removeItem(JN_JOB_KEY+jid);
 const old=jnOldQueue();if(old.some(x=>x.jid===jid))persistChecked(localStorage,JN_QUEUE_KEY,{jobs:old.filter(x=>x.jid!==jid)});
}
// Lista das versões até a 0.11.1.1: passa para um registro por pedido. Só com a trava da fila na mão, quando nenhuma aba antiga está gravando.
function jnQueueMove(){if(localStorage.getItem(JN_QUEUE_KEY)===null)return;for(const j of jnOldQueue())if(localStorage.getItem(JN_JOB_KEY+j.jid)===null)jnJobPut(j);localStorage.removeItem(JN_QUEUE_KEY);}
function jnBusyCard(k){return jnQueue().some(j=>j.id===k)||jnPending?.items.some(x=>x.id===k)||false;}
async function jnWaitWriter(){while(jnRun.job&&!jnRead.stop)await wait(300);}
const jnStop=(text,extra={})=>Object.assign(Error(text),extra);
// ---------- Conferência ----------
// Card como está no servidor. Dados e histórico vêm no mesmo pedido; card com mais registros do que cabem ali (15) pede também a lista maior.
async function jnSnap(job){
 const b=await crmCard(job.id),o=b.opportunity;
 if(id(o.owner_id)!==ME_ID)throw jnStop('O card não está mais no seu nome.');
 if(id(o.pipeline_id)!==job.p)throw jnStop('O card mudou de funil.');
 if(o.won_at||o.lost_at||!['open','aberto'].includes(fold(o.status)))throw jnStop('O card já foi encerrado no CRM.');
 return jnFromBoot(job.id,b)||jnTimeline(job.id,'proof');
}
// Lote: uma leitura em bloco diz de uma vez quais cards continuam como a janela mostra. Esses não são relidos um a um antes de gravar.
const jnPre=new Map(); // card → {c,at}
async function jnPreload(){
 const jobs=jnQueue().filter(j=>j.st==='fila'&&!j.sent&&(j.how==='registrar'||j.how==='adiar'||j.how==='perder'&&j.owner===ME_ID)),now=Date.now();
 if(jobs.length<JN_PRE_MIN||now-(jnPre.get(jobs[0].id)?.at||0)<JN_PRE_MS)return;
 jnRun.step='conferindo o lote';jnDrawFoot();jnPre.clear();const ids=jobs.slice(0,BLOCK_MAX).map(j=>j.id);
 let got=new Map();try{got=await crmBlock('1',ids,'proof');}catch(e){if(traffic.snapshot().reload)throw e;fault('janela','gravar','bloco','operacional',e,{recoverable:true});}
 for(const k of ids)jnPre.set(k,{c:got.get(k)||null,at:Date.now()});
}
function jnPreCard(job){
 const x=jnPre.get(job.id);if(!x)return null;
 // Serve uma vez só. O registro fica, vazio, para o bloco não ser repetido por causa dele.
 jnPre.set(job.id,{c:null,at:x.at});const c=x.c;
 return !job.sent&&c&&Date.now()-x.at<JN_PRE_MS&&String(c.id)===job.id&&String(c.pipeline_id)===job.p&&String(c.owner_id)===ME_ID&&c.status==='open'&&!c.won_at&&!c.lost_at?c:null;
}
function jnBefore(job){
 const c=jnPreCard(job),old=c&&jnCards()[job.id];
 return old&&!old.lite&&old.sig&&old.sig===blockSign(c)?{...old,inter:[]}:jnSnap(job);
}
async function jnSettle(job,want){
 jnPre.clear(); // resposta perdida: os próximos do lote também conferem o CRM antes de enviar
 let snap;for(const ms of [0,700,1500,2000,3000,4000]){if(ms)await wait(ms);snap=await jnSnap(job);if(want.includes(jnJobState(job,snap)))return snap;}
 throw jnStop('A gravação foi enviada, mas o CRM ainda não a mostra.',{lost:true});
}
// Enviado e ainda sem aparecer no CRM. Até 90 s depois do envio, volta para a fila e os outros passam na frente. Passado isso, o pedido não chegou: vai mais uma
// vez, com a mesma chave. Se acontecer de novo, espera a pessoa.
function jnDoubt(job){
 const left=job.sent+90000-Date.now();if(left>0)throw jnStop('O CRM ainda não mostra a gravação.',{lost:true,left});
 if(job.again)throw jnStop('O CRM não mostra esta gravação. Confira o card e tente de novo.');
 jnJobSet(job,{sent:0,again:1,tries:0});
}
// ---------- Envio direto ----------
const jnWhy=j=>{const t=norm(String(j?.message||j?.error||'')).slice(0,140).replace(/\.$/,'');return t?': '+t:'';};
const jnDirectOn=()=>read(localStorage,JN_DIRECT_KEY).off!==VERSION;
// Recusa que vale para a conta toda (sessão, permissão, excesso de pedidos): para a fila. Nada foi gravado.
function jnRefused(job,status){
 jnJobSet(job,{sent:0});
 if(status===429)throw jnStop('O CRM pediu para esperar.',{held:true});
 // Primeira recusa por permissão pode ser a sessão. Depois de recarregar, é o card: ele fica de lado e o resto da fila segue.
 if(status===403){if(job.denied)throw jnStop('O CRM não deixa a sua conta gravar neste card.');jnJobSet(job,{denied:1});}
 throw jnStop([401,419].includes(status)?'A sessão do CRM expirou.':'O CRM recusou a gravação'+(status?' (HTTP '+status+')':'')+'.',{pause:true,reload:true});
}
const jnKey=k=>'occ_'+k+'_'+Date.now()+'_'+Math.random().toString(36).slice(2,10);
// Os campos são os do formulário do CRM (conferidos no código da página em 24/12/2026), inclusive o anexo vazio. A chave do pedido não muda se ele for repetido.
function jnForm(job){
 const f=new FormData();
 for(const [k,v] of Object.entries({channel:job.ch,body:job.note,idempotency_key:job.idem,schedule_enabled:job.date?'1':'0',next_owner_id:ME_ID,next_date:job.date||'',next_time:job.date?job.time:''}))f.append(k,v);
 f.append('attachment',new File([],'',{type:'application/octet-stream'}),'');return f;
}
const jnDue=job=>job.date?job.date+' '+job.time:'';
const jnNow=()=>dateKey(new Date())+' '+new Date().toTimeString().slice(0,8);
const jnCardOf=j=>j?.card||j?.data?.card||null;
// Depois da resposta do CRM: o histórico lido antes mais o que acabou de entrar, sem reler.
function jnNext(job,snap,w){return {...jnAdvance(snap,{note:job.note,at:jnNow(),due:jnDue(job),...w},cadCfg(),ME_ID,{text:payText,dayOf:cadHistDay}),card:w.card};}
async function jnRegister(job,snap,step){
 const w={kind:'save_interaction',opp:job.id,planned:jnDue(job),me:ME_ID,oldKey:job.key,known:snap.pend.map(x=>x.key)};
 if(!job.idem)jnJobSet(job,{idem:jnKey(job.id)});
 let res=null,refused='';
 if(jnDirectOn()){
  step('gravando');res=await crmPost(CRM_CENTER+'save_interaction/'+job.id,jnForm(job),()=>jnJobSet(job,{sent:Date.now()}));
  if([401,403,419,429].includes(res.status))jnRefused(job,res.status);
  // Recusa clara (campos ou regra do CRM): nada entrou. Tenta uma vez pelo formulário do próprio CRM antes de incomodar.
  if(writeReply(w,res.status,res.json).verdict==='refused'){refused='HTTP '+res.status+jnWhy(res.json);jnJobSet(job,{sent:0});}
 }
 if(!res||refused)res=await jnByFrame(job,job.key?[job.key]:[],fr=>jnFrameSave(fr,job),step);
 const out=writeReply(w,res.status,res.json);
 if(out.verdict==='refused'){jnJobSet(job,{sent:0});throw jnStop('O CRM não aceitou a gravação'+jnWhy(res.json)+'.');}
 // Passou pelo formulário e não direto: o CRM mudou o que espera. Nesta versão, grava só pelo formulário.
 if(refused){persistChecked(localStorage,JN_DIRECT_KEY,{off:VERSION});fault('janela','gravar','envio_direto','operacional',Error(refused),{recoverable:true});}
 rbBoardCard(job.id,res.json);
 if(out.verdict==='confirmed')return jnNext(job,snap,{inter:replyId(res.json.interaction_id),newKey:out.key,card:jnCardOf(res.json)});
 // Resposta que chegou é o fim da gravação: se o próximo contato não entrou, não adianta esperar por ele.
 step('conferindo');return jnSettle(job,res.json?.success===true?['concluir','feito','semdata']:['concluir','feito']);
}
async function jnComplete(job,snap,step){
 step('concluindo o anterior');
 const next=snap.pend.find(x=>x.key!==job.key&&x.due===jnDue(job)),w={kind:'complete_activity',opp:job.id,planned:jnDue(job),me:ME_ID,oldKey:job.key,newKey:next?.key||'',known:[]};
 let res=await crmPost(CRM_CENTER+'complete_activity/'+job.id,{activity_id:job.key,result:''});
 if([401,403,419,429].includes(res.status))jnRefused(job,res.status);
 if(writeReply(w,res.status,res.json).verdict==='refused')res=await jnByFrame(job,[job.key],fr=>jnFrameComplete(fr,job),step);
 const out=writeReply(w,res.status,res.json);
 if(out.verdict==='refused')throw jnStop('O atendimento entrou, mas o CRM não aceitou concluir o compromisso anterior'+jnWhy(res.json)+'.');
 rbBoardCard(job.id,res.json);
 if(out.verdict==='confirmed')return jnNext(job,snap,{oldKey:job.key,card:jnCardOf(res.json)});
 step('conferindo');return jnSettle(job,['feito']);
}
// Adiar usa o mesmo envio direto do lote. O pedido é marcado como enviado antes de sair.
async function jnPostpone(job,snap,step){
 step('gravando');const res=await rbPost(job.id,{key:job.key,date:job.date,time:job.time,note:job.note},null,()=>jnJobSet(job,{sent:Date.now()}));
 if(res.reply==='reload'||res.status===429)jnRefused(job,res.status);
 if(res.reply==='refused'){jnJobSet(job,{sent:0});throw jnStop('O CRM não aceitou a nova data'+jnWhy(res.json)+'.');}
 if(res.reply==='ok'){
  const card=jnCardOf(res.json);rbBoardCard(job.id,res.json);
  if(blockSaved(card,{opp:job.id,key:job.key,desired:jnDue(job),me:ME_ID}))return jnNext(job,snap,{oldKey:job.key,newKey:job.key,card});
 }
 step('conferindo');return jnSettle(job,['feito']);
}
// ---------- Reserva: o formulário do próprio CRM, num quadro escondido ----------
// 0.11.1.0: no quadro escondido só interessa o card. Os outros pedidos da página (quadro, avisos, textos rápidos, WhatsApp) ficavam na frente
// da gravação, porque o CRM atende um por vez. Medido em 24/12/2026, só leitura: card pronto em 3,4 s com eles e 1,7 s sem.
const JN_SKIP=/zpro_attendance\/bootstrap|\/crm_kanban360\/(?:opportunity_center\/templates|kanban\/(?:data|cards-status|new_opportunities)|task_alerts\/|referrals\/)|\/agenda360\/alertas\//;
// Abre o card no quadro escondido. O painel de WhatsApp do CRM é impedido de carregar ali: ele segura a sessão por ~20 s e atrasa a gravação.
async function jnFrame(job){
 const f=document.createElement('iframe');f.setAttribute('aria-hidden','true');f.tabIndex=-1;f.dataset.sphubsJanela='1';
 f.style.cssText='position:fixed;left:-3000px;top:0;width:1400px;height:900px;border:0';
 f.src='/admin/crm_kanban360/kanban?pipeline_id='+job.p+'&opportunity_id='+job.id;document.body.append(f);
 const hook=setInterval(()=>{try{
  const w=f.contentWindow;if(!w||!w.location.pathname.includes('kanban')||w.__sphubsJanela)return;w.__sphubsJanela=1;
  const X=w.XMLHttpRequest.prototype,open=X.open,send=X.send;
  X.open=function(m,u){this.__sphubsUrl=String(u);return open.apply(this,arguments);};
  X.send=function(){if(JN_SKIP.test(this.__sphubsUrl)){this.abort();return;}return send.apply(this,arguments);};
  w.HTMLMediaElement.prototype.play=()=>Promise.resolve();
 }catch{}},5);
 const close=()=>{clearInterval(hook);f.remove();};
 return {f,close,get w(){return f.contentWindow;},get d(){return f.contentDocument;}};
}
async function jnUntil(fn,label,ms){const end=Date.now()+ms;while(Date.now()<end){let v=null;try{v=fn();}catch(e){if(e.final)throw e;}if(v)return v;await wait(100);}throw jnStop('O CRM demorou: '+label+'.');}
async function jnByFrame(job,keys,fn,step){
 step('abrindo o card');const fr=await jnFrame(job);
 try{await jnReady(fr,job,keys);step('gravando');return await fn(fr);}finally{fr.close();}
}
// Clica e espera a resposta da rota pedida, deste card. Marca o envio antes do clique: daqui em diante nada é repetido sem conferir.
async function jnSend(fr,job,route,click){
 const w=fr.w,jq=w.jQuery;if(typeof jq!=='function')throw jnStop('O CRM não carregou por completo.');
 let res=null,left=false;const re=new RegExp('/opportunity_center/'+route+'/'+job.id+'(?:[/?]|$)'),mine=o=>re.test(String(o?.url||'')),doc=jq(fr.d);
 doc.on('ajaxSend.sphubsJanela',(_e,_x,o)=>{if(mine(o))left=true;}).on('ajaxComplete.sphubsJanela',(_e,x,o)=>{if(mine(o))res=x;});
 try{
  jnJobSet(job,{sent:Date.now()});click();
  const began=Date.now();while(!res&&Date.now()-began<90000){
   // O CRM confere os campos antes de enviar. Se nada saiu em 5 s, nada foi gravado: não há o que esperar.
   if(!left&&Date.now()-began>5000){jnJobSet(job,{sent:0});throw jnStop('O CRM não enviou a gravação. Abra o card e confira.');}
   await wait(100);
  }
  if(!res)throw jnStop('O CRM não respondeu ao salvar.',{lost:true});
  let json=res.responseJSON;if(!json)try{json=JSON.parse(res.responseText);}catch{}
  if([401,403,419,429].includes(res.status)){traffic.failure(res.status,'','native',route,'POST');jnRefused(job,res.status);}
  return {status:res.status,json};
 }finally{try{doc.off('.sphubsJanela');}catch{}}
}
function jnSet(w,e,v){e.value=v;w.jQuery(e).trigger('input').trigger('change');if(e.value!==v)throw jnStop('O CRM não aceitou o preenchimento.');}
async function jnReady(fr,job,keys){
 const q=s=>fr.d.querySelector(s);
 await jnUntil(()=>{const s=fr.w.crm360CenterState;return String(s?.oppId)===job.id&&s.bootstrap&&q('.crm360-occ-save-btn')&&q('#crm360-occ-body')&&keys.every(k=>q('.crm360-occ-complete-activity[data-activity-id="'+k+'"]'));},'abrir o card',45000);
 await wait(400);
}
async function jnFrameSave(fr,job){
 const {d,w}=fr,q=s=>d.querySelector(s),on=()=>q('#crm360-occ-schedule-enabled')?.value==='1';
 if(norm(q('#crm360-occ-body').value))throw jnStop('Há um rascunho neste card no CRM.');
 const tab=q('#crm360-channel-tab-'+job.ch+'-'+job.id);if(!tab)throw jnStop('Canal não encontrado no CRM.');
 if(!tab.classList.contains('is-active')){tab.click();await jnUntil(()=>tab.classList.contains('is-active'),'trocar o canal',5000);await wait(300);}
 // Trocar o canal desliga o "Programar próximo passo" (conferido no CRM real): ligar depois da troca, senão a nota sai sem compromisso.
 if(job.date){
  if(!on()){q('#crm360-occ-next-step-toggle')?.click();await jnUntil(on,'ligar o próximo passo',5000);await wait(200);}
  if(q('#crm360-occ-next-owner')?.value!==ME_ID)throw jnStop('O responsável do próximo contato não é você.');
  jnSet(w,q('#crm360-occ-next-date'),job.date);jnSet(w,q('#crm360-occ-next-time'),job.time);
 }else if(on())throw jnStop('O CRM ligou um próximo passo não pedido.');
 jnSet(w,q('#crm360-occ-body'),job.note);await wait(200);
 const save=q('.crm360-occ-save-btn');
 if(!save||save.disabled||!QUICK_CHANNELS[job.ch].save.includes(fold(save.textContent))||q('#crm360-occ-body').value!==job.note||on()!==!!job.date||job.date&&(q('#crm360-occ-next-date').value!==job.date||q('#crm360-occ-next-time').value!==job.time))throw jnStop('O CRM mudou os campos antes de salvar.');
 return jnSend(fr,job,'save_interaction',()=>save.click());
}
async function jnFrameComplete(fr,job){
 const box=()=>{const e=fr.d.querySelector('.crm360-occ-complete-activity[data-activity-id="'+job.key+'"]');return e&&!e.checked&&!e.disabled?e:null;};
 const e=await jnUntil(box,'achar o compromisso anterior',15000);await wait(500);
 return jnSend(fr,job,'complete_activity',()=>(box()||e).click());
}
// ---------- Fila ----------
async function jnExec(job){
 const step=t=>{jnRun.step=t;jnDrawFoot();};
 if(job.how==='perder')return ifLose(job,step);
 if(job.how==='dados')return ifChange(job,step);
 step('conferindo');let snap=await jnBefore(job);
 const pending=()=>{const mine=snap.pend.filter(x=>x.mine);if(snap.others)throw jnStop('Há um compromisso de outra pessoa neste card. Resolva no CRM.');if(mine.length>1)throw jnStop('O card tem '+mine.length+' compromissos abertos. Resolva no CRM.');return mine[0];};
 // Card que a janela conhecia só pela lista do Kanban: o número do compromisso vem desta leitura, e só se a data for a mesma da tela.
 if(job.lite){
  const own=pending();if((own?.due||'')!==job.due)throw jnStop('O compromisso do card mudou no CRM. Descarte e refaça.');
  jnJobSet(job,{lite:false,key:own?.key||''});
 }
 let state=jnJobState(job,snap);
 if(job.sent&&state==='novo')jnDoubt(job);
 if(state==='mudou')throw jnStop('O compromisso do card mudou no CRM. Descarte e refaça.');
 if(state==='novo'){
  if((pending()?.key||'')!==(job.key||''))throw jnStop('O compromisso do card mudou no CRM. Descarte e refaça.');
  if(job.date&&!future(job.date,job.time))throw jnStop('A data escolhida já passou. Escolha outra.');
  if(job.base==null)jnJobSet(job,{base:snap.base});
  if(job.how==='adiar')return jnPostpone(job,snap,step);
  snap=await jnRegister(job,snap,step);state=jnJobState(job,snap);
 }
 // O atendimento entrou sem o próximo passo. Com compromisso aberto, ele é levado para a data pedida; a nota não é gravada de novo.
 if(state==='semdata'){
  if(!snap.pend.some(x=>x.key===job.key))throw jnStop('O atendimento entrou no CRM, mas sem o próximo contato. Abra o card e marque a data.');
  jnJobSet(job,{how:'adiar',note:'',sent:0});return jnPostpone(job,snap,step);
 }
 return state==='concluir'?jnComplete(job,snap,step):snap;
}
// Depois de confirmado no CRM: cadência deste navegador, resultado do dia e ocupação da agenda.
function jnFinish(job,snap){
 ifCardStale(job.id);
 if(job.how==='perder'||job.how==='dados')return ifFinish(job,snap);
 const old=cadGet(job.p,job.id);
 if(job.outcome)resultTouch(job.p,job.id,{kind:job.outcome,date:job.date||'',time:job.time||''});
 if(job.next){if(old?.st==='ativa'&&old.c!==job.next.c)cadEnd(job.p,job.id,'respondeu',{auto:true});cadPut(job.p,job.id,job.next);}
 else if(job.outcome)cadAutoAnswer(job.p,job.id,job.outcome);
 if(job.date)try{rbLedgerPut(job.p,job.id,job.date);}catch{}
 jnJobDrop(job.jid);jnStore(job.p,job.id,snap,{sig:blockSign(snap.card),u:snap.exact===false?'':jnListSign(snap.card)});jnSaveCards();
 jnTell('card',{k:job.id,card:snap.card||null});
}
// O próximo que pode ir agora. Quem espera uma nova tentativa não segura os outros. Devolve também quanto falta para o primeiro da espera.
function jnNextJob(){
 const list=jnQueue().filter(j=>j.st!=='erro'),now=Date.now(),job=list.find(j=>!(j.after>now));
 return {job,left:job||!list.length?0:Math.min(...list.map(j=>j.after))-now};
}
// Espera que termina antes se a internet voltar. Só a aba que está gravando mexe nos pedidos.
let jnWake=()=>{};
const jnRest=ms=>Promise.race([wait(ms),new Promise(r=>{jnWake=r;})]);
window.addEventListener('online',()=>{if(!jnRun.mine)return;for(const j of jnQueue())if(j.after)jnJobSet(j,{after:0});jnWake();});
async function jnRunOne(job){
 let began=false,got=null;
 try{
  await executionLock(async()=>{began=true;jnRun.job=job.jid;jnJobSet(job,{st:'gravando',after:0});got={snap:await traffic.first(()=>jnExec(job))};},60000);
 }catch(e){
  if(!began){jnRun.step='esperando outra operação terminar';jnDrawFoot();await wait(2000);return;}
  if(!got){
   fault('janela','gravar',job.how,'operacional',e,{recoverable:true});const tries=job.tries||0;
   if(!jnQueue().some(x=>x.jid===job.jid))return;
   if(e.pause||traffic.snapshot().reload){jnJobSet(job,{st:'fila'});jnRun.pause=e.message;jnRun.reload=!!e.reload||!!traffic.snapshot().reload;}
   // Cada volta à fila começa conferindo o card no CRM. Pausa pedida pelo CRM e falta de conexão não são problema do card: não contam como tentativa.
   else if(e.held||navigator.onLine===false)jnJobSet(job,{st:'fila',after:Date.now()+5000});
   else if(e.net){const away=(job.away||0)+1;jnJobSet(job,{st:'fila',away,after:Date.now()+JN_WAITS[Math.min(away,JN_WAITS.length)-1]});}
   else if(e.left)jnJobSet(job,{st:'fila',tries:tries+1,after:Date.now()+Math.min(e.left+200,JN_WAITS[Math.min(tries,JN_WAITS.length-1)])});
   else if((e.lost||e.transient)&&tries<JN_WAITS.length)jnJobSet(job,{st:'fila',tries:tries+1,after:Date.now()+JN_WAITS[tries]});
   else{jnJobSet(job,{st:'erro',err:e.message});jnSay(jnName(job.id)+': não gravou. '+e.message);}
   return;
  }
 }finally{jnRun.job='';jnRun.step='';}
 // Daqui em diante o CRM já confirmou. Um problema neste navegador não pode aparecer como "não gravou".
 const nome=jnName(job.id);
 try{jnFinish(job,got.snap);jnSay(nome+': gravado e conferido no CRM.');}
 catch(e){fault('janela','gravar','guardar','critica',e,{recoverable:true});jnJobDrop(job.jid);jnSay(nome+': gravado no CRM, mas não consegui guardar neste navegador. '+e.message);}
}
async function jnWork(){
 if(jnRun.running||!navigator.locks?.request)return;
 jnRun.running=true;jnRun.pause='';jnRun.reload=false;
 // Uma aba grava por vez. As outras ficam na espera da trava: se a que grava for fechada, a próxima continua sozinha.
 const free=await navigator.locks.request('sphubs-janela-fila',{ifAvailable:true},lock=>!!lock);
 if(!free&&jnQueue().some(j=>j.st!=='erro')){jnRun.step='outra aba está gravando';jnDrawFoot();}
 try{await navigator.locks.request('sphubs-janela-fila',async()=>{
  jnRun.mine=true;jnRun.step='';jnQueueMove();
  while(!jnRun.pause){
   const {job,left}=jnNextJob();if(!job&&!left)break;
   if(traffic.snapshot().reload){jnRun.pause='A sessão do CRM expirou.';jnRun.reload=true;break;}
   const off=navigator.onLine===false;
   if(off||!job||traffic.paused('proof')){jnRun.step=off?'sem internet, esperando voltar':job?'esperando o CRM voltar':'esperando para tentar de novo';jnDrawFoot();await jnRest(off?5000:job?2000:Math.min(left,5000));continue;}
   await jnPreload();await jnRunOne(job);jnDraw();
  }
 });}catch(e){jnRun.pause=e.message;fault('janela','fila','rodar','critica',e,{recoverable:true});}
 finally{jnRun.running=jnRun.mine=false;jnRun.job='';jnRun.step='';jnDraw();}
}
function jnRetry(jid){const j=jnQueue().find(x=>x.jid===jid);if(!j)return;jnJobSet(j,{st:'fila',err:'',sent:0,again:0,tries:0,after:0});jnWork();}
window.addEventListener('beforeunload',e=>{if(!jnRun.leaving&&(jnRun.job||jnPending)){e.preventDefault();e.returnValue='';}});
// Pedido novo em outra aba: quem grava é ela, onde a pessoa está. Esta entra na espera da trava pouco depois, para continuar se a outra for fechada.
window.addEventListener('storage',e=>{const k=storageKey(e);if(k===null||k.startsWith(JN_JOB_KEY)){if(e.oldValue===null&&e.newValue!==null)wait(1500).then(jnWork);jnDraw();}});
// 0.10.0.0: Janela nova, aba Cadência. Uma tabela cliente × tentativas, um clique por ação, sem confirmação: a ação aparece na hora, fica
// 6 segundos esperando um Desfazer quando é em lote (um cliente só grava na hora, pedido do Caio em 24/12/2026) e só então entra na fila de gravação (91-gravacao.js). Nada aqui envia mensagem a cliente.
const JN_UNDO_MS=6000;
let jnUI=null,jnPending=null;
const jnView={open:false,f:'hoje',tipo:'',q:'',cur:'',mark:new Set(),msg:'Um cliente grava na hora. Em lote, você tem alguns segundos para desfazer.',hist:false,novo:'',inc:null};
const jnName=k=>jnInfo.get(k)?.nome||ifNames.get(k)||'Card #'+k;
const jnUtil=day=>{while(rbOff(day))day=rbAddDays(day,1);return day;};
const jnDays=(c,i)=>{const P=cadCfg()[c];return i<P.passos.length?P.passos[i][0]:P.perdido;};
function jnSay(t){jnView.msg=t;jnDrawFoot();}
// Situação de um card na tela: o que está na espera do desfazer ou na fila vale mais que o gravado.
// queue e held: pedidos da fila e do Desfazer por número do card, montados uma vez por desenho.
const jnJobs=()=>new Map(jnQueue().map(j=>[j.id,j])),jnHeld=()=>new Map((jnPending?.items||[]).map(x=>[x.id,x]));
function jnRow(k,all,queue,held){
 const info=jnInfo.get(k),p=info?.p||Object.keys(all).find(x=>all[x][k]);if(!p)return null;
 const wait=held.get(k),job=queue.get(k),s=wait?wait.next:job&&job.st!=='erro'&&job.next||all[p]?.[k]||null;
 const c=jnCards()[k],today=followDate(0),P=s&&cadCfg()[s.c];
 const kind=!s&&!c?'lendo':!s||s.st==='removida'||s.st==='perdido'?'fora':s.st==='respondeu'?'conv':s.n>=P.passos.length?'fim':s.next<=today?'hoje':'prox';
 return {id:k,p,info,s,P,c,job,wait:!!wait,kind,late:kind==='hoje'&&s.next<today,nome:jnName(k)};
}
function jnRows(){
 const all=cadAll(),queue=jnJobs(),held=jnHeld(),ids=new Set(jnInfo.keys());
 // Antes de a lista chegar, mostra a cadência que este navegador já conhece. Depois, só o que segue aberto no CRM.
 if(!jnRead.complete)for(const m of Object.values(all))for(const [k,s] of Object.entries(m))if(s.st==='ativa')ids.add(k);
 for(const k of queue.keys())ids.add(k);
 return [...ids].map(k=>jnRow(k,all,queue,held)).filter(Boolean);
}
const jnIn=(r,f)=>f==='todos'?!['fora','lendo'].includes(r.kind):r.kind===f;
function jnShown(rows){
 const q=fold(jnView.q);
 return rows.filter(r=>r.kind!=='lendo'&&(q?r.kind!=='fora'||jnView.f==='fora':jnIn(r,jnView.f))&&(!jnView.tipo||r.s?.c===jnView.tipo)&&(!q||fold(r.nome+' '+(r.info?.sub||'')+' '+r.id).includes(q)))
  .sort((a,b)=>(a.s?.next||'').localeCompare(b.s?.next||'')||(b.s?.n||0)-(a.s?.n||0)||+b.id-+a.id);
}
function jnUsed(){
 const u=new Set();for(const c of Object.values(jnCards()))for(const x of c.pend)if(x.mine)u.add(x.due);
 for(const j of jnQueue())if(j.date)u.add(j.date+' '+j.time);
 for(const x of jnPending?.items||[])if(x.job?.date)u.add(x.job.date+' '+x.job.time);
 return u;
}
// ---------- Regras das ações: cada uma devolve o novo estado e, se mexer no CRM, o pedido de gravação ----------
function jnJob(r,o,used){
 const mine=r.c.pend.filter(x=>x.mine),old=mine[0]||null;
 let how=o.how,ch=o.ch||'note',date=o.date||'',time='';
 if(how==='adiar'&&!old)how='registrar';
 if(date&&o.time){time=o.time;used.add(date+' '+time);}
 else if(date){
  for(let n=0;n<30&&!time;n++){time=jnFreeTime(date,used,how==='adiar'?old.due.slice(11):'');if(!time&&o.fixo)time=old?.due.slice(11)||'09:00';if(!time)date=jnUtil(rbAddDays(date,1));}
  if(!time)throw Error('Sem horário livre.');used.add(date+' '+time);
 }
 return {jid:Date.now().toString(36)+'-'+r.id+'-'+Math.random().toString(36).slice(2,7),p:r.p,id:r.id,how,ch,note:o.note,date,time,key:old?.key||'',...(r.c.lite?{lite:true,due:old?.due||''}:{}),outcome:o.outcome||'',st:'fila',base:null,sent:0};
}
const jnGap=(s,from,to)=>jnUtil(rbAddDays(followDate(0),Math.max(1,jnDays(s.c,to)-jnDays(s.c,from))));
const JN_ACTS={
 nao(r){
  const s=r.s,plan=cadPlanOf(s),date=jnGap(s,s.n,s.n+1);
  return {what:'não respondeu',next:{...s,n:s.n+1,next:date,hist:[...s.hist,followDate(0)].slice(-12)},crm:{how:'registrar',ch:plan.ch,note:plan.note,date,outcome:'cadencia'}};
 },
 resp(r){return {what:'respondeu, saiu da fila de tentativas',next:{...r.s,st:'respondeu',fim:followDate(0),resp:r.s.n},run:()=>cadEnd(r.p,r.id,'respondeu')};},
 proposta(r,{date='',time=''}={}){
  const c='proposta',P=cadCfg()[c],today=followDate(0);date=date||jnUtil(rbAddDays(today,Math.max(1,P.passos[0][0])));
  return {what:'proposta enviada, entrou na cadência de proposta',next:{c,n:0,start:today,next:date,st:'ativa',fim:'',resp:null,hist:[],set:today,fix:today},crm:{how:'registrar',ch:'proposal',note:CARD_RESULTS.proposta.note+' '+cadNextLine(c,0),date,time,outcome:'proposta'}};
 },
 ligacao(r){return {what:'ligação registrada',next:r.s,same:true,crm:{how:'registrar',ch:'call',note:'Cadência · '+(r.P?.nome||'')+' · ligação feita ao cliente.'}};},
 adiar(r,{date,what='adiado'}){
  const s=r.s.st==='ativa'?r.s:{...r.s,st:'ativa',fim:'',resp:null};
  return {what,next:{...s,next:date},crm:{how:'adiar',note:'Cadência · '+r.P.nome+' · '+(s.n<r.P.passos.length?'tentativa '+(s.n+1)+'/'+r.P.passos.length:'conferência final')+' em nova data. '+cadNextLine(s.c,s.n),date}};
 },
 etapa(r,{i}){
  const s=r.s,date=i>s.n?jnGap(s,s.n,i):jnUtil(quickDay(1)),today=followDate(0);
  return {what:'foi para a '+(i+1)+'ª tentativa',next:{...s,st:'ativa',fim:'',resp:null,n:i,next:date,hist:i<s.n?s.hist.slice(0,Math.max(0,s.hist.length-(s.n-i))):[],fix:today},crm:{how:'adiar',note:'Cadência · '+r.P.nome+' · levado para a tentativa '+(i+1)+'/'+r.P.passos.length+'. '+cadNextLine(s.c,i),date}};
 },
 inicio(r){
  const c=r.s.c,today=followDate(0),P=cadCfg()[c],date=jnUtil(quickDay(1)),start=rbAddDays(date,-P.passos[0][0]);
  return {what:'cadência recomeçada',next:{c,n:0,start,next:date,st:'ativa',fim:'',resp:null,hist:[],set:today,fix:today},crm:{how:'adiar',note:'Cadência · '+P.nome+' · '+'recomeçada'+'. '+cadNextLine(c,0),date}};
 },
 // 0.10.8.0: entrar na cadência deixa registro no CRM, como na faixa do card: nota com a última tentativa feita, compromisso novo e o anterior concluído.
 incluir(r,{c,n=0,day=''}){
  const P=cadCfg()[c],today=followDate(0),x=cadInclusion(c,n,day);if(!x)throw Error('precisa da data da última tentativa, até hoje');
  const date=jnUtil(x.next>today?x.next:quickDay(1)),first=n?x.start:rbAddDays(date,-P.passos[0][0]);
  return {what:'entrou na cadência '+P.rot,next:{c,n,start:first,next:date,st:'ativa',fim:'',resp:null,hist:n?[day]:[],set:today,fix:today},
   crm:{how:'registrar',ch:'note',note:(n?'Retomada '+n+'/'+P.passos.length+' · '+P.nome+' · incluído na cadência (tentativa '+n+' feita em '+dm(day)+'). ':'Cadência · '+P.nome+' · incluído na cadência. ')+cadNextLine(c,n),date}};
 },
 fora(r){return {what:'fora da cadência',next:{...r.s,st:'removida',fim:followDate(0)},run:()=>cadEnd(r.p,r.id,'removida')};},
 voltar(r){return JN_ACTS.adiar(r,{date:jnUtil(quickDay(1)),what:'voltou à cadência'});},
 // 0.11.0.0: nova data para qualquer card. Quem está na cadência continua nela, com a mesma tentativa; quem não está só troca o compromisso.
 mudar(r,{date,time=''}){
  const what='próximo contato em '+dm(date);if(r.s?.st==='ativa'){const a=JN_ACTS.adiar(r,{date,what});return {...a,crm:{...a.crm,fixo:true,time}};}
  return {what,next:r.s,same:true,crm:{how:'adiar',note:'Retorno agendado com o cliente.',date,time,fixo:true}};
 },
 // Atendimento fora das tentativas: registra a nota fixa do resultado e deixa o retorno marcado.
 resultado(r,{res,date,time=''}){
  const R=CARD_RESULTS[res];if(!R)throw Error('resultado desconhecido');
  return {what:R.label.toLowerCase()+' registrado, retorno em '+dm(date),next:r.s,same:true,crm:{how:'registrar',ch:R.channel,note:R.note,date,time,outcome:res}};
 }
};
function cadPlanOf(s){const P=cadCfg()[s.c],step=P.passos[s.n];return {ch:step[1],note:'Retomada '+(s.n+1)+'/'+P.passos.length+' · '+P.nome+' · '+step[3]+'. '+cadNextLine(s.c,s.n+1)};}
function jnBlock(r){
 if(r.job)return r.job.st==='erro'?'tem uma gravação com problema. Resolva na linha dele':'ainda está gravando';
 if(!r.c)return 'ainda não foi lido no CRM. Espere a leitura chegar nele';
 if(r.c.others)return 'tem compromisso de outra pessoa. Abra no CRM';
 if(r.c.pend.filter(x=>x.mine).length>1)return 'tem mais de um compromisso aberto. Abra no CRM';
 return '';
}
// opts: ajustes de cada card ({número: {…}}), somados a opt.
function jnAct(ids,name,opt={},opts={}){
 jnCommit();
 const rows=jnRows(),before=jnShown(rows),used=jnUsed(),items=[],bad=[];let what='';
 for(const k of ids){
  const r=rows.find(x=>x.id===k);if(!r)continue;
  try{
   const local=['resp','fora'].includes(name),why=local?(r.job?jnBlock(r):''):jnBlock(r);if(why)throw Error(why);
   if(name==='nao'&&(r.s?.st!=='ativa'||r.s.n>=r.P.passos.length)||local&&r.s?.st!=='ativa'||!r.s&&!opt.c&&!['mudar','resultado','proposta'].includes(name))throw Error('não está numa tentativa');
   const a=JN_ACTS[name](r,{...opt,...opts[k]});what=a.what;
   const job=a.crm?jnJob(r,a.crm,used):null;
   if(job){if(!a.same)job.next={...a.next,next:job.date||a.next.next};}
   items.push({id:k,p:r.p,next:job?.next||a.next,job,run:a.run});
  }catch(e){bad.push(jnName(k)+' '+e.message);}
 }
 if(!items.length){jnSay(bad[0]?bad[0]+'.':'Nada para fazer.');return false;}
 jnHold(items);
 const one=items.length===1?items[0]:null;
 jnView.msg=(one?jnName(one.id):items.length+' clientes')+': '+what+(one?.job?.date?'. Próximo contato: '+dm(one.job.date):'')+'.'+(bad.length?' Ficou de fora: '+bad.slice(0,2).join('; ')+(bad.length>2?' e mais '+(bad.length-2):'')+'.':'');
 jnView.mark.clear();
 // Quem saiu da lista dá lugar ao próximo, para seguir trabalhando sem procurar.
 const after=jnShown(jnRows());
 if(!after.some(r=>r.id===jnView.cur)){const at=before.findIndex(r=>r.id===jnView.cur),nx=before.slice(at+1).concat(before.slice(0,Math.max(0,at))).find(r=>after.some(x=>x.id===r.id));jnView.cur=nx?.id||after[0]?.id||'';}
 if(items.length===1)jnCommit();else jnDraw();
 return true;
}
// Dia do último contato no histórico. Aviso automático do CRM não conta como contato.
function jnLastContact(t){const day=t.inter.find(i=>!/^\s*Tarefa alterada .*sistema/i.test(i.text))?.at.slice(0,10)||'';return validDay(day)&&day<=followDate(0)?day:'';}
// Vários de uma vez. Na Renovação a abertura é padrão e vem antes da cadência (regra do Caio, 23/12/2026): quem já teve contato entra
// com a 1ª tentativa feita nesse dia. Quem não pôde ser lido fica de fora, sem gravar.
async function jnIncMany(ids,c){
 if(jnView.incBusy)return;if(c!=='renovacao'){jnAct(ids,'incluir',{c});return;}
 jnView.incBusy=true;const opts={},bad=[];
 try{
  for(let n=0;n<ids.length;n+=JN_GROUP){
   jnSay('Lendo o último contato: '+n+' de '+ids.length+'…');const ks=ids.slice(n,n+JN_GROUP);
   (await jnTimelines(ks)).forEach((g,i)=>{if(g.status!=='fulfilled'){bad.push(ks[i]);return;}const day=jnLastContact(g.value);opts[ks[i]]=day?{n:1,day}:{};});
  }
 }catch(e){jnSay('Não incluí ninguém: '+e.message);return;}finally{jnView.incBusy=false;}
 const ok=ids.filter(k=>opts[k]);if(!ok.length){jnSay('Não consegui ler o histórico. Nada foi incluído.');return;}
 jnAct(ok,'incluir',{c},opts);if(bad.length)jnSay(jnView.msg+' Sem leitura do histórico, ficaram de fora: '+bad.map(jnName).slice(0,3).join('; ')+(bad.length>3?' e mais '+(bad.length-3):'')+'.');
}
// Abre as perguntas da inclusão no painel do lado, já com o último contato como 1ª tentativa.
async function jnIncOpen(k,c){
 const v=jnView,x=v.inc={id:k,c,n:0,day:'',busy:true,src:''};v.cur=k;v.mark.clear();jnDraw();
 try{
  const day=jnLastContact(await jnTimeline(k,'due'));
  if(day)Object.assign(x,{n:1,day,src:'Último contato no histórico: '+dm(day)+'. Troque se a tentativa foi em outro dia.'});
  else x.src='Nenhum contato no histórico.';
 }catch(e){x.src='Não consegui ler o histórico: '+e.message;}
 x.busy=false;if(v.inc===x)jnDraw();
}
function jnDrawInc(a,r){
 const v=jnView,x=v.inc,b=jnUI.b,P=cadCfg()[x.c],g=el('div',undefined,a,'box');g.style.cssText='display:flex;flex-direction:column;gap:8px';el('strong','Pôr na cadência',g);
 const f=(t,tag)=>{const l=el('label',undefined,g);el('span',t,l).style.display='block';const e=el(tag,undefined,l);e.style.width='100%';e.setAttribute('aria-label',t);e.dataset.fk='inc'+t;return e;};
 const c=f('Cadência','select');for(const [k,Q] of Object.entries(cadCfg()))c.add(new Option(Q.rot,k));c.value=x.c;c.onchange=()=>{x.c=c.value;x.n=Math.min(x.n,cadCfg()[x.c].passos.length);jnDraw();};
 if(x.busy){el('p','Lendo o último contato…',g,'mut');return;}
 const n=f('Última tentativa feita','select');n.add(new Option('Nenhuma, começar da 1ª','0'));P.passos.forEach((s,i)=>n.add(new Option((i+1)+'ª: '+(P.nomes?.[i]||s[3]),String(i+1))));n.value=String(x.n);n.onchange=()=>{x.n=+n.value;jnDraw();};
 if(x.n){const d=f('Feita em','input');d.type='date';d.max=followDate(0);d.value=x.day;const set=()=>{d.dataset.typing='';if(x.day!==d.value){x.day=d.value;jnDraw();}};d.onkeydown=e=>{if(e.key==='Enter')set();else if(/^\d$|Arrow|Backspace|Delete/.test(e.key))d.dataset.typing='1';};d.onchange=()=>{x.day=d.value;if(d.dataset.typing!=='1')jnDraw();};d.onblur=set;}
 el('p',x.src,g,'mut');
 let next='';try{next=JN_ACTS.incluir(r,x).next.next;}catch{}
 el('p',next?(x.n<P.passos.length?(x.n+1)+'ª tentativa em ':'Conferência final em ')+dm(next)+'. Grava uma nota no CRM e troca o compromisso atual por esse.':'Informe a data da última tentativa, até hoje.',g);
 const q=el('div',undefined,g,'do'),go=b(q,'Incluir',()=>{const o={c:x.c,n:x.n,day:x.day};v.inc=null;jnAct([r.id],'incluir',o);},'main');go.disabled=!next;go.dataset.fk='incgo';b(q,'Cancelar',()=>{v.inc=null;jnDraw();});
}
// Só o lote espera o Desfazer. Um cliente só é gravado logo em seguida por quem chamou.
function jnHold(items){jnPending={items,timer:items.length>1?setTimeout(jnCommit,JN_UNDO_MS):0};}
function jnCommit(){
 const w=jnPending;if(!w)return;clearTimeout(w.timer);
 try{
  const jobs=w.items.filter(x=>x.job).map(x=>x.job);
  if(jobs.length)jnQueueAdd(jobs);
  jnPending=null;
  for(const x of w.items)if(x.run)x.run();
 }catch(e){jnPending=null;fault('janela','acao','guardar','critica',e);jnSay('Não consegui guardar a ação: '+e.message);}
 jnDraw();jnWork();
}
function jnUndo(){const w=jnPending;if(!w)return;clearTimeout(w.timer);jnPending=null;jnView.msg='Desfeito. Nada foi gravado.';jnDraw();}
window.addEventListener('pagehide',()=>{if(jnPending)jnCommit();});
function jnOpenCard(k){const p=jnInfo.get(k)?.p||jnCards()[k]?.p;window.open('/admin/crm_kanban360/kanban?pipeline_id='+p+'&opportunity_id='+k,'_blank','noopener');}
function jnSuggest(r){
 if(!r.s||r.job||r.wait)return null;const today=followDate(0),s=r.s;
 if(r.kind==='conv')return ['O cliente respondeu. O próximo passo é preparar a venda no card.','Abrir o card',()=>jnOpenCard(r.id)];
 if(r.kind==='fim')return [r.P.passos.length+' tentativas sem resposta. Pode encerrar: use Perdido no topo do card.','Abrir o card',()=>jnOpenCard(r.id)];
 if(r.kind==='fora')return null;
 const late=Math.round((new Date(today+'T12:00:00')-new Date(s.next+'T12:00:00'))/864e5);
 if(late>0)return ['Atrasada há '+late+(late===1?' dia':' dias')+'. Fale hoje ou passe para o próximo dia útil.','Passar para '+dm(jnUtil(quickDay(1))),()=>jnAct([r.id],'adiar',{date:jnUtil(quickDay(1)),what:'nova data'})];
 if(late<0)return null;
 if(s.n>=3&&r.P.passos[s.n][1]!=='call')return [s.n+' tentativas sem resposta. Antes da mensagem, vale ligar.','Registrar ligação feita',()=>jnAct([r.id],'ligacao')];
 if(s.n===0)return ['Primeiro contato. Responda ainda hoje.','Abrir o card',()=>jnOpenCard(r.id)];
 return null;
}
const JN_CSS=`*{box-sizing:border-box}[hidden]{display:none!important}
.w{position:fixed;inset:10px;display:flex;flex-direction:column;background:#fff;color:#17232f;font:14px/1.4 system-ui,"Segoe UI",Arial,sans-serif;border-radius:12px;overflow:hidden;box-shadow:0 12px 50px #0008}
button,input,select{font:inherit}button{cursor:pointer;min-height:36px;border-radius:8px;font-weight:600;padding:5px 11px;border:1px solid #b9c2cb;background:#fff;color:#17232f}
button:hover{border-color:#0b5a54;background:#edf6f5}button:disabled{opacity:.5;cursor:default}button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #f0a81c;outline-offset:1px}
button.main{background:#0b5a54;border-color:#0b5a54;color:#fff}button.main:hover{background:#074640}button[aria-pressed=true]{background:#cfe6e3}
input,select{min-height:36px;padding:4px 8px;border:1px solid #8b96a1;border-radius:8px;background:#fff;color:#17232f}input[type=checkbox]{width:19px;min-height:19px;height:19px;margin:0}
header{display:flex;gap:14px;align-items:center;padding:9px 18px;background:#0b3f3b;color:#fff}h1{font-size:19px;margin:0}h2{font-size:20px;margin:0}h3{font-size:14px;margin:0 0 6px}p{margin:0}
header .tab{background:#fff;color:#0b3f3b;border-radius:8px;padding:6px 14px;font-weight:600}header span.sp{margin-left:auto}
.b{flex:1;min-height:0;display:flex}main{flex:1;min-width:0;display:flex;flex-direction:column;padding:12px 14px 0}aside{width:300px;flex:none;overflow:auto;background:#f1f4f6;padding:14px 12px;display:flex;flex-direction:column;gap:12px}
.bar{display:flex;flex-wrap:wrap;gap:7px;align-items:center;margin-bottom:8px}.push{margin-left:auto}.tw{flex:1;min-height:0;overflow:auto}
table{border-collapse:separate;border-spacing:0;width:100%;min-width:900px;table-layout:fixed}thead th{position:sticky;top:0;z-index:1;background:#fff;font-size:13px;color:#46515d;text-align:left;padding:7px 4px;border-bottom:2px solid #17232f}
td,tbody th{padding:5px 4px;border-bottom:1px solid #e1e5e9;vertical-align:middle;text-align:left;font-weight:400}tr.cur>*{background:#edf6f5}tr.sel>*{background:#dcedeb}
.nm{width:100%;border-color:transparent;background:transparent;text-align:left;font-weight:400;padding:2px 4px;overflow-wrap:anywhere}.nm b{font-size:15px}.nm small,.mut{color:#56616d;font-size:13px}
.cell{width:100%;padding:3px 0;font-size:13px;white-space:nowrap;border-color:transparent;background:#eef1f3;color:#56616d}.cell[data-k=ok]{background:#cfe6e3;color:#0b3f3b}.cell[data-k=now]{background:#f0a81c;color:#17232f}.cell[data-k=late]{background:#b3261e;color:#fff}
.do{display:flex;gap:5px}.do button{flex:1;padding:4px 5px;font-size:13px}.do button.main{flex:1.3}td input[type=date]{width:100%;font-size:13px;padding:3px}
.box{background:#fff;border-radius:8px;padding:10px 12px}.sug{background:#fff3d9;display:flex;flex-direction:column;gap:8px}.err{color:#9c1c1c;font-size:13px}.g{display:grid;grid-template-columns:1fr 1fr;gap:6px}.g button{text-align:left}ol{margin:0;padding-left:20px}
.empty{font-size:16px;padding:24px 4px}footer{background:#17232f;color:#fff;padding:8px 18px;display:flex;gap:14px;align-items:center;min-height:52px}footer .msg{flex:1;font-size:15px}
@media(max-width:1000px){.b{flex-direction:column;overflow:auto}main,.tw{flex:none}aside{width:auto}}`;
function jnBuild(){
 const host=el('div',undefined,document.body);host.id='sphubs-janela-v1';host.style.cssText='position:fixed;z-index:2147483601;inset:0;background:#0007';host.hidden=true;
 const r=host.attachShadow({mode:'open'});el('style',JN_CSS,r);
 // O CRM escuta teclas na página inteira; o que se digita aqui não pode chegar nele.
 for(const t of ['keydown','keyup','keypress'])host.addEventListener(t,e=>{if(e.key==='Escape'&&t==='keydown')jnToggle(false);e.stopPropagation();});
 const w=el('section',undefined,r,'w');w.setAttribute('role','dialog');w.setAttribute('aria-modal','true');w.setAttribute('aria-label','Gerenciador');
 const h=el('header',undefined,w);el('h1','Gerenciador',h);el('span','Cadência',h,'tab');el('span','',h,'sp');
 const b=(p,t,fn,cls)=>{const x=el('button',t,p,cls);x.type='button';x.onclick=()=>{try{fn();}catch(e){jnSay(e.message);}};return x;};
 const u={host,b};
 b(h,'Painel antigo',()=>{jnToggle(false);if(body.hidden)toggle.click();}).title='Lotes, vendas, resultados e ajustes continuam lá por enquanto';b(h,'Fechar',()=>jnToggle(false));
 const box=el('div',undefined,w,'b'),m=el('main',undefined,box);u.aside=el('aside',undefined,box);u.aside.setAttribute('aria-label','Ações do cliente');
 const l1=el('div',undefined,m,'bar');u.filters=el('div',undefined,l1,'bar');u.filters.style.margin='0';
 u.tipo=el('select',undefined,l1,'push');u.tipo.setAttribute('aria-label','Tipo de cadência');u.tipo.add(new Option('Todos os tipos',''));for(const [c,P] of Object.entries(cadCfg()))u.tipo.add(new Option(P.rot,c));u.tipo.onchange=()=>{jnView.tipo=u.tipo.value;jnView.mark.clear();jnDraw();};
 const l2=el('div',undefined,m,'bar');u.hint=el('span','',l2);u.hintB=b(l2,'',()=>u.hintGo?.());u.read=el('span','',l2,'mut push');u.reload=b(l2,'Atualizar',()=>jnRead.running?(jnRead.stop=true):jnReadAll(true));
 u.q=el('input',undefined,l2);u.q.type='search';u.q.placeholder='Buscar cliente';u.q.setAttribute('aria-label','Buscar cliente');u.q.style.width='190px';u.q.oninput=()=>{jnView.q=u.q.value;jnView.mark.clear();jnDraw();};
 u.tw=el('div',undefined,m,'tw');
 const f=el('footer',undefined,w);u.msg=el('span','',f,'msg');u.msg.setAttribute('role','status');u.undo=b(f,'Desfazer',jnUndo);u.go=b(f,'',()=>{if(jnRun.reload){jnRun.leaving=true;location.reload();}else jnWork();});u.queue=el('span','',f);
 return u;
}
function jnToggle(on=!jnView.open){
 if(on&&!jnUI)jnUI=jnBuild();if(!jnUI)return;
 jnView.open=on;jnUI.host.hidden=!on;
 if(on){try{sessionStorage.setItem('sphubs-janela-aberta','1');}catch{}jnDraw();jnUI.q.focus();if(!jnView.cur)jnView.cur=jnShown(jnRows())[0]?.id||'';jnDraw();jnRead.stop=false;jnReadAll();jnWork();}
 else{try{sessionStorage.removeItem('sphubs-janela-aberta');}catch{}jnRead.stop=true;}
}
function jnDrawFoot(){
 ifFoot();
 const u=jnUI,q=jnQueue();{const t='Cadência'+(q.length?' ('+q.length+' na fila)':'');if(jnOpenBtn.textContent!==t)jnOpenBtn.textContent=t;}
 if(!u||!jnView.open)return;const err=q.filter(j=>j.st==='erro').length,n=q.length-err,set=(e,t)=>{if(e.textContent!==t)e.textContent=t;};
 set(u.msg,jnRun.pause&&n?jnRun.pause+' Nada se perdeu: '+n+(n===1?' gravação espera.':' gravações esperam.'):jnView.msg);
 u.undo.hidden=!jnPending;u.go.hidden=!(jnRun.pause&&n);set(u.go,jnRun.reload?'Recarregar e continuar':'Continuar');
 const cur=q.find(j=>j.jid===jnRun.job);
 set(u.queue,(jnPending?'Esperando para gravar: '+jnPending.items.length+(err?', ':''):cur?'Gravando '+jnName(cur.id)+' ('+(jnRun.step||'preparando')+')'+(n>1?', faltam '+(n-1):'')+(err?', ':''):n?n+' na fila'+(jnRun.step?', '+jnRun.step:'')+(err?', ':''):err?'':'Tudo gravado')+(err?err+(err===1?' gravação':' gravações')+' com problema':''));
 set(u.read,jnRead.running?jnRead.text:jnRead.error?'Leitura parou: '+jnRead.error:jnRead.at?'Lido às '+new Date(jnRead.at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):'');
 set(u.reload,jnRead.running?'Parar leitura':'Atualizar');
}
let jnDrawTimer=0;
function jnDraw(){
 ifDraw();
 if(!jnUI||!jnView.open){jnDrawFoot();return;}
 // Quem está digitando uma data na tabela não perde o campo por causa de uma atualização de fundo.
 const a=jnUI.host.shadowRoot.activeElement;
 if(a?.type==='date'&&a.dataset.typing==='1'){clearTimeout(jnDrawTimer);jnDrawTimer=setTimeout(jnDraw,1500);jnDrawFoot();return;}
 try{jnDrawAll();}catch(e){fault('janela','tela','desenhar','visual',e);jnSay('Falha ao montar a tela: '+e.message);}
}
function jnDrawAll(){
 const u=jnUI,b=u.b,rows=jnRows(),v=jnView,vis=jnShown(rows),today=followDate(0),tomorrow=jnUtil(quickDay(1));
 const act=u.host.shadowRoot.activeElement?.dataset?.fk||'',top=u.tw.scrollTop,sideTop=u.aside.scrollTop;
 if(!v.cur&&vis.length)v.cur=vis[0].id;
 for(const k of [...v.mark])if(!vis.some(r=>r.id===k))v.mark.delete(k);
 u.filters.replaceChildren();
 for(const [f,t] of [['hoje','Para hoje'],['prox','Próximos dias'],['conv','Em conversa'],['fim','Terminaram'],['todos','Todos'],['fora','Fora da cadência']]){
  const x=b(u.filters,t+' ('+rows.filter(r=>jnIn(r,f)).length+')',()=>{v.f=f;v.mark.clear();v.cur='';v.cur=jnShown(jnRows())[0]?.id||'';u.tw.scrollTop=0;jnDraw();});x.setAttribute('aria-pressed',String(v.f===f));x.dataset.fk='f'+f;
 }
 const late=rows.filter(r=>r.late&&!r.job&&!r.wait);
 u.hint.textContent=late.length?late.length+(late.length===1?' tentativa atrasada.':' tentativas atrasadas.')+' A lista já está por urgência.':'Nenhuma tentativa atrasada.';
 u.hintB.hidden=!late.length;u.hintB.textContent=(late.length===1?'Passar para ':'Passar as '+late.length+' para ')+dm(tomorrow);u.hintGo=()=>jnAct(late.map(r=>r.id),'adiar',{date:tomorrow,what:'atrasadas passadas para '+dm(tomorrow)});
 u.tw.replaceChildren();
 if(!vis.length)el('p',jnRead.running&&!jnRead.complete?'Lendo seus cards no CRM…':v.q||v.tipo?'Nenhum cliente com esse filtro.':jnRead.running?'Nenhum cliente aqui até agora. A leitura do CRM continua.':v.f==='hoje'?'Tudo feito por hoje.':'Nenhum cliente aqui.',u.tw,'empty');
 else{
  const t=el('table',undefined,u.tw),hr=el('tr',undefined,el('thead',undefined,t)),out=v.f==='fora';
  const th=(x,w)=>{const e=el('th',x,hr);e.scope='col';if(w)e.style.width=w;return e;};
  const allBox=el('input',undefined,th('','32px'));allBox.type='checkbox';allBox.setAttribute('aria-label','Marcar todos');allBox.checked=vis.every(r=>v.mark.has(r.id));allBox.onchange=()=>{if(allBox.checked)for(const r of vis)v.mark.add(r.id);else v.mark.clear();jnDraw();};
  th('Cliente',out?'45%':'19%');if(out){th('Etapa no CRM');th('Compromisso','130px');th('','160px');}else{for(let i=1;i<=6;i++)th(i+'ª');th('Próximo contato','136px');th('O que aconteceu?','236px');}
  const tb=el('tbody',undefined,t);
  for(const r of vis.slice(0,400)){
   const tr=el('tr',undefined,tb,v.mark.has(r.id)?'sel':r.id===v.cur&&!v.mark.size?'cur':'');tr.dataset.id=r.id;const s=r.s;
   const cb=el('input',undefined,el('td',undefined,tr));cb.type='checkbox';cb.checked=v.mark.has(r.id);cb.dataset.fk='m'+r.id;cb.setAttribute('aria-label','Marcar '+r.nome);cb.onchange=()=>{cb.checked?v.mark.add(r.id):v.mark.delete(r.id);jnDraw();};
   const nh=el('th',undefined,tr);nh.scope='row';const nb=b(nh,'',()=>{v.cur=r.id;v.mark.clear();v.hist=false;jnDraw();},'nm');nb.dataset.fk='n'+r.id;el('b',r.nome,nb);el('br',undefined,nb);el('small',out?(r.p==='2'?'Renovações':'Comercial')+(r.info?.sub?' · '+r.info.sub:''):r.P.rot,nb);
   if(r.job?.st==='erro'){const e=el('div',undefined,nh,'err');el('span',r.job.err||'Não gravou.',e);const x=el('div',undefined,e,'do');b(x,'Tentar de novo',()=>jnRetry(r.job.jid));b(x,'Descartar',()=>{jnJobDrop(r.job.jid);jnView.msg=r.nome+': pedido descartado.';jnTimeline(r.id).then(z=>{jnStore(r.p,r.id,z);jnSaveCards();jnDraw();}).catch(()=>{});jnDraw();});}
   else if(r.job||r.wait)el('small',r.job?.jid===jnRun.job?'gravando…':'na fila',nh,'mut');
   if(out){el('td',r.info?.stage||'',tr);el('td',r.c?.pend[0]?dm(r.c.pend[0].due.slice(0,10)):r.c?'sem data':'lendo…',tr);const c=r.p==='2'?'renovacao':/novo lead/.test(fold(r.info?.stage))?'novo':'proposta';b(el('td',undefined,tr),'Pôr na cadência',()=>jnIncOpen(r.id,c)).title='Pergunta a última tentativa feita antes de gravar';continue;}
   const total=r.P.passos.length,live=s.st==='ativa'&&s.n<total;
   for(let i=0;i<6;i++){
    const td=el('td',undefined,tr);if(i>=total)continue;
    const j=i-(s.n-s.hist.length),done=i<s.n,now=i===s.n&&live,day=done?(j>=0?s.hist[j]:''):now?s.next:live?jnUtil(rbAddDays(s.next<today?today:s.next,jnDays(s.c,i)-jnDays(s.c,s.n))):'';
    const c=b(td,done?(day?dm(day):'feita'):now?(r.late?'atraso':s.next===today?'hoje':dm(day)):day?dm(day):'–',()=>{if(!now)jnAct([r.id],'etapa',{i});},'cell');
    c.dataset.k=done?'ok':now&&r.kind==='hoje'?(r.late?'late':'now'):now?'now':'';c.dataset.fk='c'+i+r.id;c.title=(i+1)+'ª tentativa: '+(r.P.nomes?.[i]||r.P.passos[i][3])+'. '+(now?'É a atual.':'Clique para levar o cliente até ela.');c.setAttribute('aria-label',c.title+' '+c.textContent);
   }
   const dt=el('td',undefined,tr);
   if(live){
    const x=el('input',undefined,dt);x.type='date';x.value=s.next;x.min=followDate(1);x.max=followDate(FOLLOW_MAX_DAYS);x.dataset.fk='d'+r.id;x.setAttribute('aria-label','Próximo contato de '+r.nome);
    const go=()=>{x.dataset.typing='';if(x.value===s.next)return;if(!validDay(x.value)||x.value<followDate(1)){x.value=s.next;jnSay('Escolha uma data a partir de amanhã.');return;}const day=jnUtil(x.value);jnAct([r.id],'adiar',{date:day,what:day===x.value?'data mudada':'data mudada para o dia útil seguinte'});};
    x.onkeydown=e=>{if(e.key==='Enter')go();else if(/^\d$|Arrow|Backspace|Delete/.test(e.key))x.dataset.typing='1';};x.onchange=()=>{if(x.dataset.typing!=='1')go();};x.onblur=()=>{if(x.dataset.typing==='1')go();};
   }else el('strong',r.kind==='conv'?'Em conversa':'Terminou',dt);
   const ac=el('div',undefined,el('td',undefined,tr),'do'),off=!!r.job||r.wait,k=(t,fn,cls,n)=>{const x=b(ac,t,fn,cls);x.disabled=off;x.dataset.fk=n+r.id;};
   if(live){k('Não respondeu',()=>jnAct([r.id],'nao'),'main','x');k('Respondeu',()=>jnAct([r.id],'resp'),'','y');}
   else if(r.kind==='conv'){k('Voltar à cadência',()=>jnAct([r.id],'voltar'),'main','x');k('Abrir card',()=>jnOpenCard(r.id),'','y');}
   else{k('Recomeçar',()=>jnAct([r.id],'inicio'),'main','x');k('Abrir card',()=>jnOpenCard(r.id),'','y');}
  }
  if(vis.length>400)el('p','Mostrando os 400 primeiros. Use a busca.',u.tw,'mut');
 }
 jnDrawSide(rows);
 u.tw.scrollTop=top;u.aside.scrollTop=sideTop;
 if(act)[...u.host.shadowRoot.querySelectorAll('[data-fk]')].find(e=>e.dataset.fk===act)?.focus({preventScroll:true});
 jnDrawFoot();
}
function jnDrawSide(rows){
 const u=jnUI,b=u.b,v=jnView,a=u.aside;a.replaceChildren();
 const marked=rows.filter(r=>v.mark.has(r.id)),cur=rows.find(r=>r.id===v.cur),list=marked.length?marked:cur?[cur]:[],ids=list.map(r=>r.id),many=ids.length>1,r=list[0];
 if(!r){el('p','Escolha um cliente na lista para ver tudo o que dá para fazer.',a);return;}
 const top=el('div',undefined,a);el('h2',many?ids.length+' clientes marcados':r.nome,top);el('span',many?'Cada botão vale para todos os marcados':[r.info?.sub,r.info?.valor,r.info?.stage].filter(Boolean).join(', '),top,'mut');
 const s=r.s,active=r.kind!=='fora';
 if(!many){
  const box=el('div',undefined,a,'box');
  if(active){const total=r.P.passos.length,step=r.P.passos[s.n];el('strong',r.kind==='conv'?'Em conversa':!step?'Terminou':(s.n+1)+'ª de '+total+': '+(r.P.nomes?.[s.n]||step[3]),box);el('p',r.kind==='conv'?'O cliente respondeu.':!step?'Todas as tentativas foram feitas.':step[2]+'. '+step[3]+'.',box);}
  else el('strong','Fora da cadência',box);
  const why=!r.job&&!r.wait?jnBlock(r):'';if(why)el('p','Este card '+why+'.',box,'err');
  const g=active&&jnSuggest(r);if(g){const x=el('div',undefined,a,'box sug');el('span','Sugestão. '+g[0],x);b(x,g[1],g[2],'main');}
 }
 const off=list.every(x=>x.job||x.wait),group=(t,l)=>{const g=el('div',undefined,a);el('h3',t,g);const x=el('div',undefined,g,'g');for(const [n,fn,free] of l){const y=b(x,n,fn);y.disabled=off&&!free;}};
 const day=n=>{const base=x=>x.s.next>followDate(0)?x.s.next:followDate(0);return jnUtil(rbAddDays(list.map(base).sort().at(-1),n));};
 if(active){
  group('O que aconteceu',[['Não respondeu',()=>jnAct(ids,'nao')],['Respondeu',()=>jnAct(ids,'resp')],['Proposta enviada',()=>jnAct(ids,'proposta')],['Ligação feita',()=>jnAct(ids,'ligacao')]]);
  group('Cadência',[...[1,3,7].map(n=>['Adiar '+n+(n===1?' dia':' dias'),()=>jnAct(ids,'adiar',{date:day(n)})]),...(many?[]:[['Voltar uma tentativa',()=>{if(!s.n)throw Error('Já está na 1ª tentativa.');jnAct(ids,'etapa',{i:Math.min(s.n,r.P.passos.length)-1});}]]),['Recomeçar do início',()=>jnAct(ids,'inicio')],['Tirar da cadência',()=>jnAct(ids,'fora')]]);
 }else if(!many&&v.inc?.id===r.id&&!r.job&&!r.wait)jnDrawInc(a,r);
 else{group('Pôr na cadência',Object.entries(cadCfg()).map(([c,P])=>[P.rot,()=>many?jnIncMany(ids,c):jnIncOpen(r.id,c)]));if(many)el('p','Na Renovação, o último contato do histórico conta como a 1ª tentativa (abertura). Nas outras, todos começam na 1ª. Para informar mais tentativas, inclua um cliente por vez.',a,'mut');}
 if(many)return;
 group('Card',[['Abrir no CRM',()=>jnOpenCard(r.id),true],[v.hist?'Fechar histórico':'Ver tentativas',()=>{v.hist=!v.hist;jnDraw();},true]]);
 if(v.hist){const x=el('div',undefined,a,'box'),h=s?.hist||[];if(!h.length)el('p','Nenhuma tentativa com data registrada.',x);else{const o=el('ol',undefined,x);o.start=s.n-h.length+1;h.forEach((d,i)=>el('li',dm(d)+', '+(r.P.passos[s.n-h.length+i]?.[2]||'')+', sem resposta',o));}}
 el('p','Venda, WhatsApp e Perdido ficam no card, que abre em outra aba do navegador.',a,'mut');
}
const jnOpenBtn=el('button','Cadência',head);jnOpenBtn.type='button';jnOpenBtn.style.cssText='flex:0 0 auto;background:#0b5a54;border-color:#7fc4bd;font-weight:700';jnOpenBtn.title='Abre a janela nova: toda a cadência numa tela só';jnOpenBtn.onclick=()=>jnToggle(true);head.insertBefore(jnOpenBtn,side);
// Recarregou com a janela aberta: ela volta e a fila segue de onde parou. Em outra aba, só a fila segue, sem abrir nada na frente.
setTimeout(()=>{try{if(sessionStorage.getItem('sphubs-janela-aberta')&&!ifOn())jnToggle(true);else if(jnQueue().some(j=>j.st!=='erro'))jnWork();}catch(e){fault('janela','abrir','retomar','operacional',e);}},1500);
// 0.12.0.0: o que uma aba leu ou gravou serve para as outras. Vai de aba para aba pela memória do navegador (BroadcastChannel): nome e valor de cliente não são
// salvos em disco. Aba nova pergunta antes de pedir a carteira ao CRM; card gravado numa aba aparece mudado nas outras sem nenhum pedido.
const JN_FRESH=9e5; // a carteira serve por 15 min
const jnBus=(()=>{try{return new BroadcastChannel('sphubs-abas-'+ME_ID);}catch{return null;}})();
let jnHeard=null;
function jnTell(t,data={}){try{jnBus?.postMessage({v:VERSION,t,...data});}catch{}}
function jnTellList(){jnTell('lista',{at:jnRead.at,info:[...jnInfo]});}
function jnTellBoard(p){const b=ifBoards[p];if(b)jnTell('quadro',{p,at:b.at,stages:b.stages,cards:[...b.cards]});}
// Pergunta às outras abas o que já leram. Quem tem a carteira manda tudo e termina com 'fim'; sem resposta em 250 ms, ninguém tem.
async function jnAsk(){if(!jnBus)return;jnTell('oi');await Promise.race([wait(250),new Promise(r=>{jnHeard=r;})]);jnHeard=null;}
if(jnBus)jnBus.onmessage=({data:m})=>{
 if(m?.v!==VERSION)return;
 try{
  if(m.t==='oi'){
   const ready=jnRead.complete&&!jnRead.running&&Date.now()-jnRead.at<JN_FRESH;if(ready)jnTellList();
   for(const p of Object.keys(ifBoards))if(ifBoards[p]&&Date.now()-ifBoards[p].at<JN_FRESH)jnTellBoard(p);
   if(monState.pays&&Date.now()<monState.next)monShare(true);
   if(ready)jnTell('fim');
  }else if(m.t==='fim')jnHeard?.();
  else if(m.t==='lista'){
   if(jnRead.running||!(m.at>jnRead.at))return;
   jnInfo.clear();for(const [k,x] of m.info)jnInfo.set(k,x);ifRetouch(m.at);jnRead.complete=true;jnRead.at=m.at;jnDraw();
  }else if(m.t==='quadro'){
   if(!DEFAULTS[m.p]||!(m.at>(ifBoards[m.p]?.at||0)))return;
   ifBoards[m.p]={at:m.at,stages:m.stages,cards:new Map(m.cards)};for(const [k,c] of m.cards)ifNames.set(k,c.nome);ifRetouch(m.at);jnDraw();
  }else if(m.t==='pagamentos')monHear(m);
  else if(m.t==='card'){
   if(m.lost)ifGone(m.k);else if(m.now)ifMoved(m.k,m.was,m.now);
   if(m.card)rbBoardCard(m.k,{card:m.card});ifCardStale(m.k);jnDraw();
  }
 }catch(e){fault('janela','abas',String(m.t),'operacional',e,{recoverable:true});}
};
window.addEventListener('storage',e=>{const k=storageKey(e);if((k===null||k===JN_CARDS_KEY)&&jnCache){jnMerge();jnDraw();}});
// 0.11.0.0: interface nova. Esta parte leva para a mesma fila de gravação (91-gravacao.js) o que antes só existia em lote no painel antigo:
// marcar perdido e mudar tag, responsável e etapa. São os mesmos pedidos do CRM usados no Saneamento e nos Perdidos em lote.
// Cada card é relido antes de gravar e conferido depois. Perda enviada e não confirmada nunca é reenviada.
// <pure:interface>
// Ids das tags de um card da lista do Kanban. null = o CRM não informou.
const ifTagIds=v=>Array.isArray(v)?v.map(t=>String(t&&typeof t==='object'?t.id:t)).filter(t=>/^[1-9]\d*$/.test(t)).sort():null;
// Passos, em ordem, para levar um card do estado lido ao pedido. o = {owner,tag,stage,stageName}; tag: '' não muda, 'sync' = a do responsável
// final, ou o número da tag. ownerTag = {responsável: tag}. Só as tags de responsável são trocadas; as comerciais ficam.
function ifSteps(before,o,{me,ownerTag}){
 const target=o.owner||before.owner,tags=new Set(before.tags),steps=[];let cur={...before};
 if(o.tag){
  const t=o.tag==='sync'?ownerTag[target]:o.tag;if(!t)throw Error('Não sei qual é a tag deste responsável.');
  for(const k of Object.values(ownerTag))if(k!==t)tags.delete(k);
  tags.add(t);
 }
 const want=[...tags].sort(),push=(kind,patch)=>{const after={...cur,...patch};steps.push({kind,before:cur,after});cur=after;};
 // O CRM só deixa mexer em tag e etapa de card seu: quem vem para você troca de dono primeiro; quem sai de você, por último.
 if(before.owner!==me&&target===me)push('owner',{owner:target});
 const tagDiff=JSON.stringify([...cur.tags].sort())!==JSON.stringify(want),stageDiff=!!o.stage&&cur.stage!==o.stage;
 if((tagDiff||stageDiff)&&cur.owner!==me)throw Error('O card é de outra pessoa.');
 if(tagDiff)push('tag',{tags:want});
 if(stageDiff)push('stage',{stage:o.stage,stageName:o.stageName});
 if(cur.owner!==target)push('owner',{owner:target});
 return steps;
}
// Onde a janela fica. pos = barrinha solta {x,y,up}; sem pos, encostada no canto de baixo do lado dock. h = altura desejada.
function ifPlaceAt({pos,dock,w,h,bar,W,H}){
 const fit=(v,size,max)=>Math.max(8,Math.min(max-8-size,v)),tall=Math.min(h,H-16);
 if(!pos)return {x:dock==='left'?Math.min(12,W-w):Math.max(0,W-12-w),y:H-12-tall<8?8:H-12-tall,h:tall};
 return {x:fit(pos.x,w,W),y:fit(pos.up?pos.y+bar-tall:pos.y,tall,H),h:tall};
}
// Ao abrir: para baixo se couber; se não couber, para o lado com mais espaço.
function ifOpensUp(y,{h,bar,H}){const below=H-y-8,above=y+bar-8;return below<Math.min(h,H-16)&&above>below;}
// </pure:interface>
let ifOwnerNow=null; // responsável recém-gravado, enquanto o card aberto ainda mostra o antigo
const ifNames=new Map(); // número → nome dos cards já vistos nesta aba
const ifBoards={'1':null,'2':null}; // funil → {at,stages:[{id,name}],cards:Map}: todos os responsáveis, só memória
const ifRead={busy:'',error:''};
// Lista do funil com os cards de todos. O CRM devolve a carteira inteira quando o pedido vai sem responsável.
async function ifReadBoard(p){
 if(ifRead.busy)return;
 ifRead.busy=p;ifRead.error='';ifDraw();const since=Date.now();
 try{
  const got=await boardStages(p,{pipeline_id:p},a=>{if(a?.owner_id)throw Error('O CRM filtrou a lista por responsável.');},()=>jnWaitWriter()),cards=new Map();
  for(const s of got)for(const c of s.cards){
   const k=id(c.id);if(!k||c.status!=='open')continue;const ownerId=+c.owner_id?String(c.owner_id):'';
   cards.set(k,{id:k,p,nome:norm(c.title),sub:norm(c.lead_display_name||c.company_display_name),stage:s.name,stageId:id(s.id),ownerId,valor:norm(c.amount_display),due:blockSlot(c.next_due_at),tags:ifTagIds(c.tags)});ifNames.set(k,norm(c.title));
  }
  ifBoards[p]={at:Date.now(),stages:got.map(s=>({id:id(s.id),name:s.name})),cards};ifRetouch(since);jnTellBoard(p);
 }catch(e){ifRead.error=e.message;fault('interface','leitura','quadro','operacional',e,{recoverable:true});}
 finally{ifRead.busy='';ifDraw();}
}
// 0.11.1.1: o card aberto já traz responsável, etapa, tags e compromisso. Numa aba nova, as ações do card de outra pessoa saem daqui,
// sem esperar a carteira e o Kanban inteiros. Quando a leitura geral chega, ela vale mais que isto.
let ifLoose=null; // {boot,c}
function ifCardBoot(k,p){const b=window.crm360CenterState?.bootstrap,o=b?.opportunity;return o&&id(o.id??o.opportunity_id)===k&&id(o.pipeline_id)===p&&id(b.current_staff_id)===ME_ID&&(!o.status||o.status==='open')?b:null;}
function ifCardInfo(k,p,b){const o=b.opportunity;return {id:k,p,nome:norm(o.title)||ifNames.get(k)||'Card #'+k,sub:'',stage:norm((Array.isArray(b.stages)?b.stages:[]).find(s=>id(s?.id)===id(o.stage_id))?.name)||(DS_STAGES[p]||[]).find(x=>x[0]===id(o.stage_id))?.[1]||'',stageId:id(o.stage_id),ownerId:id(o.owner_id),valor:'',due:'',tags:ifTagIds(b.tags)};}
function ifLooseSet(k,p){
 const b=ifCardBoot(k,p);if(!b||ifLoose?.boot===b)return;
 const x=plFromLoad(b),known='next_due_at' in x;ifLoose={boot:b,c:{...ifCardInfo(k,p,b),due:known?blockSlot(x.next_due_at):'',noDue:!known}};
}
function ifLooseGet(k){
 const c=ifLoose?.c;if(c?.id!==k||c.ownerId===ME_ID)return null;
 const job=jnQueue().find(j=>j.id===k),wait=!!jnPending?.items.some(x=>x.id===k),day=c.due.slice(0,10);
 return {...c,r:null,mine:false,job,wait,day,late:!!day&&day<followDate(0),s:null,P:null,kind:'fora'};
}
// Gravação feita no meio de uma leitura geral: a lista que chega depois ainda traz o card como era. O que foi gravado aqui vale mais.
const ifTouched=new Map(); // card → {at,lost} ou {at,card}
function ifRetouch(since){
 for(const [k,t] of ifTouched){
  if(Date.now()-t.at>6e5)ifTouched.delete(k);
  if(t.at<since)continue;if(t.lost){ifDropCard(k);continue;}
  const {ownerId,tags,stage,stageId}=t.card;ifPatch(k,{ownerId,tags,stage,stageId});
  if(ownerId!==ME_ID)jnInfo.delete(k);else if(!jnInfo.has(k))jnInfo.set(k,{...t.card,owner:ME_NAME});
 }
}
function ifPatch(k,patch){for(const c of [ifLoose?.c.id===k?ifLoose.c:null,jnInfo.get(k),ifBoards['1']?.cards.get(k),ifBoards['2']?.cards.get(k)])if(c)Object.assign(c,patch);}
function ifDropCard(k){if(ifLoose?.c.id===k)ifLoose.c={...ifLoose.c,id:''};jnInfo.delete(k);jnCutCard(k);for(const b of Object.values(ifBoards))b?.cards.delete(k);}
// Card que saiu (perdido) ou mudou (dono, tag, etapa), gravado nesta aba ou em outra: acerta tudo o que a tela já sabia dele.
function ifGone(k){ifDropCard(k);ifTouched.set(k,{at:Date.now(),lost:true});ifOwnMarks.delete(k);jnSaveCards();}
function ifMoved(k,was,now){
 if(was)ifTouched.set(k,{at:Date.now(),card:{...was,...now}});ifPatch(k,now);
 if(now.ownerId!==ME_ID){jnInfo.delete(k);jnCutCard(k);jnSaveCards();}
 else if(!jnInfo.has(k)&&was)jnInfo.set(k,{...was,...now,owner:ME_NAME});
}
// Card que a leitura geral ainda não trouxe (página recém-aberta no card): lê só ele.
async function ifEnsure(k,p){
 if(jnInfo.has(k)&&jnCards()[k])return;
 const b=ifCardBoot(k,p)||await plLoad(k,p);if(id(b.opportunity.owner_id)!==ME_ID)return;
 // O card aberto já traz os 15 registros mais novos. Só pede o histórico quando há mais do que isso.
 const t=jnFromBoot(k,b)||await jnTimeline(k,'due');
 // A leitura geral pode ter chegado enquanto isso: o que ela trouxe fica.
 if(!jnInfo.has(k))jnInfo.set(k,{...ifCardInfo(k,p,b),owner:ME_NAME});
 jnStore(p,k,t);jnSaveCards();ifDraw();
}
// O card aberto na tela mostra o que o CRM tinha antes: relê a Central depois de uma gravação por trás, se não houver nada digitado.
function ifCardStale(k){
 setTimeout(()=>{try{
  const d=drawer();if(!d||String(window.crm360CenterState?.oppId)!==k||!noDraft(d))return;
  const n=rescheduleNative(d,{id:k},true);if(rescheduleFormClean(n,d))n.api.reloadCenterShell();
 }catch{}},400);
}
// ---------- Pedidos novos na fila ----------
const ifRule=()=>({me:ME_ID,ownerTag:SAN_OWNER_TAG});
// list = cards {id,p,nome}; make devolve o pedido de cada um. Mesma regra das outras ações: um cliente grava na hora; em lote, 6 s para desfazer.
function ifPut(list,make,text){
 jnCommit();
 const issue=compatibilityProblem();if(issue&&!/^Aguardando/.test(issue))throw Error(issue);
 const busy=new Set(jnQueue().map(j=>j.id)),all=cadAll(),items=[],bad=[];
 for(const c of list){
  try{
   if(busy.has(c.id))throw Error('ainda está gravando');
   if(cardBlocked(c.p,c.id))throw Error('tem uma gravação antiga para conferir');
   ifNames.set(c.id,c.nome);
   items.push({id:c.id,p:c.p,next:all[c.p]?.[c.id],job:{jid:Date.now().toString(36)+'-'+c.id+'-'+Math.random().toString(36).slice(2,7),p:c.p,id:c.id,ch:'note',note:'',date:'',time:'',key:'',outcome:'',st:'fila',base:null,sent:0,owner:c.ownerId,...make(c)}});
  }catch(e){bad.push(c.nome+' '+e.message);}
 }
 if(!items.length)throw Error(bad[0]?bad[0]+'.':'Nada para fazer.');
 jnHold(items);
 jnView.msg=(items.length===1?items[0].id&&jnName(items[0].id):items.length+' clientes')+': '+text+'.'+(bad.length?' Ficou de fora: '+bad.slice(0,2).join('; ')+(bad.length>2?' e mais '+(bad.length-2):'')+'.':'');
 if(items.length===1)jnCommit();else jnDraw();
}
const ifReload=status=>jnStop([401,419].includes(status)?'A sessão do CRM expirou.':'O CRM recusou a gravação'+(status?' (HTTP '+status+')':'')+'.',{pause:true,reload:true});
const ifWhy=jnWhy;
let ifReasons={at:0,list:[]}; // motivos de perda como o CRM mostrou por último
const ifReasonIn=(list,R)=>(Array.isArray(list)?list:[]).some(r=>String(r?.id)===R.id&&plFold(r.name)===plFold(R.name));
async function ifLose(job,step){
 const R=job.reason,at=o=>plState(o,{k:job.id,p:job.p,name:R.name});
 // Em lote, a leitura em bloco e a lista de motivos já conferida valem por um card inteiro.
 step('conferindo');let c=jnPreCard(job),b=null;
 if(!c||Date.now()-ifReasons.at>6e5||!ifReasonIn(ifReasons.list,R)){b=await plLoad(job.id,job.p);c=b.opportunity;ifReasons={at:Date.now(),list:b.loss_reasons};}
 const state=at(c),seen=job.before||{mine:id(c.owner_id)===ME_ID,stageName:''};
 if(state==='lost')return {card:c,json:null,before:seen};
 if(state==='reason')throw jnStop(job.sent?'O CRM marcou como perdido com outro motivo. Confira o card.':'O card já estava perdido, com outro motivo.');
 if(state!=='open')throw jnStop('O card já foi encerrado no CRM.');
 if(job.sent)jnDoubt(job);
 const before=plBefore(b?plFromLoad(b):c,{k:job.id,p:job.p,me:ME_ID});
 if(before.reason)throw jnStop(before.reason);
 if(before.owner!==(job.owner||''))throw jnStop('O card mudou de responsável no CRM. Descarte e refaça.');
 if(b&&b.permissions?.mark_lost!==true)throw jnStop('Sua conta não tem permissão para marcar perdido neste card.');
 if(!ifReasonIn(ifReasons.list,R))throw jnStop('A lista de motivos do CRM mudou. Nada foi gravado.');
 const now=new Date(),time=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0');
 step('gravando');if(!job.idem)jnJobSet(job,{idem:jnKey(job.id)});
 const res=await crmPost(CRM_CENTER+'mark_lost/'+job.id,plFields({lock:before.lock,reason:R,note:'',date:followDate(0,now),time,owner:before.mine?ME_ID:before.closer,cancel:true,key:job.idem}),
  ()=>jnJobSet(job,{sent:Date.now(),before:{mine:before.mine,stageName:before.stageName}}));
 // A resposta traz o card já perdido, com o motivo: é a prova. Sem isso, relê.
 const back=jnCardOf(res.json);if(res.reply==='ok'&&at(back)==='lost')return {card:back,json:res.json,before};
 step('conferindo');
 const x={id:job.id,sent:{name:R.name}};
 // Card de outra pessoa recusado e ainda aberto: falta de permissão, não sessão vencida. Os outros iguais param junto.
 if(res.status===403&&!before.mine&&(await plSettle(job.p,x,[0])).state==='open'){
  const text='O CRM não deixa a sua conta perder card de outra pessoa. O card continua aberto.';
  for(const j of jnQueue())if(j.how==='perder'&&j.owner!==ME_ID&&j.jid!==job.jid)jnJobSet(j,{st:'erro',err:text});
  jnJobSet(job,{sent:0});throw jnStop(text);
 }
 if(res.reply==='reload'){jnJobSet(job,{sent:0});throw ifReload(res.status);}
 if(res.status===429)jnRefused(job,429);
 const refused=res.reply==='refused'||res.status===409,got=await plSettle(job.p,x,refused?[0]:[0,1500,3000,6000]);
 if(got.state==='lost')return {card:got.card,json:res.json,before};
 if(got.state==='reason')throw jnStop('O CRM marcou como perdido com outro motivo. Confira o card.');
 if(refused&&got.state==='open'){jnJobSet(job,{sent:0});throw jnStop('O CRM não aceitou'+(ifWhy(res.json)||(res.status===409?': o card mudou':''))+'. O card continua aberto.');}
 jnPre.clear();throw jnStop('O CRM ainda não mostra a perda.',{lost:true});
}
// Tag, responsável e etapa. Cada passo confere o card e refaz a conta do que falta, então repetir depois de uma queda é seguro. Quando a resposta do CRM já
// mostra o card como ficou, ela é a conferência; sem ela, relê. Trocar de responsável muda as permissões: aí relê, a não ser que seja o último passo.
async function ifChange(job,step){
 const live=async()=>{try{return await sanReadRetry(job.id,job.p);}catch(e){if(e.rbPause)throw ifReload(traffic.snapshot().reload);throw e;}};
 let prev=null,base=null,json=null,now=null,sure=false;
 for(let n=0;n<6;n++){
  if(!sure){step('conferindo');now=await live();}
  if(sure)sure=false;
  else if(prev){
   for(const ms of [1500,3000,6000]){if(sanEqual(now.view,prev.after))break;await wait(ms);now=await live();}
   if(!sanEqual(now.view,prev.after))throw jnStop('O CRM ainda não mostra a alteração.',{lost:true});
   const f=prev.kind==='owner'&&sanFieldChanged(base,now.opp,SAN_KEEP);if(f)throw jnStop('O campo "'+f+'" mudou junto com o responsável. Confira o card.');
  }else if(!job.sent&&now.view.owner!==job.owner)throw jnStop('O card mudou de responsável no CRM. Descarte e refaça.');
  const todo=ifSteps(now.view,job.opt,ifRule());if(!todo.length)return {view:now.view,json};
  prev=todo[0];base=now.opp;const [url,fields]=sanStepRequest(now,prev,job.id);
  step('gravando');const res=await crmPost(url,fields,()=>jnJobSet(job,{sent:Date.now()}));json=res.json;
  if(res.reply==='reload'){jnJobSet(job,{sent:0});throw ifReload(res.status);}
  if(res.reply==='refused')throw jnStop('O CRM não aceitou a alteração'+ifWhy(res.json)+'.');
  const after=res.reply==='ok'&&sanFromReply(now,prev,jnCardOf(res.json));
  if(after&&(prev.kind!=='owner'||!ifSteps(after.view,job.opt,ifRule()).length)){now=after;sure=true;}
 }
 throw jnStop('O CRM não concluiu a alteração. Confira o card.');
}
function ifFinish(job,got){
 const k=job.id,p=job.p;
 if(job.how==='perder'){plAfter(p,{id:k,before:got.before,sent:{name:job.reason.name,other:job.reason.other,note:''}},got.card,got.json);jnJobDrop(job.jid);ifGone(k);jnTell('card',{k,lost:true});return;}
 const v=got.view,was=jnInfo.get(k)||ifBoards[p]?.cards.get(k)||(ifLoose?.c.id===k?{...ifLoose.c}:null);
 ifOwnerNow={k,owner:v.owner,boot:window.crm360CenterState?.bootstrap};
 const now={ownerId:v.owner,tags:v.tags,stage:v.stageName,stageId:v.stage};
 const card=jnCardOf(got.json),had=jnCards()[k],u=jnListSign(card);
 jnJobDrop(job.jid);ifMoved(k,was,now);rbBoardCard(k,got.json);jnTell('card',{k,was,now,card});
 // Mudou o card, não o histórico: a marca nova da lista entra no que já foi lido, e a próxima leitura não abre o card à toa.
 if(u&&had?.sig&&jnCards()[k]===had&&blockSign(card)===had.sig){jnPutCard(k,{...had,u});jnSaveCards();}
 // Passou a ser seu: falta o histórico dele.
 if(v.owner===ME_ID&&!jnCards()[k]){jnTimeline(k).then(r=>{jnStore(p,k,r);jnSaveCards();ifDraw();}).catch(e=>fault('interface','assumir','historico','operacional',e,{recoverable:true}));}
}
// 0.11.0.0: a janela nova do Gerenciador, conforme a prévia aprovada pelo Caio em 24/12/2026. Quatro abas (Hoje, Clientes, Cadência,
// Resultados) e Ajustes no ícone. Marcar cards, na lista ou no Kanban, mostra o que dá para fazer com eles. Nada aqui envia mensagem a cliente.
// O painel antigo continua no script: em Ajustes, "Voltar ao painel antigo" traz ele de volta neste navegador.
const IF_KEY='sphubs-interface-v1',IF_W=410,IF_BAR=44,IF_LIST=150;
const ifSaved=read(localStorage,IF_KEY)||{};
const ifV={mode:ifSaved.mode==='antiga'?'antiga':'nova',dock:ifSaved.dock==='left'?'left':'right',pos:ifSaved.pos&&Number.isFinite(ifSaved.pos.x)&&Number.isFinite(ifSaved.pos.y)?ifSaved.pos:null,min:ifSaved.min===true||!/\/crm_kanban360\/kanban/.test(location.pathname),
 tab:'hoje',p:'',q:'',f:{dono:ME_ID,tag:'',etapa:'',comp:'',tempo:null},cad:'hoje',per:'mes',sheet:null,limit:IF_LIST,msg:'',until:0,done:0,auto:false,round:null,undo:null,listen:0,sig:''};
let ifUI=null,ifTimer=0,ifDrag=null;
const ifOwnMarks=new Set(); // marcas do funil que não está no Kanban da tela
const ifOn=()=>ifV.mode==='nova';
function ifSave(){try{localStorage.setItem(IF_KEY,JSON.stringify({mode:ifV.mode,dock:ifV.dock,pos:ifV.pos,min:ifV.min}));}catch{}}
const ifMarks=()=>ifV.p===activePipeline()&&boardPid===ifV.p?boardSelection:ifOwnMarks;
const ifS=(n,a,b)=>n+' '+(n===1?a:b);
const IF_LEFT=['25','136','24','31']; // Amanda, Juliana, Thiago e Delmar não atendem mais (Caio, 24/12/2026)
const ifWho=k=>k===ME_ID?ME_SHORT:k?ffOwnerName(k):'Sem responsável';
const ifWeek=d=>['dom','seg','ter','qua','qui','sex','sáb'][new Date(d+'T12:00:00').getDay()];
const ifGap=(a,b)=>Math.round((new Date(a+'T12:00:00')-new Date(b+'T12:00:00'))/864e5);
function ifWhen(day){
 if(!day)return 'Sem compromisso';const n=ifGap(day,followDate(0));
 return n<0?'Atrasado '+ifS(-n,'dia','dias'):n===0?'Hoje':n===1?'Amanhã':'Dia '+dm(day);
}
// ---------- Dados da tela ----------
// Um card como a tela mostra: o que está gravado, na fila ou esperando o Desfazer. null = está saindo (perdido na fila).
function ifCardOf(c,mine,{all,queue,held}){
 const job=queue.get(c.id),pend=held.get(c.id),wait=pend?.job;if(wait?.how==='perder'||job?.how==='perder'&&job.st!=='erro')return null;
 const r=mine?jnRow(c.id,all,queue,held):null,own=mine?jnCards()[c.id]:null,due=wait?.date||job?.st!=='erro'&&job?.date||(own?own.pend[0]?.due:c.due)||'',day=due.slice(0,10);
 return {...c,r,mine,job,wait:!!pend,day,late:!!day&&day<followDate(0),s:r?.s||null,P:r?.P||null,kind:r?.kind||'fora'};
}
const ifCtx=()=>({all:cadAll(),queue:jnJobs(),held:jnHeld()});
// Um retrato por desenho, com os cards do funil.
function ifSnap(p=ifV.p){
 const x=ifCtx(),out=new Map(),add=(c,mine)=>{const v=ifCardOf(c,mine,x);if(v)out.set(c.id,v);};
 for(const c of jnInfo.values())if(c.p===p)add(c,true);
 const board=ifBoards[p];
 if(board)for(const c of board.cards.values())if(!out.has(c.id)&&(c.ownerId!==ME_ID||!jnRead.complete))add(c,c.ownerId===ME_ID);
 return out;
}
// Só um card, sem montar o retrato do funil inteiro (com o card aberto isto roda 2 ou 3 vezes por segundo).
function ifOne(k,p=ifV.p){
 const own=jnInfo.get(k),b=ifBoards[p]?.cards.get(k),x=ifCtx();
 return own?.p===p&&ifCardOf(own,true,x)||b&&(b.ownerId!==ME_ID||!jnRead.complete)&&ifCardOf(b,b.ownerId===ME_ID,x)||null;
}
function ifFind(k,snap,p){
 const c=(snap?snap.get(k):ifOne(k,p))||ifLooseGet(k);if(c)return c;
 const a=liveMarkMap().get(k);return {id:k,p:ifV.p,nome:ifNames.get(k)||norm(a?.querySelector('a.crm360-card-title')?.textContent)||'Card #'+k,stage:'',ownerId:'',tags:null,day:'',kind:'fora',unread:true};
}
const ifTagText=c=>c.tags===null||c.tags===undefined?'':c.tags.length?'tag '+c.tags.map(t=>sanTagCatalog[t]||'nº '+t).join(', '):'sem tag';
const ifMyTag=()=>SAN_OWNER_TAG[ME_ID];
const ifByDay=(a,b)=>(a.day||'9')<(b.day||'9')?-1:(a.day||'9')>(b.day||'9')?1:+b.id-+a.id;
const ifByCad=(a,b)=>(a.s?.next||'').localeCompare(b.s?.next||'')||(b.s?.n||0)-(a.s?.n||0)||+b.id-+a.id;
function ifMatch(c){
 const f=ifV.f,q=fold(ifV.q),today=followDate(0);
 if(q)return fold(c.nome+' '+(c.sub||'')+' '+c.id).includes(q);
 return (!f.dono||(f.dono==='livre'?!c.ownerId:c.ownerId===f.dono))&&(!f.tag||(c.tags!=null&&(f.tag==='nenhuma'?!c.tags.length:f.tag==='sem'?!c.tags.includes(ifMyTag()):c.tags.includes(f.tag))))&&(!f.etapa||c.stageId===f.etapa)&&
  (!f.comp||(f.comp==='atrasado'?c.late:f.comp==='sem'?!c.day:f.comp==='hoje'?c.day===today:c.day>today))&&(!f.tempo?.ids||f.tempo.ids.has(c.id));
}
const ifFresh=c=>c.p==='2'&&c.mine&&c.kind==='fora'&&!c.s&&!c.day&&c.tags!=null&&!c.tags.length&&!c.job&&!c.wait;
// Sugestão de perdido: terminou todas as tentativas, ou passou das tentativas e dos dias escolhidos em Ajustes.
function ifHopeless(c){const s=c.s;if(!s||s.st!=='ativa'||c.job||c.wait)return false;const L=profiles[c.p];return c.kind==='fim'&&s.next<=followDate(0)||s.n>=L.attempts&&ifGap(followDate(0),s.start)>=L.days;}
const ifRenewDue=()=>new Map((driveBatch?.results||[]).filter(x=>x.due).map(x=>[x.k,x]));
// ---------- Aviso, Desfazer e desenho ----------
function ifSay(t,ms=5000){ifV.msg=t;ifV.until=Date.now()+ms;ifFoot();}
let ifSeen='';
function ifFoot(){
 const u=ifUI;if(!u||!ifOn())return;
 if(jnView.msg!==ifSeen){
  ifSeen=jnView.msg;
  // Vários cards gravando: um aviso no fim, não um por card.
  if(/gravado e conferido no CRM\.$/.test(ifSeen)){ifV.done++;if(!jnQueue().some(j=>j.st!=='erro')){ifV.msg=ifV.done===1?ifSeen:'Gravado no CRM: '+ifV.done+' clientes.';ifV.until=Date.now()+5000;ifV.done=0;}}
  else{ifV.msg=ifSeen;ifV.until=Date.now()+(jnPending?JN_UNDO_MS:5000);}
 }
 const q=jnQueue(),err=q.filter(j=>j.st==='erro').length,n=q.length-err,cur=q.find(j=>j.jid===jnRun.job),toast=Date.now()<ifV.until||!!jnPending;
 u.toast.hidden=!toast;ifText(u.toastText,ifV.msg);u.undo.hidden=!jnPending;
 let t='',go='',fn=null;
 if(jnRun.pause&&n){t=jnRun.pause+' Nada se perdeu: '+ifS(n,'gravação espera.','gravações esperam.');go=jnRun.reload?'Recarregar e continuar':'Continuar';fn=()=>{if(jnRun.reload){jnRun.leaving=true;location.reload();}else jnWork();};}
 else if(cur)t='Gravando '+jnName(cur.id)+(n>1?', faltam '+(n-1):'')+'…';
 else if(n)t=ifS(n,'gravação','gravações')+' na fila'+(jnRun.step?', '+jnRun.step:'')+'…';
 if(!fn&&err){t+=(t?' ':'')+ifS(err,'gravação precisa','gravações precisam')+' de conferência.';go='Ver';fn=()=>ifOpen({k:'conferir'});}
 u.strip.hidden=!t;ifText(u.stripText,t);u.stripGo.hidden=!go;ifText(u.stripGo,go);u.stripFn=fn;
 const R=ifV.round;u.round.hidden=!R;if(R)ifText(u.roundText,'Atendendo '+(R.i+1)+' de '+R.ids.length+': '+(ifNames.get(R.ids[R.i])||'card #'+R.ids[R.i]));
 const last=R&&R.i+1>=R.ids.length;ifText(u.roundNext,last?'Terminar':'Próximo card');
 const marks=ifMarks().size;u.bar.hidden=!marks||!!ifV.sheet||toast;
 if(!u.bar.hidden)ifBar();
 ifLayout();
}
const ifText=(e,t)=>{if(e.textContent!==t)e.textContent=t;};
function ifDraw(){if(!ifUI||!ifOn())return;clearTimeout(ifTimer);ifTimer=setTimeout(ifDrawNow,40);}
function ifDrawNow(){
 clearTimeout(ifTimer);const u=ifUI;if(!u||!ifOn())return;
 try{
  ifFoot();
  if(!ifV.min){
   for(const [k,b] of u.tabs)b.className='nav'+(ifV.tab===k?' on':'');
   ifText(u.title,{hoje:'Hoje, '+dm(followDate(0)),clientes:'Clientes',cadencia:'Cadência',resultados:'Resultados',ajustes:'Ajustes'}[ifV.tab]);ifText(u.funil,ifV.p==='2'?'Renovações':'Comercial');
   ifText(u.read,jnRead.running?jnRead.text||'Lendo seus clientes no CRM…':ifRead.busy?'Lendo os cards de todos…':jnRead.error||ifRead.error?'Leitura parou: '+(jnRead.error||ifRead.error)+(ifV.again?' Tento de novo às '+new Date(ifV.again).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})+'.':''):jnRead.at?'Lido às '+new Date(jnRead.at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):'');
   ifText(u.reload,jnRead.running?'Parar':'Atualizar');
   const a=ifUI.sh.activeElement,fk=a?.dataset?.fk||'',sel=a&&a.type==='search'?[a.selectionStart,a.selectionEnd]:null,top=u.main.scrollTop;
   u.main.replaceChildren();({hoje:ifHoje,clientes:ifClientes,cadencia:ifCadencia,resultados:ifResultados,ajustes:ifAjustes})[ifV.tab](u.main);
   u.main.scrollTop=top;
   if(fk){const e=[...u.main.querySelectorAll('[data-fk]')].find(e=>e.dataset.fk===fk);if(e){e.focus({preventScroll:true});if(sel)e.setSelectionRange(...sel);}}
  }
  ifCardDraw();
 }catch(e){fault('interface','tela','desenhar','visual',e);ifText(u.toastText,'Falha ao montar a tela: '+e.message);u.toast.hidden=false;}
}
// ---------- Peças ----------
function ifB(parent,t,fn,cls='sec',fk=''){const x=el('button',t,parent,cls);x.type='button';if(fk)x.dataset.fk=fk;x.onclick=async()=>{try{await fn();}catch(e){ifSay(e.message);}};return x;}
function ifChip(parent,t,on,fn){const x=ifB(parent,t,fn,'chip'+(on?' on':''));x.setAttribute('aria-pressed',String(!!on));return x;}
const ifWrap=parent=>el('div',undefined,parent,'wrap');
function ifTick(parent,c){const on=ifMarks().has(c.id),x=ifB(parent,'',()=>ifMark([c.id],!on),'tick'+(on?' on':''),'t'+c.id);el('i','✓',x);x.setAttribute('aria-pressed',String(on));x.setAttribute('aria-label',(on?'Desmarcar ':'Marcar ')+c.nome);return x;}
function ifMark(ids,on){
 const m=ifMarks();if(on&&new Set([...m,...ids]).size>BOARD_MAX)throw Error('O limite é de '+BOARD_MAX+' clientes marcados.');
 for(const k of ids)on?m.add(k):m.delete(k);
 if(m===boardSelection)try{syncBoardMarks();}catch{}ifDrawNow();
}
function ifClear(){ifMarks().clear();ifOwnMarks.clear();try{syncBoardMarks();}catch{}}
function ifBarDots(parent,c){const d=el('div',undefined,parent,'dots');d.setAttribute('aria-hidden','true');for(let i=0;i<c.P.passos.length;i++)el('span',undefined,d,'dot'+(i<c.s.n?' ok':i===c.s.n&&c.s.st==='ativa'?' now':''));return d;}
function ifStep(c){
 if(c.kind==='lendo')return 'Lendo a cadência no CRM…';if(!c.s||c.kind==='fora')return 'Fora da cadência';if(c.kind==='conv')return 'Respondeu, em conversa';
 const total=c.P.passos.length;return c.s.n>=total?'As '+total+' tentativas foram feitas':(c.s.n+1)+'ª de '+total+': '+(c.P.nomes?.[c.s.n]||c.P.passos[c.s.n][3]);
}
const ifBusyText=c=>c.job?.st==='erro'?'Não gravou: '+(c.job.err||'confira'):c.wait?'Esperando para gravar':c.job?c.job.jid===jnRun.job?'Gravando…':'Na fila para gravar':'';
// ---------- Ações ----------
function ifKeep(){ifV.undo={ids:[...ifMarks()],own:ifMarks()===ifOwnMarks};}
function ifDone(){ifClear();ifCloseSheet();ifDrawNow();}
function ifAct(ids,name,opt={},opts={}){ifKeep();if(jnAct(ids,name,opt,opts))ifDone();else ifDrawNow();}
function ifUndo(){const u=ifV.undo;jnUndo();if(u?.ids.length){const m=u.own?ifOwnMarks:ifMarks();for(const k of u.ids)m.add(k);try{syncBoardMarks();}catch{}}ifV.undo=null;ifDrawNow();}
function ifSend(list,make,text){ifKeep();ifPut(list,make,text);ifDone();}
// Por que um card não pode receber nota ou compromisso pela sua conta.
function ifWhyNot(c){return c.unread?'ainda não foi lido no CRM':!c.mine?'é de '+ifWho(c.ownerId):c.wait?'está esperando para gravar':jnBlock(c.r||{job:c.job,c:jnCards()[c.id]});}
function ifSplit(ids,why){const snap=ifSnap(),ok=[],out=[];for(const k of ids){const c=ifFind(k,snap),w=why(c);if(w)out.push([c,w]);else ok.push(c);}return {ok,out};}
// Retorno padrão de quem está fora da cadência. É só a sugestão que abre preenchida; a data e a hora se mudam antes de gravar.
const IF_RET_KEY='sphubs-retorno-padrao-v1';
function ifRet(){const v=read(localStorage,IF_RET_KEY),n=Number(v.dias);return {dias:Number.isInteger(n)&&n>=1&&n<=60?n:5,hora:/^([01]\d|2[0-3]):[0-5]\d$/.test(v.hora)?v.hora:'09:00'};}
const ifRetTime=(date,prefer)=>jnFreeTime(date,jnUsed(),prefer||ifRet().hora)||prefer||ifRet().hora;
function ifGuess(c){const s=fold(c.stage||'');return s.includes('ass')&&s.includes('pag')?'assinatura':c.s?.c==='proposta'||s.includes('negocia')?'proposta':c.p==='2'?'renovacao':c.s?.n?'ligacao':'contato';}
function ifStart(ids){const cs=ids.map(k=>ifFind(k)),one=cs.length===1?cs[0]:null;ifOpen({k:'cadencia',ids,pick:{c:cs.every(c=>c.p==='2')?'renovacao':cs.every(c=>/novo lead/.test(fold(c.stage)))?'novo':'proposta',n:0,day:''}});if(one)ifLast(one);}
// Último contato do histórico, para sugerir a tentativa já feita. Só leitura.
async function ifLast(c){
 const x=ifV.sheet;x.note='Lendo o último contato…';ifSheet();
 try{const day=jnLastContact(await jnTimeline(c.id,'due'));if(day&&x.pick.c==='renovacao')Object.assign(x.pick,{n:1,day});x.last=day;x.note=day?'Último contato no histórico: '+dm(day)+'.':'Nenhum contato no histórico.';}
 catch(e){x.note='Não consegui ler o histórico: '+e.message;}
 if(ifV.sheet===x)ifSheet();
}
async function ifInclude(ids,pick){
 const {c,n,day}=pick;if(ids.length===1){ifAct(ids,'incluir',{c,n,day});return;}
 if(!n&&c!=='renovacao'){ifAct(ids,'incluir',{c});return;}
 // Vários: a data da última tentativa vem do histórico de cada um. Na Renovação, quem já teve contato entra com a abertura feita.
 const opts={},bad=[],x=ifV.sheet;if(x.busy)return;x.busy=true;
 try{for(let i=0;i<ids.length;i+=JN_GROUP){x.note='Lendo o último contato: '+i+' de '+ids.length+'…';ifSheet();const ks=ids.slice(i,i+JN_GROUP);(await jnTimelines(ks)).forEach((g,j)=>{if(g.status!=='fulfilled'){bad.push(ks[j]);return;}const d=jnLastContact(g.value);opts[ks[j]]=d?{n:Math.max(1,n),day:d}:{};});if(ifV.sheet!==x)return;}}
 catch(e){x.note='Não incluí ninguém: '+e.message;return;}finally{x.busy=false;if(ifV.sheet===x)ifSheet();}
 const ok=ids.filter(k=>opts[k]);if(!ok.length)throw Error('Não consegui ler o histórico. Nada foi incluído.');
 ifAct(ok,'incluir',{c},opts);if(bad.length)jnSay(jnView.msg+' Sem leitura do histórico, ficaram de fora: '+bad.map(jnName).slice(0,3).join('; ')+(bad.length>3?' e mais '+(bad.length-3):'')+'.');
}
async function ifCloseCard(){
 const d=drawer();if(!d)return;if(!noDraft(d))throw Error('Há um texto não salvo no card aberto. Salve ou apague antes.');
 const x=one('header .crm360-occ-close[data-crm360-close-opportunity-center]',d);if(!x)throw Error('Feche o card aberto primeiro.');x.click();
 for(let i=0;i<80&&drawer();i++)await wait(100);if(drawer())throw Error('O CRM não fechou o card aberto. Feche e tente de novo.');
}
async function ifOpenCard(k,p){
 p=p||ifFind(k).p;const d=drawer(),blocked='O Chrome bloqueou a nova aba. Permita pop-ups do CRM e tente de novo.';
 if(d){if(drawerIdentity(d)[0]===k){ifCloseSheet();return;}await ifCloseCard();}
 ifCloseSheet();const a=activePipeline()===p?liveCard({id:k}):null;if(a){a.click();return;}
 // Card que o Kanban da tela não carregou: abre em outra aba, sem perder o lugar.
 if(!window.open('/admin/crm_kanban360/kanban?pipeline_id='+p+'&opportunity_id='+k,'_blank'))throw Error(blocked);
}
async function ifRoundGo(i){const R=ifV.round;if(!R)return;if(i>=R.ids.length){ifV.round=null;ifSay('Você passou por todos os marcados.');ifDrawNow();return;}await ifOpenCard(R.ids[i],R.p);R.i=i;ifDrawNow();}
// Tudo o que dá para fazer com um cliente: igual na lista, no Hoje e dentro do card.
function ifGroups(c){
 const k=[c.id],act=(n,o)=>()=>ifAct(k,n,o),to=(s,pick={})=>()=>ifOpen({k:s,ids:k,pick}),R=res=>to('retorno',{res}),live=c.s?.st==='ativa'&&c.s.n<c.P.passos.length;
 const actions=[['Mensagem pronta',()=>ifMessage(c)],['Reagendar',to('reagendar')],['Tag e responsável',to('tag')],['Mudar etapa',to('etapa')],['Perdido',to('perdido')]];
 if(!c.mine)return [['Ações',actions.filter(x=>x[0]!=='Reagendar'&&x[0]!=='Mudar etapa')]];
 if(!c.s||c.s.st!=='ativa')actions.splice(2,0,['Pôr na cadência',()=>ifStart(k)]);
 const out=[['O que aconteceu',live?[['Não respondeu',act('nao')],['Respondeu',act('resp')],['Proposta enviada',act('proposta')],['Ligação feita',act('ligacao')]]:[['Em negociação',R('negociacao')],['Proposta enviada',R('proposta')],['Cobrei assinatura',R('assinatura')],['Cobrei pagamento',R('pagamento')],['Pediu para falar depois',to('reagendar')]]],['Ações',actions]];
 if(c.s?.st==='ativa')out.push(['Cadência',[...(c.s.n?[['Voltar uma tentativa',act('etapa',{i:Math.min(c.s.n,c.P.passos.length)-1})]]:[]),['Recomeçar do início',act('inicio')],['Tirar da cadência',act('fora')]]]);
 else if(c.kind==='conv')out.push(['Cadência',[['Voltar à cadência',act('voltar')]]]);
 return out;
}
function ifGroupsDraw(parent,c,cls='chip'){const off=!!c.job||c.wait;for(const [name,opts] of ifGroups(c)){const g=el('div',undefined,parent,'grp');el('div',name,g,'gn');const w=ifWrap(g);for(const [t,fn] of opts){const x=ifB(w,t,fn,cls);x.disabled=off&&t!=='Mensagem pronta';}}}
function ifMessage(c){const m=ifGuess(c);ifOpen({k:'msg',ids:[c.id],pick:{m},body:CARD_TEMPLATES[m][1]});}
// ---------- Abas ----------
function ifHoje(m){
 const snap=ifSnap(),all=[...snap.values()],mine=all.filter(c=>c.mine),free=c=>!c.job&&!c.wait,due=mine.filter(c=>c.kind==='hoje'&&free(c)).sort(ifByCad),next=due[0];
 const issue=ifIssue();if(issue)el('p',issue,m,'note');
 if(next){
  const h=el('div',undefined,m,'hero');el('div','Próximo cliente, '+ifS(due.length,'para hoje','para hoje'),h,'soft');el('div',next.nome,h,'big');el('div',ifStep(next)+(next.s.next<followDate(0)?'. '+ifWhen(next.s.next):''),h);
  const g=el('div',undefined,h,'two');ifB(g,'Não respondeu',()=>ifAct([next.id],'nao'),'sec','hn');ifB(g,'Respondeu',()=>ifAct([next.id],'resp'),'sec','hr');
  const l=el('div',undefined,h,'links');ifB(l,'Mensagem pronta',()=>ifMessage(next),'lk');ifB(l,'Abrir card',()=>ifOpenCard(next.id,next.p),'lk');ifB(l,'Mais opções',()=>ifOpen({k:'cliente',ids:[next.id]}),'lk');
 }else if(jnRead.complete&&!jnRead.running)el('p','Nenhuma tentativa para hoje.',m,'calm');
 const news=mine.filter(ifFresh);
 if(news.length){
  const info=ifRenewDue(),order=x=>{const a=info.get(x.id)?.age;return a==null?1e6:a<0?1e3-a:a;};news.sort((a,b)=>order(a)-order(b)||+b.id-+a.id);
  const h=el('div',undefined,m,'hd');el('h2','Renovações para começar ('+news.length+')',h);ifB(h,'Começar todas',()=>ifStart(news.map(c=>c.id)));
  for(const c of news.slice(0,ifV.more?news.length:4)){const r=el('div',undefined,m,'row'),x=info.get(c.id),b=ifB(r,'',()=>ifOpen({k:'cliente',ids:[c.id]}),'nm');el('strong',c.nome,b);el('small',x?x.due:c.valor||'Sem tag e sem compromisso',b,x?.age>0?'late':'');ifB(r,'Começar',()=>ifStart([c.id]));}
  const w=ifWrap(m);if(news.length>4)ifB(w,ifV.more?'Mostrar menos':'Ver todas as '+news.length,()=>{ifV.more=!ifV.more;ifDrawNow();});
  if(activePipeline()==='2'&&!driveBatch?.ready)ifB(w,driveBusy?'Parar de ler vencimentos':'Ver quando cada contrato vence',()=>{if(driveBusy){renewStop.click();return;}ifV.listen=Date.now()+6e5;renewRun('sync',!!(driveBatch&&!driveBatch.ready));ifDrawNow();});
  if(driveBusy)el('p',renewProgress.textContent||renewNote.textContent,m,'mut');
 }
 el('h2','Para resolver',m);
 const fora=c=>!c.s||c.s.st!=='ativa',late=mine.filter(c=>fora(c)&&c.late&&free(c)),none=mine.filter(c=>fora(c)&&c.kind!=='lendo'&&!c.day&&free(c)&&!ifFresh(c)),noTag=mine.filter(c=>ifMyTag()&&c.tags!=null&&!c.tags.includes(ifMyTag())&&free(c)&&!ifFresh(c)),end=mine.filter(ifHopeless),gone=all.filter(c=>IF_LEFT.includes(c.ownerId)&&free(c)),check=ifChecks();
 let n=0;const task=(q,a,b,does,go,cls='')=>{if(!q)return;n++;const r=ifB(m,'',go,'row');el('strong',String(q),r,'num '+cls);const t=el('span',undefined,r,'nm');el('strong',q===1?a:b,t);el('small',does,t);el('span','›',r,'go1');};
 const ids=l=>l.map(c=>c.id),mark=(l,open)=>()=>{ifClear();ifMark(ids(l),true);open();};
 task(late.length,'compromisso atrasado','compromissos atrasados','Escolher a nova data de todos',mark(late,()=>ifOpen({k:'reagendar',ids:ids(late)})),'late');
 task(none.length,'cliente sem compromisso','clientes sem compromisso','Pôr na cadência',mark(none,()=>ifStart(ids(none))));
 task(noTag.length,'cliente sem a sua tag','clientes sem a sua tag','Colocar a tag em todos',mark(noTag,()=>ifOpen({k:'tag',ids:ids(noTag),pick:{tag:'sync'}})));
 task(end.length,'cliente sem retorno','clientes sem retorno','Já fizeram as tentativas. Conferir e marcar como perdidos',mark(end,()=>ifOpen({k:'perdido',ids:ids(end),pick:{motivo:'4'}})));
 task(gone.length,'card de quem saiu','cards de quem saiu','Conferir e marcar como perdidos',mark(gone,()=>ifOpen({k:'perdido',ids:ids(gone)})));
 task(monState.groups.length,'pagamento novo','pagamentos novos','Conferir a venda',()=>ifTab('resultados'));
 task(check.length,'gravação para conferir','gravações para conferir','O CRM não confirmou',()=>ifOpen({k:'conferir'}),'late');
 if(!n)el('p',jnRead.complete?'Tudo resolvido por hoje.':jnRead.running?'Lendo seus clientes no CRM…':'Toque em Atualizar para ler seus clientes.',m);
}
function ifRow(m,c){
 const r=el('div',undefined,m,'row tight');ifTick(r,c);const b=ifB(r,'',()=>ifOpen({k:'cliente',ids:[c.id]}),'nm','n'+c.id);el('strong',c.nome,b);el('small',ifBusyText(c)||[ifWho(c.ownerId),c.stage,ifTagText(c)].filter(Boolean).join(', '),b,c.job?.st==='erro'?'late':'');
 el('span',ifWhen(c.day),r,'when'+(c.late?' late':''));
}
const IF_COMP={atrasado:'Atrasado',hoje:'Hoje',sem:'Sem compromisso',dia:'Nos próximos dias'};
function ifFilterText(k){
 const f=ifV.f;return k==='dono'?f.dono?f.dono==='livre'?'Sem responsável':ifWho(f.dono):'De todos':k==='tag'?f.tag?{nenhuma:'Sem tag',sem:'Sem a minha tag'}[f.tag]||'Tag '+(sanTagCatalog[f.tag]||f.tag):'Tag':k==='etapa'?f.etapa?ifStages().find(s=>s.id===f.etapa)?.name||'Etapa':'Etapa':k==='comp'?IF_COMP[f.comp]||'Compromisso':
  f.tempo?(f.tempo.kind==='etapa'?'Na etapa ':'No funil ')+(f.tempo.max==null?'há '+f.tempo.days+' dias ou mais':'de '+f.tempo.days+' a '+f.tempo.max+' dias'):'Tempo';
}
const ifStages=(p=ifV.p)=>ifBoards[p]?.stages.length?ifBoards[p].stages:(DS_STAGES[p]||[]).map(([i,name])=>({id:i,name}));
const ifShown=()=>[...ifSnap().values()].filter(ifMatch).sort(ifByDay);
function ifMarkAll(parent,list){
 const m=ifMarks(),on=list.length>0&&list.every(c=>m.has(c.id));if(!list.length)return;
 ifB(parent,on?'Desmarcar todos':'Marcar todos',()=>ifMark(list.map(c=>c.id),!on),'sec','all');
}
function ifClientes(m){
 const s=el('input',undefined,m);s.type='search';s.placeholder='Buscar cliente';s.setAttribute('aria-label','Buscar cliente');s.dataset.fk='q';s.value=ifV.q;s.oninput=()=>{ifV.q=s.value;ifV.limit=IF_LIST;ifDraw();};
 const w=ifWrap(m);for(const k of ['dono','tag','tempo','etapa','comp'])ifChip(w,ifFilterText(k),!!ifV.f[k],()=>ifOpen({k:'f:'+k}));
 const list=ifShown(),h=el('div',undefined,m,'hd line');el('strong',ifS(list.length,'cliente','clientes'),h);ifMarkAll(h,list);
 for(const c of list.slice(0,ifV.limit))ifRow(m,c);
 if(list.length>ifV.limit)ifB(ifWrap(m),'Mostrar mais',()=>{ifV.limit+=IF_LIST;ifDrawNow();});
 if(!list.length)el('p',jnRead.running||ifRead.busy?'Lendo os clientes no CRM…':ifV.q?'Nenhum cliente com esse nome ou número.':'Nenhum cliente com esses filtros.',m);
}
function ifCadencia(m){
 const mine=[...ifSnap().values()].filter(c=>c.mine),L={hoje:mine.filter(c=>c.kind==='hoje'),prox:mine.filter(c=>c.kind==='prox'),conv:mine.filter(c=>c.kind==='conv'),fim:mine.filter(c=>c.kind==='fim'),fora:mine.filter(c=>c.kind==='fora')},w=ifWrap(m);
 for(const [k,t] of [['hoje','Para hoje'],['prox','Próximos'],['conv','Em conversa'],['fim','Terminaram'],['fora','Fora da cadência']])if(L[k].length||!['conv','fim'].includes(k)||ifV.cad===k)ifChip(w,t+' '+L[k].length,ifV.cad===k,()=>{ifV.cad=k;ifV.limit=IF_LIST;ifUI.main.scrollTop=0;ifDrawNow();});
 const list=L[ifV.cad].sort(ifV.cad==='fora'?ifByDay:ifByCad),h=el('div',undefined,m,'hd line');el('strong',ifS(list.length,'cliente','clientes'),h);ifMarkAll(h,list);
 for(const c of list.slice(0,ifV.limit)){
  const r=el('div',undefined,m,'cad'),t=el('div',undefined,r,'row0');ifTick(t,c);const b=ifB(t,'',()=>ifOpen({k:'cliente',ids:[c.id]}),'nm','n'+c.id);el('strong',c.nome,b);el('small',ifBusyText(c)||(c.kind==='fora'?c.stage||'Fora da cadência':ifStep(c)),b,c.job?.st==='erro'?'late':'');
  const day=c.kind==='fora'?c.day:c.kind==='conv'?'':c.s.next;if(c.kind!=='conv')el('span',ifWhen(day),t,'when'+(day&&day<followDate(0)?' late':''));
  if(c.kind!=='fora')ifBarDots(r,c);
  const off=!!c.job||c.wait,g=el('div',undefined,r,'two'),x=(n,fn,id)=>{const y=ifB(g,n,fn,'sec',id+c.id);y.disabled=off;};
  if(c.kind==='hoje'||c.kind==='prox'){x('Não respondeu',()=>ifAct([c.id],'nao'),'x');x('Respondeu',()=>ifAct([c.id],'resp'),'y');}
  else if(c.kind==='conv'){x('Voltar à cadência',()=>ifAct([c.id],'voltar'),'x');x('Mais opções',()=>ifOpen({k:'cliente',ids:[c.id]}),'y');}
  else if(c.kind==='fim'){x('Recomeçar',()=>ifAct([c.id],'inicio'),'x');x('Perdido',()=>ifOpen({k:'perdido',ids:[c.id],pick:{motivo:'4'}}),'y');}
  else x('Pôr na cadência',()=>ifStart([c.id]),'x');
 }
 if(list.length>ifV.limit)ifB(ifWrap(m),'Mostrar mais',()=>{ifV.limit+=IF_LIST;ifDrawNow();});
 if(!list.length)el('p',jnRead.running?'Lendo a cadência no CRM…':ifV.cad==='hoje'?'Tudo feito por hoje.':'Ninguém aqui agora.',m);
}
const ifRes={key:'',at:0,busy:false,v:null,error:''};
async function ifResRead(key){
 if(ifRes.busy)return;ifRes.busy=true;
 try{
  const now=Date.now(),evs=(await evAll()).filter(e=>e.pipelineId===ifV.p),per=ifV.per==='90'?{from:dsStart(now)-89*864e5,to:now+1,prevFrom:dsStart(now)-179*864e5,prevTo:dsStart(now)-89*864e5}:dsPeriod(ifV.per,now),current={};
  for(const [k,c] of Object.entries(dsState().cards)){const s=(DS_STAGES[c.p]||[]).find(x=>fold(x[1])===fold(c.stage));if(s)current[c.p+':'+k]=s[0];}
  const since=evs.filter(e=>!['historico_crm','importacao','evento_crm','leitura_contrato'].includes(e.source)).map(e=>e.recordedAt).sort()[0]||'';
  Object.assign(ifRes,{v:{x:dsIndicators(evs,{...per,pipe:ifV.p,since:null,current}),loss:lossIndicators(evs,{now,days:(now-per.from)/864e5}),since},error:''});
 }catch(e){ifRes.error=faultHint(e);ifRes.v=null;}
 ifRes.key=key;ifRes.at=Date.now();ifRes.busy=false;ifDraw();
}
function ifResultados(m){
 const h=el('div',undefined,m,'hd');el('h2','Pagamentos',h);ifB(h,monState.busy?'Conferindo…':'Conferir agora',()=>{if(!monState.busy){monCheck();ifDrawNow();}});
 const ago=d=>{const n=monDays(followDate(0),d);return n===0?'hoje':n===1?'ontem':'em '+dm(d);},open=c=>()=>ifOpenCard(c.id,c.p);let shown=0;
 const pay=(name,v,d,cls,btns)=>{if(++shown>(ifV.morePay?999:8))return;const r=el('div',undefined,m,'row'),b=el('span',undefined,r,'nm');el('strong',name+', '+payMoney(v),b);el('small',d,b,cls);for(const [t,fn] of btns)ifB(r,t,fn);};
 for(const g of monState.groups){const v=monVerdicts.get(g.key);pay(g.name,g.total,'Pagou '+ago(g.day)+'. '+(v?v.text:'Card ainda não conferido'),'',[...(v?.card?[['Abrir card',open(v.card)]]:[]),['Visto',()=>{monMark(g.ids);monCompute();monRender();ifDrawNow();}]]);}
 for(const x of monState.late){
  const n=monDays(followDate(0),x.due),card=monFound.get(x.client),hit=card&&monCard({day:'9999'},card.cards);
  pay(x.name,x.total,n>0?'Atrasado há '+ifS(n,'dia','dias'):'Vence hoje',n>0?'late':'',[['Cobrar',()=>ifOpen({k:'msg',ids:[],title:x.name,pick:{m:'pagamento'},body:CARD_TEMPLATES.pagamento[1]})],['Abrir card',hit?open(hit):async()=>{ifSay('Procurando o card de '+x.name+'…');monFound.delete(x.client);const c=monCard({day:'9999'},(await monFind(x.client,x.name)).cards);if(!c)throw Error('Não achei o card deste cliente no Kanban.');await ifOpenCard(c.id,c.p);}]]);
 }
 if(shown>8)ifB(ifWrap(m),ifV.morePay?'Mostrar menos':'Ver todos os '+shown,()=>{ifV.morePay=!ifV.morePay;ifDrawNow();});
 if(!shown)el('p',monState.err?'Não conferido: '+monState.err:monState.pays?'Nenhum pagamento novo nem atrasado.':monState.busy?'Lendo os pagamentos no CRM…':'Ainda não conferido.',m,'mut');
 if(monState.bad)el('p',monBad().trim()+' Confira em Pagamentos e Faturas.',m,'note');
 const w=ifWrap(m);w.style.marginTop='24px';for(const [k,t] of [['mes','Este mês'],['30','30 dias'],['90','90 dias']])ifChip(w,t,ifV.per===k,()=>{ifV.per=k;ifDrawNow();});
 const key=[ifV.p,ifV.per].join();if(ifRes.key!==key||Date.now()-ifRes.at>60000)ifResRead(key);
 if(ifRes.key!==key||!ifRes.v){el('p',ifRes.error||'Somando…',m,'mut');return;}
 const {x,loss,since}=ifRes.v,bars=(rows,cls)=>{const top=Math.max(1,...rows.map(r=>r[1]));for(const [t,n] of rows){const b=el('div',undefined,m,'brow'),l=el('div',undefined,b,'row0');el('span',t,l,'nm');el('strong',String(n),l);const k=el('div',undefined,b,'track');el('div',undefined,k,cls).style.width=Math.round(100*n/top)+'%';}};
 el('h2','Do contato até a venda',m);bars([['Clientes que você procurou',x.cohort.tried.length],['Responderam',x.cohort.replied.length],['Receberam proposta',x.cohort.proposal.length],['Vendas',x.closes.won.length]],'fill');
 el('p',since?'Tentativas e respostas contam desde '+new Date(since).toLocaleDateString('pt-BR')+', neste navegador.':'Ainda não há atendimento registrado pelo Gerenciador neste navegador.',m,'mut');
 el('h2','Por que você perdeu',m);const cats=Object.entries(loss.cats).map(([k,c])=>[LOSS_CATS[k],c.total]).filter(r=>r[1]).sort((a,b)=>b[1]-a[1]).slice(0,6);
 if(cats.length)bars(cats,'fill red');else el('p','Nenhuma perda registrada neste período.',m);
 if(loss.noReply){const n=loss.noReply-loss.noReplyCadence;if(n>0)el('p','Dos '+loss.noReply+' sem retorno, '+ifS(n,'não passou','não passaram')+' pela cadência.',m,'note');}
 const g=ifWrap(m);ifB(g,dsImport.running?'Parar leitura':'Trazer vendas e perdas do CRM',()=>{const p=dsImportRun();p?.finally?.(()=>{ifRes.at=0;ifDraw();});ifDraw();});if(dsImport.running)el('p',dsImport.text,m,'mut');
}
// Card com gravação parada: os da fila nova e as pendências do sistema antigo.
function ifChecks(){
 const out=jnQueue().filter(j=>j.st==='erro').map(j=>({id:j.id,p:j.p,job:j,text:j.err||'Não gravou.'}));
 try{for(const e of holdEntries())if(e.blocked)out.push({id:e.item.id,p:e.pipeline,old:true,text:e.item.error||'O CRM não confirmou uma gravação antiga.'});}catch{}
 return out;
}
function ifIssue(){const t=compatibilityProblem();return t&&!/^Aguardando/.test(t)?t:sentinel.missing.length?'O CRM mudou alguma coisa na tela. Se algo não funcionar, baixe o diagnóstico em Ajustes.':'';}
function ifAjustes(m){
 const n=ifChecks().length,row=(t,d,go,right)=>{const r=ifB(m,'',go,'row'),b=el('span',undefined,r,'nm');el('strong',t,b);el('small',d,b);if(typeof right==='boolean'){el('span',undefined,r,'sw'+(right?' on':''));r.setAttribute('role','switch');r.setAttribute('aria-checked',String(right));}else if(right)el('strong',right,r);};
 const L=profiles[ifV.p],sil=silentModule.enabled;
 row('Para conferir','Gravações que o CRM não confirmou',()=>ifOpen({k:'conferir'}),String(n));
 row('Dias da cadência','Quando cai cada tentativa',()=>ifOpen({k:'dias',pick:{c:ifV.p==='2'?'renovacao':'novo'}}));
 row('Data e hora do retorno','Sugestão fora da cadência: daqui a '+ifS(ifRet().dias,'dia','dias')+', às '+ifRet().hora,()=>ifOpen({k:'padrao',pick:ifRet()}));
 row('Quando sugerir perdido',L.days+' dias sem retorno e '+ifS(L.attempts,'tentativa','tentativas')+', no '+(ifV.p==='2'?'Renovações':'Comercial'),()=>ifOpen({k:'crit',crit:{days:L.days,attempts:L.attempts}}));
 row('Silenciar avisos do CRM','Adia ou fecha os avisos que atrapalham',()=>{silentSelect.value=sil?'off':'snooze';silentSelect.dispatchEvent(new Event('change'));ifDrawNow();},sil);
 row('Conferir pagamentos sozinho','A cada 15 minutos, com o Kanban aberto',()=>{localStorage.setItem(MON_AUTO,monAuto()?'off':'on');const c=monUI.box.querySelector('input[type=checkbox]');if(c)c.checked=monAuto();ifDrawNow();},monAuto());
 row('Baixar diagnóstico','O arquivo que você manda quando algo dá errado',()=>{exportReport();ifSay('Diagnóstico baixado.');});
 row('Voltar ao painel antigo','A interface nova fica guardada e volta por um botão no painel',()=>ifSwitch('antiga'));
 el('p','Versão '+VERSION,m,'mut');
}
// 0.11.0.0: as fichas que sobem na janela nova. Cada ação pede só o que precisa, diz quem fica de fora e grava com um botão.
function ifOpen(s){ifV.sheet={ids:[],pick:{},...s};if(ifV.min){ifV.min=false;ifV.back=true;}ifSheet();ifDrawNow();ifUI.sheet.querySelector('button.chip,input,button.go')?.focus({preventScroll:true});}
function ifCloseSheet(){if(!ifV.sheet)return;ifV.sheet=null;ifUI.cover.hidden=true;ifUI.sheet.replaceChildren();if(ifV.back){ifV.back=false;ifV.min=true;}ifFoot();}
function ifSheet(){
 const s=ifV.sheet,u=ifUI,box=u.sheet;if(!s){u.cover.hidden=true;return;}
 const top=box.scrollTop,fk=u.sh.activeElement?.dataset?.fk||'';u.cover.hidden=false;box.replaceChildren();
 const h=el('div',undefined,box,'hd'),title=el('h2','',h);ifB(h,'Voltar',ifCloseSheet,'back');const text=el('p','',box,'mut');
 const x={box,head:(t,d='')=>{title.textContent=t;box.setAttribute('aria-label',t);text.textContent=d;text.hidden=!d;},
  group(name,opts,cur,pick){const g=el('div',undefined,box,'grp');if(name)el('div',name,g,'gn');const w=ifWrap(g);for(const [k,t] of opts)ifChip(w,t,cur===k,()=>{pick(k);ifSheet();}).dataset.fk='c'+name+k;return g;},
  input(label,type,value,on){const l=el('label',undefined,box,'fld');el('span',label,l);const e=el(type==='area'?'textarea':'input',undefined,l);if(type!=='area')e.type=type;else e.rows=6;e.value=value;e.dataset.fk='i'+label;e.setAttribute('aria-label',label);e.oninput=()=>on(e.value,e);return e;},
  out(list){if(!list.length)return;const by=new Map();for(const [c,w] of list)by.set(w,[...(by.get(w)||[]),c.nome]);el('p',(list.length===1?'Fica 1 de fora: ':'Ficam '+list.length+' de fora: ')+[...by].slice(0,4).map(([w,l])=>(l.length===1?l[0]+' ':l.length+' ')+(l.length>1?w.replace(/^é de/,'são de').replace(/^tem/,'têm').replace(/^está/,'estão').replace(/^ainda não foi lido/,'ainda não foram lidos'):w)).join('; ')+'.',box,'note');},
  go(t,ready,fn,cls=''){const b=ifB(box,t,()=>ready?fn():null,'go '+cls+(ready?'':' off'),'go');b.disabled=!ready;return b;},
  row(t,d,cls=''){const r=el('div',undefined,box,'row'),b=el('span',undefined,r,'nm');el('strong',t,b);el('small',d,b,cls);return r;}};
 (IF_SHEETS[s.k]||(s.k.startsWith('f:')?IF_SHEETS.filtro:IF_SHEETS.cliente))(x,s);
 box.scrollTop=top;if(fk)[...box.querySelectorAll('[data-fk]')].find(e=>e.dataset.fk===fk)?.focus({preventScroll:true});
}
// Data e hora lado a lado, com o botão que diz exatamente o que vai ser gravado.
function ifWhenInputs(x,p,label,go,can){
 const g=el('div',undefined,x.box,'two'),ready=()=>validDay(p.date)&&p.date<=followDate(FOLLOW_MAX_DAYS)&&/^\d{2}:\d{2}$/.test(p.time)&&future(p.date,p.time);let b=null,note=null;
 const sync=()=>{const ok=ready();b.disabled=!ok||!can;b.className='go'+(b.disabled?' off':'');b.textContent=label(ok);note.textContent=ok&&rbOff(p.date)?'Este dia é fim de semana ou feriado.':'';note.hidden=!note.textContent;};
 const i=x.input('Data','date',p.date,v=>{p.date=v;for(const c of x.box.querySelectorAll('.chip'))c.className='chip';if(!p.own&&validDay(v)){p.time=ifRetTime(v);t.value=p.time;}sync();});i.min=followDate(0);i.max=followDate(FOLLOW_MAX_DAYS);
 const t=x.input('Hora','time',p.time,v=>{p.time=v;p.own=true;sync();});g.append(i.parentElement,t.parentElement);
 note=el('p','',x.box,'note');b=x.go('',true,()=>{if(!ready())throw Error('Escolha data e hora a partir de agora.');go();});sync();return b;
}
const ifWhom=n=>'Vale para '+ifS(n,'cliente','clientes')+'.';
const IF_SHEETS={
 cliente(x,s){
  const c=ifFind(s.ids[0]),h=c.s?.hist||[];
  x.head(c.nome,['Card nº '+c.id,ifWho(c.ownerId),c.stage,ifTagText(c),c.valor,ifWhen(c.day)].filter(Boolean).join(', ')+'.');
  if(c.mine)el('p',ifStep(c)+(c.s&&c.s.next&&c.kind!=='conv'&&c.kind!=='fora'?', '+ifWhen(c.s.next).toLowerCase():'')+'.'+(h.length?' Já feitas em '+h.map(dm).join(', ')+'.':''),x.box);
  if(ifBusyText(c))el('p',ifBusyText(c)+'.',x.box,'note');
  else{const w=c.mine?jnBlock(c.r):'';if(w)el('p','Este card '+w+'.',x.box,'note');}
  ifGroupsDraw(x.box,c);x.go('Abrir card no CRM',true,()=>ifOpenCard(c.id,c.p));
 },
 reagendar(x,s){
  const {ok,out}=ifSplit(s.ids,ifWhyNot),p=s.pick;x.head('Reagendar para quando?',ifWhom(s.ids.length)+' Fim de semana e feriado já ficam de fora.');
  const days=[];let d=jnUtil(followDate(1));while(days.length<4){days.push([d,ifWeek(d)+' '+dm(d)]);d=jnUtil(rbAddDays(d,1));}
  x.group('',days,p.date,k=>{p.date=k;p.other='';});
  // Um cliente fora da cadência: escolhe também a hora. Em vários, cada um mantém a sua.
  const only=ok.length===1&&s.ids.length===1&&ok[0].s?.st!=='ativa'?ok[0]:null;
  if(only){
   if(!p.date){p.date=jnUtil(quickDay(ifRet().dias));}
   if(!p.time)p.time=jnCards()[only.id]?.pend.find(q=>q.mine)?.due.slice(11)||ifRetTime(p.date);
   ifWhenInputs(x,p,ready=>ready?'Reagendar para '+ifWeek(p.date)+' '+dm(p.date)+' às '+p.time:'Escolha data e hora a partir de agora',()=>ifAct([only.id],'mudar',{date:p.date,time:p.time}),true);return;
  }
  const btn=()=>{const day=p.date&&jnUtil(p.date);b.disabled=!(ok.length&&day);b.className='go'+(b.disabled?' off':'');b.textContent=!ok.length?'Nenhum pode ser reagendado':day?'Reagendar '+ok.length+' para '+ifWeek(day)+' '+dm(day):'Escolha a data';};
  const i=x.input('Outra data','date',p.other||'',v=>{p.other=v;p.date=validDay(v)&&v>=followDate(1)&&v<=followDate(FOLLOW_MAX_DAYS)?v:'';for(const c of x.box.querySelectorAll('.chip'))c.className='chip';btn();});i.min=followDate(1);i.max=followDate(FOLLOW_MAX_DAYS);
  x.out(out);const b=x.go('',true,()=>ifAct(ok.map(c=>c.id),'mudar',{date:jnUtil(p.date)}));btn();
 },
 // Atendimento fora da cadência: a data e a hora vêm sugeridas e nada vai para o CRM antes do botão.
 retorno(x,s){
  const p=s.pick,R=CARD_RESULTS[p.res],c=ifFind(s.ids[0]),why=ifWhyNot(c),first=p.res==='proposta'?Math.max(1,cadCfg().proposta.passos[0][0]):ifRet().dias;
  if(!p.date){p.date=jnUtil(quickDay(first));p.time=ifRetTime(p.date);}
  x.head(R.label,c.nome+'. Confira o próximo contato antes de gravar.'+(p.res==='proposta'?' O cliente entra na cadência de proposta.':''));
  const days=[];let d=jnUtil(followDate(1));while(days.length<3){days.push([d,ifWeek(d)+' '+dm(d)]);d=jnUtil(rbAddDays(d,1));}
  if(!days.some(q=>q[0]===p.date)&&validDay(p.date))days.push([p.date,ifWeek(p.date)+' '+dm(p.date)]);
  x.group('Próximo contato',days,p.date,k=>{p.date=k;if(!p.own)p.time=ifRetTime(k);});
  const b=ifWhenInputs(x,p,ready=>why?'Este card '+why:ready?'Gravar para '+ifWeek(p.date)+' '+dm(p.date)+' às '+p.time:'Escolha data e hora a partir de agora',()=>ifAct(s.ids,p.res==='proposta'?'proposta':'resultado',{res:p.res,date:p.date,time:p.time}),!why);
 },
 padrao(x,s){
  const p=s.pick;x.head('Data e hora do retorno','É a sugestão que abre quando você registra um atendimento fora da cadência. Dá para mudar em cada cliente.');
  const r=x.row('Próximo contato em','Dias a partir de hoje. Fim de semana e feriado passam para o dia útil seguinte'),step=d=>()=>{p.dias=Math.min(60,Math.max(1,p.dias+d));ifSheet();};
  ifB(r,'−',step(-1),'chip','menos').setAttribute('aria-label','Menos um dia');el('strong',String(p.dias),r,'n');ifB(r,'+',step(1),'chip','mais').setAttribute('aria-label','Mais um dia');
  x.input('Hora','time',p.hora,v=>{p.hora=v;b.disabled=!v;b.className='go'+(v?'':' off');});
  const b=x.go('Salvar',true,()=>{persistChecked(localStorage,IF_RET_KEY,{dias:p.dias,hora:p.hora});ifCloseSheet();ifSay('Sugestão salva: '+ifS(p.dias,'dia','dias')+', às '+p.hora+'.');ifDrawNow();});
 },
 cadencia(x,s){
  const {ok,out}=ifSplit(s.ids,ifWhyNot),p=s.pick,cfg=cadCfg(),P=cfg[p.c],one=s.ids.length===1;
  x.head('Pôr na cadência',ifWhom(s.ids.length)+' A próxima tentativa já fica agendada.');
  x.group('Qual cadência',Object.entries(cfg).map(([c,Q])=>[c,Q.rot]),p.c,k=>{p.c=k;p.n=Math.min(p.n,cfg[k].passos.length-1);if(one&&k==='renovacao'&&!p.n&&s.last)Object.assign(p,{n:1,day:s.last});});
  x.group('Última tentativa que você já fez',[[0,one||p.c!=='renovacao'?'Nenhuma':'Só a abertura, se já houve contato'],...P.passos.slice(0,-1).map((_,i)=>[i+1,(i+1)+'ª'])],p.n,k=>{p.n=k;if(k&&!p.day)p.day=s.last||followDate(0);});
  let next='';if(one&&p.n){const d=x.input('Feita em','date',p.day,v=>{p.day=v;show();});d.max=followDate(0);}
  if(s.note)el('p',s.note,x.box,'mut');else if(!one&&(p.n||p.c==='renovacao'))el('p','A data da última tentativa vem do último contato no histórico de cada cliente. Quem não tem contato começa na 1ª.',x.box,'mut');
  x.out(out);const line=one?el('p','',x.box):null,b=x.go('',true,()=>ifInclude(ok.map(c=>c.id),{...p}));
  const show=()=>{next='';if(one&&ok[0])try{next=JN_ACTS.incluir(ok[0].r,{c:p.c,n:p.n,day:p.day}).next.next;}catch{}if(line)line.textContent=next?(p.n+1)+'ª tentativa em '+dm(next)+'.':ok.length?'Informe a data da última tentativa, até hoje.':'';const ready=ok.length>0&&(!one||!!next)&&!s.busy;b.disabled=!ready;b.className='go'+(ready?'':' off');b.textContent=ok.length?'Pôr '+ifS(ok.length,'cliente','clientes')+' na cadência':'Nenhum pode entrar na cadência';};show();
 },
 tag(x,s){
  const p=s.pick,opt={owner:p.dono||'',tag:p.tag||''},R=ifRule(),pick=opt.owner||opt.tag;
  const {ok,out}=ifSplit(s.ids,c=>{if(c.unread||c.tags==null)return 'ainda não foi lido no CRM';if(c.job||c.wait)return 'está gravando';if(!pick)return '';try{return ifSteps({owner:c.ownerId,tags:c.tags,stage:c.stageId},opt,R).length?'':'já está assim';}catch(e){return c.ownerId!==ME_ID?'é de '+ifWho(c.ownerId):e.message;}});
  x.head('Tag e responsável',ifWhom(s.ids.length)+' Mude um dos dois ou os dois.');
  x.group('Tag',[['','Não mudar'],['sync','Igual ao responsável'],...Object.entries(SAN_OWNER_TAG).slice().sort((a,b)=>(b[0]===ME_ID)-(a[0]===ME_ID)).filter(([o])=>!IF_LEFT.includes(o)).map(([,t])=>[t,sanTagCatalog[t]])],opt.tag,k=>{p.tag=k;});
  x.group('Responsável',[['','Não mudar'],...[...new Set([ME_ID,...Object.keys(USERS)])].map(k=>[k,ifWho(k)])],opt.owner,k=>{p.dono=k;});
  x.out(out);x.go(!pick?'Escolha o que mudar':ok.length?'Mudar '+ifS(ok.length,'cliente','clientes'):'Nenhum precisa ou pode mudar',!!pick&&ok.length>0,()=>ifSend(ok,()=>({how:'dados',opt}),[opt.owner&&'responsável '+ifWho(opt.owner),opt.tag&&(opt.tag==='sync'?'tag do responsável':'tag '+sanTagCatalog[opt.tag])].filter(Boolean).join(' e ')));
 },
 etapa(x,s){
  const p=s.pick,S=ifStages(),to=S.find(e=>e.id===p.etapa),{ok,out}=ifSplit(s.ids,c=>c.unread?'ainda não foi lido no CRM':c.ownerId!==ME_ID?'é de '+ifWho(c.ownerId):c.job||c.wait?'está gravando':to&&c.stageId===to.id?'já está nesta etapa':'');
  x.head('Mover para qual etapa?',ifWhom(s.ids.length));x.group('',S.map(e=>[e.id,e.name]),p.etapa,k=>{p.etapa=k;});
  x.out(out);x.go(!to?'Escolha a etapa':ok.length?'Mover '+ifS(ok.length,'cliente','clientes')+' para '+to.name:'Nenhum pode mudar',!!to&&ok.length>0,()=>ifSend(ok,()=>({how:'dados',opt:{owner:'',tag:'',stage:to.id,stageName:to.name}}),'vai para '+to.name));
 },
 perdido(x,s){
  const p=s.pick,{ok,out}=ifSplit(s.ids,c=>c.unread?'ainda não foi lido no CRM':c.job||c.wait?'está gravando':''),name=PL_REASONS.find(r=>r[0]===p.motivo)?.[1]||'',other=(p.outro||'').trim();
  x.head('Marcar como perdido','Confira a lista. Os compromissos abertos são encerrados. Depois de gravado, só reabrindo um por um no CRM.');
  x.group('Motivo',PL_REASONS,p.motivo,k=>{p.motivo=k;});
  let b;const ready=()=>ok.length>0&&!!name&&(p.motivo!=='9'||(p.outro||'').trim().length>2),sync=()=>{b.disabled=!ready();b.className='go red'+(b.disabled?' off':'');b.textContent=!ok.length?'Nenhum cliente na lista':!name?'Escolha o motivo':!ready()?'Descreva o motivo':'Marcar '+ifS(ok.length,'cliente','clientes')+' como '+(ok.length===1?'perdido':'perdidos');};
  if(p.motivo==='9')x.input('Qual motivo?','text',p.outro||'',v=>{p.outro=v;sync();});
  const l=el('div',undefined,x.box,'grp'),max=s.all?ok.length:30;for(const c of ok.slice(0,max)){const r=el('div',undefined,l,'row');const n=el('span',undefined,r,'nm');el('strong',c.nome,n);el('small',[ifWho(c.ownerId),c.stage,ifWhen(c.day)].filter(Boolean).join(', '),n);ifB(r,'Tirar',()=>{s.ids=s.ids.filter(k=>k!==c.id);ifMarks().delete(c.id);try{syncBoardMarks();}catch{}ifSheet();},'back');}
  if(ok.length>max)ifB(l,'Ver todos os '+ok.length,()=>{s.all=true;ifSheet();});
  x.out(out);b=x.go('',true,()=>{const o=p.motivo==='9'?(p.outro||'').trim():'';ifSend(ok,()=>({how:'perder',reason:{id:p.motivo,name,other:o}}),(ok.length===1?'perdido':'perdidos')+', motivo '+name.toLowerCase());},'red');sync();
 },
 msg(x,s){
  const p=s.pick,c=s.ids[0]&&ifFind(s.ids[0]);x.head('Mensagem pronta',(c?c.nome:s.title)+'. Já escolhi a que combina com o momento. Nada é enviado sozinho.');
  x.group('',Object.entries(CARD_TEMPLATES).map(([k,t])=>[k,t[0]]),p.m,k=>{p.m=k;s.body=CARD_TEMPLATES[k][1];});
  x.input('Texto (pode mudar se quiser)','area',s.body,v=>{s.body=v;});
  x.go('Copiar mensagem',true,async()=>{if(!await copyPhoneText(s.body))throw Error('O navegador não deixou copiar. Selecione o texto e copie.');ifCloseSheet();ifSay('Mensagem copiada. Cole no WhatsApp.');});
 },
 conferir(x){
  const l=ifChecks();x.head('Para conferir',l.length?'Veja o card no CRM antes de repetir.':'Nada para conferir.');
  for(const e of l){
   const r=x.row(ifFind(e.id).nome,e.text,'late'),w=ifWrap(x.box);r.style.borderBottom='0';ifB(w,'Abrir card',()=>ifOpenCard(e.id,e.p));
   if(e.job){ifB(w,'Tentar de novo',()=>{jnRetry(e.job.jid);ifSheet();});ifB(w,'Descartar',()=>{jnJobDrop(e.job.jid);if(jnInfo.has(e.id))jnTimeline(e.id).then(z=>{jnStore(e.p,e.id,z);jnSaveCards();ifDraw();}).catch(()=>{});ifSheet();ifDraw();});}
   else ifB(w,'Resolver no painel antigo',()=>{ifCloseSheet();ifSwitch('antiga');showTab('holds');});
  }
  x.go('Pronto',true,ifCloseSheet);
 },
 dias(x,s){
  const p=s.pick,cfg=s.cfg=s.cfg||Object.fromEntries(Object.entries(cadCfg()).map(([c,P])=>[c,{dias:P.passos.map(q=>q[0]),perdido:P.perdido}])),D=cfg[p.c],P=cadCfg()[p.c];
  x.head('Dias da cadência','Quantos dias depois do início cai cada tentativa.');x.group('',Object.entries(cadCfg()).map(([c,Q])=>[c,Q.rot]),p.c,k=>{p.c=k;});
  const line=(t,d,v,min,max,set)=>{const r=x.row(t,d),m=ifB(r,'−',()=>{set(v-1);ifSheet();},'chip','m'+t),n=el('strong',String(v),r,'n'),a=ifB(r,'+',()=>{set(v+1);ifSheet();},'chip','a'+t);m.setAttribute('aria-label','Menos um dia, '+t);a.setAttribute('aria-label','Mais um dia, '+t);m.disabled=v<=min;a.disabled=v>=max;};
  D.dias.forEach((v,i)=>line((i+1)+'ª tentativa',P.passos[i][3],v,i?D.dias[i-1]+1:0,i<D.dias.length-1?D.dias[i+1]-1:D.perdido-1,n=>{D.dias[i]=n;}));
  line('Sugerir perdido','Sem resposta até aqui',D.perdido,D.dias.at(-1)+1,150,n=>{D.perdido=n;});
  x.go('Salvar',true,()=>{persistChecked(localStorage,CAD_CFG_KEY,cfg);ifCloseSheet();ifSay('Dias salvos. Valem para as próximas datas.');ifDrawNow();});
 },
 crit(x,s){
  const C=s.crit;x.head('Quando sugerir perdido','Vale para '+(ifV.p==='2'?'Renovações':'Comercial')+'. O Gerenciador só sugere. Quem decide é você.');
  const line=(t,k,by,min,max)=>{const r=x.row(t,'No mínimo'),set=d=>()=>{C[k]=Math.min(max,Math.max(min,C[k]+d));ifSheet();};ifB(r,'−',set(-by),'chip').setAttribute('aria-label','Menos, '+t);el('strong',String(C[k]),r,'n');ifB(r,'+',set(by),'chip').setAttribute('aria-label','Mais, '+t);};
  line('Dias sem retorno','days',5,5,365);line('Tentativas feitas','attempts',1,1,20);
  x.go('Salvar',true,()=>{const next={...profiles,[ifV.p]:{...profiles[ifV.p],...C}};localStorage.setItem(PKEY,JSON.stringify(next));profiles=next;for(const k of ['days','attempts'])inputs[ifV.p][k].value=C[k];ifCloseSheet();ifSay('Critério salvo.');ifDrawNow();});
 },
 ganho(x,s){
  const v=s.pv;x.head('Conferir ganho',ifFind(s.ids[0]).nome);el('p',v?v.text:'Conferindo contrato e fatura no CRM…',x.box,v&&!v.ok?'note':'');
  if(v?.ok)x.go('Abrir o Ganho com '+payMoney(v.value),true,async()=>{const ctx=quickContext();if(ctx?.r.id!==s.ids[0])throw Error('Abra o card desta venda no Kanban.');ifCloseSheet();await wonConfirm(ctx,v);ifSay(msg.textContent,9000);});
  else x.go(v?'Voltar':'Conferindo…',!!v,ifCloseSheet);
 },
 filtro(x,s){
  const k=s.k.slice(2),f=ifV.f,snap=[...ifSnap().values()],n=ifShown().length;
  const name={dono:'De quem',tag:'Tag',etapa:'Etapa',comp:'Compromisso',tempo:'Tempo'}[k];x.head(name,k==='tempo'?'O CRM conta há quantos dias o card está no funil ou parado na etapa.':'A lista muda na hora.');
  const set=(key,v)=>{f[key]=v;if(f.tempo&&key==='dono')f.tempo=null;ifV.limit=IF_LIST;ifDraw();};
  if(k==='dono'){const who=new Map([[ME_ID,0]]);for(const c of snap)who.set(c.ownerId,(who.get(c.ownerId)||0)+1);x.group('',[['','Todos ('+snap.length+')'],...[...who].sort((a,b)=>(b[0]===ME_ID)-(a[0]===ME_ID)||b[1]-a[1]).map(([o,q])=>[o||'livre',ifWho(o)+' ('+q+')'])],f.dono,v=>set('dono',v));if(!ifBoards[ifV.p])el('p',ifRead.busy?'Lendo os cards de todos…':'Só os seus foram lidos até agora.',x.box,'mut');}
  if(k==='tag'){const has=new Set(snap.flatMap(c=>c.tags||[]));x.group('',[['','Todas'],['nenhuma','Sem tag'],['sem','Sem a minha tag'],...Object.entries(sanTagCatalog).filter(([t])=>has.has(t)).map(([t,l])=>[t,l])],f.tag,v=>set('tag',v));}
  if(k==='etapa')x.group('',[['','Todas'],...ifStages().map(e=>[e.id,e.name])],f.etapa,v=>set('etapa',v));
  if(k==='comp')x.group('',[['','Todos'],...Object.entries(IF_COMP)],f.comp,v=>set('comp',v));
  if(k!=='tempo'){x.go('Ver '+ifS(n,'cliente','clientes'),true,()=>{ifCloseSheet();ifDrawNow();});return;}
  const p=s.pick;if(!p.kind)Object.assign(p,f.tempo?{kind:f.tempo.kind,de:String(f.tempo.days),ate:f.tempo.max==null?'':String(f.tempo.max)}:{kind:'livre',de:'30',ate:'60'});
  x.group('',[['livre','Qualquer tempo'],['funil','No funil'],['etapa','Parado na etapa']],p.kind,v=>{p.kind=v;});
  if(p.kind!=='livre'){const g=el('div',undefined,x.box,'two');for(const [l,q] of [['De quantos dias','de'],['Até quantos dias (vazio = sem limite)','ate']]){const i=x.input(l,'number',p[q],v=>{p[q]=v;});i.min='0';g.append(i.parentElement);}}
  if(s.note)el('p',s.note,x.box,'note');
  x.go(s.busy?'Contando no CRM…':'Ver clientes',!s.busy,async()=>{
   if(p.kind==='livre'){f.tempo=null;ifCloseSheet();ifDrawNow();return;}
   const d=ffDays(p.de,p.ate,FF_DAYS_MAX);if(d.error){s.note=d.error;ifSheet();return;}
   s.busy=true;s.note='';ifSheet();
   try{const o={owner:f.dono==='livre'?'':f.dono,tag:'',time:p.kind,days:d.days,max:d.max,stage:''},plan=await ffRead(ifV.p,o);if(ifV.sheet!==s)return;f.tempo={kind:p.kind,days:d.days,max:d.max,ids:plan.ids};ifCloseSheet();ifV.limit=IF_LIST;ifDrawNow();}
   catch(e){s.note=e.message;}finally{s.busy=false;if(ifV.sheet===s)ifSheet();}
  });
 }
};
// 0.11.0.0: montagem da janela nova (lugar na tela, Mover, Abrir e Recolher), a ligação com as marcas do Kanban e os botões dentro do card aberto.
const IF_BASE=`*{box-sizing:border-box;margin:0}[hidden]{display:none!important}
button,input,textarea{font:inherit;color:inherit}button{border:0;background:none;cursor:pointer;text-align:left;padding:0}button:disabled{cursor:default;opacity:.55}
button:focus-visible,input:focus-visible,textarea:focus-visible{outline:3px solid #f2a516;outline-offset:2px}
.wrap{display:flex;flex-wrap:wrap;gap:8px}.chip{min-height:40px;padding:0 14px;border-radius:20px;background:#eef2f1;font-weight:600}.chip.on{background:#0b5d52;color:#fff}
.sec{min-height:44px;border-radius:12px;background:#e3efed;color:#0b4a42;font-weight:700;text-align:center;padding:0 14px}.sec:hover:not(:disabled),.chip:hover:not(.on):not(:disabled){background:#d3e6e2}
.grp{margin:0 0 14px}.gn{font-weight:700;margin-bottom:8px}.mut,small{color:#55615f;font-size:14.5px}.note{background:#fdf0d3;border-radius:12px;padding:10px 14px;margin:0 0 12px}.late,small.late{color:#b3261e}
.dots{display:flex;gap:5px;margin:8px 0 10px}.dot{flex:1;max-width:70px;height:8px;border-radius:4px;background:#dfe5e4}.dot.ok{background:#0b5d52}.dot.now{background:#f2a516}`;
const IF_CSS=IF_BASE+`
.tool{position:fixed;display:flex;flex-direction:column;background:#fff;color:#14211f;font:16px/1.4 Figtree,system-ui,"Segoe UI",Arial,sans-serif;border-radius:18px;overflow:hidden;box-shadow:0 10px 34px rgba(15,35,45,.32)}
.grip{display:flex;align-items:center;background:#14211f;color:#fff;padding-left:20px;flex:none;height:44px}.grip strong{flex:1}.grip button{height:44px;padding:0 14px;font-weight:700;display:flex;align-items:center;gap:8px}.mv{cursor:grab;touch-action:none;user-select:none}.mv:active{cursor:grabbing}
header{display:flex;align-items:center;gap:8px;padding:10px 12px 2px 20px;flex:none}h1{font-size:26px;line-height:1.15;flex:1}h2{font-size:18px;line-height:1.25}.cfg{width:44px;height:44px;display:grid;place-items:center}
.read{display:flex;align-items:center;gap:8px;padding:0 20px;flex:none;min-height:32px}.read span{flex:1}.lk{min-height:32px;text-decoration:underline;text-underline-offset:3px;font-weight:600}
main{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:6px 20px 24px}main>h2{margin:24px 0 4px}main>.wrap{margin:12px 0}
.hd{display:flex;align-items:center;gap:10px;margin:22px 0 2px}.hd:first-child{margin-top:4px}.hd>h2,.hd>strong{flex:1}.line{margin:4px 0 0;padding-bottom:8px;border-bottom:2px solid #14211f}
.row{display:flex;align-items:center;gap:12px;width:100%;min-height:62px;padding:9px 0;border-bottom:1px solid #e6ebea}.tight{gap:4px}.row0{display:flex;align-items:center;gap:6px}.nm{flex:1;min-width:0;min-height:44px;display:flex;flex-direction:column;justify-content:center;overflow-wrap:anywhere}.nm strong{display:block}.num{font-size:28px;width:46px;flex:none;text-align:center}.go1{font-size:26px;color:#55615f;line-height:1}
.when{font-size:14.5px;text-align:right;max-width:112px;flex:none}.n{width:34px;text-align:center}
.tick{flex:none;width:44px;height:44px;display:grid;place-items:center;margin-left:-9px}.tick i{width:26px;height:26px;border-radius:8px;border:2px solid #7d8b88;display:grid;place-items:center;color:transparent;font-style:normal}.tick.on i{background:#0b5d52;border-color:#0b5d52;color:#fff}
.hero{background:#0b3f39;color:#fff;border-radius:20px;padding:18px}.soft{color:#bfe0da}.big{font-size:23px;font-weight:700;line-height:1.2;margin:2px 0 4px;overflow-wrap:anywhere}.hero .two{margin-top:14px}.links{display:flex;flex-wrap:wrap;gap:0 15px;margin-top:6px;font-size:15px}.links .lk{min-height:42px;color:#fff}
.two{display:grid;grid-template-columns:1fr 1fr;gap:8px}.cad{padding:12px 0 14px;border-bottom:1px solid #e6ebea}.calm{background:#e9f4f2;border-radius:14px;padding:14px 16px}
.brow{margin:10px 0}.track{height:12px;border-radius:6px;background:#e9eeed}.fill{height:12px;border-radius:6px;background:#0b5d52}.fill.red{background:#b3261e}.brow .nm{min-height:0}
.sw{width:52px;height:30px;border-radius:15px;background:#8a9794;position:relative;flex:none}.sw::after{content:'';position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:12px;background:#fff}.sw.on{background:#0b5d52}.sw.on::after{left:25px}
input[type=search],input[type=date],input[type=time],input[type=number],input[type=text],textarea{width:100%;min-width:0;min-height:46px;border:1.5px solid #9aa8a5;border-radius:12px;padding:0 12px;background:#fff}textarea{padding:12px;resize:vertical}
nav{display:flex;border-top:1px solid #dfe5e4;flex:none}.nav{flex:1;min-height:58px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;font-size:13px;font-weight:600;color:#55615f}.nav b{display:grid;place-items:center;width:52px;height:28px;border-radius:14px}.nav.on{color:#0b5d52}.nav.on b{background:#cfe6e1}
.show{flex:none}.dark{background:#14211f;color:#fff;padding:9px 12px 9px 20px;display:flex;align-items:center;gap:10px;min-height:56px}.dark span{flex:1;overflow-wrap:anywhere}.dark button{min-height:42px;padding:0 14px;border-radius:21px;background:#f2a516;color:#14211f;font-weight:700;flex:none}.dark button.plain{background:none;color:#fff;text-decoration:underline;padding:0 6px}
.strip{background:#e3efed;color:#0b3f39;padding:6px 12px 6px 20px;display:flex;align-items:center;gap:10px;min-height:40px;font-size:14.5px}.strip span{flex:1}.strip button{min-height:34px;font-weight:700;text-decoration:underline;padding:0 8px}
.bar{background:#0b3f39;color:#fff;padding:8px 14px 14px}.bar>div:first-child{display:flex;align-items:center;min-height:42px}.bar strong{flex:1;font-size:16.5px}.bar .lk{color:#fff;padding:0 6px}.acts{display:grid;grid-template-columns:1fr 1fr;gap:8px}.act{min-height:58px;border-radius:14px;background:#fff;color:#14211f;padding:7px 12px;font-weight:700;line-height:1.2}.act small{display:block;font-weight:500;font-size:13px;margin-top:2px}.act.red{color:#b3261e}
.cover{position:absolute;inset:0;background:rgba(10,25,23,.5);display:flex;flex-direction:column;justify-content:flex-end;z-index:5}.cover>button{flex:1;min-height:36px}.sheet{background:#fff;border-radius:20px 20px 0 0;padding:16px 20px 20px;max-height:90%;overflow:auto;overscroll-behavior:contain}.sheet>.hd{margin:0;align-items:flex-start}.sheet .hd h2{font-size:22px;padding-top:7px;overflow-wrap:anywhere}.sheet>p{margin:0 0 12px}.back{min-height:44px;padding:0 4px;font-weight:700;color:#0b5d52}.fld{display:block;margin:0 0 14px}.fld span{display:block;margin-bottom:4px}.sheet .wrap{margin-bottom:4px}
.go{min-height:52px;width:100%;border-radius:14px;background:#0b5d52;color:#fff;font-weight:700;font-size:17px;text-align:center;padding:6px 16px;margin-top:4px}.go.red{background:#b3261e}.go.off{background:#dfe5e4;color:#55615f;opacity:1}
.tool.min>*:not(.grip):not(.show){display:none!important}`;
const IF_ICON={hoje:'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',clientes:'M4 6h16M4 12h16M4 18h10',cadencia:'M20 11a8 8 0 1 0-2 6M20 5v6h-6',resultados:'M5 20V11M12 20V4M19 20v-6',mover:'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',ajustes:'M4 7h9M19 7h1M4 17h1M11 17h9M13 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0M5 17a3 3 0 1 0 6 0a3 3 0 1 0-6 0'};
function ifIcon(parent,k,size=22){const N='http://www.w3.org/2000/svg',s=document.createElementNS(N,'svg'),d=document.createElementNS(N,'path');for(const [a,v] of Object.entries({width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':2,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))s.setAttribute(a,v);d.setAttribute('d',IF_ICON[k]);s.append(d);parent.prepend(s);return s;}
function ifTab(k){ifV.tab=k;ifV.limit=IF_LIST;ifCloseSheet();ifUI.main.scrollTop=0;ifDrawNow();ifFeed();}
function ifFunil(p){if(ifV.p===p)return;ifV.p=p;ifOwnMarks.clear();ifV.f={...ifV.f,etapa:'',tempo:null};ifV.limit=IF_LIST;ifV.more=false;if(ifUI){ifCloseSheet();ifDrawNow();ifFeed();}}
// Lê o que falta: a cadência dos seus cards e, depois, os cards de todos do funil escolhido. Uma aba lê por vez; quem espera recebe pronto o que a outra leu.
async function ifFeed(force=false){
 if(!ifOn()||ifV.min&&!force||!DEFAULTS[ifV.p]||ifV.feeding)return;ifV.feeding=true;
 const old=x=>!x||Date.now()-x>JN_FRESH,list=()=>force||old(jnRead.at)||!!jnRead.error||[...jnInfo.keys()].some(k=>!jnCards()[k]),board=()=>force||old(ifBoards[ifV.p]?.at)||!!ifRead.error;
 try{
  jnRead.stop=false;if(!force&&!jnRead.at)await jnAsk();
  const began=Date.now();
  if(list()||board())await navigator.locks.request('sphubs-janela-leitura',async()=>{
   // Esperou outra aba ler: o que ela leu pode ainda estar a caminho. Pergunta antes de pedir de novo ao CRM.
   if(!force&&Date.now()-began>50)await jnAsk();
   if(list())await jnReadAll(force);
   if(!jnRead.stop&&board()&&!traffic.paused('batch'))await ifReadBoard(ifV.p);
  });
 }catch(e){fault('interface','leitura','geral','operacional',e,{recoverable:true});}
 finally{
  // Leitura que falhou volta sozinha: em 30 s, 1 min, 2 min e depois de 5 em 5. O que já foi lido não é pedido de novo.
  ifV.fails=jnRead.error||ifRead.error?(ifV.fails||0)+1:0;ifV.again=ifV.fails?Math.max(Date.now()+Math.min(3e5,3e4*2**(ifV.fails-1)),traffic.freeAt('batch')):0;
  ifV.feeding=false;ifDraw();
 }
}
function ifBar(){
 const u=ifUI,ids=[...ifMarks()],can=ifSplit(ids,ifWhyNot).ok.length,sig=[ids.length,can,ifV.p].join();if(u.barSig===sig)return;u.barSig=sig;
 ifText(u.barText,ifS(ids.length,'cliente marcado. O que fazer?','clientes marcados. O que fazer?'));u.acts.replaceChildren();
 const act=(t,d,fn,cls='act')=>{const b=ifB(u.acts,t,()=>fn([...ifMarks()]),cls);el('small',d,b);},some=can===ids.length?'':can+' de '+ids.length+' podem';
 act('Reagendar',some||'Escolher a data',k=>ifOpen({k:'reagendar',ids:k}));act('Pôr na cadência',some||'Agenda as tentativas',ifStart);act('Tag e responsável','Mudar um ou os dois',k=>ifOpen({k:'tag',ids:k}));act('Mudar etapa','Mover no funil',k=>ifOpen({k:'etapa',ids:k}));
 act('Atender um por um','Abre o próximo card',async k=>{ifV.round={ids:k,i:-1,p:ifV.p};ifClear();try{await ifRoundGo(0);}catch(e){ifV.round=null;for(const x of k)ifMarks().add(x);throw e;}});act('Perdido','Escolher o motivo',k=>ifOpen({k:'perdido',ids:k}),'act red');
}
const ifTall=()=>ifV.pos?620:760;
function ifLayout(){
 const u=ifUI,t=u.tool,W=innerWidth,H=innerHeight,w=Math.min(IF_W,W-16);t.classList.toggle('min',ifV.min);ifText(u.foldText,ifV.min?'Abrir':'Recolher');u.fold.setAttribute('aria-expanded',String(!ifV.min));
 t.style.width=w+'px';let h=ifTall(),pos=ifV.pos;
 if(ifV.min){t.style.height='auto';h=t.offsetHeight||IF_BAR;if(pos)pos={...pos,up:h>IF_BAR&&pos.y+22>H/2};}
 const a=ifPlaceAt({pos,dock:ifV.dock,w,h,bar:IF_BAR,W,H});t.style.left=a.x+'px';t.style.top=a.y+'px';t.style.height=ifV.min?'auto':a.h+'px';
}
function ifFold(){
 ifCloseSheet();ifV.auto=false;ifV.back=false;
 if(ifV.min&&ifV.pos)ifV.pos={...ifV.pos,up:ifOpensUp(ifV.pos.y,{h:620,bar:IF_BAR,H:innerHeight})};
 ifV.min=!ifV.min;ifSave();ifDrawNow();ifFeed();
}
function ifMoveOn(b){
 let moved=false;
 b.onpointerdown=e=>{moved=false;if(e.button)return;const r=ifUI.tool.getBoundingClientRect();b.setPointerCapture(e.pointerId);ifDrag={x:e.clientX,y:e.clientY,l:r.left,t:r.top,h:r.height};};
 b.onpointermove=e=>{
  const d=ifDrag;if(!d)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(!moved&&Math.hypot(dx,dy)<6)return;moved=true;
  const H=innerHeight,h=Math.min(ifV.min?d.h:620,H-16),top=Math.max(8,Math.min(H-h-8,d.t+dy)),up=h>IF_BAR&&top+h/2>H/2;
  ifV.pos={x:d.l+dx,y:up?top+h-IF_BAR:top,up};ifLayout();
 };
 b.onpointerup=b.onpointercancel=()=>{if(ifDrag&&moved){const r=ifUI.tool.getBoundingClientRect();ifV.pos={...ifV.pos,x:r.left};ifSave();}ifDrag=null;};
 // Clique simples troca de lado; depois de solta no meio, volta para o lado mais perto.
 b.onclick=()=>{if(moved){moved=false;return;}if(ifV.pos){ifV.dock=ifV.pos.x+IF_W/2<innerWidth/2?'left':'right';ifV.pos=null;}else ifV.dock=ifV.dock==='right'?'left':'right';ifSave();ifLayout();};
}
function ifBuild(){
 const host=el('div',undefined,document.body);host.id='sphubs-interface-v1';host.style.cssText='position:fixed;left:0;top:0;width:0;height:0;z-index:2147483600';
 const sh=host.attachShadow({mode:'open'}),u=ifUI={host,sh};el('style',IF_CSS,sh);
 // O CRM escuta teclas e foco na página inteira; o que acontece aqui não pode chegar nele.
 for(const t of ['keydown','keyup','keypress','focusin'])host.addEventListener(t,e=>{if(t==='keydown'&&e.key==='Escape'&&ifV.sheet)ifCloseSheet();e.stopPropagation();});
 const t=u.tool=el('section',undefined,sh,'tool');t.setAttribute('aria-label','Gerenciador');
 const g=el('div',undefined,t,'grip');el('strong','Gerenciador',g);const mv=el('button',undefined,g,'mv');mv.type='button';el('span','Mover',mv);ifIcon(mv,'mover',18);mv.title='Clique para trocar de lado. Segure e arraste para pôr onde quiser.';ifMoveOn(mv);
 u.fold=ifB(g,'',ifFold,'');u.foldText=el('span','',u.fold);
 const h=el('header',undefined,t);u.title=el('h1','',h);u.funil=ifB(h,'',()=>ifFunil(ifV.p==='2'?'1':'2'),'chip');u.funil.title='Trocar entre Comercial e Renovações';const c=ifB(h,'',()=>ifTab('ajustes'),'cfg');ifIcon(c,'ajustes',24);c.setAttribute('aria-label','Ajustes');
 const r=el('div',undefined,t,'read');u.read=el('span','',r,'mut');u.reload=ifB(r,'Atualizar',()=>{if(jnRead.running){jnRead.stop=true;return;}ifFeed(true);},'lk');
 u.main=el('main',undefined,t);
 u.strip=el('div',undefined,t,'strip show');u.stripText=el('span','',u.strip);u.stripGo=ifB(u.strip,'',()=>u.stripFn?.(),'');u.strip.setAttribute('role','status');
 u.round=el('div',undefined,t,'dark show');u.roundText=el('span','',u.round);ifB(u.round,'Parar',()=>{ifV.round=null;ifDrawNow();},'plain');u.roundNext=ifB(u.round,'',()=>ifRoundGo(ifV.round.i+1),'');
 const nav=el('nav',undefined,t);nav.setAttribute('aria-label','Áreas do Gerenciador');u.tabs=[['hoje','Hoje'],['clientes','Clientes'],['cadencia','Cadência'],['resultados','Resultados']].map(([k,l])=>{const b=ifB(nav,'',()=>ifTab(k),'nav'),i=el('b',undefined,b);ifIcon(i,k);el('span',l,b);return [k,b];});
 u.bar=el('div',undefined,t,'bar show');u.bar.setAttribute('role','region');u.bar.setAttribute('aria-label','O que fazer com os marcados');const l=el('div',undefined,u.bar);u.barText=el('strong','',l);ifB(l,'Desmarcar',()=>{ifClear();ifDrawNow();},'lk');u.acts=el('div',undefined,u.bar,'acts');
 u.toast=el('div',undefined,t,'dark show');u.toast.setAttribute('role','status');u.toastText=el('span','',u.toast);u.undo=ifB(u.toast,'Desfazer',ifUndo,'');
 u.cover=el('div',undefined,t,'cover');u.cover.hidden=true;const out=ifB(u.cover,'',ifCloseSheet,'');out.setAttribute('aria-label','Fechar');u.sheet=el('div',undefined,u.cover,'sheet');u.sheet.setAttribute('role','dialog');
 window.addEventListener('resize',()=>{if(ifOn())ifLayout();});ifSeen=jnView.msg;
}
// ---------- Botões dentro do card aberto ----------
// A faixa antiga continua montada (contrato, cadastro e Preparar venda usam ela), só com o que ainda faz sentido à vista.
const ifCardStyle=el('style',`html.sphubs-nova ${'[data-sphubs-quick-claim]'}>*:not(.sphubs-ctr):not([data-sphubs-company-link]){display:none!important}html.sphubs-nova .sphubs-quick-head,html.sphubs-nova .sr-won,html.sphubs-nova .sr-sale{display:none!important}`,document.head);
let ifCard=null; // {id,p,host,sh,sig}
function ifCardDraw(){
 const ctx=ifOn()?quickContext():null,header=ctx&&one('header.crm360-center-header',ctx.d),old=document.querySelector('[data-sphubs-card]');
 if(!ctx||!header){old?.remove();ifCard=null;return;}
 if(!ifCard||ifCard.id!==ctx.r.id||!ifCard.host.isConnected||!ctx.d.contains(ifCard.host)){
  old?.remove();const host=document.createElement('div');host.dataset.sphubsCard=ctx.r.id;header.after(host);const sh=host.attachShadow({mode:'open'});
  el('style',IF_BASE+`.k{font:15px/1.4 Figtree,system-ui,"Segoe UI",Arial,sans-serif;color:#14211f;background:#eef5f3;border-bottom:1px solid #cfe0dc;padding:12px 16px}.top{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center}.top strong{font-size:17px}.push{margin-left:auto;display:flex;gap:8px}.sec{min-height:36px;background:#fff;border:1px solid #b9d3cd}.dots{max-width:460px;margin:8px 0 2px}.al{display:flex;align-items:center;gap:12px;background:#fdf0d3;border-radius:12px;padding:7px 8px 7px 14px;margin-bottom:10px}.al span{flex:1}.lines{display:grid;gap:8px;margin-top:10px}.grp{margin:0;display:flex;gap:10px;align-items:baseline}.gn{flex:0 0 118px;margin:0}.grp .wrap{gap:6px}`,sh);
  for(const t of ['pointerdown','mousedown','click','dblclick','keydown','keyup'])host.addEventListener(t,e=>e.stopPropagation());
  ifCard={id:ctx.r.id,p:ctx.p,host,sh,sig:'',box:el('div',undefined,sh,'k')};ifNames.set(ctx.r.id,ctx.r.name);
  ifEnsure(ctx.r.id,ctx.p).catch(e=>{if(ifCard?.id===ctx.r.id){ifCard.error=e.message;ifCardDraw();}});
 }
 ifLooseSet(ctx.r.id,ctx.p);const c=ifFind(ctx.r.id,null,ctx.p),bt=window.crm360CenterState?.bootstrap,owner=ifOwnerNow?.k===ctx.r.id&&ifOwnerNow.boot===bt?ifOwnerNow.owner:id(bt?.opportunity?.owner_id),who=owner||c.ownerId,sig=JSON.stringify([c.s,c.kind,c.day,c.tags,who,ifBusyText(c),c.unread,ifCard.error,jnRead.running]);
 if(ifCard.sig===sig)return;ifCard.sig=sig;const b=ifCard.box;b.replaceChildren();c.p=ctx.p;
 const alert=(t,l,opt)=>{const a=el('div',undefined,b,'al');el('span',t,a);ifB(a,l,()=>ifSend([{...c,nome:ctx.r.name,ownerId:who}],()=>({how:'dados',opt}),l==='Assumir'?'agora é seu'+(ifMyTag()?', com a sua tag':''):'tag '+sanTagCatalog[ifMyTag()]));};
 if(who&&who!==ME_ID&&!c.job&&!c.wait)alert('Este card é de '+ifWho(who)+'.','Assumir',{owner:ME_ID,tag:ifMyTag()?'sync':''});
 else if(c.mine&&ifMyTag()&&c.tags&&!c.tags.includes(ifMyTag())&&!c.job&&!c.wait)alert('Este card está sem a sua tag.','Pôr a tag',{owner:'',tag:'sync'});
 const t=el('div',undefined,b,'top');el('strong',ifBusyText(c)||(c.unread?ifCard.error?'Não consegui ler este card':who&&who!==ME_ID?'Card de outra pessoa':'Lendo a cadência deste card…':ifStep(c)),t);const day=c.s&&!['conv','fora'].includes(c.kind)?c.s.next:c.day;if(!c.unread&&!c.noDue&&c.kind!=='conv')el('span',ifWhen(day),t,day&&day<followDate(0)?'late':'');
 const r=el('div',undefined,t,'push');ifB(r,'Conferir ganho',async()=>{const ctx=quickContext();ifOpen({k:'ganho',ids:[ctx.r.id]});const s=ifV.sheet;try{s.pv=await wonPreview(ctx);}catch(e){s.pv={ok:false,text:e.message};}if(ifV.sheet===s)ifSheet();});
 ifB(r,'Preparar venda',()=>{const ctx=quickContext(),h=ctx&&one(quickSelector,ctx.d)?.querySelector('.sphubs-result');if(!h)throw Error('O card ainda está carregando. Tente de novo.');const before=msg.textContent;openSale(ctx,h);if(msg.textContent!==before)ifSay(msg.textContent);});
 if(c.s&&c.P&&['hoje','prox','fim'].includes(c.kind))ifBarDots(b,c);
 if(!c.unread)ifGroupsDraw(el('div',undefined,b,'lines'),c,'sec');
}
// ---------- Ligar, desligar e acompanhar a tela ----------
function ifSwitch(mode){
 ifV.mode=mode;ifSave();const on=ifOn();document.documentElement.classList.toggle('sphubs-nova',on);root.style.display=on?'none':'';
 if(on){if(jnView.open)jnToggle(false);if(!ifUI)ifBuild();ifUI.host.hidden=false;ifV.p=activePipeline()||ifV.p||'1';ifDrawNow();ifFeed();jnWork();return;}
 if(ifUI){ifCloseSheet();ifUI.host.hidden=true;}ifCardDraw();ifClear();if(boardMode){boardMode=false;try{syncBoardMarks();}catch{}}
 if(body.hidden)toggle.click();
}
let ifPipe='',ifDrawerOn=false;
function ifTickNow(){
 if(!ifOn()||!ifUI||document.hidden)return;
 const p=activePipeline(),d=drawer();
 if(p!==ifPipe){ifPipe=p;if(DEFAULTS[p])ifFunil(p);}
 // Seleção no Kanban sempre ligada, sem botão de ativar.
 if(DEFAULTS[p]&&one('#crm360-kanban-board')&&(!boardMode||boardPid!==p)&&!scanning&&!busy){if(ifV.p===p)for(const k of ifOwnMarks)boardSelection.add(k);ifOwnMarks.clear();boardMode=true;boardPid=p;try{syncBoardMarks();}catch{}}
 if(!!d!==ifDrawerOn){
  ifDrawerOn=!!d;
  // Card aberto por cima do lugar da janela: ela recolhe sozinha e volta quando o card fecha.
  if(d&&!ifV.min&&!ifV.sheet){const a=ifUI.tool.getBoundingClientRect(),b=d.getBoundingClientRect();if(a.right>b.left&&a.left<b.right){ifV.min=true;ifV.auto=true;}}
  if(!d&&ifV.auto){ifV.auto=false;ifV.min=false;}
  ifDrawNow();
 }else if(d)ifCardDraw();else if(ifCard)ifCardDraw();
 const sig=[ifMarks().size,[...ifMarks()].at(-1),boardMode].join();if(sig!==ifV.sig){ifV.sig=sig;ifDrawNow();}
 if(ifV.listen>Date.now()&&driveBusy!==ifV.driving){ifV.driving=driveBusy;ifDraw();}else if(driveBusy&&ifV.tab==='hoje')ifDraw();
 // Pagamento novo aparece em Hoje e em Resultados assim que o monitor termina.
 if(['hoje','resultados'].includes(ifV.tab)&&ifV.monRev!==monState.rev){ifV.monRev=monState.rev;ifDraw();}
 ifFoot();
 if(!ifV.min&&!d&&!jnRead.running&&(jnRead.at&&Date.now()-jnRead.at>9e5||ifV.again&&Date.now()>ifV.again&&!traffic.paused('batch'))&&!jnPending&&!ifV.sheet)ifFeed();
}
const ifNewBtn=el('button','Interface nova',head);ifNewBtn.type='button';ifNewBtn.style.cssText='flex:0 0 auto;background:#0b5a54;border-color:#7fc4bd;font-weight:700';ifNewBtn.title='Voltar para a janela nova';ifNewBtn.onclick=()=>ifSwitch('nova');head.insertBefore(ifNewBtn,jnOpenBtn);
setTimeout(()=>{if(ifOn())try{ifSwitch('nova');}catch(e){fault('interface','abrir','montar','critica',e);root.style.display='';}setInterval(()=>{try{ifTickNow();}catch(e){fault('interface','tela','acompanhar','visual',e);}},400);},0);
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
 if(t.matches('#crm360-occ-assist-toggle'))setTimeout(()=>{panelFold.userAssist=t.getAttribute('aria-expanded')==='true';},0);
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
