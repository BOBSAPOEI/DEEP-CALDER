import * as THREE from "three";

/**
 * The wreck of an Olympic-class liner (after RMS Titanic), built procedurally — no external model.
 * Like the real wreck it lies in two pieces: the bow section upright and half-buried, its forward
 * funnel still standing; the stern a crumpled mass further back; a debris field (boilers, plates,
 * a fallen funnel) between them. Rust PBR textures: Poly Haven (CC0). Rusticles hang from every edge.
 *
 * Ship frame: x along the length (stern 0 → bow L), y up from the keel, z across the beam.
 */
const TEX = "/textures/titanic/";
const L = 110; // whole ship, world units
const HALF_B = 5.6; // half beam
const DEPTH = 8.6; // keel to main deck
const SPLIT_BOW = 0.43; // bow section: u ∈ [0.43, 1]
const SPLIT_STERN = 0.36; // stern section: u ∈ [0, 0.36]

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// cheap deterministic noise
const hash = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};
const noise3 = (x: number, y: number, z: number) =>
  Math.sin(x * 1.7 + Math.sin(y * 2.3)) * Math.cos(z * 1.9 + Math.sin(x * 0.7)) * 0.5 + Math.sin(x * 4.1 + y * 3.7 + z * 2.9) * 0.25;

/** half-beam at u (0 stern … 1 bow): fine entry at the bow, rounded counter stern */
function halfBeam(u: number) {
  const bow = u > 0.8 ? Math.pow(Math.max(0, 1 - Math.pow((u - 0.8) / 0.2, 2.1)), 0.62) : 1;
  const stern = u < 0.12 ? 0.55 + 0.45 * Math.sin((u / 0.12) * Math.PI * 0.5) : 1;
  return HALF_B * bow * stern;
}
/** deck height (sheer: rises toward bow and stern) */
const deckY = (u: number) => DEPTH + 0.9 * Math.pow(Math.abs(u - 0.5) * 2, 2.2) + smooth(0.9, 1, u) * 1.1;
/** keel height: the forefoot rises at the stem, the counter lifts at the stern */
const keelY = (u: number) => smooth(0.94, 1.0, u) * DEPTH * 0.55 + (1 - smooth(0, 0.1, u)) * DEPTH * 0.5;

