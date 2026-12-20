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
console.log('unit: '+count+' testes aprovados');
