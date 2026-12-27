import { sample } from './relief.js';

// A preview of deposited filament. All distances in this file are in mm.
export const lineWidth = 0.4;
const skin = 3;

// Seed distances at interpolated slice crossings, then propagate them inward
// with two chamfer sweeps. This gives inward offsets for each perimeter.
function distances(grid, z, d) {
  const { w, h, dx, dy, heights: height } = grid;
  const diagonal = Math.hypot(dx, dy);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      const a = height[i];
      if (a < z || !x || !y || x === w - 1 || y === h - 1) {
        d[i] = 0;
        continue;
      }
      const b = Math.min(height[i - 1], height[i + 1]),
        c = Math.min(height[i - w], height[i + w]);
      const sx = b < z ? ((a - z) * dx) / (a - b) : Infinity;
      const sy = c < z ? ((a - z) * dy) / (a - c) : Infinity;
      d[i] = Math.min(
        sx,
        sy,
        d[i - 1] + dx,
        d[i - w] + dy,
        Math.min(d[i - w - 1], d[i - w + 1]) + diagonal,
      );
    }
  for (let i = d.length - w - 2; i > w; i--)
    if (d[i] > 0)
      d[i] = Math.min(
        d[i],
        d[i + 1] + dx,
        d[i + w] + dy,
        Math.min(d[i + w - 1], d[i + w + 1]) + diagonal,
      );
}

// March the offset contour. An edge ID shared by two cells connects their
// segments. Collapse straight runs before sending the paths to the GPU.
function perimeter(grid, d, offset, emit) {
  const { w, h, dx, dy } = grid;
  const edges = new Map();
  function connect(a, b) {
    edges.get(a).push(b);
    edges.get(b).push(a);
  }
  function edge(id, x, y) {
    if (!edges.has(id)) edges.set(id, [x * dx, y * dy]);
    return id;
  }
  for (let y = 0; y < h - 1; y++)
    for (let x = 0; x < w - 1; x++) {
      const i = y * w + x,
        a = d[i] - offset,
        b = d[i + 1] - offset,
        c = d[i + w + 1] - offset,
        e = d[i + w] - offset;
      if (Math.min(a, b, c, e) >= 0 || Math.max(a, b, c, e) < 0) continue;
      const list = [];
      if (a >= 0 !== b >= 0) list.push(edge(i * 2, x + a / (a - b), y));
      if (b >= 0 !== c >= 0) list.push(edge((i + 1) * 2 + 1, x + 1, y + b / (b - c)));
      if (e >= 0 !== c >= 0) list.push(edge((i + w) * 2, x + e / (e - c), y + 1));
      if (a >= 0 !== e >= 0) list.push(edge(i * 2 + 1, x, y + a / (a - e)));
      if (list.length === 4 && a + b + c + e >= 0 !== a >= 0) list.push(list.shift());
      connect(list[0], list[1]);
      if (list.length === 4) connect(list[2], list[3]);
    }
  for (const [id, start] of edges) {
    let anchor = start,
      prev = id,
      point = start,
      next = start[2];
    edges.delete(id);
    while (next !== id) {
      const current = edges.get(next);
      edges.delete(next);
      const vx = current[0] - anchor[0],
        vy = current[1] - anchor[1];
      const deviation = Math.abs(vx * (point[1] - anchor[1]) - vy * (point[0] - anchor[0]));
      if (deviation > 0.012 * Math.hypot(vx, vy)) {
        emit(anchor[0], anchor[1], point[0], point[1]);
        anchor = point;
      }
      point = current;
      const after = current[2] === prev ? current[3] : current[2];
      prev = next;
      next = after;
    }
    emit(anchor[0], anchor[1], point[0], point[1]);
    emit(point[0], point[1], start[0], start[1]);
  }
}

