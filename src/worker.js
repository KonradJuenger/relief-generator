import { buildRelief, binarySTL, sample } from './relief.js';
let maps = {},
  mesh;

function previewFor(mesh, settings) {
  const longest = Math.max(mesh.w, mesh.h);
  if (longest <= 384) return mesh;
  const width = Math.max(2, Math.round(((mesh.w - 1) * 383) / (longest - 1)) + 1);
  const height = Math.max(2, Math.round(((mesh.h - 1) * 383) / (longest - 1)) + 1);
  const range = Math.max(0.001, mesh.peak - settings.base);
  const data = new Float32Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const z = sample(
        mesh.positions,
        mesh.w,
        mesh.h,
        (x * (mesh.w - 1)) / (width - 1),
        (y * (mesh.h - 1)) / (height - 1),
        3,
        2,
      );
      data[y * width + x] = Math.max(0, (z - settings.base) / range);
    }
  return buildRelief(
    { depth: { data, width, height, channels: 1 } },
    {
      ...settings,
      depth: range,
      smoothing: 0,
      resolution: 384,
      negative: false,
      mirror: false,
    },
  );
}
self.onmessage = ({ data }) => {
  try {
    if (data.type === 'export') {
      const buffer = binarySTL(mesh);
      self.postMessage({ type: 'export', buffer }, [buffer]);
    } else {
      if (data.maps) maps = data.maps;
      mesh = null;
      mesh = buildRelief(maps, data.settings);
      const preview = previewFor(mesh, data.settings);
      self.postMessage({
        type: 'mesh',
        id: data.id,
        mesh: preview,
        triangles: mesh.indices.length / 3,
        peak: mesh.peak,
      });
    }
  } catch (error) {
    self.postMessage({ type: 'error', id: data.id, message: error.message });
  }
};
