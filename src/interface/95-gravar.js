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
// </pure:interface>
let ifOwnerNow=null; // responsável recém-gravado, enquanto o card aberto ainda mostra o antigo
const ifNames=new Map(); // número → nome dos cards já vistos nesta aba
const ifBoards={'1':null,'2':null}; // funil → {at,stages:[{id,name}],cards:Map}: todos os responsáveis, só memória
const ifRead={busy:'',error:''};
// Lista do funil com os cards de todos. O CRM devolve a carteira inteira quando o pedido vai sem responsável.
async function ifReadBoard(p){
 if(ifRead.busy)return;
 ifRead.busy=p;ifRead.error='';ifDraw();
 try{
  const got=await boardStages(p,{pipeline_id:p},a=>{if(a?.owner_id)throw Error('O CRM filtrou a lista por responsável.');},()=>jnWaitWriter()),cards=new Map();
  for(const s of got)for(const c of s.cards){
   const k=id(c.id);if(!k||c.status!=='open')continue;const ownerId=+c.owner_id?String(c.owner_id):'';
   cards.set(k,{id:k,p,nome:norm(c.title),sub:norm(c.lead_display_name||c.company_display_name),stage:s.name,stageId:id(s.id),ownerId,valor:norm(c.amount_display),due:blockSlot(c.next_due_at),tags:ifTagIds(c.tags)});ifNames.set(k,norm(c.title));
  }
  ifBoards[p]={at:Date.now(),stages:got.map(s=>({id:id(s.id),name:s.name})),cards};
 }catch(e){ifRead.error=e.message;fault('interface','leitura','quadro','operacional',e,{recoverable:true});}
 finally{ifRead.busy='';ifDraw();}
}
function ifPatch(k,patch){for(const c of [jnInfo.get(k),ifBoards['1']?.cards.get(k),ifBoards['2']?.cards.get(k)])if(c)Object.assign(c,patch);}
function ifDropCard(k){jnInfo.delete(k);delete jnCards()[k];for(const b of Object.values(ifBoards))b?.cards.delete(k);}
// Card que a leitura geral ainda não trouxe (página recém-aberta no card): lê só ele.
async function ifEnsure(k,p){
 if(jnInfo.has(k)&&jnCards()[k])return;
 const b=await plLoad(k,p),o=b.opportunity;if(id(o.owner_id)!==ME_ID)return;
 jnInfo.set(k,{id:k,p,nome:norm(o.title)||ifNames.get(k)||'Card #'+k,sub:'',stage:(DS_STAGES[p]||[]).find(x=>x[0]===id(o.stage_id))?.[1]||'',stageId:id(o.stage_id),owner:ME_NAME,ownerId:ME_ID,valor:'',due:'',tags:ifTagIds(b.tags)});
 jnStore(p,k,await jnTimeline(k,'due'));ifDraw();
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
const ifReload=status=>jnStop([401,419].includes(status)?'A sessão do CRM expirou.':'O CRM recusou a gravação'+(status?' (HTTP '+status+')':'')+'.',{pause:true,reload:true});
const ifWhy=j=>j?.message?': '+norm(String(j.message)).slice(0,120).replace(/\.$/,''):'';
async function ifLose(job,step){
 const R=job.reason,at=o=>plState(o,{k:job.id,p:job.p,name:R.name});
 step('conferindo');let b=await plLoad(job.id,job.p),state=at(b.opportunity);
 // Envio anterior sem resposta: espera o CRM por até 90 s e nunca manda a perda de novo.
 while(job.sent&&state==='open'&&Date.now()-job.sent<90000){step('esperando o CRM confirmar');await wait(4000);b=await plLoad(job.id,job.p);state=at(b.opportunity);}
 const seen=job.before||{mine:id(b.opportunity.owner_id)===ME_ID,stageName:''};
 if(state==='lost')return {card:b.opportunity,json:null,before:seen};
 if(state==='reason')throw jnStop(job.sent?'O CRM marcou como perdido com outro motivo. Confira o card.':'O card já estava perdido, com outro motivo.');
 if(state!=='open')throw jnStop('O card já foi encerrado no CRM.');
 if(job.sent)throw jnStop('O CRM não mostra esta perda. Confira o card antes de repetir.');
 const before=plBefore(plFromLoad(b),{k:job.id,p:job.p,me:ME_ID});
 if(before.reason)throw jnStop(before.reason);
 if(before.owner!==(job.owner||''))throw jnStop('O card mudou de responsável no CRM. Descarte e refaça.');
 if(b.permissions?.mark_lost!==true)throw jnStop('Sua conta não tem permissão para marcar perdido neste card.');
 if(!(Array.isArray(b.loss_reasons)?b.loss_reasons:[]).some(r=>String(r.id)===R.id&&plFold(r.name)===plFold(R.name)))throw jnStop('A lista de motivos do CRM mudou. Nada foi gravado.');
 const now=new Date(),time=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0');
 step('gravando');
 const res=await crmPost('/admin/crm_kanban360/opportunity_center/mark_lost/'+job.id,plFields({lock:before.lock,reason:R,note:'',date:followDate(0,now),time,owner:before.mine?ME_ID:before.closer,cancel:true,key:'occ_'+job.id+'_'+Date.now()+'_'+Math.random().toString(36).slice(2,10)}),
  ()=>jnJobSet(job,{sent:Date.now(),before:{mine:before.mine,stageName:before.stageName}}));
 step('conferindo');
 const x={id:job.id,sent:{name:R.name}};
 // Card de outra pessoa recusado e ainda aberto: falta de permissão, não sessão vencida. Os outros iguais param junto.
 if(res.status===403&&!before.mine&&(await plSettle(job.p,x,[0])).state==='open'){
  const text='O CRM não deixa a sua conta perder card de outra pessoa. O card continua aberto.';
  jnQueueSave(jnQueue().map(j=>j.how==='perder'&&j.owner!==ME_ID&&j.jid!==job.jid?{...j,st:'erro',err:text}:j));jnJobSet(job,{sent:0});throw jnStop(text);
 }
 if(res.reply==='reload'){jnJobSet(job,{sent:0});throw ifReload(res.status);}
 const refused=res.reply==='refused'||res.status===409,got=await plSettle(job.p,x,refused?[0]:[0,1500,3000,6000]);
 if(got.state==='lost')return {card:got.card,json:res.json,before};
 if(got.state==='reason')throw jnStop('O CRM marcou como perdido com outro motivo. Confira o card.');
 if(refused&&got.state==='open'){jnJobSet(job,{sent:0});throw jnStop('O CRM não aceitou'+(ifWhy(res.json)||(res.status===409?': o card mudou':''))+'. O card continua aberto.');}
 throw jnStop('O CRM ainda não mostra a perda.',{lost:true});
}
// Tag, responsável e etapa. Cada passada relê o card e refaz a conta do que falta, então repetir depois de uma queda é seguro.
async function ifChange(job,step){
 const live=async()=>{try{return await sanReadRetry(job.id,job.p);}catch(e){if(e.rbPause)throw ifReload(traffic.snapshot().reload);throw e;}};
 let prev=null,base=null,json=null;
 for(let n=0;n<6;n++){
  step('conferindo');let now=await live();
  if(prev){
   for(const ms of [1500,3000,6000]){if(sanEqual(now.view,prev.after))break;await wait(ms);now=await live();}
   if(!sanEqual(now.view,prev.after))throw jnStop('O CRM ainda não mostra a alteração.',{lost:true});
   const f=prev.kind==='owner'&&sanFieldChanged(base,now.opp,SAN_KEEP);if(f)throw jnStop('O campo "'+f+'" mudou junto com o responsável. Confira o card.');
  }else if(!job.sent&&now.view.owner!==job.owner)throw jnStop('O card mudou de responsável no CRM. Descarte e refaça.');
  const todo=ifSteps(now.view,job.opt,ifRule());if(!todo.length)return {view:now.view,json};
  prev=todo[0];base=now.opp;const [url,fields]=sanStepRequest(now,prev,job.id);
  step('gravando');const res=await crmPost(url,fields,()=>jnJobSet(job,{sent:Date.now()}));json=res.json;
  if(res.reply==='reload'){jnJobSet(job,{sent:0});throw ifReload(res.status);}
  if(res.reply==='refused')throw jnStop('O CRM não aceitou a alteração'+ifWhy(res.json)+'.');
 }
 throw jnStop('O CRM não concluiu a alteração. Confira o card.');
}
function ifFinish(job,got){
 const k=job.id,p=job.p;
 if(job.how==='perder'){plAfter(p,{id:k,before:got.before,sent:{name:job.reason.name,other:job.reason.other,note:''}},got.card,got.json);jnJobDrop(job.jid);ifDropCard(k);ifOwnMarks.delete(k);jnSaveCards();return;}
 const v=got.view,was=jnInfo.get(k)||ifBoards[p]?.cards.get(k);
 ifOwnerNow={k,owner:v.owner,boot:window.crm360CenterState?.bootstrap};
 ifPatch(k,{ownerId:v.owner,tags:v.tags,stage:v.stageName,stageId:v.stage});rbBoardCard(k,got.json);jnJobDrop(job.jid);
 if(v.owner!==ME_ID){jnInfo.delete(k);delete jnCards()[k];jnSaveCards();}
 else if(!jnInfo.has(k)&&was){jnInfo.set(k,{...was,owner:ME_NAME,ownerId:ME_ID});jnTimeline(k).then(r=>{jnStore(p,k,r);jnSaveCards();ifDraw();}).catch(e=>fault('interface','assumir','historico','operacional',e,{recoverable:true}));}
}
