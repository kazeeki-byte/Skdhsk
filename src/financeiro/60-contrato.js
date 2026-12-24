// 0.8.6.0: Contrato no card de renovação. Ao abrir um card do funil de renovações, lê o contrato vinculado (página do contrato no
// admin para a assinatura e a visualização do contrato para os dados já preenchidos) e mostra só assinado/não assinado.
// "Copiar dados do atendimento" leva para a área de transferência apenas os campos usados no atendimento e no fechamento.
// Nada é gravado no CRM nem no navegador: os dados ficam só na memória desta aba por até 5 minutos.
// 0.9.0.0: a leitura do contrato vale 15 min na memória da aba (era 5). Copiar dados relê se der erro.
const CTR_TTL=900000,ctrInfo=new Map();
const ctrVal=s=>{const v=norm(s);return !v||/^\{[a-z0-9_]+\}$/i.test(v)||/^[-—–]$/.test(v)?'':v;};
function ctrLines(cell){
 if(!cell)return [];
 const c=cell.cloneNode(true);
 for(const e of c.querySelectorAll('br,p,div,li,tr'))e.after(c.ownerDocument.createTextNode('\n'));
 return c.textContent.split('\n').map(ctrVal).filter(Boolean);
}
function ctrKey(label){
 const f=fold(label).replace(/[^a-z0-9]+/g,' ').trim();
 if(!f)return '';
 if(f==='contratante')return 'razao';
 if(f==='contratada')return 'contratada';
 if(f==='cnpj')return 'cnpj';
 if(f==='whatsapp')return 'whats';
 if(f==='e mail'||f==='email')return 'email';
 if(f==='cidade')return 'cidade';
 if(f==='estado'||f==='uf')return 'uf';
 if(f==='telefone')return 'tel';
 if(/^nome do responsavel/.test(f))return 'resp';
 if(/^(dados finais|data final|data de termino|data fim)$/.test(f))return 'fim';
 if(/^tipo de contrato/.test(f))return 'tipo';
 if(/funcionario/.test(f))return 'func';
 if(/^valor do contrato/.test(f))return 'valor';
 if(f==='pagamento'||/^forma de pagamento/.test(f))return 'pag';
 if(/^proveniente/.test(f))return 'servicos';
 return 'outro';
}
const CTR_PARTY=new Set(['razao','cnpj','whats','email','cidade','uf','tel','resp']);
// Lê o cabeçalho em pares rótulo/valor. Os dados da CONTRATADA (SP Segmed) são ignorados.
function ctrParse(root){
 const out={};if(!root)return out;
 let party='a';
 const rows=[...root.querySelectorAll('tr')];
 rows.forEach((tr,ri)=>{
  const cells=[...tr.cells];
  for(let i=0;i<cells.length;i+=2){
   const k=ctrKey(cells[i].textContent);
   if(!k||k==='outro')continue;
   if(k==='contratada'){party='b';continue;}
   if(k==='razao')party='a';
   if(CTR_PARTY.has(k)&&party!=='a')continue;
   if(out[k]!=null)continue;
   let lines=ctrLines(cells[i+1]);
   // "Proveniente à:" às vezes vem vazio e a lista de serviços fica na linha seguinte.
   if(k==='servicos'&&!lines.length){const nx=rows[ri+1];if(nx&&nx.cells.length===1&&['','outro'].includes(ctrKey(nx.cells[0].textContent)))lines=ctrLines(nx.cells[0]);}
   out[k]=k==='servicos'?lines.join(' / ').slice(0,600):lines.join(' ');
  }
 });
 return out;
}
async function ctrPage(url,scope='finance',raw=false){
 return traffic.read(async()=>{
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),20000);
  try{
   const res=await fetch(url,{credentials:'same-origin',redirect:'error',signal:abort.signal});
   if(res.ok===false)traffic.failure(res.status,res.headers?.get?.('Retry-After')||'',scope,url,'GET');
   if(res.status===403)throw Error('HTTP 403. Acesso recusado ao contrato.');
   if([401,419].includes(res.status))throw Error(traffic.reloadText());
   if(res.redirected)throw Error('Sessão expirada. Entre de novo e recarregue a página (F5).');
   if(!res.ok)throw Error('Falha de leitura do contrato. Código '+res.status+'.');
   const html=await res.text();
   return raw?html:new DOMParser().parseFromString(html,'text/html');
  }catch(e){
   if(e.name==='AbortError')throw Error('O CRM demorou para responder. Tente de novo.');
   if(e.name==='TypeError')throw Error('Falha de rede ou sessão expirada. Tente de novo.');
   throw e;
  }finally{clearTimeout(timer);}
 },scope);
}
// 0.9.0.0: leitura do contrato mais rápida.
// 1) Com o card aberto, usa os dados que o próprio CRM já carregou (crm360CenterState), sem pedir de novo (no CRM real essa consulta leva de 0,4 a 10 s).
// 2) A página do contrato no admin é lida como texto: só o trecho do cliente vira HTML. O selo aparece assim que a assinatura é lida.
// 3) O JSON do card não traz o link de visualização nem uma assinatura confiável (renewal_contract_signed_at vem preenchido em contratos não assinados), então o admin continua necessário.
function ctrBootstrap(k){
 try{
  const st=window.crm360CenterState,b=st?.bootstrap,o=b?.opportunity;
  if(st?.open&&String(st.oppId)===String(k)&&o&&String(o.id??o.opportunity_id)===String(k)&&b.rnv_panel)return {data:{bootstrap:b}};
 }catch{}
 return null;
}
// Contratos vinculados ao card, sem o contrato novo da renovação. Usado na leitura e para notar troca de contrato no mesmo card.
function ctrIds(o,r={}){const nc=id(r.new_contract_id);return [...new Set([o?.renewal_contract_id,r.contract_id,r.card_block?.contract_id].map(id).filter(x=>x&&x!=='0'&&x!==nc))];}
function ctrSignedFromHtml(h){
 if(/href="[^"]*\/contracts\/(?:clear_signature|unmark_as_signed)\//.test(h))return true;
 if(/href="[^"]*\/contracts\/mark_as_signed\//.test(h))return false;
 const alerts=h.match(/<div[^>]*class="[^"]*\balert\b[^"]*"[^>]*>[\s\S]{0,600}?<\/div>/gi)||[];
 return alerts.some(a=>/este documento est[aá] assinado|contract is signed/i.test(a))?true:null;
}
async function ctrLoad(k,onSigned){
 const j=ctrBootstrap(k)||await readFinancialJSON('/admin/crm_kanban360/opportunity_center/load/'+k,{},'finance');
 const b=j?.data?.bootstrap,o=b?.opportunity,r=b?.rnv_panel||{};
 if(!o||[o.id,o.opportunity_id,j?.data?.opportunity_id].some(v=>v!=null&&String(v)!==String(k))||o.pipeline_id!=null&&String(o.pipeline_id)!=='2')throw Error('Identificação do card divergente.');
 const ids=ctrIds(o,r);
 if(!ids.length)throw Error('Card sem contrato vinculado.');
 if(ids.length>1)throw Error('Contratos divergentes no card: #'+ids.join(', #')+'.');
 const cid=ids[0],client=id(r.client_id)||id(o.client_id);
 const html=await ctrPage('/admin/contracts/contract/'+cid,'finance',true);
 const selHtml=html.match(/<select[^>]*(?:name="client"|id="clientid")[^>]*>[\s\S]*?<\/select>/i)?.[0];
 const sel=selHtml?new DOMParser().parseFromString('<form>'+selHtml+'</form>','text/html').querySelector('select'):null;
 const chosen=sel?[...sel.selectedOptions].map(x=>x.value).filter(x=>x&&x!=='0'):[];
 if(client&&client!=='0'&&chosen.length&&!chosen.includes(client))throw Error('O contrato #'+cid+' é de outro cliente. Confira o card.');
 const signed=ctrSignedFromHtml(html);
 try{onSigned?.(cid,signed);}catch{}
 // A visualização do contrato traz os campos já preenchidos; no admin o texto pode estar com {campos}.
 let view=null;
 for(const m of reAll(html,/href="([^"]+)"/g)){
  try{const u=new URL(m[1].replace(/&amp;/g,'&'),location.href);if(u.origin===location.origin&&new RegExp('^/contract/'+cid+'/[A-Za-z0-9]+/?$').test(u.pathname)){view=u.href;break;}}catch{}
 }
 let f={};
 if(view)f=ctrParse((await ctrPage(view)).querySelector('.tc-content'));
 if(!f.razao){const g=ctrParse(new DOMParser().parseFromString(html,'text/html').querySelector('.tc-content'));for(const [x,v] of Object.entries(g))if(v&&!f[x])f[x]=v;}
 const cb=r.card_block||{};
 return {cid,signed,f,name:norm(o.header_company_name||o.client_company||o.lead_company),
  end:/^\d{4}-\d{2}-\d{2}$/.test(cb.end_date||'')?cb.end_date:'',expires:norm(cb.expires_line),value:norm(cb.value_display),type:norm(cb.type),
 };
}
function ctrText(x){
 const f=x.f,L=[],add=(k,v)=>{v=norm(v);if(v)L.push(k+': '+v);};
 L.push('Renovação · contrato #'+x.cid+' · '+(x.signed===true?'assinado':x.signed===false?'NÃO assinado':'assinatura não identificada'));
 add('Razão social',f.razao||x.name);
 const uf=norm(f.uf).replace(/\s*-\s*BR$/i,'');
 add('Cidade/UF',[f.cidade,uf].filter(Boolean).join('/'));
 const endCard=x.end?saleBR(x.end):'';
 let fim=f.fim||endCard;
 if(fim){
  if(endCard&&fim===endCard&&x.expires)fim+=' ('+x.expires+')';
  else if(endCard&&fim!==endCard)fim+=' (no card: '+endCard+(x.expires?', '+x.expires:'')+')';
 }
 add('Data final',fim);
 add('Tipo de contrato',f.tipo||x.type);
 add('Serviços',f.servicos);
 add('Valor',f.valor||x.value);
 add('Pagamento',f.pag);
 add('Nº de funcionários',f.func);
 // O contato é confirmado por você antes de colar: a linha vai em branco para preencher.
 L.push('Contato com: ');
 L.push('','Fechamento (tarefa do CRM e nota fiscal)');
 const n0=L.length;
 add('CNPJ',f.cnpj);
 add('WhatsApp',f.whats);
 if(f.tel&&f.tel.replace(/\D/g,'')!==String(f.whats||'').replace(/\D/g,''))add('Telefone',f.tel);
 add('E-mail',f.email);
 add('Responsável no contrato',f.resp);
 if(L.length===n0)L.push('(sem dados no contrato)');
 return L.join('\n');
}
// 0.9.1.0: cada leitura guarda o horário da última consulta que deu certo (okAt). Uma releitura que falha mantém a leitura
// anterior à vista (marcada como não atualizada), em vez de apagar. Uma leitura em andamento nunca é duplicada.
function ctrStart(k){
 const prev=ctrInfo.get(k);
 if(prev?.state==='loading')return prev;
 const last=prev?.state==='ok'?{value:prev.value,okAt:prev.okAt||prev.at}:prev?.last||null;
 const e={at:Date.now(),state:'loading',last};ctrInfo.delete(k);ctrInfo.set(k,e);
 if(ctrInfo.size>30)ctrInfo.delete(ctrInfo.keys().next().value);
 e.promise=ctrLoad(k,(cid,signed)=>{if(e.state==='loading'){e.early={cid,signed};try{quickSync();}catch{}}}).then(v=>{e.state='ok';e.value=v;e.at=e.okAt=Date.now();e.last=null;
  // 0.9.3.0: contrato assinado entra uma vez por contrato (a chave é o id do contrato); a data real da assinatura é desconhecida.
  if(v?.signed===true)evRecord({pipe:'2',opp:k,type:'contrato_assinado',status:'observado_crm',source:'leitura_contrato',contractId:v.cid,occurredAt:null,key:String(v.cid)});},err=>{e.state='error';e.error=err?.message||'Falha ao ler o contrato.';e.at=Date.now();fault('financeiro','contrato','ler','operacional',err,{recoverable:true});})
  .finally(()=>{try{quickSync();}catch{}});
 return e;
}
// <pure:ctrAge>
// "10h03" até 5 min; depois "há 8 min". Acima de 10 min a leitura é marcada como possivelmente desatualizada.
const CTR_STALE=600000;
function ctrAge(at,now=Date.now()){
 const ms=Math.max(0,now-at),min=Math.floor(ms/60000);
 if(ms<300000){const d=new Date(at);return String(d.getHours()).padStart(2,'0')+'h'+String(d.getMinutes()).padStart(2,'0');}
 return min<60?'há '+min+' min':'há '+Math.floor(min/60)+' h';
}
// </pure:ctrAge>
function ctrSignText(v){return v.signed===true?'✔ Contrato assinado':v.signed===false?'✖ Não assinado':'? Assinatura não identificada';}
function ctrSignKind(v){return v.signed===true?'yes':v.signed===false?'no':'unk';}
function ctrSync(ctx,host){
 let box=host.querySelector(':scope > [data-sphubs-contract]');
 if(ctx.p!=='2'){box?.remove();return;}
 const k=ctx.r.id;let e=ctrInfo.get(k);
 const paused=scanning||busy;
 // 0.9.1.0: a chave do cache é o card. Se a Central já mostra outro contrato vinculado ao mesmo card, a leitura guardada não vale mais.
 if(!paused&&e?.state==='ok'){const j=ctrBootstrap(k),ids=j?ctrIds(j.data.bootstrap.opportunity,j.data.bootstrap.rnv_panel||{}):[];if(ids.length&&!ids.includes(e.value.cid))e=ctrStart(k);}
 if(!paused&&(!e||e.state==='ok'&&Date.now()-e.at>CTR_TTL))e=ctrStart(k);
 if(!box){
  box=document.createElement('span');box.dataset.sphubsContract='';box.className='sphubs-ctr';
  const sig=document.createElement('span');sig.className='sphubs-ctr-sig';sig.setAttribute('role','status');box.append(sig);
  // 0.9.1.0: ↻ consulta de novo só o contrato deste card, sem fechar o card. Desativado enquanto uma leitura está em andamento.
  const rf=document.createElement('button');rf.type='button';rf.className='sphubs-ctr-refresh';rf.textContent='↻';rf.title='Consultar o contrato de novo';rf.setAttribute('aria-label','Consultar o contrato de novo');box.append(rf);
  rf.addEventListener('click',ev=>{
   ev.preventDefault();ev.stopPropagation();
   const card=box.closest(quickSelector)?.dataset.card;if(!card||rf.disabled)return;
   if(scanning||busy){say('Aguarde a operação em andamento.');return;}
   ctrStart(card);try{quickSync();}catch{}
  });
  const b=document.createElement('button');b.type='button';b.className='sphubs-ctr-copy';b.textContent='Copiar dados';b.title='Copiar dados do atendimento: razão social, cidade, contrato, valor e contatos';box.append(b);
  for(const event of ['pointerdown','mousedown','dblclick'])box.addEventListener(event,ev=>ev.stopPropagation());
  b.addEventListener('click',async ev=>{
   ev.preventDefault();ev.stopPropagation();
   const card=box.closest(quickSelector)?.dataset.card;if(!card)return;
   let x=ctrInfo.get(card);
   if(!x||x.state==='error'||x.state==='ok'&&Date.now()-x.at>CTR_TTL){if(scanning||busy){say('Aguarde a operação em andamento.');return;}x=ctrStart(card);}
   if(x.state==='loading'){b.textContent='Lendo contrato…';await x.promise;}
   if(!b.isConnected)return;
   if(x.state!=='ok'){b.textContent='Copiar dados';b.title=x.error;try{quickSync();}catch{}return;}
   const live=quickContext();if(!live||live.r.id!==card){b.textContent='Card mudou';return;}
   const ok=await copyPhoneText(ctrText(x.value),()=>b.isConnected);
   if(!b.isConnected)return;
   b.textContent=ok?'Copiado!':'Falhou ao copiar';
   setTimeout(()=>{if(b.isConnected)b.textContent='Copiar dados';},2500);
  });
  const after=host.querySelector('[data-sphubs-company-link]')||host.querySelector('.sphubs-claim-status');
  if(after)after.after(box);else host.append(box);
 }
 const sig=box.querySelector('.sphubs-ctr-sig'),rf=box.querySelector('.sphubs-ctr-refresh');
 let kind='load',text='Contrato…',title='Lendo o contrato vinculado',okAt=0,stale=false;
 const hhmm=t=>{const d=new Date(t);return String(d.getHours()).padStart(2,'0')+'h'+String(d.getMinutes()).padStart(2,'0');};
 if(!e){kind='load';text='Contrato · aguardando';title='A leitura começa quando a operação em andamento terminar.';}
 else if(e.state==='loading'&&e.early){const v=e.early;kind=ctrSignKind(v);text=ctrSignText(v);title='Contrato #'+v.cid+' · lendo os dados do atendimento';}
 else if(e.state==='loading'&&e.last){const v=e.last.value;kind=ctrSignKind(v);text=ctrSignText(v)+' · consultando…';title='Consultando de novo. Leitura anterior das '+hhmm(e.last.okAt)+'.';}
 else if(e.state==='ok'){const v=e.value;kind=ctrSignKind(v);okAt=e.okAt||e.at;text=ctrSignText(v);title='Contrato #'+v.cid+(v.end?' · fim '+saleBR(v.end):'')+' · consultado às '+hhmm(okAt)+'. ↻ consulta de novo.';}
 else if(e.state==='error'&&e.last){const v=e.last.value;kind=ctrSignKind(v);okAt=e.last.okAt;stale=true;text=ctrSignText(v);title='A nova consulta falhou ('+e.error+'). Mostrando a leitura das '+hhmm(okAt)+'. ↻ tenta de novo.';}
 else if(e.state==='error'){kind='unk';text='? Consulta indisponível';title=e.error+' ↻ tenta de novo.';}
 if(okAt){text+=' · '+ctrAge(okAt);if(Date.now()-okAt>CTR_STALE)stale=true;}
 if(sig.dataset.okAt!==String(okAt||''))sig.dataset.okAt=okAt||'';
 if((sig.dataset.stale==='1')!==stale){if(stale)sig.dataset.stale='1';else delete sig.dataset.stale;}
 if(rf){const loading=e?.state==='loading';if(rf.disabled!==(loading||paused))rf.disabled=loading||paused;const t=e?.state==='error'?'Tentar de novo':'↻';if(rf.textContent!==t)rf.textContent=t;}
 if(sig.dataset.kind!==kind)sig.dataset.kind=kind;
 const state=e?.state||'wait';if(box.dataset.state!==state)box.dataset.state=state;
 // 0.9.0.0: com a fila de marcados, lê já o contrato do próximo card (a página do contrato no admin chegou a levar 18 s no CRM real).
 {let next='';if(state==='ok'&&!paused){try{const q=currentRound(ctx),nk=q&&q.keys[q.i+1];if(nk&&nk!==k&&!ctrInfo.has(nk))ctrStart(nk);next=nk&&ctrInfo.get(nk)?.state||'';}catch{}}if((box.dataset.next||'')!==next)box.dataset.next=next;}
 if(sig.textContent!==text)sig.textContent=text;
 if(sig.title!==title)sig.title=title;
}
const ctrStyle=document.createElement('style');ctrStyle.textContent='.sphubs-ctr{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}.sphubs-ctr-sig{display:inline-flex;align-items:center;padding:4px 8px;border-radius:5px;font:700 11.5px/1.3 Arial,sans-serif;border:1px solid #c8d5df;background:#eef2f6;color:#52677a;white-space:nowrap}.sphubs-ctr-sig[data-kind=yes]{background:#e3f5ea;border-color:#7cc39a;color:#17743e}.sphubs-ctr-sig[data-kind=no]{background:#fde8e8;border-color:#e59a9a;color:#a42626}.sphubs-ctr-copy{padding:5px 9px!important;border:1px solid #a8c0d5!important;border-radius:5px;background:#fff!important;color:#245579!important;font:600 12px/1.3 Arial,sans-serif!important;cursor:pointer;white-space:nowrap}.sphubs-ctr-copy:hover{background:#eef5fc!important}.sphubs-ctr-refresh{padding:2px 7px!important;border:1px solid #c8d5df!important;border-radius:5px;background:#fff!important;color:#245579!important;font:600 12px/1.3 Arial,sans-serif!important;cursor:pointer;white-space:nowrap}.sphubs-ctr-refresh:disabled{opacity:.5;cursor:default}.sphubs-ctr-sig[data-stale]{border-style:dashed!important;opacity:.85}';document.head.append(ctrStyle);
// 0.9.1.0: a idade da leitura do contrato ("há 8 min") se atualiza a cada 30 s, sem consultar o CRM.
setInterval(()=>{if(document.hidden)return;for(const sig of document.querySelectorAll('.sphubs-ctr-sig[data-ok-at]')){const at=+sig.dataset.okAt;if(!at)continue;const t=sig.textContent.replace(/ · (\d{2}h\d{2}|há \d+ (min|h))$/,'')+' · '+ctrAge(at);if(sig.textContent!==t)sig.textContent=t;if(Date.now()-at>CTR_STALE&&!sig.dataset.stale)sig.dataset.stale='1';}},30000);
function quickActionsHost(host){
 let actions=one(':scope > .sphubs-quick-actions',host);
 if(!actions){actions=document.createElement('div');actions.className='sphubs-quick-actions';host.append(actions);}
 for(const child of [...host.children])if(child!==actions&&child.matches('[data-sphubs-follow],[data-sphubs-reschedule]'))actions.append(child);
 return actions;
}
// 0.10.8.0: número do card no quadro Cliente do CRM, para ler e copiar sem procurar no endereço.
function cardNumberSync({d,r}){
 const box=all('#crm360-occ-data-strip .crm360-occ-data-card',d).find(x=>fold(one('h5',x)?.textContent)==='cliente');if(!box)return;
 let row=one('[data-sphubs-card-number]',box);
 if(!row){row=el('div',undefined,box,'crm360-occ-data-kv');row.dataset.sphubsCardNumber='';el('span','Número do card',row);el('strong','',row).style.userSelect='all';}
 const n=one('strong',row),t='#'+r.id;if(n.textContent!==t)n.textContent=t;
}
let quickPauseTimer=0;
let lastDrawerPanel=null;
function quickSync(){
 const openDrawer=drawer();
 if(openDrawer!==lastDrawerPanel){
  lastDrawerPanel=openDrawer;
  if(!openDrawer&&boardMode&&!scanning&&!busy&&!cardMoving)syncBoardMarks();
  if(openDrawer&&!body.hidden&&!scanning&&!busy&&panel.getBoundingClientRect().right>openDrawer.getBoundingClientRect().left&&panel.getBoundingClientRect().left<openDrawer.getBoundingClientRect().right)toggle.click();
 }
 // 0.6.9.4.0: durante operações o painel do card aberto fica travado (inert, sem clique), em vez de ser apagado e recriado.
 if(scanning&&!quickRunning){let ctx0=null;try{ctx0=quickContext();}catch{}for(const h of all(quickSelector)){if(ctx0&&ctx0.d.contains(h)&&h.dataset.card===ctx0.r.id){if(!h.inert){h.inert=true;h.classList.add('sphubs-quick-paused');}}else h.remove();}
  if(!quickPauseTimer)quickPauseTimer=setInterval(()=>{if(!scanning||quickRunning){clearInterval(quickPauseTimer);quickPauseTimer=0;try{quickSync();}catch{}}},300);return;}
 for(const h of all(quickSelector))if(h.inert){h.inert=false;h.classList.remove('sphubs-quick-paused');}
 const ctx=quickContext();for(const h of all(quickSelector)){if(!ctx||!ctx.d.contains(h)||h.dataset.card!==ctx.r.id||h.dataset.pipeline!==ctx.p)h.remove();}
 if(!ctx){completionPreview=null;resultPending=null;resultResumeOpen=null;return;}const {d,r,p}=ctx;if(completionPreview&&(completionPreview.p!==p||completionPreview.id!==r.id))completionPreview=null;const header=one('header.crm360-center-header',d);if(!header)return;
 let host=one(quickSelector,d);if(!host){host=document.createElement('div');host.dataset.sphubsQuickClaim='';host.dataset.card=r.id;host.dataset.pipeline=p;
  for(const ev of ['input','change'])host.addEventListener(ev,e=>{if(e.target.closest('.sphubs-quick-actions'))host.dataset.edited='yes';});
  host.className='sphubs-quick-claim';const b=document.createElement('button');b.type='button';b.className='sphubs-claim-btn';b.textContent='Assumir card';b.title='Atribuir a '+ME_SHORT+' e sincronizar a tag de responsável, sem alterar etapa ou agenda';host.append(b);const info=document.createElement('span');info.className='sphubs-claim-status';info.setAttribute('role','status');host.append(info);header.after(host);for(const event of ['pointerdown','mousedown','dblclick'])b.addEventListener(event,e=>e.stopPropagation());b.addEventListener('click',async e=>{e.preventDefault();e.stopPropagation();try{await quickClaim(r,p);}catch(err){recordQuickAttempt(p,r.id,'claim',err.message);quickMessage(r,p,'Não iniciado: '+err.message,'error');}});}
 const b=host.querySelector('.sphubs-claim-btn'),info=host.querySelector('.sphubs-claim-status');let label='Assumir card',hint='Responsável'+(ME_TAG?' + tag '+sanTagCatalog[ME_TAG]:'');let disabled=quickRunning||scanning||busy;
 try{const snap=sanSnapshot(r),steps=sanBuild(snap,{owner:ME_ID,tag:'sync',stage:'',add:'',remove:''});if(!steps.length){label='Card já é seu';hint=ME_TAG?'Tag '+sanTagCatalog[ME_TAG]+' conferida':'Responsável conferido';disabled=true;}else if(snap.owner===ME_ID){label='Corrigir minha tag';hint=ME_TAG?'Sincronizar tag '+sanTagCatalog[ME_TAG]:'Tirar a tag de outro responsável';}}catch{disabled=true;const own=ownerOf(d);if(own==='mine'){label='Card já é seu';hint=!noDraft(d)||quickEditedForms.has(one('#crm360-occ-edit-form',d))?'Rascunho aberto no CRM · gravações bloqueadas':'Aguardando conferência dos controles';}else{label='Responsável a conferir';hint='Aguardando controles do CRM';}}
 if(!quickRunning&&cardBlocked(p,r.id)){disabled=true;hint=rescheduleHistoryPending(p,r.id)?RESCHEDULE_HISTORY_PENDING:'Pendência deste card · confira na aba Pendências.';}if(quickRunning){label='Processando…';hint='Não troque de card';}else if(!cardBlocked(p,r.id)&&quickFeedback?.id===r.id&&quickFeedback.p===p){hint=quickFeedback.text;}
 const f=one('#crm360-occ-edit-form',d),req=f&&quickFreshRequests.get(f);if(!disabled&&req?.id===r.id&&req.p===p&&!quickEditedForms.has(f)){label='Conferir e assumir';hint='Somente sem edições pendentes: reabre e compara os campos antes de gravar.';}
 if(b.textContent!==label)b.textContent=label;if(b.disabled!==disabled)b.disabled=disabled;if(info.textContent!==hint)info.textContent=hint;if(info.title!==hint)info.title=hint;const kind=quickFeedback?.id===r.id&&quickFeedback.p===p?quickFeedback.kind:'';if(info.dataset.kind!==kind)info.dataset.kind=kind;
 companyShortcutSync(ctx,host);
 try{cardNumberSync(ctx);}catch(e){console.warn('SPHubs número do card',e);}
 try{ctrSync(ctx,host);}catch(e){console.warn('SPHubs contrato',e);}
 const actions=quickActionsHost(host);
 resultSync(ctx,host);if(actions.hidden===quickMoreOpen)actions.hidden=!quickMoreOpen;
 if(quickMoreOpen){followSync(ctx,actions);rescheduleSync(ctx,actions);}

}