// Alternate straight runs by 90 degrees. Dense floors and roofs follow the
// local number of remaining layers, even on a negative stamp.
function fill(grid, d, layer, settings, emit) {
  const { layerHeight, walls, infill } = settings;
  const vertical = layer % 2 === 0;
  const count = vertical ? grid.h : grid.w,
    step = vertical ? grid.dy : grid.dx;
  const span = vertical ? grid.width : grid.height;
  const lines = Math.max(1, Math.round((span - 2 * walls * lineWidth) / lineWidth));
  const pad = (span - (lines - 1) * lineWidth) / 2;
  for (let line = 0; line < lines; line++) {
    const across = pad + line * lineWidth;
    const sparse = Math.floor(((line + 1) * infill) / 100) > Math.floor((line * infill) / 100);
    const row = Math.round(across / (vertical ? grid.dx : grid.dy));
    let start = -1;
    for (let n = 0; n < count; n++) {
      const i = vertical ? n * grid.w + row : row * grid.w + n;
      const solid = layer <= skin || grid.heights[i] < (layer + skin - 0.5) * layerHeight;
      if (d[i] >= walls * lineWidth && (solid || sparse)) {
        if (start < 0) start = n;
      } else if (start >= 0) {
        const a = (start - 0.5) * step,
          b = (n - 0.5) * step;
        if (vertical) emit(across, a, across, b);
        else emit(a, across, b, across);
        start = -1;
      }
    }
  }
}

export function printLayers(mesh, settings) {
  const { layerHeight, walls, infill } = settings;
  if (!(
    layerHeight >= 0.05 &&
    layerHeight <= 0.4 &&
    Number.isInteger(walls) &&
    walls >= 1 &&
    walls <= 8 &&
    infill >= 0 &&
    infill <= 100
  ))
    throw new Error('Invalid print settings.');
  const { width, height, peak } = mesh;
  const layers = Math.max(1, Math.round(peak / layerHeight));
  // Bound memory and work on mobile devices. No change to STL export.
  if (layers > 500 || Math.max(width, height) > 200)
    throw new Error('Print preview supports up to 500 layers and 200 mm.');
  const pitch = Math.max(0.1, Math.max(width, height) / 512);
  const w = Math.ceil(width / pitch) + 1,
    h = Math.ceil(height / pitch) + 1;
  const heights = new Float32Array(w * h),
    d = new Float32Array(w * h);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++)
      heights[i] = sample(
        mesh.positions,
        mesh.w,
        mesh.h,
        (x * (mesh.w - 1)) / (w - 1),
        (y * (mesh.h - 1)) / (h - 1),
        3,
        2,
      );
  const grid = { w, h, width, height, dx: width / (w - 1), dy: height / (h - 1), heights };
  const paths = [],
    ends = [];
  let z = 0;
  function emit(x1, y1, x2, y2) {
    if (Math.abs(x1 - x2) + Math.abs(y1 - y2) < 0.00001) return;
    if (paths.length >= 5 * 125000) throw new Error('Too many print paths. Increase the layer height.');
    paths.push(x1 - width / 2, height / 2 - y1, x2 - width / 2, height / 2 - y2, z);
  }
  let minimum = Infinity;
  for (const z of heights) minimum = Math.min(minimum, z);
  for (let layer = 1; layer <= layers; layer++) {
    z = (layer - 0.5) * layerHeight;
    // The solid rectangular backing has the same outline on every layer.
    if (layer === 1 || z > minimum) distances(grid, z, d);
    for (let wall = 0; wall < walls; wall++) {
      const r = (wall + 0.5) * lineWidth;
      if (z > minimum) perimeter(grid, d, r, emit);
      else if (width > 2 * r && height > 2 * r) {
        emit(r, r, width - r, r);
        emit(width - r, r, width - r, height - r);
        emit(width - r, height - r, r, height - r);
        emit(r, height - r, r, r);
      }
    }
    fill(grid, d, layer, settings, emit);
    ends.push(paths.length / 5);
  }
  while (ends.length && ends.at(-1) === (ends.at(-2) ?? 0)) ends.pop();
  if (!ends.length) throw new Error('No printable lines at this layer height.');
  return { paths: Float32Array.from(paths), ends, layerHeight };
}
