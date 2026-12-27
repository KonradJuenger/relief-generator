// Identify connected flat fills before resizing. JPEG edge pixels often contain
// mixtures of two fills. Start in uniform interiors, then assign those pixels
// to the most similar adjacent region instead of inventing new object IDs.
export function segmentMask(rgb, w, h, lossy = false) {
  const size = w * h,
    ids = new Int32Array(size),
    queue = new Uint32Array(size);
  const tolerance = lossy ? 28 / 255 : 1 / 510;
  const black = lossy ? 24 / 255 : 1 / 510;
  const distance = (a, b) =>
    Math.max(
      Math.abs(rgb[3 * a] - rgb[3 * b]),
      Math.abs(rgb[3 * a + 1] - rgb[3 * b + 1]),
      Math.abs(rgb[3 * a + 2] - rgb[3 * b + 2]),
    );
  const seeds = [0];
  const matches = (i, j) => distance(i, j) <= tolerance;
  for (let i = 0; i < size; i++) {
    if (
      lossy &&
      ((i % w && !matches(i, i - 1)) ||
        (i % w < w - 1 && !matches(i, i + 1)) ||
        (i >= w && !matches(i, i - w)) ||
        (i < size - w && !matches(i, i + w)))
    )
      ids[i] = -1;
  }
  for (let seed = 0; seed < size; seed++) {
    if (ids[seed]) continue;
    let count = 0;
    const id = seeds.length;
    function add(i) {
      if (ids[i] === 0 && matches(i, seed)) {
        ids[i] = id;
        queue[count++] = i;
      }
    }
    add(seed);
    for (let k = 0; k < count; k++) {
      const i = queue[k];
      if (i % w) add(i - 1);
      if (i % w < w - 1) add(i + 1);
      add(i - w);
      add(i + w);
    }
    if (lossy && count < Math.min(8, size)) {
      for (let k = 0; k < count; k++) ids[queue[k]] = -1;
    } else seeds.push(seed);
  }
  if (!lossy) {
    for (let i = 0; i < size; i++) {
      const p = 3 * seeds[ids[i]];
      if (Math.max(rgb[p], rgb[p + 1], rgb[p + 2]) <= black) ids[i] = 0;
    }
    return ids;
  }
  if (seeds.length === 1) return segmentMask(rgb, w, h, false);
  // Grow one pixel at a time from the unambiguous regions.
  let tail = 0;
  function schedule(i) {
    if (ids[i] === -1) {
      ids[i] = -2;
      queue[tail++] = i;
    }
  }
  function expand(i) {
    if (i % w) schedule(i - 1);
    if (i % w < w - 1) schedule(i + 1);
    schedule(i - w);
    schedule(i + w);
  }
  for (let i = 0; i < size; i++) if (ids[i] > 0) expand(i);
  for (let k = 0; k < tail; k++) {
    const i = queue[k];
    let best = Infinity;
    function consider(j) {
      if (ids[j] > 0) {
        const diff = distance(i, seeds[ids[j]]);
        if (diff < best) {
          best = diff;
          ids[i] = ids[j];
        }
      }
    }
    if (i % w) consider(i - 1);
    if (i % w < w - 1) consider(i + 1);
    consider(i - w);
    consider(i + w);
    expand(i);
  }
  // JPEG ringing can break one solid area into multiple cores. Join
  // neighbouring cores only if their mean interior colours agree.
  const n = seeds.length;
  const sums = new Float64Array(3 * n),
    counts = new Uint32Array(n);
  for (let i = 0; i < size; i++) {
    const region = ids[i];
    if (!matches(i, seeds[region])) continue;
    counts[region]++;
    for (let k = 0; k < 3; k++) sums[3 * region + k] += rgb[3 * i + k];
  }
  const roots = new Int32Array(n);
  for (let id = 1; id < n; id++) {
    const p = 3 * id;
    for (let k = 0; k < 3; k++) sums[p + k] /= counts[id];
    if (Math.max(sums[p], sums[p + 1], sums[p + 2]) > black) roots[id] = id;
  }
  function root(i) {
    while (i !== roots[i]) i = roots[i] = roots[roots[i]];
    return i;
  }
  function join(a, b) {
    if (a === b) return;
    const x = root(a),
      y = root(b);
    if (!x || !y || x === y) return;
    for (let k = 0; k < 3; k++) if (Math.abs(sums[3 * x + k] - sums[3 * y + k]) > 0.13) return;
    if (counts[x] > counts[y]) roots[y] = x;
    else roots[x] = y;
  }
  for (let i = 0; i < size; i++) {
    if (i % w) join(ids[i], ids[i - 1]);
    if (i >= w) join(ids[i], ids[i - w]);
  }
  for (let i = 0; i < size; i++) ids[i] = root(ids[i]);
  return ids;
}

// Split a connected region along a hand-drawn stroke. Assign stroke pixels
// back to the two sides so there is no black gap in the printed surface.
export function splitRegion(ids, w, h, stroke) {
  const hits = new Map();
  for (const i of stroke) if (ids[i]) hits.set(ids[i], (hits.get(ids[i]) || 0) + 1);
  const id = [...hits].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!id) return null;
  const result = ids.slice();
  let next = 0;
  for (const v of ids) next = Math.max(next, v);
  for (const i of stroke) if (ids[i] === id) result[i] = -1;
  const queue = new Uint32Array(ids.length);
  let tail = 0,
    parts = 0;
  function flood(start, from) {
    for (let k = start; k < tail; k++) {
      const i = queue[k];
      function add(j) {
        if (result[j] === from) {
          result[j] = result[i];
          queue[tail++] = j;
        }
      }
      if (i % w) add(i - 1);
      if (i % w < w - 1) add(i + 1);
      if (i >= w) add(i - w);
      if (i < ids.length - w) add(i + w);
    }
  }
  for (let i = 0; i < w * h; i++)
    if (result[i] === id) {
      const start = tail;
      queue[tail++] = i;
      result[i] = ++next;
      flood(start, id);
      parts++;
    }
  if (parts < 2) return null;
  flood(0, -1);
  return result;
}

export function mergeRegions(ids, w, a, b) {
  if (!a || !b || a === b) return null;
  for (let i = 0; i < ids.length; i++) {
    if (ids[i] !== a) continue;
    if (
      (i % w && ids[i - 1] === b) ||
      (i % w < w - 1 && ids[i + 1] === b) ||
      ids[i - w] === b ||
      ids[i + w] === b
    )
      return ids.map((v) => (v === b ? a : v));
  }
  return null;
}
