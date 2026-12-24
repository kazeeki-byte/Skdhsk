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
 const pend=list.filter(i=>i.kind==='activity'&&num(i.activity_id)&&['pending','overdue'].includes(i.status)&&!i.completed_at).map(i=>({key:num(i.activity_id),due:slot(i.due_at),mine:num(i.owner_id)===String(me)})).sort((a,b)=>a.due.localeCompare(b.due));
 return {c:last?.c||'',n:last?.n||0,day:last?.day||'',days,newer:!!last&&newer,pend,base:inter.reduce((m,x)=>Math.max(m,x.id),0),inter};
}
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
 if(!pend.some(x=>x.key!==job.key&&x.due===target))return 'mudou';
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
function jnLite(old,p,due,now){
 if(old&&(old.pend[0]?.due||'')===due)return null;
 return {p,pend:due?[{key:'',due,mine:true}]:[],others:0,days:[],c:'',n:0,newer:false,base:0,sig:'',lite:true,at:now};
}
// </pure:janela>
const JN_CARDS_KEY='sphubs-janela-cards-v1',JN_MAX_PAGES=40;
const JN_BLOCK_MS=120000; // com a lista recente, reabrir a janela não repete o bloco antes disso
const JN_GROUP=3,JN_GROUP_SLOW_MS=6000; // históricos por vez; medido em 23/12/2026: 3 juntos 0,32 s por card, 6 juntos 0,31 s
const jnRead={quiet:new Set(),blockAt:0,running:false,stop:false,text:'',done:0,total:0,error:'',at:0,complete:false};
const jnInfo=new Map(); // número do card → {p,nome,sub,stage,valor}. Só memória da aba.
let jnCache=null;
function jnCards(){
 if(jnCache)return jnCache;
 const v=read(localStorage,JN_CARDS_KEY),out={},old=Date.now()-7*864e5;
 for(const [k,x] of Object.entries(v.cards||{}))if(id(k)&&x&&DEFAULTS[x.p]&&Array.isArray(x.pend)&&x.at>old)out[k]=x;
 return jnCache=out;
}
function jnSaveCards(){try{localStorage.setItem(JN_CARDS_KEY,JSON.stringify({cards:jnCards()}));}catch(e){fault('janela','leitura','salvar','operacional',e);}}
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
// Carteira pela leitura do Kanban: menos pedidos que a lista de oportunidades e já com o compromisso de cada card.
async function jnBoard(){
 const seen=new Map(),quiet=new Set(),days=String(jnQuietDays(Date.now())),each=async()=>{await jnWaitWriter();if(jnRead.stop)throw jnStop('',{halt:true});};
 const mine=c=>id(c?.id)&&String(c.owner_id)===ME_ID&&c.status==='open';
 const owner=a=>{if(String(a?.owner_id)!==ME_ID)throw Error('O CRM não filtrou os seus cards.');};
 for(const p of Object.keys(DEFAULTS))for(const s of await boardStages(p,{pipeline_id:p,owner_id:ME_ID},owner,each))for(const c of s.cards)if(mine(c))
  seen.set(String(c.id),{id:String(c.id),p,nome:norm(c.title),sub:norm(c.lead_display_name||c.company_display_name),stage:s.name,owner:ME_NAME,valor:norm(c.amount_display),due:blockSlot(c.next_due_at),ownerId:ME_ID,stageId:id(s.id),tags:ifTagIds(c.tags)});
 // Sem esta separação a leitura continua certa, só mais longa: todos os históricos são abertos.
 try{
  for(const p of Object.keys(DEFAULTS))for(const s of await boardStages(p,{pipeline_id:p,owner_id:ME_ID,no_interaction_days:days},a=>{owner(a);if(String(a.no_interaction_days)!==days)throw Error('O CRM não separou os cards sem contato.');},each))for(const c of s.cards)if(mine(c))quiet.add(String(c.id));
 }catch(e){if(e.halt||traffic.paused('batch'))throw e;quiet.clear();fault('janela','leitura','sem_contato','operacional',e,{recoverable:true});}
 return {seen,quiet};
}
async function jnOldList(){
 const seen=new Map();
 for(let page=1;page<=JN_MAX_PAGES;page++){
  await jnWaitWriter();if(jnRead.stop)throw jnStop('',{halt:true});
  const {list,rows}=jnListRows(await dsListPage('open',page));
  for(const x of list)if(DEFAULTS[x.p]&&dsMine(x.owner))seen.set(x.id,x);
  if(rows<100||!list.length)return {seen,quiet:new Set()};
 }
 throw Error('Lista de cards maior que o previsto.');
}
const jnTimelineUrl=k=>'/admin/crm_kanban360/opportunity_center/timeline/'+k+'?page=1&limit=50&type=commercial_activity&sort=newest';
async function jnTimeline(k,scope='batch'){
 return jnTimelineOf(k,await readFinancialJSON(jnTimelineUrl(k),scope==='proof'?{cache:'no-store',timeoutMs:20000}:{},scope));
}
// Um grupo de históricos na mesma vez da fila de leituras. Só libera a fila quando todos terminam; cada um acerta ou falha sozinho.
function jnTimelines(ks){
 return traffic.read(()=>Promise.allSettled(ks.map(async k=>jnTimelineOf(k,await performRead(jnTimelineUrl(k),{},'batch')))),'batch',JN_GROUP_SLOW_MS);
}
function jnTimelineOf(k,j){
 const t=j?.data||j;
 if(!Array.isArray(t?.items)||t.items.some(i=>i?.opportunity_id!=null&&id(i.opportunity_id)!==k))throw Error('Histórico do card #'+k+' sem confirmação.');
 const r=jnReadTimeline(t.items,cadCfg(),ME_ID,{text:payText,dayOf:cadHistDay});
 r.others=Math.max(0,(Number(t.counts?.activity_pending)||0)-r.pend.length)+r.pend.filter(x=>!x.mine).length;
 return r;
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
// sig: assinatura do card na leitura em bloco feita ANTES do histórico. Sem ela (gravação da própria janela), a próxima leitura relê o card.
function jnStore(p,k,r,sig=''){
 jnCards()[k]={p,pend:r.pend.map(x=>({key:x.key,due:x.due,mine:x.mine})),others:r.others,days:r.days.slice(-12),c:r.c,n:r.n,newer:r.newer,base:r.base,sig,at:Date.now()};
 try{jnAdopt(p,k,r);}catch(e){fault('janela','leitura','cadencia','operacional',e);}
}
const jnActive=k=>cadGet(jnInfo.get(k).p,k)?.st==='ativa'; // na cadência deste navegador: o histórico é sempre lido
async function jnReadAll(force=false){
 if(jnRead.running)return;
 Object.assign(jnRead,{running:true,stop:false,error:'',done:0,total:0,text:'Lendo a lista de cards…'});jnDraw();
 try{
  if(force||!jnRead.complete||Date.now()-jnRead.at>6e5){
   let got;const since=Date.now();
   try{got=await jnBoard();}
   catch(e){if(e.halt||traffic.paused('batch'))throw e;fault('janela','leitura','kanban','operacional',e,{recoverable:true});got=await jnOldList();}
   const {seen,quiet}=got;jnRead.quiet=quiet;
   jnInfo.clear();for(const [k,x] of seen)jnInfo.set(k,x);
   ifRetouch(since);jnRead.complete=true;jnRead.at=Date.now();
   for(const k of Object.keys(jnCards()))if(!jnInfo.has(k))delete jnCards()[k];
   for(const k of quiet)if(jnInfo.has(k)&&!jnActive(k)&&!jnBusyCard(k)){const x=jnInfo.get(k),c=jnLite(jnCards()[k],x.p,x.due,Date.now());if(c)jnCards()[k]=c;}
   jnDraw();
  }
  // 0.10.3.0: um bloco diz quem mudou desde a última leitura; o histórico só é aberto para esses. Sem o bloco, vale a regra por tempo de antes.
  const sigs=new Map(),ids=[...jnInfo.keys()].filter(k=>!jnRead.quiet.has(k)||jnActive(k));
  if(force||Date.now()-jnRead.blockAt>JN_BLOCK_MS)try{
   for(let n=0;n<ids.length;n+=BLOCK_MAX){
    await jnWaitWriter();if(jnRead.stop)return;
    jnRead.text='Vendo o que mudou: '+n+' de '+ids.length;jnDrawFoot();
    for(const [k,c] of await crmBlock('1',ids.slice(n,n+BLOCK_MAX))){const s=blockSign(c);if(s)sigs.set(k,s);}
   }
   jnRead.blockAt=Date.now();
  }catch(e){if(traffic.paused('batch'))throw e;fault('janela','leitura','bloco','operacional',e,{recoverable:true});}
  const all=cadAll(),cards=jnCards(),now=Date.now(),active=jnActive;
  const todo=ids.filter(k=>!cards[k]||cards[k].lite||(sigs.has(k)?cards[k].sig!==sigs.get(k):now-cards[k].at>(active(k)?18e5:432e5)));
  // Primeiro quem já está na cadência, do mais urgente para o menos.
  todo.sort((a,b)=>active(b)-active(a)||(active(a)?all[jnInfo.get(a).p][a].next.localeCompare(all[jnInfo.get(b).p][b].next):0)||+b-+a);
  jnRead.total=todo.length;let failed=0;
  for(let n=0;n<todo.length;n+=JN_GROUP){
   await jnWaitWriter();if(jnRead.stop)return;
   jnRead.text='Lendo a cadência no CRM: '+jnRead.done+' de '+todo.length;jnDrawFoot();
   const ks=todo.slice(n,n+JN_GROUP),got=await jnTimelines(ks);
   got.forEach((g,i)=>{if(g.status==='fulfilled')jnStore(jnInfo.get(ks[i]).p,ks[i],g.value,sigs.get(ks[i]));else failed++;});
   const bad=got.find(g=>g.status==='rejected');if(bad&&(traffic.paused('batch')||failed>=5))throw bad.reason;
   jnRead.done+=ks.length;jnSaveCards();jnDraw();
  }
  if(failed)jnRead.error=failed+(failed===1?' card não foi lido.':' cards não foram lidos.');
 }catch(e){if(e.halt)return;jnRead.error=e.message;fault('janela','leitura','ler','operacional',e,{recoverable:true});}
 finally{jnRead.running=false;jnRead.text='';jnSaveCards();jnDraw();}
}
