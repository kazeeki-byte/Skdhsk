// Script dos contatos no Z-PRO, contra um Z-PRO e um CRM fictícios. Nenhum pedido sai da máquina; todos os nomes e telefones são inventados.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const code=fs.readFileSync(process.env.SPHUBS_ZPRO||path.join(__dirname,'..','sphubs-zpro.user.js'),'utf8');
const pure=new Function(/\/\/ <pure>([^]*?)\/\/ <\/pure>/.exec(code)[1]+';return {phoneKey,samePhone,phoneSearches,companyName,personName,joinName,hasCompany};')();
const linha=(cli,ct,nome,sobre,email,emp,fone,ativo=true)=>[`<a href="#" onclick="contact(${cli},${ct});return false;">${nome}</a>`,sobre,`<a href="mailto:${email}">${email}</a>`,`<a href="https://app.crmsphubs.com.br/admin/clients/client/${cli}">${emp}</a>`,`<a href="tel:${fone}">${fone}</a>`,'','',`<input type="checkbox" ${ativo?'checked':''}>`];
const CONTATOS=[linha(10,1,'Carlos','Lima','carlos@exemplo.test','HOTEL BEIRA RIO LTDA','(00) 9 0000-1111'),linha(11,2,'Ana','Reis','ana@exemplo.test','OFICINA ROTA SUL LTDA','(00) 9 0002-222'),
 linha(12,3,'Rui','Melo','rui@exemplo.test','MERCADO MATRIZ','00900003333'),linha(13,4,'Rui','Melo','rui2@exemplo.test','MERCADO FILIAL','(00) 9 0000-3333'),linha(14,5,'Outro','DDD','x@exemplo.test','OUTRA CIDADE','(11) 9 0000-1111')];
const novo=()=>({contacts:{1:{id:1,name:'Carlos',number:'5500900001111',email:''},2:{id:2,name:'Ana Reis',number:'550090002222',email:''},3:{id:3,name:'Rui',number:'5500900003333',email:''},4:{id:4,name:'Joana',number:'5500900004444',email:'joana@exemplo.test'},5:{id:5,name:'Grupo',number:'1',email:''}},
 tickets:{70001:1,70002:2,70003:3,70004:4,70005:5},posts:[],crm:[],outros:[],logged:true,token:'t1',ignora:false,slow:0});
