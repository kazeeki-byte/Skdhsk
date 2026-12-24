// 0.10.0.0: Gravação por trás. Cada pedido entra numa fila e é gravado sem ocupar a tela. Antes de gravar, confere o card no servidor; só dá como gravado
// com a confirmação do CRM. Se a resposta se perder, relê o histórico: o que já entrou não é repetido e o que ficou em dúvida para e espera uma decisão.
// 0.12.0.0: o atendimento vai direto ao CRM, com os mesmos campos do botão Registrar, e a resposta do CRM é a prova. São três pedidos (ler o card, registrar,
// concluir o compromisso anterior) no lugar de dez. O quadro escondido, com a página inteira do CRM, ficou só de reserva para o caso de recusa.
// Cada pedido tem o próprio registro no navegador: na lista única, duas abas gravando ao mesmo tempo podiam apagar o pedido uma da outra (medido: 10 de 200).
const JN_QUEUE_KEY='sphubs-janela-fila-v1',JN_JOB_KEY='sphubs-janela-pedido-',JN_DIRECT_KEY='sphubs-janela-direta-v1';
const JN_WAITS=[2000,5000,10000,20000,40000]; // repetições depois de queda de rede ou CRM fora do ar, sempre conferindo antes
const JN_PRE_MIN=6,JN_PRE_MAX=20,JN_PRE_MS=15000; // lote: a partir de quantos pedidos vale a leitura em bloco, quantos cards por vez e por quanto tempo ela serve
const JN_LOT=4,JN_PROOF=25; // conferência em bloco: a partir de quantos no lote, e a cada quantos gravados
const jnRun={running:false,mine:false,job:'',pause:'',step:'',leaving:false};
const jnJobOk=j=>!!j&&typeof j.jid==='string'&&!!id(j.id)&&!!DEFAULTS[j.p]&&['registrar','adiar','perder','dados'].includes(j.how)&&['fila','gravando','erro'].includes(j.st)&&typeof j.note==='string'&&(!j.date||validDay(j.date)&&/^\d{2}:\d{2}$/.test(j.time));
const jnOldQueue=()=>{const v=localStorage.getItem(JN_QUEUE_KEY)===null?{}:read(localStorage,JN_QUEUE_KEY);return Array.isArray(v.jobs)?v.jobs.filter(jnJobOk):[];};
function jnQueue(){
 const out=[];
 for(const key of localStorage.keys())if(key.startsWith(JN_JOB_KEY)){const j=read(localStorage,key);if(jnJobOk(j)&&key===JN_JOB_KEY+j.jid)out.push(j);}
 const has=new Set(out.map(j=>j.jid));for(const j of jnOldQueue())if(!has.has(j.jid))out.push(j);
 const at=j=>j.at||parseInt(j.jid,36)||0;
 return out.sort((a,b)=>at(a)-at(b)||(a.n||0)-(b.n||0));
}
const jnJobPut=job=>persistChecked(localStorage,JN_JOB_KEY+job.jid,job);
function jnQueueAdd(jobs){const at=Date.now(),lote=jobs.length>1?jobs.length:0;jobs.forEach((j,n)=>jnJobPut(Object.assign(j,{at,n,lote})));}
function jnJobSet(job,patch){
 if(localStorage.getItem(JN_JOB_KEY+job.jid)===null&&!jnOldQueue().some(x=>x.jid===job.jid))throw Error('Pedido saiu da fila em outra aba.');
 Object.assign(job,patch);jnJobPut(job);jnDraw();
}
function jnJobDrop(jid){
 localStorage.removeItem(JN_JOB_KEY+jid);
 const old=jnOldQueue();if(old.some(x=>x.jid===jid))persistChecked(localStorage,JN_QUEUE_KEY,{jobs:old.filter(x=>x.jid!==jid)});
}
// Lista das versões até a 0.11.1.1: passa para um registro por pedido. Só com a trava da fila na mão, quando nenhuma aba antiga está gravando.
function jnQueueMove(){if(localStorage.getItem(JN_QUEUE_KEY)===null)return;for(const j of jnOldQueue())if(localStorage.getItem(JN_JOB_KEY+j.jid)===null)jnJobPut(j);localStorage.removeItem(JN_QUEUE_KEY);}
function jnBusyCard(k){return jnQueue().some(j=>j.id===k)||jnPending?.items.some(x=>x.id===k)||false;}
async function jnWaitWriter(){while(jnRun.job&&!jnRead.stop)await wait(300);}
const jnStop=(text,extra={})=>Object.assign(Error(text),extra);
// ---------- Conferência ----------
// Card como está no servidor. Dados e histórico vêm no mesmo pedido; card com mais registros do que cabem ali (15) pede também a lista maior.
async function jnSnap(job){
 const b=await crmCard(job.id),o=b.opportunity;
 if(id(o.owner_id)!==ME_ID)throw jnStop('O card não está mais no seu nome.');
 if(id(o.pipeline_id)!==job.p)throw jnStop('O card mudou de funil.');
 if(o.won_at||o.lost_at||!['open','aberto'].includes(fold(o.status)))throw jnStop('O card já foi encerrado no CRM.');
 return jnFromBoot(job.id,b)||jnTimeline(job.id,'proof');
}
// Lote: uma leitura em bloco diz de uma vez quais cards continuam como a janela mostra. Esses não são relidos um a um antes de gravar.
const jnPre=new Map(); // pedido → {c,at}
// O que foi lido adiantado serve por poucos segundos e só enquanto ninguém mexe no card. Mudança feita nesta aba, em outra ou pelos botões do próprio CRM
// chega aqui na hora; a de outra pessoa, no prazo da leitura. at é o começo da leitura: o que mudou no meio dela também não vale.
// Um botão do CRM avisa quando o pedido sai e quando volta (end). O CRM atende um pedido por vez: o que foi pedido depois da saída já vem com a mudança (from).
const jnChanged=new Map(); // card → {at,from}
function jnForget(k,end=false){
 const at=performance.now(),old=jnChanged.get(k);for(const [x,t] of jnChanged)if(at-t.at>6e5)jnChanged.delete(x);
 jnChanged.set(k,{at,from:end&&old?old.from:at});
}
const jnFresh=(x,k)=>!!x&&performance.now()-x.at<JN_PRE_MS&&!(jnChanged.get(k)?.at>=x.at),jnNewer=(k,at)=>jnChanged.get(k)?.from>at;
const jnQueued=()=>jnQueue().filter(j=>j.st==='fila');
async function jnPreload(list=jnQueued()){
 const jobs=list.filter(j=>!j.sent&&(j.how==='registrar'||j.how==='adiar'||j.how==='perder'&&j.owner===ME_ID||j.how==='dados'&&!j.opt.owner&&j.owner===ME_ID)),at=performance.now(),had=jnPre.get(jobs[0]?.jid);
 if(jobs.length<JN_PRE_MIN||had&&at-had.at<JN_PRE_MS)return;
 jnRun.step='conferindo o lote';jnDrawFoot();const some=jobs.slice(0,JN_PRE_MAX);
 for(const [k,x] of jnPre)if(at-x.at>JN_PRE_MS)jnPre.delete(k);
 let got=new Map();try{got=await crmBlock('1',some.map(j=>j.id),'proof');}catch(e){if(traffic.snapshot().reload)throw e;fault('janela','gravar','bloco','operacional',e,{recoverable:true});}
 for(const j of some)jnPre.set(j.jid,{c:got.get(j.id)||null,at});
}
// keep = só olhar. Senão, serve uma vez só: o registro fica, vazio, para o bloco não ser repetido por causa dele.
function jnPreCard(job,keep=false){
 const x=jnPre.get(job.jid),c=x?.c;if(!x)return null;
 if(!keep)jnPre.set(job.jid,{c:null,at:x.at});
 return !job.sent&&c&&jnFresh(x,job.id)&&String(c.id)===job.id&&String(c.pipeline_id)===job.p&&String(c.owner_id)===ME_ID&&c.status==='open'&&!c.won_at&&!c.lost_at?c:null;
}
// A marca da última mudança também conta: compromisso criado por outra pessoa para depois do seu não aparece no resto da linha.
function jnSame(job,c){const old=c&&jnCards()[job.id];return old&&!old.lite&&old.sig&&old.sig===blockSign(c)&&old.u&&old.u===jnListSign(c)?{...old,inter:[]}:null;}
// Os segundos do Desfazer adiantam a leitura dos cards do lote que a janela ainda não conhece por dentro. Só leitura; desfeito, ela para.
const jnWarmed=new Map(); // pedido → {snap,at}
async function jnWarm(w){
 const on=()=>jnPending===w;jnWarmed.clear();
 try{
  await wait(300);if(!on())return;
  const jobs=w.items.map(x=>x.job).filter(Boolean).slice(0,JN_PRE_MAX);await jnPreload(jobs);
  for(const j of jobs)if(['adiar','registrar'].includes(j.how)&&!jnSame(j,jnPreCard(j,true))){
   if(!on())return;
   const at=performance.now();try{jnWarmed.set(j.jid,{snap:await traffic.first(()=>jnSnap(j)),at});}catch(e){if(e.transient||traffic.paused('proof'))return;}
  }
 }catch{} // sem efeito nenhum: a fila lê de novo e diz o que houve
 finally{if(!jnRun.job){jnRun.step='';jnDrawFoot();}}
}
function jnBefore(job){
 const w=jnWarmed.get(job.jid);jnWarmed.delete(job.jid);
 return jnSame(job,jnPreCard(job))||(!job.sent&&jnFresh(w,job.id)?w.snap:jnSnap(job));
}
const jnAllForget=()=>{jnPre.clear();jnWarmed.clear();};
async function jnSettle(job,want,lost=true){
 if(lost)jnAllForget(); // resposta perdida: os próximos do lote também conferem o CRM antes de enviar
 let snap;for(const ms of [0,700,1500,2000,3000,4000]){if(ms)await wait(ms);snap=await jnSnap(job);if(want.includes(jnJobState(job,snap)))return snap;}
 throw jnStop('A gravação foi enviada, mas o CRM ainda não a mostra.',{lost:true});
}
// Lote, e o CRM respondeu "salvo" sem mostrar o card como ficou: em vez de reler um por um, o pedido espera no fim da fila e uma leitura em bloco confere
// todos juntos. proof(card) devolve o que a gravação daria, ou null se o card não mostra o que foi pedido. Vive só na memória desta aba: se ela for fechada
// ou a prova não vier, o card é relido sozinho, como sempre.
const jnProofs=new Map(); // pedido → proof
function jnDefer(job,proof){if(!(job.lote>=JN_LOT)||job.alone)return;jnProofs.set(job.jid,proof);throw jnStop('',{later:true});}
async function jnProve(list){
 jnRun.step='conferindo o lote';jnDrawFoot();let got=new Map();
 for(const ms of [0,3000]){
  if(ms)await wait(ms);
  try{got=await traffic.first(()=>crmBlock('1',list.map(j=>j.id),'proof'));break;}catch(e){fault('janela','gravar','bloco_final','operacional',e,{recoverable:true});if(!e.transient)break;}
 }
 for(const job of list){
  let out=null;try{const c=got.get(job.id),proof=jnProofs.get(job.jid);out=c&&proof?proof(c):null;}catch(e){fault('janela','gravar','prova','operacional',e,{recoverable:true});}
  jnProofs.delete(job.jid);
  if(out)jnDone(job,out);else jnJobSet(job,{later:0,alone:1});
 }
}
// Enviado e ainda sem aparecer no CRM. Até 90 s depois do envio, volta para a fila e os outros passam na frente. Passado isso, o pedido não chegou: vai mais uma
// vez, com a mesma chave. Se acontecer de novo, espera a pessoa.
function jnDoubt(job){
 if(job.sent>Date.now())jnJobSet(job,{sent:Date.now()}); // o relógio do computador voltou
 const left=job.sent+90000-Date.now();if(left>0)throw jnStop('O CRM ainda não mostra a gravação.',{lost:true,left});
 if(job.again)throw jnStop('O CRM não mostra esta gravação. Confira o card e tente de novo.');
 jnJobSet(job,{sent:0,again:1,tries:0});
}
// ---------- Envio direto ----------
const jnWhy=j=>{const t=norm(String(j?.message||j?.error||'')).slice(0,140).replace(/\.$/,'');return t?': '+t:'';};
const jnDirectOn=()=>read(localStorage,JN_DIRECT_KEY).off!==VERSION;
// Recusa que vale para a conta toda (sessão, permissão, excesso de pedidos): para a fila. Nada foi gravado.
function jnRefused(job,status){
 jnJobSet(job,{sent:0});
 if(status===429)throw jnStop('O CRM pediu para esperar.',{held:true});
 // Primeira recusa por permissão pode ser a sessão. Depois de recarregar, é o card: ele fica de lado e o resto da fila segue.
 if(status===403){if(job.denied)throw jnStop('O CRM não deixa a sua conta gravar neste card.');jnJobSet(job,{denied:1});}
 throw jnStop([401,419].includes(status)?'A sessão do CRM expirou.':'O CRM recusou a gravação'+(status?' (HTTP '+status+')':'')+'.',{pause:true,reload:true});
}
const jnKey=k=>'occ_'+k+'_'+Date.now()+'_'+Math.random().toString(36).slice(2,10);
// Os campos são os do formulário do CRM (conferidos no código da página em 24/12/2026), inclusive o anexo vazio. A chave do pedido não muda se ele for repetido.
function jnForm(job){
 const f=new FormData();
 for(const [k,v] of Object.entries({channel:job.ch,body:job.note,idempotency_key:job.idem,schedule_enabled:job.date?'1':'0',next_owner_id:ME_ID,next_date:job.date||'',next_time:job.date?job.time:''}))f.append(k,v);
 f.append('attachment',new File([],'',{type:'application/octet-stream'}),'');return f;
}
const jnDue=job=>job.date?job.date+' '+job.time:'';
const jnNow=()=>dateKey(new Date())+' '+new Date().toTimeString().slice(0,8);
const jnCardOf=j=>j?.card||j?.data?.card||null;
// Depois da resposta do CRM: o histórico lido antes mais o que acabou de entrar, sem reler.
function jnNext(job,snap,w){return {...jnAdvance(snap,{note:job.note,at:jnNow(),due:jnDue(job),...w},cadCfg(),ME_ID,{text:payText,dayOf:cadHistDay}),card:w.card};}
async function jnRegister(job,snap,step){
 const w={kind:'save_interaction',opp:job.id,planned:jnDue(job),me:ME_ID,oldKey:job.key,known:snap.pend.map(x=>x.key)};
 if(!job.idem)jnJobSet(job,{idem:jnKey(job.id)});
 let res=null,refused='';
 if(jnDirectOn()){
  step('gravando');res=await crmPost(CRM_CENTER+'save_interaction/'+job.id,jnForm(job),()=>jnJobSet(job,{sent:Date.now()}));
  if([401,403,419,429].includes(res.status))jnRefused(job,res.status);
  // Recusa clara (campos ou regra do CRM): nada entrou. Tenta uma vez pelo formulário do próprio CRM antes de incomodar.
  if(writeReply(w,res.status,res.json).verdict==='refused'){refused='HTTP '+res.status+jnWhy(res.json);jnJobSet(job,{sent:0});}
 }
 if(!res||refused)res=await jnByFrame(job,job.key?[job.key]:[],fr=>jnFrameSave(fr,job),step);
 const out=writeReply(w,res.status,res.json);
 if(out.verdict==='refused'){jnJobSet(job,{sent:0});throw jnStop('O CRM não aceitou a gravação'+jnWhy(res.json)+'.');}
 // Passou pelo formulário e não direto: o CRM mudou o que espera. Nesta versão, grava só pelo formulário.
 if(refused){persistChecked(localStorage,JN_DIRECT_KEY,{off:VERSION});fault('janela','gravar','envio_direto','operacional',Error(refused),{recoverable:true});}
 rbBoardCard(job.id,res.json);
 if(out.verdict==='confirmed')return jnNext(job,snap,{inter:replyId(res.json.interaction_id),newKey:out.key,card:jnCardOf(res.json)});
 // Resposta que chegou é o fim da gravação: se o próximo contato não entrou, não adianta esperar por ele.
 step('conferindo');const ok=res.json?.success===true;return jnSettle(job,ok?['concluir','feito','semdata']:['concluir','feito'],!ok);
}
async function jnComplete(job,snap,step){
 step('concluindo o anterior');
 const next=snap.pend.find(x=>x.key!==job.key&&x.due===jnDue(job)),w={kind:'complete_activity',opp:job.id,planned:jnDue(job),me:ME_ID,oldKey:job.key,newKey:next?.key||'',known:[]};
 let res=await crmPost(CRM_CENTER+'complete_activity/'+job.id,{activity_id:job.key,result:''});
 if([401,403,419,429].includes(res.status))jnRefused(job,res.status);
 if(writeReply(w,res.status,res.json).verdict==='refused')res=await jnByFrame(job,[job.key],fr=>jnFrameComplete(fr,job),step);
 const out=writeReply(w,res.status,res.json);
 if(out.verdict==='refused')throw jnStop('O atendimento entrou, mas o CRM não aceitou concluir o compromisso anterior'+jnWhy(res.json)+'.');
 rbBoardCard(job.id,res.json);
 if(out.verdict==='confirmed')return jnNext(job,snap,{oldKey:job.key,card:jnCardOf(res.json)});
 step('conferindo');return jnSettle(job,['feito'],res.json?.success!==true);
}
// Adiar usa o mesmo envio direto do lote. O pedido é marcado como enviado antes de sair.
async function jnPostpone(job,snap,step){
 step('gravando');const res=await rbPost(job.id,{key:job.key,date:job.date,time:job.time,note:job.note},null,()=>jnJobSet(job,{sent:Date.now()}));
 if(res.reply==='reload'||res.status===429)jnRefused(job,res.status);
 if(res.reply==='refused'){jnJobSet(job,{sent:0});throw jnStop('O CRM não aceitou a nova data'+jnWhy(res.json)+'.');}
 const ok=res.reply==='ok',proof=card=>{if(!blockSaved(card,{opp:job.id,key:job.key,desired:jnDue(job),me:ME_ID}))return null;rbBoardCard(job.id,{card});return jnNext(job,snap,{oldKey:job.key,newKey:job.key,card});};
 const done=ok&&proof(jnCardOf(res.json));if(done)return done;
 if(ok){jnDefer(job,proof);rbBoardCard(job.id,res.json);}
 step('conferindo');return jnSettle(job,['feito'],!ok);
}
// ---------- Reserva: o formulário do próprio CRM, num quadro escondido ----------
// 0.11.1.0: no quadro escondido só interessa o card. Os outros pedidos da página (quadro, avisos, textos rápidos, WhatsApp) ficavam na frente
// da gravação, porque o CRM atende um por vez. Medido em 24/12/2026, só leitura: card pronto em 3,4 s com eles e 1,7 s sem.
const JN_SKIP=/zpro_attendance\/bootstrap|\/crm_kanban360\/(?:opportunity_center\/templates|kanban\/(?:data|cards-status|new_opportunities)|task_alerts\/|referrals\/)|\/agenda360\/alertas\//;
// Abre o card no quadro escondido. O painel de WhatsApp do CRM é impedido de carregar ali: ele segura a sessão por ~20 s e atrasa a gravação.
async function jnFrame(job){
 const f=document.createElement('iframe');f.setAttribute('aria-hidden','true');f.tabIndex=-1;f.dataset.sphubsJanela='1';
 f.style.cssText='position:fixed;left:-3000px;top:0;width:1400px;height:900px;border:0';
 f.src='/admin/crm_kanban360/kanban?pipeline_id='+job.p+'&opportunity_id='+job.id;document.body.append(f);
 const hook=setInterval(()=>{try{
  const w=f.contentWindow;if(!w||!w.location.pathname.includes('kanban')||w.__sphubsJanela)return;w.__sphubsJanela=1;
  const X=w.XMLHttpRequest.prototype,open=X.open,send=X.send;
  X.open=function(m,u){this.__sphubsUrl=String(u);return open.apply(this,arguments);};
  X.send=function(){if(JN_SKIP.test(this.__sphubsUrl)){this.abort();return;}return send.apply(this,arguments);};
  w.HTMLMediaElement.prototype.play=()=>Promise.resolve();
 }catch{}},5);
 const close=()=>{clearInterval(hook);f.remove();};
 return {f,close,get w(){return f.contentWindow;},get d(){return f.contentDocument;}};
}
async function jnUntil(fn,label,ms){const end=Date.now()+ms;while(Date.now()<end){let v=null;try{v=fn();}catch(e){if(e.final)throw e;}if(v)return v;await wait(100);}throw jnStop('O CRM demorou: '+label+'.');}
async function jnByFrame(job,keys,fn,step){
 step('abrindo o card');const fr=await jnFrame(job);
 try{await jnReady(fr,job,keys);step('gravando');return await fn(fr);}finally{fr.close();}
}
// Clica e espera a resposta da rota pedida, deste card. Marca o envio antes do clique: daqui em diante nada é repetido sem conferir.
async function jnSend(fr,job,route,click){
 const w=fr.w,jq=w.jQuery;if(typeof jq!=='function')throw jnStop('O CRM não carregou por completo.');
 let res=null,left=false;const re=new RegExp('/opportunity_center/'+route+'/'+job.id+'(?:[/?]|$)'),mine=o=>re.test(String(o?.url||'')),doc=jq(fr.d);
 doc.on('ajaxSend.sphubsJanela',(_e,_x,o)=>{if(mine(o))left=true;}).on('ajaxComplete.sphubsJanela',(_e,x,o)=>{if(mine(o))res=x;});
 try{
  jnJobSet(job,{sent:Date.now()});click();
  const began=Date.now();while(!res&&Date.now()-began<90000){
   // O CRM confere os campos antes de enviar. Se nada saiu em 5 s, nada foi gravado: não há o que esperar.
   if(!left&&Date.now()-began>5000){jnJobSet(job,{sent:0});throw jnStop('O CRM não enviou a gravação. Abra o card e confira.');}
   await wait(100);
  }
  if(!res)throw jnStop('O CRM não respondeu ao salvar.',{lost:true});
  let json=res.responseJSON;if(!json)try{json=JSON.parse(res.responseText);}catch{}
  if([401,403,419,429].includes(res.status)){traffic.failure(res.status,'','native',route,'POST');jnRefused(job,res.status);}
  return {status:res.status,json};
 }finally{try{doc.off('.sphubsJanela');}catch{}}
}
function jnSet(w,e,v){e.value=v;w.jQuery(e).trigger('input').trigger('change');if(e.value!==v)throw jnStop('O CRM não aceitou o preenchimento.');}
async function jnReady(fr,job,keys){
 const q=s=>fr.d.querySelector(s);
 await jnUntil(()=>{const s=fr.w.crm360CenterState;return String(s?.oppId)===job.id&&s.bootstrap&&q('.crm360-occ-save-btn')&&q('#crm360-occ-body')&&keys.every(k=>q('.crm360-occ-complete-activity[data-activity-id="'+k+'"]'));},'abrir o card',45000);
 await wait(400);
}
async function jnFrameSave(fr,job){
 const {d,w}=fr,q=s=>d.querySelector(s),on=()=>q('#crm360-occ-schedule-enabled')?.value==='1';
 if(norm(q('#crm360-occ-body').value))throw jnStop('Há um rascunho neste card no CRM.');
 const tab=q('#crm360-channel-tab-'+job.ch+'-'+job.id);if(!tab)throw jnStop('Canal não encontrado no CRM.');
 if(!tab.classList.contains('is-active')){tab.click();await jnUntil(()=>tab.classList.contains('is-active'),'trocar o canal',5000);await wait(300);}
 // Trocar o canal desliga o "Programar próximo passo" (conferido no CRM real): ligar depois da troca, senão a nota sai sem compromisso.
 if(job.date){
  if(!on()){q('#crm360-occ-next-step-toggle')?.click();await jnUntil(on,'ligar o próximo passo',5000);await wait(200);}
  if(q('#crm360-occ-next-owner')?.value!==ME_ID)throw jnStop('O responsável do próximo contato não é você.');
  jnSet(w,q('#crm360-occ-next-date'),job.date);jnSet(w,q('#crm360-occ-next-time'),job.time);
 }else if(on())throw jnStop('O CRM ligou um próximo passo não pedido.');
 jnSet(w,q('#crm360-occ-body'),job.note);await wait(200);
 const save=q('.crm360-occ-save-btn');
 if(!save||save.disabled||!QUICK_CHANNELS[job.ch].save.includes(fold(save.textContent))||q('#crm360-occ-body').value!==job.note||on()!==!!job.date||job.date&&(q('#crm360-occ-next-date').value!==job.date||q('#crm360-occ-next-time').value!==job.time))throw jnStop('O CRM mudou os campos antes de salvar.');
 return jnSend(fr,job,'save_interaction',()=>save.click());
}
async function jnFrameComplete(fr,job){
 const box=()=>{const e=fr.d.querySelector('.crm360-occ-complete-activity[data-activity-id="'+job.key+'"]');return e&&!e.checked&&!e.disabled?e:null;};
 const e=await jnUntil(box,'achar o compromisso anterior',15000);await wait(500);
 return jnSend(fr,job,'complete_activity',()=>(box()||e).click());
}
// ---------- Fila ----------
async function jnExec(job){
 const step=t=>{jnRun.step=t;jnDrawFoot();};
 if(job.how==='perder')return ifLose(job,step);
 if(job.how==='dados')return ifChange(job,step);
 step('conferindo');let snap=await jnBefore(job);
 const pending=()=>{const mine=snap.pend.filter(x=>x.mine);if(snap.others)throw jnStop('Há um compromisso de outra pessoa neste card. Resolva no CRM.');if(mine.length>1)throw jnStop('O card tem '+mine.length+' compromissos abertos. Resolva no CRM.');return mine[0];};
 // Card que a janela conhecia só pela lista do Kanban: o número do compromisso vem desta leitura, e só se a data for a mesma da tela.
 if(job.lite){
  const own=pending();if((own?.due||'')!==job.due)throw jnStop('O compromisso do card mudou no CRM. Descarte e refaça.');
  jnJobSet(job,{lite:false,key:own?.key||''});
 }
 let state=jnJobState(job,snap);
 if(job.sent&&state==='novo')jnDoubt(job);
 if(state==='mudou')throw jnStop('O compromisso do card mudou no CRM. Descarte e refaça.');
 if(state==='novo'){
  // Mesmo compromisso com outra data: alguém remarcou depois que a tela foi montada.
  const own=pending();if((own?.key||'')!==(job.key||'')||own&&job.due!=null&&own.due!==job.due)throw jnStop('O compromisso do card mudou no CRM. Descarte e refaça.');
  if(job.date&&!future(job.date,job.time))throw jnStop('A data escolhida já passou. Escolha outra.');
  if(job.base==null)jnJobSet(job,{base:snap.base});
  if(job.how==='adiar')return jnPostpone(job,snap,step);
  snap=await jnRegister(job,snap,step);state=jnJobState(job,snap);
 }
 // O atendimento entrou sem o próximo passo. Com compromisso aberto, ele é levado para a data pedida; a nota não é gravada de novo.
 if(state==='semdata'){
  if(!snap.pend.some(x=>x.key===job.key))throw jnStop('O atendimento entrou no CRM, mas sem o próximo contato. Abra o card e marque a data.');
  jnJobSet(job,{how:'adiar',note:'',sent:0});return jnPostpone(job,snap,step);
 }
 return state==='concluir'?jnComplete(job,snap,step):snap;
}
// Depois de confirmado no CRM: cadência deste navegador, resultado do dia e ocupação da agenda.
function jnFinish(job,snap){
 ifCardStale(job.id);jnForget(job.id);
 if(job.how==='perder'||job.how==='dados')return ifFinish(job,snap);
 const old=cadGet(job.p,job.id);
 if(job.outcome)resultTouch(job.p,job.id,{kind:job.outcome,date:job.date||'',time:job.time||''});
 if(job.next){if(old?.st==='ativa'&&old.c!==job.next.c)cadEnd(job.p,job.id,'respondeu',{auto:true});cadPut(job.p,job.id,job.next);}
 else if(job.outcome)cadAutoAnswer(job.p,job.id,job.outcome);
 if(job.date)try{rbLedgerPut(job.p,job.id,job.date);}catch{}
 jnJobDrop(job.jid);jnStore(job.p,job.id,snap,{sig:blockSign(snap.card),u:snap.exact===false?'':jnListSign(snap.card)});jnSaveCards();
 jnTell('card',{k:job.id,card:snap.card||null});
}
// O próximo que pode ir agora. Quem espera uma nova tentativa não segura os outros. Devolve também quanto falta para o primeiro da espera.
// Um cliente só passa na frente do lote: é o que a pessoa está olhando. later = gravados que esperam a conferência em bloco.
function jnNextJob(){
 const all=jnQueue().filter(j=>j.st!=='erro'),later=all.filter(j=>j.later),list=all.filter(j=>!j.later),now=Date.now(),ready=list.filter(j=>!(j.after>now&&j.after-now<9e4)),job=ready.find(j=>!j.lote)||ready[0];
 return {job,later,left:job||!list.length?0:Math.min(...list.map(j=>j.after))-now};
}
// Espera que termina antes se a internet voltar. Só a aba que está gravando mexe nos pedidos.
let jnWake=()=>{};
const jnRest=ms=>Promise.race([wait(ms),new Promise(r=>{jnWake=r;})]);
window.addEventListener('online',()=>{if(!jnRun.mine)return;for(const j of jnQueue())if(j.after)jnJobSet(j,{after:0});jnWake();});
async function jnRunOne(job){
 let began=false,got=null;
 try{
  await executionLock(async()=>{began=true;jnRun.job=job.jid;jnJobSet(job,{st:'gravando',after:0});got={snap:await traffic.first(()=>jnExec(job))};},60000);
 }catch(e){
  if(!began){jnRun.step='esperando outra operação terminar';jnDrawFoot();await wait(2000);return;}
  if(!got){
   if(e.later){jnJobSet(job,{st:'fila',later:1});return;}
   fault('janela','gravar',job.how,'operacional',e,{recoverable:true});const tries=job.tries||0;
   if(!jnQueue().some(x=>x.jid===job.jid))return;
   if(e.pause||traffic.snapshot().reload){jnJobSet(job,{st:'fila'});jnRun.pause=e.message;jnRun.reload=!!e.reload||!!traffic.snapshot().reload;}
   // Cada volta à fila começa conferindo o card no CRM. Pausa pedida pelo CRM e falta de conexão não são problema do card: não contam como tentativa.
   else if(e.held||navigator.onLine===false)jnJobSet(job,{st:'fila',after:Date.now()+5000});
   else if(e.net){const away=(job.away||0)+1;jnJobSet(job,{st:'fila',away,after:Date.now()+JN_WAITS[Math.min(away,JN_WAITS.length)-1]});}
   else if(e.left)jnJobSet(job,{st:'fila',tries:tries+1,after:Date.now()+Math.min(e.left+200,JN_WAITS[Math.min(tries,JN_WAITS.length-1)])});
   else if((e.lost||e.transient)&&tries<JN_WAITS.length)jnJobSet(job,{st:'fila',tries:tries+1,after:Date.now()+JN_WAITS[tries]});
   else{jnJobSet(job,{st:'erro',err:e.message});jnSay(jnName(job.id)+': não gravou. '+e.message);}
   return;
  }
 }finally{jnRun.job='';jnRun.step='';}
 jnDone(job,got.snap);
}
// Daqui em diante o CRM já confirmou. Um problema neste navegador não pode aparecer como "não gravou".
function jnDone(job,snap){
 const nome=jnName(job.id);
 try{jnFinish(job,snap);if(ifOn())jnView.saved=(jnView.saved||0)+1;jnView.last=nome+': gravado e conferido no CRM.';jnSay(jnView.last);}
 catch(e){fault('janela','gravar','guardar','critica',e,{recoverable:true});jnJobDrop(job.jid);jnSay(nome+': gravado no CRM, mas não consegui guardar neste navegador. '+e.message);}
}
async function jnWork(){
 if(jnRun.running||!navigator.locks?.request)return;
 jnRun.running=true;jnRun.pause='';jnRun.reload=false;
 // Uma aba grava por vez. As outras ficam na espera da trava: se a que grava for fechada, a próxima continua sozinha.
 const free=await navigator.locks.request('sphubs-janela-fila',{ifAvailable:true},lock=>!!lock);
 if(!free&&jnQueue().some(j=>j.st!=='erro')){jnRun.step='outra aba está gravando';jnDrawFoot();}
 try{await navigator.locks.request('sphubs-janela-fila',async()=>{
  jnRun.mine=true;jnRun.step='';jnQueueMove();
  while(!jnRun.pause){
   const {job,left,later}=jnNextJob();if(!job&&!left&&!later.length)break;
   if(traffic.snapshot().reload){jnRun.pause='A sessão do CRM expirou.';jnRun.reload=true;break;}
   const off=navigator.onLine===false;
   if(!off&&!traffic.paused('proof')&&later.length&&(!job||later.length>=JN_PROOF)){await jnProve(later);jnRun.step='';jnDraw();continue;}
   if(off||!job||traffic.paused('proof')){jnRun.step=off?'sem internet, esperando voltar':job?'esperando o CRM voltar':'esperando para tentar de novo';jnDrawFoot();await jnRest(off?5000:job||!left?2000:Math.min(left,5000));continue;}
   await jnPreload();await jnRunOne(job);jnDraw();
  }
 });}catch(e){jnRun.pause=e.message;fault('janela','fila','rodar','critica',e,{recoverable:true});}
 finally{jnRun.running=jnRun.mine=false;jnRun.job='';jnRun.step='';jnDraw();}
}
function jnRetry(jid){const j=jnQueue().find(x=>x.jid===jid);if(!j)return;jnJobSet(j,{st:'fila',err:'',sent:0,again:0,tries:0,after:0});jnWork();}
window.addEventListener('beforeunload',e=>{if(!jnRun.leaving&&(jnRun.job||jnPending)){e.preventDefault();e.returnValue='';}});
// Pedido novo em outra aba: quem grava é ela, onde a pessoa está. Esta entra na espera da trava pouco depois, para continuar se a outra for fechada.
window.addEventListener('storage',e=>{const k=storageKey(e);if(k===null||k.startsWith(JN_JOB_KEY)){if(e.oldValue===null&&e.newValue!==null)wait(1500).then(jnWork);jnDraw();}});
