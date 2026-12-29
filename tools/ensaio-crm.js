// Ensaio no CRM real, só leitura. Roda uma versão do Gerenciador com os dados de verdade, sem gravar nada no CRM e sem mexer nos dados do navegador da pessoa.
//
// Para que serve: ver se uma versão nova lê a carteira de verdade, quanto demora e que pedido ela montaria, antes de publicar. Não substitui o teste com gravação.
// Quando usar: só com a pessoa sabendo, no navegador dela, com a sessão dela. Nunca anote nome de cliente nem copie telas: só contagens, tempos e nomes de campos.
//
// Como usar, no Chrome da pessoa, numa aba nova:
//   1. Abra https://app.crmsphubs.com.br/robots.txt. É do mesmo endereço do CRM, e a versão instalada não liga ali.
//   2. Cole este arquivo no console. Ele cria o objeto E.
//   3. await E.codigo('nova','https://raw.githubusercontent.com/kazeeki-byte/Skdhsk/COMMIT/sphubs-gerenciador.user.js'); E.copiar('nova')
//      Versão até a 0.11.1.1, que não tem crmPost: E.codigo('atual',endereço,true). Nela, quem barra a gravação é só a trava de rede.
//   4. await E.observar('nova','1') abre o Kanban do Comercial num quadro e diz quando a lista aparece e quando a leitura termina. '2' = Renovações.
//   5. Clique nos botões do quadro como a pessoa faria. O pedido que sairia fica em E.gravacoes, e o que foi barrado, em E.bloqueados.
//   6. await E.fim() apaga o que o ensaio usou e diz se alguma chave do Gerenciador mudou enquanto isso. Outra aba do CRM aberta pode mudar as dela.
//
// As duas travas são independentes: a função que grava é trocada por uma que só anota, e a rede do quadro só deixa passar leitura.
// tests/ensaio.cjs confere que nada sai e que nada fica para trás.
(()=>{
 window.E?.fim?.();
 const E=window.E={mem:{},textos:{},log:[],bloqueados:[],gravacoes:[],erros:[],bancos:new Set(),f:null,outro:null,t0:0},dorme=ms=>new Promise(r=>setTimeout(r,ms));
 const caminho=u=>{try{return new URL(u,location.href).pathname;}catch{return '';}};
 // Endereço sem números nem parâmetros: nada que identifique um cliente entra no registro.
 const rota=u=>{try{const x=new URL(u,location.href);return x.origin===location.origin?x.pathname.replace(/\/\d+(?=\/|$)/g,'/:n').replace(/^\/admin\/crm_kanban360\//,''):x.origin;}catch{return '?';}};
 // O que passa: GET, HEAD e as seis listas que o CRM só entrega por POST. Marcar notificação como lida é GET no CRM, mas grava: não passa.
 const LISTAS=/^\/admin\/(?:crm_kanban360\/kanban\/cards-status|staff\/notifications|(?:payments|invoices|contracts|clients)\/table(?:\/\d+)?)$/,GRAVA_POR_GET=/^\/admin\/misc\/(?:set_|mark_)/;
 const leitura=(m,u)=>(m==='GET'||m==='HEAD')&&!GRAVA_POR_GET.test(caminho(u))||m==='POST'&&LISTAS.test(caminho(u));
 const troca=(o,k,v)=>Object.defineProperty(o,k,{configurable:true,value:v});
 const barra=(m,r,q='')=>{E.bloqueados.push({m,r,q});};

 // ---------- Preparo: o código e uma cópia dos dados ----------
 const GRAVA='async function crmPost(url,fields,onSend=()=>{}){',ANOTA='async function crmPost(url,fields,onSend=()=>{}){window.__ensaio(url,fields);onSend();return {reply:"lost",status:0,json:null};}\n';
 E.codigo=async(v,url,semTrava=false)=>{
  const t=await (await fetch(url,{cache:'no-store',credentials:'omit'})).text();
  if(t.split(GRAVA).length!==(semTrava?1:2))throw Error('Ponto de gravação não encontrado: confira a versão.');
  E.textos[v]=t.replace(GRAVA,ANOTA+GRAVA.replace('crmPost','crmPostDesligado'));return (/@version\s+(\S+)/.exec(t)||[])[1];
 };
 const doGerenciador=()=>{const o={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k.startsWith('sphubs'))o[k]=localStorage.getItem(k);}return o;};
 // A fila de gravação fica de fora: o ensaio não pode retomar um pedido de verdade.
 E.copiar=v=>{E.antes=E.antes||doGerenciador();const m=E.mem[v]={local:new Map(),sessao:new Map()};for(const [k,x] of Object.entries(E.antes))if(!/^sphubs-janela-(?:fila|pedido)/.test(k))m.local.set(k,x);return m.local.size;};

 // ---------- As travas do quadro ----------
 function travaRede(w){
  const d=w.document,busca=w.fetch.bind(w);
  troca(w,'fetch',async(u,o={})=>{
   const url=u?.url||u,m=String(o.method||u?.method||'GET').toUpperCase(),r={m,r:rota(url),q:'prog',a:Date.now()};
   if(!leitura(m,url)){barra(m,r.r,'prog');throw new w.TypeError('bloqueado no ensaio');}
   E.log.push(r);try{const x=await busca(u,o);r.s=x.status;return x;}catch(e){r.s=e.name;throw e;}finally{r.b=Date.now();}
  });
  const X=w.XMLHttpRequest.prototype,abre=X.open,envia=X.send;
  X.open=function(m,u,...a){this.__ensaio={m:String(m).toUpperCase(),u:String(u),r:rota(u),q:'crm'};return abre.call(this,m,u,...a);};
  X.send=function(b){
   const r=this.__ensaio||{m:'?',u:'',r:'?'};r.a=Date.now();
   if(!leitura(r.m,r.u)){barra(r.m,r.r,'crm');w.setTimeout(()=>this.dispatchEvent(new w.ProgressEvent('error')));return;}
   E.log.push(r);this.addEventListener('loadend',()=>{r.s=this.status;r.b=Date.now();});return envia.call(this,b);
  };
  for(const k of ['submit','requestSubmit'])troca(w.HTMLFormElement.prototype,k,()=>barra('FORM',k));
  w.addEventListener('submit',e=>{barra('FORM','submit');e.preventDefault();e.stopImmediatePropagation();},true);
  troca(w.navigator,'sendBeacon',u=>{barra('BEACON',rota(u));return true;});
  troca(w,'open',()=>{barra('JANELA','');return null;});
  // A reserva do Gerenciador grava pelo formulário do CRM num quadro escondido: aqui ele vira uma caixa vazia.
  const cria=d.createElement.bind(d);troca(d,'createElement',(n,...a)=>{if(String(n).toLowerCase()!=='iframe')return cria(n,...a);barra('QUADRO','');return cria('div');});
  w.__ensaio=(url,campos)=>{const l=campos instanceof w.FormData?campos.entries():new URLSearchParams(campos).entries();E.gravacoes.push({r:rota(url),c:[...l].map(([k,v])=>[k,typeof v==='string'?v:'arquivo de '+v.size+' bytes'])});};
  return cria;
 }
 // localStorage e sessionStorage na memória desta página; bancos, travas e recados entre abas com outro nome.
 function cofre(w,m){
  const f={getItem:k=>m.get(String(k))??null,setItem:(k,v)=>{m.set(String(k),String(v));},removeItem:k=>{m.delete(String(k));},clear:()=>m.clear(),key:i=>[...m.keys()][i]??null};
  return new w.Proxy({},{get:(_,k)=>k==='length'?m.size:typeof k==='string'&&Object.hasOwn(f,k)?f[k]:m.get(k),set:(_,k,v)=>(m.set(String(k),String(v)),true),deleteProperty:(_,k)=>(m.delete(String(k)),true),
   has:(_,k)=>m.has(k)||k in f,ownKeys:()=>[...m.keys()],getOwnPropertyDescriptor:(_,k)=>m.has(k)?{value:m.get(k),enumerable:true,configurable:true,writable:true}:undefined});
 }
 function travaDados(w,v){
  const nome=n=>'ensaio-'+v+'-'+n,I=w.indexedDB,B=w.BroadcastChannel,L=w.navigator.locks;
  troca(w,'localStorage',cofre(w,E.mem[v].local));troca(w,'sessionStorage',cofre(w,E.mem[v].sessao));
  troca(w,'indexedDB',{open:(n,z)=>{E.bancos.add(nome(n));return z===undefined?I.open(nome(n)):I.open(nome(n),z);},deleteDatabase:n=>I.deleteDatabase(nome(n)),cmp:(a,b)=>I.cmp(a,b)});
  troca(w,'BroadcastChannel',function(n){return new B(nome(n));});troca(w.navigator,'locks',{request:(n,...a)=>L.request(nome(n),...a),query:()=>L.query()});
 }

 // ---------- Abrir e observar ----------
 const fecha=()=>{E.f?.remove();E.outro?.remove();E.f=E.outro=null;};
 // manter = deixa o quadro anterior aberto, para ver duas abas juntas.
 E.abrir=async(v,{funil='1',largura=1366,altura=860,manter=false}={})=>{
  if(!E.mem[v]||!E.textos[v])throw Error('Prepare a versão antes: E.codigo e E.copiar.');
  if(manter){E.outro?.remove();E.outro=E.f;}else fecha();Object.assign(E,{log:[],erros:[],gravacoes:[],bloqueados:[]});
  const f=E.f=document.createElement('iframe');f.style.cssText='position:fixed;left:0;top:0;width:'+largura+'px;height:'+altura+'px;border:0;background:#fff;z-index:9';f.src='/admin/crm_kanban360/kanban?pipeline_id='+funil;
  await new Promise(r=>{f.onload=r;(document.body||document.documentElement).append(f);});
  const w=f.contentWindow,d=w.document;
  if(!/\/crm_kanban360\/kanban/.test(w.location.pathname))throw Error('O Kanban não abriu. Entre no CRM e tente de novo.');
  if(d.querySelector('#sphubs-carteira-v02,#sphubs-interface-v1'))throw Error('A versão instalada ligou neste quadro: não dá para ensaiar aqui.');
  const cria=travaRede(w);travaDados(w,v);troca(d,'hidden',false);troca(d,'visibilityState','visible');
  w.addEventListener('error',e=>E.erros.push(String(e.message).slice(0,200)));w.addEventListener('unhandledrejection',e=>E.erros.push('promessa: '+String(e.reason?.message||e.reason).slice(0,200)));
  const s=cria('script');s.textContent=E.textos[v];E.t0=Date.now();d.documentElement.append(s);return {ligou:Date.now()-E.t0,erros:E.erros};
 };
 E.raiz=()=>E.f?.contentWindow.document.getElementById('sphubs-interface-v1')?.shadowRoot||null;
 // Milissegundos desde que o Gerenciador ligou: quando a lista deixa de estar vazia e quando a leitura termina. -1 = não aconteceu no prazo.
 E.observar=async(v,funil='1',segundos=60,o={})=>{
  await E.abrir(v,{funil,...o});let lista=-1,lido=-1;
  for(const fim=Date.now()+segundos*1000;Date.now()<fim&&lido<0;await dorme(50)){
   const R=E.raiz(),tela=R?.querySelector('main')?.textContent||'',ms=Date.now()-E.t0;
   if(lista<0&&tela&&!/Lendo seus clientes no CRM|Toque em Atualizar/.test(tela))lista=ms;if(/^Lido às/.test(R?.querySelector('.read span')?.textContent||''))lido=ms;
  }
  return {lista,lido,pedidos:E.log.filter(r=>r.q==='prog').length,erros:E.erros};
 };
 // Pedidos por rota: quantos, a mediana e o mais demorado, em ms. q: 'prog' = do Gerenciador; 'crm' = da página do CRM.
 E.resumo=(q='prog')=>{
  const o={};for(const r of E.log)if(r.q===q&&r.b)(o[r.m+' '+r.r+' '+r.s]=o[r.m+' '+r.r+' '+r.s]||[]).push(r.b-r.a);
  return Object.fromEntries(Object.entries(o).map(([k,l])=>{l.sort((a,b)=>a-b);return [k,l.length+' · mediana '+l[l.length>>1]+' · máximo '+l.at(-1)];}));
 };
 E.fim=async()=>{
  fecha();await dorme(1500);for(const n of E.bancos)await new Promise(r=>{const q=indexedDB.deleteDatabase(n);q.onsuccess=q.onerror=q.onblocked=r;});E.bancos.clear();
  const antes=E.antes||{},agora=doGerenciador();return {mudaram:[...new Set([...Object.keys(antes),...Object.keys(agora)])].filter(k=>antes[k]!==agora[k]),bloqueados:E.bloqueados};
 };
 return 'pronto';
})()
