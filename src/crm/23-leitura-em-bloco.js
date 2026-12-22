// 0.10.3.0: leitura em bloco. É a consulta que o próprio Kanban faz para se atualizar (POST kanban/cards-status, até 100 cards, não grava).
// Devolve o card inteiro: responsável, etapa, próxima atividade, prazo e última interação. Card que você não pode ver não vem na resposta.
const BLOCK_MAX=100,BLOCK_SLOW_MS=15000;
async function crmBlock(p,ids,scope='batch'){
 const out=new Map();
 for(let n=0;n<ids.length;n+=BLOCK_MAX){
  const c=window.csrfData;if(!c?.token_name||!c.hash)throw Error('Token do CRM não encontrado. Recarregue a página.');
  const body=new URLSearchParams({pipeline_id:p});for(const k of ids.slice(n,n+BLOCK_MAX))body.append('opportunity_ids[]',k);body.set(c.token_name,c.hash);
  const j=await readFinancialJSON('/admin/crm_kanban360/kanban/cards-status',{method:'POST',body,cache:'no-store',timeoutMs:25000,slowMs:BLOCK_SLOW_MS},scope);
  for(const [k,card] of blockCards(ids,j.data?.changed))out.set(k,card);
 }
 return out;
}
// Gravação direta: o mesmo pedido que o botão do CRM envia. onSend roda imediatamente antes de sair. Nunca repete.
async function crmPost(url,fields,onSend){
 const c=window.csrfData;if(!c?.token_name||!c.hash)throw Error('Token do CRM não encontrado. Recarregue a página.');
 return traffic.read(async()=>{
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),RB_SLOW_MS),body=new URLSearchParams(fields);body.set(c.token_name,c.hash);
  onSend();
  try{
   const r=await fetch(url,{method:'POST',body,credentials:'same-origin',redirect:'error',signal:abort.signal,headers:{'X-Requested-With':'XMLHttpRequest',Accept:'application/json'}});
   if(!r.ok)traffic.failure(r.status,r.headers.get('Retry-After')||'','proof',url,'POST');
   let j=null;try{j=await r.json();}catch{}
   return {reply:rbReply(r.status,j),status:r.status,json:j};
  }catch{return {reply:'lost',status:0,json:null};}
  finally{clearTimeout(timer);}
 },'proof');
}
// <pure:bloco>
function blockCards(ids,changed){
 if(!Array.isArray(changed))throw Error('O CRM não respondeu a leitura em bloco.');
 const out=new Map();
 for(const e of changed){const k=String(e?.id??e?.card?.id??'');if(ids.includes(k)&&e?.card&&typeof e.card==='object'&&(e.card.id==null||String(e.card.id)===k))out.set(k,e.card);}
 return out;
}
const blockSlot=v=>{const s=String(v||'').replace('T',' ').slice(0,16);return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(s)?s:'';};
const blockId=v=>/^[1-9]\d*$/.test(String(v??''))?String(v):'';
// Assinatura do que muda quando alguém mexe no histórico ou no compromisso do card. Vazia = o CRM não mandou os campos: não dá para comparar.
// Conferido no CRM real em 22/12/2026: em 12 de 12 cards, a última interação e a próxima atividade eram iguais às do histórico.
function blockSign(c){
 if(!c||!('last_interaction_at' in c)||!('next_activity_id' in c)||!('next_due_at' in c))return '';
 return [String(c.last_interaction_at||'-').slice(0,19),blockId(c.next_activity_id)||'-',blockSlot(c.next_due_at)||'-'].join('|');
}
// Pendência única do lote a partir do bloco e do histórico. Qualquer diferença devolve null: o lote cai na leitura completa do card.
function blockPending(c,items,{opp,p,me}){
 const key=blockId(c?.next_activity_id),due=blockSlot(c?.next_due_at),stageId=blockId(c?.stage_id);
 if(!key||!due||!stageId||String(c.id)!==opp||String(c.pipeline_id)!==p||String(c.owner_id)!==me||c.won_at||c.lost_at||c.status!=='open')return null;
 const hits=(Array.isArray(items)?items:[]).filter(i=>i?.kind==='activity'&&String(i.activity_id)===key);
 if(hits.length!==1)return null;
 const a=hits[0];
 if(a.completed_at||!['pending','overdue'].includes(a.status)||String(a.owner_id)!==me||String(a.opportunity_id)!==opp||blockSlot(a.due_at)!==due)return null;
 return {key,oldDue:due,stageId,dueAt:a.due_at,title:String(a.title||'')};
}
// Prova do novo prazo: a mesma atividade, no card aberto e seu, com o prazo pedido.
function blockSaved(c,{opp,key,desired,me}){
 return !!c&&String(c.id)===opp&&String(c.owner_id)===me&&c.status==='open'&&!c.won_at&&!c.lost_at&&!!blockId(key)&&blockId(c.next_activity_id)===String(key)&&!!desired&&blockSlot(c.next_due_at)===desired;
}
// </pure:bloco>
