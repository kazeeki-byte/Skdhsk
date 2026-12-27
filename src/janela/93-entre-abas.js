// 0.12.0.0: o que uma aba leu ou gravou serve para as outras. Vai de aba para aba pela memória do navegador (BroadcastChannel): nome e valor de cliente não são
// salvos em disco. Aba nova pergunta antes de pedir a carteira ao CRM; card gravado numa aba aparece mudado nas outras sem nenhum pedido.
const JN_FRESH=9e5; // a carteira serve por 15 min
const jnBus=(()=>{try{return new BroadcastChannel('sphubs-abas-'+ME_ID);}catch{return null;}})();
let jnHeard=null;
function jnTell(t,data={}){try{jnBus?.postMessage({v:VERSION,t,...data});}catch{}}
function jnTellList(){jnTell('lista',{at:jnRead.at,info:[...jnInfo]});}
function jnTellBoard(p){const b=ifBoards[p];if(b)jnTell('quadro',{p,at:b.at,stages:b.stages,cards:[...b.cards]});}
// Pergunta às outras abas o que já leram. Quem tem a carteira manda tudo e termina com 'fim'; sem resposta em 250 ms, ninguém tem.
async function jnAsk(){if(!jnBus)return;jnTell('oi');await Promise.race([wait(250),new Promise(r=>{jnHeard=r;})]);jnHeard=null;}
if(jnBus)jnBus.onmessage=({data:m})=>{
 if(m?.v!==VERSION)return;
 try{
  if(m.t==='oi'){
   const ready=jnRead.complete&&!jnRead.running&&Date.now()-jnRead.at<JN_FRESH;if(ready)jnTellList();
   for(const p of Object.keys(ifBoards))if(ifBoards[p]&&Date.now()-ifBoards[p].at<JN_FRESH)jnTellBoard(p);
   if(monState.pays&&Date.now()<monState.next)monShare(true);
   if(ready)jnTell('fim');
  }else if(m.t==='fim')jnHeard?.();
  else if(m.t==='lista'){
   if(jnRead.running||!(m.at>jnRead.at))return;
   jnInfo.clear();for(const [k,x] of m.info)jnInfo.set(k,x);ifRetouch(m.at);jnRead.complete=true;jnRead.at=m.at;jnRead.error='';ifFed(true);jnDraw();
  }else if(m.t==='quadro'){
   if(!DEFAULTS[m.p]||!(m.at>(ifBoards[m.p]?.at||0)))return;
   ifBoards[m.p]={at:m.at,stages:m.stages,cards:new Map(m.cards)};for(const [k,c] of m.cards)ifNames.set(k,c.nome);ifRetouch(m.at);if(m.p===ifV.p)ifRead.error='';ifFed();jnDraw();
  }else if(m.t==='pagamentos')monHear(m);
  else if(m.t==='card'){
   jnForget(m.k,m.touch==='fim');if(m.touch)return;
   if(m.lost)ifGone(m.k);else if(m.now)ifMoved(m.k,m.was,m.now);
   if(m.card)rbBoardCard(m.k,{card:m.card});ifCardStale(m.k);if(jnMine.delete(m.jid))jnSaved(m.k);jnDraw();
  }
 }catch(e){fault('janela','abas',String(m.t),'operacional',e,{recoverable:true});}
};
window.addEventListener('storage',e=>{const k=storageKey(e);if((k===null||k===JN_CARDS_KEY)&&jnCache){jnMerge();jnDraw();}});
// O que a pessoa faz pelos botões do próprio CRM. Antes só chegava à janela na leitura seguinte, até 15 min depois. Chamada quando o pedido sai (done nulo) e quando volta.
const jnShownAt=new Map(); // card → começo do último pedido que trouxe o card para a tela
function jnCrmDid(k,write,done){
 if(!write){jnShownAt.set(k,performance.now());return;}
 jnForget(k,done!==null);jnTell('card',{k,touch:done===null?'saiu':'fim'});if(done&&ifOn())ifTakeSoon(k);
}
