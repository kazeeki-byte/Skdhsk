// 0.13.1.0: filtro Duplicados do Comercial (pedido do Caio, 28/12/2026). Só lê e mostra: nada vira perdido sem ele confirmar na ficha Perdido.
// Mesma pessoa com serviços diferentes está certo e não aparece. O CRM só manda o cadastro do lead dos seus próprios cards, então vale só para eles.
// Conferido no CRM real em 28/12/2026 (só leitura): telefone, e-mail e nome completo acharam os mesmos pares que o número do cadastro (lead_id),
// que vem na leitura em bloco. CNPJ estava vazio em todos os cards.
// <pure:duplicados>
const DUP_NEAR=36e5; // até 1 hora entre um card e outro: envio repetido
const dupFold=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const DUP_SERVICES=new Set('aet aso esocial ltcat pca pcmso pgr pgrss pop ppp ppra'.split(' '));
// Serviço do card; se faltar, a página do site de onde o lead veio (/sst/pcmso/). '' = o lead não diz.
function dupService(c){
 const key=s=>[...new Set(dupFold(s).split(' ').filter(Boolean))].sort().join(' '),own=String(c?.product_name_snapshot||c?.product_service||'').trim();
 if(own)return {key:key(own),name:own};
 const path=String(c?.lead_source_original||'');if(!path.includes('/'))return {key:'',name:''};
 const words=dupFold(path).split(' ').filter(w=>w&&w!=='sst'),sst=/\/sst\/[^/]/i.test(path);
 return words.length&&(sst||words.every(w=>DUP_SERVICES.has(w)))?{key:key(words.join(' ')),name:words.join('-').toUpperCase()}:{key:'',name:''};
}
function dupInfo(c){
 const name=dupFold([c?.lead_firstname,c?.lead_lastname].filter(Boolean).join(' ')),at=Date.parse(String(c?.created_at||'').replace(' ','T')),s=dupService(c);
 return {lead:/^[1-9]\d*$/.test(String(c?.lead_id??''))?String(c.lead_id):'',name:name.split(' ').length>1?name:'',at:Number.isFinite(at)?at:0,talked:!!c?.last_interaction_at,svc:s.key,svcName:s.name};
}
// O que dois cards são um do outro: 'igual', 'provavel', 'conferir' ou '' (não é duplicado).
function dupPair(a,b){
 const lead=!!a.lead&&a.lead===b.lead;if(!lead&&!(a.name&&a.name===b.name))return '';
 if(a.svc&&b.svc&&a.svc!==b.svc){const w=new Set(a.svc.split(' '));return b.svc.split(' ').some(x=>w.has(x))?'conferir':'';}
 const near=!!a.at&&!!b.at&&Math.abs(a.at-b.at)<=DUP_NEAR;
 return !lead||!near?'conferir':a.svc&&b.svc?'igual':'provavel';
}
function dupGap(ms){const m=Math.max(1,Math.round(ms/6e4)),h=Math.round(m/60),d=Math.round(m/1440);return m<60?m+(m===1?' minuto':' minutos'):h<24?h+(h===1?' hora':' horas'):d+(d===1?' dia':' dias');}
function dupWhy(l){
 const lead=l.every(c=>c.lead&&c.lead===l[0].lead),svcs=new Set(l.map(c=>c.svc)),ats=l.map(c=>c.at),out=[lead?'Mesmo cadastro':'Mesmo nome'];
 out.push(svcs.has('')?(svcs.size===1?'nenhum diz o serviço':'falta o serviço em '+(l.filter(c=>!c.svc).length===1?'um deles':'alguns')):svcs.size>1?'serviços parecidos':'mesmo serviço');
 if(ats.every(Boolean))out.push(dupGap(Math.max(...ats)-Math.min(...ats))+' de diferença');
 return out.join(', ')+'.';
}
// cards: {id,lead,name,at,talked,svc,svcName,moved (saiu de Novo Lead),due,tagged}. Cada grupo traz os cards (quem fica primeiro), o tipo e os que sobram.
// Sobra só o card idêntico a outro e sem trabalho nenhum: se os dois já foram trabalhados, quem decide é a pessoa.
function dupGroups(cards){
 const worked=c=>!!(c.moved||c.talked||c.due),score=c=>(c.moved?8:0)+(c.talked?4:0)+(c.due?2:0)+(c.tagged?1:0),best=(a,b)=>score(b)-score(a)||a.at-b.at||+a.id-+b.id;
 const by=new Map(),link=new Map(cards.map(c=>[c.id,new Map()]));
 for(const c of cards)for(const k of [c.lead&&'l'+c.lead,c.name&&'n'+c.name])if(k)(by.get(k)||by.set(k,[]).get(k)).push(c);
 for(const l of by.values())for(let i=0;i<l.length;i++)for(let j=i+1;j<l.length;j++){const v=dupPair(l[i],l[j]);if(v){link.get(l[i].id).set(l[j].id,v);link.get(l[j].id).set(l[i].id,v);}}
 const map=new Map(cards.map(c=>[c.id,c])),walk=(id,ok)=>{const seen=new Set([id]);for(const k of seen)for(const [n,v] of link.get(k))if(ok(v))seen.add(n);return [...seen].map(k=>map.get(k)).sort(best);};
 const done=new Set(),out=[];
 for(const c of cards){
  if(done.has(c.id)||!link.get(c.id).size)continue;
  const l=walk(c.id,()=>true),extra=new Set();for(const x of l)done.add(x.id);
  for(const x of l){const same=walk(x.id,v=>v==='igual');if(same.length>1&&same[0].id!==x.id&&!worked(x))extra.add(x.id);}
  const kinds=l.flatMap(x=>[...link.get(x.id).values()]),kind=kinds.every(v=>v==='igual')?'igual':kinds.includes('conferir')?'conferir':'provavel';
  out.push({kind,cards:l,extra:[...extra],why:dupWhy(l)});
 }
 const rank={igual:0,provavel:1,conferir:2};
 return out.sort((a,b)=>rank[a.kind]-rank[b.kind]||Math.max(...b.cards.map(c=>c.at))-Math.max(...a.cards.map(c=>c.at)));
}
// </pure:duplicados>
const DUP_KIND={igual:'Idênticos',provavel:'Prováveis',conferir:'Para conferir'};
const dupRead={info:new Map(),asked:new Set(),at:0,busy:false,error:''}; // só na memória desta aba
const dupMine=()=>[...jnInfo.values()].filter(c=>c.p==='1').map(c=>c.id);
// Falta ler quando entrou card novo ou a leitura tem mais de 10 minutos. Depois de uma falha, só com o botão.
const dupStale=ids=>!dupRead.busy&&!dupRead.error&&(Date.now()-dupRead.at>6e5||ids.some(k=>!dupRead.asked.has(k)));
async function dupLoad(){
 if(dupRead.busy)return;dupRead.busy=true;dupRead.error='';
 try{
  await jnWaitWriter();const ids=dupMine(),info=new Map();for(const [k,c] of await crmBlock('1',ids))if(String(c.owner_id)===ME_ID)info.set(k,dupInfo(c));
  if(ids.length&&!info.size)throw Error('O CRM não mandou os dados dos cards.');
  Object.assign(dupRead,{info,asked:new Set(ids),at:Date.now()});
 }catch(e){dupRead.error=e.message;fault('interface','leitura','duplicados','operacional',e,{recoverable:true});}
 finally{dupRead.busy=false;ifDraw();}
}
// Grupos com o que a tela sabe agora: etapa, tag e compromisso vêm do card, e quem virou perdido já não conta.
function dupNow(snap=ifSnap('1')){
 const l=[];for(const c of snap.values()){const x=c.mine&&dupRead.info.get(c.id);if(x)l.push({...x,id:c.id,moved:!!c.stage&&!/novo lead/.test(fold(c.stage)),due:!!c.day,tagged:!!c.tags?.length});}
 return dupGroups(l).map(g=>({...g,cards:g.cards.map(x=>({...snap.get(x.id),dup:x}))}));
}
