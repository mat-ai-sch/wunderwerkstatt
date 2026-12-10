// Kleines Hinweisfenster unten rechts am Seitenende: Seite als Web-App speichern.
(() => {
  const KEY = 'ww.appHint.v1';
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let dismissed = false;
  try { dismissed = localStorage.getItem(KEY) === 'closed'; } catch {}
  if (standalone || dismissed) return;
  const footer = document.querySelector('.site-footer');
  if (!footer || !('IntersectionObserver' in window)) return;

  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const mobile = ios || /Android|Mobi/i.test(ua) || matchMedia('(pointer: coarse)').matches;
  let deferred = null;
  addEventListener('beforeinstallprompt', event => { event.preventDefault(); deferred = event; render(); });

  const box = document.createElement('aside');
  box.className = 'app-hint';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Als App speichern');
  box.hidden = true;
  box.innerHTML = '<img src="/assets/app/icon-192.png" alt="" width="44" height="44">' +
    '<div class="app-hint-copy"><strong>Als App speichern</strong><p></p>' +
    '<button type="button" class="app-hint-install">Zum Startbildschirm</button></div>' +
    '<button type="button" class="app-hint-close" aria-label="Hinweis schließen">×</button>';
  document.body.append(box);
  const text = box.querySelector('p'), install = box.querySelector('.app-hint-install');

  function render() {
    if (deferred) {
      text.textContent = 'Das Schranklädchen mit Logo auf deinem Startbildschirm – immer griffbereit.';
      install.hidden = false;
    } else if (ios) {
      text.innerHTML = 'Tippe unten auf <span class="app-hint-share" aria-label="Teilen"></span> <b>Teilen</b> und dann auf <b>„Zum Home-Bildschirm“</b>.';
      install.hidden = true;
    } else {
      text.innerHTML = 'Öffne das Browser-Menü <b>⋮</b> und wähle <b>„Zum Startbildschirm hinzufügen“</b> bzw. <b>„App installieren“</b>.';
      install.hidden = true;
    }
  }
  function close() {
    box.classList.remove('is-visible');
    setTimeout(() => { box.hidden = true; }, 300);
    try { localStorage.setItem(KEY, 'closed'); } catch {}
    observer.disconnect();
  }
  install.addEventListener('click', async () => {
    if (!deferred) return;
    deferred.prompt();
    const choice = await deferred.userChoice.catch(() => null);
    deferred = null;
    if (choice?.outcome === 'accepted') close(); else render();
  });
  box.querySelector('.app-hint-close').addEventListener('click', close);
  addEventListener('appinstalled', close);

  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    // Auf dem Desktop nur, wenn der Browser die Installation tatsächlich anbietet.
    if (!mobile && !deferred) return;
    render();
    box.hidden = false;
    requestAnimationFrame(() => box.classList.add('is-visible'));
  }, {threshold: .4});
  observer.observe(footer);
})();
