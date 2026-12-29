// 0.10.0.0: Janela nova do Gerenciador, aba Cadência. Esta parte lê, direto do servidor do CRM, a lista de cards abertos do Caio e o
// histórico de cada um (só GET). A tentativa vem das notas "Retomada N/M" que o próprio Gerenciador grava no CRM, então a cadência
// aparece mesmo em outro computador. No navegador ficam só número do card, tentativa e datas; nomes e valores ficam na memória da aba.
// <pure:janela>
// Resume o histórico comercial de um card. dayOf devolve a data de uma nota de inclusão ("tentativa N feita em dd/mm"); text limpa HTML.
const JN_AUTO=/^\s*Tarefa alterada .*sistema/i; // aviso que o próprio CRM escreve no histórico: não é atendimento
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
  else if(!notes.length&&!/^Cadência ·/.test(x.text.trim())&&!JN_AUTO.test(x.text))newer=true;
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
 const out={...old,exact:true};delete out.tries; // os contatos para Resultados são recontados no histórico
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
const jnRead={running:false,stop:false,text:'',done:0,total:0,error:'',at:0,complete:false,have:new Set()}; // have = funil já listado antes de a leitura inteira terminar
const jnInfo=new Map(); // número do card → {p,nome,sub,stage,valor,u}. Só memória da aba.
// O que já foi lido de cada card, guardado no navegador e comum às abas. Cada aba grava só os cards em que mexeu; o resto vem do que estiver salvo.
// Até a 0.11.1.1 cada aba tinha a sua cópia e a última a salvar apagava o que a outra tinha lido.
let jnCache=null,jnCacheRaw=null;const jnDirty=new Set();
// Esta guarda é só uma cópia do que está no CRM: estragada, é descartada e lida de novo, sem parar as gravações.
function jnDisk(raw){
 try{const c=JSON.parse(raw||'{}').cards||{};if(typeof c!=='object'||Array.isArray(c))throw Error('Formato inesperado.');return c;}
 catch(e){fault('janela','leitura','guarda','operacional',e,{recoverable:true});return {};}
}
function jnMerge(){
 const raw=localStorage.getItem(JN_CARDS_KEY);if(jnCache&&raw===jnCacheRaw)return;
 const disk={},old=Date.now()-7*864e5,mem=jnCache||(jnCache={});jnCacheRaw=raw;
 for(const [k,x] of Object.entries(jnDisk(raw)))if(id(k)&&x&&DEFAULTS[x.p]&&Array.isArray(x.pend)&&x.at>old)disk[k]=x;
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
// O funil da tela vem primeiro. each(o que já veio, funil) roda a cada funil terminado.
async function jnBoard(each=()=>{}){
 const seen=new Map();
 for(const p of Object.keys(DEFAULTS).sort((a,b)=>(b===ifV.p)-(a===ifV.p))){
  for(const s of await boardStages(p,{pipeline_id:p,owner_id:ME_ID},jnOwnOnly,jnGate))for(const c of s.cards)if(jnOwnCard(c))
   seen.set(String(c.id),{id:String(c.id),p,nome:norm(c.title),sub:norm(c.lead_display_name||c.company_display_name),stage:s.name,owner:ME_NAME,valor:norm(c.amount_display),due:blockSlot(c.next_due_at),ownerId:ME_ID,stageId:id(s.id),tags:ifTagIds(c.tags),u:jnListSign(c)});
  each(seen,p);
 }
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
  // Sem responsável escrito, não dá para dizer que é seu. Tag e última mudança esta lista não traz.
  for(const x of list)if(DEFAULTS[x.p]&&x.owner&&dsMine(x.owner))seen.set(x.id,{...x,ownerId:ME_ID,tags:null,stageId:(DS_STAGES[x.p]||[]).find(s=>fold(s[1])===fold(x.stage))?.[0]||''});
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
 // Registro de outra oportunidade no meio do histórico não conta. Se nenhum é deste card, a resposta não serve.
 const t=j?.data||j,items=Array.isArray(t?.items)?t.items.filter(i=>i?.opportunity_id==null||id(i.opportunity_id)===k):null;
 if(!items||!items.length&&t.items.length)throw Error('Histórico do card #'+k+' sem confirmação.');
 const r=jnReadTimeline(items,cadCfg(),ME_ID,{text:payText,dayOf:cadHistDay});
 r.tries=rcTries(items,ME_ID,{text:payText,dayOf:cadHistDay});cpNote(k,r.inter);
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
 rcTake(p,k,r);
 try{jnAdopt(p,k,r);}catch(e){fault('janela','leitura','cadencia','operacional',e);}
}
// 0.12.0.0: a lista do Kanban traz a hora da última mudança de cada card. Só quem mudou desde a última vez tem o histórico aberto de novo; antes, cada
// atualização repetia a lista inteira e uma leitura em bloco de todos (~13 s sem nada mudado, medido em 23/12/2026).
async function jnReadAll(force=false){
 if(jnRead.running)return;
 Object.assign(jnRead,{running:true,stop:false,error:'',done:0,total:0,text:'Lendo a lista de cards…'});jnDraw();
 try{
  if(force||!jnRead.complete||Date.now()-jnRead.at>6e5){
   // Primeira leitura desta aba: o funil da tela aparece assim que chega, sem esperar o outro. No CRM real, com 318 cards e as consultas do próprio CRM no
   // meio, a tela ficava 10 s vazia (24/12/2026). Só a lista completa vale como carteira (complete); até lá, nada do que estava guardado é apagado.
   let seen;const since=Date.now(),first=!jnRead.complete;jnRead.have.clear();
   try{seen=await jnBoard((got,p)=>{if(!first||jnRead.have.size)return;for(const [k,x] of got)jnInfo.set(k,x);jnRead.have.add(p);ifRetouch(since);jnDraw();});jnRead.miss=0;}
   // A lista antiga, bem mais pesada, só entra quando o Kanban mudou de formato ou falhou três vezes seguidas: com o CRM em dificuldade, ela só atrapalha.
   // No painel antigo a leitura não volta sozinha, então a lista entra na primeira falha.
   catch(e){if(e.halt||traffic.paused('batch')||e.transient&&ifOn()&&(jnRead.miss=(jnRead.miss||0)+1)<3)throw e;fault('janela','leitura','kanban','operacional',e,{recoverable:true});seen=await jnOldList();}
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
  // Card que a lista confirma igual continua valendo. Sem isto, quem passava 7 dias sem mudar saía da guarda no meio do uso.
  for(const [k,x] of jnInfo)if(x.u&&cards[k]?.u===x.u&&now-cards[k].at>864e5)keep(k,{at:now});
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
  // Ela só mostra o primeiro compromisso: card com mais de um tem o histórico relido, para não continuar parado depois que o outro foi resolvido.
  const known=todo.filter(k=>cards[k]?.sig&&!cards[k].others&&!(cards[k].pend.length>1));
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
  jnRead.total=todo.length;let failed=0,drawn=Date.now(),saved=drawn;
  for(let n=0;n<todo.length;n+=JN_GROUP){
   await jnGate();
   jnRead.text='Lendo a cadência no CRM: '+jnRead.done+' de '+todo.length;jnDrawFoot();
   const ks=todo.slice(n,n+JN_GROUP).filter(k=>jnInfo.has(k)),at=performance.now(),got=await jnTimelines(ks);
   // Card gravado, aqui ou em outra aba, enquanto este histórico vinha: o que foi gravado é mais novo e fica.
   cadTogether(()=>got.forEach((g,i)=>{const k=ks[i],x=jnInfo.get(k);if(g.status!=='fulfilled')failed++;else if(x&&!jnNewer(k,at))jnStore(x.p,k,g.value,{u:x.u});}));
   const bad=got.find(g=>g.status==='rejected');if(bad&&(traffic.paused('batch')||failed>=5))throw bad.reason;
   jnRead.done+=ks.length;
   if(Date.now()-saved>3000){saved=Date.now();jnSaveCards();}
   if(Date.now()-drawn>2000){drawn=Date.now();jnDraw();}
  }
  if(failed)jnRead.error=failed+(failed===1?' card não foi lido.':' cards não foram lidos.');
 }catch(e){if(e.halt)return;jnRead.error=e.message;fault('janela','leitura','ler','operacional',e,{recoverable:true});}
 finally{jnRead.running=false;jnRead.text='';jnSaveCards();jnDraw();cpSoon();}
}
