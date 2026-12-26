// Generate the bundled relief and its matched OpenGL tangent-space normal map.
import { encode } from 'fast-png';
import { mkdirSync, writeFileSync } from 'node:fs';
const w = 640,
  h = 480;
let seed = 12037;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const table = Float32Array.from({ length: 256 * 256 }, random);
function noise(x, y) {
  const ix = Math.floor(x),
    iy = Math.floor(y);
  let u = x - ix,
    v = y - iy;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const at = (a, b) => table[(b & 255) * 256 + (a & 255)] - 0.5;
  return (
    (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - v) +
    (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * v
  );
}
function fbm(x, y) {
  let total = 0,
    amp = 1;
  for (let k = 0; k < 7; k++) {
    total += noise(x, y) * amp;
    [x, y] = [1.73 * x - 1.06 * y + 12.72, 1.06 * x + 1.73 * y + 3.4];
    amp *= 0.49;
  }
  return total;
}
const field = new Float32Array(w * h);
for (let y = 0; y < h; y++)
  for (let x = 0; x < w; x++) {
    const u = x / (w - 1),
      v = y / (h - 1);
    const a = u + 0.11 * fbm(4 * u + 9, 4 * v),
      b = v + 0.16 * fbm(3 * u, 3 * v + 20);
    const spine = 0.42 + 0.17 * Math.sin(a * 7 - 1) - 0.16 * (a - 0.5);
    const ridge =
      Math.max(0, 1 - 2.5 * Math.abs(b - spine)) * Math.max(0.1, 1 - 1.6 * Math.abs(a - 0.49));
    const spur = 1.0 - Math.abs(2.6 * fbm(u * 6 + 30, v * 5 + 10));
    field[y * w + x] = Math.max(
      0.015,
      0.045 +
        0.96 * ridge * ridge +
        (0.12 + ridge * 0.42) * spur +
        (0.12 + ridge * 0.22) * fbm(u * 10, v * 10),
    );
  }
// Trace downhill droplets to carve branching drainage channels.
const brush = [];
for (let by = -2; by <= 2; by++)
  for (let bx = -2; bx <= 2; bx++) {
    const weight = Math.max(0, 2.7 - Math.hypot(bx, by));
    if (weight) brush.push([by * w + bx, weight]);
  }
const weightSum = brush.reduce((sum, entry) => sum + entry[1], 0);
const elevation = (x, y) => {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    u = x - ix,
    v = y - iy,
    i = iy * w + ix;
  return (
    (field[i] * (1 - u) + field[i + 1] * u) * (1 - v) +
    (field[i + w] * (1 - u) + field[i + w + 1] * u) * v
  );
};
for (let drop = 0; drop < 65000; drop++) {
  let px = 2 + random() * (w - 5),
    py = 2 + random() * (h - 5),
    vx = 0,
    vy = 0,
    sediment = 0;
  for (let step = 0; step < 48; step++) {
    const ix = Math.floor(px),
      iy = Math.floor(py),
      at = iy * w + ix,
      u = px - ix,
      v = py - iy;
    const gx = (field[at + 1] - field[at]) * (1 - v) + (field[at + w + 1] - field[at + w]) * v;
    const gy = (field[at + w] - field[at]) * (1 - u) + (field[at + w + 1] - field[at + 1]) * u;
    vx = vx * 0.35 - gx * 80;
    vy = vy * 0.35 - gy * 80;
    const len = Math.hypot(vx, vy);
    if (len < 1e-8) break;
    vx /= len;
    vy /= len;
    const tx = px + vx,
      ty = py + vy;
    if (tx < 3 || tx >= w - 4 || ty < 3 || ty >= h - 4) break;
    const delta = elevation(px, py) - elevation(tx, ty);
    const capacity = Math.max(0, delta) * 3;
    if (delta < 0 || sediment > capacity) {
      const amount = delta < 0 ? Math.min(sediment, -delta) : (sediment - capacity) * 0.3;
      field[at] += amount * (1 - u) * (1 - v);
      field[at + 1] += amount * u * (1 - v);
      field[at + w] += amount * (1 - u) * v;
      field[at + w + 1] += amount * u * v;
      sediment -= amount;
    } else {
      const amount = Math.min(delta, (capacity - sediment) * 0.28);
      for (const [offset, weight] of brush) field[at + offset] -= (amount * weight) / weightSum;
      sediment += amount;
    }
    px = tx;
    py = ty;
  }
}
let low = Infinity,
  high = -Infinity;
for (const value of field) {
  low = Math.min(low, value);
  high = Math.max(high, value);
}
for (let i = 0; i < field.length; i++) field[i] = (field[i] - low) / (high - low);
const normal = new Uint8Array(w * h * 3);
for (let y = 0; y < h; y++)
  for (let x = 0; x < w; x++) {
    const get = (a, b) => field[Math.min(h - 1, Math.max(0, b)) * w + Math.min(w - 1, Math.max(0, a))];
    const nx = (-(get(x + 1, y) - get(x - 1, y)) * 32 * (w - 1)) / 320;
    const ny = ((get(x, y + 1) - get(x, y - 1)) * 32 * (h - 1)) / 240;
    const len = Math.hypot(nx, ny, 1);
    normal.set(
      [nx, ny, 1].map((n) => Math.round((0.5 + (0.5 * n) / len) * 255)),
      (y * w + x) * 3,
    );
  }
mkdirSync('src/assets', { recursive: true });
writeFileSync(
  'src/assets/alpine-depth.png',
  encode({
    width: w,
    height: h,
    data: Uint16Array.from(field, (n) => Math.round(n * 65535)),
    channels: 1,
    depth: 16,
  }),
);
writeFileSync(
  'src/assets/alpine-normal.png',
  encode({ width: w, height: h, data: normal, channels: 3, depth: 8 }),
);
