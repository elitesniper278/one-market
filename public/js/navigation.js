'use strict';
(() => {
  const menu = document.getElementById('menuToggle');
  const sidebar = document.getElementById('appSidebar');
  if (!menu || !sidebar) return;
  const close = () => { sidebar.classList.remove('open'); menu.setAttribute('aria-expanded', 'false'); };
  menu.addEventListener('click', () => {
    const open = sidebar.classList.toggle('open');
    menu.setAttribute('aria-expanded', String(open));
  });
  sidebar.addEventListener('click', event => {
    if (event.target.closest('a') && window.matchMedia('(max-width: 680px)').matches) close();
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
})();
