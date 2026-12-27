import { mergeRegions, splitRegion } from './mask.js';
import { t } from './language.js';

export function maskEditor(changed) {
  const $ = (id) => document.getElementById(id);
  const canvas = $('mask-editor'),
    ctx = canvas.getContext('2d');
  const history = [];
  let map,
    selected = 0,
    mode = 'join',
    stroke,
    base;
  const hint = (message) => {
    $('mask-hint').textContent = t(
      message ||
        (mode === 'split'
          ? 'Draw from edge to edge.'
          : selected
            ? 'Tap an adjacent region.'
            : 'Tap two neighboring regions.'),
    );
  };
  let left = 0,
    top = 0;
  const expand = $('expand-mask');
  function setExpanded(active) {
    $('stage').classList.toggle('expanded', active);
    document.querySelector('aside').inert = active;
    document.querySelector('.workspace-head').inert = active;
    expand.setAttribute('aria-pressed', String(active));
    expand.title = expand.ariaLabel = t(active ? 'Reduce mask' : 'Expand mask');
    stroke = null;
  }
  expand.onclick = () => {
    setExpanded(!$('stage').classList.contains('expanded'));
    render();
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('stage').classList.contains('expanded')) expand.click();
  });
  function render() {
    const { width: w, height: h, data } = map;
    left = top = 0;
    let right = w,
      bottom = h;
    if ($('stage').classList.contains('expanded')) {
      let x0 = w,
        y0 = h,
        x1 = 0,
        y1 = 0;
      for (let i = 0; i < data.length; i++)
        if (data[i]) {
          x0 = Math.min(x0, i % w);
          x1 = Math.max(x1, i % w);
          y0 = Math.min(y0, Math.floor(i / w));
          y1 = Math.max(y1, Math.floor(i / w));
        }
      if (x0 < x1 && y0 < y1) {
        const pad = Math.ceil(Math.max(x1 - x0, y1 - y0) * 0.045);
        left = Math.max(0, x0 - pad);
        top = Math.max(0, y0 - pad);
        right = Math.min(w, x1 + pad + 1);
        bottom = Math.min(h, y1 + pad + 1);
      }
    }
    canvas.width = right - left;
    canvas.height = bottom - top;
    canvas.style.setProperty('--aspect', canvas.width / canvas.height);
    const image = ctx.createImageData(w, h);
    const colors = new Map([[0, [0, 0, 0]]]);
    for (let i = 0; i < data.length; i++) {
      const id = data[i];
      const key = id ? 1 + ((id - 1) % 4096) : 0;
      if (!colors.has(key)) {
        // Assign contrasting display colours, including for repeated source fills.
        const hue = ((key * 0.61803398875) % 1) * 6;
        colors.set(
          key,
          [0, 4, 2].map((n) =>
            Math.round(45 + 200 * Math.max(0, Math.min(1, Math.abs(((hue + n) % 6) - 3) - 1))),
          ),
        );
      }
      const rgb = colors.get(key);
      for (let k = 0; k < 3; k++) image.data[4 * i + k] = id === selected && id ? 255 : rgb[k];
      image.data[4 * i + 3] = 255;
    }
    ctx.putImageData(image, -left, -top);
    if (base?.complete && base.naturalWidth) {
      ctx.globalAlpha = 0.28;
      ctx.drawImage(base, -left, -top, w, h);
      ctx.globalAlpha = 1;
    }
    $('undo').disabled = !history.length;
    hint();
  }
  function update(data) {
    // Limit undo storage on large tablet inputs.
    if (history.length >= Math.min(8, Math.max(1, Math.floor(32e6 / data.byteLength)))) history.shift();
    history.push(map.data);
    map.data = data;
    changed();
    render();
  }
  for (const name of ['split', 'join'])
    $(name).onclick = () => {
      mode = name;
      selected = 0;
      for (const id of ['split', 'join']) $(id).setAttribute('aria-pressed', String(mode === id));
      render();
    };
  $('undo').onclick = () => {
    if (!history.length) return;
    map.data = history.pop();
    selected = 0;
    changed();
    render();
  };
  function point(e) {
    const r = canvas.getBoundingClientRect();
    const x = left + Math.floor(((e.clientX - r.left) * canvas.width) / r.width);
    const y = top + Math.floor(((e.clientY - r.top) * canvas.height) / r.height);
    return [Math.max(0, Math.min(x, map.width - 1)), Math.max(0, Math.min(y, map.height - 1))];
  }
  function trace(e) {
    if (!stroke || stroke.pointer !== e.pointerId) return;
    const [x, y] = point(e),
      dx = x - stroke.x,
      dy = y - stroke.y,
      steps = Math.max(Math.abs(dx), Math.abs(dy));
    for (let i = 1; i <= steps; i++) {
      stroke.pixels.push(
        Math.round(stroke.y + (dy * i) / steps) * map.width + Math.round(stroke.x + (dx * i) / steps),
      );
    }
    ctx.beginPath();
    ctx.moveTo(stroke.x - left, stroke.y - top);
    ctx.lineTo(x - left, y - top);
    ctx.lineWidth = Math.max(2, (canvas.width / canvas.clientWidth) * 2);
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    stroke.x = x;
    stroke.y = y;
  }
  canvas.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    const [x, y] = point(e),
      i = y * map.width + x;
    if (mode === 'split') {
      canvas.setPointerCapture(e.pointerId);
      stroke = { x, y, pixels: [i], pointer: e.pointerId };
      return;
    }
    const next = map.data[i];
    if (!selected || !next || next === selected) {
      selected = selected === next ? 0 : next;
      render();
      return;
    }
    const merged = mergeRegions(map.data, map.width, selected, next);
    selected = 0;
    if (merged) update(merged);
    else {
      render();
      hint('Only neighboring regions can merge.');
    }
  };
  canvas.onpointermove = trace;
  canvas.onpointercancel = () => {
    stroke = null;
    render();
  };
  canvas.onpointerup = (e) => {
    if (!stroke || stroke.pointer !== e.pointerId) return;
    trace(e);
    const split = splitRegion(map.data, map.width, map.height, stroke.pixels);
    stroke = null;
    if (split) update(split);
    else {
      render();
      hint('Extend the line past both edges.');
    }
  };
  return (visible, object, depth) => {
    expand.hidden = canvas.hidden = $('mask-tools').hidden = !visible;
    if (map !== object) {
      history.length = 0;
      map = object;
      selected = 0;
      base = null;
    }
    if (!visible) {
      stroke = null;
      if ($('stage').classList.contains('expanded')) setExpanded(false);
      return;
    }
    if (depth && base?.src !== depth.preview) {
      base = new Image();
      base.onload = () => {
        if (!canvas.hidden) render();
      };
      base.src = depth.preview;
    } else if (!depth) base = null;
    render();
  };
}
