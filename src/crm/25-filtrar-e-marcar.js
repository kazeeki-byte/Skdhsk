// 0.10.6.0: filtrar e marcar. Conta no servidor os seus cards que se encaixam (tag, tempo e etapa), aplica o mesmo filtro no Kanban,
// carrega todos e marca só os que vieram na contagem. Nada é gravado: as ações em lote continuam com as próprias conferências.
// 0.10.14.0: escolha de atendente e de qualquer tag. O CRM devolve 0 quando o filtro pede outro dono (24/12/2026), então para os outros
// o pedido vai sem dono e cada card é separado aqui pelo responsável que o CRM informa.
const FF_OWNERS=[[ME_ID,'Eu ('+ME_SHORT+')'],...Object.entries({...USERS,'25':{short:'Amanda'},'136':{short:'Juliana'},'24':{short:'Thiago'},'31':{short:'Delmar'}}).filter(([k])=>k!==ME_ID).map(([k,u])=>[k,u.short]),['','Todos']];
const ffOwnerName=k=>k===ME_ID?ME_SHORT:(FF_OWNERS.find(x=>x[0]===k)||[])[1]||(k?'Responsável nº '+k:'Sem responsável');
const FF_LIMIT=100,FF_PAGES=30,FF_DAYS_MAX=3650;
let ffUI=null,ffPlan=null,ffPrev=null,ffBusy=false;
// <pure:filtrar>
// Filtros do pedido. "Sem a minha tag" não existe no CRM: o pedido vai sem tag e ffKeep separa pela tag de cada card.
function ffQuery(p,me,myTag,o){
 const q={pipeline_id:p};
 if((o.owner??me)===me)q.owner_id=me;
 if(o.stage)q.stage_id=o.stage;
 if(o.tag==='com')q['tag_ids[0]']=myTag;
 if(/^t\d+$/.test(o.tag))q['tag_ids[0]']=o.tag.slice(1);
 if(o.tag==='nenhuma')q.tags_none='1';
 if(o.time==='funil'&&o.days)q.created_days_ago=String(o.days);
 if(o.time==='etapa'&&o.days)q.stage_idle_days=String(o.days);
 return q;
}
// Intervalo digitado. Até vazio = sem limite. Devolve o que falta corrigir em error.
function ffDays(from,to,top){
 const a=String(from??'').trim(),b=String(to??'').trim(),days=a?Number(a):0,max=b?Number(b):null,ok=n=>Number.isInteger(n)&&n>=0&&n<=top;
 if(!a&&!b||!ok(days)||max!==null&&!ok(max)||!days&&max===null)return {error:'Informe os dias, de 1 a '+top+'.'};
 return max!==null&&max<days?{error:'O Até precisa ser igual ou maior que o De.'}:{days,max};
}
// O CRM só filtra "há N dias ou mais". O Até sai de um segundo pedido: quem já passou do limite.
const ffPast=o=>o.time&&o.max!=null?{...o,days:o.max+1}:null;
// O CRM devolve os filtros que usou. Se ignorou algum, a contagem não vale.
function ffApplied(q,a){
 if(!a||typeof a!=='object')return false;
 const num=k=>a[k]==null?'':String(a[k]);
 return ['owner_id','stage_id','created_days_ago','stage_idle_days'].every(k=>num(k)===(q[k]||''))&&
  [].concat(a.tag_ids||[]).map(String).join()===(q['tag_ids[0]']||'')&&!!+a.tags_none===!!q.tags_none;
}
// Confere cada card de novo: do atendente escolhido (vazio = todos), aberto e com a tag pedida. Sem a lista de tags não dá para decidir.
function ffKeep(c,me,myTag,o){
 if(!c||!/^[1-9]\d*$/.test(String(c.id))||c.status!=='open')return false;
 const owner=o.owner??me;if(owner&&String(c.owner_id)!==owner)return false;
 if(!o.tag)return true;
 if(!Array.isArray(c.tags))throw Error('O CRM não informou as tags dos cards.');
 const tags=c.tags.map(t=>String(t?.id));
 return /^t\d+$/.test(o.tag)?tags.includes(o.tag.slice(1)):o.tag==='com'?tags.includes(myTag):o.tag==='sem'?!tags.includes(myTag):!tags.length;
}
// O CRM guarda as tags do filtro como tag_ids[0], tag_ids[1]…; para devolver à tela ele espera uma lista.
function ffSnapshot(params){
 const out={tag_ids:[]};
 for(const [k,v] of Object.entries(params||{}))if(/^tag_ids\[\d+\]$/.test(k))out.tag_ids.push(String(v));else out[k]=v;
 return out;
}
// </pure:filtrar>
const ffTag=()=>SAN_OWNER_TAG[ME_ID];
function ffOptions(){
 const u=ffUI,o={owner:u.owner.value,tag:u.tag.value,time:u.time.value,days:0,max:null,stage:u.stage.value};
 if(o.time){const d=u.days.validity.badInput||u.max.validity.badInput?{error:'Informe os dias só com números.'}:ffDays(u.days.value,u.max.value,FF_DAYS_MAX);if(d.error)throw Error(d.error);Object.assign(o,d);}
 return o;
}
async function ffGet(path,q){
 return (await readFinancialJSON('/admin/crm_kanban360/kanban/'+path+'?'+new URLSearchParams(q),{cache:'no-store',timeoutMs:25000},'batch'))?.data;
}
// Todos os cards do funil que passam nos filtros q, por etapa: [{name,id,cards}]. O total de cada etapa tem de fechar com o do CRM.
async function boardStages(p,q,check,each){
 // Card que entrou ou saiu no meio da contagem: conta de novo uma vez antes de desistir.
 try{return await boardOnce(p,q,check,each);}catch(e){if(!e.moved)throw e;return boardOnce(p,q,check,each);}
}
async function boardOnce(p,q,check,each){
 await each?.();
 const d=await ffGet('data',{...q,limit:FF_LIMIT}),stages=d?.board?.stages;
 if(!Array.isArray(stages)||String(d.board.pipeline?.id)!==p)throw Error('O CRM não respondeu a contagem deste funil.');
 check(d.filters?.applied);
 const out=[];let pages=1;
 for(const s of stages){
  const seen=new Map((s.cards||[]).map(c=>[String(c.id),c]));let more=s.has_more,next=s.next_offset;
  while(more){
   if(++pages>FF_PAGES)throw Error('Lista grande demais. Escolha uma etapa.');
   await each?.();
   const before=seen.size,r=await ffGet('stage_cards',{...q,stage_id:s.stage.id,offset:next??before,limit:FF_LIMIT});
   if(!Array.isArray(r?.cards)||String(r.stage_id)!==String(s.stage.id))throw Error('O CRM não respondeu uma página da lista.');
   for(const c of r.cards)seen.set(String(c.id),c);
   if(r.has_more&&seen.size===before)throw Error('A lista do CRM parou de avançar. Tente de novo.');
   more=r.has_more;next=r.next_offset;
  }
  if(seen.size!==Number(s.count))throw Object.assign(Error('A carteira mudou durante a contagem. Conte de novo.'),{moved:true});
  out.push({id:s.stage.id,name:norm(s.stage.name)||'Etapa '+s.stage.id,cards:[...seen.values()]});
 }
 return out;
}
async function ffRead(p,o){
 const q=ffQuery(p,ME_ID,ffTag(),o),ids=new Set(),byStage=[],owners=new Map();
 const list=x=>boardStages(p,x,a=>{if(!ffApplied(x,a))throw Error('O CRM não aplicou todos os filtros. Nada foi marcado.');});
 const all=await list(q),late=ffPast(o),past=new Set();
 if(late)for(const s of await list(ffQuery(p,ME_ID,ffTag(),late)))for(const c of s.cards)past.add(String(c.id));
 for(const s of all){
  const mine=s.cards.filter(c=>!past.has(String(c.id))&&ffKeep(c,ME_ID,ffTag(),o)),kept=mine.map(c=>String(c.id));
  for(const c of mine){const k=+c.owner_id?String(c.owner_id):'';owners.set(k,(owners.get(k)||0)+1);}
  if(kept.length)byStage.push([s.name,kept.length]);
  for(const k of kept)ids.add(k);
 }
 return {p,o,q,ids,byStage,owners:[...owners].sort((a,b)=>b[1]-a[1])};
}
// Uma ação por vez nesta caixa, com os campos travados enquanto o CRM responde.
async function ffRun(text,fn){
 if(ffBusy)throw Error('Aguarde a contagem em andamento.');
 ensureBoardIdle();const p=activePipeline();if(!DEFAULTS[p])throw Error('Abra o Kanban Comercial ou Renovações.');
 ffBusy=true;ffUI.note.textContent=text;ffRefresh();
 try{return await fn(p);}catch(e){ffUI.note.textContent=e.message;throw e;}finally{ffBusy=false;ffRefresh();}
}
const ffCount=()=>ffRun('Contando no CRM…',async p=>{
 const o=ffOptions();ffPlan=null;
 const plan=await ffRead(p,o);if(activePipeline()!==p)throw Error('O funil mudou durante a contagem. Conte de novo.');
 ffPlan=plan;ffUI.note.textContent='';say(plan.ids.size+' cards se encaixam. Nada foi gravado.');
});
// Troca o filtro na própria tela do CRM e espera o Kanban redesenhar.
function ffNow(){
 const F=window.Crm360KanbanFilters,$=window.jQuery;
 if(!$||typeof F?.applyToUi!=='function'||typeof F.collectParams!=='function'||typeof window.crm360KanbanReload!=='function')throw Error('Os filtros do Kanban mudaram no CRM. Nada foi marcado.');
 return {filters:ffSnapshot(F.collectParams()),search:$('#crm360-kanban-search').val()||'',due:$('#crm360-kanban-renewal-due').val()||'all'};
}
async function ffBoard(filters,search,due){
 const F=window.Crm360KanbanFilters,$=window.jQuery,s=$('#crm360-kanban-search'),d=$('#crm360-kanban-renewal-due');
 F.applyToUi(filters);s.val(search);d.val(due);if($.fn.selectpicker&&d.hasClass('selectpicker'))d.selectpicker('refresh');
 await new Promise((ok,no)=>{
  const name='crm360:kanban:board-settled.sphubsFiltrar',timer=setTimeout(()=>{$(document).off(name);no(Error('O Kanban demorou para responder. Recarregue a página.'));},95000);
  $(document).off(name).one(name,()=>{clearTimeout(timer);ok();});
  try{window.crm360KanbanReload();}catch(e){clearTimeout(timer);$(document).off(name);no(e);}
 });
 if(one('#crm360-kanban-board .crm360-kanban-load-error'))throw Error('O Kanban não carregou com o filtro. Tente de novo.');
}
const ffMark=()=>ffRun('Aplicando o filtro e carregando os cards…',async p=>{
 const plan=ffPlan;if(!plan||plan.p!==p||!plan.ids.size)throw Error('Conte os cards primeiro.');
 if(plan.ids.size>BOARD_MAX)throw Error('São '+plan.ids.size+' cards e o limite é '+BOARD_MAX+'. Escolha uma etapa ou mais dias.');
 const before=ffNow();if(!ffPrev||ffPrev.p!==p)ffPrev={p,...before};
 await ffBoard(ffSnapshot(plan.q),'','all');
 await loadFullBoard();
 if(!lastLoad?.completed||lastLoad.pipelineId!==p)throw Error('Nem todos os cards carregaram, e nada foi marcado. '+(lastLoad?.stopReason||'')+' Tente de novo.');
 ensureBoardIdle();if(activePipeline()!==p||ffPlan!==plan)throw Error('O funil mudou. Conte de novo.');
 const live=liveMarkMap(),found=[...plan.ids].filter(k=>live.has(k)),missing=plan.ids.size-found.length;
 boardSelection.clear();for(const k of found)boardSelection.add(k);boardPid=p;boardMode=true;sanInvalidate();syncBoardMarks();
 ffUI.note.textContent=found.length+(found.length===1?' card marcado':' cards marcados')+'. Escolha a ação abaixo.'+(missing?' '+missing+' não apareceram no Kanban e ficaram de fora.':'');
 say(ffUI.note.textContent);ffUI.note.scrollIntoView({block:'start'});
});
const ffRestore=()=>ffRun('Voltando ao filtro de antes…',async p=>{
 const old=ffPrev;if(!old||old.p!==p)throw Error('Não há filtro anterior guardado neste funil.');
 await ffBoard(old.filters,old.search,old.due);ffPrev=null;scan();syncBoardMarks();
 ffUI.note.textContent='O Kanban voltou ao filtro de antes.'+(boardSelection.size?' As marcações continuam, mas o lote só roda com os cards carregados.':'');
});
function ffStages(){
 const list=all('#crm360-kanban-board .crm360-kanban-column[data-stage-id]').map(c=>[id(c.dataset.stageId),norm(one('.crm360-kanban-column-header',c)?.firstChild?.textContent)]).filter(([k,n])=>k&&n);
 const s=ffUI.stage,old=s.value,sig=JSON.stringify(list);if(!list.length||s.dataset.sig===sig)return;
 s.dataset.sig=sig;s.replaceChildren(new Option('Todas as etapas',''));for(const [k,n] of list)s.add(new Option(n,k));
 if(list.some(([k])=>k===old))s.value=old;
}
function ffRefresh(){
 const u=ffUI;if(!u)return;ffStages();
 const p=activePipeline();if(ffPlan&&ffPlan.p!==p)ffPlan=null;
 const n=ffPlan?.ids.size||0,off=ffBusy||scanning||busy;
 u.days.parentElement.hidden=u.max.parentElement.hidden=!u.time.value;
 for(const e of [u.owner,u.tag,u.time,u.days,u.max,u.stage])e.disabled=off;
 u.count.disabled=off||!DEFAULTS[p];
 u.info.textContent=!ffPlan?'':n?(n===1?'1 card se encaixa':n+' cards se encaixam')+' · '+ffPlan.byStage.map(([k,v])=>k+': '+v).join(', ')+(ffPlan.o.owner?'':'. Por atendente: '+ffPlan.owners.map(([k,v])=>ffOwnerName(k)+' '+v).join(', ')+'.'):'Nenhum card se encaixa.';
 u.info.hidden=!ffPlan;
 u.mark.hidden=!n;u.mark.disabled=off||n>BOARD_MAX;u.mark.textContent=n===1?'Marcar 1 card':'Marcar '+n+' cards';
 u.over.hidden=n<=BOARD_MAX;u.back.hidden=ffPrev?.p!==p;u.back.disabled=off;u.note.hidden=!u.note.textContent;
}
{
 const box=el('div',undefined,wallet,'section'),u={};wallet.insertBefore(box,boardBox);
 el('h4','Filtrar e marcar',box);el('p','Só cards abertos deste funil. Todos inclui os seus e os dos outros atendentes. Marcar troca o filtro do Kanban e substitui as marcações atuais.',box,'muted');
 u.owner=field(box,'Atendente','select',FF_OWNERS);
 u.tag=field(box,'Tag','select',[['','Com ou sem tag'],...(ffTag()?[['com','Com a minha tag'],['sem','Sem a minha tag']]:[]),['nenhuma','Sem nenhuma tag'],...Object.entries(sanTagCatalog).filter(([k])=>k!==ffTag()).map(([k,n])=>['t'+k,'Com a tag '+n]).sort((a,b)=>a[1].localeCompare(b[1],'pt-BR',{sensitivity:'base'}))]);
 u.time=field(box,'Tempo','select',[['','Qualquer tempo'],['funil','No funil há'],['etapa','Parado na etapa há']]);
 u.days=field(box,'De (dias)','number');u.max=field(box,'Até (dias) · vazio = sem limite','number');for(const e of [u.days,u.max]){e.min='0';e.max=String(FF_DAYS_MAX);e.step='1';}u.days.value='30';
 u.stage=field(box,'Etapa','select',[['','Todas as etapas']]);
 u.count=btn(box,'Ver quantos se encaixam',ffCount);u.count.classList.add('primary');
 u.info=el('p','',box,'counter');u.over=el('p','O limite é de '+BOARD_MAX+' marcados por vez. Escolha uma etapa ou mais dias.',box,'warn');
 u.mark=btn(box,'Marcar',ffMark);u.mark.classList.add('primary');u.note=el('p','',box,'muted');
 u.back=btn(box,'Voltar ao filtro de antes',ffRestore);
 for(const e of [u.owner,u.tag,u.time,u.days,u.max,u.stage])e.addEventListener('input',()=>{ffPlan=null;u.note.textContent='';ffRefresh();});
 for(const [e,t] of [[u.owner,'Atendente'],[u.tag,'Tag'],[u.time,'Tempo'],[u.stage,'Etapa']])e.setAttribute('aria-label',t);
 ffUI=u;ffRefresh();
 try{window.jQuery?.(document).on('crm360:kanban:board-settled.sphubsFiltrarTela',()=>ffRefresh());}catch(e){fault('filtrar','tela','iniciar','operacional',e);}
}
