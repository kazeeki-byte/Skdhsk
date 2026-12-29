// 0.13.0.0: os números de Resultados saem do CRM, não do histórico deste navegador. Só leitura.
// 1) Vendas e perdas: lista de oportunidades ganhas e perdidas + leitura em bloco (até 100 cards por pedido), que já traz data, valor final e motivo.
//    Conferido no CRM real em 28/12/2026: 127 de 127 ganhos com won_at e final_amount, 100 de 100 perdidos com lost_at, motivo e valor.
// 2) Tentativas e propostas: os contatos registrados no histórico de cada card (notas "Retomada N/M", WhatsApp, ligação e proposta).
// O que fica guardado aqui é só uma cópia: se o navegador perder, a próxima leitura traz de volta. Sem nomes nem textos, só número do card, datas, valor e motivo.
// <pure:resultados>
const RC_SINCE='2026-12-16'; // antes deste dia não existia a nota "Retomada N/M"
const RC_KINDS=['venda_ganha','oportunidade_perdida','motivo_perda_identificado','etapa_alterada','oportunidade_criada']; // o que o CRM responde melhor que o navegador
const rcTime=v=>/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(String(v||''))?String(v).replace('T',' ').slice(0,19):'';
const rcMs=v=>Date.parse(String(v).replace(' ','T'));
const rcMoney=(...l)=>{for(const v of l)if(v!=null&&v!==''&&Number.isFinite(Number(v)))return Math.round(Number(v)*100)/100;return 0;};
// Card fechado como a leitura em bloco mostra → o que a tela usa. null = não é venda nem perda sua, ou falta a data.
function rcCard(c,me){
 const s=c?.status,p=String(c?.pipeline_id??''),at=rcTime(s==='won'?c.won_at:s==='lost'?c.lost_at:'');
 if(!at||!['1','2'].includes(p)||String(c.owner_id)!==String(me))return null;
 const x={p,s,at,v:s==='won'?rcMoney(c.final_amount,c.amount):rcMoney(c.lost_value,c.amount),last:rcTime(c.last_interaction_at)};
 if(s==='lost'){const k=lossClassify(c.loss_reason_snapshot,c.loss_reason_other,c.closing_notes);Object.assign(x,{r:String(c.loss_reason_snapshot||'').slice(0,40),c:k.cat,via:k.via});}
 return x;
}
// Contatos registrados num card: d = dias em que você procurou o cliente, cad = primeira nota da cadência, pr = dias de proposta.
function rcTries(items,me,{text,dayOf}){
 const d=new Set(),pr=new Set();let cad='';
 for(const i of Array.isArray(items)?items:[]){
  const day=rcTime(i?.created_at).slice(0,10);if(i?.kind!=='interaction'||!day||/^[1-9]\d*$/.test(String(i.created_by??''))&&String(i.created_by)!==String(me))continue;
  const t=text(i.body||i.summary||'');
  if(/Retomada \d{1,2}\/\d{1,2} · /.test(t)){const on=/feita em \d{2}\/\d{2}/.test(t)&&dayOf(t)||day;d.add(on);if(!cad||on<cad)cad=on;}
  else if(i.type==='proposal')pr.add(day);
  else if(['whatsapp','call'].includes(i.type))d.add(day);
 }
 return {d:[...d].sort(),cad,pr:[...pr].sort()};
}
// Período e o anterior, para comparar. No mês, compara com os mesmos dias do mês passado: dia 28 com dia 28, não com o mês inteiro.
function rcPeriod(kind,now){
 const n=new Date(now),y=n.getFullYear(),m=n.getMonth(),day=n.getDate(),at=(...a)=>new Date(...a).getTime();
 if(kind==='mes'){
  const first=at(y,m,1),cut=at(y,m-1,day+1),name=new Date(y,m-1,1).toLocaleDateString('pt-BR',{month:'long'}),whole=cut>=first;
  return {from:first,to:now+1,prevFrom:at(y,m-1,1),prevTo:whole?first:cut,before:whole?'Em '+name:'Até '+day+' de '+name};
 }
 const len=+kind;return {from:at(y,m,day-len+1),to:now+1,prevFrom:at(y,m,day-2*len+1),prevTo:at(y,m,day-len+1),before:'Nos '+len+' dias anteriores'};
}
// Vendas e perdas do funil. Duplicidade não é perda comercial.
function rcTotals(cards,p,per){
 const z=()=>({n:0,v:0}),out={won:z(),wonPrev:z(),lost:z(),lostPrev:z()};
 for(const c of Object.values(cards)){
  if(c.p!==p||c.c==='duplicidade')continue;const t=rcMs(c.at),k=t>=per.from&&t<per.to?c.s:t>=per.prevFrom&&t<per.prevTo?c.s+'Prev':'';
  if(k){out[k].n++;out[k].v=Math.round((out[k].v+c.v)*100)/100;}
 }
 return out;
}
// Junta o CRM com o que só o navegador sabe (respostas marcadas e o que acabou de ser gravado), no formato do histórico comercial.
function rcEvents(cards,tries,local,p){
 const out=local.filter(e=>e.pipelineId===p&&!RC_KINDS.includes(e.eventType)),add=(k,eventType,occurredAt,more)=>out.push({opportunityId:k,pipelineId:p,cycleId:p+':'+k,eventType,occurredAt,recordedAt:occurredAt,source:'crm',...more});
 for(const [k,t] of Object.entries(tries))if(t.p===p){
  for(const d of t.d)add(k,'tentativa_realizada',d+'T12:00:00');for(const d of t.pr)add(k,'proposta_enviada',d+'T12:00:00');if(t.cad)add(k,'cadencia_iniciada',t.cad+'T00:00:00');
 }
 for(const [k,c] of Object.entries(cards))if(c.p===p&&c.s==='lost')add(k,'motivo_perda_identificado',c.at,{lossReason:c.r,lossCategory:c.c,lossVia:c.via});
 return out;
}
// Clientes únicos no período, não ações.
function rcFunnel(events,per){
 const n=type=>new Set(events.filter(e=>{const t=rcMs(e.occurredAt||e.recordedAt);return e.eventType===type&&t>=per.from&&t<per.to;}).map(e=>e.cycleId)).size;
 return {tried:n('tentativa_realizada'),replied:n('resposta_confirmada'),proposal:n('proposta_enviada')};
}
// Perdidos "Sem retorno" que não passaram pela cadência. Só desde que a nota da cadência existe: antes disso não dá para saber.
function rcQuiet(events,per){
 const from=Math.max(per.from,rcMs(RC_SINCE+' 00:00')),cad=new Map();
 for(const e of events)if(e.eventType==='cadencia_iniciada'){const t=rcMs(e.occurredAt||e.recordedAt);if(!(cad.get(e.cycleId)<=t))cad.set(e.cycleId,t);}
 const l=events.filter(e=>{const t=rcMs(e.occurredAt);return e.eventType==='motivo_perda_identificado'&&lossFold(e.lossReason)==='sem retorno'&&t>=from&&t<per.to;});
 return {total:l.length,out:l.filter(e=>!(cad.get(e.cycleId)<=rcMs(e.occurredAt))).length,since:from>per.from};
}
// </pure:resultados>
const RC_KEY='sphubs-resultados-crm-v1',RC_FRESH=6e5,RC_GAP=3e4,RC_DAYS=190;
const rc={running:false,stop:false,text:'',error:'',next:0,fails:0,dirty:false,began:0,looked:0,rev:0,bad:new Map()};
let rcMem=null,rcRaw;
const rcNew=()=>({won:0,lost:0,cards:{},tries:{}});
// A cópia é comum às abas. Estragada, é descartada e lida de novo.
function rcData(){
 const raw=localStorage.getItem(RC_KEY);if(rcMem&&raw===rcRaw)return rcMem;
 let v=null;try{v=JSON.parse(raw||'null');}catch(e){fault('resultados','leitura','guarda','operacional',e,{recoverable:true});}
 const map=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
 rcRaw=raw;rcMem=map(v)&&map(v.cards)&&map(v.tries)&&Object.values(v.tries).every(t=>Array.isArray(t?.d)&&Array.isArray(t.pr))?v:rcNew();rc.rev++;return rcMem;
}
function rcPut(change){
 const v=rcData();change(v);const old=followDate(-RC_DAYS);
 for(const [k,t] of Object.entries(v.tries))if((t.last||'').slice(0,10)<old)delete v.tries[k];
 try{const raw=JSON.stringify(v);localStorage.setItem(RC_KEY,raw);rcRaw=raw;}catch(e){fault('resultados','leitura','salvar','operacional',e,{recoverable:true});}
 rc.rev++;cpSoon();rcDraw();
}
function rcDraw(){if(ifV.tab==='resultados'&&!ifV.min)ifDraw();}
function rcSay(t){rc.text=t;rcDraw();}
const rcClock=t=>new Date(t).toLocaleString('pt-BR',{...(dateKey(new Date(t))===followDate(0)?{}:{day:'2-digit',month:'2-digit'}),hour:'2-digit',minute:'2-digit'}).replace(', ',' às ');
const rcFrom=()=>{const d=followDate(-180);return d>RC_SINCE?d:RC_SINCE;};
// Históricos que a janela já abriu para a cadência servem aqui também: nada é lido duas vezes. last = o último contato que a janela guardou do card.
const rcTaken=new Map();
function rcTake(p,k,r){
 if(!r.tries||!r.last||r.last<rcFrom())return;
 if(!rcTaken.size)setTimeout(()=>{const l=[...rcTaken];rcTaken.clear();rcPut(v=>{for(const [k,t] of l)v.tries[k]=t;});},500);
 rcTaken.set(k,{p,last:r.last,...r.tries});
}
// Uma venda ou perda acabou de acontecer aqui: a próxima olhada busca de novo no CRM.
function rcTouch(ev){if(['venda_ganha','oportunidade_perdida'].includes(ev.eventType)&&ev.source!=='importacao')rc.dirty=true;}
async function rcGate(){while(jnRun.job&&!rc.stop)await wait(300);if(rc.stop)throw jnStop('',{halt:true});}
async function rcClosed(status,force){
 const name=status==='won'?'vendas':'perdas',seen=new Map();
 for(let page=1;;page++){
  if(page>JN_MAX_PAGES)throw Error('Lista de '+name+' maior que o previsto.');
  await rcGate();rcSay('Lendo a lista de '+name+' no CRM, página '+page+'…');
  const html=await dsListPage(status,page);let got;
  // Total múltiplo de 100: a página seguinte vem sem a tabela. Na primeira, tabela ausente é mudança do CRM e não pode apagar o que já foi lido.
  try{got=jnListRows(html);}catch(e){if(page>1&&!/<tr[^>]*>[^]*detail\/\d/.test(html))break;throw e;}
  for(const x of got.list)if(DEFAULTS[x.p]&&x.owner&&dsMine(x.owner)){seen.set(x.id,x.valor);cp.names.set(x.id,x.nome);}
  if(got.rows<100||!got.list.length)break;
 }
 const have=rcData().cards,now=Date.now(),recent=followDate(-35);
 // Relê o que é novo, o que mudou de valor e, uma vez por dia, o que fechou há pouco: data e motivo ainda podem ser corrigidos no CRM.
 const todo=[...seen].filter(([k,g])=>{const c=have[k];return force||!c||c.s!==status||c.g!==g||now-c.t>864e5&&c.at.slice(0,10)>=recent;}).map(([k])=>k).sort((a,b)=>+b-+a);
 let missed=0;
 for(let n=0;n<todo.length;n+=BLOCK_MAX){
  await rcGate();rcSay('Lendo '+name+' no CRM: '+n+' de '+todo.length+'…');
  const ids=todo.slice(n,n+BLOCK_MAX),got=await crmBlock('1',ids);
  rcPut(v=>{for(const k of ids){const x=rcCard(got.get(k),ME_ID);if(x)v.cards[k]={...x,g:seen.get(k),t:Date.now()};else{missed++;delete v.cards[k];}}});
 }
 rcPut(v=>{for(const [k,c] of Object.entries(v.cards))if(c.s===status&&!seen.has(k))delete v.cards[k];v[status]=Date.now();});
 return missed;
}
// Cards com contato desde que a cadência existe e cujo histórico ainda não foi contado, do contato mais novo para o mais antigo.
function rcTodo(){
 const {cards,tries}=rcData(),from=rcFrom(),out=new Map(),add=(k,p,last)=>{if(last&&last>=from&&rcTaken.get(k)?.last!==last&&tries[k]?.last!==last&&rc.bad.get(k)!==last)out.set(k,{k,p,last});};
 for(const [k,c] of Object.entries(cards))add(k,c.p,c.last);
 if(jnRead.complete)for(const [k,c] of Object.entries(jnCards()))if(!c.lite&&!cards[k])add(k,c.p,c.last);
 return [...out.values()].sort((a,b)=>b.last.localeCompare(a.last));
}
async function rcReadTries(){
 const todo=rcTodo();
 for(let n=0;n<todo.length;n+=JN_GROUP){
  await rcGate();rcSay('Contando as tentativas pelo histórico do CRM: '+n+' de '+todo.length+'…');
  const part=todo.slice(n,n+JN_GROUP),got=await jnTimelines(part.map(x=>x.k));
  rcPut(v=>part.forEach((x,i)=>{const g=got[i];if(g.status==='fulfilled')v.tries[x.k]={p:x.p,last:x.last,...g.value.tries};else rc.bad.set(x.k,x.last);}));
  if(got.every(g=>g.status!=='fulfilled')||traffic.paused('batch'))throw got.find(g=>g.status!=='fulfilled')?.reason||Error('Leitura em pausa.');
 }
}
const rcOld=()=>{const v=rcData();return rc.dirty||Date.now()-Math.min(v.won,v.lost)>RC_FRESH;};
async function rcRun(force=false){
 if(rc.running)return;Object.assign(rc,{running:true,stop:false,error:'',began:Date.now(),text:'Lendo vendas e perdas no CRM…'});if(force)rc.bad.clear();rcDraw();
 try{
  await navigator.locks.request('sphubs-resultados-leitura',{ifAvailable:true},async lock=>{
   if(!lock){rc.next=Date.now()+5000;return;} // outra aba está lendo; o que ela gravar aparece aqui
   if(force||rcOld()){
    rc.dirty=false;const missed=await rcClosed('won',force)+await rcClosed('lost',force);
    if(missed)fault('resultados','leitura','bloco','operacional',Error('Cards fechados sem dados na leitura em bloco: '+missed),{recoverable:true});
   }
   await rcReadTries();Object.assign(rc,{fails:0,next:0});
  });
 }catch(e){
  if(e.halt)rc.next=Date.now()+RC_FRESH;
  else{rc.fails++;rc.error=e.message;rc.next=Math.max(Date.now()+Math.min(3e5,3e4*2**(rc.fails-1)),traffic.freeAt('batch'));fault('resultados','leitura','geral','operacional',e,{recoverable:true});}
 }finally{Object.assign(rc,{running:false,text:''});rc.rev++;rcDraw();}
}
// Chamada com Resultados à vista. Lê sozinha quando a cópia passou de 10 minutos ou falta contar algum histórico.
function rcLook(){
 const now=Date.now();if(now-rc.looked<1500)return;rc.looked=now;const rev=rc.rev;rcData();if(rc.rev!==rev)rcDraw();
 if(rc.running||now<rc.next||rc.began&&now-rc.began<RC_GAP&&!rcTodo().length||traffic.paused('batch')||scanning||busy||jnRun.job)return;
 if(rcOld()||rcTodo().length)rcRun();
}
