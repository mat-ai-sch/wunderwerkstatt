// Smooth scrolling (Lenis) and panel entrances (GSAP) for the landing story.
// Progressive enhancement: without these libraries, or with reduced motion,
// the page keeps native scrolling and the CSS entrance animation.
(() => {
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (reduced.matches || !root.classList.contains('story-js')) return;
  const gsap = window.gsap;

  // ---- Lenis: interpolated wheel and trackpad scrolling ----
  // Touch keeps the device's own native momentum (syncTouch: false), which is
  // what iOS and Android users expect and what stays smooth on every phone.
  let lenis = null;
  if (window.Lenis) {
    try {
      lenis = new window.Lenis({
        autoRaf: !gsap,
        lerp: 0.12,             // a little quicker than the default 0.1: responsive, still soft
        wheelMultiplier: 1,
        smoothWheel: true,
        syncTouch: false,
        allowNestedScroll: true, // scrollable panels, dialogs and the menu scroll themselves first
        prevent: node => !!node.closest?.('dialog, .menu, .map-zoom-scroll, textarea, select'),
        anchors: false           // story.js maps anchors to the matching story step
      });
      if (gsap) {
        // One shared frame loop for scrolling and animations.
        gsap.ticker.add(time => lenis.raf(time * 1000));
        gsap.ticker.lagSmoothing(0);
      }
      root.classList.add('ww-smooth');
      // story.js uses this for the "next" arrow, menu anchors and hash changes,
      // so these jumps glide the same way in every browser.
      window.wwScrollTo = (top, instant) => lenis.scrollTo(top, instant ? {immediate: true, force: true} : {duration: 1.05, easing: t => 1 - Math.pow(1 - t, 3), force: true});
      // Pause smoothing while a dialog is open; resume when it closes.
      new MutationObserver(() => { document.querySelector('dialog[open]') ? lenis.stop() : lenis.start(); })
        .observe(document.body, {subtree: true, attributes: true, attributeFilter: ['open']});
      reduced.addEventListener?.('change', () => { if (reduced.matches) { lenis.destroy(); root.classList.remove('ww-smooth'); window.wwScrollTo = null; } });
    } catch (error) {
      console.warn('Lenis:', error);
      lenis = null;
    }
  }

  // ---- Gentle snapping: once a gesture has ended and the page rests, glide to the
  // nearest section stop. Input is never blocked or redirected; the listeners are
  // passive and only tell whether a finger is still on the screen.
  let touching = false, gliding = false, idleTimer = 0, rest = scrollY;
  addEventListener('touchstart', () => {
    touching = true; clearTimeout(idleTimer);
    // A new touch takes over at once: cancel a glide that is still running.
    if (gliding) { gliding = false; rest = scrollY; if (lenis) lenis.scrollTo(scrollY, {immediate: true, force: true}); }
  }, {passive: true});
  const lift = () => { touching = false; schedule(); };
  addEventListener('touchend', lift, {passive: true});
  addEventListener('touchcancel', lift, {passive: true});
  function settle() {
    if (touching || gliding || !window.wwStops || document.querySelector('dialog[open]') || document.querySelector('#menu:not([hidden])')) return;
    if (lenis && lenis.isScrolling) { schedule(); return; }
    const {targets, zone} = window.wwStops();
    const y = scrollY, moved = y - rest;
    rest = y;
    // The contact form scrolls freely; beyond it (footer) nothing snaps either.
    if (zone && y > zone.form - 2) return;
    if (!targets.length || targets.some(t => Math.abs(t - y) < 3)) return;
    // A clear swipe carries on to the next stop in its direction, so short swipes
    // never bounce back; a tiny nudge returns to the nearest stop.
    let best;
    if (Math.abs(moved) >= 40) {
      best = moved > 0 ? targets.find(t => t > y) : [...targets].reverse().find(t => t < y);
    } else {
      best = targets.reduce((m, t) => Math.abs(t - y) < Math.abs(m - y) ? t : m, targets[0]);
    }
    if (best === undefined || Math.abs(best - y) > innerHeight * 1.1) return;
    gliding = true;
    const dist = Math.abs(best - y);
    const done = () => { gliding = false; rest = scrollY; };
    if (lenis) lenis.scrollTo(best, {duration: .4 + .35 * Math.min(1, dist / innerHeight), easing: t => 1 - Math.pow(1 - t, 3), onComplete: done, force: true});
    else { scrollTo({top: best, behavior: 'smooth'}); setTimeout(done, 650); }
  }
  function schedule() { clearTimeout(idleTimer); idleTimer = setTimeout(settle, 160); }
  addEventListener('scroll', () => { if (!gliding) schedule(); }, {passive: true});

  // Panel texts appear at once (no fade): while scrolling quickly a fade-in
  // left the text pale and read as stutter.
})();
