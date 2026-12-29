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
  else{rcTouch(ev);cpSoon();evState.saved++;evMetaPut(m=>{const day=dateKey(new Date());m.n=(m.n||0)+1;m.since=m.since||day;m.last=ev.recordedAt;m.byType[ev.eventType]=(m.byType[ev.eventType]||0)+1;});}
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
