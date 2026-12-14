// SPHubs 0.8.1.0 · script vinculado à planilha. Publicar somente para o proprietário.
const schema={"Cards":["Chave do card","ID do funil","ID da oportunidade","ID do cliente","Etapa","Situação","Responsável relativo","Último contato","Próxima atividade","Histórico conferido em","Atualizado no CRM","Lido em","ID da leitura","Elegibilidade","Motivo","Vencimento de referência","Tipo de documento"],"Documentos":["Chave do documento","Chave do card","Tipo","ID de origem","Vencimento","Fonte da data","Validade verificada em","ID da leitura"],"Contatos":["Chave do evento","Chave do card","Data e hora","Canal","Resultado","ID da leitura"],"Preferencias":["Chave do card","Decisão pessoal","Rever em","Alterado em"],"Leituras":["ID da leitura","ID do funil","Início","Fim","Escopo","Cards lidos","Inseridos","Atualizados","Sem alteração","Pendentes","Resultado"],"Resultados":["ID do evento","Chave do card","Data e hora","ID do funil","Tipo de evento","Resultado","Canal","Vencimento de referência","Dias desde vencimento","Faixa no evento","Origem","ID da leitura","Versão do formato"]};
function configurar(){
 const book=SpreadsheetApp.getActiveSpreadsheet();
 if(!book||book.getOwner().getEmail()!==Session.getEffectiveUser().getEmail())throw Error('Configure pela conta proprietária da planilha.');
 validar_(book);
 PropertiesService.getScriptProperties().setProperties({livro:book.getId(),dono:Session.getEffectiveUser().getEmail()});
}
function livro_(){
 const {livro,dono}=PropertiesService.getScriptProperties().getProperties();
 if(!dono||Session.getActiveUser().getEmail()!==dono)throw Error('Acesso restrito. Confira a conta e execute configurar.');
 return SpreadsheetApp.openById(livro);
}
function validar_(book){
 for(const [tab,head] of Object.entries(schema)){
  const sheet=book.getSheetByName(tab);
  if(!sheet||JSON.stringify(sheet.getRange(1,1,1,head.length).getValues()[0])!==JSON.stringify(head))throw Error('Confira os cabeçalhos de '+tab);
 }
 if(!book.getSheetByName('Regras')||book.getSpreadsheetTimeZone()!=='America/Sao_Paulo')throw Error('Confira Regras e fuso de Brasília.');
}
function doGet(e){
 livro_();
 const nonce=String(e.parameter.n||'');
 if(nonce&&!/^[0-9a-f-]{36}$/.test(nonce))throw Error('Pedido inválido.');
 return HtmlService.createHtmlOutput(`<!doctype html><meta charset="utf-8"><style>body{font:16px system-ui;color:#18324a;max-width:610px;margin:36px auto;padding:18px}button{padding:10px;background:#12665c;color:white;border:none;border-radius:6px}p{line-height:1.6}</style>
 <h2>SPHubs · Sincronização pessoal · 0.8.1.0</h2><p id="info">Aguardando o CRM. Se abriu esta página manualmente, selecione o arquivo da carteira ou baixe a base.</p>
 <button id="ok" disabled>Confirmar operação</button><hr><input type="file" id="file" accept=".json"><button id="down">Baixar base</button>
 <script>
 const crm='https://app.crmsphubs.com.br',nonce='${nonce}',info=document.getElementById('info'),ok=document.getElementById('ok');
 let port,request,timer;
 function expired(){
  request=null;ok.disabled=true;port?.close();port=null;
  info.textContent='Conexão expirada. Volte ao CRM ou selecione o arquivo baixado. Nenhuma operação iniciada.';
 }
 function show(data){
  if(!data||data.v!==1||!['read','sync','delta'].includes(data.mode)||data.mode!=='read'&&(!Array.isArray(data.cards)||!Array.isArray(data.events)))throw Error('arquivo');
  clearTimeout(timer);
  if(port&&data.expires){
   if(Date.now()>=data.expires)return expired();
   timer=setTimeout(expired,data.expires-Date.now());
  }
  request=data;info.textContent=data.mode==='read'?'Consultar a base no Google Drive?':'Funil '+data.p+' · '+data.cards.length+' cards · '+data.events.length+' resultados. Confirme a atualização da planilha.';ok.disabled=false;}
 function run(data,chan){
  if(chan&&data.expires&&Date.now()>=data.expires)return expired();
  clearTimeout(timer);request=null;ok.disabled=true;
  info.textContent='Conferindo a base…';
  google.script.run.withFailureHandler(()=>{info.textContent='Não confirmado. Confira a planilha e a implantação antes de repetir.';if(chan)chan.postMessage({error:true});}).withSuccessHandler(x=>{
   info.textContent='Concluído. '+(data.mode==='read'?'Consulta. ':data.cards.length+' cards neste lote. ')+x.cards.length+' cards únicos na base.';
   if(chan)chan.postMessage(x);
   {const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(x)],{type:'application/json'}));a.download='SPHubs-retorno.json';a.textContent='Salvar retorno para importar no CRM';info.append(' ',a);}
  }).sincronizar(data);
 }
 ok.onclick=()=>run(request,port);
 document.getElementById('down').onclick=()=>run({mode:'read',v:1},null);
 document.getElementById('file').onchange=async e=>{clearTimeout(timer);ok.disabled=true;request=null;port=null;try{show(JSON.parse(await e.target.files[0].text()));if(request.mode==='read')throw Error('arquivo');}catch{request=null;ok.disabled=true;info.textContent='Escolha o lote gerado por Baixar JSON para o Google. O resumo de diagnóstico e o retorno não são lotes.';}};
 if(nonce)timer=setTimeout(expired,85000);
 if(nonce&&window.top.opener){
  const c=new MessageChannel();port=c.port1;port.onmessage=e=>{if(port===c.port1)show(e.data);};
  window.top.opener.postMessage({sphubs:nonce},crm,[c.port2]);
 }
 </script>`).setTitle('SPHubs · Sincronização pessoal');
}
function sincronizar(data){
 const book=livro_(),lock=LockService.getScriptLock();
 lock.waitLock(12000);
 try{
  validar_(book);
  const out=processar_(book,data);
  SpreadsheetApp.flush();
  return out;
 }finally{lock.releaseLock();}
}
function processar_(book,d){
 const day=86400000;
 const serial=v=>v instanceof Date?Date.parse(Utilities.formatDate(v,'America/Sao_Paulo',"yyyy-MM-dd'T'HH:mm:ss")+'Z')/day+25569:v;
 const tables={};
 function table(name){
  if(tables[name])return tables[name];
  const sheet=book.getSheetByName(name),width=schema[name].length,n=sheet.getLastRow()-1;
  const rows=n?sheet.getRange(2,1,n,width).getValues().map(row=>row.map(serial)):[];
  // O Sheets pode interpretar uma chave como 2:2145 como duração. A identidade vem das colunas B e C.
  if(name==='Cards')for(const row of rows){
   if(row.every(x=>x===''))continue;
   const key=String(row[1])+':'+String(row[2]);
   if(!/^[12]:[1-9]\d*$/.test(key)||typeof row[0]==='string'&&row[0]&&row[0]!==key)throw Error('Confira a identidade em Cards.');
   row[0]=key;
  }
  const map=new Map(),writes=new Set();
  rows.forEach((row,i)=>{if(!row[0])return;if(map.has(row[0]))throw Error('Chave repetida em '+name);map.set(row[0],i);});
  const get=k=>rows[map.get(k)];
  function put(row){
   if(row.length!==width||row.some(v=>!(typeof v==='string'&&v.length<=160&&!/^[=+@-]/.test(v)||Number.isFinite(v))))throw Error('Registro inválido em '+name);
   if(!map.has(row[0]))map.set(row[0],rows.length);
   const i=map.get(row[0]);rows[i]=row;writes.add(i);
  }
  function save(){
   if(!writes.size)return;
   if(sheet.getMaxRows()<rows.length+1)sheet.insertRowsAfter(sheet.getMaxRows(),rows.length+1-sheet.getMaxRows());
   const indexes=[...writes].sort((a,b)=>a-b);
   for(let i=0;i<indexes.length;){
    const first=indexes[i++];while(i<indexes.length&&indexes[i]===indexes[i-1]+1)i++;
    const len=indexes[i-1]-first+1;
    const col={Cards:1,Documentos:2,Preferencias:1,Resultados:2,Contatos:2}[name];
    if(col)sheet.getRange(first+2,col,len,1).setNumberFormat('@');
    sheet.getRange(first+2,1,len,width).setValues(rows.slice(first,first+len));
   }
  }
  return tables[name]={rows,get,put,save};
 }
 if(!d||d.v!==1||!['read','sync','delta'].includes(d.mode))throw Error('Formato incompatível.');
 const cards=table('Cards'),prefs=table('Preferencias'),log=table('Leituras');
 const rules=book.getSheetByName('Regras').getRange(2,4,3,1).getValues().flat();
 if(!rules.every(n=>Number.isInteger(n)&&n>=0)||rules.reduce((a,b)=>a+b,0)!==10)throw Error('As vagas devem somar dez.');
 const finish=()=>({v:1,connector:"0.8.1.0",ack:d.mode==='read'?'':d.run,rules,cards:cards.rows.filter(r=>r[0]).map(r=>[r[0],r[3],r[11],r[13],r[15],r[16],r[14],r[5],String(r[16]).match(/Contrato #([0-9]+)/)?.[1]||""]),prefs:prefs.rows.filter(r=>r[0]).map(r=>r.slice(0,4))});
 if(d.mode==='read')return finish();
 const validDate=n=>Number.isFinite(n)&&n>20000&&n<100000;
 const validKey=k=>typeof k==='string'&&/^[12]:[1-9]\d*$/.test(k);
 if(!/^[0-9a-f-]{36}$/.test(d.run)||!['1','2'].includes(d.p)||!validDate(d.at)||![d.cards,d.events,d.prefs].every(x=>Array.isArray(x)&&x.length<=10000))throw Error('Lote inválido.');
 if(log.get(d.run))return finish();
 const docs=table('Documentos'),events=table('Resultados'),contacts=table('Contatos');
 let inserted=0,updated=0,same=0,review=0;
 const seen=new Set();
 for(const c of d.cards){
  if(!validKey(c.key)||c.key[0]!==d.p||seen.has(c.key))throw Error('Card repetido ou inválido.');
  seen.add(c.key);
  const old=cards.get(c.key);
  if(old&&old[11]>d.at){same++;continue;}
  const row=[c.key,d.p,c.key.slice(2),c.client,c.stage,c.state,c.owner,c.last,c.next,c.checked,c.changed,d.at,d.run,c.flag,c.reason,c.date,c.kind];
  if(c.flag==='Revisar')review++;
  const identical=old&&row.every((v,i)=>[9,11,12].includes(i)||String(old[i])===String(v)||
   [7,8,10,15].includes(i)&&Number.isFinite(v)&&Number.isFinite(old[i])&&Math.round(v*86400)===Math.round(old[i]*86400));
  if(!old)inserted++;
  else if(identical){same++;}
  else updated++;
  for(const [kind,k,date] of c.docs){
   if(!validDate(date)||!['Contrato','Laudo'].includes(kind))throw Error('Documento inválido.');
   const key=c.key+':'+kind+':'+(k||'card')+':'+date;
   if(!docs.get(key))docs.put([key,c.key,kind,k,date,'CRM',d.at,d.run]);
  }
  if(d.mode==='delta'&&identical)continue;
  cards.put(row);
 }
 for(const p of d.prefs){
  if(!validKey(p[0])||p[0][0]!==d.p||!['Depois','Fila'].includes(p[1])||!validDate(p[3]))throw Error('Preferência inválida.');
  if(!prefs.get(p[0])||prefs.get(p[0])[3]<p[3])prefs.put(p);
 }
 for(const e of d.events){
  if(!validKey(e.key)||e.key[0]!==d.p||!validDate(e.at)||!['Atendimento','Classificação','Fechamento'].includes(e.type)||!/^([a-f0-9-]{36}|[12]:\d+:(Ganho|Perdido))$/.test(e.id))throw Error('Evento inválido.');
  const date=e.date||cards.get(e.key)?.[15]||'';
  const age=validDate(date)?Math.floor(e.at)-Math.floor(date):'';
  const bucket=age===''?'Sem faixa':age<0?'A vencer':age<=30?'0–30':age<=59?'31–59':age<=120?'60–120':'121+';
  if(!events.get(e.id))events.put([e.id,e.key,e.at,e.key[0],e.type,e.result,e.channel,date,age,bucket,e.source,d.run,1]);
  if(e.type==='Atendimento'&&!contacts.get(e.id))contacts.put([e.id,e.key,e.at,e.channel,e.result,d.run]);
 }
 log.put([d.run,d.p,d.at,serial(new Date()),d.scope,d.cards.length,inserted,updated,same,review,'Processado']);
 for(const t of [cards,docs,prefs,events,contacts])t.save();
 SpreadsheetApp.flush();log.save();
 return finish();
}
// Ação manual no editor da planilha. Sem execução automática pela página de sincronização.
function repararBase(){
 const ui=SpreadsheetApp.getUi();
 if(ui.alert('Reparar a base?','Criar cópias das abas Cards e Documentos e manter a leitura mais recente por funil e oportunidade?',ui.ButtonSet.YES_NO)!==ui.Button.YES)return;
 const book=livro_(),lock=LockService.getScriptLock();
 lock.waitLock(12000);
 try{
  validar_(book);
  const targets=['Cards','Documentos'].map(name=>{
   const sheet=book.getSheetByName(name),n=sheet.getLastRow()-1,width=schema[name].length;
   if(n<1||sheet.getLastColumn()>width)throw Error('Confira a estrutura de '+name);
   const range=sheet.getRange(2,1,n,width);
   if(range.getFormulas().some(row=>row.some(Boolean)))throw Error('Há fórmulas na área de dados de '+name);
   return {sheet,rows:range.getValues(),n,width};
  });
  const [cards,docs]=targets;
  const plan=planejarReparo_(cards.rows,docs.rows);
  const suffix=' backup '+Date.now();
  for(const t of targets)t.sheet.copyTo(book).setName(t.sheet.getName()+suffix);
  SpreadsheetApp.flush();
  const keys=plan.docs.map(k=>[k]);
  docs.sheet.getRange(2,2,keys.length,1).setNumberFormat('@').setValues(keys);
  cards.sheet.getRange(2,1,cards.n,1).setNumberFormat('@');
  cards.sheet.getRange(2,1,plan.cards.length,cards.width).setValues(plan.cards);
  if(cards.n>plan.cards.length)cards.sheet.getRange(2+plan.cards.length,1,cards.n-plan.cards.length,cards.width).clearContent();
  SpreadsheetApp.flush();
  book.toast(plan.cards.length+' cards únicos. Confira as abas de backup.');
 }finally{lock.releaseLock();}
}
function planejarReparo_(rows,docs){
 const map=new Map();
 for(const row of rows){
  const key=row[1]+':'+row[2],stamp=Number(row[11]),old=map.get(key);
  if(!/^[12]:[1-9]\d*$/.test(key)||!Number.isFinite(stamp)||stamp<=0||
     typeof row[0]==='string'&&row[0]!==key||old&&Number(old[11])===stamp)throw Error('Identidade ou data ambígua em Cards.');
  if(!old||Number(old[11])<stamp)map.set(key,[key,...row.slice(1)]);
 }
 const keys=docs.map(row=>{
  const parts=String(row[0]).split(':'),key=parts.slice(0,2).join(':');
  if(!map.has(key)||parts.length!==5||parts[2]!==row[2])throw Error('Documento sem vínculo seguro.');
  return key;
 });
 return {cards:[...map.values()],docs:keys};
}
