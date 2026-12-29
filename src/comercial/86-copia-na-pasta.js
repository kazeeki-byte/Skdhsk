// 0.15.0.0: cópia do histórico numa pasta do computador, que o Google Drive leva para a nuvem. Sem servidor, sem senha e sem nada no CRM.
// A pessoa escolhe a pasta uma vez (o Chrome exige o clique). Depois, só o arquivo do mês que mudou é regravado, 1 minuto após a mudança.
// historico-USUARIO-AAAA-MM.json: o histórico comercial deste navegador, com as respostas marcadas, que o CRM não tem. Ao ligar, o que falta aqui volta da pasta.
// vendas-e-perdas-USUARIO.json: a cópia do que Resultados leu no CRM. É só para consulta: a fonte continua sendo o CRM.
// Como no histórico, não vão nomes, telefones, documentos nem textos.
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
// Vendas e perdas de agora mais as que já estavam no arquivo. O que sumiu da lista do CRM (reaberto ou apagado) fica, com o dia em que saiu.
function cpSales(old,cards,tries,me,today){
 const o=old?.tipo==='sphubs-vendas'&&String(old.usuario)===String(me)?old:{},out={};
 for(const [k,c] of Object.entries(o.cards||{}))out[k]=cards[k]?null:{...c,saiu:c.saiu||today};
 for(const [k,c] of Object.entries(cards)){const {t,g,...x}=c;out[k]=x;}
 return {tipo:'sphubs-vendas',usuario:String(me),cards:out,contatos:{...o.contatos,...tries}};
}
// </pure:copia>
const CP_KEY='sphubs-copia-v1',CP_DB='sphubs-copia-u'+ME_ID,cp={dir:null,perm:'',busy:false,timer:0,ready:false};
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
const cpAsk=()=>cp.dir.queryPermission({mode:'readwrite'});
async function cpReadFile(name){
 try{return await (await (await cp.dir.getFileHandle(name)).getFile()).text();}catch(e){if(e.name==='NotFoundError')return '';throw e;}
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
    // Estragado não é apagado: vai para o lado e o mês é refeito com o que há aqui.
    if(!file){await cpWriteFile(name.replace('.json','-estragado-'+Date.now()+'.json'),text);fault('copia','pasta','estragado','operacional',Error('Arquivo da cópia estragado, guardado à parte.'),{recoverable:true});file=[];}
    const have=new Set((local[m]||[]).map(e=>e.eventId)),miss=file.filter(e=>!have.has(e.eventId)&&e.recordedAt.startsWith(m));
    back+=await cpImport(miss.filter(e=>!evCheck(e)));const all=[...(local[m]||[]),...miss],next=cpText(ME_ID,all);if(next!==text)await cpWriteFile(name,next);done[m]=all.length;
   }
   const d=rcData();
   if(d.won&&d.lost){
    const name='vendas-e-perdas-'+ME_ID+'.json',text=await cpReadFile(name);let o=null;try{o=JSON.parse(text||'null');}catch{}
    const next=JSON.stringify(cpSales(o,d.cards,d.tries,ME_ID,followDate(0)));if(next!==text)await cpWriteFile(name,next);
   }
   cpPut({months:done,at:Date.now(),n:Object.values(done).reduce((a,b)=>a+b,0),err:''});
  });
  if(back)rc.rev++;
 }catch(e){
  // Pasta apagada, Drive fechado, disco cheio: o histórico do navegador segue inteiro e a próxima tentativa vem sozinha.
  cpPut({err:e.name==='NotFoundError'?'A pasta não foi encontrada. O Google Drive está aberto?':'Não consegui gravar na pasta.'});fault('copia','pasta','gravar','operacional',e,{recoverable:true});cpSoon(3e5);
 }finally{cp.busy=false;cpDraw();}
 return back;
}
function cpSoon(ms=6e4){if(!cp.dir||cp.timer)return;cp.timer=setTimeout(()=>{cp.timer=0;cpRun();},ms);}
const cpCan=()=>typeof window.showDirectoryPicker==='function';
async function cpPick(){
 let dir;try{dir=await window.showDirectoryPicker({id:'sphubs-copia',mode:'readwrite'});}catch(e){if(e.name==='AbortError')return;throw e;}
 while(cp.busy)await wait(200);
 await cpStore(s=>s.put(dir,'dir'));cp.dir=dir;localStorage.removeItem(CP_KEY);cpPut({name:dir.name});const back=await cpRun(true);
 if(cp.perm==='granted'&&!cpMeta().err)ifSay('Cópia ligada na pasta '+dir.name+'.'+(back?' '+ifS(back,'registro voltou','registros voltaram')+' de lá.':''));
}
async function cpAllow(){cp.perm=await cp.dir.requestPermission({mode:'readwrite'});if(cp.perm==='granted')await cpRun();cpDraw();}
async function cpOff(){await cpStore(s=>s.delete('dir'));clearTimeout(cp.timer);Object.assign(cp,{dir:null,perm:'',timer:0});localStorage.removeItem(CP_KEY);ifSay('Cópia desligada. Os arquivos continuam na pasta.');cpDraw();}
// Uma frase para o topo da janela, só quando a cópia parou e precisa da pessoa.
const cpWarn=()=>cp.dir&&!cp.busy&&['prompt','denied'].includes(cp.perm)?'A cópia no Google Drive parou: o Chrome pede a permissão da pasta de novo. Libere em Ajustes.':'';
function cpRows(row){
 const m=cpMeta(),name=cp.dir?.name||'';
 if(!cpCan())return row('Cópia no Google Drive','Este navegador não deixa gravar em pasta. Use o Chrome.',()=>{},'Indisponível');
 if(!cp.dir)return row('Cópia no Google Drive','Guarda seu histórico numa pasta e traz de volta se o navegador perder',cpPick,'Ligar');
 if(cp.perm&&cp.perm!=='granted')row('Cópia no Google Drive','O Chrome pede a permissão da pasta '+name+' de novo. Marque "Permitir em todas as visitas"',cpAllow,'Liberar');
 else row('Cópia no Google Drive',cp.busy?'Copiando…':m.err?m.err+' Tento de novo sozinho.':m.at?'Pasta '+name+'. Última cópia: '+rcClock(m.at)+', '+ifS(m.n,'registro','registros'):'Pasta '+name+'. Primeira cópia em instantes',()=>cpRun(),m.err&&!cp.busy?'Tentar agora':'Copiar agora');
 row('Trocar a pasta da cópia','O que já está na pasta atual continua lá',cpPick);row('Desligar a cópia','Não apaga nada: nem na pasta, nem aqui',cpOff);
}
// Nunca pede permissão sozinho: só confere se ela continua valendo.
if(typeof indexedDB!=='undefined'&&cpCan()&&/\/crm_kanban360\/kanban\/?$/.test(location.pathname))setTimeout(async()=>{
 try{const dir=await cpStore(s=>s.get('dir'));if(!dir||cp.dir)return;cp.dir=dir;cp.perm=await cpAsk();cpDraw();cpSoon(2e4);}catch(e){fault('copia','pasta','abrir','operacional',e,{recoverable:true});}
},0);
