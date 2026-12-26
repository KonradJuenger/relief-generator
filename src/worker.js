import { buildRelief, binarySTL } from './relief.js';
let maps = {},
  mesh;
self.onmessage = ({ data }) => {
  try {
    if (data.type === 'export') {
      const buffer = binarySTL(mesh);
      self.postMessage({ type: 'export', buffer }, [buffer]);
    } else {
      if (data.maps) maps = data.maps;
      mesh = buildRelief(maps, data.settings);
      self.postMessage({ type: 'mesh', id: data.id, mesh });
    }
  } catch (error) {
    self.postMessage({ type: 'error', id: data.id, message: error.message });
  }
};
