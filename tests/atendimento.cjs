// node tests/atendimento.cjs com Playwright, Chromium e jQuery 3. Sem acesso ao CRM.
const {chromium}=require('playwright');
// 0.9.0.0: Cadência, Carteira e Lote ficam em Mais ▾ no painel.
async function area(root,name){const b=root.locator('nav button',{hasText:name}).first();if(!await b.isVisible())await root.getByText('Mais ▾',{exact:true}).click();await b.click();}
const path=require('node:path');
const assert=require('node:assert/strict');
const jquery=process.env.JQUERY_PATH||require.resolve('jquery/dist/jquery.min.js');
const script=path.join(__dirname,'..','sphubs-gerenciador.user.js');
const fixture=path.join(__dirname,'central.js');

async function run(browser){
 const errors=[],externas=[];
 let count=0;
 async function test(name,fn,pipeline='1',ids=['22','11'],before=null){
  if(process.env.FILTRO&&!new RegExp(process.env.FILTRO,'i').test(name))return;
  const p=await browser.newPage({timezoneId:'America/Sao_Paulo',viewport:{width:1300,height:860},serviceWorkers:'block'});
  p.setDefaultTimeout(5000);
  p.on('pageerror',e=>errors.push(e.message));
  const url='https://teste.invalid/admin/crm_kanban360/kanban?pipeline_id='+pipeline;
  await p.route('**/*',r=>{
   if(r.request().url()===url&&r.request().isNavigationRequest())return r.fulfill({contentType:'text/html',body:'<!doctype html><html><head></head><body></body></html>'});
   externas.push(r.request().url());return r.abort();
  });
  try{
   await p.goto(url);
   if(ids.length>2)await p.evaluate(ids=>window.idsTeste=ids,ids);
   if(before)await p.evaluate(before);
   for(const file of [jquery,fixture,script])await p.addScriptTag({path:file});
   const panel=p.locator('#sphubs-carteira-v02');
   await panel.getByText('Abrir',{exact:true}).click();await area(panel,'Carteira');await panel.getByText('Ativar seleção no Kanban',{exact:true}).click();
   for(const id of ids)await p.getByLabel('Marcar oportunidade '+id+' no SPHubs').check();
   await panel.getByText('Atender marcados',{exact:true}).click();
   await p.locator('.sr-position').filter({hasText:'1 de '+ids.length}).waitFor();
   assert.deepEqual(await p.evaluate(()=>abertos),[ids[0]]);
   // 0.8.6.0: no funil de renovações o card lê o contrato ao abrir. Esperar essa leitura terminar antes do cenário.
   // 0.9.0.0: o selo aparece antes do fim da leitura; espera a leitura inteira.
   if(pipeline==='2')await p.locator('.sphubs-ctr[data-state=ok],.sphubs-ctr[data-state=error]').waitFor({timeout:4000}).catch(()=>{});
   // 0.9.0.0: e a leitura antecipada do contrato do próximo marcado.
   if(pipeline==='2')await p.locator('.sphubs-ctr:not([data-next=loading])').waitFor({timeout:4000}).catch(()=>{});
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
 // 0.8.9.0: Preparar venda, Mensagens e Conferir Ganho ficam no menu ⋯ da faixa do card.
 const abrirMenu=async(p,scope='')=>{await p.locator((scope?scope+' ':'')+'[data-sphubs-result] .sr-dots').first().waitFor();await p.evaluate(sc=>{for(const m of document.querySelectorAll((sc?sc+' ':'')+'[data-sphubs-result] .sr-menu'))if(m.hidden)m.parentElement.querySelector('.sr-dots').click();},scope);};
 const status=(p,text,timeout=6000)=>p.locator('.sr-state').filter({hasText:text}).waitFor({timeout});
 const noWrite=async p=>assert.deepEqual(await p.evaluate(()=>[abertos,gravados]),[['22'],[]]);
 // 0.9.3.0: histórico de eventos comerciais no IndexedDB (banco sphubs-eventos).
 const eventos=p=>p.evaluate(()=>new Promise((res,rej)=>{const q=indexedDB.open('sphubs-eventos');q.onerror=()=>rej(q.error);q.onsuccess=()=>{const db=q.result;if(!db.objectStoreNames.contains('eventos')){db.close();return res([]);}const g=db.transaction('eventos').objectStore('eventos').getAll();g.onsuccess=()=>{db.close();res(g.result);};g.onerror=()=>rej(g.error);};}));
 const esperaEventos=async(p,n)=>{for(let i=0;i<40;i++){const l=await eventos(p);if(l.length>=n)return l;await p.waitForTimeout(100);}return eventos(p);};
 async function downloadDiag(p){
  const root=p.locator('#sphubs-carteira-v02');
  if(await root.getByText('Abrir',{exact:true}).isVisible())await root.getByText('Abrir',{exact:true}).click();
  // 0.8.8.0: o diagnóstico único fica em Ajustes → Diagnóstico.
  const antes=await p.evaluate(()=>{const s=document.querySelector('#sphubs-carteira-v02').shadowRoot;return [s.querySelector('nav button[aria-selected=true]')?.textContent,s.querySelector('.subnav:not([hidden]) button[aria-selected=true]')?.textContent];});
  await root.getByText('Ajustes',{exact:true}).click();await root.getByText('Diagnóstico',{exact:true}).click();
  const [file]=await Promise.all([p.waitForEvent('download'),root.getByText('Baixar diagnóstico único',{exact:true}).click()]);
  const raw=require('node:fs').readFileSync(await file.path(),'utf8');
  // Volta para a área em que o teste estava.
  if(antes[0]&&antes[0]!=='Ajustes'){await area(root,antes[0]);if(antes[1])await root.locator('.subnav button',{hasText:antes[1]}).first().click();}
  assert.doesNotMatch(raw,/EXEMPLO_PRIVADO|999998871|987651231|TOKEN_PRIVADO|activityId|opportunityId|holdRun|@/);
  return JSON.parse(raw);
 }
 // 0.8.14.0: Reagendar do CRM abre "Programar próximo passo" em modo edição e não desfaz ao fechar a janela.
 const reagendarNativo=async(p,texto)=>p.evaluate(async texto=>{
  const st=window.crm360CenterState;window.limpezas=0;
  Crm360Occ.resetOpportunityCenterDirtyAfterActivitySave=()=>{limpezas++;st.scheduleEditMode=false;$('#crm360-occ-body').val('');};
  if(!$('#crm360-modal-postpone').length)$('body').append('<div class="modal fade crm360-occ-modal" id="crm360-modal-postpone"></div>');
  st.scheduleEditMode=true;$('#crm360-occ-body').val(texto);
  $('#crm360-modal-postpone').addClass('in');await new Promise(r=>setTimeout(r,50));
  $('#crm360-modal-postpone').removeClass('in').trigger('hidden.bs.modal');
  await new Promise(r=>setTimeout(r,900));return {limpezas,edicao:st.scheduleEditMode,corpo:$('#crm360-occ-body').val()};
 },texto);
 await test('Reagendar do CRM abre com a data do compromisso clicado, não hoje às 09:00',async p=>{
  const r=await p.evaluate(async()=>{
   const st=window.crm360CenterState;st.pendingActivityId=4283;
   $('#crm360-opp-center-content').append('<div class="crm360-occ-next" data-activity-id="4283" data-due-date="" data-due-time="">Próxima ação: Retorno · 21/12/2026 11:00:00</div><ul><li class="crm360-occ-timeline-item" data-activity-id="4283" data-due-date="2026-12-21" data-due-time="11:00">Atividade agendada</li></ul>');
   $('body').append('<div class="modal fade crm360-occ-modal" id="crm360-modal-postpone"><div class="form-group"><input type="date" id="crm360-postpone-date"></div><div class="form-group"><input type="time" id="crm360-postpone-time"></div><input type="text" id="crm360-postpone-note"></div>');
   $('#crm360-postpone-date').val('2026-12-20');$('#crm360-postpone-time').val('09:00');
   $('#crm360-modal-postpone').trigger('show.bs.modal').addClass('in').trigger('shown.bs.modal');
   const a=[$('#crm360-postpone-date').val(),$('#crm360-postpone-time').val(),$('[data-sphubs-postpone-hint]').text()];
   // Só o item do histórico sem data: vale o texto do cabeçalho.
   $('li[data-activity-id=4283]').attr('data-due-date','');$('#crm360-postpone-time').val('08:00');
   $('#crm360-modal-postpone').trigger('show.bs.modal');
   return [...a,$('#crm360-postpone-time').val(),$('[data-sphubs-postpone-hint]').length];
  });
  assert.deepEqual(r.slice(0,2),['2026-12-21','11:00']);assert.match(r[2],/21\/12\/2026 11:00.*20\/12\/2026 09:00/);
  assert.deepEqual(r.slice(3),['11:00',1]);
  await noWrite(p);
 });
 await test('Fechar o Reagendar do CRM desfaz o modo edição do próximo passo',async p=>{
  assert.deepEqual(await reagendarNativo(p,''),{limpezas:1,edicao:false,corpo:''});
  await noWrite(p);
 });
 await test('Fechar o Reagendar do CRM com texto digitado não limpa o formulário',async p=>{
  assert.deepEqual(await reagendarNativo(p,'anotação em andamento'),{limpezas:0,edicao:true,corpo:'anotação em andamento'});
  await noWrite(p);
 });
 // 0.8.14.0: o CRM redesenha um card do Kanban; a caixa Selecionar volta no card novo com a marcação preservada.
 await test('Card redesenhado pelo CRM recebe de novo a caixa Selecionar marcada',async p=>{
  await p.evaluate(()=>{const c=document.querySelector('.crm360-kanban-card[data-opportunity-id="11"]');const n=c.cloneNode(false);n.innerHTML=[...c.children].filter(x=>!x.matches('[data-sphubs-board-mark]')).map(x=>x.outerHTML).join('');c.replaceWith(n);n.querySelector('.crm360-card-task-signal').setAttribute('data-task-signal-status','ok');});
  await p.waitForFunction(()=>{const c=document.querySelector('.crm360-kanban-card[data-opportunity-id="11"]');return c.querySelectorAll('[data-sphubs-board-mark]').length===1&&c.querySelector('[data-sphubs-board-mark] input').checked;},null,{timeout:3000});
  assert.equal(await p.evaluate(()=>document.querySelectorAll('[data-sphubs-board-mark]').length),3);
  await noWrite(p);
 });
 await test('Diagnóstico único reúne tentativas, pendências, capturas e etapas sem dados pessoais',async p=>{
  await p.evaluate(()=>{
   const id='999998871',secret='EXEMPLO_PRIVADO',pipeline='2';
   localStorage['sphubs-saneamento-journal-v050']=JSON.stringify({mode:'quick_claim',startedAt:new Date().toISOString(),pipeline,items:[{id,status:'done',name:secret,total:1,completed:1,steps:[{kind:'tag',writeConfirmed:true,elapsedMs:4202,activityId:'987651231'}]}]});
   sessionStorage['sphubs-quick-attempts-v0691']=JSON.stringify({entries:[{id,pipeline,kind:'claim',category:'timeout',status:'not_started',message:secret},{id:'1',pipeline:'1',kind:'other'}]});
   sessionStorage['sphubs-diag-runs-v1-2']=JSON.stringify([{source:'san',pipeline,mode:'quick_claim',startedAt:'2026-12-14T16:47:00.000Z',items:[{id,status:'uncertain',issue:'timeout',error:secret,steps:[{kind:'owner',elapsedMs:4001}]}]}]);
   localStorage['sphubs-card-holds-v063']=JSON.stringify({entries:[{source:'san',pipeline,blocked:true,token:'TOKEN_PRIVADO',item:{id,status:'uncertain',note:secret}}]});
  });
  const root=p.locator('#sphubs-carteira-v02');
  await root.getByText('Ajustes',{exact:true}).click();
  await root.getByText('Diagnóstico',{exact:true}).click();
  await root.getByText('Ativar captura técnica',{exact:true}).click();
  await root.getByText('Registrar tela atual (sem alterar)',{exact:true}).click();
  const obj=await downloadDiag(p);
  assert.equal(obj.operations.length,2);
  assert.equal(obj.operations[0].items[0].issue,'timeout');
  assert.equal(obj.operations[1].items[0].steps[0].elapsedMs,4202);
  assert.equal(obj.attempts.length,1);
  assert.equal(obj.pending[0].card,obj.attempts[0].card);
  assert.equal(obj.operations[1].items[0].card,obj.pending[0].card);
  assert.equal(obj.captures.length,1);
  await noWrite(p);
 },'2');
 for(const claim of [false,true,'desatualizado','rascunho','divergente','timeout','recuperado','kanban','agenda','inativa'])await test((claim?'Assumir e sincronizar '+claim+' · ':'')+'Tag sem resposta AJAX confirma IDs pelo servidor sem reabrir',async p=>{
  p.on('dialog',d=>d.accept());
  await p.evaluate(()=>{
   window.tagsSalvas=[];window.tagClicks=0;
   $('#crm360-occ-edit-form').append('<select name="owner_id"><option value="137" selected>Caio Nunes Amelotti</option></select>');
   $('.crm360-opportunity-center').append(`<select class="crm360-occ-stage-select"><option value="1">Etapa</option></select>
    <div class="bootstrap-select"><select multiple id="crm360-occ-tag-select"><option value="11">Caio</option></select>
    <button data-id="crm360-occ-tag-select" aria-expanded="true">Tags</button>
    <div class="dropdown-menu"><div role="listbox" aria-multiselectable="true"><button role="option" aria-selected="false">Caio</button></div></div></div>`);
   $('[role=option]').on('click',()=>{
    tagClicks++;$('#crm360-occ-tag-select').val(['11']);
    setTimeout(()=>window.tagsSalvas=[11],550);
   });
  });
  if(claim)await p.evaluate(mode=>{
   window.reloads=0;
   const originalReload=Crm360Occ.reloadCenterShell;
   Crm360Occ.reloadCenterShell=()=>{
    reloads++;
    const controls=$('.bootstrap-select,.crm360-occ-stage-select').detach();
    originalReload();
    setTimeout(()=>{
     crm360CenterState.bootstrap.opportunity.owner_id=137;
     $('#crm360-occ-edit-form').append('<select name="owner_id"><option selected value="137">Caio Nunes Amelotti</option></select>');
     $('.crm360-opportunity-center').append(controls);
    },200);
   };
   if(mode==='recuperado'){
    const old=window.fetch;let failed=false;
    window.fetch=async(...args)=>{
     if(!failed){failed=true;throw new DOMException('timeout','AbortError');}
     return old(...args);
    };
   }
   if(mode==='timeout')window.fetch=async()=>{throw new DOMException('timeout','AbortError');};
   if(mode==='divergente'){
    const get=window.fetch;
    window.fetch=async(...args)=>{
     const b=await (await get(...args)).json();
     b.data.bootstrap.opportunity.owner_id=1;
     return Response.json(b);
    };
   }
   const form=$('#crm360-occ-edit-form'),label=$('header.crm360-center-header > div').first();
   label.text('Responsável pela oportunidade: Thiago Lopes');
   crm360CenterState.bootstrap.opportunity.owner_id=24;
   form.find('select').html('<option selected value="24">Thiago Lopes</option><option value="137">Caio Nunes Amelotti</option>');
   form.append('<button type="submit">Salvar alterações</button>').on('submit',e=>{
    e.preventDefault();window.saves=(window.saves||0)+1;
    crm360CenterState.saving=true;
    setTimeout(()=>{
     if([true,'recuperado','kanban','agenda','inativa'].includes(mode))crm360CenterState.bootstrap.opportunity.owner_id=137;
     // 0.8.5.2: o CRM redesenha o sinal da agenda no Kanban depois de trocar o responsável.
     if(mode==='kanban'||mode==='agenda'){
      const s=$('.crm360-card[data-opportunity-id="22"] .crm360-card-task-signal');
      s.attr('class','crm360-card-task-signal').removeAttr('data-task-signal-status');
      const to=mode==='kanban'?'none':'ok';
      setTimeout(()=>s.attr('class','crm360-card-task-signal crm360-card-task-signal--'+to).attr('data-task-signal-status',to),1500);
     }
     if(mode==='rascunho')$('#crm360-occ-body').val('Preservar');
     label.text('Responsável pela oportunidade: Caio Nunes Amelotti');
     crm360CenterState.saving=false;
    },350);
   });
  },claim);
  // 0.8.12.1: tag desativada no CRM aparece como "Thiago (Tag inativa)". Assumir tira a tag 4 pelo ID e põe a do Caio.
  if(claim==='inativa')await p.evaluate(()=>{
   window.tagsSalvas=[4];
   const sel=$('#crm360-occ-tag-select').html('<option value="11">Caio</option><option value="4">Thiago (Tag inativa)</option>').val(['4']);
   $('[role=listbox]').html('<button role="option" aria-selected="false" data-k="11"><span class="text">Caio</span></button><button role="option" aria-selected="true" data-k="4"><span class="text">Thiago (Tag inativa)</span></button>');
   $('[role=option]').on('click',function(){
    tagClicks++;const k=this.dataset.k,on=this.getAttribute('aria-selected')!=='true';
    this.setAttribute('aria-selected',String(on));
    const v=(sel.val()||[]).filter(x=>x!==k);if(on)v.push(k);sel.val(v);
    setTimeout(()=>window.tagsSalvas=v.map(Number),300);
   });
  });
  if(claim==='recuperado'){
   await p.evaluate(()=>{
    const x={status:429,getResponseHeader:()=> '120'};
    jQuery(document).trigger('ajaxSend',[x,{url:'/admin/crm_kanban360/opportunity_center/load/22',type:'GET'}]);
    jQuery(document).trigger('ajaxComplete',[x]);
   });
   await p.getByText('Assumir card',{exact:true}).click();
   const blocked=p.locator('.sphubs-claim-status').filter({hasText:'Proteção ativa · CRM · HTTP 429'});
   await blocked.waitFor();
   assert.equal(await p.evaluate(()=>window.saves||0),0);
   await p.evaluate(()=>{const now=Date.now;Date.now=()=>now()+181000;});
   await blocked.waitFor({state:'hidden'});
   assert.equal(await p.evaluate(()=>window.saves||0),0);
  }
  if(!claim)assert.deepEqual(await p.evaluate(()=>['until','cause','slow'].map(k=>localStorage.getItem('sphubs-net-827-proof-'+k))),['0','0','0']);
  if(claim===true)await p.evaluate(()=>{
   const x={status:403};
   jQuery(document).trigger('ajaxSend',[x,{url:'/admin/crm_kanban360/overdue',type:'GET'}]);
   jQuery(document).trigger('ajaxComplete',[x]);
  });
  await p.getByText(claim?'Assumir card':'Corrigir minha tag',{exact:true}).click();
  if(['divergente','rascunho','timeout'].includes(claim)){
   await p.locator('.sphubs-claim-status').filter({hasText:'Pendência deste card'}).waitFor({timeout:18000});
   assert.deepEqual(await p.evaluate(()=>[abertos,tagClicks,saves,reloads]),[['22'],0,1,0]);
   if(claim==='timeout'){
    const data=await downloadDiag(p),run=data.operations.find(o=>o.mode==='quick_claim');
    assert.equal(data.traffic.holds.length,0);
    assert.equal(data.traffic.proofRetries,1);
    assert.equal(run.items[0].steps[0].issue,'timeout');
    assert.equal(run.items[0].steps[0].kind,'owner');
    assert.equal(run.items[0].steps[1].elapsedMs,undefined);
    assert.equal(run.items[0].card,data.pending[0].card);
    assert.equal(data.operations.length,1);
   }
   if(claim==='rascunho')assert.equal(await p.inputValue('#crm360-occ-body'),'Preservar');
   return;
  }
  if(claim==='kanban'||claim==='agenda'){
   await p.locator('.sphubs-claim-status').filter({hasText:claim==='kanban'?'Concluído: responsável e tag Caio conferidos':'A agenda mudou ao assumir'}).waitFor({timeout:20000});
   assert.deepEqual(await p.evaluate(()=>[abertos,tagClicks,window.saves||0]),[['22'],1,1]);
   return;
  }
  if(claim==='inativa'){
   await p.locator('.sphubs-claim-status').filter({hasText:'conferidos'}).waitFor({timeout:20000});
   assert.deepEqual(await p.evaluate(()=>[abertos,tagClicks,window.saves||0,$('#crm360-occ-tag-select').val()]),[['22'],2,1,['11']]);
   return;
  }
  await p.locator('.sphubs-claim-status').filter({hasText:'conferidos'}).waitFor({timeout:18000});
  assert.deepEqual(await p.evaluate(()=>[abertos,tagClicks,consultas,window.saves||0]),[['22'],1,claim==='desatualizado'?4:3,claim?1:0]);
  if(claim==='recuperado')assert.equal((await downloadDiag(p)).traffic.proofRetries,1);
  if(claim)assert.equal(await p.evaluate(()=>reloads),claim==='desatualizado'?1:0);
 },'2',undefined,claim?null:()=>{
  // Pausa antiga gravada pela 0.8.2.7 antes de carregar a nova versão: limpeza única.
  const now=Date.now();
  localStorage.setItem('sphubs-net-827-proof-until',now+45000);
  localStorage.setItem('sphubs-net-827-proof-cause','3');
  localStorage.setItem('sphubs-net-827-proof-slow',now+105000);
 });
 for(const mode of ['saved','saved_bootstrap','stale_bootstrap','denied','pending','retry','timeout','legit_pause'])await test('Tag avulsa protegida '+mode,async p=>{
  p.on('dialog',d=>d.accept());
  // 0.8.6.0: o card de renovação lê o contrato ao abrir (3 consultas). Esperar terminar antes de contar as consultas da tag.
  await p.locator('.sphubs-ctr-sig[data-kind=yes]').waitFor();
  await p.evaluate(mode=>{
   window.tagClicks=0;window.tagsSalvas=mode==='saved'?[11]:[];
   if(mode==='saved_bootstrap'){window.tagsFormato='bootstrap';window.tagsSalvas=[11];}
   if(mode==='stale_bootstrap'){window.tagsFormato='bootstrap';window.tagsSalvas=[4];}
   $('#crm360-occ-edit-form').append('<select name="owner_id"><option value="137" selected>Caio Nunes Amelotti</option></select>');
   $('.crm360-opportunity-center').append('<select class="crm360-occ-stage-select"><option selected value="1">Etapa</option></select><div class="bootstrap-select"><select multiple id="crm360-occ-tag-select"><option value="11">Caio</option></select><button data-id="crm360-occ-tag-select" aria-expanded="true">Tags</button><div class="dropdown-menu"><div role="listbox" aria-multiselectable="true"><button role="option" aria-selected="false">Caio</button></div></div></div>');
   $('[role=option]').on('click',()=>tagClicks++);
   if(mode==='denied')window.fetch=async()=>new Response('',{status:403});
   if(mode==='pending')window.fetch=async()=>new Response('',{status:429,headers:{'Retry-After':'120'}});
   if(mode==='retry'){
    window.tagsSalvas=[11];
    const old=window.fetch;let failed=false;
    window.fetch=async(...args)=>{if(!failed){failed=true;throw new DOMException('timeout','AbortError');}return old(...args);};
   }
   if(mode==='timeout')window.fetch=async()=>{throw new DOMException('timeout','AbortError');};
  },mode);
  await p.getByText('Corrigir minha tag',{exact:true}).click();
  const expected={saved:'já conferidos',saved_bootstrap:'já conferidos',stale_bootstrap:'sem confirmação no servidor',denied:'403',pending:'429',retry:'já conferidos',
   timeout:'sem resposta do servidor após 2 tentativas (tempo esgotado). Nada foi enviado',legit_pause:'Proteção ativa · Conferência · HTTP 503'}[mode];
  await p.locator('.sphubs-claim-status').filter({hasText:expected}).waitFor({timeout:8000});
  const d=await downloadDiag(p);
  // 0.9.0.0: +3 da leitura antecipada do contrato do próximo marcado (#11).
  assert.equal(d.traffic.reads,6+({retry:2,timeout:2,legit_pause:0}[mode]??1));
  assert.equal(d.traffic.proofRetries,['retry','timeout'].includes(mode)?1:0);
  assert.equal(d.traffic.holds.length,['pending','legit_pause'].includes(mode)?1:0);
  assert.equal(await p.evaluate(()=>tagClicks),0);
  await noWrite(p);
 },'2',undefined,mode==='legit_pause'?()=>{
  // Pausa legítima de Conferência (503) gravada depois da limpeza única: continua valendo.
  localStorage.setItem('sphubs-net-829-cleanup',String(Date.now()-1000));
  localStorage.setItem('sphubs-net-827-proof-until',String(Date.now()+45000));
  localStorage.setItem('sphubs-net-827-proof-cause','503');
 }:null);
 for(const n of [2,3])await test('Recusas 403 repetidas · '+n+' em um minuto',async p=>{
  await p.evaluate(n=>{
   for(let i=0;i<n;i++){
    const x={status:403};
    jQuery(document).trigger('ajaxSend',[x,{url:'/admin/crm_kanban360/overdue',type:'GET'}]);
    jQuery(document).trigger('ajaxComplete',[x]);
   }
  },n);
  const d=await downloadDiag(p);
  if(n<3)assert.deepEqual(d.traffic.holds.map(h=>h.scope),['alerts']);
  else{
   assert.equal(d.traffic.state,'Instabilidade');
   assert.ok(d.traffic.holds.some(h=>h.scope==='all'&&h.reason==='recusas HTTP 403 repetidas'));
   assert.equal(d.traffic.deniedBursts,1);
  }
  await noWrite(p);
 });
 await test('Recusas 403 do painel de indicações não pausam rotinas',async p=>{
  await p.evaluate(()=>{
   for(const id of ['2368','2370','2371','2372']){
    const x={status:403};
    jQuery(document).trigger('ajaxSend',[x,{url:'/admin/crm_kanban360/referrals/opportunity-rewards/'+id+'?csrf_token_name=abc',type:'GET'}]);
    jQuery(document).trigger('ajaxComplete',[x]);
   }
   const y={status:403};
   jQuery(document).trigger('ajaxSend',[y,{url:'/admin/crm_kanban360/opportunity_center/load/2370',type:'GET'}]);
   jQuery(document).trigger('ajaxComplete',[y]);
  });
  const d=await downloadDiag(p);
  assert.equal(d.traffic.ignoredDenied,4);
  assert.equal(d.traffic.deniedBursts,0);
  assert.equal(d.traffic.holds.length,0);
  assert.deepEqual(d.traffic.deniedRecent.map(e=>[e.method,e.scope,e.path]),[['GET','native','/admin/crm_kanban360/opportunity_center/load/:id']]);
  await noWrite(p);
 });
 await test('Conferência pausada após a gravação preserva o card sem reabrir',async p=>{
  await p.evaluate(()=>{
   window.reloads=0;const original=Crm360Occ.reloadCenterShell;
   Crm360Occ.reloadCenterShell=()=>{reloads++;original();};
   window.gets=0;window.fetch=async()=>{gets++;return new Response('',{status:503});};
  });
  await p.click('[data-result=sem_resposta]');await p.click('.sr-go');
  await status(p,/Pendência deste card/i,20000);
  assert.deepEqual(await p.evaluate(()=>[abertos,gravados.length,gets,reloads]),[['22'],1,1,0]);
  const d=await downloadDiag(p);
  assert.equal(d.operations[0].items[0].issue,'proof_paused');
  assert.equal(d.pending[0].phase,'save_observed');
  const panel=p.locator('#sphubs-carteira-v02');
  await panel.getByText(/Conferência está pausada/).first().waitFor({state:'attached'});
  assert.deepEqual(d.traffic.holds.map(h=>[h.scope,h.reason]),[['proof','HTTP 503']]);
 });
 await test('Servidor divergente bloqueia duplicação e não contabiliza',async p=>{
  await p.evaluate(()=>window.divergente=true);
  await p.click('[data-result=sem_resposta]');await p.click('.sr-go');
  await status(p,/Pendência deste card/i,20000);
  assert.deepEqual(await p.evaluate(()=>[abertos,gravados.length,consultas,localStorage['sphubs-resultados-v070']||null]),[['22'],1,3,null]);
  await p.evaluate(()=>window.divergente=false);
  const panel=p.locator('#sphubs-carteira-v02');
  if(await panel.getByText('Abrir',{exact:true}).isVisible())await panel.getByText('Abrir',{exact:true}).click();
  await panel.getByText('Ajustes',{exact:true}).click();
  await panel.getByText('Pendências',{exact:true}).click();
  await panel.getByText('Conferir retorno no servidor',{exact:true}).click();
  await panel.getByText('Nenhuma pendência de execução.',{exact:true}).waitFor();
  assert.deepEqual(await p.evaluate(()=>[abertos,gravados.length,consultas]),[['22'],1,4]);
  assert.equal(await p.innerText('.sr-count'),'1 card atendido hoje');
 });
 for(const nativeOK of [true,false])await test('Duas falhas de conferência sem duplicar · histórico nativo '+nativeOK,async p=>{
  await p.evaluate(ok=>{
   window.gets=0;window.reloads=0;
   const original=Crm360Occ.reloadCenterShell;
   Crm360Occ.reloadCenterShell=()=>{reloads++;if(!ok)throw Error('indisponível');original();};
   window.fetch=async()=>{gets++;throw new DOMException('timeout','AbortError');};
  },nativeOK);
  await p.click('[data-result=sem_resposta]');await p.click('.sr-go');
  if(nativeOK)await p.locator('.sr-position').filter({hasText:'2 de 2'}).waitFor({timeout:18000});
  else await status(p,/Pendência deste card/i,18000);
  const d=await downloadDiag(p);
  assert.equal(d.traffic.holds.length,0);
  assert.deepEqual(await p.evaluate(()=>[gravados.length,gets,reloads]),[1,2,1]);
 });
 // 0.10.9.1: no CRM real o load do card fica atrás dos modelos de e-mail por até 18 s. Antes a conferência desistia aos 12 s.
 await test('CRM leva 16 s para atualizar o card depois de gravar: espera e segue, sem repetir',async p=>{
  await p.evaluate(()=>{
   window.reloads=0;const original=Crm360Occ.reloadCenterShell;
   Crm360Occ.reloadCenterShell=()=>{reloads++;const real=window.setTimeout;window.setTimeout=(f,ms,...a)=>real(f,16000,...a);try{original();}finally{window.setTimeout=real;}};
   window.fetch=async()=>{throw new DOMException('timeout','AbortError');};
  });
  await p.click('[data-result=sem_resposta]');await p.click('.sr-go');
  await p.locator('.sr-position').filter({hasText:'2 de 2'}).waitFor({timeout:40000});
  assert.deepEqual(await p.evaluate(()=>[gravados.length,reloads]),[1,1]);
 });
 // 0.8.13.2: o CRM esconde o resumo do cabeçalho; o responsável continua sendo reconhecido e o registro segue.
 await test('Resumo do cabeçalho oculto pelo CRM ainda reconhece o responsável e registra',async p=>{
  assert.equal(await p.locator('#crm360-occ-header-summary').isVisible(),false);
  assert.equal(await p.locator('.sphubs-claim-btn').innerText(),'Card já é seu');
  await p.click('[data-result=sem_resposta]');await p.click('.sr-go');
  await p.locator('.sr-position').filter({hasText:'2 de 2'}).waitFor({timeout:20000});
  assert.equal(await p.evaluate(()=>gravados.length),1);
 },'1',['22','11'],()=>{window.resumoOculto=true;});
 await test('Confirmação recuperada após 502 não repete o atendimento',async p=>{
  await p.evaluate(()=>{
   const old=window.fetch;
   window.gets=0;
   window.fetch=async(...args)=>++gets===1?new Response('',{status:502}):old(...args);
  });
  await p.click('[data-result=sem_resposta]');await p.click('.sr-go');
  await p.locator('.sr-position').filter({hasText:'2 de 2'}).waitFor({timeout:20000});
  assert.deepEqual(await p.evaluate(()=>[gravados.length,gets,consultas]),[1,2,1]);
  assert.equal((await downloadDiag(p)).traffic.proofRetries,1);
 });
 await test('Resposta lenta aguarda o CRM e confirma um único atendimento',async p=>{
  await p.evaluate(()=>{
   $('.crm360-occ-save-btn').on('click',()=>{
    crm360CenterState.saving=true;
    setTimeout(()=>crm360CenterState.saving=false,1300);
   });
   Crm360Occ.reloadCenterShell=()=>{throw Error('Não deve recarregar');};
  });
  await p.click('[data-result=sem_resposta]');await p.click('.sr-go');
  await p.locator('.sr-position').filter({hasText:'2 de 2'}).waitFor({timeout:25000});
  assert.deepEqual(await p.evaluate(()=>[abertos,gravados.length,consultas]),[['22','11'],1,1]);
  assert.equal(await p.innerText('.sr-count'),'1 card atendido hoje');
 });
 const venda=p=>p.locator('dialog.sphubs-sale');
 const tocar=(p,name)=>venda(p).getByRole('button',{name,exact:true}).click();
 const valor=(p,name,value)=>venda(p).getByLabel(name,{exact:true}).fill(value);
 await test('Cabeçalho · Conferir ganho e Preparar venda ao lado do Ganho do CRM, voltam ao menu sem ele',async p=>{
  // 0.9.4.1: os dois ficam logo depois do botão Ganho original; o menu ⋯ não os repete.
  const ordem=()=>p.evaluate(()=>[...document.querySelector('header.crm360-center-header').children].map(x=>x.dataset.sphubsHead!==undefined?[...x.querySelectorAll('button')].map(b=>b.textContent).join('+'):x.textContent.trim()).filter(Boolean));
  await p.locator('header [data-sphubs-head] .sr-won').waitFor();
  const o=await ordem(),i=o.indexOf('Ganho');assert.equal(o[i+1],'✓ Conferir ganho+Preparar venda');
  assert.equal(await p.locator('[data-sphubs-result] .sr-menu .sr-won').count(),0);
  // O CRM redesenha o cabeçalho: os botões voltam ao lugar.
  await p.evaluate(()=>{const h=document.querySelector('header.crm360-center-header');document.querySelector('[data-sphubs-head]').remove();h.replaceWith(h.cloneNode(true));});
  await p.locator('header [data-sphubs-head] .sr-sale').waitFor();
  // Sem o botão Ganho no cabeçalho, ficam no menu ⋯.
  await p.evaluate(()=>document.querySelector('header .crm360-occ-mark-won').remove());
  await p.locator('[data-sphubs-result] .sr-menu [data-sphubs-head] .sr-won').waitFor({state:'attached'});
  await abrirMenu(p);await p.click('.sr-menu .sr-sale');await venda(p).waitFor();
  await noWrite(p);
 });
 await test('Número do card aparece no quadro Cliente e volta quando o CRM redesenha',async p=>{
  // Mesma estrutura do CRM real (conferida em 23/12/2026).
  const id=await p.evaluate(()=>document.querySelector('.crm360-occ-mark-won').dataset.id);
  const quadro=()=>p.evaluate(()=>{document.querySelector('#crm360-occ-data-strip')?.remove();const x=document.createElement('section');x.id='crm360-occ-data-strip';
   x.innerHTML='<div class="crm360-occ-data-grid"><div class="crm360-occ-data-card"><h5>Cliente</h5><div class="crm360-occ-data-kv"><span>Responsável</span><strong>Caio</strong></div></div><div class="crm360-occ-data-card"><h5>Oportunidade</h5></div></div>';
   document.querySelector('[data-sphubs-quick-claim]').after(x);});
  const linha=p.locator('#crm360-occ-data-strip [data-sphubs-card-number]');
  for(let i=0;i<2;i++){await quadro();await linha.waitFor();assert.equal(await linha.count(),1);assert.equal(await linha.innerText().then(t=>t.replace(/\s/g,'')),'Númerodocard#'+id);assert.match(await p.locator('.crm360-occ-data-card').first().innerText(),/Número do card/);}
  await noWrite(p);
 });
 await test('Venda 50/50 exige quitação, permite reversão e separa usuários',async p=>{
  await p.evaluate(()=>{crm360CenterState.bootstrap.current_staff_id=137;});
  await p.click('.sr-sale');await tocar(p,'Adicionar');await valor(p,'Unitário (R$)','999,99');
  await tocar(p,'50% + 50%');await tocar(p,'Contrato');
  const text=await venda(p).locator('pre').innerText();
  assert.match(text,/contratação.*500,00/);assert.match(text,/conclusão.*499,99/);assert.match(text,/quitação integral/);
  await tocar(p,'Faturas');assert.equal(await venda(p).locator('strong').count(),2);
  await tocar(p,'Acompanhar pagamentos');await tocar(p,'Iniciar controle');
  p.on('dialog',d=>d.accept());
  const pay=()=>venda(p).getByRole('button',{name:'Confirmar recebimento'}).first().click();
  await pay();await tocar(p,'Fechar');
  const badge=p.locator('.sr-receipt');
  assert.match(await badge.innerText(),/1\/2.*499,99.*Reter/);
  await p.reload();for(const file of [jquery,fixture,script])await p.addScriptTag({path:file});
  await p.evaluate(()=>{crm360CenterState.bootstrap.current_staff_id=137;});
  await p.locator('[data-crm360-open-opportunity="22"]').first().click();
  await badge.waitFor();assert.match(await badge.innerText(),/1\/2.*499,99.*Reter/);
  await badge.click();await pay();await tocar(p,'Fechar');
  assert.match(await badge.innerText(),/2\/2.*liberáveis/);
  await badge.click();await venda(p).getByText('Desfazer confirmação').first().click();await tocar(p,'Fechar');
  assert.match(await badge.innerText(),/500,00.*Reter/);
  await p.evaluate(()=>{crm360CenterState.bootstrap.current_staff_id=221;});
  await p.click('.sr-sale');await tocar(p,'Recebimentos');
  assert.equal(await venda(p).getByText('Desfazer confirmação').count(),0);
  await noWrite(p);
 });
 await test('Venda pessoal, desconto, escopo e parcelas com ajuste de centavos',async p=>{
  await p.evaluate(()=>{crm360CenterState.bootstrap.current_staff_id=137;});
  await p.click('.sr-sale');await tocar(p,'Meus preços');
  await venda(p).getByLabel('Preço (R$)').first().fill('1.300,00');
  await tocar(p,'Salvar meus preços');await tocar(p,'Serviços');await tocar(p,'Adicionar');
  await valor(p,'Qtd.','2');await valor(p,'Desconto (R$)','100');
  await valor(p,'Escopo adicional e condições do contrato','ESCOPO FICTÍCIO');
  await tocar(p,'Parcelado');await valor(p,'Parcelas após entrada','3');await valor(p,'1º vencimento','2032-01-31');
  await tocar(p,'Preparar contrato');
  const text=await venda(p).locator('pre').innerText();
  assert.match(text,/2\.500,00/);assert.match(text,/29\/02\/2032/);assert.match(text,/31\/03\/2032/);
  assert.equal(text.match(/833,33/g).length,2);assert.equal(text.match(/833,34/g).length,1);
  await tocar(p,'Ver faturas');await tocar(p,'Copiar todas as cobranças');
  assert.doesNotMatch(await p.evaluate(()=>copias.at(-1)),/2\.500,00|1\.300,00/);
  assert.equal((await p.evaluate(()=>copias.at(-1))).match(/ESCOPO FICTÍCIO/g).length,3);
  assert.equal(await p.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('ESCOPO FICTÍCIO')),false);
  await tocar(p,'Fechar');await p.click('.sr-next');await p.locator('[data-sphubs-head][data-card="11"] .sr-sale').click();
  assert.equal(await venda(p).getByLabel('Escopo adicional e condições do contrato').inputValue(),'');
  await tocar(p,'Adicionar');assert.equal(await venda(p).getByLabel('Unitário (R$)').inputValue(),'1300,00');
  assert.deepEqual(await p.evaluate(()=>gravados),[]);
 });
 await test('Venda à vista, entrada e isolamento da tabela entre usuários',async p=>{
  await p.evaluate(()=>{crm360CenterState.bootstrap.current_staff_id=137;});
  await p.click('.sr-sale');await tocar(p,'Adicionar');
  await valor(p,'Unitário (R$)','100,01');await tocar(p,'Faturas');
  assert.match(await venda(p).locator('strong').innerText(),/À vista.*100,01/);
  await tocar(p,'Serviços');await tocar(p,'Parcelado');await valor(p,'Entrada (R$)','10');
  await valor(p,'1º vencimento','2032-01-31');await tocar(p,'Faturas');
  const bills=await venda(p).locator('strong').allInnerTexts();
  assert.equal(bills.length,3);assert.match(bills[1],/45,01/);assert.match(bills[2],/45,00/);
  await tocar(p,'Meus preços');await venda(p).getByLabel('Preço (R$)').first().fill('662,20');
  await tocar(p,'Salvar meus preços');await tocar(p,'Fechar');
  await p.evaluate(()=>{crm360CenterState.bootstrap.current_staff_id=222;});
  await p.click('.sr-sale');await tocar(p,'Adicionar');assert.equal(await venda(p).getByLabel('Unitário (R$)').inputValue(),'');
  await noWrite(p);
 });
 await test('Venda limita a quatro pagamentos incluindo entrada na minuta e nas faturas',async p=>{
  await p.click('.sr-sale');await tocar(p,'Adicionar');await valor(p,'Unitário (R$)','400');
  await tocar(p,'Parcelado');await valor(p,'1º vencimento','2032-01-31');
  for(const [entry,n,valid] of [['','4',true],['','5',false],['100','4',false],['100','3',true]]){
   await valor(p,'Entrada (R$)',entry);await valor(p,'Parcelas após entrada',n);
   await tocar(p,'Contrato');
   assert.equal(await venda(p).locator('pre').count(),valid?1:0);
   if(!valid)await venda(p).getByText(/Limite de 4 pagamentos/).waitFor();
   await tocar(p,'Faturas');
   assert.equal(await venda(p).locator('strong').count(),valid?4:0);
   if(!valid)await venda(p).getByText(/Limite de 4 pagamentos/).waitFor();
   await tocar(p,'Serviços');
  }
  await noWrite(p);
 });
 await test('Venda bloqueia preço inválido, desconto excessivo e saldo insuficiente',async p=>{
  await p.click('.sr-sale');await tocar(p,'Adicionar');await valor(p,'Unitário (R$)','10.50');
  await tocar(p,'Contrato');assert.equal(await venda(p).locator('pre').count(),0);
  await tocar(p,'Serviços');await valor(p,'Unitário (R$)','10,50');await valor(p,'Desconto (R$)','11');
  await tocar(p,'Faturas');assert.equal(await venda(p).locator('strong').count(),0);
  await tocar(p,'Serviços');await valor(p,'Desconto (R$)','10,49');await tocar(p,'Parcelado');
  await tocar(p,'Faturas');assert.equal(await venda(p).locator('strong').count(),0);
  await noWrite(p);
 });
 const pos=(p,n)=>p.locator('.sr-position').filter({hasText:n+' de 2'}).waitFor();
 const panel=p=>p.locator('#sphubs-carteira-v02');
 async function loadQueues(p,scenario){
  await p.click('.crm360-occ-close');
  if(await panel(p).getByText('Abrir',{exact:true}).isVisible())await panel(p).getByText('Abrir',{exact:true}).click();
  await area(panel(p),'Carteira');
  await p.evaluate(scenario=>{
   const board=document.querySelector('#crm360-kanban-board');
   window.logPages=[];window.double=false;
   const full=scenario==='647';
   let sequence=10000;
   const add=(target,count)=>target.insertAdjacentHTML('afterbegin',Array.from({length:count},()=>'<div class="crm360-card crm360-kanban-card" data-opportunity-id="'+(++sequence)+'">Item</div>').join(''));
   if(full)add(board,104);
   for(const i of [1,2,3]){
    const col=document.createElement('div');
    col.className='crm360-kanban-column';
    col.innerHTML='<div class="crm360-kanban-load-more-wrap"><button type="button" class="crm360-kanban-load-more" data-stage-id="'+i+'">Carregar mais</button></div>';
    board.append(col);
    let loading=false,n=0;
    col.onclick=e=>{
     if(loading){double=true;return;}
     loading=true;n++;
     logPages.push('start'+i);
     if(i===1)col.setAttribute('aria-busy','true');
     if(i===2)e.target.replaceWith(e.target.cloneNode(true));
     if(i===3&&scenario==='filter'){board.querySelector('.crm360-card').remove();return;}
     setTimeout(()=>{
      const key=scenario==='duplicate'?'22':String(100*i+n);
      const b=col.querySelector('button');
      if(full)add(col,i===1&&n===4?40:50);
      else col.insertAdjacentHTML('afterbegin','<div class="crm360-card crm360-kanban-card" data-opportunity-id="'+key+'">Item '+key+'</div>');
      col.removeAttribute('aria-busy');loading=false;
      if(full?n===(i===3?3:4):n===2||i===1)b.remove();
      logPages.push('end'+i);
     },full?100*i:i===1?1250:120);
    };
   }
  },scenario);
  await panel(p).getByText('Carregar carteira completa',{exact:true}).click();
 }
 await test('Carteira paralela avança filas rápidas antes da lenta sem repetir páginas',async p=>{
  await loadQueues(p,'ok');
  await panel(p).getByText(/Carregamento concluído: 8 cards/).waitFor({timeout:7500});
  const [log,dup]=await p.evaluate(()=>[logPages,double]);
  assert.equal(dup,false);
  assert.deepEqual(log.slice(0,2),['start1','start2']);
  assert.ok(log.lastIndexOf('start2')<log.indexOf('end1'));
  const d=await downloadDiag(p);
  assert.equal(d.lastLoad.peakParallel,2);assert.equal(d.lastLoad.clicks,5);
  assert.equal(d.lastLoad.loaded,8);assert.equal(d.lastLoad.completed,true);
  console.log('Carteira simulada',d.lastLoad);
  await noWrite(p);
 },'2');
 await test('Carteira paralela carrega de 107 a 647 cards em 11 páginas',async p=>{
  await loadQueues(p,'647');
  await panel(p).getByText(/Carregamento concluído: 647 cards/).waitFor({timeout:15000});
  const d=await downloadDiag(p);
  assert.equal(d.lastLoad.clicks,11);assert.equal(d.lastLoad.initial,107);
  assert.equal(d.lastLoad.loaded,647);assert.equal(d.board.cards,647);
  assert.ok([1,2].includes(d.lastLoad.peakParallel));assert.equal(d.lastLoad.completed,true);
  assert.equal(await p.evaluate(()=>double),false);
  console.log('Carteira 647',d.lastLoad);
  await noWrite(p);
 },'2');
 for(const mode of ['duplicate','filter'])await test('Carteira paralela interrompe com '+mode,async p=>{
  await loadQueues(p,mode);
  await panel(p).getByText(mode==='filter'?/Carregamento interrompido.*desapareceram/:/Carregamento interrompido.*ID único/).waitFor();
  assert.equal((await downloadDiag(p)).lastLoad.completed,false);
  await noWrite(p);
 });
 async function analyze(p,read=true){
  await p.click('.crm360-occ-close');
  await p.evaluate(()=>{
   window.csrfData={token_name:'teste',hash:'teste'};
   const today=new Date().toLocaleDateString('sv-SE'),br=today.split('-').reverse().join('/');
   window.contatado=false;window.reads=[];
   window.fetch=async(url,opts)=>{
    reads.push([url,opts.method||'GET']);
    const k=url.split('?')[0].split('/').pop();
    let data={recordsFiltered:0,data:[]};
    if(url.includes('contracts/table'))data={recordsFiltered:1,data:[['59','Exemplo','<a href="/clients/client/42">Cliente</a>','Serviço','R$ 120,00','01/01/2020',br,'Assinado','']]};
    if(url.includes('/load/')){
     const o={id:k,pipeline_id:2,client_id:k==='22'?42:k,owner_id:0};
     if(+k>=1000)o.client_id=999;
     if(k==='22')o.renewal_contract_id=59;
     else if(k!=='77')o.laudo_expiry_date=k==='66'?'2020-05-01':today;
     if(window.idades?.[k]!=null&&k!=='22'){
      const day=new Date();day.setDate(day.getDate()-window.idades[k]);
      o.laudo_expiry_date=day.toLocaleDateString('sv-SE');
     }
     Object.assign(o,window.ajustes?.[k]);
     if(k==='33'){o.owner_id=137;o.tag_ids=[11];}
     if(k==='44'){o.owner_id=171;o.tag_ids=[4];}
     if(k==='88')delete o.owner_id;
     if(k==='99')o.renewal_contract_id=59;
     data={data:{bootstrap:{opportunity:o,rnv_panel:{},...window.extra?.[k]}}};
    }
    if(url.includes('/timeline/'))data={data:{opportunity_id:k,counts:window.counts?.[k],more:k==='111',items:k==='55'||window.contatado?[{kind:'interaction'}]:[]}};
    return new Response(JSON.stringify(data));
   };
  });
  await panel(p).getByRole('button',{name:'Meu dia',exact:true}).click();
  if(!read)return;
  await panel(p).getByText('Analisar renovações').click();
  await panel(p).getByText(/cards · \d+ sugest/).waitFor({timeout:await p.locator('.crm360-card').count()>400?180000:15000});
 }
 await test('Financeiro remove ações do nome da empresa na fatura vencida',async p=>{
  await p.evaluate(()=>{
   window.csrfData={token_name:'teste',hash:'teste'};
   const link='<a href="/clients/client/42">Exemplo LTDA</a>';
   window.fetch=async url=>{
    const inv=['INV-5',link,'R$ 50,00','01/01/2026','','','','','','','Vencido'];
    const cliente=['','42',link+'<div class="row-options">Ver | Contatos | DELETE</div>',...Array(12).fill('')];
    const data=url.includes('invoices/table')?[inv]:url.includes('clients/table')?[cliente]:[];
    return new Response(JSON.stringify({data,recordsFiltered:data.length}));
   };
  });
  const ui=panel(p);
  await ui.getByRole('button',{name:'Meu dia',exact:true}).click();
  await ui.getByText('Atualizar pagamentos',{exact:true}).click();
  await ui.getByText('Faturas vencidas (todos os clientes): 1',{exact:true}).click();
  await ui.getByText('Exemplo LTDA',{exact:true}).waitFor();
  await noWrite(p);
 });
 await test('Blocos de vencidos avançam de 20 para 3 sem consultar o CRM',async p=>{
  await analyze(p,false);
  const ui=panel(p);
  await p.evaluate(()=>{
   const base=document.querySelector('.crm360-card[data-opportunity-id="11"]');
   for(let n=100;n<123;n++){
    const card=base.cloneNode(true);card.dataset.opportunityId=n;
    card.querySelector('a').dataset.crm360OpenOpportunity=n;
    const sig=card.querySelector('.crm360-card-task-signal');
    sig.className='crm360-card-task-signal crm360-card-task-signal--overdue';sig.dataset.taskSignalStatus='overdue';
    // 0.9.0.0: sem a importação do Google, o responsável vem do próprio card.
    card.setAttribute('data-owner-id','137');card.dataset.nextDueAt='2020-01-01 09:00:00';
    base.parentElement.append(card);
   }
   reads.length=0;
  });
  await area(ui,'Lote');
  await ui.getByText('Reagendar lote',{exact:true}).click();
  await ui.getByText('Meus vencidos',{exact:true}).click();
  p.once('dialog',d=>d.accept());
  await ui.getByText(/23 seus vencidos/).waitFor();
  await ui.getByText('Levar 20 ao lote (3 ficam para o próximo bloco)',{exact:true}).click();
  await ui.getByText(/^20 vencidos seus marcados.*3 continuam selecionados/).waitFor();
  p.once('dialog',d=>d.accept());
  await ui.getByText('Levar 3 ao lote',{exact:true}).click();
  await ui.getByText(/^3 vencidos seus marcados/).waitFor();
  assert.equal(await p.evaluate(()=>reads.filter(([url])=>url.includes('/load/')).length),0);
  await noWrite(p);
 },'2');
 await test('Consulta direta dos meus vencidos usa só GET, bloqueia ambiguidades e não abre cards',async p=>{
  await analyze(p,false);
  const ui=panel(p);
  await p.evaluate(()=>{
   window.calls=[];
   for(const el of document.querySelectorAll('.crm360-card-task-signal')){
    el.className='crm360-card-task-signal crm360-card-task-signal--overdue';
    el.dataset.taskSignalStatus='overdue';
   }
   window.fetch=async(url,opt)=>{
    calls.push([url,opt?.method||'GET']);
    const id=url.split('?')[0].split('/').pop();
    const data=url.includes('/load/')?{bootstrap:{current_staff_id:137,opportunity:{id,pipeline_id:2,stage_id:1,owner_id:id==='33'?24:137,status:'open'},next_activity:{id:'1'+id,due_at:'2020-01-01 13:00:00',owner_id:137}}}:{opportunity_id:id,counts:{activity_pending:id==='11'?2:1,activity_overdue:1},items:[]};
    return new Response(JSON.stringify({data}));
   };
  });
  await area(ui,'Lote');
  await ui.getByText('Reagendar lote',{exact:true}).click();
  await ui.getByText('Consultar responsáveis dos vencidos').click();
  await ui.getByText(/2 seus vencidos/).waitFor();
  p.once('dialog',d=>d.accept());
  await ui.getByText('Levar 2 ao lote',{exact:true}).click();
  await ui.getByText('Conferir pelo servidor (sem gravar)').click();
  await ui.getByText(/1 liberados · 1 bloqueados/).waitFor();
  await ui.getByText(/Histórico sem confirmação/).waitFor();
  assert.equal(await ui.getByText('Reagendar 1 cards aprovados').isDisabled(),true);
  assert.equal(await p.evaluate(()=>calls.length===7&&calls.every(([,m])=>m==='GET')),true);
  await noWrite(p);
 },'2');
 await test('Meus vencidos lê o responsável do card, filtra por atraso e destaca no Kanban sem consultar o CRM',async p=>{
  await analyze(p,false);
  const ui=panel(p);
  await p.evaluate(()=>{
   window.calls=[];window.fetch=async url=>{calls.push(url);throw Error('sem rede');};
   const pad=n=>String(n).padStart(2,'0'),day=n=>{const d=new Date();d.setDate(d.getDate()-n);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+' 09:00:00';};
   for(const [k,owner,late] of [['11','137',10],['22','137',2],['33','24',20]]){
    const c=document.querySelector('.crm360-card[data-opportunity-id="'+k+'"]'),sig=c.querySelector('.crm360-card-task-signal');
    sig.className='crm360-card-task-signal crm360-card-task-signal--overdue';sig.dataset.taskSignalStatus='overdue';
    c.setAttribute('data-owner-id',owner);c.dataset.nextDueAt=day(late);
   }
   const c=document.querySelector('.crm360-card[data-opportunity-id="11"]').cloneNode(true);
   c.dataset.opportunityId='44';c.querySelector('a').dataset.crm360OpenOpportunity='44';c.removeAttribute('data-owner-id');c.dataset.nextDueAt=day(4);
   const tag=document.createElement('span');tag.className='crm360-card-tag';tag.title='Caio';tag.textContent='Caio';c.append(tag);
   document.querySelector('.crm360-card[data-opportunity-id="11"]').parentElement.append(c);
  });
  await area(ui,'Lote');
  await ui.getByText('Reagendar lote',{exact:true}).click();
  await ui.getByText('Meus vencidos',{exact:true}).click();
  await ui.getByText(/^3 seus vencidos \(3 fora da cadência · 0 em cadência, não marcados\) · 4 vencidos no Kanban carregado · 1 de outros · 0 sem responsável identificado · 2 identificados pelo card · 1 pela tag Caio/).waitFor();
  await ui.getByText(/Vencido há 4 dias .*Seu \(pela tag Caio\)/).waitFor();
  await ui.getByText('Vencido há 10 dias',{exact:false}).waitFor();
  await ui.getByLabel('Atraso mínimo').selectOption('7');
  assert.equal(await ui.getByLabel('Selecionar vencido 22').count(),0);
  await ui.getByText('Desmarcar do filtro',{exact:true}).click();
  await ui.getByText('2 selecionados',{exact:true}).waitFor();
  await ui.getByLabel('Atraso mínimo').selectOption('0');
  await ui.getByLabel('Selecionar vencido 44').uncheck();
  await ui.getByText(/Destacar meus vencidos no Kanban/).click();
  assert.deepEqual(await p.evaluate(()=>['11','22','33'].map(k=>document.querySelector('.crm360-card[data-opportunity-id="'+k+'"]').getAttribute('data-sphubs-due-focus'))),['mine','picked','dim']);
  p.once('dialog',d=>d.accept());
  await ui.getByText('Levar 1 ao lote',{exact:true}).click();
  await ui.getByText(/^1 vencidos seus marcados/).waitFor();
  assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('[data-sphubs-board-mark] input:checked')].map(x=>x.closest('.crm360-card').dataset.opportunityId)),['22']);
  await ui.getByText(/Destacar meus vencidos no Kanban/).click();
  assert.equal(await p.evaluate(()=>document.querySelectorAll('[data-sphubs-due-focus]').length),0);
  assert.equal(await p.evaluate(()=>calls.length),0);
  await noWrite(p);
 },'2');
 // 0.9.5.1: em cadência fica fora da marcação automática; o Meu dia abre direto a lista dos atrasados fora da cadência.
 await test('Meus vencidos separa os cards em cadência e o Meu dia abre a lista pronta',async p=>{
  await analyze(p,false);
  const ui=panel(p);
  await p.evaluate(()=>{
   window.calls=[];window.fetch=async url=>{calls.push(url);throw Error('sem rede');};
   const pad=n=>String(n).padStart(2,'0'),day=n=>{const d=new Date();d.setDate(d.getDate()-n);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());};
   for(const [k,late] of [['11',10],['22',2]]){
    const c=document.querySelector('.crm360-card[data-opportunity-id="'+k+'"]'),sig=c.querySelector('.crm360-card-task-signal');
    sig.className='crm360-card-task-signal crm360-card-task-signal--overdue';sig.dataset.taskSignalStatus='overdue';
    c.setAttribute('data-owner-id','137');c.dataset.nextDueAt=day(late)+' 09:00:00';
   }
   localStorage.setItem('sphubs-cadencia-v085',JSON.stringify({'2':{'11':{c:'renovacao',n:1,start:day(12),next:day(10),st:'ativa'}}}));
  });
  await area(ui,'Meu dia');
  const chip=ui.locator('.dayChip',{hasText:'fora da cadência'});
await chip.getByText(/2 seus · 1 fora da cadência/).waitFor();
  await chip.click();
  await ui.getByText(/^2 seus vencidos \(1 fora da cadência · 1 em cadência, não marcados\)/).waitFor();
  assert.equal(await ui.getByLabel('Mostrar').inputValue(),'free');
  assert.equal(await ui.getByLabel('Selecionar vencido 11').count(),0);
  assert.equal(await ui.getByLabel('Selecionar vencido 22').isChecked(),true);
  await ui.getByLabel('Mostrar').selectOption('mine');
  await ui.getByText(/em cadência: reagendar aqui tira o card do ritmo/).waitFor();
  assert.equal(await ui.getByLabel('Selecionar vencido 11').isChecked(),false);
  await ui.getByText('Marcar todos do filtro',{exact:true}).click();
  assert.equal(await ui.getByLabel('Selecionar vencido 11').isChecked(),false);
  await ui.getByText('1 selecionados',{exact:true}).waitFor();
  await ui.getByLabel('Selecionar vencido 11').check();
  await ui.getByText('2 selecionados',{exact:true}).waitFor();
  assert.equal(await p.evaluate(()=>calls.length),0);
  await noWrite(p);
 },'2');
 // 0.8.10.0: Meus sem compromisso → agenda. Tag Caio pré-seleciona; a Leitura (abre o card, sem gravar) confirma antes de entrar na fila.
 for(const aceita of [true,false])await test('Meus sem compromisso '+(aceita?'lê os da tag Caio e leva à fila de compromissos':'sem leitura não entra na fila'),async p=>{
  await p.click('.crm360-occ-close');
  await p.evaluate(()=>{
   for(const k of ['11','22']){const tag=document.createElement('span');tag.className='crm360-card-tag';tag.title='Caio';tag.textContent='Caio';document.querySelector('.crm360-card[data-opportunity-id="'+k+'"]').append(tag);}
   document.querySelector('.crm360-card[data-opportunity-id="33"]').setAttribute('data-owner-id','24');
   abertos.length=0;
  });
  const ui=panel(p);
  p.once('dialog',d=>aceita?d.accept():d.dismiss());
  await ui.getByText('Meus sem compromisso → agenda',{exact:true}).click();
  if(aceita){
   await ui.getByText(/^2 seus sem compromisso na fila de compromissos\. Preencha a observação/).waitFor({timeout:15000});
   assert.deepEqual((await p.evaluate(()=>abertos)).sort(),['11','22']);
   assert.equal(await ui.getByLabel('Limite do lote de compromissos').inputValue(),'3');
   assert.equal(await ui.getByText('2. Configure os agendamentos',{exact:true}).isVisible(),true);
  }else{
   await ui.getByText(/^Nenhum card seu sem compromisso pronto para a agenda · 2 seus ainda sem leitura/).waitFor();
   assert.deepEqual(await p.evaluate(()=>abertos),[]);
  }
  assert.deepEqual(await p.evaluate(()=>gravados),[]);
 },'1',['22','11','33']);
 await test('Reler só o que mudou reaproveita versão estável e consulta versão alterada',async p=>{
  await p.evaluate(()=>{const card=document.querySelector('[data-opportunity-id="22"]');card.dataset.lockVersion='4';card.dataset.updatedAt='2026-01-01 15:00:00';});
  await analyze(p);
  const ui=panel(p);
  await ui.getByText(/Leitura completa às/).waitFor();
  for(const expected of [1,0]){
   await p.evaluate(n=>{reads.length=0;if(!n)document.querySelector('[data-opportunity-id="22"]').dataset.lockVersion='5';},expected);
   await ui.getByText('Reler só o que mudou',{exact:true}).click();
   await ui.getByText(expected?/Leitura completa às .* 1 reaproveitados/:/Leitura completa às [^·]*· \d+ cards\./).waitFor();
   assert.equal(await p.evaluate(()=>reads.filter(([url])=>url.includes('/load/22')).length),1-expected);
  }
  await noWrite(p);
 },'2');
 await test('Renovação confere contrato, laudo, dono, histórico e mudança antes de abrir',async p=>{
  await analyze(p);
  const box=panel(p).getByText('Central de atendimento · Renovações').locator('..');
  assert.match(await box.innerText(),/10 cards · 2 sugest/);
  assert.match(await box.innerText(),/Contrato #59 vence hoje/);
  assert.match(await box.innerText(),/Laudo vence hoje/);
  await box.getByText(/Conferência manual/).click();
  await box.getByText(/interação registrada/).waitFor();
  const txt=await box.innerText();
  for(const pattern of [/interação registrada/,/outro responsável/,/responsável incerto/,/Validade não confirmada/,/Cliente do contrato divergente/,/conferir histórico/])assert.match(txt,pattern);
  assert.doesNotMatch(txt,/#33|#66/);
  await p.evaluate(()=>window.contatado=true);
  await box.getByText('Conferir card #22',{exact:true}).click();
  await box.getByText(/Card #22 mudou/).waitFor();
  await noWrite(p);assert.equal(await p.evaluate(()=>reads.every(([u,m])=>m==='GET'||u.endsWith('/table'))),true);
  await p.evaluate(()=>window.contatado=false);
  await box.getByText('Conferir card #11',{exact:true}).click();
  await p.waitForFunction(()=>abertos.length===2);
  assert.deepEqual(await p.evaluate(()=>[abertos,gravados]),[['22','11'],[]]);
 },'2',['22','11','33','44','55','66','77','88','99','111']);
 await test('Renovação virgem ignora dono formal, respeita tag, agenda e histórico e revalida antes de abrir',async p=>{
  await p.evaluate(()=>{
   window.ajustes={22:{owner_id:24},11:{owner_id:24,tag_ids:[4]},12:{owner_id:24,next_due_at:'2026-01-01'},13:{owner_id:24},14:{owner_id:24},15:{owner_id:24},55:{owner_id:24}};
   const card=k=>document.querySelector('.crm360-card[data-opportunity-id="'+k+'"]');
   card(13).insertAdjacentHTML('beforeend','<span class="crm360-card-tag">Tag</span>');
   card(14).dataset.nextDueAt='2026-12-31';
   card(15).querySelector('.crm360-card-task-signal').remove();
  });
  await analyze(p);
  const ui=panel(p),list=ui.locator('.renewQueue');
  assert.deepEqual(await list.locator('button:first-child').allTextContents(),['Conferir card #22']);
  assert.match(await list.innerText(),/Virgem.*Thiago/);
  await ui.getByText(/Leitura completa às .*7 cards/).waitFor();
  await p.evaluate(()=>window.ajustes[22].tag_ids=[4]);
  await list.getByText('Conferir card #22').click();
  await ui.getByText(/Card #22 mudou/).waitFor();
  await noWrite(p);
 },'2',['22','11','12','13','14','15','55']);
 await test('Renovação lê JSON, bloqueia irmão ativo, preserva encerrado e separa futuros',async p=>{
  await p.evaluate(()=>{
   window.ajustes={11:{client_id:42,owner_id:137},13:{client_id:14,lost_at:'2026-01-01'}};
   window.idades={11:-12,15:-30,16:-31};
   window.extra={11:{tags:[{id:1}]},13:{tags:[{id:2}]},77:{rnv_panel:{card_block:{end_date:new Date().toLocaleDateString('sv-SE')}}}};
   window.counts={12:{activity_overdue:1}};
  });
  await analyze(p);
  const box=panel(p).getByText('Central de atendimento · Renovações').locator('..');
  const ids=()=>box.locator('.renewQueue button:first-child').allTextContents();
  assert.deepEqual(await ids(),['Conferir card #14','Conferir card #77']);
  await box.getByText('A vencer em 1–30 dias (1)').click();
  assert.deepEqual(await ids(),['Conferir card #15']);
  await box.getByText(/Conferência manual/).click();
  await box.getByText(/cliente em atendimento no card #11/).waitFor({timeout:3000});
  await box.getByText('Atender próximo sugerido').click();
  await p.waitForFunction(()=>abertos.includes('15'));
  assert.deepEqual(await ids(),[]);
  assert.deepEqual(await p.evaluate(()=>gravados),[]);
 },'2',['22','11','12','13','14','15','16','77']);
 await test('Renovação distribui 7 recentes, 1 intermediário e 2 antigos sem incluir futuros ou arquivo',async p=>{
  await p.evaluate(()=>window.idades={22:0,11:1,12:2,13:3,14:4,15:5,16:30,17:31,18:59,19:60,20:119,21:120,23:121,24:-1,25:500,55:7});
  await analyze(p);
  const box=panel(p).getByText('Central de atendimento · Renovações').locator('..');
  const ids=async()=>box.locator('.renewQueue button:first-child').evaluateAll(nodes=>nodes.map(n=>n.textContent.split('#')[1]));
  const expected=['22','11','12','21','13','14','17','15','16','20'];
  assert.deepEqual(await ids(),expected);
  await box.getByText('Deixar para depois',{exact:true}).first().click();
  assert.equal((await ids())[0],'11');
  await box.getByText('Para depois · 1').click();
  await box.getByText('Voltar à fila',{exact:true}).click();
  assert.deepEqual(await ids(),expected);
  await box.getByText('Ver mais 10').click();
  assert.deepEqual(await ids(),[...expected,'18','19']);
  await box.getByText('60–120 dias (3)',{exact:true}).click();
  assert.deepEqual(await ids(),['21','20','19']);
  await box.getByText('31–59 dias (2)',{exact:true}).click();
  assert.deepEqual(await ids(),['17','18']);
  await box.getByText('1–30 dias (6)',{exact:true}).click();
  assert.deepEqual(await ids(),['11','12','13','14','15','16']);
  await box.getByText('Hoje (1)',{exact:true}).click();
  assert.deepEqual(await ids(),['22']);
  await box.getByText(/Mais de 120 dias/).click();
  await box.getByText('Conferir card #23',{exact:true}).waitFor();
  await box.getByText('Conferir card #25',{exact:true}).waitFor();
  await box.getByText(/Conferência manual/).click();
  await box.getByText(/interação registrada/).waitFor();
  assert.doesNotMatch(await box.innerText(),/#24\b/);
  await noWrite(p);
 },'2',['22','11','12','13','14','15','16','17','18','19','20','21','23','24','25','55']);
 await test('Renovação prioriza data recente por cliente e redistribui vagas sem recentes',async p=>{
  await p.evaluate(()=>{window.idades={22:0,11:120,12:60,13:90,14:121,15:119};window.ajustes={22:{owner_id:137,tag_ids:[11]},11:{client_id:12}};});
  await analyze(p);
  const box=panel(p).getByText('Central de atendimento · Renovações').locator('..');
  const list=box.locator('.renewQueue button:first-child');
  assert.deepEqual(await list.allTextContents(),['Conferir card #15','Conferir card #13','Conferir card #12']);
  await p.evaluate(()=>window.idades[15]=200);
  await list.first().click();
  await box.getByText(/Card #15 mudou/).waitFor();
  await noWrite(p);
 },'2',['22','11','12','13','14','15']);
 await test('Renovação analisa 458 cards sem assumir e agrupa o mesmo cliente',async p=>{
  await p.evaluate(()=>{
   const src=document.querySelector('.crm360-card[data-opportunity-id="11"]');
   for(let k=1000;k<1455;k++){
    const card=src.cloneNode(true);card.dataset.opportunityId=k;
    card.querySelector('a').dataset.crm360OpenOpportunity=k;
    card.querySelector('.crm360-card-task-signal').dataset.opportunityId=k;
    src.parentElement.append(card);
   }
  });
  await analyze(p);
  const section=panel(p).getByText('Central de atendimento · Renovações').locator('..');
  assert.match(await section.innerText(),/458 cards · 3 sugestões/);
  assert.equal(await p.evaluate(()=>reads.filter(([u])=>u.includes('/load/')).length),458);
  await noWrite(p);
 },'2');
 await test('Renovação fica oculta no Comercial',async p=>{
  await panel(p).getByRole('button',{name:'Meu dia',exact:true}).click();
  assert.equal(await panel(p).getByText('Analisar renovações').isVisible(),false);
 });
 const makeFuture=async p=>{
  await p.evaluate(()=>window.futuro());await p.locator('.sr-wait').waitFor();
 };
 await test('Análise interrompida retoma sem reler os cards já lidos',async p=>{
  await analyze(p,false);
  const ui=panel(p);
  await p.evaluate(()=>{
   const real=fetch;window.calls=[];
   window.fetch=async(url,opts)=>{
    if(url.includes('/load/')){
     calls.push(url);
     if(calls.length===1)await new Promise(r=>window.unblock=r);
    }
    return real(url,opts);
   };
  });
  await ui.getByText('Analisar renovações',{exact:true}).click();
  await p.waitForFunction(()=>window.unblock);
  await ui.getByText('Parar análise',{exact:true}).click();
  await p.evaluate(()=>unblock());
  await ui.getByText(/Leitura interrompida · 1 de 3 cards/).waitFor();
  await ui.getByText('Retomar análise',{exact:true}).click();
  await ui.getByText(/Leitura completa às .*3 cards/).waitFor();
  assert.equal(await p.evaluate(()=>calls.length),3);
  await noWrite(p);
 },'2');
 await test('Análise de 638 cards com aviso, abertura de card, redesenho e falha de rede',async p=>{
  await analyze(p,false);
  const ui=panel(p);
  await p.evaluate(()=>{
   const board=document.querySelector('#crm360-kanban-board');
   for(let i=1000;i<1635;i++){
    const el=document.createElement('div');el.className='crm360-card crm360-kanban-card';
    el.dataset.opportunityId=i;el.textContent='Teste';board.append(el);
   }
   const alert=document.createElement('div');alert.id='crm360-overdue-commitment-dialog';
   alert.textContent='Aviso';document.body.append(alert);
   reads.length=0;
   const real=fetch;window.calls=[];
   window.fetch=async(url,opts)=>{
    if(url.includes('/load/')){
     calls.push(url);
     if(calls.length===15){
      board.querySelector('a').click();
      board.replaceWith(board.cloneNode(true));
     }
     if(calls.length===90)throw Error('Falha de teste');
    }
    return real(url,opts);
   };
  });
  await ui.getByText('Analisar renovações',{exact:true}).click();
  await ui.getByText(/Falha de teste/).waitFor({timeout:45000});
  await ui.getByText(/Leitura interrompida · \d+ de 638 cards/).waitFor();
  await ui.getByText('Retomar análise',{exact:true}).click();
  await ui.getByText(/Leitura completa às .*638 cards/).waitFor({timeout:210000});
  // 639 da leitura. O card aberto no meio dela (#11) é o próximo marcado: desde a 0.9.0.0 o contrato dele já foi lido antes e não é pedido de novo.
  assert.equal(await p.evaluate(()=>calls.length),639);
  assert.deepEqual(await p.evaluate(()=>[abertos.length,gravados.length]),[2,0]);
 },'2');
 await test('Sem sincronização Google: dados antigos apagados e resultado não fica em fila de envio',async p=>{
  const ui=panel(p);await ui.getByRole('button',{name:'Meu dia',exact:true}).click();
  assert.equal(await ui.getByText(/Google Drive/).count(),0);
  await makeFuture(p);await p.click('[data-result=whatsapp]');await p.click('.sr-go');
  await pos(p,2);
  assert.deepEqual(await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('sphubs-drive-v1:'))),['sphubs-drive-v1:pref:2:5']);
 },'1',['22','11'],()=>{for(const [k,v] of [['url','https://script.google.com/macros/s/x/exec'],['ativo','sim'],['event:1','{}'],['pending:1','{}'],['pref:2:5','["2:5","Depois","",1]']])localStorage.setItem('sphubs-drive-v1:'+k,v);});
 await test('Contato preserva atividade futura, data e ID após releitura e avança uma vez',async p=>{
  await makeFuture(p);await p.click('[data-result=whatsapp]');
  assert.match(await p.innerText('.sr-preview'),/Mantém o retorno.*18:00/);
  await p.click('.sr-swap');assert.match(await p.innerText('.sr-preview'),/Substitui o compromisso FUTURO/);
  await p.click('.sr-swap');await p.click('.sr-go');
  await p.locator('.sr-position').filter({hasText:'2 de 2'}).waitFor({timeout:14000});
  assert.deepEqual(await p.evaluate(()=>[abertos,gravados.map(x=>[x.id,x.date,x.time]),localStorage['sphubs-resultados-v070']?.includes('whatsapp')]),[['22','11'],[['22','','']],true]);
 });
 await test('Programação aberta impede registro sem alterar o compromisso',async p=>{
  await makeFuture(p);await p.click('[data-result=sem_resposta]');
  await p.evaluate(()=>document.querySelector('#crm360-occ-schedule-enabled').value='1');
  await p.click('.sr-go');await status(p,/Programação|Pendência/);await noWrite(p);
 });
 await test('Retoma o próximo após fechar o card pelo X',async p=>{
  await p.click('.crm360-occ-close');
  await panel(p).getByText(/Continuar do #11/).click();await pos(p,2);
  assert.deepEqual(await p.evaluate(()=>abertos),['22','11']);
 });
 await test('F5 preserva a ordem e requer continuação explícita',async p=>{
  await p.reload();for(const file of [jquery,fixture,script])await p.addScriptTag({path:file});
  await panel(p).getByText('Abrir',{exact:true}).click();await area(panel(p),'Carteira');
  assert.deepEqual(await p.evaluate(()=>abertos),[]);
  await panel(p).getByText(/Continuar do #11/).click();await pos(p,2);
  assert.deepEqual(await p.evaluate(()=>abertos),['11']);
 });
 await test('Aviso passageiro não perde a posição, modal real bloqueia e permite conferir sem repetir clique',async p=>{
  await p.evaluate(()=>{
   const target=document.querySelector('[data-crm360-open-opportunity="11"]');
   target.addEventListener('click',()=>{
    const m=document.createElement('div');m.className='modal in';m.textContent='Confirmação';m.id='janelaTeste';document.body.append(m);
   });
  });
  await p.click('.sr-next');await p.locator('#janelaTeste').waitFor();
  await p.locator('.sr-retry').waitFor();
  await p.evaluate(()=>document.querySelector('#janelaTeste').remove());await p.click('.sr-retry');await pos(p,2);
  assert.deepEqual(await p.evaluate(()=>abertos),['22','11']);
 });
 const silence=p=>panel(p).getByLabel('Ação do modo silencioso');
 await test('Silêncio rápido atende fila mista sem esperar a varredura periódica',async p=>{
  await setSilence(p,'snooze');
  const events=await p.evaluate(()=>new Promise(resolve=>{
   const events=[];
   function next(){
    const i=events.length,d=document.createElement('div');
    d.dataset.commitmentId=String(i+1);
    d.id='crm360-overdue-commitment-dialog';
    d.style.cssText='position:fixed;left:20px;top:100px;z-index:2147483647;background:white;padding:15px';
    d.innerHTML='<button data-crm360-alert-action="temporary_close">Fechar por enquanto</button>';
    function addHour(){d.insertAdjacentHTML('beforeend','<button data-crm360-alert-action="snooze" data-minutes="60">Adiar 1 hora</button>');}
    if(i===2)setTimeout(addHour,110);else if(i!==1)addHour();
    const start=performance.now();
    d.onclick=e=>{
     events.push([e.target.textContent,Math.round(performance.now()-start)]);
     d.remove();if(events.length===5)resolve(events);else next();
    };
    document.body.append(d);
   }
   next();setTimeout(()=>resolve(events),3500);
  }));
  console.log('Avisos simulados (ms)',events);
  assert.deepEqual(events.map(x=>x[0]),['Adiar 1 hora','Fechar por enquanto','Adiar 1 hora','Adiar 1 hora','Adiar 1 hora']);
  assert.ok(events.slice(1).every(([,ms])=>ms>=330&&ms<1100));await noWrite(p);
 });
 await test('Silêncio aguarda carregamento sem fechar nem clicar duas vezes',async p=>{
  await aviso(p,false,true);
  await p.evaluate(()=>{
   const d=document.querySelector('#crm360-overdue-commitment-dialog');
   d.setAttribute('aria-busy','true');d.querySelector('[data-minutes="60"]').remove();
  });
  await setSilence(p,'snooze');await p.waitForTimeout(500);
  assert.deepEqual(await p.evaluate(()=>acoes),[]);
  await p.evaluate(()=>{
   const d=document.querySelector('#crm360-overdue-commitment-dialog');
   d.removeAttribute('aria-busy');
   d.insertAdjacentHTML('beforeend','<button data-crm360-alert-action="snooze" data-minutes="60">Adiar 1 hora</button>');
  });
  await p.waitForFunction(()=>acoes.length);
  await p.waitForTimeout(750);
  assert.deepEqual(await p.evaluate(()=>acoes),['Adiar 1 hora']);await noWrite(p);
 });
 async function setSilence(p,value){
  await panel(p).getByText('Ajustes',{exact:true}).click();
  await silence(p).selectOption(value);
 };
 async function aviso(p,onNext=false,hold=false){
  await p.evaluate(({onNext,hold})=>{
   window.acoes=[];
   const open=()=>{
    const d=document.createElement('div');d.id='crm360-overdue-commitment-dialog';
    d.style.cssText='position:fixed;left:20px;top:100px;z-index:2147483647;background:white;padding:15px';
    d.innerHTML='<button class="crm360-overdue-commitment-btn crm360-commitment-snooze" data-minutes="15">Adiar 15 min</button>'+
     '<button class="crm360-overdue-commitment-btn crm360-commitment-snooze" data-crm360-alert-action="snooze" data-minutes="60">Adiar 1 hora</button>'+
     '<button class="crm360-overdue-commitment-btn crm360-overdue-commitment-btn-soft" data-crm360-alert-action="temporary_close">Fechar por enquanto</button>';
    d.onclick=e=>{acoes.push(e.target.textContent);if(!hold)d.remove();};document.body.append(d);
   };
   if(onNext)document.querySelector('[data-crm360-open-opportunity="11"]').addEventListener('click',open);else open();
  },{onNext,hold});
 }
 await test('Silêncio ignora reaparecimento breve da mesma janela',async p=>{
  await aviso(p,false,true);
  await p.evaluate(()=>{
   const d=document.querySelector('#crm360-overdue-commitment-dialog');
   d.addEventListener('click',()=>{d.hidden=true;setTimeout(()=>d.hidden=false,145);},{once:true});
  });
  await setSilence(p,'snooze');await p.waitForFunction(()=>acoes.length);
  await p.waitForTimeout(1000);
  assert.deepEqual(await p.evaluate(()=>acoes),['Adiar 1 hora']);await noWrite(p);
 });
 await test('Proteção HTTP impede repetição após recriação do aviso com erro',async p=>{
  await aviso(p,false,true);
  await p.evaluate(()=>{
   const d=document.querySelector('#crm360-overdue-commitment-dialog');
   d.onclick=function(e){
    acoes.push(e.target.textContent);
    if(acoes.length===1){
     const replacement=d.cloneNode(true);
     replacement.insertAdjacentHTML('afterbegin','<p>Erro HTTP</p>');
     replacement.onclick=d.onclick;d.replaceWith(replacement);
    }
   };
  });
  await setSilence(p,'snooze');await p.waitForFunction(()=>acoes.length);
  await p.waitForTimeout(1200);
  assert.deepEqual(await p.evaluate(()=>acoes),['Adiar 1 hora']);
  const diag=await downloadDiag(p);
  assert.equal(diag.traffic.state,'Atenção');
  assert.deepEqual(diag.traffic.holds.map(x=>x.scope),['alerts']);
  await p.evaluate(()=>document.querySelector('#crm360-overdue-commitment-dialog').remove());
  await p.click('[data-result=sem_resposta]');await p.click('.sr-go');
  await pos(p,2);assert.equal(await p.evaluate(()=>gravados.length),1);
 });
 await test('Proteção HTTP evita segundo clique no mesmo compromisso recriado',async p=>{
  await aviso(p,false,true);
  await p.evaluate(()=>{
   const d=document.querySelector('#crm360-overdue-commitment-dialog');
   d.dataset.commitmentId='12';
   d.onclick=function(e){
    acoes.push(e.target.textContent);
    const replacement=d.cloneNode(true);
    replacement.onclick=d.onclick;d.replaceWith(replacement);
   };
  });
  await setSilence(p,'snooze');await p.waitForFunction(()=>acoes.length);
  await p.waitForTimeout(1300);
  assert.deepEqual(await p.evaluate(()=>acoes),['Adiar 1 hora']);
  assert.equal((await downloadDiag(p)).traffic.duplicates,1);
 });
 await test('Proteção HTTP reduz ritmo e pausa com duas falhas nativas',async p=>{
  async function signal(){
   await p.evaluate(()=>{
    const x={status:502};
    jQuery(document).trigger('ajaxSend',[x,{url:'/admin/crm_kanban360/opportunity_center/load/22',type:'GET'}]);
    jQuery(document).trigger('ajaxComplete',[x]);
   });
  }
  await signal();assert.equal((await downloadDiag(p)).traffic.state,'Atenção');
  await signal();assert.deepEqual((await downloadDiag(p)).traffic.holds.map(x=>[x.scope,x.reason]),[['native','HTTP 502']]);
  await noWrite(p);
 });
 await test('Sessão expirada HTTP 419 pede recarga sem contador',async p=>{
  await analyze(p,false);
  await p.evaluate(()=>{
   const x={status:419};
   jQuery(document).trigger('ajaxSend',[x,{url:'/admin/crm_kanban360/opportunity_center/save',type:'POST'}]);
   jQuery(document).trigger('ajaxComplete',[x]);
   window.calls=0;const old=window.fetch;window.fetch=(...a)=>{calls++;return old(...a);};
  });
  const ui=panel(p);
  await ui.getByText('CRM · Sessão expirou (HTTP 419) · Recarregue a página (F5) para continuar').waitFor();
  await ui.getByText('Analisar renovações').click();
  await ui.getByText(/Sessão do CRM expirou \(HTTP 419\)\. Recarregue a página \(F5\)/).first().waitFor();
  assert.equal(await ui.getByText(/Aguarde o contador/).count(),0);
  // Esperar não libera: só recarregar a página.
  await p.evaluate(()=>{const now=Date.now;Date.now=()=>now()+600000;});
  const d=await downloadDiag(p);
  assert.equal(d.traffic.state,'Recarregue a página');
  assert.equal(d.traffic.reload,419);
  assert.equal(d.traffic.holds.length,0);
  assert.equal(await p.evaluate(()=>calls),0);
 },'2');
 await test('Pausa antiga por HTTP 419 é apagada ao iniciar',async p=>{
  const d=await downloadDiag(p);
  assert.equal(d.traffic.holds.length,0);
  assert.equal(d.traffic.state,'Normal');
 },'1',['22','11'],()=>{localStorage.setItem('sphubs-net-cause','419');localStorage.setItem('sphubs-net-until',String(Date.now()+60000));localStorage.setItem('sphubs-net-reload','1');});
 await test('Proteção HTTP 429 mantém progresso e respeita Retry-After',async p=>{
  await analyze(p,false);
  assert.equal(await p.evaluate(()=>reads.length),0);
  await p.evaluate(()=>{
   const old=window.fetch;window.calls=0;
   window.fetch=(...args)=>++calls===4?new Response('',{status:429,headers:{'Retry-After':'120'}}):old(...args);
  });
  const ui=panel(p);
  await ui.getByText('Analisar renovações').click();
  await p.waitForFunction(()=>window.calls===4);
  const d=await downloadDiag(p);
  assert.ok(d.traffic.waitSeconds>100);
  assert.equal(d.traffic.limited,1);
  await ui.getByText(/1 de 3 cards/).waitFor();
  if(await ui.getByText('Retomar análise',{exact:true}).isVisible())await ui.getByText('Retomar análise',{exact:true}).click();
  await p.waitForTimeout(400);
  assert.equal(await p.evaluate(()=>calls),4);
 },'2');
 await test('Proteção HTTP reaproveita histórico recente e invalida versão alterada',async p=>{
  await analyze(p,false);p.on('dialog',d=>d.accept());
  await p.evaluate(()=>{
   const updated_at='2026-12-01 12:00:00';
   window.ajustes={11:{updated_at},22:{updated_at}};
   for(const c of document.querySelectorAll('.crm360-card'))Object.assign(c.dataset,{updatedAt:updated_at,lockVersion:'1'});
  });
  const go=panel(p).getByText('Analisar renovações',{exact:true});
  for(let i=0;i<3;i++){
   if(i===2)await p.evaluate(()=>document.querySelector('.crm360-card[data-opportunity-id="11"]').dataset.lockVersion='2');
   await go.click();await p.waitForFunction(()=>window.reads.length>0);
   await p.waitForFunction(()=>![...document.querySelector('#sphubs-carteira-v02').shadowRoot.querySelectorAll('button')].find(b=>b.textContent==='Analisar renovações').disabled);
   const counts=await p.evaluate(()=>{const a=reads;window.reads=[];return [a.filter(([u])=>u.includes('/load/')).length,a.filter(([u])=>u.includes('/timeline/')).length];});
   assert.deepEqual(counts,[3,[2,0,1][i]]);
  }
  assert.equal((await downloadDiag(p)).traffic.historyHits,3);
 },'2');
 await test('Silêncio padrão adia uma hora durante avanço sem segunda trava',async p=>{
  await p.evaluate(()=>{localStorage.removeItem('sphubs-silent-alerts-v058');window.dispatchEvent(new StorageEvent('storage'));});
  assert.equal(await silence(p).inputValue(),'snooze');
  await aviso(p,true);await p.click('.sr-next');await pos(p,2);
  assert.deepEqual(await p.evaluate(()=>[acoes,abertos,gravados]),[['Adiar 1 hora'],['22','11'],[]]);
 });
 await test('Silêncio fecha temporariamente sem 1h e ignora 15 minutos',async p=>{
  await aviso(p,false,true);
  await p.locator('[data-minutes="60"]').evaluate(b=>b.remove());
  await setSilence(p,'snooze');
  await p.waitForFunction(()=>acoes.length);await p.waitForTimeout(900);
  assert.deepEqual(await p.evaluate(()=>acoes),['Fechar por enquanto']);await noWrite(p);
 });
 await test('Silêncio prefere o botão ao X com o mesmo rótulo',async p=>{
  await aviso(p,false,true);
  await p.locator('[data-minutes="60"]').evaluate(b=>{
   b.remove();
   document.querySelector('#crm360-overdue-commitment-dialog').insertAdjacentHTML('afterbegin','<button class="crm360-commitment-temp-close-x crm360-overdue-commitment-icon-btn" data-crm360-alert-action="temporary_close" aria-label="Fechar por enquanto"></button>');
  });
  await setSilence(p,'snooze');
  await p.waitForFunction(()=>acoes.length,null,{timeout:4000});
  assert.deepEqual(await p.evaluate(()=>acoes),['Fechar por enquanto']);await noWrite(p);
 });
 await test('Silêncio espera a opção de uma hora aparecer no aviso',async p=>{
  await aviso(p);
  await p.locator('[data-minutes="60"]').evaluate(b=>b.hidden=true);
  await setSilence(p,'snooze');
  await p.waitForTimeout(730);
  await p.locator('[data-minutes="60"]').evaluate(b=>b.hidden=false);
  await p.waitForFunction(()=>acoes.length);
  assert.deepEqual(await p.evaluate(()=>acoes),['Adiar 1 hora']);await noWrite(p);
 });
 await test('Silêncio usa X temporário nativo se for a única opção',async p=>{
  await aviso(p);
  await p.locator('#crm360-overdue-commitment-dialog').evaluate(d=>{
   d.innerHTML='<button class="crm360-commitment-temp-close-x crm360-overdue-commitment-icon-btn" data-crm360-alert-action="temporary_close">×</button>';
  });
  await setSilence(p,'snooze');await p.waitForFunction(()=>acoes.length);
  assert.deepEqual(await p.evaluate(()=>acoes),['×']);await noWrite(p);
 });
 await test('Silêncio permite fechar no avanço e restaura a escolha ao religar',async p=>{
  await setSilence(p,'close');
  await panel(p).getByText('Silêncio · Fechar',{exact:true}).click();
  assert.equal(await silence(p).inputValue(),'off');
  await panel(p).getByText('Silêncio OFF',{exact:true}).click();
  assert.equal(await silence(p).inputValue(),'close');
  await aviso(p,true);await p.click('.sr-next');await pos(p,2);
  assert.deepEqual(await p.evaluate(()=>acoes),['Fechar por enquanto']);
 });
 await test('Silêncio desligado respeita avisos e não duplica nem troca o prazo',async p=>{
  assert.equal(await silence(p).inputValue(),'off');
  await aviso(p,false,true);await p.waitForTimeout(900);
  assert.deepEqual(await p.evaluate(()=>acoes),[]);
  await p.locator('[data-minutes="60"]').evaluate(b=>b.disabled=true);
  await setSilence(p,'snooze');await p.waitForTimeout(900);
  assert.deepEqual(await p.evaluate(()=>acoes),[]);
  await p.locator('[data-minutes="60"]').evaluate(b=>b.disabled=false);
  await p.waitForFunction(()=>acoes.length);await p.waitForTimeout(1400);
  assert.deepEqual(await p.evaluate(()=>acoes),['Adiar 1 hora']);await noWrite(p);
 });
 await test('Aviso nativo some sozinho e a rodada continua',async p=>{
  await p.evaluate(()=>{
   document.querySelector('[data-crm360-open-opportunity="11"]').addEventListener('click',()=>{
    const el=document.createElement('div');el.id='crm360-overdue-commitment-dialog';el.textContent='Aviso';document.body.append(el);
    setTimeout(()=>el.remove(),550);
   });
  });
  await p.click('.sr-next');await pos(p,2);
  assert.deepEqual(await p.evaluate(()=>abertos),['22','11']);
 });
 await test('Trava temporária não exige segundo clique',async p=>{
  await p.evaluate(()=>new Promise(resolve=>{
   navigator.locks.request('sphubs-execution-v040',()=>new Promise(done=>{resolve();setTimeout(done,600);}));
  }));
  await p.click('.sr-next');await pos(p,2);
  assert.deepEqual(await p.evaluate(()=>abertos),['22','11']);
 });
 await test('Mensagem editada volta só no card de origem, sem armazenamento persistente',async p=>{
  await abrirMenu(p).then(()=>p.click('.sr-templates'));await p.fill('.sr-message textarea','RASCUNHO PRIVADO');
  await p.click('[data-crm360-open-opportunity="11"]');
  await abrirMenu(p,'[data-sphubs-quick-claim][data-card="11"]').then(()=>p.locator('[data-sphubs-quick-claim][data-card="11"] .sr-templates').click());
  assert.notEqual(await p.inputValue('.sr-message textarea'),'RASCUNHO PRIVADO');
  await p.click('[data-crm360-open-opportunity="22"]');
  await abrirMenu(p,'[data-sphubs-quick-claim][data-card="22"]').then(()=>p.locator('[data-sphubs-quick-claim][data-card="22"] .sr-templates').click());
  assert.equal(await p.inputValue('.sr-message textarea'),'RASCUNHO PRIVADO');
  assert.equal(await p.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('RASCUNHO PRIVADO')),false);
 });
 await test('Área de transferência sem resposta libera o controle e mantém cópia manual',async p=>{
  await p.evaluate(()=>{navigator.clipboard.writeText=()=>new Promise(()=>{});document.execCommand=()=>false;});
  await abrirMenu(p).then(()=>p.click('.sr-templates'));await p.click('.sr-copy');
  await p.locator('.sr-copy-info').filter({hasText:'Ctrl+C'}).waitFor();
  assert.ok(await p.isEnabled('.sr-copy'));await noWrite(p);
 });
 await test('Atalhos respeitam campos, abrem prévia e permitem cancelar sem gravar',async p=>{
  await p.focus('#crm360-occ-body');await p.keyboard.press('2');assert.equal(await p.isVisible('.sr-confirm'),false);
  await p.fill('#crm360-occ-body','');await abrirMenu(p).then(()=>p.focus('.sr-templates'));
  await p.keyboard.press('3');assert.match(await p.innerText('.sr-preview'),/Proposta/);
  await p.keyboard.press('Escape');assert.equal(await p.isVisible('.sr-confirm'),false);
  await noWrite(p);
 });
 await test('Atalho P abre o próximo marcado e F só age com cadência na tela',async p=>{
  await p.locator('.sr-next').waitFor();
  await p.keyboard.press('f');assert.equal(await p.isVisible('.sr-confirm'),false);
  await p.keyboard.press('p');
  await p.locator('.sr-position').filter({hasText:'2 de 2'}).waitFor();
  assert.deepEqual(await p.evaluate(()=>[abertos,gravados]),[['22','11'],[]]);
 });
 await test('Retornos relativos pulam fins de semana e o horário ocupado',async p=>{
  const [day,next]=await p.evaluate(()=>{
   const target=days=>{
    const d=new Date();d.setDate(d.getDate()+days);
    while([6,0].includes(d.getDay())||['01-01','04-21','05-01','09-07','10-12','11-02','11-15','11-20','12-25'].includes(d.toLocaleDateString('sv-SE').slice(5)))d.setDate(d.getDate()+1);
    return d.toLocaleDateString('sv-SE');
   };
   document.querySelector('.crm360-card[data-opportunity-id="11"]').dataset.nextDueAt=target(1)+' 09:00:00';
   return [target(1).split('-').reverse().slice(0,2).join('/'),target(7)];
  });
  await p.click('[data-result=sem_resposta]');
  assert.ok((await p.innerText('.sr-preview')).includes(day+' às 09:15'));
  await p.click('.sr-cancel');await p.click('.sr-resume');await p.click('.sr-preset[data-days="7"]');
  assert.equal(await p.inputValue('.sr-presets input'),next);await noWrite(p);
 });
 await test('Ganho e Pagamentos mostram a divergência, prévia usa cache, confirmação relê',async p=>{
  await p.evaluate(()=>{
   const $=window.jQuery;
   const col=$('<div class="crm360-kanban-column"><div class="crm360-kanban-column-header">Ag. Ass./PAG</div></div>').appendTo('#crm360-kanban-board');
   $('.crm360-card[data-opportunity-id="22"]').attr({'data-amount':'80','data-status':'open','data-id':'22','data-updated-at':'agora'}).appendTo(col);
   window.crm360CenterState.bootstrap.opportunity.client_id=42;
   $('.crm360-stage-node').attr('data-stage-name','Ag. Ass./PAG');
   window.csrfData={token_name:'teste',hash:'teste'};
   const today=new Date().toLocaleDateString('sv-SE'),br=today.split('-').reverse().join('/');
   window.financeiro=[];
   const client='<a href="/clients/client/42">Exemplo</a>';
   window.fetch=async url=>{
    financeiro.push(url);
    const cliente=url.endsWith('/42');
    const inv=['INV-5',client,'R$ 50,00',br,'','','','','','','Pago'];
    const contract=['59',client,cliente?'R$ 130,00':'R$ 120,00',br,'Assinado','','','',''];
    const payload=url.includes('opportunity_center')?{data:{bootstrap:{opportunity:{client_id:42,id:22,created_at:today,renewal_contract_id:59},rnv_panel:{contract_id:59,new_contract_id:0}}}}:
     url.includes('clients/table')?{recordsFiltered:0,data:[]}:{recordsFiltered:1,data:[url.includes('contracts/table')?contract:inv]};
    return new Response(JSON.stringify(payload));
   };
  });
  await panel(p).getByRole('button',{name:'Meu dia',exact:true}).click();
  await panel(p).getByText('Atualizar pagamentos',{exact:true}).click();
  const note='valor do card diferente do contrato';
  await panel(p).getByText(new RegExp(note)).waitFor();
  await abrirMenu(p).then(()=>p.click('.sr-templates'));assert.equal(await p.inputValue('.sr-message select'),'pagamento');
  await abrirMenu(p).then(()=>p.click('.sr-templates'));await p.click('[data-sphubs-head] .sr-won');
  await p.locator('.sr-preview').filter({hasText:note}).waitFor();
  assert.match(await p.innerText('.sr-preview'),/leitura de 0 min/);
  assert.equal(await p.evaluate(()=>financeiro.filter(x=>x.includes('invoices/table')).length),1);
  await p.click('.sr-ok');await status(p,'dados da venda mudaram');
  assert.equal(await p.evaluate(()=>financeiro.filter(x=>x.includes('invoices/table')).length),2);
  await noWrite(p);
 });
 await test('Seleção modificada invalida rodada antiga e permite começar outra',async p=>{
  await p.click('.crm360-occ-close');
  await p.getByLabel('Marcar oportunidade 33 no SPHubs').check();
  assert.equal(await panel(p).getByText(/Continuar do #/).isVisible(),false);
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('sphubs-marcados-v077-1')),null);
  await noWrite(p);
 });
 await test('Rodada expira depois de 12 horas mesmo com as mesmas marcas',async p=>{
  await p.click('.crm360-occ-close');
  await p.evaluate(()=>{const key='sphubs-marcados-v077-1',q=JSON.parse(sessionStorage[key]);q.startedAt-=13*3600000;sessionStorage[key]=JSON.stringify(q);});
  await p.reload();for(const file of [jquery,fixture,script])await p.addScriptTag({path:file});
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('sphubs-marcados-v077-1')),null);
  assert.deepEqual(await p.evaluate(()=>abertos),[]);
 });
 await test('Mudança no compromisso futuro entre prévia e clique impede o registro',async p=>{
  await makeFuture(p);await p.click('[data-result=whatsapp]');
  await p.evaluate(()=>{document.querySelector('ol .note').innerText='Outro compromisso';});
  await p.click('.sr-go');await status(p,/mudou/);await noWrite(p);
 });
 // 0.10.12.0: a resposta do CRM libera o card. Cada falha é simulada em tests/central.js (window.respostaCrm).
 const trocar=async(p,cfg)=>{
  await p.evaluate(c=>{window.respostaCrm=c;},cfg);await makeFuture(p);
  await p.click('[data-result=whatsapp]');await p.click('.sr-swap');
  const t=Date.now();await p.click('.sr-go');return ()=>Date.now()-t;
 };
 const pedidos=(p,extra='null')=>p.evaluate('[gravados.length,pedidosCrm.join(),'+extra+']');
 const provas=async p=>{const d=await downloadDiag(p),i=d.operations.flatMap(o=>o.items).find(i=>i.saveReply);return [i.saveReply,i.completionReply||null,i.newProofMode||null,i.status];};
 await test('Resposta do CRM libera o card sem esperar o histórico',async p=>{
  const passou=await trocar(p,{historico:300});await pos(p,2);console.log('  troca pela resposta: '+passou()+' ms');
  assert.deepEqual(await pedidos(p),[1,'save_interaction,complete_activity',null]);
  assert.deepEqual(await provas(p),['confirmed','confirmed','server_reply','done']);
 });
 await test('Resposta do CRM basta mesmo com o histórico parado',async p=>{
  const passou=await trocar(p,{historico:60000});await pos(p,2);console.log('  histórico parado: '+passou()+' ms');
  assert.deepEqual(await pedidos(p),[1,'save_interaction,complete_activity',null]);
 });
 await test('Sem compromisso anterior, a resposta do CRM também libera',async p=>{
  await p.evaluate(()=>{window.respostaCrm={historico:300};});await p.click('[data-result=whatsapp]');await p.click('.sr-go');await pos(p,2);
  assert.deepEqual(await pedidos(p),[1,'save_interaction',null]);
  assert.deepEqual(await provas(p),['confirmed',null,'server_reply','done']);
 });
 await test('Recusa do CRM ao registrar para na hora, sem repetir e sem pendência',async p=>{
  const passou=await trocar(p,{save:'recusa'});await status(p,/recusou e nada foi gravado/);assert.ok(passou()<6000);
  assert.deepEqual(await pedidos(p,'abertos.length'),[1,'save_interaction',1]);
  assert.notEqual(await p.inputValue('#crm360-occ-body'),'');
  const d=await downloadDiag(p);assert.equal((d.pending||[]).length,0);
 });
 await test('Recusa ao concluir o anterior vira pendência, com o novo gravado uma vez',async p=>{
  await trocar(p,{complete:'recusa'});await status(p,/Pendência deste card/i,20000);
  assert.deepEqual(await pedidos(p,'abertos.length'),[1,'save_interaction,complete_activity',1]);
 });
 for(const [modo,motivo] of [['semId','no_activity_id'],['outraData','other_date'],['outroCard','other_card'],['queda','connection_lost']])for(const fase of ['save','complete']){
  if(modo==='queda'&&fase==='save')continue;// o CRM mantém o texto no formulário: ver o teste seguinte
  await test('Resposta duvidosa ('+modo+' em '+fase+') volta à conferência pelo histórico, sem repetir',async p=>{
   await trocar(p,{[fase]:modo});await p.locator('.sr-position').filter({hasText:'2 de 2'}).waitFor({timeout:30000});
   assert.deepEqual(await pedidos(p),[1,'save_interaction,complete_activity',null]);
   const v=await provas(p);assert.deepEqual([v[fase==='save'?0:1],v[fase==='save'?1:0],v[3]],[motivo,'confirmed','done']);
  });
 }
 await test('Queda da internet depois de gravar trava o card para conferir e não grava de novo',async p=>{
  await trocar(p,{save:'queda'});await status(p,/Pendência deste card/i,75000);
  assert.deepEqual(await pedidos(p,'abertos.length'),[1,'save_interaction',1]);
 });
 await test('Queda da internet sem gravação trava o card e não repete',async p=>{
  await trocar(p,{save:'quedaSemGravar'});await status(p,/Pendência deste card/i,75000);
  assert.deepEqual(await pedidos(p,'abertos.length'),[1,'save_interaction',1]);
 });
 await test('Releitura depois de liberar avisa quando o CRM mostra outro compromisso',async p=>{
  await p.evaluate(()=>{window.releituraDiverge=true;});await trocar(p,{historico:300});await pos(p,2);
  await p.waitForFunction(()=>window.releituras>0,null,{timeout:9000});
  await p.waitForFunction(()=>/ao reler, o CRM mostrou/.test(document.querySelector('#sphubs-carteira-v02').shadowRoot.textContent));
  assert.deepEqual(await pedidos(p),[1,'save_interaction,complete_activity',null]);
 });
 await test('Depois de um contato, próximo card evita o horário já confirmado',async p=>{
  await p.click('[data-result=whatsapp]');await p.click('.sr-go');
  await p.locator('.sr-position').filter({hasText:'2 de 2'}).waitFor({timeout:18000});
  await p.click('[data-result=whatsapp]');
  assert.match(await p.innerText('.sr-preview'),/09:15/);
  assert.deepEqual(await p.evaluate(()=>gravados.map(x=>x.time)),['09:00']);
 });
 await test('Mensagem personalizada usa só os campos escolhidos e fica fora do armazenamento',async p=>{
  await p.evaluate(()=>document.querySelector('.crm360-stage-node').dataset.stageName='Ag. Ass./PAG');
  await abrirMenu(p).then(()=>p.click('.sr-templates'));assert.equal(await p.inputValue('.sr-message select'),'assinatura');
  await p.click('.sr-personalize');await p.getByLabel('Nome do contato').fill('Fictício');
  await p.getByLabel('Serviço',{exact:true}).fill('PCMSO');await p.click('.sr-apply');await p.click('.sr-copy');
  assert.match(await p.evaluate(()=>copias.at(-1)),/Fictício.*\nPCMSO/);
  assert.ok(await p.evaluate(()=>!JSON.stringify([localStorage,sessionStorage]).includes('Fictício')));
  await noWrite(p);
 });
 const muitos=Array.from({length:31},(_,i)=>String(180-i));
 for(const fechar of [false,true])await test('Trinta passagens com painel '+(fechar?'recolhido':'aberto'),async p=>{
  if(fechar)await panel(p).getByText('Recolher',{exact:true}).click();
  const times=[];
  for(let i=1;i<muitos.length;i++){
   const start=Date.now();
   await p.click('.sr-next');
   await p.locator('.sr-position').filter({hasText:new RegExp('^'+(i+1)+' de 31 ')}).waitFor();
   times.push(Date.now()-start);
   assert.ok(await panel(p).getByText(fechar?'Abrir':'Recolher',{exact:true}).isVisible());
  }
  assert.deepEqual(await p.evaluate(()=>[abertos,gravados]),[muitos,[]]);
  assert.equal(await p.isVisible('.sr-next'),false);
  console.log('p95 simulado (ms)',times.sort((a,b)=>a-b)[28]);
 },'1',muitos);
 await test('Pular só o destino com erro mantém a ordem',async p=>{
  await p.evaluate(()=>{document.querySelector('.crm360-card[data-opportunity-id="11"]').remove();});
  await p.click('.sr-next');await p.locator('.sr-skip').waitFor();await p.click('.sr-skip');
  await p.locator('.sr-position').filter({hasText:'3 de 3'}).waitFor();
  assert.deepEqual(await p.evaluate(()=>[abertos,gravados]),[['22','33'],[]]);
 },'1',['22','11','33']);
 await test('Seis prévias sem gravação, prazo editável e cancelamento',async p=>{
  for(const [key,channel] of Object.entries({sem_resposta:'Ligação',whatsapp:'WhatsApp',proposta:'Proposta',negociacao:'WhatsApp',assinatura:'WhatsApp',pagamento:'WhatsApp'})){
   if(['sem_resposta','whatsapp'].includes(key))await p.locator('.sr-fast[data-result='+key+']').click();
   else await p.selectOption('.sr-outcome',key);
   const first=await p.innerText('.sr-preview');assert.ok(first.includes('#22 · '+channel),first);
   await p.selectOption('.sr-delay','15');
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
  await abrirMenu(p).then(()=>p.click('.sr-templates'));assert.equal(await p.locator('.sr-message option').count(),6);
  await p.fill('.sr-message textarea','TEXTO FICTÍCIO');
  await p.click('.sr-next');await status(p,'Copie a mensagem');
  await p.click('.sr-copy');await noWrite(p);
  assert.deepEqual(await p.evaluate(()=>copias),['TEXTO FICTÍCIO']);
  assert.equal(await p.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('TEXTO FICTÍCIO')),false);
  await p.click('.sr-next');await p.locator('.sr-position').filter({hasText:'2 de 2'}).waitFor();
  await abrirMenu(p).then(()=>p.click('.sr-templates'));assert.notEqual(await p.inputValue('.sr-message textarea'),'TEXTO FICTÍCIO');
 });
 await test('Funil de renovações sugere o modelo correspondente',async p=>{
  await abrirMenu(p).then(()=>p.click('.sr-templates'));assert.equal(await p.inputValue('.sr-message select'),'renovacao');await noWrite(p);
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
 await test('Cadência inclui sem gravar, registra a tentativa e agenda a próxima',async p=>{
  await p.click('.sr-cad-toggle');
  await p.selectOption('.sr-cad select[aria-label="Cadência"]','novo');
  await p.selectOption('.sr-cad select[aria-label="Última tentativa feita"]','1');
  await p.fill('.sr-cad input[aria-label="Data da última tentativa"]',await p.evaluate(()=>{const d=new Date();d.setDate(d.getDate()-7);return d.toLocaleDateString('sv-SE');}));
  assert.match(await p.innerText('.sr-cad'),/Próxima fase: tentativa 2 · Ligar no período oposto[\s\S]*atrasada desde/);
  await p.click('.sr-cad .sr-cad-local');
  await status(p,'Incluído na cadência');await noWrite(p);
  assert.match(await p.innerText('.sr-cad'),/ 2\/6/);
  // 0.9.6.0: a próxima etapa já aparece com data e hora; "Sem retorno · Próximo passo" grava em um clique e só confirma depois de conferir.
  assert.match(await p.innerText('.sr-cad .sr-cad-nextinfo'),/Próxima etapa[\s\S]*Obrigação legal · \d{2}\/\d{2} às \d{2}:\d{2}/);
  await p.click('.sr-cad .sr-cad-date');
  const next=await p.inputValue('.sr-cad input[aria-label="Data da próxima tentativa"]');
  await noWrite(p);
  await p.locator('.sr-cad .sr-cad-go').dblclick();await status(p,'Próximo contato agendado para',25000);
  const [n,channel,note,date,cad]=await p.evaluate(()=>[gravados.length,gravados[0].channel,gravados[0].note,gravados[0].date,JSON.parse(localStorage['sphubs-cadencia-v085'])['1']['22']]);
  assert.equal(n,1);assert.equal(channel,'Ligação');assert.match(note,/^Retomada 2\/6 · Primeiro contato sem resposta · Ligar no período oposto/);
  // 0.8.11.0: a nota leva a etapa seguinte, que aparece no compromisso agendado.
  assert.match(note,/Próxima: tentativa 3\/6 · WhatsApp · Obrigação legal\.$/);
  assert.equal(date,next);assert.equal(cad.n,2);assert.equal(cad.next,date);assert.equal(cad.st,'ativa');
  await p.locator('.sr-cad').filter({hasText:' 3/6'}).waitFor();
  assert.match(await p.innerText('.sr-cad'),/etapa 3 de 6[\s\S]*Sem retorno desde o primeiro contato[\s\S]*Obrigação legal/i);
  assert.equal(await p.locator('.sr-cad .sr-cad-toggle').count(),0);
  assert.match(await p.innerText('.sr-cad .sr-cad-go'),/Sem retorno · Próximo passo/);
  // Consultar outra etapa não muda a cadência.
  await p.locator('.sr-cad .sr-cad-node').nth(4).click();
  assert.match(await p.innerText('.sr-cad .sr-cad-main'),/Consulta · etapa 5 de 6[\s\S]*Prevista para/i);
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage['sphubs-cadencia-v085'])['1']['22'].n),2);
  await p.click('.sr-cad .sr-cad-back');assert.match(await p.innerText('.sr-cad .sr-cad-main'),/etapa 3 de 6/i);
  // 0.9.3.0: início da cadência (informado) e a tentativa 2 (confirmada pelo CRM) no histórico comercial, sem tentativa avulsa repetida.
  const ev=await esperaEventos(p,3);
  const ini=ev.find(e=>e.eventType==='cadencia_iniciada'),tent=ev.filter(e=>e.eventType==='tentativa_realizada');
  assert.deepEqual([ini.cadenceType,ini.attemptNumber,ini.confirmationStatus],['novo',1,'informado_usuario']);
  assert.equal(tent.length,1);assert.deepEqual([tent[0].attemptNumber,tent[0].confirmationStatus,tent[0].cadenceType],[2,'confirmado_crm','novo']);
  assert.ok(ev.some(e=>e.eventType==='compromisso_programado'));
 });
 // 0.9.5.2: data de hoje na próxima tentativa explica o motivo; a data escolhida não volta para a sugerida quando a faixa se redesenha.
 // 0.9.5.2/0.9.6.0: "Alterar data" explica data antes de amanhã; a data escolhida vale para a próxima etapa e não volta para a sugerida.
 await test('Cadência explica data antes de amanhã e mantém a data escolhida',async p=>{
  await p.evaluate(()=>window.futuro(1));
  await p.locator('.sr-wait').waitFor();
  await p.click('.sr-cad-toggle');
  await p.selectOption('.sr-cad select[aria-label="Última tentativa feita"]','1');
  await p.click('.sr-cad .sr-cad-local');await status(p,'Incluído na cadência');
  const [hoje,longe,longeDm]=await p.evaluate(()=>{const d=new Date();d.setDate(d.getDate()+8);while([0,6].includes(d.getDay())||['01-01','04-21','05-01','09-07','10-12','11-02','11-15','11-20','12-25'].includes(d.toLocaleDateString('sv-SE').slice(5)))d.setDate(d.getDate()+1);const l=d.toLocaleDateString('sv-SE');return [new Date().toLocaleDateString('sv-SE'),l,l.slice(8,10)+'/'+l.slice(5,7)];});
  const dt='.sr-cad input[aria-label="Data da próxima tentativa"]';
  await p.click('.sr-cad .sr-cad-date');
  await p.fill(dt,hoje);await p.locator(dt).dispatchEvent('change');
  await status(p,'A data precisa ser a partir de amanhã');
  await p.fill(dt,longe);await p.locator(dt).dispatchEvent('change');
  await p.locator('.sr-cad .sr-cad-nextinfo').filter({hasText:longeDm+' às'}).waitFor();
  await p.click('.sr-cad .sr-cad-date');await p.click('.sr-cad .sr-cad-date');assert.equal(await p.inputValue(dt),longe);
  await noWrite(p);
 },'2');
 // 0.9.6.0: Respondeu para a cadência na hora, mostra as opções no painel e Desfazer volta como estava.
 await test('Respondeu para a cadência, mostra as opções e desfaz',async p=>{
  await p.click('.sr-cad-toggle');
  await p.selectOption('.sr-cad select[aria-label="Última tentativa feita"]','2');
  await p.click('.sr-cad .sr-cad-local');await status(p,'Incluído na cadência');
  const antes=await p.evaluate(()=>localStorage['sphubs-cadencia-v085']);
  await p.click('.sr-cad .sr-cad-ans');
  await status(p,'Cadência parada');
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage['sphubs-cadencia-v085'])['2']['22'].st),'respondeu');
  for(const t of ['Em negociação','Pediu retorno','Fechou negócio','Sem interesse','Já renovou','Outro motivo'])assert.equal(await p.locator('.sr-cad .sr-cad-opt',{hasText:t}).count(),1);
  await p.click('.sr-cad .sr-cad-r-ret');assert.equal(await p.isVisible('.sr-presets'),true);
  await p.click('.sr-cad .sr-cad-undo');await status(p,'Desfeito');
  const depois=JSON.parse(await p.evaluate(()=>localStorage['sphubs-cadencia-v085']))['2']['22'],orig=JSON.parse(antes)['2']['22'];
  assert.deepEqual([depois.st,depois.n,depois.next,depois.start],[orig.st,orig.n,orig.next,orig.start]);
  assert.equal(await p.evaluate(()=>Object.keys(JSON.parse(localStorage['sphubs-cadencia-resultados-v087']||'{}')).length),0);
  await noWrite(p);
 },'2');
 // 0.9.6.0: agenda cheia no dia previsto: a próxima etapa já mostra a primeira vaga livre e o clique agenda nela.
 await test('Cadência com dia lotado mostra e usa a primeira vaga livre',async p=>{
  const alvo=await p.evaluate(()=>{const d=new Date();d.setDate(d.getDate()+3);while([0,6].includes(d.getDay())||['01-01','04-21','05-01','09-07','10-12','11-02','11-15','11-20','12-25'].includes(d.toLocaleDateString('sv-SE').slice(5)))d.setDate(d.getDate()+1);return d.toLocaleDateString('sv-SE');});
  // Desde a 0.10.7.0 não há limite por dia: o dia só lota quando os 36 horários (9h às 17h45) estão ocupados.
  await p.evaluate(a=>{const hoje=new Date().toLocaleDateString('sv-SE'),m={};
   for(let n=0;n<36;n++){const t=540+n*15;m[900+n]={day:hoje,slot:a+' '+String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0'),misses:0,result:'aguardando'};}
   localStorage['sphubs-resultados-v070']=JSON.stringify({'1':m});},alvo);
  await p.click('.sr-cad-toggle');
  await p.selectOption('.sr-cad select[aria-label="Cadência"]','novo');
  await p.selectOption('.sr-cad select[aria-label="Última tentativa feita"]','1');
  await p.click('.sr-cad .sr-cad-local');await status(p,'Incluído na cadência');
  await p.click('.sr-cad .sr-cad-date');
  const dt='.sr-cad input[aria-label="Data da próxima tentativa"]';
  await p.fill(dt,alvo);await p.locator(dt).dispatchEvent('change');
  const info=await p.locator('.sr-cad .sr-cad-nextinfo').filter({hasText:'primeira vaga livre'}).innerText();
  assert.match(info,new RegExp('Sem vaga em '+alvo.slice(8,10)+'/'+alvo.slice(5,7)));
  await noWrite(p);
  await p.click('.sr-cad .sr-cad-go');await status(p,'Próximo contato agendado para',25000);
  const g=await p.evaluate(()=>gravados[0].date);assert.ok(g>alvo,g+' depois de '+alvo);
 });
 await test('Incluir na cadência usa a data do último compromisso e só move o prazo após a prévia',async p=>{
  const [ontem,hoje]=await p.evaluate(()=>{const k=n=>{const d=new Date();d.setDate(d.getDate()-n);return d.toLocaleDateString('sv-SE');};
   window.futuro(5);window.crm360CenterState.bootstrap.next_activity={id:'122',created_at:k(1)+' 10:00:00'};return [k(1),k(0)];});
  await p.locator('.sr-wait').waitFor();
  await p.click('.sr-cad-toggle');
  await p.selectOption('.sr-cad select[aria-label="Cadência"]','novo');
  await p.selectOption('.sr-cad select[aria-label="Última tentativa feita"]','1');
  assert.equal(await p.inputValue('.sr-cad input[aria-label="Data da última tentativa"]'),ontem);
  assert.match(await p.innerText('.sr-cad'),/tirada do registro do compromisso pendente/);
  await p.fill('.sr-cad input[aria-label="Data da última tentativa"]',hoje);
  const fix=p.locator('.sr-cad .sr-cad-go');assert.match(await fix.innerText(),/Incluir e agendar para/);
  await fix.click();
  // 0.8.11.2: com um compromisso, incluir conclui o atual e registra o novo com a nota da cadência.
  const pv=await p.innerText('.sr-preview');
  assert.match(pv,/Nota · “Retomada 1\/6 · Primeiro contato sem resposta · incluído na cadência[\s\S]*Próxima: tentativa 2\/6 · Ligação · Ligar no período oposto\.” Novo compromisso da tentativa 2 em [\s\S]*Substitui o compromisso FUTURO de/);
  await p.click('.sr-cancel');
  assert.deepEqual(await p.evaluate(()=>[gravados,localStorage['sphubs-cadencia-v085']||null]),[[],null]);
  await p.click('.sr-cad .sr-cad-local');await status(p,'Incluído na cadência');
  assert.match(await p.innerText('.sr-cad'),/Etapa 2 de 6[\s\S]*o compromisso no CRM está em/i);
  await p.click('.sr-cad-move');assert.match(await p.innerText('.sr-preview'),/Muda o compromisso pendente de [\s\S]*A tentativa da cadência passa para essa data/);
  await p.click('.sr-cancel');await noWrite(p);
 });
 // 0.8.11.2: a Central simulada não grava substituição de compromisso; o teste confere a prévia e que nada é gravado antes dela.
 await test('Incluir na cadência com compromisso conclui o atual e registra o novo',async p=>{
  await p.evaluate(()=>window.futuro(5));
  await p.locator('.sr-wait').waitFor();
  await p.click('.sr-cad-toggle');
  await p.selectOption('.sr-cad select[aria-label="Cadência"]','novo');
  await p.selectOption('.sr-cad select[aria-label="Última tentativa feita"]','1');
  await p.click('.sr-cad .sr-cad-go');
  const pv=await p.innerText('.sr-preview');
  assert.match(pv,/Nota · “Retomada 1\/6 · [\s\S]*Novo compromisso da tentativa 2 em [\s\S]*Substitui o compromisso FUTURO de/);
  assert.doesNotMatch(pv,/Muda o compromisso pendente/);
  await p.click('.sr-cancel');await noWrite(p);
 });
 // 0.8.11.0: sem data no histórico, a última tentativa vem com hoje. Card sem compromisso: o mesmo botão cria o compromisso.
 await test('Incluir na cadência começa com hoje e cria o compromisso quando o card está sem',async p=>{
  const hoje=await p.evaluate(()=>new Date().toLocaleDateString('sv-SE'));
  await p.click('.sr-cad-toggle');
  await p.selectOption('.sr-cad select[aria-label="Cadência"]','novo');
  await p.selectOption('.sr-cad select[aria-label="Última tentativa feita"]','1');
  assert.equal(await p.inputValue('.sr-cad input[aria-label="Data da última tentativa"]'),hoje);
  assert.match(await p.innerText('.sr-cad'),/usei hoje/);
  assert.equal(await p.locator('.sr-cad .sr-cad-local').isDisabled(),false);
  const fix=p.locator('.sr-cad .sr-cad-go');assert.match(await fix.innerText(),/Incluir e agendar para/);
  await fix.click();
  const pv=await p.innerText('.sr-preview');
  assert.match(pv,/Card sem compromisso: cria o compromisso da tentativa 2 em/);
  assert.match(pv,/Retomada 1\/6 · Primeiro contato sem resposta · incluído na cadência[\s\S]*Próxima: tentativa 2\/6 · Ligação · Ligar no período oposto\./);
  assert.doesNotMatch(pv,/única atividade pendente/);
  await noWrite(p);
  await p.click('.sr-ok');await status(p,'Incluído na cadência. Compromisso criado para',25000);
  const [n,channel,note,cad]=await p.evaluate(()=>[gravados.length,gravados[0].channel,gravados[0].note,JSON.parse(localStorage['sphubs-cadencia-v085'])['1']['22']]);
  assert.equal(n,1);assert.equal(channel,'Nota');assert.match(note,/^Retomada 1\/6 · /);
  assert.equal(cad.n,1);assert.equal(cad.st,'ativa');assert.deepEqual(cad.hist,[hoje]);
  await p.locator('.sr-cad').filter({hasText:' 2/6'}).waitFor();
 });
 await test('Cadência lista atrasadas e perdido a confirmar e sai ao responder sem gravar',async p=>{
  const panel=p.locator('#sphubs-carteira-v02');
  await panel.getByRole('button',{name:'Meu dia',exact:true}).click();
  const box=panel.locator('.section').filter({hasText:'Cadência · retomadas'});
  await box.filter({hasText:'Perdido a confirmar · 1'}).waitFor();
  assert.match(await box.innerText(),/Atrasadas · 1[\s\S]*PROP 2\/5/);
  await p.locator('.sr-cad').filter({hasText:'tentativas concluídas'}).waitFor();
  assert.match(await p.innerText('.sr-cad'),/Perdido a confirmar desde/);
  await p.click('.sr-cad-ans');await status(p,'Fora da cadência');
  const cad=await p.evaluate(()=>JSON.parse(localStorage['sphubs-cadencia-v085'])['1']['22']);
  assert.equal(cad.st,'respondeu');assert.equal(cad.resp,6);await noWrite(p);
  await area(panel,'Cadência');
  const log=await p.evaluate(()=>Object.values(JSON.parse(localStorage['sphubs-cadencia-resultados-v087'])));
  assert.equal(log.length,1);assert.equal(log[0].st,'respondeu');assert.equal(log[0].resp,6);assert.equal(log[0].total,6);
  const res=await panel.locator('.cadStat').filter({hasText:'Novo Lead'}).innerText();
  assert.match(res,/1 encerradas · 1 responderam \(100%\) · 0 perdidos/);
  assert.match(res,/^6\s+14\s+WhatsApp\s+1\s+1\s+100%$/m);
  assert.match(res,/Poucos dados ainda/);
  // 0.9.3.0: "Respondeu" marcado pelo usuário encerra a cadência e confirma a resposta.
  const ev=await esperaEventos(p,2);
  assert.deepEqual(ev.map(e=>e.eventType+':'+e.confirmationStatus).sort(),['cadencia_encerrada:informado_usuario','resposta_confirmada:informado_usuario']);
  assert.equal(ev.find(e=>e.eventType==='cadencia_encerrada').result,'respondeu');
 },'1',['22','11'],()=>{
  const k=n=>{const d=new Date();d.setDate(d.getDate()-n);return d.toLocaleDateString('sv-SE');};
  localStorage['sphubs-cadencia-v085']=JSON.stringify({'1':{'11':{c:'proposta',n:1,start:k(5),next:k(2),st:'ativa',hist:[]},'22':{c:'novo',n:6,start:k(20),next:k(3),st:'ativa',hist:[]}}});
 });
 await test('Proposta registrada em card na cadência encerra como respondeu',async p=>{
  await p.locator('.sr-cad').filter({hasText:' 3/5'}).waitFor();
  await p.selectOption('.sr-outcome','proposta');await p.click('.sr-ok');
  await status(p,'Cadência encerrada: respondeu depois da tentativa 2',25000);
  const [cad,log]=await p.evaluate(()=>[JSON.parse(localStorage['sphubs-cadencia-v085'])['1']['22'],Object.values(JSON.parse(localStorage['sphubs-cadencia-resultados-v087']))]);
  assert.equal(cad.st,'respondeu');assert.equal(cad.resp,2);
  assert.equal(log.length,1);assert.equal(log[0].auto,true);assert.equal(log[0].c,'proposta');
  // 0.9.3.0: proposta enviada não é prova de resposta: encerramento inferido e nenhuma resposta_confirmada.
  const ev=await esperaEventos(p,2),tipos=ev.map(e=>e.eventType);
  assert.ok(tipos.includes('proposta_enviada'));assert.ok(!tipos.includes('resposta_confirmada'));
  assert.equal(ev.find(e=>e.eventType==='cadencia_encerrada').confirmationStatus,'inferido_local');
 },'1',['22','11'],()=>{
  const k=n=>{const d=new Date();d.setDate(d.getDate()-n);return d.toLocaleDateString('sv-SE');};
  localStorage['sphubs-cadencia-v085']=JSON.stringify({'1':{'22':{c:'proposta',n:2,start:k(4),next:k(0),st:'ativa',hist:[]}}});
 });
 // 0.8.12.0: card que já estava em cadência (nota "Retomada N/M" no histórico do CRM) volta na tentativa certa, sem gravar no CRM.
 const notaRetomada=async(p,n,dias,cad='Primeiro contato sem resposta')=>p.evaluate(([n,dias,cad])=>{
  const d=new Date();d.setDate(d.getDate()-dias);const br=d.toLocaleDateString('pt-BR');
  const li=document.createElement('li');li.className='crm360-occ-timeline-item crm360-history-card';li.dataset.kind='interaction';
  li.innerHTML='<div>Nota registrada</div><div class="t"></div><div>'+br+' 10:15:00</div>';
  li.querySelector('.t').textContent='Retomada '+n+'/6 · '+cad+' · Objetivo. Próxima: tentativa '+(n+1)+'/6 · Ligação.';
  document.querySelector('ol').append(li);return d.toLocaleDateString('sv-SE');
 },[n,dias,cad]);
 await test('Card fora de cadência com Retomada no histórico entra na tentativa da nota',async p=>{
  await p.locator('.sr-cad').filter({hasText:'Card fora de cadência'}).waitFor();
  const dia=await notaRetomada(p,1,9);await notaRetomada(p,2,3);
  await p.locator('.sr-cad').filter({hasText:'NOVO 3/6'}).waitFor({timeout:8000});
  assert.match(await p.innerText('.sr-cad'),/Reconhecido pelo histórico do CRM: Retomada 2\/6/);
  const cad=await p.evaluate(()=>JSON.parse(localStorage['sphubs-cadencia-v085'])['1']['22']);
  assert.equal(cad.c,'novo');assert.equal(cad.n,2);assert.equal(cad.st,'ativa');assert.equal(cad.hist.at(-1),await p.evaluate(()=>{const d=new Date();d.setDate(d.getDate()-3);return d.toLocaleDateString('sv-SE');}));
  assert.notEqual(dia,cad.hist.at(-1));await noWrite(p);
 });
 await test('Cadência local atrás do histórico avança para a fase da nota',async p=>{
  await p.locator('.sr-cad').filter({hasText:'NOVO 2/6'}).waitFor();
  await notaRetomada(p,4,1);
  await p.locator('.sr-cad').filter({hasText:'NOVO 5/6'}).waitFor({timeout:8000});
  assert.match(await p.innerText('.sr-cad'),/Fase atualizada pelo histórico do CRM: Retomada 4\/6/);
  const cad=await p.evaluate(()=>JSON.parse(localStorage['sphubs-cadencia-v085'])['1']['22']);
  assert.equal(cad.n,4);assert.equal(cad.st,'ativa');await noWrite(p);
 },'1',['22','11'],()=>{
  const k=n=>{const d=new Date();d.setDate(d.getDate()-n);return d.toLocaleDateString('sv-SE');};
  localStorage['sphubs-cadencia-v085']=JSON.stringify({'1':{'22':{c:'novo',n:1,start:k(8),next:k(0),st:'ativa',hist:[k(8)],set:k(8)}}});
 });
 await test('Nota antiga de outra rodada não mexe na cadência nem reabre card encerrado',async p=>{
  await p.locator('.sr-cad').filter({hasText:'Respondeu na tentativa 2'}).waitFor();
  await notaRetomada(p,5,6);await p.waitForTimeout(1500);
  assert.match(await p.innerText('.sr-cad'),/Respondeu na tentativa 2/);
  const cad=await p.evaluate(()=>JSON.parse(localStorage['sphubs-cadencia-v085'])['1']['22']);
  assert.equal(cad.st,'respondeu');await noWrite(p);
 },'1',['22','11'],()=>{
  const k=n=>{const d=new Date();d.setDate(d.getDate()-n);return d.toLocaleDateString('sv-SE');};
  localStorage['sphubs-cadencia-v085']=JSON.stringify({'1':{'22':{c:'novo',n:2,start:k(10),next:k(2),st:'respondeu',fim:k(2),resp:2,hist:[],set:k(10)}}});
 });
 await test('Resultados mostram taxa por tentativa, perdidos e resumo no Meu dia',async p=>{
  const panel=p.locator('#sphubs-carteira-v02');
  await panel.getByRole('button',{name:'Meu dia',exact:true}).click();
  assert.match(await panel.locator('.section').filter({hasText:'Cadência · retomadas'}).innerText(),/Últimos 30 dias · Novo Lead: 7 responderam \(mais na 2ª\), 5 perdidos/);
  await area(panel,'Cadência');
  const res=await panel.locator('.cadStat').filter({hasText:'Novo Lead'}).innerText();
  assert.match(res,/12 encerradas · 7 responderam \(58%\) · 5 perdidos \(42%\)/);
  assert.match(res,/^2\s+1\s+Ligação\s+4\s+10\s+40%$/m);
  assert.match(res,/^5\s+10\s+WhatsApp\s+0\s+5\s+0%$/m);
  assert.match(res,/maior parte respondeu depois da tentativa 2[\s\S]*Da tentativa 4 em diante ninguém respondeu \(5 cards chegaram nela\)/);
  assert.equal(await panel.locator('.cadStat').filter({hasText:'Pós-proposta'}).count(),0);
  await noWrite(p);
 },'1',['22','11'],()=>{
  const k=n=>{const d=new Date();d.setDate(d.getDate()-n);return d.toLocaleDateString('sv-SE');};
  const v={};let i=100;const put=(st,resp)=>{const id=String(i++);v['1:'+id+':'+k(20)]={p:'1',id,c:'novo',st,n:st==='perdido'?6:resp,total:6,resp:st==='respondeu'?resp:null,start:k(20),fim:k(3),dias:[0,1,3,6,10,14]};};
  for(const r of [1,1,2,2,2,2,3])put('respondeu',r);for(let j=0;j<5;j++)put('perdido');
  localStorage['sphubs-cadencia-resultados-v087']=JSON.stringify(v);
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
 await test('Card de renovação mostra a assinatura do contrato e copia só os dados do atendimento',async p=>{
  const sig=p.locator('.sphubs-ctr-sig');
  await sig.filter({hasText:'Contrato assinado'}).waitFor();
  assert.equal(await sig.getAttribute('data-kind'),'yes');
  await p.click('.sphubs-ctr-copy');
  await p.locator('.sphubs-ctr-copy').filter({hasText:'Copiado!'}).waitFor();
  const [texto]=await p.evaluate(()=>copias);
  assert.match(texto,/^Renovação · contrato #59 · assinado\n/);
  for(const linha of ['Razão social: VIVACLIN EXEMPLO LTDA','Cidade/UF: Contagem/MG','Data final: 17/10/2026 (vence em 305 dias)','Tipo de contrato: Elaboração do POP','Serviços: POP´s / Boas práticas','Valor: R$298,15','Pagamento: A Vista PIX','Nº de funcionários: 3','Contato com: \n','CNPJ: 12.345.678/0001-90','WhatsApp: (31) 9 9130-5460','E-mail: contato@exemplo.invalid','Responsável no contrato: Juliana Exemplo'])assert.ok(texto.includes(linha),linha);
  assert.doesNotMatch(texto,/Samuel|Outro Contato|SEGMED|05\.292\.871|Teixeira|CPF|000\.000|FANTASIA|RUA X|32185|17\/10\/2025|Telefone/);
  assert.ok((await p.evaluate(()=>leiturasContrato)).every(u=>!/mark_as_signed|clear_signature/.test(u)));
  await noWrite(p);
 },'2');
 await test('Contrato não assinado aparece em vermelho no card de renovação',async p=>{
  // 0.9.1.0: texto mais curto ("✖ Não assinado"), porque o selo agora leva o horário da consulta.
  await p.locator('.sphubs-ctr-sig').filter({hasText:'Não assinado'}).waitFor();
  assert.equal(await p.locator('.sphubs-ctr-sig').getAttribute('data-kind'),'no');
  await noWrite(p);
 },'2',undefined,()=>{window.contratoTeste={assinado:false};});
 await test('Contrato usa os dados do card que o CRM já carregou, sem pedir o card de novo',async p=>{
  await p.locator('.sphubs-ctr[data-state=ok]').waitFor();
  assert.equal(await p.locator('.sphubs-ctr-sig').getAttribute('data-kind'),'yes');
  const urls=await p.evaluate(()=>leiturasContrato);
  assert.equal(urls.filter(u=>u.includes('/opportunity_center/load/22')).length,0);
  assert.deepEqual(urls.slice(0,2).map(u=>u.replace(/^.*?(\/admin\/contracts\/contract\/|\/contract\/)/,'$1')),['/admin/contracts/contract/59','/contract/59/abc123']);
  await noWrite(p);
 },'2',undefined,()=>{window.estadoRnv=true;});
 await test('Selo do contrato aparece antes de terminar a leitura dos dados',async p=>{
  await p.locator('.sphubs-ctr[data-state=loading] .sphubs-ctr-sig[data-kind=yes]').waitFor();
  await p.evaluate(()=>window.soltarVisualizacao());
  await p.locator('.sphubs-ctr[data-state=ok]').waitFor();
  await noWrite(p);
 },'2',undefined,()=>{window.prenderVisualizacao=true;});
 await test('Contrato do próximo marcado já vem lido ao avançar',async p=>{
  await p.locator('.sphubs-ctr[data-next=ok]').waitFor();
  const antes=await p.evaluate(()=>leiturasContrato.length);
  await p.click('.sr-next');
  await p.locator('.sr-position').filter({hasText:'2 de 2'}).waitFor();
  await p.locator('.sphubs-ctr[data-state=ok] .sphubs-ctr-sig[data-kind=yes]').waitFor();
  assert.equal(await p.evaluate(()=>leiturasContrato.length),antes);
  assert.deepEqual(await p.evaluate(()=>gravados),[]);
 },'2');
 // 0.9.1.0: horário da consulta, ↻ e releitura que falha sem apagar a leitura anterior.
 await test('Contrato mostra o horário da consulta e ↻ relê só este contrato',async p=>{
  const sig=p.locator('.sphubs-ctr-sig'),rf=p.locator('.sphubs-ctr-refresh');
  await p.locator('.sphubs-ctr[data-state=ok]').waitFor();
  assert.match(await sig.innerText(),/^✔ Contrato assinado · \d{2}h\d{2}$/);
  assert.ok(Number(await sig.getAttribute('data-ok-at'))>0);
  const antes=await p.evaluate(()=>leiturasContrato.filter(u=>/contracts\/contract\/59$/.test(u)).length);
  await p.evaluate(()=>{window.contratoTeste={assinado:false};window.prenderVisualizacao=true;});
  await rf.click();
  // Durante a releitura o botão fica desativado: dois cliques não fazem duas consultas.
  await p.locator('.sphubs-ctr[data-state=loading]').waitFor();
  assert.equal(await rf.isDisabled(),true);
  await rf.click({force:true,timeout:500}).catch(()=>{});
  await p.waitForFunction(()=>typeof window.soltarVisualizacao==='function');
  await p.evaluate(()=>window.soltarVisualizacao());
  await p.locator('.sphubs-ctr[data-state=ok] .sphubs-ctr-sig[data-kind=no]').waitFor();
  assert.match(await sig.innerText(),/^✖ Não assinado · \d{2}h\d{2}$/);
  assert.equal(await p.evaluate(()=>leiturasContrato.filter(u=>/contracts\/contract\/59$/.test(u)).length),antes+1);
  await noWrite(p);
 },'2');
 await test('Releitura do contrato que falha mantém a leitura anterior marcada',async p=>{
  const sig=p.locator('.sphubs-ctr-sig'),rf=p.locator('.sphubs-ctr-refresh');
  await p.locator('.sphubs-ctr[data-state=ok]').waitFor();
  await p.evaluate(()=>{window.falharContrato=true;});
  await rf.click();
  await p.locator('.sphubs-ctr[data-state=error]').waitFor();
  assert.equal(await sig.getAttribute('data-kind'),'yes');
  assert.equal(await sig.getAttribute('data-stale'),'1');
  assert.match(await sig.innerText(),/^✔ Contrato assinado · \d{2}h\d{2}$/);
  assert.match(await sig.getAttribute('title'),/nova consulta falhou/);
  assert.equal(await rf.innerText(),'Tentar de novo');
  await p.evaluate(()=>{window.falharContrato=false;});
  await rf.click();
  await p.locator('.sphubs-ctr[data-state=ok]').waitFor();
  assert.equal(await sig.getAttribute('data-stale'),null);
  await noWrite(p);
 },'2');
 await test('Eventos · WhatsApp confirmado grava tentativa e compromisso, sem dados do cliente',async p=>{
  await p.click('[data-result=whatsapp]');await p.click('.sr-go');
  await p.locator('.sr-position').filter({hasText:'2 de 2'}).waitFor({timeout:18000});
  const l=await esperaEventos(p,2),day=await p.evaluate(()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'}));
  assert.deepEqual(l.map(e=>e.eventType).sort(),['compromisso_programado','tentativa_realizada']);
  const t=l.find(e=>e.eventType==='tentativa_realizada');
  assert.equal(t.eventId,'tentativa_realizada:1:22:'+day+'.whatsapp');
  assert.deepEqual([t.channel,t.confirmationStatus,t.opportunityId,t.pipelineId,t.schemaVersion,t.scriptVersion],['whatsapp','confirmado_crm','22','1',1,/@version\s+(\S+)/.exec(require('node:fs').readFileSync(script,'utf8'))[1]]);
  assert.match(l.find(e=>e.eventType==='compromisso_programado').dueAt,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  // Nada do texto do card, do nome ou do telefone.
  assert.ok(!JSON.stringify(l).match(/Fictício|Mensagem|\(\d{2}\)|@/));
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('sphubs-eventos-meta-v1')).n),2);
 });
 await test('Eventos · confirmação repetida não duplica nem sobrescreve o evento já gravado',async p=>{
  const day=await p.evaluate(()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'}));
  // Outra aba já gravou a mesma tentativa hoje.
  await p.evaluate(day=>new Promise((res,rej)=>{const q=indexedDB.open('sphubs-eventos',1);q.onupgradeneeded=()=>{const s=q.result.createObjectStore('eventos',{keyPath:'eventId'});s.createIndex('ciclo','cycleId');s.createIndex('gravado','recordedAt');s.createIndex('tipo','eventType');};
   q.onsuccess=()=>{const t=q.result.transaction('eventos','readwrite');t.objectStore('eventos').add({eventId:'tentativa_realizada:1:22:'+day+'.whatsapp',schemaVersion:1,scriptVersion:'outra-aba',opportunityId:'22',pipelineId:'1',cycleId:'1:22',eventType:'tentativa_realizada',occurredAt:null,recordedAt:new Date().toISOString(),source:'atendimento',confirmationStatus:'confirmado_crm',channel:'whatsapp'});t.oncomplete=()=>{q.result.close();res();};t.onerror=()=>rej(t.error);};q.onerror=()=>rej(q.error);}),day);
  await p.click('[data-result=whatsapp]');await p.click('.sr-go');
  await p.locator('.sr-position').filter({hasText:'2 de 2'}).waitFor({timeout:18000});
  const l=await esperaEventos(p,2);
  assert.equal(l.filter(e=>e.eventType==='tentativa_realizada').length,1);
  assert.equal(l.find(e=>e.eventType==='tentativa_realizada').scriptVersion,'outra-aba');
  // O repetido não é falha e não conta de novo.
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('sphubs-eventos-meta-v1')).n),1);
  assert.equal(await p.evaluate(()=>(JSON.parse(localStorage.getItem('sphubs-falhas-v1')||'[]')).filter(f=>f.module==='eventos').length),0);
  const ui=panel(p);await ui.getByText('Ajustes',{exact:true}).click();await ui.getByText('Diagnóstico',{exact:true}).click();
  await ui.getByText('Conferir histórico comercial',{exact:true}).click();
  await ui.getByText(/^2 de 2 eventos íntegros · 1 card/).waitFor();
  assert.match(await ui.getByText(/^Histórico comercial: 1 evento registrado desde/).innerText(),/neste navegador\.$/);
 });
 await test('Eventos · contrato assinado entra uma vez, com data da assinatura desconhecida',async p=>{
  await p.locator('.sphubs-ctr[data-state=ok]').waitFor();
  await p.locator('.sphubs-ctr-refresh').click();await p.locator('.sphubs-ctr[data-state=ok]').waitFor();
  // O card 11 (próximo marcado) é lido antes e também entra, com a chave do contrato dele.
  const l=(await esperaEventos(p,1)).filter(e=>e.eventType==='contrato_assinado'&&e.opportunityId==='22');
  assert.equal(l.length,1);assert.equal(l[0].occurredAt,null);assert.equal(l[0].contractId,'59');assert.equal(l[0].confirmationStatus,'observado_crm');
  await noWrite(p);
 },'2');
 await test('Eventos · Perdido e Ganho avisados pelo CRM entram uma vez como observados',async p=>{
  await p.evaluate(()=>{const $=window.jQuery;for(let i=0;i<2;i++){$(document).trigger('crm360:opportunity:lost',[{status:'lost',opportunity_id:22}]);$(document).trigger('crm360:opportunity:won',[{opportunity_id:11}]);}
   $(document).trigger('crm360:opportunity:lost',[{status:'open',opportunity_id:33}]);$(document).trigger('crm360:opportunity:won',[{opportunity_id:'x'}]);});
  const ev=await esperaEventos(p,2);await p.waitForTimeout(300);
  assert.deepEqual((await eventos(p)).map(e=>e.eventType+':'+e.opportunityId+':'+e.confirmationStatus).sort(),['oportunidade_perdida:22:observado_crm','venda_ganha:11:observado_crm']);
  assert.ok(ev.every(e=>e.occurredAt));await noWrite(p);
 });
 // 0.9.3.1: no Chrome real o banco já existia vazio (versão 1 sem a store) e toda gravação falhava.
 await test('Eventos · banco existente sem a área de eventos é completado e grava',async p=>{
  await p.click('[data-result=whatsapp]');await p.click('.sr-go');
  await p.locator('.sr-position').filter({hasText:'2 de 2'}).waitFor({timeout:18000});
  const l=await esperaEventos(p,2);
  assert.ok(l.some(e=>e.eventType==='tentativa_realizada'));
  assert.equal(await p.evaluate(()=>indexedDB.databases().then(d=>d.find(x=>x.name==='sphubs-eventos').version)),2);
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('sphubs-eventos-meta-v1')).fail||0),0);
 },'1',['22','11'],()=>new Promise(r=>{const q=indexedDB.open('sphubs-eventos');q.onsuccess=()=>{q.result.close();r();};}));
 // 0.9.4.0: motivos de perda.
 const perdas={
  '501':{pipeline_id:2,owner_id:137,status:'lost',lost_at:'2026-12-10 10:00:00',loss_reason_snapshot:'Outro',loss_reason_other:'EMPRESA EXEMPLO LTDA BAIXADA NA RECEITA',closing_notes:'',lost_value:'498.27',amount:'498.27'},
  '502':{pipeline_id:1,owner_id:137,status:'lost',lost_at:'2026-12-12 09:00:00',loss_reason_snapshot:'Fechou com concorrente',loss_reason_other:'',closing_notes:'achou mais barato',lost_value:'449.75'},
  '503':{pipeline_id:1,owner_id:99,status:'lost',lost_at:'2026-12-12 09:00:00',loss_reason_snapshot:'Preço',lost_value:'359'},
  '504':{pipeline_id:1,owner_id:137,status:'lost',lost_at:'2026-12-14 09:00:00',loss_reason_snapshot:'Duplicidade',lost_value:'0'},
 };
 await test('Perdas · importação só leitura classifica, ignora outro dono e não lê de novo',async p=>{
  await p.evaluate(P=>{window.perdasTeste=P;},perdas);
  const ui=panel(p);await area(ui,'Perdas');
  await ui.getByText('Importar perdas antigas (só leitura)',{exact:true}).click();
  await ui.getByText(/^Importação concluída · 3 perdas lidas · 1 de outro responsável/).waitFor({timeout:15000});
  await p.evaluate(()=>{const s=document.querySelector('#sphubs-carteira-v02').shadowRoot.querySelector('select[aria-label="Período das perdas"]');s.value='0';s.dispatchEvent(new Event('change'));});
  await ui.locator('tr[data-cat=empresa_encerrada]').waitFor();
  assert.match(await ui.locator('tr[data-cat=empresa_encerrada]').innerText(),/Empresa encerrada\s+0\s+1\s+1\s+50%/);
  assert.match(await ui.locator('tr[data-cat=concorrente]').innerText(),/Fechou com concorrente\s+1\s+0\s+1\s+50%/);
  assert.match(await ui.getByText(/^2 perdas · Comercial 1 · Renovação 1/).innerText(),/1 duplicidade/);
  assert.match(await ui.getByText(/^Valor potencial/).innerText(),/Comercial R\$\s?449,75 em 1 · Renovação R\$\s?498,27 em 1/);
  const l=await eventos(p);
  assert.ok(!JSON.stringify(l).match(/EXEMPLO|BAIXADA|barato/i));
  assert.deepEqual(l.filter(e=>e.eventType==='motivo_perda_identificado').map(e=>e.opportunityId+':'+e.lossCategory+':'+e.lossVia).sort(),['501:empresa_encerrada:texto','502:concorrente:nativo','504:duplicidade:nativo']);
  assert.equal(l.find(e=>e.opportunityId==='501'&&e.eventType==='oportunidade_perdida').occurredAt,'2026-12-10 10:00:00');
  const leituras=await p.evaluate(()=>leiturasPerdas.length);
  await ui.getByText('Ler perdas novas (só leitura)',{exact:true}).click();
  await ui.getByText(/^Importação concluída · 0 perdas lidas/).waitFor({timeout:10000});
  assert.equal(await p.evaluate(()=>leiturasPerdas.length),leituras+1);// só a lista
  await noWrite(p);
 });
 await test('Perdas · Perdido marcado no CRM grava o motivo lido do card',async p=>{
  await p.evaluate(P=>{window.perdasTeste={'22':{...P['501'],pipeline_id:1,loss_reason_snapshot:'Sem retorno',loss_reason_other:''}};window.crm360CenterState.bootstrap={opportunity:{id:'22',owner_id:137,stage_id:5},stages:[{id:5,name:'Negociação'}]};window.jQuery(document).trigger('crm360:opportunity:lost',[{status:'lost',opportunity_id:22}]);},perdas);
  const l=await esperaEventos(p,2);
  const m=l.find(e=>e.eventType==='motivo_perda_identificado');
  assert.deepEqual([m.opportunityId,m.lossCategory,m.stageName,m.amount,m.confirmationStatus],['22','sem_retorno','Negociação',498.27,'confirmado_crm']);
  await noWrite(p);
 });
 // 0.9.5.0: desempenho e funil a partir do histórico de etapas do CRM.
 await test('Desempenho · lê etapas, ganhos e perdas do CRM só lendo, monta o funil e relê só o que mudou',async p=>{
  await p.evaluate(()=>{
   const d=n=>{const x=new Date(Date.now()-n*864e5),z=v=>String(v).padStart(2,'0');return x.getFullYear()+'-'+z(x.getMonth()+1)+'-'+z(x.getDate())+' '+z(x.getHours())+':'+z(x.getMinutes())+':00';};
   const mv=(id,n,a,b)=>({id,action:'stage_changed',title:'Etapa alterada',old_value:a,new_value:b,event_at:d(n)}),cr=n=>({id:1,action:'created',title:'Oportunidade criada',event_at:d(n)});
   window.funilTeste={
    lists:{open:[{id:'701',funil:'Funil Comercial',etapa:'Quente',resp:'Caio Nunes Amelotti'},{id:'702',funil:'RNV',etapa:'Renovação',resp:'Caio Nunes Amelotti'},{id:'703',funil:'Funil Comercial',etapa:'Novo Lead',resp:'Outra Pessoa'}],
     won:[{id:'704',funil:'Funil Comercial',etapa:'Ganho',resp:'Caio Nunes Amelotti'}],lost:[{id:'705',funil:'RNV',etapa:'Perdido',resp:'Caio Nunes Amelotti'}]},
    timeline:{'701':[cr(3),mv(11,2,'1','5'),mv(12,1,'5','2')],'702':[cr(2)],'704':[cr(5),mv(13,4,'1','3'),mv(14,1,'3','7')],'705':[cr(6),{id:2,action:'owner_changed',old_value:'24',new_value:'137',event_at:d(6)},mv(15,5,'9','11'),mv(16,2,'11','14')]},
    load:{'704':{pipeline_id:1,owner_id:137,status:'won',won_at:d(1),final_amount:1035.93},'705':{pipeline_id:2,owner_id:137,status:'lost',lost_at:d(2),loss_reason_snapshot:'Preço',loss_reason_other:'',closing_notes:'',lost_value:'300'}}};
  });
  const ui=panel(p);await area(ui,'Desempenho');
  await ui.getByText('Ler histórico do CRM (só leitura)',{exact:true}).click();
  await ui.getByText(/^Histórico do CRM atualizado · 4 cards lidos · .* · 1 de outro responsável ignorados\.$/).waitFor({timeout:15000});
  const l=await eventos(p);
  assert.equal(l.filter(e=>e.eventType==='etapa_alterada').length,6);
  assert.equal(l.filter(e=>e.eventType==='oportunidade_criada').length,4);
  const g=l.find(e=>e.eventType==='venda_ganha');assert.deepEqual([g.opportunityId,g.amount,g.source],['704',1035.93,'importacao']);
  const m=l.find(e=>e.eventType==='motivo_perda_identificado');assert.deepEqual([m.opportunityId,m.lossCategory,m.stageName],['705','preco','Quente']);
  assert.ok(!JSON.stringify(l).match(/EMPRESA|LTDA|Outra Pessoa/));
  assert.ok(!l.some(e=>e.opportunityId==='703'));
  // Funil por etapas do Comercial: 701 chegou a Quente, 704 ganhou (conta todas).
  const com=ui.locator('table[data-pipe="1"]');await com.waitFor();
  assert.match(await com.locator('tr[data-stage="1"]').innerText(),/Novo Lead\s+2\s+100%/);
  assert.match(await com.locator('tr[data-stage="2"]').innerText(),/Quente\s+2\s+100%/);
  assert.match(await com.locator('tr[data-stage="3"]').innerText(),/AG\. ASS\.\/PAG\s+1\s+50%/);
  assert.match(await ui.locator('table[data-pipe="2"] tr[data-stage="9"]').innerText(),/Renovação\s+2\s+100%/);
  await ui.getByText('Ganhos 1 (antes 0)',{exact:true}).click();
  await ui.getByText('Ganhos · 1 card',{exact:true}).waitFor();
  assert.equal(await ui.locator('.dsList a').innerText(),'#704');
  assert.equal(await ui.locator('.dsList a').getAttribute('href'),'/admin/crm_kanban360/opportunities/detail/704');
  await ui.getByText('Ren. · Quente 1',{exact:true}).waitFor();
  // Funil só da Renovação.
  await p.evaluate(()=>{const s=document.querySelector('#sphubs-carteira-v02').shadowRoot.querySelector('select[aria-label="Funil do desempenho"]');s.value='2';s.dispatchEvent(new Event('change'));});
  await ui.getByText('Quente 1',{exact:true}).waitFor();
  assert.equal(await ui.locator('table[data-pipe="1"]').count(),0);
  // Segunda leitura: nada mudou, só as três listas são lidas.
  const antes=await p.evaluate(()=>leiturasFunil.length);
  await ui.getByText('Atualizar com o CRM (só leitura)',{exact:true}).click();
  await ui.getByText(/^Histórico do CRM atualizado · 0 cards lidos · 0 acontecimentos novos/).waitFor({timeout:10000});
  assert.equal(await p.evaluate(()=>leiturasFunil.length),antes+3);
  // 701 mudou de etapa no CRM: só ele é relido.
  await p.evaluate(()=>{const F=window.funilTeste;F.lists.open[0].etapa='AG. ASS./PAG';F.timeline['701'].push({id:17,action:'stage_changed',old_value:'2',new_value:'3',event_at:F.timeline['701'][0].event_at.slice(0,10)+' 23:59:00'});});
  await ui.getByText('Atualizar com o CRM (só leitura)',{exact:true}).click();
  await ui.getByText(/^Histórico do CRM atualizado · 1 card lido · 1 acontecimento novo/).waitFor({timeout:10000});
  await noWrite(p);
 });
 await test('Eventos · falha do IndexedDB não bloqueia o registro no CRM e aparece no diagnóstico',async p=>{
  await p.click('[data-result=whatsapp]');await p.click('.sr-go');
  await p.locator('.sr-position').filter({hasText:'2 de 2'}).waitFor({timeout:18000});
  assert.equal(await p.evaluate(()=>gravados.length),1);
  await p.waitForFunction(()=>(JSON.parse(localStorage.getItem('sphubs-eventos-meta-v1')||'{}').fail||0)>0,null,{timeout:8000});
  await p.waitForFunction(()=>(JSON.parse(localStorage.getItem('sphubs-falhas-v1')||'[]')).some(f=>f.module==='eventos'&&f.cat==='operacional'),null,{timeout:8000});
 },'1',['22','11'],()=>{Object.defineProperty(window,'indexedDB',{value:{open(){throw Error('bloqueado no teste');}},configurable:true});});
 await test('Contrato trocado no mesmo card invalida a leitura guardada',async p=>{
  await p.locator('.sphubs-ctr[data-state=ok]').waitFor();
  await p.evaluate(()=>{const b=window.crm360CenterState.bootstrap;b.opportunity.renewal_contract_id=60;b.rnv_panel={...b.rnv_panel,contract_id:60,card_block:{contract_id:60}};document.querySelector('#crm360-opp-center-overlay').append(document.createElement('i'));});
  await p.waitForFunction(()=>leiturasContrato.some(u=>/contracts\/contract\/60$/.test(u)),null,{timeout:5000});
  await p.locator('.sphubs-ctr[data-state=ok]').waitFor();
  assert.match(await p.locator('.sphubs-ctr-sig').getAttribute('title'),/Contrato #60/);
  await noWrite(p);
 },'2',undefined,()=>{window.estadoRnv=true;});
 await test('Funil de vendas não mostra o contrato da renovação',async p=>{
  assert.equal(await p.locator('[data-sphubs-contract]').count(),0);
  assert.deepEqual(await p.evaluate(()=>leiturasContrato),[]);
 });
 await test('Atalho simples não monta os formulários avançados e cabe no card estreito',async p=>{
  await p.evaluate(()=>document.querySelector('#crm360-opp-center-overlay').style.width='350px');
  assert.equal(await p.locator('[data-sphubs-follow]').count(),0);
  await p.click('[data-result=sem_resposta]');await abrirMenu(p).then(()=>p.click('.sr-templates'));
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
 // 0.8.13.0: painéis novos do CRM começam recolhidos ao abrir o card; abrir um deles à mão vale até trocar de card.
 const paineis=p=>p.evaluate(()=>({wa:document.querySelector('#crm360-zpro-att-root').classList.contains('is-open'),ia:document.querySelector('#crm360-occ-assist-toggle').getAttribute('aria-expanded'),cliques:paineisCliques}));
 await test('Ao abrir o card, WhatsApp e Assistente Comercial ficam recolhidos',async p=>{
  await p.waitForFunction(()=>!document.querySelector('#crm360-zpro-att-root.is-open')&&document.querySelector('#crm360-occ-assist-toggle[aria-expanded=false]'));
  // O CRM reabre o WhatsApp ao terminar de conectar: o Gerenciador recolhe de novo.
  await p.waitForFunction(()=>paineisCliques.filter(c=>c==='wa-recolher').length===2,null,{timeout:4000});await p.waitForTimeout(800);
  assert.deepEqual(await paineis(p),{wa:false,ia:'false',cliques:['wa-recolher','ia-recolher','wa-recolher']});
  await noWrite(p);
 },'1',undefined,()=>{window.paineisNovos=true;window.waReabre=1500;});
 await test('Abrir WhatsApp ou Assistente à mão não é recolhido de novo',async p=>{
  await p.waitForFunction(()=>!document.querySelector('#crm360-zpro-att-root.is-open')&&document.querySelector('#crm360-occ-assist-toggle[aria-expanded=false]'));
  await p.click('[data-crm360-zpro-attend]');await p.click('#crm360-occ-assist-toggle');
  await p.waitForTimeout(2200);
  assert.deepEqual(await paineis(p),{wa:true,ia:'true',cliques:['wa-recolher','ia-recolher','wa-abrir','ia-abrir']});
  await noWrite(p);
 },'1',undefined,()=>{window.paineisNovos=true;});
 // 0.9.6.2: com uma leitura longa em andamento o CRM monta os painéis tarde (depois dos 12 s de antes). Eles ainda são recolhidos.
 await test('Painéis que chegam tarde (CRM lento) também são recolhidos',async p=>{
  await p.waitForFunction(()=>!!document.querySelector('#crm360-zpro-att-root'),null,{timeout:20000});
  await p.waitForFunction(()=>!document.querySelector('#crm360-zpro-att-root.is-open')&&document.querySelector('#crm360-occ-assist-toggle[aria-expanded=false]'),null,{timeout:4000});
  assert.deepEqual(await paineis(p),{wa:false,ia:'false',cliques:['wa-recolher','ia-recolher']});
  await noWrite(p);
 },'1',undefined,()=>{window.paineisNovos=true;window.paineisAtraso=14000;});
 await test('Depois de registrar, o card redesenhado volta recolhido mesmo com o WhatsApp travado',async p=>{
  const recolhido=()=>p.waitForFunction(()=>{const ws=document.querySelector('#crm360-occ-workspace');return ws&&!document.querySelector('#crm360-zpro-att-root.is-open')&&!ws.classList.contains('is-wa-open')&&ws.classList.contains('is-assist-collapsed')&&document.querySelector('#crm360-occ-assist-toggle[aria-expanded=false]');},null,{timeout:4000});
  await recolhido();
  // O CRM redesenha o card: WhatsApp parado em "Preparando atendimento…" sem painel e seta do assistente aberta com o estado recolhido.
  await p.evaluate(()=>{window.waQuebrado=true;paineisCliques.length=0;Crm360Occ.reloadCenterShell();});
  await p.waitForFunction(()=>paineisCliques.length>=3,null,{timeout:4000});await recolhido();
  const c=await p.evaluate(()=>paineisCliques);
  assert.equal(c.filter(x=>x==='wa-abrir').length,1);assert.equal(c.filter(x=>x==='wa-recolher').length,1);
  assert.deepEqual(c.filter(x=>x.startsWith('ia-')),['ia-abrir','ia-recolher']);
  await noWrite(p);
 },'1',undefined,()=>{window.paineisNovos=true;});
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{await run(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
