// CRM fictício das suítes da interface nova (interface.cjs, abas.cjs e medir.cjs): o servidor no Node, a página do Kanban e o quadro escondido.
// As respostas têm o formato visto no CRM real. Nomes inventados. SPHUBS=arquivo troca o Gerenciador testado (para comparar versões).
const fs=require('node:fs'),path=require('node:path'),{campos,historico,gravou}=require('./comum.cjs');
const jq=fs.readFileSync(process.env.JQUERY_PATH||require.resolve('jquery/dist/jquery.min.js'),'utf8');
const script=fs.readFileSync(process.env.SPHUBS||path.join(__dirname,'..','sphubs-gerenciador.user.js'),'utf8');
const day=n=>{const d=new Date(Date.now()-3*3600e3);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
// Dia útil, com os feriados nacionais. As Sextas-feiras Santas estão escritas uma a uma, para não repetir aqui a conta do Gerenciador.
const util=d=>{while([0,6].includes(new Date(d+'T12:00:00Z').getUTCDay())||/-(01-01|04-21|05-01|09-07|10-12|11-02|11-15|11-20|12-25)$/.test(d)||['2027-03-26','2028-04-14','2029-03-30','2030-04-19','2031-04-11'].includes(d)){const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+1);d=x.toISOString().slice(0,10);}return d;};
const dm=d=>d.slice(8,10)+'/'+d.slice(5,7),now=()=>new Date(Date.now()-3*3600e3).toISOString().slice(0,19).replace('T',' ');
const OWNERS={137:'Caio Nunes Amelotti',1:'Paulo Santos',24:'Thiago Lopes'},TAGS={11:'Caio',2:'PAULO',4:'Thiago',1:'Indicação'};
// Etapas de cada funil. s.etapas={1:{…}} troca as de um funil, como quando alguém cria ou renomeia uma etapa no CRM.
const STAGES={1:{1:'Novo Lead',5:'Negociação',15:'Janela 24h',2:'Quente',3:'AG. ASS./PAG'},2:{9:'Renovação',10:'Negociação',11:'Quente',12:'Ag. Ass./PAG'}};
const REASONS={1:'Preço',2:'Sem orçamento',3:'Fechou com concorrente',4:'Sem retorno',5:'Serviço não atendido',6:'Prazo',7:'Desistência',8:'Duplicidade',9:'Outro'},NOME={1:'Primeiro contato sem resposta',2:'Renovação sem resposta'};
let seq=9000;
// n = tentativas já registradas; due = dia do compromisso ('' = nenhum)
function card(id,nome,p,n,due,extra={}){
 const c={id,nome,p,stage:p==='2'?9:1,owner:137,tags:[11],lock:3,status:'open',lost_at:null,reason:null,inter:[],acts:[],...extra};
 for(let i=1;i<=n;i++)c.inter.push({kind:'interaction',id:++seq,activity_id:0,opportunity_id:id,created_at:day(-3*(n-i)-3)+' 10:00:00',body:'Retomada '+i+'/6 · '+NOME[p]+' · Objetivo. Próxima: tentativa '+(i+1)+'/6.'});
 if(due)c.acts.push({kind:'activity',activity_id:++seq,interaction_id:0,opportunity_id:id,owner_id:c.owner,status:'pending',completed_at:null,due_at:due+' 09:'+String(id%4*15).padStart(2,'0')+':00',created_at:day(-3)+' 10:00:00'});
 return c;
}
const base=()=>[card(201,'Clínica Vale Verde','1',1,day(-2)),card(202,'Padaria Dois Irmãos','1',2,day(0)),card(203,'Oficina Rota Sul','1',0,day(-4),{tags:[]}),card(204,'Hotel Beira Rio','1',0,'',{stage:5}),card(205,'Mercado Boa Praça','1',0,day(-9),{owner:24,tags:[4]}),card(206,'Farmácia São Bento','1',0,'',{owner:136,tags:[]}),card(207,'Escola Pingo','1',0,util(day(5)),{stage:3}),
 card(211,'Restaurante Serra','2',0,'',{tags:[]}),card(212,'Auto Peças Horizonte','2',0,'',{tags:[]}),card(213,'Lavanderia Clara','2',2,day(0))];
