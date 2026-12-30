// 0.11.0.0: as fichas que sobem na janela nova. Cada ação pede só o que precisa, diz quem fica de fora e grava com um botão.
function ifOpen(s){ifV.sheet={ids:[],pick:{},...s};if(ifV.min){ifV.min=false;ifV.back=true;}ifSheet();ifDrawNow();ifUI.sheet.querySelector('button.chip,input,button.go')?.focus({preventScroll:true});}
function ifCloseSheet(){if(!ifV.sheet)return;ifV.sheet=null;ifUI.cover.hidden=true;ifUI.sheet.replaceChildren();if(ifV.back){ifV.back=false;ifV.min=true;}ifFoot();}
function ifSheet(){
 const s=ifV.sheet,u=ifUI,box=u.sheet;if(!s){u.cover.hidden=true;return;}
 const top=box.scrollTop,fk=u.sh.activeElement?.dataset?.fk||'';u.cover.hidden=false;box.replaceChildren();
 const h=el('div',undefined,box,'hd'),title=el('h2','',h);ifB(h,'Voltar',ifCloseSheet,'back');const text=el('p','',box,'mut');
 const x={box,head:(t,d='')=>{title.textContent=t;box.setAttribute('aria-label',t);text.textContent=d;text.hidden=!d;},
  group(name,opts,cur,pick){const g=el('div',undefined,box,'grp');if(name)el('div',name,g,'gn');const w=ifWrap(g);for(const [k,t] of opts)ifChip(w,t,cur===k,()=>{pick(k);ifSheet();}).dataset.fk='c'+name+k;return g;},
  input(label,type,value,on){const l=el('label',undefined,box,'fld');el('span',label,l);const e=el(type==='area'?'textarea':'input',undefined,l);if(type!=='area')e.type=type;else e.rows=6;e.value=value;e.dataset.fk='i'+label;e.setAttribute('aria-label',label);e.oninput=()=>on(e.value,e);return e;},
  out(list){if(!list.length)return;const by=new Map();for(const [c,w] of list)by.set(w,[...(by.get(w)||[]),c.nome]);el('p',(list.length===1?'Fica 1 de fora: ':'Ficam '+list.length+' de fora: ')+[...by].slice(0,4).map(([w,l])=>(l.length===1?l[0]+' ':l.length+' ')+(l.length>1?w.replace(/^é de/,'são de').replace(/^tem/,'têm').replace(/^está/,'estão').replace(/^ainda não foi lido/,'ainda não foram lidos'):w)).join('; ')+'.',box,'note');},
  go(t,ready,fn,cls=''){const b=ifB(box,t,()=>ready?fn():null,'go '+cls+(ready?'':' off'),'go');b.disabled=!ready;return b;},
  row(t,d,cls=''){const r=el('div',undefined,box,'row'),b=el('span',undefined,r,'nm');el('strong',t,b);el('small',d,b,cls);return r;}};
 (IF_SHEETS[s.k]||(s.k.startsWith('f:')?IF_SHEETS.filtro:IF_SHEETS.cliente))(x,s);
 box.scrollTop=top;if(fk)[...box.querySelectorAll('[data-fk]')].find(e=>e.dataset.fk===fk)?.focus({preventScroll:true});
}
// Data e hora lado a lado, com o botão que diz exatamente o que vai ser gravado.
function ifWhenInputs(x,p,label,go,can){
 const g=el('div',undefined,x.box,'two'),ready=()=>validDay(p.date)&&p.date<=followDate(FOLLOW_MAX_DAYS)&&/^\d{2}:\d{2}$/.test(p.time)&&future(p.date,p.time);let b=null,note=null;
 const sync=()=>{const ok=ready();b.disabled=!ok||!can;b.className='go'+(b.disabled?' off':'');b.textContent=label(ok);note.textContent=ok&&rbOff(p.date)?'Este dia é fim de semana ou feriado.':'';note.hidden=!note.textContent;};
 const i=x.input('Data','date',p.date,v=>{p.date=v;for(const c of x.box.querySelectorAll('.chip'))c.className='chip';if(!p.own&&validDay(v)){p.time=ifRetTime(v);t.value=p.time;}sync();});i.min=followDate(0);i.max=followDate(FOLLOW_MAX_DAYS);
 const t=x.input('Hora','time',p.time,v=>{p.time=v;p.own=true;sync();});g.append(i.parentElement,t.parentElement);
 note=el('p','',x.box,'note');b=x.go('',true,()=>{if(!ready())throw Error('Escolha data e hora a partir de agora.');go();});sync();return b;
}
const ifWhom=n=>'Vale para '+ifS(n,'cliente','clientes')+'.';
const msgJoin=l=>l.length>1?l.slice(0,-1).join(', ')+' e '+l.at(-1):l.join('');
const IF_SHEETS={
 cliente(x,s){
  const c=ifFind(s.ids[0]),h=c.s?.hist||[];
  x.head(c.nome,['Card nº '+c.id,ifWho(c.ownerId),c.stage,ifTagText(c),c.valor,ifWhen(c.due)].filter(Boolean).join(', ')+'.');
  if(c.mine)el('p',ifStep(c)+(c.s&&c.s.next&&c.kind!=='conv'&&c.kind!=='fora'?', '+ifWhen(c.s.next).toLowerCase():'')+'.'+(h.length?' Já feitas em '+h.map(dm).join(', ')+'.':''),x.box);
  if(ifBusyText(c))el('p',ifBusyText(c)+'.',x.box,'note');
  else{const w=c.mine?jnBlock(c.r):'';if(w)el('p','Este card '+w+'.',x.box,'note');}
  ifGroupsDraw(x.box,c);x.go('Abrir card no CRM',true,()=>ifOpenCard(c.id,c.p));
 },
 reagendar(x,s){
  const {ok,out}=ifSplit(s.ids,ifWhyNot),p=s.pick;x.head('Reagendar para quando?',ifWhom(s.ids.length)+' Fim de semana e feriado já ficam de fora.');
  const days=[];let d=jnUtil(followDate(1));while(days.length<4){days.push([d,ifWeek(d)+' '+dm(d)]);d=jnUtil(rbAddDays(d,1));}
  x.group('',days,p.date,k=>{p.date=k;p.other='';});
  // Um cliente fora da cadência: escolhe também a hora. Em vários, cada um mantém a sua.
  const only=ok.length===1&&s.ids.length===1&&ok[0].s?.st!=='ativa'?ok[0]:null;
  if(only){
   if(!p.date){p.date=jnUtil(quickDay(ifRet().dias));}
   if(!p.time)p.time=jnCards()[only.id]?.pend.find(q=>q.mine)?.due.slice(11)||ifRetTime(p.date);
   ifWhenInputs(x,p,ready=>ready?'Reagendar para '+ifWeek(p.date)+' '+dm(p.date)+' às '+p.time:'Escolha data e hora a partir de agora',()=>ifAct([only.id],'mudar',{date:p.date,time:p.time}),true);return;
  }
  const btn=()=>{const day=p.date&&jnUtil(p.date);b.disabled=!(ok.length&&day);b.className='go'+(b.disabled?' off':'');b.textContent=!ok.length?'Nenhum pode ser reagendado':day?'Reagendar '+ok.length+' para '+ifWeek(day)+' '+dm(day):'Escolha a data';};
  const i=x.input('Outra data','date',p.other||'',v=>{p.other=v;p.date=validDay(v)&&v>=followDate(1)&&v<=followDate(FOLLOW_MAX_DAYS)?v:'';for(const c of x.box.querySelectorAll('.chip'))c.className='chip';btn();});i.min=followDate(1);i.max=followDate(FOLLOW_MAX_DAYS);
  x.out(out);const b=x.go('',true,()=>ifAct(ok.map(c=>c.id),'mudar',{date:jnUtil(p.date)}));btn();
 },
 // Atendimento fora da cadência: a data e a hora vêm sugeridas e nada vai para o CRM antes do botão.
 retorno(x,s){
  const p=s.pick,R=CARD_RESULTS[p.res],c=ifFind(s.ids[0]),why=ifWhyNot(c),first=p.res==='proposta'?Math.max(1,cadCfg().proposta.passos[0][0]):ifRet().dias;
  if(!p.date){p.date=jnUtil(quickDay(first));p.time=ifRetTime(p.date);}
  x.head(R.label,c.nome+'. Confira o próximo contato antes de gravar.'+(p.res==='proposta'?' O cliente entra na cadência de proposta.':''));
  const days=[];let d=jnUtil(followDate(1));while(days.length<3){days.push([d,ifWeek(d)+' '+dm(d)]);d=jnUtil(rbAddDays(d,1));}
  if(!days.some(q=>q[0]===p.date)&&validDay(p.date))days.push([p.date,ifWeek(p.date)+' '+dm(p.date)]);
  x.group('Próximo contato',days,p.date,k=>{p.date=k;if(!p.own)p.time=ifRetTime(k);});
  const b=ifWhenInputs(x,p,ready=>why?'Este card '+why:ready?'Gravar para '+ifWeek(p.date)+' '+dm(p.date)+' às '+p.time:'Escolha data e hora a partir de agora',()=>ifAct(s.ids,p.res==='proposta'?'proposta':'resultado',{res:p.res,date:p.date,time:p.time}),!why);
 },
 padrao(x,s){
  const p=s.pick;x.head('Data e hora do retorno','É a sugestão que abre quando você registra um atendimento fora da cadência. Dá para mudar em cada cliente.');
  const r=x.row('Próximo contato em','Dias a partir de hoje. Fim de semana e feriado passam para o dia útil seguinte'),step=d=>()=>{p.dias=Math.min(60,Math.max(1,p.dias+d));ifSheet();};
  ifB(r,'−',step(-1),'chip','menos').setAttribute('aria-label','Menos um dia');el('strong',String(p.dias),r,'n');ifB(r,'+',step(1),'chip','mais').setAttribute('aria-label','Mais um dia');
  x.input('Hora','time',p.hora,v=>{p.hora=v;b.disabled=!v;b.className='go'+(v?'':' off');});
  const b=x.go('Salvar',true,()=>{persistChecked(localStorage,IF_RET_KEY,{dias:p.dias,hora:p.hora});ifCloseSheet();ifSay('Sugestão salva: '+ifS(p.dias,'dia','dias')+', às '+p.hora+'.');ifDrawNow();});
 },
 cadencia(x,s){
  const {ok,out}=ifSplit(s.ids,ifWhyNot),p=s.pick,cfg=cadCfg(),P=cfg[p.c],one=s.ids.length===1;
  x.head('Pôr na cadência',ifWhom(s.ids.length)+' A próxima tentativa já fica agendada.');
  x.group('Qual cadência',Object.entries(cfg).map(([c,Q])=>[c,Q.rot]),p.c,k=>{p.c=k;p.n=Math.min(p.n,cfg[k].passos.length-1);if(one&&k==='renovacao'&&!s.own&&!p.n&&s.last)Object.assign(p,{n:1,day:s.last});});
  x.group('Última tentativa que você já fez',[[0,one||p.c!=='renovacao'?'Nenhuma':'Só a abertura, se já houve contato'],...P.passos.slice(0,-1).map((_,i)=>[i+1,(i+1)+'ª'])],p.n,k=>{s.own=true;p.n=k;if(k&&!p.day)p.day=s.last||followDate(0);});
  let next='';if(one&&p.n){const d=x.input('Feita em','date',p.day,v=>{s.own=true;p.day=v;show();});d.max=followDate(0);}
  if(s.note)el('p',s.note,x.box,'mut');else if(!one&&(p.n||p.c==='renovacao'))el('p','A data da última tentativa vem do último contato no histórico de cada cliente. Quem não tem contato começa na 1ª.',x.box,'mut');
  x.out(out);const line=one?el('p','',x.box):null,b=x.go('',true,()=>ifInclude(ok.map(c=>c.id),{...p}));
  const show=()=>{next='';if(one&&ok[0])try{next=JN_ACTS.incluir(ok[0].r,{c:p.c,n:p.n,day:p.day}).next.next;}catch{}if(line)line.textContent=next?(p.n+1)+'ª tentativa em '+dm(next)+'.':ok.length?'Informe a data da última tentativa, até hoje.':'';const ready=ok.length>0&&(!one||!!next)&&!s.busy;b.disabled=!ready;b.className='go'+(ready?'':' off');b.textContent=ok.length?'Pôr '+ifS(ok.length,'cliente','clientes')+' na cadência':'Nenhum pode entrar na cadência';};show();
 },
 tag(x,s){
  const p=s.pick,opt={owner:p.dono||'',tag:p.tag||''},R=ifRule(),pick=opt.owner||opt.tag;
  const {ok,out}=ifSplit(s.ids,c=>{if(c.unread||c.tags==null)return 'ainda não foi lido no CRM';if(c.job||c.wait)return 'está gravando';if(!pick)return '';try{return ifSteps({owner:c.ownerId,tags:c.tags,stage:c.stageId},opt,R).length?'':'já está assim';}catch(e){return c.ownerId!==ME_ID?'é de '+ifWho(c.ownerId):e.message;}});
  x.head('Tag e responsável',ifWhom(s.ids.length)+' Mude um dos dois ou os dois.');
  x.group('Tag',[['','Não mudar'],['sync','Igual ao responsável'],...Object.entries(SAN_OWNER_TAG).slice().sort((a,b)=>(b[0]===ME_ID)-(a[0]===ME_ID)).filter(([o])=>!IF_LEFT.includes(o)).map(([,t])=>[t,sanTagCatalog[t]])],opt.tag,k=>{p.tag=k;});
  x.group('Responsável',[['','Não mudar'],...[...new Set([ME_ID,...Object.keys(USERS)])].map(k=>[k,ifWho(k)])],opt.owner,k=>{p.dono=k;});
  x.out(out);x.go(!pick?'Escolha o que mudar':ok.length?'Mudar '+ifS(ok.length,'cliente','clientes'):'Nenhum precisa ou pode mudar',!!pick&&ok.length>0,()=>ifSend(ok,()=>({how:'dados',opt}),[opt.owner&&'responsável '+ifWho(opt.owner),opt.tag&&(opt.tag==='sync'?'tag do responsável':'tag '+sanTagCatalog[opt.tag])].filter(Boolean).join(' e ')));
 },
 etapa(x,s){
  const p=s.pick,S=ifStages(),to=S.find(e=>e.id===p.etapa),{ok,out}=ifSplit(s.ids,c=>c.unread?'ainda não foi lido no CRM':c.ownerId!==ME_ID?'é de '+ifWho(c.ownerId):c.job||c.wait?'está gravando':to&&c.stageId===to.id?'já está nesta etapa':'');
  x.head('Mover para qual etapa?',ifWhom(s.ids.length));x.group('',S.map(e=>[e.id,e.name]),p.etapa,k=>{p.etapa=k;});
  x.out(out);x.go(!to?'Escolha a etapa':ok.length?'Mover '+ifS(ok.length,'cliente','clientes')+' para '+to.name:'Nenhum pode mudar',!!to&&ok.length>0,()=>ifSend(ok,()=>({how:'dados',opt:{owner:'',tag:'',stage:to.id,stageName:to.name}}),'vai para '+to.name));
 },
 perdido(x,s){
  const p=s.pick,{ok,out}=ifSplit(s.ids,c=>c.unread?'ainda não foi lido no CRM':c.job||c.wait?'está gravando':''),name=PL_REASONS.find(r=>r[0]===p.motivo)?.[1]||'',other=(p.outro||'').trim();
  x.head('Marcar como perdido','Confira a lista. Os compromissos abertos são encerrados. Depois de gravado, só reabrindo um por um no CRM.');
  x.group('Motivo',PL_REASONS,p.motivo,k=>{p.motivo=k;});
  let b;const ready=()=>ok.length>0&&!!name&&(p.motivo!=='9'||(p.outro||'').trim().length>2),sync=()=>{b.disabled=!ready();b.className='go red'+(b.disabled?' off':'');b.textContent=!ok.length?'Nenhum cliente na lista':!name?'Escolha o motivo':!ready()?'Descreva o motivo':'Marcar '+ifS(ok.length,'cliente','clientes')+' como '+(ok.length===1?'perdido':'perdidos');};
  if(p.motivo==='9')x.input('Qual motivo?','text',p.outro||'',v=>{p.outro=v;sync();});
  const l=el('div',undefined,x.box,'grp'),max=s.all?ok.length:30;for(const c of ok.slice(0,max)){const r=el('div',undefined,l,'row');const n=el('span',undefined,r,'nm');el('strong',c.nome,n);el('small',[ifWho(c.ownerId),c.stage,ifWhen(c.due)].filter(Boolean).join(', '),n);ifB(r,'Tirar',()=>{s.ids=s.ids.filter(k=>k!==c.id);ifMarks().delete(c.id);try{syncBoardMarks();}catch{}ifSheet();},'back');}
  if(ok.length>max)ifB(l,'Ver todos os '+ok.length,()=>{s.all=true;ifSheet();});
  // Do filtro Duplicados: avisa quando não sobraria nenhum card do cliente.
  if(ifDupOn()){const k=new Set(ok.map(c=>c.id));for(const g of dupNow())if(g.cards.every(c=>k.has(c.id)))el('p','Atenção: todos os cards de '+g.cards[0].nome+' estão na lista. Não ficaria nenhum aberto.',x.box,'note');}
  x.out(out);b=x.go('',true,()=>{const o=p.motivo==='9'?(p.outro||'').trim():'';ifSend(ok,()=>({how:'perder',reason:{id:p.motivo,name,other:o}}),(ok.length===1?'perdido':'perdidos')+', motivo '+name.toLowerCase(),ok.map(c=>c.id));},'red');sync();
 },
 // O texto só aparece quando nada falta. Trocar um campo monta o texto de novo; mexer no texto vale até trocar um campo.
 msg(x,s){
  const p=s.pick,v=s.v,renew=()=>p.m==='renovacao',dk=()=>renew()?'fim':'vence',data=()=>({...v,data:['renovacao','pagamento'].includes(p.m)?v[dk()]:''}),today=followDate(0);
  x.head('Mensagem pronta',s.title+'. Já escolhi a que combina com o momento. Nada é enviado sozinho.');
  x.group('',Object.entries(CARD_TEMPLATES).map(([k,t])=>[k,t[0]]),p.m,k=>{p.m=k;s.own=false;});
  if(s.note)el('p',s.note,x.box,s.loading?'mut':'note');if(s.loading)return;
  const early=()=>p.m==='pagamento'&&v.vence>today,wrong=()=>msgMissing(p.m,data(),today).length>0||early(),full=s.open||wrong();
  const set=(k,y)=>{v[k]=y;s.set.add(k);s.own=false;s.open=true;},flip=(k,y)=>()=>{set(k,v[k].includes(y)?v[k].filter(z=>z!==y):[...v[k],y]);ifSheet();};
  // Com tudo preenchido, os dados cabem numa linha e o texto aparece logo.
  if(!full){const r=x.row(msgList(msgAll(v),'o'),[v.nome,v.empresa,data().data&&(p.m==='pagamento'?'cobrança de ':data().data<today?'venceu em ':'vence em ')+msgBR(data().data)].filter(Boolean).join(', '));ifB(r,'Trocar',()=>{s.open=true;ifSheet();},'sec','trocar');}
  const F=el('div',undefined,x.box);F.hidden=!full;
  {
   const g=el('div',undefined,F,'grp');el('div','Serviço',g,'gn');const w=ifWrap(g);for(const d of Object.keys(MSG_DOCS))ifChip(w,d,v.docs.includes(d),flip('docs',d)).dataset.fk='d'+d;
   F.append(x.input('Outro serviço','text',v.outro,y=>{set('outro',y);sync();}).parentElement);
  }
  const og=el('div',undefined,F,'grp');el('div','Órgão do outro serviço',og,'gn');{const w=ifWrap(og);for(const [k,t] of Object.entries(MSG_ORGS))ifChip(w,t[0].toUpperCase()+t.slice(1),v.orgs.includes(k),flip('orgs',k)).dataset.fk='o'+k;}
  const field=(label,k,type='text')=>{const e=x.input(label,type,v[k],y=>{set(k,y);sync();});F.append(e.parentElement);return e;},two=(...l)=>{const g=el('div',undefined,F,'two');g.append(...l.map(e=>e.parentElement));};
  const co=field('Empresa','empresa');two(field('Nome','nome'),co);
  const mine=ifB(F,'Não sei a empresa: usar “sua empresa”',()=>{set('empresa','sua empresa');ifSheet();},'sec','suaemp');mine.style.marginBottom='14px';
  let val=null;if(renew()||p.m==='pagamento'){const d=field(renew()?'Vencimento do documento':'Vencimento',dk(),'date');if(!renew()){val=field('Valor','valor');two(d,val);}}
  const gap=el('p','',x.box,'note'),area=x.input('Texto (pode mudar se quiser)','area','',y=>{s.body=y;s.own=true;});area.rows=7;
  const make=()=>msgText(p.m,data(),msgCtx());
  const b=x.go('Copiar mensagem',true,async()=>{
   if(wrong())return;const text=s.own?s.body:make();if(!text.trim())throw Error('O texto está vazio.');
   if(!await copyPhoneText(text))throw Error('O navegador não deixou copiar. Selecione o texto e copie.');ifCloseSheet();ifSay('Mensagem copiada. Cole no WhatsApp.');});
  function sync(){
   const miss=msgMissing(p.m,data(),today),bad=miss.length>0||early();og.hidden=!renew()||!v.outro.trim();mine.hidden=!!v.empresa.trim();if(val)val.parentElement.hidden=!!v.vence&&v.vence<today;
   gap.hidden=!bad;gap.textContent=miss.length?'Falta '+msgJoin(miss)+'.':'Esta cobrança ainda não venceu. Os textos valem para a que vence hoje ou está atrasada.';
   if(!s.own)s.body=bad?'':make();area.value=s.body;area.parentElement.hidden=bad;b.disabled=bad;b.className='go'+(bad?' off':'');
  }
  sync();
 },
 cadatraso(x,s){
  const l=ifCadLate([...ifSnap().values()]),ids=l.map(c=>c.id),max=s.all?l.length:30;x.head('Atrasados da cadência',l.length?'Ao reagendar, cada um continua na mesma tentativa.':'Nenhum atrasado na cadência.');
  for(const c of l.slice(0,max))ifB(x.row(c.nome,ifStep(c)+'. '+ifWhen(ifCadWhen(c)),'late'),'Atender',()=>ifOpen({k:'cliente',ids:[c.id]}));
  if(l.length>max)ifB(ifWrap(x.box),'Ver todos os '+l.length,()=>{s.all=true;ifSheet();});
  if(l.length)x.go(l.length===1?'Reagendar':'Reagendar os '+l.length,true,()=>{ifClear();ifMark(ids,true);ifV.lent=new Set(ids);ifOpen({k:'reagendar',ids});});else x.go('Pronto',true,ifCloseSheet);
 },
 agenda(x){
  const l=ifAhead([...ifSnap().values()]);x.head('Compromissos de hoje',l.length?'Quando passar da hora, o cliente vai sozinho para compromissos atrasados.':'Nenhum compromisso de hoje para vencer.');
  for(const c of l)ifB(x.row(c.nome,[c.due.slice(11),c.stage].filter(Boolean).join(', ')),'Abrir card',()=>ifOpenCard(c.id,c.p));
  x.go('Pronto',true,ifCloseSheet);
 },
 conferir(x,s){
  const l=ifChecks(),js=l.filter(e=>e.job).map(e=>e.job.jid);x.head('Para conferir',l.length?'Veja o card no CRM antes de repetir.':'Nada para conferir.');
  // Muitos de uma vez (sem permissão, CRM fora do ar): resolver um por um seria um clique por card.
  if(js.length>1){const w=ifWrap(x.box);ifB(w,'Tentar as '+js.length+' de novo',()=>{if(uiTwice)return;jnRetry(...js);ifCloseSheet();});ifB(w,s.all?'Confirmar: descartar as '+js.length:'Descartar as '+js.length,()=>{if(uiTwice)return;if(!s.all){s.all=true;ifSheet();return;}s.all=false;jnDiscard(...js);ifSheet();ifDraw();});}
  for(const e of l){
   const r=x.row(ifFind(e.id).nome,e.text,'late'),w=ifWrap(x.box);r.style.borderBottom='0';ifB(w,'Abrir card',()=>ifOpenCard(e.id,e.p));
   if(e.job){ifB(w,'Tentar de novo',()=>{if(uiTwice)return;jnRetry(e.job.jid);ifSheet();});ifB(w,'Descartar',()=>{if(uiTwice)return;jnDiscard(e.job.jid);ifSheet();ifDraw();});}
   else ifB(w,'Resolver no painel antigo',()=>{ifCloseSheet();ifSwitch('antiga');showTab('holds');});
  }
  x.go('Pronto',true,ifCloseSheet);
 },
 dias(x,s){
  const p=s.pick,cfg=s.cfg=s.cfg||Object.fromEntries(Object.entries(cadCfg()).map(([c,P])=>[c,{dias:P.passos.map(q=>q[0]),perdido:P.perdido}])),D=cfg[p.c],P=cadCfg()[p.c];
  x.head('Dias da cadência','Quantos dias depois do início cai cada tentativa.');x.group('',Object.entries(cadCfg()).map(([c,Q])=>[c,Q.rot]),p.c,k=>{p.c=k;});
  const line=(t,d,v,min,max,set)=>{const r=x.row(t,d),m=ifB(r,'−',()=>{set(v-1);ifSheet();},'chip','m'+t),n=el('strong',String(v),r,'n'),a=ifB(r,'+',()=>{set(v+1);ifSheet();},'chip','a'+t);m.setAttribute('aria-label','Menos um dia, '+t);a.setAttribute('aria-label','Mais um dia, '+t);m.disabled=v<=min;a.disabled=v>=max;};
  D.dias.forEach((v,i)=>line((i+1)+'ª tentativa',P.passos[i][3],v,i?D.dias[i-1]+1:0,i<D.dias.length-1?D.dias[i+1]-1:D.perdido-1,n=>{D.dias[i]=n;}));
  line('Sugerir perdido','Sem resposta até aqui',D.perdido,D.dias.at(-1)+1,150,n=>{D.perdido=n;});
  x.go('Salvar',true,()=>{persistChecked(localStorage,CAD_CFG_KEY,cfg);ifCloseSheet();ifSay('Dias salvos. Valem para as próximas datas.');ifDrawNow();});
 },
 crit(x,s){
  const C=s.crit;x.head('Quando sugerir perdido','Vale para '+(ifV.p==='2'?'Renovações':'Comercial')+'. O Gerenciador só sugere. Quem decide é você.');
  const line=(t,k,by,min,max)=>{const r=x.row(t,'No mínimo'),set=d=>()=>{C[k]=Math.min(max,Math.max(min,C[k]+d));ifSheet();};ifB(r,'−',set(-by),'chip').setAttribute('aria-label','Menos, '+t);el('strong',String(C[k]),r,'n');ifB(r,'+',set(by),'chip').setAttribute('aria-label','Mais, '+t);};
  line('Dias sem retorno','days',5,5,365);line('Tentativas feitas','attempts',1,1,20);
  x.go('Salvar',true,()=>{const next={...profiles,[ifV.p]:{...profiles[ifV.p],...C}};localStorage.setItem(PKEY,JSON.stringify(next));profiles=next;for(const k of ['days','attempts'])inputs[ifV.p][k].value=C[k];ifCloseSheet();ifSay('Critério salvo.');ifDrawNow();});
 },
 ganho(x,s){
  const v=s.pv;x.head('Conferir ganho',ifFind(s.ids[0]).nome);el('p',v?v.text:'Conferindo contrato e fatura no CRM…',x.box,v&&!v.ok?'note':'');
  if(v?.ok)x.go('Abrir o Ganho com '+payMoney(v.value),true,async()=>{const ctx=quickContext();if(ctx?.r.id!==s.ids[0])throw Error('Abra o card desta venda no Kanban.');ifCloseSheet();await wonConfirm(ctx,v);ifSay(msg.textContent,9000);});
  else x.go(v?'Voltar':'Conferindo…',!!v,ifCloseSheet);
 },
 filtro(x,s){
  const k=s.k.slice(2),f=ifV.f,snap=[...ifSnap().values()],n=ifShown().length;
  const name={dono:'De quem',tag:'Tag',etapa:'Etapa',comp:'Compromisso',tempo:'Tempo'}[k];x.head(name,k==='tempo'?'O CRM conta há quantos dias o card está no funil ou parado na etapa.':'A lista muda na hora.');
  const set=(key,v)=>{f[key]=v;f.dup=false;if(f.tempo&&key==='dono')f.tempo=null;ifV.limit=IF_LIST;ifDraw();};
  if(k==='dono'){const who=new Map([[ME_ID,0]]);for(const c of snap)who.set(c.ownerId,(who.get(c.ownerId)||0)+1);x.group('',[['','Todos ('+snap.length+')'],...[...who].sort((a,b)=>(b[0]===ME_ID)-(a[0]===ME_ID)||b[1]-a[1]).map(([o,q])=>[o||'livre',ifWho(o)+' ('+q+')'])],f.dono,v=>set('dono',v));if(!ifBoards[ifV.p])el('p',ifRead.busy?'Lendo os cards de todos…':'Só os seus foram lidos até agora.',x.box,'mut');}
  if(k==='tag'){const has=new Set(snap.flatMap(c=>c.tags||[]));x.group('',[['','Todas'],['nenhuma','Sem tag'],['sem','Sem a minha tag'],...Object.entries(sanTagCatalog).filter(([t])=>has.has(t)).map(([t,l])=>[t,l])],f.tag,v=>set('tag',v));}
  if(k==='etapa')x.group('',[['','Todas'],...ifStages().map(e=>[e.id,e.name])],f.etapa,v=>set('etapa',v));
  if(k==='comp')x.group('',[['','Todos'],...Object.entries(IF_COMP)],f.comp,v=>set('comp',v));
  if(k!=='tempo'){x.go('Ver '+ifS(n,'cliente','clientes'),true,()=>{ifCloseSheet();ifDrawNow();});return;}
  const p=s.pick;if(!p.kind)Object.assign(p,f.tempo?{kind:f.tempo.kind,de:String(f.tempo.days),ate:f.tempo.max==null?'':String(f.tempo.max)}:{kind:'livre',de:'30',ate:'60'});
  x.group('',[['livre','Qualquer tempo'],['funil','No funil'],['etapa','Parado na etapa']],p.kind,v=>{p.kind=v;});
  if(p.kind!=='livre'){const g=el('div',undefined,x.box,'two');for(const [l,q] of [['De quantos dias','de'],['Até quantos dias (vazio = sem limite)','ate']]){const i=x.input(l,'number',p[q],v=>{p[q]=v;});i.min='0';g.append(i.parentElement);}}
  if(s.note)el('p',s.note,x.box,'note');
  x.go(s.busy?'Contando no CRM…':'Ver clientes',!s.busy,async()=>{
   f.dup=false;if(p.kind==='livre'){f.tempo=null;ifCloseSheet();ifDrawNow();return;}
   const d=ffDays(p.de,p.ate,FF_DAYS_MAX);if(d.error){s.note=d.error;ifSheet();return;}
   s.busy=true;s.note='';ifSheet();
   try{const o={owner:f.dono==='livre'?'':f.dono,tag:'',time:p.kind,days:d.days,max:d.max,stage:''},plan=await ffRead(ifV.p,o);if(ifV.sheet!==s)return;f.tempo={kind:p.kind,days:d.days,max:d.max,ids:plan.ids};ifCloseSheet();ifV.limit=IF_LIST;ifDrawNow();}
   catch(e){s.note=e.message;}finally{s.busy=false;if(ifV.sheet===s)ifSheet();}
  });
 }
};
