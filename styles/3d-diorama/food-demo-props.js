/** Purpose-built props for the microwave food demonstration. Front faces +Z. */
export function buildMicrowaveOven(THREE, spec = {}) {
  const root = new THREE.Group();
  const enamel = new THREE.MeshStandardMaterial({ color: 0xe7e4dc, roughness: 0.38, metalness: 0.25 });
  const inner = new THREE.MeshStandardMaterial({ color: 0x8c949b, roughness: 0.55, metalness: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x202c36, roughness: 0.32, metalness: 0.35 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x304553, roughness: 0.18, metalness: 0.2, transparent: true, opacity: 0.5 });
  const light = new THREE.MeshStandardMaterial({ color: 0xcaf5f2, emissive: 0x44aaa2, emissiveIntensity: 0.6 });
  const box = (parent, name, x, y, z, w, h, d, mat) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.name = name; mesh.position.set(x, y, z); parent.add(mesh); return mesh;
  };
  // Separate panels leave a real open cavity rather than a dark decal.
  box(root, 'back', 0, 0.53, -0.38, 1.64, 1.02, 0.10, enamel);
  box(root, 'left', -0.77, 0.53, 0, 0.10, 1.02, 0.8, enamel);
  box(root, 'right', 0.77, 0.53, 0, 0.10, 1.02, 0.8, enamel);
  box(root, 'ceiling', 0, 1.0, 0, 1.64, 0.09, 0.8, enamel);
  box(root, 'floor', 0, 0.06, 0, 1.64, 0.12, 0.8, enamel);
  box(root, 'cavity-back', -0.17, 0.54, -0.32, 1.12, 0.76, 0.025, inner);
  box(root, 'control-panel', 0.56, 0.53, 0.41, 0.35, 0.87, 0.05, dark);
  box(root, 'display', 0.56, 0.77, 0.45, 0.22, 0.11, 0.025, light);
  for (let i = 0; i < 3; i++) box(root, `button-${i}`, 0.56, 0.58 - i * 0.13, 0.45, 0.18, 0.06, 0.025, enamel);
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.025, 40), new THREE.MeshStandardMaterial({color: 0xc9e5e4, roughness: 0.16, metalness: 0.14}));
  plate.name = 'turntable'; plate.position.set(-0.16, 0.15, 0); root.add(plate);
  const door = new THREE.Group(); door.name = 'door-hinge'; door.position.set(-0.77, 0, 0.42); root.add(door);
  box(door, 'door-glass', 0.56, 0.54, 0.025, 1.08, 0.72, 0.06, glass);
  for (const [x,y,w,h] of [[0.56,0.12,1.18,0.12],[0.56,0.96,1.18,0.12],[0.02,0.54,0.1,0.74],[1.1,0.54,0.1,0.74]]) box(door, 'door-frame', x,y,0.04,w,h,0.1,enamel);
  box(door, 'handle', 1.03, 0.54, 0.13, 0.07, 0.45, 0.08, dark);
  // Fine, real mesh grille on the door, visible in close-up.
  for (let i = 0; i <= 25; i++) box(door, 'mesh-vertical', 0.06+i*0.04, 0.54, 0.065, 0.007, 0.68, 0.006, dark);
  for (let i = 0; i <= 17; i++) box(door, 'mesh-horizontal', 0.56, 0.21+i*0.039, 0.066, 1.0, 0.007, 0.006, dark);
  root.userData.parts = { door, plate };
  return root;
}

