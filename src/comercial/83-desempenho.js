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
 return traffic.read(async()=>{const r=await fetch(url,{credentials:'same-origin',redirect:'error'});if(!r.ok)throw Error('Lista de oportunidades: código '+r.status+'.');return r.text();},'batch');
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
     const o=(await readFinancialJSON(lossLoadURL(k),{},'batch'))?.data?.bootstrap?.opportunity;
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
