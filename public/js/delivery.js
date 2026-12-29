'use strict';
const $=id=>document.getElementById(id);
async function call(url,body){
  try{
    const r=await fetch(url,{credentials:'same-origin',method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body&&JSON.stringify(body)});
    const data=await r.json();
    $('out').textContent=JSON.stringify(data,null,2);
    return r.ok?data:null;
  }catch{$('out').textContent='Request failed. Try again.';return null;}
}
const api=(path,body)=>call('/api/assurance'+path,body);
function add(host,tag,text){const n=document.createElement(tag);n.textContent=text||'';host.append(n);return n;}
function field(host,label,button,fn){const i=add(host,'input');i.placeholder=label;i.setAttribute('aria-label',label);add(host,'button',button).onclick=()=>fn(i.value.trim());}
const open_=o=>['IN_FULFILMENT','DELIVERED'].includes(o.status);
$('mine').onclick=async()=>{
  const d=await call('/api/workflows/me/orders');if(!d)return;
  const host=$('orders');host.replaceChildren();
  for(const [role,list] of [['Buying',d.buyer],['Selling',d.seller]])for(const o of (list||[]).filter(open_)){
    const row=add(host,'div');add(row,'p',`${role}: ${o.items.map(i=>i.titleSnapshot).join(', ')} (${o.status})`);
    if(role==='Buying')add(row,'button','Show my code').onclick=()=>api(`/orders/${o.id}/delivery-code`);
    else field(row,'6-digit code','Confirm delivery',code=>api(`/orders/${o.id}/redeem-code`,{code}));
  }
  if(!host.children.length)add(host,'p','No orders are awaiting delivery.');
};
$('money').onclick=async()=>{
  const d=await api('/admin/money');if(!d)return;
  const host=$('queue');host.replaceChildren();
  for(const [kind,list] of [['unconfirmed',d.unconfirmed],['refund',d.refunds],['payment',d.payments]])for(const x of list){
    const row=add(host,'div');add(row,'p',`${kind} for order ${x.orderId}: KES ${(Number(x.amountMinor)/100).toFixed(2)}. For unconfirmed delivery, contact the customer first. For others, return the money with your provider first.`);
    field(row,kind==='unconfirmed'?'How the customer confirmed':'Provider reference',kind==='unconfirmed'?'Mark complete':'Record as returned',reference=>api(`/admin/money/${kind}/${x.id}/done`,{reference}));
  }
  if(!host.children.length)add(host,'p','Nothing is waiting.');
};
$('summary').onclick=()=>api('/admin/weekly-summary');
$('concerns').onclick=()=>api('/admin/complaints');
$('interest').onclick=()=>api('/admin/feature-interest');
