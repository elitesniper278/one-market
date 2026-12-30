'use strict';
(() => {
 const $=id=>document.getElementById(id);
 const notice=$('notice'), list=$('conversationList'), thread=$('thread'), form=$('sendForm');
 let activeId=null, conversations=[], liveStream=null;
 const showNotice=(message,isError=false)=>{notice.textContent=message;notice.hidden=!message;notice.style.background=isError?'#3b2020':'#342b18';};
 async function api(url,options={}) {
  const response=await fetch(url,{credentials:'same-origin',...options,headers:{'Content-Type':'application/json',...(options.headers||{})}});
  const data=response.status===204?{}:await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||'request_failed');
  return data;
 }
 function button(label,handler,current=false){const b=document.createElement('button');b.type='button';b.className='conversation';b.textContent=label;b.setAttribute('aria-current',String(current));b.addEventListener('click',handler);return b;}
 function renderList(){
  list.replaceChildren();
  if(!conversations.length){const p=document.createElement('p');p.id='empty';p.textContent='No eligible order conversations yet.';list.append(p);return;}
  conversations.forEach(c=>{
   const b=button(c.otherParticipant||'Order participant',()=>openConversation(c.id),c.id===activeId);
   const small=document.createElement('small');small.textContent=(c.listingTitle||'Order')+' · '+(c.lastMessage?.body||'No messages yet');
   b.append(small);list.append(b);
  });
 }
 async function loadConversations(){
  const data=await api('/api/messages/conversations');conversations=data.items||[];renderList();
  if(activeId&&!conversations.some(c=>c.id===activeId)){activeId=null;$('thread').replaceChildren();}
 }
 async function openConversation(id){
  if(liveStream){liveStream.close();liveStream=null;}
  activeId=id;renderList();const c=conversations.find(x=>x.id===id);
  $('threadTitle').textContent=c?.otherParticipant||'Order conversation';$('orderStatus').textContent=c?.orderStatus||'';
  await loadMessages();
  // EventSource uses the same-origin session cookie; polling remains as a fallback.
  liveStream=new EventSource('/api/messages/conversations/'+encodeURIComponent(id)+'/events');
  liveStream.addEventListener('message',()=>{
   loadMessages().then(loadConversations).catch(()=>{});
  });
  liveStream.addEventListener('stream-error',()=>{if(liveStream){liveStream.close();liveStream=null;}});
  liveStream.onerror=()=>{if(liveStream){liveStream.close();liveStream=null;}};
 }
 async function loadMessages(){
  if(!activeId)return;
  const data=await api('/api/messages/conversations/'+encodeURIComponent(activeId)+'/messages');
  thread.replaceChildren();
  (data.items||[]).forEach(m=>{
   const bubble=document.createElement('div');bubble.className='bubble'+(m.senderId===window.currentUserId?' mine':'');
   const body=document.createElement('div');body.textContent=m.body;
   const meta=document.createElement('small');meta.textContent=(m.sender?.displayName||'Participant')+' · '+new Date(m.createdAt).toLocaleString();
   bubble.append(body,meta);thread.append(bubble);
  });
  thread.scrollTop=thread.scrollHeight;
 }
 async function init(){
  try{const me=await api('/api/auth/me');window.currentUserId=me.id;await loadConversations();}
  catch(e){showNotice('Please sign in first on the marketplace, then return here. ('+e.message+')',true);$('threadTitle').textContent='Sign-in required';}
 }
 $('refresh').addEventListener('click',()=>loadConversations().then(loadMessages).catch(e=>showNotice(e.message,true)));
 $('startConversation').addEventListener('click',async()=>{
  const id=$('orderId').value.trim();if(!id){showNotice('Enter an order ID first.',true);return;}
  try{const result=await api('/api/messages/orders/'+encodeURIComponent(id)+'/conversation',{method:'POST',body:'{}'});$('orderId').value='';await loadConversations();await openConversation(result.id);showNotice('Order conversation ready.');}
  catch(e){showNotice('Could not open this conversation: '+e.message,true);}
 });
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(!activeId)return;
  const body=$('messageBody').value.trim();if(!body)return;
  $('send').disabled=true;
  try{await api('/api/messages/conversations/'+encodeURIComponent(activeId)+'/messages',{method:'POST',body:JSON.stringify({body})});$('messageBody').value='';await loadMessages();await loadConversations();}
  catch(e){showNotice('Message not sent: '+e.message,true);}
  finally{$('send').disabled=false;}
 });
 // Only enable composer after a conversation is selected.
 const observer=new MutationObserver(()=>{const enabled=Boolean(activeId);$('messageBody').disabled=!enabled;$('send').disabled=!enabled;});
 observer.observe(thread,{childList:true});
 init().catch(e=>showNotice(e.message,true));
 setInterval(()=>{if(activeId)loadMessages().then(loadConversations).catch(()=>{});},30000);
 window.addEventListener('pagehide',()=>{if(liveStream)liveStream.close();});
})();
