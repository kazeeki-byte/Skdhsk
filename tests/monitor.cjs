// node tests/monitor.cjs · Monitor de pagamentos contra um CRM fictício (servidor no Node). Sem acesso ao CRM. PRINTS=pasta salva as telas.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const jq=fs.readFileSync(process.env.JQUERY_PATH||require.resolve('jquery/dist/jquery.min.js'),'utf8');
const script=fs.readFileSync(path.join(__dirname,'..','sphubs-gerenciador.user.js'),'utf8');
const day=n=>{const d=new Date(Date.now()-3*3600e3);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const br=d=>d.split('-').reverse().join('/'),money=v=>'R$'+v.toFixed(2).replace('.',',');
const NAMES={1:'ALFA EXEMPLO LTDA',2:'BETA EXEMPLO LTDA',3:'GAMA EXEMPLO LTDA',4:'DELTA EXEMPLO LTDA',5:'OMEGA EXEMPLO LTDA'};
const link=c=>'<a href="https://teste.invalid/admin/clients/client/'+c+'">'+NAMES[c]+'</a>';
function dados(){return {
 pays:[[90,501,1,100,-1],[89,502,2,50,0],[88,503,2,50,0],[87,504,3,300,-1],[60,505,4,70,-30]],// número, fatura, cliente, valor, dia
 inv:[[501,1,100,-5,-4,'Pago'],[502,2,50,0,1,'Pago'],[503,2,50,0,31,'Pago'],[504,3,300,-1,0,'Pago'],[505,4,70,-31,-30,'Pago'],[506,4,70,-31,-2,'Vencido'],[507,5,80,-1,0,'Não pago'],[508,5,80,-1,30,'Não pago']],
 cards:{11:{client_id:1,status:'open',won_at:null},12:{client_id:2,status:'won',won_at:day(0)+' 10:00:00'},13:{client_id:3,status:'won',won_at:day(0)+' 10:00:00'},14:{client_id:4,status:'open',won_at:null},99:{client_id:999,status:'open',won_at:null}},
 busca:{ALFA:[99,11],BETA:[12],GAMA:[13],DELTA:[14],OMEGA:[]},assinado:{1:true,2:true,3:false}
};}
async function main(){
 const browser=await chromium.launch(),url='https://teste.invalid/admin/crm_kanban360/kanban?pipeline_id=1';let count=0;
 async function test(name,fn,{auto=false}={}){
  if(process.env.FILTRO&&!new RegExp(process.env.FILTRO,'i').test(name))return;
  const ctx=await browser.newContext({timezoneId:'America/Sao_Paulo',viewport:{width:1100,height:1000},deviceScaleFactor:process.env.PRINTS?2:1}),p=await ctx.newPage(),D=dados(),reads=[],errors=[];
  p.setDefaultTimeout(20000);p.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',async r=>{
   const q=r.request(),u=new URL(q.url());
   if(q.isNavigationRequest())return r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><html><head></head><body><select id="crm360-pipeline-select"><option value="1" selected>Funil</option></select><div id="crm360-kanban-board"></div></body></html>'});
   reads.push(q.method()+' '+u.pathname);
   if(D.erro)return r.fulfill({status:D.erro,body:'erro'});
   const table=rows=>r.fulfill({json:{recordsFiltered:rows.length,data:rows}});
   if(u.pathname==='/admin/payments/table')return table(D.pays.map(([k,i,c,v,d])=>['<a href="/admin/payments/payment/'+k+'">'+k+'</a><div class="row-options">Ver</div>','<a href="/admin/invoices/list_invoices/'+i+'">FAT-'+i+'</a>','PIX','E1',link(c),'<span>'+money(v)+'</span>',br(day(d))]));
   if(u.pathname==='/admin/invoices/table')return table([...(D.linhaRuim?[['','sem número','R$1,00','','',br(day(0)),'Cliente removido','','','00/00/0000','<span>Em disputa</span>']]:[]),...D.inv].map(l=>typeof l[0]==='string'?l:(([k,c,v,d,due,st])=>['Não Conciliado','<a href="/admin/invoices/list_invoices/'+k+'">FAT-'+k+'</a>',money(v),'R$0,00','2026',br(day(d)),link(c),'','',br(day(due)),'<span>'+st+'</span>'])(l)));
   const ct=/contracts\/table\/(\d+)/.exec(u.pathname);if(ct)return table([['7'+ct[1],'Contrato',link(ct[1]),'Serviço','R$ 100,00',br(day(-5)),br(day(360)),D.assinado[ct[1]]?'Assinado':'Não assinado','']]);
   if(/\/opportunities$/.test(u.pathname)){const ids=D.busca[u.searchParams.get('q').split(' ')[0]]||[];return r.fulfill({contentType:'text/html',body:'<table><tbody>'+ids.map(k=>'<tr><td><a href="https://teste.invalid/admin/crm_kanban360/opportunities/detail/'+k+'">x</a></td></tr>').join('')+'</tbody></table>'});}
   const l=/opportunity_center\/(?:bootstrap|load)\/(\d+)$/.exec(u.pathname);if(l)return r.fulfill({json:{success:true,data:{bootstrap:{opportunity:{id:+l[1],pipeline_id:1,created_at:day(-10)+' 09:00:00',...D.cards[l[1]]},rnv_panel:{}}}}});
   return r.abort();
  });
  const boot=async(p0=p)=>{const p=p0;
   await p.goto(url);
   await p.evaluate(a=>{String.prototype.matchAll=function(){return null;};window.app={user_id:'137'};window.csrfData={token_name:'t',hash:'h'};localStorage.setItem('sphubs-silent-alerts-v058','off');localStorage.setItem('sphubs-interface-v1','{"mode":"antiga"}');if(!a)localStorage.setItem('sphubs-monitor-auto-v1','off');},auto);
   await p.addScriptTag({content:jq});await p.addScriptTag({content:script});
   const root=p.locator('#sphubs-carteira-v02');await root.getByText('Abrir',{exact:true}).click();await root.getByRole('button',{name:'Meu dia',exact:true}).click();return root.locator('[data-monitor]');
  };
  try{
   await fn({p,D,reads,boot,outra:async()=>{const q=await ctx.newPage();q.setDefaultTimeout(20000);q.on('pageerror',e=>errors.push(e.message));return boot(q);},itens:m=>m.locator('.sanItem').allInnerTexts()});
   assert.deepEqual(errors,[]);
   // 0.10.2.0 registrava "Cannot access … before initialization" a cada abertura do Kanban.
   await p.waitForTimeout(300);assert.doesNotMatch(await p.evaluate(()=>JSON.stringify({...localStorage})),/before initialization/);
   // Só as consultas conhecidas; POST apenas nas listagens.
   for(const x of reads)assert.match(x,/^(POST \/admin\/(payments|invoices)\/table|POST \/admin\/contracts\/table\/\d+|GET \/admin\/crm_kanban360\/(opportunities|opportunity_center\/(bootstrap|load)\/\d+))$/);
   console.log(++count,name);
  }catch(e){console.error(name,errors,reads,await p.evaluate(()=>document.querySelector('#sphubs-carteira-v02')?.shadowRoot.querySelector('[data-monitor]')?.innerText));throw e;}
  finally{await ctx.close();}
 }
 const pronto=m=>m.getByText(/^Conferido às/).waitFor();
 await test('Mostra o que falta, tira sozinho o resolvido e lista quem não pagou',async({p,boot,itens})=>{
  const m=await boot();await m.getByText('Conferir agora').click();await pronto(m);
  const t=await itens(m);assert.equal(t.length,4);
  assert.match(t[0],/ALFA[\s\S]*R\$ 100,00[\s\S]*Pagou ontem, 3 dias após o vencimento[\s\S]*Falta marcar Ganho[\s\S]*#11/);
  assert.match(t[1],/GAMA[\s\S]*Card em Ganho · contrato não assinado/);
  assert.match(t[2],/DELTA[\s\S]*Vencida há 2 dias/);assert.match(t[3],/OMEGA[\s\S]*R\$ 80,00[\s\S]*Vence hoje/);
  await m.getByText(/Saíram sozinhos.*BETA EXEMPLO LTDA · R\$ 100,00/).waitFor();
  await p.locator('#sphubs-carteira-v02 .dayChip',{hasText:'pagamentos novos'}).filter({hasText:'2'}).waitFor();
  if(process.env.PRINTS)await p.locator('#sphubs-carteira-v02 .panel').screenshot({path:path.join(process.env.PRINTS,'monitor.png')});
 });
 await test('Visto some depois do F5, Desfazer devolve, e o contador aparece recolhido',async({p,boot,itens})=>{
  let m=await boot();await m.getByText('Conferir agora').click();await pronto(m);
  const alfa=m.locator('.sanItem',{hasText:'ALFA'});
  await alfa.getByText('Visto',{exact:true}).click();assert.equal((await itens(m)).some(x=>/ALFA/.test(x)),false);
  await m.getByText('Desfazer Visto de ALFA EXEMPLO LTDA').click();await alfa.waitFor();
  await alfa.getByText('Visto',{exact:true}).click();
  m=await boot();await m.getByText('Conferir agora').click();await pronto(m);
  const t=await itens(m);assert.equal(t.some(x=>/ALFA|BETA/.test(x)),false);assert.match(t[0],/GAMA/);
  assert.doesNotMatch(await p.evaluate(()=>localStorage['sphubs-monitor-pagamentos-v1']),/EXEMPLO|R\$/);
  await p.locator('#sphubs-carteira-v02').getByText('Recolher',{exact:true}).click();
  await p.locator('#sphubs-carteira-v02 .miniDay',{hasText:'1 pagamento novo'}).waitFor();
 });
 await test('Pagamento que entra depois aparece, mesmo com data antiga',async({D,boot,itens})=>{
  const m=await boot();await m.getByText('Conferir agora').click();await pronto(m);
  D.pays.push([95,506,4,70,-20]);D.inv.find(x=>x[0]===506)[5]='Pago';
  await m.getByText('Conferir agora').click();await m.locator('.sanItem',{hasText:'DELTA'}).filter({hasText:'Pagamento de venda anterior ao card aberto'}).waitFor();
  assert.equal((await itens(m)).filter(x=>/DELTA/.test(x)).length,1);
 });
 await test('Sessão vencida avisa e não perde nada',async({D,boot,itens})=>{
  const m=await boot();D.erro=419;await m.getByText('Conferir agora').click();
  await m.getByText(/Não conferido.*F5/).waitFor();D.erro=0;
  const n=await boot();await n.getByText('Conferir agora').click();await pronto(n);assert.match((await itens(n))[0],/ALFA/);
 });
 await test('Confere sozinho ao abrir, sem clique',async({boot})=>{const m=await boot();await pronto(m);},{auto:true});
 await test('Achar e abrir o card da fatura vencida abre a aba certa',async({p,boot})=>{
  const m=await boot();await m.getByText('Conferir agora').click();await pronto(m);
  const [nova]=await Promise.all([p.context().waitForEvent('page'),m.locator('.sanItem',{hasText:'DELTA'}).getByText('Achar e abrir o card').click()]);
  await nova.waitForURL(/pipeline_id=1&opportunity_id=14/);
 });
 await test('Linha fora do padrão nas listas do CRM fica de fora, com aviso, e o resto aparece',async({D,boot,itens})=>{
  D.linhaRuim=true;const m=await boot();await m.getByText('Conferir agora').click();await m.getByText(/Uma linha das listas do CRM não pôde ser lida e ficou de fora/).waitFor();
  const t=await itens(m);assert.ok(t.some(x=>/ALFA/.test(x))&&t.some(x=>/DELTA/.test(x))&&!t.some(x=>/OMEGA[\s\S]*R\$ 160/.test(x)));
 });
 await test('Fatura paga em parte: cobra só o que falta',async({D,boot,itens})=>{
  D.inv.find(x=>x[0]===506)[5]='Parcialmente pago';D.pays.push([96,506,4,30,-1]);const m=await boot();await m.getByText('Conferir agora').click();await pronto(m);
  assert.match((await itens(m)).find(x=>/DELTA[\s\S]*Vencida/.test(x)),/R\$ 40,00/);
 });
 await test('Duas abas: só uma lê as listas do CRM, e as duas mostram o mesmo',async({p,D,reads,boot,itens,outra})=>{
  const a=await boot();await pronto(a);const n=reads.filter(x=>/table$/.test(x)).length;assert.equal(n,2);
  const b=await outra();await pronto(b);await p.waitForTimeout(1500);assert.equal(reads.filter(x=>/table$/.test(x)).length,2);assert.deepEqual(await itens(b),await itens(a));
  await a.locator('.sanItem',{hasText:'ALFA'}).getByText('Visto',{exact:true}).click();await b.locator('.sanItem',{hasText:'ALFA'}).waitFor({state:'detached'});
 },{auto:true});
 await browser.close();console.log('monitor: '+count+' cenários aprovados');
}
main().catch(e=>{console.error(e);process.exit(1);});
