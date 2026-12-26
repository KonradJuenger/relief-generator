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

// Filter encoded vectors before dividing by Z so noisy grazing normals cannot
// dominate the reconstruction. Cache the filtered source across slider edits.
const filtered = new WeakMap();
function smoothNormals(map) {
  if (filtered.has(map)) return filtered.get(map);
  const { width, height, channels } = map;
  let input = map.data;
  for (const horizontal of [true, false]) {
    const output = new Float32Array(input.length);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        for (let k = -2; k <= 2; k++) {
          const xx = horizontal ? Math.max(0, Math.min(width - 1, x + k)) : x;
          const yy = horizontal ? y : Math.max(0, Math.min(height - 1, y + k));
          const weight = (k === 0 ? 6 : Math.abs(k) === 1 ? 4 : 1) / 16;
          for (let c = 0; c < 3; c++)
            output[(y * width + x) * channels + c] += weight * input[(yy * width + xx) * channels + c];
        }
      }
    input = output;
  }
  const result = { ...map, data: input };
  filtered.set(map, result);
  return result;
}

function integrate(normal, settings, w, h) {
  const sx = new Float32Array(w * h),
    sy = new Float32Array(w * h);
  const dx = settings.width / (w - 1),
    dy = settings.height / (h - 1);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      const nz = Math.max(0.15, read(normal, x, y, w, h, 2) * 2 - 1);
      const slope = (channel) => {
        const component = read(normal, x, y, w, h, channel) * 2 - 1;
        return Math.abs(component) <= 1 / 255 + 1e-6 ? 0 : component / nz;
      };
      sx[i] = -slope(0) * dx;
      sy[i] = slope(1) * dy * (settings.flipGreen ? -1 : 1);
    }
  return solveSlopes(sx, sy, dx, dy, w, h);
}

// Average slopes before each coarsening step. Sampling isolated source pixels
// at coarse levels would turn tiny normal-map errors into broad height changes.
function solveSlopes(sx, sy, dx, dy, w, h) {
  const wx = 1 / (dx * dx),
    wy = 1 / (dy * dy);
  const rhs = new Float32Array(w * h);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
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
  const solution = new Float32Array(w * h);
  if (Math.max(w, h) > 24) {
    const cw = Math.max(2, Math.ceil(w / 2)),
      ch = Math.max(2, Math.ceil(h / 2));
    const rx = (w - 1) / (cw - 1),
      ry = (h - 1) / (ch - 1);
    const coarseX = new Float32Array(cw * ch),
      coarseY = new Float32Array(cw * ch);
    for (let y = 0, i = 0; y < ch; y++)
      for (let x = 0; x < cw; x++, i++) {
        for (const oy of [-0.25, 0.25])
          for (const ox of [-0.25, 0.25]) {
            const px = Math.max(0, Math.min(w - 1, (x + ox) * rx));
            const py = Math.max(0, Math.min(h - 1, (y + oy) * ry));
            coarseX[i] += 0.25 * rx * sample(sx, w, h, px, py);
            coarseY[i] += 0.25 * ry * sample(sy, w, h, px, py);
          }
      }
    const coarse = solveSlopes(coarseX, coarseY, dx * rx, dy * ry, cw, ch);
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
  }
  const sweeps = Math.max(w, h) <= 24 ? 480 : 32;
  for (let pass = 0; pass < sweeps; pass++) {
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        let sum = rhs[i],
          weight = 0;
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
  return solution;
}

function objectRelief(depth, mask, w, h, strength) {
  const labels = new Uint8Array(w * h);
  const heights = new Float32Array(w * h);
  const counts = new Uint32Array(8);
  const histograms = Array.from({ length: 8 }, () => new Uint32Array(256));
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      const mx = Math.round((x * (mask.width - 1)) / (w - 1));
      const my = Math.round((y * (mask.height - 1)) / (h - 1));
      const pixel = (my * mask.width + mx) * 3;
      const label =
        (mask.data[pixel] >= 0.5 ? 4 : 0) +
        (mask.data[pixel + 1] >= 0.5 ? 2 : 0) +
        (mask.data[pixel + 2] >= 0.5 ? 1 : 0);
      const height = read(depth, x, y, w, h);
      labels[i] = label;
      heights[i] = height;
      counts[label]++;
      histograms[label][Math.round(height * 255)]++;
    }
  function percentile(label, fraction) {
    const target = Math.max(1, Math.ceil(counts[label] * fraction));
    let total = 0;
    for (let bin = 0; bin < 256; bin++) {
      total += histograms[label][bin];
      if (total >= target) return bin / 255;
    }
    return 0;
  }
  const bands = Array.from(counts, (_, label) => {
    const center = percentile(label, 0.5);
    const radius = Math.max(0.06, center - percentile(label, 0.05), percentile(label, 0.95) - center);
    return { center, radius, target: 0.32 + center * 0.36 };
  });
  if (strength > 0)
    for (let i = 0; i < heights.length; i++) {
      const label = labels[i];
      const { center, radius, target } = bands[label];
      const local = Math.max(-1, Math.min(1, (heights[i] - center) / radius));
      const compressed = label ? target + 0.24 * local : 0;
      heights[i] += strength * (compressed - heights[i]);
    }
  return { heights, labels };
}

