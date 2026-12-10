// Samples exported from the editable Blender animation, in glTF axes.
// Scrolling in either direction evaluates the same pose without queued tweens.
export function sampledPose(motion, progress) {
  const at = Math.max(0, Math.min(1, progress)) * (motion.samples.length - 1);
  const left = Math.floor(at), right = Math.min(left + 1, motion.samples.length - 1), t = at - left;
  return Object.fromEntries(Object.keys(motion.axes).map(name => [name,
    motion.samples[left][name] * (1-t) + motion.samples[right][name] * t]));
}
