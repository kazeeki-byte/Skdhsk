// Partes comuns dos CRMs fictícios das suítes de navegador.
// Campos do pedido como o servidor os recebe: formulário simples ou formulário com anexo (multipart), que é como o botão Registrar do CRM envia.
function campos(q){
 const raw=q.postDataBuffer()?.toString('utf8')||'',m=/boundary=(.+)$/.exec(q.headers()['content-type']||'');if(!m)return new URLSearchParams(raw);
 const f=new URLSearchParams();
 for(const part of raw.split('--'+m[1])){const x=/name="([^"]+)"(?:; filename="([^"]*)")?[^]*?\r\n\r\n([^]*)\r\n$/.exec(part);if(x)f.append(x[1],x[2]===undefined?x[3]:'arquivo:'+x[2]+':'+x[3].length);}
 return f;
}
// Pedidos de gravação guardados no navegador: um registro por pedido (0.12.0.0) e a lista das versões anteriores.
const naFila=p=>p.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes('sphubs-janela-pedido-')).length+((JSON.parse(localStorage.getItem('sphubs-janela-fila-v1')||'{}').jobs)||[]).length);
const fila=p=>p.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>/sphubs-janela-(pedido|fila)-/.test(k))));
// Histórico do card. limite 15 = o que vem junto com os dados do card; a rota própria devolve até 50.
const historico=(k,itens,limite,abertos)=>({opportunity_id:k,items:itens.slice(0,limite),total:itens.length,counts:{activity_pending:abertos}});
// Espera a fila esvaziar com pelo menos n gravações recebidas pelo CRM fictício.
async function gravou(p,s,n,vezes=900){for(let i=0;i<vezes;i++){if(s.posts.length>=n&&!await naFila(p))return;await p.waitForTimeout(100);}throw Error('não gravou '+n+': '+JSON.stringify(s.posts)+JSON.stringify(await fila(p)));}
module.exports={campos,naFila,fila,historico,gravou};
