// 0.11.0.0: montagem da janela nova (lugar na tela, Mover, Abrir e Recolher), a ligação com as marcas do Kanban e os botões dentro do card aberto.
const IF_BASE=`*{box-sizing:border-box;margin:0}[hidden]{display:none!important}
button,input,textarea{font:inherit;color:inherit}button{border:0;background:none;cursor:pointer;text-align:left;padding:0}button:disabled{cursor:default;opacity:.55}
button:focus-visible,input:focus-visible,textarea:focus-visible{outline:3px solid #f2a516;outline-offset:2px}
.wrap{display:flex;flex-wrap:wrap;gap:8px}.chip{min-height:40px;padding:0 14px;border-radius:20px;background:#eef2f1;font-weight:600}.chip.on{background:#0b5d52;color:#fff}
.sec{min-height:44px;border-radius:12px;background:#e3efed;color:#0b4a42;font-weight:700;text-align:center;padding:0 14px}.sec:hover:not(:disabled),.chip:hover:not(.on):not(:disabled){background:#d3e6e2}
.grp{margin:0 0 14px}.gn{font-weight:700;margin-bottom:8px}.mut,small{color:#55615f;font-size:14.5px}.note{background:#fdf0d3;border-radius:12px;padding:10px 14px;margin:0 0 12px}.late,small.late{color:#b3261e}
.dots{display:flex;gap:5px;margin:8px 0 10px}.dot{flex:1;max-width:70px;height:8px;border-radius:4px;background:#dfe5e4}.dot.ok{background:#0b5d52}.dot.now{background:#f2a516}`;
const IF_CSS=IF_BASE+`
.tool{position:fixed;display:flex;flex-direction:column;background:#fff;color:#14211f;font:16px/1.4 Figtree,system-ui,"Segoe UI",Arial,sans-serif;border-radius:18px;overflow:hidden;box-shadow:0 10px 34px rgba(15,35,45,.32)}
.grip{display:flex;align-items:center;background:#14211f;color:#fff;padding-left:20px;flex:none;height:44px}.grip strong{flex:1}.grip button{height:44px;padding:0 14px;font-weight:700;display:flex;align-items:center;gap:8px}.grip .bell{position:relative;padding:0 12px}.bell b{position:absolute;top:4px;left:24px;min-width:20px;height:20px;padding:0 5px;border-radius:10px;background:#d92d20;color:#fff;font-size:12.5px;line-height:20px;text-align:center}.mv{cursor:grab;touch-action:none;user-select:none}.mv:active{cursor:grabbing}
header{display:flex;align-items:center;gap:8px;padding:10px 12px 2px 20px;flex:none}h1{font-size:26px;line-height:1.15;flex:1}h2{font-size:18px;line-height:1.25}.cfg{width:44px;height:44px;display:grid;place-items:center}
.read{display:flex;align-items:center;gap:8px;padding:0 20px;flex:none;min-height:32px}.read span{flex:1}.lk{min-height:32px;text-decoration:underline;text-underline-offset:3px;font-weight:600}
main{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:6px 20px 24px}main>h2{margin:24px 0 4px}main>.wrap{margin:12px 0}
.hd{display:flex;align-items:center;gap:10px;margin:22px 0 2px}.hd:first-child{margin-top:4px}.hd>h2,.hd>strong{flex:1}.line{margin:4px 0 0;padding-bottom:8px;border-bottom:2px solid #14211f}
.row{display:flex;align-items:center;gap:12px;width:100%;min-height:62px;padding:9px 0;border-bottom:1px solid #e6ebea}.tight{gap:4px}.row0{display:flex;align-items:center;gap:6px}.nm{flex:1;min-width:0;min-height:44px;display:flex;flex-direction:column;justify-content:center;overflow-wrap:anywhere}.nm strong{display:block}.num{font-size:28px;width:46px;flex:none;text-align:center}.go1{font-size:26px;color:#55615f;line-height:1}
.when{font-size:14.5px;text-align:right;max-width:112px;flex:none}.n{width:34px;text-align:center}
.tick{flex:none;width:44px;height:44px;display:grid;place-items:center;margin-left:-9px}.tick i{width:26px;height:26px;border-radius:8px;border:2px solid #7d8b88;display:grid;place-items:center;color:transparent;font-style:normal}.tick.on i{background:#0b5d52;border-color:#0b5d52;color:#fff}
.hero{background:#0b3f39;color:#fff;border-radius:20px;padding:18px}.soft{color:#bfe0da}.big{font-size:23px;font-weight:700;line-height:1.2;margin:2px 0 4px;overflow-wrap:anywhere}.hero .two{margin-top:14px}.links{display:flex;flex-wrap:wrap;gap:0 15px;margin-top:6px;font-size:15px}.links .lk{min-height:42px;color:#fff}
.two{display:grid;grid-template-columns:1fr 1fr;gap:8px}.cad{padding:12px 0 14px;border-bottom:1px solid #e6ebea}.calm{background:#e9f4f2;border-radius:14px;padding:14px 16px}
.brow{margin:10px 0}.track{height:12px;border-radius:6px;background:#e9eeed}.fill{height:12px;border-radius:6px;background:#0b5d52}.fill.red{background:#b3261e}.brow .nm{min-height:0}
.sw{width:52px;height:30px;border-radius:15px;background:#8a9794;position:relative;flex:none}.sw::after{content:'';position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:12px;background:#fff}.sw.on{background:#0b5d52}.sw.on::after{left:25px}
input[type=search],input[type=date],input[type=time],input[type=number],input[type=text],textarea{width:100%;min-width:0;min-height:46px;border:1.5px solid #9aa8a5;border-radius:12px;padding:0 12px;background:#fff}textarea{padding:12px;resize:vertical}
nav{display:flex;border-top:1px solid #dfe5e4;flex:none}.nav{flex:1;min-height:58px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;font-size:13px;font-weight:600;color:#55615f}.nav b{display:grid;place-items:center;width:52px;height:28px;border-radius:14px}.nav.on{color:#0b5d52}.nav.on b{background:#cfe6e1}
.show{flex:none}.dark{background:#14211f;color:#fff;padding:9px 12px 9px 20px;display:flex;align-items:center;gap:10px;min-height:56px}.dark span{flex:1;overflow-wrap:anywhere}.dark button{min-height:42px;padding:0 14px;border-radius:21px;background:#f2a516;color:#14211f;font-weight:700;flex:none}.dark button.plain{background:none;color:#fff;text-decoration:underline;padding:0 6px}
.strip{background:#e3efed;color:#0b3f39;padding:6px 12px 6px 20px;display:flex;align-items:center;gap:10px;min-height:40px;font-size:14.5px}.strip span{flex:1}.strip button{min-height:34px;font-weight:700;text-decoration:underline;padding:0 8px}
.bar{background:#0b3f39;color:#fff;padding:8px 14px 14px}.bar>div:first-child{display:flex;align-items:center;min-height:42px}.bar strong{flex:1;font-size:16.5px}.clr{min-height:38px;padding:0 12px;margin-left:10px;border:1.5px solid #fff;border-radius:19px;color:#fff;font-weight:700;white-space:nowrap;flex:none}.acts{display:grid;grid-template-columns:1fr 1fr;gap:8px}.act{min-height:58px;border-radius:14px;background:#fff;color:#14211f;padding:7px 12px;font-weight:700;line-height:1.2}.act small{display:block;font-weight:500;font-size:13px;margin-top:2px}.act.red{color:#b3261e}
.cover{position:absolute;inset:0;background:rgba(10,25,23,.5);display:flex;flex-direction:column;justify-content:flex-end;z-index:5}.cover>button{flex:1;min-height:36px}.sheet{background:#fff;border-radius:20px 20px 0 0;padding:16px 20px 20px;max-height:90%;overflow:auto;overscroll-behavior:contain}.sheet>.hd{margin:0;align-items:flex-start}.sheet .hd h2{font-size:22px;padding-top:7px;overflow-wrap:anywhere}.sheet>p{margin:0 0 12px}.back{min-height:44px;padding:0 4px;font-weight:700;color:#0b5d52}.fld{display:block;margin:0 0 14px}.fld span{display:block;margin-bottom:4px}.sheet .wrap{margin-bottom:4px}
.go{min-height:52px;width:100%;border-radius:14px;background:#0b5d52;color:#fff;font-weight:700;font-size:17px;text-align:center;padding:6px 16px;margin-top:4px}.go.red{background:#b3261e}.go.off{background:#dfe5e4;color:#55615f;opacity:1}
.tool.min>*:not(.grip):not(.show){display:none!important}`;
const IF_ICON={sino:'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',hoje:'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',clientes:'M4 6h16M4 12h16M4 18h10',cadencia:'M20 11a8 8 0 1 0-2 6M20 5v6h-6',resultados:'M5 20V11M12 20V4M19 20v-6',mover:'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',ajustes:'M4 7h9M19 7h1M4 17h1M11 17h9M13 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0M5 17a3 3 0 1 0 6 0a3 3 0 1 0-6 0'};
function ifIcon(parent,k,size=22){const N='http://www.w3.org/2000/svg',s=document.createElementNS(N,'svg'),d=document.createElementNS(N,'path');for(const [a,v] of Object.entries({width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':2,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))s.setAttribute(a,v);d.setAttribute('d',IF_ICON[k]);s.append(d);parent.prepend(s);return s;}
function ifTab(k){ifV.tab=k;ifV.limit=IF_LIST;ifCloseSheet();ifUI.main.scrollTop=0;ifDrawNow();ifFeed();}
function ifFunil(p){if(ifV.p===p)return;ifV.p=p;ifOwnMarks.clear();ifV.f={...ifV.f,etapa:'',tempo:null,dup:false};ifV.limit=IF_LIST;ifV.more=false;if(ifUI){ifCloseSheet();ifDrawNow();ifFeed();}}
// Hora da próxima leitura sozinha: a que foi marcada depois de um erro ou de "Parar"; sem isso, 15 min depois da última.
const ifNext=()=>ifV.again||(jnRead.at?jnRead.at+JN_FRESH:0);
// Outra aba leu o que faltava aqui: somem o erro e a hora marcada.
function ifFed(list){if(!jnRead.error&&!ifRead.error&&(list||ifV.fails))Object.assign(ifV,{fails:0,again:0});}
// Lê o que falta: a cadência dos seus cards e, depois, os cards de todos do funil escolhido. Uma aba lê por vez; quem espera recebe pronto o que a outra leu.
async function ifFeed(force=false){
 // Com hora marcada, trocar de aba ou de funil não insiste com o CRM. Só o funil que ainda não foi lido entra.
 const held=!force&&ifV.again>Date.now();
 if(!ifOn()||ifV.min&&!force||!DEFAULTS[ifV.p]||ifV.feeding||held&&ifBoards[ifV.p])return;ifV.feeding=true;
 const old=x=>!x||Date.now()-x>JN_FRESH,list=()=>force||!held&&(old(jnRead.at)||!!jnRead.error||[...jnInfo.keys()].some(k=>!jnCards()[k])),board=()=>force||old(ifBoards[ifV.p]?.at)||!!ifRead.error;
 let slow=0;
 try{
  jnRead.stop=false;if(!force&&!jnRead.at)await jnAsk();
  const began=Date.now();
  if(list()||board()){
   slow=setTimeout(()=>{ifV.wait=true;ifDraw();},600);// outra aba está lendo: diz isso, em vez de parecer parada
   await navigator.locks.request('sphubs-janela-leitura',async()=>{
    clearTimeout(slow);ifV.wait=false;
    // Esperou outra aba ler: o que ela leu pode ainda estar a caminho. Pergunta antes de pedir de novo ao CRM.
    if(!force&&Date.now()-began>50)await jnAsk();
    if(list())await jnReadAll(force);
    if(!jnRead.stop&&board()&&!traffic.paused('batch'))await ifReadBoard(ifV.p);
   });
  }
 }catch(e){fault('interface','leitura','geral','operacional',e,{recoverable:true});}
 finally{
  clearTimeout(slow);
  // Leitura que falhou volta sozinha: em 30 s, 1 min, 2 min e depois de 5 em 5. A que a pessoa parou, em 15 min. O que já foi lido não é pedido de novo.
  if(jnRead.stop)Object.assign(ifV,{fails:0,again:Date.now()+JN_FRESH});
  else if(jnRead.error&&!held||ifRead.error){ifV.fails=(ifV.fails||0)+1;ifV.again=Math.max(Date.now()+Math.min(3e5,3e4*2**(ifV.fails-1)),traffic.freeAt('batch'));}
  else if(!held)Object.assign(ifV,{fails:0,again:0});
  Object.assign(ifV,{feeding:false,wait:false});ifDraw();
 }
}
function ifBar(){
 // Marcado que ainda está gravando não aceita outra mudança: os botões esperam, para o grupo ir inteiro na próxima.
 const u=ifUI,ids=[...ifMarks()],can=ifSplit(ids,ifWhyNot).ok.length,open=new Set(jnQueue().filter(j=>j.st!=='erro').map(j=>j.id)),wait=ids.filter(k=>open.has(k)).length,sig=[ids.length,can,wait,ifV.p].join();if(u.barSig===sig)return;u.barSig=sig;
 ifText(u.barText,ifS(ids.length,'cliente marcado','clientes marcados')+(wait?'. Gravando '+wait+'…':''));u.acts.replaceChildren();
 const act=(t,d,fn,cls='act')=>{const b=ifB(u.acts,t,()=>fn([...ifMarks()]),cls);b.disabled=wait>0;el('small',d,b);},some=can===ids.length?'':can+' de '+ids.length+' podem';
 act('Reagendar',some||'Escolher a data',k=>ifOpen({k:'reagendar',ids:k}));act('Pôr na cadência',some||'Agenda as tentativas',ifStart);act('Tag e responsável','Mudar um ou os dois',k=>ifOpen({k:'tag',ids:k}));act('Mudar etapa','Mover no funil',k=>ifOpen({k:'etapa',ids:k}));
 act('Atender um por um','Abre o próximo card',async k=>{ifV.round={ids:k,i:-1,p:ifV.p};ifClear();try{await ifRoundGo(0);}catch(e){ifV.round=null;for(const x of k)ifMarks().add(x);throw e;}});act('Perdido','Escolher o motivo',k=>ifOpen({k:'perdido',ids:k,pick:{motivo:ifDupOn()?'8':''}}),'act red');
}
const ifTall=()=>ifV.pos?620:760;
function ifLayout(){
 const u=ifUI,t=u.tool,W=innerWidth,H=innerHeight,w=Math.min(IF_W,W-16);t.classList.toggle('min',ifV.min);ifText(u.foldText,ifV.min?'Abrir':'Recolher');u.fold.setAttribute('aria-expanded',String(!ifV.min));
 t.style.width=w+'px';let h=ifTall(),pos=ifV.pos;
 if(ifV.min){t.style.height='auto';h=t.offsetHeight||IF_BAR;if(pos)pos={...pos,up:h>IF_BAR&&pos.y+22>H/2};}
 const a=ifPlaceAt({pos,dock:ifV.dock,w,h,bar:IF_BAR,W,H});t.style.left=a.x+'px';t.style.top=a.y+'px';t.style.height=ifV.min?'auto':a.h+'px';
}
function ifFold(){
 ifCloseSheet();ifV.auto=false;ifV.back=false;
 if(ifV.min&&ifV.pos)ifV.pos={...ifV.pos,up:ifOpensUp(ifV.pos.y,{h:620,bar:IF_BAR,H:innerHeight})};
 ifV.min=!ifV.min;ifSave();ifDrawNow();ifFeed();
}
function ifMoveOn(b){
 let moved=false;
 b.onpointerdown=e=>{moved=false;if(e.button)return;const r=ifUI.tool.getBoundingClientRect();b.setPointerCapture(e.pointerId);ifDrag={x:e.clientX,y:e.clientY,l:r.left,t:r.top,h:r.height};};
 b.onpointermove=e=>{
  const d=ifDrag;if(!d)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(!moved&&Math.hypot(dx,dy)<6)return;moved=true;
  const H=innerHeight,h=Math.min(ifV.min?d.h:620,H-16),top=Math.max(8,Math.min(H-h-8,d.t+dy)),up=h>IF_BAR&&top+h/2>H/2;
  ifV.pos={x:d.l+dx,y:up?top+h-IF_BAR:top,up};ifLayout();
 };
 b.onpointerup=b.onpointercancel=()=>{if(ifDrag&&moved){const r=ifUI.tool.getBoundingClientRect();ifV.pos={...ifV.pos,x:r.left};ifSave();}ifDrag=null;};
 // Clique simples troca de lado; depois de solta no meio, volta para o lado mais perto.
 b.onclick=()=>{if(moved){moved=false;return;}if(ifV.pos){ifV.dock=ifV.pos.x+IF_W/2<innerWidth/2?'left':'right';ifV.pos=null;}else ifV.dock=ifV.dock==='right'?'left':'right';ifSave();ifLayout();};
}
function ifBuild(){
 const host=el('div',undefined,document.body);host.id='sphubs-interface-v1';host.style.cssText='position:fixed;left:0;top:0;width:0;height:0;z-index:2147483600';
 const sh=host.attachShadow({mode:'open'}),u=ifUI={host,sh};el('style',IF_CSS,sh);
 // O CRM escuta teclas e foco na página inteira; o que acontece aqui não pode chegar nele.
 for(const t of ['keydown','keyup','keypress','focusin'])host.addEventListener(t,e=>{if(t==='keydown'&&e.key==='Escape'&&ifV.sheet)ifCloseSheet();e.stopPropagation();});
 const t=u.tool=el('section',undefined,sh,'tool');t.setAttribute('aria-label','Gerenciador');
 t.addEventListener('pointerdown',()=>{ifV.press=true;});for(const n of ['pointerup','pointercancel','blur'])window.addEventListener(n,()=>{ifV.press=false;},true);
 const g=el('div',undefined,t,'grip');el('strong','Gerenciador',g);u.bell=ifB(g,'',avOpen,'bell');ifIcon(u.bell,'sino',22);u.bellN=el('b','',u.bell);u.bellN.hidden=true;const mv=el('button',undefined,g,'mv');mv.type='button';el('span','Mover',mv);ifIcon(mv,'mover',18);mv.title='Clique para trocar de lado. Segure e arraste para pôr onde quiser.';ifMoveOn(mv);
 u.fold=ifB(g,'',ifFold,'');u.foldText=el('span','',u.fold);
 const h=el('header',undefined,t);u.title=el('h1','',h);u.funil=ifB(h,'',()=>ifFunil(ifV.p==='2'?'1':'2'),'chip');u.funil.title='Trocar entre Comercial e Renovações';const c=ifB(h,'',()=>ifTab('ajustes'),'cfg');ifIcon(c,'ajustes',24);c.setAttribute('aria-label','Ajustes');
 const r=el('div',undefined,t,'read');u.read=el('span','',r,'mut');u.reload=ifB(r,'Atualizar',()=>{if(ifV.tab==='avisos'){avRun(true);return;}if(jnRead.running||ifRead.busy){jnRead.stop=true;return;}if(ifV.tab==='resultados'){rc.next=0;rcRun(true);}ifFeed(true);},'lk');
 u.main=el('main',undefined,t);
 u.strip=el('div',undefined,t,'strip show');u.stripText=el('span','',u.strip);u.stripGo=ifB(u.strip,'',()=>u.stripFn?.(),'');u.strip.setAttribute('role','status');
 u.round=el('div',undefined,t,'dark show');u.roundText=el('span','',u.round);ifB(u.round,'Parar',()=>{ifV.round=null;ifDrawNow();},'plain');u.roundNext=ifB(u.round,'',()=>ifRoundGo(ifV.round.i+1),'');
 const nav=el('nav',undefined,t);nav.setAttribute('aria-label','Áreas do Gerenciador');u.tabs=[['hoje','Hoje'],['clientes','Clientes'],['cadencia','Cadência'],['resultados','Resultados']].map(([k,l])=>{const b=ifB(nav,'',()=>ifTab(k),'nav'),i=el('b',undefined,b);ifIcon(i,k);el('span',l,b);return [k,b];});
 u.bar=el('div',undefined,t,'bar show');u.bar.setAttribute('role','region');u.bar.setAttribute('aria-label','O que fazer com os marcados');const l=el('div',undefined,u.bar);u.barText=el('strong','',l);ifB(l,'Limpar seleção',()=>{ifClear();ifDrawNow();},'clr');u.acts=el('div',undefined,u.bar,'acts');
 u.toast=el('div',undefined,t,'dark show');u.toast.setAttribute('role','status');u.toastText=el('span','',u.toast);u.undo=ifB(u.toast,'Desfazer',ifUndo,'');
 u.cover=el('div',undefined,t,'cover');u.cover.hidden=true;const out=ifB(u.cover,'',ifCloseSheet,'');out.setAttribute('aria-label','Fechar');u.sheet=el('div',undefined,u.cover,'sheet');u.sheet.setAttribute('role','dialog');
 window.addEventListener('resize',()=>{if(ifOn())ifLayout();});ifSeen=jnView.msg;
}
// ---------- Botões dentro do card aberto ----------
// A faixa antiga continua montada (contrato, cadastro e Preparar venda usam ela), só com o que ainda faz sentido à vista.
const ifCardStyle=el('style',`html.sphubs-nova ${'[data-sphubs-quick-claim]'}>*:not(.sphubs-ctr):not([data-sphubs-company-link]){display:none!important}html.sphubs-nova .sphubs-quick-head,html.sphubs-nova .sr-won,html.sphubs-nova .sr-sale{display:none!important}`,document.head);
let ifCard=null; // {id,p,host,sh,sig}
function ifCardDraw(){
 const ctx=ifOn()?quickContext():null,header=ctx&&one('header.crm360-center-header',ctx.d),old=document.querySelector('[data-sphubs-card]');
 if(!ctx||!header){old?.remove();ifCard=null;return;}
 if(!ifCard||ifCard.id!==ctx.r.id||!ifCard.host.isConnected||!ctx.d.contains(ifCard.host)){
  old?.remove();const host=document.createElement('div');host.dataset.sphubsCard=ctx.r.id;header.after(host);const sh=host.attachShadow({mode:'open'});
  el('style',IF_BASE+`.k{font:15px/1.4 Figtree,system-ui,"Segoe UI",Arial,sans-serif;color:#14211f;background:#eef5f3;border-bottom:1px solid #cfe0dc;padding:12px 16px}.top{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center}.top strong{font-size:17px}.push{margin-left:auto;display:flex;gap:8px}.sec{min-height:36px;background:#fff;border:1px solid #b9d3cd}.dots{max-width:460px;margin:8px 0 2px}.al{display:flex;align-items:center;gap:12px;background:#fdf0d3;border-radius:12px;padding:7px 8px 7px 14px;margin-bottom:10px}.al span{flex:1}.lines{display:grid;gap:8px;margin-top:10px}.grp{margin:0;display:flex;gap:10px;align-items:baseline}.gn{flex:0 0 118px;margin:0}.grp .wrap{gap:6px}`,sh);
  for(const t of ['pointerdown','mousedown','click','dblclick','keydown','keyup'])host.addEventListener(t,e=>e.stopPropagation());
  ifCard={id:ctx.r.id,p:ctx.p,host,sh,sig:'',box:el('div',undefined,sh,'k')};ifNames.set(ctx.r.id,ctx.r.name);
  ifEnsure(ctx.r.id,ctx.p).catch(e=>{if(ifCard?.id===ctx.r.id){ifCard.error=e.message;ifCardDraw();}});
 }
 ifLooseSet(ctx.r.id,ctx.p);const c=ifFind(ctx.r.id,null,ctx.p),bt=window.crm360CenterState?.bootstrap,owner=ifOwnerNow?.k===ctx.r.id&&ifOwnerNow.boot===bt?ifOwnerNow.owner:id(bt?.opportunity?.owner_id),who=owner||c.ownerId,sig=JSON.stringify([c.s,c.kind,c.due,c.late,c.tags,who,ifBusyText(c),c.unread,ifCard.error,jnRead.running]);
 if(ifCard.sig===sig)return;ifCard.sig=sig;const b=ifCard.box;b.replaceChildren();c.p=ctx.p;
 const alert=(t,l,opt)=>{const a=el('div',undefined,b,'al');el('span',t,a);ifB(a,l,()=>ifSend([{...c,nome:ctx.r.name,ownerId:who}],()=>({how:'dados',opt}),l==='Assumir'?'agora é seu'+(ifMyTag()?', com a sua tag':''):'tag '+sanTagCatalog[ifMyTag()]));};
 if(who&&who!==ME_ID&&!c.job&&!c.wait)alert('Este card é de '+ifWho(who)+'.','Assumir',{owner:ME_ID,tag:ifMyTag()?'sync':''});
 else if(c.mine&&ifMyTag()&&c.tags&&!c.tags.includes(ifMyTag())&&!c.job&&!c.wait)alert('Este card está sem a sua tag.','Pôr a tag',{owner:'',tag:'sync'});
 const t=el('div',undefined,b,'top');el('strong',ifBusyText(c)||(c.unread?ifCard.error?'Não consegui ler este card':who&&who!==ME_ID?'Card de outra pessoa':'Lendo a cadência deste card…':ifStep(c)),t);const day=c.s&&!['conv','fora'].includes(c.kind)?c.s.next:c.due;if(!c.unread&&!c.noDue&&c.kind!=='conv')el('span',ifWhen(day),t,ifPast(day,ifNow())?'late':'');
 const r=el('div',undefined,t,'push');ifB(r,'Conferir ganho',async()=>{const ctx=quickContext();ifOpen({k:'ganho',ids:[ctx.r.id]});const s=ifV.sheet;try{s.pv=await wonPreview(ctx);}catch(e){s.pv={ok:false,text:e.message};}if(ifV.sheet===s)ifSheet();});
 ifB(r,'Preparar venda',()=>{const ctx=quickContext(),h=ctx&&one(quickSelector,ctx.d)?.querySelector('.sphubs-result');if(!h)throw Error('O card ainda está carregando. Tente de novo.');const before=msg.textContent;openSale(ctx,h);if(msg.textContent!==before)ifSay(msg.textContent);});
 if(c.s&&c.P&&['hoje','prox','fim'].includes(c.kind))ifBarDots(b,c);
 if(!c.unread)ifGroupsDraw(el('div',undefined,b,'lines'),c,'sec');
}
// ---------- Ligar, desligar e acompanhar a tela ----------
function ifSwitch(mode){
 ifV.mode=mode;ifSave();const on=ifOn();document.documentElement.classList.toggle('sphubs-nova',on);root.style.display=on?'none':'';
 if(on){if(jnView.open)jnToggle(false);if(!ifUI)ifBuild();ifUI.host.hidden=false;ifPipe=activePipeline();ifV.p=ifPipe||ifV.p||'1';ifDrawNow();ifFeed();jnWork();return;}
 if(ifUI){ifCloseSheet();ifUI.host.hidden=true;}ifCardDraw();ifClear();if(boardMode){boardMode=false;try{syncBoardMarks();}catch{}}
 if(body.hidden)toggle.click();
}
let ifPipe='',ifDrawerOn=false,ifClock=ifNow(); // ifPipe = funil do Kanban visto por último: a janela só acompanha quando ele muda
function ifTickNow(){
 if(!ifOn()||!ifUI||document.hidden||ifV.press)return;
 const p=activePipeline(),d=drawer(),bt=window.crm360CenterState?.bootstrap;
 // Todo card que a pessoa abre chega com os dados do momento: a janela aproveita.
 if(bt&&bt!==ifTakeBoot){ifTakeBoot=bt;const k=id(bt.opportunity?.id??bt.opportunity?.opportunity_id);ifTake(bt,jnShownAt.get(k)||0).catch(e=>fault('interface','card','aberto','operacional',e,{recoverable:true}));}
 if(p!==ifPipe){ifPipe=p;if(DEFAULTS[p])ifFunil(p);}
 // Virou o dia, ou passou da hora de um compromisso: a tela muda na hora, não na próxima leitura. Confere uma vez por minuto.
 const at=ifNow();if(at!==ifClock){const was=ifClock;ifClock=at;if(was.slice(0,10)!==at.slice(0,10)||[...ifSnap().values()].some(c=>c.late&&!ifPast(c.due,was))){ifDraw();if(['agenda','cadatraso'].includes(ifV.sheet?.k))ifSheet();}}
 // Seleção no Kanban sempre ligada, sem botão de ativar.
 if(DEFAULTS[p]&&one('#crm360-kanban-board')&&(!boardMode||boardPid!==p)&&!scanning&&!busy){if(ifV.p===p)for(const k of ifOwnMarks)boardSelection.add(k);ifOwnMarks.clear();boardMode=true;boardPid=p;try{syncBoardMarks();}catch{}}
 if(!!d!==ifDrawerOn){
  ifDrawerOn=!!d;
  // Card aberto por cima do lugar da janela: ela recolhe sozinha e volta quando o card fecha.
  if(d&&!ifV.min&&!ifV.sheet){const a=ifUI.tool.getBoundingClientRect(),b=d.getBoundingClientRect();if(a.right>b.left&&a.left<b.right){ifV.min=true;ifV.auto=true;}}
  if(!d&&ifV.auto){ifV.auto=false;ifV.min=false;}
  ifDrawNow();
 }else if(d)ifCardDraw();else if(ifCard)ifCardDraw();
 const sig=[ifMarks().size,[...ifMarks()].at(-1),boardMode].join();if(sig!==ifV.sig){ifV.sig=sig;ifDrawNow();}
 if(ifV.listen>Date.now()&&driveBusy!==ifV.driving){ifV.driving=driveBusy;ifDraw();}else if(driveBusy&&ifV.tab==='hoje')ifDraw();
 // Pagamento novo aparece em Hoje e em Resultados assim que o monitor termina.
 if(['hoje','resultados'].includes(ifV.tab)&&ifV.monRev!==monState.rev){ifV.monRev=monState.rev;ifDraw();}
 if(ifV.tab==='resultados'&&!ifV.min)rcLook();
 ifFoot();
 const next=ifNext();if(next&&Date.now()>next&&!ifV.min&&!d&&!jnRead.running&&!jnPending&&!ifV.sheet&&!traffic.paused('batch'))ifFeed();
}
const ifNewBtn=el('button','Interface nova',head);ifNewBtn.type='button';ifNewBtn.style.cssText='flex:0 0 auto;background:#0b5a54;border-color:#7fc4bd;font-weight:700';ifNewBtn.title='Voltar para a janela nova';ifNewBtn.onclick=()=>ifSwitch('nova');head.insertBefore(ifNewBtn,jnOpenBtn);
setTimeout(()=>{if(ifOn())try{ifSwitch('nova');}catch(e){fault('interface','abrir','montar','critica',e);root.style.display='';}setInterval(()=>{try{ifTickNow();}catch(e){fault('interface','tela','acompanhar','visual',e);}},400);},0);