export function buildCutPotato(THREE, spec = {}) {
  const root = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0x9f623a, roughness: 0.93 });
  const flesh = new THREE.MeshStandardMaterial({ color: 0xf5d68b, roughness: 0.9 });
  const core = new THREE.MeshStandardMaterial({ color: 0xf5edca, roughness: 0.92 });
  const cool = new THREE.MeshStandardMaterial({ color: 0xa4cbd1, roughness: 0.95 });
  const grain = new THREE.MeshStandardMaterial({ color: 0xd6b16c, roughness: 1 });
  const spot = new THREE.MeshStandardMaterial({ color: 0x754323, roughness: 1 });
  const halves = [];
  for (let i = 0; i < 2; i++) {
    const half = new THREE.Group(); root.add(half); halves.push(half);
    // Hemisphere is cut along Y, tilted so the cross-section faces the camera.
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.5, 40, 24, 0, Math.PI * 2, 0, Math.PI / 2), skin);
    shell.scale.set(1.35, 0.72, 0.86); shell.rotation.x = -Math.PI / 2; half.add(shell);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.49, 48), flesh);
    face.scale.set(1.35, 0.86, 1); face.position.z = i === 0 ? 0.003 : 0.004; half.add(face);
    const center = new THREE.Mesh(new THREE.CircleGeometry(0.26, 40), core);
    center.scale.set(1.35, 0.86, 1); center.position.z = 0.006; half.add(center);
    // This optional tinted patch is an explanatory graphic, not a temperature measurement.
    if (spec.showColdRegion === true) {
      const patch = new THREE.Mesh(new THREE.CircleGeometry(0.145, 32), cool);
      patch.name = 'illustrative-cool-region'; patch.scale.set(1.18, 0.7, 1);
      patch.position.set(0.035, -0.025, 0.008); half.add(patch);
    }
    // Small irregular pores add visual texture to the exposed flesh.
    for (let j = 0; j < 28; j++) {
      const a = j * 2.39996, radius = 0.11 + 0.32 * ((j * 7 % 29) / 29);
      const pore = new THREE.Mesh(new THREE.CircleGeometry(0.006 + (j % 3) * 0.002, 8), grain);
      pore.position.set(Math.cos(a) * radius * 1.3, Math.sin(a) * radius * 0.82, 0.011);
      half.add(pore);
    }
    // Warm rim and pale center communicate the contrast without claiming a measured temperature.
    for (let j = 0; j < 18; j++) {
      const a = j * 2.39996, radius = 0.20 + 0.22 * ((j % 5) / 5);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.009 + (j % 3) * 0.003, 7, 5), spot);
      dot.position.set(Math.cos(a) * radius * 1.35, Math.sin(a) * radius * 0.86, 0.008); half.add(dot);
    }
  }
  const whole = new THREE.Mesh(new THREE.SphereGeometry(0.5, 40, 24), skin);
  whole.name = 'whole-potato'; whole.scale.set(1.35, 0.86, 0.72); whole.position.y = 0.42; root.add(whole);
  if (spec.showPlate === true) {
    const plateMat = new THREE.MeshStandardMaterial({ color: 0xeee7d9, roughness: 0.34, metalness: 0.05 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xd1c6b4, roughness: 0.4 });
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.22, 0.06, 48), plateMat);
    plate.name = 'food-plate'; plate.position.y = -0.045; plate.scale.z = 0.58; root.add(plate);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.028, 8, 48), rimMat);
    rim.rotation.x = Math.PI / 2; rim.position.y = -0.01; rim.scale.y = 0.58; root.add(rim);
  }
  const knife = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.65, 0.15), new THREE.MeshStandardMaterial({ color: 0xcbd5dc, metalness: 0.75, roughness: 0.22 }));
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.17), new THREE.MeshStandardMaterial({ color: 0x46312a, roughness: 0.7 }));
  grip.position.y = 0.46; knife.add(blade, grip); root.add(knife);
  knife.visible = spec.showKnife === true;
  root.userData.parts = { halves, whole, knife };
  return root;
}

export function updateFoodDemoMechanism(group, spec, progress) {
  const parts = group.userData.parts || {};
  const mix = (a, b, t) => a + (b-a)*t;
  const value = (name, fallback) => {
    const fixed = Number(spec[name]);
    const start = Number(spec[`${name}Start`]);
    const end = Number(spec[`${name}End`]);
    if (Number.isFinite(start) && Number.isFinite(end)) return Math.max(0, Math.min(1, mix(start, end, progress)));
    return Math.max(0, Math.min(1, Number.isFinite(fixed) ? fixed : fallback));
  };
  if (parts.door) parts.door.rotation.y = -value('doorOpen', 0) * Math.PI * 0.56;
  if (parts.halves) {
    const spread = value('cutOpen', 1);
    parts.whole.visible = spread < 0.04;
    for (const half of parts.halves) half.visible = spread >= 0.04;
    parts.halves[0].position.set(-0.52 * spread, 0.42, 0);
    parts.halves[1].position.set(0.52 * spread, 0.42, -0.09);
    parts.halves[0].rotation.y = -0.18 * spread;
    parts.halves[1].rotation.y = 0.18 * spread;
    if (parts.knife) parts.knife.position.set(0, 1.12 - 0.48 * progress, 0.12);
  }
}
