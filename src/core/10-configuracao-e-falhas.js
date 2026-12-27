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
