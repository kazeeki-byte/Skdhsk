// node tests/janela.cjs · Janela nova, aba Cadência, de ponta a ponta contra um CRM fictício (servidor no Node; o quadro escondido é uma
// página de verdade com jQuery e os botões nativos). Sem acesso ao CRM. FILTRO=texto roda só um cenário. PARTE=1/3 roda um terço deles. PRINTS=pasta salva as telas.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{campos,historico,fila}=require('./comum.cjs');
const jq=fs.readFileSync(process.env.JQUERY_PATH||require.resolve('jquery/dist/jquery.min.js'),'utf8');
const script=fs.readFileSync(path.join(__dirname,'..','sphubs-gerenciador.user.js'),'utf8');
const day=n=>{const d=new Date(Date.now()-3*3600e3);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const util=d=>{while([0,6].includes(new Date(d+'T12:00:00Z').getUTCDay())||/-(01-01|04-21|05-01|09-07|10-12|11-02|11-15|11-20|12-25)$/.test(d)){const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+1);d=x.toISOString().slice(0,10);}return d;};
const REN='Renovação sem resposta';

// Página do Kanban dentro do quadro escondido, com o mesmo comportamento conferido no CRM real em 22/12/2026:
// trocar o canal desliga o "Programar próximo passo"; o reagendar abre com data errada já preenchida.
function kanban(){
 const $=jQuery,q=new URLSearchParams(location.search),id=q.get('opportunity_id'),base='/admin/crm_kanban360/opportunity_center/';
 if(!id){$('body').append('<div id="crm360-kanban-board"></div>');return;}
 const st=window.crm360CenterState={oppId:Number(id),bootstrap:null};
 $.fn.modal=function(a){this.toggleClass('in',a==='show').toggle(a==='show');return this;};
 $.ajax({url:'/admin/zpro_attendance/bootstrap/'+id});
 function load(){$.ajax({url:base+'load/'+id}).done(j=>{st.bootstrap=j.data.bootstrap;render(j.card);});}
 function render(c){
  const p=c.acts.filter(a=>a.status==='pending').sort((a,b)=>a.due_at.localeCompare(b.due_at));
  $('body').html('<form id="crm360-occ-interaction-form"><input type="hidden" id="crm360-occ-schedule-enabled" value="0"><textarea id="crm360-occ-body"></textarea><select id="crm360-occ-next-owner"><option value="137">Caio Nunes Amelotti</option></select><button type="button" id="crm360-occ-next-step-toggle">Programar</button><input id="crm360-occ-next-date" type="date"><input id="crm360-occ-next-time" type="time"><button type="submit" class="crm360-occ-save-btn">Registrar nota</button></form>'
   +(p[0]?'<span class="crm360-occ-next" data-activity-id="'+p[0].activity_id+'">x</span><button class="crm360-occ-act-postpone">Reagendar</button>':'')
   +p.map(a=>'<input type="checkbox" class="crm360-occ-complete-activity" data-activity-id="'+a.activity_id+'">').join('')
   +'<div id="crm360-modal-postpone" class="modal" style="display:none"><input type="date" id="crm360-postpone-date"><input type="time" id="crm360-postpone-time"><input id="crm360-postpone-note"><button id="crm360-postpone-confirm">ok</button></div>');
  let ch='note';const nomes={note:'Nota',call:'Ligação',whatsapp:'WhatsApp',proposal:'Proposta'};
  for(const k in nomes)$('<button class="crm360-occ-channel-btn" id="crm360-channel-tab-'+k+'-'+id+'">').text(nomes[k]).toggleClass('is-active',k==='note').appendTo('body').on('click',function(){ch=k;$('.crm360-occ-channel-btn').removeClass('is-active');$(this).addClass('is-active');$('.crm360-occ-save-btn').text('Registrar '+nomes[k]);$('#crm360-occ-schedule-enabled').val('0');});
  $('#crm360-occ-next-step-toggle').on('click',()=>$('#crm360-occ-schedule-enabled').val('1'));
  $('form').on('submit',e=>{e.preventDefault();$.ajax({url:base+'save_interaction/'+id,type:'POST',data:{channel:ch,body:$('#crm360-occ-body').val(),schedule_enabled:$('#crm360-occ-schedule-enabled').val(),next_date:$('#crm360-occ-next-date').val(),next_time:$('#crm360-occ-next-time').val(),pelo_quadro:1}}).done(load);});
  $('.crm360-occ-complete-activity').on('click',function(){$.ajax({url:base+'complete_activity/'+id,type:'POST',data:{activity_id:$(this).attr('data-activity-id')}}).done(load);});
  $('.crm360-occ-act-postpone').on('click',()=>{st.pendingActivityId=Number(p[0].activity_id);$('#crm360-modal-postpone').modal('show');setTimeout(()=>$('#crm360-postpone-date').val('2020-01-01'),150);});
  $('#crm360-postpone-confirm').on('click',()=>$.ajax({url:base+'postpone_activity/'+id,type:'POST',data:{activity_id:st.pendingActivityId,date:$('#crm360-postpone-date').val(),time:$('#crm360-postpone-time').val(),note:$('#crm360-postpone-note').val()}}).done(load));
 }
 load();
}
let seq=9000;
// n = tentativas já registradas; due = dia do compromisso ('' = sem compromisso)
function card(id,nome,p,n,due,extra={}){
 const c={id,nome,p,stage:p==='2'?'Renovação':'Novo Lead',owner:'Caio Nunes Amelotti',inter:[],acts:[],...extra};
 for(let i=1;i<=n;i++)c.inter.push({kind:'interaction',id:++seq,activity_id:0,opportunity_id:id,created_at:day(-3*(n-i)-3)+' 10:00:00',body:'Retomada '+i+'/6 · '+REN+' · Objetivo. Próxima: tentativa '+(i+1)+'/6.'});
 if(due)c.acts.push({kind:'activity',activity_id:++seq,interaction_id:0,opportunity_id:id,owner_id:137,status:'pending',completed_at:null,due_at:due+' 09:'+String(id%4*15).padStart(2,'0')+':00',created_at:day(-3)+' 10:00:00'});
 return c;
}
const agora=()=>new Date(Date.now()-3*3600e3).toISOString().slice(0,19).replace('T',' ');
const abertos=c=>c.acts.filter(a=>a.status==='pending').sort((x,y)=>x.due_at.localeCompare(y.due_at)),linha=(c,ate)=>historico(c.id,[...c.inter,...c.acts].reverse().map(x=>x.status==='pending'&&x.due_at<agora()?{...x,status:'overdue'}:x),ate,abertos(c).length);
// Card como o CRM devolve na leitura em bloco e na resposta de uma gravação.
const inteiro=c=>({id:c.id,pipeline_id:+c.p,owner_id:c.owner==='Caio Nunes Amelotti'?137:24,stage_id:+(c.p+'1'),stage_name:c.stage,status:'open',won_at:null,lost_at:null,tags:[],lock_version:c.lock||1,updated_at:c.mudou||day(-3)+' 10:00:00',last_interaction_at:c.inter.map(x=>x.created_at).sort().at(-1)||null,next_activity_id:abertos(c)[0]?.activity_id||null,next_due_at:abertos(c)[0]?.due_at||null});
// Mudança feita fora do Gerenciador: no CRM real, contato, compromisso, etapa e dono mudam updated_at (conferido em 24/12/2026).
const mexeu=c=>{c.mudou=agora();c.lock=(c.lock||1)+1;return c;};
const crm=(...l)=>({cards:new Map(l.map(c=>[String(c.id),c])),posts:[],zpro:0,on:null});
const base3=()=>crm(card(201,'Clínica Vale Verde','2',1,day(-2)),card(202,'Padaria Dois Irmãos','2',2,day(0)),card(203,'Hotel Serra','2',3,util(day(4))),card(204,'Gráfica Azul','1',0,util(day(2))),card(205,'Outro Dono','2',1,day(-1),{owner:'Fulana'}));
// Carteira grande: só com mais de 12 cards nunca lidos vale a pena perguntar ao CRM quem está parado, em vez de abrir os históricos.
const parados=n=>Array.from({length:n},(_,i)=>card(400+i,'Parado '+(i+1),'1',0,''));
async function open(browser,s){
 const cx=await browser.newContext({timezoneId:'America/Sao_Paulo',viewport:{width:1366,height:820},deviceScaleFactor:process.env.PRINTS?2:1}),p=await cx.newPage();p.setDefaultTimeout(15000);
 p.erros=[];p.on('pageerror',e=>p.erros.push(e.message));p.on('dialog',d=>{p.dialogos=(p.dialogos||0)+1;d.accept();});
 await cx.route('**/*',async r=>{
  const q=r.request(),u=new URL(q.url());
  if(u.pathname==='/jq.js')return r.fulfill({contentType:'text/javascript',body:jq});
  if(u.pathname.endsWith('/kanban'))return r.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"><script src="/jq.js"></script></head><body><script>('+kanban+')()</script></body></html>'});
  // Kanban como dados: uma etapa por página de 2 cards, para passar também pelo stage_cards. no_interaction_days separa quem não teve contato.
  if(/\/kanban\/(data|stage_cards)$/.test(u.pathname)){
   (s.kanban=s.kanban||[]).push(u.search);if(s.semKanban)return r.fulfill({status:500,json:{}});
   const g=k=>u.searchParams.get(k),dias=s.semFiltro?null:g('no_interaction_days'),corte=dias&&new Date(Date.now()-3*3600e3-dias*864e5).toISOString().slice(0,19).replace('T',' ');
   const l=[...s.cards.values()].filter(c=>c.p===g('pipeline_id')&&(g('owner_id')!=='137'||c.owner==='Caio Nunes Amelotti')&&(!dias||!c.inter.some(i=>i.created_at>corte)));
   const from=+g('offset')||0,cs=l.slice(from,from+2).map(c=>({id:c.id,title:c.nome,owner_id:'137',status:'open',lead_display_name:'Contato',amount_display:'R$ 450,00',next_due_at:abertos(c)[0]?.due_at||null,...(s.semHora?{}:{updated_at:inteiro(c).updated_at,lock_version:inteiro(c).lock_version})}));
   const more={has_more:from+2<l.length,next_offset:from+2},stage={id:g('pipeline_id')+'1',name:l[0]?.stage||'Etapa'};
   return r.fulfill({json:{success:true,data:u.pathname.endsWith('data')?{board:{pipeline:{id:g('pipeline_id')},stages:[{stage,count:l.length,cards:cs,...more}]},filters:{applied:{owner_id:137,no_interaction_days:dias?+dias:null}}}:{stage_id:stage.id,cards:cs,...more}}});
  }
  if(/zpro_attendance/.test(u.pathname)){s.zpro++;return r.fulfill({json:{}});}
  if(u.pathname.endsWith('/opportunities'))s.lista=(s.lista||0)+1;
  if(u.pathname.endsWith('/opportunities'))return r.fulfill({contentType:'text/html',body:'<table><thead><tr><th>Título</th><th>Funil</th><th>Etapa</th><th>Status</th><th>Responsável</th><th>Valor</th></tr></thead><tbody>'+[...s.cards.values()].map(c=>'<tr><td><a class="crm360-opp-list-title" href="/admin/crm_kanban360/opportunities/detail/'+c.id+'">'+c.nome+'</a><div class="crm360-opp-list-sub">Contato</div></td><td>'+(c.p==='2'?'RNV Renovações':'Comercial')+'</td><td>'+c.stage+'</td><td>Aberta</td><td>'+c.owner+'</td><td>R$ 450,00</td></tr>').join('')+'</tbody></table>'});
  if(u.pathname.endsWith('/kanban/cards-status')){
   const ids=new URLSearchParams(q.postData()).getAll('opportunity_ids[]');s.blocos=(s.blocos||0)+1;if(s.semBloco)return r.fulfill({status:500,json:{}});
   return r.fulfill({json:{success:true,data:{changed:ids.map(k=>s.cards.get(k)).filter(Boolean).map(c=>({id:c.id,card:inteiro(c)}))}}});
  }
  const m=u.pathname.match(/\/opportunity_center\/(\w+)\/(\d+)$/);if(!m)return r.abort();
  const c=s.cards.get(m[2]),f=campos(q),boot={current_staff_id:137,opportunity:{...inteiro(c),owner_id:137},timeline:linha(c,15)};
  if(m[1]==='bootstrap'&&s.semLeve)return r.fulfill({status:404,json:{}});
  if(m[1]==='load'||m[1]==='bootstrap'){s[m[1]]=(s[m[1]]||0)+1;return r.fulfill({json:{success:true,...(m[1]==='load'?{card:c}:{}),data:{bootstrap:boot}}}).catch(()=>{});}
  if(m[1]==='timeline'){if(u.searchParams.get('type')==='commercial_activity')(s.lidos=s.lidos||[]).push(m[2]);if(u.searchParams.get('type')==='system_change')return r.fulfill({json:{data:{items:[]}}});return r.fulfill({json:{data:linha(c,50)}}).catch(()=>{});}
  s.posts.push({r:m[1],id:m[2],...Object.fromEntries(f)});
  const act=s.on?await s.on(m[1],m[2],s.posts.length):null;
  if(typeof act==='number')return r.fulfill({status:act,json:{success:false}}).catch(()=>{});
  if(act==='sumiu')return r.abort().catch(()=>{});
  const now=agora(),semData=act==='sem_data';
  if(m[1]==='save_interaction'){const i=++seq;c.inter.push({kind:'interaction',id:i,activity_id:0,opportunity_id:c.id,created_at:now,body:f.get('body')});if(f.get('schedule_enabled')==='1'&&!semData)c.acts.push({kind:'activity',activity_id:++seq,interaction_id:i,opportunity_id:c.id,owner_id:137,status:'pending',completed_at:null,due_at:f.get('next_date')+' '+f.get('next_time')+':00',created_at:now});}
  if(m[1]==='complete_activity')Object.assign(c.acts.find(a=>String(a.activity_id)===f.get('activity_id')),{status:'completed',completed_at:now});
  if(m[1]==='postpone_activity')c.acts.find(a=>String(a.activity_id)===f.get('activity_id')).due_at=(f.get('next_date')||f.get('date'))+' '+(f.get('next_time')||f.get('time'))+':00';
  c.mudou=now;c.lock=(c.lock||1)+1;if(act==='perdida')return r.abort().catch(()=>{});
  if(act==='seca')return r.fulfill({json:{success:true}}).catch(()=>{});
  const ac=a=>a?{id:a.activity_id,opportunity_id:c.id,owner_id:a.owner_id,due_at:a.due_at}:null,feito=f.get('schedule_enabled')==='1'&&!semData?c.acts.at(-1):null;
  return r.fulfill({json:{success:true,opportunity_id:c.id,...(m[1]==='save_interaction'?{interaction_id:c.inter.at(-1).id,activity_id:feito?.activity_id||null,activity:ac(feito)}:{activity_id:f.get('activity_id')}),next_activity:ac(abertos(c)[0]),card:inteiro(c)}}).catch(()=>{});
 });
 const start=async()=>{await p.evaluate(()=>{window.app={user_id:'137'};window.csrfData={token_name:'csrf_token_name',hash:'ficticio'};localStorage.setItem('sphubs-silent-alerts-v058','off');localStorage.setItem('sphubs-interface-v1','{"mode":"antiga"}');localStorage.setItem('sphubs-monitor-auto-v1','off');});await p.addScriptTag({content:script});};
 await p.goto('https://teste.invalid/admin/crm_kanban360/kanban?pipeline_id=2');await start();
 p.on('load',()=>{p.volta=start();});
 p.j=p.locator('#sphubs-janela-v1');p.linha=n=>p.j.locator('tbody tr',{hasText:n});p.rodape=t=>p.j.locator('footer').getByText(t).waitFor({timeout:60000});
 await p.locator('#sphubs-carteira-v02').getByRole('button',{name:'Cadência',exact:true}).first().click();
 await p.j.getByText(/Lido às/).waitFor({timeout:30000});return p;
}
const incluir=async(p,n)=>{await p.linha(n).getByRole('button',{name:'Pôr na cadência'}).click();await p.j.locator('aside').getByRole('button',{name:'Incluir',exact:true}).click();};
const pend=c=>c.acts.filter(a=>a.status==='pending'),cad=(p,k,f='2')=>p.evaluate(([k,f])=>JSON.parse(localStorage.getItem('sphubs-cadencia-v085')||'{}')[f]?.[k],[k,f]);
(async()=>{
 const browser=await chromium.launch(),[parte,partes]=(process.env.PARTE||'1/1').split('/').map(Number);let n=0,i=0;
 async function test(name,s,fn){if(process.env.FILTRO&&!new RegExp(process.env.FILTRO,'i').test(name)||i++%partes!==parte-1)return;const p=await open(browser,s),t=Date.now();
  try{await fn(p,s);assert.deepEqual(p.erros,[]);assert.equal(s.zpro,0,'o painel de WhatsApp não pode carregar no quadro escondido');console.log(++n,name,'('+Math.round((Date.now()-t)/1000)+' s)');}
  catch(e){console.error('FALHOU',name,p.erros,'\n',await p.evaluate(()=>document.querySelector('#sphubs-janela-v1')?.shadowRoot.querySelector('.w')?.innerText.slice(0,2500)).catch(()=>''),'\n',s.posts,await fila(p).catch(()=>''));throw e;}
  finally{await p.context().close();}}
 const print=async(p,x)=>{if(process.env.PRINTS)await p.screenshot({path:process.env.PRINTS+'/'+x+'.png'});};

 await test('Lê a cadência do CRM, só os cards do Caio, sem gravar nada',base3(),async(p,s)=>{
  await p.j.getByRole('button',{name:'Para hoje (2)'}).waitFor();assert.equal(await p.j.locator('tbody tr').count(),2);
  assert.match(await p.linha('Clínica Vale Verde').innerText(),/atraso/);assert.equal(await p.j.getByText('Outro Dono').count(),0);
  assert.deepEqual([(await cad(p,'201')).n,(await cad(p,'202')).n,(await cad(p,'203')).n],[1,2,3]);
  await print(p,'1-cadencia');await p.j.getByRole('button',{name:'Fora da cadência (1)'}).click();await p.linha('Gráfica Azul').waitFor();assert.equal(s.posts.length,0);
 });
 await test('Não respondeu: um clique grava nota, novo compromisso e conclui o anterior',base3(),async(p,s)=>{
  const old=pend(s.cards.get('202'))[0].activity_id;await p.linha('Padaria').getByRole('button',{name:'Não respondeu'}).click();
  await p.rodape(/Padaria Dois Irmãos: não respondeu/);assert.equal(s.posts.length,0);await print(p,'2-desfazer');await p.rodape('Tudo gravado');
  const c=s.cards.get('202');assert.deepEqual(s.posts.map(x=>x.r),['save_interaction','complete_activity']);assert.equal(s.posts[0].channel,'call');assert.match(s.posts[0].body,/^Retomada 3\/6 · Renovação sem resposta · /);
  assert.equal(pend(c).length,1);assert.notEqual(pend(c)[0].activity_id,old);assert.equal(pend(c)[0].due_at.slice(0,10),util(day(3)));
  const x=await cad(p,'202');assert.equal(x.n,3);assert.equal(x.next,util(day(3)));assert.equal(p.dialogos||0,0);assert.equal(await p.locator('iframe').count(),0);
 });
 await test('Atualizar relê só o card que mudou no CRM',base3(),async(p,s)=>{
  assert.deepEqual([...s.lidos].sort(),['201','202','203','204']);s.lidos=[]; // poucos cards: abre os 4 históricos, sem pedir a lista de parados
  const atualizar=async()=>{await p.j.getByRole('button',{name:'Atualizar'}).click();await p.waitForTimeout(800);await p.j.getByText(/Lido às/).waitFor({timeout:30000});};
  await atualizar();assert.deepEqual(s.lidos,[]);
  const c=s.cards.get('203');c.inter.push({kind:'interaction',id:++seq,activity_id:0,opportunity_id:203,created_at:day(0)+' 08:00:00',body:'Retomada 4/6 · '+REN+' · Objetivo.'});mexeu(c);
  await atualizar();assert.deepEqual(s.lidos,['203']);assert.equal((await cad(p,'203')).n,4);
  s.lidos=[];pend(mexeu(s.cards.get('202')))[0].due_at=util(day(9))+' 10:00:00';await atualizar();assert.deepEqual(s.lidos,['202']);assert.equal((await cad(p,'202')).next,util(day(9)));
  const k=s.kanban.length;s.lidos=[];s.semBloco=true;s.blocos=0;await atualizar();assert.deepEqual(s.lidos,[]);assert.equal(s.blocos,0);assert.equal(s.kanban.length-k,3,'sem mudança, só a lista dos dois funis (3 páginas)');assert.equal(s.posts.length,0);
 });
 await test('Card sem contato recente: aparece com a data, sem abrir o histórico, e entra na cadência',crm(card(202,'Padaria','2',2,day(0)),card(204,'Gráfica Azul','1',0,util(day(2))),card(207,'Sem Nada','1',0,''),...parados(11)),async(p,s)=>{
  assert.deepEqual(s.lidos,['202']);assert.equal(s.lista||0,0);await p.j.getByRole('button',{name:'Fora da cadência (13)'}).click();
  const d=util(day(2));assert.match(await p.linha('Gráfica Azul').innerText(),new RegExp(d.slice(8,10)+'/'+d.slice(5,7)));assert.match(await p.linha('Sem Nada').innerText(),/sem data/);
  await incluir(p,'Gráfica Azul');await p.rodape('Tudo gravado');await incluir(p,'Sem Nada');await p.rodape(/Sem Nada: gravado/);
  assert.deepEqual(s.posts.map(x=>[x.r,x.id]),[['save_interaction','204'],['complete_activity','204'],['save_interaction','207']]);assert.match(s.posts[0].body,/^Cadência · Primeiro contato sem resposta · incluído na cadência\. Próxima: tentativa 1\/6/);assert.equal(pend(s.cards.get('204')).length,1);assert.equal((await cad(p,'204','1')).n,0);
  // Agora na cadência deste navegador: o histórico passa a ser lido, e o próximo Atualizar não relê sem mudança.
  const at=async()=>{await p.j.getByRole('button',{name:'Atualizar'}).click();await p.waitForTimeout(800);await p.j.getByText(/Lido às/).waitFor({timeout:30000});};await at();s.lidos=[];await at();assert.deepEqual(s.lidos,[]);
 });
 // Caso do #2330 (23/12/2026): contato fora da cadência há dias, aviso automático depois dele e compromisso em outra data.
 const antigo=()=>{const c=card(230,'Estética','2',0,util(day(12)));for(const [d,b] of [[-13,'MENSAGEM ENVIADA VIA WHATSAPP'],[-9,'Tarefa alterada manualmente pelo sistema de IA para 7 dias']])c.inter.push({kind:'interaction',id:++seq,activity_id:0,opportunity_id:230,created_at:day(d)+' 10:00:00',body:b});return crm(c,card(207,'Sem Nada','1',0,''));};
 await test('Pôr na cadência: sugere o último contato, grava a nota Retomada e vale em outro navegador',antigo(),async(p,s)=>{
  await p.j.getByRole('button',{name:'Fora da cadência (2)'}).click();await p.linha('Estética').getByRole('button',{name:'Pôr na cadência'}).click();
  const a=p.j.locator('aside'),n=a.getByLabel('Última tentativa feita',{exact:true}),d=a.getByLabel('Feita em',{exact:true});await n.waitFor();
  assert.equal(await n.inputValue(),'1');assert.equal(await d.inputValue(),day(-13));assert.equal(s.posts.length,0);await print(p,'5-incluir');
  await d.fill('');await a.getByText('Informe a data da última tentativa').waitFor();assert.equal(await a.getByRole('button',{name:'Incluir',exact:true}).isDisabled(),true);
  await d.fill(day(-1));await n.selectOption('2');await a.getByRole('button',{name:'Incluir',exact:true}).click();await p.rodape('Tudo gravado');
  assert.deepEqual(s.posts.map(x=>x.r),['save_interaction','complete_activity']);const m=day(-1);assert.ok(s.posts[0].body.startsWith('Retomada 2/6 · '+REN+' · incluído na cadência (tentativa 2 feita em '+m.slice(8,10)+'/'+m.slice(5,7)+'). Próxima: tentativa 3/6'),s.posts[0].body);
  assert.equal(pend(s.cards.get('230')).length,1);const x=await cad(p,'230');assert.deepEqual([x.n,x.hist,x.st],[2,[m],'ativa']);assert.equal(x.next,util(day(1)));
  await p.evaluate(()=>{for(const k of ['sphubs-cadencia-v085','sphubs-janela-cards-v1'])localStorage.removeItem(k);});await p.reload();await p.volta;await p.j.getByText(/Lido às/).waitFor({timeout:30000});
  const y=await cad(p,'230');assert.deepEqual([y.n,y.st,y.next],[2,'ativa',util(day(1))]);
 });
 await test('Pôr vários na Renovação: a abertura já feita conta como 1ª tentativa',antigo(),async(p,s)=>{
  await p.j.getByRole('button',{name:'Fora da cadência (2)'}).click();await p.j.getByLabel('Marcar todos').check();await p.j.locator('aside').getByRole('button',{name:'Renovação',exact:true}).click();for(let t=0;s.posts.filter(x=>x.r==='save_interaction').length<2&&t<600;t++)await new Promise(r=>setTimeout(r,100));await p.rodape('Tudo gravado');
  const b=k=>s.posts.find(x=>x.r==='save_interaction'&&x.id===k).body,m=day(-13);assert.ok(b('230').startsWith('Retomada 1/6 · '+REN+' · incluído na cadência (tentativa 1 feita em '+m.slice(8,10)+'/'+m.slice(5,7)+')'),b('230'));assert.ok(b('207').startsWith('Cadência · '+REN+' · incluído na cadência'));
  assert.equal((await cad(p,'230')).n,1);assert.equal((await cad(p,'207','1')).n,0);for(const k of ['230','207'])assert.equal(pend(s.cards.get(k)).length,1);
 });
 await test('Card sem contato recente com dois compromissos ou data mudada: não grava',crm(card(204,'Gráfica Azul','1',0,util(day(2))),card(208,'Mudou','1',0,util(day(3))),...parados(11)),async(p,s)=>{
  assert.deepEqual(s.lidos||[],[]);
  s.cards.get('204').acts.push({kind:'activity',activity_id:++seq,interaction_id:0,opportunity_id:204,owner_id:137,status:'pending',completed_at:null,due_at:util(day(9))+' 09:00:00',created_at:day(-3)+' 10:00:00'});pend(s.cards.get('208'))[0].due_at=util(day(8))+' 11:00:00';
  await p.j.getByRole('button',{name:'Fora da cadência (13)'}).click();for(const n of ['Gráfica Azul','Mudou'])await incluir(p,n);
  await p.rodape(/2 gravações com problema/);await p.j.getByText(/2 compromissos abertos/).first().waitFor();await p.j.getByText(/mudou no CRM/).first().waitFor();assert.equal(s.posts.length,0);
 });
 await test('CRM ignora a separação dos sem contato: lê todos os históricos',Object.assign(crm(...base3().cards.values(),...parados(11)),{semFiltro:true}),async(p,s)=>{assert.equal(new Set(s.lidos).size,15);await p.j.getByRole('button',{name:'Para hoje (2)'}).waitFor();});
 await test('CRM sem a hora da última mudança: vale a regra por tempo, sem reler tudo a cada volta',Object.assign(base3(),{semHora:true}),async(p,s)=>{
  assert.equal(s.lidos.length,4);s.lidos=[];await p.j.getByRole('button',{name:'Atualizar'}).click();await p.waitForTimeout(800);await p.j.getByText(/Lido às/).waitFor({timeout:30000});assert.deepEqual(s.lidos,[]);await p.linha('Padaria').getByRole('button',{name:'Não respondeu'}).click();await p.rodape('Tudo gravado');assert.equal(pend(s.cards.get('202')).length,1);
 });
 await test('Leitura do Kanban fora do ar: usa a lista de oportunidades',Object.assign(base3(),{semKanban:true}),async(p,s)=>{assert.equal(s.lista,1);assert.deepEqual([...s.lidos].sort(),['201','202','203','204']);await p.j.getByRole('button',{name:'Para hoje (2)'}).waitFor();});
 await test('Adiar com resposta perdida: relê e não envia de novo',base3(),async(p,s)=>{
  s.on=()=>'perdida';await p.linha('Padaria').getByLabel(/Próximo contato/).fill(util(day(8)));await p.rodape(/data mudada/);await p.rodape('Tudo gravado');
  assert.equal(s.posts.length,1);assert.equal((await cad(p,'202')).next,util(day(8)));
 });
 await test('Desfazer em 6 s, no lote: nada chega ao CRM',base3(),async(p,s)=>{
  await p.j.getByLabel('Marcar todos').check();await p.j.locator('aside').getByText('2 clientes marcados').waitFor();await p.j.locator('aside').getByRole('button',{name:'Não respondeu'}).click();await p.j.getByRole('button',{name:'Desfazer'}).click();await p.waitForTimeout(7000);
  assert.equal(s.posts.length,0);assert.equal((await cad(p,'202')).n,2);await p.linha('Padaria').waitFor();
 });
 await test('Mudar a data, atrasadas para outro dia e respondeu',base3(),async(p,s)=>{
  await p.j.getByRole('button',{name:/^Passar para \d\d\/\d\d$/}).first().click();await p.rodape('Tudo gravado');
  assert.deepEqual(s.posts.map(x=>[x.r,x.id]),[['postpone_activity','201']]);assert.equal(pend(s.cards.get('201'))[0].due_at.slice(0,10),util(day(1)));assert.equal((await cad(p,'201')).n,1);
  await p.linha('Padaria').getByLabel(/Próximo contato/).fill(util(day(8)));await p.rodape(/data mudada/);await p.rodape('Tudo gravado');
  assert.equal(pend(s.cards.get('202'))[0].due_at.slice(0,10),util(day(8)));assert.equal((await cad(p,'202')).next,util(day(8)));
  await p.j.getByRole('button',{name:/^Próximos dias/}).click();await p.linha('Hotel Serra').getByRole('button',{name:'Respondeu',exact:true}).click();await p.waitForTimeout(6500);
  assert.equal((await cad(p,'203')).st,'respondeu');assert.equal(s.posts.length,2);await p.j.getByRole('button',{name:'Em conversa (1)'}).waitFor();
 });
 await test('Clicar numa tentativa, para frente e para trás; a leitura não desfaz o ajuste',base3(),async(p,s)=>{
  await p.linha('Padaria').getByRole('button',{name:/^1ª tentativa/}).click();await p.rodape('Tudo gravado');assert.equal((await cad(p,'202')).n,0);
  await p.j.getByRole('button',{name:'Atualizar'}).click();await p.waitForTimeout(500);await p.j.getByText(/Lido às/).waitFor({timeout:30000});assert.equal((await cad(p,'202')).n,0);
  await p.j.getByRole('button',{name:/^Próximos dias/}).click();await p.linha('Hotel Serra').getByRole('button',{name:/^6ª tentativa/}).click();await p.rodape('Tudo gravado');assert.equal((await cad(p,'203')).n,5);assert.match(s.posts.at(-1).notes,/levado para a tentativa 6\/6/);
 });
 await test('Vários marcados de uma vez e card fora da cadência',base3(),async(p,s)=>{
  s.on=()=>new Promise(r=>setTimeout(r,700)); // cada gravação leva um tempo parecido com o do CRM real, para dar para ver o andamento
  await p.j.getByLabel('Marcar todos').check();await p.j.locator('aside').getByText('2 clientes marcados').waitFor();await p.j.locator('aside').getByRole('button',{name:'Não respondeu'}).click();await p.rodape(/faltam 1/);await print(p,'3-gravando');await p.rodape('Tudo gravado');
  assert.deepEqual([(await cad(p,'201')).n,(await cad(p,'202')).n],[2,3]);assert.equal(s.posts.length,4);
  await p.j.getByRole('button',{name:/^Fora da cadência/}).click();await incluir(p,'Gráfica Azul');await p.rodape('Tudo gravado');const x=await cad(p,'204','1');assert.equal(x.c,'novo');assert.equal(x.n,0);assert.equal(x.next,util(day(1)));
 });
 await test('Proposta enviada troca de cadência; card sem compromisso ganha um',crm(card(202,'Padaria','2',2,day(0)),card(206,'Sem Data','2',1,'')),async(p,s)=>{
  await p.j.getByRole('button',{name:/^Todos \(/}).click();await p.linha('Padaria').locator('.nm').click();await p.j.locator('aside').getByRole('button',{name:'Proposta enviada'}).click();await p.rodape('Tudo gravado');
  assert.equal(s.posts[0].channel,'proposal');assert.equal((await cad(p,'202')).c,'proposta');assert.equal(pend(s.cards.get('202')).length,1);
  await p.linha('Sem Data').locator('.nm').click();await p.j.locator('aside').getByRole('button',{name:'Adiar 3 dias'}).click();await p.rodape('Tudo gravado');assert.equal(s.posts.at(-1).r,'save_interaction');assert.equal(pend(s.cards.get('206')).length,1);assert.equal((await cad(p,'206')).n,1);
 });
 await test('Resposta perdida ao salvar: relê e não repete a nota',base3(),async(p,s)=>{
  s.on=(r,k,i)=>i===1?'perdida':null;await p.linha('Padaria').getByRole('button',{name:'Não respondeu'}).click();await p.rodape('Tudo gravado');
  assert.deepEqual(s.posts.map(x=>x.r),['save_interaction','complete_activity']);assert.equal(pend(s.cards.get('202')).length,1);assert.equal((await cad(p,'202')).n,3);
 });
 await test('Sessão expira ao concluir: pausa, recarrega e termina sem repetir',base3(),async(p,s)=>{
  s.on=(r,k,i)=>i===2?419:null;await p.linha('Padaria').getByRole('button',{name:'Não respondeu'}).click();await p.j.getByRole('button',{name:'Recarregar e continuar'}).waitFor({timeout:60000});
  assert.equal((await cad(p,'202')).n,2);await p.j.getByRole('button',{name:'Recarregar e continuar'}).click();await p.rodape('Tudo gravado');
  assert.deepEqual(s.posts.map(x=>x.r),['save_interaction','complete_activity','complete_activity']);assert.equal((await cad(p,'202')).n,3);assert.equal(pend(s.cards.get('202')).length,1);
 });
 await test('Compromisso mudou no CRM antes de gravar: para e avisa, sem gravar',base3(),async(p,s)=>{
  await p.linha('Padaria').getByRole('button',{name:'Não respondeu'}).click();pend(s.cards.get('202'))[0].activity_id=99999;await p.rodape(/1 gravação com problema/);
  assert.equal(s.posts.length,0);await p.j.getByText(/mudou no CRM/).first().waitFor();await print(p,'4-problema');await p.j.getByRole('button',{name:'Descartar'}).click();await p.rodape('Tudo gravado');assert.equal((await cad(p,'202')).n,2);
 });
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
