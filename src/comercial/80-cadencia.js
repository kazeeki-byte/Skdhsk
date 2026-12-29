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
const cadDisk=storedOnce([CAD_KEY,CAD_CFG_KEY],()=>{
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
// Várias mudanças de uma vez, sem espera no meio, viram uma gravação só no navegador (a primeira leitura da carteira fazia uma ou duas por card).
let cadHeld=null;
const cadAll=()=>cadHeld?.v||cadDisk();
function cadTogether(fn){
 if(cadHeld)return fn();cadHeld={v:null};
 try{return fn();}finally{const {v}=cadHeld;cadHeld=null;if(v)try{cadSave(v);}catch(e){fault('cadencia','carteira','gravar','operacional',e);}}
}
function cadGet(p,k){return cadAll()[p]?.[k]||null;}
function cadSave(v){if(cadHeld){cadHeld.v=v;return true;}try{persistChecked(localStorage,CAD_KEY,v);}catch{throw Error('Cadência local não salva. Confira o card sem repetir.');}cpSoon();if(currentTab==='day')try{dayRender();}catch{}if(currentTab==='cad')try{cadTabRender();}catch{}return true;}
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
 // Cadência encerrada ou tirada some deste navegador em 90 dias: uma nota mais velha que isso não pode trazer o card de volta.
 if(!s&&hist.day<followDate(-90))return '';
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
