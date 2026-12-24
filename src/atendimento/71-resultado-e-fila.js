// 0.7.0: Meu dia · etapa 1 da central comercial. Resultado do atendimento no card, sem planilha.
// Memória local (card -> dia do atendimento e resultado). Só números de card, datas e o rótulo do resultado; nada de cliente.
// Gravações reaproveitam os caminhos já validados: registro de acompanhamento (followRegister), reagendamento (rescheduleRun)
// e o formulário de perda do próprio CRM (o gerenciador só abre; o motivo e a confirmação são seus, no CRM).
// Atalhos de registro. Os textos enviados ao CRM são fixos e independem da mensagem copiada.
const CARD_RESULTS={
 sem_resposta:{label:'Não atendeu',channel:'call',note:'Tentativa de contato por telefone sem atendimento.'},
 whatsapp:{label:'WhatsApp enviado',channel:'whatsapp',note:'Mensagem enviada por WhatsApp. Aguardando resposta do cliente.'},
 proposta:{label:'Proposta enviada',channel:'proposal',note:'Proposta comercial enviada ao cliente para análise.'},
 negociacao:{label:'Em negociação',channel:'whatsapp',note:'Negociação em andamento com o cliente pelo WhatsApp.'},
 assinatura:{label:'Cobrei assinatura',channel:'whatsapp',note:'Solicitado retorno pelo WhatsApp sobre a assinatura do contrato.'},
 pagamento:{label:'Cobrei pagamento',channel:'whatsapp',note:'Solicitado retorno pelo WhatsApp sobre o pagamento.'}
};
const CARD_TEMPLATES={
 contato:['Primeiro contato','Olá! '+ME_HELLO+' É com você que posso falar sobre o PGR, o PCMSO e os exames ocupacionais da empresa?'],
 ligacao:['Após ligação sem resposta','Olá! '+ME_HELLO+' Tentei ligar para conversarmos sobre saúde e segurança do trabalho. Prefere falar por aqui ou combinar um horário para a ligação?'],
 proposta:['Retorno de proposta','Olá! '+ME_HELLO+' Conseguiu avaliar a proposta? Se quiser, posso detalhar o que está incluído e como funciona o atendimento da sua equipe.'],
 assinatura:['Assinatura','Olá! '+ME_HELLO+' Conseguiu acessar o contrato para assinatura? Se precisar, posso ajudar com o acesso.'],
 pagamento:['Pagamento','Olá! '+ME_HELLO+' Você conseguiu acessar a cobrança? Se já realizou o pagamento, pode me avisar para eu conferir por aqui?'],
 renovacao:['Renovação','Olá! '+ME_HELLO+' Podemos revisar a renovação dos serviços de saúde e segurança do trabalho? Houve alguma mudança no quadro de funcionários ou nas atividades da empresa?']
};
function suggestedTemplate(ctx,rec){
 const key={sem_resposta:'ligacao',proposta:'proposta',assinatura:'assinatura',pagamento:'pagamento'}[rec?.result];
 if(key)return key;
 const stage=fold(stageOf(ctx.d)||'');
 if(stage.includes('ass')&&stage.includes('pag')){
  const found=recentPayment(ctx.p,ctx.r.id),client=id(window.crm360CenterState?.bootstrap?.opportunity?.client_id);
  if(found&&found.client===client&&found.signed===true)return 'pagamento';
  return 'assinatura';
 }
 if(stage.includes('proposta'))return 'proposta';
 if(stage.includes('assin')&&!stage.includes('pag'))return 'assinatura';
 if(stage.includes('pag')&&!stage.includes('ass'))return 'pagamento';
 return ctx.p==='2'?'renovacao':'contato';
}
function cardMatches(ctx,h){
 const live=quickContext(),host=h.closest(quickSelector);
 return host?.dataset.card===ctx.r.id&&host.dataset.pipeline===ctx.p&&h.isConnected&&live?.d===ctx.d&&live.d.contains(h)&&live.p===ctx.p&&live.r.id===ctx.r.id;
}
// Só em memória enquanto esta página estiver aberta. Nenhum texto no armazenamento do navegador.
// Venda pessoal. Catálogo e controle manual persistem por escolha do usuário.
const saleDrafts=new Map(),temporaryPrices=new Map();
function saleCents(raw){
 const s=String(raw).trim().replace(/^R\$\s*/,'');
 if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(s))throw Error('Use valores em reais, por exemplo 1.200,50.');
 const [whole,part='']=s.replace(/\./g,'').split(',');
 const n=Number(whole)*100+Number(part.padEnd(2,'0'));
 if(!Number.isSafeInteger(n)||n>99999999999)throw Error('Valor fora do limite.');
 return n;
}
const saleDecimal=n=>Math.floor(n/100)+','+String(n%100).padStart(2,'0');
const saleMoney=n=>payMoney(n/100);
const saleBR=d=>d.split('-').reverse().join('/');
function saleDates(first,n){
 if(!validDay(first)||first<followDate(0)||first>'9994-12-31')throw Error('Confira o primeiro vencimento.');
 const [y,m,d]=first.split('-').map(Number);
 return Array.from({length:n},(_,i)=>dateKey(new Date(y,m-1+i,Math.min(d,new Date(y,m+i,0).getDate()),12)));
}
function saleCalc(v){
 const items=[],seen=new Set();let gross=0;
 for(const line of v.lines){
  const name=norm(line.name);
  if(!name||name.length>100||seen.has(fold(name)))throw Error('Confira os serviços em branco ou repetidos.');
  seen.add(fold(name));
  if(!/^[1-9]\d{0,3}$/.test(line.qty))throw Error('Informe uma quantidade inteira de 1 a 9999.');
  if(!line.price.trim())throw Error('Informe o preço de cada serviço.');
  const unit=saleCents(line.price),subtotal=unit*Number(line.qty);
  if(!unit)throw Error('Informe o preço de cada serviço.');
  gross+=subtotal;
  if(gross>99999999999)throw Error('Total acima do limite.');
  items.push(line.qty+' × '+name+' a '+saleMoney(unit)+' = '+saleMoney(subtotal));
 }
 if(!items.length)throw Error('Adicione um serviço para começar.');
 const discount=saleCents(v.discount||'0'),total=gross-discount;
 if(total<=0)throw Error('O desconto precisa ser menor que o valor dos serviços.');
 return {items,gross,discount,total};
}
const MAX_SALE_PAYMENTS=4;
function salePlan(v,total){
 if(v.mode==='half'){
  if(total<2)throw Error('O total precisa permitir dois pagamentos.');
  const first=Math.ceil(total/2);
  return [{label:'50% na contratação',date:'',cents:first},{label:'50% na conclusão',date:'',cents:total-first}];
 }
 const prep=v.mode==='split',entry=prep?saleCents(v.entry||'0'):0,n=prep?Number(v.n):1;
 if(!Number.isInteger(n)||n<1||prep&&n===1&&!entry)throw Error('Confira a entrada e o número de parcelas.');
 if(n+(entry?1:0)>MAX_SALE_PAYMENTS)throw Error('Limite de '+MAX_SALE_PAYMENTS+' pagamentos, incluindo a entrada.');
 if(total-entry<n)throw Error('O saldo deve permitir ao menos um centavo por parcela.');
 const dates=saleDates(v.first,n),bills=[];
 if(entry){
  if(!validDay(v.entryDay)||v.entryDay<followDate(0)||v.entryDay>=v.first)throw Error('A entrada deve vencer antes da primeira parcela.');
  bills.push({label:'Entrada',date:v.entryDay,cents:entry});
 }
 const base=Math.floor((total-entry)/n),extra=(total-entry)%n;
 dates.forEach((date,i)=>bills.push({label:prep?'Parcela '+(i+1)+'/'+n:'À vista',date,cents:base+(i<extra?1:0)}));
 if(bills.reduce((s,x)=>s+x.cents,0)!==total)throw Error('Soma divergente. Revise os valores.');
 return bills;
}
// Acompanhamento pessoal separado dos rascunhos e das baixas oficiais.
function receiptKey(ctx){
 const state=window.crm360CenterState,b=state?.bootstrap,u=id(b?.current_staff_id);
 if(!u||u==='0'||String(state.oppId)!==ctx.r.id)return '';
 return ['sphubs-baixas-v1',u,ctx.p,ctx.r.id,id(b.opportunity?.client_id)||'0'].join(':');
}
function readReceipts(key){
 const raw=key&&localStorage.getItem(key);
 if(!raw)return null;
 const x=JSON.parse(raw);
 if(!Array.isArray(x?.amounts)||!x.amounts.length||x.amounts.length>MAX_SALE_PAYMENTS||
    !Array.isArray(x.paid)||x.paid.length!==x.amounts.length||x.paid.some(a=>typeof a!=='boolean')||
    x.amounts.some(a=>!Number.isSafeInteger(a)||a<=0||a>99999999999)||
    !['half','split','cash'].includes(x.mode)||(x.mode==='half'&&x.amounts.length!==2))
  throw Error('Controle local inválido. Confira a quitação no financeiro.');
 return x;
}
function receiptSummary(x){
 const balance=x.amounts.reduce((s,a,i)=>s+(x.paid[i]?0:a),0);
 return (x.mode==='half'?'50/50 · ':'')+x.paid.filter(Boolean).length+'/'+x.paid.length+
  ' · '+(balance?'Saldo '+saleMoney(balance)+' · Reter documentos':'Quitação confirmada manualmente · Documentos liberáveis');
}
function receiptBadge(ctx,h){
 const b=h.querySelector('.sr-receipt');if(!b)return;
 let label='';
 try{const x=readReceipts(receiptKey(ctx));if(x)label=receiptSummary(x);}
 catch{label='Conferir pagamentos · Reter documentos';}
 if(b.textContent!==label)b.textContent=label;
 if(b.hidden!==!label)b.hidden=!label;
}
window.addEventListener('storage',e=>{
 const k=storageKey(e);if(!k||k.startsWith('sphubs-baixas-v1:'))quickSync();
});
function openSale(ctx,h,initial=0){
 const {p,r,d}=ctx;
 const boot=()=>window.crm360CenterState?.bootstrap;
 const staff=()=>id(boot()?.current_staff_id);
 const user=staff(),opp=boot()?.opportunity;
 const customer=String(opp?.client_id||'');
 const safe=()=>cardMatches(ctx,h)&&!document.hidden&&!scanning&&!busy&&!cardMoving&&!resultRunning&&!quickRunning&&!followRunning&&
  String(window.crm360CenterState?.oppId)===r.id&&staff()===user&&String(boot()?.opportunity?.client_id||'')===customer&&
  (!boot()?.opportunity?.id||String(boot().opportunity.id)===r.id)&&(!boot()?.opportunity?.pipeline_id||String(boot().opportunity.pipeline_id)===p);
 if(!safe()||hasOtherModal()||resultPending||alertDialogs().length){say('Confira o card e termine a prévia antes de preparar a venda.');return;}
 const scope=user&&user!=='0'?user:'',key='sphubs-precos-v078-'+scope,ref=[scope,p,r.id,customer].join(':');
 const starters=['PGR','PCMSO','LTCAT','Gestão de eSocial','AET'];
 const readPrices=()=>scope?localStorage.getItem(key):temporaryPrices.get(key)||null;
 let snapshot,prices;
 try{
  snapshot=readPrices();prices=snapshot===null?starters.map(name=>({name,price:''})):JSON.parse(snapshot);
  if(!Array.isArray(prices)||prices.length>200||prices.some(x=>typeof x?.name!=='string'||!norm(x.name)||typeof x.price!=='string'||x.price&&!saleCents(x.price)))throw Error();
 }catch{say('Não foi possível ler os preços pessoais. Nenhum dado foi substituído.');return;}
 const v=saleDrafts.get(ref)||{lines:[],discount:'',mode:'cash',n:'2',first:followDate(0),entry:'',entryDay:followDate(0),
  company:norm(opp?.header_company_name||opp?.client_company||''),tax:'',contact:'',address:'',term:'',notes:'',method:''};
 saleDrafts.set(ref,v);
 const modal=el('dialog',undefined,document.body);modal.className='sphubs-sale';modal.setAttribute('aria-label','Preparar venda');
 modal.style.cssText='padding:0;border:0;border-radius:14px;width:min(740px,96vw);max-height:91vh;overflow:auto;box-shadow:0 16px 70px #0b23394d';
 const host=el('div',undefined,modal),root=host.attachShadow({mode:'open'});
 el('style',`
 *{box-sizing:border-box}section{background:#f5f8fb;color:#1b344b;font:14px/1.45 Arial,sans-serif;padding:16px}
 header,.row,nav{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
 header{justify-content:space-between}b{font-size:17px}small,summary{font-size:12px;color:#47657c}
 nav{margin:14px 0 10px;gap:6px}button,select,input,textarea{font:inherit;color:inherit;background:white;border:1px solid #bacdda;border-radius:6px;padding:7px;min-width:0}
 input,select,textarea{width:100%;display:block;margin-top:3px}textarea{resize:vertical}
 button,summary{cursor:pointer}button:hover{background:#e2f3f2}button[aria-pressed=true],button.primary{background:#096a64;color:white;border-color:#096a64}
 button:focus-visible,input:focus-visible{outline:2px solid #078980}
 label{display:block;font-size:13px;flex:1 1 120px;min-width:0}article,details{background:white;border:1px solid #d9e3eb;border-radius:9px;margin:9px 0;padding:12px}
 .line{display:grid;grid-template-columns:2fr 64px 1fr auto;align-items:end;gap:6px;margin:8px 0}
 .total{padding:10px;background:#deefed;border-radius:7px;font-weight:bold;color:#095750}
 pre{white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.6 Arial,sans-serif}
 .status{color:#923c1f;position:sticky;bottom:0;background:#fff6df;padding:8px;border-radius:6px}
 .status:empty,[hidden]{display:none!important}summary{font-weight:bold}
 @media(max-width:480px){section{padding:10px}.line{grid-template-columns:1fr 1fr}.line label:first-child{grid-column:1/-1}}
 `,root);
 const page=el('section',undefined,root),title=el('header',undefined,page);
 el('b','Preparar venda · #'+r.id,title);
 function button(parent,label,fn,cls){
  const b=el('button',label,parent,cls);b.type='button';b.onclick=async()=>{
   try{if(!safe())throw Error('Card ou usuário mudou. Reabra a venda.');status.textContent='';await fn();}
   catch(e){status.textContent=e.message;}
  };return b;
 }
 function field(parent,label,record,k,change=()=>{},type='text'){
  const l=el('label',label,parent),e=el(type==='textarea'?'textarea':'input',undefined,l);
  if(type!=='textarea')e.type=type;else e.rows=3;
  e.autocomplete='off';e.maxLength=type==='textarea'?2500:200;e.value=record[k]||'';
  e.oninput=()=>{record[k]=e.value;status.textContent='';change();};return e;
 }
 function copy(parent,label,value){
  button(parent,label,async()=>{
   const ok=await copyPhoneText(value,()=>safe()&&modal.open);
   status.textContent=ok?'Copiado. Confira o destino antes de colar.':'Selecione o texto e use Ctrl+C.';
  });
 }
 const close=el('button','Fechar',title);close.type='button';close.onclick=()=>modal.close();
 el('small','Prévia pessoal. Nada é gravado no CRM. O rascunho deste card dura até recarregar a página.',page);
 const nav=el('nav',undefined,page),totalBar=el('div','',page,'total'),body=el('div',undefined,page),status=el('div','',page,'status');
 status.setAttribute('role','status');
 const tabs=['Serviços','Contrato','Faturas','Dados do cliente','Meus preços','Recebimentos'];
 let dirty=false;
 function total(){
  try{
   const a=saleCalc(v);
   totalBar.textContent='Serviços '+saleMoney(a.gross)+'  −  desconto '+saleMoney(a.discount)+'  =  '+saleMoney(a.total);
  }catch(e){totalBar.textContent=e.message;}
 }
 function catalog(){
  el('p',scope?'Preços neste navegador, separados pelo usuário do CRM. Não inclua dados de clientes.':'Usuário não identificado. Os preços ficam apenas nesta página.',body);
  const rows=el('article',undefined,body);
  function draw(){
   rows.replaceChildren();
   prices.forEach((item,i)=>{
    const row=el('div',undefined,rows,'row'),change=()=>{dirty=true;};
    field(row,'Serviço',item,'name',change).maxLength=100;
    field(row,'Preço (R$)',item,'price',change).inputMode='decimal';
    button(row,'Remover',()=>{prices.splice(i,1);dirty=true;draw();});
   });
  }
  draw();
  button(body,'Adicionar serviço',()=>{if(prices.length>=200)throw Error('Limite de 200 serviços.');prices.push({name:'',price:''});dirty=true;draw();});
  button(body,'Salvar meus preços',()=>{
   if(readPrices()!==snapshot)throw Error('A tabela mudou em outra aba. Feche e abra de novo para conferir.');
   const names=new Set();
   const clean=prices.map(x=>{
    const name=norm(x.name);
    if(!name||name.length>100||names.has(fold(name)))throw Error('Use nomes distintos e preencha todas as linhas.');
    names.add(fold(name));
    const cents=x.price.trim()?saleCents(x.price):null;
    if(cents===0)throw Error('Use preço positivo ou deixe em branco.');
    return {name,price:cents===null?'':saleDecimal(cents)};
   });
   const data=JSON.stringify(clean);
   if(scope)localStorage.setItem(key,data);else temporaryPrices.set(key,data);
   snapshot=data;prices=clean;dirty=false;draw();
   status.textContent='Tabela pessoal salva. Vendas já preparadas mantêm os valores negociados.';
  },'primary');
 }
 function services(){
  const itemBox=el('article',undefined,body),bar=el('div',undefined,itemBox,'row');
  const menu=el('select',undefined,bar);menu.setAttribute('aria-label','Serviço da tabela');
  menu.style.flex='1 1 180px';
  prices.forEach((x,i)=>menu.add(new Option(x.name+(x.price?' · '+saleMoney(saleCents(x.price)):''),String(i))));
  const match=prices.findIndex(x=>fold(x.name)===fold(opp?.service_name||''));if(match>=0)menu.value=String(match);
  button(bar,'Adicionar',()=>{
   const x=prices[menu.value];if(!x)throw Error('Cadastre um serviço em Meus preços.');
   if(v.lines.some(l=>fold(l.name)===fold(x.name)))throw Error('Serviço já adicionado. Ajuste a quantidade.');
   v.lines.push({...x,qty:'1'});show(0);
  },'primary');
  button(bar,'Avulso',()=>{v.lines.push({name:'',price:'',qty:'1'});show(0);});
  v.lines.forEach((item,i)=>{
   const row=el('div',undefined,itemBox,'line');
   field(row,'Serviço',item,'name',total).maxLength=100;
   field(row,'Qtd.',item,'qty',total).inputMode='numeric';
   field(row,'Unitário (R$)',item,'price',total).inputMode='decimal';
   button(row,'Excluir',()=>{v.lines.splice(i,1);show(0);});
  });
  el('small','Ajustes aqui valem só para esta venda. Cadastre seus valores de referência em Meus preços.',itemBox);
  const terms=el('article',undefined,body),row=el('div',undefined,terms,'row');
  field(row,'Desconto (R$)',v,'discount',total).inputMode='decimal';
  field(row,'Forma de pagamento',v,'method');
  field(row,'Vigência combinada',v,'term');
  field(terms,'Escopo adicional e condições do contrato',v,'notes',()=>{},'textarea');
  const payment=el('article',undefined,body);
  function schedule(){
   payment.replaceChildren();const bar=el('div',undefined,payment,'row');
   for(const [key,label] of [['cash','À vista'],['split','Parcelado'],['half','50% + 50%']]){
    button(bar,label,()=>{v.mode=key;schedule();}).setAttribute('aria-pressed',String(v.mode===key));
   }
   const row=el('div',undefined,payment,'row');
   if(v.mode==='split'){
    field(row,'Entrada (R$)',v,'entry').inputMode='decimal';
    field(row,'Data da entrada',v,'entryDay',()=>{},'date');
    field(row,'Parcelas após entrada',v,'n').inputMode='numeric';
   }
   if(v.mode==='half'){
    el('small','Metade na contratação e metade na conclusão, sem data fixa. Entregue a documentação somente após confirmar os dois pagamentos.',payment);
    return;
   }
   field(row,v.mode==='split'?'1º vencimento':'Vencimento',v,'first',()=>{},'date');
   if(v.mode==='split')el('small','Até 4x sem entrada ou entrada + até 3 parcelas mensais. Meses mais curtos usam o último dia e os seguintes retomam o dia original.',payment);
  }
  schedule();const actions=el('div',undefined,body,'row');
  button(actions,'Preparar contrato',()=>show(1),'primary');button(actions,'Preparar faturas',()=>show(2));
  button(actions,'Copiar valor do card',async()=>{
   const amount=saleDecimal(saleCalc(v).total);
   status.textContent=await copyPhoneText(amount,()=>safe()&&modal.open)?'Total copiado para revisar e colar no campo de valor do card.':'Valor para copiar — '+amount;
  });
 }
 const fields=[['Empresa','company'],['CNPJ ou CPF','tax'],['Representante','contact'],['Endereço','address']];
 function client(){
  const panel=el('article',undefined,body);
  el('small','Confira os dados antes de copiar. Os campos vazios não são preenchidos por suposição.',panel);
  for(const [label,k] of fields){
   const row=el('div',undefined,panel,'row');field(row,label,v,k);
   button(row,'Copiar',async()=>{if(!v[k].trim())throw Error('Preencha o campo.');status.textContent=await copyPhoneText(v[k],()=>safe()&&modal.open)?'Copiado.':'Use Ctrl+C.';});
  }
 }
 function documents(invoice){
  const a=saleCalc(v),bills=salePlan(v,a.total);
  const identification=fields.filter(([,k])=>v[k].trim()).map(([label,k])=>label+' — '+v[k].trim()).join('\n');
  const scope=[...a.items,v.notes.trim()].filter(Boolean).join('\n');
  const due=b=>b.label+(b.date?' · '+saleBR(b.date):'')+' · '+saleMoney(b.cents);
  const text=['Minuta comercial · oportunidade #'+r.id,identification||'Empresa a conferir', 'Serviços contratados',scope,
   'Vigência — '+(v.term.trim()||'a definir'),'Subtotal '+saleMoney(a.gross)+' · Desconto '+saleMoney(a.discount),
   'Valor contratado '+saleMoney(a.total),'Pagamento — '+(v.method.trim()||'a definir'),...bills.map(due),
   ...(v.mode==='half'?['A documentação será entregue somente após a confirmação do segundo pagamento e a quitação integral do valor contratado.']:['A documentação será entregue somente após a confirmação da quitação integral do valor contratado.'])].join('\n');
  el('small',invoice?'Rascunhos para conferência. Confira as cobranças existentes antes de emitir no CRM.':'Use este escopo no modelo de contrato aprovado pela empresa. Confirme dados e cláusulas antes de assinar.',body);
  button(body,'Acompanhar pagamentos',()=>show(5));
  if(!invoice){
   const box=el('article',undefined,body);el('pre',text,box);
   const bar=el('div',undefined,box,'row');copy(bar,'Copiar minuta',text);copy(bar,'Copiar escopo',scope);
   button(bar,'Ver faturas',()=>show(2),'primary');return;
  }
  const summary=v.lines.map(l=>l.qty+' × '+norm(l.name)).join(', ');
  const descriptions=bills.map(b=>[v.company.trim()||'Empresa a conferir','Oportunidade #'+r.id,due(b),v.method.trim(),summary,v.notes.trim(),v.term.trim()?'Vigência — '+v.term.trim():''].filter(Boolean).join('\n'));
  copy(body,'Copiar todas as cobranças',descriptions.join('\n\n'));
  bills.forEach((b,i)=>{
   const box=el('article',undefined,body);el('strong',due(b),box);
   const detail=el('details',undefined,box);el('summary','Descrição',detail);el('pre',descriptions[i],detail);
   const bar=el('div',undefined,box,'row');
   copy(bar,'Copiar descrição',descriptions[i]);copy(bar,'Valor',saleDecimal(b.cents));if(b.date)copy(bar,'Vencimento',saleBR(b.date));
  });
 }
 function receipts(){
  const key=receiptKey(ctx);
  totalBar.textContent='Controle manual deste card · salvo apenas neste navegador';
  el('small','Confira cada recebimento integral no financeiro antes de confirmar. Este aviso não bloqueia envios nem registra baixas no CRM.',body);
  if(!key){el('p','Usuário não identificado. Confira os pagamentos no financeiro antes de liberar documentos.',body);return;}
  const x=readReceipts(key),snapshot=localStorage.getItem(key);
  function save(next){
   if(key!==receiptKey(ctx)||snapshot!==localStorage.getItem(key))throw Error('Controle alterado. Reabra Recebimentos.');
   if(next)localStorage.setItem(key,JSON.stringify(next));else localStorage.removeItem(key);
   receiptBadge(ctx,h);show(5);
  }
  if(x){
   const box=el('article',undefined,body);
   el('b',receiptSummary(x),box);
   el('p','Total acompanhado '+saleMoney(x.amounts.reduce((s,n)=>s+n,0)),box);
   x.amounts.forEach((n,i)=>{
    const label=x.mode==='half'?(i?'Conclusão':'Contratação'):x.mode==='cash'?'À vista':x.entry&&!i?'Entrada':'Parcela '+(i+1-Number(x.entry));
    const row=el('div',undefined,box,'row'),desc=label+' · '+saleMoney(n);
    el('span',desc+' · '+(x.paid[i]?'Confirmado':'Pendente'),row);
    button(row,x.paid[i]?'Desfazer confirmação':'Confirmar recebimento',()=>{
     if(!confirm((x.paid[i]?'Desfazer a confirmação local?':'Conferiu o pagamento integral no financeiro?')+' '+desc))return;
     save({...x,paid:x.paid.map((p,j)=>i===j?!p:p)});
    });
   });
   button(box,'Excluir controle local',()=>{if(confirm('Excluir o acompanhamento e todas as confirmações locais deste card?'))save(null);});
  }
  if(!v.lines.length){
   if(!x)el('p','Adicione os serviços e escolha o pagamento para iniciar o controle.',body);
   return;
  }
  const plan=el('article',undefined,body);
  el('b','Venda em preparação',plan);
  let bills;
  try{bills=salePlan(v,saleCalc(v).total);}catch(e){el('p',e.message,plan);return;}
  bills.forEach(b=>el('p',b.label+' · '+saleMoney(b.cents),plan));
  if(x)el('small','O controle acima é independente deste rascunho. Substituir zera as confirmações anteriores.',plan);
  button(plan,x?'Substituir controle':'Iniciar controle',()=>{
   if(x&&!confirm('Substituir o plano e zerar todas as confirmações deste card?'))return;
   save({mode:v.mode,entry:bills[0].label==='Entrada',amounts:bills.map(b=>b.cents),paid:bills.map(()=>false)});
  },'primary');
 }
 function show(i){
  if(dirty&&i!==4)throw Error('Salve os preços antes de sair da tabela.');
  [...nav.children].forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
  body.replaceChildren();total();
  try{[services,()=>documents(false),()=>documents(true),client,catalog,receipts][i]();}
  catch(e){el('p',e.message,body);button(body,'Revisar serviços',()=>show(0));}
  modal.scrollTop=0;
 }
 tabs.forEach((t,i)=>button(nav,t,()=>show(i)));
 const dismiss=()=>{if(!dirty||confirm('Fechar sem salvar as mudanças na tabela pessoal?'))modal.close();};
 close.onclick=dismiss;modal.oncancel=e=>{e.preventDefault();dismiss();};
 const guard=setInterval(()=>{if(!document.hidden&&!safe())modal.close();},350);
 const refresh=e=>{
  const k=storageKey(e);if(!k||k===receiptKey(ctx)){
   if(!safe()){modal.close();return;}
   if(nav.children[5].getAttribute('aria-pressed')==='true')show(5);
  }
 };
 window.addEventListener('storage',refresh);
 modal.onclose=()=>{window.removeEventListener('storage',refresh);clearInterval(guard);modal.remove();};
 show(initial);modal.showModal();
}

