import assert from 'node:assert/strict';
const base=(process.env.E2E_BASE_URL||'').replace(/\/$/,'');
const required=['E2E_BUYER_EMAIL','E2E_BUYER_PASSWORD','E2E_SELLER_EMAIL','E2E_SELLER_PASSWORD','E2E_ORDER_ID'];
for(const key of required)if(!process.env[key])throw new Error(`${key} is required; use a dedicated test environment.`);
if(!base)throw new Error('E2E_BASE_URL is required.');
async function session(email,password){
 const csrfResponse=await fetch(`${base}/api/security/csrf`);assert.equal(csrfResponse.status,200);
 const csrf=(await csrfResponse.json()).csrfToken;
 const cookies=csrfResponse.headers.getSetCookie?.()||[csrfResponse.headers.get('set-cookie')||''];
 const cookie=cookies.map(x=>x.split(';')[0]).filter(Boolean).join('; ');
 const login=await fetch(`${base}/api/auth/login`,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf,Origin:base,Cookie:cookie},body:JSON.stringify({email,password})});
 assert.equal(login.status,200,`login failed: ${login.status}`);
 const newCookies=login.headers.getSetCookie?.()||[];
 const jar=new Map(cookies.concat(newCookies).map(x=>{const v=x.split(';')[0];const i=v.indexOf('=');return [v.slice(0,i),v.slice(i+1)];}));
 const sessionCookie=[...jar].map(([k,v])=>`${k}=${v}`).join('; ');\n const renewed=await fetch(`${base}/api/security/csrf`,{headers:{Cookie:sessionCookie}});assert.equal(renewed.status,200,'renewed CSRF token unavailable after login session rotation');\n const renewedCsrf=(await renewed.json()).csrfToken;\n return {cookie:sessionCookie,csrf:renewedCsrf};
}
async function get(path,s){const r=await fetch(`${base}${path}`,{headers:{Cookie:s.cookie}});assert.equal(r.status,200,`${path} returned ${r.status}`);return r.json();}
const buyer=await session(process.env.E2E_BUYER_EMAIL,process.env.E2E_BUYER_PASSWORD);
const seller=await session(process.env.E2E_SELLER_EMAIL,process.env.E2E_SELLER_PASSWORD);
const [buyerMe,sellerMe,buyerOrders,sellerOrders]=await Promise.all([get('/api/auth/me',buyer),get('/api/auth/me',seller),get('/api/workflows/me/orders',buyer),get('/api/workflows/me/orders',seller)]);
assert.notEqual(buyerMe.id,sellerMe.id,'buyer and seller must be separate accounts');
const sellerInquiries=await get('/api/marketplace/seller/inquiries',seller);assert.ok(Array.isArray(sellerInquiries.items),'seller account must have an onboarded seller profile');
assert.ok(Array.isArray(buyerOrders.buyer)&&Array.isArray(buyerOrders.seller));
assert.ok(Array.isArray(sellerOrders.buyer)&&Array.isArray(sellerOrders.seller));
assert.ok(buyerOrders.buyer.every(x=>x.buyerId===buyerMe.id),'buyer view leaked another buyer order');
assert.ok(sellerOrders.seller.every(x=>x.seller?.userId===sellerMe.id),'seller view leaked another seller order');
assert.ok(buyerOrders.buyer.some(x=>x.id===process.env.E2E_ORDER_ID),'buyer account cannot see the shared test order');
assert.ok(sellerOrders.seller.some(x=>x.id===process.env.E2E_ORDER_ID),'seller account cannot see the shared test order');
const denied=await fetch(`${base}/api/workflows/seller/orders/${encodeURIComponent(process.env.E2E_ORDER_ID)}/accept`,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':buyer.csrf,Origin:base,Cookie:buyer.cookie},body:'{}'});
assert.equal(denied.status,404,'buyer session must not mutate a seller-owned order');
console.log('Separate-account journey smoke passed: distinct buyer/seller sessions, principal-scoped order lists, and blocked buyer access to seller actions.');