import { segmentMask } from './mask.js';

export function labelObjects(mask, w, h) {
  const regions = mask.channels === 1 ? mask.data : segmentMask(mask.data, mask.width, mask.height);
  if (mask.width === w && mask.height === h) return regions;
  const colors = new Int32Array(w * h);
  for (let y = 0, i = 0; y < h; y++) {
    const row = Math.round((y * (mask.height - 1)) / (h - 1)) * mask.width;
    for (let x = 0; x < w; x++, i++) {
      colors[i] = regions[row + Math.round((x * (mask.width - 1)) / (w - 1))];
    }
  }
  return colors;
}

// Round ridges in the distance field where several outline segments are
// equally near. Relax squared height inside the region with its rim pinned
// to zero, then restore the peak. The square root keeps the steep shoulder.
function roundProfile(points, count, distances, w, radius, values) {
  const k = Math.min(64, (radius * 0.18) ** 2);
  const divisor = 1 + 4 * k;
  const passes = Math.min(40, Math.ceil(5 * Math.sqrt(k)));
  for (let n = 0; n < count; n++) {
    const i = points[n],
      t = distances[i] / radius;
    values[i] = t * (2 - t);
  }
  for (let pass = 0; pass < 2 * passes; pass++) {
    for (let n = 0; n < count; n++) {
      // Red-black updates keep mirrored shapes symmetric.
      const i = points[n];
      if (!distances[i] || (((i % w) + Math.floor(i / w)) & 1) !== (pass & 1)) continue;
      const t = distances[i] / radius;
      const neighbors = values[i - 1] + values[i + 1] + values[i - w] + values[i + w];
      values[i] = (t * (2 - t) + k * neighbors) / divisor;
    }
  }
  let peak = 0;
  for (let n = 0; n < count; n++) peak = Math.max(peak, values[points[n]]);
  return peak;
}

// Exact squared Euclidean distance to the closest outline pixel. Horizontal
// nearest points first, then the lower envelope of parabolas in each column.
function edgeDistances(colors, w, h) {
  const d = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const start = y * w;
    let last = 0;
    for (let x = 0; x < w; x++) {
      const i = start + x,
        c = colors[i];
      if (
        !c ||
        !x ||
        x === w - 1 ||
        c !== colors[i - 1] ||
        c !== colors[i + 1] ||
        c !== colors[i - w] ||
        c !== colors[i + w]
      )
        last = x;
      d[i] = (x - last) ** 2;
    }
    last = w - 1;
    for (let x = w - 1; x >= 0; x--) {
      const i = start + x;
      if (d[i] === 0) last = x;
      d[i] = Math.min(d[i], (last - x) ** 2);
    }
  }
  const sites = new Int32Array(h),
    cuts = new Float64Array(h),
    column = new Float32Array(h);
  for (let x = 0; x < w; x++) {
    let k = 0;
    sites[0] = 0;
    cuts[0] = -Infinity;
    column[0] = d[x];
    for (let y = 1; y < h; y++) {
      column[y] = d[x + y * w];
      let cut;
      while (true) {
        const p = sites[k];
        cut = (column[y] + y * y - column[p] - p * p) / (2 * (y - p));
        if (cut > cuts[k]) break;
        k--;
      }
      sites[++k] = y;
      cuts[k] = cut;
    }
    let active = 0;
    for (let y = 0; y < h; y++) {
      while (active < k && cuts[active + 1] <= y) active++;
      const p = sites[active];
      d[x + y * w] = Math.sqrt(column[p] + (p - y) ** 2);
    }
  }
  return d;
}

const clamp = (n) => Math.max(0, Math.min(1, n));

