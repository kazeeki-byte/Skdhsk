// node tests/lote-janela.cjs · Lotes da interface nova: leitura em bloco antes e depois, sem reler card por card. CRM fictício, nomes inventados.
// FILTRO=texto roda só os cenários com esse texto.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),{day,util,card,crm,pend,open}=require('./crm-ficticio.cjs');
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
  await marca(p,ids(300,310));await reagendar(p,10);await p.t('Gravado no CRM: 10 clientes.');await marca(p,ids(300,310));const de=s.log.length;
  await p.b(/^Mudar etapa/).click();await p.ficha.getByRole('button',{name:'Quente'}).click();await p.ficha.getByRole('button',{name:/^Mover 10/}).click();await p.gravou(20);await p.waitForFunction(()=>!Object.keys(localStorage).some(k=>k.startsWith('sphubs-janela-pedido-')),null,{timeout:20000});
  const c=conta(s,de);assert.equal(c.move_stage,10);assert.equal(c['cards-status'],2,JSON.stringify(c));assert.equal(c.load,1,'um card lido por inteiro, os outros pelo bloco: '+JSON.stringify(c));for(const k of ids(300,310))assert.equal(s.cards.get(k).stage,2);
 });
 await test('Perdidos em lote: conferidos juntos, com o motivo, e somem da lista',{s:crm(muitos(8))},async(p,s)=>{
  await marca(p,ids(300,308));const de=s.log.length;await p.b(/^Perdido/).click();await p.ficha.getByRole('button',{name:'Sem retorno'}).click();await p.ficha.getByRole('button',{name:/^Marcar 8/}).click();await p.t('Gravado no CRM: 8 clientes.');
  const c=conta(s,de);assert.equal(c.mark_lost,8);assert.equal(c['cards-status'],2,JSON.stringify(c));assert.ok((c.bootstrap||0)<=1,JSON.stringify(c));for(const k of ids(300,308))assert.equal(s.cards.get(k).status,'lost');
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('sphubs-perdas-v1')||'{"x":1}')!==null),true);await p.aba('Clientes');await p.t(/^Nenhum cliente|0 clientes/);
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
 await browser.close();if(ruim){console.error(ruim+' cenário(s) falharam');process.exit(1);}
})().catch(e=>{console.error(e);process.exit(1);});
