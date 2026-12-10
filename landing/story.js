(() => {
  const root = document.documentElement;
  const steps = [...document.querySelectorAll('.journey-step')];
  const panels = [...document.querySelectorAll('.stage-panel')];
  const stage = document.querySelector('#stage');
  const scrollCue = document.querySelector('.story-scroll-cue');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const car = document.querySelector('#route-car');
  const carPath = document.querySelector('#car-path');
  const walker = document.querySelector('.walker-puppet');
  const walkPath = document.querySelector('#walk-path');
  const visitor = document.querySelector('.arriving-visitor');
  const clamp = value => Math.max(0, Math.min(1, value));
  const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };
  if (!stage || !steps.length || !panels.length) return;

  // Fallback first: without this class every panel stays visible as a normal page.
  root.classList.add('story-js', 'story-ready');

  // Reloading always starts at the header, never at the last scroll position.
  const navigation = performance.getEntriesByType?.('navigation')[0];
  const isReload = navigation?.type === 'reload';
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  let current = -1, pending = false, lastTime = 0;
  let tops = [], heights = [];
  // Smoothed progress per scene, so wheel steps and fast swipes never jump.
  const eased = {3: null, 4: null, 5: null};

  function measure() {
    tops = steps.map(step => step.getBoundingClientRect().top + scrollY);
    heights = steps.map(step => step.offsetHeight);
    sequence.resize();
  }

  function activeStep(center) {
    for (let i = 0; i < steps.length; i++) if (center < tops[i] + heights[i]) return i;
    return steps.length - 1;
  }

  function place(el, path, progress, w, h) {
    if (!el || !path) return;
    const pos = path.getPointAtLength(path.getTotalLength() * clamp(progress));
    el.style.left = `${pos.x / w * 100}%`;
    el.style.top = `${pos.y / h * 100}%`;
  }

  // The drive and the walk glide a little behind the scroll, so each swipe reads as calm motion.
  const lag = {3: 320, 4: 220, 5: 110};
  function follow(key, target, dt) {
    if (reduced.matches || eased[key] === null) { eased[key] = target; return target; }
    eased[key] += (target - eased[key]) * (1 - Math.exp(-dt / lag[key]));
    if (Math.abs(target - eased[key]) < 0.0005) eased[key] = target;
    else queue();
    return eased[key];
  }

  // ---- Cabinet: pre-rendered frames of the original 3D door motion ----
  const sequence = (() => {
    const canvas = document.querySelector('.cabinet-sequence');
    const box = canvas?.parentElement;
    // Opening value (0 closed … 1 open) of each rendered frame.
    const times = [0, .01, .02, .03, .04, .05, .06, .07];
    for (let i = 0; i < 56; i++) times.push(.2 + i / 55 * .52);
    const frames = new Array(times.length);
    let started = false, ready = false, value = 0, drawn = '', sized = false;
    const ctx = canvas?.getContext('2d');
    function resize() {
      if (!canvas || !box) return;
      const ratio = Math.min(devicePixelRatio || 1, 2);
      const w = Math.round(box.clientWidth * ratio), h = Math.round(box.clientHeight * ratio);
      if (!w || !h) return;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; drawn = ''; sized = true; draw(); }
    }
    function load() {
      if (started || !canvas || !ctx) return;
      started = true;
      // Two renderings of the same scene, each framed like the original 3D view at that size.
      // Same breakpoint as the still image's <picture> source (the box is hidden while preloading).
      const base = `/landing/assets/schrank-sequenz/${matchMedia('(max-width:700px)').matches ? 'klein' : 'gross'}/`;
      let loaded = 0;
      // Closed and open frames first, then the motion in between.
      const order = [0, times.length - 1, ...times.map((_, i) => i).slice(1, -1)];
      order.forEach(i => {
        const img = new Image();
        img.decoding = 'async';
        img.src = `${base}${String(i).padStart(2, '0')}.webp`;
        img.decode().then(() => {
          frames[i] = img;
          loaded++;
          if (loaded === times.length) { ready = true; box.classList.add('sequence-ready'); drawn = ''; draw(); }
        }).catch(() => {});
      });
    }
    function draw() {
      if (!ready || !ctx) return;
      if (!sized) { resize(); if (!sized) return; }
      let i = 0;
      while (i < times.length - 2 && value >= times[i + 1]) i++;
      const mix = clamp((value - times[i]) / (times[i + 1] - times[i]));
      const key = `${i}|${mix.toFixed(3)}|${canvas.width}`;
      if (key === drawn) return;
      drawn = key;
      const s = Math.min(canvas.width, canvas.height), x = (canvas.width - s) / 2, y = (canvas.height - s) / 2;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.globalAlpha = 1; ctx.drawImage(frames[i], x, y, s, s);
      if (mix > 0.002) { ctx.globalAlpha = mix; ctx.drawImage(frames[i + 1], x, y, s, s); ctx.globalAlpha = 1; }
    }
    return {load, resize, set(v) { value = clamp(v); draw(); }};
  })();

  function update() {
    pending = false;
    const now = performance.now();
    const dt = Math.min(64, Math.max(0, now - (lastTime || now)));
    lastTime = now;
    const center = scrollY + innerHeight * .56;
    const best = activeStep(center);
    // Drive and walk start exactly at the section's resting position and are finished
    // (car parked, visitor at the door) before the last stop inside the section.
    const progress = sceneSteps.includes(best)
      ? clamp((scrollY - stepTarget(best)) / sceneSpan(best))
      : clamp((center - tops[best]) / heights[best]);

    if (best !== current) {
      current = best;
      panels.forEach((panel, i) => panel.classList.toggle('is-active', i === best));
      stage.classList.toggle('is-illustrated', best === 3 || best === 4 || best === 5);
      stage.classList.toggle('is-intro', best === 0);
      stage.classList.toggle('is-welcome', best === 1);
      stage.classList.toggle('is-visit', best === 2);
      stage.classList.toggle('is-mobile-text', best === 6 || best === 7);
      Object.keys(eased).forEach(key => { if (+key !== best) eased[key] = null; });
      // Start loading the cabinet frames well before the visitor arrives.
      if (best >= 2) sequence.load();
      // The cabinet box has no size while its panel is hidden; measure it on arrival.
      if (best === 5) sequence.resize();
    }
    document.body.classList.toggle('story-at-start', best === 0 && scrollY < innerHeight * .65);

    if (best === 3 && car && carPath) {
      const t = reduced.matches ? 1 : follow(3, progress, dt);
      const len = carPath.getTotalLength();
      const pos = carPath.getPointAtLength(len * t);
      const next = carPath.getPointAtLength(Math.min(len, len * t + .1));
      const prev = carPath.getPointAtLength(Math.max(0, len * t - .1));
      car.style.left = `${pos.x / 1163 * 100}%`;
      car.style.top = `${pos.y / 548 * 100}%`;
      car.style.transform = `translate(-50%,-55%) rotate(${Math.atan2(next.y - prev.y, next.x - prev.x) * 180 / Math.PI + 90}deg)`;
    }
    if (best === 4 && walker) {
      const walking = reduced.matches ? 1 : follow(4, progress, dt);
      place(walker, walkPath, walking, 760, 460);
      const gait = reduced.matches ? 0 : Math.sin(walking * Math.PI * 18) * Math.sin(walking * Math.PI);
      walker.style.setProperty('--gait', gait);
      walker.style.setProperty('--bounce', `${-1.6 * Math.abs(gait)}px`);
      walker.style.setProperty('--lean', gait * .8);
    }
    if (best === 5 && visitor) {
      // The visitor arrives before either door starts to open. Reversing the
      // scroll reverses the complete sequence.
      const local = follow(5, progress, dt);
      const arrival = reduced.matches ? 1 : smooth(local / .24);
      const opening = reduced.matches ? (local < .82 ? 1 : 0) : smooth((local - .24) / .20) * (1 - smooth((local - .76) / .20));
      const gait = reduced.matches ? 0 : Math.sin(arrival * Math.PI * 10) * Math.sin(arrival * Math.PI);
      const reach = reduced.matches ? 0 : smooth((local - .19) / .10) * (1 - smooth((local - .43) / .10));
      const nod = reduced.matches ? 0 : smooth((local - .40) / .11) * (1 - smooth((local - .65) / .10));
      visitor.style.setProperty('--arrival', arrival);
      visitor.style.setProperty('--gait', gait);
      visitor.style.setProperty('--lift-left', Math.max(0, gait));
      visitor.style.setProperty('--lift-right', Math.max(0, -gait));
      visitor.style.setProperty('--bounce', `${-2.5 * Math.abs(gait)}px`);
      visitor.style.setProperty('--lean', gait * .8 + reach * 1.2);
      visitor.style.setProperty('--reach', reach);
      visitor.style.setProperty('--nod', nod);
      visitor.style.setProperty('--visitor-opacity', 1);
      visitor.classList.toggle('walking', arrival < .98 && !reduced.matches);
      sequence.set(opening);
    } else {
      sequence.set(0);
    }
  }
  function queue() { if (!pending) { pending = true; requestAnimationFrame(update); } }

  const marginOf = el => parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
  function stepTarget(index) { return Math.max(0, Math.round(tops[index] - marginOf(steps[index]))); }
  const sceneSteps = [3, 4];
  function sceneSpan(index) { return Math.max(1, heights[index] - innerHeight * .6); }
  function scrollToStep(index, behavior) {
    if (!steps[index]) return;
    scrollTo({top: stepTarget(index), behavior: behavior || (reduced.matches ? 'instant' : 'smooth')});
  }

  // Mouse wheels move a few pixels per notch, which CSS snapping would pull back
  // to the same section. One wheel gesture therefore moves exactly one section.
  function snapTargets() {
    const max = document.documentElement.scrollHeight - innerHeight;
    const view = innerHeight;
    const list = [];
    const add = (top, height) => {
      list.push(top);
      // Sections taller than the screen (cabinet scene, contact form) get stops inside.
      for (let y = top + view * .7; y < top + height - view * .5; y += view * .7) list.push(y);
    };
    steps.forEach((step, i) => {
      if (!sceneSteps.includes(i)) { add(stepTarget(i), heights[i]); return; }
      // Evenly spaced stops; the last one shows the finished drive or walk.
      const span = sceneSpan(i), n = Math.max(1, Math.round(span / (view * .65)));
      for (let k = 0; k <= n; k++) list.push(stepTarget(i) + span * k / n);
    });
    const zone = contactZone();
    if (zone) list.push(zone.intro, zone.form, zone.end);
    list.push(max);
    return [...new Set(list.map(v => Math.round(Math.min(max, Math.max(0, v)))))].sort((a, b) => a - b);
  }
  // Contact: the intro is one section, the form the next. Inside the form the page
  // scrolls freely, so the form is read as one piece instead of being cut into pages.
  function contactZone() {
    const contact = document.querySelector('#kontakt');
    const form = document.querySelector('#kontakt .contact-dialog, #contact-form-mount');
    if (!contact) return null;
    const header = marginOf(contact);
    const intro = Math.round(contact.getBoundingClientRect().top + scrollY - header);
    let start = intro, end = intro;
    if (form && form.offsetHeight) {
      const r = form.getBoundingClientRect();
      const top = r.top + scrollY - header - 16, bottom = r.bottom + scrollY + 24 - innerHeight;
      start = Math.max(intro, Math.round(top));
      end = Math.max(start, Math.round(bottom));
      // Intro and form side by side and fully visible: one section.
      if (start - intro < 40 && end - intro < 40) start = end = intro;
    }
    return {intro, form: start, end};
  }
  function freeScroll(dir) {
    const zone = contactZone();
    if (!zone || zone.end - zone.form < 8) return false;
    const y = scrollY;
    return dir > 0 ? y >= zone.form - 2 && y < zone.end - 2 : y > zone.form + 2 && y <= zone.end + 2;
  }
  // After a free (native) scroll inside the form settles outside it, ease to the nearest stop.
  let freeActive = false, settleTimer = 0;
  addEventListener('scroll', () => {
    if (!freeActive) return;
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      freeActive = false;
      const zone = contactZone(), y = scrollY;
      if (!zone || (y >= zone.form - 2 && y <= zone.end + 2)) return;
      const targets = snapTargets();
      const near = targets.reduce((a, b) => Math.abs(b - y) < Math.abs(a - y) ? b : a, targets[0]);
      if (Math.abs(near - y) > 2) scrollTo({top: near, behavior: reduced.matches ? 'instant' : 'smooth'});
    }, 160);
  }, {passive: true});
  function page(dir) {
    const targets = snapTargets(), y = scrollY;
    const next = dir > 0 ? targets.find(t => t > y + 4) : [...targets].reverse().find(t => t < y - 4);
    if (next !== undefined) requestAnimationFrame(() => scrollTo({top: next, behavior: reduced.matches ? 'instant' : 'smooth'}));
  }
  addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target.closest?.('input, textarea, select, [contenteditable], dialog, .menu, button')) return;
    const keys = {PageDown: 1, ArrowDown: 1, ' ': event.shiftKey ? -1 : 1, PageUp: -1, ArrowUp: -1};
    if (!(event.key in keys)) return;
    // Inside the contact form the keyboard scrolls natively, line by line.
    if (freeScroll(keys[event.key])) { freeActive = true; return; }
    event.preventDefault();
    page(keys[event.key]);
  });
  // Let any inner scroller (clipped panel, textarea, menu) scroll first in that direction.
  function innerCanScroll(target, delta) {
    for (let el = target; el && el !== document.body && el !== root; el = el.parentElement) {
      const overflow = getComputedStyle(el).overflowY;
      if ((overflow === 'auto' || overflow === 'scroll') && el.scrollHeight > el.clientHeight + 1) {
        if (delta > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true;
      }
    }
    return false;
  }

  // Touch: one swipe moves exactly one section, however fast the swipe. Native
  // momentum would otherwise carry visitors past several sections at once.
  let touch = null;
  addEventListener('touchstart', event => {
    if (event.touches.length !== 1 || event.target.closest?.('dialog, .menu:not([hidden]), input, textarea, select')) { touch = null; return; }
    touch = {x: event.touches[0].clientX, y: event.touches[0].clientY, t: performance.now(), inner: null, decided: false, paging: false};
  }, {passive: true});
  addEventListener('touchmove', event => {
    if (!touch || event.touches.length !== 1) { touch = null; return; }
    const dx = event.touches[0].clientX - touch.x, dy = event.touches[0].clientY - touch.y;
    if (!touch.decided) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      touch.decided = true;
      // Horizontal gestures and inner scrollers keep their native behaviour.
      touch.paging = Math.abs(dy) > Math.abs(dx) && !innerCanScroll(event.target, -dy) && !freeScroll(-Math.sign(dy));
      if (!touch.paging && Math.abs(dy) > Math.abs(dx)) freeActive = true;
    }
    if (touch.paging && event.cancelable) event.preventDefault();
  }, {passive: false});
  addEventListener('touchend', event => {
    const start = touch; touch = null;
    if (!start?.paging) return;
    const end = event.changedTouches[0];
    const dy = start.y - end.clientY, dt = performance.now() - start.t;
    if (Math.abs(dy) > 40 || (Math.abs(dy) > 12 && Math.abs(dy) / dt > .35)) page(Math.sign(dy));
  }, {passive: true});
  addEventListener('touchcancel', () => { touch = null; }, {passive: true});

  let wheelLock = false, wheelQuiet = 0, wheelSum = 0;
  addEventListener('wheel', event => {
    if (event.ctrlKey || event.defaultPrevented || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    if (event.target.closest?.('dialog')) return;
    if (innerCanScroll(event.target, event.deltaY)) return;
    if (!wheelLock && freeScroll(Math.sign(event.deltaY))) { freeActive = true; return; }
    event.preventDefault();
    clearTimeout(wheelQuiet);
    wheelQuiet = setTimeout(() => { wheelSum = 0; wheelLock = false; }, 220);
    if (wheelLock) return;
    wheelSum += event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
    if (Math.abs(wheelSum) < 24) return;
    const dir = Math.sign(wheelSum);
    wheelSum = 0; wheelLock = true;
    page(dir);
  }, {passive: false});

  scrollCue?.addEventListener('click', () => {
    const y = scrollY, next = snapTargets().find(t => t > y + 4);
    if (next !== undefined) scrollTo({top: next, behavior: reduced.matches ? 'instant' : 'smooth'});
  });

  // Anchors name the visible content; in the scroll story they lead to its step.
  const anchorStep = id => steps.findIndex(step => step.dataset.anchor === id);
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[href^="#"]');
    if (!link) return;
    const index = anchorStep(link.getAttribute('href').slice(1));
    if (index < 0) return;
    event.preventDefault();
    history.pushState(null, '', link.getAttribute('href'));
    scrollToStep(index);
  });

  // ---- Dialogs (each optional, so a missing element never stops the story) ----
  try {
    const mapDialog = document.querySelector('.map-zoom-dialog');
    const mapOpen = document.querySelector('.map-zoom-open');
    const mapClose = document.querySelector('.map-zoom-close');
    if (mapDialog && mapOpen) {
      mapOpen.addEventListener('click', () => {
        const source = document.querySelector('.route-panel[data-panel="3"] .route-map');
        const canvas = mapDialog.querySelector('.map-zoom-canvas');
        canvas.replaceChildren(...[...source.children].filter(el => el.matches('svg,img')).map(el => el.cloneNode(true)));
        canvas.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
        if (typeof mapDialog.showModal === 'function') mapDialog.showModal();
      });
      mapClose?.addEventListener('click', () => mapDialog.close());
      mapDialog.addEventListener('click', event => { if (event.target === mapDialog) mapDialog.close(); });
    }
  } catch (error) { console.warn('Kartenansicht:', error); }

  try {
    const routeLink = document.querySelector('#route-planen');
    const routeDialog = document.querySelector('.route-dialog');
    if (routeLink && routeDialog) {
      const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const android = /Android/i.test(navigator.userAgent);
      const apple = routeDialog.querySelector('.route-apple'), device = routeDialog.querySelector('.route-device');
      if (apple) apple.hidden = !ios;
      if (device) device.hidden = !android;
      routeLink.addEventListener('click', event => {
        if ((ios || android || matchMedia('(max-width:700px)').matches) && typeof routeDialog.showModal === 'function') {
          event.preventDefault();
          routeDialog.showModal();
        }
      });
      routeDialog.querySelector('.route-dialog-close')?.addEventListener('click', () => routeDialog.close());
      routeDialog.addEventListener('click', event => { if (event.target === routeDialog) routeDialog.close(); });
      routeDialog.querySelectorAll('.route-choice').forEach(link => link.addEventListener('click', () => routeDialog.close()));
    }
  } catch (error) { console.warn('Routenplanung:', error); }

  measure();
  if (isReload) scrollTo(0, 0);
  else if (location.hash) {
    const index = anchorStep(location.hash.slice(1));
    if (index >= 0) { const go = () => { measure(); scrollToStep(index, 'instant'); }; requestAnimationFrame(go); addEventListener('load', go, {once: true}); }
  }
  addEventListener('hashchange', () => { const index = anchorStep(location.hash.slice(1)); if (index >= 0) scrollToStep(index); });
  addEventListener('scroll', queue, {passive: true});
  addEventListener('resize', () => { measure(); queue(); });
  addEventListener('load', () => { measure(); queue(); if (isReload) scrollTo(0, 0); });
  new ResizeObserver(() => { measure(); queue(); }).observe(document.body);
  reduced.addEventListener?.('change', queue);
  // Load the cabinet frames once the page is idle, even before scrolling.
  (window.requestIdleCallback || (fn => setTimeout(fn, 2500)))(() => sequence.load(), {timeout: 4000});
  update();
})();
