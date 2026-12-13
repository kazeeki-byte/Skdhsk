// node tests/atendimento.cjs com Playwright, Chromium e jQuery 3. Sem acesso ao CRM.
const {chromium}=require('playwright');
const path=require('node:path');
const assert=require('node:assert/strict');
const jquery=process.env.JQUERY_PATH||require.resolve('jquery/dist/jquery.min.js');
const script=path.join(__dirname,'..','sphubs-gerenciador.user.js');
const fixture=path.join(__dirname,'central.js');

async function run(browser){
 const errors=[],externas=[];
 let count=0;
 async function test(name,fn,pipeline='1'){
  const p=await browser.newPage({timezoneId:'America/Sao_Paulo',viewport:{width:1300,height:860},serviceWorkers:'block'});
  p.setDefaultTimeout(5000);
  p.on('pageerror',e=>errors.push(e.message));
  const url='https://teste.invalid/admin/crm_kanban360/kanban?pipeline_id='+pipeline;
  await p.route('**/*',r=>{
   if(r.request().url()===url&&r.request().isNavigationRequest())return r.fulfill({contentType:'text/html',body:'<!doctype html><html><head></head><body></body></html>'});
   externas.push(r.request().url());return r.abort();
  });
  try{
   await p.goto(url);for(const file of [jquery,fixture,script])await p.addScriptTag({path:file});
   const panel=p.locator('#sphubs-carteira-v02');
   for(const name of ['Abrir','Carteira','Ativar seleção no Kanban'])await panel.getByText(name,{exact:true}).click();
   for(const id of ['22','11'])await p.getByLabel('Marcar oportunidade '+id+' no SPHubs').check();
   await panel.getByText('Atender marcados',{exact:true}).click();
   await p.locator('.sr-position').filter({hasText:'1 de 2'}).waitFor();
   assert.deepEqual(await p.evaluate(()=>abertos),['22']);
   await fn(p);
   assert.deepEqual(errors,[]);assert.deepEqual(externas,[]);
   console.log(++count,name);
  }catch(e){
   console.error(await p.evaluate(()=>({abertos,gravados,
    painel:document.querySelector('#sphubs-carteira-v02')?.shadowRoot.querySelector('.panel')?.innerText.slice(0,400),
    status:document.querySelector('.sphubs-result')?.innerText})),errors);
   throw e;
  }finally{await p.close();}
 }
 const status=(p,text,timeout=6000)=>p.locator('.sr-state').filter({hasText:text}).waitFor({timeout});
 const noWrite=async p=>assert.deepEqual(await p.evaluate(()=>[abertos,gravados]),[['22'],[]]);
 await test('Seis prévias sem gravação, prazo editável e cancelamento',async p=>{
  for(const [key,channel] of Object.entries({sem_resposta:'Ligação',whatsapp:'WhatsApp',proposta:'Proposta',negociacao:'WhatsApp',assinatura:'WhatsApp',pagamento:'WhatsApp'})){
   if(['sem_resposta','whatsapp'].includes(key))await p.locator('.sr-fast[data-result='+key+']').click();
   else await p.selectOption('.sr-outcome',key);
   const first=await p.innerText('.sr-preview');assert.ok(first.includes('#22 · '+channel),first);
   await p.selectOption('.sr-delay','2');
   assert.notEqual(await p.innerText('.sr-preview'),first);
   await p.click('.sr-cancel');assert.equal(await p.isVisible('.sr-confirm'),false);
  }
  await noWrite(p);
 });
 await test('Confirma pelo botão nativo uma vez e só então abre o próximo',async p=>{
  await p.click('[data-result=sem_resposta]');await p.selectOption('.sr-delay','2');
  const preview=await p.innerText('.sr-preview');
  await p.click('.sr-go');
  await p.locator('.sr-position').filter({hasText:'2 de 2'}).waitFor({timeout:25000});
  const [opened,items,result,stored]=await p.evaluate(()=>[abertos,gravados,JSON.parse(localStorage['sphubs-resultados-v070'])['1']['22'],JSON.stringify([localStorage,sessionStorage])]);
  assert.deepEqual(opened,['22','11']);assert.equal(items.length,1);
  const item=items[0];assert.equal(item.id,'22');assert.equal(item.channel,'Ligação');
  assert.equal(item.time,'09:00');assert.ok(preview.includes(item.note)&&preview.includes(item.date.split('-').reverse().slice(0,2).join('/')));
  assert.equal(await p.innerText('.sr-count'),'1 card atendido hoje');
  assert.equal(result.result,'sem_resposta');assert.equal(stored.includes(item.note),false);
  assert.equal(await p.isVisible('.sr-next'),false);
 });
 await test('Copiar preserva o texto, não envia, não grava e não vaza para o próximo card',async p=>{
  await p.click('.sr-templates');assert.equal(await p.locator('.sr-message option').count(),6);
  await p.fill('.sr-message textarea','TEXTO FICTÍCIO');
  await p.click('.sr-next');await status(p,'Copie a mensagem');
  await p.click('.sr-copy');await noWrite(p);
  assert.deepEqual(await p.evaluate(()=>copias),['TEXTO FICTÍCIO']);
  assert.equal(await p.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('TEXTO FICTÍCIO')),false);
  await p.click('.sr-next');await p.locator('.sr-position').filter({hasText:'2 de 2'}).waitFor();
  await p.click('.sr-templates');assert.notEqual(await p.inputValue('.sr-message textarea'),'TEXTO FICTÍCIO');
 });
 await test('Funil de renovações sugere o modelo correspondente',async p=>{
  await p.click('.sr-templates');assert.equal(await p.inputValue('.sr-message select'),'renovacao');await noWrite(p);
 },'2');
 await test('Rascunho nativo bloqueia a troca',async p=>{
  await p.fill('#crm360-occ-body','Em edição');await p.click('.sr-next');await status(p,'Sem avanço');
  assert.equal(await p.inputValue('#crm360-occ-body'),'Em edição');await noWrite(p);
 });
 await test('Destino ausente bloqueia a troca',async p=>{
  await p.evaluate(()=>document.querySelector('.crm360-card[data-opportunity-id="11"]').remove());
  await p.click('.sr-next');await status(p,'ausente ou duplicado');await noWrite(p);
 });
 await test('Mudança de etapa depois da prévia cancela a gravação e o avanço',async p=>{
  await p.click('[data-result=whatsapp]');
  await p.evaluate(()=>document.querySelector('.crm360-stage-node').dataset.stageName='Outra etapa');
  await p.click('.sr-go');await status(p,'mudou');await noWrite(p);
 });
 await test('Atendimento de hoje só muda a classificação local',async p=>{
  await p.selectOption('.sr-outcome','proposta');await p.click('.sr-ok');
  await status(p,'registrado e conferido',25000);
  await p.selectOption('.sr-outcome','assinatura');assert.match(await p.innerText('.sr-preview'),/só no gerenciador/);
  await p.click('.sr-ok');await status(p,'Classificação local');
  assert.equal(await p.innerText('.sr-count'),'1 card atendido hoje');
  assert.deepEqual(await p.evaluate(()=>[abertos,gravados.length,gravados[0].channel,JSON.parse(localStorage['sphubs-resultados-v070'])['1']['22'].result]),[['22'],1,'Proposta','assinatura']);
 });
 await test('Plano de outra aba ou novo registro impede confirmação desatualizada',async p=>{
  await p.click('[data-result=whatsapp]');
  await p.evaluate(()=>{
   const day=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});
   localStorage.setItem('sphubs-resultados-v070',JSON.stringify({'1':{'22':{attended:true,result:'assinatura',day,set:day}}}));
  });
  await p.click('.sr-go');await status(p,'mudou');await noWrite(p);
  assert.equal(await p.innerText('.sr-count'),'1 card atendido hoje');
 });
 await test('Atalho simples não monta os formulários avançados e cabe no card estreito',async p=>{
  await p.evaluate(()=>document.querySelector('#crm360-opp-center-overlay').style.width='350px');
  assert.equal(await p.locator('[data-sphubs-follow]').count(),0);
  await p.click('[data-result=sem_resposta]');await p.click('.sr-templates');
  assert.ok(await p.locator('.sphubs-result').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await p.click('.sr-cancel');await p.click('.sr-more');
  assert.equal(await p.locator('[data-sphubs-follow]').count(),1);await noWrite(p);
 });
 await test('Se o CRM abre um ID diferente, a sequência para sem nova tentativa',async p=>{
  await p.evaluate(()=>{window.diferente=true;});await p.click('.sr-next');
  await status(p,'abriu outro card');
  assert.deepEqual(await p.evaluate(()=>[abertos,gravados]),[['22','33'],[]]);
  assert.equal(await p.isVisible('.sr-next'),false);
 });
 await test('Sem comprovação do CRM, não repete nem abre outro card',async p=>{
  await p.evaluate(()=>{window.semProva=true;});
  await p.click('[data-result=whatsapp]');await p.click('.sr-go');
  await status(p,/Pendência deste card/i,65000);
  assert.deepEqual(await p.evaluate(()=>[abertos,gravados.length,localStorage['sphubs-resultados-v070']||null]),[['22'],1,null]);
 });
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{await run(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
