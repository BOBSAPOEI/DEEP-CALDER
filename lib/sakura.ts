import * as THREE from "three";

/**
 * A cherry blossom frozen in the ice: five notched petals cupped around a dark-pink centre, a ring of fine
 * stamens with pollen tips, and a few loose petals caught in the ice around it. Built in code, sized by `r`
 * (the blossom's radius).
 */

/** One petal lying along +Y from the centre, notched at the tip, cupped, with a white→pink vertex gradient. */
function petalGeometry(len: number) {
  const w = len * 0.62;
  const ROWS = 22;
  const COLS = 14;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const base = new THREE.Color("#d9467a");
  const mid = new THREE.Color("#f6b3c9");
  const tip = new THREE.Color("#fff1f5");
  const c = new THREE.Color();
  for (let j = 0; j <= ROWS; j++) {
    const v = j / ROWS;
    // narrow claw at the base, widest past the middle, rounding off at the tip
    const hw = w * 0.5 * Math.pow(Math.sin(Math.min(v, 0.97) * Math.PI * 0.62 + 0.05), 1.15) * (1 - Math.pow(Math.max(0, v - 0.8) / 0.2, 2) * 0.35);
    for (let i = 0; i <= COLS; i++) {
      const u = (i / COLS) * 2 - 1;
      // the notch: the middle of the tip falls short of the two lobes
      const notch = 0.13 * Math.pow(1 - Math.abs(u), 2.2) * THREE.MathUtils.smoothstep(v, 0.72, 1);
      const y = v * len * (1 - notch);
      const x = u * hw;
      // cup: the edges curl up, the petal arches away from the centre and lifts at the tip
      const z = u * u * len * 0.16 * v + Math.sin(v * Math.PI) * len * 0.1 + v * v * len * 0.22;
      pos.push(x, y, z);
      if (v < 0.35) c.copy(base).lerp(mid, v / 0.35);
      else c.copy(mid).lerp(tip, Math.min(1, (v - 0.35) / 0.5));
      // faint veins
      const vein = 1 - 0.06 * Math.pow(Math.abs(Math.sin(u * 7)), 8) * v;
      col.push(c.r * vein, c.g * vein, c.b * vein);
    }
  }
  for (let j = 0; j < ROWS; j++)
    for (let i = 0; i < COLS; i++) {
      const a = j * (COLS + 1) + i;
      const b = a + COLS + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function createSakura(r: number) {
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const petalMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.55,
    sheen: 1,
    sheenRoughness: 0.4,
    sheenColor: new THREE.Color("#ffd6e4"),
    side: THREE.DoubleSide,
    emissive: new THREE.Color("#ff8fb3"),
    emissiveIntensity: 0.22, // it glows faintly from inside the ice
  });
  disposables.push(petalMat);

  const petal = petalGeometry(r);
  disposables.push(petal);
  const blossom = new THREE.Group();
  const petals: { m: THREE.Mesh; baseX: number }[] = [];
  const loose: { m: THREE.Mesh; a: number; rad: number; z: number; spin: THREE.Vector3 }[] = [];
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(petal, petalMat);
    m.rotation.z = (i / 5) * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
    m.rotation.x = -0.18 + (Math.random() - 0.5) * 0.1; // open, cupped forward
    petals.push({ m, baseX: m.rotation.x });
    blossom.add(m);
  }

  // centre: a deep pink cup
  const centre = new THREE.Mesh(new THREE.SphereGeometry(r * 0.14, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#a3194a", roughness: 0.7, emissive: "#5a0a24", emissiveIntensity: 0.3 }));
  centre.rotation.x = -Math.PI / 2;
  centre.scale.z = 0.5;
  blossom.add(centre);
  disposables.push(centre.geometry, centre.material as THREE.Material);

  // stamens: fine filaments fanning out from the centre, each tipped with a yellow anther
  const N = 34;
  const filGeo = new THREE.CylinderGeometry(r * 0.006, r * 0.008, 1, 4, 1, true);
  filGeo.translate(0, 0.5, 0);
  const filMat = new THREE.MeshStandardMaterial({ color: "#ffe9f0", roughness: 0.6, emissive: "#ffb3c8", emissiveIntensity: 0.15 });
  const antGeo = new THREE.SphereGeometry(r * 0.025, 8, 6);
  const antMat = new THREE.MeshStandardMaterial({ color: "#f2c14e", roughness: 0.5, emissive: "#a06a10", emissiveIntensity: 0.35 });
  const fil = new THREE.InstancedMesh(filGeo, filMat, N);
  const ant = new THREE.InstancedMesh(antGeo, antMat, N);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + Math.random() * 0.2;
    const tilt = 0.45 + Math.random() * 0.35;
    const len = r * (0.32 + Math.random() * 0.14);
    const dir = new THREE.Vector3(Math.cos(a) * Math.sin(tilt), Math.sin(a) * Math.sin(tilt), Math.cos(tilt)).normalize();
    q.setFromUnitVectors(up, dir);
    m4.compose(new THREE.Vector3(0, 0, r * 0.03), q, new THREE.Vector3(1, len, 1));
    fil.setMatrixAt(i, m4);
    m4.compose(dir.clone().multiplyScalar(len).add(new THREE.Vector3(0, 0, r * 0.03)), q, new THREE.Vector3(1, 1, 1));
    ant.setMatrixAt(i, m4);
  }
  blossom.add(fil, ant);
  disposables.push(filGeo, filMat, antGeo, antMat);
  root.add(blossom);

  // a few loose petals frozen in the ice around it, mid-fall
  const small = petalGeometry(r * 0.42);
  disposables.push(small);
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(small, petalMat);
    const a = i * 1.7 + 0.4;
    const z = (i % 2 ? 1 : -1) * r * 0.35;
    m.position.set(Math.cos(a) * r * 1.25, Math.sin(a) * r * 1.0, z);
    m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    loose.push({ m, a, rad: r * 1.15, z, spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5) });
    root.add(m);
  }

  // alive: it breathes open a little; hover opens it wide, a click sends the loose petals swirling round it
  let hover = 0;
  let hoverT = 0;
  let swirl = 0;
  const ease = (v: number, to: number, k: number, dt: number) => v + (to - v) * (1 - Math.exp(-k * dt));
  const update = (dt: number, t: number) => {
    hover = ease(hover, hoverT, 3, dt);
    swirl = Math.max(0, swirl - dt * 0.35);
    const open = 0.04 * Math.sin(t * 0.8) + hover * 0.38;
    for (const p of petals) p.m.rotation.x = p.baseX - open;
    blossom.rotation.z += dt * (0.05 + hover * 0.3);
    petalMat.emissiveIntensity = 0.22 + hover * 0.25;
    for (const l of loose) {
      l.a += dt * (0.08 + swirl * swirl * 4);
      const rr = l.rad * (1 + swirl * 0.15);
      l.m.position.set(Math.cos(l.a) * rr, Math.sin(l.a) * rr * 0.85, l.z + Math.sin(t + l.a) * r * 0.05);
      l.m.rotation.x += l.spin.x * dt * (0.3 + swirl * 6);
      l.m.rotation.y += l.spin.y * dt * (0.3 + swirl * 6);
    }
  };

  return {
    root,
    update,
    hover: (on: boolean) => (hoverT = on ? 1 : 0),
    click: () => (swirl = 1),
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
