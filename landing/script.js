const button = document.querySelector('.menu-toggle');
const menu = document.querySelector('#menu');
button.addEventListener('click', () => { const opened = button.getAttribute('aria-expanded') === 'true'; button.setAttribute('aria-expanded', String(!opened)); button.setAttribute('aria-label', opened ? 'Menü öffnen' : 'Menü schließen'); menu.hidden = opened; });
menu.addEventListener('click', e => { if (e.target.closest('a')) { menu.hidden = true; button.setAttribute('aria-expanded', 'false'); button.setAttribute('aria-label', 'Menü öffnen'); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { menu.hidden = true; button.setAttribute('aria-expanded', 'false'); button.setAttribute('aria-label', 'Menü öffnen'); button.focus(); } });
