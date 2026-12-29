// node tests/interface.cjs · Interface nova de ponta a ponta contra um CRM fictício (servidor no Node). Sem acesso ao CRM; nomes inventados.
// FILTRO=texto roda só os cenários com esse texto; PRINTS=pasta salva as telas; PARTE=1/3 roda um terço deles.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),{day,util,now,card,base,crm,pend,nativo,open,mais}=require('./crm-ficticio.cjs');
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
 // Ao gravar, o cliente seguinte aparece no mesmo lugar com o mesmo botão: o segundo clique não pode cair nele.
 const duplo=async(p,b,ms=110)=>{const {x,y,width:w,height:h}=await b.boundingBox();await p.mouse.move(x+w/2,y+h/2);await p.mouse.down();await p.waitForTimeout(50);await p.mouse.up();await p.waitForTimeout(ms);await p.mouse.down({clickCount:2});await p.waitForTimeout(50);await p.mouse.up({clickCount:2});};
 const seis=()=>crm(Array.from({length:6},(_,i)=>card(300+i,'Empresa '+(300+i),'1',1,day(0))));
 await test('Clique duplo grava só no cliente clicado: Hoje, Cadência e ficha',{s:seis()},async(p,s)=>{
  const quem=()=>[...new Set(s.posts.map(x=>x.id))];
  await duplo(p,p.b('Não respondeu').first());await p.gravou(2);await p.waitForTimeout(1500);assert.equal(quem().length,1,'Hoje: '+quem());
  await p.aba('Cadência');await duplo(p,p.b('Não respondeu').first());await p.gravou(4);await p.waitForTimeout(1500);assert.equal(quem().length,2,'Cadência: '+quem());
  await p.aba('Hoje');await p.b('Mais opções').first().click();await duplo(p,p.ficha.getByRole('button',{name:'Não respondeu',exact:true}));await p.gravou(6);await p.waitForTimeout(1500);assert.equal(quem().length,3,'ficha: '+quem());
  await p.aba('Cadência');await p.j.locator('main .cad .nm').first().click();await duplo(p,p.ficha.getByRole('button',{name:'Respondeu',exact:true}));await p.waitForTimeout(1200);
  assert.equal(await p.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('sphubs-cadencia-v085'))['1']).filter(x=>x.st==='respondeu').length),1);assert.equal(s.posts.length,6);
 });
 await test('Enter segurado grava um cliente, não a fila inteira',{s:seis()},async(p,s)=>{
  await p.b('Não respondeu').first().focus();await p.keyboard.down('Enter');for(let i=0;i<25;i++){await p.waitForTimeout(35);await p.keyboard.down('Enter');}await p.keyboard.up('Enter');
  await p.gravou(2);await p.waitForTimeout(1500);assert.deepEqual([...new Set(s.posts.map(x=>x.id))].length,1);
  // Um toque novo na tecla é uma decisão nova.
  await p.b('Não respondeu').first().focus();await p.keyboard.press('Enter');await p.gravou(4);assert.equal(new Set(s.posts.map(x=>x.id)).size,2);
 });
 await test('Clique duplo em Visto tira só um pagamento',{},async(p,s)=>{
  const br=d=>d.split('-').reverse().join('/'),N={1:'ALFA',2:'BETA',3:'GAMA'},link=c=>'<a href="https://teste.invalid/admin/clients/client/'+c+'">'+N[c]+'</a>',tab=rows=>({json:{recordsFiltered:rows.length,data:rows}});
  await p.context().route(/\/admin\/(payments|invoices)\/table|\/crm_kanban360\/opportunities\?/,r=>{const u=r.request().url();if(/opportunities/.test(u))return r.fulfill({contentType:'text/html',body:'<table><tbody></tbody></table>'});return r.fulfill(/payments/.test(u)?tab([[90,1,900],[91,2,450],[92,3,300]].map(([k,c,v])=>['<a href="/admin/payments/payment/'+k+'">'+k+'</a>','<a href="/admin/invoices/list_invoices/'+(500+c)+'">F</a>','PIX','E',link(c),'R$'+v+',00',br(day(0))])):tab([1,2,3].map(c=>['x','<a href="/admin/invoices/list_invoices/'+(500+c)+'">F</a>','R$100,00','R$0,00','2026',br(day(-1)),link(c),'','',br(day(0)),'<span>Pago</span>'])));});
  await p.aba('Resultados');await p.b('Conferir agora').click();await p.t(/ALFA/);const v=p.b('Visto',{exact:true});await v.nth(2).waitFor();await duplo(p,v.first());await p.waitForTimeout(700);assert.equal(await v.count(),2);
 });
 await test('Cobrar um pagamento atrasado: empresa e vencimento já vêm, falta só o serviço',{},async(p,s)=>{
  const br=d=>d.split('-').reverse().join('/');await p.context().route(/\/admin\/(payments|invoices)\/table|\/crm_kanban360\/opportunities\?/,r=>{const u=r.request().url();if(/opportunities/.test(u))return r.fulfill({contentType:'text/html',body:'<table><tbody></tbody></table>'});return r.fulfill({json:/payments/.test(u)?{recordsFiltered:0,data:[]}:{recordsFiltered:1,data:[['x','<a href="/admin/invoices/list_invoices/501">F</a>','R$100,00','R$0,00','2026',br(day(-9)),'<a href="https://teste.invalid/admin/clients/client/1">ALFA</a>','','',br(day(-3)),'<span>Vencido</span>']]}});});
  await p.aba('Resultados');await p.b('Conferir agora').click();await p.b('Cobrar').click();await p.ficha.getByText('Falta o serviço.').waitFor();assert.equal(await p.ficha.getByLabel('Valor',{exact:true}).isVisible(),false);await p.ficha.getByRole('button',{name:'PGRSS'}).click();await p.ficha.getByRole('button',{name:'Copiar mensagem'}).click();
  assert.ok((await p.evaluate(()=>copias))[0].includes('do pagamento do PGRSS da ALFA, que ficou pendente desde '+br(day(-3))+'.'));
 });
 await test('O que é feito pelos botões do CRM aparece na janela na hora',{},async(p,s)=>{
  const c=s.cards.get('201');await p.t('Clínica Vale Verde');const lidos=()=>s.log.filter(x=>x.id==='201'&&['bootstrap','timeline','load'].includes(x.rota)).length;
  // Card aberto, atendido no próprio CRM: a tela do CRM relê o card, e a janela aproveita, sem pedido a mais.
  await p.evaluate(()=>document.querySelector('a[data-crm360-open-opportunity="201"]').click());await p.waitForTimeout(900);const de=lidos();
  await nativo(p,'201','save_interaction',{channel:'note',body:'Falei com a Ana, quer a proposta na semana que vem.',schedule_enabled:1,next_date:util(day(6)),next_time:'10:00'});await nativo(p,'201','complete_activity',{activity_id:pend(c)[0].activity_id});await p.waitForTimeout(3200);
  assert.equal(lidos()-de,2,'só as leituras da tela do CRM');await p.evaluate(()=>document.querySelector('.crm360-occ-close').click());await p.waitForTimeout(700);
  assert.equal(await p.j.getByText('Clínica Vale Verde').count(),0,'saiu de Hoje');await p.aba('Clientes');await p.linha('Clínica Vale Verde').getByText(new RegExp(util(day(6)).slice(8)+'/'+util(day(6)).slice(5,7))).first().waitFor();
  // Ganho pela janela do CRM, que não relê o card: a janela relê só ele.
  s.cards.get('202').status='won';await nativo(p,'202','mark_won',{},false);await p.waitForTimeout(3600);assert.equal(await p.j.getByText('Padaria Dois Irmãos').count(),0,'saiu da lista');
 });
 await test('Marcar no Kanban e na lista dá no mesmo; reagendar só os seus, com quem fica de fora',{},async(p,s)=>{
  await p.getByLabel('Marcar oportunidade 203 no SPHubs').check();await p.t('1 cliente marcado');await p.aba('Clientes');await p.b('Caio',{exact:true}).click();await p.ficha.getByRole('button',{name:/^Todos/}).click();await p.ficha.getByRole('button',{name:/^Ver/}).click();
  await p.b('Marcar Mercado Boa Praça').click();await p.b('Marcar Hotel Beira Rio').click();assert.equal(await p.getByLabel('Marcar oportunidade 205 no SPHubs').isChecked(),true);await p.t('3 clientes marcados');await p.t('2 de 3 podem');await print(p,'2-marcados');
  await p.b(/^Reagendar/).click();await p.ficha.getByText(/Mercado Boa Praça é de Thiago/).waitFor();await p.ficha.getByLabel('Outra data').fill(day(9));await print(p,'3-reagendar');await p.ficha.getByRole('button',{name:/^Reagendar 2 para/}).click();await p.t(/2 clientes: próximo contato em/);
  await p.b('Desfazer').click();await p.t('Desfeito');await p.waitForTimeout(6500);assert.equal(s.posts.length,0);await p.b(/^Reagendar/).click();await p.ficha.getByLabel('Outra data').fill(day(9));await p.ficha.getByRole('button',{name:/^Reagendar 2 para/}).click();await p.t(/2 clientes: próximo contato em/);
  assert.equal(await p.getByLabel('Marcar oportunidade 203 no SPHubs').isChecked(),true);await p.gravou(2);await p.t(/^3 clientes marcados$/);assert.deepEqual(s.posts.map(x=>[x.r,x.id]).sort(),[['postpone_activity','203'],['save_interaction','204']]);assert.equal(pend(s.cards.get('203'))[0].due_at.slice(0,10),util(day(9)));assert.equal(pend(s.cards.get('204'))[0].due_at.slice(0,10),util(day(9)));
  assert.equal(await cad(p,'203'),undefined);
 });
 await test('Reagendar muitos para o mesmo dia não espalha por outros dias',{s:crm(Array.from({length:45},(_,i)=>card(300+i,'Empresa '+(300+i),'1',0,day(-3))))},async(p,s)=>{
  await p.b(/45 compromissos atrasados/).click();await p.ficha.getByRole('button',{name:/\d\d\/\d\d$/}).first().click();await p.ficha.getByRole('button',{name:/^Reagendar 45/}).click();await p.gravou(45);assert.deepEqual([...new Set(s.posts.map(x=>x.next_date))],[util(day(1))]);
 });
 await test('Tag de todos sem tag, assumir card de outro e mudar etapa',{},async(p,s)=>{
  await p.b(/sem a sua tag/).click();await p.ficha.getByRole('button',{name:'Mudar 1 cliente'}).click();await p.gravou(1);assert.deepEqual(s.posts[0].tags,['11']);
  await p.getByLabel('Marcar oportunidade 205 no SPHubs').check();await p.b(/^Tag e responsável/).click();await p.ficha.getByRole('button',{name:'Igual ao responsável'}).click();await p.ficha.locator('.grp',{hasText:'Responsável'}).last().getByRole('button',{name:'Caio',exact:true}).click();await print(p,'4-tag');await p.ficha.getByRole('button',{name:'Mudar 1 cliente'}).click();await p.gravou(3);
  assert.deepEqual(s.posts.slice(1).map(x=>x.r),['update_opportunity','sync_tags']);assert.equal(s.cards.get('205').owner,137);assert.deepEqual(s.cards.get('205').tags,[11]);
  await p.b('Limpar seleção').click();await p.getByLabel('Marcar oportunidade 201 no SPHubs').check();await p.b(/^Mudar etapa/).click();await p.ficha.getByRole('button',{name:'Quente'}).click();await p.ficha.getByRole('button',{name:'Mover 1 cliente para Quente'}).click();await p.gravou(4);assert.equal(s.cards.get('201').stage,2);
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
  s.cards.get('212').inter.push({kind:'interaction',id:mais(),activity_id:0,opportunity_id:212,created_at:day(-20)+' 10:00:00',body:'Abertura enviada'});
  await p.t('Renovações para começar (2)');await print(p,'6-renovacoes');await p.b('Começar todas').click();await p.ficha.getByRole('button',{name:'Pôr 2 clientes na cadência'}).click();await p.gravou(2);assert.match(s.posts.find(x=>x.id==='212').body,/^Retomada 1\/6 · Renovação sem resposta · incluído na cadência/);assert.match(s.posts.find(x=>x.id==='211').body,/^Cadência · Renovação/);assert.equal((await cad(p,'212','2')).n,1);
  await p.b('Renovações',{exact:true}).click();await p.lido();await p.t('Clínica Vale Verde');await p.aba('Cadência');await p.b(/^Fora da cadência/).click();await p.linha('Hotel Beira Rio').getByRole('button',{name:'Pôr na cadência'}).click();await p.ficha.getByText('Nenhum contato no histórico').waitFor();
  await p.ficha.getByRole('button',{name:'2ª',exact:true}).click();await p.ficha.getByLabel('Feita em').fill(day(-1));await p.ficha.getByText(/3ª tentativa em/).waitFor();await p.ficha.getByRole('button',{name:'Pôr 1 cliente na cadência'}).click();await p.gravou(3);assert.equal((await cad(p,'204')).n,2);
 });
 await test('Card aberto: botões dentro dele gravam, a janela recolhe e volta',{},async(p,s)=>{
  await p.locator('a[data-crm360-open-opportunity="207"]').click();const k=p.locator('[data-sphubs-card]');await k.getByText('Fora da cadência').waitFor();await p.waitForTimeout(600);assert.equal(await p.b('Abrir',{exact:true}).count(),1);await dentro(p);await print(p,'7-card');
  await k.getByRole('button',{name:'Cobrei assinatura'}).click();await p.ficha.getByText('Confira o próximo contato').waitFor();await p.waitForTimeout(700);assert.equal(s.posts.length,0);assert.equal(await p.ficha.getByLabel('Hora').inputValue(),'09:00');await print(p,'13-retorno');await p.ficha.getByRole('button',{name:/^Gravar para .* às 09:00/}).click();await p.t(/cobrei assinatura registrado/);await p.gravou(2);assert.equal(s.posts[0].channel,'whatsapp');assert.match(s.posts[0].body,/assinatura do contrato/);
  await k.getByRole('button',{name:'Mensagem pronta'}).click();await p.ficha.getByText('O card não diz o serviço').waitFor();assert.equal(await p.ficha.getByRole('button',{name:'Copiar mensagem'}).isDisabled(),true);await p.ficha.getByRole('button',{name:'PGR',exact:true}).click();await p.ficha.getByRole('button',{name:/sua empresa/}).click();await p.ficha.getByRole('button',{name:'Copiar mensagem'}).click();assert.match((await p.evaluate(()=>copias))[0],/a assinatura do contrato do PGR da sua empresa\./);
  await k.getByRole('button',{name:'Preparar venda'}).click();await p.locator('dialog.sphubs-sale').waitFor();await p.keyboard.press('Escape');
  await p.locator('.crm360-occ-close').click();await p.b('Recolher').waitFor();await p.locator('a[data-crm360-open-opportunity="205"]').click();await k.getByText('Este card é de Thiago').waitFor();await k.getByRole('button',{name:'Assumir'}).click();await p.gravou(4);assert.equal(s.cards.get('205').owner,137);
  await k.getByRole('button',{name:'Reagendar'}).waitFor();for(let i=0;i<6;i++){assert.equal(await k.getByText('Este card é de').count(),0,'aviso antigo voltou');await p.waitForTimeout(250);}assert.ok(await p.evaluate(()=>recargas)>=1,'o card aberto é relido');assert.equal(await p.locator('.sr-won:visible,.sr-sale:visible').count(),0);await print(p,'7b-card');
 });
 await test('Mensagem pronta: Renovação preenchida pelo card, serviço de fora da lista perguntado com o órgão',{p:'2',s:crm([
  card(211,'RNV Restaurante Serra','2',2,day(0),{lead:{client_id:71,contact_firstname:'MARIA',company_display_name:'Restaurante Serra',renewal_contract_type:'Elaboração PGR / PCMSO',renewal_contract_end_date:day(-10)}}),
  card(212,'RNV Auto Peças','2',1,day(0),{lead:{client_id:72,company_display_name:'Auto Peças',renewal_contract_type:'Monitoramento no eSocial + Laudos',renewal_contract_end_date:day(20)}})])},async(p,s)=>{
  const br=d=>d.split('-').reverse().join('/'),abre=async n=>{await p.aba('Clientes');await p.linha(n).locator('.nm').click();await p.ficha.getByRole('button',{name:'Mensagem pronta'}).click();},copia=async()=>{await p.ficha.getByRole('button',{name:'Copiar mensagem'}).click();await p.t('Mensagem copiada');return p.evaluate(()=>copias.at(-1));};
  await abre('RNV Restaurante Serra');await p.ficha.getByRole('button',{name:'Renovação'}).click();await p.ficha.getByText('PGR e o PCMSO',{exact:true}).waitFor();await print(p,'22-msg-renovacao');const a=await copia();
  assert.match(a,/^(Bom dia|Boa tarde|Boa noite), Maria, tudo bem\?\n\nSou o Caio, especialista/);assert.ok(a.includes('aos sistemas do Ministério do Trabalho, que o PGR e o PCMSO da Restaurante Serra estão com o prazo de validade vencido desde '+br(day(-10))+', podendo gerar multas.'),a);
  await abre('RNV Auto Peças');await p.ficha.getByRole('button',{name:'Renovação'}).click();await p.ficha.getByText(/O card diz “Monitoramento no eSocial \+ Laudos”/).waitFor();assert.equal(await p.ficha.getByLabel('Texto (pode mudar se quiser)').isVisible(),false);await print(p,'23-msg-pergunta');
  await p.ficha.getByLabel('Outro serviço').fill('Levantamento psicossocial');await p.ficha.getByText('Falta o órgão.').waitFor();await p.ficha.getByRole('button',{name:'Sistemas do Ministério do Trabalho'}).click();const b=await copia();
  assert.ok(b.includes('que o Levantamento psicossocial da Auto Peças vai vencer em '+br(day(20))+', deixando')&&b.includes('fizemos esse laudo'),b);
  await abre('RNV Restaurante Serra');await p.ficha.getByRole('button',{name:'Pagamento',exact:true}).click();await p.ficha.getByText('Falta o vencimento.').waitFor();await p.ficha.getByLabel('Vencimento').fill(day(0));await p.ficha.getByText('Falta o valor.').waitFor();await p.ficha.getByLabel('Valor',{exact:true}).fill('450,00');await print(p,'24-msg-pagamento');
  await p.ficha.getByLabel('Texto (pode mudar se quiser)').fill('Editado à mão');assert.equal(await copia(),'Editado à mão');assert.equal(s.posts.length,0);
 });
 const lead=(id,nome,n,min,o={},x={})=>card(id,nome,'1',0,'',{tags:[],...x,lead:{lead_id:n,lead_firstname:nome.split(' ')[0],lead_lastname:nome.split(' ').slice(1).join(' '),created_at:day(-3)+' 10:'+String(min).padStart(2,'0')+':00',...o}}),PC={lead_source_original:'/sst/pcmso/'};
 await test('Duplicados: separa idêntico, provável e serviço diferente; marca só o que sobra e o Perdido abre em Duplicidade',{s:crm([lead(401,'Ana Souza',71,3,PC),lead(402,'Ana Souza',71,4,PC),lead(403,'Bruno Lima',72,5,PC),lead(404,'Bruno Lima',72,6),lead(405,'Carla Dias',73,7,{product_name_snapshot:'PGRSS'}),lead(406,'Carla Dias',73,8,{product_name_snapshot:'POP'}),lead(407,'Davi Rocha',74,9,PC),card(205,'Mercado Boa Praça','1',0,day(-9),{owner:24,tags:[4]})])},async(p,s)=>{
  const blocos=()=>s.log.filter(x=>x.rota==='cards-status').length;await p.aba('Clientes');await p.t(/^7 clientes$/);const de=blocos();await p.b('Duplicados',{exact:true}).click();await p.t('2 casos de duplicado');assert.equal(blocos()-de,1,'uma leitura só');
  await p.t('Mesmo cadastro, mesmo serviço, 1 minuto de diferença.');await p.t('Mesmo cadastro, falta o serviço em um deles, 1 minuto de diferença.');assert.equal(await p.linha('Carla Dias').count(),0);assert.equal(await p.linha('Davi Rocha').count(),0);assert.equal(await p.linha('Ana Souza').count(),2);await print(p,'20-duplicados');
  await p.b('Marcar o que sobra').click();await p.t('1 cliente marcado');assert.equal(await p.getByLabel('Marcar oportunidade 402 no SPHubs').isChecked(),true);assert.equal(await p.getByLabel('Marcar oportunidade 401 no SPHubs').isChecked(),false);
  await p.b(/^Perdido/).click();await p.ficha.getByRole('button',{name:'Marcar 1 cliente como perdido'}).waitFor();assert.equal(await p.ficha.getByText(/^Atenção/).count(),0);await print(p,'21-duplicados-perdido');await p.ficha.getByRole('button',{name:'Marcar 1 cliente como perdido'}).click();await p.gravou(1);
  assert.deepEqual([s.posts[0].r,s.posts[0].id,s.posts[0].loss_reason_id],['mark_lost','402','8']);await p.t('1 caso de duplicado');assert.equal(await p.linha('Ana Souza').count(),0);assert.equal(blocos()-de<=3,true);
  await p.getByLabel('Marcar oportunidade 403 no SPHubs').check();await p.getByLabel('Marcar oportunidade 404 no SPHubs').check();await p.b(/^Perdido/).click();await p.ficha.getByText('Atenção: todos os cards de Bruno Lima estão na lista. Não ficaria nenhum aberto.').waitFor();
 });
 await test('Duplicados: leitura que falha avisa e tenta de novo; não existe em Renovações',{s:crm([lead(401,'Ana Souza',71,3,PC),lead(402,'Ana Souza',71,4,PC),card(211,'Restaurante Serra','2',0,'')])},async(p,s)=>{
  await p.aba('Clientes');s.bloco=()=>null;await p.b('Duplicados',{exact:true}).click();await p.t(/Não consegui procurar os duplicados/);await p.waitForTimeout(800);assert.equal(s.log.filter(x=>x.rota==='cards-status').length,1,'não insiste sozinho');s.bloco=null;await p.b('Tentar de novo').click();await p.t('1 caso de duplicado');
  await p.b('Etapa',{exact:true}).click();await p.ficha.getByRole('button',{name:'Novo Lead'}).click();await p.ficha.getByRole('button',{name:/^Ver/}).click();await p.t(/^2 clientes$/);
  await p.b('Comercial',{exact:true}).click();await p.t('Restaurante Serra');assert.equal(await p.b('Duplicados',{exact:true}).count(),0);assert.equal(s.posts.length,0);
 });
 await test('Login do Paulo: nome, cards e tag são os dele',{eu:1,s:crm([card(221,'Ótica Central','1',0,day(-1),{owner:1,tags:[]}),card(223,'Pet Shop Lua','1',1,day(0),{owner:1,tags:[2]}),card(222,'Clínica Vale Verde','1',1,day(-2))])},async(p,s)=>{
  await p.b(/sem a sua tag/).click();await p.ficha.getByRole('button',{name:'Mudar 1 cliente'}).click();await p.gravou(1);assert.deepEqual(s.posts[0].tags,['2']);
  await p.t('Pet Shop Lua');await p.b('Mensagem pronta').first().click();await p.ficha.getByRole('button',{name:'Primeiro contato'}).click();await p.ficha.getByText('O card não diz o serviço').waitFor();await p.ficha.getByRole('button',{name:'PGR',exact:true}).click();await p.ficha.getByLabel('Empresa').fill('Pet Shop Lua');await p.ficha.getByRole('button',{name:'Copiar mensagem'}).click();assert.match((await p.evaluate(()=>copias))[0],/Sou o Paulo, especialista/);await p.b('Não respondeu').first().click();await p.gravou(3);assert.deepEqual(s.posts.slice(1).map(x=>[x.r,x.id]),[['save_interaction','223'],['complete_activity','223']]);assert.equal(await p.evaluate(()=>localStorage.getItem('sphubs-cadencia-v085')),null,'nada vai para os dados do Caio');
  await p.aba('Clientes');await p.b('Paulo',{exact:true}).waitFor();await p.linha('Ótica Central').waitFor();assert.equal(await p.linha('Clínica Vale Verde').count(),0);assert.equal(await p.evaluate(()=>localStorage.getItem('sphubs-interface-v1')),null);
 });
 await test('Cards não carregados no Kanban: marca, reagenda, põe tag, perde e abre',{s:crm(base().map(c=>({...c,oculto:![201].includes(c.id)})))},async(p,s)=>{
  assert.equal(await p.locator('.crm360-card').count(),1);await p.aba('Clientes');await p.b('Marcar todos').click();await p.t('5 clientes marcados');await p.waitForTimeout(1500);await p.t('5 clientes marcados');
  await p.b(/^Reagendar/).click();await p.ficha.getByLabel('Outra data').fill(day(9));await p.ficha.getByRole('button',{name:/^Reagendar 5/}).click();await p.gravou(5);assert.deepEqual(['201','202','203','204','207'].map(k=>pend(s.cards.get(k))[0].due_at.slice(0,10)),Array(5).fill(util(day(9))));
  await p.b('Limpar seleção').click();await p.b('Marcar Oficina Rota Sul').click();await p.b(/^Tag e responsável/).click();await p.ficha.getByRole('button',{name:'Igual ao responsável'}).click();await p.ficha.getByRole('button',{name:'Mudar 1 cliente'}).click();await p.gravou(6);assert.deepEqual(s.cards.get('203').tags,[11]);
  await p.b('Limpar seleção').click();await p.b('Marcar Hotel Beira Rio').click();await p.b(/^Perdido/).click();await p.ficha.getByRole('button',{name:'Preço'}).click();await p.ficha.getByRole('button',{name:/^Marcar 1/}).click();await p.gravou(7);assert.equal(s.cards.get('204').status,'lost');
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
 // ---------- Quando o CRM recusa, demora, muda ou some (0.12.0.0) ----------
 const enviado=s=>s.posts.map(x=>[x.r,x.id,x.pelo_quadro?'formulário':'direto']);
 await test('CRM recusa o envio direto: grava pelo formulário do próprio CRM e, depois de 3 cards, segue só por ele',{s:seis()},async(p,s)=>{
  const total=()=>[...s.cards.values()].reduce((q,c)=>q+c.inter.length,0),antes=total();s.on=r=>r==='save_interaction'&&!s.posts.at(-1).pelo_quadro?422:null;
  for(let v=1;v<=3;v++){await p.b('Não respondeu').first().click();await p.gravou(3*v);const x=enviado(s).slice(-3);assert.deepEqual(x.map(y=>[y[0],y[2]]),[['save_interaction','direto'],['save_interaction','formulário'],['complete_activity','direto']]);assert.equal(new Set(x.map(y=>y[1])).size,1);}
  await p.b('Não respondeu').first().click();await p.gravou(11);assert.deepEqual(enviado(s).slice(9).map(y=>[y[0],y[2]]),[['save_interaction','formulário'],['complete_activity','direto']]);
  assert.equal(total()-antes,4,'uma nota por cliente');
 });
 await test('CRM recusa também pelo formulário: nada fica gravado pela metade e o motivo aparece',{},async(p,s)=>{
  s.on=r=>r==='save_interaction'?422:null;await p.b('Não respondeu').first().click();await p.t(/1 gravação precisa de conferência/);assert.deepEqual(enviado(s),[['save_interaction','201','direto'],['save_interaction','201','formulário']]);
  await p.b('Ver',{exact:true}).click();await p.ficha.getByText(/O CRM não aceitou a gravação: Campo inválido/).waitFor();s.on=null;await p.ficha.getByRole('button',{name:'Tentar de novo'}).click();await p.gravou(4);assert.equal(s.cards.get('201').inter.length,2);assert.equal((await cad(p,'201')).n,2);
 });
 await test('Atendimento entra sem o próximo contato: leva o compromisso aberto para a data, sem repetir a nota',{},async(p,s)=>{
  s.on=(r,k,i)=>i===1?'sem_data':null;await p.b('Não respondeu').first().click();await p.gravou(2);
  assert.deepEqual(s.posts.map(x=>x.r),['save_interaction','postpone_activity']);assert.equal(s.cards.get('201').inter.length,2);assert.equal(pend(s.cards.get('201')).length,1);assert.equal(pend(s.cards.get('201'))[0].due_at.slice(0,10),s.posts[0].next_date);assert.equal((await cad(p,'201')).n,2);
 });
 await test('Registro que não chegou ao CRM: os outros passam na frente e ele vai de novo uma vez, com a mesma chave',{},async(p,s)=>{
  await p.clock.install();await p.recarregar();await p.lido();s.on=(r,k)=>k==='201'&&s.posts.filter(x=>x.id==='201').length===1?'sumiu':null;
  await p.b('Não respondeu').first().click();await p.t('Padaria Dois Irmãos');await p.b('Não respondeu').first().click();
  for(let i=0;s.posts.filter(x=>x.id==='202').length<2&&i<200;i++)await p.waitForTimeout(100);assert.deepEqual(s.posts.map(x=>[x.r,x.id]),[['save_interaction','201'],['save_interaction','202'],['complete_activity','202']]);
  await p.clock.fastForward(95000);await p.gravou(5);const r=s.posts.filter(x=>x.id==='201');assert.deepEqual(r.map(x=>x.r),['save_interaction','save_interaction','complete_activity']);assert.equal(r[0].idempotency_key,r[1].idempotency_key);assert.equal(s.cards.get('201').inter.length,2);
 });
 await test('Recusa por permissão num card: põe esse card de lado, sem recarregar, e grava os outros',{},async(p,s)=>{
  s.on=(r,k)=>k==='201'?403:null;await p.b('Não respondeu').first().click();await p.t(/1 gravação precisa de conferência/);assert.equal(s.posts.length,1);assert.equal(await p.b(/Recarregar/).count(),0);await p.b('Ver',{exact:true}).click();await p.ficha.getByText(/não deixa a sua conta gravar neste card/).waitFor();await p.ficha.getByRole('button',{name:'Voltar'}).first().click();
  await p.t('Padaria Dois Irmãos');await p.linha('Padaria Dois Irmãos').or(p.j.locator('.hero')).getByRole('button',{name:'Não respondeu'}).first().click();for(let i=0;s.posts.length<3&&i<100;i++)await p.waitForTimeout(100);assert.deepEqual(s.posts.slice(1).map(x=>[x.r,x.id]),[['save_interaction','202'],['complete_activity','202']]);
 });
 await test('Etapa nova ou renomeada no CRM: mover, assumir e pôr a tag funcionam',{s:crm(base(),{etapas:{1:{1:'Novo Lead',5:'Negociação',15:'Janela 24h',2:'Quente (proposta)',3:'AG. ASS./PAG',20:'Reativação'}}})},async(p,s)=>{
  s.cards.get('205').stage=20;s.cards.get('203').stage=2;const marca=k=>p.getByLabel('Marcar oportunidade '+k+' no SPHubs').check();
  await marca(201);await p.b(/^Mudar etapa/).click();await p.ficha.getByRole('button',{name:'Reativação'}).click();await p.ficha.getByRole('button',{name:'Mover 1 cliente para Reativação'}).click();await p.gravou(1);assert.equal(s.cards.get('201').stage,20);
  await p.b('Limpar seleção').click();await marca(205);await p.b(/^Tag e responsável/).click();await p.ficha.locator('.grp',{hasText:'Responsável'}).last().getByRole('button',{name:'Caio',exact:true}).click();await p.ficha.getByRole('button',{name:'Mudar 1 cliente'}).click();await p.gravou(2);assert.equal(s.cards.get('205').owner,137);
  await p.b('Limpar seleção').click();await marca(203);await p.b(/^Tag e responsável/).click();await p.ficha.getByRole('button',{name:'Igual ao responsável'}).click();await p.ficha.getByRole('button',{name:'Mudar 1 cliente'}).click();await p.gravou(3);assert.deepEqual(s.cards.get('203').tags,[11]);assert.equal(await p.j.getByText(/conferência/).count(),0);
 });
 await test('Leitura que falha na abertura volta sozinha, sem ninguém clicar',{s:crm(base(),{lento:1})},async(p,s)=>{
  let n=0;s.le=r=>r==='data'&&++n<=2?500:null;await p.recarregar();await p.t(/^Leitura parou/);const antes=s.log.length;assert.equal(await p.b('Atualizar').count(),1);
  await p.j.getByText(/^Lido às/).waitFor({timeout:120000});await p.t('Clínica Vale Verde');assert.ok(s.log.length>antes);
 });
 await test('Etapa, tag e responsável mudados aqui não fazem o card ser lido de novo na próxima atualização',{s:crm(base(),{cheia:true})},async(p,s)=>{
  await p.getByLabel('Marcar oportunidade 201 no SPHubs').check();await p.b(/^Mudar etapa/).click();await p.ficha.getByRole('button',{name:'Quente'}).click();await p.ficha.getByRole('button',{name:/^Mover 1/}).click();await p.gravou(1);await p.waitForTimeout(600);
  const antes=s.historicos||0;await p.b('Atualizar').click();await p.j.getByText(/^Lendo/).first().waitFor({timeout:4000}).catch(()=>{});await p.lido();await p.waitForTimeout(800);assert.equal((s.historicos||0)-antes,0,'histórico pedido à toa');
  // Contato registrado por fora continua sendo percebido.
  const c=s.cards.get('201');c.inter.push({kind:'interaction',id:mais(),activity_id:0,opportunity_id:201,created_at:day(0)+' 11:11:11',body:'Falei com o cliente'});c.mudou=day(0)+' 11:11:11';
  await p.b('Atualizar').click();await p.j.getByText(/^Lendo/).first().waitFor({timeout:4000}).catch(()=>{});await p.lido();await p.waitForTimeout(800);assert.equal((s.historicos||0)-antes,1);
 });
 await test('Teclas 1 a 4 e F com o card aberto não acionam a faixa escondida do painel antigo',{},async(p,s)=>{
  await p.locator('a[data-crm360-open-opportunity="201"]').click();await p.locator('[data-sphubs-card]').getByRole('button',{name:'Não respondeu'}).waitFor();await p.evaluate(()=>document.activeElement?.blur());
  for(const k of ['1','2','3','4','f'])await p.keyboard.press(k);await p.waitForTimeout(700);assert.equal(await p.evaluate(()=>[...document.querySelectorAll('.sr-confirm')].some(e=>!e.hidden)),false);
  await p.locator('[data-sphubs-card]').getByRole('button',{name:'Não respondeu'}).click();await p.gravou(2);assert.deepEqual(s.posts.map(x=>x.r),['save_interaction','complete_activity']);
 });
 await test('A seleção continua depois de gravar: tag, depois etapa, no mesmo grupo; Limpar seleção tira todos',{s:seis()},async(p,s)=>{
  const K=['300','301','302'],marcado=k=>p.getByLabel('Marcar oportunidade '+k+' no SPHubs').isChecked();for(const k of K){s.cards.get(k).tags=[];await p.getByLabel('Marcar oportunidade '+k+' no SPHubs').check();}
  await p.b('Atualizar').click();await p.waitForTimeout(400);await p.lido();s.atraso=900;
  await p.b(/^Tag e responsável/).click();await p.ficha.getByRole('button',{name:'Igual ao responsável'}).click();await p.ficha.getByRole('button',{name:'Mudar 3 clientes'}).click();
  // Enquanto grava, os botões esperam; o de limpar não.
  await p.t(/3 clientes marcados\. Gravando \d…/);await print(p,'14-gravando');assert.equal(await p.b(/^Mudar etapa/).isDisabled(),true);assert.equal(await p.b('Limpar seleção').isEnabled(),true);
  await p.gravou(3);await p.t(/^3 clientes marcados$/);await print(p,'15-continua');for(const k of K)assert.equal(await marcado(k),true);
  await p.b(/^Mudar etapa/).click();await p.ficha.getByRole('button',{name:'Quente'}).click();await p.ficha.getByRole('button',{name:'Mover 3 clientes para Quente'}).click();await p.gravou(6);for(const k of K){assert.equal(s.cards.get(k).stage,2);assert.deepEqual(s.cards.get(k).tags,[11]);}
  await p.t(/^3 clientes marcados$/);await p.b('Limpar seleção').click();await p.waitForTimeout(500);for(const k of K)assert.equal(await marcado(k),false);assert.equal(await p.b(/^Mudar etapa/).count(),0);
 });
 await test('Perdido sai da seleção, Desfazer devolve, e o que um atalho de Hoje marcou não fica marcado',{},async(p,s)=>{
  const marca=k=>p.getByLabel('Marcar oportunidade '+k+' no SPHubs');for(const k of ['201','203'])await marca(k).check();
  const perde=async()=>{await p.b(/^Perdido/).click();await p.ficha.locator('.row',{hasText:'Clínica Vale Verde'}).waitFor();await p.ficha.getByRole('button',{name:'Desistência'}).click();await p.ficha.getByRole('button',{name:/^Marcar 2/}).click();};
  await perde();await p.b('Desfazer').click();await p.t('2 clientes marcados');assert.equal(s.posts.length,0);
  await marca('204').check();await p.b(/^Perdido/).click();await p.ficha.getByRole('button',{name:'Desistência'}).click();await p.ficha.getByRole('button',{name:/^Marcar 3/}).click();await p.gravou(3);await p.waitForTimeout(5500);assert.equal(await p.b(/^Mudar etapa/).count(),0);
  await p.b(/cards de quem saiu/).click();await p.ficha.getByRole('button',{name:'Voltar'}).click();await p.t('2 clientes marcados');await p.b('Limpar seleção').click();
  await marca('202').check();await p.aba('Hoje');await p.b('Não respondeu').first().click();await p.gravou(5);await p.t('1 cliente marcado');
 });
 await test('Atalho de Hoje não deixa marcado quem a pessoa não marcou',{},async(p,s)=>{
  await p.b(/sem a sua tag/).click();await p.ficha.getByRole('button',{name:'Mudar 1 cliente'}).click();assert.equal(await p.getByLabel('Marcar oportunidade 203 no SPHubs').isChecked(),false);await p.b('Desfazer').count();await p.gravou(1);await p.waitForTimeout(5500);assert.equal(await p.b('Limpar seleção').count(),0);
 });
 await test('Resultados mostra o motivo com o nome do botão de Perdido, e o detalhe embaixo',{},async(p,s)=>{
  await p.getByLabel('Marcar oportunidade 201 no SPHubs').check();await p.b(/^Perdido/).click();await p.ficha.getByRole('button',{name:'Desistência'}).click();await p.ficha.getByRole('button',{name:/^Marcar 1/}).click();await p.gravou(1);
  await p.getByLabel('Marcar oportunidade 202 no SPHubs').check();await p.b(/^Perdido/).click();await p.ficha.getByRole('button',{name:'Sem orçamento'}).click();await p.ficha.getByRole('button',{name:/^Marcar 1/}).click();await p.gravou(2);
  await p.getByLabel('Marcar oportunidade 203 no SPHubs').check();await p.b(/^Perdido/).click();await p.ficha.getByRole('button',{name:'Outro',exact:true}).click();await p.ficha.getByLabel('Qual motivo?').fill('empresa encerrou as atividades');await p.ficha.getByRole('button',{name:/^Marcar 1/}).click();await p.gravou(3);await p.waitForTimeout(2500);
  await p.aba('Resultados');const linha=n=>p.j.locator('.brow',{has:p.getByText(n,{exact:true})});await p.t('Desistência');await p.t('Sem orçamento');await p.t('Empresa encerrada: 1');assert.equal(await p.j.getByText('Sem necessidade atual').count(),0);await linha('Outro').getByText('Empresa encerrada: 1').waitFor();await linha('Outro').scrollIntoViewIfNeeded();await print(p,'16-motivos');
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
 const venda=(id,dia,valor,x={})=>card(id,'Venda '+id,'1',0,'',{status:'won',won_at:dia+' 10:00:00',final:valor,...x}),vendas=p=>p.j.locator('[data-vendas]');
 await test('Resultados lê vendas, valor, perdas e tentativas do CRM sozinho, e o navegador vazio não faz falta',{s:crm([...base(),venda(301,day(0),'1000.50'),venda(302,day(0),'200.00'),venda(303,day(-45),'50.00'),venda(304,day(0),'999.00',{owner:24}),venda(305,day(0),'70.00',{p:'2'}),card(311,'Perdido A','1',2,'',{status:'lost',lost_at:day(0)+' 09:00:00',reason:'Sem retorno'}),card(312,'Perdido B','1',0,'',{status:'lost',lost_at:day(0)+' 09:00:00',reason:'Duplicidade'})])},async(p,s)=>{
  await p.aba('Resultados');await p.b('30 dias').click();await p.t('2 vendas');await p.t(/^R\$\s1\.200,50$/);await p.t(/^Nos 30 dias anteriores: 1 venda, R\$\s50,00\.$/);await p.t(/^1 perdido\. Nos 30 dias anteriores: nenhum\.$/);await p.t(/^Lido no CRM: \d{2}:\d{2}\.$/);
  const procurou=async n=>{for(let i=0;i<100&&await p.j.locator('.brow',{hasText:'Clientes que você procurou'}).locator('strong').innerText().catch(()=>'')!==n;i++)await p.waitForTimeout(100);assert.equal(await linha('Clientes que você procurou').innerText(),n);};
  // 201 e 202 abertos com nota de retomada + o perdido 311.
  const linha=n=>p.j.locator('.brow',{hasText:n}).locator('strong');await procurou('3');assert.equal(await linha('Vendas').innerText(),'2');assert.equal(await p.j.getByText('Receberam proposta').count(),0,'barra zerada');assert.equal(await p.j.getByText('Responderam').count(),0);await p.t(/^Nenhuma resposta marcada|Nenhuma resposta marcada neste navegador/);await print(p,'10b-vendas');
  const listas=()=>s.log.filter(x=>/opportunities$/.test(x.rota)).length,n=listas(),h=s.historicos;await p.waitForTimeout(4000);assert.equal(listas(),n,'ficou relendo a lista');assert.equal(s.historicos,h,'ficou relendo históricos');
  // Outro navegador, ou dados apagados: tudo volta.
  await p.evaluate(()=>new Promise(z=>{localStorage.removeItem('sphubs-resultados-crm-v1');const q=indexedDB.deleteDatabase('sphubs-eventos');q.onsuccess=q.onerror=q.onblocked=z;}));await p.recarregar();await p.aba('Resultados');await p.b('30 dias').click();await p.t('2 vendas');await p.t('Clientes que você procurou');await p.t(/^Lido no CRM/);await procurou('3');
  await p.b('Comercial').click();await p.t('1 venda');await p.t(/^R\$\s70,00$/);assert.equal(s.posts.length,0,'gravou no CRM');
 });
 await test('Resultados mostra o andamento ao vivo, para quando a pessoa pede e continua de onde parou',{s:crm([...base(),...Array.from({length:230},(_,i)=>venda(1000+i,day(0),'10.00'))])},async(p,s)=>{
  let solta;const trava=new Promise(z=>solta=z);let blocos=0;s.espera=rota=>rota==='cards-status'&&++blocos===2?trava:null;
  await p.aba('Resultados');await p.t('Lendo vendas no CRM: 100 de 230…');await p.t('100 vendas até agora');await print(p,'10c-lendo');await p.b('Parar leitura').click();solta();await p.b('Parar leitura').waitFor({state:'detached'});await p.waitForTimeout(3000);assert.equal(blocos,2,'continuou depois de parar');
  await p.b('Atualizar').click();await p.t('230 vendas');await p.t(/^Lido no CRM/);
 });
 await test('Resultados: falha do CRM mantém os números, diz o motivo e tenta de novo; tabela diferente não apaga nada',{s:crm([...base(),venda(301,day(0),'300.00')])},async(p,s)=>{
  await p.aba('Resultados');await p.t('1 venda');await p.t(/^Lido no CRM/);s.lista='<p>Página nova</p>';await p.b('Atualizar').click();await p.t(/^Leitura parou: A lista de oportunidades do CRM mudou de formato\. Tento de novo às/);assert.match(await vendas(p).innerText(),/1 venda/);
  s.lista='';await p.lido();await p.b('Atualizar').click();await p.t(/^Lido no CRM/);assert.equal(await p.j.getByText(/^Leitura parou/).count(),0);
 });
 await test('Resultados: venda que reabriu sai da conta e venda nova entra',{s:crm([...base(),venda(301,day(0),'300.00'),venda(302,day(0),'40.00')])},async(p,s)=>{
  await p.aba('Resultados');await p.t('2 vendas');await p.t(/^Lido no CRM/);Object.assign(s.cards.get('301'),{status:'open',won_at:null});s.cards.get('302').final='45.00';s.cards.set('303',venda(303,day(0),'5.00'));
  await p.b('Atualizar').click();await p.t(/^R\$\s50,00$/);await p.t('2 vendas');
 });
 await test('Resultados, Ajustes e volta ao painel antigo',{},async(p,s)=>{
  await p.aba('Cadência');await print(p,'9-cadencia');await p.aba('Resultados');await p.t('Do contato até a venda');await p.t('Por que você perdeu');await print(p,'10-resultados');await p.b('Ajustes').click();await print(p,'11-ajustes');
  await p.b(/^Dias da cadência/).click();await p.ficha.getByRole('button',{name:'Mais um dia, 6ª tentativa'}).click();await p.ficha.getByRole('button',{name:'Salvar'}).click();assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('sphubs-cadencia-ajustes-v085')).novo.dias[5]),15);
  await p.b(/^Quando sugerir perdido/).click();await p.ficha.getByRole('button',{name:'Mais, Tentativas feitas'}).click();await p.ficha.getByRole('button',{name:'Salvar'}).click();await p.t(/6 tentativas/);
  await p.b(/^Voltar ao painel antigo/).click();const old=p.locator('#sphubs-carteira-v02');await old.getByRole('button',{name:'Meu dia',exact:true}).waitFor();assert.equal(await p.j.isVisible(),false);await old.getByRole('button',{name:'Interface nova'}).click();await p.b('Recolher').waitFor();assert.equal(await old.isVisible(),false);
 });
 // A pasta do teste é a área reservada do Chromium: mesma forma de ler e gravar da pasta de verdade.
 const pasta=(p,fn)=>p.evaluate(async fn=>{const d=await (await navigator.storage.getDirectory()).getDirectoryHandle('copia',{create:true}),o={};for await(const [n,h] of d.entries())o[n]=await (await h.getFile()).text();return o;}),
  escolhe=p=>p.evaluate(()=>{window.showDirectoryPicker=async()=>(await navigator.storage.getDirectory()).getDirectoryHandle('copia',{create:true});}),
  registros=p=>p.evaluate(()=>new Promise((z,r)=>{const q=indexedDB.open('sphubs-eventos');q.onerror=()=>r(q.error);q.onsuccess=()=>{const db=q.result;if(!db.objectStoreNames.contains('eventos')){db.close();return z([]);}const g=db.transaction('eventos').objectStore('eventos').getAll();g.onsuccess=()=>{db.close();z(g.result);};};})),
  limpa=p=>p.evaluate(async()=>{localStorage.clear();for(const {name} of await indexedDB.databases())await new Promise(z=>{const q=indexedDB.deleteDatabase(name);q.onsuccess=q.onerror=q.onblocked=z;});});
 await test('Cópia: liga, grava, apaga tudo no navegador e volta da pasta sem duplicar',{s:crm([...base(),venda(301,day(0),'300.00')])},async(p,s)=>{
  await escolhe(p);await p.b('Respondeu',{exact:true}).first().click();await p.aba('Resultados');await p.t(/^Lido no CRM/);for(let i=0;i<50&&!(await registros(p)).length;i++)await p.waitForTimeout(100);
  const antes=await registros(p);assert.ok(antes.some(e=>e.eventType==='resposta_confirmada'));
  await p.b('Ajustes').click();await print(p,'20-copia-desligada');await p.b(/^Cópia no Google Drive/).click();await p.t(/^Pasta copia\. Última cópia: /);await print(p,'21-copia-ligada');
  let a=await pasta(p);const mes=Object.keys(a).find(n=>/^historico-137-\d{4}-\d{2}\.json$/.test(n));assert.equal(JSON.parse(a[mes]).eventos.length,antes.length);const banco=(a,n)=>JSON.parse(a[n+'-137.json']).registros;
  assert.equal(banco(a,'vendas-e-perdas')['301'].valor,300);assert.equal(banco(a,'vendas-e-perdas')['301'].nome,'Venda 301');assert.equal(banco(a,'clientes-abertos')['202'].nome,'Padaria Dois Irmãos');
  assert.ok(Object.values(banco(a,'contatos-dos-clientes')['201']).some(x=>/Retomada 1/.test(x.texto)));const [quem]=Object.entries(banco(a,'cadencia')).find(([,x])=>x.st==='respondeu');
  assert.doesNotMatch(await p.evaluate(()=>Object.entries(localStorage).filter(([k])=>/copia/.test(k)).join()),/Vale Verde|Padaria|Venda 301/,'nome de cliente no navegador');
  // Uma mudança nova sobrescreve o registro do card, sem criar outro.
  const total=Object.keys(banco(a,'cadencia')).length;s.cards.get('202').nome='Padaria Nova';s.cards.get('202').lock++;s.cards.get('202').mudou=now();await p.b('Atualizar').click();await p.waitForTimeout(500);await p.lido();
  await p.b(/^Cópia no Google Drive/).click();for(let i=0;i<50&&banco(a,'clientes-abertos')['202'].nome!=='Padaria Nova';i++){await p.waitForTimeout(100);a=await pasta(p).catch(()=>a);}
  assert.equal(banco(a,'clientes-abertos')['202'].nome,'Padaria Nova');assert.equal(Object.keys(banco(a,'cadencia')).length,total);
  await limpa(p);await p.recarregar();await escolhe(p);assert.equal((await registros(p)).length,0);
  await p.b('Ajustes').click();await p.b(/^Cópia no Google Drive/).click();await p.t(/(voltou|voltaram) de lá/);assert.deepEqual((await registros(p)).map(e=>e.eventId).sort(),antes.map(e=>e.eventId).sort());
  assert.equal(await p.evaluate(q=>{const [f,k]=q.split(':');return JSON.parse(localStorage.getItem('sphubs-cadencia-v085'))[f][k].st;},quem),'respondeu','a situação da cadência não voltou');
  await p.b(/^Cópia no Google Drive/).click();await p.waitForTimeout(800);assert.equal((await registros(p)).length,antes.length);assert.equal(JSON.parse((await pasta(p))[mes]).eventos.length,antes.length,'duplicou');
  // Depois de recarregar, a pasta continua ligada sem pedir nada.
  await p.recarregar();await p.b('Ajustes').click();await p.t(/^Pasta copia\. Última cópia: /);
  await p.b(/^Desligar a cópia/).click();await p.b(/^Cópia no Google Drive.*Ligar/s).waitFor();assert.ok((await pasta(p))[mes]);
 });
 await test('Cópia: arquivo estragado é guardado à parte, permissão perdida avisa e a gravação no CRM não depende dela',{},async(p,s)=>{
  await escolhe(p);await p.b('Respondeu',{exact:true}).first().click();for(let i=0;i<50&&!(await registros(p)).length;i++)await p.waitForTimeout(100);await p.b('Ajustes').click();await p.b(/^Cópia no Google Drive/).click();await p.t(/^Pasta copia\. Última cópia: /);
  const mes=Object.keys(await pasta(p)).find(n=>/^historico-/.test(n));await p.evaluate(async n=>{const d=await (await navigator.storage.getDirectory()).getDirectoryHandle('copia'),w=await (await d.getFileHandle(n)).createWritable();await w.write('{"tipo":"sph');await w.close();},mes);
  await p.b(/^Trocar a pasta/).click();let a={};for(let i=0;i<50&&!Object.keys(a).some(n=>/estragado/.test(n));i++){await p.waitForTimeout(100);a=await pasta(p);}await p.waitForTimeout(500);a=await pasta(p);assert.ok(JSON.parse(a[mes]).eventos.length);assert.equal(a[Object.keys(a).find(n=>/estragado/.test(n))],'{"tipo":"sph');
  await p.evaluate(()=>{window.perm='prompt';FileSystemHandle.prototype.queryPermission=async()=>window.perm;FileSystemHandle.prototype.requestPermission=async()=>window.perm='granted';});
  await p.b(/^Cópia no Google Drive/).click();await p.t(/^O Chrome pede a permissão da pasta copia de novo/);await p.aba('Hoje');await p.t(/^A cópia no Google Drive parou/);await print(p,'22-copia-parada');
  await p.b('Não respondeu').first().click();await p.gravou(2);await p.b('Ajustes').click();await p.b(/^Cópia no Google Drive/).click();await p.t(/^Pasta copia\. Última cópia: /);await p.aba('Hoje');assert.equal(await p.j.getByText(/^A cópia no Google Drive parou/).count(),0);
 });
 // Notificações do CRM: 60 no total, com 1 contrato e 3 pagamentos no meio de tarefas e faturas visualizadas.
 const br=d=>d.split('-').reverse().join('/'),aviso=(id,link,description,n=0,lido='0')=>({id:String(id),link,description,isread:'1',isread_inline:lido,date:'x',full_date:br(day(-n))+' 10:'+String(id%60).padStart(2,'0')+':00'});
 const avisos=()=>[aviso(900,'contracts/contract/70','Contrato com assunto <b>PGR</b> foi assinado pelo cliente'),aviso(899,'#taskid=5','comentou a tarefa'),aviso(898,'payments/payment/90','Novo pagamento de fatura'),aviso(897,'payments/payment/91','Novo pagamento de fatura'),aviso(896,'invoices/list_invoices/8','Uma fatura foi visualizada'),...Array.from({length:40},(_,i)=>aviso(890-i,'#taskid='+i,'atribuida uma tarefa',1)),aviso(800,'payments/payment/92','Novo pagamento de fatura',2),aviso(799,'payments/payment/80','Novo pagamento de fatura',3,'1'),...Array.from({length:13},(_,i)=>aviso(700-i,'payments/payment/'+i,'Novo pagamento de fatura',9))];
 const tabelas=p=>p.context().route(/\/admin\/(payments|contracts)\/table|\/crm_kanban360\/opportunities\?q=/,r=>{const u=r.request().url(),cl=(c,n)=>'<a href="https://teste.invalid/admin/clients/client/'+c+'">'+n+'</a>';
  if(/opportunities/.test(u))return r.fulfill({contentType:'text/html',body:'<table><tbody></tbody></table>'});
  const rows=/payments/.test(u)?[[90,1,'ALFA'],[91,1,'ALFA'],[92,2,'BETA'],[80,2,'BETA']].map(([k,c,n])=>['<a href="/admin/payments/payment/'+k+'">'+k+'</a>','<a href="/admin/invoices/list_invoices/1">F</a>','PIX','E',cl(c,n),'R$100,00',br(day(0))]):[['70','<a href="https://teste.invalid/admin/contracts/contract/70">PGR + PCMSO</a>',cl(3,'GAMA'),'PGR','R$400,00',br(day(0)),br(day(365)),'','<span>Assinado</span>']];
  return r.fulfill({json:{recordsFiltered:rows.length,data:rows}});});
 const sino=p=>p.j.locator('.bell b');
 await test('Avisos: o sino mostra só assinaturas e pagamentos, com nome, e Visto marca também no CRM',{s:crm(base(),{avisos:avisos()})},async(p,s)=>{
  await tabelas(p);await sino(p).getByText('4',{exact:true}).waitFor({timeout:40000});await p.b('Recolher').click();assert.equal(await sino(p).isVisible(),true,'número some com a janela recolhida');await print(p,'12-sino-recolhido');
  await p.b('4 avisos sem ver').click();await p.t('GAMA');await p.t('Assinou o contrato: PGR + PCMSO');await p.t(/^Pagou 2 faturas, R\$\s200,00$/);await print(p,'13-avisos');assert.equal(await p.j.getByText(/tarefa|visualizada/).count(),0);assert.equal((s.vistos||[]).length,0,'ler marcou alguma coisa');
  await p.linha('GAMA').getByRole('button',{name:'Visto'}).click();await sino(p).getByText('3',{exact:true}).waitFor();await p.waitForTimeout(800);assert.deepEqual(s.vistos,['900']);
  await p.b('Marcar todas como vistas').click();await p.t('Nenhum aviso novo');await p.waitForTimeout(1500);assert.equal(await sino(p).isVisible(),false);assert.deepEqual([...s.vistos].sort(),['800','897','898','900']);assert.equal(s.avisos.filter(x=>/task|invoices/.test(x.link)&&x.isread_inline==='1').length,0,'marcou aviso que não é da central');
  await print(p,'14-avisos-vistos');await p.recarregar();await p.waitForTimeout(1000);assert.equal(await sino(p).isVisible(),false);assert.equal(s.posts.length,0);
 });
 await test('Avisos: chega um novo, o que foi marcado no CRM some, e a falha diz o motivo sem apagar nada',{s:crm(base(),{avisos:avisos()})},async(p,s)=>{
  await tabelas(p);await sino(p).getByText('4',{exact:true}).waitFor({timeout:40000});await p.b('4 avisos sem ver').click();
  s.avisos.unshift(aviso(901,'payments/payment/93','Novo pagamento de fatura'));s.avisos.find(x=>x.id==='800').isread_inline='1';const antes=s.log.length;await p.b('Atualizar').click();await p.t('Pagamento nº 93');await sino(p).getByText('4',{exact:true}).waitFor();assert.ok(s.log.slice(antes).filter(x=>/notifications/.test(x.url)).length<=4);
  s.avisosFora=true;await p.b('Atualizar').click();await p.t(/^Não conferido\./);await p.t('Pagamento nº 93');s.avisosFora=false;await p.evaluate(()=>{for(const k of Object.keys(localStorage))if(/^sphubs-net/.test(k))localStorage.removeItem(k);});
  await p.evaluate(()=>jQuery.ajax({url:'/admin/misc/mark_all_notifications_as_read_inline/'}));await p.t('Nenhum aviso novo');assert.equal((s.vistos||[]).length,0);
 });
 await test('Avisos: visto que o CRM não guardou é enviado de novo, no máximo 3 vezes, e continua visto aqui',{s:crm(base(),{avisos:avisos(),vistoFalha:true})},async(p,s)=>{
  await tabelas(p);await sino(p).getByText('4',{exact:true}).waitFor({timeout:40000});await p.b('4 avisos sem ver').click();await p.t('GAMA');await p.linha('GAMA').getByRole('button',{name:'Visto'}).click();await sino(p).getByText('3',{exact:true}).waitFor();
  for(let i=0;i<5;i++){await p.waitForTimeout(900);await p.b('Atualizar').click();await p.j.getByText(/^Conferido às/).waitFor();}await p.waitForTimeout(900);assert.deepEqual(s.vistos,['900','900','900']);await sino(p).getByText('3',{exact:true}).waitFor();
 });
 await test('Avisos: duas abas, uma lê por vez e o visto de uma vale na outra',{s:crm(base(),{avisos:avisos()})},async(p,s)=>{
  await tabelas(p);await sino(p).getByText('4',{exact:true}).waitFor({timeout:40000});const {aba}=require('./crm-ficticio.cjs'),q=await aba(p.context(),s),antes=s.log.filter(x=>/notifications/.test(x.url)).length;await sino(q).getByText('4',{exact:true}).waitFor();await q.waitForTimeout(12000);assert.equal(s.log.filter(x=>/notifications/.test(x.url)).length,antes,'a segunda aba leu tudo de novo');
  await q.b('4 avisos sem ver').click();await q.b('Marcar todas como vistas').click();await p.waitForTimeout(1500);assert.equal(await sino(p).isVisible(),false);await q.close();
 });
 await browser.close();if(ruim){console.error(ruim+' cenário(s) falharam');process.exit(1);}
})().catch(e=>{console.error(e);process.exit(1);});
