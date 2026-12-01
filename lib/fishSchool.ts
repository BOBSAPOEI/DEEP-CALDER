import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * A school of small deep-sea fish (instanced, procedural, tail wiggle in the vertex shader).
 * Two behaviours, blended by `form` (0–1):
 *   0 → the school flees through the water just ahead of the megalodon, swirling as one body;
 *   1 → every fish streams to its own spot in the word CALDER, then hovers there, glowing.
 * Fish near the pointer dart away and drift back.
 */

/** One fish, head toward +Z: a laterally flattened, tapered body with a forked tail and a dorsal fin. */
function fishGeometry() {
  const body = new THREE.SphereGeometry(1, 12, 8);
  const p = body.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    // taper toward the tail (−z), blunt head (+z)
    const taper = z < 0 ? 1 + z * 0.72 : 1 - z * z * 0.25;
    p.setXYZ(i, x * 0.055 * taper, y * 0.1 * taper + (z > 0.6 ? -0.01 : 0), z * 0.24);
  }
  body.computeVertexNormals();
  const fin = (pts: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(new Array(pts.length).fill(0).map((_, i) => (i % 3 === 0 ? 1 : 0)), 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(new Array((pts.length / 3) * 2).fill(0), 2));
    return g;
  };
  // forked tail
  const tail = fin([0, 0, -0.2, 0, 0.11, -0.36, 0, 0.01, -0.29, 0, 0, -0.2, 0, -0.01, -0.29, 0, -0.11, -0.36]);
  // dorsal fin
  const dorsal = fin([0, 0.085, 0.05, 0, 0.15, -0.04, 0, 0.08, -0.08]);
  const g = mergeGeometries([body.toNonIndexed(), tail, dorsal])!;
  body.dispose();
  tail.dispose();
  dorsal.dispose();
  return g;
}

