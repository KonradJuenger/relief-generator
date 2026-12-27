import { printLayers } from './print.js';
self.onmessage = ({ data }) => {
  try {
    const preview = printLayers(data.mesh, data.settings);
    self.postMessage(preview, [preview.paths.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
