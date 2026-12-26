import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRelief, binarySTL } from '../src/relief.js';
import { cylinderMap, cylinderSurface, cylinders } from '../scripts/cylinders.mjs';
import { remapObjects } from '../src/objects.js';

const settings = {
  width: 20,
  height: 10,
  depth: 4,
  base: 2,
  resolution: 41,
  negative: false,
  mix: 1,
  flipGreen: false,
};
const depth = { width: 2, height: 2, channels: 1, data: Float32Array.of(0, 1, 0, 1) };
function normal(nx, ny) {
  const magnitude = Math.hypot(nx, ny, 1);
  return {
    width: 1,
    height: 1,
    channels: 3,
    data: Float32Array.from([nx, ny, 1], (n) => (n / magnitude + 1) / 2),
  };
}
const z = (mesh, x, y) => mesh.positions[(y * mesh.w + x) * 3 + 2];

test('one linear depth map scales only camera Z, including tilted cylinders at overlaps', () => {
  const map = cylinderMap(201, 161);
  const image = { ...map, data: Float32Array.from(map.data, (value) => value / 65535) };
  const options = { ...settings, width: 40, height: 32, resolution: 201 };
  const full = buildRelief({ depth: image }, { ...options, depth: 20 });
  const flat = buildRelief({ depth: image }, { ...options, depth: 2 });
  assert.deepEqual(full.indices, flat.indices);
  let overlaps = 0;
  const surfaces = cylinders.map(cylinderSurface);
  for (let i = 0; i < flat.w * flat.h; i++) {
    const [x, y, z] = flat.positions.subarray(3 * i, 3 * i + 3);
    assert.equal(x, full.positions[3 * i]);
    assert.equal(y, full.positions[3 * i + 1]);
    assert.ok(Math.abs((z - options.base) * 10 - (full.positions[3 * i + 2] - options.base)) < 0.00001);
    const hits = surfaces.map((f) => f(x, y)).filter((h) => h > 0);
    if (hits.length > 1) {
      overlaps++;
      assert.ok(Math.abs(z - options.base - 0.1 * Math.max(...hits)) < 0.001);
    }
  }
  assert.ok(overlaps > 500);
});

test('cylinder fixture has circular sections, inclined axes and planar end caps', () => {
  const cylinder = { center: [0, 0, 10], radius: 5, length: 20, yaw: 0, tilt: 0 };
  const upright = cylinderSurface(cylinder);
  assert.equal(upright(0, 0), 15);
  assert.equal(upright(0, 3), 14);
  assert.equal(upright(11, 0), 0);
  const tilted = cylinderSurface({ ...cylinder, tilt: 30 });
  assert.ok(Math.abs(tilted(2, 0) - tilted(0, 0) - 2 * Math.tan(Math.PI / 6)) < 1e-8);
  assert.ok(Math.abs(tilted(10 * Math.cos(Math.PI / 6), 0) - 15) < 1e-8);
});

test('clown pass separates touching objects and remaps each connected grey band independently', () => {
  const width = 61,
    height = 21;
  const image = { width, height, channels: 1, data: new Float32Array(width * height) };
  const object = { width, height, channels: 3, data: new Float32Array(3 * width * height) };
  for (let y = 1; y < 20; y++)
    for (let x = 2; x < 59; x++) {
      const i = y * width + x;
      const region = Math.floor((x - 2) / 19);
      object.data[3 * i + (region % 2)] = 1;
      image.data[i] = 0.1 + 0.3 * region + (1 - Math.abs(y - 10) / 9) * 0.2;
    }
  const options = { ...settings, width: 60, height: 20, resolution: 61, depth: 5, profile: 0 };
  const same = buildRelief({ depth: image, object }, options);
  const spaced = buildRelief({ depth: image, object }, { ...options, stagger: 0.4 });
  for (const [x, offset] of [
    [11, 0],
    [30, 1],
    [49, 2],
  ]) {
    assert.ok(Math.abs(z(same, x, 10) - 7) < 0.06);
    assert.ok(Math.abs(z(same, x, 1) - 2) < 0.06);
    assert.ok(Math.abs(z(spaced, x, 10) - (5 + offset)) < 0.06);
    assert.ok(Math.abs(z(spaced, x, 1) - (2 + offset)) < 0.06);
  }
  const withNormals = buildRelief({ depth: image, object, normal: normal(1, 0) }, options);
  assert.equal(z(withNormals, 0, 0), options.base);
  assert.ok(withNormals.peak <= options.base + options.depth);
});