function loadSet(name: string, rx: number, ry: number) {
  const tl = new THREE.TextureLoader();
  const t = (k: string, srgb = false) => {
    const tex = tl.load(`${TEX}${name}_${k}.webp`);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = 8;
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  return { map: t("diff", true), normalMap: t("nor"), roughnessMap: t("rough") };
}

/** The hull between u0 and u1 as a lofted superellipse tube; `crush` adds crumpling (stern / break). */
function hullGeometry(u0: number, u1: number, crush: number, breakEnd: "start" | "end" | "none") {
  const NU = 180;
  const NV = 56;
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  for (let i = 0; i <= NU; i++) {
    const u = u0 + (u1 - u0) * (i / NU);
    const hw = Math.max(0.35, halfBeam(u));
    const top = deckY(u);
    const kb = keelY(u);
    // distance into the jagged break (1 = at the torn edge)
    const br = breakEnd === "start" ? 1 - smooth(u0, u0 + 0.05, u) : breakEnd === "end" ? smooth(u1 - 0.05, u1, u) : 0;
    for (let j = 0; j <= NV; j++) {
      const t = (j / NV) * Math.PI; // 0 = port deck edge, π/2 = keel, π = starboard deck edge
      const cc = Math.cos(t);
      const ss = Math.sin(t);
      const p = 5; // superellipse: boxy midship section with a round bilge
      let z = -Math.sign(cc) * Math.pow(Math.abs(cc), 2 / p) * hw;
      let y = top - Math.pow(ss, 2 / p) * (top - kb);
      let x = u * L;
      // crumpling: low-frequency buckling + high-frequency dents, strongest at the break
      const amt = crush + br * 1.6;
      if (amt > 0) {
        const n = noise3(x * 0.35, y * 0.5, z * 0.5);
        const n2 = noise3(x * 1.3 + 4, y * 1.7, z * 1.4);
        z += (n * 0.9 + n2 * 0.35) * amt * Math.sign(z || 1) * 0.6;
        y += (n2 * 0.6 - Math.abs(n) * 0.5) * amt * 0.7;
        x += n * amt * 0.8;
      }
      // a ragged torn edge: pull vertices back unevenly
      if (br > 0.85) x += (breakEnd === "start" ? 1 : -1) * (hash(j * 13.1 + i) * 3.2 - 0.2) * (br - 0.85) * 6;
      pos.push(x, y, z);
      uv.push(u * 11, (j / NV) * 4);
      // paint: black topsides, red anti-fouling below the waterline, all of it rusting in streaks
      const water = y < DEPTH * 0.42 ? 1 : 0;
      const streak = Math.pow(Math.abs(Math.sin(u * 420 + Math.sin(u * 37) * 3)), 18) * smooth(DEPTH * 0.3, DEPTH * 0.95, y);
      c.setRGB(0.44, 0.4, 0.38);
      if (water) c.setRGB(0.72, 0.36, 0.24);
      c.lerp(new THREE.Color(1.0, 0.55, 0.28), Math.min(1, streak * 0.9 + br * 0.4));
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < NU; i++)
    for (let j = 0; j < NV; j++) {
      const a = i * (NV + 1) + j;
      const b = a + NV + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Deck plating between u0 and u1, following the hull outline and sheer. */
function deckGeometry(u0: number, u1: number, crush: number) {
  const NU = 120;
  const NW = 10;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= NU; i++) {
    const u = u0 + (u1 - u0) * (i / NU);
    const hw = Math.max(0.35, halfBeam(u)) * 0.985;
    for (let j = 0; j <= NW; j++) {
      const s = j / NW - 0.5;
      const x = u * L;
      const z = s * 2 * hw;
      let y = deckY(u) + (0.25 - s * s); // camber
      if (crush) y += noise3(x * 0.4, 0, z * 0.6) * crush - crush * 0.6;
      pos.push(x, y, z);
      uv.push(u * 14, j / NW);
    }
  }
  for (let i = 0; i < NU; i++)
    for (let j = 0; j < NW; j++) {
      const a = i * (NW + 1) + j;
      const b = a + NW + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function createTitanic(mobile: boolean) {
  const root = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);

  // ── materials ──
  const hullTex = loadSet("rusty_metal_04", 1, 1);
  const hullMat = keep(
    new THREE.MeshStandardMaterial({ ...hullTex, vertexColors: true, roughness: 1, metalness: 0.35, normalScale: new THREE.Vector2(1.4, 1.4), side: THREE.DoubleSide, envMapIntensity: 0.35 }),
  );
  const whiteTex = loadSet("rusty_metal_sheet", 3, 1);
  const whiteMat = keep(new THREE.MeshStandardMaterial({ ...whiteTex, color: 0x8c8172, roughness: 1, metalness: 0.25, normalScale: new THREE.Vector2(1.6, 1.6), envMapIntensity: 0.2 }));
  const deckTex = loadSet("metal_plate_02", 1, 1);
  const deckMat = keep(new THREE.MeshStandardMaterial({ ...deckTex, color: 0x6d625a, roughness: 1, metalness: 0.4, envMapIntensity: 0.25, side: THREE.DoubleSide }));
  const rustTex = loadSet("rust_coarse_01", 1, 1);
  const rustMat = keep(new THREE.MeshStandardMaterial({ ...rustTex, color: 0x7d4428, roughness: 1, metalness: 0.1, envMapIntensity: 0.15 }));
  const funnelMat = keep(new THREE.MeshStandardMaterial({ ...loadSet("rusty_metal_sheet", 2, 2), color: 0x7e5634, roughness: 1, metalness: 0.25, envMapIntensity: 0.3 }));
  const blackMat = keep(new THREE.MeshStandardMaterial({ ...loadSet("rusty_metal_04", 2, 1), color: 0x3a3532, roughness: 1, metalness: 0.4, envMapIntensity: 0.25 }));
  const glassMat = keep(new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.2, metalness: 0.6 }));
  // a handful of windows that should not be lit — but are
  const ghostMat = keep(new THREE.MeshStandardMaterial({ color: 0x120a04, emissive: new THREE.Color(0xffa24a), emissiveIntensity: 1.6, roughness: 0.4 }));
  for (const t of [hullTex, whiteTex, deckTex, rustTex]) Object.values(t).forEach((x) => disposables.push(x));

  // ── bow section ──
  const bow = new THREE.Group();
  root.add(bow);
  bow.add(new THREE.Mesh(keep(hullGeometry(SPLIT_BOW, 1, 0, "start")), hullMat));
  bow.add(new THREE.Mesh(keep(deckGeometry(SPLIT_BOW + 0.03, 0.995, 0.15)), deckMat));

  // superstructure: A deck, boat deck housing, bridge (white, rusting)
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3(1, 1, 1);
  const block = (u0: number, u1: number, wFrac: number, h: number, base: number, mat = whiteMat) => {
    const len = (u1 - u0) * L;
    const w = HALF_B * 2 * wFrac;
    const m = new THREE.Mesh(keep(new THREE.BoxGeometry(len, h, w, 8, 2, 4)), mat);
    m.position.set(((u0 + u1) / 2) * L, base + h / 2, 0);
    bow.add(m);
    return { len, w, h, cx: m.position.x, base };
  };
  const a = block(0.47, 0.79, 0.86, 2.6, deckY(0.62));
  block(0.465, 0.795, 0.9, 0.16, a.base + a.h, deckMat); // deck lip
  const bdeck = block(0.5, 0.77, 0.72, 2.3, a.base + a.h + 0.16);
  block(0.495, 0.775, 0.8, 0.16, bdeck.base + bdeck.h, deckMat);
  block(0.765, 0.79, 0.98, 2.3, a.base + a.h + 0.16); // bridge, full width
  block(0.58, 0.7, 0.4, 1.8, bdeck.base + bdeck.h + 0.16); // officers' quarters / deckhouse
  // lifeboat davits along the boat deck (the boats are long gone)
  const davitGeo = keep(new THREE.TorusGeometry(0.9, 0.07, 6, 10, Math.PI * 0.6));
  const davits: THREE.Matrix4[] = [];
  for (let x = bdeck.cx - bdeck.len / 2 + 1.2; x < bdeck.cx + bdeck.len / 2 - 1; x += 2.3)
    for (const side of [1, -1]) {
      const qq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0.25 + hash(x) * 0.6));
      davits.push(new THREE.Matrix4().compose(new THREE.Vector3(x, bdeck.base + bdeck.h + 0.9, side * (bdeck.w / 2 + 0.6)), qq, sc));
    }
  const davitMesh = new THREE.InstancedMesh(davitGeo, blackMat, davits.length);
  davits.forEach((m, i) => davitMesh.setMatrixAt(i, m));

  // windows along the superstructure (instanced), a few faintly lit
  const winGeo = keep(new THREE.PlaneGeometry(0.55, 0.75));
  const winSpots: THREE.Matrix4[] = [];
  const ghostSpots: THREE.Matrix4[] = [];
  const m4 = new THREE.Matrix4();
  for (const blk of [a, bdeck]) {
    for (const side of [1, -1]) {
      for (let x = blk.cx - blk.len / 2 + 0.8; x < blk.cx + blk.len / 2 - 0.6; x += 1.1) {
        q.setFromEuler(new THREE.Euler(0, side > 0 ? 0 : Math.PI, 0));
        m4.compose(new THREE.Vector3(x, blk.base + blk.h * 0.55, side * (blk.w / 2 + 0.02)), q, sc);
        (hash(x * 3.3 + side + blk.base) > 0.985 ? ghostSpots : winSpots).push(m4.clone());
      }
    }
  }
  const wins = new THREE.InstancedMesh(winGeo, glassMat, winSpots.length);
  winSpots.forEach((m, i) => wins.setMatrixAt(i, m));
  bow.add(wins, davitMesh);
  const ghosts = new THREE.InstancedMesh(winGeo, ghostMat, Math.max(1, ghostSpots.length || 1));
  (ghostSpots.length ? ghostSpots : [new THREE.Matrix4().compose(new THREE.Vector3(a.cx, a.base + a.h * 0.55, a.w / 2 + 0.03), new THREE.Quaternion(), sc)]).forEach((m, i) =>
    ghosts.setMatrixAt(i, m),
  );
  bow.add(ghosts);

  // portholes: two rows down each side of the hull
  const portGeo = keep(new THREE.CircleGeometry(0.17, 12));
  const ports: THREE.Matrix4[] = [];
  for (const row of [0.72, 0.58]) {
    for (let u = SPLIT_BOW + 0.05; u < 0.96; u += 0.0085) {
      if (hash(u * 999 + row) < 0.12) continue; // some lost to the rust
      const hw = halfBeam(u);
      const y = deckY(u) * row + 0.8;
      for (const side of [1, -1]) {
        q.setFromEuler(new THREE.Euler(0, side > 0 ? 0 : Math.PI, 0));
        ports.push(new THREE.Matrix4().compose(new THREE.Vector3(u * L, y, side * (hw + 0.03)), q, sc));
      }
    }
  }
  const portholes = new THREE.InstancedMesh(portGeo, glassMat, ports.length);
  ports.forEach((m, i) => portholes.setMatrixAt(i, m));
  bow.add(portholes);

  // funnels: the forward one still standing, raked and rusted; the second fallen onto the sea floor (below)
  const funnel = (x: number, standing: boolean) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(keep(new THREE.CylinderGeometry(1.45, 1.55, 10.5, 28, 6, true)), funnelMat);
    body.scale.z = 0.78;
    body.position.y = 5.25;
    const band = new THREE.Mesh(keep(new THREE.CylinderGeometry(1.47, 1.47, 1.8, 28, 1, true)), blackMat);
    band.scale.z = 0.78;
    band.position.y = 9.6;
    g.add(body, band);
    if (standing) {
      g.position.set(x, bdeck.base + bdeck.h, 0);
      g.rotation.z = 0.14; // raked aft
    }
    return g;
  };
  bow.add(funnel(0.71 * L, true));
  // the foremast, broken and fallen back across the bridge
  const mast = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.22, 0.32, 24, 10)), blackMat);
  mast.position.set(0.83 * L, deckY(0.83) + 4.5, 1.5);
  mast.rotation.set(0.12, 0, 1.2);
  bow.add(mast);
  // the iconic bow railing (and the rest of the deck edge)
  for (const side of [1, -1]) {
    const pts: THREE.Vector3[] = [];
    for (let u = 0.8; u <= 0.997; u += 0.01) pts.push(new THREE.Vector3(u * L, deckY(u) + 1.15, side * halfBeam(u) * 0.97));
    const rail = new THREE.Mesh(keep(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.06, 6)), blackMat);
    bow.add(rail);
    const mid = new THREE.Mesh(keep(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => p.clone().setY(p.y - 0.55))), 60, 0.04, 6)), blackMat);
    bow.add(mid);
  }
  const postGeo = keep(new THREE.CylinderGeometry(0.04, 0.04, 1.15, 5));
  const posts: THREE.Matrix4[] = [];
  for (let u = 0.8; u <= 0.997; u += 0.004)
    for (const side of [1, -1]) posts.push(new THREE.Matrix4().compose(new THREE.Vector3(u * L, deckY(u) + 0.58, side * halfBeam(u) * 0.97), new THREE.Quaternion(), sc));
  const postMesh = new THREE.InstancedMesh(postGeo, blackMat, posts.length);
  posts.forEach((m, i) => postMesh.setMatrixAt(i, m));
  bow.add(postMesh);

  // anchors on both bows
  const anchor = () => {
    const g = new THREE.Group();
    const shank = new THREE.Mesh(keep(new THREE.BoxGeometry(0.32, 2.8, 0.22)), blackMat);
    const crown = new THREE.Mesh(keep(new THREE.TorusGeometry(0.85, 0.16, 8, 20, Math.PI)), blackMat);
    crown.rotation.z = Math.PI;
    crown.position.y = -1.3;
    g.add(shank, crown);
    return g;
  };
  for (const side of [1, -1]) {
    const an = anchor();
    const u = 0.955;
    an.position.set(u * L, deckY(u) - 2.4, side * (halfBeam(u) + 0.2));
    an.rotation.set(side * 0.25, side > 0 ? -0.45 : 0.45, 0);
    bow.add(an);
  }
  // deck clutter: winches, bollards
  const bollardGeo = keep(new THREE.CylinderGeometry(0.28, 0.32, 0.7, 10));
  const bolls: THREE.Matrix4[] = [];
  for (let k = 0; k < 26; k++) {
    const u = 0.82 + hash(k * 7.7) * 0.15;
    const z = (hash(k * 3.1) - 0.5) * halfBeam(u) * 1.5;
    bolls.push(new THREE.Matrix4().compose(new THREE.Vector3(u * L, deckY(u) + 0.6, z), new THREE.Quaternion(), sc));
  }
  const bollMesh = new THREE.InstancedMesh(bollardGeo, blackMat, bolls.length);
  bolls.forEach((m, i) => bollMesh.setMatrixAt(i, m));
  bow.add(bollMesh);

  // ── rusticles: thousands of rust icicles hanging from every edge ──
  const rustGeo = keep(new THREE.ConeGeometry(0.09, 1, 5, 1));
  rustGeo.translate(0, -0.5, 0);
  rustGeo.rotateX(Math.PI); // tip down
  rustGeo.translate(0, 0, 0);
  const rusticles: THREE.Matrix4[] = [];
  const N_RUST = mobile ? 1600 : 3600;
  const up = new THREE.Quaternion();
  for (let k = 0; k < N_RUST; k++) {
    const r = hash(k * 1.37);
    const u = SPLIT_BOW + 0.02 + hash(k * 9.13) * (0.99 - SPLIT_BOW - 0.02);
    const side = hash(k * 4.7) < 0.5 ? 1 : -1;
    let p: THREE.Vector3;
    if (r < 0.45) p = new THREE.Vector3(u * L, deckY(u) - 0.05, side * (halfBeam(u) + 0.08)); // deck edge
    else if (r < 0.75) p = new THREE.Vector3(u * L, deckY(u) * (hash(k) < 0.5 ? 0.72 : 0.58) + 0.55, side * (halfBeam(u) + 0.07)); // under portholes
    else if (r < 0.92 && u > 0.47 && u < 0.79) p = new THREE.Vector3(u * L, a.base - 0.02 + (hash(k * 2) < 0.5 ? 0 : a.h), side * (a.w / 2 + 0.05)); // superstructure edges
    else p = new THREE.Vector3(u * L, deckY(u) * 0.35, side * (halfBeam(u) + 0.06)); // lower hull
    const len = 0.15 + Math.pow(hash(k * 5.9), 3) * 1.9;
    up.setFromEuler(new THREE.Euler((hash(k * 2.2) - 0.5) * 0.25, 0, (hash(k * 6.6) - 0.5) * 0.25));
    rusticles.push(new THREE.Matrix4().compose(p, up, new THREE.Vector3(0.35 + hash(k * 8.8) * 0.9, len, 0.35 + hash(k * 3.3) * 0.9)));
  }
  const rustMesh = new THREE.InstancedMesh(rustGeo, rustMat, rusticles.length);
  rusticles.forEach((m, i) => rustMesh.setMatrixAt(i, m));
  bow.add(rustMesh);

  // torn plates jutting out of the break
  const plateGeo = keep(new THREE.BoxGeometry(1, 0.08, 1));
  const plates: THREE.Matrix4[] = [];
  for (let k = 0; k < 60; k++) {
    const y = hash(k * 2.7) * DEPTH;
    const z = (hash(k * 5.1) - 0.5) * HALF_B * 2;
    q.setFromEuler(new THREE.Euler(hash(k) * 3, hash(k * 3) * 3, hash(k * 7) * 3));
    plates.push(new THREE.Matrix4().compose(new THREE.Vector3(SPLIT_BOW * L - hash(k * 4) * 3, y, z), q, new THREE.Vector3(1 + hash(k * 9) * 3, 1, 0.6 + hash(k * 11) * 2)));
  }
  const plateMesh = new THREE.InstancedMesh(plateGeo, hullMat, plates.length);
  plates.forEach((m, i) => plateMesh.setMatrixAt(i, m));
  bow.add(plateMesh);

  // ── stern section: crumpled, decks pancaked ──
  const stern = new THREE.Group();
  stern.add(new THREE.Mesh(keep(hullGeometry(0.0, SPLIT_STERN, 0.9, "end")), hullMat));
  stern.add(new THREE.Mesh(keep(deckGeometry(0.02, SPLIT_STERN - 0.02, 1.4)), deckMat));
  root.add(stern);

  // ── debris field ──
  const debris = new THREE.Group();
  root.add(debris);
  const fallen = funnel(0, false);
  fallen.rotation.set(0.15, 0.6, Math.PI / 2 - 0.12);
  debris.add(fallen);
  const boilerGeo = keep(new THREE.CylinderGeometry(1.6, 1.6, 3.8, 20));
  for (let k = 0; k < 5; k++) {
    const b = new THREE.Mesh(boilerGeo, blackMat);
    b.rotation.set(Math.PI / 2, hash(k * 3) * 3, hash(k * 5) * 0.4);
    debris.add(b);
    b.userData.slot = k;
  }
  const chunkGeo = keep(new THREE.BoxGeometry(1, 1, 1));
  const chunks = new THREE.InstancedMesh(chunkGeo, hullMat, mobile ? 120 : 260);
  for (let k = 0; k < chunks.count; k++) {
    q.setFromEuler(new THREE.Euler(hash(k) * 6, hash(k * 2) * 6, hash(k * 3) * 6));
    const s2 = 0.3 + Math.pow(hash(k * 4), 2) * 2.4;
    chunks.setMatrixAt(k, new THREE.Matrix4().compose(new THREE.Vector3((hash(k * 5) - 0.5) * 70, 0.1, (hash(k * 6) - 0.5) * 50), q, new THREE.Vector3(s2, s2 * 0.25, s2 * 1.4)));
  }
  debris.add(chunks);

  // ── ROV lights: two cold spotlights from the camera's side, with volumetric beams ──
  const lights = new THREE.Group();
  const spots: THREE.SpotLight[] = [];
  const beams: THREE.Mesh[] = [];
  const beamMat = keep(
    new THREE.ShaderMaterial({
      uniforms: { uI: { value: 0 } },
      vertexShader:
        "varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }",
      fragmentShader:
        "uniform float uI; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float along = pow(vUv.y, 1.3); float rim = pow(abs(dot(normalize(vN), normalize(vV))), 2.0); gl_FragColor = vec4(vec3(0.75,0.86,1.0), along * rim * 0.045 * uI); }",
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  const beamGeo = keep(new THREE.ConeGeometry(7, 70, 40, 1, true));
  beamGeo.translate(0, -35, 0);
  beamGeo.rotateX(-Math.PI / 2); // tip at the origin, opening along +z
  for (let k = 0; k < 2; k++) {
    const s = new THREE.SpotLight(0xd6e6ff, 0, 170, 0.2, 0.7, 1.15);
    lights.add(s, s.target);
    spots.push(s);
    const bm = new THREE.Mesh(beamGeo, beamMat);
    lights.add(bm);
    beams.push(bm);
  }

  // cold back/rim light above and behind the bow: outlines the funnel, superstructure and railing
  const rimLight = new THREE.PointLight(0x9cc4ff, 0, 120, 1.3);
  lights.add(rimLight);
  // a warm, low fill from the debris side, so the hull isn't one flat black
  const fill = new THREE.PointLight(0x6a8aa8, 0, 90, 1.4);
  lights.add(fill);

  // ── placement (world space, relative to the sea floor) ──
  let placed = false;
  function place(floorY: number, k: number) {
    // bow section: tip toward the camera on the right, hull receding into the dark on the left
    const heading = new THREE.Vector3(0.82, 0, 0.57).normalize(); // three-quarter view of the starboard bow
    const yaw = -Math.atan2(heading.z, heading.x);
    const tip = new THREE.Vector3(24 * k, floorY - 0.6, -36);
    bow.rotation.set(0.05, yaw, -0.035); // a slight list, nose dug into the silt
    bow.position.copy(tip).addScaledVector(heading, -L);
    // stern: 2/3 of the way back, turned almost all the way round
    stern.rotation.set(-0.04, yaw + 2.7, 0.08);
    stern.position.set(-70 * k, floorY - 2.8, -120);
    stern.position.addScaledVector(new THREE.Vector3(Math.cos(stern.rotation.y), 0, -Math.sin(stern.rotation.y)), -SPLIT_STERN * L * 0.5);
    // debris between the two
    debris.position.set(-38 * k, floorY - 0.3, -92);
    fallen.position.set(12, 1.2, 20);
    debris.children.forEach((c) => {
      if (c.userData.slot !== undefined) c.position.set(-14 + c.userData.slot * 6, 1.1, -6 + hash(c.userData.slot * 9) * 10);
    });
    placed = true;
  }

  let ghostT = 0;
  let ghostOn = 1;
  // scratch vectors for the per-frame light rig (no garbage every frame)
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const aimA = new THREE.Vector3();
  const aimB = new THREE.Vector3();
  /** hush: the scare blackout; camera: to steer the ROV lights */
  function update(t: number, camera: THREE.Camera, deep: number, hush: number) {
    if (!placed) return;
    root.visible = deep > 0.05;
    if (!root.visible) return;
    const on = deep * (1 - hush);
    camera.getWorldDirection(fwd);
    right.crossVectors(fwd, camera.up).normalize();
    const aim = bow.localToWorld(aimA.set(0.9 * L, DEPTH * 0.75, HALF_B)); // the starboard bow
    const aim2 = bow.localToWorld(aimB.set(0.7 * L, DEPTH + 4, HALF_B * 0.5)); // bridge and forward funnel
    spots.forEach((s, k) => {
      s.position.copy(camera.position).addScaledVector(right, k ? 5 : -5).y -= 2.5;
      s.target.position.copy(k ? aim2 : aim);
      s.target.position.x += Math.sin(t * 0.3 + k) * 2;
      s.target.position.z += Math.cos(t * 0.23 + k) * 2;
      s.intensity = 520 * on;
      const bm = beams[k];
      bm.position.copy(s.position);
      bm.lookAt(s.target.position);
    });
    (beamMat.uniforms.uI as { value: number }).value = on;
    rimLight.position.copy(bow.localToWorld(aimA.set(0.68 * L, DEPTH + 26, -26)));
    rimLight.intensity = 900 * on;
    fill.position.copy(bow.localToWorld(aimA.set(0.6 * L, DEPTH + 4, 30)));
    fill.intensity = 260 * on;
    // the lit windows breathe, and sometimes go out
    if (t > ghostT) {
      ghostOn = hash(t) < 0.12 ? 0 : 0.6 + hash(t * 3) * 0.4;
      ghostT = t + 0.08 + hash(t * 7) * 0.5;
    }
    ghostMat.emissiveIntensity = 1.6 * ghostOn * (1 - hush);
  }

  function dispose() {
    disposables.forEach((d) => d.dispose());
    [wins, ghosts, portholes, postMesh, bollMesh, rustMesh, plateMesh, chunks, davitMesh].forEach((m) => m.dispose());
  }

  return { root, lights, place, update, dispose };
}
