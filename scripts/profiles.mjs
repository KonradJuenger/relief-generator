import { writeFileSync } from 'node:fs';
import { encode } from 'fast-png';

// A horizontal cylinder and a sphere, each with a 6 mm radius.
// Deliberately encode them in different grey bands to test local remapping.
const width = 1024,
  height = 440;
const depth = new Uint16Array(width * height);
const mask = new Uint8Array(width * height * 3);
for (let y = 0, i = 0; y < height; y++) {
  for (let x = 0; x < width; x++, i++) {
    const dy = (y - 219.5) / 146;
    const tube = x >= 49 && x <= 585;
    const r2 = dy * dy + (tube ? 0 : ((x - 803.5) / 146) ** 2);
    if (r2 > 1) continue;
    const arc = Math.sqrt(1 - r2);
    depth[i] = Math.round(65535 * ((tube ? 0.1 : 0.57) + 0.35 * arc));
    mask[i * 3 + (tube ? 0 : 1)] = 255;
  }
}
for (const [name, data, channels, bits] of [
  ['depth', depth, 1, 16],
  ['mask', mask, 3, 8],
])
  writeFileSync(
    new URL('../src/assets/profiles-' + name + '.png', import.meta.url),
    encode({ width, height, channels, depth: bits, data }),
  );
