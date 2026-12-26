// Derive the example's tangent-space normals from its decoded scalar height field.
import { readFileSync, writeFileSync } from 'node:fs';
import { decode, encode } from 'fast-png';

const folder = new URL('../src/assets/', import.meta.url);
const { width, height, data, depth, channels } = decode(
  readFileSync(new URL('cameo-depth.png', folder)),
);
const span = 2 ** depth - 1;
const mm = (x, y) => (2 * data[(y * width + x) * channels]) / span;
const stepX = 40 / (width - 1),
  stepY = 40 / (height - 1);
const normals = new Uint8Array(width * height * 3);
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const left = Math.max(0, x - 1),
      right = Math.min(width - 1, x + 1);
    const top = Math.max(0, y - 1),
      bottom = Math.min(height - 1, y + 1);
    const nx = -(mm(right, y) - mm(left, y)) / ((right - left) * stepX);
    const ny = (mm(x, bottom) - mm(x, top)) / ((bottom - top) * stepY);
    const length = Math.hypot(nx, ny, 1);
    const rgb = [nx, ny, 1].map((n) => Math.round(127.5 * (1 + n / length)));
    normals.set(rgb, (y * width + x) * 3);
  }
}
writeFileSync(
  new URL('cameo-normal.png', folder),
  encode({ width, height, data: normals, channels: 3, depth: 8 }),
);
