// 0.17.0.0: cópia do histórico numa pasta do computador, que o Google Drive leva para a nuvem. Sem servidor, sem senha e sem nada no CRM.
// A pessoa escolhe a pasta uma vez (o Chrome exige o clique). Depois, só o arquivo do mês que mudou é regravado, 1 minuto após a mudança.
// historico-USUARIO-AAAA-MM.json: o histórico comercial deste navegador, com as respostas marcadas, que o CRM não tem. Ao ligar, o que falta aqui volta da pasta.
// Os outros arquivos são o banco: um registro por card, com o mais novo por cima (cpBanks). Voltam para o navegador a cadência, os resultados dela e os ajustes.
// Clientes, vendas, contatos e pagamentos são para consulta: a fonte continua sendo o CRM. Pedido do Caio em 29/12/2026: estes levam nome de cliente e texto das notas,
// então ficam só na pasta e na memória da aba, nunca no localStorage.
// <pure:copia>
const cpName=(me,month)=>'historico-'+me+'-'+month+'.json';
// Mês de cada registro pela hora em que foi gravado (UTC): não muda com o relógio do computador.
function cpMonths(list){const out={};for(const e of list)(out[e.recordedAt.slice(0,7)]??=[]).push(e);return out;}
// Texto do arquivo → registros íntegros. null = arquivo estragado. Vazio = arquivo que acabou de nascer.
function cpParse(text,me){
 if(!text.trim())return [];let v;try{v=JSON.parse(text);}catch{return null;}
 if(v?.tipo!=='sphubs-historico'||String(v.usuario)!==String(me)||!Array.isArray(v.eventos))return null;
 return v.eventos.filter(e=>typeof e?.eventId==='string'&&typeof e.recordedAt==='string');
}
function cpText(me,list){return JSON.stringify({tipo:'sphubs-historico',usuario:String(me),eventos:[...list].sort((a,b)=>a.eventId<b.eventId?-1:1)}).replaceAll('{"eventId"','\n{"eventId"');}
const cpHash=x=>{const s=JSON.stringify(x);let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return (h>>>0).toString(36)+s.length.toString(36);};
function cpBankParse(text,me,name){
 if(!text.trim())return {};let v;try{v=JSON.parse(text);}catch{return null;}
 return v?.tipo==='sphubs-banco'&&v.assunto===name&&String(v.usuario)===String(me)&&v.registros&&typeof v.registros==='object'&&!Array.isArray(v.registros)?v.registros:null;
}
function cpBankText(me,name,recs){return '{"tipo":"sphubs-banco","assunto":'+JSON.stringify(name)+',"usuario":'+JSON.stringify(String(me))+',"registros":{\n'+Object.keys(recs).sort().map(k=>JSON.stringify(k)+':'+JSON.stringify(recs[k])).join(',\n')+'\n}}';}
// Um registro por card (ou por assunto): o mais novo fica por cima. base = como cada um estava na última cópia deste navegador, para saber quem mudou.
// Só aqui mudou: vale o daqui. Só na pasta mudou (outro computador): vale o da pasta e volta em back. Os dois, ou sem base: vale o de time maior; empate, o daqui.
// keep = consulta (clientes, vendas, contatos): junta os campos, nada volta para o navegador, e o que saiu da lista do CRM fica com o dia. skip = em gravação agora: não mexe.
function cpJoin(file,local,base,{time=()=>'',keep=null,all=false,skip=()=>false,today=''}={}){
 const out={},back={},next={};
 for(const k of new Set([...Object.keys(file),...Object.keys(local)])){
  const f=file[k],l=local[k];
  if(keep){out[k]=!l?all&&!f.saiu?{...f,saiu:today}:f:f?keep(f,l):l;continue;}
  if(skip(k)){out[k]=f||l;continue;}
  const hl=l&&cpHash(l),hf=f&&cpHash(f);
  if(!l){out[k]=f;if(!base[k])back[k]=f;}
  else if(!f||hl===hf)out[k]=l;
  else{const here=base[k]!==hl,there=base[k]!==hf,file=here&&there?time(f)>time(l):there;out[k]=file?f:l;if(file)back[k]=f;}
  next[k]=cpHash(out[k]);
 }
 return {out,back,base:next};
}
// Quando a cadência de um card andou por último. No mesmo dia, encerrada (respondeu, perdido) vem depois da tentativa.
const cpCadTime=s=>[s.fim||'',s.hist?.at(-1)||(s.st==='ativa'?s.set:'')||''].sort().at(-1)+(s.st==='ativa'?'a':'b');
// </pure:copia>
const CP_KEY='sphubs-copia-v1',CP_DB='sphubs-copia-u'+ME_ID,cp={dir:null,perm:'',busy:false,timer:0,seen:{},names:new Map(),notes:new Map()};
function cpMeta(){try{const v=JSON.parse(localStorage.getItem(CP_KEY)||'null');return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch{return {};}}
function cpPut(x){try{localStorage.setItem(CP_KEY,JSON.stringify({...cpMeta(),...x}));}catch{}cpDraw();}
function cpDraw(){if(ifV.tab==='ajustes'&&!ifV.min)ifDraw();}
// O acesso à pasta fica num banco só dele: o Chrome não deixa guardar isso no localStorage.
function cpStore(fn){
 return new Promise((res,rej)=>{
  const q=indexedDB.open(CP_DB,1);q.onupgradeneeded=()=>q.result.createObjectStore('pasta');q.onerror=()=>rej(q.error);
  q.onsuccess=()=>{const db=q.result,t=db.transaction('pasta','readwrite'),r=fn(t.objectStore('pasta'));t.oncomplete=()=>{db.close();res(r?.result);};t.onabort=()=>{db.close();rej(t.error);};};
 });
}
// Contatos registrados nos cards, conforme os históricos são lidos do CRM. Ficam na memória até a próxima cópia.
function cpNote(k,inter){if(!inter?.length)return;const m={...cp.notes.get(k)};for(const x of inter)m[x.id]={em:x.at,texto:String(x.text||'').slice(0,1500)};cp.notes.set(k,m);cpSoon();}
const cpMix=(f,l)=>{const {saiu,...x}=f;return {...x,...l};};
const cpClean=o=>Object.fromEntries(Object.entries(o).filter(([,v])=>v!==undefined&&v!==''));
const CP_SETS=()=>[CAD_CFG_KEY,IF_RET_KEY,PKEY,MON_KEY];
// Assuntos do banco. get devolve null quando ainda não leu tudo do CRM: o arquivo fica como está.
const cpBanks={
 'clientes-abertos':{keep:cpMix,all:true,get(){
  if(!jnRead.complete||jnRead.running)return null;const cards=jnCards(),{tries}=rcData(),out={};
  for(const [k,x] of jnInfo){const c=cards[k]||{};out[k]=cpClean({funil:x.p,nome:x.nome,contato:x.sub,etapa:x.stage,valor:x.valor,tags:x.tags||undefined,compromisso:c.pend?.[0]?.due||x.due,ultimo_contato:c.last,dias_de_contato:tries[k]?.d,mudou:x.u});}
  return out;
 }},
 'vendas-e-perdas':{keep:cpMix,all:true,get(){
  const d=rcData();if(!d.won||!d.lost||rc.running)return null;
  return Object.fromEntries(Object.entries(d.cards).map(([k,c])=>[k,cpClean({funil:c.p,nome:cp.names.get(k)||jnInfo.get(k)?.nome,situacao:c.s==='won'?'ganho':'perdido',em:c.at,valor:c.v,motivo:c.r,categoria:c.c,ultimo_contato:c.last,dias_de_contato:d.tries[k]?.d})]));
 }},
 'contatos-dos-clientes':{keep:(f,l)=>({...f,...l}),get:()=>Object.fromEntries(cp.notes),done(got){for(const k of Object.keys(got))if(cp.notes.get(k)===got[k])cp.notes.delete(k);}},
 'pagamentos-e-faturas':{keep:(f,l)=>l,get(){
  if(!monState.pays||!monState.inv)return null;
  return Object.fromEntries([...monState.pays.map(x=>['pagamento-'+x.id,x]),...monState.inv.map(x=>['fatura-'+x.key,x])]);
 }},
 'cadencia':{time:cpCadTime,skip:k=>jnBusyCard(k.split(':')[1]),get(){const out={};for(const [p,m] of Object.entries(cadAll()))for(const [k,s] of Object.entries(m))out[p+':'+k]=s;return out;},
  put(back){const v={...cadAll()};for(const [k,s] of Object.entries(back)){const [p,n]=k.split(':');v[p]={...v[p],[n]:s};}cadSave(v);jnDraw();}},
 'cadencia-resultados':{time:x=>x.fim||'',get:()=>cadLogAll(),put(back){persistChecked(localStorage,CAD_LOG_KEY,{...cadLogAll(),...back});}},
 'ajustes':{get:()=>Object.fromEntries(CP_SETS().map(k=>[k,localStorage.getItem(k)]).filter(x=>x[1]!==null).map(([k,v])=>[k,{valor:v}])),put(back){
  for(const k of CP_SETS())if(typeof back[k]?.valor==='string')localStorage.setItem(k,back[k].valor);
  const v=read(localStorage,PKEY);profiles={1:checkProfile(v[1],DEFAULTS[1]),2:checkProfile(v[2],DEFAULTS[2])};
 }},
};
const cpAsk=()=>cp.dir.queryPermission({mode:'readwrite'});
async function cpFile(name){try{return await (await cp.dir.getFileHandle(name)).getFile();}catch(e){if(e.name==='NotFoundError')return null;throw e;}}
async function cpReadFile(name){return (await cpFile(name))?.text()??'';}
// Estragado não é apagado: vai para o lado e o arquivo é refeito com o que há aqui.
async function cpAside(name,text){await cpWriteFile(name.replace('.json','-estragado-'+Date.now()+'.json'),text);fault('copia','pasta','estragado','operacional',Error('Arquivo da cópia estragado, guardado à parte.'),{recoverable:true});}
// Um assunto do banco. Sem mudança aqui nem no arquivo, nem abre.
async function cpBank(key,bases){
 const b=cpBanks[key],local=b.get();if(!local)return null;
 const name=key+'-'+ME_ID+'.json',sig=cpHash(local),f=await cpFile(name),old=cp.seen[key];if(old&&b.done&&!Object.keys(local).length)return old.n;if(old&&old.sig===sig&&f&&old.mod===f.lastModified+'|'+f.size)return old.n;
 const text=f?await f.text():'';let file=cpBankParse(text,ME_ID,key);if(!file){await cpAside(name,text);file={};}
 const r=cpJoin(file,local,bases[key]||{},{...b,today:followDate(0)}),n=Object.keys(r.out).length,next=cpBankText(ME_ID,key,r.out),back=Object.keys(r.back).length;
 if(n&&next!==text)await cpWriteFile(name,next);
 if(back)b.put(r.back);if(!b.keep)bases[key]=r.base;b.done?.(local);
 const w=await cpFile(name);cp.seen[key]={sig:back||b.done?'':sig,mod:w?w.lastModified+'|'+w.size:'',n,back};return n;
}
// O Chrome grava num arquivo à parte e só troca no fim: se algo parar no meio, o anterior continua inteiro.
async function cpWriteFile(name,text){const w=await (await cp.dir.getFileHandle(name,{create:true})).createWritable();try{await w.write(text);await w.close();}catch(e){try{await w.abort();}catch{}throw e;}}
// Registros que existem na pasta e faltam aqui. O id decide: nunca duplica nem troca o que já está no navegador.
async function cpImport(list){
 if(!list.length)return 0;const db=await evOpen(),got=[];
 await new Promise((res,rej)=>{
  const t=db.transaction(EV_STORE,'readwrite'),s=t.objectStore(EV_STORE);
  for(const e of list){const q=s.add(e);q.onsuccess=()=>got.push(e);q.onerror=x=>{if(q.error?.name==='ConstraintError'){x.preventDefault();x.stopPropagation();}};}
  t.oncomplete=res;t.onabort=()=>rej(t.error||Error('O histórico não aceitou os registros da pasta.'));
 });
 if(got.length)evMetaPut(m=>{for(const e of got){const d=e.recordedAt.slice(0,10);m.n=(m.n||0)+1;if(!m.since||d<m.since)m.since=d;if(!(m.last>e.recordedAt))m.last=e.recordedAt;m.byType[e.eventType]=(m.byType[e.eventType]||0)+1;}});
 return got.length;
}
// full = acabou de ligar: lê todos os meses da pasta. Senão, só os meses cuja conta mudou desde a última cópia.
async function cpRun(full=false){
 if(!cp.dir||cp.busy)return;cp.busy=true;cpDraw();let back=0;
 try{
  cp.perm=await cpAsk();if(cp.perm!=='granted')return;
  await navigator.locks.request('sphubs-copia-'+ME_ID,async()=>{
   const local=cpMonths(await evAll()),old=full?{}:cpMeta().months||{},done={...old},todo=new Set(Object.keys(local).filter(m=>local[m].length!==old[m]));
   if(full)for await(const name of cp.dir.keys()){const m=/^historico-(\d+)-(\d{4}-\d{2})\.json$/.exec(name);if(m&&m[1]===ME_ID)todo.add(m[2]);}
   for(const m of todo){
    const name=cpName(ME_ID,m),text=await cpReadFile(name);let file=cpParse(text,ME_ID);
    if(!file){await cpAside(name,text);file=[];}
    const have=new Set((local[m]||[]).map(e=>e.eventId)),miss=file.filter(e=>!have.has(e.eventId)&&e.recordedAt.startsWith(m));
    back+=await cpImport(miss.filter(e=>!evCheck(e)));const all=[...(local[m]||[]),...miss],next=cpText(ME_ID,all);if(next!==text)await cpWriteFile(name,next);done[m]=all.length;
   }
   // Cada assunto por si: um que falhe não impede os outros, e a falha aparece no fim.
   const bases=await cpStore(x=>x.get('base'))||{},banks={...cpMeta().banks};let bad=null;
   for(const key of Object.keys(cpBanks))try{const n=await cpBank(key,bases);if(n!==null){banks[key]=n;back+=cp.seen[key].back||0;cp.seen[key].back=0;}}catch(e){bad=e;}
   await cpStore(x=>x.put(bases,'base'));if(bad)throw bad;
   cpPut({months:done,banks,at:Date.now(),n:[...Object.values(done),...Object.values(banks)].reduce((a,b)=>a+b,0),err:''});
  });
  if(back)rc.rev++;
 }catch(e){
  // Pasta apagada, Drive fechado, disco cheio: o histórico do navegador segue inteiro e a próxima tentativa vem sozinha.
  cpPut({err:e.name==='NotFoundError'?'A pasta não foi encontrada. O Google Drive está aberto?':'Não consegui gravar na pasta.'});fault('copia','pasta','gravar','operacional',e,{recoverable:true});cpSoon(3e5);
 }finally{cp.busy=false;cpDraw();}
 return back;
}
// Quem grava a cadência chama isto: nunca pode falhar, nem com o Gerenciador ainda abrindo.
function cpSoon(ms=6e4){try{if(!cp.dir||cp.timer)return;cp.timer=setTimeout(()=>{cp.timer=0;cpRun();},ms);}catch{}}
const cpCan=()=>typeof window.showDirectoryPicker==='function';
async function cpPick(){
 let dir;try{dir=await window.showDirectoryPicker({id:'sphubs-copia',mode:'readwrite'});}catch(e){if(e.name==='AbortError')return;throw e;}
 while(cp.busy)await wait(200);
 await cpStore(s=>{s.clear();return s.put(dir,'dir');});cp.dir=dir;cp.seen={};localStorage.removeItem(CP_KEY);cpPut({name:dir.name});const back=await cpRun(true);
 if(cp.perm==='granted'&&!cpMeta().err)ifSay('Cópia ligada na pasta '+dir.name+'.'+(back?' '+ifS(back,'registro voltou','registros voltaram')+' de lá.':''));
}
async function cpAllow(){cp.perm=await cp.dir.requestPermission({mode:'readwrite'});if(cp.perm==='granted')await cpRun();cpDraw();}
async function cpOff(){await cpStore(s=>s.clear());clearTimeout(cp.timer);Object.assign(cp,{dir:null,perm:'',timer:0});localStorage.removeItem(CP_KEY);ifSay('Cópia desligada. Os arquivos continuam na pasta.');cpDraw();}
// Uma frase para o topo da janela, só quando a cópia parou e precisa da pessoa.
const cpWarn=()=>cp.dir&&!cp.busy&&['prompt','denied'].includes(cp.perm)?'A cópia no Google Drive parou: o Chrome pede a permissão da pasta de novo. Libere em Ajustes.':'';
function cpRows(row){
 const m=cpMeta(),name=cp.dir?.name||'';
 if(!cpCan())return row('Cópia no Google Drive','Este navegador não deixa gravar em pasta. Use o Chrome.',()=>{},'Indisponível');
 if(!cp.dir)return row('Cópia no Google Drive','Guarda clientes, cadência, vendas, perdas e histórico numa pasta sua',cpPick,'Ligar');
 if(cp.perm&&cp.perm!=='granted')row('Cópia no Google Drive','O Chrome pede a permissão da pasta '+name+' de novo. Marque "Permitir em todas as visitas"',cpAllow,'Liberar');
 else row('Cópia no Google Drive',cp.busy?'Copiando…':m.err?m.err+' Tento de novo sozinho.':m.at?'Pasta '+name+'. Última cópia: '+rcClock(m.at)+', '+ifS(m.n,'registro','registros'):'Pasta '+name+'. Primeira cópia em instantes',()=>cpRun(),m.err&&!cp.busy?'Tentar agora':'Copiar agora');
 row('Trocar a pasta da cópia','O que já está na pasta atual continua lá',cpPick);row('Desligar a cópia','Não apaga nada: nem na pasta, nem aqui',cpOff);
}
// Nunca pede permissão sozinho: só confere se ela continua valendo.
if(typeof indexedDB!=='undefined'&&cpCan()&&/\/crm_kanban360\/kanban\/?$/.test(location.pathname))setTimeout(async()=>{
 try{const dir=await cpStore(s=>s.get('dir'));if(!dir||cp.dir)return;cp.dir=dir;cp.perm=await cpAsk();cpDraw();cpSoon(2e4);}catch(e){fault('copia','pasta','abrir','operacional',e,{recoverable:true});}
},0);
