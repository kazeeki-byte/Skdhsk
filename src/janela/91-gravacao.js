// 0.10.0.0: Gravação por trás. Cada pedido entra numa fila e é feito pelo próprio CRM, num quadro escondido com o card aberto: os mesmos
// campos e botões de sempre, sem ocupar a tela. Antes de gravar, confere o card no servidor; depois, relê e só então dá como gravado.
// Se a resposta se perder, relê o histórico: o que já entrou não é repetido e o que ficou em dúvida para e espera uma decisão.
const JN_QUEUE_KEY='sphubs-janela-fila-v1';
const jnRun={running:false,job:'',pause:'',step:'',leaving:false};
function jnQueue(){
 const v=read(localStorage,JN_QUEUE_KEY),ok=j=>j&&typeof j.jid==='string'&&id(j.id)&&DEFAULTS[j.p]&&['registrar','adiar','perder','dados'].includes(j.how)&&['fila','gravando','erro'].includes(j.st)&&typeof j.note==='string'&&(!j.date||validDay(j.date)&&/^\d{2}:\d{2}$/.test(j.time));
 return Array.isArray(v.jobs)?v.jobs.filter(ok):[];
}
function jnQueueSave(jobs){persistChecked(localStorage,JN_QUEUE_KEY,{jobs});}
function jnJobSet(job,patch){Object.assign(job,patch);const q=jnQueue(),i=q.findIndex(x=>x.jid===job.jid);if(i<0)throw Error('Pedido saiu da fila em outra aba.');q[i]=job;jnQueueSave(q);jnDraw();}
function jnJobDrop(jid){jnQueueSave(jnQueue().filter(x=>x.jid!==jid));}
function jnBusyCard(k){return jnQueue().some(j=>j.id===k)||jnPending?.items.some(x=>x.id===k)||false;}
async function jnWaitWriter(){while(jnRun.job&&!jnRead.stop)await wait(300);}
const jnStop=(text,extra={})=>Object.assign(Error(text),extra);
async function jnSnap(job){
 const b=(await readFinancialJSON('/admin/crm_kanban360/opportunity_center/load/'+job.id,{cache:'no-store',timeoutMs:25000},'proof'))?.data?.bootstrap,o=b?.opportunity;
 if(!o||id(o.id??o.opportunity_id)!==job.id||id(b.current_staff_id)!==ME_ID)throw jnStop('O CRM não confirmou o usuário ou o card.');
 if(id(o.owner_id)!==ME_ID)throw jnStop('O card não está mais no seu nome.');
 if(id(o.pipeline_id)!==job.p)throw jnStop('O card mudou de funil.');
 if(o.won_at||o.lost_at||!['open','aberto'].includes(fold(o.status)))throw jnStop('O card já foi encerrado no CRM.');
 return jnTimeline(job.id,'proof');
}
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
const jnSeen=e=>!!e&&e.getClientRects().length>0;
// Clica e espera a resposta da rota pedida, deste card. Marca o envio antes do clique: daqui em diante nada é repetido sem conferir.
async function jnSend(fr,job,route,click){
 const w=fr.w,jq=w.jQuery;if(typeof jq!=='function')throw jnStop('O CRM não carregou por completo.');
 let res=null;const re=new RegExp('/opportunity_center/'+route+'/'+job.id+'(?:[/?]|$)'),on=(_e,x,o)=>{if(re.test(String(o?.url||'')))res=x;};
 jq(fr.d).on('ajaxComplete.sphubsJanela',on);
 try{
  jnJobSet(job,{sent:Date.now()});click();
  const end=Date.now()+90000;while(!res&&Date.now()<end)await wait(100);
  if(!res)throw jnStop('O CRM não respondeu ao salvar.',{lost:true});
  let j=res.responseJSON;if(!j)try{j=JSON.parse(res.responseText);}catch{}
  if([401,403,419,429].includes(res.status)){traffic.failure(res.status,'','native',route,'POST');jnJobSet(job,{sent:0});throw jnStop([401,419].includes(res.status)?'A sessão do CRM expirou.':'O CRM recusou a gravação (HTTP '+res.status+').',{pause:true,reload:true});}
  if(res.status<200||res.status>299)throw jnStop('O CRM respondeu com erro '+(res.status||'de rede')+' ao salvar.',{lost:true});
  if(j?.success===false){jnJobSet(job,{sent:0});throw jnStop('O CRM não aceitou a gravação.');}
  return {status:res.status,j};
 }finally{try{jq(fr.d).off('ajaxComplete.sphubsJanela',on);}catch{}}
}
function jnSet(w,e,v){e.value=v;w.jQuery(e).trigger('input').trigger('change');if(e.value!==v)throw jnStop('O CRM não aceitou o preenchimento.');}
async function jnReady(fr,job,keys){
 const q=s=>fr.d.querySelector(s);
 await jnUntil(()=>{const s=fr.w.crm360CenterState;return String(s?.oppId)===job.id&&s.bootstrap&&q('.crm360-occ-save-btn')&&q('#crm360-occ-body')&&keys.every(k=>q('.crm360-occ-complete-activity[data-activity-id="'+k+'"]'));},'abrir o card',45000);
 await wait(400);
}
// 0.10.3.0: adiar usa o mesmo envio direto do lote, sem abrir o card. O pedido é marcado como enviado antes de sair.
async function jnPostpone(job){
 const res=await rbPost(job.id,{key:job.key,date:job.date,time:job.time,note:job.note},null,()=>jnJobSet(job,{sent:Date.now()}));
 if(res.reply==='ok')return;
 if(res.reply==='lost')throw jnStop('O CRM não respondeu ao salvar.',{lost:true});
 jnJobSet(job,{sent:0});
 if(res.reply==='reload')throw jnStop([401,419].includes(res.status)?'A sessão do CRM expirou.':'O CRM recusou a gravação (HTTP '+res.status+').',{pause:true,reload:true});
 throw jnStop('O CRM não aceitou a gravação.');
}
async function jnRegister(fr,job){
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
async function jnComplete(fr,job){
 const box=()=>{const e=fr.d.querySelector('.crm360-occ-complete-activity[data-activity-id="'+job.key+'"]');return e&&!e.checked&&!e.disabled?e:null;};
 const e=await jnUntil(box,'achar o compromisso anterior',15000);await wait(500);
 await jnSend(fr,job,'complete_activity',()=>(box()||e).click());
}
async function jnExec(job){
 const step=t=>{jnRun.step=t;jnDrawFoot();};
 if(job.how==='perder')return ifLose(job,step);
 if(job.how==='dados')return ifChange(job,step);
 step('conferindo');let snap=await jnSnap(job);
 // Card que a janela conhecia só pela lista do Kanban: o número do compromisso vem desta leitura, e só se a data for a mesma da tela.
 if(job.lite){
  const mine=snap.pend.filter(x=>x.mine);
  if(snap.others)throw jnStop('Há um compromisso de outra pessoa neste card. Resolva no CRM.');
  if(mine.length>1)throw jnStop('O card tem '+mine.length+' compromissos abertos. Resolva no CRM.');
  if((mine[0]?.due||'')!==job.due)throw jnStop('O compromisso do card mudou no CRM. Descarte e refaça.');
  jnJobSet(job,{lite:false,key:mine[0]?.key||''});
 }
 let state=jnJobState(job,snap);
 // Envio anterior sem resposta: dá até 90 s para o CRM terminar antes de concluir qualquer coisa.
 while(job.sent&&state==='novo'&&Date.now()-job.sent<90000){step('esperando o CRM confirmar');await wait(4000);snap=await jnSnap(job);state=jnJobState(job,snap);}
 if(job.sent&&state==='novo')throw jnStop('O CRM não mostra esta gravação. Confira o card e tente de novo.',{retry:true});
 if(state==='mudou')throw jnStop('O compromisso do card mudou no CRM. Descarte e refaça.');
 if(state==='novo'){
  const mine=snap.pend.filter(x=>x.mine);
  if(snap.others)throw jnStop('Há um compromisso de outra pessoa neste card. Resolva no CRM.');
  if(mine.length>1)throw jnStop('O card tem '+mine.length+' compromissos abertos. Resolva no CRM.');
  if((mine[0]?.key||'')!==(job.key||''))throw jnStop('O compromisso do card mudou no CRM. Descarte e refaça.');
  if(job.date&&!future(job.date,job.time))throw jnStop('A data escolhida já passou. Escolha outra.');
  if(job.base==null)jnJobSet(job,{base:snap.base});
 }
 if(state==='novo'&&job.how==='adiar'){step('gravando');await jnPostpone(job);step('conferindo');return jnSettle(job,['feito']);}
 if(state!=='feito'){
  step('abrindo o card');const fr=await jnFrame(job);
  try{
   await jnReady(fr,job,job.key?[job.key]:[]);step('gravando');
   if(state==='novo'){
    const known=snap.pend.map(x=>x.key),boot=fr.w.crm360CenterState?.bootstrap,rep=await jnRegister(fr,job);
    if(job.key&&job.date){
     step('concluindo o anterior');
     // A resposta do CRM já prova o registro novo (mesma regra do card, 0.10.12.0). Na dúvida, relê o histórico antes de concluir.
     if(writeReply({kind:'save_interaction',opp:job.id,planned:job.date+' '+job.time,me:ME_ID,oldKey:job.key,known},rep.status,rep.j).verdict==='confirmed'){
      await jnUntil(()=>{const s=fr.w.crm360CenterState;return s.bootstrap!==boot&&!s.processing&&!s.saving;},'atualizar o card',4000).catch(()=>{});await jnComplete(fr,job);
     }else{snap=await jnSettle(job,['concluir','feito']);if(jnJobState(job,snap)==='concluir')await jnComplete(fr,job);}
    }
   }else await jnComplete(fr,job);
  }finally{fr.close();}
  step('conferindo');snap=await jnSettle(job,['feito']);
 }
 return snap;
}
async function jnSettle(job,want){
 let snap;for(let i=0;i<6;i++){if(i)await wait(1500);snap=await jnSnap(job);if(want.includes(jnJobState(job,snap)))return snap;}
 throw jnStop('A gravação foi enviada, mas o CRM ainda não a mostra.',{lost:true});
}
// Depois de conferido no servidor: cadência deste navegador, resultado do dia e ocupação da agenda.
function jnFinish(job,snap){
 ifCardStale(job.id);
 if(job.how==='perder'||job.how==='dados')return ifFinish(job,snap);
 const old=cadGet(job.p,job.id);
 if(job.outcome)resultTouch(job.p,job.id,{kind:job.outcome,date:job.date||'',time:job.time||''});
 if(job.next){if(old?.st==='ativa'&&old.c!==job.next.c)cadEnd(job.p,job.id,'respondeu',{auto:true});cadPut(job.p,job.id,job.next);}
 else if(job.outcome)cadAutoAnswer(job.p,job.id,job.outcome);
 if(job.date)try{rbLedgerPut(job.p,job.id,job.date);}catch{}
 jnJobDrop(job.jid);jnStore(job.p,job.id,snap);jnSaveCards();
}
async function jnWork(){
 if(jnRun.running||!navigator.locks?.request)return;
 jnRun.running=true;jnRun.pause='';jnRun.reload=false;
 try{await navigator.locks.request('sphubs-janela-fila',{ifAvailable:true},async lock=>{
  if(!lock){jnRun.pause='Outra aba está gravando a fila.';return;}
  for(let job;!jnRun.pause&&(job=jnQueue().find(j=>j.st!=='erro'));){
   if(traffic.paused('proof')||traffic.paused('native')){if(traffic.snapshot().reload){jnRun.pause='A sessão do CRM expirou.';jnRun.reload=true;break;}jnRun.step='esperando o CRM voltar';jnDrawFoot();await wait(5000);continue;}
   let began=false;
   try{
    await executionLock(async()=>{began=true;jnRun.job=job.jid;jnJobSet(job,{st:'gravando'});jnFinish(job,await jnExec(job));jnSay(jnName(job.id)+': gravado e conferido no CRM.');},60000);
   }catch(e){
    if(!began){jnRun.step='esperando outra operação terminar';jnDrawFoot();await wait(4000);continue;}
    fault('janela','gravar',job.how,'operacional',e,{recoverable:true});
    if(!jnQueue().some(x=>x.jid===job.jid))jnSay('Gravado no CRM, mas não neste navegador: '+e.message);
    else if(e.pause||traffic.snapshot().reload){jnJobSet(job,{st:'fila'});jnRun.pause=e.message;jnRun.reload=!!e.reload||!!traffic.snapshot().reload;}
    // Resposta perdida: volta para a fila uma vez; a próxima passada começa conferindo no servidor, nunca regravando.
    else if((e.lost||e.transient)&&(job.tries||0)<2)jnJobSet(job,{st:'fila',tries:(job.tries||0)+1});
    else{jnJobSet(job,{st:'erro',err:e.message});jnSay(jnName(job.id)+': não gravou. '+e.message);}
   }finally{jnRun.job='';jnRun.step='';}
   jnDraw();
  }
 });}catch(e){jnRun.pause=e.message;fault('janela','fila','rodar','critica',e,{recoverable:true});}
 finally{jnRun.running=false;jnRun.job='';jnDraw();}
}
function jnRetry(jid){const j=jnQueue().find(x=>x.jid===jid);if(!j)return;jnJobSet(j,{st:'fila',err:'',sent:0,tries:0});jnWork();}
window.addEventListener('beforeunload',e=>{if(!jnRun.leaving&&(jnRun.job||jnPending)){e.preventDefault();e.returnValue='';}});
