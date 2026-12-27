// Symmetric recursive filtering on the original camera depth. Adjacent steps
// of one or two 8-bit levels pass freely, even if object remapping will later
// expand them into large steps. Mask boundaries and large jumps stop the filter.
export function smoothDepth(input, labels, w, h, strength) {
  if (!strength) return input;
  const result = input.slice();
  const weights = new Float32Array(input.length);
  const radius = Math.max(1, Math.max(w, h) / 1024) * (0.65 + 9 * strength);
  const scales = [radius * 0.85, radius * 0.42, radius * 0.21];
  for (const step of [1, w]) {
    const length = step === 1 ? w : h;
    for (let i = step; i < input.length; i++) {
      const prev = i - step;
      if ((step === 1 && i % w === 0) || (labels && labels[i] !== labels[prev])) {
        weights[i] = 0;
        continue;
      }
      const jump = Math.abs(input[i] - input[prev]) * 255;
      const edge = Math.min(1, Math.max(0, (jump - 2) / (7 + strength * 9)));
      weights[i] = (1 - edge * edge) ** 2;
    }
    for (const scale of scales) {
      const decay = Math.exp(-Math.SQRT2 / scale);
      for (let line = 0; line < (step === 1 ? h : w); line++) {
        const start = step === 1 ? line * w : line;
        const end = start + (length - 1) * step;
        for (let i = start + step; i <= end; i += step)
          result[i] += decay * weights[i] * (result[i - step] - result[i]);
        for (let i = end - step; i >= start; i -= step)
          result[i] += decay * weights[i + step] * (result[i + step] - result[i]);
      }
    }
  }
  // Fade in continuously near zero. The result remains floating point
  // through normalization, mesh construction and binary STL export.
  const blend = Math.min(1, 4 * strength);
  if (blend < 1)
    for (let i = 0; i < result.length; i++) result[i] = input[i] + blend * (result[i] - input[i]);
  return result;
}
