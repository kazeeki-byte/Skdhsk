// node tests/saneamento.cjs · Saneamento da carteira de ponta a ponta contra um CRM fictício. Sem acesso ao CRM.
// FILTRO=texto roda só um cenário; PRINTS=pasta salva as telas.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const jq=fs.readFileSync(process.env.JQUERY_PATH||require.resolve('jquery/dist/jquery.min.js'),'utf8');
const script=fs.readFileSync(path.join(__dirname,'..','sphubs-gerenciador.user.js'),'utf8');
const OWNERS={137:'Caio Nunes Amelotti',1:'Paulo Santos',24:'Thiago Lopes'},TAGS={11:'Caio',2:'PAULO',4:'Thiago (Tag inativa)',1:'Indicação'},STAGES={1:'Novo Lead',5:'Negociação',2:'Quente'};
const url='https://teste.invalid/admin/crm_kanban360/kanban?pipeline_id=1';
function crm(n,f=i=>({})){const cards=new Map();for(let i=1;i<=n;i++)cards.set(String(200+i),{id:200+i,owner:24,stage:1,tags:[4,1],lock:3,title:'Empresa "Exemplo" & Cia '+i,amount:'1200.00',description:'linha 1\nlinha 2',act:7000+i,due:'2026-12-01 09:00',...f(i)});return {cards,posts:[],loads:0,blocos:0,on:null};}
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
const opts=(m,sel)=>Object.entries(m).map(([k,v])=>'<option value="'+k+'"'+(sel.map(String).includes(k)?' selected':'')+'>'+v+'</option>').join('');
const html=c=>'<form id="crm360-occ-edit-form"><input type="text" name="title" value="'+esc(c.title)+'"><input type="text" name="amount" value="1.200,00"><select name="owner_id">'+(OWNERS[c.owner]?'':'<option value="'+c.owner+'" selected disabled>Fulana Exemplo (inativo)</option>')+opts(OWNERS,[c.owner])+'</select><textarea name="description">'+esc(c.description)+'</textarea><button type="submit">Salvar alterações</button></form><select id="crm360-occ-tag-select" multiple>'+opts(TAGS,c.tags)+'</select><select class="crm360-occ-stage-select">'+opts(STAGES,[c.stage])+'</select>';
const next=c=>c.owner===137?{id:c.act,due_at:c.due+':00',owner_id:137}:null; // compromisso de outra pessoa não aparece
const boot=c=>({current_staff_id:137,permissions:{can_change_owner:true,can_move:true},opportunity:{id:c.id,pipeline_id:1,stage_id:c.stage,owner_id:c.owner,status:'open',won_at:null,lost_at:null,lock_version:c.lock,title:c.title,amount:c.amount,description:c.description},tags:c.tags.map(id=>({id,name:TAGS[id]})),next_activity:next(c)});
async function open(browser,s){
 const p=await browser.newPage({timezoneId:'America/Sao_Paulo',viewport:{width:1300,height:860}});p.setDefaultTimeout(8000);p.erros=[];p.on('pageerror',e=>p.erros.push(e.message));p.on('dialog',d=>d.accept());
 await p.route('**/*',async r=>{
  const q=r.request(),u=new URL(q.url());if(q.isNavigationRequest())return r.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>'});
  if(u.pathname.endsWith('/kanban/cards-status')){s.blocos++;if(s.semBloco)return r.fulfill({status:500,json:{}});const ids=new URLSearchParams(q.postData()).getAll('opportunity_ids[]');
   return r.fulfill({json:{success:true,data:{changed:ids.map(k=>s.cards.get(k)).filter(c=>c?.owner===137).map(c=>({id:c.id,card:{id:c.id,pipeline_id:'1',stage_id:String(c.stage),stage_name:STAGES[c.stage],owner_id:'137',status:'open',won_at:null,lost_at:null,tags:c.tags.map(id=>({id,name:TAGS[id]})),next_activity_id:String(c.act),next_due_at:c.due+':00'}}))}}});}
  const m=u.pathname.match(/\/opportunity_center\/(load|update_opportunity|sync_tags|move_stage)\/(\d+)$/);if(!m)return r.abort();
  const c=s.cards.get(m[2]);if(m[1]==='load'){s.loads++;return r.fulfill({json:{success:true,data:{html:html(c),bootstrap:boot(c)}}});}
  const f=new URLSearchParams(q.postData());assert.equal(q.method(),'POST');assert.equal(f.get('csrf_token_name'),'ficticio');s.posts.push({op:m[1],id:m[2],f:[...f]});
  const act=s.on?s.on(m[1],m[2],s.posts.length):null;if(typeof act==='number')return r.fulfill({status:act,json:{}});
  if(act==='sumiu')return r.abort();if(act==='recusa')return r.fulfill({json:{success:false,message:'Sem permissão para este card.'}});if(act==='mentira')return r.fulfill({json:{success:true}});
  if(m[1]!=='sync_tags'&&+f.get('lock_version')!==c.lock)return r.fulfill({json:{success:false,error_code:'LOCK_CONFLICT',message:'Conflito de versão'}});
  if(m[1]==='update_opportunity'){c.owner=+f.get('owner_id');c.title=f.get('title');c.description=f.get('description');c.amount=act==='zera'?'0.00':f.get('amount').replace('.','').replace(',','.');}
  if(m[1]==='sync_tags')c.tags=f.getAll('tag_ids[]').map(Number);
  if(m[1]==='move_stage'){assert.equal(+f.get('expected_stage_id'),c.stage);c.stage=+f.get('stage_id');}
  c.lock++;if(act==='perdida')return r.abort();
  return r.fulfill({json:{success:true,lock_version:c.lock,card:{id:c.id}}});
 });
 await p.goto(url);await p.addScriptTag({content:jq});
 await p.evaluate(cs=>{localStorage.setItem('sphubs-silent-alerts-v058','off');localStorage.setItem('sphubs-interface-v1','{"mode":"antiga"}');localStorage.setItem('sphubs-monitor-auto-v1','off');window.app={user_id:'137'};window.csrfData={token_name:'csrf_token_name',hash:'ficticio'};window.CRM360_JS_BUILD='occ-kanban-no-dom-autopen-fix-20260828';
  window.crm360KanbanUpdateCard=()=>{window.atualizados=(window.atualizados||0)+1;};
  const b=jQuery('<div id="crm360-kanban-board"><div id="crm360-stage-1"></div></div>').appendTo('body').children();
  for(const c of cs)b.append('<div class="crm360-card crm360-kanban-card" data-opportunity-id="'+c.id+'"><a class="crm360-card-title crm360-kanban-card-title" data-crm360-open-opportunity="'+c.id+'">Empresa '+c.id+'</a><span class="crm360-card-task-signal"></span></div>');
  jQuery('body').on('click','a',()=>{window.abriu=true;});
 },[...s.cards.values()]);
 await p.addScriptTag({content:script});p.painel=p.locator('#sphubs-carteira-v02');return p;
}
const J='sphubs-saneamento-journal-v050';
const log=p=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'{}'),J);
async function conferir(p,{owner='137',tag='sync',stage=''}={}){
 const x=p.painel;await x.getByText('Abrir',{exact:true}).click();await x.getByRole('button',{name:/^Mais/}).first().click();await x.getByRole('button',{name:'Carteira',exact:true}).click();
 await x.getByText('Ativar seleção no Kanban',{exact:true}).click();const cs=p.getByLabel(/Marcar oportunidade \d+ no SPHubs/);for(let i=0,n=await cs.count();i<n;i++)await cs.nth(i).check();
 await x.getByText('Enviar para saneamento',{exact:true}).click();await x.locator('#san-owner').selectOption(owner);await x.locator('#san-tag').selectOption(tag);await x.locator('#san-stage').selectOption(stage);
 await x.getByText('Conferir marcados (sem gravar)',{exact:true}).click();await x.getByText(/liberados ·/).waitFor({timeout:60000});
}
async function executar(p,n){await p.painel.getByLabel(/Autorizo as alterações/).check();await p.painel.getByText('Executar '+n+' cards aprovados',{exact:true}).click();}
const fim=(p,t=90000)=>p.painel.getByText(/Saneamento (finalizado|parado)/).first().waitFor({timeout:t});
(async()=>{
 const browser=await chromium.launch();let n=0;
 async function test(name,s,fn){if(process.env.FILTRO&&!new RegExp(process.env.FILTRO,'i').test(name))return;const p=await open(browser,s),t=Date.now();
  try{await fn(p,s);assert.deepEqual(p.erros,[]);assert.ok(!await p.evaluate(()=>window.abriu),'abriu card');console.log(++n,name,'('+Math.round((Date.now()-t)/1000)+' s)');}
  catch(e){console.error('FALHOU',name,p.erros,'\n',await p.evaluate(()=>document.querySelector('#sphubs-carteira-v02')?.shadowRoot.querySelector('.panel')?.innerText.slice(0,1800)).catch(()=>''),'\nposts',s.posts.map(x=>x.op+' '+x.id).join(', '),JSON.stringify(await log(p).catch(()=>'')).slice(0,1500));throw e;}
  finally{await p.close();}}
 const ok=c=>{assert.equal(c.owner,137);assert.deepEqual([...c.tags].sort(),[1,11]);assert.equal(c.amount,'1200.00');assert.match(c.title,/^Empresa "Exemplo" & Cia/);assert.equal(c.description.replace(/\r/g,''),'linha 1\nlinha 2');};
 await test('46 cards de uma vez: responsável e tag, sem abrir card',crm(46),async(p,s)=>{
  await conferir(p);assert.equal(s.posts.length,0);await executar(p,46);
  if(process.env.PRINTS){await p.waitForTimeout(3000);await p.screenshot({path:process.env.PRINTS+'/1-rodando.png'});}
  await fim(p);await p.painel.getByText(/46 de 46 concluídos/).first().waitFor();for(const c of s.cards.values())ok(c);
  assert.equal(s.posts.length,92);assert.equal(s.loads,46*3);assert.equal(s.blocos,5);assert.equal(await p.evaluate(()=>window.atualizados),46);
  const l=await log(p);assert.ok(l.items.every(i=>i.status==='done'&&i.completed===2));
  if(process.env.PRINTS)await p.screenshot({path:process.env.PRINTS+'/2-fim.png'});
 });
 await test('Etapa e tag dos seus: prévia só com o bloco, e quem já está certo fica fora',crm(4,i=>({owner:137,tags:i===4?[11,1]:[1],stage:i===4?5:1})),async(p,s)=>{
  await conferir(p,{owner:'',tag:'sync',stage:'5'});assert.equal(s.loads,0);await p.painel.getByText(/3 liberados · 1 sem alteração/).waitFor();
  await executar(p,3);await fim(p);for(const c of s.cards.values()){assert.equal(c.stage,5);assert.deepEqual([...c.tags].sort(),[1,11]);}assert.equal(s.posts.length,6);
 });
 await test('Transferir para o Paulo mantém as tags',crm(3,()=>({owner:137,tags:[11]})),async(p,s)=>{
  await conferir(p,{owner:'1',tag:''});await executar(p,3);await fim(p);for(const c of s.cards.values()){assert.equal(c.owner,1);assert.deepEqual(c.tags,[11]);}assert.equal(s.posts.length,3);
 });
 await test('Resposta perdida: relê e não envia de novo',crm(3),async(p,s)=>{
  s.on=(op,id,k)=>k===1||k===4?'perdida':null;await conferir(p);await executar(p,3);await fim(p);for(const c of s.cards.values())ok(c);assert.equal(s.posts.length,6);
 });
 await test('CRM recusa um card: pula com o motivo e segue',crm(3),async(p,s)=>{
  s.on=(op,id)=>id==='202'?'recusa':null;await conferir(p);await executar(p,3);await fim(p);await p.painel.getByText(/2 de 3 concluídos.*1 pulados/).first().waitFor();await p.painel.getByText(/Sem permissão para este card/).first().waitFor();assert.equal(s.cards.get('202').owner,24);assert.equal(s.posts.length,5);
 });
 await test('Sessão expira no meio: para, confere os enviados e deixa o resto não iniciado',crm(4),async(p,s)=>{
  s.on=(op,id,k)=>k===5?419:null;await conferir(p);await executar(p,4);await fim(p);const l=await log(p),st=l.items.map(i=>i.status);
  assert.equal(s.posts.length,5);assert.equal(st[3],'pending');assert.equal(st[2],'uncertain');assert.ok(st.slice(0,2).every(x=>['done','uncertain'].includes(x)),st.join());
 });
 await test('CRM diz que salvou e não salvou: para depois de 2 e não repete',crm(5),async(p,s)=>{
  s.on=()=>'mentira';await conferir(p);await executar(p,5);await fim(p);assert.equal(s.posts.length,2);await p.painel.getByText(/2 cards seguidos ficaram sem confirmação/).first().waitFor();
  const l=await log(p);assert.deepEqual(l.items.map(i=>i.status),['uncertain','uncertain','pending','pending','pending']);
 });
 await test('Valor do card mudou junto com o responsável: para no primeiro',crm(4),async(p,s)=>{
  s.on=()=>'zera';await conferir(p);await executar(p,4);await fim(p);await p.painel.getByText(/O campo "amount" mudou/).first().waitFor();assert.equal(s.posts.length,1);
 });
 await test('Card mudou depois da prévia: nada é gravado nele',crm(2),async(p,s)=>{
  await conferir(p);s.cards.get('201').tags=[2];await executar(p,2);await fim(p);assert.deepEqual(s.cards.get('201').tags,[2]);assert.equal(s.cards.get('201').owner,24);ok(s.cards.get('202'));assert.equal(s.posts.length,2);
 });
 await test('Bloco fora do ar: lê e confere card a card',Object.assign(crm(3),{semBloco:true}),async(p,s)=>{
  await conferir(p);await executar(p,3);await fim(p);for(const c of s.cards.values())ok(c);assert.equal(s.posts.length,6);
 });
 const misto=()=>crm(5,i=>i<=3?{owner:31,tags:[1]}:{});
 await test('Outros donos: sem a confirmação ficam fora',misto(),async(p,s)=>{
  await conferir(p);await p.painel.getByText(/Confirmo alterar 3 cards de outros donos: Fulana Exemplo \(inativo\) \(3\)/).waitFor();
  if(process.env.PRINTS)await p.screenshot({path:process.env.PRINTS+'/3-outros.png'});
  await executar(p,2);await fim(p);assert.equal(s.posts.length,4);for(const k of ['201','202','203'])assert.equal(s.cards.get(k).owner,31);
 });
 await test('Outros donos: com a confirmação entram, e ela pede nova autorização',misto(),async(p,s)=>{
  await conferir(p);await p.painel.getByLabel(/Autorizo as alterações/).check();await p.painel.getByLabel(/Confirmo alterar 3 cards/).check();assert.equal(await p.painel.getByLabel(/Autorizo as alterações/).isChecked(),false);
  await executar(p,5);await fim(p);for(const c of s.cards.values())ok(c);assert.equal(s.posts.length,10);
 });
 await test('Aba fora da tela continua; Parar encerra depois do card e confere os enviados',crm(12),async(p,s)=>{
  await conferir(p);await p.evaluate(()=>{Object.defineProperty(document,'hidden',{get:()=>true,configurable:true});Object.defineProperty(document,'visibilityState',{get:()=>'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'));});
  s.on=(op,id,k)=>{if(k===7)p.painel.getByText('Parar saneamento',{exact:true}).click();return null;};await executar(p,12);await fim(p);
  const l=await log(p),d=l.items.filter(i=>i.status==='done').length,w=l.items.filter(i=>i.status==='pending').length;assert.ok(d>=3&&d<12,'feitos '+d);assert.equal(d+w,12);assert.equal(s.posts.length,d*2);
 });
 await browser.close();console.log('saneamento: '+n+' cenários aprovados');
})().catch(e=>{console.error(e);process.exit(1);});
