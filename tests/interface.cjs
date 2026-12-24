// node tests/interface.cjs · Interface nova de ponta a ponta contra um CRM fictício (servidor no Node). Sem acesso ao CRM; nomes inventados.
// FILTRO=texto roda só os cenários com esse texto; PRINTS=pasta salva as telas; PARTE=1/3 roda um terço deles.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{campos,historico,gravou}=require('./comum.cjs');
const jq=fs.readFileSync(process.env.JQUERY_PATH||require.resolve('jquery/dist/jquery.min.js'),'utf8');
const script=fs.readFileSync(path.join(__dirname,'..','sphubs-gerenciador.user.js'),'utf8');
const day=n=>{const d=new Date(Date.now()-3*3600e3);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const util=d=>{while([0,6].includes(new Date(d+'T12:00:00Z').getUTCDay())||/-(01-01|04-21|05-01|09-07|10-12|11-02|11-15|11-20|12-25)$/.test(d)){const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+1);d=x.toISOString().slice(0,10);}return d;};
const dm=d=>d.slice(8,10)+'/'+d.slice(5,7),now=()=>new Date(Date.now()-3*3600e3).toISOString().slice(0,19).replace('T',' ');
const OWNERS={137:'Caio Nunes Amelotti',1:'Paulo Santos',24:'Thiago Lopes'},TAGS={11:'Caio',2:'PAULO',4:'Thiago',1:'Indicação'};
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
const crm=l=>({cards:new Map(l.map(c=>[String(c.id),c])),posts:[],on:null,perm:true});
const pend=c=>c.acts.filter(a=>a.status==='pending').sort((a,b)=>a.due_at.localeCompare(b.due_at));
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;'),opts=(m,sel)=>Object.entries(m).map(([k,v])=>'<option value="'+k+'"'+(sel.map(String).includes(k)?' selected':'')+'>'+v+'</option>').join('');
const html=c=>'<form id="crm360-occ-edit-form"><input type="text" name="title" value="'+esc(c.nome)+'"><select name="owner_id">'+(OWNERS[c.owner]?'':'<option value="'+c.owner+'" selected disabled>Fulana Exemplo</option>')+opts(OWNERS,[c.owner])+'</select></form><select id="crm360-occ-tag-select" multiple>'+opts(TAGS,c.tags)+'</select><select class="crm360-occ-stage-select">'+opts(STAGES[c.p],[c.stage])+'</select>';
const opp=c=>({id:c.id,title:c.nome,pipeline_id:+c.p,stage_id:c.stage,owner_id:c.owner,status:c.status,won_at:null,lost_at:c.lost_at,loss_reason_snapshot:c.reason,lock_version:c.lock,last_interaction_at:c.inter.at(-1)?.created_at||null,next_activity_id:pend(c)[0]?.activity_id||null,next_due_at:pend(c)[0]?.due_at||null,updated_at:c.mudou||day(-3)+' 10:00:00'});
// Card como o CRM devolve na resposta de uma gravação e na leitura em bloco.
const inteiro=c=>({...opp(c),stage_name:STAGES[c.p][c.stage],tags:c.tags.map(id=>({id,name:TAGS[id]}))});
const linha=(c,ate)=>historico(c.id,[...c.inter,...c.acts].reverse().map(x=>x.status==='pending'&&x.due_at<now()?{...x,status:'overdue'}:x),ate,pend(c).length);
const boot=(c,s)=>({current_staff_id:s.eu||137,staff:Object.entries(OWNERS).map(([id,name])=>({id,name})),permissions:{can_change_owner:true,can_move:true,mark_lost:s.perm},loss_reasons:Object.entries(REASONS).map(([id,name])=>({id,name})),timeline:linha(c,15),stages:Object.entries(STAGES[c.p]).map(([id,name])=>({id:+id,name})),opportunity:opp(c),tags:c.tags.map(id=>({id,name:TAGS[id]})),next_activity:c.owner===(s.eu||137)&&pend(c)[0]?{id:pend(c)[0].activity_id,due_at:pend(c)[0].due_at,owner_id:c.owner}:null});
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
function tela(cs){
 const $=jQuery,st=window.crm360CenterState={open:false,oppId:'',bootstrap:null,scheduleEditMode:false,interactionBaseline:'{"body":"","attachment":"0","scheduleEnabled":"0"}'},BL=st.interactionBaseline;window.CRM360_JS_BUILD='occ-kanban-no-dom-autopen-fix-20260828';window.csrfData={token_name:'csrf_token_name',hash:'ficticio'};window.copias=[];window.recargas=0;
 Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>copias.push(t)}});$.fn.modal=function(){return this;};
 window.crm360KanbanUpdateCard=(c,o)=>{if(o.moveStage)$('.crm360-card[data-opportunity-id="'+o.opportunityId+'"]').remove();};
 $('head').append('<style>body{margin:0;font:14px Arial;background:#dfe5ea}#crm360-kanban-board{display:flex;flex-wrap:wrap;gap:10px;padding:14px}.crm360-card{width:200px;background:#fff;border-radius:8px;padding:10px}#crm360-opp-center-overlay{position:fixed;inset:20px;background:#fff;box-shadow:0 0 30px #0006}header{padding:14px;display:flex;gap:8px}</style>');
 const b=$('<div id="crm360-kanban-board">').appendTo('body'),o=$('<div id="crm360-opp-center-overlay" style="display:none"><div class="crm360-occ-drawer" role="dialog" aria-modal="true"><div id="crm360-opp-center-content"></div></div></div>').appendTo('body');
 window.Crm360Occ={oppId:()=>st.oppId,hasUnsavedChanges:()=>false,isEditFormDirty:()=>false,isInlineValueDirty:()=>false,captureInteractionFormSnapshot:()=>BL,reloadCenterShell:()=>{window.recargas++;b.find('a[data-crm360-open-opportunity="'+st.oppId+'"]').trigger('click');}};
 for(const c of cs)b.append('<div class="crm360-card crm360-kanban-card" data-opportunity-id="'+c.id+'"><a href="#" class="crm360-card-title crm360-kanban-card-title" data-crm360-open-opportunity="'+c.id+'">'+c.nome+'</a><span class="crm360-card-task-signal"></span></div>');
 b.on('click','a',function(e){e.preventDefault();const id=$(this).attr('data-crm360-open-opportunity');$.ajax({url:'/admin/crm_kanban360/opportunity_center/load/'+id}).done(j=>{st.oppId=id;st.open=true;st.bootstrap=j.data.bootstrap;
  o.show().find('#crm360-opp-center-content').html('<div class="crm360-opportunity-center"><header class="crm360-center-header"><strong>'+j.card.nome+'</strong><button class="crm360-center-status-btn is-active" data-status="open">Em andamento</button><button class="crm360-occ-mark-lost" data-id="'+id+'">Perdido</button><button class="crm360-occ-mark-won" data-id="'+id+'">Ganho</button><button class="crm360-occ-close" data-crm360-close-opportunity-center>X</button></header><div id="crm360-stage-pipeline"><div class="crm360-stage-node is-current" data-stage-name="Etapa">Etapa</div></div><form id="crm360-occ-interaction-form"><textarea id="crm360-occ-body"></textarea></form><p>Card normal do CRM</p></div>');});});
 $(document).on('click','.crm360-occ-close',()=>{o.hide().find('#crm360-opp-center-content').empty();st.open=false;st.oppId='';});
}
async function open(browser,s,{p:funil='1',w=1366,h=860,eu=137}={}){
 const cx=await browser.newContext({timezoneId:'America/Sao_Paulo',viewport:{width:w,height:h},deviceScaleFactor:process.env.PRINTS?2:1}),p=await cx.newPage();p.setDefaultTimeout(12000);p.erros=[];p.on('pageerror',e=>p.erros.push(e.stack.slice(0,400)));p.dialogos=0;p.on('dialog',d=>{p.dialogos++;d.accept();});
 await cx.route('**/*',async r=>{
  const q=r.request(),u=new URL(q.url()),g=k=>u.searchParams.get(k);
  if(u.pathname==='/jq.js')return r.fulfill({contentType:'text/javascript',body:jq});
  if(u.pathname.endsWith('/kanban')){const f=!!g('opportunity_id');return r.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"><script src="/jq.js"></script></head><body><script>('+(f?quadro:tela)+')('+(f?'':JSON.stringify([...s.cards.values()].filter(c=>c.p===g('pipeline_id')&&c.status==='open'&&!c.oculto).map(c=>({id:c.id,nome:c.nome}))))+')</script></body></html>'});}
  if(/\/kanban\/(data|stage_cards)$/.test(u.pathname)){
   s.kan=(s.kan||0)+1;s.kanEm=Date.now();if(s.lento)await new Promise(z=>setTimeout(z,s.lento));
   const quiet=g('no_interaction_days'),old=g('created_days_ago'),l=[...s.cards.values()].filter(c=>c.status==='open'&&c.p===g('pipeline_id')&&(!g('owner_id')||String(c.owner)===g('owner_id'))&&(!quiet||!c.inter.some(i=>i.created_at>day(-quiet)))&&(!old||(c.dias||0)>=+old));
   const J=c=>({id:c.id,title:c.nome,owner_id:String(c.owner),status:'open',lead_display_name:'Contato',amount_display:'R$ 450,00',tags:c.tags.map(id=>({id})),next_due_at:pend(c)[0]?.due_at||null,updated_at:opp(c).updated_at,lock_version:c.lock}),cut=2;
   const st=Object.entries(STAGES[g('pipeline_id')]).map(([id,name])=>{const x=l.filter(c=>String(c.stage)===id);return {stage:{id,name},count:x.length,cards:x.slice(0,cut).map(J),has_more:x.length>cut,next_offset:cut};});
   if(u.pathname.endsWith('data'))return r.fulfill({json:{data:{board:{pipeline:{id:g('pipeline_id')},stages:st},filters:{applied:{owner_id:g('owner_id'),no_interaction_days:quiet,created_days_ago:old}}}}});
   const from=+g('offset'),x=l.filter(c=>String(c.stage)===g('stage_id'));return r.fulfill({json:{data:{stage_id:g('stage_id'),cards:x.slice(from,from+100).map(J),has_more:x.length>from+100,next_offset:from+100}}});
  }
  if(u.pathname.endsWith('/kanban/cards-status')){const ids=new URLSearchParams(q.postData()).getAll('opportunity_ids[]');return r.fulfill({json:{data:{changed:ids.map(k=>s.cards.get(k)).filter(c=>c?.owner===(s.eu||137)).map(c=>({id:c.id,card:inteiro(c)}))}}});}
  const m=u.pathname.match(/\/opportunity_center\/(\w+)\/(\d+)$/);if(!m||!s.cards.has(m[2]))return r.abort().catch(()=>{});
  const c=s.cards.get(m[2]),f=campos(q),ok=j=>r.fulfill({json:j}).catch(()=>{});
  if(m[1]==='bootstrap'){s.leves=(s.leves||0)+1;return ok({success:true,data:{bootstrap:boot(c,s)}});}
  if(m[1]==='load')return ok({success:true,card:c,data:{html:html(c),bootstrap:boot(c,s)}});
  if(m[1]==='timeline'){s.historicos=(s.historicos||0)+1;return ok({data:linha(c,50)});}
  s.posts.push({r:m[1],id:m[2],tags:f.getAll('tag_ids[]'),...Object.fromEntries(f)});const act=s.on?.(m[1],m[2],s.posts.length);
  if(typeof act==='number')return r.fulfill({status:act,json:{success:false}}).catch(()=>{});
  if(m[1]==='save_interaction'){const i=++seq;c.inter.push({kind:'interaction',id:i,activity_id:0,opportunity_id:c.id,created_at:now(),body:f.get('body')});if(f.get('schedule_enabled')==='1')c.acts.push({kind:'activity',activity_id:++seq,interaction_id:i,opportunity_id:c.id,owner_id:s.eu||137,status:'pending',completed_at:null,due_at:f.get('next_date')+' '+f.get('next_time')+':00',created_at:now()});}
  if(m[1]==='complete_activity')Object.assign(c.acts.find(a=>String(a.activity_id)===f.get('activity_id')),{status:'completed',completed_at:now()});
  if(m[1]==='postpone_activity')c.acts.find(a=>String(a.activity_id)===f.get('activity_id')).due_at=f.get('next_date')+' '+f.get('next_time')+':00';
  if(m[1]==='mark_lost')Object.assign(c,{status:'lost',lost_at:now(),reason:REASONS[f.get('loss_reason_id')],acts:[]});
  if(m[1]==='update_opportunity')c.owner=+f.get('owner_id');if(m[1]==='sync_tags')c.tags=f.getAll('tag_ids[]').map(Number);if(m[1]==='move_stage')c.stage=+f.get('stage_id');
  c.lock++;c.mudou=now();if(act==='perdida')return r.abort().catch(()=>{});
  // Respostas conferidas no CRM real em 23/12/2026 (3 cards): registrar e concluir trazem os números, a data e o card inteiro. As outras não foram vistas:
  // aqui elas vêm só com o número do card, e o Gerenciador precisa conferir relendo. s.cheia = todas trazem o card inteiro. 'seca' = resposta sem nada.
  const ac=a=>a?{id:a.activity_id,opportunity_id:c.id,owner_id:a.owner_id,due_at:a.due_at}:null,novo=c.acts.at(-1);
  if(act==='seca')return ok({success:true});
  if(m[1]==='save_interaction')return ok({success:true,opportunity_id:c.id,interaction_id:c.inter.at(-1).id,activity_id:f.get('schedule_enabled')==='1'?novo.activity_id:null,activity:f.get('schedule_enabled')==='1'?ac(novo):null,next_activity:ac(pend(c)[0]),card:inteiro(c)});
  if(m[1]==='complete_activity')return ok({success:true,opportunity_id:c.id,activity_id:f.get('activity_id'),next_activity:ac(pend(c)[0]),card:inteiro(c)});
  return ok({success:true,card:s.cheia?inteiro(c):{id:c.id}});
 });
 await p.goto('https://teste.invalid/admin/crm_kanban360/kanban?pipeline_id='+funil);await p.evaluate(eu=>{window.app={user_id:String(eu)};localStorage.setItem('sphubs-silent-alerts-v058','off');localStorage.setItem('sphubs-monitor-auto-v1','off');},eu);s.eu=eu;await p.addScriptTag({content:script});
 p.j=p.locator('#sphubs-interface-v1');p.b=(n,o={})=>p.j.getByRole('button',{name:n,...o});p.t=x=>p.j.getByText(x).first().waitFor({timeout:60000});p.aba=n=>p.j.locator('nav').getByRole('button',{name:n}).click();
 p.linha=n=>p.j.locator('main .row,main .cad',{hasText:n});p.ficha=p.j.locator('.sheet');p.lido=()=>p.j.getByText(/^Lido às/).waitFor({timeout:30000});
 p.gravou=n=>gravou(p,s,n);
 if(!s.lento)await p.lido();return p;
}
const cad=(p,k,f='1')=>p.evaluate(([k,f])=>JSON.parse(localStorage.getItem('sphubs-cadencia-v085')||'{}')[f]?.[k],[k,f]);
const dentro=async p=>{const a=await p.j.locator('.tool').boundingBox(),v=p.viewportSize();assert.ok(a.x>=0&&a.y>=0&&a.x+a.width<=v.width&&a.y+a.height<=v.height,'fora da tela: '+JSON.stringify(a));return a;};
(async()=>{
 const browser=await chromium.launch(),[parte,partes]=(process.env.PARTE||'1/1').split('/').map(Number);let n=0,i=0,ruim=0;
 async function test(name,o,fn){if(process.env.FILTRO&&!new RegExp(process.env.FILTRO,'i').test(name)||i++%partes!==parte-1)return;const s=o.s||crm(base()),t=Date.now();let p;
  try{p=await open(browser,s,o);await fn(p,s);assert.deepEqual(p.erros,[]);assert.equal(p.dialogos,0,'nenhuma confirmação do navegador');console.log(++n,name,'('+Math.round((Date.now()-t)/1000)+' s)');}
  catch(e){ruim++;console.error('FALHOU',name,p?.erros,'\n',e.message.slice(0,900),'\n',await p?.evaluate(()=>document.querySelector('#sphubs-interface-v1')?.shadowRoot.querySelector('.tool')?.innerText.slice(0,1500)).catch(()=>''),'\n',JSON.stringify(s.posts).slice(0,1500));if(process.env.PRINTS)await p?.screenshot({path:process.env.PRINTS+'/falha-'+name.slice(0,20).replace(/\W/g,'_')+'.png'}).catch(()=>{});}
  finally{await p?.context().close();}}
 const print=async(p,x)=>{if(process.env.PRINTS)await p.screenshot({path:process.env.PRINTS+'/'+x+'.png'});};

 await test('Abre sozinha, no canto de baixo à direita, com o próximo cliente e o que resolver',{},async(p,s)=>{
  const a=await dentro(p);assert.ok(a.x+a.width>1340&&a.y+a.height>830);await p.t('Clínica Vale Verde');assert.equal(await p.locator('#sphubs-carteira-v02').isVisible(),false);
  for(const t of ['compromisso atrasado','cliente sem compromisso','cliente sem a sua tag','cards de quem saiu'])await p.t(t);await print(p,'1-hoje');assert.equal(s.posts.length,0);
 });
 await test('Não respondeu em um cliente grava na hora, sem Desfazer',{},async(p,s)=>{
  const t0=Date.now();await p.b('Não respondeu').first().click();await p.waitForTimeout(150);assert.equal(await p.b('Desfazer').isVisible(),false);await p.gravou(1);assert.ok(Date.now()-t0<5500,'esperou '+(Date.now()-t0));await p.gravou(2);
  assert.deepEqual(s.posts.map(x=>[x.r,x.id]),[['save_interaction','201'],['complete_activity','201']]);assert.equal((await cad(p,'201')).n,2);await p.t('Padaria Dois Irmãos');
 });
 await test('Marcar no Kanban e na lista dá no mesmo; reagendar só os seus, com quem fica de fora',{},async(p,s)=>{
  await p.getByLabel('Marcar oportunidade 203 no SPHubs').check();await p.t('1 cliente marcado');await p.aba('Clientes');await p.b('Caio',{exact:true}).click();await p.ficha.getByRole('button',{name:/^Todos/}).click();await p.ficha.getByRole('button',{name:/^Ver/}).click();
  await p.b('Marcar Mercado Boa Praça').click();await p.b('Marcar Hotel Beira Rio').click();assert.equal(await p.getByLabel('Marcar oportunidade 205 no SPHubs').isChecked(),true);await p.t('3 clientes marcados');await p.t('2 de 3 podem');await print(p,'2-marcados');
  await p.b(/^Reagendar/).click();await p.ficha.getByText(/Mercado Boa Praça é de Thiago/).waitFor();await p.ficha.getByLabel('Outra data').fill(day(9));await print(p,'3-reagendar');await p.ficha.getByRole('button',{name:/^Reagendar 2 para/}).click();await p.t(/2 clientes: próximo contato em/);
  await p.b('Desfazer').click();await p.t('Desfeito');await p.waitForTimeout(6500);assert.equal(s.posts.length,0);await p.b(/^Reagendar/).click();await p.ficha.getByLabel('Outra data').fill(day(9));await p.ficha.getByRole('button',{name:/^Reagendar 2 para/}).click();await p.t(/2 clientes: próximo contato em/);
  assert.equal(await p.getByLabel('Marcar oportunidade 203 no SPHubs').isChecked(),false);await p.gravou(2);assert.deepEqual(s.posts.map(x=>[x.r,x.id]).sort(),[['postpone_activity','203'],['save_interaction','204']]);assert.equal(pend(s.cards.get('203'))[0].due_at.slice(0,10),util(day(9)));assert.equal(pend(s.cards.get('204'))[0].due_at.slice(0,10),util(day(9)));
  assert.equal(await cad(p,'203'),undefined);
 });
 await test('Reagendar muitos para o mesmo dia não espalha por outros dias',{s:crm(Array.from({length:45},(_,i)=>card(300+i,'Empresa '+(300+i),'1',0,day(-3))))},async(p,s)=>{
  await p.b(/45 compromissos atrasados/).click();await p.ficha.getByRole('button',{name:/\d\d\/\d\d$/}).first().click();await p.ficha.getByRole('button',{name:/^Reagendar 45/}).click();await p.gravou(45);assert.deepEqual([...new Set(s.posts.map(x=>x.next_date))],[util(day(1))]);
 });
 await test('Tag de todos sem tag, assumir card de outro e mudar etapa',{},async(p,s)=>{
  await p.b(/sem a sua tag/).click();await p.ficha.getByRole('button',{name:'Mudar 1 cliente'}).click();await p.gravou(1);assert.deepEqual(s.posts[0].tags,['11']);
  await p.getByLabel('Marcar oportunidade 205 no SPHubs').check();await p.b(/^Tag e responsável/).click();await p.ficha.getByRole('button',{name:'Igual ao responsável'}).click();await p.ficha.locator('.grp',{hasText:'Responsável'}).last().getByRole('button',{name:'Caio',exact:true}).click();await print(p,'4-tag');await p.ficha.getByRole('button',{name:'Mudar 1 cliente'}).click();await p.gravou(3);
  assert.deepEqual(s.posts.slice(1).map(x=>x.r),['update_opportunity','sync_tags']);assert.equal(s.cards.get('205').owner,137);assert.deepEqual(s.cards.get('205').tags,[11]);
  await p.getByLabel('Marcar oportunidade 201 no SPHubs').check();await p.b(/^Mudar etapa/).click();await p.ficha.getByRole('button',{name:'Quente'}).click();await p.ficha.getByRole('button',{name:'Mover 1 cliente para Quente'}).click();await p.gravou(4);assert.equal(s.cards.get('201').stage,2);
 });
 await test('Perdido: seus e de outros, com motivo; some da lista e não repete se a resposta se perde',{},async(p,s)=>{
  s.on=(r,k,i)=>i===1?'perdida':null;await p.b(/cards de quem saiu/).click();await p.ficha.getByText('Farmácia São Bento').waitFor();await p.ficha.getByRole('button',{name:'Sem retorno'}).click();await print(p,'5-perdido');await p.ficha.getByRole('button',{name:'Marcar 2 clientes como perdidos'}).click();await p.gravou(2);
  assert.equal(s.posts.length,2);for(const k of ['205','206'])assert.equal(s.cards.get(k).status,'lost');assert.equal(s.posts[0].cancel_pending_activities,'1');assert.equal(s.posts.find(x=>x.id==='205').closed_owner_id,'24');assert.equal(await p.b(/quem saiu/).count(),0);assert.equal(await p.locator('.crm360-card[data-opportunity-id="205"]').count(),0);
 });
 await test('Perdido de outra pessoa recusado: para e fica em Para conferir',{},async(p,s)=>{
  s.on=()=>403;await p.b(/cards de quem saiu/).click();await p.ficha.getByRole('button',{name:'Preço'}).click();await p.ficha.getByRole('button',{name:/^Marcar 2/}).click();await p.t(/2 gravações precisam de conferência/);assert.equal(s.posts.length,1);await p.b('Ver',{exact:true}).click();await p.ficha.getByText(/não deixa a sua conta perder/).first().waitFor();
  await p.ficha.getByRole('button',{name:'Descartar'}).first().click();await p.ficha.getByRole('button',{name:'Descartar'}).first().click();await p.ficha.getByText('Nada para conferir').waitFor();
 });
 await test('Renovações para começar e cadência de um cliente, com a última tentativa',{p:'2'},async(p,s)=>{
  s.cards.get('212').inter.push({kind:'interaction',id:++seq,activity_id:0,opportunity_id:212,created_at:day(-20)+' 10:00:00',body:'Abertura enviada'});
  await p.t('Renovações para começar (2)');await print(p,'6-renovacoes');await p.b('Começar todas').click();await p.ficha.getByRole('button',{name:'Pôr 2 clientes na cadência'}).click();await p.gravou(2);assert.match(s.posts.find(x=>x.id==='212').body,/^Retomada 1\/6 · Renovação sem resposta · incluído na cadência/);assert.match(s.posts.find(x=>x.id==='211').body,/^Cadência · Renovação/);assert.equal((await cad(p,'212','2')).n,1);
  await p.b('Renovações',{exact:true}).click();await p.lido();await p.t('Clínica Vale Verde');await p.aba('Cadência');await p.b(/^Fora da cadência/).click();await p.linha('Hotel Beira Rio').getByRole('button',{name:'Pôr na cadência'}).click();await p.ficha.getByText('Nenhum contato no histórico').waitFor();
  await p.ficha.getByRole('button',{name:'2ª',exact:true}).click();await p.ficha.getByLabel('Feita em').fill(day(-1));await p.ficha.getByText(/3ª tentativa em/).waitFor();await p.ficha.getByRole('button',{name:'Pôr 1 cliente na cadência'}).click();await p.gravou(3);assert.equal((await cad(p,'204')).n,2);
 });
 await test('Card aberto: botões dentro dele gravam, a janela recolhe e volta',{},async(p,s)=>{
  await p.locator('a[data-crm360-open-opportunity="207"]').click();const k=p.locator('[data-sphubs-card]');await k.getByText('Fora da cadência').waitFor();await p.waitForTimeout(600);assert.equal(await p.b('Abrir',{exact:true}).count(),1);await dentro(p);await print(p,'7-card');
  await k.getByRole('button',{name:'Cobrei assinatura'}).click();await p.ficha.getByText('Confira o próximo contato').waitFor();await p.waitForTimeout(700);assert.equal(s.posts.length,0);assert.equal(await p.ficha.getByLabel('Hora').inputValue(),'09:00');await print(p,'13-retorno');await p.ficha.getByRole('button',{name:/^Gravar para .* às 09:00/}).click();await p.t(/cobrei assinatura registrado/);await p.gravou(2);assert.equal(s.posts[0].channel,'whatsapp');assert.match(s.posts[0].body,/assinatura do contrato/);
  await k.getByRole('button',{name:'Mensagem pronta'}).click();await p.ficha.getByRole('button',{name:'Copiar mensagem'}).click();assert.match((await p.evaluate(()=>copias))[0],/assinatura/);
  await k.getByRole('button',{name:'Preparar venda'}).click();await p.locator('dialog.sphubs-sale').waitFor();await p.keyboard.press('Escape');
  await p.locator('.crm360-occ-close').click();await p.b('Recolher').waitFor();await p.locator('a[data-crm360-open-opportunity="205"]').click();await k.getByText('Este card é de Thiago').waitFor();await k.getByRole('button',{name:'Assumir'}).click();await p.gravou(4);assert.equal(s.cards.get('205').owner,137);
  await k.getByRole('button',{name:'Reagendar'}).waitFor();for(let i=0;i<6;i++){assert.equal(await k.getByText('Este card é de').count(),0,'aviso antigo voltou');await p.waitForTimeout(250);}assert.ok(await p.evaluate(()=>recargas)>=1,'o card aberto é relido');assert.equal(await p.locator('.sr-won:visible,.sr-sale:visible').count(),0);await print(p,'7b-card');
 });
 await test('Login do Paulo: nome, cards e tag são os dele',{eu:1,s:crm([card(221,'Ótica Central','1',0,day(-1),{owner:1,tags:[]}),card(223,'Pet Shop Lua','1',1,day(0),{owner:1,tags:[2]}),card(222,'Clínica Vale Verde','1',1,day(-2))])},async(p,s)=>{
  await p.b(/sem a sua tag/).click();await p.ficha.getByRole('button',{name:'Mudar 1 cliente'}).click();await p.gravou(1);assert.deepEqual(s.posts[0].tags,['2']);
  await p.t('Pet Shop Lua');await p.b('Mensagem pronta').first().click();await p.ficha.getByRole('button',{name:'Copiar mensagem'}).click();assert.match((await p.evaluate(()=>copias))[0],/Aqui é o Paulo/);await p.b('Não respondeu').first().click();await p.gravou(3);assert.deepEqual(s.posts.slice(1).map(x=>[x.r,x.id]),[['save_interaction','223'],['complete_activity','223']]);assert.equal(await p.evaluate(()=>localStorage.getItem('sphubs-cadencia-v085')),null,'nada vai para os dados do Caio');
  await p.aba('Clientes');await p.b('Paulo',{exact:true}).waitFor();await p.linha('Ótica Central').waitFor();assert.equal(await p.linha('Clínica Vale Verde').count(),0);assert.equal(await p.evaluate(()=>localStorage.getItem('sphubs-interface-v1')),null);
 });
 await test('Cards não carregados no Kanban: marca, reagenda, põe tag, perde e abre',{s:crm(base().map(c=>({...c,oculto:![201].includes(c.id)})))},async(p,s)=>{
  assert.equal(await p.locator('.crm360-card').count(),1);await p.aba('Clientes');await p.b('Marcar todos').click();await p.t('5 clientes marcados');await p.waitForTimeout(1500);await p.t('5 clientes marcados');
  await p.b(/^Reagendar/).click();await p.ficha.getByLabel('Outra data').fill(day(9));await p.ficha.getByRole('button',{name:/^Reagendar 5/}).click();await p.gravou(5);assert.deepEqual(['201','202','203','204','207'].map(k=>pend(s.cards.get(k))[0].due_at.slice(0,10)),Array(5).fill(util(day(9))));
  await p.b('Marcar Oficina Rota Sul').click();await p.b(/^Tag e responsável/).click();await p.ficha.getByRole('button',{name:'Igual ao responsável'}).click();await p.ficha.getByRole('button',{name:'Mudar 1 cliente'}).click();await p.gravou(6);assert.deepEqual(s.cards.get('203').tags,[11]);
  await p.b('Marcar Hotel Beira Rio').click();await p.b(/^Perdido/).click();await p.ficha.getByRole('button',{name:'Preço'}).click();await p.ficha.getByRole('button',{name:/^Marcar 1/}).click();await p.gravou(7);assert.equal(s.cards.get('204').status,'lost');
  for(const n of ['Padaria Dois Irmãos','Escola Pingo'])await p.b('Marcar '+n).click();const [n]=await Promise.all([p.context().waitForEvent('page'),p.b(/^Atender um por um/).click()]);assert.match(n.url(),/opportunity_id=20[27]/);
 });
 await test('Card aberto pelo link, fora do Kanban da aba: botões, venda, assumir e cadência',{s:crm([card(205,'Mercado Boa Praça','1',0,'',{owner:24,tags:[4]})])},async(p,s)=>{
  await p.locator('a[data-crm360-open-opportunity="205"]').click();await p.evaluate(()=>{const c=document.querySelector('.crm360-card');c.style.display='none';});await p.waitForTimeout(1200);const k=p.locator('[data-sphubs-card]');
  await k.getByRole('button',{name:'Preparar venda'}).click();await p.locator('dialog.sphubs-sale').waitFor();await p.keyboard.press('Escape');await k.getByRole('button',{name:'Conferir ganho'}).click();await p.ficha.getByText('Conferir ganho').first().waitFor();await p.ficha.getByRole('button',{name:'Voltar'}).first().click();
  await k.getByRole('button',{name:'Assumir'}).click();await p.gravou(2);assert.equal(s.cards.get('205').owner,137);await k.getByRole('button',{name:'Pôr na cadência'}).click();await p.ficha.getByText('Nenhum contato no histórico').waitFor();await p.ficha.getByRole('button',{name:'Pôr 1 cliente na cadência'}).click();await p.gravou(3);assert.match((await cad(p,'205')).c,/novo|proposta/);await k.locator('.dots').waitFor();await print(p,'12-card-pelo-link');
 });
 await test('Aba nova com o CRM lento: as ações do card aparecem antes da leitura geral',{s:Object.assign(crm(base()),{lento:2500})},async(p,s)=>{
  const k=p.locator('[data-sphubs-card]'),abre=async n=>{await p.evaluate(n=>document.querySelector('a[data-crm360-open-opportunity="'+n+'"]').click(),n);await p.locator('[data-sphubs-card="'+n+'"]').waitFor();},antes=[],cedo=()=>antes.push(s.kan||0);
  await abre(205);for(const n of ['Mensagem pronta','Tag e responsável','Perdido'])await k.getByRole('button',{name:n}).waitFor({timeout:1500});await k.getByText('Este card é de Thiago').waitFor();await k.getByText('Atrasado 9 dias').waitFor();cedo();
  await k.getByRole('button',{name:'Tag e responsável'}).click();await p.ficha.getByRole('button',{name:'Igual ao responsável'}).waitFor();await p.ficha.getByRole('button',{name:'Voltar'}).first().click();cedo();
  await abre(201);await k.getByRole('button',{name:'Não respondeu'}).waitFor({timeout:6000});cedo();await abre(205);
  await k.getByRole('button',{name:'Assumir'}).click();await p.gravou(2);assert.equal(s.cards.get('205').owner,137);await k.getByRole('button',{name:'Pôr na cadência'}).waitFor();
  while(Date.now()-s.kanEm<5000)await p.waitForTimeout(200);assert.ok(antes.every(n=>n<s.kan),'a leitura geral já tinha acabado: '+antes+' de '+s.kan);await k.getByRole('button',{name:'Pôr na cadência'}).waitFor();assert.equal(s.posts.length,2);
 });
 await test('Aba nova: perder o card de outra pessoa antes da leitura geral',{s:Object.assign(crm(base()),{lento:2500})},async(p,s)=>{
  await p.evaluate(()=>document.querySelector('a[data-crm360-open-opportunity="205"]').click());const k=p.locator('[data-sphubs-card]');await k.getByRole('button',{name:'Perdido'}).click();await p.ficha.getByRole('button',{name:'Preço'}).click();await p.ficha.getByRole('button',{name:/^Marcar 1/}).click();
  await p.gravou(1);assert.equal(s.cards.get('205').status,'lost');assert.equal(s.posts.length,1);
 });
 await test('Fora da cadência: data e hora antes de gravar, padrão em Ajustes, Voltar não grava',{},async(p,s)=>{
  await p.b('Ajustes').click();await p.b(/^Data e hora do retorno/).click();for(let i=0;i<2;i++)await p.ficha.getByRole('button',{name:'Menos um dia'}).click();await p.ficha.getByLabel('Hora').fill('14:30');await p.ficha.getByRole('button',{name:'Salvar'}).click();await p.t(/daqui a 3 dias, às 14:30/);
  s.on=r=>r==='save_interaction'?'seca':null;await p.aba('Clientes');await p.b(/^Oficina Rota Sul/).click();await p.ficha.getByRole('button',{name:'Em negociação'}).click();await p.ficha.getByRole('button',{name:/às 14:30$/}).waitFor();assert.equal(await p.ficha.getByLabel('Data').inputValue(),util(day(3)));await p.ficha.getByRole('button',{name:'Voltar'}).click();await p.waitForTimeout(7000);assert.equal(s.posts.length,0);
  await p.b(/^Oficina Rota Sul/).click();await p.ficha.getByRole('button',{name:'Em negociação'}).click();await p.ficha.getByLabel('Hora').fill('');assert.equal(await p.ficha.getByRole('button',{name:/^Escolha data e hora/}).isDisabled(),true);await p.ficha.getByLabel('Data').fill(day(12));await p.ficha.getByLabel('Hora').fill('16:10');await p.ficha.getByRole('button',{name:/às 16:10$/}).click();
  await p.gravou(2);
  assert.deepEqual(s.posts.map(x=>x.r),['save_interaction','complete_activity']);assert.equal(s.posts[0].next_date+' '+s.posts[0].next_time,day(12)+' 16:10');assert.equal(pend(s.cards.get('203'))[0].due_at,day(12)+' 16:10:00');
  await p.b(/^Hotel Beira Rio/).click();await p.ficha.getByRole('button',{name:'Pediu para falar depois'}).click();await p.ficha.getByLabel('Hora').fill('11:45');await p.ficha.getByRole('button',{name:/^Reagendar para .* às 11:45/}).click();await p.gravou(3);assert.equal(s.posts[2].next_time,'11:45');
  await p.b(/^Escola Pingo/).click();await p.ficha.getByRole('button',{name:'Proposta enviada'}).click();await p.ficha.getByLabel('Data').fill(util(day(6)));await p.ficha.getByLabel('Hora').fill('10:20');await p.ficha.getByRole('button',{name:/às 10:20$/}).click();await p.gravou(5);const cp=await cad(p,'207');assert.deepEqual([cp.c,cp.next],['proposta',util(day(6))]);assert.equal(s.posts[3].channel,'proposal');
 });
 await test('Atender um por um passa pelos marcados',{},async(p,s)=>{
  for(const k of ['201','203'])await p.getByLabel('Marcar oportunidade '+k+' no SPHubs').check();await p.b(/^Atender um por um/).click();await p.t('Atendendo 1 de 2: Clínica Vale Verde');await p.locator('[data-sphubs-card="201"]').waitFor();await p.b('Próximo card').click();await p.locator('[data-sphubs-card="203"]').waitFor();await p.t('Atendendo 2 de 2');await p.b('Terminar').click();await p.t('Você passou por todos');
 });
 await test('Mover, arrastar, abrir e recolher nunca saem da tela',{h:700},async(p,s)=>{
  await p.b('Mover').click();let a=await dentro(p);assert.ok(a.x<20);await p.b('Mover').click();assert.ok((await dentro(p)).x>900);
  const puxa=async(x,y)=>{const m=await p.b('Mover').boundingBox();await p.mouse.move(m.x+20,m.y+20);await p.mouse.down();await p.mouse.move(x,y,{steps:6});await p.mouse.up();return dentro(p);};
  a=await puxa(700,300);assert.ok(a.x>200&&a.x<800);await p.b('Recolher').click();for(const [x,y] of [[1360,690],[5,5],[700,350],[5,690],[1360,5]]){const b=await puxa(x,y);await p.b('Abrir',{exact:true}).click();await dentro(p);await p.b('Recolher').click();const c=await dentro(p);assert.ok(Math.abs(b.x-c.x)<2&&Math.abs(b.y-c.y)<2,'a barrinha volta ao lugar '+JSON.stringify([b,c]));}
  await p.b('Mover').click();a=await dentro(p);assert.ok(a.x>900&&a.y>600);await p.setViewportSize({width:900,height:500});await p.b('Abrir',{exact:true}).click();await dentro(p);
 });
 await test('Clientes: busca, filtros e tempo no funil',{s:crm(base().map((c,i)=>({...c,dias:i*10})))},async(p,s)=>{
  await p.aba('Clientes');const q=p.j.getByLabel('Buscar cliente');await q.fill('padaria');await p.t('1 cliente');assert.equal(await q.evaluate(e=>e.getRootNode().activeElement===e),true);await q.fill('');
  await p.b('Compromisso').click();await p.ficha.getByRole('button',{name:'Sem compromisso'}).click();await p.ficha.getByRole('button',{name:'Ver 1 cliente'}).click();await p.linha('Hotel Beira Rio').waitFor();await p.b('Sem compromisso').first().click();await p.ficha.getByRole('button',{name:'Todos'}).click();await p.ficha.getByRole('button',{name:/^Ver/}).click();
  await p.b('Tempo').click();await p.ficha.getByRole('button',{name:'No funil'}).click();await p.ficha.getByLabel('De quantos dias').fill('10');await p.ficha.getByLabel(/^Até/).fill('20');await p.ficha.getByRole('button',{name:'Ver clientes'}).click();await p.t('No funil de 10 a 20 dias');await p.t('2 clientes');await print(p,'8-clientes');assert.equal(s.posts.length,0);
 });
 await test('Resultados, Ajustes e volta ao painel antigo',{},async(p,s)=>{
  await p.aba('Cadência');await print(p,'9-cadencia');await p.aba('Resultados');await p.t('Do contato até a venda');await p.t('Por que você perdeu');await print(p,'10-resultados');await p.b('Ajustes').click();await print(p,'11-ajustes');
  await p.b(/^Dias da cadência/).click();await p.ficha.getByRole('button',{name:'Mais um dia, 6ª tentativa'}).click();await p.ficha.getByRole('button',{name:'Salvar'}).click();assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('sphubs-cadencia-ajustes-v085')).novo.dias[5]),15);
  await p.b(/^Quando sugerir perdido/).click();await p.ficha.getByRole('button',{name:'Mais, Tentativas feitas'}).click();await p.ficha.getByRole('button',{name:'Salvar'}).click();await p.t(/6 tentativas/);
  await p.b(/^Voltar ao painel antigo/).click();const old=p.locator('#sphubs-carteira-v02');await old.getByRole('button',{name:'Meu dia',exact:true}).waitFor();assert.equal(await p.j.isVisible(),false);await old.getByRole('button',{name:'Interface nova'}).click();await p.b('Recolher').waitFor();assert.equal(await old.isVisible(),false);
 });
 await browser.close();if(ruim){console.error(ruim+' cenário(s) falharam');process.exit(1);}
})().catch(e=>{console.error(e);process.exit(1);});
