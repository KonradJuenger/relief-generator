import test from 'node:test';
import assert from 'node:assert/strict';
import { printLayers } from '../src/print.js';
import { binarySTL, buildRelief } from '../src/relief.js';

const settings = { walls: 3, layerHeight: 0.15, infill: 20 };
function plate() {
  return buildRelief(
    { depth: { width: 2, height: 2, channels: 1, data: new Float32Array(4).fill(1) } },
    { width: 20, height: 12, depth: 2, base: 3, resolution: 64 },
  );
}
function lines(preview, n) {
  const paths = [];
  for (let i = preview.ends[n - 2] ?? 0; i < preview.ends[n - 1]; i++)
    paths.push(preview.paths.slice(i * 5, i * 5 + 5));
  return paths;
}
test('preview layers change independently of the original STL', () => {
  const mesh = plate();
  const before = binarySTL(mesh);
  const a = printLayers(mesh, settings);
  const b = printLayers(mesh, { walls: 2, layerHeight: 0.2, infill: 50 });
  assert.equal(a.ends.length, 33);
  assert.equal(b.ends.length, 25);
  assert.ok(Math.abs(a.paths.at(-1) - 4.875) < 1e-5);
  assert.deepEqual(binarySTL(mesh), before);
});

test('three inset loops, alternating rectilinear infill and solid roofs and floors', () => {
  const mesh = plate();
  const p = printLayers(mesh, settings);
  const hollow = printLayers(mesh, { ...settings, infill: 0 });
  assert.equal(lines(hollow, 5).length, 12);
  for (const wall of [0, 1, 2]) {
    const first = lines(p, 5)[wall * 4];
    assert.ok(Math.abs(first[0] - (-10 + 0.2 + 0.4 * wall)) < 0.00001);
    assert.ok(Math.abs(first[1] - (6 - 0.2 - 0.4 * wall)) < 0.00001);
  }
  for (const n of [4, 5]) {
    const infill = lines(p, n).slice(12);
    assert.ok(infill.length > 0);
    for (const [x, y, u, v] of infill) {
      if (n === 4) assert.equal(x, u);
      else assert.equal(y, v);
    }
    assert.ok(lines(p, n - 2).length > lines(p, n).length);
  }
  assert.equal(lines(hollow, 30).length, 12);
  for (const n of [1, 2, 3, 31, 32, 33]) assert.ok(lines(hollow, n).length > 12);
});

test('perimeters follow the intersection of the current layer with a sloping surface', () => {
  const mesh = plate();
  for (let i = 0; i < mesh.w * mesh.h; i++) mesh.positions[i * 3 + 2] = 4 + mesh.positions[i * 3] / 10;
  const preview = printLayers(mesh, settings);
  for (const n of [23, 26, 29]) {
    const paths = lines(preview, n);
    const left = Math.min(...paths.flatMap((p) => [p[0], p[2]]));
    const expected = 10 * ((n - 0.5) * settings.layerHeight - 4) + 0.2;
    assert.ok(Math.abs(left - expected) < 0.02);
  }
});
