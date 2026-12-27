// node tests/medir.cjs · Tempo e pedidos ao CRM de cada operação, contra o CRM fictício que responde como o real: um pedido por vez, com o tempo de cada rota (TEMPO, em crm-ficticio.cjs).
// Não aprova nem reprova nada: serve para comparar versões nas mesmas condições. Não é medição do CRM real.
// SPHUBS=arquivo mede outra versão · N=5 amostras por operação · CARDS=100 na carteira · SO=texto roda só as operações com esse texto · JSON=arquivo guarda os números
// CONSULTAS=1 liga as consultas automáticas que o próprio CRM faz a cada 30 s por aba · ABAS=2 deixa outra aba do Kanban aberta ao lado.
const {chromium}=require('playwright'),fs=require('node:fs'),{day,util,card,crm,contexto,aba}=require('./crm-ficticio.cjs'),{naFila}=require('./comum.cjs');
const N=+process.env.N||5,CARDS=+process.env.CARDS||100,SO=process.env.SO&&new RegExp(process.env.SO,'i'),ABAS=+process.env.ABAS||1,espera=ms=>new Promise(r=>setTimeout(r,ms));
// Carteira: 40% na cadência com tentativa para hoje ou atrasada, 40% fora dela com compromisso vencido, 20% sem compromisso.
const nome=i=>'Empresa '+(1000+i);
const carteira=()=>Array.from({length:CARDS},(_,i)=>{const t=i%5;return t<2?card(1000+i,nome(i),'1',1+i%3,day(-(i%4))):t<4?card(1000+i,nome(i),'1',0,day(-3-i%20),{stage:[1,5,2][i%3]}):card(1000+i,nome(i),'1',0,'',{stage:5});});
const dos=t=>Array.from({length:CARDS},(_,i)=>1000+i).filter(k=>(k-1000)%5===t);
const med=a=>{a=[...a].sort((x,y)=>x-y);return a.length%2?a[a.length>>1]:(a[a.length/2-1]+a[a.length/2])/2;},seg=x=>(x/1000).toFixed(1).replace('.',',');
const linhas=[];
// Espera o CRM ficar parado: nada em andamento e nada novo por um tempo.
async function parado(s,ms=900){let desde=Date.now(),n=-1;for(const fim=Date.now()+300000;Date.now()<fim;await espera(30)){if(s.log.some(x=>!x.t2&&!x.auto)||s.log.filter(x=>!x.auto).length!==n){desde=Date.now();n=s.log.filter(x=>!x.auto).length;}else if(Date.now()-desde>ms)return;}throw Error('o CRM fictício não parou');}
// Uma amostra. ate = quando o trabalho termina para a pessoa: a fila vazia, ou o que a função devolver.
async function amostra(p,s,fn,{gravar=true,ja=false}={}){
 if(!ja)await parado(s);const a=s.log.length,posts=s.posts.length,t=Date.now();await fn();
 if(gravar){for(const fim=Date.now()+300000;s.posts.length===posts||await naFila(p);await espera(30))if(Date.now()>fim)throw Error('não gravou');}
 const livre=Date.now()-t;await parado(s);const l=s.log.slice(a).filter(x=>!x.auto),w=l.filter(x=>x.m==='POST'&&x.rota!=='cards-status');
 return {livre,gravou:w.length?Math.max(...w.map(x=>x.t2))-t:null,pedidos:l.length,gravacoes:w.length,quadro:l.filter(x=>x.quadro).length,rotas:l.reduce((o,x)=>{const k=x.m+' '+x.rota;o[k]=(o[k]||0)+1;return o;},{})};
}
const guarda=(op,l,cond='')=>{const c=k=>l.map(x=>x[k]).filter(x=>x!=null),r={op,cond,amostras:l.length,livre:c('livre'),gravou:c('gravou'),pedidos:c('pedidos'),gravacoes:c('gravacoes'),quadro:c('quadro'),rotas:l[0].rotas};linhas.push(r);
 const f=a=>!a.length?'-':seg(med(a))+(a.length>1?' ('+seg(Math.min(...a))+' a '+seg(Math.max(...a))+')':'');console.log([op,'gravou em '+f(r.gravou)+' s','livre em '+f(r.livre)+' s','pedidos '+med(r.pedidos)+(med(r.quadro)?', '+med(r.quadro)+' pela cópia escondida':''),'gravações '+med(r.gravacoes),l.length+' amostra'+(l.length>1?'s':''),JSON.stringify(r.rotas)].join(' | '));};
