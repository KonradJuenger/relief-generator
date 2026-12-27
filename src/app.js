import './style.css';
import { setupLanguage, t } from './language.js';
import { printControls } from './print-controls.js';
import { maskEditor } from './mask-editor.js';
import profileDepth from './assets/profiles-depth.png';
import profileMask from './assets/profiles-mask.png';
import cylinderDepth from './assets/cylinders.png';
import {
  createIcons,
  Copy,
  Mountain,
  CircleHelp,
  Box,
  ChevronDown,
  Scan,
  Image,
  Layers,
  Upload,
  X,
  Link2,
  Unlink2,
  FlipVertical2,
} from 'lucide';
import { Viewer } from './viewer.js';
import { decodeMap } from './maps.js';
import exampleDepth from './assets/cameo-depth.png';
import { prompts } from './prompts.js';

const icons = {
  Copy,
  Mountain,
  CircleHelp,
  Box,
  ChevronDown,
  Scan,
  Image,
  Layers,
  Upload,
  X,
  Link2,
  Unlink2,
  FlipVertical2,
};
const $ = (id) => document.getElementById(id);
const all = (selector) => [...document.querySelectorAll(selector)];
setupLanguage($('language'), () => {
  $('prompt-fallback').hidden = true;
  $('prompt-feedback').textContent = t(promptHint);
  resetPrompts();
  refresh();
  if (metrics && mesh) showMetrics();
  if (lastStatus) status(...lastStatus);
});
createIcons({ icons });
let viewer;
try {
  viewer = new Viewer($('viewport'));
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
  resolution: 1024,
  mix: 0.5,
  profile: 0,
  smoothing: 0,
  stagger: 0,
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
const format = (n) => n.toLocaleString(document.documentElement.lang, { maximumFractionDigits: 2 });
let metrics, lastStatus;
const hasMaps = () => Boolean(maps.depth || maps.normal);
const valid = () => numeric.every((id) => $(id).validity.valid);
function status(message, state = 'ready') {
  lastStatus = [message, state];
  $('status').lastElementChild.textContent = t(message);
  $('status').dataset.state = state;
}
function buttons() {
  $('export').disabled = Boolean(!mesh || pending || exporting || loading || !valid() || !hasMaps());
}
const showPrint = printControls(viewer);
function displayTab(next = tab) {
  tab = next === 'model' || (next === 'print' && viewer && hasMaps()) || maps[next] ? next : 'model';
  all('[data-tab]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.tab === tab));
    if (button.dataset.tab === 'print') {
      button.hidden = !viewer;
      button.disabled = !hasMaps();
      return;
    }
    button.disabled = button.dataset.tab !== 'model' && !maps[button.dataset.tab];
    button.hidden = ['normal', 'object'].includes(button.dataset.tab) && !maps[button.dataset.tab];
  });
  const model = tab === 'model' || tab === 'print';
  $('viewport').hidden = !model;
  $('image-stage').hidden = model;
  $('map-preview').hidden = tab === 'object';
  showMask(tab === 'object', maps.object, matchingObjects() ? maps.depth : null);
  if (!model) {
    $('map-preview').src = maps[tab].preview;
    $('map-preview').alt = t(tab === 'depth' ? 'Depth' : tab === 'object' ? 'Mask' : 'Normal map');
  } else viewer?.layout();
  document.querySelector('.view-select').hidden = !model || !viewer;
  document.querySelector('.view-tools').hidden = !model || !viewer;
  const notice = !hasMaps()
    ? 'Add a depth map or normal map.'
    : model && !viewer
      ? '3D preview requires WebGL 2. Map previews and STL export are available.'
      : '';
  $('stage-message').textContent = t(notice);
  $('stage-message').hidden = !notice;
  showPrint(tab === 'print', mesh);
}
function aspectMismatch(a, b) {
  return (
    a &&
    b &&
    Math.abs(Math.log((a.sourceWidth * b.sourceHeight) / (a.sourceHeight * b.sourceWidth))) > 0.015
  );
}
const matchingObjects = () => maps.depth && maps.object && !aspectMismatch(maps.depth, maps.object);
const showMask = maskEditor(() => {
  mapsChanged = true;
  compute();
});
function syncPercent(id) {
  $(id).style.setProperty('--progress', (100 * $(id).valueAsNumber) / Number($(id).max) + '%');
  $(id + '-value').value = $(id).value + '%';
}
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
      row.querySelector('small').textContent = t('Choose image…');
    }
    row.querySelector('.remove').hidden = !map;
  }
  $('project').textContent = example
    ? t(
        example === 'profiles'
          ? 'Cylinder and sphere'
          : example === 'cylinders'
            ? 'Crossed cylinders'
            : 'Portrait stamp',
      )
    : (maps.depth || maps.normal)?.name.replace(/\.[^.]+$/, '') || t('Untitled relief');
  const ratioMap = maps.depth || maps.normal;
  $('image-ratio').disabled = !ratioMap;
  $('image-ratio').title = ratioMap
    ? t('Match image ratio and lock dimensions') +
      ' (' +
      ratioMap.sourceWidth +
      ' × ' +
      ratioMap.sourceHeight +
      ' px)'
    : t('Load an image first');
  $('z-controls').hidden = !maps.depth;
  $('z-hint').textContent = t(
    example === 'profiles'
      ? 'Compare 6 mm with 2 mm. Keep spacing at zero.'
      : example === 'cylinders'
        ? '20 mm is full depth. Try 2 mm for one tenth.'
        : 'Lower values flatten the relief without changing its outline.',
  );
  syncDepth();
  $('mirror').checked = settings.mirror;
  const influence = maps.depth ? (maps.normal ? settings.mix : 0) : maps.normal ? 1 : 0;
  $('mix').value = Math.round(influence * 100);
  syncPercent('mix');
  const paired = Boolean(maps.depth && maps.normal);
  $('advanced-active').hidden = !maps.normal;
  $('object-controls').hidden = !matchingObjects();
  for (const id of ['profile', 'stagger', 'smoothing']) {
    $(id).value = Math.round(settings[id] * 100);
    syncPercent(id);
  }
  $('normal-blend-label').textContent = t(matchingObjects() ? 'Normal detail' : 'Normal blend');
  $('mix').hidden = !paired;
  $('mix-value').closest('.blend').hidden = !paired;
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
// During a long rebuild keep only the latest settings from a slider drag.
let building = false,
  queued = false;
