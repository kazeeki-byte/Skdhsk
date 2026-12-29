// node tests/unit.cjs · testes rápidos das regras puras do Gerenciador, sem navegador e sem CRM.
// Cada regra fica no .user.js entre os marcadores // <pure:nome> e // </pure:nome> e é carregada aqui como está no arquivo.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'..','sphubs-gerenciador.user.js'),'utf8');
function pure(name,exports){
 const a=src.indexOf('// <pure:'+name+'>'),b=src.indexOf('// </pure:'+name+'>');
 if(a<0||b<a)throw Error('Bloco puro não encontrado: '+name);
 return new Function(src.slice(a,b)+'\nreturn {'+exports.join(',')+'};')();
}
let count=0;
function test(name,fn){if(process.env.FILTRO&&!new RegExp(process.env.FILTRO,'i').test(name))return;fn();console.log(++count,name);}

// ---------- Usuário logado (0.10.15.0) ----------
{
 const {pickUser,userKey,ownKey}=pure('usuario',['pickUser','userKey','ownKey']);
 test('Usuário · todas as fontes precisam concordar',()=>{
  assert.equal(pickUser(['137',137,undefined]),'137');assert.equal(pickUser([1]),'1');
  for(const v of [[],[null,''],['0'],['137',1],['abc'],[true]])assert.equal(pickUser(v),'');
 });
 test('Usuário · dados do Caio sem mudança de nome; dos outros, separados',()=>{
  assert.equal(userKey('137','sphubs-x'),'sphubs-x');assert.equal(userKey('1','sphubs-x'),'sphubs-u1|sphubs-x');
  assert.equal(ownKey('1',userKey('1','sphubs-x')),'sphubs-x');assert.equal(ownKey('1','sphubs-x'),'-');assert.equal(ownKey('1','sphubs-u11|sphubs-x'),'-');assert.equal(ownKey('1',null),null);assert.equal(ownKey('137','sphubs-x'),'sphubs-x');
 });
}

// ---------- Avisos (0.16.0.0) ----------
{
 const {avOf,avMerge,avGroups,avCount}=pure('avisos',['avOf','avMerge','avGroups','avCount']);
 const x=(id,link,description='',isread_inline='0',full_date='29/12/2026 15:44:08')=>({id,link,description,isread_inline,full_date});
 test('Avisos · só assinatura e pagamento; o resto do CRM fica de fora',()=>{
  assert.deepEqual(avOf(x('9','payments/payment/3765','Novo pagamento de fatura - FAT-1')),{id:'9',k:'pag',ref:'3765',at:'2026-12-29 15:44',seen:false});
  assert.deepEqual(avOf(x('8','contracts/contract/2873','Contrato com assunto <b>PGR</b> foi assinado pelo cliente','1')),{id:'8',k:'ass',ref:'2873',at:'2026-12-29 15:44',seen:true});
  for(const y of [x('1','#taskid=2970','tarefa assinada'),x('2','invoices/list_invoices/4484','Uma fatura foi visualizada'),x('3','contracts/contract/5','Contrato vai vencer'),x('4','agenda360/tarefas/detalhe/733'),x('5',null),x('6','payments/payment/1','','0',''),null])assert.equal(avOf(y),null);
 });
 test('Avisos · visto não volta a ser não visto, e sai o que passou do prazo',()=>{
  const a=(id,at,seen)=>({id,k:'pag',ref:id,at,seen});
  assert.deepEqual(avMerge([a('1','2026-12-20 10:00',false),a('2','2026-12-28 10:00',true),a('3','2026-12-28 11:00',false)],[a('2','2026-12-28 10:00',false),a('3','2026-12-28 11:00',true),a('4','2026-12-29 09:00',false)],'2026-12-22').map(y=>[y.id,y.seen]),[['4',false],['3',true],['2',true]]);
 });
 test('Avisos · contrato repetido conta uma vez; parcelas do mesmo cliente no dia ficam numa linha',()=>{
  const a=(id,k,ref,seen=false,at='2026-12-29 10:00')=>({id,k,ref,at,seen}),l=[a('1','ass','7'),a('2','ass','7'),a('3','pag','30'),a('4','pag','31'),a('5','pag','32'),a('6','pag','33',true),a('7','pag','34',false,'2026-12-28 10:00')];
  const names=new Map([['pag30',{client:'1',name:'ALFA',value:10.1}],['pag31',{client:'1',name:'ALFA',value:20.2}],['pag33',{client:'1',name:'ALFA',value:5}],['pag34',{client:'1',name:'ALFA',value:5}]]);
  assert.equal(avCount(l),5);assert.deepEqual(avGroups(l,names).map(g=>[g.ids.join(),g.total]),[['1,2',0],['3,4',30.3],['5',0],['6',5],['7',5]]);
 });
}

// ---------- Mensagem pronta (0.14.0.0) ----------
{
 const {msgDocs,msgText,msgMissing,msgHello,msgFrom,msgOrgs}=pure('mensagens',['msgDocs','msgText','msgMissing','msgHello','msgFrom','msgOrgs']);
 const X={today:'2026-12-28',intro:'o Caio',hello:'Boa tarde'},V={nome:'Ana',empresa:'Alfa',docs:['PGR','PCMSO'],data:'2026-12-10',valor:'450,00'},T=(m,v={})=>msgText(m,{...V,...v},X),me='Sou o Caio, especialista em Segurança e Saúde do Trabalho da SP Segmed.';
 test('Mensagem · os textos são os aprovados pelo Caio, palavra por palavra',()=>{
  assert.equal(T('contato'),'Boa tarde, Ana, tudo bem?\n\n'+me+' Recebemos sua solicitação para elaboração do PGR e do PCMSO da Alfa.\n\nPara te orientar corretamente e verificar a melhor condição de contratação, poderia me contar qual é a atividade da empresa e quais funções os funcionários desempenham?');
  assert.equal(T('ligacao'),'Boa tarde, Ana, tudo bem?\n\nTentei te ligar agora há pouco para falar sobre o PGR e o PCMSO da Alfa, mas não consegui contato. Quando puder, me responde por aqui e já damos andamento.');
  assert.equal(T('proposta'),'Boa tarde, Ana, tudo bem?\n\nAlgum retorno sobre a contratação do PGR e do PCMSO da Alfa? Se estiver tudo certo, já posso dar andamento ao cadastro e preparar o contrato.');
  assert.equal(T('assinatura'),'Boa tarde, Ana, tudo bem?\n\nFicou pendente a assinatura do contrato do PGR e do PCMSO da Alfa. Assim que o contrato estiver assinado e o pagamento feito, já encaminho para o nosso setor técnico iniciar.\n\nO link continua o mesmo que te enviei. Se tiver qualquer dificuldade, é só me chamar aqui.');
  assert.equal(T('pagamento',{data:X.today}),'Boa tarde, Ana, tudo bem?\n\nPassando para lembrar que hoje vence o pagamento do PGR e do PCMSO da Alfa, no valor de R$ 450,00. Assim que fizer o pagamento, você me manda o comprovante por aqui, por gentileza?');
  assert.equal(T('pagamento'),'Boa tarde, Ana, tudo bem?\n\nPassando para lembrar do pagamento do PGR e do PCMSO da Alfa, que ficou pendente desde 10/12/2026. O link é o mesmo que te enviei. Se tiver qualquer dificuldade para pagar, é só me chamar aqui.');
  assert.equal(T('renovacao'),'Boa tarde, Ana, tudo bem?\n\n'+me+'\n\nEstou entrando em contato porque constou no nosso sistema, que é diretamente interligado aos sistemas do Ministério do Trabalho, que o PGR e o PCMSO da Alfa estão com o prazo de validade vencido desde 10/12/2026, podendo gerar multas.\n\nFomos nós que fizemos esses laudos no ano passado. Você se lembra?');
  assert.equal(T('renovacao',{docs:['PGRSS'],data:'2027-01-05'}),'Boa tarde, Ana, tudo bem?\n\n'+me+'\n\nEstou entrando em contato porque constou no nosso sistema, que é diretamente interligado aos sistemas sanitários, que o PGRSS da Alfa vai vencer em 05/01/2027, deixando sua empresa exposta a multas e fiscalizações.\n\nFomos nós que fizemos esse laudo no ano passado. Você se lembra?');
  assert.ok(T('renovacao',{docs:['PGR','PGRSS']}).includes('aos sistemas do Ministério do Trabalho e aos sistemas sanitários, que o PGR e o PGRSS'));assert.ok(T('ligacao',{docs:['PGR','PCMSO','LTCAT'],nome:''}).startsWith('Boa tarde, tudo bem?\n\nTentei te ligar agora há pouco para falar sobre o PGR, o PCMSO e o LTCAT da'));
 });
 test('Mensagem · serviço do card: só vale se todas as palavras forem conhecidas',()=>{
  assert.deepEqual(['Elaboração PGR / PCMSO','PCMSO-PGR','Elaboração de PGRSS','Elaboração do POP','Elaboração PGR / PCMSO / LTCAT'].map(msgDocs),[['PGR','PCMSO'],['PGR','PCMSO'],['PGRSS'],['POP'],['PGR','PCMSO','LTCAT']]);
  for(const x of ['Monitoramento no eSocial + Laudos','Renovação de contrato','POP + Manual de Normas e Rotinas','PGR, PCMSO, APR, OS','constructor','',null])assert.deepEqual(msgDocs(x),[],x);
 });
 test('Mensagem · saudação pelo horário de Brasília e o que falta',()=>{
  const h=(H,M)=>msgHello(new Date(Date.UTC(2026,11,28,H+3,M)));assert.deepEqual([h(0,0),h(11,59),h(12,0),h(17,59),h(18,0),h(23,59)],['Bom dia','Bom dia','Boa tarde','Boa tarde','Boa noite','Boa noite']);
  assert.deepEqual(msgMissing('renovacao',{},X.today),['o serviço','a empresa','o vencimento']);assert.deepEqual(msgMissing('renovacao',{...V,outro:'AET'},X.today),['o órgão']);assert.deepEqual(msgMissing('pagamento',{...V,data:X.today,valor:''},X.today),['o valor']);assert.deepEqual(msgMissing('pagamento',{...V,valor:''},X.today),[]);assert.deepEqual(msgOrgs({docs:['PGR'],outro:'AET',orgs:['ambiental']}),['trabalho','ambiental']);
 });
 test('Mensagem · nome da pessoa no lugar da empresa não vira empresa',()=>{
  const a=msgFrom({lead_firstname:'ANA',lead_lastname:'Souza',lead_company:'Ana Souza',product_name_snapshot:'PCMSO-PGR'});assert.deepEqual([a.nome,a.empresa,a.docs],['Ana','',['PGR','PCMSO']]);assert.equal(msgFrom({lead_firstname:'Ana',lead_company:'Alfa'}).empresa,'Alfa');assert.deepEqual(msgFrom({},'PCMSO').docs,['PCMSO']);
 });
}
// ---------- Duplicados (0.13.1.0) ----------
{
 const {dupService,dupInfo,dupPair,dupGroups}=pure('duplicados',['dupService','dupInfo','dupPair','dupGroups']);
 const c=(id,lead,min,o={})=>({id:String(id),lead:String(lead),name:'ana souza',at:1e12+min*6e4,talked:false,svc:'',svcName:'',moved:false,due:false,tagged:false,...o}),P={svc:'pcmso'},G=l=>dupGroups(l).map(g=>[g.kind,g.cards.map(x=>x.id).join(),g.extra.join()]);
 test('Duplicados · serviço do card, da página do site ou desconhecido',()=>{
  const k=x=>dupService(x).key;assert.equal(k({product_name_snapshot:'PCMSO-PGR'}),'pcmso pgr');assert.equal(k({lead_source_original:'- /pgr-pcmso/'}),'pcmso pgr');assert.equal(k({lead_source_original:'/sst/pcmso/'}),'pcmso');assert.equal(dupService({lead_source_original:'/sst/pcmso/'}).name,'PCMSO');
  for(const v of ['crmperfex','-','','/contato/','/sst/',null])assert.equal(k({lead_source_original:v}),'',String(v));
  assert.equal(dupInfo({lead_firstname:'Ana',lead_lastname:null}).name,'','só o primeiro nome não vale');assert.equal(dupInfo({lead_firstname:'Ána',lead_lastname:'SOUZA'}).name,'ana souza');
 });
 test('Duplicados · mesma pessoa com serviço diferente não aparece',()=>{
  assert.deepEqual(G([c(1,9,0,P),c(2,9,1,{svc:'pgrss'})]),[]);assert.deepEqual(G([c(1,9,0),c(2,8,1,{name:'bia lima'})]),[]);
  assert.deepEqual(G([c(1,9,0,P),c(2,9,1,P),c(3,9,1,{svc:'pop'})]),[['igual','1,2','2']]);
 });
 test('Duplicados · idêntico, provável e para conferir',()=>{
  assert.deepEqual(G([c(2,9,1,P),c(1,9,0,P)]),[['igual','1,2','2']]);assert.deepEqual(G([c(1,9,0,P),c(2,9,1)]),[['provavel','1,2','']]);
  assert.deepEqual(G([c(1,9,0,P),c(2,9,5000,P)]),[['conferir','1,2','']],'dias de diferença');assert.deepEqual(G([c(1,9,0,P),c(2,8,1,P)]),[['conferir','1,2','']],'só o nome');assert.deepEqual(G([c(1,9,0,P),c(2,9,1,{svc:'pcmso pgr'})]),[['conferir','1,2','']],'serviço em comum');
  assert.equal(dupPair(c(1,'',0,{name:''}),c(2,'',0,{name:''})),'');assert.equal(dupPair(c(1,9,0,{...P,at:0}),c(2,9,0,P)),'conferir','sem a data');
 });
 test('Duplicados · fica o card trabalhado; se os dois foram, nenhum sobra',()=>{
  assert.deepEqual(G([c(1,9,0,P),c(2,9,1,{...P,due:true})]),[['igual','2,1','1']]);assert.deepEqual(G([c(1,9,0,{...P,talked:true}),c(2,9,1,{...P,moved:true})]),[['igual','2,1','']]);
  assert.deepEqual(G([c(1,9,0,P),c(2,9,1,P),c(3,9,2,P)]),[['igual','1,2,3','2,3']]);
  const g=dupGroups([c(1,9,0,P),c(2,9,1,P),c(3,9,2)])[0];assert.equal(g.kind,'provavel');assert.deepEqual(g.extra,['2'],'só o que é idêntico a outro');
 });
}

