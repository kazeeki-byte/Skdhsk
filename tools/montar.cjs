#!/usr/bin/env node
// Monta sphubs-gerenciador.user.js a partir de src/, na ordem de src/ordem.json. Sem dependências.
//   node tools/montar.cjs           grava o arquivo montado
//   node tools/montar.cjs --check   só confere: sai com erro se o arquivo commitado for diferente do montado
// Os pedaços são concatenados byte a byte, dentro do mesmo IIFE: nenhum módulo, import ou global novo.
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),src=path.join(root,'src'),out=path.join(root,'sphubs-gerenciador.user.js');
const order=JSON.parse(fs.readFileSync(path.join(src,'ordem.json'),'utf8'));
const listed=new Set(order);
function walk(d,base=''){return fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name),base+e.name+'/'):[base+e.name]);}
const orphans=walk(src).filter(f=>/\.js$/.test(f)&&!listed.has(f));
if(orphans.length)fail('Arquivos em src/ fora de ordem.json: '+orphans.join(', '));
const text=order.map(f=>fs.readFileSync(path.join(src,f),'utf8')).join('');
// Conferências do cabeçalho do Tampermonkey.
const head=text.slice(0,text.indexOf('// ==/UserScript=='));
const meta=k=>(head.match(new RegExp('^// @'+k+'\\s+(.+)$','m'))||[])[1]?.trim();
const version=meta('version'),code=(text.match(/const VERSION='([^']+)'/)||[])[1];
const URL_ATUAL='https://raw.githubusercontent.com/kazeeki-byte/Skdhsk/main/sphubs-gerenciador.user.js';
if(!version||version!==code)fail('@version ('+version+') diferente de VERSION no código ('+code+').');
if(meta('updateURL')!==URL_ATUAL||meta('downloadURL')!==URL_ATUAL)fail('URL de atualização mudou. Ela precisa continuar '+URL_ATUAL);
if(process.argv.includes('--check')){
 const now=fs.existsSync(out)?fs.readFileSync(out,'utf8'):'';
 if(now!==text)fail('sphubs-gerenciador.user.js não é igual à montagem de src/. Rode node tools/montar.cjs e faça commit dos dois.');
 console.log('ok · '+order.length+' pedaços · v'+version+' · '+Buffer.byteLength(text)+' bytes');
}else{fs.writeFileSync(out,text);console.log('montado · '+order.length+' pedaços · v'+version+' · '+Buffer.byteLength(text)+' bytes');}
function fail(m){console.error('ERRO: '+m);process.exit(1);}
