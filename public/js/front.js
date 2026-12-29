'use strict';
// Runs buttons without inline scripts, which the server's security policy blocks.
for (const type of ['click','input','submit']) document.addEventListener(type, event => {
  const el = event.target.closest(`[data-${type}]`); if (!el) return;
  const code = el.getAttribute(`data-${type}`);
  if (code.startsWith('if(event.target===this)')) { if (event.target === el) window.closeModal(); return; }
  const m = code.match(/^(\w+)\((.*)\)$/); if (!m) return;
  const args = m[2] ? m[2].split(',').map(a => a === 'this' ? el : a === 'event' ? event : /^\d+$/.test(a) ? Number(a) : a.replace(/^'|'$/g, '')) : [];
  window[m[1]]?.(...args);
});

// Real orders need an account, so every "Start order" goes to the marketplace.
window.createOrder = async () => {
  let signedIn = false; try { signedIn = (await fetch('/api/auth/me', { credentials: 'same-origin' })).ok; } catch {}
  location.href = signedIn ? '/marketplace.html' : '/marketplace.html#auth';
};

// One advert when the app is opened. Put a paying sponsor's text and https link here.
const AD = { text: 'Your business could be here. Ask us about sponsoring One Market.', url: '#join' };
let seen = false; try { seen = sessionStorage.getItem('om-ad') === '1'; sessionStorage.setItem('om-ad', '1'); } catch {}
if (!seen) {
  const bar = document.getElementById('ad'), link = bar.querySelector('a');
  link.textContent = AD.text; link.href = AD.url; bar.hidden = false;
  bar.querySelector('button').onclick = () => bar.remove();
}