test('a masked sphere and parallel cylinder retain elliptical sections even on a flat map', () => {
  const width = 421,
    height = 181;
  const image = { width, height, channels: 1, data: new Float32Array(width * height).fill(0.7) };
  const object = { width, height, channels: 3, data: new Float32Array(3 * width * height) };
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x >= 20 && x <= 230 && Math.abs(y - 90) <= 60) object.data[i * 3] = 1;
      if ((x - 330) ** 2 + (y - 90) ** 2 <= 3600) object.data[i * 3 + 1] = 1;
    }
  for (const amount of [6, 2]) {
    const options = { ...settings, width: 42, height: 18, resolution: 421, depth: amount, profile: 1 };
    const mesh = buildRelief({ depth: image, object }, options);
    const value = (x, dy) => (z(mesh, x, 90 + dy) - options.base) / amount;
    assert.equal(z(mesh, 0, 0), options.base);
    for (const x of [20, 100, 230, 330]) {
      assert.equal(value(x, 0), 1);
      assert.equal(value(x, 60), 0);
      assert.ok(Math.abs(value(x, 30) - Math.sqrt(0.75)) < 0.015);
      assert.ok(Math.abs(value(x, 54) - Math.sqrt(0.19)) < 0.05);
      assert.ok(value(x, 58) - value(x, 60) > 10 * (value(x, 0) - value(x, 2)));
    }
  }
});

test('irregular masks use the visible boundary and keep holes and stray pixels at zero', () => {
  const width = 41,
    height = 41;
  const colors = new Uint8Array(width * height);
  const input = new Float32Array(colors.length).fill(0.9);
  const at = (x, y) => x + y * width;
  for (let y = 2; y <= 38; y++)
    for (let x = 2; x <= 38; x++) if (x < 15 || x > 25 || y < 15 || y > 25) colors[at(x, y)] = 1;
  colors[at(20, 20)] = 2;
  const { heights } = remapObjects(input, colors, width, height, 1, 0.4);
  assert.equal(heights[at(20, 20)], 0);
  assert.equal(heights[at(19, 20)], 0);
  assert.equal(heights[at(14, 20)], 0);
  assert.equal(heights[at(2, 20)], 0);
  assert.ok(heights[at(8, 20)] > heights[at(4, 20)]);
  assert.equal(heights[at(8, 20)], heights[at(32, 20)]);
});

test('stamp mirroring reverses the reconstructed surface independently of polarity', () => {
  for (const negative of [false, true]) {
    const pair = { depth, normal: normal(-0.2, 0) };
    const source = buildRelief(pair, { ...settings, negative });
    const stamp = buildRelief(pair, { ...settings, negative, mirror: true });
    assert.deepEqual(stamp.indices, source.indices);
    for (let y = 0; y < stamp.h; y++)
      for (let x = 0; x < stamp.w; x++) {
        assert.equal(z(stamp, x, y), z(source, stamp.w - 1 - x, y));
      }
  }
});

