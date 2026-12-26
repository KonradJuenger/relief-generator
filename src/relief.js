// Grid rows run from the top of an image toward -Y in the printed part.
export function sample(data, w, h, x, y, channels = 1, channel = 0) {
  const x0 = Math.floor(x),
    y0 = Math.floor(y);
  const x1 = Math.min(w - 1, x0 + 1),
    y1 = Math.min(h - 1, y0 + 1);
  const fx = x - x0,
    fy = y - y0;
  const a = (y0 * w + x0) * channels + channel;
  const b = (y0 * w + x1) * channels + channel;
  const c = (y1 * w + x0) * channels + channel;
  const d = (y1 * w + x1) * channels + channel;
  return (data[a] * (1 - fx) + data[b] * fx) * (1 - fy) + (data[c] * (1 - fx) + data[d] * fx) * fy;
}

function read(map, x, y, w, h, channel = 0) {
  return sample(
    map.data,
    map.width,
    map.height,
    (x * (map.width - 1)) / (w - 1),
    (y * (map.height - 1)) / (h - 1),
    map.channels,
    channel,
  );
}

function integrate(maps, settings, w, h) {
  const { depth, normal } = maps;
  const field = new Float32Array(w * h);
  const active = normal && (!depth || settings.mix > 0);
  const sx = active && new Float32Array(w * h);
  const sy = active && new Float32Array(w * h);
  const dx = settings.width / (w - 1),
    dy = settings.height / (h - 1);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      if (depth) field[i] = read(depth, x, y, w, h);
      if (!active) continue;
      const nz = Math.max(0.08, read(normal, x, y, w, h, 2) * 2 - 1);
      const slope = (channel) => {
        const value = read(normal, x, y, w, h, channel);
        // Treat both central 8-bit codes as a flat tangent.
        return Math.abs(value - 0.5) <= 0.5 / 255 + 1e-7 ? 0 : (2 * value - 1) / nz;
      };
      sx[i] = (-slope(0) * dx) / settings.depth;
      sy[i] = (slope(1) * (settings.flipGreen ? -1 : 1) * dy) / settings.depth;
    }
  }
  if (!active) return field;

  // Minimize squared edge-slope errors. A position constraint anchors paired
  // maps to depth at long wavelengths. Free edges avoid a periodic seam.
  const length = Math.min(settings.width, settings.height) * 0.035;
  const anchor = depth ? 1 / (length * length) : 0;
  const wx = 1 / (dx * dx),
    wy = 1 / (dy * dy);
  const rhs = new Float32Array(field.length);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      rhs[i] += anchor * field[i];
      if (x + 1 < w) {
        const edge = (sx[i] + sx[i + 1]) * 0.5 * wx;
        rhs[i] -= edge;
        rhs[i + 1] += edge;
      }
      if (y + 1 < h) {
        const edge = (sy[i] + sy[i + w]) * 0.5 * wy;
        rhs[i] -= edge;
        rhs[i + w] += edge;
      }
    }
  }
  const solution = new Float32Array(field.length);
  if (Math.max(w, h) > 24) {
    const cw = Math.max(2, Math.ceil(w / 2)),
      ch = Math.max(2, Math.ceil(h / 2));
    const coarse = integrate(maps, { ...settings, mix: 1 }, cw, ch);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        solution[y * w + x] = sample(
          coarse,
          cw,
          ch,
          (x * (cw - 1)) / (w - 1),
          (y * (ch - 1)) / (h - 1),
        );
      }
  } else {
    solution.set(field);
  }
  const sweeps = Math.max(w, h) <= 24 ? 100 : 32;
  for (let pass = 0; pass < sweeps; pass++) {
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        let sum = rhs[i],
          weight = anchor;
        if (x > 0) {
          sum += wx * solution[i - 1];
          weight += wx;
        }
        if (x + 1 < w) {
          sum += wx * solution[i + 1];
          weight += wx;
        }
        if (y > 0) {
          sum += wy * solution[i - w];
          weight += wy;
        }
        if (y + 1 < h) {
          sum += wy * solution[i + w];
          weight += wy;
        }
        solution[i] += 1.65 * (sum / weight - solution[i]);
      }
    }
  }
  if (depth && settings.mix < 1) {
    for (let i = 0; i < field.length; i++)
      solution[i] = field[i] + settings.mix * (solution[i] - field[i]);
  }
  return solution;
}

