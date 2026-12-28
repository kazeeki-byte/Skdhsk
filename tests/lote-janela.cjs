// node tests/lote-janela.cjs · Lotes da interface nova: leitura em bloco antes e depois, sem reler card por card. CRM fictício, nomes inventados.
// FILTRO=texto roda só os cenários com esse texto.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),{day,util,card,crm,pend,porFora,nativo,open,aba}=require('./crm-ficticio.cjs');
const muitos=(n,f=()=>({}))=>Array.from({length:n},(_,i)=>card(300+i,'Empresa '+(300+i),'1',i%2,day(-3),f(i))); // metade com tentativa feita, metade sem contato
const conta=(s,de=0)=>s.log.slice(de).filter(x=>!x.auto).reduce((o,x)=>({...o,[x.rota]:(o[x.rota]||0)+1}),{});
const jobs=p=>p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('sphubs-janela-pedido-')).map(k=>JSON.parse(localStorage.getItem(k))));
// Espera só o envio, sem esperar a conferência.
const enviou=async(s,q)=>{for(let t=0;t<600&&s.posts.length<q;t++)await new Promise(z=>setTimeout(z,50));assert.ok(s.posts.length>=q,'enviou '+s.posts.length+' de '+q);};
(async()=>{
 const browser=await chromium.launch();let n=0,ruim=0;
 async function test(name,o,fn){
  if(process.env.FILTRO&&!new RegExp(process.env.FILTRO,'i').test(name))return;const s=o.s,t=Date.now();let p;
  try{p=await open(browser,s,o);await fn(p,s);assert.deepEqual(p.erros,[]);assert.equal(p.dialogos,0,'nenhuma confirmação do navegador');console.log(++n,name,'('+Math.round((Date.now()-t)/1000)+' s)');}
  catch(e){ruim++;console.error('FALHOU',name,p?.erros,'\n',e.stack.slice(0,900),'\n',await p?.evaluate(()=>document.querySelector('#sphubs-interface-v1')?.shadowRoot.querySelector('.tool')?.innerText.slice(0,900)).catch(()=>''),'\n',JSON.stringify(conta(s)));}
  finally{await p?.context().close();}
 }
 const marca=async(p,ids)=>{for(const k of ids)await p.getByLabel('Marcar oportunidade '+k+' no SPHubs').evaluate(e=>e.click());};
 const ids=(a,b)=>Array.from({length:b-a},(_,i)=>String(a+i));
 const reagendar=async(p,q,d=9)=>{await p.b(/^Reagendar/).click();await p.ficha.getByLabel('Outra data').fill(day(d));await p.ficha.getByRole('button',{name:new RegExp('^Reagendar '+q+' para')}).click();};

 await test('Reagendar 12: um bloco antes, um depois, e nenhum card relido um por um',{s:crm(muitos(12))},async(p,s)=>{
  await marca(p,ids(300,312));const de=s.log.length;await reagendar(p,12);await p.t('Gravado no CRM: 12 clientes.');
  const c=conta(s,de);assert.equal(c.postpone_activity,12);assert.equal(c['cards-status'],2,JSON.stringify(c));assert.ok((c.bootstrap||0)<=6,'só os que a janela não conhecia por dentro: '+JSON.stringify(c));assert.equal(c.load||0,0);
  for(const k of ids(300,312))assert.equal(pend(s.cards.get(k))[0].due_at.slice(0,10),util(day(9)));assert.equal((await jobs(p)).length,0);
  // O que a janela guardou é o que o CRM tem: a próxima leitura não abre nenhum card.
  const h=s.historicos||0;await p.b('Atualizar').click();await p.waitForTimeout(400);await p.lido();await p.waitForTimeout(700);assert.equal((s.historicos||0)-h,0);assert.equal(await p.b(/compromissos? atrasados?/).count(),0);
 });
 await test('Um segundo lote com os mesmos cards também usa o bloco',{s:crm(muitos(10))},async(p,s)=>{
  await marca(p,ids(300,310));await reagendar(p,10);await p.t('Gravado no CRM: 10 clientes.');await p.t(/^10 clientes marcados$/);const de=s.log.length;
  await p.b(/^Mudar etapa/).click();await p.ficha.getByRole('button',{name:'Quente'}).click();await p.ficha.getByRole('button',{name:/^Mover 10/}).click();await p.gravou(20);await p.waitForFunction(()=>!Object.keys(localStorage).some(k=>k.startsWith('sphubs-janela-pedido-')),null,{timeout:20000});
  const c=conta(s,de);assert.equal(c.move_stage,10);assert.equal(c['cards-status'],2,JSON.stringify(c));assert.equal(c.load,1,'um card lido por inteiro, os outros pelo bloco: '+JSON.stringify(c));for(const k of ids(300,310))assert.equal(s.cards.get(k).stage,2);
 });
 await test('Perdidos em lote: conferidos juntos, com o motivo, e somem da lista',{s:crm(muitos(8))},async(p,s)=>{
  await marca(p,ids(300,308));const de=s.log.length;await p.b(/^Perdido/).click();await p.ficha.getByRole('button',{name:'Sem retorno'}).click();await p.ficha.getByRole('button',{name:/^Marcar 8/}).click();await p.t('Gravado no CRM: 8 clientes.');
  const c=conta(s,de);assert.equal(c.mark_lost,8);assert.equal(c['cards-status'],2,JSON.stringify(c));assert.ok((c.bootstrap||0)<=1,JSON.stringify(c));for(const k of ids(300,308))assert.equal(s.cards.get(k).status,'lost');
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('sphubs-perdas-v1')||'{"x":1}')!==null),true);await p.aba('Clientes');await p.t(/^Nenhum cliente|0 clientes/);
 });
 // O Kanban mostra só uma parte dos cards de cada etapa, mas o total do topo já conta todos.
 const foraDoQuadro=(p,ks)=>p.evaluate(ks=>ks.forEach(k=>document.querySelector('.crm360-card[data-opportunity-id="'+k+'"]').remove()),ks),quadro=p=>p.evaluate(()=>({somados:window.somados,cards:[...document.querySelectorAll('.crm360-card')].map(e=>e.dataset.opportunityId),novos:document.querySelectorAll('[data-atualizado]').length}));
 await test('Reagendar card que o Kanban não carregou não muda o total do topo',{s:crm(muitos(8))},async(p,s)=>{
  await marca(p,ids(300,308));await foraDoQuadro(p,ids(300,303));await reagendar(p,8);await p.t('Gravado no CRM: 8 clientes.');assert.equal(s.posts.length,8);
  const q=await quadro(p);assert.equal(q.somados,0,'o total subiu '+q.somados);assert.deepEqual(q.cards,ids(303,308));assert.equal(q.novos,5,'os que estão na tela continuam sendo atualizados');
 });
 await test('Perder card que o Kanban não carregou não o põe no quadro',{s:crm(muitos(6))},async(p,s)=>{
  await marca(p,ids(300,306));await foraDoQuadro(p,ids(300,302));await p.b(/^Perdido/).click();await p.ficha.getByRole('button',{name:'Sem retorno'}).click();await p.ficha.getByRole('button',{name:/^Marcar 6/}).click();await p.t('Gravado no CRM: 6 clientes.');
  const q=await quadro(p);assert.equal(q.somados,0,'o total subiu '+q.somados);assert.deepEqual(q.cards,[]);
 });
 await test('Card que o bloco ainda mostra como antes é relido sozinho e não é gravado de novo',{s:crm(muitos(8))},async(p,s)=>{
  const antes=s.cards.get('303').acts[0].due_at;let vez=0;s.bloco=c=>String(c.id)==='303'&&s.posts.some(x=>x.id==='303')&&++vez?{...c,next_due_at:antes}:c;
  await marca(p,ids(300,308));await reagendar(p,8);await p.t('Gravado no CRM: 8 clientes.');assert.equal(vez,1);assert.equal(s.posts.length,8);assert.equal((await jobs(p)).length,0);assert.equal(pend(s.cards.get('303'))[0].due_at.slice(0,10),util(day(9)));
 });
 await test('O CRM diz que salvou e não salvou: o card fica à vista, sem dar como gravado',{s:crm(muitos(6))},async(p,s)=>{
  s.on=(r,k)=>k==='302'?'fingiu':null;await marca(p,ids(300,306));await reagendar(p,6);await enviou(s,6);await p.t(/na fila|Conferindo/);await p.waitForTimeout(2500);
  const j=await jobs(p);assert.deepEqual(j.map(x=>x.id),['302']);assert.equal(s.posts.length,6);assert.ok(j[0].sent>0);assert.equal(pend(s.cards.get('302'))[0].due_at.slice(0,10),day(-3));
 });
 await test('Fechar no meio da conferência: ao voltar, confere e não grava de novo',{s:crm(muitos(9))},async(p,s)=>{
  let solta;const presa=new Promise(z=>solta=z);s.espera=r=>r==='cards-status'&&s.posts.length===9?presa:null;
  await marca(p,ids(300,309));await reagendar(p,9);await enviou(s,9);await p.t(/^Conferindo 9 gravações/);s.espera=null;await p.recarregar();solta();
  await p.waitForFunction(()=>!Object.keys(localStorage).some(k=>k.startsWith('sphubs-janela-pedido-')),null,{timeout:40000});assert.equal(s.posts.length,9);for(const k of ids(300,309))assert.equal(pend(s.cards.get(k))[0].due_at.slice(0,10),util(day(9)));
 });
 await test('Um cliente só passa na frente do lote',{s:crm([...muitos(10),card(201,'Clínica Vale Verde','1',1,day(-2))],{atraso:350})},async(p,s)=>{
  await marca(p,ids(300,310));await p.aba('Cadência');await reagendar(p,10);await enviou(s,2);await p.linha('Clínica Vale Verde').getByRole('button',{name:'Não respondeu'}).click();
  await enviou(s,12);const pos=s.posts.findIndex(x=>x.id==='201');assert.ok(pos>0&&pos<=5,'entrou na posição '+pos+' de '+s.posts.length);assert.equal(s.posts.filter(x=>x.id==='201').length,2);
 });
 await test('Desfazer durante a leitura adiantada: nada é gravado e a leitura para',{s:crm(muitos(20))},async(p,s)=>{
  await marca(p,ids(300,320));await reagendar(p,20);await p.waitForTimeout(700);await p.b('Desfazer').click();await p.t('Desfeito');await p.waitForTimeout(400);const de=s.log.length;await p.waitForTimeout(2500);
  assert.equal(s.posts.length,0);assert.ok(s.log.length-de<=1,'continuou lendo: '+(s.log.length-de));
 });
 // O lote decide com uma leitura feita segundos antes. Quem mexe no card nesse meio-tempo não pode ser atropelado.
 const sobrou=p=>p.waitForFunction(()=>Object.keys(localStorage).filter(k=>k.startsWith('sphubs-janela-pedido-')).every(k=>JSON.parse(localStorage.getItem(k)).st==='erro'),null,{timeout:40000}); // na fila, só o que precisa de conferência
 const cadencia=async(p,q)=>{await p.b(/^Pôr na cadência/).last().click();await p.ficha.getByRole('button',{name:new RegExp('^Pôr '+q+' cliente')}).click();};
 const mudou=async(p,k)=>{await p.t('1 gravação precisa de conferência');await sobrou(p);const j=await jobs(p);assert.deepEqual(j.map(x=>x.id),[k]);assert.match(j[0].err,/mudou no CRM/);assert.ok(!j[0].sent);};
 await test('Card atendido em outra aba durante o Desfazer: o lote não grava por cima',{s:crm(ids(300,303).map(k=>card(+k,'Empresa '+k,'1',0,day(-3))))},async(p,s)=>{
  const b=await aba(p.context(),s);await b.aba('Clientes');await b.b(/^Empresa 301/).click();await b.ficha.getByRole('button',{name:'Em negociação'}).click();const go=b.ficha.getByRole('button',{name:/^Gravar para/});await go.waitFor();
  await marca(p,ids(300,303));await cadencia(p,3);await p.waitForTimeout(2500);assert.ok(s.log.some(x=>x.rota==='bootstrap'&&x.id==='301'),'a aba do lote já tinha lido o card');
  await go.click();await enviou(s,2);await enviou(s,4);await mudou(p,'301');assert.deepEqual(s.posts.filter(x=>x.id==='301').map(x=>x.r),['save_interaction','complete_activity']);assert.equal(pend(s.cards.get('301')).length,1);assert.deepEqual(b.erros,[]);
 });
 await test('Card atendido pelo botão do CRM com o lote gravando: o lote não grava por cima',{s:crm(muitos(9),{atraso:300})},async(p,s)=>{
  await marca(p,ids(300,309));await cadencia(p,9);await enviou(s,2);const c=s.cards.get('308');
  await nativo(p,'308','save_interaction',{channel:'note',body:'Cliente pediu para ligar outro dia',schedule_enabled:1,next_date:util(day(4)),next_time:'15:00'});await nativo(p,'308','complete_activity',{activity_id:pend(c)[0].activity_id});
  await mudou(p,'308');assert.equal(pend(c).length,1);assert.equal(c.inter.filter(i=>/Cadência|Retomada/.test(i.body)).length,0);assert.equal(s.posts.filter(x=>x.r==='save_interaction').length,9);
 });
 await test('Compromisso que outra pessoa levou para outra data: Reagendar não passa por cima',{s:crm(muitos(6))},async(p,s)=>{
  const a=pend(s.cards.get('303'))[0];a.due_at=util(day(12))+' 14:00:00';s.cards.get('303').lock++;await marca(p,ids(300,306));await reagendar(p,6);
  await mudou(p,'303');assert.equal(a.due_at,util(day(12))+' 14:00:00');assert.equal(s.posts.length,5);
 });
 await test('Compromisso criado por outra pessoa para depois: o bloco percebe e o card fica de fora',{s:crm(muitos(8))},async(p,s)=>{
  const c=s.cards.get('305');c.acts.push({kind:'activity',activity_id:98765,interaction_id:0,opportunity_id:305,owner_id:24,status:'pending',completed_at:null,due_at:util(day(30))+' 10:00:00',created_at:day(0)+' 08:00:00'});c.lock++;c.mudou=day(0)+' 08:00:00';
  await marca(p,ids(300,308));await reagendar(p,8);await p.t('1 gravação precisa de conferência');await sobrou(p);const j=await jobs(p);assert.deepEqual(j.map(x=>x.id),['305']);assert.match(j[0].err,/outra pessoa/);assert.equal(s.posts.length,7);
 });
 await test('No tempo do CRM real, nenhum card é gravado com leitura de mais de 15 s',{s:crm(muitos(26),{tempo:true})},async(p,s)=>{
  await marca(p,ids(300,326));await reagendar(p,26);await enviou(s,26);const fim=s.log.filter(x=>x.rota==='postpone_activity');assert.equal(fim.length,26);
  for(const x of fim){const li=Math.max(...s.log.filter(y=>y!==x&&y.t0<x.t0&&!y.auto&&(y.rota==='bootstrap'&&y.id===x.id||y.ids?.includes(x.id))).map(y=>y.t0));assert.ok(x.t0-li<=15500,'card '+x.id+' lido '+((x.t0-li)/1000).toFixed(1)+' s antes');}
  assert.ok(s.log.filter(x=>x.rota==='cards-status').length<=4,'blocos: '+s.log.filter(x=>x.rota==='cards-status').length);
 });
 await browser.close();if(ruim){console.error(ruim+' cenário(s) falharam');process.exit(1);}
})().catch(e=>{console.error(e);process.exit(1);});