/** Points spread evenly inside the glyphs of `text`, centred on 0, `width` units wide. */
function samplePoints(text: string, count: number, width: number, edgeShare = 0) {
  const W = 1400;
  const H = 360;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const family = getComputedStyle(document.body).fontFamily || "Arial, sans-serif";
  let size = 300;
  g.font = `900 ${size}px ${family}`;
  const m = g.measureText(text).width;
  size = Math.floor((size * (W * 0.94)) / m);
  g.font = `900 ${size}px ${family}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#fff";
  g.fillText(text, W / 2, H / 2);
  const data = g.getImageData(0, 0, W, H).data;
  const inside: number[] = [];
  const edge: number[] = [];
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : data[(y * W + x) * 4 + 3]);
  for (let y = 0; y < H; y += 2)
    for (let x = 0; x < W; x += 2)
      if (at(x, y) > 140) {
        inside.push(x, y);
        // on the outline: a pixel a few steps away falls outside the glyph
        if (at(x - 4, y) < 140 || at(x + 4, y) < 140 || at(x, y - 4) < 140 || at(x, y + 4) < 140) edge.push(x, y);
      }
  const k = width / W;
  const out = new Float32Array(count * 2);
  const n = inside.length / 2;
  const nEdge = Math.floor(count * edgeShare);
  const ne = edge.length / 2;
  for (let i = 0; i < count; i++) {
    // a share trace the outline so the letters read crisp; the rest fill them evenly (stratified)
    const onEdge = i < nEdge && ne > 0;
    const src = onEdge ? edge : inside;
    const j = onEdge ? Math.min(ne - 1, Math.floor(((i + Math.random()) / nEdge) * ne)) : Math.min(n - 1, Math.floor(((i - nEdge + Math.random()) / (count - nEdge)) * n));
    out[i * 2] = (src[j * 2] - W / 2 + (Math.random() - 0.5)) * k;
    out[i * 2 + 1] = -(src[j * 2 + 1] - H / 2 + (Math.random() - 0.5)) * k;
  }
  // shuffle so neighbouring fish in the school don't all fly to the same letter
  for (let i = count - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    for (const o of [0, 1]) {
      const t = out[i * 2 + o];
      out[i * 2 + o] = out[j * 2 + o];
      out[j * 2 + o] = t;
    }
  }
  return out;
}

export function createFishSchool(opts: { mobile: boolean; reduced: boolean }) {
  const N = opts.mobile ? 1300 : 2200;
  const TEXT_W = opts.mobile ? 8 : 15;
  const SIZE = opts.mobile ? 0.3 : 0.6;

  const geo = fishGeometry();
  const phase = new Float32Array(N);
  const speed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    phase[i] = Math.random() * Math.PI * 2;
    speed[i] = 9 + Math.random() * 6;
  }
  geo.setAttribute("aPhase", new THREE.InstancedBufferAttribute(phase, 1));
  geo.setAttribute("aSpeed", new THREE.InstancedBufferAttribute(speed, 1));

  const uniforms = { uTime: { value: 0 }, uBeat: { value: 1 } };
  const mat = new THREE.MeshStandardMaterial({
    color: "#9fb4c4",
    metalness: 0.75,
    roughness: 0.28,
    emissive: new THREE.Color("#2ee6c5"),
    emissiveIntensity: 0,
    envMapIntensity: 1.2,
    side: THREE.DoubleSide,
  });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime;
    sh.uniforms.uBeat = uniforms.uBeat;
    sh.vertexShader = sh.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute float aPhase;
        attribute float aSpeed;
        uniform float uTime;
        uniform float uBeat;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        // tail beat: a travelling wave, growing toward the tail
        float tailW = smoothstep(0.12, -0.36, position.z);
        transformed.x += sin(uTime * aSpeed * uBeat + aPhase - position.z * 9.0) * (0.012 + 0.07 * tailW);`,
      );
  };
  const mesh = new THREE.InstancedMesh(geo, mat, N);
  mesh.frustumCulled = false;

  // glowing plankton packed into the glyphs: a fine, even fill that gives the word a crisp, solid read
  // while the fish settle into it (the fish are the texture, the plankton the body)
  const P = opts.mobile ? 5000 : 9000;
  const pts = samplePoints("CALDER", P, TEXT_W, 0.18);
  const pPos = new Float32Array(P * 3);
  const pSeed = new Float32Array(P);
  for (let i = 0; i < P; i++) {
    pPos[i * 3] = pts[i * 2];
    pPos[i * 3 + 1] = pts[i * 2 + 1];
    pPos[i * 3 + 2] = (Math.random() - 0.5) * 0.12;
    pSeed[i] = Math.random();
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute("aSeed", new THREE.BufferAttribute(pSeed, 1));
  const pMat = new THREE.ShaderMaterial({
    uniforms: { uTime: uniforms.uTime, uForm: { value: 0 }, uPx: { value: Math.min(window.devicePixelRatio || 1, 2) } },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime, uForm, uPx;
      varying float vA;
      void main() {
        // each grain lights up a little after the last, then twinkles
        float on = smoothstep(aSeed * 0.5 + 0.35, aSeed * 0.5 + 0.5, uForm);
        vA = on * (0.55 + 0.45 * sin(uTime * (1.5 + aSeed * 2.5) + aSeed * 40.0));
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uPx * (1.2 + aSeed * 1.6) * 22.0 / -mv.z;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float core = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(mix(vec3(0.18, 0.9, 0.77), vec3(0.85, 1.0, 0.97), core * core), core * vA);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const plankton = new THREE.Points(pGeo, pMat);
  plankton.frustumCulled = false;
  const word = new THREE.Group(); // carries the plankton in front of the lens
  word.matrixAutoUpdate = false;
  word.add(plankton);
  const root = new THREE.Group();
  root.add(mesh, word);
  const basis = new THREE.Matrix4();
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // a little colour variety: silver, steel blue, a few with a warm sheen
  const col = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const r = Math.random();
    col.set(r < 0.7 ? "#c9d6e2" : r < 0.93 ? "#7f9fbf" : "#d8b98a").multiplyScalar(0.75 + Math.random() * 0.4);
    mesh.setColorAt(i, col);
  }

  // per-fish state
  const targets = samplePoints("CALDER", N, TEXT_W, 0.32);
  const offset = new Float32Array(N * 3); // place inside the swirling school
  const delay = new Float32Array(N); // when this fish starts for its letter
  const dir = new Float32Array(N * 3); // smoothed heading
  const prev = new Float32Array(N * 3);
  const push = new Float32Array(N * 3); // pointer scatter, springs back
  for (let i = 0; i < N; i++) {
    // an elongated cloud, denser in the middle
    const u = Math.random() * Math.PI * 2;
    const v = Math.acos(2 * Math.random() - 1);
    const r = Math.pow(Math.random(), 0.6);
    offset[i * 3] = Math.sin(v) * Math.cos(u) * r * 4.4;
    offset[i * 3 + 1] = Math.cos(v) * r * 2.1;
    offset[i * 3 + 2] = Math.sin(v) * Math.sin(u) * r * 7;
    delay[i] = Math.random() * 0.45;
  }

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const vp = new THREE.Vector3();
  const vt = new THREE.Vector3();
  const vv = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const anchor = new THREE.Vector3();
  const pointerW = new THREE.Vector3();
  const swirl = new THREE.Matrix4();
  const dirM = new THREE.Matrix4();
  const lookTmp = new THREE.Vector3();
  let first = true;
  let shown = 0;
  let burst = 0;

  /**
   * @param center  where the school is (just ahead of the shark)
   * @param heading the direction the school is fleeing in
   * @param form    0 = school, 1 = the word
   * @param pointer pointer in NDC (x, y), or null
   */
  function update(o: {
    dt: number;
    t: number;
    camera: THREE.PerspectiveCamera;
    center: THREE.Vector3;
    heading: THREE.Vector3;
    form: number;
    visible: number;
    pointer: THREE.Vector2 | null;
    /** 1 on the frame the hunter snaps: the school bursts apart (flash expansion) and regroups */
    scatter?: number;
    hunter?: THREE.Vector3;
  }) {
    const { dt, t, camera, center, heading, form } = o;
    shown += (o.visible - shown) * (1 - Math.pow(0.02, dt));
    mesh.visible = shown > 0.01;
    word.visible = mesh.visible && form > 0.3;
    if (!mesh.visible) {
      first = true;
      return;
    }
    uniforms.uTime.value = t;
    if (o.scatter) burst = 1;
    burst = Math.max(0, burst - dt * 0.7);
    const spread = 1 + Math.pow(burst, 0.6) * 2.2 * (1 - form);
    uniforms.uBeat.value = 1.4 - form * 0.75 + burst * 0.8; // frantic while fleeing, lazy once in place
    mat.emissiveIntensity = form * form * 0.8; // glow enough to read in the dark, not so much that the fish blur away

    // the word hangs in front of the lens, a little above centre
    camera.getWorldDirection(fwd);
    right.crossVectors(fwd, up).normalize();
    camUp.crossVectors(right, fwd).normalize();
    const D = opts.mobile ? 15 : 22;
    anchor.copy(camera.position).addScaledVector(fwd, D).addScaledVector(camUp, opts.mobile ? 2.2 : 1.2);
    // the plankton word lives in the same plane as the fish word
    basis.makeBasis(right, camUp, vt.copy(fwd).negate()).setPosition(anchor);
    word.matrix.copy(basis);
    word.matrixWorldNeedsUpdate = true;
    pMat.uniforms.uForm.value = form * shown;

    // pointer on the word's plane
    let hasPointer = false;
    if (o.pointer && form > 0.3) {
      const h = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * D;
      pointerW.copy(anchor).addScaledVector(right, o.pointer.x * h * camera.aspect).addScaledVector(camUp, o.pointer.y * h - (opts.mobile ? 2.2 : 1.2));
      hasPointer = true;
    }

    // the school's own frame: it swims along `heading`, slowly rolling
    dirM.lookAt(vv.set(0, 0, 0), lookTmp.copy(heading).negate(), up);
    swirl.makeRotationAxis(vt.set(0, 0, 1), Math.sin(t * 0.4) * 0.6);
    dirM.multiply(swirl);

    const S = SIZE * Math.min(1, shown * 1.2);
    for (let i = 0; i < N; i++) {
      const i3 = i * 3;
      // school position
      vp.set(
        offset[i3] * spread + Math.sin(t * 1.3 + phase[i]) * 0.35,
        offset[i3 + 1] * spread + Math.sin(t * 1.7 + phase[i] * 1.3) * 0.25,
        offset[i3 + 2] * spread + Math.sin(t * 0.9 + phase[i] * 0.7) * 0.5,
      )
        .applyMatrix4(dirM)
        .add(center);
      // letter position
      const k = THREE.MathUtils.smoothstep(form, delay[i], delay[i] + 0.55);
      if (k > 0) {
        const tx = targets[i * 2] + Math.sin(t * 0.8 + phase[i]) * 0.01;
        const ty = targets[i * 2 + 1] + Math.cos(t * 0.7 + phase[i]) * 0.01;
        vt.copy(anchor).addScaledVector(right, tx).addScaledVector(camUp, ty).addScaledVector(fwd, Math.sin(phase[i] * 3.1) * 0.06);
        // arc in: swing wide through the water rather than flying in a straight line
        const arc = Math.sin(k * Math.PI) * 3 * (1 - form * 0.5);
        vp.lerp(vt, k * k * (3 - 2 * k)).addScaledVector(camUp, arc * Math.sin(phase[i]));
      }
      // pointer scatter
      if (hasPointer) {
        const dx = vp.x - pointerW.x;
        const dy = vp.y - pointerW.y;
        const dz = vp.z - pointerW.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        const R = opts.mobile ? 0.9 : 1.4;
        if (d2 < R * R) {
          const f = (1 - Math.sqrt(d2) / R) * 6 * dt;
          push[i3] += dx * f;
          push[i3 + 1] += dy * f;
          push[i3 + 2] += dz * f + f * 0.3;
        }
      }
      const damp = Math.pow(0.15, dt);
      push[i3] *= damp;
      push[i3 + 1] *= damp;
      push[i3 + 2] *= damp;
      vp.x += push[i3];
      vp.y += push[i3 + 1];
      vp.z += push[i3 + 2];

      // face the way it is moving; once settled, swim on the spot broadside to the lens
      if (first) {
        prev[i3] = vp.x - heading.x * 0.01;
        prev[i3 + 1] = vp.y - heading.y * 0.01;
        prev[i3 + 2] = vp.z - heading.z * 0.01;
        dir[i3] = heading.x;
        dir[i3 + 1] = heading.y;
        dir[i3 + 2] = heading.z;
      }
      vv.set(vp.x - prev[i3], vp.y - prev[i3 + 1], vp.z - prev[i3 + 2]);
      prev[i3] = vp.x;
      prev[i3 + 1] = vp.y;
      prev[i3 + 2] = vp.z;
      if (k > 0.97 || vv.lengthSq() < 1e-8) vv.copy(right).addScaledVector(camUp, Math.sin(phase[i] * 2) * 0.12).addScaledVector(fwd, Math.sin(phase[i] * 5) * 0.15); // a shoal holding station: all facing the same way
      vv.normalize();
      const turn = 1 - Math.pow(0.002, dt); // ease the heading so they never flicker
      dir[i3] += (vv.x - dir[i3]) * turn;
      dir[i3 + 1] += (vv.y - dir[i3 + 1]) * turn;
      dir[i3 + 2] += (vv.z - dir[i3 + 2]) * turn;
      vv.set(dir[i3], dir[i3 + 1], dir[i3 + 2]).normalize();
      m4.lookAt(vp, lookTmp.copy(vp).sub(vv), up);
      q.setFromRotationMatrix(m4);
      sc.setScalar(S * (0.9 + 0.2 * ((phase[i] * 7.3) % 1)));
      m4.compose(vp, q, sc);
      mesh.setMatrixAt(i, m4);
    }
    first = false;
    mesh.instanceMatrix.needsUpdate = true;
  }

  function dispose() {
    pGeo.dispose();
    pMat.dispose();
    geo.dispose();
    mat.dispose();
    mesh.dispose();
  }

  return { mesh: root, update, dispose };
}