const messageDrafts=new Map();
function messageControls(h,mk,initial){
 const draftKey=initial.p+':'+initial.r.id;
 const toggle=h.querySelector('.sr-templates');
 const box=el('div',undefined,h,'sr-message');box.hidden=true;
 const menu=el('select',undefined,box);menu.setAttribute('aria-label','Modelo de mensagem');
 for(const [key,[title]] of Object.entries(CARD_TEMPLATES))menu.add(new Option(title,key));
 const copy=mk('Copiar mensagem','sr-copy',box),custom=mk('Personalizar','sr-personalize',box);
 const hint=el('span','',box,'sr-copy-info');hint.setAttribute('role','status');
 const area=el('textarea',undefined,box);area.rows=3;area.maxLength=1500;area.autocomplete='off';area.setAttribute('aria-label','Mensagem para copiar');
 const details=el('div',undefined,box,'sr-personal');details.hidden=true;
 const input=(label,type='text')=>{
  const e=el('input',undefined,details);e.type=type;e.placeholder=label;e.autocomplete='off';
  e.setAttribute('aria-label',label);e.maxLength=70;return e;
 };
 const contact=input('Nome do contato'),service=input('Serviço'),date=input('Data de referência','date');
 const apply=mk('Aplicar ao modelo','sr-apply',details);
 custom.onclick=()=>{
  details.hidden=!details.hidden;custom.setAttribute('aria-expanded',String(!details.hidden));
  if(!details.hidden){
   const opp=window.crm360CenterState?.bootstrap?.opportunity;
   if(String(opp?.id)===initial.r.id&&String(opp?.pipeline_id)===initial.p){
    if(!contact.value&&typeof opp.contact_firstname==='string')contact.value=norm(opp.contact_firstname).slice(0,60);
    if(!service.value&&typeof opp.service_name==='string')service.value=norm(opp.service_name).slice(0,70);
   }
  }
 };
 let selected='',copied='',copying=false;
 function refresh(){
  const changed=!!area.value.trim()&&area.value!==CARD_TEMPLATES[selected]?.[1]&&area.value!==copied;
  box.dataset.edited=changed?'yes':'no';
  if(changed)messageDrafts.set(draftKey,{selected,text:area.value});else messageDrafts.delete(draftKey);
  toggle.textContent=changed?'Mensagens · editada':'Mensagens';
  copy.disabled=copying||!area.value.trim();
  hint.textContent=copying?'Copiando…':area.value&&area.value===copied?'Copiada. Cole e envie manualmente.':changed?'Editada e não copiada. Disponível até recarregar a página.':'Apenas copia. Não envia nem registra.';
 }
 apply.onclick=()=>{
  const name=norm(contact.value),subject=norm(service.value),when=date.value;
  if(!name&&!subject&&!when){hint.textContent='Informe pelo menos um dado para personalizar.';return;}
  if(box.dataset.edited==='yes'&&!confirm('Aplicar os dados ao modelo e substituir a edição?'))return;
  const greeting='Olá'+(name?', '+name:'')+'! '+ME_HELLO;
  const reference=[subject,when?when.split('-').reverse().join('/'):''].filter(Boolean).join(' · ');
  area.value=CARD_TEMPLATES[selected][1].replace('Olá! '+ME_HELLO,()=>greeting+(reference?'\n'+reference+'\n':''));
  details.hidden=true;custom.setAttribute('aria-expanded','false');refresh();
 };
 function pick(key){selected=menu.value=key;area.value=CARD_TEMPLATES[key][1];copied='';refresh();}
 menu.onchange=()=>{
  if(box.dataset.edited==='yes'&&!confirm('Substituir o texto que você editou?')){menu.value=selected;return;}
  pick(menu.value);
 };
 area.oninput=refresh;
 const draft=messageDrafts.get(draftKey);
 if(draft){selected=menu.value=draft.selected;area.value=draft.text;refresh();}
 toggle.onclick=e=>{
  if(!cardMatches(initial,h)||cardMoving||resultRunning||scanning||busy)return;
  if(!selected)pick(suggestedTemplate(initial,resultGet(initial.p,initial.r.id)));
  box.hidden=!box.hidden;e.currentTarget.setAttribute('aria-expanded',String(!box.hidden));
 };
 copy.onclick=async()=>{
  const text=area.value;
  if(copying||!text.trim()||!cardMatches(initial,h)||hasOtherModal()||document.hidden||scanning||busy)return;
  copying=true;refresh();let ok=false;
  try{ok=await copyPhoneText(text,()=>cardMatches(initial,h)&&area.value===text&&!document.hidden);}
  finally{copying=false;copy.disabled=!area.value.trim();}
  if(!cardMatches(initial,h)||area.value!==text)return;
  if(ok)copied=text;refresh();
  if(!ok){area.select();hint.textContent='Use Ctrl+C para copiar o texto selecionado.';}
 };
}
// Somente os IDs marcados por Caio, na ordem de seleção desta aba. Nenhum avanço em segundo plano.
// Posição de navegação, sem dados de clientes. A retomada nunca registra um atendimento.
const ROUND_TTL=12*60*60*1000;
const roundKey=p=>'sphubs-marcados-v077-'+p;
let cardRound=null,cardMoving=false;
function validRound(q,p){
 const age=Date.now()-q?.startedAt;
 return !!q&&q.p===p&&!!DEFAULTS[p]&&Number.isSafeInteger(q.startedAt)&&age>=0&&age<ROUND_TTL&&
  Array.isArray(q.keys)&&q.keys.length>0&&q.keys.length<=BOARD_MAX&&q.keys.every(k=>typeof k==='string'&&/^[1-9]\d{0,18}$/.test(k))&&
  new Set(q.keys).size===q.keys.length&&Number.isInteger(q.i)&&q.i>=-1&&q.i<q.keys.length&&
  (q.failed==null?q.i>=0:Number.isInteger(q.failed)&&q.failed>q.i&&q.failed<q.keys.length);
}
function clearRound(p){
 if(cardRound?.p===p)cardRound=null;
 try{sessionStorage.removeItem(roundKey(p));}catch{}
}
function storedRound(p){
 if(!DEFAULTS[p])return null;
 if(validRound(cardRound,p))return cardRound;
 try{
  const q=JSON.parse(sessionStorage.getItem(roundKey(p))||'null');
  if(validRound(q,p))return q;
  if(q||cardRound?.p===p)clearRound(p);
 }catch{clearRound(p);}
 return null;
}
function rememberRound(q){
 const {p,keys,i,startedAt,failed=null}=q;
 if(!validRound(q,p))throw Error('Rodada vencida. Confira as marcações.');
 cardRound={p,keys:[...keys],i,startedAt,failed};
 try{sessionStorage.setItem(roundKey(p),JSON.stringify(cardRound));}
 catch{say('Rodada disponível apenas até recarregar esta página.');}
}
function sameMarks(round){
 return round.p===boardPid&&activePipeline()===round.p&&round.keys.length===boardSelection.size&&[...boardSelection].every((k,i)=>round.keys[i]===k);
}
function currentRound(ctx){
 return validRound(cardRound,ctx.p)&&cardRound.keys[cardRound.i]===ctx.r.id&&sameMarks(cardRound)?cardRound:null;
}
function roundOptions(){
 const p=activePipeline(),q=storedRound(p);
 if(q&&boardSelection.size&&!sameMarks(q))clearRound(p);
 const show=!!q&&(!boardSelection.size||sameMarks(q));
 const i=show?(q.failed??q.i+1):0,available=show&&i<q.keys.length;
 boardContinue.hidden=!available;boardSkip.hidden=!available||q.failed==null||i+1>=q.keys.length;
 boardAttend.hidden=show;boardRestart.hidden=!show;
 if(show){
  boardContinue.textContent=(q.failed!=null?'Tentar de novo · ':'Continuar do ')+'#'+(q.keys[i]||'')+' ('+(i+1)+' de '+q.keys.length+')';
  boardRestart.textContent='Recomeçar do #'+q.keys[0];
  boardContinue.disabled=boardRestart.disabled=boardSkip.disabled=scanning||busy||cardMoving;
  boardClear.disabled=scanning||busy||cardMoving;
 }
}
async function resumeMarked(action){
 ensureBoardIdle();
 const p=activePipeline(),q=storedRound(p);
 if(!q||cardMoving||boardSelection.size&&!sameMarks(q))throw Error('Rodada vencida ou seleção alterada.');
 const i=action==='restart'?0:action==='skip'?q.failed+1:(q.failed??q.i+1);
 if(!q.keys[i]||action==='skip'&&q.failed==null)throw Error('Confira a posição da rodada.');
 if(!boardSelection.size){
  boardPid=p;boardMode=true;
  for(const k of q.keys)boardSelection.add(k);
  cardRound=q;scan();syncBoardMarks();
 }
 const round=action==='restart'?{p,keys:q.keys,i:-1,startedAt:Date.now()}:q;
 await moveMarked(round,null,i);
}
function checkCardDrafts(ctx){
 if(resultPending||resultResumeOpen||completionPreview)throw Error('Termine ou cancele a prévia antes de avançar.');
 checkAdvanceDrafts(ctx);
}
function checkMessageDraft(ctx){
 const host=one(quickSelector,ctx.d);
 if(host?.querySelector('.sr-message[data-edited=yes]'))throw Error('Copie a mensagem editada antes de avançar.');
}
function checkAdvanceDrafts(ctx){
 checkMessageDraft(ctx);
 const host=one(quickSelector,ctx.d);
 if(host?.dataset.edited==='yes')throw Error('Há edições em Mais. Confira o card antes de sair pelo CRM.');
}
// Só a navegação aceita uma espera curta pela trava. Gravações continuam sem fila.
async function waitMarked(r,from,round,lock){
 const end=performance.now()+20000;
 let shell=null,form=null,since=0;
 while(performance.now()<end){
  if(document.hidden||!sameMarks(round)||scanning||busy)throw Error('Aba, seleção ou operação mudou.');
  const state=window.crm360CenterState;
  if(hasOtherModal()||rescheduleUnsavedPresent()||state?.pendingUnsavedAction||state?.sessionExpired||state?.centerConfirmOpen)throw Error('Resolva a janela ou confirmação do CRM antes de continuar.');
  const d=drawer(),ids=d?drawerIdentity(d):[];
  if(ids.length>1||ids.length===1&&ids[0]!==r.id&&ids[0]!==from?.r.id)throw Error('O CRM abriu outro card. Confira manualmente.');
  const current=ids[0]===r.id&&String(state?.oppId)===r.id&&one('#crm360-occ-interaction-form',d);
  // O avanço já detém a trava exclusiva. Reutilize-a só no destino confirmado.
  const alerts=all('#crm360-overdue-commitment-dialog,.crm360-overdue-commitment-dialog').filter(alertVisible);
  if(current&&alerts.length===1&&!state.processing&&!state.saving&&silentModule.enabled){
   await silentModule.duringMove(lock);
  }
  if(current&&!alerts.length&&!state.processing&&!state.saving&&readyCard(r)){
   if(shell!==d||form!==current){shell=d;form=current;since=performance.now();}
   if(performance.now()-since>=90){
    const n=rescheduleNative(d,r,true);
    if(!rescheduleFormClean(n,d))throw Error('Há uma edição no card aberto. Confira antes de continuar.');
    if(!liveCard(r))throw Error('Card de destino ausente ou duplicado.');
    assertCardFree(round.p,r.id);return;
   }
  }else{shell=form=null;}
  await domSettle(form?95:250);
 }
 throw Error('Abertura de #'+r.id+' não confirmada em 20 s. Confira o card e os avisos do CRM.');
}
async function moveMarked(round,from=null,i=round.i+1){
 if(cardMoving)throw Error('Aguarde a abertura do card.');
 const r={id:round.keys[i]},p=round.p;
 if(!r.id)throw Error('Fim dos marcados.');
 cardMoving=true;
 let attempted=false;
 try{
  await executionLock(async lock=>{
   if(document.hidden||scanning||busy||resultRunning||followRunning||quickRunning||hasOtherModal()||alertDialogs().length||rescheduleUnsavedPresent()||!sameMarks(round))throw Error('Seleção, janela ou operação mudou. Confira o Kanban.');
   const issue=compatibilityProblem();if(issue)throw Error(issue);
   if(from){
    if(!validRound(round,p)||cardRound!==round||![round.keys[round.i],round.keys[round.failed]].includes(from.r.id)||verifyDrawer(from.r)!==from.d)throw Error('Card de origem mudou.');
    checkCardDrafts(from);assertCardFree(p,from.r.id);
    mutationContext(from.d,from.r,stageOf(from.d),{pipeline:p,allowOther:true});
   }else if(drawer()||window.crm360CenterState?.open)throw Error('Feche o card atual antes de iniciar.');
   attempted=true;
   const card=liveMarkMap().get(r.id),link=liveCard(r);
   if(!card||!link||!card.contains(link))throw Error('Card #'+r.id+' ausente ou duplicado. Confira a seleção.');
   assertCardFree(p,r.id);
   // O destino já aberto após falha é apenas conferido, nunca reaberto.
   if(from?.r.id!==r.id)link.click();
   await waitMarked(r,from,round,lock);
   rememberRound({...round,i,failed:null});resultMsg=null;
  },3000);
 }catch(e){
  if(attempted&&sameMarks(round)&&Date.now()-round.startedAt<ROUND_TTL)rememberRound({...round,failed:i});
  throw e;
 }finally{
  cardMoving=false;boardAttend.disabled=!boardSelection.size||scanning||busy;
  roundOptions();quickSync();
 }
}
async function startMarked(){
 const keys=[...checkedBoardSelection()];
 await moveMarked({p:boardPid,keys,i:-1,startedAt:Date.now()});
}
async function nextMarked(round,ctx,saved=false,index=round.i+1){
 try{await moveMarked(round,ctx,index);}
 catch(e){
  const text=(saved?'Atendimento confirmado. Não repita. ':'')+'Sem avanço confirmado. '+e.message;
  say(text);const live=quickContext();
  if(live)resultMsg={p:live.p,id:live.r.id,kind:'error',text};
  quickSync();
 }
}
const RESULT_KEY='sphubs-resultados-v070';
const RESULT_LABEL={aguardando:'Aguardando retorno',retomar:'Retomar em',perdido:'Perdido',cadencia:'Retomada da cadência',...Object.fromEntries(Object.entries(CARD_RESULTS).map(([key,v])=>[key,v.label]))};
const RESULT_WAIT_NOTE='Aguardando retorno do cliente para continuidade do atendimento.';
const resultResumeNote=date=>'Cliente pediu retorno em '+date.split('-').reverse().slice(0,2).join('/')+'. Retomar o atendimento nessa data.';
let resultPending=null,resultResumeOpen=null,resultMsg=null,resultRunning=false,resultLostWatch=null,quickMoreOpen=false;
function resultAll(){const v=read(localStorage,RESULT_KEY),limit=followDate(-45),out={};for(const [p,m] of Object.entries(v||{})){if(!DEFAULTS[p]||!m||typeof m!=='object')continue;for(const [k,e] of Object.entries(m)){if(!/^\d+$/.test(k)||!e||!/^\d{4}-\d{2}-\d{2}$/.test(e.day||'')||e.day<limit)continue;(out[p]||(out[p]={}))[k]={day:e.day,slot:/^\d{4}-\d{2}-\d{2} ([01]\d|2[0-3]):[0-5]\d$/.test(e.slot||'')?e.slot:'',misses:Number.isInteger(e.misses)&&e.misses>0?Math.min(e.misses,3):0,attended:e.attended??(e.result!=='perdido'),result:Object.hasOwn(RESULT_LABEL,e.result)?e.result:null,until:/^\d{4}-\d{2}-\d{2}$/.test(e.until||'')?e.until:'',set:/^\d{4}-\d{2}-\d{2}$/.test(e.set||'')?e.set:''};}}return out;}
// resultAll() devolve uma cópia para quem vai gravar; resultNow() é só para consultar e não relê o que não mudou.
const resultNow=storedOnce([RESULT_KEY],resultAll);
function resultGet(p,k){return resultNow()[p]?.[k]||null;}
function resultSave(v,deferHidden=false){
 try{persistChecked(localStorage,RESULT_KEY,v);}
 catch{say('Não foi possível salvar o resultado local. Confira o card sem repetir o atendimento.');return false;}
 if(currentTab==='day'&&(!deferHidden||!body.hidden))dayRender();
 return true;
}
// Salva o resultado junto com o atendimento conferido, ainda sob a trava entre abas.
function resultTouch(p,k,outcome=null){
 const kindBefore=outcome?.kind||null;
 // 0.8.11.0: incluir/adiar na cadência criando compromisso não é tentativa nem resultado; a cadência local é gravada por quem chamou.
 if(outcome&&(outcome.kind==='cad_incluir'||outcome.kind==='cad_adiar'))outcome={...outcome,kind:null,cad:null};
 const v=resultAll(),day=followDate(0),result=outcome?.kind||null;
 (v[p]||(v[p]={}))[k]={day,attended:true,result,slot:outcome?.date?outcome.date+' '+outcome.time:'',misses:result==='sem_resposta'?Math.min(3,(v[p]?.[k]?.misses||0)+1):0,until:result==='retomar'?outcome.date:'',set:result?day:''};
 const saved=resultSave(v,true);
 if(saved&&outcome?.cad){try{if(!cadAdvance(p,k,outcome.cad,outcome.date))say('Atendimento conferido. A cadência deste card mudou em outra aba; confira a tentativa no card.');}catch(e){say('Atendimento conferido. '+e.message);}}
 // 0.9.3.0: histórico comercial depois do resultado salvo. Não é aguardado e não muda o retorno.
 if(saved)evFromResult(p,k,outcome,kindBefore);
 return saved;
}
function resultStamp(p,k){return JSON.stringify([followDate(0),resultGet(p,k)]);}
function resultSet(p,k,result,until=''){const v=resultAll(),old=v[p]?.[k];(v[p]||(v[p]={}))[k]={day:old?.day||followDate(0),slot:result==='retomar'?'':old?.slot||'',attended:old?.attended===true,result,misses:result==='sem_resposta'?old?.misses||1:0,until,set:followDate(0)};if(!resultSave(v,result!=='perdido'))throw Error('Resultado local não salvo. Confira sem repetir.');}
const dm=s=>s?s.slice(8,10)+'/'+s.slice(5,7):'';
function resultStatusText(rec){if(!rec)return 'Sem resultado registrado pelo gerenciador.';const today=followDate(0);
 if(!rec.result)return rec.day===today?'Atendido hoje · falta classificar.':'Atendido em '+dm(rec.day)+' · sem resultado (conta como Aguardando retorno).';
 if(rec.result==='retomar')return 'Retomar em '+dm(rec.until)+' (definido em '+dm(rec.set)+').';
 return RESULT_LABEL[rec.result]+' desde '+dm(rec.set||rec.day)+'.';}