// ---------- Sentinela (3.5) ----------
const {sentinelStep,sentinelSig}=pure('sentinel',['sentinelStep','sentinelSig','sentinelId']);
let booted=true;
const LIST=[
 ['kanban','#board','Quadro do Kanban','seleção'],
 ['kanban','#modal-lost','Janela Perdido','marcar perdido',()=>booted],
 ['card','#tags','Lista de tags','Assumir card'],
 ['card','#form','Formulário de atendimento','registrar resultado'],
 ['card','#next','Data do próximo compromisso','agendar'],
];
// Simula a página: um conjunto de seletores presentes. probe segue a mesma regra do sentinelCheck (cond falsa → null).
function sim(){
 let st={missing:[],seen:new Map(),checked:0,at:0,card:'',cardSince:0},now=0;
 const page={present:new Set(LIST.map(x=>x[1])),kanban:true,card:'22'};
 const probe=([,test,,,cond])=>{if(cond&&!cond())return null;return page.present.has(test);};
 function tick(ms=4000){now+=ms;st=sentinelStep(st,LIST,{now,kanban:page.kanban,card:page.card,probe});return st;}
 const labels=()=>st.missing.map(x=>x.label);
 return {page,tick,labels,get st(){return st;}};
}
test('Sentinela 1 · nenhum componente ausente',()=>{
 const s=sim();s.tick();s.tick();assert.deepEqual(s.labels(),[]);assert.equal(s.st.changed,false);assert.equal(s.st.checked,5);
});
test('Sentinela 2 · componente A ausente só depois de duas conferências',()=>{
 const s=sim();s.tick();s.page.present.delete('#tags');
 s.tick();assert.deepEqual(s.labels(),[]);assert.equal(s.st.changed,false);
 s.tick();assert.deepEqual(s.labels(),['Lista de tags']);assert.equal(s.st.changed,true);
 s.tick();assert.equal(s.st.changed,false);
});
test('Sentinela 3 · componente A recuperado',()=>{
 const s=sim();s.tick();s.page.present.delete('#tags');s.tick();s.tick();
 s.page.present.add('#tags');s.tick();assert.deepEqual(s.labels(),[]);assert.equal(s.st.changed,true);assert.equal(s.st.seen.size,0);
});
test('Sentinela 4 · componente B ausente',()=>{
 const s=sim();s.tick();s.page.present.delete('#form');s.tick();s.tick();assert.deepEqual(s.labels(),['Formulário de atendimento']);
});
test('Sentinela 5 e 6 · A volta enquanto B passa a faltar (mesma quantidade) é mudança',()=>{
 const s=sim();s.tick();s.page.present.delete('#tags');s.tick();s.tick();assert.deepEqual(s.labels(),['Lista de tags']);
 s.page.present.add('#tags');s.page.present.delete('#form');
 s.tick();assert.deepEqual(s.labels(),[]);assert.equal(s.st.changed,true);
 s.tick();assert.deepEqual(s.labels(),['Formulário de atendimento']);assert.equal(s.st.changed,true);
 // A regra antiga (join de objetos) não via diferença nenhuma entre as duas listas:
 assert.equal([{label:'Lista de tags'}].join('|'),[{label:'Formulário de atendimento'}].join('|'));
 assert.notEqual(sentinelSig([{where:'card',label:'Lista de tags'}]),sentinelSig([{where:'card',label:'Formulário de atendimento'}]));
});
test('Sentinela 6b · troca direta de um ausente por outro entre duas conferências confirmadas',()=>{
 const s=sim();s.tick();s.page.present.delete('#tags');s.page.present.delete('#next');s.tick();s.tick();
 assert.deepEqual(s.labels(),['Lista de tags','Data do próximo compromisso']);
 // Os dois somem do aviso e outros dois entram; a quantidade final é a mesma.
 s.page.present.add('#tags');s.page.present.add('#next');s.page.present.delete('#form');s.page.present.delete('#board');
 s.tick();s.tick();assert.deepEqual(s.labels(),['Quadro do Kanban','Formulário de atendimento']);assert.equal(s.st.changed,true);
});
test('Sentinela 6c · A volta na mesma conferência em que B se confirma (caso que a 0.9.0.0 não via)',()=>{
 const s=sim();s.tick();s.page.present.delete('#tags');s.tick();s.tick();assert.deepEqual(s.labels(),['Lista de tags']);
 s.page.present.delete('#form');s.tick();assert.deepEqual(s.labels(),['Lista de tags']);
 s.page.present.add('#tags');s.tick();
 // Antes e depois há 1 ausente; na 0.9.0.0, "[object Object]" === "[object Object]" e o aviso do card ficava com a Lista de tags.
 assert.deepEqual(s.labels(),['Formulário de atendimento']);assert.equal(s.st.changed,true);
});
test('Sentinela 7 · vários ausentes ao mesmo tempo, na ordem da lista',()=>{
 const s=sim();s.tick();for(const x of ['#board','#tags','#form','#next'])s.page.present.delete(x);s.tick();s.tick();
 assert.deepEqual(s.labels(),['Quadro do Kanban','Lista de tags','Formulário de atendimento','Data do próximo compromisso']);
});
test('Sentinela 8 · redesenho passageiro da Central não avisa',()=>{
 const s=sim();s.tick();s.page.present.delete('#form');s.page.present.delete('#tags');s.tick();
 s.page.present.add('#form');s.page.present.add('#tags');s.tick();s.tick();assert.deepEqual(s.labels(),[]);
 assert.equal(s.st.seen.size,0);
});
test('Sentinela 9 · troca rápida entre cards espera 3 s antes de conferir o card',()=>{
 const s=sim();s.tick();s.page.present.delete('#tags');s.tick();
 s.page.card='33';s.tick(1000);assert.equal(s.st.checked,2);assert.deepEqual(s.labels(),[]);
 s.page.card='22';s.tick(1000);assert.equal(s.st.checked,2);
 // A contagem do card anterior não passa para o próximo: são precisas duas conferências depois de 3 s.
 s.tick(3000);assert.deepEqual(s.labels(),[]);s.tick();assert.deepEqual(s.labels(),['Lista de tags']);
});
test('Sentinela 10 · encaixe que o CRM ainda não montou não conta',()=>{
 const s=sim();booted=false;s.page.present.delete('#modal-lost');s.tick();s.tick();s.tick();
 assert.deepEqual(s.labels(),[]);assert.equal(s.st.checked,4);booted=true;
 s.tick();s.tick();assert.deepEqual(s.labels(),['Janela Perdido']);
});
test('Sentinela 11 · Central fechada: só o Kanban é conferido e os avisos do card saem',()=>{
 const s=sim();s.tick();s.page.present.delete('#tags');s.tick();s.tick();assert.deepEqual(s.labels(),['Lista de tags']);
 s.page.card='';s.tick();assert.deepEqual(s.labels(),[]);assert.equal(s.st.checked,2);assert.equal(s.st.changed,true);
});
test('Sentinela 12 · CRM normal de novo depois de uma mudança passageira',()=>{
 const s=sim();s.tick();for(const x of ['#board','#form'])s.page.present.delete(x);s.tick();s.tick();assert.equal(s.labels().length,2);
 for(const x of ['#board','#form'])s.page.present.add(x);s.tick();assert.deepEqual(s.labels(),[]);assert.equal(s.st.changed,true);
 s.tick();assert.equal(s.st.changed,false);
});
test('Sentinela · fora do Kanban não confere os encaixes do Kanban',()=>{
 const s=sim();s.page.kanban=false;s.page.present.delete('#board');s.tick();s.tick();s.tick();assert.deepEqual(s.labels(),[]);assert.equal(s.st.checked,3);
});
test('Sentinela · estado anterior não é alterado (função pura)',()=>{
 const s=sim();s.tick();const before=s.st,seen=new Map(before.seen);s.page.present.delete('#tags');s.tick();
 assert.deepEqual([...before.seen],[...seen]);assert.notEqual(s.st,before);
});

// ---------- Idade da leitura do contrato (3.6) ----------
const {ctrAge}=pure('ctrAge',['ctrAge','CTR_STALE']);
test('Contrato · idade da leitura',()=>{
 const at=new Date(2026,11,20,10,3).getTime();
 assert.equal(ctrAge(at,at+60000),'10h03');
 assert.equal(ctrAge(at,at+8*60000),'há 8 min');
 assert.equal(ctrAge(at,at+125*60000),'há 2 h');
 assert.equal(ctrAge(at,at-5000),'10h03');
});
// ---------- Prova de uma atividade pelo GET da Central (3.7) ----------
// Formato conferido no CRM real em 20/12/2026 (card 1848): duas pendentes, a reagendada (4483) depois da próxima ação (4271).
const {activityItemProof,otherHeaderProof}=pure('activityProof',['activityItemProof','otherHeaderProof']);
const act=(id,due,extra={})=>({kind:'activity',id,activity_id:id,opportunity_id:1848,owner_id:137,status:'pending',completed_at:null,due_at:due,...extra});
const boot=(items,next)=>({opportunity:{id:1848,owner_id:137},next_activity:next,timeline:{items:[{kind:'interaction',id:5299,activity_id:4483},...items]}});
const real=boot([act(4483,'2026-12-22 09:10:00'),act(4271,'2026-12-21 09:00:00')],{id:4271,due_at:'2026-12-21 09:00:00'});
const want={opp:'1848',key:'4483',due:'2026-12-22 09:10',owner:'137'};
test('Prova 3.7 · reagendada depois de outro compromisso confirma pelo item da atividade',()=>{
 assert.equal(activityItemProof(real,want),'match');assert.equal(otherHeaderProof(real,'4483','2026-12-22 09:10'),true);
});
test('Prova 3.7 · prazo antigo, outro dono, concluída ou outro card não confirmam',()=>{
 assert.equal(activityItemProof(boot([act(4483,'2026-12-22 09:00:00')],null),want),'mismatch');
 assert.equal(activityItemProof(boot([act(4483,'2026-12-22 09:10:00',{owner_id:25})],null),want),'mismatch');
 assert.equal(activityItemProof(boot([act(4483,'2026-12-22 09:10:00',{status:'completed',completed_at:'2026-12-20 15:56:56'})],null),want),'mismatch');
 assert.equal(activityItemProof(boot([act(4483,'2026-12-22 09:10:00',{opportunity_id:1849})],null),want),'mismatch');
 assert.equal(activityItemProof({...real,opportunity:{id:1848,lost_at:'2026-12-20'}},want),'mismatch');
});
test('Prova 3.7 · mesma hora em outra atividade não confirma; ausência não é falha',()=>{
 assert.equal(activityItemProof(boot([act(4484,'2026-12-22 09:10:00')],null),want),'missing');
 assert.equal(activityItemProof({},want),'missing');
 assert.equal(activityItemProof(boot([act(4483,'2026-12-22 09:10:00'),act(4483,'2026-12-22 09:10:00')],null),want),'ambiguous');
});
test('Prova 3.7 · próxima ação precisa ser outra pendente anterior',()=>{
 assert.equal(otherHeaderProof(boot([act(4483,'2026-12-22 09:10:00')],{id:4483,due_at:'2026-12-22 09:10:00'}),'4483','2026-12-22 09:10'),false);
 assert.equal(otherHeaderProof(boot([act(4483,'2026-12-22 09:10:00'),act(4271,'2026-12-23 09:00:00')],{id:4271,due_at:'2026-12-23 09:00:00'}),'4483','2026-12-22 09:10'),false);
 assert.equal(otherHeaderProof(boot([act(4483,'2026-12-22 09:10:00')],{id:4271,due_at:'2026-12-21 09:00:00'}),'4483','2026-12-22 09:10'),false);
 assert.equal(otherHeaderProof(boot([act(4483,'2026-12-22 09:10:00')],null),'4483','2026-12-22 09:10'),false);
});

