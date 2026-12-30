// 0.11.0.0: a janela nova do Gerenciador, conforme a prévia aprovada pelo Caio em 24/12/2026. Quatro abas (Hoje, Clientes, Cadência,
// Resultados) e Ajustes no ícone. Marcar cards, na lista ou no Kanban, mostra o que dá para fazer com eles. Nada aqui envia mensagem a cliente.
// O painel antigo continua no script: em Ajustes, "Voltar ao painel antigo" traz ele de volta neste navegador.
const IF_KEY='sphubs-interface-v1',IF_W=410,IF_BAR=44,IF_LIST=150;
const ifSaved=read(localStorage,IF_KEY)||{};
const ifV={mode:ifSaved.mode==='antiga'?'antiga':'nova',dock:ifSaved.dock==='left'?'left':'right',pos:ifSaved.pos&&Number.isFinite(ifSaved.pos.x)&&Number.isFinite(ifSaved.pos.y)?ifSaved.pos:null,min:ifSaved.min===true||!/\/crm_kanban360\/kanban/.test(location.pathname),
 tab:'hoje',p:'',q:'',f:{dono:ME_ID,tag:'',etapa:'',comp:'',tempo:null,dup:false},cad:'hoje',per:'mes',sheet:null,limit:IF_LIST,msg:'',until:0,auto:false,round:null,undo:null,listen:0,sig:''};
