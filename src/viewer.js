import * as THREE from 'three';
import { filament } from './filament.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

function floorGrid(size) {
  const pos = [],
    colors = [],
    half = 36,
    step = size / 13;
  const background = new THREE.Color('#f1f1f1'),
    ink = new THREE.Color('#cccccc');
  const color = new THREE.Color();
  function point(x, y) {
    pos.push(x * step, y * step, -0.07);
    color.copy(background).lerp(ink, 0.52 * Math.exp(-(x * x + y * y) / 290));
    colors.push(color.r, color.g, color.b);
  }
  for (let i = -half; i <= half; i++)
    for (let j = -half; j < half; j++) {
      point(i, j);
      point(i, j + 1);
      point(j, i);
      point(j + 1, i);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true }));
}

function surfaceColors(mesh) {
  const { w, h, positions, width, height } = mesh;
  const colors = new Float32Array(positions.length);
  const step = Math.min(width / (w - 1), height / (h - 1));
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      let occlusion = 0;
      for (const [dx, dy] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        let horizon = 0;
        for (let r = 2; r < Math.max(w, h) / 3; r *= 2) {
          const a = x + r * dx,
            b = y + r * dy;
          if (a < 0 || a >= w || b < 0 || b >= h) break;
          horizon = Math.max(
            horizon,
            (positions[3 * (b * w + a) + 2] - positions[3 * i + 2]) / (r * step),
          );
        }
        occlusion += horizon / Math.hypot(1, horizon);
      }
      const tone = 0.79 - 0.095 * occlusion;
      colors.set([tone, tone, tone], 3 * i);
    }
  colors.fill(0.65, w * h * 3);
  return colors;
}

export class Viewer {
  constructor(host) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    host.append(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 10000);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.maxPolarAngle = Math.PI * 0.494;
    this.controls.minZoom = 0.25;
    this.controls.maxZoom = 12;
    this.controls.zoomSpeed = 1.15;
    this.controls.addEventListener('change', () => this.draw());
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    this.key = new THREE.DirectionalLight(0xffffff, 2.55);
    this.scene.add(this.key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.26);
    fill.position.set(1, 1, 1);
    this.scene.add(fill);
    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      flatShading: true,
    });
    this.resize = new ResizeObserver(() => this.layout());
    this.resize.observe(host);
  }
  showPrint(data, layer) {
    if (this.print && this.printData !== data) {
      this.scene.remove(this.print);
      this.print.geometry.dispose();
      this.print.material.dispose();
      this.print = null;
    }
    this.printData = data;
    if (data && !this.print) {
      this.print = filament(data, this.mesh);
      this.scene.add(this.print);
    }
    if (this.model) this.model.visible = !data;
    if (data) {
      this.print.geometry.instanceCount = data.ends[layer - 1];
      this.print.material.uniforms.cut.value = layer * data.layerHeight;
    }
    this.draw();
  }
  setMesh(mesh) {
    if (this.print) this.showPrint(null);
    if (this.model) {
      this.scene.remove(this.model);
      this.model.geometry.dispose();
    }
    const old = this.mesh;
    this.mesh = mesh;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(surfaceColors(mesh), 3));
    geometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
    geometry.computeVertexNormals();
    this.model = new THREE.Mesh(geometry, this.material);
    this.scene.add(this.model);
    if (!old || old.width !== mesh.width || old.height !== mesh.height) {
      if (this.grid) {
        this.scene.remove(this.grid);
        this.grid.geometry.dispose();
        this.grid.material.dispose();
      }
      this.grid = floorGrid(Math.max(mesh.width, mesh.height));
      this.scene.add(this.grid);
      this.fit();
    }
    this.draw();
  }
  clear() {
    if (this.print) this.showPrint(null);
    this.mesh = null;
    if (this.model) {
      this.scene.remove(this.model);
      this.model.geometry.dispose();
      this.model = null;
    }
    this.draw();
  }
  fit(preset = 'iso') {
    if (!this.mesh) return;
    const { width, height, peak } = this.mesh,
      size = Math.max(width, height, peak);
    const direction =
      preset === 'top' ? [0, -0.001, 1] : preset === 'front' ? [0, -1, 0.21] : [0.83, -1.23, 1.05];
    this.controls.target.set(0, 0, peak * 0.24);
    this.camera.position
      .fromArray(direction)
      .normalize()
      .multiplyScalar(size * 3)
      .add(this.controls.target);
    this.camera.far = size * 20;
    this.camera.near = size * 0.001;
    this.camera.zoom = 1;
    this.controls.update();
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    const extent = (axis) =>
      Math.abs(axis.x) * width + Math.abs(axis.y) * height + Math.abs(axis.z) * peak;
    this.frame = { width: extent(right), height: extent(up) };
    this.layout();
  }
  layout() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h || !this.mesh) return;
    this.renderer.setSize(w, h, false);
    if (!this.frame) return;
    const span = Math.max(this.frame.height * 1.25, (this.frame.width * 1.24) / (w / h));
    this.camera.top = span / 2;
    this.camera.bottom = -span / 2;
    this.camera.right = (span * w) / h / 2;
    this.camera.left = -this.camera.right;
    this.camera.updateProjectionMatrix();
    this.draw();
  }
  draw() {
    // Keep the key above and to the left on screen while the user orbits.
    this.key.position.set(-1.2, 1.15, 1.3).applyQuaternion(this.camera.quaternion);
    this.renderer.render(this.scene, this.camera);
  }
}
