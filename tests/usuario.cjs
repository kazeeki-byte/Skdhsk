// node tests/usuario.cjs · quem está logado: Caio, Paulo, não liberado, sem login. Sem acesso ao CRM.
// No fim, repete os cenários de Assumir card e de Mensagens de atendimento.cjs com o Paulo logado.
const {chromium}=require('playwright'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8'),jquery=process.env.JQUERY_PATH||require.resolve('jquery/dist/jquery.min.js');
const script=read('sphubs-gerenciador.user.js'),fixture=read('tests/central.js');
const KANBAN='/admin/crm_kanban360/kanban?pipeline_id=1';
let n=0;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 async function test(name,setup,fn,url=KANBAN,code=script){
  const p=await browser.newPage({timezoneId:'America/Sao_Paulo',viewport:{width:1300,height:860},serviceWorkers:'block'}),errors=[],fora=[];p.setDefaultTimeout(5000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{if(r.request().isNavigationRequest())return r.fulfill({contentType:'text/html',body:'<!doctype html><html><body></body></html>'});fora.push(r.request().url());return r.abort();});
  p.boot=async()=>{await p.goto('https://teste.invalid'+url);await p.evaluate(setup);await p.addScriptTag({path:jquery});await p.addScriptTag({content:fixture});await p.addScriptTag({content:code});};
  await p.boot();p.painel=p.locator('#sphubs-carteira-v02');await fn(p);assert.deepEqual(errors,[]);assert.deepEqual(fora,[]);await p.close();console.log(++n,name);
 }
 const caio=()=>{window.app={user_id:'137'};window.crm360KanbanConfig={currentStaffId:137};},paulo=()=>{window.app={user_id:'1'};window.crm360Config={staffId:1};window.crm360KanbanConfig={currentStaffId:1};};
 const opcoes=(p,rotulo)=>(rotulo[0]==='#'?p.painel.locator(rotulo):p.painel.getByLabel(rotulo,{exact:true})).first().evaluate(s=>[...s.options].map(o=>[o.value,o.textContent]));
 const chaves=p=>p.evaluate(()=>[...Object.keys(localStorage),...Object.keys(sessionStorage)].filter(k=>k.startsWith('sphubs-')));
 await test('Caio: filtro, saneamento e dados salvos como sempre',caio,async p=>{
  assert.deepEqual((await opcoes(p,'Atendente'))[0],['137','Eu (Caio)']);assert.ok((await opcoes(p,'Atendente')).some(o=>o[0]==='1'&&o[1]==='Paulo'));
  assert.deepEqual(await opcoes(p,'#san-owner'),[['','Manter atual'],['137','Caio'],['1','Paulo']]);
  assert.equal((await chaves(p)).some(k=>k.startsWith('sphubs-u')),false);
 });
 await test('Paulo: "Eu (Paulo)" primeiro e o Caio como colega',paulo,async p=>{
  const a=await opcoes(p,'Atendente');assert.deepEqual(a[0],['1','Eu (Paulo)']);assert.ok(a.some(o=>o[0]==='137'&&o[1]==='Caio'));assert.equal(a.filter(o=>o[0]==='1').length,1);
  assert.deepEqual(await opcoes(p,'#san-owner'),[['','Manter atual'],['1','Paulo'],['137','Caio']]);
 });
 await test('Paulo no navegador do Caio: não lê nem muda os dados do Caio',paulo,async p=>{
  await p.evaluate(()=>{localStorage.clear();localStorage.setItem('sphubs-cadencia-ajustes-v085','{"do":"Caio"}');localStorage.setItem('sphubs-carteira-profiles-v02','{"1":{"days":99,"attempts":9,"overdue":9}}');});
  await p.boot();const dias=()=>p.painel.locator('input[type=number]').evaluateAll(l=>l.map(e=>e.value).includes('99'));
  assert.equal(await dias(),false);
  await p.evaluate(()=>{const s=document.querySelector('#sphubs-carteira-v02').shadowRoot;[...s.querySelectorAll('button')].find(b=>b.textContent==='Salvar configurações').click();});
  const v=await p.evaluate(()=>[localStorage.getItem('sphubs-carteira-profiles-v02'),localStorage.getItem('sphubs-u1|sphubs-carteira-profiles-v02'),localStorage.getItem('sphubs-cadencia-ajustes-v085')]);
  assert.match(v[0],/99/);assert.ok(v[1]);assert.doesNotMatch(v[1],/99/);assert.equal(v[2],'{"do":"Caio"}');
 });
 const fechado=async(p,aviso)=>{assert.equal(await p.painel.count(),0);assert.equal(await p.evaluate(()=>document.querySelector('[data-sphubs-quick-claim]')),null);await p.getByText(aviso).waitFor();};
 await test('Usuário não liberado: não liga e avisa',()=>{window.app={user_id:'24'};},p=>fechado(p,/nº 24\) ainda não foi liberado/));
 await test('Sem login reconhecido: não liga',()=>{window.app={};},p=>fechado(p,/não informou quem está logado/));
 await test('Página com dois usuários diferentes: não liga',()=>{window.app={user_id:'137'};window.crm360KanbanConfig={currentStaffId:1};},p=>fechado(p,/não informou quem está logado/));
 // Vendedor novo, liberado e sem tag no CRM: só acrescentar a linha em USERS.
 const nova=script.replace("const USERS={","const USERS={\n '200':{name:'Pessoa Exemplo',short:'Exemplo',tag:''},");assert.notEqual(nova,script);
 await test('Vendedor novo sem tag: painel liga sem opções da "minha tag"',()=>{window.app={user_id:'200'};},async p=>{
  assert.deepEqual((await opcoes(p,'Atendente'))[0],['200','Eu (Exemplo)']);assert.equal((await opcoes(p,'Tag')).some(o=>o[1]==='Com a minha tag'),false);
 },KANBAN,nova);
 await browser.close();
 // Mesmos cenários de atendimento.cjs, trocando só quem está logado (número 137 → 1, nome e tag).
 const troca=s=>s.replace(/owner_id=1;/g,'owner_id=24;').replace(/\b137\b/g,'1').replace(/Caio Nunes Amelotti/g,'Paulo Santos').replace(/(value|data-k)="11">/g,'$1="2">').replace(/>Caio</g,'>PAULO<').replace(/tag Caio/g,'tag PAULO').replace(/\['11'\]\]\);/g,"['2']]);").replace(/\[11\]/g,'[2]').replace(/val\(\['11'\]\)/g,"val(['2'])").replace(/(Storage\.(?:get|set|remove)Item\(')sphubs-/g,'$1sphubs-u1|sphubs-').replace(/Aqui é o Caio/g,'Aqui é o Paulo').replace(/\bid:11\b/g,'id:2');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'usuario-'));fs.mkdirSync(path.join(dir,'tests'));
 fs.writeFileSync(path.join(dir,'sphubs-gerenciador.user.js'),script);for(const f of ['atendimento.cjs','central.js'])fs.writeFileSync(path.join(dir,'tests',f),troca(read('tests/'+f)));
 const r=spawnSync(process.execPath,[path.join(dir,'tests','atendimento.cjs')],{env:{...process.env,JQUERY_PATH:jquery,FILTRO:process.env.FILTRO_PAULO||'assumir|tag sem resposta|avulsa|mensage'},encoding:'utf8'});
 fs.rmSync(dir,{recursive:true,force:true});process.stdout.write(r.stdout.replace(/^/gm,'  Paulo · '));if(r.status){console.error(r.stderr);throw Error('Cenários com o Paulo falharam.');}
 assert.ok((r.stdout.match(/^\d+ /gm)||[]).length>=5,'poucos cenários com o Paulo');
 console.log('usuario: '+n+' cenários aprovados, mais os de atendimento com o Paulo');
})().catch(e=>{console.error(e);process.exit(1);});
