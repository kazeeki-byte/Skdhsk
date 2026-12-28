// 0.9.4.0: motivos de perda (seção 4.4 do plano). Complementa o gráfico "Motivos de perda" da Central de Insights do CRM:
// lê o motivo que você já escolhe na janela Perdido (nada é pedido duas vezes), encaixa nas categorias comerciais e
// separa o "Outro" pelo texto. Guarda só o nome do motivo da lista do CRM e a categoria: o texto livre e a observação
// são lidos para classificar e descartados. Nada é gravado no CRM; a importação das perdas antigas é só leitura.
// <pure:perdas>
const LOSS_CATS={preco:'Preço',concorrente:'Fechou com concorrente',sem_retorno:'Sem retorno',empresa_encerrada:'Empresa encerrada',sem_atividade:'Empresa sem atividade',interno:'Serviço feito internamente',plano_assessoria:'Plano empresarial ou assessoria',insatisfacao:'Insatisfação com atendimento anterior',sem_necessidade:'Sem necessidade atual',prazo:'Prazo de entrega',contato_invalido:'Contato inválido',decisao_adiada:'Decisão adiada',mudanca_responsavel:'Mudança de responsável',outros:'Outros',nao_identificado:'Motivo não identificado'};
// Motivos da lista do CRM (bootstrap.loss_reasons, iguais nos dois funis em 20/12/2026). "Duplicidade" não é perda comercial: fica fora dos indicadores.
const LOSS_NATIVE={'preco':'preco','sem orcamento':'preco','fechou com concorrente':'concorrente','sem retorno':'sem_retorno','servico nao atendido':'outros','prazo':'prazo','desistencia':'sem_necessidade'};
// Motivos vagos: o texto (descrição do Outro e observação) decide a categoria quando reconhecido.
const LOSS_VAGUE=['outro','desistencia','servico nao atendido'];
const LOSS_RULES=[
 ['empresa_encerrada',/\bbaixad|encerr\w* (as )?atividades?|empresa (foi )?(fechad|encerrad|extint)|nao funciona(va)? mais|\binapta|fechou a empresa|cnpj (esta |consta )?(baixado|inativo)/],
 ['sem_atividade',/sem (atividade|funcionarios?|empregados?|colaboradores?)|nao tem (mais )?funcionarios?|empresa inativa|empresa parada/],
 ['concorrente',/concorr|outra (empresa|clinica|consultoria)|outro fornecedor|renov\w* com outr|(fez|fizeram|fechou|fecharam|contratou|contrataram) com outr|ja (fez|fizeram) (a )?(documentacao|renovacao)|ja renovou/],
 ['interno',/\binterno|internamente|propri[ao] (equipe|tecnico|sesmt|engenheir)|sesmt proprio|conta propria/],
 ['plano_assessoria',/assessoria|plano empresarial|contabilidade (faz|cuida)|sindicato|convenio/],
 ['insatisfacao',/insatisf|reclam|mal atendid|atendimento (ruim|anterior)|nao gostou/],
 ['sem_necessidade',/laudos? (ainda )?(valido|vigente)|ainda (valido|vigente)|vencendo so|vence so|nao (precisa|tem necessidade|ha necessidade)|sem necessidade|ja (possui|tem) (laudo|pgr|pcmso)/],
 ['preco',/preco|\bcaro\b|valor alto|mais barat|mais viavel|sem orcamento|sem verba/],
 ['prazo',/prazo|demora/],
 ['contato_invalido',/(numero|telefone|contato|e-?mail) (errado|invalido|inexistente)|nao existe|engano|\blixo\b|lead falso|spam/],
 ['mudanca_responsavel',/(mudou|trocou|troca de|novo) (o )?responsavel|saiu da empresa|nao trabalha mais/],
 ['decisao_adiada',/ano que vem|mais (pra|para) frente|adiou|adiar|proximo (mes|ano)|deixar para depois/],
 ['sem_retorno',/sem (retorno|resposta)|nao (respond|retorn|atend)|nunca respond|vacuo/],
];
function lossFold(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();}
// Encaixa o motivo do CRM numa categoria. via: nativo (o motivo da lista basta), texto (veio da descrição/observação) ou sem_texto.
function lossClassify(reason,other,notes){
 const n=lossFold(reason),text=lossFold((other||'')+' '+(notes||''));
 if(n==='duplicidade')return {cat:'duplicidade',via:'nativo'};
 if(LOSS_NATIVE[n]&&!LOSS_VAGUE.includes(n))return {cat:LOSS_NATIVE[n],via:'nativo'};
 for(const [c,re] of LOSS_RULES)if(re.test(text))return {cat:c,via:'texto'};
 if(LOSS_NATIVE[n])return {cat:LOSS_NATIVE[n],via:'nativo'};
 return text?{cat:'outros',via:'texto'}:{cat:'nao_identificado',via:'sem_texto'};
}
// Indicadores a partir do histórico comercial. Período = últimos `days` dias (0 = tudo), comparado com o período anterior de mesmo tamanho.
function lossIndicators(events,{now,days}){
 const day=864e5,to=now,from=days?now-days*day:-Infinity,prevFrom=days?now-2*days*day:-Infinity;
 const when=e=>Date.parse(String(e.occurredAt||e.recordedAt||'').replace(' ','T'))||0;
 const byCycle=new Map();for(const e of events){if(!byCycle.has(e.cycleId))byCycle.set(e.cycleId,[]);byCycle.get(e.cycleId).push(e);}
 // Um motivo por perda: se o mesmo card foi lido duas vezes para a mesma perda, vale o primeiro.
 const losses=[],seen=new Set();
 for(const e of events.filter(e=>e.eventType==='motivo_perda_identificado').sort((a,b)=>when(a)-when(b))){const k=e.cycleId+'|'+String(e.occurredAt||'').slice(0,10);if(seen.has(k))continue;seen.add(k);losses.push(e);}
 const cur=losses.filter(e=>{const t=when(e);return t>from&&t<=to;}),prev=days?losses.filter(e=>{const t=when(e);return t>prevFrom&&t<=from;}):[];
 const real=cur.filter(e=>e.lossCategory!=='duplicidade');
 const cats={};for(const k of Object.keys(LOSS_CATS))cats[k]={total:0,p1:0,p2:0,prev:0};
 for(const e of real){const c=cats[e.lossCategory]||cats.nao_identificado;c.total++;if(e.pipelineId==='1')c.p1++;else if(e.pipelineId==='2')c.p2++;}
 for(const e of prev)if(e.lossCategory!=='duplicidade')(cats[e.lossCategory]||cats.nao_identificado).prev++;
 const before=(e,type)=>(byCycle.get(e.cycleId)||[]).some(x=>x.eventType===type&&when(x)<=when(e));
 // 0.12.1.0: por motivo escolhido no botão de Perdido. detail = o que o texto disse a mais, só nos motivos vagos.
 const byReason=new Map();for(const e of real){
  const key=lossFold(e.lossReason),r=byReason.get(key)||{key,name:e.lossReason||'',total:0,cadence:0,detail:{}};byReason.set(key,r);r.total++;if(before(e,'cadencia_iniciada'))r.cadence++;
  if(e.lossVia==='texto'&&e.lossCategory!=='outros'&&LOSS_CATS[e.lossCategory])r.detail[e.lossCategory]=(r.detail[e.lossCategory]||0)+1;
 }
 const reasons=[...byReason.values()].map(r=>({...r,detail:Object.entries(r.detail).sort((a,b)=>b[1]-a[1])})).sort((a,b)=>b.total-a.total);
 const stages={};for(const e of real)if(e.stageName)stages[e.stageName]=(stages[e.stageName]||0)+1;
 const value={p1:0,p2:0,n1:0,n2:0};for(const e of real)if(e.amount>0){if(e.pipelineId==='1'){value.p1+=e.amount;value.n1++;}else if(e.pipelineId==='2'){value.p2+=e.amount;value.n2++;}}
 return {total:real.length,prevTotal:prev.filter(e=>e.lossCategory!=='duplicidade').length,dup:cur.length-real.length,p1:real.filter(e=>e.pipelineId==='1').length,p2:real.filter(e=>e.pipelineId==='2').length,cats,reasons,
  afterProposal:real.filter(e=>before(e,'proposta_enviada')).length,noReply:cats.sem_retorno.total,noReplyCadence:real.filter(e=>e.lossCategory==='sem_retorno'&&before(e,'cadencia_iniciada')).length,
  competitor:cats.concorrente.total,byText:real.filter(e=>e.lossVia==='texto').length,stages,value:{p1:Math.round(value.p1*100)/100,p2:Math.round(value.p2*100)/100,n1:value.n1,n2:value.n2}};
}
// </pure:perdas>
// Evento a partir do card do CRM (bootstrap.opportunity de um card perdido). Devolve a promessa de evRecord ou null.
function lossRecord(o,{stageName='',source='perdido',status='confirmado_crm'}={}){
 if(!o||o.status!=='lost')return null;
 const p=String(o.pipeline_id??''),k=String(o.id??o.opportunity_id??'');
 if(!DEFAULTS[p]||!/^\d+$/.test(k))return null;
 const lostAt=String(o.lost_at||''),day=/^\d{4}-\d{2}-\d{2}/.test(lostAt)?lostAt.slice(0,10):'';
 const c=lossClassify(o.loss_reason_snapshot,o.loss_reason_other,o.closing_notes),amount=Number(o.lost_value??o.amount);
 const base={pipe:p,opp:k,occurredAt:lostAt||null,source,status};
 if(source==='importacao'&&day)evRecord({...base,type:'oportunidade_perdida',key:day});
 return evRecord({...base,type:'motivo_perda_identificado',lossReason:String(o.loss_reason_snapshot||''),lossCategory:c.cat,lossVia:c.via,stageName,amount:Number.isFinite(amount)?amount:undefined,key:(lostAt.replace(/\D/g,'').slice(0,12)||followDate(0).replace(/\D/g,''))});
}
// Depois que o CRM confirmou a perda, lê o card uma vez (duas se o motivo ainda não chegou) para pegar o motivo. Nunca grava no CRM.
async function lossCapture(p,k,stageName){
 try{
  for(const ms of [1500,4000]){
   await wait(ms);
   const o=(await crmCardJSON(k))?.data?.bootstrap?.opportunity;
   if(o&&String(o.id??k)===String(k)&&o.status==='lost'){lossRecord({...o,id:k,pipeline_id:o.pipeline_id??p},{stageName});return true;}
  }
 }catch(e){fault('perdas','capturar','ler','operacional',e,{recoverable:true});}
 return false;
}
const lossCapturing=new Set();
function lossCaptureOnce(p,k,stage){const key=p+':'+k;if(lossCapturing.has(key))return;lossCapturing.add(key);lossCapture(p,k,stage).finally(()=>setTimeout(()=>lossCapturing.delete(key),60000));}
function lossStageOfOpen(k){
 try{const b=window.crm360CenterState?.bootstrap,o=b?.opportunity;if(!o||String(o.id??o.opportunity_id)!==String(k))return '';const s=(b.stages||[]).find(x=>String(x.id)===String(o.stage_id));return s?norm(s.name):'';}catch{return '';}
}
// ---------- Importação das perdas antigas (só leitura) ----------
const LOSS_IMPORT_KEY='sphubs-perdas-importacao-v1';
const lossImport={running:false,stop:false,text:''};
function lossImportState(){const v=read(localStorage,LOSS_IMPORT_KEY);return v&&typeof v==='object'&&v.done&&typeof v.done==='object'?v:{done:{},skipped:0,total:0,at:''};}
function lossImportSave(s){try{localStorage.setItem(LOSS_IMPORT_KEY,JSON.stringify(s));}catch(e){fault('perdas','importar','salvar','operacional',e);}}
// Ids dos cards de uma página da lista de oportunidades (status perdido). A lista do CRM já vem filtrada pelas suas permissões.
function lossListIds(html){
 const d=new DOMParser().parseFromString(html,'text/html'),out=[];
 for(const tr of d.querySelectorAll('table tbody tr')){const k=lossRowId(tr);if(k&&!out.includes(k))out.push(k);}
 return {ids:out,rows:d.querySelectorAll('table tbody tr').length};
}
function lossRowId(tr){
  let k='';
  for(const a of tr.querySelectorAll('[data-opportunity-id],[data-id],a[href]')){
   k=a.getAttribute('data-opportunity-id')||'';
   if(!k){const h=a.getAttribute('href')||'';try{const u=new URL(h,location.origin);k=u.searchParams.get('opportunity_id')||'';if(!k){const m=reAll(u.pathname,/\/(\d+)(?=\/|$)/g).map(x=>x[1]).filter(x=>x!=='360');k=m.at(-1)||'';}}catch{}}
   if(!k)k=a.getAttribute('data-id')||'';
   if(/^\d+$/.test(k))break;k='';
  }
  return k;
}
async function lossListPage(page){
 const url='/admin/crm_kanban360/opportunities?status=lost&per_page=100&page='+page;
 return readPage(url);
}
async function lossImportRun(){
 if(lossImport.running){lossImport.stop=true;return;}
 if(scanning||busy||dsImport.running)throw Error('Aguarde a operação atual.');
 lossImport.running=true;lossImport.stop=false;lossSync();
 const st=lossImportState();let saved=0,other=0,failed=0;
 try{
  const ids=[];
  for(let page=1;page<=40&&!lossImport.stop;page++){
   lossImport.text='Lendo a lista de perdidas · página '+page+'…';lossSync();
   const {ids:got,rows}=lossListIds(await lossListPage(page));
   for(const k of got)if(!ids.includes(k))ids.push(k);
   if(rows<100||!got.length)break;
  }
  st.total=ids.length;
  const todo=ids.filter(k=>!st.done[k]);
  for(const [i,k] of todo.entries()){
   if(lossImport.stop)break;
   lossImport.text='Importando '+(i+1)+' de '+todo.length+' · só leitura';lossSync();
   try{
    const o=(await crmCardJSON(k))?.data?.bootstrap?.opportunity;
    if(o&&String(o.owner_id)===ME_ID&&o.status==='lost'){const r=await lossRecord({...o,id:k},{source:'importacao',status:'confirmado_crm'});if(r==='falhou')failed++;else saved++;}
    else other++;
    st.done[k]=1;
   }catch(e){failed++;fault('perdas','importar','ler','operacional',e,{recoverable:true});if(/Recarregue|Sessão|403/.test(e.message))throw e;}
   if(i%10===9){st.at=new Date().toISOString();lossImportSave(st);}
   await wait(200);
  }
  st.at=new Date().toISOString();st.skipped=(st.skipped||0)+other;lossImportSave(st);
  lossImport.text=(lossImport.stop?'Importação parada':'Importação concluída')+' · '+saved+' perdas lidas'+(other?' · '+other+' de outro responsável ou reabertas':'')+(failed?' · ⚠ '+failed+' com falha (pode retomar)':'')+'.';
 }catch(e){lossImport.text='Importação interrompida: '+e.message+' O que já foi lido fica salvo; retome depois.';lossImportSave(st);}
 finally{lossImport.running=false;lossImport.stop=false;lossSync();lossRender();}
}
// ---------- Área Perdas (Mais ▾) ----------
const lossView=views.perdas;
el('h4','Motivos de perda',lossView);
el('p','Complementa o gráfico do CRM: classifica o "Outro" pelo texto, compara Comercial e Renovação e mostra perdas depois de proposta e sem retorno. O texto do motivo é lido e descartado; fica só a categoria.',lossView,'muted');
const lossRow=el('div',undefined,lossView,'row');
const lossPeriod=el('select',undefined,lossRow);for(const [v,t] of [['30','Últimos 30 dias'],['90','Últimos 90 dias'],['365','Últimos 12 meses'],['0','Todo o histórico']]){const o=el('option',t,lossPeriod);o.value=v;}lossPeriod.value='90';lossPeriod.setAttribute('aria-label','Período das perdas');
lossPeriod.onchange=()=>lossRender();
const lossOut=el('div',undefined,lossView);lossOut.setAttribute('role','status');
const lossImpBox=el('div',undefined,lossView,'section');el('h4','Perdas antigas',lossImpBox);
const lossImpStatus=el('p','',lossImpBox,'counter');
const lossImpBtn=btn(lossImpBox,'Importar perdas antigas (só leitura)',lossImportRun);
el('p','Lê, uma vez, a lista de oportunidades perdidas e cada card seu (sem abrir nem alterar nada no CRM). Pode parar e retomar; o que já foi lido não é lido de novo.',lossImpBox,'muted');
function lossSync(){
 const st=lossImportState(),n=Object.keys(st.done).length;
 lossImpBtn.textContent=lossImport.running?'Parar importação':n&&n<st.total?'Retomar importação (só leitura)':n?'Ler perdas novas (só leitura)':'Importar perdas antigas (só leitura)';
 const t=lossImport.running||lossImport.text?lossImport.text:n?n+' de '+st.total+' cards perdidos lidos'+(st.at?' · última leitura '+new Date(st.at).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'')+'.':'Nenhuma perda antiga importada ainda.';
 if(lossImpStatus.textContent!==t)lossImpStatus.textContent=t;
}
const brl=v=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
async function lossRender(){
 lossSync();
 let evs;try{evs=await evAll();}catch(e){lossOut.replaceChildren(el('p','Não consegui ler o histórico comercial: '+faultHint(e),undefined,'muted'));return;}
 const days=+lossPeriod.value,x=lossIndicators(evs,{now:Date.now(),days});
 const box=document.createElement('div');
 if(!x.total){el('p',x.dup?'Só duplicidades neste período.':'Nenhuma perda com motivo neste período. Use a importação abaixo para trazer as antigas.',box,'muted');lossOut.replaceChildren(box);return;}
 el('p',x.total+(x.total===1?' perda':' perdas')+' · Comercial '+x.p1+' · Renovação '+x.p2+(days?' · período anterior '+x.prevTotal:'')+(x.dup?' · '+x.dup+' duplicidade(s) fora da conta':''),box,'counter');
 const tb=el('table',undefined,box,'lossTable');const hr=el('tr',undefined,el('thead',undefined,tb));for(const h of ['Motivo','Com.','Ren.','Total','%',days?'Antes':''])el('th',h,hr);
 const body=el('tbody',undefined,tb);
 for(const [k,c] of Object.entries(x.cats).filter(([,c])=>c.total||c.prev).sort((a,b)=>b[1].total-a[1].total)){
  const r=el('tr',undefined,body);r.dataset.cat=k;
  for(const v of [LOSS_CATS[k],c.p1,c.p2,c.total,Math.round(100*c.total/x.total)+'%',days?c.prev:''])el('td',String(v),r);
 }
 const pct=n=>n+' ('+Math.round(100*n/x.total)+'%)';
 el('p','Depois de proposta enviada: '+pct(x.afterProposal)+' · Sem retorno: '+pct(x.noReply)+(x.noReply?', '+x.noReplyCadence+' passaram pela cadência':'')+' · Para concorrente: '+pct(x.competitor),box,'muted');
 const st=Object.entries(x.stages).sort((a,b)=>b[1]-a[1]);
 el('p','Etapa antes da perda: '+(st.length?st.map(([s,n])=>s+' '+n).join(' · '):'ainda sem dado (o CRM não guarda; o Gerenciador anota nas perdas novas)'),box,'muted');
 el('p','Valor potencial (valor do card, não é receita perdida): Comercial '+brl(x.value.p1)+' em '+x.value.n1+' · Renovação '+brl(x.value.p2)+' em '+x.value.n2+'. Não há valor de proposta confiável no CRM.',box,'muted');
 if(x.byText)el('p',x.byText+' classificadas pelo texto do motivo (Outro, Desistência, Serviço não atendido).',box,'muted');
 lossOut.replaceChildren(box);
}
el('style','.lossTable{width:100%;border-collapse:collapse;font-size:12px;margin:6px 0}.lossTable th,.lossTable td{padding:3px 4px;border-bottom:1px solid #e2e8f0;text-align:right}.lossTable th:first-child,.lossTable td:first-child{text-align:left}',sh);
for(const b of [tabs.perdas,areas.perdas])b.addEventListener('click',()=>{lossRender().catch(e=>fault('perdas','painel','mostrar','visual',e));});
