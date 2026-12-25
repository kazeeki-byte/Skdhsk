// node tests/crm-doente.cjs · O CRM recusa, cai, demora ou encerra a sessão no meio das gravações. CRM fictício, nomes inventados.
// FILTRO=texto roda só os cenários com esse texto; PARTE=1/3 roda um terço deles. As esperas longas andam pelo relógio do teste, sem esperar de verdade.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),{day,util,card,base,crm,pend,contexto,aba}=require('./crm-ficticio.cjs');
const varios=(n,x={})=>Array.from({length:n},(_,i)=>card(300+i,'Empresa '+(300+i),'1',0,day(-3),x));
const ids=(a,b)=>Array.from({length:b-a},(_,i)=>String(a+i)),W=ms=>new Promise(z=>setTimeout(z,ms));
const jobs=p=>p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('sphubs-janela-pedido-')).map(k=>JSON.parse(localStorage.getItem(k))));
const erros=async p=>(await jobs(p)).filter(j=>j.st==='erro');
const ate=async(fn,o,ms=15000)=>{const t=Date.now();while(Date.now()-t<ms){if(await fn())return;await W(60);}throw Error('não aconteceu: '+o);};
const enviou=(s,q)=>ate(()=>s.posts.length>=q,'enviar '+q);
// Anda o relógio da página aos poucos, dando tempo de verdade para as respostas chegarem.
const anda=async(p,seg,passo=2)=>{for(let t=0;t<seg;t+=passo){await p.clock.fastForward(passo*1000);await W(35);}};
(async()=>{
 const browser=await chromium.launch(),[parte,partes]=(process.env.PARTE||'1/1').split('/').map(Number);let n=0,i=0,ruim=0;
 async function test(name,o,fn){
  if(process.env.FILTRO&&!new RegExp(process.env.FILTRO,'i').test(name)||i++%partes!==parte-1)return;const s=o.s,t=Date.now();let p,cx;
  try{cx=await contexto(browser,s);if(o.relogio)await cx.clock.install();p=await aba(cx,s,o);await fn(p,s);assert.deepEqual(p.erros,[]);assert.equal(p.dialogos,o.dialogos||0,'confirmações do navegador');console.log(++n,name,'('+Math.round((Date.now()-t)/1000)+' s)');}
  catch(e){ruim++;console.error('FALHOU',name,p?.erros,'\n',e.stack.slice(0,900),'\n',await p?.evaluate(()=>document.querySelector('#sphubs-interface-v1')?.shadowRoot.querySelector('.tool')?.innerText.slice(0,900)).catch(()=>''),'\n',JSON.stringify(await jobs(p).catch(()=>'')).slice(0,1200),'\n',JSON.stringify(s.posts.map(x=>x.id+' '+x.r)).slice(0,600));}
  finally{await cx?.close();}
 }
 const marca=async(p,ks)=>{for(const k of ks)await p.getByLabel('Marcar oportunidade '+k+' no SPHubs').evaluate(e=>e.click());};
 const reagendar=async(p,q,d=9)=>{await p.b(/^Reagendar/).click();await p.ficha.getByLabel('Outra data').fill(day(d));await p.ficha.getByRole('button',{name:new RegExp('^Reagendar '+q+' para')}).click();};
 const quente=async(p,q)=>{await p.b(/^Mudar etapa/).click();await p.ficha.getByRole('button',{name:'Quente'}).click();await p.ficha.getByRole('button',{name:new RegExp('^Mover '+q)}).click();};
 const assumir=async p=>{await marca(p,['205']);await p.b(/^Tag e responsável/).click();await p.ficha.getByRole('button',{name:'Igual ao responsável'}).click();await p.ficha.locator('.grp',{hasText:'Responsável'}).last().getByRole('button',{name:'Caio',exact:true}).click();await p.ficha.getByRole('button',{name:'Mudar 1 cliente'}).click();};

 await test('Sem permissão num card: ele fica de lado na hora e os outros clientes seguem, sem recarregar',{s:crm(base())},async(p,s)=>{
  s.on=r=>r==='move_stage'?403:null;await marca(p,['203']);await quente(p,1);await p.t(/O CRM não deixa a sua conta gravar neste card/);assert.equal(await p.b(/Recarregar/).count(),0);
  await p.b('Não respondeu').first().click();await enviou(s,3);await ate(async()=>(await jobs(p)).length===1,'só o recusado na fila');assert.equal((await erros(p))[0].id,'203');
 });
 await test('Lote inteiro sem permissão: três recusas bastam, e uma tela resolve todas',{s:crm(varios(9))},async(p,s)=>{
  s.on=()=>403;await marca(p,ids(300,309));await reagendar(p,9);await p.t('9 gravações precisam de conferência');assert.equal(s.posts.length,3);assert.equal(await p.b(/Recarregar/).count(),0);
  s.on=null;await p.b('Ver',{exact:true}).click();await p.ficha.getByRole('button',{name:'Tentar as 9 de novo'}).click();await enviou(s,12);await ate(async()=>!(await jobs(p)).length,'gravar todas');for(const k of ids(300,309))assert.equal(pend(s.cards.get(k))[0].due_at.slice(0,10),util(day(9)));
 });
 await test('Descartar todas pede um segundo toque e a tela volta a mostrar o que está no CRM',{s:crm(varios(4))},async(p,s)=>{
  s.on=()=>403;await marca(p,ids(300,304));await reagendar(p,4);await p.t('4 gravações precisam de conferência');await p.b('Ver',{exact:true}).click();
  await p.ficha.getByRole('button',{name:'Descartar as 4'}).click();assert.equal((await jobs(p)).length,4);await p.ficha.getByRole('button',{name:'Confirmar: descartar as 4'}).click();await ate(async()=>!(await jobs(p)).length,'descartar');await p.t('Nada para conferir.');assert.equal(pend(s.cards.get('300'))[0].due_at.slice(0,10),day(-3));
 });
 await test('Campo inválido (422): diz o motivo na hora, sem ficar tentando',{s:crm(varios(6))},async(p,s)=>{
  s.on=(r,k)=>['301','304'].includes(k)?422:null;await marca(p,ids(300,306));await reagendar(p,6);await p.t('2 gravações precisam de conferência');await ate(async()=>(await jobs(p)).length===2,'gravar os outros quatro');
  for(const j of await erros(p)){assert.match(j.err,/não aceitou a nova data: Campo inválido/);assert.ok(!j.sent);}assert.equal(s.posts.length,6);
 });
 await test('CRM fora do ar por 3 minutos no meio do lote: a fila espera inteira e termina sozinha',{s:crm(varios(8)),relogio:true},async(p,s)=>{
  await marca(p,ids(300,308));await reagendar(p,8);await anda(p,6);await enviou(s,2);s.caiu=502;await anda(p,90);assert.equal((await erros(p)).length,0,'com 90 s fora do ar');await p.t(/O CRM não está respondendo|o CRM não está respondendo/);
  await anda(p,90);assert.equal((await erros(p)).length,0,'com 3 min fora do ar');s.caiu=0;await anda(p,64);await ate(async()=>{await anda(p,2);return !(await jobs(p)).length;},'terminar depois que voltou',25000);
  assert.ok(s.posts.length<=9,'no máximo a que estava saindo é repetida: '+s.posts.length);for(const k of ids(300,308))assert.equal(pend(s.cards.get(k))[0].due_at.slice(0,10),util(day(9)));
 });
 await test('Card que o CRM não consegue abrir, com o resto funcionando: só ele fica de lado',{s:crm(varios(3)),relogio:true},async(p,s)=>{
  s.le=(r,k)=>k==='301'&&r!=='timeline'?500:0;await marca(p,ids(300,303));await reagendar(p,3);await anda(p,20);await ate(()=>s.posts.length>=2,'gravar os outros dois');await anda(p,150);
  await ate(async()=>(await erros(p)).length===1,'desistir do card');const j=await erros(p);assert.equal(j[0].id,'301');assert.match(j[0].err,/não respondeu para este card/);assert.ok(!s.posts.some(x=>x.id==='301'));
 });
 await test('Sessão encerrada com desvio para a tela de entrada: pede para recarregar, não culpa a internet',{s:crm(base())},async(p,s)=>{
  s.saiu=1;await p.b('Não respondeu').first().click();await p.t(/Sessão do CRM expirou.*Nada se perdeu/);await p.b('Recarregar e continuar').waitFor();assert.equal(s.posts.length,0);
  s.saiu=0;await p.recarregar(()=>p.b('Recarregar e continuar').click());await enviou(s,2);await ate(async()=>!(await jobs(p)).length,'gravar depois de recarregar');
 });
 await test('Consulta que o CRM repete sozinho e recusa não para as gravações',{s:Object.assign(crm(base()),{consultas:true})},async(p,s)=>{
  await p.evaluate(()=>{for(let i=0;i<8;i++){const x={status:403};jQuery(document).trigger('ajaxSend',[x,{url:'/admin/crm_kanban360/'+(i%2?'kanban/new_opportunities':'opportunity_center/load/203'),type:'GET'}]);jQuery(document).trigger('ajaxComplete',[x]);}});
  const t=Date.now();await p.b('Não respondeu').first().click();await enviou(s,2);assert.ok(Date.now()-t<4000);
 });
 await test('Atendimento entrou e o CRM não deixou concluir o anterior: diz que gravou em parte',{s:crm(base())},async(p,s)=>{
  s.on=r=>r==='complete_activity'?403:null;await p.b('Não respondeu').first().click();await p.t(/gravou em parte\. O atendimento e o novo contato entraram/);const j=await erros(p);assert.equal(j[0].kind,'parte');
  // Tentar de novo só conclui o que faltou.
  s.on=null;await p.b('Ver',{exact:true}).click();await p.ficha.getByText(/^Gravou em parte/).waitFor();await p.ficha.getByRole('button',{name:'Tentar de novo'}).click();await ate(async()=>!(await jobs(p)).length,'concluir');assert.deepEqual(s.posts.map(x=>x.r),['save_interaction','complete_activity','complete_activity']);
 });
 // O CRM pede para esperar (429) com o atendimento já registrado: a fila espera e termina sozinha, sem erro e sem repetir o atendimento.
 const espera429=async(p,s,quais)=>{await p.b('Não respondeu').first().click();await p.t(/esperando (para tentar de novo|o CRM voltar)/);assert.equal((await erros(p)).length,0);await anda(p,100);await ate(async()=>{await anda(p,2);return !(await jobs(p)).length;},'terminar sozinha');
  assert.deepEqual(s.posts.map(x=>x.r),quais);const c=s.cards.get('201');assert.equal(c.inter.filter(x=>/Retomada 2/.test(x.body)).length,1);assert.equal(pend(c).length,1);assert.equal(await p.b(/Recarregar/).count(),0);};
 await test('O CRM pede para esperar ao concluir o compromisso anterior',{s:crm(base()),relogio:true},async(p,s)=>{
  let n=0;s.on=r=>r==='complete_activity'&&!n++?429:null;await espera429(p,s,['save_interaction','complete_activity','complete_activity']);
 });
 await test('O CRM pede para esperar num pedido da própria tela, no meio de uma gravação',{s:crm(base()),relogio:true},async(p,s)=>{
  s.le=(r,k)=>k==='207'?429:null;s.espera=r=>r==='save_interaction'?p.evaluate(()=>new Promise(z=>jQuery.ajax({url:'/admin/crm_kanban360/opportunity_center/load/207',complete:()=>z()}))):null;await espera429(p,s,['save_interaction','complete_activity']);
 });
 await test('Assumir parou depois de trocar o dono: ao voltar, falta só a tag',{s:crm(base())},async(p,s)=>{
  let v=0;s.on=r=>r==='sync_tags'&&!v++?419:null;await assumir(p);await p.t(/A sessão do CRM expirou/);assert.equal(s.cards.get('205').owner,137);await p.recarregar(()=>p.b('Recarregar e continuar').click());await ate(async()=>!(await jobs(p)).length,'pôr a tag');
  assert.deepEqual(s.cards.get('205').tags,[11]);assert.deepEqual(s.posts.map(x=>x.r),['update_opportunity','sync_tags','sync_tags']);
 });
 await test('Assumir com a tag recusada: diz o que já mudou, e Tentar de novo termina',{s:crm(base())},async(p,s)=>{
  let v=0;s.on=r=>r==='sync_tags'&&!v++?'recusa':null;await assumir(p);await p.t(/gravou em parte\. O CRM já mudou o responsável, mas não aceitou mudar a tag: Campo inválido/);await p.b('Ver',{exact:true}).click();await p.ficha.getByRole('button',{name:'Tentar de novo'}).click();
  await ate(async()=>!(await jobs(p)).length,'pôr a tag');assert.deepEqual(s.cards.get('205').tags,[11]);assert.equal(s.posts.filter(x=>x.r==='update_opportunity').length,1);
 });
 await test('Uma recusa isolada do envio direto não muda o jeito de gravar os próximos',{s:crm(varios(3).map((c,i)=>card(300+i,'Empresa '+(300+i),'1',1,day(-3))))},async(p,s)=>{
  let v=0;s.on=r=>r==='save_interaction'&&!v++?'recusa':null;await p.aba('Cadência');const toca=k=>p.linha('Empresa '+k).getByRole('button',{name:'Não respondeu'}).click();
  await toca(300);await enviou(s,3);await toca(301);await enviou(s,5);const via=s.posts.filter(x=>x.r==='save_interaction').map(x=>x.pelo_quadro?'formulário':'direto');assert.deepEqual(via,['direto','formulário','direto']);
 });
 await test('Relógio do computador volta uma hora com a resposta perdida: o pedido não fica preso',{s:crm(base())},async(p,s)=>{
  s.on=()=>s.posts.length===1?'sumiu':null;await p.b('Não respondeu').first().click();await enviou(s,1);await p.evaluate(()=>{const D=Date.now.bind(Date);window.__anda=-3600e3;Date.now=()=>D()+window.__anda;});
  await ate(async()=>{const j=await jobs(p);return j[0]&&j[0].sent&&j[0].sent<Date.now()-1800e3&&j[0].after-j[0].sent<9e4+1000;},'acertar a hora do envio',30000);await p.evaluate(()=>{window.__anda+=95e3;});await enviou(s,3);await ate(async()=>!(await jobs(p)).length,'gravar');assert.equal(s.cards.get('201').inter.filter(x=>/Retomada 2/.test(x.body)).length,1);
 });
 await test('Clicou numa aba e quem gravou foi a outra: a aba do clique avisa',{s:crm([...varios(6),card(201,'Clínica Vale Verde','1',1,day(-2))],{atraso:250})},async(a,s)=>{
  const b=await aba(a.context(),s);await marca(a,ids(300,306));await reagendar(a,6);await enviou(s,2);await b.b('Não respondeu').first().click();await b.t(/Clínica Vale Verde: gravado e conferido no CRM/);assert.deepEqual(b.erros,[]);
 });
 await test('Sair do Kanban com gravação esperando o CRM voltar: o navegador avisa, e nada se perde',{s:crm(varios(2)),dialogos:1},async(p,s)=>{
  s.caiu=502;await marca(p,['300']);await p.b(/^Reagendar/).click();await p.ficha.getByLabel('Data').fill(util(day(9)));await p.ficha.getByRole('button',{name:/^Reagendar para/}).click();await p.t(/o CRM não está respondendo/);await p.mouse.click(5,5);
  await p.recarregar();s.caiu=0;await enviou(s,1);await ate(async()=>!(await jobs(p)).length,'gravar ao voltar');
 });
 await browser.close();if(ruim){console.error(ruim+' cenário(s) falharam');process.exit(1);}
})().catch(e=>{console.error(e);process.exit(1);});
