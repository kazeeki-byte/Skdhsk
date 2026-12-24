// Central e Kanban fictícios. Os cliques são anotados em memória, sem rede.
// 0.9.6.1: como no CRM real, String.prototype.matchAll é trocado por uma versão que não devolve iterável.
String.prototype.matchAll=function(){return null;};
function montarCentral(){
 window.app??={user_id:'137'};// login do CRM
 const $=jQuery;
 localStorage.setItem('sphubs-silent-alerts-v058','off');localStorage.setItem('sphubs-interface-v1','{"mode":"antiga"}');// estes testes usam o painel antigo
 if(window.app.user_id!=='137')localStorage.setItem('sphubs-u'+window.app.user_id+'|sphubs-interface-v1','{"mode":"antiga"}');
 localStorage.setItem('sphubs-monitor-auto-v1','off');// a conferência automática do monitor tem testes próprios (tests/monitor.cjs)
 window.CRM360_JS_BUILD='occ-kanban-no-dom-autopen-fix-20260828';
 window.abertos=[];window.gravados=[];window.copias=[];
 // 0.12.0.0: a rota leve (bootstrap/ID) devolve os mesmos dados da load/ID, sem o HTML da tela (conferido no CRM real em 24/12/2026). Aqui as duas
 // caem na mesma resposta, também para os cenários que trocam window.fetch. window.leves conta os pedidos feitos pela rota leve.
 window.leves=0;
 let rede=window.fetch.bind(window);
 const comLeve=f=>(url,opts)=>{const leve=/\/opportunity_center\/bootstrap\/\d+$/.test(String(url));if(leve)leves++;return f(leve?String(url).replace('/bootstrap/','/load/'):url,opts);};
 Object.defineProperty(window,'fetch',{configurable:true,get:()=>comLeve(rede),set:f=>{rede=f;}});
 Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>copias.push(text)}});
 $.fn.modal=function(){return this;};
 const baseline=JSON.stringify({body:'',attachment:'0',scheduleEnabled:'0'});
 const state=window.crm360CenterState={
  bootstrap:{opportunity:{owner_id:137,stage_id:1}},open:false,oppId:'',
  interactionBaseline:baseline,scheduleEditMode:false,historyView:'all'
 };
 const futuros=new Map(),interacoes=new Map();
 // 0.10.12.0: respostas de gravação como no CRM real, com falhas simuladas. window.respostaCrm={save,complete,ms,historico}; sem ela, nada muda.
 // ok · recusa · semId · outraData · outroCard · queda (gravou, mas a resposta se perdeu) · quedaSemGravar.
 const servidor=new Map();window.pedidosCrm=[];
 const tarefas=id=>{if(!servidor.has(id))servidor.set(id,futuros.has(id)?[{...futuros.get(id),key:'1'+id,state:'scheduled'}]:[]);return servidor.get(id);};
 const proxima=id=>tarefas(id).filter(t=>t.state==='scheduled').sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time))[0]||null;
 const comoCrm=(id,t)=>t&&{id:t.key,opportunity_id:id,owner_id:137,due_at:t.date+' '+t.time+':00'};
 function responder(rota,id,data,modo,gravar,montar,depois){
  const cfg=window.respostaCrm,req=$.Deferred(),opts={url:'/admin/crm_kanban360/opportunity_center/'+rota+'/'+id,type:'POST',data};
  pedidosCrm.push(rota);state.saving=true;req.readyState=1;$(document).trigger('ajaxSend',[req,opts]);
  setTimeout(()=>{
   const grava=!['recusa','quedaSemGravar'].includes(modo);if(grava)gravar();
   state.saving=false;req.readyState=4;
   if(modo.startsWith('queda')){req.status=0;req.reject(req,'error');$(document).trigger('ajaxComplete',[req,opts]);return;}
   req.status=200;req.responseJSON=modo==='recusa'?{success:false,message:'Recusado pelo CRM'}:montar();
   if(modo==='semId')delete req.responseJSON.activity_id;
   if(modo==='outroCard')req.responseJSON.opportunity_id='999';
   if(modo==='outraData'){const a=req.responseJSON[rota==='save_interaction'?'activity':'next_activity'];a.due_at='2030-01-01 09:00:00';}
   if(grava)depois();
   req.resolve(req.responseJSON);$(document).trigger('ajaxComplete',[req,opts]);
   if(grava)setTimeout(()=>{if(state.oppId===id)desenhar(id);},cfg.historico??300);
  },cfg.ms??150);
 }
 function cabecalho(id){
  const t=proxima(id);
  $('#crm360-occ-next-wrap').html(t?`<span class="crm360-occ-next" data-activity-id="${t.key}" data-due-date="${t.date}" data-due-time="${t.time}">${t.date.split('-').reverse().join('/')} ${t.time}</span>`:'Sem próxima atividade');
 }
 function desenhar(id){
  cabecalho(id);$('ol').empty();
  for(const t of tarefas(id)){
   const attrs=`data-activity-id="${t.key}" data-due-date="${t.date}" data-due-time="${t.time}"`,aberta=t.state==='scheduled';
   const li=$(`<li class="crm360-occ-timeline-item crm360-history-card" data-kind="activity" data-activity-state="${t.state}" ${attrs} data-opportunity-id="${id}" data-owner-id="137">
    <div>Atividade ${aberta?'agendada':'concluída'}: Retorno referente a ${t.channel}</div><div class="note"></div>
    <div>Previsto para: ${t.date.split('-').reverse().join('/')} ${t.time}</div><div>Responsável pelo próximo passo: Caio Nunes Amelotti</div>
    ${aberta?`<input type="checkbox" class="crm360-occ-complete-activity" data-opportunity-id="${id}" data-activity-id="${t.key}">`:''}</li>`);
   li.find('.note').text(t.note);li.appendTo('ol');
  }
 }
 $(document).on('click','.crm360-occ-complete-activity',function(){
  if(!window.respostaCrm)return;
  const id=String(this.dataset.opportunityId),key=this.dataset.activityId,data=new FormData();data.set('activity_id',key);
  responder('complete_activity',id,data,respostaCrm.complete||'ok',()=>{tarefas(id).find(t=>t.key===key).state='completed';},
   ()=>({success:true,message:'Salvo com sucesso.',activity_id:key,next_activity:comoCrm(id,proxima(id)),card:{id}}),()=>cabecalho(id));
 });
 const originalFetch=window.fetch.bind(window);
 window.fetch=async(url,opts)=>{
  if(opts?.cache!=='no-store'||!String(url).endsWith('/opportunity_center/load/'+state.oppId))return originalFetch(url,opts);
  if((opts.method||'GET')!=='GET')throw Error('Operação não permitida');
  window.consultas=(window.consultas||0)+1;
  const id=state.oppId,last=gravados.find(x=>x.id===id);
  const opportunity={id,stage_id:1,pipeline_id:new URL(location.href).searchParams.get('pipeline_id'),owner_id:137,status:'open'};
  const extra={};
 // Formato atual da Central: tags do card em bootstrap.tags, como objetos, sem tag_ids.
 if(window.tagsSalvas&&window.tagsFormato==='bootstrap')extra.tags=tagsSalvas.map(id=>({id,name:'Tag '+id}));
 else if(window.tagsSalvas)opportunity.tag_ids=tagsSalvas;
  const next_activity=last&&{id:window.divergente?'999':'1'+id,owner_id:137,due_at:last.date+' '+last.time+':00'};
  return Response.json({data:{bootstrap:{current_staff_id:137,opportunity,next_activity,...extra}}});
 };
 // 0.8.6.0: contrato do card de renovação (admin e visualização), só leitura. window.contratoTeste ajusta o cenário.
 window.leiturasContrato=[];
 const contratoHtml=(c,assinado)=>{
  const linhas=[['CONTRATANTE.:',c.razao,'CNPJ.:','12.345.678/0001-90'],['NOME DA FANTASIA:','FANTASIA','Whatsapp.:','(31) 9 9130-5460'],['ENDEREÇO.:','RUA X, 1','E-MAIL.:','contato@exemplo.invalid'],['CIDADE.:','Contagem','CEP.:','32185-060'],['ESTADO.:','MG - BR','Telefone.:','(31) 9 9130-5460'],['NOME DO RESPONSÁVEL:','Juliana Exemplo','CPF:','000.000.000-00'],['CONTRATADA.:','SP SEGMED LTDA','CNPJ.:','05.292.871/0001-40'],['CIDADE.:','Teixeira de Freitas, Bahia, Brasil','CEP..:','45.990-280'],['E-MAIL.:','comercial@spsegmed.invalid','Telefone.:','(73) 3291-8535']];
  const t2=[['Data de Início:','17/10/2025'],['Dados Finais:','17/10/2026'],['Tipo de contrato:','Elaboração do POP'],['Nº de Funcionário(s):','3']];
  const t3=[['Valor do Contrato:','R$298,15'],['Pagamento:','A Vista PIX'],['Proveniente à:','POP´s<br>Boas práticas']];
  const tb=rows=>'<table>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</table>';
  return '<div class="tc-content">'+tb(linhas)+tb(t2)+tb(t3)+'</div>';
 };
 const originalFetch0=window.fetch.bind(window);
 window.fetch=async(url,opts)=>{
  const u=String(url),c=window.contratoTeste||{};
  if(/\/admin\/contracts\/contract\/\d+$/.test(u)){
   leiturasContrato.push(u);
   if((opts?.method||'GET')!=='GET')throw Error('Operação não permitida');
   // 0.9.1.0: window.falharContrato simula o admin fora do ar numa releitura.
   if(window.falharContrato)return new Response('erro',{status:404});
   const n=u.split('/').pop();
   const sig=c.assinado===false?'<a href="/admin/contracts/mark_as_signed/'+n+'">Marcar como assinado</a>':'<a href="/admin/contracts/clear_signature/'+n+'">Assinatura Clara</a>';
   return new Response('<html><body><select name="client"><option value="'+(c.cliente||'42')+'" selected>Cliente</option></select>'+sig+'<a href="/contract/'+n+'/abc123">Visualizar contrato</a><div class="tc-content"><table><tr><td>CONTRATANTE.:</td><td>{client_company}</td></tr></table></div></body></html>',{headers:{'content-type':'text/html'}});
  }
  if(/\/contract\/\d+\/abc123$/.test(u)){leiturasContrato.push(u);if(window.prenderVisualizacao)await new Promise(r=>window.soltarVisualizacao=r);return new Response('<html><body>'+contratoHtml({razao:'VIVACLIN EXEMPLO LTDA'})+'</body></html>',{headers:{'content-type':'text/html'}});}
  if(opts?.cache!=='no-store'&&/\/opportunity_center\/load\/\d+$/.test(u)&&new URL(location.href).searchParams.get('pipeline_id')==='2'){
   const id=u.split('/').pop();leiturasContrato.push(u);
   return Response.json({data:{bootstrap:{opportunity:{id,pipeline_id:2,client_id:42,renewal_contract_id:c.contrato??59,header_company_name:'Empresa '+id},rnv_panel:{contract_id:c.contrato??59,client_id:42,new_contract_id:0,contacts:[{name:'Outro Contato',is_primary:false},{name:'Samuel Exemplo',is_primary:true}],card_block:{contract_id:c.contrato??59,end_date:'2026-10-17',expires_line:'vence em 305 dias',value_display:'R$ 298,15',type:'Elaboração do POP',contact_name:'Samuel Exemplo'}}}}});
  }
  return originalFetch0(url,opts);
 };
 // 0.9.4.0: perdas para a importação e a captura do motivo. window.perdasTeste = {id: opportunity}; window.leiturasPerdas anota as leituras.
 const originalFetch1=window.fetch.bind(window);
 window.fetch=async(url,opts)=>{
  const u=String(url),P=window.perdasTeste;
  if(P&&/\/admin\/crm_kanban360\/opportunities\?/.test(u)){
   if((opts?.method||'GET')!=='GET')throw Error('Operação não permitida');
   (window.leiturasPerdas=window.leiturasPerdas||[]).push(u);
   const page=+new URL(u,location.href).searchParams.get('page')||1,ids=page===1?Object.keys(P):[];
   return new Response('<html><body><table><tbody>'+ids.map(id=>'<tr><td><a href="/admin/crm_kanban360/kanban?pipeline_id='+P[id].pipeline_id+'&amp;opportunity_id='+id+'">Card '+id+'</a></td><td>Funil</td></tr>').join('')+'</tbody></table></body></html>',{headers:{'content-type':'text/html'}});
  }
  const m=/\/opportunity_center\/load\/(\d+)$/.exec(u);
  if(P&&m&&P[m[1]]&&opts?.cache!=='no-store'){(window.leiturasPerdas=window.leiturasPerdas||[]).push(u);return Response.json({data:{bootstrap:{opportunity:{id:m[1],...P[m[1]]}}}});}
  return originalFetch1(url,opts);
 };
 // 0.9.5.0: funil. window.funilTeste = {lists:{open|won|lost:[{id,funil,etapa,resp}]}, timeline:{id:[itens]}, load:{id:opportunity}}; window.leiturasFunil anota as leituras.
 const originalFetch2=window.fetch.bind(window);
 window.fetch=async(url,opts)=>{
  const u=String(url),F=window.funilTeste;
  if(F&&/\/admin\/crm_kanban360\/(opportunities\?|opportunity_center\/(timeline|load)\/)/.test(u)){
   if((opts?.method||'GET')!=='GET')throw Error('Operação não permitida');
   (window.leiturasFunil=window.leiturasFunil||[]).push(u);
   if(/opportunities\?/.test(u)){
    const q=new URL(u,location.href).searchParams,rows=(+q.get('page')||1)===1?(F.lists[q.get('status')]||[]):[];
    return new Response('<html><body><table><thead><tr><th>Título</th><th>Funil</th><th>Etapa</th><th>Status</th><th>Responsável</th></tr></thead><tbody>'+rows.map(r=>'<tr><td><a href="https://teste.invalid/admin/crm_kanban360/opportunities/detail/'+r.id+'">EMPRESA '+r.id+' LTDA</a></td><td>'+r.funil+'</td><td>'+r.etapa+'</td><td>x</td><td>'+r.resp+'</td></tr>').join('')+'</tbody></table></body></html>',{headers:{'content-type':'text/html'}});
   }
   const t=/timeline\/(\d+)/.exec(u);if(t)return Response.json({success:true,data:{items:F.timeline[t[1]]||[],more:false}});
   const l=/load\/(\d+)/.exec(u);if(l&&F.load[l[1]])return Response.json({data:{bootstrap:{opportunity:{id:l[1],...F.load[l[1]]}}}});
  }
  return originalFetch2(url,opts);
 };
 // Releitura do servidor no modo respostaCrm. window.releituraDiverge simula o CRM mostrando outro compromisso depois.
 const originalFetch3=window.fetch.bind(window);
 window.fetch=async(url,opts)=>{
  const m=/\/opportunity_center\/load\/(\d+)$/.exec(String(url));
  if(!window.respostaCrm||!m)return originalFetch3(url,opts);
  if((opts?.method||'GET')!=='GET')throw Error('Operação não permitida');
  window.releituras=(window.releituras||0)+1;
  const id=m[1],next_activity=comoCrm(id,proxima(id));if(window.releituraDiverge)next_activity.id='999';
  return Response.json({data:{bootstrap:{current_staff_id:137,opportunity:{id,stage_id:1,pipeline_id:new URL(location.href).searchParams.get('pipeline_id'),owner_id:137,status:'open'},next_activity}}});
 };
 window.futuro=(dias=2)=>{
  const id=state.oppId,dt=new Date();dt.setDate(dt.getDate()+dias);
  const date=dt.toLocaleDateString('sv-SE');
  futuros.set(id,{id,date,time:'18:00',channel:'Ligação',note:'Retorno combinado'});
  const card=$('.crm360-card[data-opportunity-id="'+id+'"]');
  card.attr('data-next-due-at',date+' 18:00:00').find('.crm360-card-task-signal').attr('class','crm360-card-task-signal crm360-card-task-signal--ok').attr('data-task-signal-status','ok');
  render(id);
 };
 const board=$('<div id="crm360-kanban-board">').appendTo('body');
 const overlay=$('<div id="crm360-opp-center-overlay" style="display:none;width:520px"><div class="crm360-occ-drawer" role="dialog" aria-modal="true"><div id="crm360-opp-center-content"></div></div></div>').appendTo('body');
 const drawer=overlay.find('#crm360-opp-center-content');
 window.paineisCliques=[];
 // Como no CRM: depois de registrar, o card redesenhado pode ficar em "Preparando atendimento…" sem o painel; Atender pelo WhatsApp remonta.
 const waRoot='<div id="crm360-zpro-att-root" class="crm360-zpro-att-root crm360-zpro-att-root--lateral is-open"><button type="button" class="btn-tool" data-zpro-expand title="Expandir">Expandir</button><button type="button" class="btn-tool" data-zpro-collapse title="Recolher">Recolher</button></div>';
 function abrirWa(){if(!$('#crm360-zpro-att-root').length)$('#crm360-occ-col-wa').html(waRoot);$('#crm360-zpro-att-root').addClass('is-open');$('#crm360-occ-workspace').addClass('is-wa-open').removeClass('is-wa-collapsed');}
 $(document).on('click','[data-zpro-collapse]',()=>{paineisCliques.push('wa-recolher');$('#crm360-zpro-att-root').removeClass('is-open');$('#crm360-occ-workspace').removeClass('is-wa-open').addClass('is-wa-collapsed');});
 $(document).on('click','[data-crm360-zpro-attend]',()=>{paineisCliques.push('wa-abrir');abrirWa();});
 // Como no CRM: a seta inverte um estado guardado fora do card; o card redesenhado volta com a seta aberta mesmo se o estado for recolhido.
 let iaRecolhido=false;
 $(document).on('click','#crm360-occ-assist-toggle',function(){iaRecolhido=!iaRecolhido;paineisCliques.push(iaRecolhido?'ia-recolher':'ia-abrir');this.setAttribute('aria-expanded',iaRecolhido?'false':'true');$('#crm360-occ-workspace').toggleClass('is-assist-collapsed',iaRecolhido);});
 window.Crm360Occ={
  oppId:()=>state.oppId,hasUnsavedChanges:()=>!!state.dirty,isEditFormDirty:()=>false,
  isInlineValueDirty:()=>false,captureInteractionFormSnapshot:()=>baseline,
  reloadCenterShell(){
   const req=$.Deferred(),opts={url:'/admin/crm_kanban360/opportunity_center/load/'+state.oppId,type:'GET',data:{}};
   req.readyState=1;$(document).trigger('ajaxSend',[req,opts]);
   setTimeout(()=>{
    render(state.oppId);req.readyState=4;req.status=200;req.responseJSON={success:true};
    req.resolve(req.responseJSON);$(document).trigger('ajaxComplete',[req,opts]);
   },150);
  }
 };
 for(const id of (window.idsTeste||['11','22','33'])){
  const card=$('<div class="crm360-card crm360-kanban-card" data-opportunity-id="'+id+'">'+
   '<a class="crm360-card-title crm360-kanban-card-title" data-crm360-open-opportunity="'+id+'">Exemplo '+id+'</a>'+
   '<span class="crm360-card-task-signal crm360-card-task-signal--none" data-task-signal-status="none">Sem próxima atividade</span></div>').appendTo(board);
  card.find('a').on('click',()=>{
   const actual=window.diferente?'33':id;
   state.oppId=actual;state.open=true;
   // 0.9.0.0: como no CRM real, a Central guarda os dados do card aberto (window.estadoRnv liga o painel de renovação).
   if(window.estadoRnv)state.bootstrap={...state.bootstrap,opportunity:{...state.bootstrap.opportunity,id:Number(actual),pipeline_id:2,client_id:42,renewal_contract_id:59,header_company_name:'Empresa '+actual},rnv_panel:{contract_id:59,client_id:42,new_contract_id:0,card_block:{contract_id:59}}};
   overlay.show();drawer.text('Carregando');abertos.push(actual);
   setTimeout(()=>render(actual),40);
  });
 }
 function render(id){
  drawer.html(`<div class="crm360-opportunity-center">
   <header class="crm360-center-header">
    ${window.resumoOculto?'<div id="crm360-occ-header-summary" class="crm360-center-header-main crm360-fix04-rev02-summary-hidden" hidden><div class="crm360-center-owner-row"><span class="crm360-center-avatar" aria-hidden="true">CA</span><span><strong>Responsável pela oportunidade:</strong> Caio Nunes  Amelotti</span></div></div>':'<div>Responsável pela oportunidade: Caio Nunes Amelotti</div>'}
    <button data-status="open" class="crm360-center-status-btn is-active">Em andamento</button>
    <button data-id="${id}" class="crm360-occ-mark-lost">Perdido</button>
    <button data-id="${id}" class="crm360-occ-mark-won">Ganho</button>
    <button class="crm360-occ-close" data-crm360-close-opportunity-center>X</button>
   </header>
   <div id="crm360-stage-pipeline"><div class="crm360-stage-node is-current" data-stage-name="Etapa">Etapa</div></div>
   <select id="crm360-occ-timeline-filter"><option value="commercial_activity">Atividades</option></select>
   <select id="crm360-occ-timeline-sort"><option value="newest">Recente</option></select>
   <button id="crm360-history-tab-all">Todos</button>
   <form id="crm360-occ-edit-form"><input name="titulo" value="Exemplo"></form>
   <form id="crm360-occ-interaction-form">
    <input type="hidden" id="crm360-occ-schedule-enabled" value="0"><textarea id="crm360-occ-body"></textarea>
    <select id="crm360-occ-next-owner"><option value="137">Caio Nunes Amelotti</option></select>
    <button type="button" id="crm360-occ-next-step-toggle">Programar</button>
    <input style="display:none" id="crm360-occ-next-date" type="date">
    <input style="display:none" id="crm360-occ-next-time" type="time">
    <button type="button" class="crm360-occ-save-btn">Registrar nota</button>
   </form>
   <div id="crm360-occ-next-wrap">Sem próxima atividade</div><ol></ol></div>`+(window.paineisNovos?`
   <button type="button" class="crm360-zpro-header-wa-btn" data-crm360-zpro-attend>Atender pelo WhatsApp</button>
   <button type="button" class="crm360-center-action-btn crm360-action-btn" data-crm360-zpro-attend style="display:none">Atender pelo WhatsApp</button>
   <div id="crm360-occ-workspace" class="crm360-occ-workspace${window.waQuebrado||window.paineisAtraso?'':' is-wa-open'}">
    <aside id="crm360-occ-col-wa">${window.paineisAtraso?'':window.waQuebrado?'<div id="crm360-occ-wa-placeholder">WhatsApp · Preparando atendimento…</div>':waRoot}</aside>
    <aside id="crm360-occ-col-assist">${window.paineisAtraso?'':'<button type="button" class="crm360-occ-assist-toggle" id="crm360-occ-assist-toggle" aria-expanded="true">‹</button>'}</aside>
   </div>`:''));
   // 0.9.6.2: CRM lento (leitura longa em andamento): os painéis só chegam depois de paineisAtraso ms.
   if(window.paineisNovos&&window.paineisAtraso)setTimeout(()=>{if(state.oppId!==id)return;$('#crm360-occ-col-wa').html(waRoot);$('#crm360-occ-col-assist').html('<button type="button" class="crm360-occ-assist-toggle" id="crm360-occ-assist-toggle" aria-expanded="true">‹</button>');$('#crm360-occ-workspace').addClass('is-wa-open');},window.paineisAtraso);
   // 0.8.13.0: painéis novos do CRM (WhatsApp lateral e Assistente Comercial). O WhatsApp reabre sozinho ao "conectar".
   if(window.paineisNovos&&window.waReabre)setTimeout(()=>{if(state.oppId===id)abrirWa();},window.waReabre);
  $('.crm360-occ-close').on('click',()=>{overlay.hide();drawer.empty();state.open=false;state.oppId='';});
  const channels={note:'Nota',call:'Ligação',whatsapp:'WhatsApp',proposal:'Proposta'};
  const save=$('.crm360-occ-save-btn');
  for(const [key,label] of Object.entries(channels)){
   const tab=$(`<button type="button" id="crm360-channel-tab-${key}-${id}" role="tab" class="crm360-occ-channel-btn">${label}</button>`).insertBefore(save);
   tab.on('click',()=>{
    $('.crm360-occ-channel-btn').removeClass('is-active');tab.addClass('is-active');
    save.text('Registrar '+label.toLowerCase());
   });
   if(key==='note')tab.addClass('is-active');
  }
  $('#crm360-occ-next-step-toggle').on('click',()=>$('#crm360-occ-next-date,#crm360-occ-next-time').show());
  function showContact(item){
   const heading=item.channel+(item.channel==='WhatsApp'?' registrado':' registrada');
   const li=$('<li class="crm360-occ-timeline-item crm360-history-card" data-kind="interaction" data-interaction-id="771" data-opportunity-id="'+id+'">');
   li.append($('<div>').text(heading),$('<div>').text(item.note)).prependTo('ol');
  }
  save.on('click',()=>{
   const item={id,date:$('#crm360-occ-next-date').val(),time:$('#crm360-occ-next-time').val(),
    note:$('#crm360-occ-body').val(),channel:$('.crm360-occ-channel-btn.is-active').text()};
   gravados.push(item);
   if(window.respostaCrm){
    const nova={...item,key:'2'+id,state:'scheduled'},data=new FormData();data.set('body',item.note);tarefas(id);
    responder('save_interaction',id,data,respostaCrm.save||'ok',()=>tarefas(id).push(nova),
     ()=>({success:true,message:'Registro salvo com sucesso.',interaction_id:771,interaction:{id:771,opportunity_id:id},activity_id:nova.key,activity:comoCrm(id,nova),next_activity:comoCrm(id,proxima(id)),card:{id}}),
     ()=>{$('#crm360-occ-body').val('');cabecalho(id);});
    return;
   }
   if(futuros.has(id)&&!item.date){
    const req=$.Deferred(),data=new FormData();
    data.set('channel',Object.keys(channels).find(c=>channels[c]===item.channel));
    data.set('body',item.note);data.set('schedule_enabled','0');
    const opts={url:'/admin/crm_kanban360/opportunity_center/save_interaction/'+id,type:'POST',data};
    req.readyState=1;$(document).trigger('ajaxSend',[req,opts]);
    interacoes.set(id,item);$('#crm360-occ-body').val('');showContact(item);
    req.responseJSON={success:true,interaction_id:771,opportunity_id:id};req.readyState=4;req.status=200;
    req.resolve(req.responseJSON);$(document).trigger('ajaxComplete',[req,opts]);return;
   }
   if(window.semProva){state.dirty=true;return;}
   $('#crm360-occ-body').val('');showTask(item);
  });
  const last=gravados.find(x=>x.id===id);
  if(window.respostaCrm&&servidor.has(id)){desenhar(id);return;}
  if(futuros.has(id)){
   showTask(futuros.get(id));
   if(interacoes.has(id))showContact(interacoes.get(id));
  }else if(last&&!window.semProva)showTask(last);
 }
 function showTask({id,date,time,channel,note}){
  const br=date.split('-').reverse().join('/')+' '+time;
  const attrs=`data-activity-id="1${id}" data-due-date="${date}" data-due-time="${time}"`;
  $('#crm360-occ-next-wrap').html(`<span class="crm360-occ-next" ${attrs}>${br}</span>`);
  $('ol').html(`<li class="crm360-occ-timeline-item crm360-history-card" data-kind="activity" data-activity-state="scheduled" ${attrs} data-opportunity-id="${id}" data-owner-id="137">
   <div>Atividade agendada: Retorno referente a ${channel}</div><div class="note"></div>
   <div>Previsto para: ${br}</div><div>Responsável pelo próximo passo: Caio Nunes Amelotti</div>
   <input type="checkbox" class="crm360-occ-complete-activity" data-opportunity-id="${id}" data-activity-id="1${id}"></li>`);
  $('ol .note').text(note);
 }
}
montarCentral();
