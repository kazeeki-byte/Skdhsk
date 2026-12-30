// 0.11.0.0: interface nova. Esta parte leva para a mesma fila de gravação (91-gravacao.js) o que antes só existia em lote no painel antigo:
// marcar perdido e mudar tag, responsável e etapa. São os mesmos pedidos do CRM usados no Saneamento e nos Perdidos em lote.
// Cada card é relido antes de gravar e conferido depois. Perda enviada e não confirmada nunca é reenviada.
// <pure:interface>
// Ids das tags de um card da lista do Kanban. null = o CRM não informou.
const ifTagIds=v=>Array.isArray(v)?v.map(t=>String(t&&typeof t==='object'?t.id:t)).filter(t=>/^[1-9]\d*$/.test(t)).sort():null;
// Passos, em ordem, para levar um card do estado lido ao pedido. o = {owner,tag,stage,stageName}; tag: '' não muda, 'sync' = a do responsável
// final, ou o número da tag. ownerTag = {responsável: tag}. Só as tags de responsável são trocadas; as comerciais ficam.
function ifSteps(before,o,{me,ownerTag}){
 const target=o.owner||before.owner,tags=new Set(before.tags),steps=[];let cur={...before};
 if(o.tag){
  const t=o.tag==='sync'?ownerTag[target]:o.tag;if(!t)throw Error('Não sei qual é a tag deste responsável.');
  for(const k of Object.values(ownerTag))if(k!==t)tags.delete(k);
  tags.add(t);
 }
 const want=[...tags].sort(),push=(kind,patch)=>{const after={...cur,...patch};steps.push({kind,before:cur,after});cur=after;};
 // O CRM só deixa mexer em tag e etapa de card seu: quem vem para você troca de dono primeiro; quem sai de você, por último.
 if(before.owner!==me&&target===me)push('owner',{owner:target});
 const tagDiff=JSON.stringify([...cur.tags].sort())!==JSON.stringify(want),stageDiff=!!o.stage&&cur.stage!==o.stage;
 if((tagDiff||stageDiff)&&cur.owner!==me)throw Error('O card é de outra pessoa.');
 if(tagDiff)push('tag',{tags:want});
 if(stageDiff)push('stage',{stage:o.stage,stageName:o.stageName});
 if(cur.owner!==target)push('owner',{owner:target});
 return steps;
}
// Onde a janela fica. pos = barrinha solta {x,y,up}; sem pos, encostada no canto de baixo do lado dock. h = altura desejada.
function ifPlaceAt({pos,dock,w,h,bar,W,H}){
 const fit=(v,size,max)=>Math.max(8,Math.min(max-8-size,v)),tall=Math.min(h,H-16);
 if(!pos)return {x:dock==='left'?Math.min(12,W-w):Math.max(0,W-12-w),y:H-12-tall<8?8:H-12-tall,h:tall};
 return {x:fit(pos.x,w,W),y:fit(pos.up?pos.y+bar-tall:pos.y,tall,H),h:tall};
}
// Ao abrir: para baixo se couber; se não couber, para o lado com mais espaço.
function ifOpensUp(y,{h,bar,H}){const below=H-y-8,above=y+bar-8;return below<Math.min(h,H-16)&&above>below;}
// Compromisso vencido: na hora marcada, como no CRM. Sem hora, só no dia seguinte. due e now = 'AAAA-MM-DD HH:MM'.
const ifPast=(due,now)=>!!due&&(due.length>10?due<=now:due<now.slice(0,10));
// </pure:interface>
const ifNow=()=>{const d=new Date();return dateKey(d)+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');};
let ifOwnerNow=null; // responsável recém-gravado, enquanto o card aberto ainda mostra o antigo
const ifNames=new Map(); // número → nome dos cards já vistos nesta aba
const ifBoards={'1':null,'2':null}; // funil → {at,stages:[{id,name}],cards:Map}: todos os responsáveis, só memória
const ifRead={busy:'',error:''};
// Lista do funil com os cards de todos. O CRM devolve a carteira inteira quando o pedido vai sem responsável.
async function ifReadBoard(p){
 if(ifRead.busy)return;
 ifRead.busy=p;ifRead.error='';ifDraw();const since=Date.now();
 try{
  const got=await boardStages(p,{pipeline_id:p},a=>{if(a?.owner_id)throw Error('O CRM filtrou a lista por responsável.');},jnGate),cards=new Map();
  for(const s of got)for(const c of s.cards){
   const k=id(c.id);if(!k||c.status!=='open')continue;const ownerId=+c.owner_id?String(c.owner_id):'';
   cards.set(k,{id:k,p,nome:norm(c.title),sub:norm(c.lead_display_name||c.company_display_name),stage:s.name,stageId:id(s.id),ownerId,valor:norm(c.amount_display),due:blockSlot(c.next_due_at),tags:ifTagIds(c.tags)});ifNames.set(k,norm(c.title));
  }
  ifBoards[p]={at:Date.now(),stages:got.map(s=>({id:id(s.id),name:s.name})),cards};ifRetouch(since);jnTellBoard(p);
 }catch(e){if(e.halt)return;ifRead.error=e.message;fault('interface','leitura','quadro','operacional',e,{recoverable:true});}
 finally{ifRead.busy='';ifDraw();}
}
// 0.11.1.1: o card aberto já traz responsável, etapa, tags e compromisso. Numa aba nova, as ações do card de outra pessoa saem daqui,
// sem esperar a carteira e o Kanban inteiros. Quando a leitura geral chega, ela vale mais que isto.
let ifLoose=null; // {boot,c}
function ifCardBoot(k,p){const b=window.crm360CenterState?.bootstrap,o=b?.opportunity;return o&&id(o.id??o.opportunity_id)===k&&id(o.pipeline_id)===p&&id(b.current_staff_id)===ME_ID&&(!o.status||o.status==='open')?b:null;}
function ifCardInfo(k,p,b){const o=b.opportunity;return {id:k,p,nome:norm(o.title)||ifNames.get(k)||'Card #'+k,sub:'',stage:norm((Array.isArray(b.stages)?b.stages:[]).find(s=>id(s?.id)===id(o.stage_id))?.name)||(DS_STAGES[p]||[]).find(x=>x[0]===id(o.stage_id))?.[1]||'',stageId:id(o.stage_id),ownerId:id(o.owner_id),valor:'',due:'',tags:ifTagIds(b.tags)};}
function ifLooseSet(k,p){
 const b=ifCardBoot(k,p);if(!b||ifLoose?.boot===b)return;
 const x=plFromLoad(b),known='next_due_at' in x;ifLoose={boot:b,c:{...ifCardInfo(k,p,b),due:known?blockSlot(x.next_due_at):'',noDue:!known}};
}
function ifLooseGet(k){
 const c=ifLoose?.c;if(c?.id!==k||c.ownerId===ME_ID)return null;
 const job=jnQueue().find(j=>j.id===k),wait=!!jnPending?.items.some(x=>x.id===k),day=c.due.slice(0,10);
 return {...c,r:null,mine:false,job,wait,day,late:ifPast(c.due,ifNow()),s:null,P:null,kind:'fora'};
}
// Gravação feita no meio de uma leitura geral: a lista que chega depois ainda traz o card como era. O que foi gravado aqui vale mais.
const ifTouched=new Map(); // card → {at,lost} ou {at,card}
function ifRetouch(since){
 for(const [k,t] of ifTouched){
  if(Date.now()-t.at>6e5)ifTouched.delete(k);
  if(t.at<since)continue;if(t.lost){ifDropCard(k);continue;}
  const {ownerId,tags,stage,stageId}=t.card;ifPatch(k,{ownerId,tags,stage,stageId});
  if(ownerId!==ME_ID)jnInfo.delete(k);else if(!jnInfo.has(k))jnInfo.set(k,{...t.card,owner:ME_NAME});
 }
}
function ifPatch(k,patch){for(const c of [ifLoose?.c.id===k?ifLoose.c:null,jnInfo.get(k),ifBoards['1']?.cards.get(k),ifBoards['2']?.cards.get(k)])if(c)Object.assign(c,patch);}
function ifDropCard(k){if(ifLoose?.c.id===k)ifLoose.c={...ifLoose.c,id:''};jnInfo.delete(k);jnCutCard(k);for(const b of Object.values(ifBoards))b?.cards.delete(k);}
// Card que saiu (perdido) ou mudou (dono, tag, etapa), gravado nesta aba ou em outra: acerta tudo o que a tela já sabia dele.
function ifGone(k){ifDropCard(k);ifTouched.set(k,{at:Date.now(),lost:true});ifOwnMarks.delete(k);if(boardSelection.delete(k))try{syncBoardMarks();}catch{}jnSaveCards();}
function ifMoved(k,was,now){
 if(was)ifTouched.set(k,{at:Date.now(),card:{...was,...now}});ifPatch(k,now);
 if(now.ownerId!==ME_ID){jnInfo.delete(k);jnCutCard(k);jnSaveCards();}
 else if(!jnInfo.has(k)&&was)jnInfo.set(k,{...was,...now,owner:ME_NAME});
}
// Card que a leitura geral ainda não trouxe (página recém-aberta no card): lê só ele.
async function ifEnsure(k,p){
 if(jnInfo.has(k)&&jnCards()[k])return;
 const b=ifCardBoot(k,p)||await plLoad(k,p);if(id(b.opportunity.owner_id)!==ME_ID)return;
 // O card aberto já traz os 15 registros mais novos. Só pede o histórico quando há mais do que isso.
 const t=jnFromBoot(k,b)||await jnTimeline(k,'due');
 // A leitura geral pode ter chegado enquanto isso: o que ela trouxe fica.
 if(!jnInfo.has(k))jnInfo.set(k,{...ifCardInfo(k,p,b),owner:ME_NAME});
 jnStore(p,k,t);jnSaveCards();ifDraw();
}
// O card como o CRM acabou de mostrar, aberto na tela ou relido: acerta a janela e as outras abas. O que já foi mudado depois dessa leitura não volta atrás.
let ifTakeBoot=null;const ifTakeAt=new Map(),ifSoon=new Map();
async function ifTake(b,at){
 const o=b?.opportunity,k=id(o?.id??o?.opportunity_id),p=id(o?.pipeline_id);
 if(!k||!DEFAULTS[p]||id(b.current_staff_id)!==ME_ID||jnBusyCard(k)||jnNewer(k,at))return;
 ifTakeAt.set(k,at);const was=jnInfo.get(k)||ifBoards[p]?.cards.get(k)||null;
 if(o.won_at||o.lost_at||!['open','aberto'].includes(fold(o.status))){if(was){ifGone(k);jnTell('card',{k,lost:true});jnDraw();}return;}
 const x=ifCardInfo(k,p,b),now={ownerId:x.ownerId,tags:x.tags,stage:x.stage,stageId:x.stageId},sign=c=>JSON.stringify([c.ownerId,c.tags,c.stageId]);
 if(was&&sign(was)!==sign(now)){ifMoved(k,was,now);jnTell('card',{k,was,now});jnDraw();}
 if(x.ownerId!==ME_ID||!jnInfo.has(k))return;
 const c=plFromLoad(b),had=jnCards()[k],sig=blockSign(c);if(had?.sig&&had.sig===sig)return;
 const t=jnFromBoot(k,b)||await jnTimeline(k,'due');if(jnBusyCard(k)||jnNewer(k,at)||had?.sig&&had.sig===jnSignOf(t))return;
 jnStore(p,k,t,{sig,u:jnListSign(c)});jnSaveCards();jnDraw();
}
// Relê só este card. Depois de um botão do CRM, dá tempo de a própria tela do CRM se atualizar: se ela trouxe o card de novo, não há o que pedir.
async function ifRefresh(k){const at=performance.now();await ifTake(await crmCard(k,'','due'),at);}
function ifTakeSoon(k){
 clearTimeout(ifSoon.get(k));
 ifSoon.set(k,setTimeout(()=>{ifSoon.delete(k);if(!(ifTakeAt.get(k)>=jnChanged.get(k)?.from))ifRefresh(k).catch(e=>fault('interface','card','reler','operacional',e,{recoverable:true}));},2500));
}
// O card aberto na tela mostra o que o CRM tinha antes: relê a Central depois de uma gravação por trás, se não houver nada digitado.
function ifCardStale(k){
 setTimeout(()=>{try{
  const d=drawer();if(!d||String(window.crm360CenterState?.oppId)!==k||!noDraft(d))return;
  const n=rescheduleNative(d,{id:k},true);if(rescheduleFormClean(n,d))n.api.reloadCenterShell();
 }catch{}},400);
}
// ---------- Pedidos novos na fila ----------
const ifRule=()=>({me:ME_ID,ownerTag:SAN_OWNER_TAG});
// list = cards {id,p,nome}; make devolve o pedido de cada um. Mesma regra das outras ações: um cliente grava na hora; em lote, 6 s para desfazer.
function ifPut(list,make,text){
 jnCommit();
 const issue=compatibilityProblem();if(issue&&!/^Aguardando/.test(issue))throw Error(issue);
 const busy=new Set(jnQueue().map(j=>j.id)),all=cadAll(),items=[],bad=[];
 for(const c of list){
  try{
   if(busy.has(c.id))throw Error('ainda está gravando');
   if(cardBlocked(c.p,c.id))throw Error('tem uma gravação antiga para conferir');
   ifNames.set(c.id,c.nome);
   items.push({id:c.id,p:c.p,next:all[c.p]?.[c.id],job:{jid:Date.now().toString(36)+'-'+c.id+'-'+Math.random().toString(36).slice(2,7),p:c.p,id:c.id,ch:'note',note:'',date:'',time:'',key:'',outcome:'',st:'fila',base:null,sent:0,owner:c.ownerId,...make(c)}});
  }catch(e){bad.push(c.nome+' '+e.message);}
 }
 if(!items.length)throw Error(bad[0]?bad[0]+'.':'Nada para fazer.');
 jnHold(items);
 jnView.msg=(items.length===1?items[0].id&&jnName(items[0].id):items.length+' clientes')+': '+text+'.'+(bad.length?' Ficou de fora: '+bad.slice(0,2).join('; ')+(bad.length>2?' e mais '+(bad.length-2):'')+'.':'');
 if(items.length===1)jnCommit();else jnDraw();
}
let ifReasons={at:0,list:[]}; // motivos de perda como o CRM mostrou por último
const ifReasonIn=(list,R)=>(Array.isArray(list)?list:[]).some(r=>String(r?.id)===R.id&&plFold(r.name)===plFold(R.name));
async function ifLose(job,step){
 const R=job.reason,at=o=>plState(o,{k:job.id,p:job.p,name:R.name});
 // Em lote, a leitura em bloco e a lista de motivos já conferida valem por um card inteiro.
 step('conferindo');let c=jnPreCard(job),b=null;
 if(!c||Date.now()-ifReasons.at>6e5||!ifReasonIn(ifReasons.list,R)){b=await plLoad(job.id,job.p);c=b.opportunity;ifReasons={at:Date.now(),list:b.loss_reasons};}
 const state=at(c),seen=job.before||{mine:id(c.owner_id)===ME_ID,stageName:''};
 if(state==='lost')return {card:c,json:null,before:seen};
 if(state==='reason')throw jnStop(job.sent?'O CRM marcou como perdido com outro motivo. Confira o card.':'O card já estava perdido, com outro motivo.');
 if(state!=='open')throw jnStop('O card já foi encerrado no CRM.');
 if(job.sent)jnDoubt(job);
 const before=plBefore(b?plFromLoad(b):c,{k:job.id,p:job.p,me:ME_ID});
 if(before.reason)throw jnStop(before.reason);
 if(before.owner!==(job.owner||''))throw jnStop('O card mudou de responsável no CRM. Descarte e refaça.');
 if(b&&b.permissions?.mark_lost!==true)throw jnStop('Sua conta não tem permissão para marcar perdido neste card.');
 if(!ifReasonIn(ifReasons.list,R))throw jnStop('A lista de motivos do CRM mudou. Nada foi gravado.');
 const now=new Date(),time=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0');
 step('gravando');if(!job.idem)jnJobSet(job,{idem:jnKey(job.id)});
 const res=await crmPost(CRM_CENTER+'mark_lost/'+job.id,plFields({lock:before.lock,reason:R,note:'',date:followDate(0,now),time,owner:before.mine?ME_ID:before.closer,cancel:true,key:job.idem}),
  ()=>jnJobSet(job,{sent:Date.now(),before:{mine:before.mine,stageName:before.stageName}}));
 // A resposta traz o card já perdido, com o motivo: é a prova. Sem isso, relê.
 const back=jnCardOf(res.json),proof=c=>at(c)==='lost'?{card:c,json:{success:true,card:c},before}:null;if(res.reply==='ok'&&at(back)==='lost')return {card:back,json:res.json,before};
 if(res.reply==='ok'&&before.mine)jnDefer(job,proof);
 step('conferindo');
 const x={id:job.id,sent:{name:R.name}};
 // Card de outra pessoa recusado e ainda aberto: falta de permissão, não sessão vencida. Os outros iguais param junto.
 if(res.status===403&&!before.mine&&(await plSettle(job.p,x,[0])).state==='open'){
  const text='O CRM não deixa a sua conta perder card de outra pessoa. O card continua aberto.';
  for(const j of jnQueue())if(j.how==='perder'&&j.owner!==ME_ID&&j.jid!==job.jid)jnJobSet(j,{st:'erro',err:text});
  jnJobSet(job,{sent:0});throw jnStop(text);
 }
 if(res.reply==='reload'||res.status===429)await jnRefused(job,res.status,res.json);
 const refused=res.reply==='refused'||res.status===409,got=await plSettle(job.p,x,refused?[0]:[0,1500,3000,6000]);
 if(got.state==='lost')return {card:got.card,json:res.json,before};
 if(got.state==='reason')throw jnStop('O CRM marcou como perdido com outro motivo. Confira o card.');
 if(refused&&got.state==='open'){jnJobSet(job,{sent:0});throw jnStop('O CRM não aceitou'+(jnWhy(res.json)||(res.status===409?': o card mudou':''))+'. O card continua aberto.');}
 jnAllForget();throw jnStop('O CRM ainda não mostra a perda.',{lost:true});
}
// Lote de etapa ou tag: a leitura em bloco diz como cada card está agora, e as listas de etapas e tags do CRM, conferidas no primeiro card do funil, servem
// para os outros. Trocar de responsável precisa do formulário inteiro do card, então lê um por um.
const ifModel={}; // funil → {at,ts,ss,os,can}
function ifFromPre(job){
 const c=jnPreCard(job),m=ifModel[job.p],v=c&&!job.opt.owner&&sanFromBlock(c,job.p,job.id);
 if(!v||!m||Date.now()-m.at>6e5||c.lock_version==null||!Number.isFinite(Number(c.lock_version)))return null;
 return {...m,view:{...v,ownerName:SAN_OWNERS[v.owner]||''},opp:c,lock:Number(c.lock_version),form:null};
}
// Tag, responsável e etapa. Cada passo confere o card e refaz a conta do que falta, então repetir depois de uma queda é seguro. Quando a resposta do CRM já
// mostra o card como ficou, ela é a conferência; sem ela, relê. Trocar de responsável muda as permissões: aí relê, a não ser que seja o último passo.
async function ifChange(job,step){
 const live=async()=>{try{const x=await sanReadRetry(job.id,job.p);if(x.view.owner===ME_ID)ifModel[job.p]={at:Date.now(),ts:x.ts,ss:x.ss,os:x.os,can:x.can};return x;}catch(e){if(e.rbPause)throw jnStop('A sessão do CRM expirou.',{pause:true,reload:true});throw e;}};
 let prev=null,base=null,json=null,now=null,sure=false;const did=[],name={owner:'o responsável',tag:'a tag',stage:'a etapa'};
 for(let n=0;n<6;n++){
  if(!sure){step('conferindo');now=n?await live():ifFromPre(job)||await live();}
  if(sure)sure=false;
  else if(prev){
   for(const ms of [1500,3000,6000]){if(sanEqual(now.view,prev.after))break;await wait(ms);now=await live();}
   if(!sanEqual(now.view,prev.after))throw jnStop('O CRM ainda não mostra a alteração.',{lost:true});
   const f=prev.kind==='owner'&&sanFieldChanged(base,now.opp,SAN_KEEP);if(f)throw jnStop('O campo "'+f+'" mudou junto com o responsável. Confira o card.');
  // Já com o dono pedido: a vez anterior trocou o responsável e parou antes da tag ou da etapa. Só falta o resto.
  }else if(!job.sent&&![job.owner,job.opt.owner].includes(now.view.owner))throw jnStop('O card mudou de responsável no CRM. Descarte e refaça.');
  const todo=ifSteps(now.view,job.opt,ifRule());if(!todo.length)return {view:now.view,json};
  prev=todo[0];base=now.opp;const [url,fields]=sanStepRequest(now,prev,job.id);
  step('gravando');const res=await crmPost(url,fields,()=>jnJobSet(job,{sent:Date.now()}));json=res.json;
  const some=did.length?'O CRM já mudou '+did.map(k=>name[k]).join(' e ')+', mas não aceitou mudar '+name[prev.kind]:'';
  if(res.reply==='reload'||res.status===429)await jnRefused(job,res.status,res.json,some);
  if(res.reply==='refused'){jnJobSet(job,{sent:0});throw jnStop((some||'O CRM não aceitou mudar '+name[prev.kind])+jnWhy(res.json)+'.',{part:!!some});}
  did.push(prev.kind);
  const after=res.reply==='ok'&&sanFromReply(now,prev,jnCardOf(res.json));
  if(after&&(prev.kind!=='owner'||!ifSteps(after.view,job.opt,ifRule()).length)){now=after;sure=true;}
  else if(res.reply==='ok'&&todo.length===1&&prev.after.owner===ME_ID){const was=now,did=prev;jnDefer(job,c=>{const a=sanFromReply(was,did,c);return a?{view:a.view,json:{success:true,card:c}}:null;});}
 }
 throw jnStop('O CRM não concluiu a alteração. Confira o card.');
}
function ifFinish(job,got){
 const k=job.id,p=job.p;
 if(job.how==='perder'){plAfter(p,{id:k,before:got.before,sent:{name:job.reason.name,other:job.reason.other,note:''}},got.card,got.json);jnJobDrop(job.jid);ifGone(k);jnTell('card',{k,lost:true,jid:job.jid});return;}
 const v=got.view,was=jnInfo.get(k)||ifBoards[p]?.cards.get(k)||(ifLoose?.c.id===k?{...ifLoose.c}:null);
 ifOwnerNow={k,owner:v.owner,boot:window.crm360CenterState?.bootstrap};
 const now={ownerId:v.owner,tags:v.tags,stage:v.stageName,stageId:v.stage};
 const card=jnCardOf(got.json),had=jnCards()[k],u=jnListSign(card);
 jnJobDrop(job.jid);ifMoved(k,was,now);rbBoardCard(k,got.json);jnTell('card',{k,was,now,card,jid:job.jid});
 // Mudou o card, não o histórico: a marca nova da lista entra no que já foi lido, e a próxima leitura não abre o card à toa.
 if(u&&had?.sig&&jnCards()[k]===had&&blockSign(card)===had.sig){jnPutCard(k,{...had,u});jnSaveCards();}
 // Passou a ser seu: falta o histórico dele.
 if(v.owner===ME_ID&&!jnCards()[k]){jnTimeline(k).then(r=>{jnStore(p,k,r);jnSaveCards();ifDraw();}).catch(e=>fault('interface','assumir','historico','operacional',e,{recoverable:true}));}
}
