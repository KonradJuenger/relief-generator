import * as THREE from 'three';
import { lineWidth } from './print.js';

// Reuse one capsule per straight run. Its ends are rounded in XY and its
// vertical thickness is one layer. Light stays upper left in camera space.
export function filament({ paths, layerHeight }, mesh) {
  const geometry = new THREE.InstancedBufferGeometry();
  const bead = new THREE.CapsuleGeometry(1, 1, 2, 12);
  geometry.setIndex(bead.index);
  geometry.setAttribute('position', bead.attributes.position);
  const runs = new THREE.InstancedInterleavedBuffer(paths, 5);
  geometry.setAttribute('segment', new THREE.InterleavedBufferAttribute(runs, 4, 0));
  geometry.setAttribute('level', new THREE.InterleavedBufferAttribute(runs, 1, 4));
  // A low-frequency normal from nearby heights keeps shallow details legible
  // when individual extrusions are smaller than a screen pixel.
  const heights = new Float32Array(mesh.w * mesh.h);
  for (let i = 0; i < heights.length; i++) heights[i] = mesh.positions[i * 3 + 2];
  const surface = new THREE.DataTexture(heights, mesh.w, mesh.h, THREE.RedFormat, THREE.FloatType);
  surface.needsUpdate = true;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      surface: { value: surface },
      span: { value: new THREE.Vector2(mesh.width, mesh.height) },
      cut: { value: mesh.peak },
      radius: { value: lineWidth / 2 },
      halfHeight: { value: layerHeight / 2 },
    },
    vertexShader: `
      attribute vec4 segment;
      attribute float level;
      uniform float radius,halfHeight;
      varying vec3 vNormal,vPoint;
      void main(){
        vec2 axis=normalize(segment.zw-segment.xy);
        vec2 side=vec2(axis.y,-axis.x);
        float end=sign(position.y);
        vec2 cap=side*position.x+axis*(position.y-end*.5);
        // Flatten the contact faces where adjacent beads meet.
        float scale=pow(dot(cap,cap)*dot(cap,cap)+pow(abs(position.z),4.),-.25);
        vec2 xy=mix(segment.xy,segment.zw,.5+.5*end)+radius*cap*scale;
        vNormal=normalMatrix*vec3(cap/radius,position.z/halfHeight);
        vPoint=vec3(xy,level+position.z*halfHeight*scale);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(vPoint,1.);
      }`,
    fragmentShader: `
      uniform sampler2D surface;
      uniform vec2 span;
      uniform float cut;
      varying vec3 vNormal,vPoint;
      float elevation(vec2 delta){
        vec2 uv=.5+(vPoint.xy+delta)*vec2(1.,-1.)/span;
        if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return 0.;
        return min(texture2D(surface,uv).r,cut);
      }
      void main(){
        vec3 n=normalize(vNormal);
        vec3 light=normalize(vec3(-1.2,1.15,1.3));
        float diffuse=max(0.,dot(n,light));
        float glint=pow(max(0.,dot(n,normalize(light+vec3(0.,0.,1.)))),18.);
        vec2 dx=vec2(.4,0.),dy=dx.yx;
        vec3 slope=vec3(elevation(-dx)-elevation(dx),elevation(-dy)-elevation(dy),.8);
        float broad=max(0.,dot(mat3(viewMatrix)*normalize(slope),light));
        float shade=.105+.28*diffuse+.36*broad+.045*glint;
        gl_FragColor=vec4(vec3(shade),1.);
        #include <colorspace_fragment>
      }`,
  });
  material.addEventListener('dispose', () => surface.dispose());
  const result = new THREE.Mesh(geometry, material);
  result.frustumCulled = false;
  return result;
}