function resultStageText(d){try{const b=one('header .crm360-center-status-btn.is-active[data-status]',d);return b&&alertVisible(b)?fold(b.innerText):'';}catch{return '';}}
// Prévia (nada gravado aqui). mode: register = novo atendimento com resultado; label = só marca no gerenciador; reschedule = só muda o prazo.
// Prazos relativos dos atalhos: pulam sábado, domingo e feriado nacional de data fixa. Não altera o calendário global nem datas digitadas.
function quickDay(days){
 let date=followDate(days);
 while(rbOff(date))date=rbAddDays(date,1);
 return date;
}
function quickSlot(ctx,date,exact){
 const {p,r}=ctx;
 const dates=new Map(),used=new Set();
 for(const [k,card] of liveMarkMap()){
  if(k===r.id)continue;
  const slot=(card.dataset.nextDueAt||'').replace('T',' ').slice(0,16);
  if(!validDay(slot.slice(0,10)))continue;
  dates.set(k,slot.slice(0,10));used.add(slot);
 }
 for(const [k,item] of Object.entries(rbLedger()[p]||{}))if(k!==r.id&&!dates.has(k))dates.set(k,item.day);
 for(const [k,item] of Object.entries(resultNow()[p]||{})){
  if(k===r.id||!item.slot||dates.has(k)||item.slot.slice(0,10)<followDate(0))continue;
  dates.set(k,item.slot.slice(0,10));used.add(item.slot);
 }
 const limit=followDate(FOLLOW_MAX_DAYS);
 if(!validDay(date)||date<followDate(1)||date>limit)return null;
 for(let day=date;day<=limit;day=rbAddDays(day,1)){
  if(exact&&day!==date)break;
  if(exact?rbWeekend(day):rbOff(day))continue;
  for(let minutes=540;minutes<1080;minutes+=15){
   const time=String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
   if(!used.has(day+' '+time))return {date:day,time};
  }
 }
 return null;
}
function resultPreview(ctx,kind,date,swap=false){
 const prev=buildPreview(ctx,kind,date,swap);
 return {...prev,stamp:resultStamp(ctx.p,ctx.r.id)};
}
function buildPreview(ctx,kind,date,swap){
 const {d,r,p}=ctx,rec=resultGet(p,r.id),attended=rec?.attended&&rec.day===followDate(0);
 if(kind==='retomar'&&(!validDay(date)||rbWeekend(date)))return {p,id:r.id,kind,ok:false,text:'Escolha um dia de segunda a sexta para o retorno.'};
 if(kind==='perdido'){const b=one('header .crm360-occ-mark-lost[data-id]',d);if(!b||!visible(b)||b.disabled||id(b.getAttribute('data-id'))!==r.id)return {p,id:r.id,kind,ok:false,text:'Botão de perda do CRM não encontrado neste card.'};
  return {p,id:r.id,kind,mode:'native',stage:stageOf(d),ok:true,text:'Abre o formulário de perda do próprio CRM. Você escolhe o motivo e confirma lá. O resultado só é marcado quando o CRM mostrar o card como perdido.'+nativeDateWarning()};}
 let cad=null;
 if(kind==='cadencia'){const c=cadPlan(p,r.id,date);if(!c.ok)return {p,id:r.id,kind,ok:false,text:c.text};cad=c.cad;date=c.date;}
 if(kind==='cad_adiar'){const c=cadGet(p,r.id);if(!c||c.st!=='ativa')return {p,id:r.id,kind,ok:false,text:'Card fora de cadência.'};if(!validDay(date)||rbOff(date))return {p,id:r.id,kind,ok:false,text:'Escolha um dia útil.'};const P=cadCfg()[c.c];cad={c:c.c,n:c.n,total:P.passos.length,ch:'note',note:'Cadência · '+P.nome+' · tentativa '+Math.min(c.n+1,P.passos.length)+'/'+P.passos.length+' adiada. '+cadNextLine(c.c,c.n)};}
 if(kind==='cad_incluir'){const c=cadDraft;if(!c||c.p!==p||c.id!==r.id||c.next!==date)return {p,id:r.id,kind,ok:false,text:'Confira a cadência e a data.'};if(cadGet(p,r.id)?.st==='ativa')return {p,id:r.id,kind,ok:false,text:'Card já está em cadência.'};const P=cadCfg()[c.c];cad={c:c.c,n:c.n,start:c.start,last:c.last,total:P.passos.length,ch:'note',note:(c.n?'Retomada '+c.n+'/'+P.passos.length+' · '+P.nome+' · incluído na cadência (tentativa '+c.n+' feita em '+dm(c.last)+'). ':'Cadência · '+P.nome+' · incluído na cadência. ')+cadNextLine(c.c,c.n)};}
 if(kind==='cadencia'&&rbOff(date))return {p,id:r.id,kind,ok:false,text:'Escolha um dia útil.'};
 const preset=Object.hasOwn(CARD_RESULTS,kind)?CARD_RESULTS[kind]:null;
 if((preset||kind==='aguardando')&&attended){
  const stage=stageOf(d);
  if(ownerOf(d)!=='mine'||!stage||!isOpenOpportunity(d)||!noDraft(d)||hasOtherModal())return {p,id:r.id,kind,ok:false,text:'Confira o responsável, o estado do card e os rascunhos no CRM.'};
  return {p,id:r.id,kind,mode:'label',stage,ok:true,text:'#'+r.id+' já foi atendido hoje. Marcar “'+RESULT_LABEL[kind]+'” só no gerenciador, sem novo registro ou alteração do prazo no CRM.'};
 }
 let fresh=false;
 if((kind==='retomar'||kind==='cadencia')&&attended||kind==='cad_adiar'||kind==='cad_incluir'){let t=null;try{t=scheduleTarget(d,r);}catch(e){return {p,id:r.id,kind,ok:false,text:e.message};}fresh=t.mode==='new'||kind==='cad_incluir'&&t.others===0;}
 // 0.8.11.2: incluir na cadência com um compromisso conclui o atual e registra o novo com a nota da cadência (caminho do atendimento). Só com várias atividades reagenda a próxima ação.
 if(!fresh&&((kind==='retomar'||kind==='cadencia')&&attended||kind==='cad_adiar'||kind==='cad_incluir')){let a=null,others=0;try{const t=scheduleTarget(d,r);a=t.task;others=t.others;}catch(e){return {p,id:r.id,kind,ok:false,text:e.message};}const time=a.due.slice(11);if(!followValid(date,time))return {p,id:r.id,kind,ok:false,text:'Escolha uma data futura.'};if(a.due===date+' '+time)return {p,id:r.id,kind,ok:false,text:'O compromisso já está nesse prazo.'};
  const why=kind==='cad_incluir'?', sem novo atendimento. Inclui na cadência '+cadCfg()[cad.c].nome+(cad.n?' com a tentativa '+cad.n+' feita em '+dm(cad.last):'')+'; a tentativa '+(cad.n+1)+' fica nessa data.':kind==='cad_adiar'?', sem novo atendimento. A tentativa da cadência passa para essa data.':kind==='cadencia'?', sem novo atendimento (o de hoje já foi registrado). Conta como a tentativa '+cad.n+' de '+cad.total+' só no Gerenciador.':', sem novo atendimento (o de hoje já foi registrado).';
  const memo=cad?.note||'';
  return {p,id:r.id,kind,stage:stageOf(d),mode:'reschedule',ok:true,date,time,task:a,cad,memo,many:others>0,text:'Muda o compromisso pendente de '+dm(a.due.slice(0,10))+' para '+dm(date)+' às '+time+why+(others?' As outras '+others+' atividades pendentes ficam como estão.':'')+(memo?' Observação no CRM: “'+memo+'”':'')};}
 if(!preset&&!['retomar','aguardando','cadencia','cad_adiar','cad_incluir'].includes(kind))return {p,id:r.id,kind,ok:false,text:'Resultado inválido.'};
 const channel=cad?.ch||preset?.channel||'whatsapp',days=kind==='sem_resposta'?(rec?.misses>=2?3:1):5;
 const hasFuture=liveState(r)==='ok',keep=hasFuture&&!swap&&!['retomar','cadencia','cad_adiar','cad_incluir'].includes(kind);
 const slot=currentSlot(d),requested=date||quickDay(days);
 const choice=keep?{date:slot.slice(0,10),time:slot.slice(11)}:quickSlot(ctx,requested,kind==='retomar');
 if(!choice){
  // 0.9.5.2: diz o motivo em vez de um aviso genérico (data antes de amanhã, inválida ou dia lotado pelo limite diário).
  const why=!validDay(requested)?'Data inválida. Escolha a data de novo.':requested<followDate(1)?'A data precisa ser a partir de amanhã ('+dm(followDate(1))+'). Escolha outra data.':kind==='retomar'?'Sem horário livre em '+dm(requested)+' (limite diário do Lote atingido ou horários das 09:00 às 17:45 ocupados). Escolha outra data.':'Sem horário disponível a partir de '+dm(requested)+'. Revise o limite diário ou escolha outra data.';
  return {p,id:r.id,kind,ok:false,text:why};
 }
 const {date:dt,time}=choice;
 const note=cad?.note||preset?.note||(kind==='retomar'?resultResumeNote(dt):RESULT_WAIT_NOTE);
 let plan;try{plan=followPlan(d,r,dt,time,note,true,channel,keep);}catch{return {p,id:r.id,kind,ok:false,text:'Aguardando controles do CRM.'};}
 if(!plan.ok)return {p,id:r.id,kind,ok:false,text:plan.reason};
 const old=plan.oldTask;
 if(keep)return {p,id:r.id,kind,mode:'register',ok:true,date:dt,time,note,plan,channel,stage:stageOf(d),keep:true,swap:false,
  text:'#'+r.id+' · '+QUICK_CHANNELS[channel].label+' · “'+note+'” Mantém o retorno de '+dm(dt)+' às '+time+' (#'+old.key+'). Registra só o contato.'};
 const detail=old?(hasFuture?' Substitui o compromisso FUTURO de ':' Após conferência, conclui o compromisso de ')+old.due+' (#'+old.key+').':'';
 if(hasFuture&&old.due===dt+' '+time)return {p,id:r.id,kind,mode:'register',ok:false,requested,hasFuture,swap,text:'O retorno já está neste horário. Mantenha a atividade ou escolha outro prazo.'};
 return {p,id:r.id,kind,mode:'register',ok:true,date:dt,time,note,plan,channel,keep:false,swap,requested,hasFuture,stage:stageOf(d),cad,text:'#'+r.id+' · '+QUICK_CHANNELS[channel].label+' · “'+note+'” '+((kind==='cad_incluir'||kind==='cad_adiar')&&!old?'Card sem compromisso: cria o compromisso da tentativa '+Math.min(cad.n+1,cad.total)+' em ':kind==='cad_incluir'?'Novo compromisso da tentativa '+Math.min(cad.n+1,cad.total)+' em ':cad?(cad.n<cad.total?'Próxima tentativa em ':'Conferência final em '):'Retorno em ')+dm(dt)+' às '+time+'.'+detail};
}
async function resultConfirm(ctx,prev){
 const {r,p}=ctx;if(cardMoving||resultRunning||scanning||busy||followRunning||quickRunning)throw Error('Aguarde a operação atual.');assertCardFree(p,r.id);
 checkMessageDraft(ctx);
 const live=quickContext();
 if(!live||live.d!==ctx.d||live.p!==p||live.r.id!==r.id)throw Error('Card mudou. Revise a prévia.');
 const fresh=resultPreview(live,prev.kind,prev.requested||prev.date,prev.swap);if(fresh.keep!==prev.keep||fresh.stamp!==prev.stamp||activePipeline()!==p||fresh.id!==r.id||prev.id!==r.id||prev.p!==p||prev.stage!==fresh.stage||prev.task&&(!fresh.task||!taskSame(prev.task,fresh.task))||prev.plan&&!sameFollowPlan(prev.plan,fresh.plan)||!fresh.ok||fresh.mode!==prev.mode||fresh.text!==prev.text)throw Error(fresh.ok?'O card mudou desde a prévia. Confira de novo.':fresh.text);
 resultRunning=true;resultPending=null;resultResumeOpen=null;resultMsg=null;quickSync();
 try{
  if(prev.mode==='label'){
   await executionLock(async()=>{
    assertCardFree(p,r.id);
    if(resultStamp(p,r.id)!==prev.stamp)throw Error('Resultado alterado em outra aba.');
    mutationContext(ctx.d,r,prev.stage,{pipeline:p});
    resultSet(p,r.id,prev.kind);
   });
   // 0.9.3.0: só a classificação local, sem gravação no CRM: o evento fica como informado pelo usuário.
   if(EV_FROM_RESULT[prev.kind]){const [type,channel]=EV_FROM_RESULT[prev.kind];evRecord({pipe:p,opp:r.id,type,channel,status:'informado_usuario',source:'classificacao',occurredAt:null,key:followDate(0)+'.'+prev.kind});}
   resultMsg={p,id:r.id,kind:'ok',text:'Classificação local atualizada · '+RESULT_LABEL[prev.kind]+'.'+cadAutoAnswer(p,r.id,prev.kind)};return true;
  }
  else if(prev.mode==='native'){await openLoss(r,p,prev.stage);}
  else if(prev.mode==='reschedule'){rescheduleFeedback=null;const outcome=await rescheduleRun(r,p,fresh.task,fresh.date,fresh.time,prev.stage,{many:fresh.many===true,note:fresh.memo||''});const ok=outcome?.confirmed&&outcome.historyVerified;let cadOk=true;if(ok){if(prev.kind==='cadencia')cadOk=cadAdvance(p,r.id,fresh.cad,fresh.date);else if(prev.kind==='cad_adiar')cadOk=cadDefer(p,r.id,fresh.date);else if(prev.kind==='cad_incluir'){const c=fresh.cad;cadOk=!cadGet(p,r.id)||cadGet(p,r.id).st!=='ativa';if(cadOk){cadPut(p,r.id,{c:c.c,n:c.n,start:c.start,next:fresh.date,st:'ativa',fim:'',resp:null,hist:c.last?[c.last]:[],set:followDate(0)});cadDraft=null;}}else resultSet(p,r.id,'retomar',fresh.date);}resultMsg={p,id:r.id,kind:ok&&cadOk?'ok':'error',text:ok?(prev.kind==='cad_incluir'?'Incluído na cadência. Próxima fase em ':prev.kind==='cad_adiar'?'Tentativa adiada para ':prev.kind==='cadencia'?'Tentativa '+fresh.cad.n+' contada. Próxima em ':'Retomar em ')+dm(fresh.date)+': prazo conferido.'+(cadOk?'':' A cadência local não foi atualizada; confira o card.'):(rescheduleFeedback?.id===r.id?rescheduleFeedback.text:'Reagendamento não feito.')};}
  else{
   followFeedback=null;
   const ok=await followRegister(r,p,fresh.date,fresh.time,fresh.note,true,fresh.plan,fresh.channel,true,fresh);
   if(ok==='cancelled'){resultMsg={p,id:r.id,text:'Cancelado. Compromisso preservado.'};return false;}
   if(prev.kind==='cad_incluir'||prev.kind==='cad_adiar'){
    let cadOk=false;
    if(ok===true){const c=fresh.cad;if(prev.kind==='cad_incluir'){cadOk=!cadGet(p,r.id)||cadGet(p,r.id).st!=='ativa';if(cadOk){cadPut(p,r.id,{c:c.c,n:c.n,start:c.start,next:fresh.date,st:'ativa',fim:'',resp:null,hist:c.last?[c.last]:[],set:followDate(0)});cadDraft=null;}}else cadOk=cadDefer(p,r.id,fresh.date);}
    resultMsg={p,id:r.id,kind:ok&&cadOk?'ok':'error',text:ok?(prev.kind==='cad_incluir'?'Incluído na cadência. '+(fresh.plan?.oldTask?'Compromisso anterior concluído e novo criado para ':'Compromisso criado para '):'Tentativa adiada. Compromisso criado para ')+dm(fresh.date)+' e conferido.'+(cadOk?'':' A cadência local não foi atualizada; confira o card.'):(followFeedback?.id===r.id?followFeedback.text:'Registro não confirmado. Confira o card antes de repetir.')};
    return ok===true;
   }
   // 0.9.6.0: na cadência, a confirmação diz a tentativa e o próximo contato (só depois de conferido no CRM).
   if(ok===true&&prev.kind==='cadencia'&&fresh.cad){resultMsg={p,id:r.id,kind:'ok',text:'✓ Tentativa '+fresh.cad.n+' registrada sem retorno. Próximo contato agendado para '+dm(fresh.date)+' às '+fresh.time+' (conferido no CRM).'+cadAutoAnswer(p,r.id,prev.kind)};return true;}
   resultMsg={p,id:r.id,kind:ok?'ok':'error',text:ok?RESULT_LABEL[prev.kind]+' registrado e conferido.'+(fresh.keep?' Retorno mantido em ':' Retorno em ')+dm(fresh.date)+'.'+(ok===true?cadAutoAnswer(p,r.id,prev.kind):''):(followFeedback?.id===r.id?followFeedback.text:'Registro não confirmado. Confira o card antes de repetir.')};
   return ok===true;
  }
 }finally{resultRunning=false;quickSync();}
}
// 0.9.4.1: põe Conferir ganho e Preparar venda logo depois do botão Ganho do cabeçalho do CRM.
// Se o CRM redesenhar o cabeçalho, volta a pôr; se o botão Ganho sumir, os dois voltam para o menu ⋯.
function headSync(d,h){
 const head=h._head,won=one('header .crm360-occ-mark-won[data-id]',d);
 // 0.12.0.0: classList.remove regrava o atributo mesmo sem a classe. O observador do card via uma mudança e refazia tudo, ~8 vezes por segundo com o card parado.
 const menu=on=>{if(head.classList.contains('sphubs-head-menu')!==on)head.classList.toggle('sphubs-head-menu',on);};
 if(won){if(head.previousElementSibling!==won)won.after(head);menu(false);}
 else{const box=h.querySelector('.sr-menu-card');if(box&&head.parentElement!==box)box.prepend(head);menu(true);}
}
function resultSync(ctx,host){
 const {d,r,p}=ctx;let h=host.querySelector(':scope > [data-sphubs-result]');
 if(!h){h=document.createElement('div');h.dataset.sphubsResult='';h.className='sphubs-result';
  const sen=el('div','',h,'sr-sentinel');sen.hidden=true;sen.setAttribute('role','alert');
  const st=el('span','',h,'sr-state');st.setAttribute('role','status');
  const row=el('div',undefined,h,'sr-row');const lab=el('span','',row,'sr-label');
  const mk=(t,cls,parent=row)=>{const b=el('button',t,parent,cls);b.type='button';return b;};
  for(const key of ['sem_resposta','whatsapp'])mk(CARD_RESULTS[key].label,'sr-btn sr-fast').dataset.result=key;
  mk('Aguardando','sr-btn sr-wait').title='Aguardando retorno';mk('Retomar em…','sr-btn sr-resume');
  const outcomes=el('select',undefined,row,'sr-outcome');outcomes.setAttribute('aria-label','Outros resultados do atendimento');
  outcomes.add(new Option('Outros…',''));
  for(const [key,item] of Object.entries(CARD_RESULTS).slice(2))outcomes.add(new Option(item.label,key));
  mk('Mais ▸','sr-more');
  // 0.8.9.0: faixa compacta. Perdido fica na linha do resultado; o que se usa pouco vai para o menu ⋯.
  mk('Perdido…','sr-btn sr-lost');
  const dots=mk('⋯','sr-dots');dots.title='Mais ações: Adiar, Sair da cadência, Mensagens';dots.setAttribute('aria-expanded','false');dots.setAttribute('aria-label','Mais ações');
  const menu=el('div',undefined,h,'sr-menu');menu.hidden=true;
  el('div',undefined,menu,'sr-menu-cad');
  const menuCard=el('div',undefined,menu,'sr-menu-card');
  dots.onclick=()=>{menu.hidden=!menu.hidden;dots.setAttribute('aria-expanded',String(!menu.hidden));};
  menuCard.addEventListener('click',e=>{if(e.target.closest('button')){menu.hidden=true;dots.setAttribute('aria-expanded','false');}});
  const tools=el('div',undefined,h,'sr-row sr-tools');
  // 0.9.4.1: Conferir ganho e Preparar venda saem do menu ⋯ e ficam no cabeçalho do CRM, ao lado do Ganho original (headSync).
  const head=document.createElement('span');head.className='sphubs-head';head.dataset.sphubsHead='';head.dataset.card=String(r.id);head.setAttribute('role','group');head.setAttribute('aria-label','Venda pelo Gerenciador');
  const won=mk('✓ Conferir ganho','sr-won',head);won.title='Confere contrato e faturas e mostra a prévia do Ganho na faixa do Gerenciador. Só grava depois de Confirmar.';
  const sale=mk('Preparar venda','sr-sale',head);sale.title='Monta itens, pagamento e textos do contrato e das cobranças. Não grava no CRM.';sale.onclick=()=>openSale(ctx,h);
  for(const ev of ['pointerdown','mousedown','dblclick','keydown','click'])head.addEventListener(ev,e=>e.stopPropagation());
  h._head=head;
  mk('Mensagens','sr-templates',menuCard).setAttribute('aria-expanded','false');
  const badge=mk('','sr-receipt',tools);badge.hidden=true;badge.onclick=()=>openSale(ctx,h,5);
  badge.style.cssText='white-space:normal;max-width:100%;font-weight:bold';
  const count=el('span','',tools,'sr-count');count.title='Cards distintos atendidos hoje pelo gerenciador neste funil e navegador. A contagem é local e não inclui outros dispositivos.';
  const pos=el('span','',tools,'sr-position');pos.hidden=true;
  mk('Próximo marcado','sr-next',tools).hidden=true;
  mk('Tentar de novo','sr-retry',tools).hidden=true;
  mk('Pular este card','sr-skip',tools).hidden=true;
  h.insertBefore(tools,st);
  messageControls(h,mk,ctx);
  const pre=el('div',undefined,h,'sr-row sr-presets');pre.hidden=true;for(const n of [1,2,3,7,15,30]){const b=mk('+'+n+'d','sr-preset',pre);b.dataset.days=String(n);}const dt=el('input',undefined,pre);dt.type='date';dt.setAttribute('aria-label','Data para retomar');
  const cf=el('div',undefined,h,'sr-confirm');cf.hidden=true;el('span','',cf,'sr-preview');const dates=el('select',undefined,cf,'sr-delay');dates.setAttribute('aria-label','Prazo do retorno');
  mk('Trocar data','sr-swap',cf).hidden=true;
  for(const n of [1,2,3,5,7,15,30]){
   const date=quickDay(n),o=new Option('+'+n+(n===1?' dia':' dias')+' · '+dm(date),String(n));
   o.disabled=date>followDate(FOLLOW_MAX_DAYS);dates.add(o);
  }
  mk('Confirmar','sr-btn sr-ok',cf);mk('Confirmar e próximo','sr-btn sr-go',cf);mk('Cancelar','sr-cancel',cf);
  h.append(menu);
  const help=lab;
  help.title='Atalhos: 1 Não atendeu · 2 WhatsApp · 3 Proposta · 4 Negociação · F Feito, sem resposta (cadência) · P Próximo marcado · C Copiar dados do contrato. Enter confirma o botão em foco. Esc cancela a prévia.';
  lab.textContent='Resultado';for(const ev of ['pointerdown','mousedown','dblclick','keydown','click'])h.addEventListener(ev,e=>e.stopPropagation());
  const actions=host.querySelector(':scope > .sphubs-quick-actions');if(actions)host.insertBefore(h,actions);else host.append(h);
 }
 headSync(d,h);
 receiptBadge(ctx,h);
 {const sen=h.querySelector('.sr-sentinel'),t=sentinelText('card')||sentinelText('kanban');if(sen&&sen.textContent!==t){sen.textContent=t;sen.hidden=!t;}}
 const results=resultNow()[p]||{},rec=results[r.id],today=followDate(0),attended=rec?.attended&&rec.day===today;
 const total=Object.values(results).filter(x=>x.attended&&x.day===today).length;
 const count=h.querySelector('.sr-count'),tally=total+(total===1?' card atendido hoje':' cards atendidos hoje');
 if(count.textContent!==tally)count.textContent=tally;
 if(resultLostWatch)try{resultLostCheck();}catch(e){say(e.message);}
 const mine=x=>x?.p===p&&x.id===r.id;if(resultPending&&!mine(resultPending))resultPending=null;if(resultResumeOpen&&!mine(resultResumeOpen))resultResumeOpen=null;
 const running=cardMoving||resultRunning||scanning||busy||followRunning||quickRunning,blocked=cardBlocked(p,r.id);
 const st=h.querySelector('.sr-state'),lab=h.querySelector('.sr-label'),pre=h.querySelector('.sr-presets'),dt=pre.querySelector('input'),cf=h.querySelector('.sr-confirm'),pv=h.querySelector('.sr-preview'),ok=h.querySelector('.sr-ok'),cancel=h.querySelector('.sr-cancel'),more=h.querySelector('.sr-more');
 const labelText=attended?'Classificar':rec?'Atualizar':'Resultado';if(lab.textContent!==labelText)lab.textContent=labelText;
 const m=mine(resultMsg)?resultMsg:null;const text=resultRunning||followRunning?'Gravando e conferindo. Não troque de card.':blocked?(rescheduleHistoryPending(p,r.id)?RESCHEDULE_HISTORY_PENDING:'Pendência deste card · confira na aba Pendências.'):m?.text||resultStatusText(rec);
 if(st.textContent!==text)st.textContent=text;const kind=m?.kind||(rec&&!rec.result&&attended?'warn':'');if(st.dataset.kind!==kind)st.dataset.kind=kind;
 for(const b of [...h.querySelectorAll('.sr-btn:not(.sr-ok),.sr-preset'),h._head.querySelector('.sr-won')])b.disabled=running||blocked;dt.disabled=running||blocked;
 for(const b of h.querySelectorAll('.sr-btn:not(.sr-ok)'))b.classList.toggle('sr-current',!!rec?.result&&(b.dataset.result===rec.result||b.classList.contains({aguardando:'sr-wait',retomar:'sr-resume',perdido:'sr-lost'}[rec.result])));
 pre.hidden=!resultResumeOpen;dt.min=followDate(1);dt.max=followDate(FOLLOW_MAX_DAYS);
 cf.hidden=!resultPending;if(resultPending){if(pv.textContent!==resultPending.text)pv.textContent=resultPending.text;pv.dataset.kind=resultPending.ok?'':'error';ok.hidden=!resultPending.ok;ok.disabled=running||blocked||!resultPending.ok;}
 more.textContent=quickMoreOpen?'Menos ▾':'Mais ▸';more.title='Novo atendimento completo, concluir atividades e reagendar';
 const ask=(kind,date,swap=false)=>{
  if(running||blocked||!cardMatches(ctx,h))return;
  resultMsg=null;resultPending=resultPreview(ctx,kind,date,swap);quickSync();
 };
 const menu=h.querySelector('.sr-outcome'),delay=h.querySelector('.sr-delay'),go=h.querySelector('.sr-go');
 menu.disabled=running||blocked;
 menu.onchange=()=>{const kind=menu.value;menu.value='';resultResumeOpen=null;if(kind)ask(kind);};
 for(const b of h.querySelectorAll('.sr-fast'))b.onclick=()=>{resultResumeOpen=null;ask(b.dataset.result);};
 const prev=resultPending,round=currentRound(ctx),next=h.querySelector('.sr-next'),pos=h.querySelector('.sr-position');
 const hasNext=round&&round.i+1<round.keys.length;
 pos.hidden=!round;next.hidden=!hasNext||!!prev||!!resultResumeOpen;next.disabled=running||blocked||!!prev||!!resultResumeOpen;
 const retry=h.querySelector('.sr-retry'),skip=h.querySelector('.sr-skip'),q=cardRound;
 const failed=validRound(q,p)&&q.failed!=null&&sameMarks(q)&&(q.keys[q.failed]===r.id||q.keys[q.i]===r.id);
 retry.hidden=!failed||!!prev;skip.hidden=retry.hidden||q.failed+1>=q.keys.length;
 retry.disabled=skip.disabled=running||blocked;
 if(failed){
  next.hidden=true;
  retry.onclick=()=>nextMarked(q,ctx,false,q.failed);
  skip.onclick=()=>nextMarked(q,ctx,false,q.failed+1);
 }
 if(round){
  pos.textContent=(round.i+1)+' de '+round.keys.length+' marcados'+(hasNext?' · próximo #'+round.keys[round.i+1]:' · fim dos marcados');
  next.onclick=()=>nextMarked(round,ctx);
 }
 go.hidden=failed||!hasNext||!prev?.ok||!['register','label'].includes(prev.mode);
 go.disabled=running||blocked||go.hidden;
 const swap=h.querySelector('.sr-swap');
 swap.hidden=!(prev?.keep||prev?.hasFuture&&prev.kind!=='retomar');
 swap.textContent=prev?.keep?'Trocar data…':'Manter retorno atual';
 swap.disabled=running||blocked;
 swap.onclick=()=>ask(prev.kind,undefined,prev.keep);
 delay.hidden=prev?.mode!=='register'||prev.kind==='retomar'||!!prev.keep;delay.disabled=running||blocked;
 if(!delay.hidden){
  delay.value=[...delay.options].find(o=>quickDay(+o.value)===(prev.requested||prev.date))?.value||'';
  delay.onchange=()=>ask(prev.kind,quickDay(+delay.value),prev.swap);
 }
 h.querySelector('.sr-wait').onclick=()=>{resultResumeOpen=null;ask('aguardando');};
 h.querySelector('.sr-resume').onclick=()=>{resultPending=null;resultResumeOpen=resultResumeOpen?null:{p,id:r.id};quickSync();};
 h.querySelector('.sr-lost').onclick=()=>{resultResumeOpen=null;ask('perdido');};
 h._head.querySelector('.sr-won').onclick=async()=>{resultResumeOpen=null;resultMsg=null;resultPending={p,id:r.id,ok:false,text:'Conferindo contrato e faturas…'};const request=resultPending;quickSync();let pv;try{pv={...await wonPreview(ctx),mode:'won'};}catch(e){pv={p,id:r.id,ok:false,text:'Não foi possível conferir: '+e.message};}if(resultPending===request&&activePipeline()===p&&drawer()===d&&drawerIdentity(d)[0]===r.id)resultPending=pv;quickSync();};
 for(const b of pre.querySelectorAll('.sr-preset')){
  b.disabled=running||blocked||quickDay(+b.dataset.days)>followDate(FOLLOW_MAX_DAYS);
  b.onclick=()=>{const v=quickDay(+b.dataset.days);dt.value=v;ask('retomar',v);};
 }
 dt.onchange=()=>{if(dt.value)ask('retomar',dt.value);};
 cancel.onclick=()=>{resultPending=null;resultResumeOpen=null;quickSync();};
 const approve=async advance=>{
  if(!prev?.ok||prev!==resultPending||!cardMatches(ctx,h)||running)return;
  try{
   if(advance){if(!hasNext||currentRound(ctx)!==round)throw Error('Seleção alterada.');checkAdvanceDrafts(ctx);}
   if(prev.mode==='won'){checkMessageDraft(ctx);resultPending=null;await wonConfirm(ctx,prev);quickSync();return;}
   const success=await resultConfirm(ctx,prev);
   if(success&&advance){
    const current=quickContext();
    if(!current||current.r.id!==r.id||current.p!==p){say('Atendimento confirmado. Card mudou, avanço cancelado.');return;}
    await nextMarked(round,current,true);
   }
  }catch(e){recordQuickAttempt(p,r.id,'result',e.message);resultMsg={p,id:r.id,kind:'error',text:e.message};resultPending=null;quickSync();}
 };
 ok.onclick=()=>approve(false);go.onclick=()=>approve(true);
 more.onclick=()=>{quickMoreOpen=!quickMoreOpen;quickSync();};
 try{cadSync(ctx,h);}catch(e){console.warn('SPHubs cadência',e);}
}
