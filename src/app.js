import './style.css';
import {
  createIcons,
  Mountain,
  CircleHelp,
  Box,
  ChevronDown,
  Minus,
  Plus,
  Scan,
  Triangle,
  HardDrive,
  Image,
  Layers,
  Upload,
  X,
  Link2,
  Unlink2,
  FlipVertical2,
  Download,
  Mouse,
} from 'lucide';
import { Viewer } from './viewer.js';
import { decodeMap } from './maps.js';
import exampleDepth from './assets/cameo-depth.png';
import { depthPrompts, objectPrompt, normalPrompt } from './prompts.js';

const icons = {
  Mountain,
  CircleHelp,
  Box,
  ChevronDown,
  Minus,
  Plus,
  Scan,
  Triangle,
  HardDrive,
  Image,
  Layers,
  Upload,
  X,
  Link2,
  Unlink2,
  FlipVertical2,
  Download,
  Mouse,
};
const $ = (id) => document.getElementById(id);
const all = (selector) => [...document.querySelectorAll(selector)];
createIcons({ icons });
let viewer;
try {
  viewer = new Viewer($('viewport'), $('axes'));
} catch (error) {
  console.warn('3D preview unavailable', error);
}
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
const defaults = {
  width: 40,
  height: 40,
  depth: 5,
  normalDepth: 4,
  base: 3,
  resolution: 256,
  mix: 0.5,
  compression: 0.75,
  negative: false,
  mirror: true,
  flipGreen: false,
};
const settings = { ...defaults };
let maps = { depth: null, normal: null, object: null };
let example = false,
  locked = true,
  aspect = 1,
  tab = 'model',
  revision = 0,
  mesh = null,
  timer;
let mapsChanged = true,
  pending = false,
  exporting = false,
  loading = 0;
