import { gsap, ScrollTrigger, Lenis } from '../vendor/scroll-engine.js';

gsap.registerPlugin(ScrollTrigger);

// The sticky stage lives in the normal document. Share its native scroll
// position with ScrollTrigger so touch, keyboard and scrollbar input agree.
export function createJourneyScroll({ endAt, getUnit, reduced, onPosition, draw }) {
  const lenis = new Lenis({
    autoRaf: false,
    autoResize: false,
    smoothWheel: !reduced,
    syncTouch: false,
    lerp: 0.16,
    prevent: element => element.tagName === 'DIALOG',
  });
  const report = trigger => onPosition(trigger.progress * endAt);
  const trigger = ScrollTrigger.create({
    id: 'cabinet-journey',
    trigger: '#journey',
    start: 0,
    end: () => endAt * getUnit(),
    onUpdate: report,
    onRefresh: report,
  });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.lagSmoothing(0);
  gsap.ticker.add(seconds => {
    lenis.raf(seconds * 1000);
    if (!lenis.isStopped) draw();
  });

  function syncDialogs() {
    const dialog = document.querySelector('dialog[open]');
    if (dialog) {
      dialog.setAttribute('data-lenis-prevent', '');
      lenis.stop();
    } else {
      lenis.start();
    }
  }
  // The contact form creates its dialog on first use. Both dialogs must
  // scroll natively and cancel any glide still running behind them.
  new MutationObserver(syncDialogs).observe(document.body, {
    subtree: true, attributes: true, attributeFilter: ['open'],
  });
  syncDialogs();

  return {
    scrollTo(position, immediate = false) {
      const top = position * getUnit();
      const screens = Math.abs(top - window.scrollY) / window.innerHeight;
      lenis.scrollTo(top, {
        immediate: immediate || !lenis.options.smoothWheel,
        duration: Math.min(1.25, 0.38 + 0.18 * screens),
        easing: t => 1 - (1 - t) ** 3,
      });
    },
    resize(preservePosition) {
      lenis.resize();
      trigger.refresh();
      if (preservePosition !== undefined) {
        lenis.scrollTo(preservePosition * getUnit(), { immediate: true, force: true });
      }
      trigger.update();
      report(trigger);
    },
    setReduced(value) {
      lenis.options.smoothWheel = !value;
      if (value) lenis.scrollTo(window.scrollY, { immediate: true, force: true });
    },
  };
}
