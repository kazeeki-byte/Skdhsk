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
try{for(const k of Object.keys(localStorage))if(k.startsWith(drivePrefix)&&!k.startsWith(drivePrefix+'pref:'))localStorage.removeItem(k);}catch{}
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
       !cardBlocked('2',k)&&!resultAll()['2']?.[k]?.attended&&cached.end===contracts.get(cached.contract)?.end&&cached.client===contracts.get(cached.contract)?.client){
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
    const j=await readFinancialJSON('/admin/crm_kanban360/opportunity_center/load/'+k),b=j.data?.bootstrap,o=b?.opportunity;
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
 const j=await readFinancialJSON('/admin/crm_kanban360/opportunity_center/load/'+k);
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
  if(o.last_interaction_at||resultAll()['2']?.[k]?.attended)return review('Atividade ou atendimento registrado');
  return null;
 }
 if(availability!=='Virgem')return review(due+' · '+availability+(owner&&owner!=='0'?' · já tem outro responsável':''));
 if(!owner&&!['',null].includes(o.owner_id))return review(due+' · responsável incerto');
 if(cardBlocked('2',k)||b.next_activity?.id||o.last_interaction_at||resultAll()['2']?.[k]?.attended)return review(due+' · atividade ou atendimento registrado');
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
   const attended=resultAll()['2']||{};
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
