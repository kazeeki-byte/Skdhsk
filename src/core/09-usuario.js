// 0.10.15.0: quem está usando o Gerenciador vem do login do CRM. Nome, filtro "Eu", Assumir card, tag e mensagens saem daqui.
// Quem pode usar: só os números desta lista. Para liberar alguém, com o ok do Caio, acrescente uma linha com o número do CRM,
// o nome igual ao do CRM, o nome curto, como a pessoa se apresenta nas mensagens (intro) e o número da tag da pessoa (tag:'' quando não tiver).
// É uma trava de uso, não de segurança: o que cada um vê e grava continua sendo decidido pelas permissões do CRM.
const USERS={
 '137':{name:'Caio Nunes Amelotti',short:'Caio',intro:'o Caio',tag:'11'},
 '1':{name:'Paulo Santos',short:'Paulo',intro:'o Paulo',tag:'2'},
};
// <pure:usuario>
// O CRM escreve o número do usuário em mais de um lugar da página. Todos os que existirem precisam concordar; na dúvida, ninguém.
function pickUser(values){
 const seen=values.filter(v=>v!=null&&v!=='').map(String);
 return seen.length&&seen.every(v=>/^[1-9]\d*$/.test(v)&&v===seen[0])?seen[0]:'';
}
// Dados salvos no navegador: os do Caio continuam com os nomes de sempre; os de qualquer outro usuário ganham o número dele.
function userKey(me,key){return !me||me==='137'?key:'sphubs-u'+me+'|'+key;}
// Caminho de volta, para os avisos entre abas. Chave de outro usuário vira '-', que não é nome de nada.
function ownKey(me,raw){
 if(raw===null||!me||me==='137')return raw;
 const mark='sphubs-u'+me+'|';return raw.startsWith(mark)?raw.slice(mark.length):'-';
}
function userStorage(me,get){
 return {
  getItem:k=>get().getItem(userKey(me,k)),
  setItem:(k,v)=>get().setItem(userKey(me,k),v),
  removeItem:k=>get().removeItem(userKey(me,k)),
  keys:()=>Object.keys(get()).map(k=>ownKey(me,k)),
 };
}
// </pure:usuario>
const ME_ID=pickUser([window.app?.user_id,window.crm360Config?.staffId,window.crm360KanbanConfig?.currentStaffId]);
if(ME_ID?!Object.hasOwn(USERS,ME_ID):/\/crm_kanban360\/kanban\/?$/.test(location.pathname)){
 // Sem usuário reconhecido ou liberado, o Gerenciador não liga: nada é lido nem gravado. O aviso aparece só no Kanban.
 if(/\/crm_kanban360\/kanban\/?$/.test(location.pathname)&&!document.getElementById('sphubs-sem-acesso')){
  const n=document.createElement('div');n.id='sphubs-sem-acesso';n.setAttribute('role','status');
  n.style.cssText='position:fixed;bottom:12px;right:12px;z-index:2147483600;max-width:300px;background:#12332c;color:#fff;border-radius:8px;padding:10px 12px;font:13px/1.4 Arial';
  n.textContent=ME_ID?'Gerenciador SPHubs: seu usuário (nº '+ME_ID+') ainda não foi liberado. Fale com o Caio.':'Gerenciador SPHubs: o CRM não informou quem está logado. Recarregue a página.';
  document.body.append(n);
 }
 return;
}
const ME=USERS[ME_ID]||{name:'',short:'',tag:''},ME_SHORT=ME.short,ME_TAG=ME.tag,ME_HELLO='Aqui é '+(ME.intro||ME_SHORT)+', da SP Segmed.';
const ME_NAME=(()=>{const o=[...document.querySelectorAll('#crm360-filter-owner option')].find(o=>ME_ID&&o.value===ME_ID);return String(o?.textContent||'').trim().replace(/\s+/g,' ')||ME.name;})();
// Daqui para baixo, localStorage e sessionStorage já são os do usuário logado.
const localStorage=userStorage(ME_ID,()=>window.localStorage),sessionStorage=userStorage(ME_ID,()=>window.sessionStorage);
const storageKey=e=>ownKey(ME_ID,e.key);
// Se alguém trocou de login em outra aba, esta página ainda é do usuário anterior: não grava.
function assertSameUser(b){if(b?.current_staff_id!=null&&String(b.current_staff_id)!==ME_ID)throw Error('O login do CRM mudou. Recarregue a página.');}
