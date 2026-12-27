import { t } from './language.js';

export function printControls(viewer) {
  const $ = (id) => document.getElementById(id);
  const fields = [...document.querySelectorAll('.print-fields input')];
  const layer = $('layer'),
    notice = $('stage-message');
  let mesh,
    job,
    preview,
    timer,
    active = false,
    cutHeight = null;
  function message(text) {
    notice.textContent = t(text);
    notice.hidden = !text;
  }
  function showLayer() {
    const n = layer.valueAsNumber;
    cutHeight = n === preview.ends.length ? null : n * preview.layerHeight;
    layer.style.setProperty('--progress', (100 * (n - 1)) / Math.max(1, layer.max - 1) + '%');
    $('layer-value').value = n + ' / ' + layer.max;
    viewer.showPrint(preview, n);
  }
  layer.oninput = showLayer;
  function cancel() {
    clearTimeout(timer);
    job?.terminate();
    job = null;
    preview = null;
    layer.disabled = true;
    $('layer-value').value = '—';
    viewer?.showPrint(null);
  }
  function update() {
    cancel();
    if (!active || !mesh) return;
    if (!fields.every((field) => field.validity.valid)) {
      message('Invalid print settings.');
      return;
    }
    message('Slicing…');
    timer = setTimeout(() => {
      const slicer = new Worker(new URL('./print-worker.js', import.meta.url), { type: 'module' });
      job = slicer;
      function finish(data) {
        if (job !== slicer) return;
        slicer.terminate();
        job = null;
        if (data.error) {
          message(data.error);
          return;
        }
        preview = data;
        message('');
        layer.disabled = false;
        layer.max = data.ends.length;
        layer.value = cutHeight === null ? layer.max : Math.round(cutHeight / data.layerHeight);
        showLayer();
      }
      slicer.onmessage = ({ data }) => finish(data);
      slicer.onerror = () => finish({ error: 'Print preview unavailable.' });
      const { positions, width, height, w, h, peak } = mesh;
      const [layerHeight, walls, infill] = fields.map((field) => field.valueAsNumber);
      slicer.postMessage({
        mesh: { positions, width, height, w, h, peak },
        settings: { layerHeight, walls, infill },
      });
    }, 140);
  }
  for (const field of fields) field.oninput = update;
  return (visible, next) => {
    $('print-controls').hidden = !visible;
    if (visible && active && next === mesh && preview) return;
    if (!visible && !active) return;
    if (!visible) cutHeight = null;
    active = visible;
    mesh = visible ? next : null;
    update();
  };
}