export function buildRelief(maps, settings) {
  const { width, height, depth, base, resolution, negative } = settings;
  if (!maps.depth && !maps.normal) throw new Error('Add a depth map or normal map.');
  if (
    ![width, height, depth, base].every((v) => Number.isFinite(v) && v > 0) ||
    !Number.isInteger(resolution) ||
    resolution < 2 ||
    resolution > 1024
  )
    throw new Error('Invalid mesh dimensions.');
  const largest = Math.max(width, height);
  const w = Math.max(2, Math.round(((resolution - 1) * width) / largest) + 1);
  const h = Math.max(2, Math.round(((resolution - 1) * height) / largest) + 1);
  const field = integrate(maps, settings, w, h);
  let min = 0,
    span = 1;
  if (!maps.depth) {
    min = Infinity;
    let max = -Infinity;
    for (const z of field) {
      min = Math.min(min, z);
      max = Math.max(max, z);
    }
    span = max - min || 1;
  }
  const ring = [];
  for (let y = 0; y < h; y++) ring.push(y * w);
  for (let x = 1; x < w; x++) ring.push((h - 1) * w + x);
  for (let y = h - 2; y >= 0; y--) ring.push(y * w + w - 1);
  for (let x = w - 2; x > 0; x--) ring.push(x);
  const n = w * h,
    center = n + ring.length;
  const positions = new Float32Array((center + 1) * 3);
  const indices = new Uint32Array(((w - 1) * (h - 1) * 2 + ring.length * 3) * 3);
  let peak = 0,
    at = 0;
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const source = settings.mirror ? y * w + (w - 1 - x) : i;
      const t = Math.max(0, Math.min(1, (field[source] - min) / span));
      const z = base + depth * (negative ? 1 - t : t);
      positions[i * 3] = width * (x / (w - 1) - 0.5);
      positions[i * 3 + 1] = height * (0.5 - y / (h - 1));
      positions[i * 3 + 2] = z;
      peak = Math.max(peak, z);
      if (x + 1 < w && y + 1 < h) {
        indices.set([i, i + w, i + 1, i + 1, i + w, i + w + 1], at);
        at += 6;
      }
    }
  }
  const surfaceCount = at;
  ring.forEach((v, k) => {
    const next = (k + 1) % ring.length;
    positions[(n + k) * 3] = positions[v * 3];
    positions[(n + k) * 3 + 1] = positions[v * 3 + 1];
    indices.set([v, n + k, n + next, v, n + next, ring[next], center, n + next, n + k], at);
    at += 9;
  });
  return { positions, indices, surfaceCount, width, height, peak, w, h };
}

export function binarySTL({ positions, indices }) {
  const count = indices.length / 3;
  const buffer = new ArrayBuffer(84 + 50 * count);
  const view = new DataView(buffer);
  new Uint8Array(buffer).set(new TextEncoder().encode('Stratum relief | millimetres'));
  view.setUint32(80, count, true);
  let cursor = 84;
  function float(value) {
    view.setFloat32(cursor, value, true);
    cursor += 4;
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i],
      b = 3 * indices[i + 1],
      c = 3 * indices[i + 2];
    const ux = positions[b] - positions[a],
      uy = positions[b + 1] - positions[a + 1],
      uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a],
      vy = positions[c + 1] - positions[a + 1],
      vz = positions[c + 2] - positions[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz);
    float(nx / length);
    float(ny / length);
    float(nz / length);
    for (const v of [a, b, c]) {
      float(positions[v]);
      float(positions[v + 1]);
      float(positions[v + 2]);
    }
    cursor += 2;
  }
  return buffer;
}