// Janela que acabou de nascer (window.open) pede a página antes de o Playwright criar o quadro dela.
function deOnde(q){try{const f=q.frame();return {quadro:!!f.parentFrame(),pagina:f.page()};}catch{return {quadro:false,pagina:null};}}
const crm=(l,o={})=>({cards:new Map(l.map(c=>[String(c.id),c])),posts:[],log:[],on:null,perm:true,...o});
const pend=c=>c.acts.filter(a=>a.status==='pending').sort((a,b)=>a.due_at.localeCompare(b.due_at));
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;'),opts=(m,sel)=>Object.entries(m).map(([k,v])=>'<option value="'+k+'"'+(sel.map(String).includes(k)?' selected':'')+'>'+v+'</option>').join('');
const etapas=(s,p)=>s.etapas?.[p]||STAGES[p];
const html=(c,s)=>'<form id="crm360-occ-edit-form"><input type="text" name="title" value="'+esc(c.nome)+'"><select name="owner_id">'+(OWNERS[c.owner]?'':'<option value="'+c.owner+'" selected disabled>Fulana Exemplo</option>')+opts(OWNERS,[c.owner])+'</select></form><select id="crm360-occ-tag-select" multiple>'+opts(TAGS,c.tags)+'</select><select class="crm360-occ-stage-select">'+opts(etapas(s,c.p),[c.stage])+'</select>';
const opp=c=>({id:c.id,title:c.nome,pipeline_id:+c.p,stage_id:c.stage,owner_id:c.owner,status:c.status,won_at:c.won_at||null,final_amount:c.final??null,amount:c.valor??'450.00',lost_value:c.status==='lost'?c.valor??'450.00':null,lost_at:c.lost_at,loss_reason_snapshot:c.reason,loss_reason_other:c.outro||null,lock_version:c.lock,last_interaction_at:c.inter.at(-1)?.created_at||null,next_activity_id:pend(c)[0]?.activity_id||null,next_due_at:pend(c)[0]?.due_at||null,updated_at:c.mudou||day(-3)+' 10:00:00'});
// Card como o CRM devolve na resposta de uma gravação e na leitura em bloco.
const inteiro=(c,s)=>({...opp(c),stage_name:etapas(s,c.p)[c.stage],tags:c.tags.map(id=>({id,name:TAGS[id]})),...c.lead});
const linha=(c,ate)=>historico(c.id,[...c.inter,...c.acts].reverse().map(x=>x.status==='pending'&&x.due_at<now()?{...x,status:'overdue'}:x),ate,pend(c).length);
const boot=(c,s)=>({current_staff_id:s.eu||137,staff:Object.entries(OWNERS).map(([id,name])=>({id,name})),permissions:{can_change_owner:true,can_move:!c.travado,mark_lost:s.perm},loss_reasons:Object.entries(REASONS).map(([id,name])=>({id,name})),timeline:linha(c,15),stages:Object.entries(etapas(s,c.p)).map(([id,name])=>({id:+id,name})),opportunity:opp(c),tags:c.tags.map(id=>({id,name:TAGS[id]})),next_activity:c.owner===(s.eu||137)&&pend(c)[0]?{id:pend(c)[0].activity_id,due_at:pend(c)[0].due_at,owner_id:c.owner}:null});
// Card aberto no quadro escondido: mesmos botões do CRM.
function quadro(){
 const $=jQuery,id=new URLSearchParams(location.search).get('opportunity_id'),B='/admin/crm_kanban360/opportunity_center/',st=window.crm360CenterState={oppId:Number(id),bootstrap:null};let eu='137';
 const load=()=>$.ajax({url:B+'load/'+id}).done(j=>{st.bootstrap=j.data.bootstrap;eu=String(st.bootstrap.current_staff_id);render(j.card);});
 function render(c){
  const p=c.acts.filter(a=>a.status==='pending');let ch='note';const N={note:'Nota',call:'Ligação',whatsapp:'WhatsApp',proposal:'Proposta'};
  $('body').html('<form><input type="hidden" id="crm360-occ-schedule-enabled" value="0"><textarea id="crm360-occ-body"></textarea><select id="crm360-occ-next-owner"><option value="'+eu+'">Eu</option></select><button type="button" id="crm360-occ-next-step-toggle">Programar</button><input id="crm360-occ-next-date" type="date"><input id="crm360-occ-next-time" type="time"><button type="submit" class="crm360-occ-save-btn">Registrar nota</button></form>'+p.map(a=>'<input type="checkbox" class="crm360-occ-complete-activity" data-activity-id="'+a.activity_id+'">').join(''));
  for(const k in N)$('<button class="crm360-occ-channel-btn" id="crm360-channel-tab-'+k+'-'+id+'">').text(N[k]).toggleClass('is-active',k==='note').appendTo('body').on('click',function(){ch=k;$('.crm360-occ-channel-btn').removeClass('is-active');$(this).addClass('is-active');$('.crm360-occ-save-btn').text('Registrar '+N[k]);$('#crm360-occ-schedule-enabled').val('0');});
  $('#crm360-occ-next-step-toggle').on('click',()=>$('#crm360-occ-schedule-enabled').val('1'));
  $('form').on('submit',e=>{e.preventDefault();$.ajax({url:B+'save_interaction/'+id,type:'POST',data:{channel:ch,body:$('#crm360-occ-body').val(),schedule_enabled:$('#crm360-occ-schedule-enabled').val(),next_date:$('#crm360-occ-next-date').val(),next_time:$('#crm360-occ-next-time').val(),pelo_quadro:1}}).done(load);});
  $('.crm360-occ-complete-activity').on('click',function(){$.ajax({url:B+'complete_activity/'+id,type:'POST',data:{activity_id:$(this).attr('data-activity-id')}}).done(load);});
 }
 load();
}
// Kanban da tela, com a gaveta do card.
function tela(cs,auto){
 const $=jQuery,st=window.crm360CenterState={open:false,oppId:'',bootstrap:null,scheduleEditMode:false,interactionBaseline:'{"body":"","attachment":"0","scheduleEnabled":"0"}'},BL=st.interactionBaseline;window.CRM360_JS_BUILD='occ-kanban-no-dom-autopen-fix-20260828';window.csrfData={token_name:'csrf_token_name',hash:'ficticio'};window.copias=[];window.recargas=0;
 Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>copias.push(t)}});$.fn.modal=function(){return this;};
 // Como no CRM real (visto em 27/12/2026): card que o quadro não tem é posto nele, até perdido, e o total do topo soma mais um.
 window.somados=0;window.crm360KanbanUpdateCard=(c,o)=>{const x=$('.crm360-card[data-opportunity-id="'+o.opportunityId+'"]');if(!x.length){window.somados++;$('<div class="crm360-card crm360-kanban-card" data-opportunity-id="'+o.opportunityId+'">').appendTo('#crm360-kanban-board');}else if(o.moveStage)x.remove();else x.attr('data-atualizado','1');};
 $('head').append('<style>body{margin:0;font:14px Arial;background:#dfe5ea}#crm360-kanban-board{display:flex;flex-wrap:wrap;gap:10px;padding:14px}.crm360-card{width:200px;background:#fff;border-radius:8px;padding:10px}#crm360-opp-center-overlay{position:fixed;inset:20px;background:#fff;box-shadow:0 0 30px #0006}header{padding:14px;display:flex;gap:8px}</style>');
 const b=$('<div id="crm360-kanban-board">').appendTo('body'),o=$('<div id="crm360-opp-center-overlay" style="display:none"><div class="crm360-occ-drawer" role="dialog" aria-modal="true"><div id="crm360-opp-center-content"></div></div></div>').appendTo('body');
 window.Crm360Occ={oppId:()=>st.oppId,hasUnsavedChanges:()=>false,isEditFormDirty:()=>false,isInlineValueDirty:()=>false,captureInteractionFormSnapshot:()=>BL,reloadCenterShell:()=>{window.recargas++;b.find('a[data-crm360-open-opportunity="'+st.oppId+'"]').trigger('click');}};
 for(const c of cs)b.append('<div class="crm360-card crm360-kanban-card" data-opportunity-id="'+c.id+'"><a href="#" class="crm360-card-title crm360-kanban-card-title" data-crm360-open-opportunity="'+c.id+'">'+c.nome+'</a><span class="crm360-card-task-signal"></span></div>');
 b.on('click','a',function(e){e.preventDefault();const id=$(this).attr('data-crm360-open-opportunity');$.ajax({url:'/admin/crm_kanban360/opportunity_center/load/'+id}).done(j=>{st.oppId=id;st.open=true;st.bootstrap=j.data.bootstrap;
  o.show().find('#crm360-opp-center-content').html('<div class="crm360-opportunity-center"><header class="crm360-center-header"><strong>'+j.card.nome+'</strong><button class="crm360-center-status-btn is-active" data-status="open">Em andamento</button><button class="crm360-occ-mark-lost" data-id="'+id+'">Perdido</button><button class="crm360-occ-mark-won" data-id="'+id+'">Ganho</button><button class="crm360-occ-close" data-crm360-close-opportunity-center>X</button></header><div id="crm360-stage-pipeline"><div class="crm360-stage-node is-current" data-stage-name="Etapa">Etapa</div></div><form id="crm360-occ-interaction-form"><textarea id="crm360-occ-body"></textarea></form><p>Card normal do CRM</p></div>');});});
 $(document).on('click','.crm360-occ-close',()=>{o.hide().find('#crm360-opp-center-content').empty();st.open=false;st.oppId='';});
 // O que o próprio CRM pergunta sozinho, a cada 30 s, em cada aba à vista (visto no CRM real em 24/12/2026). Só com s.consultas.
 if(auto){const K='/admin/crm_kanban360/',vai=()=>{if(document.hidden)return;$.ajax({url:K+'kanban/cards-status?auto=1',type:'POST',data:{opportunity_ids:$('.crm360-card').map((_,e)=>$(e).attr('data-opportunity-id')).get().slice(0,100)}});$.ajax({url:K+'kanban/new_opportunities?auto=1'});$.ajax({url:K+'task_alerts/due?auto=1'});};setTimeout(vai,3000);setInterval(vai,30000);}
}
// Tempo de cada rota no CRM real, em ms (medido só com leitura em 24/12/2026 e nas gravações do Caio de 23/12). Os marcados com * são estimativa.
const TEMPO={pagina:800/* * */,data:850,stage_cards:650,'cards-status':n=>600+24*n,new_opportunities:300/* * */,due:300/* * */,load:420,bootstrap:420,timeline:300,'/admin/crm_kanban360/opportunities':1500,save_interaction:620,complete_activity:850,postpone_activity:600/* * */,mark_lost:700/* * */,update_opportunity:600/* * */,sync_tags:500/* * */,move_stage:600/* * */};
// O navegador da pessoa: várias abas com o mesmo armazenamento, a mesma trava e a mesma sessão no CRM. s.log guarda cada pedido.
// s.tempo = responde como o CRM real: um pedido por vez, com o tempo de cada rota. Sem isso, responde na hora.
async function contexto(browser,s,{w=1366,h=860}={}){
 const cx=await browser.newContext({timezoneId:'America/Sao_Paulo',viewport:{width:w,height:h},deviceScaleFactor:process.env.PRINTS?2:1});let vez=Promise.resolve();
 await cx.route('**/*',async r=>{
  const q=r.request(),u=new URL(q.url());if(u.pathname==='/jq.js')return r.fulfill({contentType:'text/javascript',body:jq});
  const rota=u.pathname.match(/\/opportunity_center\/(\w+)\/\d+$/)?.[1]||u.pathname.match(/\/kanban\/([\w-]+)$/)?.[1]||u.pathname.match(/\/task_alerts\/(\w+)$/)?.[1]||(u.pathname.endsWith('/kanban')?'pagina':u.pathname),reg={m:q.method(),rota,id:u.pathname.match(/\/(\d+)$/)?.[1]||'',url:u.pathname+u.search,auto:u.searchParams.has('auto'),t0:Date.now(),ids:rota==='cards-status'?new URLSearchParams(q.postData()||'').getAll('opportunity_ids[]'):null,...deOnde(q)};s.log.push(reg);
  let solta=()=>{};if(s.tempo){const antes=vez;vez=new Promise(z=>solta=z);await antes;reg.t1=Date.now();const t=TEMPO[rota];await new Promise(z=>setTimeout(z,typeof t==='function'?t(new URLSearchParams(q.postData()||'').getAll('opportunity_ids[]').length):t||0));}
  // s.le(rota,card) → código de erro para uma leitura. s.espera(rota,card) → promessa que segura a resposta. s.bloco(card) → como a leitura em bloco mostra o card.
  await s.espera?.(rota,reg.id);
  const erro=q.method()==='GET'&&!s.fora&&s.le?.(rota,reg.id);
  try{if(erro)await r.fulfill({status:erro,json:{success:false}}).catch(()=>{});else await responder(s,r,q,u);}finally{reg.t2=Date.now();solta();}
 });
 return cx;
}
async function responder(s,r,q,u){
  if(s.fora)return r.abort().catch(()=>{}); // sem internet
  if(s.caiu&&!u.pathname.endsWith('/kanban'))return r.fulfill({status:s.caiu,contentType:'text/html',body:'<html>Bad Gateway</html>'}).catch(()=>{}); // o CRM não responde (502)
  if(s.saiu&&!u.pathname.endsWith('/kanban'))return r.fulfill({status:302,headers:{location:'https://teste.invalid/admin/authentication'}}).catch(()=>{}); // sessão encerrada: manda para a tela de entrada
  const g=k=>u.searchParams.get(k);
  if(u.pathname.endsWith('/kanban')){const f=!!g('opportunity_id');return r.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"><script src="/jq.js"></script></head><body><script>('+(f?quadro:tela)+')('+(f?'':JSON.stringify([...s.cards.values()].filter(c=>c.p===g('pipeline_id')&&c.status==='open'&&!c.oculto).map(c=>({id:c.id,nome:c.nome})))+(s.consultas?',1':''))+')</script></body></html>'});}
  // Notificações do CRM (formato visto em 29/12/2026): 15 por página, da mais nova para a mais antiga. s.avisos = lista; s.vistos guarda o que foi marcado.
  if(u.pathname.endsWith('/staff/notifications')){if(s.avisosFora)return r.fulfill({status:500,body:''}).catch(()=>{});const n=+campos(q).get('page')*15;return r.fulfill({json:(s.avisos||[]).slice(n,n+15)}).catch(()=>{});}
  const visto=u.pathname.match(/\/misc\/set_notification_read_inline\/(\d+)$/)?.[1];if(visto){(s.vistos||=[]).push(visto);if(!s.vistoFalha){const a=s.avisos.find(x=>x.id===visto);if(a)a.isread_inline='1';}return r.fulfill({body:''}).catch(()=>{});}
  if(u.pathname.endsWith('/misc/mark_all_notifications_as_read_inline/')){for(const a of s.avisos)a.isread_inline='1';return r.fulfill({body:''}).catch(()=>{});}
  if(/\/(?:new_opportunities|due)$/.test(u.pathname))return r.fulfill({json:{success:true,data:[]}});
  // Lista de oportunidades (Ganho, Perdido): tabela de 100 em 100, com cards de todos, como no CRM real em 28/12/2026.
  if(u.pathname.endsWith('/crm_kanban360/opportunities')){
   const l=[...s.cards.values()].filter(c=>c.status===g('status')).reverse(),de=(+g('page')-1)*100;
   return r.fulfill({contentType:'text/html',body:s.lista||'<table><thead><tr>'+['Título','Funil','Etapa','Status','Responsável','Valor'].map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+l.slice(de,de+100).map(c=>'<tr><td><a class="crm360-opp-list-title" href="/admin/crm_kanban360/opportunities/detail/'+c.id+'">'+esc(c.nome)+'</a></td><td>'+(c.p==='2'?'RNV':'Funil Comercial')+'</td><td>x</td><td>'+c.status+'</td><td>'+(OWNERS[c.owner]||'Fulana Exemplo')+'</td><td>'+(c.final??c.valor??'450.00')+'</td></tr>').join('')+'</tbody></table>'}).catch(()=>{});
  }
  if(/\/kanban\/(data|stage_cards)$/.test(u.pathname)){
   s.kan=(s.kan||0)+1;s.kanEm=Date.now();if(s.lento)await new Promise(z=>setTimeout(z,s.lento));
   const quiet=g('no_interaction_days'),old=g('created_days_ago'),l=[...s.cards.values()].filter(c=>c.status==='open'&&c.p===g('pipeline_id')&&(!g('owner_id')||String(c.owner)===g('owner_id'))&&(!quiet||!c.inter.some(i=>i.created_at>day(-quiet)))&&(!old||(c.dias||0)>=+old));
   const J=c=>({id:c.id,title:c.nome,owner_id:String(c.owner),status:'open',lead_display_name:'Contato',amount_display:'R$ 450,00',tags:c.tags.map(id=>({id})),next_due_at:pend(c)[0]?.due_at||null,updated_at:opp(c).updated_at,lock_version:c.lock}),cut=s.corte||2;
   const st=Object.entries(etapas(s,g('pipeline_id'))).map(([id,name])=>{const x=l.filter(c=>String(c.stage)===id);return {stage:{id,name},count:x.length,cards:x.slice(0,cut).map(J),has_more:x.length>cut,next_offset:cut};});
   if(u.pathname.endsWith('data'))return r.fulfill({json:{data:{board:{pipeline:{id:g('pipeline_id')},stages:st},filters:{applied:{owner_id:g('owner_id'),no_interaction_days:quiet,created_days_ago:old}}}}});
   const from=+g('offset'),x=l.filter(c=>String(c.stage)===g('stage_id'));return r.fulfill({json:{data:{stage_id:g('stage_id'),cards:x.slice(from,from+100).map(J),has_more:x.length>from+100,next_offset:from+100}}});
  }
  if(u.pathname.endsWith('/kanban/cards-status')){const ids=new URLSearchParams(q.postData()).getAll('opportunity_ids[]');return r.fulfill({json:{data:{changed:ids.map(k=>s.cards.get(k)).filter(c=>c?.owner===(s.eu||137)).map(c=>({id:c.id,card:s.bloco?s.bloco(inteiro(c,s)):inteiro(c,s)}))}}});}
  const m=u.pathname.match(/\/opportunity_center\/(\w+)\/(\d+)$/);if(!m||!s.cards.has(m[2]))return r.abort().catch(()=>{});
  const c=s.cards.get(m[2]),f=campos(q),ok=j=>r.fulfill({json:j}).catch(()=>{});
  if(m[1]==='bootstrap'){s.leves=(s.leves||0)+1;return ok({success:true,data:{bootstrap:boot(c,s)}});}
  if(m[1]==='load')return ok({success:true,card:c,data:{html:html(c,s),bootstrap:boot(c,s)}});
  if(m[1]==='timeline'){s.historicos=(s.historicos||0)+1;return ok({data:linha(c,50)});}
  if(s.atraso)await new Promise(z=>setTimeout(z,s.atraso)); // cada gravação leva um tempo, como no CRM real
  s.posts.push({r:m[1],id:m[2],tags:f.getAll('tag_ids[]'),...Object.fromEntries(f)});const act=s.on?.(m[1],m[2],s.posts.length);
  if(typeof act==='number')return r.fulfill({status:act,json:{success:false,...(act===422?{message:'Campo inválido'}:{})}}).catch(()=>{});
  if(act==='sumiu')return r.abort().catch(()=>{}); // não chegou: o CRM não gravou
  if(act==='recusa')return ok({success:false,message:'Campo inválido'}); // recusa clara, nada gravado
  if(act==='fingiu')return ok({success:true,card:{id:c.id}}); // respondeu que salvou e não salvou
  if(m[1]==='save_interaction'){const i=++seq;c.inter.push({kind:'interaction',id:i,activity_id:0,opportunity_id:c.id,created_at:now(),created_by:s.eu||137,type:f.get('channel')||'note',body:f.get('body')});if(f.get('schedule_enabled')==='1'&&act!=='sem_data')c.acts.push({kind:'activity',activity_id:++seq,interaction_id:i,opportunity_id:c.id,owner_id:s.eu||137,status:'pending',completed_at:null,due_at:f.get('next_date')+' '+f.get('next_time')+':00',created_at:now()});}
  if(m[1]==='complete_activity')Object.assign(c.acts.find(a=>String(a.activity_id)===f.get('activity_id')),{status:'completed',completed_at:now()});
  if(m[1]==='postpone_activity')c.acts.find(a=>String(a.activity_id)===f.get('activity_id')).due_at=f.get('next_date')+' '+f.get('next_time')+':00';
  if(m[1]==='mark_lost')Object.assign(c,{status:'lost',lost_at:now(),reason:REASONS[f.get('loss_reason_id')],outro:f.get('loss_reason_other'),acts:[]});
  if(m[1]==='update_opportunity')c.owner=+f.get('owner_id');if(m[1]==='sync_tags')c.tags=f.getAll('tag_ids[]').map(Number);if(m[1]==='move_stage')c.stage=+f.get('stage_id');
  c.lock++;c.mudou=now();if(act==='perdida')return r.abort().catch(()=>{});
  if(act==='salvou500')return r.fulfill({status:500,json:{success:false,message:'Erro interno'}}).catch(()=>{}); // gravou e depois falhou
  if(act==='salvouhtml')return r.fulfill({status:500,contentType:'text/html',body:'<h1>Internal Server Error</h1>'}).catch(()=>{});
  // Respostas conferidas no CRM real em 23/12/2026 (3 cards): registrar e concluir trazem os números, a data e o card inteiro. As outras não foram vistas:
  // aqui elas vêm só com o número do card, e o Gerenciador precisa conferir relendo. s.cheia = todas trazem o card inteiro. 'seca' = resposta sem nada.
  const ac=a=>a?{id:a.activity_id,opportunity_id:c.id,owner_id:a.owner_id,due_at:a.due_at}:null,novo=c.acts.at(-1);
  if(act==='seca')return ok({success:true});
  const marcou=f.get('schedule_enabled')==='1'&&act!=='sem_data';
  if(m[1]==='save_interaction')return ok({success:true,opportunity_id:c.id,interaction_id:c.inter.at(-1).id,activity_id:marcou?novo.activity_id:null,activity:marcou?ac(novo):null,next_activity:ac(pend(c)[0]),card:inteiro(c,s)});
  if(m[1]==='complete_activity')return ok({success:true,opportunity_id:c.id,activity_id:f.get('activity_id'),next_activity:ac(pend(c)[0]),card:inteiro(c,s)});
  return ok({success:true,card:s.cheia?inteiro(c,s):{id:c.id}});
}
// Uma aba do Kanban com o Gerenciador. p.erros e p.dialogos guardam o que não pode acontecer. ligar:false = só a página, para medir a partir do início.
async function aba(cx,s,{p:funil='1',eu=137,ligar=true}={}){
 const p=await cx.newPage();p.setDefaultTimeout(12000);p.erros=[];p.on('pageerror',e=>p.erros.push(e.stack.slice(0,400)));p.dialogos=0;p.on('dialog',d=>{p.dialogos++;d.accept();});
 await p.goto('https://teste.invalid/admin/crm_kanban360/kanban?pipeline_id='+funil);s.eu=eu;
 const prepara=()=>p.evaluate(eu=>{window.app={user_id:String(eu)};localStorage.setItem('sphubs-silent-alerts-v058','off');localStorage.setItem('sphubs-monitor-auto-v1','off');},eu);await prepara();p.ligar=()=>p.addScriptTag({content:script});if(ligar)await p.ligar();
 // Recarrega a página (F5 ou o botão que a pessoa clicar) e liga o Gerenciador de novo.
 p.recarregar=async(como=()=>p.reload())=>{await Promise.all([p.waitForEvent('load'),como()]);await prepara();await p.ligar();};
 p.j=p.locator('#sphubs-interface-v1');p.b=(n,o={})=>p.j.getByRole('button',{name:n,...o});p.t=x=>p.j.getByText(x).first().waitFor({timeout:60000});p.aba=n=>p.j.locator('nav').getByRole('button',{name:n}).click();
 p.linha=n=>p.j.locator('main .row,main .cad',{hasText:n});p.ficha=p.j.locator('.sheet');p.lido=()=>p.j.getByText(/^Lido às/).waitFor({timeout:30000});
 p.gravou=n=>gravou(p,s,n);
 if(ligar&&!s.lento)await p.lido();return p;
}
const open=async(browser,s,o)=>aba(await contexto(browser,s,o),s,o);
// Outra pessoa atende o card: registra um contato e marca outro compromisso. Muda o CRM sem passar por nenhuma aba.
function porFora(c,texto,due){const a=pend(c)[0];if(a)Object.assign(a,{status:'completed',completed_at:now()});c.inter.push({kind:'interaction',id:++seq,activity_id:0,opportunity_id:c.id,created_at:now(),body:texto});c.acts.push({kind:'activity',activity_id:++seq,interaction_id:0,opportunity_id:c.id,owner_id:c.owner,status:'pending',completed_at:null,due_at:due+' 15:00:00',created_at:now()});c.lock++;c.mudou=now();}
// O botão do próprio CRM: o mesmo pedido, feito pelo jQuery da página. rele = a tela do CRM busca o card de novo em seguida, como faz depois de salvar.
const nativo=(p,k,rota,dados,rele=true)=>p.evaluate(([k,rota,dados,rele])=>new Promise(z=>{const B='/admin/crm_kanban360/opportunity_center/';jQuery.ajax({url:B+rota+'/'+k,type:'POST',data:dados,success:()=>{if(rele)jQuery.ajax({url:B+'load/'+k,success:j=>{const st=window.crm360CenterState;if(String(st.oppId)===String(k))st.bootstrap=j.data.bootstrap;}});},complete:z});}),[k,rota,dados,rele]).then(()=>{});
// Relógio que anda por ordem do teste: p.evaluate(()=>window.__pula(ms)). Ligar com cx.addInitScript(relogio).
const relogio=()=>{const R=Date;let k=0;window.__pula=ms=>{k+=ms;};class D extends R{constructor(...a){if(a.length)super(...a);else super(R.now()+k);}static now(){return R.now()+k;}}window.Date=D;};
module.exports={day,util,dm,now,card,base,crm,pend,porFora,nativo,relogio,contexto,aba,open,mais:()=>++seq,TEMPO};
