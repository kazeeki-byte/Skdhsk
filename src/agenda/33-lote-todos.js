// 0.10.13.0: Reagendar em lote todos os atrasados do Kanban, inclusive os de outros responsáveis.
// A lista vem do servidor (GET kanban/data, funil inteiro, sem os filtros da tela): o card não precisa estar carregado no quadro.
// Só o prazo muda: responsável, tag e etapa ficam como estão. Cards de outros só entram com a confirmação separada.
// O cards-status não devolve cards de outros. Por isso cada card é lido (load) antes do envio e relido logo depois.
var allQueue=null,allBusy=false,allError='',allNames={};
// <pure:lotTodos>
const lotSlot=v=>{const s=String(v||'').replace('T',' ').slice(0,16);return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(s)?s:'';};
// Nenhum filtro valendo na resposta do Kanban: tudo vazio, fora os padrões de ordem e de página.
function lotNoFilter(a){
 if(!a||typeof a!=='object')return false;
 return Object.entries(a).every(([k,v])=>['limit','offset','sort','tags_mode','pipeline_id'].includes(k)||k==='renewal_due_mode'&&v==='all'||v==null||v===''||v===false||v===0||v==='0'||Array.isArray(v)&&!v.length);
}
// Card aberto com o prazo mais próximo já vencido. now no formato AAAA-MM-DD HH:MM.
function lotLate(c,now){const due=lotSlot(c?.next_due_at);return !!c&&/^[1-9]\d*$/.test(String(c.id))&&/^\d+$/.test(String(c.owner_id??''))&&c.status==='open'&&!!due&&due<now;}
const lotOpen=(b,{opp,p,me,owner})=>{const o=b?.opportunity;return !!o&&String(o.id??o.opportunity_id)===opp&&String(o.pipeline_id)===p&&String(b.current_staff_id)===me&&String(o.owner_id)===owner&&!o.won_at&&!o.lost_at&&o.status==='open';};
// O que reagendar neste card. Qualquer dúvida vira erro e o card é pulado, sem envio.
function lotRead(b,{opp,p,me,owner,now}){
 const o=b?.opportunity;
 if(!o||String(o.id??o.opportunity_id)!==opp||String(o.pipeline_id)!==p||String(b.current_staff_id)!==me)throw Error('Confirme o usuário, o card e o funil no CRM.');
 if(o.won_at||o.lost_at||o.status!=='open')throw Error('O card não está mais aberto.');
 if(String(o.owner_id)!==owner)throw Error('O responsável do card mudou depois da contagem.');
 if(b.permissions?.schedule===false)throw Error('O CRM não deixa você agendar neste card.');
 const t=b.timeline;if(!Array.isArray(t?.items))throw Error('O CRM não mostrou o histórico deste card.');
 const list=t.items.filter(i=>i?.kind==='activity'&&!i.completed_at&&['pending','overdue'].includes(i.status)),n=Number(t.counts?.activity_pending);
 if(n>1||list.length>1)throw Error('O card tem '+Math.max(n||0,list.length)+' compromissos pendentes. Reagende pelo card.');
 if(n!==1||list.length!==1)throw Error('Compromisso pendente não confirmado pelo CRM.');
 const a=list[0],due=lotSlot(a.due_at),key=String(a.activity_id??'');
 if(!/^[1-9]\d*$/.test(key)||!due||String(a.opportunity_id)!==opp)throw Error('Compromisso do card sem confirmação.');
 if(String(a.owner_id)!==owner)throw Error('O compromisso é de outra pessoa, não do responsável do card.');
 if(due>=now)throw Error('O compromisso não está mais atrasado.');
 return {key,oldDue:due,stageId:String(o.stage_id??''),title:String(a.title||'')};
}
// Prazo no servidor depois do envio: 'done' (o novo), 'old' (o antigo) ou 'unknown'. Vale a mesma atividade, do mesmo responsável.
function lotState(b,{opp,p,me,owner,key,old,desired}){
 if(!lotOpen(b,{opp,p,me,owner}))return 'unknown';
 const hits=(b.timeline?.items||[]).filter(i=>i?.kind==='activity'&&String(i.activity_id)===String(key));
 if(hits.length!==1)return 'unknown';
 const a=hits[0],due=lotSlot(a.due_at);
 if(a.completed_at||!['pending','overdue'].includes(a.status)||String(a.owner_id)!==owner||String(a.opportunity_id)!==opp||!due)return 'unknown';
 return due===desired?'done':due===old?'old':'unknown';
}
// Responsáveis e quantos cards de cada um; os seus primeiro, depois do maior para o menor.
function lotOwners(items,me){
 const by=new Map();for(const x of items)by.set(x.owner,(by.get(x.owner)||0)+1);
 return [...by].map(([owner,n])=>({owner,n})).sort((a,b)=>(b.owner===me)-(a.owner===me)||b.n-a.n||+a.owner- +b.owner);
}
// </pure:lotTodos>
const lotNow=()=>{const d=new Date();return dateKey(d)+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');};
const allOn=()=>rbUI?.source==='all',allOwnerOf=k=>rbJob?.owners?.[k]||'';
const allName=o=>o===ME_ID?'Você':allNames[o]||SAN_OWNERS[o]||(o==='0'?'Sem responsável':'Responsável '+o);
const allPicked=()=>allQueue&&allQueue.p===activePipeline()?allQueue.items.filter(x=>allQueue.picked.has(x.id)):[];
const allOthers=()=>allPicked().filter(x=>x.owner!==ME_ID);
const allPeople=list=>lotOwners(list,ME_ID).map(v=>allName(v.owner)+' ('+v.n+')').join(', ');
async function allOverdue(){
 ensureBoardIdle();const p=activePipeline();if(!DEFAULTS[p])throw Error('Abra o Kanban de um funil para contar os atrasados.');
 rbUI.source='all';rbUI.allOk.checked=false;showTab('resched');if(allBusy)return;
 allBusy=true;allError='';allQueue=null;rbRender();
 try{
  const stages=await boardStages(p,{pipeline_id:p},a=>{if(!lotNoFilter(a))throw Error('O CRM aplicou um filtro na contagem. Limpe os filtros do Kanban e conte de novo.');});
  const now=lotNow(),items=[];
  for(const s of stages)for(const c of s.cards)if(lotLate(c,now)){const k=String(c.id);
   items.push({id:k,owner:String(c.owner_id),due:lotSlot(c.next_due_at),name:norm(c.company_display_name||c.title),stage:s.name,many:Number(c.task_signal_overdue_count)>1,blocked:!!cardBlocked(p,k),cad:dueInCadence(p,k)});}
  // O Kanban traz só o número do responsável; o nome vem de um card de cada um.
  for(const {owner} of lotOwners(items,ME_ID))if(owner!==ME_ID&&owner!=='0'&&!allNames[owner]){
   const x=items.find(v=>v.owner===owner);
   try{const o=(await readFinancialJSON('/admin/crm_kanban360/opportunity_center/load/'+x.id,{},'due')).data?.bootstrap?.opportunity;if(String(o?.owner_id)===owner&&o.owner_name)allNames[owner]=norm(o.owner_name);}catch(e){if(rbSessionLost())throw e;}
  }
  items.sort((a,b)=>a.due.localeCompare(b.due)||+a.id- +b.id);
  if(activePipeline()!==p)throw Error('O funil mudou durante a contagem.');
  allQueue={p,today:followDate(0),items,picked:new Set(items.filter(x=>allCan(x)&&!x.cad).map(x=>x.id))};
 }catch(e){allError=e.message;}
 finally{allBusy=false;rbRender();}
 if(allError)throw Error(allError);
}
// Com mais de um atrasado o lote não sabe qual mover: fica de fora, à vista na lista.
const allCan=x=>!x.blocked&&!x.many;
function allTouch(){rbUI.allOk.checked=false;allRender();rbRefresh();}
function allRender(){
 const u=rbUI;u.allBox.hidden=!allOn();if(!allOn())return;
 u.allOwners.replaceChildren();u.allList.replaceChildren();
 const q=allQueue?.p===activePipeline()?allQueue:null;if(!q)return;
 for(const {owner,n} of lotOwners(q.items,ME_ID)){
  const can=q.items.filter(x=>x.owner===owner&&allCan(x)&&!x.cad),on=can.filter(x=>q.picked.has(x.id)).length;
  const l=el('label',undefined,u.allOwners),cb=el('input',undefined,l);cb.type='checkbox';cb.checked=!!can.length&&on===can.length;cb.indeterminate=on>0&&on<can.length;cb.disabled=!can.length;
  cb.onchange=()=>{for(const x of can)if(cb.checked)q.picked.add(x.id);else q.picked.delete(x.id);allTouch();};
  l.append(document.createTextNode(' '+allName(owner)+' · '+n+(n===1?' atrasado':' atrasados')));
 }
 const many=q.items.filter(x=>x.many).length,cad=q.items.filter(x=>x.cad&&allCan(x)).length,held=q.items.filter(x=>x.blocked).length;
 const out=[many&&many+' com mais de um compromisso atrasado',held&&held+' com pendência de execução'].filter(Boolean);
 if(out.length)el('p','Ficam de fora: '+out.join(' · ')+'.',u.allOwners,'muted');
 if(cad)el('p',cad+' em cadência não '+(cad===1?'foi marcado':'foram marcados')+'. Dá para marcar em Escolher cards.',u.allOwners,'muted');
 for(const x of q.items){
  const card=el('div',undefined,u.allList,'sanItem'),l=el('label',undefined,card),cb=el('input',undefined,l);cb.type='checkbox';cb.checked=q.picked.has(x.id);cb.disabled=!allCan(x);
  cb.onchange=()=>{if(cb.checked)q.picked.add(x.id);else q.picked.delete(x.id);allTouch();};
  l.append(document.createTextNode(' '+x.name+' #'+x.id));
  el('p',allName(x.owner)+' · '+x.stage+' · venceu '+dm(x.due.slice(0,10))+' '+x.due.slice(11)+(x.blocked?' · pendência de execução':x.many?' · mais de um compromisso atrasado':'')+(x.cad?' · em cadência: reagendar aqui tira o card do ritmo':''),card,x.owner===ME_ID&&allCan(x)&&!x.cad?'muted':'warn');
 }
}
// Linha da confirmação separada e textos da tela. Devolve true enquanto o botão deve ficar travado.
function allRefresh(){
 const u=rbUI,on=allOn(),others=on?allOthers():[];
 u.srcAll.setAttribute('aria-pressed',String(on));u.srcAll.classList.toggle('primary',on);
 u.srcAll.textContent='Todos os atrasados do Kanban'+(allQueue?.p===activePipeline()?' ('+allQueue.picked.size+')':'');
 u.allOkLabel.hidden=!others.length;if(!others.length)u.allOk.checked=false;
 u.allOkText.textContent=' Confirmo reagendar '+others.length+(others.length===1?' card de outro responsável: ':' cards de outros responsáveis: ')+allPeople(others);
 if(!on)return false;
 if(allBusy){u.count.textContent='Contando os atrasados do funil…';u.info.textContent='';}
 else if(!allQueue||allQueue.p!==activePipeline()){u.count.textContent='Clique em Todos os atrasados do Kanban para contar';u.info.textContent=allError;u.info.className='warn';}
 else if(!allQueue.items.length)u.count.textContent='Nenhum atrasado neste funil';
 return allBusy||!!others.length&&!u.allOk.checked;
}
// Tira da contagem o que o lote concluiu.
function allAfterRun(){
 if(!allQueue)return;const ok=new Set((sanLog?.items||[]).filter(i=>i.status==='done').map(i=>i.id));
 allQueue.items=allQueue.items.filter(x=>!ok.has(x.id));for(const k of ok)allQueue.picked.delete(k);rbUI.allOk.checked=false;
}
async function allReadServer(r,p){
 const owner=allOwnerOf(r.id),j=await readFinancialJSON('/admin/crm_kanban360/opportunity_center/load/'+r.id,{cache:'no-store',timeoutMs:25000},'due');
 const a=lotRead(j.data?.bootstrap,{opp:r.id,p,me:ME_ID,owner,now:lotNow()});
 return {id:r.id,name:r.name,read:true,ok:false,include:true,key:a.key,oldDue:a.oldDue,stageId:a.stageId,server:true,title:norm(a.title),link:''};
}
