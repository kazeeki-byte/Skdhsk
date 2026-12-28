// 0.14.0.0: textos da Mensagem pronta aprovados pelo Caio em 28/12/2026. Os textos e as regras são dele: não mude uma palavra sem ele pedir.
// Nada é enviado nem gravado. O que falta no card é perguntado na ficha, e a mensagem só aparece completa.
// <pure:mensagens>
const CARD_TEMPLATES={contato:['Primeiro contato'],ligacao:['Após ligação sem resposta'],proposta:['Retorno de proposta'],assinatura:['Assinatura'],pagamento:['Pagamento'],renovacao:['Renovação']};
// Órgão de cada documento, só para a Renovação. A ordem é a que aparece no texto.
const MSG_ORGS={trabalho:'sistemas do Ministério do Trabalho',sanitario:'sistemas sanitários',ambiental:'sistemas dos órgãos ambientais'};
const MSG_DOCS={PGR:'trabalho',PCMSO:'trabalho',LTCAT:'trabalho',PGRSS:'sanitario',POP:'sanitario',PGRCC:'ambiental',PGRS:'ambiental'};
// Documentos escritos no card ("Elaboração PGR / PCMSO"). Sobrou qualquer palavra desconhecida ("Laudos", "Manual"): devolve [], e a pessoa escolhe.
function msgDocs(text){
 const words=String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().split(/[^A-Z0-9]+/).filter(w=>w&&!/^(ELABORACAO|RENOVACAO|DE|DO|DA|DOS|E|O|OS)$/.test(w)).map(w=>w==='POPS'?'POP':w);
 return words.length&&words.every(w=>Object.hasOwn(MSG_DOCS,w))?Object.keys(MSG_DOCS).filter(k=>words.includes(k)):[];
}
const msgList=(l,art)=>l.map((x,i)=>i?(i===l.length-1?' e ':', ')+art+' '+x:x).join('');
function msgHello(now=new Date()){const h=+new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',hour:'2-digit',hourCycle:'h23'}).format(now);return h<12?'Bom dia':h<18?'Boa tarde':'Boa noite';}
const msgBR=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')?d.split('-').reverse().join('/'):'';
const msgMoney=v=>{const s=String(v||'').replace(/\s+/g,' ').trim();return s&&!/^R\$/.test(s)?'R$ '+s:s;};
const msgAll=v=>[...(v.docs||[]),...(v.outro?.trim()?[v.outro.trim()]:[])];
// Órgãos do texto: os dos documentos conhecidos e, para um serviço de fora da lista, os que a pessoa escolheu.
const msgOrgs=v=>Object.keys(MSG_ORGS).filter(k=>(v.docs||[]).some(d=>MSG_DOCS[d]===k)||!!v.outro?.trim()&&(v.orgs||[]).includes(k));
// O que ainda falta para montar o texto. O nome é o único que pode ficar vazio.
function msgMissing(m,v,today){
 const out=[];if(!msgAll(v).length)out.push('o serviço');if(m==='renovacao'&&v.outro?.trim()&&!v.orgs?.length)out.push('o órgão');if(!v.empresa?.trim())out.push('a empresa');
 if((m==='renovacao'||m==='pagamento')&&!msgBR(v.data))out.push('o vencimento');if(m==='pagamento'&&v.data===today&&!v.valor?.trim())out.push('o valor');
 return out;
}
// v: {nome,empresa,docs,outro,orgs,valor,data (AAAA-MM-DD)}. O que falta sai entre colchetes, para o painel antigo.
function msgText(m,v,{today,intro,hello=msgHello()}){
 const l=msgAll(v),o=msgList(l,'o')||'[documentos]',de=msgList(l,'do')||'[documentos]',emp=v.empresa?.trim()||'[empresa]',one=l.length===1,date=msgBR(v.data)||'[data]';
 const name=v.nome?.trim(),head=hello+(name?', '+name:'')+', tudo bem?\n\n',me='Sou '+intro+', especialista em Segurança e Saúde do Trabalho da SP Segmed.';
 if(m==='contato')return head+me+' Recebemos sua solicitação para elaboração do '+de+' da '+emp+'.\n\nPara te orientar corretamente e verificar a melhor condição de contratação, poderia me contar qual é a atividade da empresa e quais funções os funcionários desempenham?';
 if(m==='ligacao')return head+'Tentei te ligar agora há pouco para falar sobre o '+o+' da '+emp+', mas não consegui contato. Quando puder, me responde por aqui e já damos andamento.';
 if(m==='proposta')return head+'Algum retorno sobre a contratação do '+de+' da '+emp+'? Se estiver tudo certo, já posso dar andamento ao cadastro e preparar o contrato.';
 if(m==='assinatura')return head+'Ficou pendente a assinatura do contrato do '+de+' da '+emp+'. Assim que o contrato estiver assinado e o pagamento feito, já encaminho para o nosso setor técnico iniciar.\n\nO link continua o mesmo que te enviei. Se tiver qualquer dificuldade, é só me chamar aqui.';
 if(m==='pagamento')return head+(v.data&&v.data<today?'Passando para lembrar do pagamento do '+de+' da '+emp+', que ficou pendente desde '+date+'. O link é o mesmo que te enviei. Se tiver qualquer dificuldade para pagar, é só me chamar aqui.':'Passando para lembrar que hoje vence o pagamento do '+de+' da '+emp+', no valor de '+(msgMoney(v.valor)||'[valor]')+'. Assim que fizer o pagamento, você me manda o comprovante por aqui, por gentileza?');
 const orgs=msgList(msgOrgs(v).map(k=>MSG_ORGS[k]),'aos')||'[órgão]';
 return head+me+'\n\nEstou entrando em contato porque constou no nosso sistema, que é diretamente interligado aos '+orgs+', que o '+o+' da '+emp+' '+(v.data&&v.data>=today?(one?'vai':'vão')+' vencer em '+date+', deixando sua empresa exposta a multas e fiscalizações.':(one?'está':'estão')+' com o prazo de validade vencido desde '+date+', podendo gerar multas.')+'\n\nFomos nós que fizemos '+(one?'esse laudo':'esses laudos')+' no ano passado. Você se lembra?';
}
// Campos da mensagem a partir do card do CRM. Conferido no CRM real em 28/12/2026 (só leitura): em Renovações vêm empresa, contato, serviço e fim do
// contrato; no Comercial, lead_company repete o nome da pessoa quando não há empresa, por isso só vale se for diferente dele.
function msgFrom(c,service=''){
 const s=v=>String(v??'').replace(/\s+/g,' ').trim(),low=v=>s(v).toLocaleLowerCase('pt-BR'),nice=v=>{const t=s(v).split(' ')[0];return t&&(t===t.toUpperCase()||t===t.toLowerCase())?t[0].toLocaleUpperCase('pt-BR')+t.slice(1).toLocaleLowerCase('pt-BR'):t;};
 const person=low(s(c?.lead_firstname)+' '+s(c?.lead_lastname)),lead=s(c?.lead_company),raw=s(c?.renewal_contract_type||c?.product_name_snapshot||c?.product_service||c?.service_name||service),end=s(c?.renewal_contract_end_date).slice(0,10);
 return {nome:nice(c?.contact_firstname||c?.lead_firstname),empresa:s(c?.company_display_name||c?.client_company||c?.header_company_name)||(low(lead)!==person?lead:''),docs:msgDocs(raw),raw,fim:msgBR(end)?end:''};
}
// </pure:mensagens>
const msgCtx=()=>({today:followDate(0),intro:ME.intro||ME_SHORT});
