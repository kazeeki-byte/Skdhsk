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