function compute() {
  queued = false;
  revision++;
  clearTimeout(timer);
  pending = hasMaps() && valid();
  buttons();
  if (!hasMaps()) {
    mesh = null;
    viewer?.clear();
    for (const id of ['bounds', 'triangles', 'file-size']) $(id).textContent = '—';
    metrics = null;
    status(maps.object ? 'Load a depth map to use the mask.' : 'Waiting for a source map');
    return;
  }
  if (!valid()) {
    status('Enter dimensions within the allowed range.', 'error');
    return;
  }
  status('Building relief…', 'busy');
  timer = setTimeout(buildLatest, 60);
}
function buildLatest() {
  if (building) {
    queued = true;
    return;
  }
  building = true;
  queued = false;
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
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 15000);
        status('STL exported');
      }
    } catch (error) {
      status('Could not save STL.', 'error');
      console.error(error);
    } finally {
      exporting = false;
      buttons();
    }
    return;
  }
  if (data.id !== undefined) {
    building = false;
    if (queued) buildLatest();
    if (data.id !== revision) return;
  }
  pending = false;
  if (data.type === 'error') {
    if (data.id !== undefined) {
      mesh = null;
      viewer?.clear();
      showPrint(tab === 'print', null);
    }
    exporting = false;
    status(data.message, 'error');
    buttons();
    return;
  }
  mesh = data.mesh;
  viewer?.setMesh(mesh);
  showPrint(tab === 'print', mesh);
  metrics = { triangles: data.triangles, peak: data.peak };
  showMetrics();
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
function showMetrics() {
  const { triangles, peak } = metrics;
  const bytes = 84 + 50 * triangles;
  $('bounds').textContent = [mesh.width, mesh.height, peak].map(format).join(' × ') + ' mm';
  $('triangles').textContent = format(triangles) + ' ' + t('triangles');
  $('file-size').textContent =
    bytes >= 1e6 ? format(bytes / 1e6) + ' MB' : format(bytes / 1000) + ' kB';
}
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
  status(t('Reading') + ' ' + file.name + '…', 'busy');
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
    if (ticket === serial[kind])
      status(
        t('Could not read') +
          ' ' +
          file.name +
          '. ' +
          t(error.name === 'Error' ? error.message : 'Check the image format.'),
        'error',
      );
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
async function loadExample(kind = 'profiles') {
  const cylinders = kind === 'cylinders',
    profiles = kind === 'profiles';
  const tickets = kinds.map((k) => ++serial[k]);
  loading++;
  buttons();
  try {
    const response = await fetch(profiles ? profileDepth : cylinders ? cylinderDepth : exampleDepth);
    if (!response.ok) throw new Error('Example image unavailable.');
    const depth = await decodeMap(
      await response.blob(),
      profiles ? 'profiles-depth.png' : cylinders ? 'cylinders.png' : 'cameo-depth.png',
      'depth',
    );
    const object = profiles
      ? await decodeMap(await (await fetch(profileMask)).blob(), 'profiles-mask.png', 'object')
      : null;
    if (kinds.some((k, i) => tickets[i] !== serial[k])) return;
    maps = { depth, normal: null, object };
    example = kind;
    mapsChanged = true;
    Object.assign(settings, defaults);
    if (profiles) Object.assign(settings, { width: 42, height: 18, depth: 2, mirror: false });
    if (cylinders) Object.assign(settings, { depth: 2, mirror: false });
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
    status('Example image unavailable.', 'error');
    console.error(error);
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
function syncDepth() {
  const slider = $('z-range');
  if (document.activeElement !== slider || settings.depth > Number(slider.max))
    slider.max = Math.max(20, settings.depth);
  slider.value = settings.depth;
  slider.style.setProperty(
    '--progress',
    (100 * (slider.valueAsNumber - 0.1)) / (Number(slider.max) - 0.1) + '%',
  );
}
$('z-range').oninput = () => {
  $('depth').value = $('z-range').value;
  $('depth').oninput();
};
for (const id of numeric)
  $(id).oninput = () => {
    if ($(id).validity.valid) {
      settings[id] = $(id).valueAsNumber;
      if (id === 'depth') syncDepth();
      if (locked && (id === 'width' || id === 'height')) {
        const peer = id === 'width' ? 'height' : 'width';
        settings[peer] =
          Math.round(100 * (id === 'width' ? settings.width / aspect : settings.height * aspect)) / 100;
        $(peer).value = settings[peer];
      }
    }
    compute();
  };
for (const id of ['profile', 'stagger', 'smoothing'])
  $(id).oninput = () => {
    settings[id] = $(id).valueAsNumber / 100;
    syncPercent(id);
    compute();
  };
const promptHint = 'Tap a style to copy its English prompt. Send it to Gemini with your photo.';
const promptLabels = { object: 'Copy mask prompt', normal: 'Copy normal prompt' };
let copyTimer;
function resetPrompts() {
  clearTimeout(copyTimer);
  for (const button of all('[data-prompt]')) {
    button.classList.remove('copied');
    const label = promptLabels[button.dataset.prompt];
    if (label) button.textContent = t(label);
  }
}
for (const button of all('[data-prompt]')) {
  button.onclick = async () => {
    const kind = button.dataset.prompt;
    const prompt = prompts[kind];
    resetPrompts();
    const fallback = $('prompt-fallback');
    fallback.hidden = true;
    try {
      await navigator.clipboard.writeText(prompt);
      if (promptLabels[kind]) button.textContent = t('Copied');
      else button.classList.add('copied');
      $('prompt-feedback').textContent = promptLabels[kind]
        ? t(promptHint)
        : button.querySelector('b').textContent + ' · ' + t('Copied. Send to Gemini with your photo.');
      copyTimer = setTimeout(() => {
        resetPrompts();
        $('prompt-feedback').textContent = t(promptHint);
      }, 2600);
    } catch {
      button.closest('.prompt-actions').after(fallback);
      fallback.value = prompt;
      fallback.hidden = false;
      fallback.focus();
      fallback.select();
      $('prompt-feedback').textContent = t('Copy the selected prompt, then open Gemini.');
    }
  };
}
$('mix').oninput = () => {
  settings.mix = Number($('mix').value) / 100;
  syncPercent('mix');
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
$('fit').onclick = () => {
  viewer?.fit();
  $('camera').value = 'iso';
};
$('example').onchange = () => {
  loadExample($('example').value);
  $('example').value = '';
};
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
