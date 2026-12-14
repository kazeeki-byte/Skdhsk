// Simula as duas janelas localmente. Nenhuma página ou conta real.
const {chromium}=require('playwright'),vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const context=await browser.newContext({serviceWorkers:'block'}),p=await context.newPage(),errors=[];
  const crm='https://app.crmsphubs.com.br',app='https://script.google.com',host='https://teste-script.googleusercontent.com';
  let nonce;context.on('page',tab=>tab.on('pageerror',e=>errors.push(e.message)));
  const ctx={HtmlService:{createHtmlOutput:html=>({setTitle:()=>html})}};
  vm.runInNewContext(fs.readFileSync(__dirname+'/../integracao/Conector.gs','utf8')+';livro_=()=>true;',ctx);
  await context.route('**/*',route=>{
   const u=new URL(route.request().url());
   const html=body=>route.fulfill({body,contentType:'text/html'});
   if(u.origin===crm)return html('<body><input id="busca" type="search" value="RNV"></body>');
   if(u.origin===app){
    nonce=u.searchParams.get('n');
    return html('<iframe sandbox="allow-scripts allow-same-origin" src="'+host+'/"></iframe>');
   }
   if(u.origin===host)return html('<script>window.google={script:{run:{withFailureHandler(){return this},withSuccessHandler(fn){this.fn=fn;return this},sincronizar(d){this.fn({v:1,cards:[],rules:[7,1,2],prefs:[],ack:""})}}}}</script>'+ctx.doGet({parameter:{n:nonce}}));
   return route.abort();
  });
  await p.goto(crm+'/admin/crm_kanban360/kanban?pipeline_id=2');
  for(const file of [process.env.JQUERY_PATH||require.resolve('jquery/dist/jquery.min.js'),__dirname+'/central.js',__dirname+'/../sphubs-gerenciador.user.js'])await p.addScriptTag({path:file});
  const root=p.locator('#sphubs-carteira-v02');
  await root.getByText('Abrir',{exact:true}).click({timeout:5000});
  await root.getByText('Google Drive · sincronização').click({timeout:5000});
  const field=root.getByLabel('URL privada do Apps Script');
  assert.equal(await root.locator('input[type=password]').count(),0);
  assert.equal(await field.evaluate(e=>e.tagName),'TEXTAREA');
  assert.equal(await field.getAttribute('autocomplete'),'off');
  await field.fill(app+'/macros/s/teste/exec');
  p.once('dialog',d=>d.accept());
  const popup=p.waitForEvent('popup',{timeout:5000});
  await root.getByText('Carregar do Drive',{exact:true}).click();
  const tab=await popup;
  await tab.frameLocator('iframe').getByText('Confirmar operação').click({timeout:6000});
  await root.getByText(/0 cards na base/).waitFor({state:'attached',timeout:6000});
  assert.equal(await field.inputValue(),'');
  assert.equal(await p.locator('#busca').inputValue(),'RNV');
  p.once('dialog',d=>d.accept());
  const again=p.waitForEvent('popup',{timeout:5000});
  await root.getByText('Carregar do Drive',{exact:true}).click();
  const next=await again;
  await next.frameLocator('iframe').getByText('Confirmar operação').click({timeout:6000});
  await next.frameLocator('iframe').getByText(/Concluído/).waitFor({timeout:5000});
  assert.equal(await p.locator('#busca').inputValue(),'RNV');
  const orphan=await context.newPage();
  await orphan.clock.install();
  await orphan.goto(host+'/');
  await orphan.clock.fastForward(86000);
  await orphan.getByText(/Conexão expirada/).waitFor({timeout:3000});
  assert.equal(await orphan.locator('#ok').isDisabled(),true);
  await orphan.locator('#file').setInputFiles({name:'lote.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({v:1,p:2,mode:'sync',cards:[],events:[]}))});
  await orphan.locator('#ok').click({timeout:3000});
  await orphan.getByText(/Salvar retorno/).waitFor({timeout:3000});
  assert.deepEqual(errors,[]);console.log('OK · canal de retorno entre navegador e janela simulada do conector');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