test('the STL has outward winding, exactly two faces per edge, and the specified millimetre bounds', () => {
  const mesh = buildRelief({ depth }, settings);
  const bytes = binarySTL(mesh),
    view = new DataView(bytes);
  const count = view.getUint32(80, true);
  assert.equal(bytes.byteLength, 84 + 50 * count);
  const edges = new Map();
  let volume = 0;
  const min = [Infinity, Infinity, Infinity],
    max = min.map(() => -Infinity);
  for (let i = 0; i < count; i++) {
    const start = 84 + i * 50;
    const read = (offset) => [0, 4, 8].map((n) => view.getFloat32(start + offset + n, true));
    const [a, b, c] = [12, 24, 36].map(read);
    assert.ok(Math.abs(Math.hypot(...read(0)) - 1) < 1e-5);
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const first = u.join(','),
        last = v.join(','),
        forward = first < last;
      const key = forward ? first + '|' + last : last + '|' + first;
      const edge = edges.get(key) ?? { faces: 0, balance: 0 };
      edge.faces++;
      edge.balance += forward ? 1 : -1;
      edges.set(key, edge);
      u.forEach((value, k) => {
        min[k] = Math.min(min[k], value);
        max[k] = Math.max(max[k], value);
      });
    }
    volume +=
      (a[0] * (b[1] * c[2] - b[2] * c[1]) +
        a[1] * (b[2] * c[0] - b[0] * c[2]) +
        a[2] * (b[0] * c[1] - b[1] * c[0])) /
      6;
  }
  assert.deepEqual(min, [-10, -5, 0]);
  assert.deepEqual(max, [10, 5, 6]);
  assert.ok(Math.abs(volume - 800) < 1e-4);
  for (const edge of edges.values()) assert.deepEqual(edge, { faces: 2, balance: 0 });
});

test('balanced depth and normal constraints reproduce a known ramp at every blend', () => {
  for (const mix of [0, 0.5, 1]) {
    const mesh = buildRelief({ depth, normal: normal(-0.2, 0) }, { ...settings, mix });
    for (let x = 0; x < mesh.w; x++)
      assert.ok(Math.abs(z(mesh, x, 7) - (2 + (4 * x) / (mesh.w - 1))) < 1e-4);
  }
});

test('five and four millimetre surfaces blend pointwise, with independent endpoints', () => {
  const pair = { depth, normal: normal(1, 0) };
  const options = { ...settings, depth: 5, normalDepth: 4 };
  const image = buildRelief({ depth }, options),
    inferred = buildRelief({ normal: pair.normal }, options);
  assert.equal(image.peak, 7);
  assert.equal(inferred.peak, 6);
  for (const mix of [0, 0.25, 0.5, 1]) {
    const mesh = buildRelief(pair, { ...options, mix });
    for (let i = 2; i < mesh.w * mesh.h * 3; i += 3)
      assert.ok(
        Math.abs(mesh.positions[i] - ((1 - mix) * image.positions[i] + mix * inferred.positions[i])) <
          1e-5,
      );
  }
});

test('alternating normal noise on a tilted plane retains a smooth interior', () => {
  const noisy = { width: 41, height: 21, channels: 3, data: new Float32Array(41 * 21 * 3) };
  for (let y = 0; y < 21; y++)
    for (let x = 0; x < 41; x++)
      noisy.data.set([0.6 + 0.15 * ((x + y) % 2 ? 1 : -1), 0.5, 1], (41 * y + x) * 3);
  const mesh = buildRelief({ normal: noisy }, settings);
  for (let x = 5; x < 35; x++)
    assert.ok(Math.abs(z(mesh, x - 1, 10) - 2 * z(mesh, x, 10) + z(mesh, x + 1, 10)) < 0.002);
});

test('normal-only integration recovers a planar slope and respects both green conventions', () => {
  for (const flipGreen of [true, false]) {
    const mesh = buildRelief({ normal: normal(0, 0.35) }, { ...settings, flipGreen });
    for (let y = 0; y < mesh.h; y++)
      assert.ok(
        Math.abs(z(mesh, 20, y) - (2 + 4 * (flipGreen ? 1 - y / (mesh.h - 1) : y / (mesh.h - 1)))) <
          0.003,
      );
  }
});

test('flat maps stay planar and polarity mirrors the relief while retaining a solid base', () => {
  const flat = buildRelief(
    { normal: { width: 1, height: 1, channels: 3, data: [128 / 255, 128 / 255, 1] } },
    settings,
  );
  assert.equal(flat.peak, settings.base);
  const positive = buildRelief({ depth }, settings),
    negative = buildRelief({ depth }, { ...settings, negative: true });
  for (let i = 0; i < positive.w * positive.h; i++)
    assert.ok(Math.abs(positive.positions[3 * i + 2] + negative.positions[3 * i + 2] - 8) < 1e-5);
  assert.throws(() => buildRelief({}, settings));
  assert.throws(() => buildRelief({ depth }, { ...settings, width: 0 }));
});
