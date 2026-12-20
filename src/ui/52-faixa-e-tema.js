// 0.9.0.0: faixa única no card. Uma linha com o responsável e o contrato, a cadência, uma linha com o status e a fila, e o resultado. Só muda a disposição; nenhum botão saiu.
const stripStyle=document.createElement('style');stripStyle.textContent=`
.sphubs-quick-claim{gap:5px 7px!important;padding:5px 14px!important}
.sphubs-quick-claim>.sphubs-claim-btn{order:0;padding:3px 9px!important;font-size:11.5px!important}
.sphubs-quick-claim>[data-sphubs-company-link]{order:1}
.sphubs-quick-claim>.sphubs-ctr{order:1}
.sphubs-quick-claim>.sphubs-claim-status{order:2;flex:1 1 120px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sphubs-quick-claim>.sphubs-claim-status:not([data-kind=""]):not(:empty)[data-kind]{white-space:normal}
.sphubs-quick-claim>.sphubs-result{order:5}
.sphubs-quick-claim>*{order:4}
.sphubs-ctr-sig{padding:2px 7px!important;font-size:11px!important}
.sphubs-ctr-copy{padding:3px 8px!important;font-size:11.5px!important}
.sphubs-result{gap:3px 8px!important}
.sphubs-result>*{order:6}
.sphubs-result>.sr-cad{order:0}
.sphubs-result>.sr-sentinel{order:1;flex:0 0 100%}
.sphubs-result>.sr-state{order:2;flex:1 1 180px!important}
.sphubs-result>.sr-tools{order:3;flex:0 1 auto!important;margin-left:auto;font-size:11px}
.sphubs-result>.sr-tools .sr-next{padding:2px 8px!important}
.sphubs-result .sr-row .sr-btn,.sphubs-result .sr-row .sr-more,.sphubs-result .sr-row .sr-dots{padding:3px 7px!important}
`;document.head.append(stripStyle);
// Tema claro do painel (sobrepõe as cores antigas, sem mexer na estrutura).
el('style',`button,input,select,textarea{color:#1f2d3d;background:#fff;border-color:#c3cfdb}button{background:#eef3f8}button:hover{background:#dde7f1}label{color:#4a5d70}.panel{background:#f8fafc;border-color:#c3cfdb;box-shadow:0 6px 25px #0003;color:#1f2d3d}.muted{color:#5b6b7c}.section{border-color:#d5dee8;background:#fff}td,th{border-bottom-color:#d5dee8}th{background:#eef3f8}.warn{color:#9a5b00}.good{color:#1d7a3e}.nav button{background:#eef3f8}.nav button[aria-selected=true]{background:#286b98;border-color:#1f5a82;color:#fff}.primary{background:#286b98;border-color:#246492;color:#fff}.primary:hover{background:#1f5a82}.smallTitle{color:#1f2d3d}.counter{background:#e7f0f8;border-color:#b8cde0}.section summary,.section>summary{color:#1f2d3d}table input[type=checkbox]{accent-color:#286b98}.sanHero{background:#e7f0f8;border-color:#b8cde0}.sanCount{color:#1f3b57}.sanItem{background:#f8fafc;border-color:#d5dee8}.sanItem label{color:#1f2d3d}.tabView button:focus-visible{outline-color:#286b98}.runControls progress{accent-color:#286b98}`,sh);
el('style',`.nav{gap:3px;margin-top:6px;padding:3px;background:#e6edf4;border-radius:9px}.nav button{position:relative;border:0;background:transparent;padding:7px 2px;font-size:12.5px;color:#3b4f63}.nav button:hover{background:#d7e2ee}.nav button[aria-selected=true]{background:#fff;color:#1f5a82;font-weight:bold;box-shadow:0 1px 3px #0002;border:0}.nav button[data-badge]::after{content:attr(data-badge);position:absolute;top:-4px;right:-2px;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:#c0392b;color:#fff;font-size:10px;line-height:16px;font-weight:bold}.subnav{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px;flex-shrink:0}.subnav button{padding:4px 10px;font-size:12px;border-radius:14px;background:#fff;color:#3b4f63;border:1px solid #c3cfdb}.subnav button[aria-selected=true]{background:#1f5a82;border-color:#1f5a82;color:#fff}.panel.collapsed{width:auto;min-width:300px;max-width:380px}.panel.collapsed>.warn{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:12px}.miniDay{display:block;width:100%;margin-top:6px;padding:6px 9px;text-align:left;font-size:12px;border-radius:8px;background:#e9f1f8;border:1px solid #c3d6e8;color:#1f5a82;font-weight:bold}.miniDay[hidden]{display:none}.miniDay.warn{background:#fdf1ef;border-color:#d9a19a;color:#a3352a}.toolbar{grid-template-columns:1fr}.toolbar button{padding:5px;font-size:12px}.dayChips{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:8px 0}.dayChip{display:flex;flex-direction:column;align-items:flex-start;gap:1px;padding:7px 9px;border-radius:9px;background:#fff;border:1px solid #c3cfdb;text-align:left}.dayChip strong{font-size:19px;color:#1f5a82;line-height:1.1}.dayChip span{font-size:11px;color:#4a5d70;white-space:normal}.dayChip.zero strong{color:#9aa8b6}.dayChip.warn{border-color:#d9a19a;background:#fdf1ef}.dayChip.warn strong{color:#c0392b}`,sh);
root.style.color='#1f2d3d';approvalBox.style.background='#fff8e6';
// Pausar e Parar só durante uma execução; status com altura fixa e sempre visível.
msg.hidden=false;msg.style.height='36px';msg.style.maxHeight='36px';
