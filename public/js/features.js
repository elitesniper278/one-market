'use strict';
document.querySelectorAll('[data-feature]').forEach(button => button.addEventListener('click', async () => {
  const status = document.getElementById('featureStatus');
  try {
    const r = await fetch('/api/assurance/seller/features', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ feature: button.dataset.feature }) });
    if (r.ok) { button.disabled = true; status.textContent = 'Thank you. Your interest is recorded and nothing has been charged.'; }
    else status.textContent = r.status === 401 || r.status === 403 ? 'Sign in with a seller account first.' : 'Not saved. Please try again.';
  } catch { status.textContent = 'Not saved. Check your connection and try again.'; }
}));