let ifUI=null,ifTimer=0,ifDrag=null;
const ifOwnMarks=new Set(); // marcas do funil que não está no Kanban da tela
const ifOn=()=>ifV.mode==='nova';
function ifSave(){try{localStorage.setItem(IF_KEY,JSON.stringify({mode:ifV.mode,dock:ifV.dock,pos:ifV.pos,min:ifV.min}));}catch{}}
const ifMarks=()=>ifV.p===activePipeline()&&boardPid===ifV.p?boardSelection:ifOwnMarks;
const ifS=(n,a,b)=>n+' '+(n===1?a:b);
const IF_LEFT=['25','136','24','31']; // Amanda, Juliana, Thiago e Delmar não atendem mais (Caio, 24/12/2026)
const ifWho=k=>k===ME_ID?ME_SHORT:k?ffOwnerName(k):'Sem responsável';
const ifWeek=d=>['dom','seg','ter','qua','qui','sex','sáb'][new Date(d+'T12:00:00').getDay()];
const ifGap=(a,b)=>Math.round((new Date(a+'T12:00:00')-new Date(b+'T12:00:00'))/864e5);
// at = dia, ou dia e hora do compromisso. Com hora, o de hoje diz se já passou.
function ifWhen(at){
 if(!at)return 'Sem compromisso';const n=ifGap(at.slice(0,10),followDate(0)),h=at.slice(11);
 if(n===0&&h)return ifPast(at,ifNow())?'Atrasado desde '+h:'Hoje às '+h;
 return n<0?'Atrasado '+ifS(-n,'dia','dias'):n===0?'Hoje':n===1?'Amanhã':'Dia '+dm(at.slice(0,10));
}
// ---------- Dados da tela ----------
// Um card como a tela mostra: o que está gravado, na fila ou esperando o Desfazer. null = está saindo (perdido na fila).
function ifCardOf(c,mine,{all,queue,held}){
 const job=queue.get(c.id),pend=held.get(c.id),wait=pend?.job;if(wait?.how==='perder'||job?.how==='perder'&&job.st!=='erro')return null;
 const r=mine?jnRow(c.id,all,queue,held):null,own=mine?jnCards()[c.id]:null,set=wait?.date?wait:job?.st!=='erro'&&job?.date?job:null,due=set?set.date+(set.time?' '+set.time:''):(own?own.pend[0]?.due:c.due)||'',day=due.slice(0,10);
 return {...c,r,mine,job,wait:!!pend,due,day,late:ifPast(due,ifNow()),s:r?.s||null,P:r?.P||null,kind:r?.kind||'fora'};
}
const ifCtx=()=>({all:cadAll(),queue:jnJobs(),held:jnHeld()});
// Um retrato por desenho, com os cards do funil.
function ifSnap(p=ifV.p){
 const x=ifCtx(),out=new Map(),add=(c,mine)=>{const v=ifCardOf(c,mine,x);if(v)out.set(c.id,v);};
 for(const c of jnInfo.values())if(c.p===p)add(c,true);
 const board=ifBoards[p];
 if(board)for(const c of board.cards.values())if(!out.has(c.id)&&(c.ownerId!==ME_ID||!jnRead.complete))add(c,c.ownerId===ME_ID);
 return out;
}
// Só um card, sem montar o retrato do funil inteiro (com o card aberto isto roda 2 ou 3 vezes por segundo).
function ifOne(k,p=ifV.p){
 const own=jnInfo.get(k),b=ifBoards[p]?.cards.get(k),x=ifCtx();
 return own?.p===p&&ifCardOf(own,true,x)||b&&(b.ownerId!==ME_ID||!jnRead.complete)&&ifCardOf(b,b.ownerId===ME_ID,x)||null;
}
function ifFind(k,snap,p){
 const c=(snap?snap.get(k):ifOne(k,p))||ifLooseGet(k);if(c)return c;
 const a=liveMarkMap().get(k);return {id:k,p:ifV.p,nome:ifNames.get(k)||norm(a?.querySelector('a.crm360-card-title')?.textContent)||'Card #'+k,stage:'',ownerId:'',tags:null,day:'',kind:'fora',unread:true};
}
const ifTagText=c=>c.tags===null||c.tags===undefined?'':c.tags.length?'tag '+c.tags.map(t=>sanTagCatalog[t]||'nº '+t).join(', '):'sem tag';
const ifMyTag=()=>SAN_OWNER_TAG[ME_ID];
const ifByDay=(a,b)=>(a.due||'9')<(b.due||'9')?-1:(a.due||'9')>(b.due||'9')?1:+b.id-+a.id;
const ifByCad=(a,b)=>(a.s?.next||'').localeCompare(b.s?.next||'')||(b.s?.n||0)-(a.s?.n||0)||+b.id-+a.id;
function ifMatch(c){
 const f=ifV.f,q=fold(ifV.q),today=followDate(0);
 if(q)return fold(c.nome+' '+(c.sub||'')+' '+c.id).includes(q);
 return (!f.dono||(f.dono==='livre'?!c.ownerId:c.ownerId===f.dono))&&(!f.tag||(c.tags!=null&&(f.tag==='nenhuma'?!c.tags.length:f.tag==='sem'?!c.tags.includes(ifMyTag()):c.tags.includes(f.tag))))&&(!f.etapa||c.stageId===f.etapa)&&
  (!f.comp||(f.comp==='atrasado'?c.late:f.comp==='sem'?!c.day:f.comp==='hoje'?c.day===today&&!c.late:c.day>today))&&(!f.tempo?.ids||f.tempo.ids.has(c.id));
}
const ifFresh=c=>c.p==='2'&&c.mine&&c.kind==='fora'&&!c.s&&!c.day&&c.tags!=null&&!c.tags.length&&!c.job&&!c.wait;
// Sugestão de perdido: terminou todas as tentativas, ou passou das tentativas e dos dias escolhidos em Ajustes.
function ifHopeless(c){const s=c.s;if(!s||s.st!=='ativa'||c.job||c.wait)return false;const L=profiles[c.p];return c.kind==='fim'&&s.next<=followDate(0)||s.n>=L.attempts&&ifGap(followDate(0),s.start)>=L.days;}
const ifRenewDue=()=>new Map((driveBatch?.results||[]).filter(x=>x.due).map(x=>[x.k,x]));
// ---------- Aviso, Desfazer e desenho ----------
function ifSay(t,ms=5000){ifV.msg=t;ifV.until=Date.now()+ms;ifFoot();}
let ifSeen='';
function ifFoot(){
 const u=ifUI;if(!u||!ifOn())return;avBadge();
 const q=jnQueue(),err=q.filter(j=>j.st==='erro').length,n=q.length-err,late=q.filter(j=>j.later).length,cur=q.find(j=>j.jid===jnRun.job);
 if(jnView.msg!==ifSeen){
  ifSeen=jnView.msg;
  if(!/gravado e conferido no CRM\.$/.test(ifSeen)){ifV.msg=ifSeen;ifV.until=Date.now()+(jnPending?JN_UNDO_MS:5000);}
 }
 // Vários cards gravando: um aviso no fim, não um por card.
 if(jnView.saved&&!n){ifV.msg=jnView.saved===1?jnView.last:'Gravado no CRM: '+jnView.saved+' clientes.';ifV.until=Date.now()+5000;jnView.saved=0;}
 const toast=Date.now()<ifV.until||!!jnPending;
 u.toast.hidden=!toast;ifText(u.toastText,ifV.msg);u.undo.hidden=!jnPending;
 let t='',go='',fn=null;
 if(jnRun.pause&&n){t=jnRun.pause+' Nada se perdeu: '+ifS(n,'gravação espera.','gravações esperam.');go=jnRun.reload?'Recarregar e continuar':'Continuar';fn=()=>{if(jnRun.reload){jnRun.leaving=true;location.reload();}else jnWork();};}
 else if(cur)t='Gravando '+jnName(cur.id)+(n-late>1?', faltam '+(n-late-1):'')+'…';
 else if(n&&n===late)t='Conferindo '+ifS(n,'gravação','gravações')+' no CRM…';
 else if(n)t=ifS(n,'gravação','gravações')+' na fila'+(jnRun.step?', '+jnRun.step:'')+'…';
 if(!fn&&err){t+=(t?' ':'')+ifS(err,'gravação precisa','gravações precisam')+' de conferência.';go='Ver';fn=()=>ifOpen({k:'conferir'});}
 u.strip.hidden=!t;ifText(u.stripText,t);u.stripGo.hidden=!go;ifText(u.stripGo,go);u.stripFn=fn;
 const R=ifV.round;u.round.hidden=!R;if(R)ifText(u.roundText,'Atendendo '+(R.i+1)+' de '+R.ids.length+': '+(ifNames.get(R.ids[R.i])||'card #'+R.ids[R.i]));
 const last=R&&R.i+1>=R.ids.length;ifText(u.roundNext,last?'Terminar':'Próximo card');
 const marks=ifMarks().size;u.bar.hidden=!marks||!!ifV.sheet||toast;
 if(!u.bar.hidden)ifBar();
 ifLayout();
}
const ifText=(e,t)=>{if(e.textContent!==t)e.textContent=t;};
// A linha da leitura, embaixo do título: o que está sendo lido agora, o que deu errado e quando volta, ou a hora da última.
function ifReadText(){
 const at=t=>new Date(t).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}),bad=jnRead.error||ifRead.error;
 if(jnRead.running)return jnRead.text||'Lendo seus clientes no CRM…';if(ifRead.busy)return 'Lendo os cards de todos…';if(ifV.wait)return 'Outra aba está lendo seus clientes…';
 if(bad)return 'Leitura parou: '+bad+(ifV.again?' Tento de novo às '+at(ifV.again)+'.':'');
 if(ifV.again)return 'Você parou a leitura. Ela volta às '+at(ifV.again)+'.';
 return jnRead.at?'Lido às '+at(jnRead.at):'';
}
const ifReading=()=>jnRead.running||!!ifRead.busy||!!ifV.feeding;
// Com o botão do mouse apertado, a tela espera: trocar o botão debaixo do ponteiro faz o clique se perder.
function ifDraw(){if(!ifUI||!ifOn())return;clearTimeout(ifTimer);ifTimer=setTimeout(()=>{if(ifV.press)ifDraw();else ifDrawNow();},40);}
function ifDrawNow(){
 clearTimeout(ifTimer);const u=ifUI;if(!u||!ifOn())return;
 try{
  ifFoot();
  if(!ifV.min){
   for(const [k,b] of u.tabs)b.className='nav'+(ifV.tab===k?' on':'');
   ifText(u.title,{hoje:'Hoje, '+dm(followDate(0)),clientes:'Clientes',cadencia:'Cadência',resultados:'Resultados',ajustes:'Ajustes',avisos:'Avisos'}[ifV.tab]);u.funil.hidden=ifV.tab==='avisos';ifText(u.funil,ifV.p==='2'?'Renovações':'Comercial');
   if(ifV.tab==='avisos'){ifText(u.read,avSays());ifText(u.reload,'Atualizar');}else{ifText(u.read,ifReadText());ifText(u.reload,jnRead.running||ifRead.busy?'Parar':'Atualizar');}
   const a=ifUI.sh.activeElement,fk=a?.dataset?.fk||'',sel=a&&a.type==='search'?[a.selectionStart,a.selectionEnd]:null,top=u.main.scrollTop;
   u.main.replaceChildren();({hoje:ifHoje,clientes:ifClientes,cadencia:ifCadencia,resultados:ifResultados,ajustes:ifAjustes,avisos:ifAvisos})[ifV.tab](u.main);
   u.main.scrollTop=top;
   if(fk){const e=[...u.main.querySelectorAll('[data-fk]')].find(e=>e.dataset.fk===fk);if(e){e.focus({preventScroll:true});if(sel)e.setSelectionRange(...sel);}}
  }
  ifCardDraw();
 }catch(e){fault('interface','tela','desenhar','visual',e);ifText(u.toastText,'Falha ao montar a tela: '+e.message);u.toast.hidden=false;}
}
// ---------- Peças ----------
function ifB(parent,t,fn,cls='sec',fk=''){const x=el('button',t,parent,cls);x.type='button';if(fk)x.dataset.fk=fk;x.onclick=async()=>{try{await fn();}catch(e){ifSay(e.message);}};return x;}
function ifChip(parent,t,on,fn){const x=ifB(parent,t,fn,'chip'+(on?' on':''));x.setAttribute('aria-pressed',String(!!on));return x;}
const ifWrap=parent=>el('div',undefined,parent,'wrap');
function ifTick(parent,c){const on=ifMarks().has(c.id),x=ifB(parent,'',()=>ifMark([c.id],!on),'tick'+(on?' on':''),'t'+c.id);el('i','✓',x);x.setAttribute('aria-pressed',String(on));x.setAttribute('aria-label',(on?'Desmarcar ':'Marcar ')+c.nome);return x;}
function ifMark(ids,on){
 const m=ifMarks();if(on&&new Set([...m,...ids]).size>BOARD_MAX)throw Error('O limite é de '+BOARD_MAX+' clientes marcados.');
 for(const k of ids)on?m.add(k):m.delete(k);
 if(m===boardSelection)try{syncBoardMarks();}catch{}ifDrawNow();
}
function ifClear(){ifMarks().clear();ifOwnMarks.clear();ifV.lent=null;try{syncBoardMarks();}catch{}}
function ifBarDots(parent,c){const d=el('div',undefined,parent,'dots');d.setAttribute('aria-hidden','true');for(let i=0;i<c.P.passos.length;i++)el('span',undefined,d,'dot'+(i<c.s.n?' ok':i===c.s.n&&c.s.st==='ativa'?' now':''));return d;}
function ifStep(c){
 if(c.kind==='lendo')return 'Lendo a cadência no CRM…';if(!c.s||c.kind==='fora')return 'Fora da cadência';if(c.kind==='conv')return 'Respondeu, em conversa';
 const total=c.P.passos.length;return c.s.n>=total?'As '+total+' tentativas foram feitas':(c.s.n+1)+'ª de '+total+': '+(c.P.nomes?.[c.s.n]||c.P.passos[c.s.n][3]);
}
const ifBusyText=c=>c.job?.st==='erro'?jnLead(c.job)+': '+(c.job.err||'confira'):c.wait?'Esperando para gravar':c.job?c.job.jid===jnRun.job?'Gravando…':'Na fila para gravar':'';
// ---------- Ações ----------
// 0.12.1.0: depois de gravar, o que a pessoa marcou continua marcado, para outra mudança no mesmo grupo. Saem os perdidos (gone) e o que um atalho
// de Hoje marcou sozinho (ifV.lent). ifV.undo guarda só as marcas que saíram, para o Desfazer pôr de volta.
function ifKeep(){ifV.undo={ids:[...ifMarks()],own:ifMarks()===ifOwnMarks,lent:ifV.lent};}
function ifDone(gone=[]){
 const m=ifMarks();if(m.size&&[...m].every(k=>ifV.lent?.has(k)))ifClear();else if(gone.length){for(const k of gone)m.delete(k);try{syncBoardMarks();}catch{}}
 if(ifV.undo)ifV.undo.ids=ifV.undo.ids.filter(k=>!m.has(k));ifCloseSheet();ifDrawNow();
}
function ifAct(ids,name,opt={},opts={}){if(uiTwice)return;ifKeep();if(jnAct(ids,name,opt,opts))ifDone();else ifDrawNow();}
function ifUndo(){const u=ifV.undo;jnUndo();if(u?.ids.length){const m=u.own?ifOwnMarks:ifMarks();for(const k of u.ids)m.add(k);ifV.lent=u.lent;try{syncBoardMarks();}catch{}}ifV.undo=null;ifDrawNow();}
function ifSend(list,make,text,gone=[]){if(uiTwice)return;ifKeep();ifPut(list,make,text);ifDone(gone);}
// Por que um card não pode receber nota ou compromisso pela sua conta.
function ifWhyNot(c){return c.unread?'ainda não foi lido no CRM':!c.mine?'é de '+ifWho(c.ownerId):c.wait?'está esperando para gravar':jnBlock(c.r||{job:c.job,c:jnCards()[c.id]});}
function ifSplit(ids,why){const snap=ifSnap(),ok=[],out=[];for(const k of ids){const c=ifFind(k,snap),w=why(c);if(w)out.push([c,w]);else ok.push(c);}return {ok,out};}
// Retorno padrão de quem está fora da cadência. É só a sugestão que abre preenchida; a data e a hora se mudam antes de gravar.
const IF_RET_KEY='sphubs-retorno-padrao-v1';
function ifRet(){const v=read(localStorage,IF_RET_KEY),n=Number(v.dias);return {dias:Number.isInteger(n)&&n>=1&&n<=60?n:5,hora:/^([01]\d|2[0-3]):[0-5]\d$/.test(v.hora)?v.hora:'09:00'};}
const ifRetTime=(date,prefer)=>jnFreeTime(date,jnUsed(),prefer||ifRet().hora)||prefer||ifRet().hora;
function ifGuess(c){const s=fold(c.stage||'');return s.includes('ass')&&s.includes('pag')?'assinatura':c.s?.c==='proposta'||s.includes('negocia')?'proposta':c.p==='2'?'renovacao':c.s?.n?'ligacao':'contato';}
function ifStart(ids){const snap=ids.length>1?ifSnap():null,cs=ids.map(k=>ifFind(k,snap)),one=cs.length===1?cs[0]:null;ifOpen({k:'cadencia',ids,pick:{c:cs.every(c=>c.p==='2')?'renovacao':cs.every(c=>/novo lead/.test(fold(c.stage)))?'novo':'proposta',n:0,day:''}});if(one)ifLast(one);}
// Último contato do histórico, para sugerir a tentativa já feita. Só leitura.
async function ifLast(c){
 const x=ifV.sheet;x.note='Lendo o último contato…';ifSheet();
 try{const day=jnLastContact(await jnTimeline(c.id,'due'));if(day&&x.pick.c==='renovacao'&&!x.own)Object.assign(x.pick,{n:1,day});x.last=day;x.note=day?'Último contato no histórico: '+dm(day)+'.':'Nenhum contato no histórico.';}
 catch(e){x.note='Não consegui ler o histórico: '+e.message;}
 ifSheetSoon(x);
}
// Ficha que muda sozinha (chegou uma leitura): não troca o botão debaixo do ponteiro nem o campo em que a pessoa está digitando.
function ifSheetSoon(s){if(ifV.sheet!==s)return;if(ifV.press||['INPUT','TEXTAREA'].includes(ifUI.sh.activeElement?.tagName)){setTimeout(()=>ifSheetSoon(s),200);return;}ifSheet();}
async function ifInclude(ids,pick){
 const {c,n,day}=pick;if(ids.length===1){ifAct(ids,'incluir',{c,n,day});return;}
 if(!n&&c!=='renovacao'){ifAct(ids,'incluir',{c});return;}
 // Vários: a data da última tentativa vem do histórico de cada um. Na Renovação, quem já teve contato entra com a abertura feita.
 const opts={},bad=[],x=ifV.sheet;if(x.busy)return;x.busy=true;
 try{for(let i=0;i<ids.length;i+=JN_GROUP){x.note='Lendo o último contato: '+i+' de '+ids.length+'…';ifSheet();const ks=ids.slice(i,i+JN_GROUP);(await jnTimelines(ks)).forEach((g,j)=>{if(g.status!=='fulfilled'){bad.push(ks[j]);return;}const d=jnLastContact(g.value);opts[ks[j]]=d?{n:Math.max(1,n),day:d}:{};});if(ifV.sheet!==x)return;}}
 catch(e){x.note='Não incluí ninguém: '+e.message;return;}finally{x.busy=false;if(ifV.sheet===x)ifSheet();}
 const ok=ids.filter(k=>opts[k]);if(!ok.length)throw Error('Não consegui ler o histórico. Nada foi incluído.');
 ifAct(ok,'incluir',{c},opts);if(bad.length)jnSay(jnView.msg+' Sem leitura do histórico, ficaram de fora: '+bad.map(jnName).slice(0,3).join('; ')+(bad.length>3?' e mais '+(bad.length-3):'')+'.');
}
async function ifCloseCard(){
 const d=drawer();if(!d)return;if(!noDraft(d))throw Error('Há um texto não salvo no card aberto. Salve ou apague antes.');
 const x=one('header .crm360-occ-close[data-crm360-close-opportunity-center]',d);if(!x)throw Error('Feche o card aberto primeiro.');x.click();
 for(let i=0;i<80&&drawer();i++)await wait(100);if(drawer())throw Error('O CRM não fechou o card aberto. Feche e tente de novo.');
}
async function ifOpenCard(k,p){
 p=p||ifFind(k).p;const d=drawer(),blocked='O Chrome bloqueou a nova aba. Permita pop-ups do CRM e tente de novo.';
 if(d){if(drawerIdentity(d)[0]===k){ifCloseSheet();return;}await ifCloseCard();}
 ifCloseSheet();const a=activePipeline()===p?liveCard({id:k}):null;if(a){a.click();return;}
 // Card que o Kanban da tela não carregou: abre em outra aba, sem perder o lugar.
 if(!window.open('/admin/crm_kanban360/kanban?pipeline_id='+p+'&opportunity_id='+k,'_blank'))throw Error(blocked);
}
async function ifRoundGo(i){const R=ifV.round;if(!R)return;if(i>=R.ids.length){ifV.round=null;ifSay('Você passou por todos os marcados.');ifDrawNow();return;}await ifOpenCard(R.ids[i],R.p);R.i=i;ifDrawNow();}
// Tudo o que dá para fazer com um cliente: igual na lista, no Hoje e dentro do card.
function ifGroups(c){
 const k=[c.id],act=(n,o)=>()=>ifAct(k,n,o),to=(s,pick={})=>()=>ifOpen({k:s,ids:k,pick}),R=res=>to('retorno',{res}),live=c.s?.st==='ativa'&&c.s.n<c.P.passos.length;
 const actions=[['Mensagem pronta',()=>ifMessage(c)],['Reagendar',to('reagendar')],['Tag e responsável',to('tag')],['Mudar etapa',to('etapa')],['Perdido',to('perdido')]];
 if(!c.mine)return [['Ações',actions.filter(x=>x[0]!=='Reagendar'&&x[0]!=='Mudar etapa')]];
 if(!c.s||c.s.st!=='ativa')actions.splice(2,0,['Pôr na cadência',()=>ifStart(k)]);
 const out=[['O que aconteceu',live?[['Não respondeu',act('nao')],['Respondeu',act('resp')],['Proposta enviada',act('proposta')],['Ligação feita',act('ligacao')]]:[['Em negociação',R('negociacao')],['Proposta enviada',R('proposta')],['Cobrei assinatura',R('assinatura')],['Cobrei pagamento',R('pagamento')],['Pediu para falar depois',to('reagendar')]]],['Ações',actions]];
 if(c.s?.st==='ativa')out.push(['Cadência',[...(c.s.n?[['Voltar uma tentativa',act('etapa',{i:Math.min(c.s.n,c.P.passos.length)-1})]]:[]),['Recomeçar do início',act('inicio')],['Tirar da cadência',act('fora')]]]);
 else if(c.kind==='conv')out.push(['Cadência',[['Voltar à cadência',act('voltar')]]]);
 return out;
}
function ifGroupsDraw(parent,c,cls='chip'){const off=!!c.job||c.wait;for(const [name,opts] of ifGroups(c)){const g=el('div',undefined,parent,'grp');el('div',name,g,'gn');const w=ifWrap(g);for(const [t,fn] of opts){const x=ifB(w,t,fn,cls);x.disabled=off&&t!=='Mensagem pronta';}}}
function ifMessage(c,m=ifGuess(c),v={}){const s={k:'msg',ids:[c.id],p:c.p,title:c.nome,pick:{m},v:{nome:'',empresa:'',docs:[],outro:'',orgs:[],valor:'',fim:'',vence:'',...v},set:new Set()};ifOpen(s);ifMsgRead(ifV.sheet,c);}
// Nome, empresa, serviço e datas do card, numa leitura só. O que a pessoa já mexeu na ficha não é trocado.
async function ifMsgRead(s,c){
 s.loading=true;s.note='Lendo os dados do card…';ifSheet();
 try{
  const o=(await crmBlock(c.p,[c.id],'finance')).get(c.id);if(ifV.sheet!==s)return;
  if(!o)s.note='O CRM só manda estes dados dos seus cards. Preencha abaixo.';
  else{
   const f=msgFrom(o,dupService(o).name),bill=monState.late.filter(x=>x.client===String(o.client_id||''));
   if(bill.length===1&&!s.v.vence)Object.assign(f,{vence:bill[0].due,valor:payMoney(bill[0].total)});
   for(const [k,x] of Object.entries(f))if(!s.set.has(k)&&x.length)s.v[k]=x;
   s.note=f.docs.length||s.set.has('docs')?'':f.raw?'O card diz “'+f.raw+'”. Escolha os documentos.':'O card não diz o serviço. Escolha abaixo.';
  }
 }catch(e){s.note='Não consegui ler o card: '+e.message+' Preencha abaixo.';}
 s.loading=false;ifSheetSoon(s);
}
// ---------- Abas ----------
// Compromissos de hoje que ainda vão vencer, fora da cadência: a cadência já mostra os dela no alto de Hoje.
const ifAhead=l=>l.filter(c=>c.mine&&(!c.s||c.s.st!=='ativa')&&!c.job&&!c.wait&&!c.late&&c.day===followDate(0)).sort(ifByDay);
// Na cadência e atrasado: passou da hora do compromisso, como no CRM, ou do dia da tentativa. Quem já fez todas fica em "sem retorno".
const ifCadWhen=c=>c.late?c.due:c.s.next;
const ifCadLate=l=>l.filter(c=>c.mine&&c.s?.st==='ativa'&&!c.job&&!c.wait&&(c.late||c.s.next<followDate(0))&&!ifHopeless(c)).sort((a,b)=>ifCadWhen(a).localeCompare(ifCadWhen(b))||+b.id-+a.id);
function ifHoje(m){
 const snap=ifSnap(),all=[...snap.values()],mine=all.filter(c=>c.mine),free=c=>!c.job&&!c.wait,due=mine.filter(c=>c.kind==='hoje'&&free(c)).sort(ifByCad),next=due[0];
 const issue=ifIssue();if(issue)el('p',issue,m,'note');
 if(next){
  const h=el('div',undefined,m,'hero');el('div','Próximo cliente, '+ifS(due.length,'para hoje','para hoje'),h,'soft');el('div',next.nome,h,'big');el('div',ifStep(next)+(next.s.next<followDate(0)?'. '+ifWhen(next.s.next):''),h);
  const g=el('div',undefined,h,'two');ifB(g,'Não respondeu',()=>ifAct([next.id],'nao'),'sec','hn');ifB(g,'Respondeu',()=>ifAct([next.id],'resp'),'sec','hr');
  const l=el('div',undefined,h,'links');ifB(l,'Mensagem pronta',()=>ifMessage(next),'lk');ifB(l,'Abrir card',()=>ifOpenCard(next.id,next.p),'lk');ifB(l,'Mais opções',()=>ifOpen({k:'cliente',ids:[next.id]}),'lk');
 }else if(jnRead.complete&&!jnRead.running)el('p','Nenhuma tentativa para hoje.',m,'calm');
 const news=mine.filter(ifFresh);
 if(news.length){
  const info=ifRenewDue(),order=x=>{const a=info.get(x.id)?.age;return a==null?1e6:a<0?1e3-a:a;};news.sort((a,b)=>order(a)-order(b)||+b.id-+a.id);
  const h=el('div',undefined,m,'hd');el('h2','Renovações para começar ('+news.length+')',h);ifB(h,'Começar todas',()=>ifStart(news.map(c=>c.id)));
  for(const c of news.slice(0,ifV.more?news.length:4)){const r=el('div',undefined,m,'row'),x=info.get(c.id),b=ifB(r,'',()=>ifOpen({k:'cliente',ids:[c.id]}),'nm');el('strong',c.nome,b);el('small',x?x.due:c.valor||'Sem tag e sem compromisso',b,x?.age>0?'late':'');ifB(r,'Começar',()=>ifStart([c.id]));}
  const w=ifWrap(m);if(news.length>4)ifB(w,ifV.more?'Mostrar menos':'Ver todas as '+news.length,()=>{ifV.more=!ifV.more;ifDrawNow();});
  if(activePipeline()==='2'&&!driveBatch?.ready)ifB(w,driveBusy?'Parar de ler vencimentos':'Ver quando cada contrato vence',()=>{if(driveBusy){renewStop.click();return;}ifV.listen=Date.now()+6e5;renewRun('sync',!!(driveBatch&&!driveBatch.ready));ifDrawNow();});
  if(driveBusy)el('p',renewProgress.textContent||renewNote.textContent,m,'mut');
 }
 el('h2','Para resolver',m);
 const fora=c=>!c.s||c.s.st!=='ativa',late=mine.filter(c=>fora(c)&&c.late&&free(c)),cadLate=ifCadLate(mine),soon=ifAhead(mine),none=mine.filter(c=>fora(c)&&c.kind!=='lendo'&&!c.day&&free(c)&&!ifFresh(c)),noTag=mine.filter(c=>ifMyTag()&&c.tags!=null&&!c.tags.includes(ifMyTag())&&free(c)&&!ifFresh(c)),end=mine.filter(ifHopeless),gone=all.filter(c=>IF_LEFT.includes(c.ownerId)&&free(c)),check=ifChecks();
 let n=0;const task=(q,a,b,does,go,cls='')=>{if(!q)return;n++;const r=ifB(m,'',go,'row');el('strong',String(q),r,'num '+cls);const t=el('span',undefined,r,'nm');el('strong',q===1?a:b,t);el('small',does,t);el('span','›',r,'go1');};
 const ids=l=>l.map(c=>c.id),mark=(l,open)=>()=>{ifClear();ifMark(ids(l),true);ifV.lent=new Set(ids(l));open();};
 task(late.length,'compromisso atrasado','compromissos atrasados','Escolher a nova data de todos',mark(late,()=>ifOpen({k:'reagendar',ids:ids(late)})),'late');
 task(cadLate.length,'atrasado da cadência','atrasados da cadência','Atender um por um ou reagendar todos',()=>ifOpen({k:'cadatraso'}),'late');
 task(soon.length,'compromisso de hoje','compromissos de hoje','Ainda não venceram. Ver os horários',()=>ifOpen({k:'agenda'}));
 task(none.length,'cliente sem compromisso','clientes sem compromisso','Pôr na cadência',mark(none,()=>ifStart(ids(none))));
 task(noTag.length,'cliente sem a sua tag','clientes sem a sua tag','Colocar a tag em todos',mark(noTag,()=>ifOpen({k:'tag',ids:ids(noTag),pick:{tag:'sync'}})));
 task(end.length,'cliente sem retorno','clientes sem retorno','Já fizeram as tentativas. Conferir e marcar como perdidos',mark(end,()=>ifOpen({k:'perdido',ids:ids(end),pick:{motivo:'4'}})));
 task(gone.length,'card de quem saiu','cards de quem saiu','Conferir e marcar como perdidos',mark(gone,()=>ifOpen({k:'perdido',ids:ids(gone)})));
 task(monState.groups.length,'pagamento novo','pagamentos novos','Conferir a venda',()=>ifTab('resultados'));
 task(check.length,'gravação para conferir','gravações para conferir','O CRM não confirmou',()=>ifOpen({k:'conferir'}),'late');
 if(!n)el('p',jnRead.complete||jnRead.have.has(ifV.p)?'Tudo resolvido por hoje.':ifV.wait?'Outra aba do CRM está lendo seus clientes. A lista aparece aqui assim que ela terminar.':ifReading()?'Lendo seus clientes no CRM…':'Toque em Atualizar para ler seus clientes.',m);
}
function ifRow(m,c,more=''){
 const r=el('div',undefined,m,'row tight');ifTick(r,c);const b=ifB(r,'',()=>ifOpen({k:'cliente',ids:[c.id]}),'nm','n'+c.id);el('strong',c.nome,b);el('small',ifBusyText(c)||[ifWho(c.ownerId),c.stage,ifTagText(c)].filter(Boolean).join(', '),b,c.job?.st==='erro'?'late':'');if(more)el('small',more,b);
 el('span',ifWhen(c.due),r,'when'+(c.late?' late':''));
}
const IF_COMP={atrasado:'Atrasado',hoje:'Hoje, ainda não venceu',sem:'Sem compromisso',dia:'Nos próximos dias'};
function ifFilterText(k){
 const f=ifV.f;return k==='dono'?f.dono?f.dono==='livre'?'Sem responsável':ifWho(f.dono):'De todos':k==='tag'?f.tag?{nenhuma:'Sem tag',sem:'Sem a minha tag'}[f.tag]||'Tag '+(sanTagCatalog[f.tag]||f.tag):'Tag':k==='etapa'?f.etapa?ifStages().find(s=>s.id===f.etapa)?.name||'Etapa':'Etapa':k==='comp'?IF_COMP[f.comp]||'Compromisso':
  f.tempo?(f.tempo.kind==='etapa'?'Na etapa ':'No funil ')+(f.tempo.max==null?'há '+f.tempo.days+' dias ou mais':'de '+f.tempo.days+' a '+f.tempo.max+' dias'):'Tempo';
}
const ifStages=(p=ifV.p)=>ifBoards[p]?.stages.length?ifBoards[p].stages:(DS_STAGES[p]||[]).map(([i,name])=>({id:i,name}));
const ifShown=()=>[...ifSnap().values()].filter(ifMatch).sort(ifByDay);
function ifMarkAll(parent,list){
 const m=ifMarks(),on=list.length>0&&list.every(c=>m.has(c.id));if(!list.length)return;
 ifB(parent,on?'Desmarcar todos':'Marcar todos',()=>ifMark(list.map(c=>c.id),!on),'sec','all');
}
const ifDupOn=()=>ifV.f.dup&&ifV.p==='1'&&ifV.tab==='clientes'&&!ifV.q;
// Duplicados: os cards repetidos juntos, quem fica primeiro. O botão marca só os que sobram, e a ficha Perdido abre com o motivo Duplicidade.
function ifDuplicados(m){
 const ids=dupMine();if(ids.length&&dupStale(ids))dupLoad();
 if(dupRead.error){el('p','Não consegui procurar os duplicados: '+dupRead.error,m,'note');ifB(ifWrap(m),'Tentar de novo',()=>{dupLoad();ifDrawNow();});return;}
 if(!dupRead.at||!ids.length){el('p',dupRead.busy||ifReading()?'Procurando os duplicados no CRM…':'Toque em Atualizar para ler seus clientes.',m);return;}
 const all=dupNow(),extra=all.flatMap(g=>g.extra),miss=ids.filter(k=>dupRead.asked.has(k)&&!dupRead.info.has(k)).length;
 const h=el('div',undefined,m,'hd line');el('strong',ifS(all.length,'caso','casos')+' de duplicado',h);
 if(extra.length){const M=ifMarks(),on=extra.every(k=>M.has(k));ifB(h,on?'Desmarcar':extra.length===1?'Marcar o que sobra':'Marcar os '+extra.length+' que sobram',()=>ifMark(extra,!on),'sec','all');}
 if(all.length)el('p','Procura em todos os seus cards do Comercial, sem os outros filtros.',m,'mut');
 let kind='';
 for(const g of all){
  if(g.kind!==kind){kind=g.kind;el('h2',DUP_KIND[kind],m);}
  el('p',g.why,m,'mut');
  for(const c of g.cards){const d=c.dup,at=d.at?new Date(d.at):null;ifRow(m,c,[d.svcName||'Serviço não informado',at&&'criado em '+dm(dateKey(at))+' às '+at.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}),g.extra.includes(c.id)?'sobra':''].filter(Boolean).join(', '));}
 }
 if(!all.length)el('p','Nenhum duplicado nos seus cards do Comercial.',m);
 if(miss)el('p',ifS(miss,'card não foi conferido','cards não foram conferidos')+': o CRM não mandou os dados.',m,'mut');
}
function ifClientes(m){
 const s=el('input',undefined,m);s.type='search';s.placeholder='Buscar cliente';s.setAttribute('aria-label','Buscar cliente');s.dataset.fk='q';s.value=ifV.q;s.oninput=()=>{ifV.q=s.value;ifV.limit=IF_LIST;ifDraw();};
 // A busca procura no funil inteiro: os filtros saem da vista enquanto não valem.
 if(ifV.q)el('p','Procurando em todo o funil. Os filtros voltam quando você apagar a busca.',m,'mut');
 else{const w=ifWrap(m);for(const k of ['dono','tag','tempo','etapa','comp'])ifChip(w,ifFilterText(k),!!ifV.f[k],()=>ifOpen({k:'f:'+k}));if(ifV.p==='1')ifChip(w,'Duplicados',ifV.f.dup,()=>{ifV.f.dup=!ifV.f.dup;ifV.limit=IF_LIST;ifUI.main.scrollTop=0;ifDrawNow();});}
 if(ifDupOn()){ifDuplicados(m);return;}
 const list=ifShown(),h=el('div',undefined,m,'hd line');el('strong',ifS(list.length,'cliente','clientes'),h);ifMarkAll(h,list);
 for(const c of list.slice(0,ifV.limit))ifRow(m,c);
 if(list.length>ifV.limit)ifB(ifWrap(m),'Mostrar mais',()=>{ifV.limit+=IF_LIST;ifDrawNow();});
 if(!list.length)el('p',ifReading()?'Lendo os clientes no CRM…':ifV.q?'Nenhum cliente com esse nome ou número.':'Nenhum cliente com esses filtros.',m);
}
function ifCadencia(m){
 const mine=[...ifSnap().values()].filter(c=>c.mine),L={hoje:mine.filter(c=>c.kind==='hoje'),prox:mine.filter(c=>c.kind==='prox'),conv:mine.filter(c=>c.kind==='conv'),fim:mine.filter(c=>c.kind==='fim'),fora:mine.filter(c=>c.kind==='fora')},w=ifWrap(m);
 for(const [k,t] of [['hoje','Para hoje'],['prox','Próximos'],['conv','Em conversa'],['fim','Terminaram'],['fora','Fora da cadência']])if(L[k].length||!['conv','fim'].includes(k)||ifV.cad===k)ifChip(w,t+' '+L[k].length,ifV.cad===k,()=>{ifV.cad=k;ifV.limit=IF_LIST;ifUI.main.scrollTop=0;ifDrawNow();});
 const list=L[ifV.cad].sort(ifV.cad==='fora'?ifByDay:ifByCad),h=el('div',undefined,m,'hd line');el('strong',ifS(list.length,'cliente','clientes'),h);ifMarkAll(h,list);
 for(const c of list.slice(0,ifV.limit)){
  const r=el('div',undefined,m,'cad'),t=el('div',undefined,r,'row0');ifTick(t,c);const b=ifB(t,'',()=>ifOpen({k:'cliente',ids:[c.id]}),'nm','n'+c.id);el('strong',c.nome,b);el('small',ifBusyText(c)||(c.kind==='fora'?c.stage||'Fora da cadência':ifStep(c)),b,c.job?.st==='erro'?'late':'');
  const day=c.kind==='fora'?c.due:c.kind==='conv'?'':c.s.next;if(c.kind!=='conv')el('span',ifWhen(day),t,'when'+(ifPast(day,ifNow())?' late':''));
  if(c.kind!=='fora')ifBarDots(r,c);
  const off=!!c.job||c.wait,g=el('div',undefined,r,'two'),x=(n,fn,id)=>{const y=ifB(g,n,fn,'sec',id+c.id);y.disabled=off;};
  if(c.kind==='hoje'||c.kind==='prox'){x('Não respondeu',()=>ifAct([c.id],'nao'),'x');x('Respondeu',()=>ifAct([c.id],'resp'),'y');}
  else if(c.kind==='conv'){x('Voltar à cadência',()=>ifAct([c.id],'voltar'),'x');x('Mais opções',()=>ifOpen({k:'cliente',ids:[c.id]}),'y');}
  else if(c.kind==='fim'){x('Recomeçar',()=>ifAct([c.id],'inicio'),'x');x('Perdido',()=>ifOpen({k:'perdido',ids:[c.id],pick:{motivo:'4'}}),'y');}
  else x('Pôr na cadência',()=>ifStart([c.id]),'x');
 }
 if(list.length>ifV.limit)ifB(ifWrap(m),'Mostrar mais',()=>{ifV.limit+=IF_LIST;ifDrawNow();});
 if(!list.length)el('p',jnRead.running||ifReading()&&!jnRead.complete?'Lendo a cadência no CRM…':ifV.cad==='hoje'?'Tudo feito por hoje.':'Ninguém aqui agora.',m);
}
const ifRes={key:'',at:0,rev:-1,busy:false,v:null};
// Soma o que veio do CRM com as respostas marcadas neste navegador. Sem o histórico do navegador, os números do CRM aparecem do mesmo jeito.
async function ifResRead(key){
 if(ifRes.busy)return;ifRes.busy=true;
 const p=ifV.p,now=Date.now(),per=rcPeriod(ifV.per,now),{cards,tries}=rcData(),rev=rc.rev;let local=[];
 try{local=await evAll();}catch(e){fault('resultados','tela','historico','operacional',e,{recoverable:true});}
 try{const evs=rcEvents(cards,tries,local,p);Object.assign(ifRes,{v:{per,sum:rcTotals(cards,p,per),fun:rcFunnel(evs,per),quiet:rcQuiet(evs,per),loss:lossIndicators(evs,{now,days:(now-per.from)/864e5})},key,rev,at:Date.now()});}
 catch(e){Object.assign(ifRes,{v:null,key,rev,at:Date.now()});fault('resultados','tela','somar','operacional',e,{recoverable:true});}
 finally{ifRes.busy=false;}
 ifDraw();
}
// Vendas e valor primeiro, comparados com o mesmo pedaço do período anterior.
function ifVendas(m,v,d){
 const s=v?.sum,money=(x,a,b)=>ifS(x.n,a,b)+(x.n?', '+payMoney(x.v):''),box=el('div',undefined,m,'calm');box.dataset.vendas='1';box.style.marginBottom='8px';
 if(s&&(d.won||s.won.n)){
  el('p',ifS(s.won.n,'venda','vendas')+(d.won?'':' até agora'),box,'big');if(s.won.n)el('p',payMoney(s.won.v),box,'big');
  if(d.won)el('p',v.per.before+': '+(s.wonPrev.n?money(s.wonPrev,'venda','vendas'):'nenhuma venda')+'.',box,'mut');
 }else el('p',rc.running?'Lendo suas vendas no CRM…':'As vendas ainda não foram lidas no CRM.',box);
 if(s&&d.lost)el('p',(s.lost.n?ifS(s.lost.n,'perdido','perdidos'):'Nenhum perdido')+'. '+v.per.before+': '+(s.lostPrev.n||'nenhum')+'.',box,'mut');
 if(rc.running){const r=el('div',undefined,m,'row0');el('span',rc.text,r,'mut nm').setAttribute('role','status');ifB(r,'Parar leitura',()=>{rc.stop=true;});}
 else if(rc.error)el('p','Leitura parou: '+rc.error+(rc.next>Date.now()?' Tento de novo às '+rcClock(rc.next)+'.':'')+(d.won?' Os números acima são da última leitura.':''),m,'note');
 else if(d.won&&d.lost)el('p','Lido no CRM: '+rcClock(Math.min(d.won,d.lost))+'.',m,'mut');
}
function ifResultados(m){
 const w=ifWrap(m);for(const [k,t] of [['mes','Este mês'],['30','30 dias'],['90','90 dias']])ifChip(w,t,ifV.per===k,()=>{ifV.per=k;ifDrawNow();});
 rcLook();const key=[ifV.p,ifV.per].join(),d=rcData();if(ifRes.key!==key||ifRes.rev!==rc.rev||Date.now()-ifRes.at>60000)ifResRead(key);
 const v=ifRes.key===key?ifRes.v:null;ifVendas(m,v,d);
 const h=el('div',undefined,m,'hd');el('h2','Pagamentos',h);ifB(h,monState.busy?'Conferindo…':'Conferir agora',()=>{if(!monState.busy){monCheck();ifDrawNow();}});
 el('p',monSays(),m,monState.err&&!monState.busy?'note':'mut');
 const ago=d=>{const n=monDays(followDate(0),d);return n===0?'hoje':n===1?'ontem':'em '+dm(d);},open=c=>()=>ifOpenCard(c.id,c.p);let shown=0;
 const pay=(name,v,d,cls,btns)=>{if(++shown>(ifV.morePay?999:8))return;const r=el('div',undefined,m,'row'),b=el('span',undefined,r,'nm');el('strong',name+', '+payMoney(v),b);el('small',d,b,cls);for(const [t,fn] of btns)ifB(r,t,fn);};
 for(const g of monState.groups){const v=monVerdicts.get(g.key);pay(g.name,g.total,'Pagou '+ago(g.day)+'. '+(v?v.text:'Card ainda não conferido'),'',[...(v?.card?[['Abrir card',open(v.card)]]:[]),['Visto',()=>{if(uiTwice)return;monMark(g.ids);monState.undo=g;monCompute();monRender();ifDrawNow();}]]);}
 if(monState.undo)ifB(ifWrap(m),'Desfazer Visto de '+monState.undo.name,()=>{monMark(monState.undo.ids,false);monState.undo=null;monCompute();monRender();ifDrawNow();});
 for(const x of monState.late){
  const n=monDays(followDate(0),x.due),card=monFound.get(x.client),hit=card&&monCard({day:'9999'},card.cards);
  pay(x.name,x.total,n>0?'Atrasado há '+ifS(n,'dia','dias'):'Vence hoje',n>0?'late':'',[['Cobrar',()=>{const v={empresa:x.name,vence:x.due,valor:payMoney(x.total)};if(hit)ifMessage({...hit,nome:x.name},'pagamento',v);else ifOpen({k:'msg',ids:[],title:x.name,pick:{m:'pagamento'},v:{nome:'',docs:[],outro:'',orgs:[],fim:'',...v},set:new Set()});}],['Abrir card',hit?open(hit):async()=>{ifSay('Procurando o card de '+x.name+'…');monFound.delete(x.client);const c=monCard({day:'9999'},(await monFind(x.client,x.name)).cards);if(!c)throw Error('Não achei o card deste cliente no Kanban.');await ifOpenCard(c.id,c.p);}]]);
 }
 if(shown>8)ifB(ifWrap(m),ifV.morePay?'Mostrar menos':'Ver todos os '+shown,()=>{ifV.morePay=!ifV.morePay;ifDrawNow();});
 if(!shown&&monState.pays)el('p','Nenhum pagamento novo nem atrasado.',m,'mut');
 if(monState.auto.length)el('p','Saíram sozinhos, com o card em Ganho e o contrato assinado: '+monState.auto.map(g=>g.name+', '+payMoney(g.total)).join('; ')+'.',m,'mut');
 if(!v)return;
 const {fun,loss,quiet,sum,per}=v,bars=(rows,cls)=>{const top=Math.max(1,...rows.map(r=>r[1]));for(const [t,n,more] of rows){const b=el('div',undefined,m,'brow'),l=el('div',undefined,b,'row0');el('span',t,l,'nm');el('strong',String(n),l);const k=el('div',undefined,b,'track');el('div',undefined,k,cls).style.width=Math.round(100*n/top)+'%';if(more)el('small',more,b);}};
 const counting=rc.running||jnRead.running||!jnRead.complete||rcTaken.size>0||rcTodo().length>0;
 // Sem dado não há barra: zero aqui quase sempre quer dizer "não registrado", e não "não aconteceu".
 const steps=[['Clientes que você procurou',fun.tried],['Responderam',fun.replied],['Receberam proposta',fun.proposal],['Vendas',d.won?sum.won.n:0]].filter(x=>x[1]);
 el('h2','Do contato até a venda',m);if(steps.length)bars(steps,'fill');else el('p',counting?'Contando no CRM…':'Nenhum contato registrado neste período.',m);
 el('p',[counting&&'Ainda contando os contatos no CRM: o número pode subir.',!counting&&!fun.tried&&'O CRM não tem tentativa registrada neste período.',per.from<rcMs(RC_SINCE+' 00:00')&&'As tentativas contam desde 16/12/2026, quando as notas de retomada começaram.',fun.replied?'As respostas são as marcadas neste navegador.':'Nenhuma resposta marcada neste navegador no período.'].filter(Boolean).join(' '),m,'mut');
 el('h2','Por que você perdeu',m);// Os nomes são os dos botões de Perdido. Embaixo, o que a observação disse a mais.
 const why=loss.reasons.map(r=>[PL_REASONS.find(x=>plFold(x[1])===r.key)?.[1]||r.name||LOSS_CATS.nao_identificado,r.total,r.detail.map(([k,n])=>LOSS_CATS[k]+': '+n).join(', ')]).slice(0,6);
 if(why.length)bars(why,'fill red');else el('p',d.lost?'Nenhuma perda neste período.':rc.running?'Lendo suas perdas no CRM…':'As perdas ainda não foram lidas no CRM.',m);
 if(quiet.out&&!counting)el('p',(quiet.total===1?'O único':'Dos '+quiet.total)+' sem retorno'+(quiet.since?' desde 16/12':'')+(quiet.total===1?' ':', ')+(quiet.total===1?'não passou':ifS(quiet.out,'não passou','não passaram'))+' pela cadência.',m,'note');
}
// Card com gravação parada: os da fila nova e as pendências do sistema antigo.
function ifChecks(){
 const out=jnQueue().filter(j=>j.st==='erro').map(j=>({id:j.id,p:j.p,job:j,text:jnLead(j)+(j.err?'. '+j.err:'.')}));
 try{for(const e of holdEntries())if(e.blocked)out.push({id:e.item.id,p:e.pipeline,old:true,text:e.item.error||'O CRM não confirmou uma gravação antiga.'});}catch{}
 return out;
}
function ifIssue(){const t=compatibilityProblem();return t&&!/^Aguardando/.test(t)?t:sentinel.missing.length?'O CRM mudou alguma coisa na tela. Se algo não funcionar, baixe o diagnóstico em Ajustes.':'';}
function ifAjustes(m){
 const n=ifChecks().length,row=(t,d,go,right)=>{const r=ifB(m,'',go,'row'),b=el('span',undefined,r,'nm');el('strong',t,b);el('small',d,b);if(typeof right==='boolean'){el('span',undefined,r,'sw'+(right?' on':''));r.setAttribute('role','switch');r.setAttribute('aria-checked',String(right));}else if(right)el('strong',right,r);};
 const L=profiles[ifV.p],sil=silentModule.enabled;
 row('Para conferir','Gravações que o CRM não confirmou',()=>ifOpen({k:'conferir'}),String(n));
 row('Dias da cadência','Quando cai cada tentativa',()=>ifOpen({k:'dias',pick:{c:ifV.p==='2'?'renovacao':'novo'}}));
 row('Data e hora do retorno','Sugestão fora da cadência: daqui a '+ifS(ifRet().dias,'dia','dias')+', às '+ifRet().hora,()=>ifOpen({k:'padrao',pick:ifRet()}));
 row('Quando sugerir perdido',L.days+' dias sem retorno e '+ifS(L.attempts,'tentativa','tentativas')+', no '+(ifV.p==='2'?'Renovações':'Comercial'),()=>ifOpen({k:'crit',crit:{days:L.days,attempts:L.attempts}}));
 row('Silenciar avisos do CRM','Adia ou fecha os avisos que atrapalham',()=>{silentSelect.value=sil?'off':'snooze';silentSelect.dispatchEvent(new Event('change'));ifDrawNow();},sil);
 row('Conferir pagamentos sozinho','A cada 15 minutos, com o Kanban aberto',()=>{localStorage.setItem(MON_AUTO,monAuto()?'off':'on');const c=monUI.box.querySelector('input[type=checkbox]');if(c)c.checked=monAuto();ifDrawNow();},monAuto());
 row('Baixar diagnóstico','O arquivo que você manda quando algo dá errado',()=>{exportReport();ifSay('Diagnóstico baixado.');});
 row('Voltar ao painel antigo','A interface nova fica guardada e volta por um botão no painel',()=>ifSwitch('antiga'));
 el('p','Versão '+VERSION,m,'mut');
}
