// node tests/lote.cjs · Reagendar em lote de ponta a ponta contra um CRM fictício (servidor no Node, jQuery e modal nativo na página).
// Sem acesso ao CRM. O servidor guarda os prazos fora da página, então a recarga (F5) é de verdade. FILTRO=texto roda só um cenário.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const jq=fs.readFileSync(process.env.JQUERY_PATH||require.resolve('jquery/dist/jquery.min.js'),'utf8');
const script=fs.readFileSync(path.join(__dirname,'..','sphubs-gerenciador.user.js'),'utf8');
const day=n=>{const d=new Date(Date.now()-3*3600e3);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const weekend=d=>[0,6].includes(new Date(d+'T12:00:00Z').getUTCDay())||/-(12-25|01-01)$/.test(d);

function pageCode(){
 const $=jQuery;localStorage.setItem('sphubs-silent-alerts-v058','off');localStorage.setItem('sphubs-monitor-auto-v1','off');
 window.csrfData={token_name:'csrf_token_name',hash:'ficticio'};
 window.CRM360_JS_BUILD='occ-kanban-no-dom-autopen-fix-20260828';
 const baseline=JSON.stringify({body:'',attachment:'0',scheduleEnabled:'0'}),base='/admin/crm_kanban360/opportunity_center/';
 const st=window.crm360CenterState={bootstrap:null,open:false,oppId:'',interactionBaseline:baseline,scheduleEditMode:false,historyView:'all',processing:false};
 $.fn.modal=function(a){if(a==='show')this.addClass('in').show();else if(a==='hide')this.removeClass('in').hide().trigger('hidden.bs.modal');return this;};
 const late=due=>new Date(due.replace(' ','T')+'-03:00')<new Date();
 const signal=(card,due)=>{const s=late(due)?'overdue':'ok';card.attr('data-next-due-at',due+':00').find('.crm360-card-task-signal').attr('class','crm360-card-task-signal crm360-card-task-signal--'+s).attr('data-task-signal-status',s);};
 const board=$('<div id="crm360-kanban-board">').appendTo('body');
 for(const c of CARDS){
  const card=$('<div class="crm360-card crm360-kanban-card" data-opportunity-id="'+c.id+'"'+(c.semDono?'':' data-owner-id="'+c.owner+'"')+'><a class="crm360-card-title crm360-kanban-card-title" data-crm360-open-opportunity="'+c.id+'">Empresa Exemplo '+c.id+'</a>'+(c.tag?'<span class="crm360-card-tag" data-tag-id="11" title="Caio">Caio</span>':'')+'<span class="crm360-card-task-signal"></span></div>').appendTo(board);
  signal(card,c.due);card.find('a').on('click',()=>open(String(c.id)));
 }
 window.crm360KanbanUpdateCard=c=>{window.atualizados=(window.atualizados||0)+1;signal($('.crm360-card[data-opportunity-id="'+c.id+'"]'),c.due);};
 const overlay=$('<div id="crm360-opp-center-overlay" style="display:none;width:520px;position:fixed;top:0;left:0;background:#fff"><div class="crm360-occ-drawer" role="dialog" aria-modal="true"><div id="crm360-opp-center-content"></div></div></div>').appendTo('body');
 const modal=$('<div id="crm360-modal-postpone" class="modal" style="display:none;position:fixed;top:120px;left:60px;background:#fff;z-index:50"><input type="date" id="crm360-postpone-date"><input type="time" id="crm360-postpone-time"><input id="crm360-postpone-note"><div class="modal-footer"><button type="button" data-dismiss="modal">Cancelar</button><button type="button" id="crm360-postpone-confirm">Reagendar</button></div></div>').appendTo('body');
 modal.find('[data-dismiss]').on('click',()=>modal.modal('hide'));
 function li(c){const br=c.due.slice(0,10).split('-').reverse().join('/')+' '+c.due.slice(11),a='data-activity-id="'+c.act+'" data-due-date="'+c.due.slice(0,10)+'" data-due-time="'+c.due.slice(11)+'"';
  return {br,a,html:'<li class="crm360-occ-timeline-item crm360-history-card" data-kind="activity" data-activity-state="scheduled" '+a+' data-opportunity-id="'+c.id+'" data-owner-id="137"><div>Atividade agendada: Retorno por WhatsApp</div><div>Previsto para: '+br+'</div><div>Responsável pelo próximo passo: Caio Nunes Amelotti</div><input type="checkbox" class="crm360-occ-complete-activity" data-opportunity-id="'+c.id+'" data-activity-id="'+c.act+'"></li>'};}
 function render(c){const x=li(c);
  $('#crm360-opp-center-content').html('<div class="crm360-opportunity-center"><header class="crm360-center-header"><div>Responsável pela oportunidade: Caio Nunes Amelotti</div><button data-status="open" class="crm360-center-status-btn is-active">Em andamento</button><button data-id="'+c.id+'" class="crm360-occ-mark-lost">Perdido</button><button data-id="'+c.id+'" class="crm360-occ-mark-won">Ganho</button><button class="crm360-occ-close" data-crm360-close-opportunity-center>X</button></header><div id="crm360-stage-pipeline"><div class="crm360-stage-node is-current" data-stage-name="Etapa">Etapa</div></div><select id="crm360-occ-timeline-filter"><option value="commercial_activity">Atividades</option></select><select id="crm360-occ-timeline-sort"><option value="newest">Recente</option></select><button id="crm360-history-tab-all">Todos</button><form id="crm360-occ-edit-form"><input name="titulo" value="Exemplo"></form><form id="crm360-occ-interaction-form"><textarea id="crm360-occ-body"></textarea></form><div id="crm360-occ-next-wrap"><span class="crm360-occ-next" '+x.a+'>'+x.br+'</span></div><ol>'+x.html+'</ol></div>');
  $('.crm360-occ-close').on('click',()=>{overlay.hide();$('#crm360-opp-center-content').empty();st.open=false;st.oppId='';});
 }
 function open(id){st.open=true;st.oppId=id;overlay.show();$('#crm360-opp-center-content').text('Carregando');$.ajax({url:base+'load/'+id,type:'GET'}).done(j=>{if(st.oppId!==id)return;st.bootstrap=j.data.bootstrap;render(j.card);});}
 modal.find('#crm360-postpone-confirm').on('click',()=>{
  const id=st.oppId,act=st.pendingActivityId;st.processing=true;
  $.ajax({url:base+'postpone_activity/'+id,type:'POST',data:{activity_id:act,date:$('#crm360-postpone-date').val(),time:$('#crm360-postpone-time').val()}}).done(j=>{
   const c=j.card0,x=li(c);modal.modal('hide');st.processing=false;st.pendingActivityId=null;
   $('#crm360-occ-next-wrap').html('<span class="crm360-occ-next" '+x.a+'>'+x.br+'</span>');$('ol').html(x.html);signal($('.crm360-card[data-opportunity-id="'+id+'"]'),c.due);
   $(document).trigger('crm360:opportunity-center:activity-postponed',[{opportunity_id:id,activity_id:act,success:true}]).trigger('crm360:opportunity:next-step-saved',[{opportunity_id:id,activity_id:act,due_at:c.due+':00',next_activity:{id:act}}]);
  }).fail(()=>{st.processing=false;});
 });
 window.Crm360Occ={oppId:()=>st.oppId,hasUnsavedChanges:()=>false,isEditFormDirty:()=>false,isInlineValueDirty:()=>false,captureInteractionFormSnapshot:()=>baseline,reloadCenterShell:()=>open(st.oppId)};
}

function crm(n,extra={}){
 const cards=new Map();for(let i=1;i<=n;i++)cards.set(String(100+i),{id:100+i,act:5000+i,due:day(-40+(i%30))+' 09:'+String(i%60).padStart(2,'0'),owner:137,...(extra[100+i]||{})});
 return {cards,posts:[],gets:0,onPost:null,onGet:null,li:null};
}
// Como no CRM real: card de outra pessoa vem no load sem next_activity; o compromisso só aparece no histórico.
const atrasado=c=>new Date(c.due.replace(' ','T')+'-03:00')<new Date();
const bootOutro=c=>({current_staff_id:137,permissions:{schedule:true},opportunity:{id:c.id,stage_id:1,pipeline_id:1,owner_id:c.owner,owner_name:c.owner===137?'Caio Nunes Amelotti':'Pessoa '+c.owner,status:'open'},next_activity:c.owner===137?{id:c.act,owner_id:137,due_at:c.due+':00'}:null,
 timeline:{counts:{activity_pending:c.pend||1,activity_overdue:1},items:[{kind:'interaction',activity_id:0,opportunity_id:c.id},{kind:'activity',activity_id:c.act,opportunity_id:c.id,owner_id:c.owner,status:atrasado(c)?'overdue':'pending',completed_at:null,due_at:c.due+':00'}]}});
const boot=(s,c)=>s.todos?bootOutro(c):({current_staff_id:137,opportunity:{id:c.id,stage_id:1,pipeline_id:1,owner_id:c.owner,status:'open'},next_activity:{id:c.act,owner_id:137,due_at:c.due+':00',title:'Retorno por WhatsApp'},timeline:{items:[{kind:'activity',activity_id:c.act,opportunity_id:c.id,owner_id:137,status:'pending',completed_at:null,due_at:c.due+':00'}]}});
const url='https://teste.invalid/admin/crm_kanban360/kanban?pipeline_id=1';
async function open(browser,s){
 const p=await browser.newPage({timezoneId:'America/Sao_Paulo',viewport:{width:1300,height:860},deviceScaleFactor:+process.env.DPR||1});p.setDefaultTimeout(8000);
 p.erros=[];p.on('pageerror',e=>p.erros.push(e.message));p.confirms=[];p.on('dialog',d=>{p.confirms.push(d.message());d.accept();});
 await p.route('**/*',async r=>{
  const q=r.request(),u=new URL(q.url());
  if(q.isNavigationRequest())return r.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>'});
  if(u.pathname.endsWith('/kanban/cards-status')){
   const f=new URLSearchParams(q.postData()),ids=f.getAll('opportunity_ids[]');s.blocos=(s.blocos||[]).concat([ids]);
   if(s.falhaBloco===true||s.falhaBloco==='lote'&&s.rodando)return r.fulfill({status:500,json:{}});
   return r.fulfill({json:{success:true,data:{changed:ids.map(k=>s.cards.get(k)).filter(c=>c.owner===137).map(c=>({id:c.id,card:{id:c.id,owner_id:String(c.owner),pipeline_id:'1',stage_id:'1',status:'open',won_at:null,lost_at:null,next_activity_id:String(c.act),next_due_at:c.due+':00',last_interaction_at:null}}))}}});
  }
  if(u.pathname.endsWith('/kanban/data')){
   s.contagens=(s.contagens||0)+1;const cs=[...s.cards.values()].map(c=>({id:c.id,title:'Empresa Exemplo '+c.id,pipeline_id:1,stage_id:1,owner_id:String(c.owner),status:'open',next_due_at:c.due+':00',task_signal_overdue_count:atrasado(c)?c.pend||1:0}));
   return r.fulfill({json:{success:true,data:{board:{pipeline:{id:1},stages:[{stage:{id:1,name:'Etapa'},cards:cs,count:cs.length,has_more:false}]},filters:{applied:{owner_id:s.filtro||null,mine:false,tag_ids:[],limit:100,sort:'newest',tags_mode:'any',renewal_due_mode:'all'}}}}});
  }
  const m=u.pathname.match(/\/opportunity_center\/(load|timeline|postpone_activity)\/(\d+)$/);if(!m)return r.abort();
  const c=s.cards.get(m[2]);
  if(m[1]==='postpone_activity'){
   const f=new URLSearchParams(q.postData());s.posts.push(m[2]);
   const act=s.onPost?await s.onPost(m[2],s.posts.length):null;
   if(typeof act==='number')return r.fulfill({status:act,json:{success:false}}).catch(()=>{});
   if(act==='sumiu')return r.abort().catch(()=>{});
   if(act==='recusa')return r.fulfill({json:{success:false,message:'Data não permitida'}}).catch(()=>{});
   if(act==='mentira')return r.fulfill({json:{success:true}}).catch(()=>{});
   assert.equal(q.resourceType(),'fetch');assert.equal(f.get('csrf_token_name'),'ficticio');assert.equal(f.get('notes'),'');
   assert.equal(f.get('activity_id'),String(c.act));c.due=f.get('next_date')+' '+f.get('next_time');
   if(act==='lento')await new Promise(k=>setTimeout(k,s.lento));
   if(act==='perdida')return r.abort().catch(()=>{});
   return r.fulfill({json:{success:true,activity_id:c.act,opportunity_id:c.id,next_activity:{id:c.act,due_at:c.due+':00'},card:c}}).catch(()=>{});
  }
  if(m[1]==='load'&&q.resourceType()==='xhr')s.abertos=(s.abertos||0)+1;
  s.gets++;const bad=s.onGet?s.onGet(m[2],s.gets,q):null;if(bad)return r.fulfill({status:bad,json:{}});
  if(m[1]==='timeline')return r.fulfill({json:{data:{opportunity_id:c.id,items:boot(s,c).timeline.items,counts:{activity_pending:1,activity_overdue:new Date(c.due.replace(' ','T')+'-03:00')<new Date()?1:0}}}});
  return r.fulfill({json:{success:true,data:{bootstrap:boot(s,c)},card:c}});
 });
 const load=async()=>{await p.addScriptTag({content:jq});await p.evaluate('window.CARDS='+JSON.stringify([...s.cards.values()]));await p.evaluate('('+pageCode+')()');await p.addScriptTag({content:script});};
 p.on('load',()=>{if(p.auto)p.pronto=load();});
 await p.goto(url);await load();p.auto=true;
 p.painel=p.locator('#sphubs-carteira-v02');return p;
}
async function abrirLote(p){await p.painel.getByText('Abrir',{exact:true}).click();await p.painel.locator('.dayChip',{hasText:'vencidos'}).click();}
const texto=(p,t,timeout=60000)=>p.painel.getByText(t).first().waitFor({timeout});
const fim=(p,t=120000)=>texto(p,/Reagendamento concluído/,t);
const jobs=p=>p.evaluate(()=>localStorage.getItem('sphubs-rb-fila-v097'));

(async()=>{
 const browser=await chromium.launch();let n=0;
 async function test(name,s,fn){if(process.env.FILTRO&&!new RegExp(process.env.FILTRO,'i').test(name))return;const p=await open(browser,s),t=Date.now();
  try{await fn(p,s);assert.deepEqual(p.erros,[]);console.log(++n,name,'('+Math.round((Date.now()-t)/1000)+' s)');}
  catch(e){console.error('FALHOU',name,p.erros,'\n',await p.evaluate(()=>document.querySelector('#sphubs-carteira-v02')?.shadowRoot.querySelector('.panel')?.innerText.slice(0,1800)).catch(()=>''),'\nposts',s.posts,await jobs(p).catch(()=>''));throw e;}
  finally{await p.close();}}
 // Sem limite por dia (0.10.7.0): todos os cards do Caio no mesmo dia, o primeiro dia útil a partir de amanhã.
 const conferir=s=>{let alvo=1;while(weekend(day(alvo)))alvo++;for(const c of s.cards.values())if(c.owner===137)assert.equal(c.due.slice(0,10),day(alvo),'card '+c.id);};

 await test('35 cards de uma vez: um botão, uma confirmação, todos no mesmo dia',crm(36,{136:{owner:1}}),async(p,s)=>{
  await abrirLote(p);await texto(p,'35 cards para reagendar');assert.equal(await p.painel.getByText('Máximo por dia').count(),0);
  if(process.env.PRINTS)await p.screenshot({path:process.env.PRINTS+'/1-tela-unica.png'});
  await p.painel.getByText('Reagendar 35 cards',{exact:true}).click();
  if(process.env.PRINTS){await p.waitForTimeout(9000);await p.screenshot({path:process.env.PRINTS+'/2-rodando.png'});}
  await fim(p);assert.equal(p.confirms.length,1);assert.equal(s.posts.length,35);assert.equal(new Set(s.posts).size,35);assert.ok(!s.posts.includes('136'));conferir(s);assert.equal(await jobs(p),null);
  assert.ok(!s.abertos,'abriu card');assert.equal(await p.evaluate(()=>window.atualizados),35);
 });
 for(const code of [419,403])await test('HTTP '+code+' ao salvar: recarrega, relê e continua sem repetir os salvos',crm(5),async(p,s)=>{
  s.onPost=(id,k)=>k===3?code:null;await abrirLote(p);await p.painel.getByText('Reagendar 5 cards',{exact:true}).click();
  await texto(p,code===419?'Pausado · faltam 2 de 5 · 3 para conferir':'Pausado · faltam 2 de 5 · 1 para conferir');await texto(p,new RegExp('HTTP '+code));
  if(process.env.PRINTS&&code===419)await p.screenshot({path:process.env.PRINTS+'/3-pausado-419.png'});
  await p.painel.getByText('Recarregar e continuar',{exact:true}).click();await fim(p);
  assert.equal(p.confirms.length,1);conferir(s);const c={};for(const id of s.posts)c[id]=(c[id]||0)+1;
  assert.deepEqual(Object.values(c).sort(),[1,1,1,1,2]);assert.equal(c[s.posts[2]],2); // só o recusado foi reenviado
 });
 await test('F5 manual com fila pausada: mostra Retomar e não grava sozinho',crm(4),async(p,s)=>{
  s.onPost=(id,k)=>k===2?419:null;await abrirLote(p);await p.painel.getByText('Reagendar 4 cards',{exact:true}).click();await texto(p,'Pausado · faltam 2 de 4 · 2 para conferir');
  await p.reload();await texto(p,'Retomar (4)');await p.waitForTimeout(2500);assert.equal(s.posts.length,2);
  await p.painel.getByText('Retomar (4)',{exact:true}).click();await fim(p);conferir(s);
 });
 await test('CRM leva 15 s para salvar (caso do #2130): espera e segue',Object.assign(crm(3),{lento:15000}),async(p,s)=>{
  s.onPost=(id,k)=>k===1?'lento':null;await abrirLote(p);await p.painel.getByText('Reagendar 3 cards',{exact:true}).click();await fim(p);assert.equal(s.posts.length,3);conferir(s);
 });
 await test('Salvou, mas a resposta se perdeu: relê no servidor e segue sem repetir o POST',crm(3),async(p,s)=>{
  s.onPost=(id,k)=>k===1?'perdida':null;await abrirLote(p);await p.painel.getByText('Reagendar 3 cards',{exact:true}).click();await fim(p);assert.equal(s.posts.length,3);conferir(s);
 });
 await test('CRM não gravou e não respondeu: depois da recarga lê o prazo antigo e reenvia uma vez',crm(3),async(p,s)=>{
  s.onPost=(id,k)=>k===1?'sumiu':null;await abrirLote(p);await p.painel.getByText('Reagendar 3 cards',{exact:true}).click();
  await texto(p,/não confirmou 1 card/,120000);assert.equal(s.posts.length,3);assert.equal(s.posts.filter(x=>x==='101').length,1);await p.painel.getByText('Recarregar e continuar',{exact:true}).click();await fim(p);assert.deepEqual(s.posts.filter(x=>x==='101').length,2);conferir(s);
 });
 await test('CRM recusa um card: pula com o motivo e segue',crm(3),async(p,s)=>{
  s.onPost=(id,k)=>k===1?'recusa':null;await abrirLote(p);await p.painel.getByText('Reagendar 3 cards',{exact:true}).click();await fim(p);await texto(p,/2 reagendados · 1 pulados/);assert.equal(s.posts.length,3);
 });
 await test('Dois cards seguidos sem confirmação: para e não repete',crm(4),async(p,s)=>{
  s.onPost=()=>'sumiu';await abrirLote(p);await p.painel.getByText('Reagendar 4 cards',{exact:true}).click();await texto(p,/não confirmou 2 cards seguidos/,120000);assert.equal(s.posts.length,2);assert.equal(new Set(s.posts).size,2);
 });
 const semTag=()=>{const s=crm(6);let n=0;for(const c of s.cards.values()){c.semDono=true;if(++n===1)c.tag=true;if(n===5)c.owner=1;if(n===6){c.owner=1;c.tag=true;}}return s;};
 await test('Seus sem a tag entram; os de outra pessoa não, nem com a tag',semTag(),async(p,s)=>{
  await abrirLote(p);await texto(p,'4 cards para reagendar');assert.equal(s.blocos.length,1);assert.equal(s.blocos[0].length,6);
  if(process.env.PRINTS)await p.screenshot({path:process.env.PRINTS+'/4-sem-tag.png'});
  await p.painel.getByText('Reagendar 4 cards',{exact:true}).click();await fim(p);assert.deepEqual([...s.posts].sort(),['101','102','103','104']);
 });
 await test('Consulta de responsáveis falha: avisa e fica só com a tag',Object.assign(semTag(),{falhaBloco:true}),async(p,s)=>{
  await abrirLote(p);await texto(p,/Não consegui conferir todos os responsáveis/);await texto(p,'2 cards para reagendar');assert.equal(s.blocos.length,1);assert.equal(s.posts.length,0);
 });
 await test('Leitura falha com 502 uma vez: tenta de novo sozinho',crm(3),async(p,s)=>{
  let f=0;s.onGet=(id,k,q)=>id==='101'&&q.resourceType()==='fetch'&&!f++?502:null;await abrirLote(p);await p.painel.getByText('Reagendar 3 cards',{exact:true}).click();await fim(p);assert.equal(s.posts.length,3);
 });
 // Depois do primeiro card (leitura completa), cada card custa só o histórico e o envio; o resto vem em bloco.
 await test('Em bloco: 1 leitura completa do card para 20 cards',crm(20),async(p,s)=>{
  s.tipos={load:0,timeline:0};s.onGet=(id,k,q)=>{for(const t in s.tipos)if(q.url().includes('/'+t+'/'))s.tipos[t]++;return null;};
  await abrirLote(p);const antes=(s.blocos||[]).length;await p.painel.getByText('Reagendar 20 cards',{exact:true}).click();await fim(p);
  assert.equal(s.posts.length,20);conferir(s);assert.deepEqual(s.tipos,{load:1,timeline:20});assert.equal(s.blocos.length-antes,4);
 });
 await test('Bloco fora do ar: volta para a leitura card a card e termina',Object.assign(crm(4),{falhaBloco:'lote'}),async(p,s)=>{
  await abrirLote(p);s.rodando=true;await p.painel.getByText('Reagendar 4 cards',{exact:true}).click();await fim(p);assert.equal(s.posts.length,4);conferir(s);
 });
 await test('CRM disse que salvou, mas o prazo não mudou: não conta como feito e não repete',crm(3),async(p,s)=>{
  s.onPost=(id,k)=>k===2?'mentira':null;await abrirLote(p);await p.painel.getByText('Reagendar 3 cards',{exact:true}).click();
  await texto(p,/não confirmou 1 card/,120000);await texto(p,/2 reagendados · 1 a conferir/);assert.equal(s.posts.length,3);
 });
 await test('Aba fora da tela: o lote continua até o fim',crm(4),async(p,s)=>{
  await abrirLote(p);await p.painel.getByText('Reagendar 4 cards',{exact:true}).click();
  await p.evaluate(()=>{Object.defineProperty(document,'hidden',{get:()=>true,configurable:true});Object.defineProperty(document,'visibilityState',{get:()=>'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'));});
  await fim(p);assert.equal(s.posts.length,4);conferir(s);assert.match(p.confirms[0],/Pode usar outra aba/);
 });
 await test('Ler Kanban e Carregar carteira lado a lado em todas as abas',crm(3),async(p,s)=>{
  await p.painel.getByText('Abrir',{exact:true}).click();
  for(const aba of ['Meu dia','Ajustes']){
   await p.painel.getByRole('button',{name:aba,exact:true}).first().click();
   const a=await p.painel.getByText('Ler Kanban',{exact:true}).boundingBox(),b=await p.painel.getByText('Carregar carteira completa',{exact:true}).boundingBox();
   assert.ok(a&&b&&Math.abs(a.y-b.y)<1&&Math.abs(a.width-b.width)<1&&Math.abs(a.height-b.height)<1&&b.x>a.x,JSON.stringify([a,b]));
  }
  if(process.env.PRINTS)await p.screenshot({path:process.env.PRINTS+'/5-botoes.png'});
 });
 // 0.10.13.0: todos os atrasados do funil, inclusive de outros responsáveis.
 const todos=()=>Object.assign(crm(8,{103:{owner:24},104:{owner:24},105:{owner:31},106:{owner:31,pend:2},107:{owner:24,due:day(5)+' 09:00'},108:{due:day(5)+' 10:00'}}),{todos:true});
 const abrirTodos=async p=>{await abrirLote(p);await p.painel.getByText(/^Todos os atrasados do Kanban/).click();await texto(p,'5 cards para reagendar');};
 const caixa=p=>p.painel.getByLabel(/Confirmo reagendar/);
 await test('Todos: outros responsáveis só com a confirmação, com o nome de cada um',todos(),async(p,s)=>{
  await abrirTodos(p);const b=p.painel.getByText('Reagendar 5 cards',{exact:true});
  await texto(p,/Confirmo reagendar 3 cards de outros responsáveis: Pessoa 24 \(2\), Pessoa 31 \(1\)|Confirmo reagendar 3 cards de outros responsáveis: Thiago Lopes \(2\), Pessoa 31 \(1\)/);await texto(p,/1 com mais de um compromisso atrasado/);
  assert.equal(await b.isDisabled(),true);assert.equal(s.posts.length,0);await caixa(p).check();
  if(process.env.PRINTS)await p.screenshot({path:process.env.PRINTS+'/6-todos.png'});
  // mudar a seleção desfaz a confirmação
  await p.painel.getByLabel(/^\s*Pessoa 31/).uncheck();assert.equal(await caixa(p).isChecked(),false);await p.painel.getByLabel(/^\s*Pessoa 31/).check();await caixa(p).check();
  await b.click();await fim(p);assert.deepEqual([...s.posts].sort(),['101','102','103','104','105']);assert.match(p.confirms[0],/3 cards de outros responsáveis/);
  let alvo=1;while(weekend(day(alvo)))alvo++;for(const k of ['101','103','105'])assert.equal(s.cards.get(k).due.slice(0,10),day(alvo));
  assert.equal(s.cards.get('106').due.slice(0,10),day(-34));assert.equal(s.cards.get('107').due.slice(0,10),day(5));assert.equal(await jobs(p),null);
 });
 await test('Todos: card de outro fora do quadro entra; responsável trocado no meio é pulado',todos(),async(p,s)=>{
  await p.evaluate(()=>document.querySelector('.crm360-card[data-opportunity-id="105"]').remove());
  await abrirTodos(p);await caixa(p).check();s.cards.get('104').owner=25;await p.painel.getByText('Reagendar 5 cards',{exact:true}).click();await fim(p);
  assert.deepEqual([...s.posts].sort(),['101','102','103','105']);await texto(p,/4 reagendados · 1 pulados/);
 });
 await test('Todos: 419 no card de outro, recarrega e termina sem repetir',todos(),async(p,s)=>{
  s.onPost=(id,k)=>k===3?419:null;await abrirTodos(p);await caixa(p).check();await p.painel.getByText('Reagendar 5 cards',{exact:true}).click();
  await p.painel.getByText('Recarregar e continuar',{exact:true}).click({timeout:60000});await fim(p);const c={};for(const id of s.posts)c[id]=(c[id]||0)+1;assert.deepEqual(Object.values(c).sort(),[1,1,1,1,2]);
 });
 await test('Todos: CRM diz que salvou, mas o prazo do outro não mudou: não conta como feito',todos(),async(p,s)=>{
  s.onPost=id=>id==='103'?'mentira':null;await abrirTodos(p);await caixa(p).check();await p.painel.getByText('Reagendar 5 cards',{exact:true}).click();
  await texto(p,/4 reagendados · 1 a conferir/,120000);assert.equal(s.posts.filter(x=>x==='103').length,1);
 });
 await test('Todos: filtro aplicado pelo CRM na contagem para tudo',Object.assign(todos(),{filtro:'137'}),async(p,s)=>{
  await abrirLote(p);await p.painel.getByText(/^Todos os atrasados do Kanban/).click();await texto(p,/aplicou um filtro na contagem/);assert.equal(s.posts.length,0);
 });
 await test('Parar e retomar',crm(5),async(p,s)=>{
  await abrirLote(p);await p.painel.getByText('Reagendar 5 cards',{exact:true}).click();while(s.posts.length<2)await p.waitForTimeout(100);await p.painel.getByText(/^Parar lote/).click();
  await texto(p,/^Retomar \(\d\)$/);assert.ok(s.posts.length<5);await p.painel.getByText(/^Retomar \(\d\)$/).click();await fim(p);assert.equal(s.posts.length,5);conferir(s);
 });
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
