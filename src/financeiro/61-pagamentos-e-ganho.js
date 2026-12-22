// 0.7.1.0: Pagamentos e contratos no Meu dia. Só leitura completa: as mesmas listagens que as páginas Faturas, Contratos e Clientes
// fazem ao abrir (POST /invoices/table, /contracts/table e /clients/table, todas as páginas) e o GET /load do card para saber o cliente.
// Nada é gravado; nada vai para a memória local (os dados ficam só na memória da aba até recarregar).
const PAY_MAX_CARDS=60,PAY_PAGE=1000,PAY_BACK_DAYS=180;
let payState={busy:false,p:'',at:'',err:'',items:null,note:'',sum:null,late:null};const payClientCache=new Map();
const payNum=s=>{
 const m=norm(s).match(/^R\$ *((?:\d{1,3}(?:\.\d{3})+|\d+)),(\d{2})$/);
 if(!m)return NaN;
 const cents=Number(m[1].replace(/\./g,'')+m[2]);
 return Number.isSafeInteger(cents)?cents/100:NaN;
};
function validDay(day){return typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&dateKey(new Date(day+'T12:00:00'))===day;}
const payDates=s=>(String(s).match(/\b\d{2}\/\d{2}\/\d{4}\b/g)||[]).map(t=>{
 const day=t.slice(6)+'-'+t.slice(3,5)+'-'+t.slice(0,2);
 if(!validDay(day))throw Error('Data financeira inválida. Confira no CRM.');
 return day;
});
function payText(h){
 const text=String(h??'');
 if(!/[<&]/.test(text))return norm(text);
 const t=document.createElement('template');t.innerHTML=text;
 return norm(t.content.textContent);
}
const payCents=v=>Math.round(v*100);
async function readFinancialJSON(url,opts={},scope='batch'){
 const {slowMs,...rest}=opts;
 return traffic.read(()=>performRead(url,rest,scope),scope,slowMs);
}
async function performRead(url,opts,scope){
 const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),opts.timeoutMs||(opts.cache==='no-store'?8000:20000));
 try{
  const response=await fetch(url,{...opts,credentials:'same-origin',redirect:'error',signal:abort.signal,headers:{'X-Requested-With':'XMLHttpRequest'}});
  if(response.ok===false)traffic.failure(response.status,response.headers?.get?.('Retry-After')||'',scope,url,opts.method);
  if(response.status===403){
   if(scope==='proof'&&currentExecution)currentExecution.denied=true;
   throw Error('HTTP 403. Acesso recusado nesta consulta. Confira suas permissões no CRM.');
  }
  if([401,419].includes(response.status))throw Error(traffic.reloadText());
  if(response.redirected)throw Error('Sessão expirada. Entre de novo e recarregue a página (F5).');
  if(!response.ok)throw Object.assign(Error('Falha de leitura no CRM. Código '+response.status+'.'),{transient:[500,502,504].includes(response.status)});
  const data=await response.json();
  if(!data||data.error||data.success===false){traffic.failure(6,'',scope);throw Error('Leitura recusada. Confira sua sessão e recarregue a página.');}
  return data;
 }catch(e){
  if(['AbortError','SyntaxError','TypeError'].includes(e.name))traffic.failure(({AbortError:3,SyntaxError:5,TypeError:4})[e.name],'',scope);
  if(e.name==='AbortError')throw Object.assign(Error('O CRM demorou para responder. Atualize a leitura manualmente.'),{transient:true});
  if(e.name==='SyntaxError'||e.name==='TypeError')throw Object.assign(Error('Falha de rede ou sessão expirada. Confira a conexão e recarregue a página.'),{transient:e.name==='TypeError'});
  throw e;
 }finally{clearTimeout(timer);}
}
function payRowKey(path,html,cells,row){
 const kind=path.split('/')[0];
 if(kind==='contracts')return id(cells[0]);
 if(kind==='clients')return payClientOf(html)||id(cells[1]);
 if(kind==='invoices'){
  const m=html.match(/\/invoices\/(?:invoice|list_invoices|view)\/(\d+)\b/);
  return m?.[1]||String(row.DT_RowId||'')||cells.find(s=>/^(?:FAT|INV|FT)[\s#.-]*\d+/i.test(s))||cells[0]||cells[1];
 }
 return cells[0];
}
function requireClient(html,filter){
 const list=[...new Set((html.match(/clients\/client\/\d+/g)||[]).map(payClientOf))];
 if(list.length>1||filter&&list.length&&list[0]!==filter)throw Error('Vínculo financeiro divergente. Confira na ficha do cliente.');
 const k=list[0]||filter;
 if(!id(k)||k==='0')throw Error('Registro sem código de cliente. Confira a listagem no CRM.');
 return k;
}
function payProgress(message){if(payState.busy){payState.note=message;payUI.status.textContent=' '+message;}}


const payMoney=v=>Number.isFinite(v)?'R$ '+v.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
async function payTablePage(path,ncols,start,scope){
 const c=window.csrfData;if(!c?.token_name||!c.hash)throw Error('Token do CRM não encontrado. Recarregue a página.');
 const b=new URLSearchParams({draw:'1',start:String(start),length:String(PAY_PAGE),'search[value]':'','search[regex]':'false','order[0][column]':'0','order[0][dir]':'desc'});
 for(let i=0;i<ncols;i++){b.set(`columns[${i}][data]`,String(i));b.set(`columns[${i}][searchable]`,'true');b.set(`columns[${i}][orderable]`,'true');}
 b.set(c.token_name,c.hash);
 const j=await readFinancialJSON('/admin/'+path,{method:'POST',body:b},scope);
 const rows=j.aaData??j.data,count=j.iTotalDisplayRecords??j.recordsFiltered??j.iTotalRecords??j.recordsTotal;
 if(j.iTotalDisplayRecords!=null&&j.recordsFiltered!=null&&+j.iTotalDisplayRecords!==+j.recordsFiltered)throw Error('Totais da listagem divergentes.');
 if(!Array.isArray(rows)||!/^\d+$/.test(String(count))||!Number.isSafeInteger(+count)||+count>20*PAY_PAGE)throw Error('Total da listagem não confirmado. Confira no CRM.');
 if(rows.length!==Math.min(PAY_PAGE,+count-start))throw Error('Página financeira incompleta. Atualize a leitura.');
 return {total:+count,rows:rows.map(row=>{
  if(!row||typeof row!=='object')throw Error('Formato de linha alterado.');
  const keys=Object.keys(row).filter(k=>/^\d+$/.test(k));
  if(keys.length!==ncols||keys.some((k,i)=>String(i)!==k))throw Error('As colunas da listagem mudaram. Conferência financeira suspensa.');
  const raw=keys.map(k=>row[k]),html=raw.join(' '),cells=raw.map(payText),key=payRowKey(path,html,cells,row);
  if(path==='clients/table'){
   const t=document.createElement('template');t.innerHTML=String(raw[2]??'');
   t.content.querySelectorAll('.row-options,.dropdown-menu,button,script,style').forEach(e=>e.remove());
   cells[2]=norm(t.content.textContent).replace(/Ver\s*\|\s*Contatos\s*\|\s*(?:DELETE|Excluir)\s*$/i,'').trim();
  }
  if(!key||key==='0')throw Error('Registro financeiro sem identificação única.');
  return {html,cells,key};
 })};



}
// Leitura completa: página por página até o total que o próprio CRM informa (limite de segurança de 20 páginas).
async function payTable(path,ncols,label,scope='finance'){
 const out=[],seen=new Set();let total=null;
 for(let start=0;total===null||start<total;start+=PAY_PAGE){
  payProgress('Lendo '+label+'… '+out.length+(total!==null?' de '+total:''));
  const page=await payTablePage(path,ncols,start,scope);
  if(total!==null&&total!==page.total)throw Error('A lista de '+label+' mudou durante a leitura.');
  total=page.total;
  for(const row of page.rows){
   if(seen.has(row.key))throw Error('Registro repetido na lista de '+label+'. Atualize a leitura.');
   seen.add(row.key);out.push(row);
  }
 }
 if(out.length!==total)throw Error('Leitura incompleta de '+label+'.');
 return out;




}
const payClientOf=html=>(String(html).match(/clients\/client\/(\d+)/)||[])[1]||'';
async function payInvoices(cid='',scope='finance'){
 return (await payTable('invoices/table'+(cid?'/'+cid:''),11,'faturas',scope)).map(({html,cells,key})=>{
  const ds=cells.flatMap(payDates),st=fold(cells[10]);
  if(!/^(pago|nao pago|vencido|parcialmente pago|cancelado|rascunho)$/.test(st))throw Error('Situação de fatura não reconhecida na última coluna. Confira a listagem.');
  const amount=payNum(cells.find(t=>/R\$/.test(t))||'');
  if(!st||!ds.length||!Number.isFinite(amount))throw Error('Valor, data ou situação de fatura não reconhecidos. Confira a listagem no CRM.');
  const client=requireClient(html,cid);
  return {key,client,name:monName(html)||'Cliente '+client,amount,date:ds[0],due:ds[ds.length-1],status:st};
 });

}
async function payContracts(cid='',scope='finance'){
 return (await payTable('contracts/table'+(cid?'/'+cid:''),9,'contratos',scope)).map(({html,cells})=>{
  const ds=cells.flatMap(payDates),sig=cells.find(t=>/^(nao )?assinado$/.test(fold(t)));
  const value=payNum(cells.find(t=>/R\$/.test(t))||'');
  if(!id(cells[0])||!ds.length||!Number.isFinite(value))throw Error('Contrato sem número, data ou valor válido. Confira a listagem no CRM.');
  return {id:id(cells[0]),client:requireClient(html,cid),value,start:ds[0],signed:sig?fold(sig)==='assinado':null};
 });

}
// Clientes: guarda só número e nomes (razão social e fantasia), para ligar card sem cliente pelo nome e mostrar quem está vencido.
async function payClients(){
 const m=new Map();
 for(const {html,cells} of await payTable('clients/table',15,'clientes')){const cid=payClientOf(html)||id(cells[1]);if(!cid||m.has(cid)||id(cells[1])&&id(cells[1])!==cid)throw Error('Cliente não identificado de forma única.');m.set(cid,{name:cells[2]||'',alt:cells[12]||''});}
 return m;
}
const payKey=s=>fold(s).replace(/\b(ltda|me|epp|eireli|s\/?a|ss)\b/g,'').replace(/[^a-z0-9]+/g,' ').trim();
async function payCardInfo(cid,stamp){
 if(!id(cid)||String(cid)==='0')throw Error('Card inválido.');
 const k=cid+'|'+stamp,fresh=String(stamp).startsWith('won-'),cached=payClientCache.get(k);
 if(!fresh&&stamp&&cached&&Date.now()-cached.at<300000)return cached.value;
 const j=await readFinancialJSON('/admin/crm_kanban360/opportunity_center/load/'+cid,{},'finance');
 const o=j?.data?.bootstrap?.opportunity;
 if(!o||[o.id,o.opportunity_id,j?.data?.opportunity_id].some(v=>v!=null&&String(v)!==String(cid))||o.pipeline_id!=null&&String(o.pipeline_id)!==activePipeline())throw Error('Identificação do card divergente na leitura do CRM.');



 if(o.renewal_contract_id&&!id(o.renewal_contract_id))throw Error('Contrato de renovação não identificado.');
 // 0.8.4.1: o contrato novo da renovação (rnv_panel.new_contract_id) nunca é tratado como o contrato anterior.
 const nc=id(j?.data?.bootstrap?.rnv_panel?.new_contract_id);
 const v={client:id(o.client_id)&&String(o.client_id)!=='0'?id(o.client_id):'',name:norm(o.header_company_name||o.client_company||o.lead_company),created:/^\d{4}-\d{2}-\d{2}/.test(o.created_at||'')?o.created_at.slice(0,10):'',rc:id(o.renewal_contract_id)&&String(o.renewal_contract_id)!=='0'&&id(o.renewal_contract_id)!==nc?id(o.renewal_contract_id):''};
 if(!validDay(v.created)||v.created>followDate(0))v.created='';
 if(!fresh&&stamp){
  if(payClientCache.size>=120)payClientCache.delete(payClientCache.keys().next().value);
  payClientCache.set(k,{at:Date.now(),value:v});
 }
 return v;
}
function payCandidates(){
 const board=one('#crm360-kanban-board');if(!board)return [];const out=[];
 for(const col of all('.crm360-kanban-column',board)){
  const head=col.querySelector('.crm360-kanban-column-header'),stage=norm(head?.innerText).replace(/\s+\d+\s+neg[oó]cios?.*$/i,'');
  if(!/quente|ass\.|\/\s*pag/.test(fold(stage)))continue;
  for(const c of all('.crm360-kanban-card[data-id]',col)){const cid=id(c.getAttribute('data-id'));if(!cid||c.getAttribute('data-status')!=='open')continue;
   out.push({id:cid,stage,amount:parseFloat(c.getAttribute('data-amount')),stamp:c.getAttribute('data-updated-at')||''});}
 }
 if(new Set(out.map(c=>c.id)).size!==out.length)throw Error('Há cards repetidos no Kanban. Atualize a tela.');return out;
}
// Venda atual = contratos e faturas a partir de 7 dias antes da criação do card (no máximo 180 dias para trás).
// Faturas em aberto mais antigas do mesmo cliente aparecem à parte, como pendência anterior.
function payClassify(card,since,invAll,ctrAll){
 const inv=invAll.filter(x=>x.date>=since),ctr=ctrAll.filter(x=>x.start>=since);
 const older=invAll.filter(x=>x.date<since&&(x.status==='vencido'||x.status==='nao pago'||x.status==='parcialmente pago'));
 const ctrSigned=ctr.filter(x=>x.signed===true),ctrOpen=ctr.filter(x=>x.signed===false),live=inv.filter(x=>x.status!=='cancelado'&&x.status!=='rascunho');
 const paid=live.filter(x=>x.status==='pago'&&x.amount>0&&x.date<=followDate(0)),late=live.filter(x=>x.status==='vencido'),pend=live.filter(x=>x.status!=='pago');
 const sum=a=>a.reduce((s,x)=>s+(x.amount||x.value||0),0),invTotal=sum(live),ctrTotal=sum(ctrSigned.length?ctrSigned:ctrOpen);
 const ref=ctrSigned.length?ctrTotal:live.length?invTotal:ctrOpen.length?ctrTotal:NaN;
 let rank,label,kind='';
 if(!live.length&&!ctr.length){rank=4;label='Sem contrato nem fatura desde '+dm(since);}
 else if(ctr.length>1){rank=0;kind='warn';label='Mais de um contrato no período. Confira o vínculo da venda.';}
 else if(ctr.some(x=>x.signed==null)){rank=0;kind='warn';label='Assinatura não identificada. Confira o contrato.';}
 else if(ctr.some(x=>!id(x.id)||x.id==='0')){rank=0;kind='warn';label='Contrato sem identificação segura.';}
 else if(live.some(x=>!Number.isFinite(x.amount)||!(x.amount>0)||!['pago','nao pago','parcialmente pago','vencido'].includes(x.status))){rank=0;kind='warn';label='Valor ou situação de fatura a conferir.';}
 else if(ctrOpen.length){rank=0;kind='warn';label='Contrato não assinado'+(paid.length?' · há pagamento para conferir':late.length?' · fatura vencida':'');}
 else if(!ctrSigned.length){rank=0;kind='warn';label=paid.length?'Pagamento sem contrato assinado no período':'Fatura sem contrato no período';}
 else if(!Number.isSafeInteger(payCents(ctrTotal))||payCents(ctrTotal)/100!==ctrTotal||!(ctrTotal>0)||live.some(x=>!(x.amount>0)||x.status==='pago'&&x.date>followDate(0))||payCents(invTotal)>payCents(ctrTotal)){rank=0;kind='warn';label='Valores ou datas divergentes. Confira antes de usar Ganho.';}
 else if(!live.length){rank=1;label='Contrato assinado · sem fatura ainda';}
 else if(!paid.length){rank=1;label=late.length?'Pagamento vencido desde '+dm(late.map(x=>x.due).sort()[0]):'Aguardando pagamento · vence '+dm(pend.map(x=>x.due).sort()[0]);kind=late.length?'error':'';}
 else{rank=2;kind='ok';label='Pagamento identificado · '+paid.length+' de '+live.length+' faturas pagas'+(late.length?' · '+late.length+' vencidas':'')+'. Confira o vínculo com o contrato e o encaminhamento da tarefa.';}
 const parts=['Card '+payMoney(card.amount)];
 if(ctr.length)parts.push('Contrato '+payMoney(ctrTotal)+(ctr.some(x=>x.signed==null)?' (assinatura a conferir)':ctrSigned.length?'':' (não assinado)')+(ctr.length>1?' · '+ctr.length+' contratos':''));
 if(live.length)parts.push('Faturas '+payMoney(invTotal)+' ('+live.length+')');
 const warn=[];if(Number.isFinite(ctr.length?ctrTotal:ref)&&Number.isFinite(card.amount)&&payCents(ctr.length?ctrTotal:ref)!==payCents(card.amount))warn.push('valor do card diferente do '+(ctr.length?'contrato':'faturado'));
 if(ctrSigned.length&&live.length&&payCents(ctrTotal)!==payCents(invTotal))warn.push('contrato e faturas não batem');
 if(ctrSigned.length&&live.length&&Number.isFinite(card.amount)&&payCents(card.amount)!==payCents(invTotal))warn.push('valor do card diferente do total faturado');
 if(ctr.length>1)warn.push('cliente com mais de um contrato no período: confira qual é deste card');
 if(older.length)warn.push('cliente tem '+older.length+' fatura'+(older.length>1?'s':'')+' anterior'+(older.length>1?'es':'')+' em aberto ('+payMoney(sum(older))+')');
 return {rank,label,kind,line:parts.join(' · '),warn:warn.join(' · ')};
}

async function payRefresh(){
 if(payState.busy)return;const p=activePipeline();
 if(!DEFAULTS[p]){payState={...payState,err:'Abra o Kanban de um funil.',items:null};dayRender();return;}
 if(scanning||busy||followRunning||quickRunning||resultRunning)throw Error('Aguarde a operação atual.');
 payState={busy:true,p,at:'',err:'',items:null,note:'Lendo…',sum:null,late:null};dayRender();
  const job=payState;
  const checkJob=()=>{if(payState!==job||activePipeline()!==p)throw Error('Funil alterado. Atualize a leitura do funil atual.');};
 try{
  const inv=await payInvoices();checkJob();const ctr=await payContracts();checkJob();const cli=await payClients();checkJob();
  const by=(a,k)=>{const m=new Map();for(const x of a)(m.get(x[k])||m.set(x[k],[]).get(x[k])).push(x);return m;},invBy=by(inv,'client'),ctrBy=by(ctr,'client');
  const byName=new Map();for(const [cid,c] of cli)for(const n of [c.name,c.alt]){const k=payKey(n);if(k.length<4)continue;byName.set(k,byName.has(k)&&byName.get(k)!==cid?'':cid);}
  const tot=st=>{const a=inv.filter(x=>x.status===st);return {n:a.length,v:a.reduce((s,x)=>s+x.amount,0)};};
  const sum={paid:tot('pago'),open:tot('nao pago'),late:tot('vencido'),inv:inv.length,ctr:ctr.length,unsigned:ctr.filter(x=>x.signed===false).length,cli:cli.size};
  const late=[...by(inv.filter(x=>x.status==='vencido'),'client')].map(([cid,a])=>({cid,name:cli.get(cid)?.name||'Cliente '+cid,v:a.reduce((s,x)=>s+x.amount,0),n:a.length,due:a.map(x=>x.due).sort()[0]})).sort((a,b)=>a.due.localeCompare(b.due));
  const cards=payCandidates(),items=[],cache=new Map();let n=0;
  const list=cards.slice(0,PAY_MAX_CARDS),infos=new Array(list.length);let next=0;
  let failed=false;
  const worker=async()=>{
   try{
    while(!failed&&next<list.length){
     checkJob();const i=next++;
     infos[i]=await payCardInfo(list[i].id,list[i].stamp);
     if(failed)return;
     checkJob();payProgress('Lendo cards… '+(++n)+' de '+list.length);
    }
   }catch(e){failed=true;throw e;}
  };
  await worker();checkJob();
  list.forEach((c,i)=>{const info=infos[i];let cid=info.client,byNameHit=false;
   if(!cid&&info.name){const hit=byName.get(payKey(info.name));if(hit){cid=hit;byNameHit=true;}}
   if(byNameHit||!cid||!info.created){
    items.push({...c,rank:3,kind:'warn',label:!info.client?'Card sem cliente vinculado':'Data de criação não confirmada',line:'Card '+payMoney(c.amount),warn:byNameHit?'Coincidência de nome. Confira o vínculo no CRM. Nenhum pagamento atribuído.':'Confira os dados do card no CRM.'});return;
   }
   const raw={client:cid,created:info.created,rc:info.rc,stamp:c.stamp,inv:invBy.get(cid)||[],ctr:ctrBy.get(cid)||[]};
   const {result:x,contract}=saleAssessment(c,info,raw.inv,raw.ctr);
   cache.set(c.id,{...raw,signed:contract?.signed});
   items.push({...c,...x});});
  items.sort((a,b)=>b.rank===2&&a.rank!==2?1:a.rank===2&&b.rank!==2?-1:a.rank-b.rank);

  payState={busy:false,p,at:new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}),err:'',items,sum,late,cache,day:followDate(0),readAt:Date.now(),note:cards.length>PAY_MAX_CARDS?'Mostrando os primeiros '+PAY_MAX_CARDS+' cards.':''};
 }catch(e){payState={busy:false,p,at:'',failedAt:Date.now(),err:e.message+' Use Atualizar pagamentos para tentar novamente.',items:null,note:'',sum:null,late:null};}
 finally{payState.busy=false;dayRender();}
}
// 0.7.2.0: Ganho pelo valor do contrato. O gerenciador só abre o formulário de Ganho do próprio CRM e preenche "Valor final"
// com o valor integral do contrato assinado (parcelado conta inteiro). Data, responsável e o Salvar ficam com você, no CRM.
// A prévia identifica o cliente. Ao confirmar o Ganho, todos os valores são consultados novamente.


