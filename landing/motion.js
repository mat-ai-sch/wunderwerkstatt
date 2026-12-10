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

  // ---- GSAP: calm, staggered entrance of each story panel ----
  if (gsap) {
    root.classList.add('ww-gsap');
    // Only the text appears in steps. Illustrations (map, walk, cabinet with the
    // figure) are never faded or moved, so the scenes stay complete while scrolling.
    const visual = '.map-wrap, .route-map, .walk-scene, .walk-graphic, .cabinet-visual, picture, img, canvas, svg';
    const parts = panel => {
      const copy = panel.querySelector('.route-copy, .cabinet-copy');
      return [...(copy || panel).children].filter(el => !el.matches(visual) && !el.querySelector('.visitor-puppet, canvas'));
    };
    document.addEventListener('ww:panel', event => {
      const panel = event.detail?.panel;
      if (!panel) return;
      const items = parts(panel);
      if (!items.length) return;
      gsap.killTweensOf(items);
      gsap.fromTo(items, {autoAlpha: 0, y: 14}, {autoAlpha: 1, y: 0, duration: 0.6, ease: 'power3.out', stagger: 0.05, overwrite: true, clearProps: 'opacity,visibility,transform'});
    });
  }
})();
