// node tests/leitura.cjs · Leitura da carteira e telas da janela nova: quando lê de novo, o que diz quando falha, o que faz com cada card. CRM fictício, nomes inventados.
// FILTRO=texto roda só os cenários com esse texto; PARTE=1/3 roda um terço deles.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),{day,util,now,card,base,crm,relogio,contexto,aba,mais}=require('./crm-ficticio.cjs');
const W=ms=>new Promise(z=>setTimeout(z,ms)),S='#sphubs-interface-v1',K='/admin/crm_kanban360/';
const ate=async(fn,o,ms=15000)=>{const t=Date.now();while(Date.now()-t<ms){if(await fn())return;await W(60);}throw Error('não aconteceu: '+o);};
const txt=(p,sel='main')=>p.evaluate(([S,sel])=>document.querySelector(S)?.shadowRoot.querySelector(sel)?.innerText.replace(/\n+/g,' | ')||'',[S,sel]);
const listas=s=>s.log.filter(x=>['data','stage_cards'].includes(x.rota)).length,pula=(p,ms)=>p.evaluate(ms=>window.__pula(ms),ms),MIN=60e3;
const segura=(s,r)=>{let solta;const porta=new Promise(z=>solta=z);s.espera=x=>x===r?porta:null;return ()=>{s.espera=null;solta();};};
(async()=>{
 const browser=await chromium.launch(),[parte,partes]=(process.env.PARTE||'1/1').split('/').map(Number);let n=0,i=0,ruim=0;
 // Todas as abas do teste têm o relógio que anda por ordem dele. o.antes prepara o navegador da pessoa (rotas a mais).
 async function test(name,o,fn){
  if(process.env.FILTRO&&!new RegExp(process.env.FILTRO,'i').test(name)||i++%partes!==parte-1)return;const s=o.s,t=Date.now();let p,cx;
  try{cx=await contexto(browser,s);await cx.addInitScript(relogio);await o.antes?.(cx,s);p=await aba(cx,s,o);await fn(p,s,cx);assert.deepEqual(p.erros,[]);assert.equal(p.dialogos,0);console.log(++n,name,'('+Math.round((Date.now()-t)/1000)+' s)');}
  catch(e){ruim++;console.error('FALHOU',name,p?.erros,'\n',e.stack.slice(0,900),'\n',(await txt(p,'.tool').catch(()=>'')).slice(0,900));}
  finally{await cx?.close();}
 }
 await test('Releitura dos 15 min com o CRM falhando: tenta, espera a hora marcada e volta sozinha',{s:crm(base())},async(p,s)=>{
  s.le=r=>['data','stage_cards'].includes(r)?500:0;let de=listas(s);await pula(p,16*MIN);await p.t(/Leitura parou: .*Código 500\. Tento de novo às \d{2}:\d{2}/);await W(3500);
  // Uma leitura são dois pedidos: os seus cards e, em seguida, os de todos.
  assert.ok(listas(s)-de<=2,'pedidos em 4 s: '+(listas(s)-de));await p.aba('Clientes');await p.aba('Cadência');await p.aba('Hoje');await W(1200);assert.ok(listas(s)-de<=2,'trocar de aba não insiste');
  await p.b('Não respondeu').first().waitFor();s.le=null;de=listas(s);await pula(p,31e3);await p.lido();assert.ok(listas(s)>de);
 });
 await test('Parar para mesmo: a leitura só volta em 15 min ou no Atualizar',{s:crm(base())},async(p,s)=>{
  let solta=segura(s,'data');const de=listas(s);await pula(p,16*MIN);await p.b('Parar').click();solta();await p.t(/Você parou a leitura\. Ela volta às/);await W(2500);await p.aba('Clientes');await p.aba('Hoje');await W(1200);assert.equal(listas(s)-de,1);
  await pula(p,16*MIN);await p.lido();assert.ok(listas(s)-de>1);solta=segura(s,'data');await p.b('Atualizar').click();await p.b('Parar').click();solta();await p.t(/Você parou a leitura/);await p.b('Atualizar').click();await p.lido();
 });
 await test('Aba nova enquanto outra lê: diz que é a outra que está lendo e recebe a lista dela',{s:crm(base())},async(p,s,cx)=>{
  const solta=segura(s,'data');await p.b('Atualizar').click();await ate(()=>s.log.at(-1)?.rota==='data','começar a ler');s.lento=1;await p.evaluate(()=>{localStorage.removeItem('sphubs-janela-cards-v1');});
  const outra=await cx.newPage();await outra.close();const q=await aba(cx,s,{});await q.t('Outra aba está lendo seus clientes…');const de=listas(s);solta();s.lento=0;await q.lido();await q.b('Não respondeu').first().waitFor();assert.deepEqual(q.erros,[]);assert.ok(listas(s)>=de);
 });
 const reserva=(cx,s)=>cx.route(/\/crm_kanban360\/opportunities\?/,r=>r.fulfill({contentType:'text/html',body:'<table><thead><tr><th>Título</th><th>Funil</th><th>Etapa</th><th>Responsável</th><th>Valor</th></tr></thead><tbody>'+[...s.cards.values()].filter(c=>c.status==='open').map(c=>'<tr><td><a class="crm360-opp-list-title" href="'+K+'opportunities/detail/'+c.id+'">'+c.nome+'</a></td><td>'+(c.p==='2'?'RNV':'Comercial')+'</td><td>'+({1:'Novo Lead',5:'Negociação'}[c.stage]||'Quente')+'</td><td>'+(c.owner===137?'Caio Nunes Amelotti':c.owner===24?'Thiago Lopes':'')+'</td><td>R$ 1</td></tr>').join('')+'</tbody></table>'}));
 await test('Lista de reserva (Kanban fora do ar): Clientes mostra os meus e card sem responsável não entra como meu',{s:crm([...base(),card(290,'Sem Dono Exemplo','1',0,'',{owner:0,tags:[]})]),antes:reserva},async(p,s)=>{
  s.le=r=>['data','stage_cards'].includes(r)?500:0;await pula(p,16*MIN);await p.t(/Leitura parou/);await pula(p,61e3);await p.t(/Leitura parou/);await W(1500);await pula(p,61e3);await W(2500);await p.aba('Clientes');
  for(const nome of ['Clínica Vale Verde','Hotel Beira Rio'])await p.linha(nome).waitFor();assert.equal(await p.linha('Sem Dono Exemplo').count(),0);await p.b('Etapa').click();await p.ficha.getByRole('button',{name:'Negociação'}).click();await p.ficha.getByRole('button',{name:'Ver 1 cliente'}).click();await p.linha('Hotel Beira Rio').waitFor();
 });
 await test('Card que muda de etapa no meio da leitura do Kanban: conta de novo sozinho, sem erro nem lista de reserva',{s:crm(base())},async(p,s)=>{
  let n=0;s.espera=r=>{if(r==='stage_cards'&&!n++)s.cards.get('203').stage=2;return null;};const de=s.log.length,minhas=()=>s.log.slice(de).filter(x=>x.rota==='data'&&/pipeline_id=1\b/.test(x.url)&&/owner_id=137/.test(x.url)).length;
  await p.b('Atualizar').click();await ate(()=>minhas()===2,'contar de novo');await p.t(/^Lendo os cards de todos/);await p.lido();assert.equal(minhas(),2);assert.equal(s.log.slice(de).filter(x=>/\/opportunities$/.test(x.rota)).length,0,'pediu a lista de reserva');
  await p.aba('Clientes');await p.linha('Oficina Rota Sul').getByText(/Quente/).waitFor();
 });
 const dois=()=>{const l=Array.from({length:16},(_,i)=>card(400+i,'Empresa R'+(400+i),'2',1,util(day(5))));l[0].acts.push({kind:'activity',activity_id:mais(),interaction_id:0,opportunity_id:400,owner_id:24,status:'pending',completed_at:null,due_at:util(day(20))+' 10:00:00',created_at:day(-3)+' 10:00:00'});return crm(l);};
 await test('Card com dois compromissos: resolvido o segundo, ele volta a ser usado mesmo depois do robô da madrugada',{s:dois(),p:'2'},async(p,s)=>{
  const c=s.cards.get('400'),ficha=async()=>{await p.aba('Clientes');await p.linha('Empresa R400').locator('.nm').click();const t=await p.ficha.innerText();await p.ficha.getByRole('button',{name:'Voltar',exact:true}).click();return t;};
  assert.match(await ficha(),/Este card tem (compromisso de outra pessoa|2 compromissos)/);Object.assign(c.acts[1],{status:'completed',completed_at:now()});for(const x of s.cards.values()){x.mudou=now();x.lock++;}
  await p.b('Atualizar').click();await ate(async()=>!/Este card tem/.test(await ficha()),'liberar o card');
 });
 await test('Quem passa uma semana sem mudar continua na lista, sem reler o histórico',{s:crm(Array.from({length:6},(_,i)=>card(300+i,'Empresa '+(300+i),'1',1,day(0))))},async(p,s,cx)=>{
  const q=await aba(cx,s,{});for(let d=0;d<7;d++){for(const a of [p,q])await pula(a,24*60*MIN-(d===6?5*MIN:0));await W(900);}for(const a of [p,q])await pula(a,10*MIN);await W(700);const h=s.historicos;
  await q.b('Não respondeu').first().click();await q.gravou(2);await p.b('Não respondeu').first().click();await p.gravou(4);assert.equal(s.historicos,h);assert.equal(await p.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('sphubs-janela-cards-v1')).cards).length),6);
 });
 // Segura (ou falha) só a leitura dos cards da pessoa num funil: o pedido de agora é o último do registro.
 const doFunil=(s,f)=>{const u=s.log.at(-1)?.url||'';return u.includes('pipeline_id='+f)&&u.includes('owner_id=137');},seguraFunil=(s,f)=>{let solta;const porta=new Promise(z=>solta=z);s.espera=r=>r==='data'&&doFunil(s,f)?porta:null;return ()=>{s.espera=null;solta();};};
 for(const [f,outro,nome,um,dois] of [['1','2','Comercial','Clínica Vale Verde','Padaria Dois Irmãos'],['2','1','Renovações','Lavanderia Clara','']])
 await test('Página recém-aberta em '+nome+': a lista do dia aparece sem esperar o outro funil, e já dá para gravar',{s:crm(base()),p:f},async(p,s)=>{
  const solta=seguraFunil(s,outro),de=s.log.length;await p.recarregar();await p.j.locator('.hero',{hasText:um}).waitFor();assert.equal(await txt(p,'.read span'),'Lendo a lista de cards…');
  assert.match(s.log.slice(de).find(x=>x.rota==='data').url,new RegExp('pipeline_id='+f));
  // Gravado enquanto o outro funil ainda vinha: a lista que termina depois não traz o cliente de volta.
  await p.b('Não respondeu').first().click();await p.t('Gravando '+um+'…');solta();await p.gravou(2);await p.lido();if(dois)await p.j.locator('.hero',{hasText:dois}).waitFor();else await p.t('Nenhuma tentativa para hoje.');
  assert.deepEqual(s.posts.map(x=>x.r),['save_interaction','complete_activity']);await p.b(nome,{exact:true}).click();await p.lido();await p.aba('Clientes');await p.linha(f==='1'?'Lavanderia Clara':'Clínica Vale Verde').waitFor();
 });
 await test('Página recém-aberta sem nada a fazer no funil da tela: diz isso só do funil que já leu',{s:crm([card(700,'Empresa em dia','1',1,util(day(4))),card(701,'Renovação de hoje','2',1,day(0))])},async(p,s)=>{
  const solta=seguraFunil(s,'2');await p.recarregar();await p.t('Tudo resolvido por hoje.');await p.b('Comercial',{exact:true}).click();await p.t('Lendo seus clientes no CRM…');assert.doesNotMatch(await txt(p),/Tudo resolvido/);
  solta();await p.j.locator('.hero',{hasText:'Renovação de hoje'}).waitFor();await p.lido();
 });
 await test('Página recém-aberta e o segundo funil falha: o da tela continua à vista, nada guardado se perde e a leitura volta sozinha',{s:crm(base())},async(p,s)=>{
  const guardados=()=>p.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('sphubs-janela-cards-v1')).cards).sort().join()),antes=await guardados();s.le=r=>r==='data'&&doFunil(s,'2')?500:0;
  await p.recarregar();await p.t(/Leitura parou: .*Tento de novo às \d{2}:\d{2}/);await p.j.locator('.hero',{hasText:'Clínica Vale Verde'}).waitFor();assert.equal(await guardados(),antes);
  s.le=null;await pula(p,31e3);await p.lido();await p.b('Comercial',{exact:true}).click();await p.j.locator('.hero',{hasText:'Lavanderia Clara'}).waitFor();
 });
 await test('Guarda dos cards estragada: lê de novo do CRM e grava normalmente',{s:crm(base())},async(p,s)=>{
  await p.evaluate(()=>localStorage.setItem('sphubs-janela-cards-v1','{"cards":{"201":{"p"'));await p.recarregar();await p.lido();await p.b('Não respondeu').first().click();await p.gravou(2);assert.equal(s.posts[0].r,'save_interaction');
 });
 const ren=()=>{const c=card(500,'Restaurante Serra','2',0,util(day(2)));c.inter.push({kind:'interaction',id:mais(),activity_id:0,opportunity_id:500,created_at:day(-12)+' 10:00:00',body:'Falei com a Ana, vai ver com o sócio.'});return crm([c,card(501,'Outra Renovação','2',0,util(day(3)))]);};
 await test('Pôr na cadência: o histórico que chega depois não troca a tentativa que a pessoa escolheu',{s:ren(),p:'2'},async(p,s)=>{
  await p.aba('Cadência');await p.b(/^Fora da cadência/).click();let solta=segura(s,'timeline');await p.linha('Restaurante Serra').getByRole('button',{name:'Pôr na cadência'}).click();await p.ficha.getByRole('button',{name:'3ª',exact:true}).click();await p.ficha.getByLabel('Feita em').fill(day(-1));
  solta();await W(900);await p.ficha.getByRole('button',{name:/^Pôr 1 cliente/}).click();await p.gravou(1);assert.match(s.posts[0].body,/Retomada 3\/6/);
  // Sem escolha da pessoa, a sugestão do histórico continua entrando.
  s.cards.get('501').inter.push({kind:'interaction',id:mais(),activity_id:0,opportunity_id:501,created_at:day(-6)+' 10:00:00',body:'Mandei a proposta de renovação.'});solta=segura(s,'timeline');await p.linha('Outra Renovação').getByRole('button',{name:'Pôr na cadência'}).click();solta();
  await p.ficha.getByText('Último contato no histórico: '+day(-6).slice(8)+'/'+day(-6).slice(5,7)+'.').waitFor();await p.ficha.locator('.chip.on',{hasText:'1ª'}).waitFor();
 });
 await test('Busca: diz que procura no funil inteiro e devolve os filtros quando apagada',{s:crm(base())},async(p,s)=>{
  await p.aba('Clientes');await p.b('Caio',{exact:true}).waitFor();await p.j.getByLabel('Buscar cliente').fill('mercado');await p.t('Procurando em todo o funil.');assert.equal(await p.b('Caio',{exact:true}).count(),0);await p.linha('Mercado Boa Praça').waitFor();
  await p.j.getByLabel('Buscar cliente').fill('');await p.b('Caio',{exact:true}).waitFor();assert.equal(await p.linha('Mercado Boa Praça').count(),0);
 });
 await test('Virou o dia com a janela aberta: Hoje e atrasados mudam sem nova leitura',{s:crm([card(700,'Vence hoje','1',1,day(0)),card(701,'Vence amanhã','1',1,day(1))])},async(p,s)=>{
  await p.t('Próximo cliente, 1 para hoje');const falta=await p.evaluate(()=>{const d=new Date();return +new Date(d.getFullYear(),d.getMonth(),d.getDate()+1)-Date.now();});
  await pula(p,falta-6*MIN);await W(1500);await p.lido();const de=s.log.length;await pula(p,7*MIN);await p.t('Próximo cliente, 2 para hoje');await p.t('Atrasado 1 dia');assert.equal(s.log.slice(de).filter(x=>x.rota!=='pagina').length,0);
 });
 await test('Primeira leitura com 90 clientes: poucas gravações no navegador, nada perdido',{s:crm(Array.from({length:90},(_,i)=>card(300+i,'Empresa '+(300+i),'1',1+i%4,util(day(i%9))))),ligar:false},async(p,s)=>{
  await p.evaluate(()=>{window.__g={};const o=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){window.__g[k]=(window.__g[k]||0)+1;return o.call(this,k,v);};});await p.ligar();await p.lido();
  const g=await p.evaluate(()=>window.__g);assert.ok(g['sphubs-cadencia-v085']<=31,'cadência: '+g['sphubs-cadencia-v085']);assert.ok(g['sphubs-janela-cards-v1']<=8,'cards: '+g['sphubs-janela-cards-v1']);
  assert.equal(await p.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('sphubs-cadencia-v085'))['1']).length),90);assert.equal(await p.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('sphubs-janela-cards-v1')).cards).length),90);
 });

 // ---------- Pagamentos em Resultados ----------
 const br=d=>d.split('-').reverse().join('/'),NOME={1:'ALFA EXEMPLO',2:'BETA EXEMPLO',3:'GAMA EXEMPLO'},cli=c=>'<a href="https://teste.invalid/admin/clients/client/'+c+'">'+NOME[c]+'</a>',tab=rows=>({json:{recordsFiltered:rows.length,data:rows}});
 // s.fin = {pays:[[número,cliente,valor]],cards:{número:oportunidade},busca:{ALFA:[números]},cai,espera}
 const fin=async(cx,s)=>{s.fin={cai:0,buscas:0,pays:[[90,1,900],[91,2,450],[92,3,300]],cards:{11:{client_id:1,status:'won',won_at:day(-300)+' 10:00:00',created_at:day(-320)+' 09:00:00',owner_id:137},12:{client_id:2,status:'won',won_at:day(0)+' 10:00:00',created_at:day(-10)+' 09:00:00',owner_id:137},13:{client_id:3,status:'open',won_at:null,created_at:day(-10)+' 09:00:00',owner_id:24}},busca:{ALFA:[11],BETA:[12],GAMA:[13]}};
  await cx.route(/\/admin\/(payments|invoices|contracts)\/table|\/crm_kanban360\/opportunities\?|\/opportunity_center\/(bootstrap|load)\/1\d$/,async r=>{const u=new URL(r.request().url()),f=s.fin,c=/contracts\/table\/(\d+)/.exec(u.pathname),k=/\/(1\d)$/.exec(u.pathname);
   if(u.searchParams.has('status'))return r.fallback(); // lista de vendas e perdas de Resultados: não é a conferência de pagamentos
   s.log.push({rota:'pagamentos',url:u.pathname+u.search});await f.espera;if(f.cai)return r.fulfill({status:f.cai,body:'erro'});
   if(/opportunities$/.test(u.pathname)){f.buscas++;return r.fulfill({contentType:'text/html',body:'<table><tbody>'+(f.busca[(u.searchParams.get('q')||'').split(' ')[0]]||[]).map(i=>'<tr><td><a href="https://teste.invalid'+K+'opportunities/detail/'+i+'">x</a></td></tr>').join('')+'</tbody></table>'});}
   if(c)return r.fulfill(tab([['7'+c[1],'Contrato',cli(c[1]),'Serviço','R$ 100,00',br(day(-5)),br(day(360)),'Assinado','']]));
   if(k)return r.fulfill({json:{success:true,data:{bootstrap:{opportunity:{id:+k[1],pipeline_id:1,...f.cards[k[1]]},rnv_panel:{}}}}});
   return r.fulfill(/payments/.test(u.pathname)?tab(f.pays.map(([k,c,v])=>['<a href="/admin/payments/payment/'+k+'">'+k+'</a>','<a href="/admin/invoices/list_invoices/'+(500+c)+'">F</a>','PIX','E',cli(c),'R$'+v+',00',br(day(0))])):tab([1,2,3].map(c=>['x','<a href="/admin/invoices/list_invoices/'+(500+c)+'">F</a>','R$100,00','R$0,00','2026',br(day(-1)),cli(c),'','',br(day(0)),'<span>Pago</span>'])));});};
 await test('Pagamentos: diz a hora da conferência, de quem é o card e quem saiu sozinho; Visto tem volta',{s:crm(base()),antes:fin},async(p,s)=>{
  await p.aba('Resultados');await p.b('Conferir agora').click();await p.t(/^Conferido às \d{2}:\d{2}\.$/);await p.t(/Falta marcar Ganho · card de Thiago/);await p.t(/Saíram sozinhos, com o card em Ganho e o contrato assinado: BETA EXEMPLO, R\$\s450,00\./);
  await p.linha('ALFA EXEMPLO').getByRole('button',{name:'Visto'}).click();await ate(async()=>!await p.linha('ALFA EXEMPLO').count(),'sair da lista');await p.b('Desfazer Visto de ALFA EXEMPLO').click();await p.linha('ALFA EXEMPLO').waitFor();
 });
 await test('Pagamentos: conferência que falha diz por quê e quando foi a última, com a lista antiga à vista',{s:crm(base()),antes:fin},async(p,s)=>{
  await p.aba('Resultados');await p.b('Conferir agora').click();await p.t(/^Conferido às/);s.fin.cai=500;await p.b('Conferir agora').click();await p.t(/^Não conferido\. .*Código 500.* A última conferência foi às \d{2}:\d{2}\.$/);await p.linha('GAMA EXEMPLO').waitFor();
 });
 await test('Pagamentos: venda nova em outro card do mesmo cliente é achada ao conferir de novo',{s:crm(base()),antes:fin},async(p,s)=>{
  await p.aba('Resultados');await p.b('Conferir agora').click();await p.t(/Venda já estava em Ganho antes deste pagamento/);await ate(async()=>/Falta marcar Ganho/.test(await txt(p)),'conferir os três');await p.t(/^Conferido às/);
  s.fin.cards[15]={client_id:1,status:'open',won_at:null,created_at:day(-1)+' 09:00:00',owner_id:137};s.fin.busca.ALFA=[11,15];const b=s.fin.buscas;await p.b('Conferir agora').click();await ate(async()=>/ALFA EXEMPLO[^]*?Falta marcar Ganho \|/.test(await txt(p)),'achar o card novo');assert.equal(s.fin.buscas-b,1);
 });
 await test('Pagamentos: o que a conferência acha aparece em Hoje na hora, sem clique',{s:crm(base()),antes:fin},async(p,s)=>{
  let solta;s.fin.espera=new Promise(z=>solta=z);await p.aba('Resultados');await p.b('Conferir agora').click();await p.aba('Hoje');await W(1000);assert.doesNotMatch(await txt(p),/pagamentos? novos?/);
  solta();await ate(async()=>/2 \| pagamentos novos/.test(await txt(p)),'aparecer em Hoje',8000);
 });
 await test('Pagamentos: a conferência que anda sozinha espera a leitura dos clientes, no máximo 2 min',{s:crm(base()),antes:fin,ligar:false},async(p,s)=>{
  // Segura a leitura dos cards de todos (sem owner_id), a que vem por último.
  const todos=x=>['data','stage_cards'].includes(x?.rota)&&!/owner_id=/.test(x.url);let solta;const segura=()=>{const porta=new Promise(z=>solta=z);s.espera=r=>r==='data'&&todos(s.log.at(-1))?porta:null;},pagos=()=>s.log.findIndex(x=>x.rota==='pagamentos');
  await p.evaluate(()=>localStorage.setItem('sphubs-monitor-auto-v1','on'));segura();await p.ligar();await p.t('Lendo os cards de todos…');await p.aba('Resultados');await pula(p,20e3);await W(6000);await p.t('A primeira conferência começa em alguns segundos.');
  solta();s.espera=null;await p.lido();await p.t(/^Conferido às/);assert.ok(pagos()>s.log.findLastIndex(todos),'pagamentos no meio da leitura');
  // Leitura que não termina: passados 2 min da hora, a conferência entra na fila do mesmo jeito.
  segura();await pula(p,16*MIN);await p.t('Lendo os cards de todos…');await W(6000);assert.match(await txt(p),/Conferido às/);await pula(p,121e3);await p.t('Lendo pagamentos e faturas…');solta();s.espera=null;await p.lido();await p.t(/^Conferido às/);
 });
 await browser.close();if(ruim){console.error(ruim+' cenários da leitura falharam');process.exitCode=1;}else console.log('leitura: '+n+' cenários aprovados');
})().catch(e=>{console.error('FALHOU',e.stack);process.exit(1);});