// ---------- Cópia na pasta (0.17.0.0) ----------
{
 const {cpMonths,cpParse,cpText,cpJoin,cpHash,cpBankParse,cpBankText,cpCadTime}=pure('copia',['cpMonths','cpParse','cpText','cpJoin','cpHash','cpBankParse','cpBankText','cpCadTime']);
 const e=(id,at)=>({eventId:id,recordedAt:at});
 test('Cópia 1 · separa por mês, vai e volta igual, e a ordem não muda o arquivo',()=>{
  const a=e('b','2026-12-31T23:00:00Z'),b=e('a','2026-12-01T00:00:00Z'),c=e('c','2027-01-01T00:00:00Z'),m=cpMonths([a,b,c]);
  assert.deepEqual(Object.keys(m),['2026-12','2027-01']);assert.deepEqual(cpParse(cpText('137',m['2026-12']),'137'),[b,a]);assert.equal(cpText('137',[a,b]),cpText('137',[b,a]));
 });
 test('Cópia 2 · vazio é arquivo novo; estragado ou de outra pessoa é recusado',()=>{
  assert.deepEqual(cpParse('','137'),[]);assert.equal(cpParse('{"tipo":"sphubs-hist','137'),null);assert.equal(cpParse(cpText('1',[]),'137'),null);assert.equal(cpParse('null','137'),null);
 });
 test('Cópia 3 · consulta: junta os campos, marca o dia em que saiu da lista e tira a marca se voltar',()=>{
  const o={keep:(f,l)=>{const {saiu,...x}=f;return {...x,...l};},all:true,today:'2026-12-30'},um=cpJoin({1:{v:10,nome:'A'},2:{v:20}},{2:{v:25}},{},o).out;
  assert.deepEqual(um,{1:{v:10,nome:'A',saiu:'2026-12-30'},2:{v:25}});assert.deepEqual(cpJoin(um,{1:{v:11},2:{v:25}},{},o).out['1'],{v:11,nome:'A'});
  assert.equal(cpJoin(um,{},{},{...o,today:'2026-12-31'}).out['1'].saiu,'2026-12-30','trocou o dia');
 });
 test('Cópia 4 · o mais novo fica por cima: quem mudou desde a última cópia, e no empate a hora',()=>{
  const A={n:1},B={n:2},C={n:3},base={1:cpHash(A)},j=(f,l,b,o)=>cpJoin(f?{1:f}:{},l?{1:l}:{},b,o);
  assert.deepEqual(j(A,B,base).out['1'],B);assert.deepEqual(j(A,B,base).back,{});
  assert.deepEqual(j(B,A,base).out['1'],B);assert.deepEqual(j(B,A,base).back['1'],B,'mudança do outro computador não voltou');
  const time=x=>x.n;assert.deepEqual(j(B,C,base,{time}).out['1'],C);assert.deepEqual(j(C,B,base,{time}).back['1'],C);
  assert.deepEqual(j(A,null,{}).back['1'],A,'navegador vazio');const saiu=j(A,null,base);assert.deepEqual([saiu.out['1'],saiu.back],[A,{}]);
  const pula=j(B,A,base,{skip:()=>true});assert.deepEqual([pula.out['1'],pula.back,pula.base],[B,{},{}]);
 });
 test('Cópia 5 · cadência: respondeu ganha da tentativa do mesmo dia; tentativa de outro dia ganha dela',()=>{
  const resp={st:'respondeu',fim:'2026-12-20',hist:['2026-12-20'],set:'2026-12-10'},relida={st:'ativa',fim:'',hist:['2026-12-20'],set:'2026-12-29'},nova={...relida,hist:['2026-12-22']};
  assert.ok(cpCadTime(resp)>cpCadTime(relida));assert.ok(cpCadTime(nova)>cpCadTime(resp));
 });
 test('Cópia 6 · arquivo do banco vai e volta; de outra pessoa, de outro assunto ou estragado é recusado',()=>{
  const r={'1:2':{texto:'linha\n"aspas"'},'1:10':{v:1}},t=cpBankText('137','cadencia',r);assert.deepEqual(cpBankParse(t,'137','cadencia'),r);assert.deepEqual(cpBankParse('','137','cadencia'),{});assert.deepEqual(cpBankParse(cpBankText('137','x',{}),'137','x'),{});
  for(const x of [cpBankParse(t,'1','cadencia'),cpBankParse(t,'137','ajustes'),cpBankParse(t.slice(0,-3),'137','cadencia')])assert.equal(x,null);
 });
}

// ---------- Eventos comerciais (0.9.3.0) ----------
{
 const {evBuild,evCheck,EV_SCHEMA}=pure('eventos',['evBuild','evCheck','EV_SCHEMA','EV_TYPES']);
 const ctx={now:Date.UTC(2026,11,20,15,0),version:'0.9.3.0'};
 test('Eventos 1 · id determinístico: a mesma confirmação gera o mesmo id',()=>{
  const x={pipe:'2',opp:'1848',type:'tentativa_realizada',channel:'whatsapp',status:'confirmado_crm',key:'2026-12-20.whatsapp',occurredAt:'2026-12-20T15:00:00.000Z'};
  const a=evBuild(x,ctx),b=evBuild(x,{...ctx,now:ctx.now+60000});
  assert.equal(a.ok,true);assert.equal(a.ev.eventId,b.ev.eventId);assert.equal(a.ev.eventId,'tentativa_realizada:2:1848:2026-12-20.whatsapp');
  assert.equal(a.ev.schemaVersion,EV_SCHEMA);assert.equal(a.ev.cycleId,'2:1848');assert.equal(evCheck(a.ev),'');
 });
 test('Eventos 2 · recusa tipo, ids, chave e status inválidos',()=>{
  const ok={pipe:'1',opp:'22',type:'proposta_enviada',status:'informado_usuario',key:'k'};
  assert.equal(evBuild({...ok,type:'abriu_card'},ctx).why,'tipo');
  assert.equal(evBuild({...ok,opp:'C1'},ctx).why,'ids');
  assert.equal(evBuild({...ok,key:''},ctx).why,'chave');
  assert.equal(evBuild({...ok,status:'talvez'},ctx).why,'status');
 });
 test('Eventos 3 · só campos permitidos; nada de nome, telefone ou documento',()=>{
  const r=evBuild({pipe:'2',opp:'5',type:'contrato_assinado',status:'observado_crm',key:'2829',contractId:'2829',occurredAt:null,nome:'Fulano',phone:'11999999999',cnpj:'00.000.000/0001-00',html:'<b>x</b>'},ctx);
  assert.deepEqual(Object.keys(r.ev).sort(),['confirmationStatus','contractId','cycleId','eventId','eventType','occurredAt','opportunityId','pipelineId','recordedAt','schemaVersion','scriptVersion','source']);
  assert.equal(evCheck({...r.ev,phone:'x'}),'campos');
 });
 test('Eventos 4 · data desconhecida fica nula (não vira a data de hoje)',()=>{
  const r=evBuild({pipe:'2',opp:'5',type:'contrato_assinado',status:'observado_crm',key:'1',occurredAt:null},ctx);
  assert.equal(r.ev.occurredAt,null);assert.equal(r.ev.recordedAt,'2026-12-20T15:00:00.000Z');
  assert.equal(evBuild({pipe:'2',opp:'5',type:'contrato_assinado',status:'observado_crm',key:'1',occurredAt:'ontem'},ctx).ev.occurredAt,null);
 });
 test('Eventos 5 · conferência de qualidade aponta esquema e id incoerentes',()=>{
  const e=evBuild({pipe:'1',opp:'9',type:'cadencia_iniciada',status:'informado_usuario',key:'novo.2026-12-20',cadenceType:'novo',attemptNumber:0},ctx).ev;
  assert.equal(evCheck(e),'');assert.equal(e.attemptNumber,0);assert.equal(e.cadenceType,'novo');
  assert.equal(evCheck({...e,schemaVersion:99}),'esquema');
  assert.equal(evCheck({...e,opportunityId:'10'}),'id');
 });
}

