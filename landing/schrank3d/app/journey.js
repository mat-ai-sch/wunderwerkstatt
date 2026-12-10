// Scroll positions use viewport-relative units. Holds give each object time in view.
export const boardStops = ['waldgefluester', 'adventsliebe', 'waldruhe'];
export const route = [
  'tree-small', 'tree-large', 'tischglanz-klein', 'tischglanz-gross',
  'wreath', 'hello-landglueck', 'winterzauber', 'ballerina',
  'candle', 'landlicht-gross', 'advent', 'vase', 'oh-tannenbaum', 'houses',
  'heart', 'keychain', 'feedback', 'sign', 'card', ...boardStops
];
export const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
export const ease = n => { n = clamp(n); return n * n * (3 - 2 * n); };
export const mix = (a, b, t) => a + (b - a) * t;
const holdDuration = .4;
const doorOpeningAt = 2.45;
export const replayAt = doorOpeningAt - .01;
const adventSweepDuration = .9;
const adventTreeIndex = route.indexOf('houses');
const boardStartIndex = route.indexOf(boardStops[0]);
const boardApproachDuration = .42;
export const stopAt = i => 4.5 + i * 1.1 + (i > adventTreeIndex ? adventSweepDuration : 0)
  + (i >= boardStartIndex ? boardApproachDuration : 0);
const blutenkreisHoldEnd = stopAt(route.indexOf('wreath')) + holdDuration;
const landglueckArrival = stopAt(route.indexOf('hello-landglueck'));
const adventSweepStart = stopAt(adventTreeIndex) + holdDuration / 2;
export const overviewAt = stopAt(route.length - 1) + 1.6;
export const endAt = overviewAt + 2;
const frames = [{ at: 3.75, id: null }];
route.forEach((id, i) => {
  const start = stopAt(i);
  const hold = i >= boardStartIndex ? .52 : holdDuration + (i === adventTreeIndex ? adventSweepDuration : 0);
  frames.push({ at: start, id }, { at: start + hold, id });
});
frames.push({ at: overviewAt, id: null }, { at: endAt, id: null });
export function timeline(p, reduced = false) {
  p = clamp(p, 0, endAt);
  const slide = ease((p - .3) / .65) * (1 - ease((p - 1.85) / .6));
  const intro = ease((p - .55) / .45) * (1 - ease((p - 1.8) / .4));
  const openness = ease((p - doorOpeningAt) / .8) * (1 - ease((p - overviewAt - .7) / .9));
  const wreathBlend = ease((p - blutenkreisHoldEnd) / (landglueckArrival - blutenkreisHoldEnd));
  const adventSweep = ease((p - adventSweepStart) / adventSweepDuration);
  let before = frames[0], after = frames[0];
  for (const frame of frames) {
    if (frame.at <= p) before = frame;
    if (frame.at >= p) { after = frame; break; }
  }
  const blend = before.at === after.at ? 1 : ease((p - before.at) / (after.at - before.at));
  const closest = (blend < .5 ? before : after).id;
  const movesAcrossBoard = before.id !== after.id && (boardStops.includes(before.id) || boardStops.includes(after.id));
  const focused = movesAcrossBoard ? null : closest;
  let phase = p < .55 ? 'start' : p < 2.2 ? 'intro' : p < 3.25 ? 'opening' : p < 3.85 ? 'overview' : p < overviewAt - .15 ? 'products' : p < overviewAt + .7 ? 'overview' : 'closing';
  if (p >= endAt - .2) phase = 'end';
  return { p, phase, slide: reduced ? Math.round(slide) : slide, intro, openness: reduced ? Math.round(openness) : openness,
    from: before.id, to: after.id, blend: reduced ? Math.round(blend) : blend,
    wreathBlend: reduced ? Math.round(wreathBlend) : wreathBlend,
    adventSweep: reduced ? Math.round(adventSweep) : adventSweep, focused, index: route.indexOf(closest ?? before.id) };
}
export function normalizeCart(value, ids) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([id, q]) => ids.includes(id) && Number.isInteger(q) && q > 0).map(([id, q]) => [id, clamp(q, 1, 99)]));
}