const serial = { depth: 0, normal: 0, object: 0 };
const kinds = ['depth', 'normal', 'object'];
const numeric = ['width', 'height', 'depth', 'normalDepth', 'base'];
const format = (n) => Number(n.toFixed(2)).toLocaleString('en-US');
const hasMaps = () => Boolean(maps.depth || maps.normal);
const valid = () => numeric.every((id) => $(id).validity.valid);
function status(message, state = 'ready') {
  $('status').lastElementChild.textContent = message;
  $('status').dataset.state = state;
}
function buttons() {
  $('export').disabled = Boolean(!mesh || pending || exporting || loading || !valid() || !hasMaps());
}
function displayTab(next = tab) {
  tab = next === 'model' || maps[next] ? next : 'model';
  all('[data-tab]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.tab === tab));
    button.disabled = button.dataset.tab !== 'model' && !maps[button.dataset.tab];
    button.hidden = button.dataset.tab === 'normal' && !maps.normal;
  });
  const model = tab === 'model';
  $('viewport').hidden = !model;
  $('image-stage').hidden = model;
  if (!model) {
    $('map-preview').src = maps[tab].preview;
    $('map-preview').alt = tab + ' map preview';
  } else viewer?.layout();
  document.querySelector('.view-select').hidden = !model || !viewer;
  document.querySelector('.view-tools').hidden = !model || !viewer;
  $('axes').hidden = !model || !viewer || !hasMaps();
  const notice = !hasMaps()
    ? 'Add a depth map or normal map to build a relief.'
    : model && !viewer
      ? '3D preview requires WebGL 2. Map previews and STL export are available.'
      : '';
  $('stage-message').textContent = notice;
  $('stage-message').hidden = !notice;
}
function aspectMismatch(a, b) {
  return (
    a &&
    b &&
    Math.abs(Math.log((a.sourceWidth * b.sourceHeight) / (a.sourceHeight * b.sourceWidth))) > 0.015
  );
}
const matchingObjects = () => maps.depth && maps.object && !aspectMismatch(maps.depth, maps.object);
function refresh() {
  for (const kind of kinds) {
    const row = document.querySelector('[data-kind="' + kind + '"]'),
      map = maps[kind];
    const img = row.querySelector('img');
    img.hidden = !map;
    if (map) {
      img.src = map.preview;
      row.querySelector('small').textContent = map.name;
    } else {
      img.removeAttribute('src');
      row.querySelector('small').textContent = 'Choose image…';
    }
    row.querySelector('.remove').hidden = !map;
  }
  $('project').textContent = example
    ? 'Portrait stamp'
    : (maps.depth || maps.normal)?.name.replace(/\.[^.]+$/, '') || 'Untitled relief';
  $('project-type').textContent = example ? 'Example stamp' : hasMaps() ? 'Local model' : '';
  const ratioMap = maps.depth || maps.normal;
  $('image-ratio').disabled = !ratioMap;
  $('image-ratio').title = ratioMap
    ? 'Match ' +
      ratioMap.name +
      ' (' +
      ratioMap.sourceWidth +
      ' × ' +
      ratioMap.sourceHeight +
      ' px) and lock the ratio'
    : 'Add a source map to match its aspect ratio';
  $('mirror').checked = settings.mirror;
  const influence = maps.depth ? (maps.normal ? settings.mix : 0) : maps.normal ? 1 : 0;
  $('mix').value = Math.round(influence * 100);
  $('mix').style.setProperty('--progress', $('mix').value + '%');
  $('mix-value').value = $('mix').value + '%';
  const paired = Boolean(maps.depth && maps.normal);
  $('advanced-active').hidden = !(maps.object || maps.normal);
  $('object-controls').hidden = !matchingObjects();
  $('compression').value = Math.round(settings.compression * 100);
  $('compression').style.setProperty('--progress', $('compression').value + '%');
  $('compression-value').value = $('compression').value + '%';
  $('normal-blend-label').textContent = matchingObjects() ? 'Normal detail' : 'Normal blend';
  $('mix').hidden = !paired;
  document.querySelector('.blend').hidden = !paired;
  for (const [id, source] of [
    ['depth', 'depth'],
    ['normalDepth', 'normal'],
  ]) {
    $(id).disabled = !maps[source];
    $(id).closest('label').hidden = !maps[source];
  }
  $('convention').closest('div').hidden = !maps.normal;
  $('convention').disabled = !maps.normal;
  $('convention').value = settings.flipGreen ? 'dx' : 'gl';
  $('positive').setAttribute('aria-pressed', String(!settings.negative));
  $('negative').setAttribute('aria-pressed', String(settings.negative));
  $('resolution').value = settings.resolution;
  displayTab();
  buttons();
}
function compute() {
  revision++;
  clearTimeout(timer);
  pending = hasMaps() && valid();
  buttons();
  if (!hasMaps()) {
    mesh = null;
    viewer?.clear();
    for (const id of ['bounds', 'triangles', 'file-size']) $(id).textContent = '—';
    status('Waiting for a source map');
    return;
  }
  if (!valid()) {
    status('Enter dimensions within the allowed range.', 'error');
    return;
  }
  status('Building relief…', 'busy');
  timer = setTimeout(() => {
    const payload = { id: revision, settings: { ...settings } };
    if (mapsChanged) {
      payload.maps = Object.fromEntries(
        kinds.map((kind) => {
          const m = kind === 'object' && !matchingObjects() ? null : maps[kind];
          return [kind, m && { data: m.data, width: m.width, height: m.height, channels: m.channels }];
        }),
      );
      mapsChanged = false;
    }
    worker.postMessage(payload);
  }, 60);
}
worker.onmessage = async ({ data }) => {
  if (data.type === 'export') {
    try {
      const name = exportName;
      if (window.desktop) {
        const saved = await window.desktop.saveSTL(name, new Uint8Array(data.buffer));
        status(saved ? 'STL saved' : 'Export canceled');
      } else {
        const link = document.createElement('a'),
          url = URL.createObjectURL(new Blob([data.buffer], { type: 'model/stl' }));
        link.href = url;
        link.download = name + '.stl';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        status('STL exported');
      }
    } catch (error) {
      status('Could not save STL. ' + error.message, 'error');
    } finally {
      exporting = false;
      buttons();
    }
    return;
  }
  if (data.id !== undefined && data.id !== revision) return;
  pending = false;
  if (data.type === 'error') {
    if (data.id !== undefined) mesh = null;
    exporting = false;
    status(data.message, 'error');
    buttons();
    return;
  }
  mesh = data.mesh;
  viewer?.setMesh(mesh);
  const triangles = mesh.indices.length / 3,
    bytes = 84 + 50 * triangles;
  $('bounds').textContent = [mesh.width, mesh.height, mesh.peak].map(format).join(' × ') + ' mm';
  $('triangles').textContent = triangles.toLocaleString('en-US');
  $('file-size').textContent =
    bytes >= 1e6 ? (bytes / 1e6).toFixed(2) + ' MB' : (bytes / 1000).toFixed(1) + ' kB';
  const mismatch = aspectMismatch(maps.depth, maps.normal);
  const objectMismatch = aspectMismatch(maps.depth, maps.object);
  status(
    objectMismatch
      ? 'Object map skipped. Match the depth image crop.'
      : mismatch
        ? 'Normal map aspect ratio differs. Check its crop.'
        : 'Mesh ready',
    objectMismatch || mismatch ? 'warning' : 'ready',
  );
  buttons();
};
worker.onerror = (event) => {
  pending = false;
  exporting = false;
  mesh = null;
  status('Mesh worker failed. Reload the app to retry.', 'error');
  buttons();
  console.error(event.message);
};

