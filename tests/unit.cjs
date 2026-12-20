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
}
console.log('unit: '+count+' testes aprovados');
