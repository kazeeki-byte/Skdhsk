// node tests/perdidos.cjs · Perdidos em lote de ponta a ponta contra um CRM fictício. Sem acesso ao CRM.
// FILTRO=texto roda só um cenário; PRINTS=pasta salva as telas.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const jq=fs.readFileSync(process.env.JQUERY_PATH||require.resolve('jquery/dist/jquery.min.js'),'utf8');
const script=fs.readFileSync(path.join(__dirname,'..','sphubs-gerenciador.user.js'),'utf8');
const REASONS={1:'Preço',2:'Sem orçamento',3:'Fechou com concorrente',4:'Sem retorno',5:'Serviço não atendido',6:'Prazo',7:'Desistência',8:'Duplicidade',9:'Outro'};
const url='https://teste.invalid/admin/crm_kanban360/kanban?pipeline_id=1';
function crm(n,f=i=>({})){const cards=new Map();for(let i=1;i<=n;i++)cards.set(String(200+i),{id:200+i,owner:137,lock:3,status:'open',lost_at:null,reason:null,act:7000+i,due:'2026-12-01 09:00',last:'2026-12-01 08:00:00',...f(i)});return {cards,posts:[],loads:0,blocos:0,on:null,perm:true,reasons:REASONS};}
const card=c=>({id:c.id,pipeline_id:'1',stage_id:c.status==='lost'?'8':'1',stage_name:c.status==='lost'?'Perdido':'Novo Lead',owner_id:String(c.owner),status:c.status,won_at:null,lost_at:c.lost_at,loss_reason_snapshot:c.reason,loss_reason_other:c.other||null,closing_notes:c.note||null,lock_version:String(c.lock),amount:'1200.00',last_interaction_at:c.last,next_activity_id:c.act?String(c.act):null,next_due_at:c.act?c.due+':00':null});
async function open(browser,s){
 const p=await browser.newPage({timezoneId:'America/Sao_Paulo',viewport:{width:1300,height:1000}});p.setDefaultTimeout(8000);p.erros=[];p.avisos=[];p.aceita=true;p.on('pageerror',e=>p.erros.push(e.message));p.on('dialog',d=>{p.avisos.push(d.message());return p.aceita?d.accept():d.dismiss();});
 if(s.relogio)await p.clock.install({time:new Date(s.relogio)});
 await p.route('**/*',async r=>{
  const q=r.request(),u=new URL(q.url());if(q.isNavigationRequest())return r.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>'});
  if(u.pathname.endsWith('/kanban/cards-status')){s.blocos++;if(s.semBloco?.(s.blocos))return r.fulfill({status:500,json:{}});const ids=new URLSearchParams(q.postData()).getAll('opportunity_ids[]');
   return r.fulfill({json:{success:true,data:{changed:ids.map(k=>s.cards.get(k)).filter(c=>c?.owner===137).map(c=>({id:c.id,card:card(c)}))}}});}
  const m=u.pathname.match(/\/opportunity_center\/(bootstrap|load|mark_lost)\/(\d+)$/);if(!m)return r.abort();
  const c=s.cards.get(m[2]);if(m[1]!=='mark_lost'){s.loads++;return r.fulfill({json:{success:true,data:{html:'',bootstrap:{current_staff_id:137,staff:[{id:137,name:'Caio'},{id:24,name:'Thiago'}],timeline:{items:c.act?[{kind:'activity',activity_id:c.act,status:'overdue',due_at:c.due+':00',completed_at:null}]:[]},permissions:{mark_lost:s.perm},loss_reasons:Object.entries(s.reasons).map(([id,name])=>({id,name})),opportunity:c.owner===137?card(c):(({next_activity_id,next_due_at,...o})=>o)(card(c))}}}});}
  const f=Object.fromEntries(new URLSearchParams(q.postData()));assert.equal(q.method(),'POST');assert.equal(f.csrf_token_name,'ficticio');s.posts.push({id:m[2],f});
  const act=s.on?s.on(m[2],s.posts.length):null;if(typeof act==='number')return r.fulfill({status:act,json:{success:false}});
  if(act==='sumiu')return r.abort();if(act==='recusa')return r.fulfill({json:{success:false,message:'Sem permissão para este card.'}});if(act==='mentira')return r.fulfill({json:{success:true}});
  if(+f.lock_version!==c.lock)return r.fulfill({status:409,json:{success:false,error_code:'LOCK_CONFLICT'}});
  Object.assign(c,{status:'lost',lost_at:f.lost_date+' '+f.lost_time+':00',reason:act==='motivo'?'Prazo':REASONS[f.loss_reason_id],other:f.loss_reason_other,note:f.closing_notes,lock:c.lock+1,act:f.cancel_pending_activities==='1'?0:c.act});
  if(act==='perdida')return r.abort();
  return r.fulfill({json:{success:true,card:card(c)}});
 });
 const monta=async(cards=[...s.cards.values()])=>{await p.addScriptTag({content:jq});
 await p.evaluate(cs=>{localStorage.setItem('sphubs-silent-alerts-v058','off');localStorage.setItem('sphubs-interface-v1','{"mode":"antiga"}');localStorage.setItem('sphubs-monitor-auto-v1','off');window.app={user_id:'137'};window.csrfData={token_name:'csrf_token_name',hash:'ficticio'};window.CRM360_JS_BUILD='occ-kanban-no-dom-autopen-fix-20260828';
  window.crm360KanbanUpdateCard=(c,o)=>{document.querySelector('[data-opportunity-id="'+o.opportunityId+'"]')?.remove();};
  const b=jQuery('<div id="crm360-kanban-board"><div id="crm360-stage-1"></div></div>').appendTo('body').children();
  for(const c of cs)b.append('<div class="crm360-card crm360-kanban-card" data-opportunity-id="'+c.id+'"><a class="crm360-card-title crm360-kanban-card-title" data-crm360-open-opportunity="'+c.id+'">Empresa '+c.id+'</a><span class="crm360-card-task-signal"></span></div>');
  jQuery('body').on('click','a',()=>{window.abriu=true;});
 },cards);
 await p.addScriptTag({content:script});};
 await p.goto(url);await monta();p.recarregar=async()=>{await p.reload();await monta([...s.cards.values()].filter(c=>c.status==='open'));};p.painel=p.locator('#sphubs-carteira-v02');return p;
}
// Perdas que entraram nos números de quem usa (banco de eventos do navegador).
const perdasMinhas=p=>p.evaluate(()=>new Promise((ok,no)=>{const r=indexedDB.open('sphubs-eventos');r.onerror=()=>no(r.error);r.onsuccess=()=>{const q=r.result.transaction('eventos').objectStore('eventos').getAll();q.onsuccess=()=>{r.result.close();ok(q.result.filter(e=>['oportunidade_perdida','motivo_perda_identificado'].includes(e.eventType)).map(e=>String(e.opportunityId)));};};}));
const log=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('sphubs-saneamento-journal-v050')||'{}'));
async function conferir(p,{motivo='4',nota='',espera=true}={}){
 const x=p.painel;await x.getByText('Abrir',{exact:true}).click();await x.getByRole('button',{name:/^Mais/}).first().click();await x.getByRole('button',{name:'Carteira',exact:true}).click();
 await x.getByText('Ativar seleção no Kanban',{exact:true}).click();const cs=p.getByLabel(/Marcar oportunidade \d+ no SPHubs/);for(let i=0,n=await cs.count();i<n;i++)await cs.nth(i).check();
 await x.getByText('Enviar para perdidos',{exact:true}).click();await x.locator('#pl-reason').selectOption(motivo);if(nota)await x.getByLabel(/^Observação \(opcional/).fill(nota);
 await x.getByText('Conferir a lista (sem gravar)',{exact:true}).click();if(espera)await x.getByText(/para perder( \(.*?\))? ·/).waitFor({timeout:30000});
}
const executar=(p,n)=>p.painel.getByText(n===1?'Marcar 1 card como perdido':'Marcar '+n+' cards como perdidos',{exact:true}).click();
const fim=(p,t=90000)=>p.painel.getByText(/Lote de perdidos (finalizado|parado)/).first().waitFor({timeout:t});
(async()=>{
 const browser=await chromium.launch(),fila=[];let n=0;
 const test=(...a)=>fila.push(a);
 async function roda(name,s,fn){if(process.env.FILTRO&&!new RegExp(process.env.FILTRO,'i').test(name))return;const p=await open(browser,s),t=Date.now();
  try{await fn(p,s);assert.deepEqual(p.erros,[]);assert.ok(!await p.evaluate(()=>window.abriu),'abriu card');console.log(++n,name,'('+Math.round((Date.now()-t)/1000)+' s)');}
  catch(e){console.error('FALHOU',name,p.erros,'\n',await p.evaluate(()=>document.querySelector('#sphubs-carteira-v02')?.shadowRoot.querySelector('.panel')?.innerText.slice(0,1800)).catch(()=>''),'\nposts',s.posts.length,JSON.stringify(await log(p).catch(()=>'')).slice(0,1500));throw e;}
  finally{await p.close();}}
 const foto=async(p,nome)=>{if(process.env.PRINTS)await p.screenshot({path:process.env.PRINTS+'/'+nome+'.png'});};
 test('20 cards: um motivo, confirma uma vez e confere no servidor',crm(20),async(p,s)=>{
  await conferir(p,{nota:'Sem resposta desde novembro'});assert.equal(s.posts.length,0);assert.equal(s.loads,1);
  await executar(p,20);await fim(p);await p.painel.getByText(/20 de 20 confirmados/).first().waitFor();
  assert.equal(p.avisos.length,1);assert.match(p.avisos[0],/20 cards como PERDIDOS[\s\S]*Sem retorno: 20[\s\S]*serão encerradas/);
  assert.equal(s.posts.length,20);assert.equal(s.loads,1);const f=s.posts[0].f;
  assert.equal(f.loss_reason_id,'4');assert.equal(f.loss_notes,'Sem resposta desde novembro');assert.equal(f.closing_notes,f.loss_notes);assert.equal(f.lock_version,'3');assert.equal(f.closed_owner_id,'137');assert.equal(f.cancel_pending_activities,'1');assert.ok(f.idempotency_key);
  assert.equal(new Set(s.posts.map(x=>x.f.idempotency_key)).size,20);
  for(const c of s.cards.values()){assert.equal(c.status,'lost');assert.equal(c.reason,'Sem retorno');}
  assert.ok((await log(p)).items.every(i=>i.status==='done'));await p.painel.getByText('0 marcados no Kanban',{exact:true}).last().waitFor();
 });
 test('Motivo trocado em dois cards, e Outro exige descrição',crm(4),async(p,s)=>{
  await conferir(p);const x=p.painel;await x.locator('[data-pl-reason="202"]').selectOption('1');await x.locator('[data-pl-reason="203"]').selectOption('9');
  await x.getByText(/1 sem motivo completo/).waitFor();assert.ok(await x.getByText('Marcar 4 cards como perdidos',{exact:true}).isDisabled());
  await x.locator('.sanItem').filter({hasText:'#203'}).getByLabel('Descreva o motivo').fill('Empresa baixada');await foto(p,'1-conferencia');
  await executar(p,4);await fim(p);const by=Object.fromEntries(s.posts.map(v=>[v.id,v.f]));
  assert.deepEqual(['201','202','203','204'].map(k=>by[k].loss_reason_id),['4','1','9','4']);assert.equal(by['203'].loss_reason_other,'Empresa baixada');assert.equal(by['202'].loss_reason_other,'');assert.match(p.avisos[0],/Sem retorno: 2\nPreço: 1\nOutro \(Empresa baixada\): 1/);await foto(p,'2-resultado');
 });
 test('Cancelar a confirmação não grava nada',crm(2),async(p,s)=>{await conferir(p);p.aceita=false;await executar(p,2);await p.waitForTimeout(500);assert.equal(s.posts.length,0);assert.ok((await log(p)).items===undefined);});
 test('Card fechado, de outro fechado e desmarcado ficam fora',crm(4,i=>i===1?{owner:24,status:'lost',lost_at:'2026-12-01 10:00:00'}:i===2?{status:'lost',lost_at:'2026-12-01 10:00:00'}:{}),async(p,s)=>{
  await conferir(p);await p.painel.getByText(/2 para perder · 2 bloqueados/).waitFor();await p.painel.getByLabel('Incluir 204 nos perdidos').uncheck();await executar(p,1);await fim(p);assert.deepEqual(s.posts.map(x=>x.id),['203']);
 });
 test('Outros: grava sem assumir, mantém o responsável e fica fora dos meus números',crm(20,i=>i<=17?{owner:i===17?31:24}:{}),async(p,s)=>{
  await conferir(p);await p.painel.getByText(/20 para perder \(17 de outros responsáveis\) · 0 bloqueados/).waitFor();await p.painel.getByText(/Responsável: Thiago/).first().waitFor();await p.painel.getByText(/Responsável: nº 31/).waitFor();await foto(p,'3-outros');
  await executar(p,20);await fim(p);await p.painel.getByText(/20 de 20 confirmados/).first().waitFor();assert.match(p.avisos[0],/De outros responsáveis: 17/);
  const by=Object.fromEntries(s.posts.map(v=>[v.id,v.f]));assert.equal(s.posts.length,20);assert.equal(by['201'].closed_owner_id,'24');assert.equal(by['217'].closed_owner_id,'');assert.equal(by['220'].closed_owner_id,'137');
  const perdas=await perdasMinhas(p);
  assert.deepEqual([...new Set(perdas)].sort(),['218','219','220']);
  assert.equal(s.cards.get('201').owner,24);assert.ok([...s.cards.values()].every(c=>c.status==='lost'));
 });
 test('Outros: CRM recusa com 403, pula os de outros e segue com os meus',crm(6,i=>i<=4?{owner:24}:{}),async(p,s)=>{
  s.on=k=>+k<=204?403:null;await conferir(p);await executar(p,6);await fim(p);await p.painel.getByText(/Lote de perdidos finalizado.*2 de 6 confirmados.*4 pulados/).first().waitFor();assert.deepEqual(s.posts.map(x=>x.id),['201','205','206']);await p.painel.getByText(/não deixa sua conta perder card de outro responsável/).last().waitFor();
 });
 test('Outros: card mudou depois da conferência é pulado',crm(3,()=>({owner:24})),async(p,s)=>{await conferir(p);s.cards.get('202').lock=4;await executar(p,3);await fim(p);await p.painel.getByText(/2 de 3 confirmados.*1 pulados/).first().waitFor();assert.ok(!s.posts.some(x=>x.id==='202'));});
 test('Card mudou depois da conferência: pulado',crm(3),async(p,s)=>{
  await conferir(p);s.cards.get('202').last='2026-12-22 15:00:00';await executar(p,3);await fim(p);await p.painel.getByText(/2 de 3 confirmados.*1 pulados/).first().waitFor();assert.ok(!s.posts.some(x=>x.id==='202'));
 });
 test('Resposta perdida: relê, conta como feito e não reenvia',crm(3),async(p,s)=>{s.on=(k,i)=>i===2?'perdida':null;await conferir(p);await executar(p,3);await fim(p);await p.painel.getByText(/3 de 3 confirmados/).first().waitFor();assert.equal(s.posts.length,3);});
 test('Recusa e conflito de versão: pula com o motivo e segue',crm(4),async(p,s)=>{
  s.on=k=>k==='202'?'recusa':k==='203'?409:null;await conferir(p);await executar(p,4);await fim(p);await p.painel.getByText(/2 de 4 confirmados.*2 pulados/).first().waitFor();await p.painel.getByText(/Sem permissão para este card/).last().waitFor();assert.equal(s.posts.length,4);
 });
 test('CRM diz que gravou e não gravou: fica sem confirmação, não repete e dá para conferir de novo',crm(3),async(p,s)=>{
  s.on=()=>'mentira';await conferir(p);await executar(p,3);await fim(p);assert.equal(s.posts.length,3);assert.ok((await log(p)).items.every(i=>i.status==='uncertain'));
  s.cards.get('201').status='lost';s.cards.get('201').lost_at='2026-12-22 17:00:00';s.cards.get('201').reason='Sem retorno';
  await p.painel.getByText('Conferir de novo no CRM',{exact:true}).click();await p.painel.getByText(/2 ainda sem confirmação/).first().waitFor({timeout:30000});assert.equal((await log(p)).items[0].status,'done');assert.equal(s.posts.length,3);
 });
 test('Outros: sem confirmação e conferida só depois do F5, continua fora dos meus números',crm(2,i=>i===1?{owner:24}:{}),async(p,s)=>{
  s.on=()=>'mentira';await conferir(p);await executar(p,2);await fim(p);assert.ok((await log(p)).items.every(i=>i.status==='uncertain'));
  for(const k of ['201','202'])Object.assign(s.cards.get(k),{status:'lost',lost_at:'2026-12-22 17:00:00',reason:'Sem retorno'});
  await p.recarregar();const x=p.painel;await x.getByText('Abrir',{exact:true}).click();await x.getByRole('button',{name:/^Mais/}).first().click();await x.getByRole('button',{name:'Lote',exact:true}).click();await x.getByText('Perdidos',{exact:true}).click();
  await x.getByText('Conferir de novo no CRM',{exact:true}).click();await x.getByText(/Conferido no CRM/).first().waitFor({timeout:30000});assert.deepEqual((await log(p)).items.map(i=>i.status),['done','done']);
  await p.waitForTimeout(500);assert.deepEqual([...new Set(await perdasMinhas(p))],['202']);assert.equal(s.posts.length,2);
 });
 test('Motivo gravado diferente do pedido: aponta o card',crm(1),async(p,s)=>{s.on=()=>'motivo';await conferir(p);await executar(p,1);await fim(p);await p.painel.getByText(/perdido, mas com outro motivo/).last().waitFor();});
 test('Sessão expira no meio: para e deixa o resto não iniciado',crm(5),async(p,s)=>{
  s.on=(k,i)=>i===3?419:null;await conferir(p);await executar(p,5);await fim(p);assert.equal(s.posts.length,3);const st=(await log(p)).items.map(i=>i.status);assert.equal(st[2],'uncertain');assert.deepEqual(st.slice(3),['pending','pending']);
 });
 test('Sem leitura em bloco nada é enviado',Object.assign(crm(2),{semBloco:i=>i>1}),async(p,s)=>{await conferir(p);await executar(p,2);await fim(p);assert.equal(s.posts.length,0);});
 test('Sem permissão ou lista de motivos diferente: não libera',Object.assign(crm(2),{reasons:{...REASONS,4:'Outro nome'}}),async(p,s)=>{await conferir(p,{espera:false});await p.painel.getByText(/lista de motivos do CRM mudou/).first().waitFor();assert.ok(await p.painel.getByText('Marcar como perdidos',{exact:true}).isDisabled());assert.equal(s.posts.length,0);});
 test('Depois das 21h a data continua a de hoje; tarefas podem ficar abertas',Object.assign(crm(1),{relogio:'2026-12-22T22:30:00-03:00'}),async(p,s)=>{
  await conferir(p);await p.painel.getByLabel(/Encerrar as tarefas abertas/).uncheck();await executar(p,1);await fim(p);assert.equal(s.posts[0].f.lost_date,'2026-12-22');assert.match(s.posts[0].f.lost_time,/^22:3\d$/);assert.equal(s.posts[0].f.cancel_pending_activities,'0');
 });
 test('Aba fora da tela continua; Parar encerra depois do card e confere os enviados',crm(12),async(p,s)=>{
  await conferir(p);await p.evaluate(()=>{Object.defineProperty(document,'hidden',{get:()=>true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));});
  s.on=(k,i)=>{if(i===4)p.painel.getByText('Parar perdidos',{exact:true}).click();return null;};await executar(p,12);await fim(p);
  const st=(await log(p)).items.map(i=>i.status),d=st.filter(x=>x==='done').length;assert.ok(d>=4&&d<12,'feitos '+d);assert.equal(d+st.filter(x=>x==='pending').length,12);assert.equal(s.posts.length,d);
 });
 // Cada cenário tem sua página e seu CRM: rodam 3 por vez.
 await Promise.all([1,2,3].map(async()=>{while(fila.length)await roda(...fila.shift());}));
 await browser.close();console.log('perdidos: '+n+' cenários aprovados');
})().catch(e=>{console.error(e);process.exit(1);});
