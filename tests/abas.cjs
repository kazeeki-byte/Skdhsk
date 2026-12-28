// node tests/abas.cjs · Várias abas do Kanban ao mesmo tempo, no mesmo navegador, contra um CRM fictício. Sem acesso ao CRM; nomes inventados.
// FILTRO=texto roda só os cenários com esse texto.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),{day,util,card,base,crm,pend,contexto,aba}=require('./crm-ficticio.cjs'),{naFila}=require('./comum.cjs');
const muitos=n=>Array.from({length:n},(_,i)=>card(300+i,'Empresa '+(300+i),'1',0,day(-3)));
// Pedidos que a aba fez ao CRM, sem contar a própria página.
const pedidos=(s,p)=>s.log.filter(x=>x.pagina===p&&x.rota!=='pagina').map(x=>x.m+' '+x.rota);
const vezes=s=>{const c={};for(const x of s.posts)c[x.id]=(c[x.id]||0)+1;return Object.values(c);};
const cad=(p,k)=>p.evaluate(k=>JSON.parse(localStorage.getItem('sphubs-cadencia-v085')||'{}')[1]?.[k],k);
// Marca pelos quadradinhos do Kanban, sem depender do que está coberto pela janela.
async function reagendar(p,ks,data){await p.getByLabel('Marcar oportunidade '+ks[0]+' no SPHubs').waitFor();await p.evaluate(ks=>{for(const k of ks)document.querySelector('.crm360-card[data-opportunity-id="'+k+'"] input[type=checkbox]').click();},ks);await p.b(/^Reagendar/).click();await p.ficha.getByLabel('Outra data').fill(data);await p.ficha.getByRole('button',{name:new RegExp('^Reagendar '+ks.length)}).click();}
(async()=>{
 const browser=await chromium.launch();let n=0,ruim=0;
 async function test(name,s,fn){
  if(process.env.FILTRO&&!new RegExp(process.env.FILTRO,'i').test(name))return;const cx=await contexto(browser,s),abas=[],t=Date.now(),nova=async o=>{const p=await aba(cx,s,o);abas.push(p);return p;};
  try{await fn(nova,s,cx);for(const p of abas){assert.deepEqual(p.erros,[]);assert.equal(p.dialogos,0);}console.log(++n,name,'('+Math.round((Date.now()-t)/1000)+' s)');}
  catch(e){ruim++;console.error('FALHOU',name,'\n',e.stack.slice(0,1200));for(const p of abas)if(!p.isClosed())console.error(p.erros,await p.evaluate(()=>document.querySelector('#sphubs-interface-v1')?.shadowRoot.querySelector('.tool')?.innerText.slice(0,700)).catch(()=>''));console.error(JSON.stringify(s.posts).slice(0,1500));}
  finally{await cx.close();}
 }
 await test('A segunda aba recebe a carteira pronta da primeira, sem pedir nada ao CRM',crm(base()),async(nova,s)=>{
  const a=await nova();await a.t('Clínica Vale Verde');assert.ok(pedidos(s,a).length>=5);
  const b=await nova();await b.t('Clínica Vale Verde');await b.t('cards de quem saiu');await b.waitForTimeout(1500);assert.deepEqual(pedidos(s,b),[]);
  // O outro funil ainda não foi lido por ninguém: só os cards de todos desse funil são pedidos, uma vez, e valem para as duas.
  const antes=s.log.length;await b.b('Comercial',{exact:true}).click();await b.t('Renovações para começar (2)');await a.b('Comercial',{exact:true}).click();await a.t('Renovações para começar (2)');await a.waitForTimeout(800);
  const novos=s.log.slice(antes);assert.ok(novos.length>=1&&novos.every(x=>x.pagina===b&&/^(data|stage_cards)$/.test(x.rota)),JSON.stringify(novos.map(x=>x.rota)));
 });
 await test('Abas abertas juntas: uma lê e as outras esperam por ela',Object.assign(crm(base()),{lento:400}),async(nova,s)=>{
  const [a,b,c]=await Promise.all([nova(),nova(),nova()]);await Promise.all([a,b,c].map(p=>p.lido()));await a.waitForTimeout(1500);
  const quem=[a,b,c].map(p=>pedidos(s,p).length).sort((x,y)=>y-x);assert.ok(quem[0]>=5);assert.deepEqual(quem.slice(1),[0,0]);
 });
 await test('O que uma aba grava aparece na outra, sem leitura nova',crm(base()),async(nova,s)=>{
  const a=await nova(),b=await nova();await a.b('Não respondeu').first().click();await a.gravou(2);
  await b.t('Padaria Dois Irmãos');await b.aba('Clientes');const linha=b.linha('Clínica Vale Verde');await linha.waitFor();assert.doesNotMatch(await linha.innerText(),/atras|Hoje/i);assert.equal((await cad(b,'201')).n,2);
  await a.getByLabel('Marcar oportunidade 203 no SPHubs').check();await a.b(/^Mudar etapa/).click();await a.ficha.getByRole('button',{name:'Quente'}).click();await a.ficha.getByRole('button',{name:/^Mover 1/}).click();await a.gravou(3);await b.linha('Oficina Rota Sul').getByText('Quente').waitFor();
  await a.b('Limpar seleção').click();await a.getByLabel('Marcar oportunidade 204 no SPHubs').check();await a.b(/^Perdido/).click();await a.ficha.getByRole('button',{name:'Preço'}).click();await a.ficha.getByRole('button',{name:/^Marcar 1/}).click();await a.gravou(4);
  await b.linha('Hotel Beira Rio').waitFor({state:'detached'});assert.deepEqual(pedidos(s,b),[]);
 });
 await test('Duas abas gravando lotes ao mesmo tempo: nada se perde e nada se repete',crm(muitos(24)),async(nova,s)=>{
  s.atraso=60;const a=await nova(),b=await nova(),ks=[...s.cards.keys()];
  await Promise.all([reagendar(a,ks.slice(0,12),day(9)),reagendar(b,ks.slice(12),day(12))]);await a.gravou(24);
  assert.equal(s.posts.length,24);assert.deepEqual(vezes(s),Array(24).fill(1));assert.equal(s.posts.filter(x=>x.next_date===util(day(9))).length,12);assert.equal(s.posts.filter(x=>x.next_date===util(day(12))).length,12);
 });
 await test('A aba que grava é fechada no meio do lote: a outra continua até o fim, sem repetir',crm(muitos(20)),async(nova,s)=>{
  s.atraso=150;const a=await nova(),b=await nova();await reagendar(a,[...s.cards.keys()],day(9));
  for(let i=0;s.posts.length<5&&i<400;i++)await a.waitForTimeout(50);assert.ok(s.posts.length>=5&&s.posts.length<20);assert.equal(s.log.filter(x=>x.pagina===b&&x.m==='POST').length,0,'só uma aba grava por vez');
  await a.close();await b.gravou(20);assert.deepEqual(vezes(s),Array(20).fill(1));for(const c of s.cards.values())assert.equal(pend(c)[0].due_at.slice(0,10),util(day(9)));
 });
 await test('Internet cai no meio e volta: a fila espera e continua sozinha, sem erro na tela',crm(muitos(8)),async(nova,s,cx)=>{
  s.atraso=100;const a=await nova();await reagendar(a,[...s.cards.keys()],day(9));for(let i=0;s.posts.length<3&&i<400;i++)await a.waitForTimeout(50);
  s.fora=true;await cx.setOffline(true);await a.waitForTimeout(4000);const parou=s.posts.length;assert.ok(parou<8);await a.t(/sem internet/i);assert.equal(await a.j.getByText(/precisam? de conferência/).count(),0);
  s.fora=false;await cx.setOffline(false);await a.gravou(8);assert.deepEqual(vezes(s),Array(8).fill(1));assert.equal(await a.j.getByText(/precisam? de conferência/).count(),0);
 });
 await test('Pedido guardado pela versão anterior, na lista única, é gravado depois da atualização',crm(base()),async(nova,s)=>{
  s.fora=true;const guarda=crm(base()),k='201';s.fora=false;const a=await nova();s.on=()=>500;
  // Pega um pedido como ele é criado hoje e guarda no formato antigo.
  await a.evaluate(()=>{const f=window.fetch;window.fetch=(u,o)=>String(u).includes('/opportunity_center/')?new Promise(()=>{}):f(u,o);});await a.b('Não respondeu').first().click();
  await a.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('sphubs-janela-pedido-')));
  await a.evaluate(()=>{const c=Object.keys(localStorage).find(k=>k.startsWith('sphubs-janela-pedido-')),j=JSON.parse(localStorage.getItem(c));localStorage.removeItem(c);localStorage.setItem('sphubs-janela-fila-v1',JSON.stringify({jobs:[{...j,st:'fila'}]}));});
  s.on=null;assert.equal(s.posts.length,0);await a.close({runBeforeUnload:false});const b=await nova();await b.gravou(2);
  assert.deepEqual(s.posts.map(x=>[x.r,x.id]),[['save_interaction',k],['complete_activity',k]]);assert.equal(await b.evaluate(()=>localStorage.getItem('sphubs-janela-fila-v1')),null);assert.equal(await naFila(b),0);assert.equal(guarda.posts.length,0);
 });
 await browser.close();if(ruim){console.error(ruim+' cenário(s) falharam');process.exit(1);}console.log('abas: '+n+' cenários aprovados');
})().catch(e=>{console.error(e);process.exit(1);});
