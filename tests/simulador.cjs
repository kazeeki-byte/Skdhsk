// Navegador simulado para testar a proteção de tráfego sem abrir página: relógio virtual, trava entre abas, armazenamento comum e um servidor que,
// como o CRM real, atende um pedido por vez por sessão. O código testado é o de src/, sem cópia.
process.env.TZ='America/Sao_Paulo';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const SRC=path.join(__dirname,'..','src'),file=f=>fs.readFileSync(path.join(SRC,f),'utf8');
// Trecho de topo de um pedaço: da linha que começa com `start` até a linha igual a `end`.
function slice(f,start,end){
 const L=file(f).split('\n'),a=L.findIndex(l=>l.startsWith(start)),b=end===undefined?a:L.findIndex((l,i)=>i>=a&&l===end);
 if(a<0||b<0)throw Error('não achei '+start+' em '+f);return L.slice(a,b+1).join('\n');
}
// Função de topo pelo nome, numa linha só ou até a chave da coluna 0.
function fn(f,name){
 const L=file(f).split('\n'),a=L.findIndex(l=>new RegExp('^(async )?function '+name+'\\(').test(l));if(a<0)throw Error('sem a função '+name+' em '+f);
 try{new vm.Script(L[a]);return L[a];}catch{}
 return L.slice(a,L.findIndex((l,i)=>i>a&&l==='}')+1).join('\n');
}
class Clock{
 constructor(t=Date.parse('2026-12-28T10:00:00-03:00')){this.t0=this.now=t;this.q=[];this.seq=0;this.off=new Set();}
 get ms(){return this.now-this.t0;}
 set(f,ms=0,...a){const id=++this.seq;this.q.push({id,at:this.now+Math.max(0,+ms||0),f:()=>f(...a)});return id;}
 every(f,ms){const id=++this.seq,go=()=>this.q.push({id,at:this.now+Math.max(1,ms),f:()=>{f();if(!this.off.has(id))go();}});go();return id;}
 clear(id){if(id==null)return;this.off.add(id);this.q=this.q.filter(x=>x.id!==id);}
 // Anda até `ms` à frente ou até stop() valer. Devolve se parou por stop.
 async run(ms,stop){
  const end=this.now+ms;await new Promise(setImmediate);
  while(true){
   if(stop?.())return true;
   const e=this.q.reduce((m,x)=>!m||x.at<m.at||x.at===m.at&&x.id<m.id?x:m,null);
   if(!e||e.at>end){this.now=end;return !!stop?.();}
   this.q.splice(this.q.indexOf(e),1);this.now=Math.max(this.now,e.at);e.f();await new Promise(setImmediate);
  }
 }
}
class Locks{// Web Locks: fila por ordem de chegada, comum a todas as abas
 constructor(){this.held=new Map();this.queue=new Map();}
 request(name,opts,cb){
  if(typeof opts==='function'){cb=opts;opts={};}
  return new Promise((ok,no)=>{
   const job={cb,ok,no};if(!this.held.has(name))return this.start(name,job);
   if(opts.ifAvailable)return Promise.resolve().then(()=>cb(null)).then(ok,no);
   this.queue.set(name,[...this.queue.get(name)||[],job]);
   opts.signal?.addEventListener('abort',()=>{if(job.on)return;this.queue.set(name,this.queue.get(name).filter(x=>x!==job));no(Object.assign(Error('abort'),{name:'AbortError'}));});
  });
 }
 start(name,job){job.on=true;this.held.set(name,job);Promise.resolve().then(()=>job.cb({name})).then(v=>{this.free(name,job);job.ok(v);},e=>{this.free(name,job);job.no(e);});}
 free(name,job){if(this.held.get(name)!==job)return;this.held.delete(name);const next=this.queue.get(name)?.shift();if(next)this.start(name,next);}
}
class Storage{constructor(){this.m=new Map();}getItem(k){return this.m.has(k)?this.m.get(k):null;}setItem(k,v){this.m.set(k,String(v));}removeItem(k){this.m.delete(k);}keys(){return [...this.m.keys()];}}
// Um pedido por vez. rule(pedido) pode devolver {status,headers,body,ms,hang,net,free}: hang não responde nunca, net é queda de rede, free não espera a vez.
class Server{
 constructor(clock,ms=400){Object.assign(this,{clock,ms,busy:0,log:[],rule:null});}
 send(url,{method='GET',signal,who='',body}={}){
  const c=this.clock,p=String(url).replace(/^https?:\/\/[^/]+/,''),req={path:p,method,who,at:c.ms,body},o=this.rule?.(req)||{};this.log.push(req);
  if(o.net)return new Promise((_,no)=>c.set(()=>no(new TypeError('Failed to fetch')),20));
  const end=(o.free?c.now:Math.max(c.now,this.busy))+(o.ms??this.ms);if(!o.hang&&!o.free)this.busy=end;
  return new Promise((ok,no)=>{
   let done=false;signal?.addEventListener('abort',()=>{if(done)return;done=true;no(Object.assign(Error('aborted'),{name:'AbortError'}));});
   if(!o.hang)c.set(()=>{if(done)return;done=true;req.end=c.ms;const status=o.status||200;ok({ok:status<300,status,redirected:false,headers:{get:k=>o.headers?.[k]??null},json:async()=>o.body??{success:true},text:async()=>o.text??'<html></html>'});},end-c.now);
  });
 }
}
const world=ms=>{const clock=new Clock();return {clock,store:new Storage(),locks:new Locks(),server:new Server(clock,ms)};};
// Uma aba com o tráfego e os pedidos ao CRM de verdade (core/11, core/12 e core/14).
function aba(env,name='A'){
 const {clock,store,locks,server}=env,hooks={},$={on(ev,f){hooks[ev.split('.')[0]]=f;return $;}};
 const g={window:{jQuery:()=>$,csrfData:{token_name:'csrf',hash:'x'}},document:{},location:{origin:'https://crm.invalid',href:'https://crm.invalid/admin/crm_kanban360/kanban?pipeline_id=1'},
  localStorage:store,navigator:{locks},performance:{now:()=>clock.ms},console,agora:()=>clock.now,
  setTimeout:(f,ms,...a)=>clock.set(f,ms,...a),clearTimeout:id=>clock.clear(id),setInterval:(f,ms)=>clock.every(f,ms),clearInterval:id=>clock.clear(id),
  URL,URLSearchParams,FormData,AbortController,fetch:(u,o={})=>server.send(u,{...o,who:name})};
 const cx=vm.createContext(g);
 vm.runInContext('{const D=Date;Date=new Proxy(D,{construct:(t,a)=>a.length?new t(...a):new t(agora()),get:(t,k)=>k==="now"?()=>agora():t[k]});}',cx);
 const f='core/11-som-trafego-silencio.js',t=file(f),h=t.indexOf("if(typeof window.jQuery==='function'){");
 vm.runInContext(["const ME_ID='137',recentHistory=new Map();let currentExecution=null;const id=v=>/^\\d+$/.test(String(v??''))?String(Number(v)):'';",
  'const wait=ms=>new Promise(r=>setTimeout(r,ms));',slice(f,'const IGNORED_PATHS='),slice(f,'const traffic=(()=>{','})();'),t.slice(h,t.indexOf('\n}\n',h)+3),fn('agenda/32-lote.js','rbReply'),file('core/14-pedidos-ao-crm.js'),
  'globalThis.T={traffic,readFinancialJSON,readPage,crmCardJSON,crmCard,crmPost,rota:()=>crmCardRoute};'].join('\n'),cx,{filename:'aba-'+name+'.js'});
 // Pedido que o próprio CRM faz pela página (jQuery), vigiado pelos mesmos ganchos do uso real.
 const crm=async(url,type='GET')=>{
  const x={status:0,getResponseHeader:k=>x.h?.get(k)??null};hooks.ajaxSend({},x,{url,type});
  try{const r=await server.send(url,{method:type,who:'CRM-'+name});x.status=r.status;x.h=r.headers;}catch{}
  hooks.ajaxComplete({},x);return x.status;
 };
 return {...g.T,crm,name};
}
module.exports={SRC,file,slice,fn,Clock,Locks,Storage,Server,world,aba};