async function payClientData(cid){const inv=await payInvoices(cid),ctr=await payContracts(cid);return {inv,ctr,at:Date.now()};}




// Mesma avaliação para Pagamentos e Ganho. A prévia pode usar a leitura recente do funil.
// A confirmação sempre relê o cliente e compara também o valor do card.
function saleSince(info){const floor=followDate(-PAY_BACK_DAYS),first=followDate(-7,new Date(info.created+'T12:00:00'));return first<floor?floor:first;}
// O contrato anterior da renovação começou antes do card. Contrato iniciado na criação do card ou depois é a venda nova.
const saleClientContracts=(info,ctrAll)=>ctrAll.filter(v=>v.client===info.client&&!(v.id===info.rc&&v.start<info.created));
const saleContracts=(info,ctrAll)=>saleClientContracts(info,ctrAll).filter(v=>v.start>=saleSince(info));
function saleAssessment(card,info,invAll,ctrAll){
 const since=saleSince(info);
 const invoices=invAll.filter(v=>v.client===info.client);
 const contracts=saleClientContracts(info,ctrAll);
 const result=payClassify(card,since,invoices,contracts);
 const active=saleContracts(info,ctrAll);
 const inv=invoices.filter(v=>v.date>=since&&!['cancelado','rascunho'].includes(v.status));
 const contract=active.length===1?active[0]:null;
 return {result,contract,inv};
}
function recentPayment(p,k){
 const age=Date.now()-payState.readAt;
 if(payState.busy||payState.err||payState.p!==p||!(age>=0&&age<600000)||payState.day!==followDate(0))return null;
 const hit=payState.cache?.get(k);
 if(!hit)return null;
 const card=liveCard({id:k})?.closest('.crm360-card');
 if(!card||card.dataset.updatedAt!==hit.stamp||!hit.stamp)return null;
 return {...hit,age};
}
async function wonPreview(ctx,force=false){
 const {r,p}=ctx,info=await payCardInfo(r.id,'won-'+Date.now());
 if(!info.created||!validDay(info.created)||info.created>followDate(0))return {p,id:r.id,ok:false,text:'Data de criação não confirmada. Confira o card no CRM.'};
 if(!info.client)return {p,id:r.id,ok:false,text:'Card sem cliente vinculado no CRM. Use o Ganho do próprio CRM.'};
 const hit=force?null:recentPayment(p,r.id);
 const cache=hit&&hit.client===info.client&&hit.created===info.created&&hit.rc===info.rc?hit:null;
 const raw=cache||await payClientData(info.client);
 const amount=parseFloat(liveCard(r)?.closest('.crm360-card')?.dataset.amount);
 const {result,contract,inv}=saleAssessment({amount},info,raw.inv,raw.ctr);
 const prefix=cache?'Pagamentos · leitura de '+Math.floor(cache.age/60000)+' min atrás. ':'';
 const summary=prefix+result.label+' · '+result.line+'. '+(result.warn?'Atenção, '+result.warn+'. ':'');
 if(result.rank!==2||!contract)return {p,id:r.id,ok:false,text:summary};
 const value=contract.value;
 const evidence=JSON.stringify([p,r.id,info.client,info.created,info.rc,contract.id,contract.start,payCents(value),payCents(amount),inv.map(x=>[x.key,x.date,x.due,x.status,payCents(x.amount)]).sort()]);
 return {p,id:r.id,ok:true,value,evidence,client:info.client,stage:ctx.d?stageOf(ctx.d):'',
  text:summary+'Contrato #'+contract.id+' assinado em vigor desde '+dm(contract.start)+'. Confira a venda antes de abrir Ganho pelo valor integral do contrato de '+payMoney(value)+'. A confirmação final é sua no CRM.'+nativeDateWarning()};
}
async function wonConfirm(ctx,prev){
 const {r,p,d}=ctx;
 if(resultRunning||scanning||busy||followRunning||quickRunning)throw Error('Aguarde a operação atual.');
 if(!prev.ok||prev.p!==p||prev.id!==r.id||!prev.evidence||!(prev.value>0)||!Number.isFinite(prev.value))throw Error('Prévia de Ganho inválida.');
 resultRunning=true;
 try{
  await executionLock(async()=>{
   function current(allowed=null){
    assertCardFree(p,r.id);
    const ctx=mutationContext(d,r,prev.stage,{pipeline:p,modal:allowed});
    if(String(ctx.s.bootstrap.opportunity.client_id)!==prev.client)throw Error('Cliente alterado. Confira o card.');
    return ctx;
   }
   current();
   const refreshed=await wonPreview(ctx,true);
   if(!refreshed.ok||refreshed.evidence!==prev.evidence||refreshed.value!==prev.value||refreshed.stage!==prev.stage)throw Error('Os dados da venda mudaram. Gere uma nova prévia.');
   const n=current(),b=one('header .crm360-occ-mark-won[data-id]',d);
   if(!b||!visible(b)||b.disabled||id(b.dataset.id)!==r.id||visible(one('#crm360-modal-won')))throw Error('Feche outras janelas e confira o card.');
   const original=String(n.s.bootstrap.opportunity.amount||'');
   b.click();
   let modal,field;
   for(let i=0;i<30;i++){
    modal=one('#crm360-modal-won');field=modal&&one('#crm360-won-amount',modal);
    if(visible(modal)&&visible(field))break;
    await wait(100);
   }
   current(modal);
   if(!visible(modal)||!visible(field)||field.disabled||field.readOnly||field.value!==original||field===document.activeElement)throw Error('Valor final indisponível ou já editado. Confira manualmente.');
   const txt=prev.value.toFixed(2);
   window.jQuery(field).val(txt).trigger('input').trigger('change');
   if(!field.isConnected||!/^\d+[.,]\d{2}$/.test(field.value)||payCents(Number(field.value.replace(',','.')))!==payCents(prev.value))throw Error('Confira o Valor final no formulário do CRM.');
   resultMsg={p,id:r.id,kind:'',text:'Ganho aberto com Valor final '+payMoney(prev.value)+'. Confira a data e salve no CRM.'};
  });
 }finally{resultRunning=false;}
}
const payUI={};
{
 const s=el('div',undefined,null,'section');el('h4','Pagamentos e contratos',s);
 el('p','Clique em Atualizar pagamentos para consultar as faturas, contratos e clientes do CRM e cruza com os cards em Quente e Ag. Ass./PAG pelo cliente. Só leitura: nada é gravado no CRM.',s,'muted');
 const row=el('div',undefined,s,'row');payUI.btn=btn(row,'Atualizar pagamentos',payRefresh);payUI.status=el('span','',row,'muted');
 payUI.sum=el('p','',s,'muted');payUI.list=el('div',undefined,s,'sanList');
 const lw=el('details',undefined,s);payUI.lateHead=el('summary','Faturas vencidas (todos os clientes)',lw);payUI.late=el('div',undefined,lw,'sanList');payUI.lateBox=lw;
 dayView.insertBefore(s,dayView.children[1]||null); // logo abaixo do resumo do dia
}
function payRender(){
 const st=payState,p=activePipeline();payUI.btn.disabled=st.busy;
 payUI.status.textContent=st.busy?' '+st.note:st.err?' Conferência financeira suspensa. '+st.err:st.at?(st.p===p?' Lido às '+st.at+'.':' Lido em outro funil; atualize.')+(st.note?' '+st.note:''):' Ainda não lido.';
 payUI.status.className=st.err?'warn':'muted';
 const box=payUI.list,lb=payUI.late;box.replaceChildren();lb.replaceChildren();payUI.sum.textContent='';payUI.lateBox.hidden=true;
 if(st.busy||!st.items||st.p!==p)return;
 const s=st.sum;payUI.sum.textContent=`${s.inv} faturas: ${s.paid.n} pagas (${payMoney(s.paid.v)}), ${s.open.n} a vencer (${payMoney(s.open.v)}), ${s.late.n} vencidas (${payMoney(s.late.v)}). ${s.ctr} contratos (${s.unsigned} não assinados) e ${s.cli} clientes lidos.`;
 if(!st.items.length)el('p','Nenhum card em Quente ou Ag. Ass./PAG.',box,'muted');
 const quiet=st.items.filter(x=>x.rank>=4),shown=st.items.filter(x=>x.rank<4);
 if(st.items.length&&!shown.length)el('p','Nenhum card com contrato ou fatura no período.',box,'muted');
 for(const x of shown){const c=el('div',undefined,box,'sanItem');el('strong',(sanReportName({id:x.id},p)||'Card')+' #'+x.id,c);
  const l=el('p',x.label+' · '+x.stage,c,x.kind==='ok'?'good':x.kind?'warn':'muted');if(x.kind==='error')l.style.color='#a42626';
  el('p',x.line,c,'muted');if(x.warn)el('p','Atenção: '+x.warn+'.',c,'warn');btn(c,'Abrir card #'+x.id,()=>sanOpenReport({id:x.id},p));
  if(x.rank===2)btn(c,'Conferir Ganho',async()=>{
   sanOpenReport({id:x.id},p);
   for(let i=0;i<60;i++){
    await wait(150);const ctx=quickContext();
    if(!ctx)continue;
    if(ctx.r.id!==x.id||ctx.p!==p)throw Error('O card mudou.');
    quickSync();const button=one('[data-sphubs-head] .sr-won',ctx.d);
    if(button&&!button.disabled){button.click();return;}
   }
   throw Error('Confira o botão Ganho na faixa Resultado do card.');
  });}
 if(quiet.length)el('p','Sem contrato nem fatura na venda atual ('+quiet.length+'): '+quiet.map(x=>'#'+x.id+(x.rank===5?' (sem cliente)':'')).join(', ')+'.',box,'muted');
 payUI.lateBox.hidden=!st.late.length;payUI.lateHead.textContent='Faturas vencidas (todos os clientes): '+st.late.length;
 for(const x of st.late.slice(0,50)){const c=el('div',undefined,lb,'sanItem');el('strong',x.name,c);el('p',x.n+' fatura'+(x.n>1?'s':'')+' · '+payMoney(x.v)+' · vencida desde '+dm(x.due),c,'muted');}
}
const resultStyle=document.createElement('style');resultStyle.textContent=`
.sphubs-quick-claim > .sphubs-result{flex:0 0 100%;display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;margin:0;font:12px/1.35 Arial,sans-serif;color:#24354a}
.sphubs-result .sr-state{flex:0 0 100%;font-size:11px;color:#52677a;overflow-wrap:anywhere}
.sphubs-result .sr-state[data-kind=ok]{color:#17743e}.sphubs-result .sr-state[data-kind=error]{color:#a42626}.sphubs-result .sr-state[data-kind=warn]{color:#9a5b00;font-weight:700}
.sphubs-result .sr-row{display:flex;flex-wrap:wrap;align-items:center;gap:4px}
.sphubs-result .sr-label{font-weight:700;color:#24354a}
.sphubs-result button{font:600 11px/1.25 Arial,sans-serif!important;border:1px solid #b7c8db!important;border-radius:4px!important;padding:4px 8px!important;background:#fff!important;color:#1f5a82!important;cursor:pointer;margin:0!important;min-height:24px}
.sphubs-result button.sr-current{background:#dbeafe!important;border-color:#2563eb!important}
.sphubs-result button.sr-lost{color:#a42626!important}
.sphubs-result button.sr-won{color:#17743e!important}
.sphubs-head{display:inline-flex;align-items:center;gap:4px;margin:0 4px;vertical-align:middle}
.sphubs-head button{font:600 12px/1.25 Arial,sans-serif!important;border:1px solid #87bf9c!important;border-radius:5px!important;padding:5px 9px!important;background:#effaf3!important;color:#17743e!important;cursor:pointer;margin:0!important;min-height:28px;white-space:nowrap}
.sphubs-head button.sr-sale{border-color:#b7c8db!important;background:#fff!important;color:#1f5a82!important}
.sphubs-head button:hover:not(:disabled){filter:brightness(.95)}
.sphubs-head button:disabled{opacity:.5;cursor:default}
.sphubs-head button:focus-visible{outline:2px solid #1d6595;outline-offset:2px}
.sphubs-head.sphubs-head-menu{display:flex;margin:0}
.sphubs-result button.sr-ok{background:#286b98!important;color:#fff!important;border-color:#246492!important}
.sphubs-result button:disabled{opacity:.5;cursor:default}
.sphubs-result .sr-presets input{font:12px Arial,sans-serif;border:1px solid #b7c8db;border-radius:4px;padding:3px 5px;width:auto}
.sphubs-result .sr-confirm{flex:0 0 100%;display:flex;flex-wrap:wrap;align-items:center;gap:5px;background:#fff8e6;border:1px solid #e2b969;border-radius:5px;padding:6px 8px}
.sphubs-result .sr-preview{flex:1 1 240px;font-size:11px;color:#5c4100}.sphubs-result .sr-preview[data-kind=error]{color:#a42626}
.sphubs-result .sr-tools{gap:6px;flex:1 0 100%}
.sphubs-result .sr-position,.sphubs-result .sr-copy-info{font-size:11px;color:#405c72}
.sphubs-result button.sr-next,.sphubs-result button.sr-copy,.sphubs-result button.sr-templates{color:#075c55!important;border-color:#87bbb4!important;background:#ebf8f5!important}
.sphubs-result button.sr-go{background:#11675e!important;border-color:#11675e!important;color:white!important}
.sphubs-result select,.sphubs-result textarea{box-sizing:border-box;font:12px/1.35 Arial,sans-serif;border:1px solid #a7bbce;border-radius:4px;padding:4px;background:white;color:#1e3c56;margin:0;width:auto;max-width:100%}
.sphubs-result .sr-message{display:flex;flex:1 0 100%;flex-wrap:wrap;align-items:center;gap:6px;padding:6px 8px;box-sizing:border-box;border:1px solid #b4d7d3;border-radius:6px;background:#f1faf9}
.sphubs-result .sr-message textarea{width:100%;resize:vertical;min-height:56px}
.sphubs-result :is(button,textarea,select):focus-visible{outline:2px solid #1d6595;outline-offset:2px}
.sphubs-result button:hover:not(:disabled){filter:brightness(.95)}
.sphubs-result .sr-count{font-size:11px;font-weight:bold;color:#185d59}
.sphubs-result .sr-confirm{box-sizing:border-box}
.sphubs-result .sr-preview{flex:0 0 100%;overflow-wrap:anywhere}
.sphubs-result .sr-row{max-width:100%}
.sphubs-result .sr-message textarea{min-width:0}
.sphubs-result .sr-closing{flex-basis:100%;border-top:1px solid #dce5ee;padding-top:4px;gap:6px}
.sphubs-result .sr-closing .sr-label,.sphubs-result .sr-shortcuts{font-size:11px;color:#53687c}
.sphubs-result .sr-shortcuts{margin-left:auto;cursor:help}
.sphubs-result .sr-tools .sr-position{font-weight:bold}
.sphubs-result .sr-tools .sr-count{margin-right:auto}
.sphubs-result .sr-personal{display:flex;flex-wrap:wrap;gap:5px;max-width:100%}
.sphubs-result .sr-personal input{flex:1 1 110px;width:110px;min-width:0;border:1px solid #a7bbce;border-radius:4px;padding:4px;font:12px Arial,sans-serif;color:#203645;background:white}
.sphubs-quick-claim > .sphubs-quick-actions[hidden],.sphubs-result [hidden]{display:none!important}
.sphubs-result>.sr-cad.sr-cad-compact{gap:4px;padding:5px 8px}
.sphubs-result .sr-cad-compact .sr-cad-steps{display:inline-flex;gap:3px;align-items:center;flex-wrap:nowrap}
.sphubs-result .sr-cad-compact .sr-cad-step{width:9px;height:9px;padding:0;border-radius:50%;border:1.5px solid #11675e;background:#fff;box-sizing:border-box;cursor:help}
.sphubs-result .sr-cad-compact .sr-cad-step>*{display:none}
.sphubs-result .sr-cad-compact .sr-cad-step.ok{background:#11675e}
.sphubs-result .sr-cad-compact .sr-cad-step.now{border-color:#e0115f;box-shadow:0 0 0 2px #e0115f33}
.sphubs-result .sr-cad-compact .sr-cad-step.end{border:1.5px dashed #a42626;border-radius:2px;background:#fff}
.sphubs-result .sr-cad-compact .sr-cad-today{font-size:12px;gap:4px}
.sphubs-result .sr-cad-compact>.sr-row input[type=date]{width:118px}
.sphubs-result .sr-sentinel{display:block;margin:0 0 6px;padding:6px 9px;border:1px solid #e0a13a;border-radius:6px;background:#fff6e5;color:#7a4b00;font:600 12px/1.35 Arial,sans-serif}.sphubs-result .sr-sentinel[hidden]{display:none}.sphubs-result button.sr-dots{font-size:13px!important;line-height:1!important;padding:3px 8px!important;color:#24354a!important}
.sphubs-result button.sr-dots[aria-expanded=true]{background:#dbeafe!important;border-color:#2563eb!important}
.sphubs-result .sr-menu{flex:0 0 100%;display:grid;gap:5px;padding:6px 8px;border:1px solid #c9d6e3;border-radius:6px;background:#fff;box-sizing:border-box}
.sphubs-result .sr-menu-card{display:flex;flex-wrap:wrap;gap:4px}
.sphubs-result .sr-menu input{font:12px Arial,sans-serif;border:1px solid #a7bbce;border-radius:4px;padding:3px 5px;color:#1e3c56;background:#fff}
.sphubs-result .sr-menu-cad:empty{display:none}
.sphubs-result .sr-menu-cad{display:grid;gap:4px;padding-bottom:5px;border-bottom:1px solid #e3eaf1}
.sphubs-result .sr-menu-title{font:700 10px Arial,sans-serif;letter-spacing:.04em;text-transform:uppercase;color:#53687c}
.sphubs-result .sr-tools{gap:6px}
`;document.head.append(resultStyle);