// A memória da tela do Z-PRO, como a página a guarda: lista, conversa aberta e a função que troca um atendimento.
function loja(tickets){
 let st;const pinta=()=>{for(const t of st.tickets)for(const d of document.querySelectorAll('[role=button]'))if(d.innerText.includes('#'+t.id))d.firstElementChild.textContent=t.contact.name;document.querySelector('h1').textContent=st.currentTicket?.contact.name||'';};
 st={tickets,currentTicket:null,updateTicket:n=>{const f=t=>t?.id===n.id?{...t,...n}:t;st={...st,tickets:st.tickets.map(f),currentTicket:f(st.currentTicket)};pinta();}};
 window.abriu=id=>{st={...st,currentTicket:st.tickets.find(t=>t.id===id)};pinta();};window.loja=()=>st;
 const need=()=>({l:{getState:()=>st}});need.m={1:()=>{},2:()=>({'updateTicket:':1,'signalTicketListRefresh:':1})};
 window.webpackChunk_N_E={push:c=>c[2](need)};
}
const text=s=>s.replace(/\s+/g,' ');
async function cena(browser,s,fn,{store={},width=1400}={}){
 const ctx=await browser.newContext({viewport:{width,height:900}}),p=await ctx.newPage(),erros=[];p.on('pageerror',e=>erros.push(e.message));
 await p.route('**/*',async r=>{
  const q=r.request(),u=new URL(q.url()),json=(b,status=200)=>r.fulfill({status,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'},body:JSON.stringify(b)});
  if(u.host==='app.sphubs.com.br')return r.fulfill({contentType:'text/html; charset=utf-8',body:'<body style="margin:0"><script>localStorage.token=JSON.stringify("abc")</script>'+'<h1></h1>'+Object.entries(s.tickets).map(([t,c])=>`<div role="button" onclick="window.abriu?.(${t});fetch('https://api1.sphubs.com.br/messages/${t}?pageNumber=1')"><span>${s.contacts[c].name}</span> <span>#${t}</span></div>`).join('')+(s.semLoja?'':`<script>(${loja})(${JSON.stringify(Object.entries(s.tickets).map(([t,c])=>({id:+t,contactId:c,name:s.contacts[c].name,unreadMessages:2,contact:{...s.contacts[c]}})))})</script>`)});
  if(u.host!=='api1.sphubs.com.br'){s.outros.push(u.href);return r.abort();}
  if(q.method()==='OPTIONS')return json({});
  const [,rota,id]=u.pathname.split('/');
  if(rota==='messages')return json({messages:[]});
  if(q.headers().authorization!=='Bearer abc')return json({},401);
  if(rota==='tickets')return json({id:+id,contactId:s.tickets[id],isGroup:id==='70005'});
  if(rota==='contacts'&&q.method()==='GET'){const c=s.contacts[id];return json(c);}
  if(rota==='contactsUpdateName'){s.posts.push([id,q.postDataJSON()]);if(!s.ignora)s.contacts[id].name=q.postDataJSON().name;return json({ok:true});}
  s.outros.push(q.method()+' '+u.href);return json({},404);
 });
 await p.exposeFunction('__crm',async(method,url,data)=>{
  s.crm.push(method+' '+url.replace('https://app.crmsphubs.com.br/admin/',''));if(s.slow)await new Promise(r=>setTimeout(r,s.slow));
  if(!s.logged)return {status:200,finalUrl:'https://app.crmsphubs.com.br/admin/authentication',responseText:'<html>login</html>'};
  if(url.endsWith('cards-status'))return {status:200,finalUrl:url,responseText:JSON.stringify({csrf:{token_name:'csrf_token_name',hash:s.token}})};
  const f=new URLSearchParams(data||'');
  if(method==='POST'&&f.get('csrf_token_name')!==s.token)return {status:419,finalUrl:url,responseText:''};
  const t=x=>String(x).replace(/<[^>]*>/g,'').toLowerCase(),busca=(f.get('search[value]')||'').toLowerCase();
  if(url.endsWith('clients/all_contacts'))return {status:200,finalUrl:url,responseText:JSON.stringify({aaData:CONTATOS.filter(r=>r.slice(0,5).some(c=>t(c).includes(busca)))})};
  if(url.endsWith('clients/table'))return {status:200,finalUrl:url,responseText:JSON.stringify({aaData:CONTATOS.filter(r=>t(r[3]).includes(busca)).map(r=>['','1',r[3],'','','']) })};
  if(url.includes('/opportunities?'))return {status:200,finalUrl:url,responseText:url.endsWith('00001111')?'<table><tbody><tr><td><a href="/admin/crm_kanban360/opportunities/detail/900">Hotel Beira Rio</a></td><td>RNV</td><td>Proposta</td><td>Aberto</td><td>Caio</td></tr></tbody></table>':'<table><tbody></tbody></table>'};
  s.outros.push(method+' '+url);return {status:404,finalUrl:url,responseText:''};
 });
 await p.goto('https://app.sphubs.com.br/atendimento');
 const inject=()=>p.evaluate(({code,store})=>{window.__store=store;const g=(k,d)=>k in window.__store?window.__store[k]:d;
  const gm=o=>window.__crm(o.method,o.url,o.data||'').then(r=>o.onload(r));
  const abrir=Element.prototype.attachShadow;Element.prototype.attachShadow=function(){return abrir.call(this,{mode:'open'});};
  new Function('GM_getValue','GM_setValue','GM_xmlhttpRequest','unsafeWindow',code)(g,(k,v)=>{window.__store[k]=v;},gm,window);},{code,store});
 await inject();
 const painel=p.locator('#sphubs-zpro-contatos section'),abre=t=>p.getByText('#'+t).click(),diz=async t=>{try{await painel.getByText(t).first().waitFor({timeout:6000});}catch{throw Error('Não apareceu "'+t+'". Painel: '+text(await painel.innerText()));}};
 await fn({p,s,painel,abre,diz});
 assert.deepEqual(erros,[]);assert.deepEqual(s.outros,[],'pedido inesperado');await ctx.close();
}
const T=[
['telefone, empresa e nome',async()=>{
 assert.deepEqual(pure.phoneKey('+55 (00) 9 0000-1111'),{ddd:'00',n:'00001111'});assert.equal(pure.phoneKey('123'),null);
 assert(pure.samePhone('550000001111','(00) 9 0000-1111'));assert(!pure.samePhone('5500900001111','(11) 9 0000-1111'));assert.deepEqual(pure.phoneSearches('550090002222'),['2222','2-222']);
 assert.equal(pure.companyName('HOTEL BEIRA RIO LTDA - ME'),'HOTEL BEIRA RIO');assert.equal(pure.companyName('12.345.678 MARIA DE TAL'),'MARIA DE TAL');assert.equal(pure.companyName('LTDA'),'LTDA');assert.equal(pure.companyName('3 IRMAOS LTDA'),'3 IRMAOS');
 assert.equal(pure.personName('Joana | Antiga','HOTEL','Carlos'),'Joana');assert.equal(pure.personName('Hotel Beira Rio','HOTEL BEIRA RIO LTDA','Carlos Lima'),'Carlos Lima');
 assert.equal(pure.joinName('Joana','A | B'),'Joana | A B');assert(pure.hasCompany('Joana | Farmácia Viver','FARMACIA VIVER LTDA'));
}],
['acha a empresa, grava o nome, confere e desfaz',b=>cena(b,novo(),async({p,s,painel,abre,diz})=>{
 await abre(70001);await diz('Falta acertar o cadastro');await diz('HOTEL BEIRA RIO LTDA');await diz('Vai ficar: Carlos | HOTEL BEIRA RIO');await diz('RNV, Proposta, Aberto, Caio');
 assert(!(await painel.innerText()).includes('OUTRA CIDADE'));assert.equal(s.posts.length,0,'não grava sem clique');
 if(process.env.PRINTS)await p.screenshot({path:path.join(process.env.PRINTS,'zpro-1.png')});
 await painel.getByText('Atualizar no Z-PRO').click();await diz('Nome atualizado no Z-PRO');assert.deepEqual(s.posts,[['1',{name:'Carlos | HOTEL BEIRA RIO'}]]);
 if(process.env.PRINTS)await p.screenshot({path:path.join(process.env.PRINTS,'zpro-2.png')});
 await painel.getByText('Desfazer').click();await diz('Nome antigo de volta');assert.equal(s.contacts[1].name,'Carlos');
})],
['nome novo aparece na lista e no topo sem F5',b=>cena(b,Object.assign(novo(),{tickets:{70001:1,70006:1,70002:2}}),async({p,painel,abre,diz})=>{
 const nomes=()=>p.evaluate(()=>[document.querySelector('h1').textContent,...[...document.querySelectorAll('[role=button] span:first-child')].map(e=>e.textContent)]);
 await abre(70001);await diz('Vai ficar');await painel.getByText('Atualizar no Z-PRO').click();await diz('Nome atualizado no Z-PRO');await diz('O nome já está assim');
 const n='Carlos | HOTEL BEIRA RIO';assert.deepEqual(await nomes(),[n,n,'Ana Reis',n]);assert(!(await painel.innerText()).includes('F5'));assert.equal(await p.evaluate(()=>loja().tickets[0].unreadMessages),2);
 await painel.getByText('Desfazer').click();await diz('Nome antigo de volta');assert.deepEqual(await nomes(),['Carlos','Carlos','Ana Reis','Carlos']);
})],
['tela do Z-PRO mudou por dentro: grava e pede o F5',b=>cena(b,Object.assign(novo(),{semLoja:true}),async({s,painel,abre,diz})=>{await abre(70001);await diz('Vai ficar');await painel.getByText('Atualizar no Z-PRO').click();await diz('Aperte F5 para ver');assert.equal(s.posts.length,1);})],
['telefone de 10 dígitos guardado como 9 0002-222',b=>cena(b,novo(),async({abre,diz})=>{await abre(70002);await diz('OFICINA ROTA SUL LTDA');})],
['duas empresas: pergunta e lembra a escolha',b=>cena(b,novo(),async({p,s,painel,abre,diz})=>{
 await abre(70003);await diz('Este telefone está em 2 empresas');assert.equal(await painel.getByText('Atualizar no Z-PRO').count(),0);
 await painel.getByText('MERCADO FILIAL').click();await diz('Vai ficar: Rui | MERCADO FILIAL');
 await abre(70001);await diz('HOTEL BEIRA RIO LTDA');await abre(70003);await diz('Vai ficar: Rui | MERCADO FILIAL');
 await painel.getByText('Trocar a empresa').click();await diz('Escolha a empresa');assert.equal(s.posts.length,0);
})],
['fora do CRM: procura a empresa e mostra o que falta',b=>cena(b,novo(),async({p,painel,abre,diz})=>{
 await abre(70004);await diz('Este telefone não está em nenhuma empresa do CRM');
 await painel.locator('input').fill('hotel');await painel.getByRole('button',{name:'Procurar'}).click();await painel.locator('button.pick').click();
 await diz('Vai ficar: Joana | HOTEL BEIRA RIO');await diz('Este telefone ainda não está nesta empresa no CRM');
 assert.equal(await painel.getByText('Abrir contatos da empresa no CRM').getAttribute('href'),'https://app.crmsphubs.com.br/admin/clients/client/10?group=contacts');
 if(process.env.PRINTS)await p.screenshot({path:path.join(process.env.PRINTS,'zpro-3.png')});
})],
['Z-PRO não gravou: diz que não gravou',b=>cena(b,Object.assign(novo(),{ignora:true}),async({painel,abre,diz})=>{await abre(70001);await diz('Vai ficar');await painel.getByText('Atualizar no Z-PRO').click();await diz('Não gravei');})],
['contato mudou nesse meio tempo: não grava',b=>cena(b,novo(),async({s,painel,abre,diz})=>{await abre(70001);await diz('Vai ficar');s.contacts[1].name='Outra pessoa';await painel.getByText('Atualizar no Z-PRO').click();await diz('Nada foi gravado');assert.equal(s.posts.length,0);assert.equal(s.contacts[1].name,'Outra pessoa');})],
['CRM sem login: avisa e tenta de novo',b=>cena(b,Object.assign(novo(),{logged:false}),async({s,painel,abre,diz})=>{await abre(70001);await diz('Entre no CRM neste navegador');s.logged=true;await painel.getByText('Tentar de novo').click();await diz('HOTEL BEIRA RIO LTDA');})],
['código de segurança venceu: pega outro sozinho',b=>cena(b,novo(),async({s,abre,diz})=>{await abre(70001);await diz('RNV, Proposta');s.token='t2';await abre(70002);await diz('OFICINA ROTA SUL LTDA');})],
['troca rápida de conversa: vale a última',b=>cena(b,Object.assign(novo(),{slow:250}),async({p,painel,abre,diz})=>{await abre(70001);await p.waitForTimeout(300);await abre(70002);await diz('OFICINA ROTA SUL LTDA');await p.waitForTimeout(1200);assert(!(await painel.innerText()).includes('HOTEL'));})],
['grupo e nenhuma conversa',b=>cena(b,novo(),async({s,abre,diz})=>{await diz('Abra uma conversa');await abre(70005);await diz('Conversa em grupo');assert.equal(s.crm.length,0);})],
['digitar enquanto os cards chegam não perde o texto',b=>cena(b,Object.assign(novo(),{slow:400}),async({painel,abre,diz})=>{await abre(70001);await diz('Vai ficar');const c=painel.locator('input').first();await c.focus();await c.press('End');await c.pressSequentially(' Lima da Silva',{delay:60});await diz('RNV, Proposta');await diz('Vai ficar: Carlos Lima da Silva | HOTEL BEIRA RIO');})],
['abre espaço ao lado e recolhe',b=>cena(b,novo(),async({p,s,painel,abre})=>{
 const m=()=>p.evaluate(()=>document.body.style.marginRight);assert.equal(await m(),'360px');await painel.getByText('Recolher').click();assert.equal(await m(),'');
 await abre(70001);await p.waitForTimeout(300);assert.equal(s.crm.length,0,'recolhido não consulta o CRM');await painel.getByText('Contato no CRM').click();await painel.getByText('HOTEL BEIRA RIO LTDA').waitFor();
})],
];
(async()=>{
 const b=await chromium.launch();let ruim=0;
 for(const [n,f] of T.filter(x=>x[0].includes(process.env.FILTRO||''))){try{await f(b);console.log('ok   '+n);}catch(e){ruim++;console.log('FALHA '+n+'\n     '+String(e.stack).slice(0,500));}}
 await b.close();console.log(ruim?ruim+' falha(s)':'tudo certo');process.exit(ruim?1:0);
})();