// ---------- Motivos de perda (0.9.4.0) ----------
{
 const {lossClassify,lossIndicators,LOSS_CATS}=pure('perdas',['lossClassify','lossIndicators','LOSS_CATS']);
 const {evBuild,evCheck}=pure('eventos',['evBuild','evCheck']);
 test('Perdas 1 · motivo da lista do CRM vale como está',()=>{
  assert.deepEqual(lossClassify('Preço','',''),{cat:'preco',via:'nativo'});
  assert.deepEqual(lossClassify('Sem retorno','',''),{cat:'sem_retorno',via:'nativo'});
  // Concorrente escolhido com observação sobre preço continua concorrente (o motivo escolhido manda).
  assert.deepEqual(lossClassify('Fechou com concorrente','','falou que achou um preço mais viavel'),{cat:'concorrente',via:'nativo'});
  assert.equal(lossClassify('Duplicidade','','').cat,'duplicidade');
 });
 test('Perdas 2 · "Outro" é classificado pelo texto (casos reais da Renovação)',()=>{
  assert.equal(lossClassify('Outro','EMPRESA BAIXADA NA RECEITA FEDERAL','').cat,'empresa_encerrada');
  assert.equal(lossClassify('Outro','Cliente afirmou que a empresa ja não funcionava mais, consultei o CNPJ e se encontra Baixado.','').cat,'empresa_encerrada');
  assert.equal(lossClassify('Outro','informou que já renovou com outra empresa','').cat,'concorrente');
  assert.equal(lossClassify('Outro','CLIENTE COM LAUDO VÁLIDO VENCENDO SÓ EM 2027','').cat,'sem_necessidade');
  assert.equal(lossClassify('Outro','lixo','').cat,'contato_invalido');
  assert.deepEqual(lossClassify('Outro','renovação de PGR/PCMSO da empresa (contrato encerrado em 10/10)',''),{cat:'outros',via:'texto'});
  assert.deepEqual(lossClassify('Outro','',''),{cat:'nao_identificado',via:'sem_texto'});
  assert.deepEqual(lossClassify('Desistência','','cliente disse que vai deixar para o ano que vem'),{cat:'decisao_adiada',via:'texto'});
  assert.deepEqual(lossClassify('Desistência','',''),{cat:'sem_necessidade',via:'nativo'});
  for(const c of ['empresa_encerrada','concorrente','sem_necessidade','contato_invalido','outros','nao_identificado','decisao_adiada'])assert.ok(LOSS_CATS[c]);
 });
 const now=Date.UTC(2026,11,20,15);
 const ev=(type,opp,pipe,daysAgo,extra={})=>evBuild({type,opp,pipe,status:'confirmado_crm',key:type+daysAgo,occurredAt:new Date(now-daysAgo*864e5).toISOString(),...extra},{now,version:'t'}).ev;
 test('Perdas 3 · evento guarda motivo e categoria, nunca o texto livre',()=>{
  const e=ev('motivo_perda_identificado','10','2',1,{lossReason:'Outro',lossCategory:'empresa_encerrada',lossVia:'texto',amount:398.274,stageName:'Ag. Ass./PAG',other:'EMPRESA X LTDA BAIXADA',notes:'ligar 11 99999-9999'});
  assert.equal(evCheck(e),'');assert.equal(e.amount,398.27);assert.equal(e.lossReason,'Outro');assert.equal(e.stageName,'Ag. Ass./PAG');
  assert.ok(!JSON.stringify(e).includes('LTDA'));assert.ok(!JSON.stringify(e).includes('9999'));
 });
 test('Perdas 4 · indicadores por motivo, funil, período, proposta, cadência e valor potencial',()=>{
  const L=(opp,pipe,d,cat,extra={})=>ev('motivo_perda_identificado',opp,pipe,d,{lossCategory:cat,lossReason:'x',lossVia:'nativo',...extra});
  const list=[
   ev('proposta_enviada','1','1',20),L('1','1',10,'preco',{amount:449.75,stageName:'Negociação'}),
   ev('cadencia_iniciada','2','1',30),L('2','1',5,'sem_retorno',{amount:359}),
   L('3','2',3,'concorrente',{amount:1000}),L('3','2',3,'concorrente',{amount:1000}),// mesma perda lida duas vezes
   L('4','2',2,'duplicidade'),L('5','1',120,'preco'),L('6','2',50,'sem_retorno')
  ];
  const x=lossIndicators(list,{now,days:30});
  assert.equal(x.total,3);assert.equal(x.dup,1);assert.deepEqual([x.p1,x.p2],[2,1]);
  assert.equal(x.cats.preco.total,1);assert.equal(x.cats.concorrente.p2,1);assert.equal(x.cats.sem_retorno.prev,1);assert.equal(x.prevTotal,1);
  assert.equal(x.afterProposal,1);assert.equal(x.noReply,1);assert.equal(x.noReplyCadence,1);assert.equal(x.competitor,1);
  assert.deepEqual(x.stages,{'Negociação':1});assert.deepEqual(x.value,{p1:808.75,p2:1000,n1:2,n2:1});
  assert.equal(lossIndicators(list,{now,days:0}).total,5);
 });
 test('Perdas 5 · agrupadas pelo motivo do botão, com o detalhe do texto à parte',()=>{
  const L=(opp,reason,cat,via)=>ev('motivo_perda_identificado',opp,'1',3,{lossReason:reason,lossCategory:cat,lossVia:via});
  const x=lossIndicators([L('1','Desistência','sem_necessidade','nativo'),L('2','Desistência','empresa_encerrada','texto'),L('3','desistencia','sem_necessidade','nativo'),L('4','Sem orçamento','preco','nativo'),L('5','Preço','preco','nativo'),L('6','Serviço não atendido','outros','nativo'),L('7','Outro','outros','texto'),L('8','Duplicidade','duplicidade','nativo'),ev('cadencia_iniciada','9','1',9),L('9','Sem retorno','sem_retorno','nativo')],{now,days:30});
  assert.deepEqual(x.reasons.map(r=>[r.key,r.total,r.cadence,r.detail]),[['desistencia',3,0,[['empresa_encerrada',1]]],['sem orcamento',1,0,[]],['preco',1,0,[]],['servico nao atendido',1,0,[]],['outro',1,0,[]],['sem retorno',1,1,[]]]);
 });
}
// ---------- Desempenho e funil (0.9.5.0) ----------
{
 const {evBuild,evCheck}=pure('eventos',['evBuild','evCheck']);
 const {dsPeriod,dsTimelineEvents,dsIndicators,DS_STAGES}=pure('desempenho',['dsPeriod','dsTimelineEvents','dsIndicators','DS_STAGES']);
 test('Desempenho 1 · histórico de etapas do CRM vira eventos só com ids e datas',()=>{
  // Formato real da timeline type=system_change (card 2695, 21/12/2026), com textos trocados.
  const items=[
   {id:901,action:'created',title:'Oportunidade criada',description:'EMPRESA X LTDA',event_at:'2026-12-04 07:55:48',old_value:null,new_value:null},
   {id:902,action:'owner_changed',field_name:'owner_id',old_value:'24',new_value:'137',event_at:'2026-12-04 08:00:00'},
   {id:903,action:'stage_changed',title:'Etapa alterada',old_value:'1',new_value:'15',event_at:'2026-12-04 16:22:11',meta:{origin:'kanban_drag'}},
   {id:904,action:'stage_changed',old_value:'15',new_value:'3',event_at:'2026-12-04 16:22:26'},
   {id:905,action:'stage_changed',old_value:'3',new_value:'7',event_at:'2026-12-04 16:44:41',meta:{origin:'close_action'}},
   {action:'stage_changed',old_value:'x',new_value:'abc',event_at:'2026-12-05 10:00:00'},
  ];
  const evs=dsTimelineEvents(items,{pipe:'1',opp:'2695'});
  assert.deepEqual(evs.map(e=>e.type+':'+(e.fromStage||'')+'>'+(e.toStage||'')),['oportunidade_criada:>','etapa_alterada:1>15','etapa_alterada:15>3','etapa_alterada:3>7']);
  const built=evs.map(e=>evBuild(e,{now:Date.now(),version:'t'}).ev);
  for(const e of built)assert.equal(evCheck(e),'');
  assert.equal(built[1].eventId,'etapa_alterada:1:2695:s903');assert.equal(built[1].occurredAt,'2026-12-04 16:22:11');assert.equal(built[1].confirmationStatus,'observado_crm');
  assert.ok(!JSON.stringify(built).match(/LTDA|kanban_drag|Etapa alterada/));
  // Reler o mesmo histórico gera os mesmos ids (o banco recusa a cópia).
  assert.deepEqual(dsTimelineEvents(items,{pipe:'1',opp:'2695'}).map(e=>e.key),evs.map(e=>e.key));
 });
 test('Desempenho 2 · períodos: hoje, ontem, 7 e 30 dias, mês atual e anterior, personalizado',()=>{
  const now=new Date(2026,11,21,13,0).getTime(),D=(y,m,d)=>new Date(y,m,d).getTime();
  assert.deepEqual([dsPeriod('hoje',now).from,dsPeriod('hoje',now).to],[D(2026,11,21),now+1]);
  const o=dsPeriod('ontem',now);assert.deepEqual([o.from,o.to,o.prevFrom],[D(2026,11,20),D(2026,11,21),D(2026,11,19)]);
  assert.equal(dsPeriod('7',now).from,D(2026,11,15));assert.equal(dsPeriod('30',now).from,D(2026,10,22));
  assert.equal(dsPeriod('mes',now).from,D(2026,11,1));
  const a=dsPeriod('mes_anterior',now);assert.deepEqual([a.from,a.to],[D(2026,10,1),D(2026,11,1)]);
  const c=dsPeriod('custom',now,{from:'2026-12-01',to:'2026-12-10'});assert.deepEqual([c.from,c.to,c.prevTo],[D(2026,11,1),D(2026,11,11),D(2026,11,1)]);
  assert.equal(dsPeriod('custom',now,{from:'2026-12-10',to:'2026-12-01'}),null);
 });
 const now=new Date(2026,11,21,12,0).getTime(),day=864e5;
 const at=d=>new Date(now-d*day).toISOString();
 const crm=d=>{const x=new Date(now-d*day),z=n=>String(n).padStart(2,'0');return x.getFullYear()+'-'+z(x.getMonth()+1)+'-'+z(x.getDate())+' '+z(x.getHours())+':'+z(x.getMinutes())+':00';};
 const E=(type,opp,pipe,d,extra={})=>evBuild({type,opp,pipe,status:'confirmado_crm',source:'atendimento',key:type+d+(extra.toStage||''),occurredAt:at(d),...extra},{now,version:'t'}).ev;
 const S=(opp,pipe,d,from,to)=>evBuild({type:'etapa_alterada',opp,pipe,status:'observado_crm',source:'historico_crm',key:'s'+opp+d,occurredAt:crm(d),fromStage:from,toStage:to},{now,version:'t'}).ev;
 const C=(opp,pipe,d)=>evBuild({type:'oportunidade_criada',opp,pipe,status:'observado_crm',source:'historico_crm',key:'c',occurredAt:crm(d)},{now,version:'t'}).ev;
 const list=[
  // A: trabalhado, respondeu, proposta, negociação, ganho.
  C('1','1',10),E('tentativa_realizada','1','1',9),E('resposta_confirmada','1','1',8,{status:'informado_usuario'}),E('proposta_enviada','1','1',7),E('negociacao_iniciada','1','1',6),
  S('1','1',6,'1','5'),S('1','1',4,'5','3'),S('1','1',2,'3','7'),E('venda_ganha','1','1',2,{status:'observado_crm',source:'evento_crm'}),
  // B: cadência sem resposta, perdido em Novo Lead.
  C('2','1',9),E('cadencia_iniciada','2','1',9,{status:'informado_usuario',source:'cadencia'}),E('tentativa_realizada','2','1',8),S('2','1',3,'1','8'),E('oportunidade_perdida','2','1',3),
  // C: proposta, foi para Janela 24h pulando Negociação, segue aberto.
  C('3','1',5),E('tentativa_realizada','3','1',4),E('proposta_enviada','3','1',3),S('3','1',3,'1','15'),
  // E: duplicidade (fica fora das perdas).
  C('5','1',6),S('5','1',5,'1','8'),E('motivo_perda_identificado','5','1',5,{lossCategory:'duplicidade',lossReason:'Duplicidade',lossVia:'nativo'}),
  // D: renovação antiga, mudou de etapa fora do período, sem ação do Gerenciador.
  C('4','2',40),S('4','2',35,'9','10'),
  // F: renovação ganha e reaberta (volta a ficar em andamento).
  C('6','2',20),S('6','2',15,'9','13'),E('venda_ganha','6','2',15,{status:'observado_crm',source:'importacao'}),S('6','2',10,'13','10'),
  // G: criado no período e nunca movido: a etapa atual da lista vale desde a criação.
  C('7','2',4),
 ];
 for(const e of list)assert.equal(evCheck(e),'');
 const per={from:now-30*day,to:now+1,prevFrom:now-60*day,prevTo:now-30*day};
 test('Desempenho 3 · produtividade e funil dos trabalhados por card único, com as contas',()=>{
  const x=dsIndicators([...list,E('tentativa_realizada','1','1',9.5,{key:'extra'})],{...per});
  assert.equal(x.acts.worked.n,3);assert.equal(x.acts.tentativas.n,4);assert.deepEqual(x.acts.tentativas.ids.sort(),['1','2','3']);assert.equal(x.acts.propostas.n,2);
  const c=x.cohort;
  assert.deepEqual([c.worked,c.tried,c.replied,c.proposal,c.negotiation,c.won,c.lost,c.open].map(l=>l.slice().sort().join(',')),['1,2,3','1,2,3','1','1,3','1','1','2','3']);
  const r=c.rates;
  assert.deepEqual([r.tentativaResposta,r.respostaProposta,r.propostaNegociacao,r.propostaGanho,r.negociacaoGanho,r.geral,r.recuperacao].map(q=>q.num+'/'+q.den),['1/3','1/1','1/2','1/2','1/1','1/3','0/1']);
  assert.equal(r.tentativaResposta.pct,33.3);assert.deepEqual(r.propostaGanho.ids,['1']);
  assert.equal(x.reply.n,1);assert.ok(Math.abs(x.reply.days-1.5)<0.01);
  // Proposta não conta como resposta.
  assert.ok(!c.replied.includes('3'));
  assert.equal(dsIndicators(list,{...per,pipe:'2'}).acts.worked.n,0);
 });
 test('Desempenho 4 · funil por etapas do CRM, ganhos e perdas do período, tempos e etapa antes da perda',()=>{
  const x=dsIndicators(list,{...per,current:{'2:7':'11'}});
  const f=x.stages['1'];
  assert.deepEqual(f.born.slice().sort(),['1','2','3','5']);
  assert.deepEqual(f.rows.map(r=>r.name+' '+r.reached.length),['Novo Lead 4','Negociação 2','Janela 24h 2','Quente 1','AG. ASS./PAG 1']);
  assert.deepEqual([f.won,f.lost,f.open],[['1'],['2'],['3']]);
  const neg=f.rows.find(r=>r.stage==='5');assert.deepEqual(neg.entered,['1']);assert.equal(neg.stayN,1);assert.ok(Math.abs(neg.stayDays-2)<0.01);
  const r=x.stages['2'];
  assert.deepEqual(r.born.slice().sort(),['6','7']);assert.deepEqual(r.open.slice().sort(),['6','7']);
  assert.deepEqual(r.rows.map(q=>q.reached.length),[2,2,2,1]);// G está em Quente desde a criação; F ganhou (conta todas) e foi reaberto
  assert.deepEqual(r.rows.find(q=>q.stage==='10').entered,['6']);// D entrou em Negociação fora do período
  const k=x.closes;
  assert.deepEqual([k.won,k.lost],[['1'],['2']]);assert.equal(k.winRate.num+'/'+k.winRate.den,'1/2');
  assert.ok(Math.abs(k.daysToWin-8)<0.01);assert.ok(Math.abs(k.daysToLoss-6)<0.01);
  assert.deepEqual(k.lostStage,{'Com. · Novo Lead':['2']});
  assert.deepEqual(Object.keys(DS_STAGES),['1','2']);
 });
 test('Desempenho 5 · período antes da coleta fica marcado como parcial',()=>{
  assert.equal(dsIndicators(list,{...per,since:now-5*day}).partial,true);
  assert.equal(dsIndicators(list,{...per,since:now-40*day}).partial,false);
  assert.equal(dsIndicators([],{...per}).acts.worked.n,0);
 });
}
// ---------- Lote em um botão (0.9.7.0) ----------
{
const {rbFaultKind,rbReply,rbJobValid,dueOwnersFrom}=pure('rbRules',['rbFaultKind','rbReply','rbJobValid','dueOwnersFrom']);
const {rbServerState}=pure('activityProof',['rbServerState']);
test('Lote 1 · falha de sessão recarrega, demora espera, dado do card pula',()=>{
 for(const status of [401,403,419])assert.equal(rbFaultKind('x',{status}),'reload');
 assert.equal(rbFaultKind('HTTP 403. Acesso recusado nesta consulta. Confira suas permissões no CRM.'),'reload');
 assert.equal(rbFaultKind('Falha de leitura no CRM. Código 503.'),'wait');
 assert.equal(rbFaultKind('O CRM demorou para responder.',{transient:true}),'wait');
 assert.equal(rbFaultKind('Card fora da sua carteira aberta.'),'card');
});
test('Lote 2 · resposta do envio direto: só success true com 2xx vale',()=>{
 assert.equal(rbReply(200,{success:true}),'ok');assert.equal(rbReply(200,{success:false}),'refused');
 for(const s of [401,403,419])assert.equal(rbReply(s,{success:true}),'reload');
 for(const [s,j] of [[200,null],[200,{}],[500,{success:false}],[429,null],[0,null]])assert.equal(rbReply(s,j),'lost');
 // O CRM respondeu que não aceita: é recusa, não resposta perdida (0.12.0.0).
 for(const s of [400,404,405,409,422])for(const j of [{success:false,message:'x'},{},null])assert.equal(rbReply(s,j),'refused');
});
test('Lote 5 · responsável pela consulta em bloco: seu, de outro, não informado e resposta vazia',()=>{
 const r=dueOwnersFrom(['1','2','3','4'],[{id:1,card:{owner_id:'137'}},{id:2,card:{owner_id:9}},{id:3,card:{}}],'137');
 assert.deepEqual([...r],[['1','mine'],['2','other'],['4','other']]);
 assert.equal(dueOwnersFrom(['1'],[],'137').size,0);assert.throws(()=>dueOwnersFrom(['1'],null,'137'));
});
test('Lote 3 · prazo no servidor: novo, antigo ou desconhecido',()=>{
 const b=due=>({opportunity:{id:9},next_activity:{id:5,owner_id:137,due_at:due+':00'}}),o={opp:'9',key:'5',old:'2026-12-01 09:00',desired:'2026-12-22 09:00',owner:'137'};
 assert.equal(rbServerState(b(o.desired),o),'done');assert.equal(rbServerState(b(o.old),o),'old');assert.equal(rbServerState(b('2026-12-30 10:00'),o),'unknown');
});
test('Lote 4 · fila guardada estragada é ignorada',()=>{
 const j={p:'1',queue:['1'],check:[],opts:{date:'2026-12-22'},total:1,done:0,already:0,skipped:0};
 assert.equal(rbJobValid(j),true);assert.equal(rbJobValid({...j,opts:{...j.opts,cap:'10'},placed:{'1':'2026-12-22'}}),true); // fila pausada antes da 0.10.7.0
 assert.equal(rbJobValid({...j,queue:['1','1']}),false);assert.equal(rbJobValid({...j,p:'3'}),false);assert.equal(rbJobValid(null),false);
});
}
// ---------- Monitor de pagamentos (0.10.1.0) ----------
{
const {monBaseline,monGroups,monLate,monVerdict}=pure('monitor',['monBaseline','monGroups','monLate','monVerdict']);
const pay=(id,client,day,inv,amount=100)=>({id,client,name:'Cliente '+client,day,inv,amount});
const inv=(key,client,date,due,status='pago',amount=100)=>({key,client,name:'Cliente '+client,date,due,status,amount});
test('Monitor 1 · primeira vez só traz os últimos 7 dias como novos',()=>{
 assert.deepEqual(monBaseline([pay('1','5','2026-12-14','a'),pay('2','5','2026-12-15','b'),pay('3','5','2026-12-22','c')],'2026-12-22'),['1']);
});
test('Monitor 2 · pagamento atrasado vem antes do mais recente, mesmo com número menor',()=>{
 const g=monGroups([pay('9','1','2026-12-22','a'),pay('4','2','2026-12-21','b'),pay('3','3','2026-12-21','c')],[inv('a','1','2026-12-22','2026-12-23'),inv('b','2','2026-12-17','2026-12-18')],new Set(['3']));
 assert.deepEqual(g.map(x=>[x.client,x.late]),[['2',3],['1',0]]);
});
test('Monitor 3 · cartão parcelado vira um pagamento só, com a soma certa',()=>{
 const g=monGroups(['1','2','3'].map(k=>pay(k,'7','2026-12-21',k,k==='3'?33.34:33.33)),[],new Set());
 assert.equal(g.length,1);assert.equal(g[0].total,100);assert.deepEqual(g[0].ids,['1','2','3']);
});
test('Monitor 4 · ainda não pagou: vencidas e as de hoje, da mais antiga; futuras e pagas fora',()=>{
 const l=monLate([inv('a','1','2026-12-01','2026-12-22','nao pago'),inv('b','2','2026-11-01','2026-12-18','vencido'),inv('c','2','2026-11-01','2026-11-30','vencido'),inv('d','2','2026-11-01','2027-01-18','nao pago'),inv('e','3','2026-11-01','2026-11-02'),inv('f','4','2026-11-01','2026-11-02','cancelado')],'2026-12-22');
 assert.deepEqual(l.map(x=>[x.client,x.n,x.total,x.due]),[['2',2,200,'2026-11-30'],['1',1,100,'2026-12-22']]);
});
test('Monitor 4b · fatura paga em parte entra pelo que falta; sem o pagamento na lista, pelo valor cheio',()=>{
 const f=(k,v,st='parcialmente pago')=>({...inv(k,'1','2026-12-01','2026-12-10',st),amount:v}),p=(k,v)=>({...pay('9'+k,'1','2026-12-11',k,v)});
 assert.equal(monLate([f('a',300)],'2026-12-22',[p('a',100),p('a',50.5)])[0].total,149.5);assert.equal(monLate([f('a',300)],'2026-12-22')[0].total,300);
 const g=monLate([f('a',300),f('b',80,'vencido')],'2026-12-22',[p('a',100),p('b',10)])[0];assert.deepEqual([g.n,g.total,g.partial],[2,280,true]);
});
test('Monitor 5 · só sai sozinho com Ganho no dia do pagamento ou depois, sem card aberto e contrato assinado',()=>{
 const g={day:'2026-12-21',sold:'2026-12-17'},c=(id,status,won='',created='2026-11-10')=>({id,status,won,created}),v=(cards,ctr='signed',partial=false)=>monVerdict(g,{cards,partial},ctr);
 assert.equal(v([c('1','won','2026-12-22')]).auto,true);
 for(const r of [v([c('1','won','2026-12-22')],'unsigned'),v([c('1','won','2026-12-22')],'none'),v([c('1','won','2026-12-22')],'unknown'),v([c('1','won','2026-12-22')],'signed',true),v([c('1','won','2026-12-22'),c('2','open')]),v([c('1','won','2026-12-20')]),v([c('1','open')]),v([c('1','lost')]),v([])])assert.equal(r.auto,false);
 assert.equal(v([c('1','open')]).text,'Falta marcar Ganho');assert.match(v([c('1','open')],'unsigned').text,/Falta marcar Ganho · contrato não assinado/);
 assert.match(v([c('1','won','2026-12-20')]).text,/já estava em Ganho/);
 assert.match(v([c('1','open','','2026-12-30')]).text,/venda anterior/);
});
}
// ---------- Janela nova, aba Cadência (0.10.0.0) ----------
{
const {jnReadTimeline,jnJobState,jnFreeTime,jnQuietDays,jnLite,jnAdvance,jnListSign,jnSignOf}=pure('janela',['jnReadTimeline','jnJobState','jnFreeTime','jnQuietDays','jnLite','jnAdvance','jnListSign','jnSignOf']);
const cfg={renovacao:{nome:'Renovação sem resposta',passos:[1,2,3,4,5,6]}},h={text:String,dayOf:t=>/feita em 10\/12/.test(t)?'2026-12-10':''};
const it=(i,at,body)=>({kind:'interaction',id:i,activity_id:0,created_at:at+' 10:00:00',body}),ac=(k,due,o={})=>({kind:'activity',activity_id:k,owner_id:137,status:'pending',due_at:due+':00',...o});
const nota=n=>'Retomada '+n+'/6 · Renovação sem resposta · Objetivo.';
test('Janela 1 · tentativa, datas e compromisso pelo histórico',()=>{
 const r=jnReadTimeline([ac(5,'2026-12-22 09:00'),it(3,'2026-12-18',nota(2)),it(2,'2026-12-15',nota(1)),ac(4,'2026-12-18 09:00',{status:'completed',completed_at:'x'})],cfg,'137',h);
 assert.equal(r.n,2);assert.deepEqual(r.days,['2026-12-15','2026-12-18']);assert.equal(r.newer,false);assert.deepEqual(r.pend,[{key:'5',due:'2026-12-22 09:00',mine:true}]);assert.equal(r.base,3);
});
test('Janela 1b · compromisso vencido (status overdue) continua aberto; cancelado não',()=>{
 assert.deepEqual(jnReadTimeline([ac(5,'2026-12-20 09:00',{status:'overdue'}),ac(6,'2026-12-20 09:00',{status:'cancelled'})],cfg,'137',h).pend.map(x=>x.key),['5']);
});
test('Janela 2 · contato mais novo fora da cadência não adota; inclusão usa a data informada',()=>{
 assert.equal(jnReadTimeline([it(4,'2026-12-19','Cliente pediu boleto'),it(3,'2026-12-18',nota(2))],cfg,'137',h).newer,true);
 assert.equal(jnReadTimeline([it(4,'2026-12-19','Cadência · Renovação · ligação feita'),it(3,'2026-12-18',nota(2))],cfg,'137',h).newer,false);
 // Aviso que o próprio CRM escreve quando a data muda: não é um atendimento.
 assert.equal(jnReadTimeline([it(4,'2026-12-19','Tarefa alterada de 22/12/2026 09:00 para 28/12/2026 09:00 pelo sistema.'),it(3,'2026-12-18',nota(2))],cfg,'137',h).newer,false);
 assert.equal(jnReadTimeline([it(3,'2026-12-18',nota(2)+' (tentativa 2 feita em 10/12)')],cfg,'137',h).day,'2026-12-10');
 assert.equal(jnReadTimeline(null,cfg,'137',h).c,'');
});
test('Janela 3 · só dá como gravado o que o servidor mostra',()=>{
 const j={how:'registrar',base:10,note:nota(3),date:'2026-12-24',time:'09:00',key:'5'},s=(inter,pend)=>({inter,pend}),old={key:'5',due:'2026-12-21 09:00'},novo={key:'6',due:'2026-12-24 09:00'};
 assert.equal(jnJobState(j,s([{id:9,text:nota(3)}],[old])),'novo'); // nota antiga igual não conta
 assert.equal(jnJobState(j,s([{id:11,text:nota(3)}],[old,novo])),'concluir');assert.equal(jnJobState(j,s([{id:11,text:nota(3)}],[novo])),'feito');
 assert.equal(jnJobState(j,s([{id:11,text:nota(3)}],[old])),'semdata'); // nota salva sem o compromisso: ele é levado para a data, a nota não repete
 assert.equal(jnJobState({...j,date:'',time:''},s([{id:11,text:nota(3)}],[old])),'feito'); // registro sem próximo contato
 const a={how:'adiar',key:'5',date:'2026-12-24',time:'09:00'};
 assert.equal(jnJobState(a,s([],[old])),'novo');assert.equal(jnJobState(a,s([],[{...old,due:'2026-12-24 09:00'}])),'feito');assert.equal(jnJobState(a,s([],[novo])),'mudou');
});
test('Janela 5 · quem não precisa do histórico',()=>{
 const t=x=>Date.parse(x+'-03:00');assert.equal(jnQuietDays(t('2026-12-23T14:49:00')),8);assert.equal(jnQuietDays(t('2026-12-24T00:01:00')),9);assert.equal(jnQuietDays(t('2027-06-01T00:00:00')),60);
 const lido={p:'1',pend:[{key:'5',due:'2026-12-28 09:00',mine:true}]};assert.equal(jnLite(lido,'1','2026-12-28 09:00',1),null);assert.equal(jnLite({p:'1',pend:[]},'1','',1),null);
 assert.deepEqual(jnLite(lido,'1','2026-12-29 09:00',1).pend,[{key:'',due:'2026-12-29 09:00',mine:true}]);assert.deepEqual(jnLite(undefined,'1','',1).pend,[]);assert.equal(jnLite(undefined,'1','',1).lite,true);assert.equal(jnLite(undefined,'1','',1,'marca').u,'marca');
});
test('Janela 6 · o histórico somado à resposta do CRM é igual ao relido (2.000 históricos sorteados)',()=>{
 let seed=7;const rnd=n=>{seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)%n;},pad=n=>String(n).padStart(2,'0');
 const cfg2={...cfg,proposta:{nome:'Proposta em retorno',passos:[1,2,3]}},textos=n=>['Cliente pediu boleto','Cadência · Renovação · ligação feita','Retomada '+n+'/6 · Renovação sem resposta · Objetivo.','Retomada '+(n%3+1)+'/3 · Proposta em retorno · Objetivo.','Retomada '+n+'/6 · Renovação sem resposta · incluído na cadência (tentativa '+n+' feita em 10/12).'];
 let certos=0,refaz=0;
 for(let t=0;t<2000;t++){
  const items=[];let at=0,num=100;const quando=()=>{at+=1+rnd(400);return '2026-12-'+pad(1+Math.floor(at/1440)%20)+' '+pad(Math.floor(at/60)%24)+':'+pad(at%60);};
  let n=1+rnd(2);
  for(let k=rnd(9);k>0;k--){const q=quando();items.unshift({kind:'interaction',id:++num,created_at:q+':0'+rnd(10),body:textos(n)[rnd(5)]});if(rnd(3))n=Math.min(6,n+1);else if(!rnd(5))n=1;}
  const pend=rnd(3)?[{kind:'activity',activity_id:900,owner_id:137,status:'pending',due_at:'2026-12-24 0'+rnd(9)+':00:00'}]:[];
  if(!rnd(6))pend.push({kind:'activity',activity_id:901,owner_id:24,status:'overdue',due_at:'2026-12-02 08:30:00'});
  const old=jnReadTimeline([...items,...pend],cfg2,'137',h),w={at:'2026-12-23 10:00:07',due:'2027-01-05 09:15'};
  if(rnd(4))Object.assign(w,{inter:++num,note:textos(rnd(3)?Math.min(6,old.n+1):n)[rnd(5)]});
  if(rnd(4)||!w.inter)w.newKey='950';if(pend.length&&rnd(3))w.oldKey='900';
  const depois=[...(w.inter?[{kind:'interaction',id:w.inter,created_at:w.at,body:w.note}]:[]),...(w.newKey?[{kind:'activity',activity_id:950,owner_id:137,status:'pending',due_at:w.due+':00'}]:[]),...items,...pend.map(p=>String(p.activity_id)===w.oldKey?{...p,status:'completed',completed_at:w.at}:p)];
  const {exact,...soma}=jnAdvance(old,w,cfg2,'137',h),lido=jnReadTimeline(depois,cfg2,'137',h);
  if(exact===false){refaz++;const {days:a,...x}=soma,{days:b,...y}=lido;assert.deepEqual(x,y);}else{certos++;assert.deepEqual(soma,lido,JSON.stringify([w,depois]));}
 }
 assert.ok(certos>1500&&refaz>20,certos+' '+refaz);
});
test('Janela 7 · marca da última mudança e assinatura do histórico',()=>{
 const c={updated_at:'2026-12-23 14:49:10',lock_version:3,next_due_at:'2026-12-28 09:00:00'};
 assert.equal(jnListSign(c),jnListSign({...c}));for(const d of [{updated_at:'2026-12-23 14:49:11'},{lock_version:4},{next_due_at:null}])assert.notEqual(jnListSign({...c,...d}),jnListSign(c));
 assert.equal(jnListSign({next_due_at:'2026-12-28 09:00:00'}),'');assert.equal(jnListSign(null),''); // sem a hora da mudança não compara
 // A mesma assinatura da leitura em bloco: quem não mudou não tem o histórico aberto de novo.
 const {blockSign}=pure('bloco',['blockSign']),r=jnReadTimeline([it(3,'2026-12-18',nota(2)),ac(5,'2026-12-22 09:00')],cfg,'137',h);
 assert.equal(jnSignOf(r),blockSign({last_interaction_at:'2026-12-18 10:00:00',next_activity_id:5,next_due_at:'2026-12-22 09:00:00'}));
});
test('Janela 4 · horário livre',()=>{
 const u=new Set(['2026-12-24 09:00','2026-12-24 09:15']);assert.equal(jnFreeTime('2026-12-24',u),'09:30');assert.equal(jnFreeTime('2026-12-24',u,'14:10'),'14:10');assert.equal(jnFreeTime('2026-12-24',u,'09:15'),'09:30');
});
}
{
const {blockCards,blockSign,blockPending,blockSaved}=pure('bloco',['blockCards','blockSign','blockPending','blockSaved']);
const c={id:7,pipeline_id:'2',stage_id:'9',owner_id:'137',status:'open',won_at:null,lost_at:null,next_activity_id:'55',next_due_at:'2026-12-20 09:00:00',last_interaction_at:'2026-12-10 10:00:00'},ctx={opp:'7',p:'2',me:'137'};
const a={kind:'activity',activity_id:55,opportunity_id:7,owner_id:137,status:'overdue',completed_at:null,due_at:'2026-12-20 09:00:00',title:'Retorno'};
test('Bloco 1 · só aceita card pedido e resposta no formato esperado',()=>{
 assert.deepEqual([...blockCards(['7'],[{id:7,card:c},{id:8,card:{id:8}},{id:'7',card:{id:9}}]).keys()],['7']);assert.throws(()=>blockCards(['7'],undefined));
});
test('Bloco 2 · assinatura muda com interação, atividade ou prazo; sem os campos não compara',()=>{
 const s=blockSign(c);assert.ok(s);assert.equal(blockSign({...c,stage_id:'1'}),s);
 for(const d of [{last_interaction_at:'2026-12-11 10:00:00'},{next_activity_id:'56'},{next_due_at:'2026-12-21 09:00:00'},{next_activity_id:null}])assert.notEqual(blockSign({...c,...d}),s);
 assert.equal(blockSign({id:7}),'');assert.equal(blockSign(null),'');
});
test('Bloco 3 · pendência do lote: qualquer diferença cai na leitura completa',()=>{
 assert.deepEqual(blockPending(c,[a],ctx),{key:'55',oldDue:'2026-12-20 09:00',stageId:'9',dueAt:a.due_at,title:'Retorno'});
 for(const d of [{owner_id:'25'},{pipeline_id:'1'},{status:'won'},{won_at:'x'},{next_activity_id:null},{next_due_at:'2026-12-21 09:00:00'},{id:8}])assert.equal(blockPending({...c,...d},[a],ctx),null);
 for(const d of [{owner_id:1},{completed_at:'x'},{status:'completed'},{activity_id:56},{opportunity_id:8}])assert.equal(blockPending(c,[{...a,...d}],ctx),null);
 assert.equal(blockPending(c,[],ctx),null);assert.equal(blockPending(null,[a],ctx),null);
});
test('Bloco 4 · prova do novo prazo',()=>{
 const p={opp:'7',key:'55',desired:'2026-12-20 09:00',me:'137'};assert.equal(blockSaved(c,p),true);
 for(const d of [{key:'56'},{desired:'2026-12-21 09:00'},{desired:''},{key:''},{me:'25'},{opp:'8'}])assert.equal(blockSaved(c,{...p,...d}),false);
 assert.equal(blockSaved(undefined,p),false);
});
}
{
const {sanFromBlock,sanOwnerFields,sanFieldChanged,sanFromReply}=pure('sanDireto',['sanFromBlock','sanOwnerFields','sanFieldChanged','sanFromReply']);
const c={id:7,pipeline_id:'2',stage_id:'9',stage_name:' Contato ',owner_id:'137',status:'open',tags:[{id:11,name:'Caio'},{id:1}],next_activity_id:'55',next_due_at:'2026-12-20 09:00:00'};
test('Saneamento 1 · card do bloco só vale completo, aberto e do funil',()=>{
 assert.deepEqual(sanFromBlock(c,'2','7'),{owner:'137',stage:'9',stageName:'Contato',tags:['1','11'],pendingEvidence:[],agendaKey:'55',slot:'2026-12-20 09:00'});
 assert.equal(sanFromBlock({...c,next_activity_id:null,next_due_at:null},'2','7').slot,'');
 for(const d of [{id:8},{pipeline_id:'1'},{status:'won'},{lost_at:'x'},{tags:undefined},{owner_id:0},{stage_name:''}])assert.equal(sanFromBlock({...c,...d},'2','7'),null);
 assert.equal(sanFromBlock(undefined,'2','7'),null);
});
test('Saneamento 2 · troca de responsável envia o formulário inteiro e só muda o responsável',()=>{
 assert.deepEqual(sanOwnerFields([['title','A'],['amount','1.200,00'],['owner_id','24'],['description','a\nb']],'137',4),[['title','A'],['amount','1.200,00'],['description','a\r\nb'],['owner_id','137'],['lock_version','4']]);
 assert.deepEqual(sanOwnerFields([['title','A']],'137',4),[['title','A'],['owner_id','137'],['lock_version','4']]); // dono inativo: opção desabilitada
 assert.throws(()=>sanOwnerFields([],'137',4));assert.throws(()=>sanOwnerFields([['owner_id','1'],['owner_id','2']],'137',4));
});
test('Saneamento 4 · a resposta só vale como conferência se trouxer o card completo e com o que foi pedido',()=>{
 const campos=Object.fromEntries(['title','amount','source'].map(k=>[k,'x'])),view={owner:'137',stage:'9',stageName:'Contato',tags:['1','2']},live={view,opp:{id:7,...campos},lock:3};
 const card=(o={})=>({id:7,status:'open',owner_id:'137',stage_id:'9',lock_version:4,tags:[{id:1},{id:11}],...campos,...o}),tag={kind:'tag',after:{...view,tags:['1','11']}},r=(c,step=tag)=>sanFromReply(live,step,c,Object.keys(campos));
 assert.deepEqual(r(card()).view.tags,['1','11']);assert.equal(r(card()).lock,4);assert.equal(r(card()).view.stageName,'Contato');
 for(const d of [{id:8},{tags:[{id:1}]},{tags:undefined},{lock_version:undefined},{status:'lost'},{owner_id:'1'},{stage_id:'8'}])assert.equal(r(card(d)),null,JSON.stringify(d));assert.equal(r(null),null);
 // Troca de responsável: além do dono, os outros campos do formulário precisam ter ficado iguais.
 const dono={kind:'owner',after:{...view,owner:'1'}},c=o=>card({owner_id:'1',tags:[{id:1},{id:2}],...o});
 assert.equal(r(c(),dono).view.owner,'1');assert.equal(r(c({title:'outro'}),dono),null);assert.equal(r((({title,...x})=>x)(c()),dono),null);
});
test('Saneamento 3 · percebe campo que mudou junto',()=>{
 const a={title:'A',amount:'1200.00',description:'a\nb',source:null};
 assert.equal(sanFieldChanged(a,{title:'A',amount:1200,description:'a\r\nb',source:''},['title','amount','description','source']),'');
 assert.equal(sanFieldChanged(a,{...a,amount:'0'},['title','amount']),'amount');assert.equal(sanFieldChanged(a,{...a,amount:''},['amount']),'amount');
});
}
// ---------- Perdidos em lote (0.10.5.0) ----------
{
 const {plReason,plBefore,plFields,plState,plFromLoad}=pure('perdidosLote',['plReason','plBefore','plFields','plState','plFromLoad']);
 const R=[['1','Preço'],['4','Sem retorno'],['9','Outro']],lot={reason:'4',other:''},q={k:'201',p:'1',me:'137'};
 const c={id:201,pipeline_id:'1',owner_id:'137',status:'open',won_at:null,lost_at:null,lock_version:'3',stage_id:'1',stage_name:'Novo Lead',last_interaction_at:'2026-12-01 08:00:00',next_activity_id:'9',next_due_at:'2026-12-24 09:00:00',amount:'10.00'};
 test('Perdidos 1 · motivo do card vale mais que o do lote; Outro exige texto',()=>{
  assert.equal(plReason({reason:''},lot,R).id,'4');assert.equal(plReason({reason:'1'},lot,R).name,'Preço');assert.ok(plReason({reason:''},{reason:''},R).error);
  assert.ok(plReason({reason:'9',other:'ab'},lot,R).error);assert.equal(plReason({reason:'9',other:' baixada '},lot,R).other,'baixada');
  assert.equal(plReason({reason:'',other:'x'},{reason:'9',other:'do lote'},R).other,'do lote');assert.equal(plReason({reason:'1',other:'sobra'},lot,R).other,'');
 });
 test('Perdidos 2 · só card aberto e com versão; mudança altera a assinatura',()=>{
  const a=plBefore(c,q);assert.equal(a.lock,'3');assert.equal(a.due,'2026-12-24 09:00');
  assert.equal(a.mine,true);const o=plBefore({...c,owner_id:'24'},q);assert.ok(!o.reason);assert.equal(o.mine,false);assert.equal(o.closer,'24');
  for(const x of [{can_lose:false},{status:'lost'},{lost_at:'2026-12-01'},{pipeline_id:'2'},{id:202},{lock_version:null}])assert.ok(plBefore({...c,...x},q).reason,JSON.stringify(x));
  assert.ok(plBefore(undefined,q).reason);for(const x of [{lock_version:'4'},{last_interaction_at:'2026-12-02 08:00:00'},{next_activity_id:'10'},{stage_id:'5'}])assert.notEqual(plBefore({...c,...x},q).sign,a.sign);
 });
 test('Perdidos 4 · card de outro responsável lido um a um',()=>{
  const {next_activity_id,next_due_at,...o}=c,act=(id,due,x={})=>({kind:'activity',activity_id:id,status:'overdue',due_at:due,completed_at:null,...x});
  const b={opportunity:{...o,owner_id:24},permissions:{mark_lost:true},staff:[{id:24,name:'Thiago'}],timeline:{items:[act(8,'2026-12-20 09:00:00'),act(7,'2026-12-10 09:00:00'),act(6,'2026-12-01 09:00:00',{completed_at:'2026-12-01 10:00:00'})]}};
  const r=plBefore(plFromLoad(b),q);assert.ok(!r.reason);assert.equal(r.due,'2026-12-10 09:00');assert.equal(r.ownerName,'Thiago');assert.equal(r.closer,'24');
  assert.equal(plBefore(plFromLoad({...b,staff:[]}),q).closer,'');assert.ok(plBefore(plFromLoad({...b,permissions:{}}),q).reason);
  assert.ok(plBefore(plFromLoad({...b,timeline:null}),q).reason);
 });
 test('Perdidos 3 · campos do pedido e prova no servidor',()=>{
  const f=plFields({lock:'3',reason:{id:'4',other:''},note:'n',date:'2026-12-22',time:'22:30',owner:'137',cancel:true,key:'k'});assert.equal(f.loss_notes,f.closing_notes);assert.equal(f.cancel_pending_activities,'1');assert.equal(f.lost_date,'2026-12-22');
  const l={...c,status:'lost',lost_at:'2026-12-22 22:30:00',loss_reason_snapshot:'Sem Retorno'},z={k:'201',p:'1',name:'Sem retorno'};
  assert.equal(plState(l,z),'lost');assert.equal(plState({...l,loss_reason_snapshot:'Preço'},z),'reason');assert.equal(plState(c,z),'open');assert.equal(plState({...l,id:9},z),'');assert.equal(plState(null,z),'');
 });
}
// ---------- Filtrar e marcar (0.10.6.0) ----------
{
 const {ffDays,ffPast,ffQuery,ffApplied,ffKeep,ffSnapshot}=pure('filtrar',['ffDays','ffPast','ffQuery','ffApplied','ffKeep','ffSnapshot']);
 const o={tag:'',time:'',days:0,stage:''};
 test('Filtrar 1 · pedido e filtros que o CRM confirma',()=>{
  const q=ffQuery('2','137','11',{...o,tag:'nenhuma',time:'etapa',days:60});assert.deepEqual(q,{pipeline_id:'2',owner_id:'137',tags_none:'1',stage_idle_days:'60'});
  const a={owner_id:137,stage_id:null,stage_idle_days:60,created_days_ago:null,tag_ids:[],tags_none:true};assert.ok(ffApplied(q,a));
  for(const x of [{stage_idle_days:null},{stage_idle_days:30},{owner_id:null},{tags_none:false},{tag_ids:[11]},{stage_id:9}])assert.ok(!ffApplied(q,{...a,...x}),JSON.stringify(x));assert.ok(!ffApplied(q,null));
  const c=ffQuery('2','137','11',{...o,tag:'com',time:'funil',days:15,stage:'9'});assert.equal(c.created_days_ago,'15');assert.ok(ffApplied(c,{...a,stage_id:9,stage_idle_days:null,created_days_ago:15,tag_ids:[11],tags_none:false}));
  assert.deepEqual(ffQuery('1','137','11',{...o,tag:'sem'}),{pipeline_id:'1',owner_id:'137'});
 });
 test('Filtrar 2 · cada card é conferido: dono, aberto e tag',()=>{
  const c={id:'5',owner_id:'137',status:'open',tags:[{id:11}]},k=(x,tag)=>ffKeep({...c,...x},'137','11',{tag});
  assert.ok(k({},''));assert.ok(k({},'com'));assert.ok(!k({},'sem'));assert.ok(!k({},'nenhuma'));
  assert.ok(k({tags:[{id:2}]},'sem'));assert.ok(!k({tags:[{id:2}]},'nenhuma'));assert.ok(k({tags:[]},'nenhuma'));
  for(const x of [{owner_id:'24'},{status:'lost'},{id:'x'}])assert.ok(!k(x,''));assert.throws(()=>k({tags:undefined},'sem'));
 });
 test('Filtrar 5 · intervalo de dias digitado',()=>{
  assert.deepEqual(ffDays('10','15',3650),{days:10,max:15});assert.deepEqual(ffDays('30','',3650),{days:30,max:null});assert.deepEqual(ffDays('','15',3650),{days:0,max:15});assert.deepEqual(ffDays('7','7',3650),{days:7,max:7});
  for(const x of [['',''],['0',''],['15','10'],['-1','5'],['1.5',''],['9999',''],['x','']])assert.ok(ffDays(...x,3650).error,x.join());
  const f={...o,time:'funil',days:10,max:15};assert.equal(ffQuery('1','137','11',f).created_days_ago,'10');assert.equal(ffQuery('1','137','11',ffPast(f)).created_days_ago,'16');
  assert.equal(ffPast({...f,max:null}),null);assert.equal(ffPast({...f,time:''}),null);assert.ok(!('created_days_ago' in ffQuery('1','137','11',{...f,days:0})));
 });
 test('Filtrar 4 · atendente e tag escolhidos',()=>{
  assert.deepEqual(ffQuery('1','137','11',{...o,owner:'136',tag:'t5'}),{pipeline_id:'1','tag_ids[0]':'5'});assert.equal(ffQuery('1','137','11',{...o,owner:'137'}).owner_id,'137');
  const a={owner_id:null,stage_id:null,stage_idle_days:null,created_days_ago:null,tag_ids:[5],tags_none:false},q=ffQuery('1','137','11',{...o,owner:'25',tag:'t5'});assert.ok(ffApplied(q,a));assert.ok(!ffApplied(q,{...a,owner_id:137}));
  const c={id:'5',owner_id:25,status:'open',tags:[{id:5},{id:7}]},k=(x,y)=>ffKeep({...c,...x},'137','11',{tag:'',...y});
  assert.ok(k({},{owner:'25',tag:'t5'}));assert.ok(!k({},{owner:'25',tag:'t4'}));assert.ok(!k({},{owner:'136'}));assert.ok(!k({},{owner:'137'}));assert.ok(!k({},{}));assert.ok(k({},{owner:''}));assert.ok(!k({status:'lost'},{owner:'25'}));
 });
 test('Filtrar 3 · filtro da tela volta como lista de tags',()=>assert.deepEqual(ffSnapshot({owner_id:'137','tag_ids[0]':11,'tag_ids[1]':2,mine:0}),{tag_ids:['11','2'],owner_id:'137',mine:0}));
}