export function remapObjects(input, colors, w, h, profile, stagger) {
  if (![profile, stagger].every((v) => Number.isFinite(v) && v >= 0 && v <= 1))
    throw new Error('Invalid object settings.');
  const distances = edgeDistances(colors, w, h);
  const heights = new Float32Array(w * h);
  const labels = new Uint32Array(w * h);
  const queue = new Uint32Array(w * h);
  const bins = 4095;
  const histogram = new Uint32Array(bins + 1);
  const levels = [0];
  let lowest = 1,
    highest = 0;
  for (let start = 0; start < colors.length; start++) {
    const color = colors[start];
    if (!color || labels[start]) continue;
    const id = levels.length;
    let count = 0;
    function enqueue(i) {
      if (colors[i] !== color || labels[i]) return;
      labels[i] = id;
      queue[count++] = i;
    }
    enqueue(start);
    let radius = 0,
      minX = w,
      maxX = 0,
      minY = h,
      maxY = 0;
    for (let k = 0; k < count; k++) {
      const i = queue[k],
        x = i % w,
        y = Math.floor(i / w);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      radius = Math.max(radius, distances[i]);
      if (x) enqueue(i - 1);
      if (x < w - 1) enqueue(i + 1);
      enqueue(i - w);
      enqueue(i + w);
    }
    // Thin fragments have no interior. Avoid turning them into spikes.
    if (!radius) {
      levels.push(null);
      continue;
    }
    histogram.fill(0);
    for (let k = 0; k < count; k++) histogram[Math.round(input[queue[k]] * bins)]++;
    function percentile(fraction) {
      let remaining = Math.ceil(count * fraction);
      for (let j = 0; j <= bins; j++) if ((remaining -= histogram[j]) <= 0) return j / bins;
      return 1;
    }
    // A few mismatched pixels must not determine a whole object's depth range.
    const low = percentile(0.01),
      high = percentile(0.99);
    const level = (low + high) / 2;
    levels.push(level);
    if (count >= 4) {
      lowest = Math.min(lowest, level);
      highest = Math.max(highest, level);
    }
    const dx = maxX - minX,
      dy = maxY - minY;
    // A straight tube seen side-on has flat cut ends. Its cross-section
    // depends only on the short axis, even at the ends.
    const tube = count >= 0.985 * (dx + 1) * (dy + 1) && Math.max(dx, dy) > 1.25 * Math.min(dx, dy);
    // A fitted ellipse avoids radial ridges from individual staircase pixels.
    // Reject it if any outline point deviates by more than two samples.
    const rx = dx / 2,
      ry = dy / 2;
    const radial = (i) => Math.hypot(((i % w) - minX) / rx - 1, (Math.floor(i / w) - minY) / ry - 1);
    let ellipse = Math.min(rx, ry) >= 6 && Math.abs(count / (dx + 1) / (dy + 1) - Math.PI / 4) < 0.04;
    for (let k = 0; ellipse && k < count; k++) {
      const i = queue[k];
      if (distances[i] === 0 && Math.abs(radial(i) - 1) * Math.min(rx, ry) > 2) ellipse = false;
    }
    const curved = profile > 0 && !ellipse && !tube;
    const peak = curved ? roundProfile(queue, count, distances, w, radius, heights) : 1;
    for (let k = 0; k < count; k++) {
      const i = queue[k];
      const local = high > low ? clamp((input[i] - low) / (high - low)) : input[i];
      if (!profile) {
        heights[i] = local;
        continue;
      }
      let t = ellipse ? clamp(1 - radial(i)) : distances[i] / radius;
      if (tube) {
        const offset = dx > dy ? Math.floor(i / w) - minY : (i % w) - minX;
        const span = Math.min(dx, dy);
        t = Math.min(offset, span - offset) / Math.floor(span / 2);
      }
      // t = 0 on the rim, 1 on the ridge. An elliptical section has
      // vertical tangent at the rim and horizontal tangent at the crest.
      const arc = Math.sqrt(curved ? heights[i] / peak : t * (2 - t));
      heights[i] = local + profile * (arc - local);
    }
  }
  // Divide one fixed height budget between local shape and depth offsets.
  // Very small differences in estimated layer depth should stay small.
  if (stagger && highest > lowest) {
    const gap = Math.min(1, (highest - lowest) / 0.15) * stagger;
    for (let i = 0; i < heights.length; i++)
      if (labels[i] && levels[labels[i]] !== null) {
        const offset = clamp((levels[labels[i]] - lowest) / (highest - lowest));
        heights[i] = (1 - gap) * heights[i] + gap * offset;
      }
  }
  return { heights, labels };
}
