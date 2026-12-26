// Orthographic depth of finite cylinders, in mm. Z points toward the camera.
// The two groups cross in projection but occupy separate depth ranges.
export const cylinders = [
  { center: [-5, 4, 5], radius: 3.2, length: 25, yaw: 32, tilt: -8 },
  { center: [4, -4, 5], radius: 3.7, length: 23, yaw: 45, tilt: 5 },
  { center: [-6, -3, 15], radius: 3.5, length: 22, yaw: -57, tilt: 7 },
  { center: [5, 5, 15], radius: 3.1, length: 24, yaw: -27, tilt: -9 },
];

export function cylinderSurface({ center: [cx, cy, cz], radius, length, yaw, tilt }) {
  const rad = Math.PI / 180;
  const u = Math.cos(yaw * rad),
    v = Math.sin(yaw * rad);
  const c = Math.cos(tilt * rad),
    s = Math.sin(tilt * rad);
  return (x, y) => {
    // Rotate the camera ray into the cylinder's longitudinal plane.
    const along = (x - cx) * u + (y - cy) * v;
    const across = (y - cy) * u - (x - cx) * v;
    if (Math.abs(across) > radius) return 0;
    const half = Math.sqrt(radius * radius - across * across);
    const near = (along * s + half) / c;
    const far = (along * s - half) / c;
    if (s === 0) return Math.abs(along) <= length / 2 ? cz + near : 0;
    // Intersect the interval inside the curved wall with the two end planes.
    const capCenter = (-along * c) / s;
    const capHalf = length / (2 * Math.abs(s));
    const hit = Math.min(near, capCenter + capHalf);
    return hit >= Math.max(far, capCenter - capHalf) ? cz + hit : 0;
  };
}

export function cylinderMap(width = 1024, height = 819) {
  const surfaces = cylinders.map(cylinderSurface);
  const data = new Uint16Array(width * height);
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const x = 40 * (col / (width - 1) - 0.5);
      const y = 32 * (0.5 - row / (height - 1));
      let front = 0;
      for (const surface of surfaces) front = Math.max(front, surface(x, y));
      data[row * width + col] = Math.round((front / 20) * 65535);
    }
  }
  return { width, height, data, channels: 1, depth: 16 };
}

if (import.meta.main) {
  const { writeFileSync } = await import('node:fs');
  const { encode } = await import('fast-png');
  writeFileSync(new URL('../src/assets/cylinders.png', import.meta.url), encode(cylinderMap()));
}
