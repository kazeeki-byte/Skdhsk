// Aba Meu dia: atendidos hoje, falta classificar e aguardando retorno há mais tempo.
const dayView=views.day;let dayUI=null;
{
 const v=dayView,u={};const hero=el('div',undefined,v,'sanHero');el('h4','Meu dia',hero);u.count=el('p','',hero,'sanCount');u.sub=el('p','',hero,'muted');
 const actions=el('div',undefined,hero,'row');
 u.chips=el('div',undefined,hero,'dayChips');u.nextBtn=btn(actions,'Próximo da fila',()=>dayNext());u.nextBtn.classList.add('primary');hero.insertBefore(u.chips,actions);
 btn(actions,'Reagendar marcados',()=>dayToBatch());
 u.queue=el('p','',hero,'muted');u.due=el('details',undefined,v,'section');
 u.dueHead=el('summary','Compromissos vencidos',u.due);
 // 0.9.5.1: atalho direto para reagendar em lote os seus vencidos que não estão em cadência.
 u.dueGo=btn(u.due,'Reagendar meus atrasados fora da cadência',()=>myOverdue());u.dueGo.classList.add('primary');
 u.dueList=el('div',undefined,u.due,'sanList');
 u.idle=el('details',undefined,v,'section');u.idleHead=el('summary','Sem atendimento recente',u.idle);
 u.days=field(u.idle,'Dias desde o último atendimento local','number');u.days.min=1;u.days.max=45;u.days.value=5;u.days.onchange=dayRender;
 u.idleList=el('div',undefined,u.idle,'sanList');
 const fc=el('div',undefined,v,'section');u.fc=fc;el('h4','Falta classificar',fc);el('p','Atendimentos registrados hoje pelo gerenciador e ainda sem resultado. Abra o card e use a faixa "Resultado".',fc,'muted');u.todo=el('div',undefined,fc,'sanList');
 const aw=el('div',undefined,v,'section');el('h4','Aguardando retorno há 5 dias ou mais',aw);el('p','Quando o cliente responder, abra o card e use "Atualizar resultado".',aw,'muted');u.wait=el('div',undefined,aw,'sanList');
 const rs=el('div',undefined,v,'section');el('h4','Retomar até hoje',rs);u.resume=el('div',undefined,rs,'sanList');
 el('p','O resumo considera atendimentos registrados pelo gerenciador, inclusive em lote. Contatos feitos diretamente no CRM podem faltar. Se houver várias atividades no mesmo card, escolha a correta no histórico do CRM.',v,'muted');
 el('p','Textos e modelos novos ficam nesta aba até a página ser recarregada. Operações incertas devem ser conferidas em Pendências.',v,'muted');
 dayUI=u;
}
let dayQueue=[];
function dayNext(){
 ensureBoardIdle();
 const p=activePipeline(),live=liveMarkMap();
 const x=dayQueue.find(x=>x.p===p&&live.has(x.id)&&!cardBlocked(p,x.id));
 if(!x)throw Error('Sem próximos cards disponíveis. Carregue o funil ou confira Pendências.');
 sanOpenReport(x,p);
 dayQueue=dayQueue.filter(y=>y!==x);dayQueue.push(x);
}
async function dayToBatch(){
 ensureBoardIdle();const p=activePipeline();
 if(p!==boardPid||!boardSelection.size)throw Error('Marque os cards desejados no Kanban primeiro.');
 scan();rbUI.source='marks';showTab('resched');
}
function dayRender(){
 renewVisibility();
 if(!dayUI)return;const u=dayUI,p=activePipeline(),today=followDate(0),m=(resultNow()[p])||{};
 const list=Object.entries(m).map(([id,e])=>({id,...e}));const live=liveMarkMap();
 const name=x=>(norm(live.get(x.id)?.querySelector('a.crm360-card-title')?.textContent)||'Card')+' #'+x.id;
 const todays=list.filter(x=>x.attended&&x.day===today),todo=todays.filter(x=>!x.result),wait=list.filter(x=>x.attended&&(x.result==='aguardando'||!x.result)&&x.day<today&&(x.set||x.day)<=followDate(-5)).sort((a,b)=>(a.set||a.day).localeCompare(b.set||b.day)),resume=list.filter(x=>x.result==='retomar'&&x.until&&x.until<=today).sort((a,b)=>a.until.localeCompare(b.until));
 u.count.textContent=DEFAULTS[p]?`${todays.length} atendidos hoje · ${todo.length} a classificar`:'Abra o Kanban de um funil.';
 u.sub.textContent=DEFAULTS[p]?(p==='1'?'Funil Comercial':'Funil Renovações')+' · '+dm(today):'';
 const fill=(box,items,line,empty)=>{box.replaceChildren();if(!items.length){el('p',empty,box,'muted');return;}for(const x of items){const c=el('div',undefined,box,'sanItem');el('strong',name(x),c);el('p',line(x),c,'muted');btn(c,'Abrir card #'+x.id,()=>sanOpenReport({id:x.id},p));}};
 fill(u.todo,todo,()=> 'Atendido hoje · sem resultado','Nada a classificar.');
 fill(u.wait,wait,x=>(x.result?'Aguardando retorno desde ':'Atendido sem resultado em ')+dm(x.set||x.day),'Ninguém aguardando há 5 dias ou mais.');
 fill(u.resume,resume,x=>'Retomar em '+dm(x.until),'Nenhum retorno vencido.');
 const due=[];
 for(const [k,c] of live){
  const signals=all('.crm360-card-task-signal',c);
  if(signals.length===1&&classify(signals[0])==='overdue')due.push({id:k,day:(c.dataset.nextDueAt||'').slice(0,10),mine:dueOwner(p,k,c).owner==='mine',cad:dueInCadence(p,k)});
 }
 due.sort((a,b)=>a.day.localeCompare(b.day));
 const idle=list.filter(x=>x.attended&&x.result!=='perdido'&&x.day<=followDate(-Math.min(45,Math.max(1,+u.days.value||5)))).sort((a,b)=>a.day.localeCompare(b.day));
 const blocked=holdEntries().filter(e=>e.pipeline===p&&e.blocked);
 const assigned=due.filter(x=>x.mine),free=assigned.filter(x=>!x.cad);
 let cadIds=[];try{cadIds=cadDueIds(p);}catch{}
 const ids=new Set([...cadIds,...todo,...resume,...assigned,...wait].map(x=>typeof x==='string'?x:x.id));
 const queued=dayQueue.filter(x=>x.p===p&&ids.delete(x.id));
 dayQueue=queued.concat(Array.from(ids,id=>({id,p})));
 u.queue.textContent=(p===boardPid&&boardSelection.size?boardSelection.size+' marcados no Kanban · ':'')+'Fila do dia: '+dayQueue.length+' card(s), na ordem retomadas, a classificar, retornos, vencidos seus e aguardando.';
 // 0.8.8.0: contadores do dia clicáveis, cada um leva ao lugar onde se resolve.
 u.nextBtn.textContent=dayQueue.length?'Próximo da fila ('+dayQueue.length+')':'Próximo da fila';
 u.chips.replaceChildren();
 const chip=(n,label,go,warn)=>{const b=el('button',undefined,u.chips,'dayChip'+(n&&warn?' warn':'')+(n?'':' zero'));b.type='button';el('strong',String(n),b);el('span',label,b);b.onclick=()=>{try{go();}catch(e){say(e.message);}};};
 const to=e=>{if(!e)return;if(e.tagName==='DETAILS')e.open=true;e.scrollIntoView({block:'start',behavior:'smooth'});};
 try{if(monState.pays)chip(monState.groups.length,'pagamentos novos',()=>to(monUI.box),true);}catch{/* monitor ainda não montado */}
 chip(cadIds.length,'retomadas',()=>to(cadDayUI?.box));
 chip(todo.length+resume.length,'a classificar / retornos',()=>to(todo.length||!resume.length?u.fc:u.resume.parentElement));
 chip(due.length,'vencidos'+(due.length?' ('+assigned.length+' seus · '+free.length+' fora da cadência)':''),()=>{if(free.length)myOverdue();else to(u.due);});
 chip(blocked.length,'pendências',()=>showTab('holds'),true);
 u.dueHead.textContent=due.length+' vencidos no Kanban carregado · '+assigned.length+' seus na última leitura · '+free.length+' fora da cadência';
 u.dueGo.textContent='Reagendar meus atrasados fora da cadência ('+free.length+')';u.dueGo.disabled=!free.length;
 u.idleHead.textContent=idle.length+' sem atendimento recente no gerenciador';
 fill(u.dueList,due,x=>(validDay(x.day)?dm(x.day)+' · ':'')+(x.mine?'Seu na última leitura'+(x.cad?' · em cadência':''):'Confira o responsável no CRM'),'Sem vencidos visíveis.');
 fill(u.idleList,idle,x=>'Último atendimento local em '+dm(x.day),'Sem cards neste intervalo.');
 try{payRender();}catch{/* seção de pagamentos ainda não montada */}
 try{cadDayRender();}catch(e){console.warn('SPHubs cadência',e);}
}