function setDimensions(map) {
  aspect = map.sourceWidth / map.sourceHeight;
  const maxSide = Math.max(settings.width, settings.height);
  settings.width = Math.max(1, Math.round(100 * maxSide * Math.min(1, aspect)) / 100);
  settings.height = Math.max(1, Math.round(100 * maxSide * Math.min(1, 1 / aspect)) / 100);
  aspect = settings.width / settings.height;
  $('width').value = settings.width;
  $('height').value = settings.height;
}
async function loadFile(kind, file) {
  if (!file) return;
  const ticket = ++serial[kind];
  loading++;
  buttons();
  status('Reading ' + file.name + '…', 'busy');
  try {
    const map = await decodeMap(file, file.name, kind);
    if (ticket !== serial[kind]) return;
    if (example) {
      maps = { depth: null, normal: null, object: null };
      example = false;
    }
    const first = !hasMaps();
    maps[kind] = map;
    if (kind !== 'object' && (first || (locked && (kind === 'depth' || !maps.depth))))
      setDimensions(map);
    mapsChanged = true;
    refresh();
    compute();
  } catch (error) {
    if (ticket === serial[kind]) status('Could not read ' + file.name + '. ' + error.message, 'error');
  } finally {
    loading--;
    buttons();
  }
}
for (const kind of kinds) {
  const row = document.querySelector('[data-kind="' + kind + '"]'),
    input = $('file-' + kind);
  $('load-' + kind).onclick = () => input.click();
  input.onchange = () => {
    loadFile(kind, input.files[0]);
    input.value = '';
  };
  row.ondragover = (e) => {
    e.preventDefault();
    row.classList.add('drag');
  };
  row.ondragleave = () => row.classList.remove('drag');
  row.ondrop = (e) => {
    e.preventDefault();
    row.classList.remove('drag');
    loadFile(kind, e.dataTransfer.files[0]);
  };
  row.querySelector('.remove').onclick = () => {
    serial[kind]++;
    maps[kind] = null;
    example = false;
    mapsChanged = true;
    refresh();
    compute();
  };
}
async function loadExample() {
  const tickets = kinds.map((k) => ++serial[k]);
  loading++;
  buttons();
  try {
    const response = await fetch(exampleDepth);
    if (!response.ok) throw new Error('Example image unavailable.');
    const depth = await decodeMap(await response.blob(), 'cameo-depth.png', 'depth');
    if (kinds.some((k, i) => tickets[i] !== serial[k])) return;
    maps = { depth, normal: null, object: null };
    example = true;
    mapsChanged = true;
    Object.assign(settings, defaults);
    for (const id of numeric) $(id).value = settings[id];
    setDimensions(depth);
    setLock(true);
    tab = 'model';
    $('camera').value = 'iso';
    viewer?.fit();
    refresh();
    compute();
  } catch (error) {
    refresh();
    status(error.message, 'error');
  } finally {
    loading--;
    buttons();
  }
}
function setLock(value) {
  locked = value;
  $('lock').setAttribute('aria-pressed', String(value));
  $('lock').innerHTML = value ? '<i data-lucide="link-2"></i>' : '<i data-lucide="unlink-2"></i>';
  createIcons({ icons, root: $('lock') });
}
$('lock').onclick = () => {
  if (valid()) aspect = settings.width / settings.height;
  setLock(!locked);
};
$('image-ratio').onclick = () => {
  const source = maps.depth || maps.normal;
  if (!source) return;
  setDimensions(source);
  setLock(true);
  compute();
};
$('mirror').onchange = () => {
  settings.mirror = $('mirror').checked;
  compute();
};
for (const id of numeric)
  $(id).oninput = () => {
    if ($(id).validity.valid) {
      settings[id] = $(id).valueAsNumber;
      if (locked && (id === 'width' || id === 'height')) {
        const peer = id === 'width' ? 'height' : 'width';
        settings[peer] =
          Math.round(100 * (id === 'width' ? settings.width / aspect : settings.height * aspect)) / 100;
        $(peer).value = settings[peer];
      }
    }
    compute();
  };
