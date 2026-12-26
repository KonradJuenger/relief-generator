import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRelief, binarySTL } from '../src/relief.js';
import { cylinderMap, cylinderSurface, cylinders } from '../scripts/cylinders.mjs';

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

test('object compression narrows layer gaps while keeping local relief and the backing', () => {
  const image = { width: 7, height: 1, channels: 1, data: [0, 0.1, 0.15, 0.2, 0.8, 0.85, 0.9] };
  const object = {
    width: 7,
    height: 1,
    channels: 3,
    data: [0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
  };
  const options = { ...settings, width: 24, height: 4, resolution: 7, depth: 5 };
  const original = buildRelief({ depth: image }, options);
  const unchanged = buildRelief({ depth: image, object }, { ...options, compression: 0 });
  assert.deepEqual(original.positions, unchanged.positions);
  const compressed = buildRelief({ depth: image, object }, { ...options, compression: 1 });
  assert.equal(z(compressed, 0, 0), options.base);
  assert.ok(compressed.peak <= options.base + options.depth);
  const gap = (mesh) => z(mesh, 5, 0) - z(mesh, 2, 0);
  assert.ok(gap(compressed) > 0 && gap(compressed) < gap(original) / 2);
  assert.ok(z(compressed, 3, 0) - z(compressed, 1, 0) > z(original, 3, 0) - z(original, 1, 0));
  const withNormals = buildRelief(
    { depth: image, object, normal: normal(1, 0) },
    { ...options, compression: 1 },
  );
  assert.equal(z(withNormals, 0, 0), options.base);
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
