// node tests/filtrar.cjs · Filtrar e marcar de ponta a ponta contra um CRM fictício. Sem acesso ao CRM.
// FILTRO=texto roda só um cenário; PRINTS=pasta salva as telas.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const jq=fs.readFileSync(process.env.JQUERY_PATH||require.resolve('jquery/dist/jquery.min.js'),'utf8');
const script=fs.readFileSync(path.join(__dirname,'..','sphubs-gerenciador.user.js'),'utf8');
const url='https://teste.invalid/admin/crm_kanban360/kanban?pipeline_id=2',STAGES={9:'Renovação',10:'Negociação'};
// n cards seus: metade com a tag Caio, um com a tag PAULO, idade variada. Mais 5 de outra pessoa.
function crm(n,extra={}){
 const cards=[];for(let i=1;i<=n;i++)cards.push({id:String(100+i),owner_id:'137',status:'open',stage:i%10?9:10,tags:i===1?[{id:2}]:i%2?[{id:11}]:[],age:i%3?70:20,idle:i%3?70:5});
 for(let i=1;i<=5;i++)cards.push({id:String(9000+i),owner_id:'24',status:'open',stage:9,tags:[],age:90,idle:90});
 return {cards,gets:[],posts:0,...extra};
}
function pick(s,q){
 return s.cards.filter(c=>(!q.owner_id||c.owner_id===q.owner_id)&&(!+q.tags_none||!c.tags.length)&&(!q['tag_ids[0]']||c.tags.some(t=>t.id==q['tag_ids[0]']))&&
  (!q.created_days_ago||c.age>=+q.created_days_ago)&&(!q.stage_idle_days||c.idle>=+q.stage_idle_days)&&(!q.stage_id||c.stage==q.stage_id)&&(!q.search||c.id.includes(q.search)));
}
const page=(l,off,lim)=>({cards:l.slice(off,off+lim),has_more:off+lim<l.length,next_offset:off+lim<l.length?off+lim:null,loaded_count:Math.min(l.length,off+lim)});
async function open(browser,s){
 const p=await browser.newPage({timezoneId:'America/Sao_Paulo',viewport:{width:1300,height:1000},deviceScaleFactor:+process.env.DPR||1});p.setDefaultTimeout(8000);p.erros=[];p.on('pageerror',e=>p.erros.push(e.message));p.on('dialog',d=>d.accept());
 await p.route('**/*',async r=>{
  const q=r.request(),u=new URL(q.url());if(q.isNavigationRequest())return r.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>'});
  if(q.method()!=='GET'&&!u.pathname.endsWith('/cards-status'))s.posts++;
  const m=u.pathname.match(/\/kanban\/(data|stage_cards)$/);if(!m)return r.abort();
  const f=Object.fromEntries(u.searchParams),lim=+f.limit||50;s.gets.push([m[1],f]);
  if(s.falha?.(m[1],f,s.gets.length))return r.fulfill({status:500,json:{}});
  if(m[1]==='stage_cards'){const l=pick(s,f);return r.fulfill({json:{success:true,data:{stage_id:+f.stage_id,pipeline_id:2,total_count:l.length,per_stage_limit:lim,...page(l,+f.offset,lim)}}});}
  const l=pick(s,f),n=k=>f[k]?+f[k]:null;
  return r.fulfill({json:{success:true,data:{board:{pipeline:{id:2},stages:Object.entries(STAGES).map(([id,name])=>{const x=l.filter(c=>c.stage==id);return {stage:{id:+id,name},count:x.length+(s.erraTotal||0),...page(x,0,lim)};})},
   filters:{active_count:0,applied:{owner_id:n('owner_id'),stage_id:n('stage_id'),created_days_ago:n('created_days_ago'),stage_idle_days:s.ignoraTempo?null:n('stage_idle_days'),tag_ids:f['tag_ids[0]']?[+f['tag_ids[0]']]:[],tags_none:!!+f.tags_none}}}}});
 });
 await p.goto(url);await p.addScriptTag({content:jq});
 // Tela do CRM: gaveta de filtros, recarga e Carregar mais, no mesmo formato do crm360.js.
 await p.evaluate(()=>{
  localStorage.setItem('sphubs-silent-alerts-v058','off');localStorage.setItem('sphubs-monitor-auto-v1','off');window.csrfData={token_name:'csrf_token_name',hash:'ficticio'};
  const $=jQuery;$('body').append('<select id="crm360-pipeline-select"><option value="1">Funil Comercial</option><option value="2" selected>RNV</option></select><input id="crm360-kanban-search" value="10"><select id="crm360-kanban-renewal-due"><option value="all">Todos</option><option value="30" selected>30 dias</option></select><div id="crm360-kanban-board" data-pipeline="2"></div>');
  let ui={temperature:'hot','tag_ids[0]':'11'};window.ui=()=>ui;
  window.Crm360KanbanFilters={collectParams:()=>({...ui}),applyToUi:f=>{const {tag_ids=[],...x}=f;ui={...x};tag_ids.forEach((t,i)=>{ui['tag_ids['+i+']']=t;});}};
  const html=c=>'<div class="crm360-card crm360-kanban-card" data-opportunity-id="'+c.id+'"><a class="crm360-card-title crm360-kanban-card-title" data-crm360-open-opportunity="'+c.id+'">Empresa '+c.id+'</a><span class="crm360-card-task-signal"></span></div>';
  const more=(id,next)=>next==null?'':'<div class="crm360-kanban-load-more-wrap"><button type="button" class="crm360-kanban-load-more" data-stage-id="'+id+'" data-next="'+next+'">Carregar mais</button></div>';
  const params=()=>{const {temperature,...x}=ui;return {pipeline_id:2,search:$('#crm360-kanban-search').val(),...x};};
  window.crm360KanbanReload=()=>$.ajax({url:'/admin/crm_kanban360/kanban/data',data:params(),dataType:'json'}).done(r=>{$('#crm360-kanban-board').html(r.data.board.stages.map(s=>'<div class="crm360-kanban-column" data-stage-id="'+s.stage.id+'"><div class="crm360-kanban-column-header">'+s.stage.name+'<div>'+s.count+' negócios</div></div><div class="crm360-kanban-cards" id="crm360-stage-'+s.stage.id+'">'+s.cards.map(html).join('')+'</div>'+more(s.stage.id,s.next_offset)+'</div>').join(''));})
   .fail(()=>$('#crm360-kanban-board').html('<div class="crm360-kanban-load-error">erro</div>')).always(()=>$(document).trigger('crm360:kanban:board-settled',[{}]));
  $(document).on('click','.crm360-kanban-load-more',function(){const b=$(this),id=b.data('stage-id');b.prop('disabled',true);$.getJSON('/admin/crm_kanban360/kanban/stage_cards',{...params(),stage_id:id,offset:b.data('next'),limit:50}).done(r=>{$('#crm360-stage-'+id).append(r.data.cards.map(html).join(''));b.parent().replaceWith(more(id,r.data.next_offset));});});
  return window.crm360KanbanReload();
 });
 await p.addScriptTag({content:script});p.painel=p.locator('#sphubs-carteira-v02');
 const x=p.painel;await x.getByText('Abrir',{exact:true}).click();await x.getByRole('button',{name:/^Mais/}).first().click();await x.getByRole('button',{name:'Carteira',exact:true}).click();return p;
}
async function contar(p,{tag='',time='',days,stage=''}={}){
 const x=p.painel;await x.getByLabel('Tag',{exact:true}).selectOption(tag);await x.getByLabel('Tempo',{exact:true}).selectOption(time);if(days!=null)await x.getByRole('spinbutton',{name:'Dias ou mais'}).fill(String(days));
 await x.getByLabel('Etapa',{exact:true}).selectOption(stage);await x.getByText('Ver quantos se encaixam',{exact:true}).click();
}
const marcados=p=>p.evaluate(()=>[...document.querySelectorAll('[data-sphubs-board-mark]')].filter(h=>h.querySelector('input').checked).map(h=>h.getAttribute('data-sphubs-board-mark')).sort());
const espera=(s,f)=>s.cards.filter(c=>c.owner_id==='137'&&f(c)).map(c=>c.id).sort();
(async()=>{
 const browser=await chromium.launch(),fila=[];let n=0;const test=(...a)=>fila.push(a);
 async function roda(name,s,fn){if(process.env.FILTRO&&!new RegExp(process.env.FILTRO,'i').test(name))return;const p=await open(browser,s);
  try{await fn(p,s);assert.deepEqual(p.erros,[]);assert.equal(s.posts,0,'gravou no CRM');console.log(++n,name);}
  catch(e){console.error('FALHOU',name,p.erros,'\n',await p.evaluate(()=>document.querySelector('#sphubs-carteira-v02')?.shadowRoot.querySelector('.panel')?.innerText.slice(0,1500)).catch(()=>''));throw e;}
  finally{await p.close();}}
 const foto=async(p,nome)=>{if(process.env.PRINTS)await p.screenshot({path:process.env.PRINTS+'/'+nome+'.png'});};
 test('Sem tag e parado há 60 dias: conta, carrega as páginas e marca só esses; volta ao filtro de antes',crm(280),async(p,s)=>{
  const alvo=espera(s,c=>!c.tags.length&&c.idle>=60),x=p.painel;await contar(p,{tag:'nenhuma',time:'etapa',days:60});
  await x.getByText(new RegExp('^'+alvo.length+' cards se encaixam · Renovação: \\d+, Negociação: \\d+')).waitFor();assert.deepEqual(await marcados(p),[]);await foto(p,'1-contagem');
  await x.getByText('Marcar '+alvo.length+' cards',{exact:true}).click();await x.getByText(new RegExp('^'+alvo.length+' cards marcados\\. Escolha')).first().waitFor({timeout:40000});
  assert.deepEqual(await marcados(p),alvo);await x.getByText(new RegExp('^'+alvo.length+' marcados ·')).waitFor();await foto(p,'2-marcados');
  await x.getByText('Voltar ao filtro de antes',{exact:true}).click();await x.getByText(/voltou ao filtro de antes/).waitFor();
  assert.deepEqual(await p.evaluate(()=>[window.ui(),jQuery('#crm360-kanban-search').val(),jQuery('#crm360-kanban-renewal-due').val()]),[{temperature:'hot','tag_ids[0]':'11'},'10','30']);
 });
 test('Sem a minha tag inclui a tag de outra pessoa; os seus com a tag ficam no quadro sem marcar',crm(40),async(p,s)=>{
  const alvo=espera(s,c=>!c.tags.some(t=>t.id===11));assert.ok(alvo.includes('101'));await contar(p,{tag:'sem'});await p.painel.getByText('Marcar '+alvo.length+' cards',{exact:true}).click();
  await p.painel.getByText(/cards marcados\. Escolha/).first().waitFor({timeout:40000});assert.deepEqual(await marcados(p),alvo);assert.equal(await p.locator('.crm360-kanban-card').count(),40);
 });
 test('Com a minha tag, tempo no funil e etapa',crm(60),async(p,s)=>{
  const alvo=espera(s,c=>c.tags.some(t=>t.id===11)&&c.age>=60&&c.stage===9);await contar(p,{tag:'com',time:'funil',days:60,stage:'9'});await p.painel.getByText('Marcar '+alvo.length+' cards',{exact:true}).click();
  await p.painel.getByText(/cards marcados\. Escolha/).first().waitFor({timeout:40000});assert.deepEqual(await marcados(p),alvo);
 });
 test('Leva a seleção para Perdidos',crm(12),async(p,s)=>{
  await contar(p);await p.painel.getByText('Marcar 12 cards',{exact:true}).click();await p.painel.getByText(/12 cards marcados\. Escolha/).first().waitFor({timeout:40000});
  await p.painel.getByText('Enviar para perdidos',{exact:true}).click();await p.painel.getByText('12 marcados no Kanban',{exact:true}).last().waitFor();
 });
 test('Mais de 300: avisa e não marca; mudar o filtro derruba a contagem',crm(310),async(p)=>{
  await contar(p);await p.painel.getByText(/^310 cards se encaixam ·/).waitFor();assert.ok(await p.painel.getByText('Marcar 310 cards',{exact:true}).isDisabled());await p.painel.getByText(/O limite é de 300/).waitFor();
  await p.painel.getByLabel('Tag',{exact:true}).selectOption('com');await p.painel.getByText('Marcar 310 cards',{exact:true}).waitFor({state:'hidden'});
 });
 test('CRM ignora o filtro de tempo: não marca',crm(20,{ignoraTempo:true}),async(p)=>{await contar(p,{time:'etapa',days:60});await p.painel.getByText(/não aplicou todos os filtros/).first().waitFor();assert.equal(await p.painel.getByText(/^Marcar \d+ card/).filter({visible:true}).count(),0);});
 test('Total diferente da lista: não marca',crm(20,{erraTotal:1}),async(p)=>{await contar(p);await p.painel.getByText(/carteira mudou durante a contagem/).first().waitFor();});
 test('Dias inválidos e nenhum card',crm(20),async(p,s)=>{
  const g=s.gets.length;await contar(p,{time:'funil',days:0});await p.painel.getByText(/Informe os dias/).first().waitFor();assert.equal(s.gets.length,g);
  await contar(p,{time:'funil',days:900});await p.painel.getByText('Nenhum card seu se encaixa.',{exact:true}).waitFor();
 });
 test('Kanban falha ao aplicar o filtro: nada marcado e dá para voltar',crm(20),async(p,s)=>{
  await contar(p);s.falha=(k,f)=>k==='data'&&!f.limit;await p.painel.getByText('Marcar 20 cards',{exact:true}).click();await p.painel.getByText(/não carregou com o filtro/).first().waitFor();assert.deepEqual(await marcados(p),[]);
  s.falha=null;await p.painel.getByText('Voltar ao filtro de antes',{exact:true}).click();await p.painel.getByText(/voltou ao filtro de antes/).waitFor();
 });
 await Promise.all([1,2,3].map(async()=>{while(fila.length)await roda(...fila.shift());}));
 await browser.close();console.log('filtrar: '+n+' cenários aprovados');
})().catch(e=>{console.error(e);process.exit(1);});
