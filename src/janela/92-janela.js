// 0.10.0.0: Janela nova, aba Cadência. Uma tabela cliente × tentativas, um clique por ação, sem confirmação: a ação aparece na hora, fica
// 6 segundos esperando um Desfazer quando é em lote (um cliente só grava na hora, pedido do Caio em 24/12/2026) e só então entra na fila de gravação (91-gravacao.js). Nada aqui envia mensagem a cliente.
const JN_UNDO_MS=6000;
let jnUI=null,jnPending=null;
const jnView={open:false,f:'hoje',tipo:'',q:'',cur:'',mark:new Set(),msg:'Um cliente grava na hora. Em lote, você tem alguns segundos para desfazer.',hist:false,novo:'',inc:null};
const jnName=k=>jnInfo.get(k)?.nome||ifNames.get(k)||'Card #'+k;
const jnUtil=day=>{while(rbOff(day))day=rbAddDays(day,1);return day;};
const jnDays=(c,i)=>{const P=cadCfg()[c];return i<P.passos.length?P.passos[i][0]:P.perdido;};
function jnSay(t){jnView.msg=t;jnDrawFoot();}
// 0.12.0.0: ao gravar, o cliente seguinte aparece no mesmo lugar, com o mesmo botão. O segundo clique de um clique duplo, ou a tecla Enter segurada, caía
// nele e gravava um atendimento que não houve. uiTwice só vale durante o próprio clique; as ações que gravam olham antes de começar.
let uiRepeat=false,uiTwice=false;
window.addEventListener('keydown',e=>{uiRepeat=e.repeat;},true);window.addEventListener('keyup',()=>{uiRepeat=false;},true);
window.addEventListener('click',e=>{uiTwice=e.detail>1||uiRepeat;if(uiTwice)setTimeout(()=>{uiTwice=false;},0);},true);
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
 return {jid:Date.now().toString(36)+'-'+r.id+'-'+Math.random().toString(36).slice(2,7),p:r.p,id:r.id,how,ch,note:o.note,date,time,key:old?.key||'',due:old?.due||'',...(r.c.lite?{lite:true}:{}),outcome:o.outcome||'',st:'fila',base:null,sent:0};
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
 if(uiTwice)return false;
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
function jnHold(items){jnPending={items,timer:items.length>1?setTimeout(jnCommit,JN_UNDO_MS):0};if(items.length>1)jnWarm(jnPending);}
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
 const cur=q.find(j=>j.jid===jnRun.job),rest=q.filter(j=>j.st!=='erro'&&!j.later).length-1;
 set(u.queue,(jnPending?'Esperando para gravar: '+jnPending.items.length+(err?', ':''):cur?'Gravando '+jnName(cur.id)+' ('+(jnRun.step||'preparando')+')'+(rest>0?', faltam '+rest:'')+(err?', ':''):n?n+' na fila'+(jnRun.step?', '+jnRun.step:'')+(err?', ':''):err?'':'Tudo gravado')+(err?err+(err===1?' gravação':' gravações')+' com problema':''));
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
