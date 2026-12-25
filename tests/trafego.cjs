// node tests/trafego.cjs · a proteção de tráfego e os pedidos ao CRM em várias abas, num relógio simulado. Sem navegador e sem acesso ao CRM.
const assert=require('node:assert/strict'),{world,aba}=require('./simulador.cjs');
const C='/admin/crm_kanban360/opportunity_center/',AUTO='/admin/crm_kanban360/kanban/new_opportunities',STATUS='/admin/crm_kanban360/kanban/cards-status',PAGE='/admin/crm_kanban360/opportunities?page=1';
let n=0;
async function test(name,fn,ms){if(process.env.FILTRO&&!new RegExp(process.env.FILTRO,'i').test(name))return;const env=world(ms);await fn(env);console.log(++n,name);}
// Roda uma promessa no relógio simulado e devolve {ms, valor ou erro}.
async function vai(env,p,ate=600000){const a=env.clock.ms,r={};p.then(v=>{r.fim=1;r.valor=v;},e=>{r.fim=1;r.erro=e;});assert.ok(await env.clock.run(ate,()=>r.fim),'não terminou em '+ate/1000+' s');r.ms=env.clock.ms-a;return r;}
const grava=t=>t.crmPost(C+'postpone_activity/1',{activity_id:'5'});
(async()=>{
 await test('Um pedido por vez entre abas, com 125 ms entre um início e outro',async env=>{
  const a=aba(env,'A'),b=aba(env,'B');await vai(env,Promise.all([a.readFinancialJSON(PAGE),b.readFinancialJSON(PAGE),a.readFinancialJSON(PAGE)]));
  assert.deepEqual(env.server.log.map(r=>r.at),[0,60+65,250]);for(let i=1;i<3;i++)assert.ok(env.server.log[i].at>=env.server.log[i-1].end);
 },60);
 await test('Consulta do CRM de 4 s não liga o modo lento; uma de 16 s liga',async env=>{
  const a=aba(env);env.server.rule=r=>r.path===STATUS?{ms:env.lenta||4000}:null;
  await vai(env,a.crm(STATUS,'POST'));assert.equal(a.traffic.snapshot().state,'Normal');
  env.lenta=16000;await vai(env,a.crm(STATUS,'POST'));assert.equal(a.traffic.slow('auto'),true);assert.equal(a.traffic.slow('proof'),false,'a lentidão das consultas automáticas não atrasa gravação');
 });
 await test('Erro 500 repetido nas consultas automáticas do CRM não para as gravações',async env=>{
  const a=aba(env);env.server.rule=r=>r.path===AUTO?{status:500,ms:50}:null;
  for(let i=0;i<4;i++){await vai(env,a.crm(AUTO));await env.clock.run(5000);}
  assert.equal(a.traffic.paused('proof'),false);assert.equal(a.traffic.paused('auto'),true);
  const r=await vai(env,grava(a));assert.equal(r.valor.reply,'ok');assert.ok(r.ms<1000);
 });
 await test('Erro 500 numa leitura pausa as leituras só na segunda vez em um minuto, e não para as gravações',async env=>{
  const a=aba(env);env.server.rule=r=>r.path===PAGE?{status:500,ms:50}:null;
  assert.match((await vai(env,a.readFinancialJSON(PAGE))).erro.message,/Código 500/);assert.equal(a.traffic.paused('batch'),false);
  await vai(env,a.readFinancialJSON(PAGE));assert.equal(a.traffic.paused('batch'),true);assert.equal(a.traffic.paused('proof'),false);
  await env.clock.run(61000);assert.equal(a.traffic.paused('batch'),false);
 });
 await test('429 pausa todas as abas pelo tempo que o CRM pedir',async env=>{
  const a=aba(env,'A'),b=aba(env,'B');env.server.rule=r=>r.path===AUTO?{status:429,ms:50,headers:{'Retry-After':'90'}}:null;
  await vai(env,a.crm(AUTO));assert.equal(b.traffic.paused('proof'),true);assert.ok((await vai(env,grava(b))).erro.held);
  await env.clock.run(85000);assert.equal(b.traffic.paused('proof'),true);await env.clock.run(6000);assert.equal(b.traffic.paused('proof'),false);
 });
 await test('Uma recusa 403 não para nada; três do Gerenciador em um minuto pausam tudo',async env=>{
  const a=aba(env),url='/admin/crm_kanban360/semperm';env.server.rule=r=>/semperm/.test(r.path)?{status:403,ms:50}:null;
  await vai(env,a.readFinancialJSON(url,{},'proof'));assert.equal(a.traffic.paused('proof'),false);
  for(let i=2;i<4;i++){await env.clock.run(10000);await vai(env,a.readFinancialJSON(url,{},'proof'));}
  assert.equal(a.traffic.paused('proof'),true);assert.equal(a.traffic.snapshot().deniedRecent.length,3);
 });
 await test('Recusa 403 do que o próprio CRM pede não conta: as gravações seguem',async env=>{
  const a=aba(env);env.server.rule=r=>/semperm/.test(r.path)||r.path===AUTO?{status:403,ms:50}:null;
  for(let i=0;i<6;i++){await vai(env,a.crm(i%2?AUTO:'/admin/crm_kanban360/semperm'));await env.clock.run(4000);}
  assert.equal(a.traffic.paused('proof'),false);assert.equal(a.traffic.paused('all'),false);assert.equal((await vai(env,grava(a))).valor.reply,'ok');
 });
 await test('Aba velha com a sessão vencida não derruba a aba aberta depois dela',async env=>{
  const velha=aba(env,'velha');env.server.rule=r=>r.who==='CRM-velha'?{status:419,ms:50}:null;
  await env.clock.run(60000);const nova=aba(env,'nova');
  for(let i=0;i<3;i++){await env.clock.run(30000);await vai(env,velha.crm(STATUS,'POST'));assert.equal(velha.traffic.snapshot().reload,419);assert.equal(nova.traffic.snapshot().reload,0);}
  assert.equal((await vai(env,grava(nova))).valor.reply,'ok');assert.match((await vai(env,grava(velha))).erro.message,/Recarregue a página/);
 });
 await test('Sessão vencida na aba nova vale também para as mais antigas, e recarregar libera',async env=>{
  const velha=aba(env,'velha');await env.clock.run(1000);const nova=aba(env,'nova');env.server.rule=r=>r.who==='CRM-nova'?{status:419,ms:50}:null;
  await vai(env,nova.crm(STATUS,'POST'));assert.equal(velha.traffic.snapshot().reload,419);assert.equal(nova.traffic.snapshot().reload,419);
  await env.clock.run(1000);assert.equal(aba(env,'recarregada').traffic.snapshot().reload,0);
 });
 await test('Leitura de fundo em outra aba dá a vez à gravação',async env=>{
  const a=aba(env,'A'),b=aba(env,'B');let lidas=0,parar=false;
  (async()=>{while(!parar){await b.readFinancialJSON(PAGE);lidas++;}})();await env.clock.run(3000);
  const antes=env.server.log.length,r=await vai(env,a.traffic.first(async()=>{for(let i=0;i<5;i++)await grava(a);}));parar=true;
  const meio=env.server.log.slice(antes).filter(x=>x.who==='B');assert.ok(meio.length<=1,'no máximo a que já estava saindo: '+meio.length);assert.ok(r.ms<3200,'cinco gravações em '+r.ms+' ms');assert.ok(lidas>3);
 });
 await test('A prioridade acaba sozinha se a aba que grava for fechada, e tem teto de 30 s',async env=>{
  const a=aba(env,'A'),b=aba(env,'B');a.traffic.first(()=>new Promise(()=>{}));
  const r=await vai(env,b.readFinancialJSON(PAGE));assert.ok(r.ms>7000&&r.ms<9000,'marca vence em 8 s: '+r.ms);
  let fim=false;const renova=env.clock.every(()=>{if(!fim)a.traffic.first(async()=>{});},2000);
  a.traffic.first(()=>new Promise(()=>{}));const t=await vai(env,a.readFinancialJSON(PAGE));fim=true;env.clock.clear(renova);assert.ok(t.ms>=30000&&t.ms<32000,'teto: '+t.ms);
 });
 await test('Página do CRM que não responde solta a vez em 25 s, e a gravação de outra aba segue',async env=>{
  const a=aba(env,'A'),b=aba(env,'B');env.server.rule=r=>r.path===PAGE?{hang:true}:null;
  const presa=b.readPage(PAGE).catch(e=>e);await env.clock.run(500);
  const r=await vai(env,grava(a));assert.equal(r.valor.reply,'ok');assert.ok(r.ms>24000&&r.ms<26000,'esperou '+r.ms);assert.ok((await presa).transient);
 });
 await test('Gravação sem resposta: dá como perdida em 60 s e não envia de novo',async env=>{
  const a=aba(env);env.server.rule=r=>r.method==='POST'?{hang:true}:null;
  const r=await vai(env,grava(a));assert.equal(r.valor.reply,'lost');assert.equal(r.ms,60000);assert.equal(env.server.log.length,1);
 });
 await test('Card pela rota leve; se o CRM não tiver mais a rota, passa para a antiga e não tenta de novo',async env=>{
  const a=aba(env),boot={bootstrap:{current_staff_id:137,opportunity:{id:7,pipeline_id:1}}};env.server.rule=r=>r.path.startsWith(C)?{body:{success:true,data:boot}}:null;
  await vai(env,a.crmCard('7','1'));assert.deepEqual(env.server.log.map(r=>r.path),[C+'bootstrap/7']);
  env.server.rule=r=>r.path.startsWith(C+'bootstrap')?{status:404}:{body:{success:true,data:boot}};env.server.log.length=0;
  assert.equal((await vai(env,a.crmCard('7','1'))).valor.opportunity.id,7);await vai(env,a.crmCard('7','1'));
  assert.deepEqual(env.server.log.map(r=>r.path),[C+'bootstrap/7',C+'load/7',C+'load/7']);assert.equal(a.rota(),'load');
 });
 await test('Parte que falta na rota leve: confere uma vez na antiga e lembra se é o card ou a rota',async env=>{
  const a=aba(env),leve={opportunity:{id:7}},cheia={...leve,rnv_panel:{contract_id:1}};let load=leve;
  env.server.rule=r=>({body:{success:true,data:{bootstrap:r.path.includes('/bootstrap/')?leve:load}}});const rotas=()=>env.server.log.splice(0).map(r=>r.path.slice(C.length));
  await vai(env,a.crmCardJSON('7',{},'batch',['rnv_panel']));assert.deepEqual(rotas(),['bootstrap/7','load/7']); // o card não tem contrato em nenhuma das duas
  await vai(env,a.crmCardJSON('8',{},'batch',['rnv_panel']));assert.deepEqual(rotas(),['bootstrap/8']);
  const b=aba(env,'B');load=cheia;await vai(env,b.crmCardJSON('7',{},'batch',['rnv_panel']));rotas();
  await vai(env,b.crmCardJSON('8',{},'batch',['rnv_panel']));assert.deepEqual(rotas(),['load/8']); // a rota leve deste CRM não traz o contrato
 });
 await test('Usuário, card ou funil diferente do esperado: não aceita a leitura',async env=>{
  const a=aba(env);let o={id:7,pipeline_id:1},eu=137;env.server.rule=()=>({body:{success:true,data:{bootstrap:{current_staff_id:eu,opportunity:o}}}});
  assert.equal((await vai(env,a.crmCard('7','1'))).valor.opportunity.id,7);assert.match((await vai(env,a.crmCard('7','2'))).erro.message,/Confirme o usuário/);
  eu=1;assert.match((await vai(env,a.crmCard('7','1'))).erro.message,/Confirme o usuário/);eu=137;o={id:8,pipeline_id:1};assert.match((await vai(env,a.crmCard('7','1'))).erro.message,/Confirme o usuário/);
 });
 console.log('trafego: '+n+' testes aprovados');
})().catch(e=>{console.error(e);process.exit(1);});
