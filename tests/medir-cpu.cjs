// node tests/medir-cpu.cjs · Quanto o Gerenciador ocupa do navegador, com carteiras de 100, 300 e 600 cards. CRM fictício que responde na hora: o que se
// mede é o trabalho da página (tempo de tarefa do Chromium), não a rede. Não é teste: não aprova nem reprova.
// SPHUBS=arquivo mede outra versão; CARDS=100,300,600 os tamanhos; JSON=arquivo guarda o resultado; SEG=15 a duração de cada janela parada.
const {chromium}=require('playwright'),fs=require('node:fs'),{day,card,crm,contexto,aba}=require('./crm-ficticio.cjs');
const tams=(process.env.CARDS||'100,300,600').split(',').map(Number),seg=+(process.env.SEG||15),out=[];
const ESP=ms=>new Promise(z=>setTimeout(z,ms));
(async()=>{
 const b=await chromium.launch();console.log('Versão:',process.env.SPHUBS||'a do repositório','· ms de trabalho da página · travada = tarefa de 50 ms ou mais');
 for(const N of tams){
  // Todos na cadência, com uma tentativa feita: o caso em que a leitura e a tela têm mais o que calcular.
  const s=crm(Array.from({length:N},(_,i)=>card(1000+i,'Empresa Exemplo '+(1000+i),'1',1+i%4,day(i%9-3))),{corte:100});
  const cx=await contexto(b,s),p=await aba(cx,s,{ligar:false}),cdp=await cx.newCDPSession(p);await cdp.send('Performance.enable');
  const vigia=()=>p.evaluate(()=>{window.__lentas=[];new PerformanceObserver(l=>{for(const e of l.getEntries())window.__lentas.push(Math.round(e.duration));}).observe({type:'longtask'});});
  const tarefa=async()=>((await cdp.send('Performance.getMetrics')).metrics.find(m=>m.name==='TaskDuration').value)*1000;
  const mede=async(nome,fn)=>{await p.evaluate(()=>{window.__lentas=[];});const a=await tarefa(),t=Date.now();await fn();const z=await tarefa(),d=Date.now()-t,l=await p.evaluate(()=>window.__lentas);
   const r={cards:N,nome,trabalho:Math.round(z-a),duracao:d,travadas:l.length,maior:Math.max(0,...l)};out.push(r);console.log([N,nome,'trabalho '+r.trabalho+' ms em '+(d/1000).toFixed(1)+' s ('+((z-a)/d*100).toFixed(1)+'%)','travadas '+r.travadas+(r.travadas?', a maior '+r.maior+' ms':'')].join(' | '));};
  await vigia();await mede('Primeira leitura da carteira',async()=>{await p.ligar();await p.j.getByText(/^Lido às/).waitFor({timeout:600000});await ESP(300);});
  await ESP(1500);await mede('Parado, sem card aberto',()=>ESP(seg*1000));
  await p.getByLabel('Marcar oportunidade 1000 no SPHubs').waitFor();await p.evaluate(()=>{[...document.querySelectorAll('[data-sphubs-board-mark] input')].slice(0,50).forEach(e=>e.click());});await ESP(800);await mede('Parado, com 50 marcados',()=>ESP(seg*1000));
  await p.b('Desmarcar todos').click().catch(()=>p.evaluate(()=>{[...document.querySelectorAll('[data-sphubs-board-mark] input:checked')].forEach(e=>e.click());}));await ESP(500);
  await mede('Abrir um card',async()=>{await p.locator('a[data-crm360-open-opportunity="'+(1000+N-1)+'"]').evaluate(e=>e.click());await p.locator('[data-sphubs-card]').getByRole('button',{name:'Não respondeu'}).waitFor({timeout:60000});await ESP(1000);});
  await mede('Parado, com card aberto',()=>ESP(seg*1000));
  await p.reload();await p.evaluate(()=>{window.app={user_id:'137'};});await vigia();await mede('Depois do F5, sem nada mudado',async()=>{await p.ligar();await p.j.getByText(/^Lido às/).waitFor({timeout:600000});await ESP(300);});
  if(p.erros.length)console.log('ERROS',p.erros.slice(0,2));await cx.close();
 }
 if(process.env.JSON)fs.writeFileSync(process.env.JSON,JSON.stringify(out,null,1));await b.close();
})().catch(e=>{console.error(e);process.exit(1);});