function normalDetail(field, labels, w, h, x, y) {
  const i = y * w + x,
    label = labels[i];
  if (!label) return 0;
  const radius = Math.max(2, Math.round(Math.max(w, h) * 0.025));
  let total = 0;
  for (const [dx, dy] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ]) {
    const xx = Math.max(0, Math.min(w - 1, x + dx * radius));
    const yy = Math.max(0, Math.min(h - 1, y + dy * radius));
    const j = yy * w + xx;
    if (labels[j] !== label) return 0;
    total += field[j];
  }
  return field[i] - total / 4;
}

export function buildRelief(maps, settings) {
  const { width, height, depth, base, resolution, negative } = settings;
  if (!maps.depth && !maps.normal) throw new Error('Add a depth map or normal map.');
  if (
    ![width, height, depth, base].every((v) => Number.isFinite(v) && v > 0) ||
    !Number.isInteger(resolution) ||
    resolution < 2 ||
    resolution > 2048
  )
    throw new Error('Invalid mesh dimensions.');
  const largest = Math.max(width, height);
  const w = Math.max(2, Math.round(((resolution - 1) * width) / largest) + 1);
  const h = Math.max(2, Math.round(((resolution - 1) * height) / largest) + 1);
  const mix = maps.normal ? (maps.depth ? settings.mix : 1) : 0;
  const normalDepth = settings.normalDepth ?? depth;
  if (!Number.isFinite(mix) || mix < 0 || mix > 1 || !Number.isFinite(normalDepth) || normalDepth <= 0)
    throw new Error('Invalid map blend or height.');
  const field = mix > 0 ? integrate(smoothNormals(maps.normal), settings, w, h) : null;
  let min = Infinity,
    max = -Infinity;
  if (field)
    for (const v of field) {
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
  // Avoid stretching sub-quantization ripple across the entire stamp depth.
  const span = Math.max(max - min, largest * 0.0005);
  const objects =
    maps.object && maps.depth && objectRelief(maps.depth, maps.object, w, h, settings.compression ?? 0);
  const range = objects ? depth : (1 - mix) * depth + mix * normalDepth;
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
      const col = settings.mirror ? w - 1 - x : x;
      const imageHeight = mix < 1 ? read(maps.depth, col, y, w, h) * depth : 0;
      const normalHeight = field ? ((field[y * w + col] - min) / span) * normalDepth : 0;
      let blended = (1 - mix) * imageHeight + mix * normalHeight;
      if (objects) {
        const detail = field && normalDetail(field, objects.labels, w, h, col, y) / span;
        const limit = 0.1 * depth;
        blended =
          objects.heights[y * w + col] * depth +
          mix * Math.max(-limit, Math.min(limit, detail * normalDepth));
        blended = Math.max(0, Math.min(depth, blended));
      }
      const z = base + (negative ? range - blended : blended);
      positions[i * 3] = width * (x / (w - 1) - 0.5);
      positions[i * 3 + 1] = height * (0.5 - y / (h - 1));
      positions[i * 3 + 2] = z;
      peak = Math.max(peak, z);
      if (x + 1 < w && y + 1 < h) {
        indices[at++] = i;
        indices[at++] = i + w;
        indices[at++] = i + 1;
        indices[at++] = i + 1;
        indices[at++] = i + w;
        indices[at++] = i + w + 1;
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
  new Uint8Array(buffer).set(new TextEncoder().encode('Relief | millimetres'));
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
    for (let vertex = 0; vertex < 3; vertex++) {
      const v = 3 * indices[i + vertex];
      float(positions[v]);
      float(positions[v + 1]);
      float(positions[v + 2]);
    }
    cursor += 2;
  }
  return buffer;
}