async function vezes(p,s,op,ks,fn,o){if(SO&&!SO.test(op))return;const l=[];for(const k of ks)l.push(await amostra(p,s,()=>fn(k),o));guarda(op,l);}
async function marcar(p,ks){await p.evaluate(ks=>{for(const k of ks)document.querySelector('.crm360-card[data-opportunity-id="'+k+'"] input[type=checkbox]').click();},ks.map(String));}
(async()=>{
 const browser=await chromium.launch(),nova=()=>Object.assign(crm(carteira()),{tempo:true,corte:100,cheia:!!process.env.CHEIA,consultas:!!process.env.CONSULTAS});
 console.log('Versão: '+(process.env.SPHUBS||'do repositório')+' · '+CARDS+' cards · '+N+' amostras'+(process.env.CONSULTAS?' · com as consultas automáticas do CRM':'')+(ABAS>1?' · '+ABAS+' abas':''));
 // Leitura da carteira: navegador novo, F5, Atualizar e outra aba.
 if(!SO||SO.test('Abrir F5 Atualizar segunda aba'))for(let i=0;i<Math.min(N,3);i++){
  const s=nova(),cx=await contexto(browser,s),p=await aba(cx,s,{ligar:false}),l=(nova.l=nova.l||[[],[],[],[],[]]),lido=()=>p.j.getByText(/^Lido às/).waitFor({timeout:300000});
  l[0].push(await amostra(p,s,async()=>{await p.ligar();await lido();},{gravar:false}));
  l[1].push(await amostra(p,s,async()=>{await p.recarregar();await p.b('Não respondeu').first().waitFor({timeout:300000});},{gravar:false}));await lido();
  l[2].push(await amostra(p,s,async()=>{await p.recarregar();await lido();},{gravar:false}));
  l[3].push(await amostra(p,s,async()=>{await p.b('Atualizar').click();await p.j.getByText(/^Lendo/).first().waitFor({timeout:4000}).catch(()=>{});await lido();},{gravar:false}));
  l[4].push(await amostra(p,s,async()=>{const q=await aba(cx,s,{ligar:false});await q.ligar();await q.j.getByText(/^Lido às/).waitFor({timeout:300000});},{gravar:false}));
  await cx.close();if(i===Math.min(N,3)-1)['Abrir pela primeira vez no navegador','F5 até a lista do dia aparecer','F5 sem nada mudado, até o fim da leitura','Botão Atualizar sem nada mudado','Abrir uma segunda aba'].forEach((n,j)=>guarda(n,l[j]));
 }
 const s=nova(),cx=await contexto(browser,s),p=await aba(cx,s,{ligar:false});await p.ligar();await p.j.getByText(/^Lido às/).waitFor({timeout:300000});for(let i=1;i<ABAS;i++){const q=await aba(cx,s,{ligar:false});await q.ligar();await q.j.getByText(/^Lido às/).waitFor({timeout:300000});}await p.bringToFront();await parado(s);
 const A=dos(2),B=dos(3),C=dos(4),grava=(k,re)=>p.ficha.getByRole('button',{name:re}).click(),cartao=p.locator('[data-sphubs-card]');
 const abre=async k=>{await p.evaluate(k=>document.querySelector('a[data-crm360-open-opportunity="'+k+'"]').click(),String(k));},fecha=async()=>{await p.locator('.crm360-occ-close').click();await parado(s);};
 // Um cliente por vez.
 await vezes(p,s,'Não respondeu, 1 cliente',Array(N).fill(0),()=>p.b('Não respondeu').first().click());
 await vezes(p,s,'Respondeu, 1 cliente',Array(Math.min(N,3)).fill(0),async()=>{const m=p.j.locator('main'),antes=await m.innerText();await p.b('Respondeu',{exact:true}).first().click();for(let i=0;i<200&&await m.innerText()===antes;i++)await espera(20);},{gravar:false});
 if(!SO||SO.test('Não respondeu em 10 clientes seguidos'))guarda('Não respondeu em 10 clientes seguidos, um clique por segundo',[await amostra(p,s,async()=>{const n=s.posts.length;for(let i=0;i<10;i++){await p.b('Não respondeu').first().click();await espera(1000);}for(const fim=Date.now()+300000;s.posts.length<n+20&&Date.now()<fim;)await espera(40);})]);
 await p.aba('Clientes');
 {const l=[],m=[];for(const k of A.slice(0,N)){if(SO&&!SO.test('Abrir card cobrei assinatura'))break;
   l.push(await amostra(p,s,async()=>{await abre(k);await cartao.getByRole('button',{name:'Cobrei assinatura'}).waitFor();},{gravar:false}));
   m.push(await amostra(p,s,async()=>{await cartao.getByRole('button',{name:'Cobrei assinatura'}).click();await grava(k,/^Gravar para/);}));await fecha();}
  if(l.length){guarda('Abrir um card até os botões aparecerem',l);guarda('Cobrei assinatura, com o card aberto',m);}}
 // O tempo começa no último clique, o que confirma. Marcar e escolher (a pessoa pensando) ficam de fora: a escolha leva 1,5 s, como alguém rápido.
 const uma=async(op,ks,escolhe,re)=>{if(SO&&!SO.test(op))return;const l=[];for(const k of ks.slice(0,N)){await parado(s);await marcar(p,[k]);const t=Date.now();await escolhe(k);await espera(Math.max(0,1500-(Date.now()-t)));l.push(await amostra(p,s,()=>grava(k,re),{ja:true}));}guarda(op,l);};
 await uma('Reagendar 1 cliente',A.slice(N),async k=>{await p.b(/^Reagendar/).click();await p.ficha.getByLabel(/^(Outra data|Data)$/).first().fill(util(day(9+k%7)));},/^Reagendar (1|para)/);
 await uma('Mudar a etapa de 1 cliente',B,async()=>{await p.b(/^Mudar etapa/).click();await p.ficha.getByRole('button',{name:'Janela 24h'}).click();},/^Mover 1/);
 await uma('Trocar a tag de 1 cliente',B.slice(N),async()=>{await p.b(/^Tag e responsável/).click();await p.ficha.getByRole('button',{name:'PAULO'}).first().click();},/^Mudar 1/);
 await uma('Pôr 1 cliente na cadência',C,async()=>{await p.b(/^Pôr na cadência/).click();},/^Pôr 1/);
 await uma('Marcar 1 cliente como perdido',C.slice(N),async()=>{await p.b(/^Perdido/).click();await p.ficha.getByRole('button',{name:'Preço'}).click();},/^Marcar 1/);
 // Lotes: o tempo inclui os 6 segundos de Desfazer.
 const lote=async(op,ks,fn)=>{if(SO&&!SO.test(op))return;await parado(s);await marcar(p,ks);const confirma=await fn(ks);guarda(op,[await amostra(p,s,async()=>{const n=s.posts.length;await confirma();for(const fim=Date.now()+300000;s.posts.length<n+ks.length&&Date.now()<fim;)await espera(40);})]);};
 const R=[...A.slice(2*N),...B.slice(2*N)].slice(0,20);
 await lote('Reagendar 20 clientes de uma vez',R,async()=>{await p.b(/^Reagendar/).click();await p.ficha.getByLabel('Outra data').fill(util(day(16)));return ()=>grava(0,/^Reagendar 20/);});
 await lote('Mudar a etapa de 20 clientes de uma vez',R,async()=>{await p.b(/^Mudar etapa/).click();await p.ficha.getByRole('button',{name:'Janela 24h'}).click();return ()=>grava(0,/^Mover 20/);});
 await lote('Marcar 10 clientes como perdidos de uma vez',R.slice(0,10),async()=>{await p.b(/^Perdido/).click();await p.ficha.getByRole('button',{name:'Preço'}).click();return ()=>grava(0,/^Marcar 10/);});
 if(p.erros.length||p.dialogos)console.log('ERROS NA PÁGINA',p.erros,p.dialogos);
 if(process.env.JSON)fs.writeFileSync(process.env.JSON,JSON.stringify({versao:process.env.SPHUBS||'repositório',cards:CARDS,amostras:N,consultas:!!process.env.CONSULTAS,abas:ABAS,linhas},null,1));
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
