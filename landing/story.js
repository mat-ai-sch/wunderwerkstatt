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
  const round = (value, digits = 3) => { const f = 10 ** digits; return Math.round(value * f) / f; };
  if (!stage || !steps.length || !panels.length) return;

  // Fallback first: without this class every panel stays visible as a normal page.
  root.classList.add('story-js', 'story-ready');

  // Reloading always starts at the header, never at the last scroll position.
  const navigation = performance.getEntriesByType?.('navigation')[0];
  const isReload = navigation?.type === 'reload';
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  // ---------------------------------------------------------------------------
  // Free scrolling: the page scrolls natively (wheel, touch, keyboard, scrollbar).
  // Nothing here intercepts input events or jumps between sections. The scenes
  // (drive, walk, cabinet) are driven by the scroll position only.
  // ---------------------------------------------------------------------------
  const CAR_TURN_WINDOW = 55;   // SVG units over which the car's heading is smoothed at the path corner (0 = as before)
  const CAR_SAMPLES = 480, WALK_SAMPLES = 360;

  let current = -1, pending = false, lastTime = 0, atStart = null;
  let tops = [], heights = [], targets = [];

  // Smoothed progress per scene, so wheel steps and fast swipes never jump.
  const eased = {3: null, 4: null, 5: null};

  const marginOf = el => parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
  // Everything that needs layout is measured here, once per resize, never per frame.
  function measure() {
    const y = scrollY;
    tops = steps.map(step => step.getBoundingClientRect().top + y);
    heights = steps.map(step => step.offsetHeight);
    targets = steps.map((step, i) => Math.max(0, Math.round(tops[i] - marginOf(step))));
    readBoxes();
    sequence.resize();
  }
  const stepTarget = index => targets[index];
  const sceneSteps = [3, 4];
  const sceneSpan = index => Math.max(1, heights[index] - innerHeight * .6);
  function activeStep(center) {
    for (let i = 0; i < steps.length; i++) if (center < tops[i] + heights[i]) return i;
    return steps.length - 1;
  }

  // ---- Paths sampled once; moved with the `translate` property (compositor), not left/top (layout) ----
  // Positioned with left/top in percent: the figure's sprite layers (clip-path) are
  // repainted reliably in every browser, and no measured box size is needed.
  const canTranslate = false;
  function buildTrack(path, samples, turnWindow) {
    const length = path.getTotalLength();
    const xs = new Float32Array(samples + 1), ys = new Float32Array(samples + 1), heading = new Float32Array(samples + 1);
    for (let i = 0; i <= samples; i++) { const p = path.getPointAtLength(length * i / samples); xs[i] = p.x; ys[i] = p.y; }
    const k = Math.max(1, Math.round(turnWindow / (length / samples)));
    for (let i = 0; i <= samples; i++) {
      // The window shrinks towards both ends, so start and end keep their exact tangent.
      const w = Math.max(1, Math.min(k, i, samples - i));
      const a = Math.max(0, i - w), b = Math.min(samples, i + w);
      let angle = Math.atan2(ys[b] - ys[a], xs[b] - xs[a]);
      if (i > 0) { while (angle - heading[i - 1] > Math.PI) angle -= 2 * Math.PI; while (angle - heading[i - 1] < -Math.PI) angle += 2 * Math.PI; }
      heading[i] = angle;
    }
    return {xs, ys, heading, samples};
  }
  const pt = {x: 0, y: 0, angle: 0};
  function sample(track, t) {
    const f = clamp(t) * track.samples, i = Math.min(track.samples - 1, Math.floor(f)), u = f - i;
    pt.x = track.xs[i] + (track.xs[i + 1] - track.xs[i]) * u;
    pt.y = track.ys[i] + (track.ys[i + 1] - track.ys[i]) * u;
    pt.angle = (track.heading[i] + (track.heading[i + 1] - track.heading[i]) * u) * 180 / Math.PI;
    return pt;
  }
  let carTrack = null, walkTrack = null;
  const carBox = {el: null, w: 0, h: 0}, walkBox = {el: null, w: 0, h: 0};
  let carState = {x: 0, y: 0, angle: 0};
  function readBoxes() {
    carBox.el = car && (car.offsetParent || car.parentElement);
    walkBox.el = walker && (walker.offsetParent || walker.parentElement);
    if (carBox.el) { carBox.w = carBox.el.clientWidth; carBox.h = carBox.el.clientHeight; }
    if (walkBox.el) { walkBox.w = walkBox.el.clientWidth; walkBox.h = walkBox.el.clientHeight; }
  }

  // Styles are only written when a value really changed.
  const written = new WeakMap();
  const cacheOf = el => { let c = written.get(el); if (!c) { c = {}; written.set(el, c); } return c; };
  const setVar = (el, name, value) => { const c = cacheOf(el); if (c[name] !== value) { c[name] = value; el.style.setProperty(name, value); } };
  const setStyle = (el, prop, value) => { const c = cacheOf(el); if (c[prop] !== value) { c[prop] = value; el.style[prop] = value; } };

  // The drive and the walk glide a little behind the scroll, so each swipe reads as calm motion.
  // With smooth scrolling (motion.js) the scroll itself already glides, so the scenes follow more closely.
  const lag = {3: 320, 4: 220, 5: 110}, lagSmooth = {3: 140, 4: 110, 5: 70};
  function follow(key, target, dt) {
    if (reduced.matches || eased[key] === null) { eased[key] = target; return target; }
    const tau = (root.classList.contains('ww-smooth') ? lagSmooth : lag)[key];
    eased[key] += (target - eased[key]) * (1 - Math.exp(-dt / tau));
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
    // Unchanged values are ignored; otherwise every frame outside the cabinet scene would probe the layout.
    return {load, resize, set(v) { v = clamp(v); if (v === value) return; value = v; draw(); }};
  })();

  function drawCar(t) {
    if (!carTrack) {
      carTrack = buildTrack(carPath, CAR_SAMPLES, CAR_TURN_WINDOW);
      car.style.left = `${carTrack.xs[0] / 1163 * 100}%`;
      car.style.top = `${carTrack.ys[0] / 548 * 100}%`;
      readBoxes();
    }
    const p = sample(carTrack, t);
    const angle = round(p.angle + 90, 2);
    carState = {x: p.x / 1163 * 100, y: p.y / 548 * 100, angle};
    setStyle(car, 'transform', `translate(-50%,-55%) rotate(${angle}deg)`);
    if (canTranslate) setStyle(car, 'translate', `${round((p.x - carTrack.xs[0]) / 1163 * carBox.w, 2)}px ${round((p.y - carTrack.ys[0]) / 548 * carBox.h, 2)}px`);
    else { setStyle(car, 'left', `${carState.x}%`); setStyle(car, 'top', `${carState.y}%`); }
  }
  function drawWalker(t) {
    if (!walkTrack) {
      walkTrack = buildTrack(walkPath, WALK_SAMPLES, 1);
      walker.style.left = `${walkTrack.xs[0] / 760 * 100}%`;
      walker.style.top = `${walkTrack.ys[0] / 460 * 100}%`;
      readBoxes();
    }
    const p = sample(walkTrack, t);
    if (canTranslate) setStyle(walker, 'translate', `${round((p.x - walkTrack.xs[0]) / 760 * walkBox.w, 2)}px ${round((p.y - walkTrack.ys[0]) / 460 * walkBox.h, 2)}px`);
    else { setStyle(walker, 'left', `${p.x / 760 * 100}%`); setStyle(walker, 'top', `${p.y / 460 * 100}%`); }
  }

  function update() {
    pending = false;
    const now = performance.now();
    const dt = Math.min(64, Math.max(0, now - (lastTime || now)));
    lastTime = now;
    const y = scrollY;
    const center = y + innerHeight * .56;
    const best = activeStep(center);
    // Drive and walk start exactly at the section's resting position and are finished
    // (car parked, visitor at the door) before the last stop inside the section.
    const progress = sceneSteps.includes(best)
      ? clamp((y - stepTarget(best)) / sceneSpan(best))
      : clamp((center - tops[best]) / heights[best]);
    if (best !== current) {
      current = best;
      panels.forEach((panel, i) => panel.classList.toggle('is-active', i === best));
      document.dispatchEvent(new CustomEvent('ww:panel', {detail: {index: best, panel: panels[best]}}));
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
      if (best === 3 || best === 4) readBoxes();
    }
    const nearStart = best === 0 && y < innerHeight * .65;
    if (nearStart !== atStart) { atStart = nearStart; document.body.classList.toggle('story-at-start', nearStart); }
    if (best === 3 && car && carPath) {
      drawCar(reduced.matches ? 1 : follow(3, progress, dt));
    }
    if (best === 4 && walker && walkPath) {
      const walking = reduced.matches ? 1 : follow(4, progress, dt);
      drawWalker(walking);
      const gait = reduced.matches ? 0 : Math.sin(walking * Math.PI * 18) * Math.sin(walking * Math.PI);
      setVar(walker, '--gait', String(round(gait)));
      setVar(walker, '--bounce', `${round(-1.6 * Math.abs(gait))}px`);
      setVar(walker, '--lean', String(round(gait * .8)));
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
      setVar(visitor, '--arrival', String(round(arrival)));
      setVar(visitor, '--gait', String(round(gait)));
      setVar(visitor, '--lift-left', String(round(Math.max(0, gait))));
      setVar(visitor, '--lift-right', String(round(Math.max(0, -gait))));
      setVar(visitor, '--bounce', `${round(-2.5 * Math.abs(gait))}px`);
      setVar(visitor, '--lean', String(round(gait * .8 + reach * 1.2)));
      setVar(visitor, '--reach', String(round(reach)));
      setVar(visitor, '--nod', String(round(nod)));
      setVar(visitor, '--visitor-opacity', '1');
      const walking = arrival < .98 && !reduced.matches;
      if (walking !== cacheOf(visitor).walking) { cacheOf(visitor).walking = walking; visitor.classList.toggle('walking', walking); }
      sequence.set(opening);
    } else {
      sequence.set(0);
    }
  }
  function queue() { if (!pending) { pending = true; requestAnimationFrame(update); } }

  // ---- Stops used by the "next" button only (scrolling itself is never snapped) ----
  const behavior = () => reduced.matches ? 'instant' : 'smooth';
  // Smooth scrolling (motion.js), if active, glides there; otherwise the browser scrolls.
  function glideTo(top, how) {
    if (window.wwScrollTo && how !== 'instant') window.wwScrollTo(top);
    else if (window.wwScrollTo) window.wwScrollTo(top, true);
    else scrollTo({top, behavior: how || behavior()});
  }
  function scrollToStep(index, how) {
    if (!steps[index]) return;
    glideTo(stepTarget(index), how);
  }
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
      if (start - intro < 40 && end - intro < 40) start = end = intro;
    }
    return {intro, form: start, end};
  }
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
  // Shared with motion.js, which glides to the nearest stop after a gesture ends.
  window.wwStops = () => ({targets: snapTargets(), zone: contactZone()});
  scrollCue?.addEventListener('click', () => {
    const y = scrollY, next = snapTargets().find(t => t > y + 4);
    if (next !== undefined) glideTo(next);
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
        // The enlarged map has another size, so its car is placed by percentages again.
        const copy = canvas.querySelector('.cabrio');
        if (copy && carTrack) copy.style.cssText = `left:${carState.x}%;top:${carState.y}%;transform:translate(-50%,-55%) rotate(${carState.angle}deg)`;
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

  // ---- Start ----
  measure();
  if (isReload) scrollTo(0, 0);
  else if (location.hash) {
    const index = anchorStep(location.hash.slice(1));
    if (index >= 0) { const go = () => { measure(); scrollToStep(index, 'instant'); }; requestAnimationFrame(go); addEventListener('load', go, {once: true}); }
  }
  addEventListener('hashchange', () => { const index = anchorStep(location.hash.slice(1)); if (index >= 0) scrollToStep(index); });
  addEventListener('scroll', queue, {passive: true});
  let measuring = 0;
  const remeasure = () => { if (measuring) return; measuring = requestAnimationFrame(() => { measuring = 0; measure(); queue(); }); };
  addEventListener('resize', remeasure);
  addEventListener('load', () => { remeasure(); if (isReload) scrollTo(0, 0); });
  new ResizeObserver(remeasure).observe(document.body);
  document.fonts?.ready.then(remeasure);
  reduced.addEventListener?.('change', queue);
  // Load the cabinet frames once the page is idle, even before scrolling.
  const idle = window.requestIdleCallback || (fn => setTimeout(fn, 2500));
  idle(() => sequence.load(), {timeout: 4000});
  // Sample the drive and walk paths ahead of time, so entering those scenes never stalls a frame.
  idle(() => { if (car && carPath && !carTrack) carTrack = buildTrack(carPath, CAR_SAMPLES, CAR_TURN_WINDOW); }, {timeout: 3000});
  idle(() => { if (walker && walkPath && !walkTrack) walkTrack = buildTrack(walkPath, WALK_SAMPLES, 1); }, {timeout: 3500});
  update();
})();