// ---------- Feriado na cadência (0.10.9.0) ----------
{
 const line=re=>{const m=src.match(re);if(!m)throw Error('Trecho não encontrado: '+re);return m[0];};
 const at=today=>new Function('followDate','cadCfg',[
  line(/^function rbAddDays\(.*$/m),line(/^function rbWeekend\(.*$/m),line(/^const RB_HOLIDAYS=.*$/m),line(/^function rbGoodFriday\(.*$/m),line(/^function rbOff\(.*$/m),
  line(/^function quickDay\([\s\S]*?^\}/m),line(/^function cadStepDate\(.*$/m),line(/^function cadNextDate\(.*$/m),
  'return {quickDay,cadStepDate,cadNextDate,rbOff};'].join('\n'))((n,base)=>{const d=base?new Date(base):new Date(today+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);},()=>({renovacao:{passos:[[0],[1],[3],[6],[10],[14]],perdido:17}}));
 test('Feriado 1 · etapa que cai em 25/12 (sexta) vai para segunda, 28/12',()=>{
  const x=at('2026-12-23');assert.equal(x.cadStepDate('renovacao','2026-12-22',2),'2026-12-28');assert.equal(x.cadStepDate('renovacao','2026-12-23',1),'2026-12-24');
 });
 test('Feriado 2 · prazo sugerido e próxima data também pulam o feriado',()=>{
  const x=at('2026-12-24');assert.equal(x.quickDay(1),'2026-12-28');assert.equal(x.cadNextDate({c:'renovacao',start:'2026-12-01',n:1}),'2026-12-28');
  assert.equal(at('2026-12-30').quickDay(2),'2027-01-04');
 });
 test('Feriado 3 · Sexta-feira Santa de doze anos conhecidos; a quinta, a segunda e o Carnaval são dias úteis',()=>{
  const {rbOff,quickDay}=at('2027-03-25');for(const d of ['2024-03-29','2025-04-18','2026-04-03','2027-03-26','2028-04-14','2029-03-30','2030-04-19','2031-04-11','2032-03-26','2033-04-15','2035-03-23','2038-04-23'])assert.equal(rbOff(d),true,d);
  for(const d of ['2027-03-25','2027-03-29','2027-02-08','2027-02-09','2027-05-27','2028-04-13'])assert.equal(rbOff(d),false,d);assert.equal(quickDay(1),'2027-03-29');
 });
 test('Cadência · nota com mais de 90 dias não traz de volta o card que saiu; nota recente traz',()=>{
  const a=src.indexOf('function cadAdoptHistory('),b=src.indexOf('\n}\n',a)+2,puts=[],day=(n)=>{const d=new Date('2027-06-01T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
  const fn=new Function('validDay','cadGet','cadCfg','cadInclusion','cadPut','followDate','cadHistSeen','dm',src.slice(a,b)+'\nreturn cadAdoptHistory;')(v=>/^\d{4}-/.test(v),()=>null,()=>({novo:{passos:[1,2,3]}}),(c,n,d)=>({c,n,start:d,next:day(1)}),(p,k,s)=>puts.push(s),day,new Map(),d=>d);
  assert.equal(fn('1','5',{c:'novo',n:1,day:day(-91)},''),'');assert.equal(puts.length,0);assert.match(fn('1','5',{c:'novo',n:1,day:day(-20)},''),/Reconhecido/);assert.equal(puts.length,1);
 });
}

// ---------- Pedidos que seguram a conferência (0.10.9.0) ----------
test('Conferência · modelos de e-mail lentos não contam como pedido pendente; gravação e leitura do card contam',()=>{
 const on={},jq=()=>({on(ev,fn){on[ev.split('.')[0]]=fn;return this;}});jq.ajaxSettings={};
 const a=src.indexOf('const occInflight=new Set();'),b=src.indexOf('async function centerAjaxIdle(');assert.ok(a>0&&b>a);
 const occIdle=new Function('window','document','fault',src.slice(a,b)+'\nreturn occIdle;')({jQuery:jq},{},()=>{});
 const base='https://crm.test/admin/crm_kanban360/opportunity_center/';
 on.ajaxSend(0,{readyState:1},{url:base+'templates/2331?channel=email'});assert.equal(occIdle(),true);
 for(const u of ['load/2331','complete_activity/2331','save_interaction/2331']){const x={readyState:1};on.ajaxSend(0,x,{url:base+u});assert.equal(occIdle(),false);on.ajaxComplete(0,x);assert.equal(occIdle(),true);}
});

// ---------- Textos rápidos: um pedido só (0.10.10.0) ----------
{
 const {qtKey,qtTransport}=pure('textosRapidos',['qtKey','qtTransport']),O='https://crm.test',U=O+'/admin/crm_kanban360/opportunity_center/';
 test('Textos rápidos 1 · só o GET de templates com canal entra; o resto segue direto',()=>{
  assert.equal(qtKey({url:U+'templates/22?csrf_token_name=a&channel=note'},O),'22:note');assert.equal(qtKey({url:U+'templates/22?channel=note',type:'get'},O),'22:note');
  for(const o of [{url:U+'templates/22?channel=note',type:'POST'},{url:U+'templates/22'},{url:U+'load/22?channel=note'},{url:'https://outro.test/admin/crm_kanban360/opportunity_center/templates/22?channel=note'}])assert.equal(qtKey(o,O),'');
 });
 // Repetidos dividem um pedido, outro canal pede de novo, erro não fica guardado.
 (async()=>{
  const xs=[];let clock=0;const t=qtTransport(O,()=>{const x={open(){},setRequestHeader(){},send(){xs.push(x);},getAllResponseHeaders:()=>'',status:0};return x;},()=>clock);
  const ask=(c='note')=>new Promise(r=>t({url:U+'templates/22?channel='+c,type:'GET'}).send({},(...a)=>r(a)));
  const end=(x,status,body)=>{x.status=status;x.statusText='';x.responseText=body;x.onload();};
  const a=[ask(),ask(),ask()];assert.equal(xs.length,1);end(xs[0],200,'{"success":true}');
  for(const r of await Promise.all(a))assert.deepEqual([r[0],r[2].text],[200,'{"success":true}']);
  await ask();assert.equal(xs.length,1);
  const w=ask('whatsapp');assert.equal(xs.length,2);end(xs[1],500,'');assert.equal((await w)[0],500);
  const w2=ask('whatsapp');assert.equal(xs.length,3);end(xs[2],200,'{"success":false}');await w2;ask('whatsapp');assert.equal(xs.length,4);
  clock=300001;ask();assert.equal(xs.length,5);console.log('textos rápidos: pedidos conferidos');
 })().catch(e=>{console.error(e);process.exit(1);});
}

// ---------- Painel de WhatsApp do card (0.10.11.0) ----------
{
 const {waBootstrap,waDecide}=pure('whatsappPainel',['waBootstrap','waDecide']),O='https://crm.test',B=O+'/admin/crm_kanban360/zpro_attendance/';
 const run=(states,step=150)=>{const m={at:0,open:0,closed:0};for(let i=0,t=1;i<states.length;i++,t+=step){const r=waDecide(m,states[i],t);if(r)return [r,i];}return ['',-1];};
 const S=(open,user,writing)=>({open,user,writing}),rep=(x,n)=>Array(n).fill(x);
 test('WhatsApp 1 · só a consulta inicial entra; mensagens e envio seguem direto',()=>{
  assert.ok(waBootstrap({url:B+'bootstrap/2357?phone='},O));for(const o of [{url:B+'messages/2357'},{url:B+'send/2357',type:'POST'},{url:B+'bootstrap/2357',type:'POST'},{url:'https://outro.test/admin/crm_kanban360/zpro_attendance/bootstrap/1'}])assert.ok(!waBootstrap(o,O));
 });
 test('WhatsApp 2 · painel recolhido descarta; aberto que o Gerenciador recolhe em seguida também',()=>{
  assert.equal(run(rep(S(false,false,false),10))[0],'drop');assert.equal(run([...rep(S(true,false,false),4),...rep(S(false,false,false),10)])[0],'drop');
 });
 test('WhatsApp 3 · painel que fica aberto consulta; aberto por você consulta na hora; gravação segura até acabar',()=>{
  assert.equal(run(rep(S(true,false,false),10))[0],'send');assert.deepEqual(run([S(true,true,false)]),['send',0]);
  assert.deepEqual(run([...rep(S(true,true,true),5),S(true,true,false)]),['send',5]);assert.equal(run(rep(S(true,true,true),700))[0],'send');
 });
}

// ---------- Resposta do CRM como prova da gravação (0.10.12.0) ----------
{
 const {writeReply}=pure('respostaGravacao',['writeReply']);
 const W={kind:'save_interaction',opp:'22',planned:'2026-12-28 09:00',me:'137',oldKey:'50',newKey:'',known:['50']};
 const at=(id,due='2026-12-28 09:00:00')=>({id,opportunity_id:'22',owner_id:'137',due_at:due});
 const S=(o={})=>({success:true,interaction_id:771,activity_id:60,activity:at(60),next_activity:at(50,'2026-12-24 18:00:00'),...o});
 const C={...W,kind:'complete_activity',newKey:'60'},F=(o={})=>({success:true,activity_id:'50',next_activity:at(60),...o});
 const v=(w,j,st=200)=>{const r=writeReply(w,st,j);return r.verdict+':'+r.reason;};
 test('Resposta 1 · registro e conclusão com números e data certos confirmam',()=>{
  assert.deepEqual(writeReply(W,200,S()),{verdict:'confirmed',reason:'confirmed',key:'60'});assert.deepEqual(writeReply(C,200,F()),{verdict:'confirmed',reason:'confirmed',key:'60'});
  assert.equal(v(W,S({activity:undefined})),'confirmed:confirmed');assert.equal(v({...W,oldKey:'',known:[]},S({activity:undefined,next_activity:null})),'unknown:no_date');
 });
 test('Resposta 1b · registro sem próximo contato vale pelo número do registro novo',()=>{
  const L={...W,planned:''};assert.equal(v(L,{success:true,interaction_id:771,activity_id:null}),'confirmed:confirmed');assert.equal(v(L,{success:true}),'unknown:no_interaction_id');assert.equal(v(L,{success:false}),'refused:crm_refused');assert.equal(v(L,{success:true,interaction_id:771,opportunity_id:23}),'unknown:other_card');
 });
 test('Resposta 2 · recusa só quando o CRM diz que não gravou',()=>{
  assert.equal(v(W,{success:false}),'refused:crm_refused');assert.equal(v(W,{success:false,activity_id:60}),'unknown:contradictory');
  for(const st of [400,401,403,404,405,409,419,422,429])assert.equal(v(W,null,st),'refused:http_refused');
 });
 test('Resposta 3 · perdida, incompleta ou de outro card nunca confirma',()=>{
  assert.equal(v(W,null,0),'unknown:connection_lost');assert.equal(v(W,S(),500),'unknown:http_error');assert.equal(v(W,null),'unknown:unreadable');assert.equal(v(W,{}),'unknown:no_success');
  assert.equal(v(W,S({activity_id:null})),'unknown:no_activity_id');assert.equal(v(W,S({activity_id:50})),'unknown:not_new');assert.equal(v(W,S({interaction_id:0})),'unknown:no_interaction_id');
  assert.equal(v(W,S({opportunity_id:23})),'unknown:other_card');assert.equal(v(W,S({activity:at(60,'2026-12-29 09:00:00')})),'unknown:other_date');assert.equal(v(W,S({activity:{...at(60),owner_id:9}})),'unknown:other_owner');
  assert.equal(v(C,F({activity_id:51})),'unknown:other_activity');assert.equal(v(C,F({next_activity:null})),'unknown:next_not_matching');assert.equal(v(C,F({next_activity:at(60,'2026-12-28 10:00')})),'unknown:other_date');
 });
}

// ---------- Interface nova (0.11.0.0) ----------
{
 const {ifTagIds,ifSteps,ifPlaceAt,ifOpensUp}=pure('interface',['ifTagIds','ifSteps','ifPlaceAt','ifOpensUp']);
 const R={me:'137',ownerTag:{137:'11',1:'2',24:'4'}},b=(o={})=>({owner:'137',tags:['1','4'],stage:'1',stageName:'Novo Lead',...o}),kinds=(x,o)=>ifSteps(x,o,R).map(s=>s.kind);
 test('Interface 1 · tag troca só a de responsável e mantém as comerciais',()=>{
  assert.deepEqual(ifTagIds([{id:11},'2',{id:0}]),['11','2']);assert.equal(ifTagIds(undefined),null);
  assert.deepEqual(ifSteps(b(),{tag:'sync'},R).at(-1).after.tags,['1','11']);assert.deepEqual(kinds(b({tags:['1','11']}),{tag:'sync'}),[]);
 });
 test('Interface 2 · quem vem troca de dono primeiro, quem sai por último, de outro não mexe',()=>{
  assert.deepEqual(kinds(b({owner:'24'}),{owner:'137',tag:'sync',stage:'2'}),['owner','tag','stage']);assert.deepEqual(kinds(b(),{owner:'1',tag:'sync'}),['tag','owner']);
  assert.throws(()=>ifSteps(b({owner:'24'}),{tag:'11'},R),/outra pessoa/);assert.throws(()=>ifSteps(b(),{owner:'99',tag:'sync'},R),/Não sei/);
 });
 test('Interface 3 · a janela nunca sai da tela, solta ou encostada, aberta ou recolhida',()=>{
  for(const [W,H] of [[1366,768],[1920,1080],[900,500],[420,640]])for(const x of [-300,0,400,W])for(const y of [-50,0,H/2,H-44,H+200])for(const h of [44,620,760])for(const up of [true,false]){
   const w=Math.min(410,W-16),a=ifPlaceAt({pos:{x,y,up},dock:'right',w,h,bar:44,W,H});assert.ok(a.x>=0&&a.y>=0&&a.x+w<=W&&a.y+a.h<=H,JSON.stringify([W,H,x,y,h,up,a]));}
  assert.equal(ifOpensUp(20,{h:620,bar:44,H:768}),false);assert.equal(ifOpensUp(700,{h:620,bar:44,H:768}),true);
 });
}

// ---------- Registro de falhas (0.12.0.0) ----------
{
 const {faultHint}=pure('falhas',['faultHint']);
 test('Falhas · o código HTTP fica; números de cliente, textos entre aspas e códigos longos saem',()=>{
  assert.equal(faultHint(Error('Falha de leitura no CRM. Código 503.')),'Falha de leitura no CRM. Código 503.');assert.equal(faultHint('O CRM recusou (HTTP 403) o card 20031'),'O CRM recusou (HTTP 403) o card 0');
  assert.equal(faultHint('O campo "MARIA LTDA" mudou em 12 dias'),'O campo … mudou em 0 dias');assert.ok(!/abcdefghij/.test(faultHint('token abcdefghijklmnopqrstuvwxyz0')));assert.equal(faultHint('HTTP 40312'),'HTTP 0');
 });
}

// ---------- Resultados lidos do CRM (0.13.0.0) ----------
{
 const bloco=n=>src.slice(src.indexOf('// <pure:'+n+'>'),src.indexOf('// </pure:'+n+'>'));
 const {rcCard,rcTries,rcPeriod,rcTotals,rcEvents,rcFunnel,rcQuiet,lossIndicators}=new Function(bloco('perdas')+'\n'+bloco('resultados')+'\nreturn {rcCard,rcTries,rcPeriod,rcTotals,rcEvents,rcFunnel,rcQuiet,lossIndicators};')();
 const D=(...a)=>new Date(...a).getTime(),won=(at,v,p='1')=>({p,s:'won',at,v}),lost=(at,r='Desistência',c='sem_necessidade',p='1')=>({p,s:'lost',at,v:100,r,c,via:'nativo'});
 test('Resultados · venda usa a data e o valor final do CRM; sem data, de outra pessoa ou aberta não conta',()=>{
  const c={id:1,pipeline_id:1,owner_id:'137',status:'won',won_at:'2026-12-22 15:30:00',final_amount:'449.67',amount:'359.00',last_interaction_at:'2026-12-22 15:00:00'};
  assert.deepEqual(rcCard(c,'137'),{p:'1',s:'won',at:'2026-12-22 15:30:00',v:449.67,last:'2026-12-22 15:00:00'});assert.equal(rcCard({...c,final_amount:null},'137').v,359);
  for(const x of [{won_at:null},{owner_id:24},{status:'open'},{pipeline_id:9}])assert.equal(rcCard({...c,...x},'137'),null);assert.equal(rcCard(undefined,'137'),null);
  const l=rcCard({...c,status:'lost',lost_at:'2026-12-23 14:14:00',loss_reason_snapshot:'Outro',loss_reason_other:'empresa encerrou as atividades',lost_value:'500'},'137');assert.deepEqual([l.r,l.c,l.via,l.v],['Outro','empresa_encerrada','texto',500]);assert.ok(!JSON.stringify(l).includes('encerrou'),'texto livre não fica guardado');
 });
 test('Resultados · o mês compara com os mesmos dias do mês passado',()=>{
  const a=rcPeriod('mes',D(2026,11,28,16,40));assert.deepEqual([a.from,a.prevFrom,a.prevTo,a.before],[D(2026,11,1),D(2026,10,1),D(2026,10,29),'Até 28 de novembro']);
  const b=rcPeriod('mes',D(2027,2,31,9));assert.deepEqual([b.prevFrom,b.prevTo,b.before],[D(2027,1,1),D(2027,2,1),'Em fevereiro']);const c=rcPeriod('mes',D(2027,0,1,9));assert.deepEqual([c.prevFrom,c.prevTo],[D(2026,11,1),D(2026,11,2)]);
  const d=rcPeriod('30',D(2026,11,28,9));assert.deepEqual([d.from,d.prevFrom,d.prevTo],[D(2026,10,29),D(2026,9,30),D(2026,10,29)]);
 });
 test('Resultados · soma por funil e período; Duplicidade fica fora',()=>{
  const cards={1:won('2026-12-01 00:00:00',10.1),2:won('2026-12-22 10:00:00',20.2),3:won('2026-11-28 23:59:00',5),4:won('2026-11-29 08:00:00',7),5:won('2026-12-02 10:00:00',99,'2'),6:lost('2026-12-23 14:00:00'),7:lost('2026-12-23 14:00:00','Duplicidade','duplicidade')};
  assert.deepEqual(rcTotals(cards,'1',rcPeriod('mes',D(2026,11,28,16))),{won:{n:2,v:30.3},wonPrev:{n:1,v:5},lost:{n:1,v:100},lostPrev:{n:0,v:0}});
 });
 test('Resultados · tentativas vêm das notas, WhatsApp e ligação; nota comum, robô e contato de outra pessoa não contam',()=>{
  const fns={text:x=>x,dayOf:()=>'2026-12-10'},i=(day,body,type='note',created_by=137)=>({kind:'interaction',id:1,created_at:day+' 10:00:00',created_by,type,body});
  const r=rcTries([i('2026-12-23','Retomada 2/6 · Primeiro contato sem resposta · X.'),i('2026-12-20','Retomada 1/6 · Primeiro contato sem resposta · incluído (tentativa 1 feita em 10/12).'),i('2026-12-24','Oi','whatsapp'),i('2026-12-24','Liguei','call'),i('2026-12-25','PDF','proposal'),i('2026-12-26','Nota solta'),i('2026-12-27','Oi','whatsapp',24),{kind:'activity',created_at:'2026-12-27 10:00:00'}],'137',fns);
  assert.deepEqual(r,{d:['2026-12-10','2026-12-23','2026-12-24'],cad:'2026-12-10',pr:['2026-12-25']});assert.deepEqual(rcTries(null,'137',fns),{d:[],cad:'',pr:[]});
 });
 test('Resultados · clientes únicos, sem repetir o que o navegador também anotou, e sem retorno fora da cadência',()=>{
  const cards={1:lost('2026-12-23 14:00:00','Sem retorno','sem_retorno'),2:lost('2026-12-23 14:00:00','Sem retorno','sem_retorno'),3:lost('2026-12-02 14:00:00','Sem retorno','sem_retorno')},tries={1:{p:'1',d:['2026-12-17','2026-12-19'],cad:'2026-12-17',pr:[]},9:{p:'2',d:['2026-12-17'],cad:'',pr:[]}};
  const ev=(k,eventType,occurredAt)=>({opportunityId:k,pipelineId:'1',cycleId:'1:'+k,eventType,occurredAt,recordedAt:occurredAt}),local=[ev('1','tentativa_realizada','2026-12-19T13:00:00.000Z'),ev('5','resposta_confirmada','2026-12-20T13:00:00.000Z'),ev('1','motivo_perda_identificado','2026-12-23 14:00:00'),ev('8','venda_ganha','2026-12-20 10:00:00')];
  const now=D(2026,11,28,16),per=rcPeriod('mes',now),e=rcEvents(cards,tries,local,'1');assert.deepEqual(rcFunnel(e,per),{tried:1,replied:1,proposal:0});assert.deepEqual(rcQuiet(e,per),{total:2,out:1,since:true});assert.equal(lossIndicators(e,{now,days:(now-per.from)/864e5}).reasons[0].total,3);
 });
}

console.log('unit: '+count+' testes aprovados');
