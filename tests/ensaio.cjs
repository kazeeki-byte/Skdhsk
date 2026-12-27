// node tests/ensaio.cjs · Confere tools/ensaio-crm.js, o ensaio no CRM real: nada sai do navegador, nada da pessoa muda e nada fica para trás. CRM fictício.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{base,crm,contexto}=require('./crm-ficticio.cjs');
const raiz=path.join(__dirname,'..'),ler=f=>fs.readFileSync(path.join(raiz,f),'utf8'),C='/admin/crm_kanban360/opportunity_center/';
(async()=>{
 const browser=await chromium.launch();let n=0,ruim=0;
 // Página do mesmo endereço, fora do CRM, com os dados do Gerenciador da pessoa e um pedido de verdade na fila dela.
 async function test(name,fn){
  if(process.env.FILTRO&&!new RegExp(process.env.FILTRO,'i').test(name))return;const s=crm(base()),t=Date.now();let cx;
  try{
   cx=await contexto(browser,s);await cx.addInitScript(()=>{window.app={user_id:'137'};});await cx.route('**/robots.txt',r=>r.fulfill({contentType:'text/html',body:'x'}));
   await cx.route('https://raw.githubusercontent.com/**',r=>r.fulfill({contentType:'text/plain; charset=utf-8',headers:{'access-control-allow-origin':'*'},body:ler('sphubs-gerenciador.user.js')}));
   const p=await cx.newPage();p.setDefaultTimeout(30000);await p.goto('https://teste.invalid/robots.txt');
   await p.evaluate(()=>{for(const [k,v] of Object.entries({'sphubs-monitor-auto-v1':'off','sphubs-silent-alerts-v058':'off','sphubs-janela-pedido-abc-201':JSON.stringify({jid:'abc-201',id:'201',p:'1',how:'registrar',ch:'note',note:'Pedido de verdade',st:'fila',date:'',time:''})}))localStorage.setItem(k,v);});
   await p.evaluate(ler('tools/ensaio-crm.js'));await p.evaluate(async()=>{await E.codigo('nova','https://raw.githubusercontent.com/exemplo/sphubs-gerenciador.user.js');E.copiar('nova');});
   await fn(p,s);console.log(++n,name,'('+Math.round((Date.now()-t)/1000)+' s)');
  }catch(e){ruim++;console.error('FALHOU',name,'\n',e.stack.slice(0,900));}finally{await cx?.close();}
 }
 await test('Lê a carteira e monta o pedido de Não respondeu, sem enviar',async(p,s)=>{
  const o=await p.evaluate(()=>E.observar('nova','1',30));assert.ok(o.lista>0&&o.lido>=o.lista,JSON.stringify(o));assert.deepEqual(o.erros,[]);assert.ok(s.log.some(x=>x.rota==='data'));
  await p.evaluate(async()=>{const b=[...E.raiz().querySelectorAll('button')].find(b=>b.textContent==='Não respondeu');b.click();for(let i=0;i<200&&!E.gravacoes.length;i++)await new Promise(r=>setTimeout(r,50));});
  const g=await p.evaluate(()=>E.gravacoes[0]);assert.equal(g.r,'opportunity_center/save_interaction/:n');const c=Object.fromEntries(g.c);assert.match(c.body,/^Retomada 2\/6/);assert.equal(c.schedule_enabled,'1');assert.equal(c.next_owner_id,'137');assert.ok(c.idempotency_key);
  await p.waitForTimeout(1500);assert.equal(s.posts.length,0,'gravou no CRM');
 });
 await test('Todo jeito de enviar é barrado, e as listas por POST passam',async(p,s)=>{
  await p.evaluate(()=>E.observar('nova','1',30));const de=s.log.length;
  const r=await p.evaluate(async C=>{
   const w=E.f.contentWindow,d=w.document,o={};E.bloqueados=[];
   const tenta=async(k,fn)=>{try{await fn();o[k]='passou';}catch(e){o[k]='barrado';}};
   await tenta('fetch',()=>w.fetch(C+'mark_lost/201',{method:'POST',body:'x=1'}));await tenta('Request',()=>w.fetch(new w.Request(C+'mark_lost/201',{method:'POST',body:'x=1'})));
   await tenta('lista parecida',()=>w.fetch('/admin/invoices/delete/table',{method:'POST',body:'x=1'}));await tenta('jQuery',()=>new Promise((ok,no)=>w.jQuery.ajax({url:C+'move_stage/201',type:'POST',data:{stage_id:2}}).done(ok).fail(no)));
   const f=d.createElement('form');f.method='post';f.action=C+'save_interaction/201';d.body.append(f);f.submit();f.requestSubmit();
   w.navigator.sendBeacon(C+'save_interaction/201','x=1');o.janela=w.open(C+'load/201');const q=d.createElement('iframe');q.src=C+'load/201';d.body.append(q);o.quadro=q.tagName;
   o.lista=(await w.fetch('/admin/crm_kanban360/kanban/cards-status',{method:'POST',body:new w.URLSearchParams([['opportunity_ids[]','201']])})).status;o.barrados=E.bloqueados.map(b=>b.m);return o;
  },C);
  assert.deepEqual([r.fetch,r.Request,r['lista parecida'],r.jQuery,r.janela,r.quadro,r.lista],['barrado','barrado','barrado','barrado',null,'DIV',200]);
  assert.deepEqual(r.barrados.sort(),['BEACON','FORM','FORM','JANELA','POST','POST','POST','POST','QUADRO']);await p.waitForTimeout(500);assert.deepEqual(s.log.slice(de).filter(x=>!x.auto).map(x=>x.rota),['cards-status']);assert.equal(s.posts.length,0);
 });
 await test('Os dados e a fila da pessoa ficam como estavam, e o ensaio apaga o que usou',async(p,s)=>{
  const guarda=()=>p.evaluate(()=>JSON.stringify(Object.entries(localStorage).sort())),antes=await guarda();await p.evaluate(()=>E.observar('nova','1',30));
  assert.equal(await p.evaluate(()=>[...E.mem.nova.local.keys()].filter(k=>k.startsWith('sphubs-janela-pedido')).length),0,'levou a fila de verdade');assert.ok(await p.evaluate(()=>E.mem.nova.local.has('sphubs-janela-cards-v1')));
  await p.evaluate(()=>E.observar('nova','1',30,{manter:true}));assert.equal(await p.evaluate(()=>document.querySelectorAll('iframe').length),2);
  assert.equal(await guarda(),antes);const fim=await p.evaluate(()=>E.fim());assert.deepEqual(fim.mudaram,[]);
  const resto=await p.evaluate(async()=>({bancos:(await indexedDB.databases()).map(x=>x.name),travas:(await navigator.locks.query()).held.map(l=>l.name),quadros:document.querySelectorAll('iframe').length}));assert.deepEqual(resto,{bancos:[],travas:[],quadros:0});
  // Outra aba do CRM mexeu nos dados dela: o ensaio diz qual chave.
  await p.evaluate(()=>localStorage.setItem('sphubs-silent-alerts-v058','on'));assert.deepEqual((await p.evaluate(()=>E.fim())).mudaram,['sphubs-silent-alerts-v058']);assert.equal(s.posts.length,0);
 });
 await browser.close();if(ruim){console.error(ruim+' cenários do ensaio falharam');process.exitCode=1;}else console.log('ensaio: '+n+' cenários aprovados');
})().catch(e=>{console.error('FALHOU',e.stack);process.exit(1);});
