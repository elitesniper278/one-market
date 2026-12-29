/* Session-bound CSRF protection for same-origin browser API mutations. */
(() => {
  'use strict';
  const nativeFetch = window.fetch.bind(window);
  let token = null;
  let tokenPromise = null;
  const excluded = new Set(['/api/payments/webhooks/flutterwave', '/api/producer-services/ussd/callback']);
  async function getToken() {
    if (token) return token;
    if (!tokenPromise) {
      tokenPromise = nativeFetch('/api/security/csrf', { credentials: 'same-origin', cache: 'no-store' })
        .then(async response => { if (!response.ok) throw new Error('csrf_token_unavailable'); const data = await response.json(); if (!data.csrfToken) throw new Error('csrf_token_unavailable'); token = data.csrfToken; return token; })
        .finally(() => { tokenPromise = null; });
    }
    return tokenPromise;
  }
  window.fetch = async (input, init = {}) => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(rawUrl, window.location.href);
    const method = String(init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const sameOrigin = url.origin === window.location.origin;
    if (sameOrigin && url.pathname.startsWith('/api/') && ['POST','PATCH','PUT','DELETE'].includes(method) && !excluded.has(url.pathname)) {
      const csrf = await getToken();
      const headers = new Headers(input instanceof Request ? input.headers : undefined);
      new Headers(init.headers || {}).forEach((value, key) => headers.set(key, value));
      headers.set('X-CSRF-Token', csrf);
      init = { ...init, headers };
    }
    const response = await nativeFetch(input, init);
    if (sameOrigin && ['/api/auth/login','/api/auth/register','/api/auth/logout'].includes(url.pathname) && response.ok) token = null;
    return response;
  };
})();