$('compression').oninput = () => {
  settings.compression = Number($('compression').value) / 100;
  refresh();
  compute();
};
const promptHint = 'Paste into Gemini with your photo, then load the depth PNG.';
$('photo-style').onchange = () => {
  $('prompt-feedback').textContent = promptHint;
  $('prompt-fallback').hidden = true;
};
for (const button of all('[data-prompt]')) {
  const name = button.textContent;
  let reset;
  button.onclick = async () => {
    const kind = button.dataset.prompt;
    const prompt =
      kind === 'depth'
        ? depthPrompts[$('photo-style').value]
        : kind === 'object'
          ? objectPrompt
          : normalPrompt;
    const fallback = $('prompt-fallback');
    fallback.hidden = true;
    try {
      await navigator.clipboard.writeText(prompt);
      button.textContent = 'Copied';
      $('prompt-feedback').textContent =
        kind === 'depth' ? promptHint : 'Attach the original photo and accepted depth PNG in Gemini.';
      clearTimeout(reset);
      reset = setTimeout(() => {
        button.textContent = name;
      }, 1500);
    } catch {
      fallback.value = prompt;
      fallback.hidden = false;
      fallback.focus();
      fallback.select();
      $('prompt-feedback').textContent = 'Copy the selected prompt, then open Gemini.';
    }
  };
}
$('mix').oninput = () => {
  settings.mix = Number($('mix').value) / 100;
  refresh();
  compute();
};
$('convention').onchange = () => {
  settings.flipGreen = $('convention').value === 'dx';
  compute();
};
$('resolution').onchange = () => {
  settings.resolution = Number($('resolution').value);
  compute();
};
for (const id of ['positive', 'negative'])
  $(id).onclick = () => {
    settings.negative = id === 'negative';
    refresh();
    compute();
  };
all('[data-tab]').forEach((button) => (button.onclick = () => displayTab(button.dataset.tab)));
$('camera').onchange = () => viewer?.fit($('camera').value);
$('viewport').addEventListener('pointermove', (e) => {
  if (e.buttons === 1) $('camera').value = 'orbit';
});
$('in').onclick = () => viewer?.zoom(1.2);
$('out').onclick = () => viewer?.zoom(1 / 1.2);
$('fit').onclick = () => {
  viewer?.fit();
  $('camera').value = 'iso';
};
$('example').onclick = loadExample;
$('help').onclick = () => $('guide').showModal();
$('close-help').onclick = () => $('guide').close();
let exportName = 'relief';
$('export').onclick = () => {
  exportName =
    $('project')
      .textContent.trim()
      .replace(/[^a-zA-Z0-9._-]+/g, '-') + (settings.negative ? '-negative' : '');
  exporting = true;
  buttons();
  status('Preparing STL…', 'busy');
  worker.postMessage({ type: 'export' });
};
loadExample();
