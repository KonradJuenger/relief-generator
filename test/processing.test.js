import test from 'node:test';
import assert from 'node:assert/strict';
import { segmentMask, mergeRegions, splitRegion } from '../src/mask.js';
import { smoothDepth } from '../src/smoothing.js';
import { remapObjects } from '../src/objects.js';
import { buildRelief } from '../src/relief.js';

test('distinct RGB fills and disconnected repeats work beyond seven colors', () => {
  const w = 143,
    h = 20;
  const rgb = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    const band = Math.floor((i % w) / 11);
    if (band !== 11) rgb.set([1, (band % 12) / 15, 0], 3 * i);
  }
  const ids = segmentMask(rgb, w, h);
  assert.equal(new Set(ids).size, 13);
  assert.equal(ids[121], 0);
  assert.notEqual(ids[0], ids[132]);
  assert.equal(ids[5], ids[5 + 19 * w]);
});

test('JPEG ringing along an edge does not create an object', () => {
  const w = 60,
    h = 20;
  const rgb = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    const x = i % w;
    const red = x < 10 ? 0 : x < 29 ? 0.97 : x === 29 ? 0.65 : x === 30 ? 0.3 : 0;
    rgb.set([red, (i % 7) / 255, x < 10 ? 0 : 1 - red], 3 * i);
  }
  const ids = segmentMask(rgb, w, h, true);
  assert.equal(ids[0], 0);
  assert.equal(new Set(ids).size, 3);
  assert.equal(ids[29], ids[15]);
  assert.equal(ids[30], ids[45]);
});

test('mask split and merge preserve the silhouette and never modify the original', () => {
  const ids = new Int32Array(100).fill(1);
  ids[0] = 0;
  assert.equal(splitRegion(ids, 10, 10, [15, 25]), null);
  const split = splitRegion(
    ids,
    10,
    10,
    Array.from({ length: 10 }, (_, i) => 10 * i + 5),
  );
  assert.notEqual(split[1], split[9]);
  assert.equal(split[0], 0);
  assert.equal(split.filter(Boolean).length, 99);
  const merged = mergeRegions(split, 10, split[1], split[9]);
  assert.equal(new Set(merged).size, 2);
  assert.equal(merged[1], merged[9]);
  assert.equal(ids[1], 1);
  assert.equal(mergeRegions(ids, 10, 0, 1), null);
});

test('smoothing stops at both hard depth jumps and tiny steps across object IDs', () => {
  const w = 48,
    h = 32;
  const ids = Int32Array.from({ length: w * h }, (_, i) => (i % w < 24 ? 1 : 2));
  const data = Float32Array.from(ids, (v, i) => v / 255 + (i < w * 16 ? 0.2 : 0.8));
  assert.deepEqual(smoothDepth(data, ids, w, h, 1), data);
  assert.notDeepEqual(smoothDepth(data, null, w, h, 1), data);
  assert.equal(smoothDepth(data, null, w, h, 0), data);
});

test('8-bit terraces become fractional heights before local range expansion, with no added curvature', () => {
  const w = 128,
    h = 32;
  const data = Float32Array.from({ length: w * h }, (_, i) => (120 + Math.floor((i % w) / 8)) / 255);
  const ids = new Int32Array(data.length).fill(1);
  const smooth = smoothDepth(data, ids, w, h, 0.65);
  const roughness = (arr) => {
    const values = remapObjects(arr, ids, w, h, 0, 0).heights;
    let total = 0;
    for (let i = 10; i < w - 10; i++) total += Math.abs(values[i - 1] + values[i + 1] - 2 * values[i]);
    return total;
  };
  assert.ok(roughness(smooth) < roughness(data) * 0.25);
  assert.ok(smooth[50] > data[47] && smooth[50] < data[51]);
  const flat = new Float32Array(data.length).fill(0.25);
  assert.deepEqual(remapObjects(flat, ids, w, h, 0, 0).heights, flat);
  const maps = { depth: { width: w, height: h, data, channels: 1 } };
  const settings = { width: 40, height: 10, resolution: w, depth: 2, base: 3 };
  const raw = buildRelief(maps, settings);
  const filtered = buildRelief(maps, { ...settings, smoothing: 0.65 });
  assert.notDeepEqual(raw.positions, filtered.positions);
  assert.equal(raw.positions.length, filtered.positions.length);
});
