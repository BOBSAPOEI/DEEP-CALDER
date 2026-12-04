import * as THREE from "three";

/**
 * An old hurricane oil lantern, modelled in code: a squat fuel tank, a bulging glass chimney held by a wire
 * guard, a vented cap and a wire bail handle, and a live flame on a wick. Built standing on y = 0.
 *
 * The flame behaves like a flame: it always tries to point up in the world, so when the lantern swings,
 * is dragged or spun, the flame leans against the motion, lags a little behind it and settles back; the
 * faster the lantern moves, the more it gutters. `userData.update(dt, t)` animates it and returns the
 * current light output (0–1) for the scene light; `userData.flameY` is the height of the flame.
 */
export function createOilLantern() {
  const root = new THREE.Group();
  const bag: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(x: T) => (bag.push(x), x);

  const iron = keep(new THREE.MeshStandardMaterial({ color: "#2b2420", roughness: 0.7, metalness: 0.6, envMapIntensity: 0.25 })); // old painted tin, rusting
  const brass = keep(new THREE.MeshStandardMaterial({ color: "#7a5a2c", roughness: 0.45, metalness: 1, envMapIntensity: 0.35 }));

  // fuel tank: a squat lathed font
  const tankProf = [
    [0.0, 0.0],
    [0.3, 0.0],
    [0.36, 0.05],
    [0.38, 0.12],
    [0.34, 0.2],
    [0.18, 0.24],
    [0.16, 0.27],
    [0.0, 0.27],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  root.add(new THREE.Mesh(keep(new THREE.LatheGeometry(tankProf, 48)), iron));
  // burner collar and wick-raiser knob
  const collar = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.12, 0.14, 0.06, 32)), brass);
  collar.position.y = 0.3;
  root.add(collar);
  const knob = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 16)), brass);
  knob.rotation.z = Math.PI / 2;
  knob.position.set(0.17, 0.3, 0);
  root.add(knob);
  const wick = new THREE.Mesh(keep(new THREE.BoxGeometry(0.05, 0.03, 0.012)), keep(new THREE.MeshStandardMaterial({ color: "#1a120c", roughness: 1 })));
  wick.position.y = 0.345;
  root.add(wick);

  // glass chimney: a bulging globe, slightly smoked toward the top
  const gProf: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const y = 0.33 + t * 0.55;
    const r = 0.11 + Math.sin(Math.min(1, t * 1.15) * Math.PI) * 0.15 + (t > 0.88 ? (t - 0.88) * 0.3 : 0);
    gProf.push(new THREE.Vector2(r, y));
  }
  const glassGeo = keep(new THREE.LatheGeometry(gProf, 48));
  const gc = new Float32Array((glassGeo.attributes.position as THREE.BufferAttribute).count * 3);
  for (let i = 0; i < gc.length / 3; i++) {
    const y = (glassGeo.attributes.position as THREE.BufferAttribute).getY(i);
    const soot = THREE.MathUtils.smoothstep(y, 0.68, 0.9) * 0.55; // soot darkens the top of the glass
    gc.set([1 - soot, 1 - soot * 0.95, 1 - soot * 0.9], i * 3);
  }
  glassGeo.setAttribute("color", new THREE.BufferAttribute(gc, 3));
  // the glass is not lit by the flame beside it (that blows it out to white): it only carries a faint warm
  // glow of its own, smoked toward the top by the vertex colours
  const glass = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffd9a8"), vertexColors: true, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
  const globe = new THREE.Mesh(glassGeo, glass);
  globe.renderOrder = 4;
  root.add(globe);

  // wire guard: four bowed ribs and two rings around the glass
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const pts: THREE.Vector3[] = [];
    for (let j = 0; j <= 12; j++) {
      const t = j / 12;
      const r = 0.15 + Math.sin(t * Math.PI) * 0.16;
      pts.push(new THREE.Vector3(Math.cos(a) * r, 0.3 + t * 0.6, Math.sin(a) * r));
    }
    root.add(new THREE.Mesh(keep(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.008, 5, false)), iron));
  }
  for (const [y, r] of [
    [0.6, 0.31],
    [0.9, 0.16],
  ] as const) {
    const ring = new THREE.Mesh(keep(new THREE.TorusGeometry(r, 0.01, 6, 40)), iron);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    root.add(ring);
  }

  // vented cap and bail handle
  const capProf = [
    [0.0, 0.88],
    [0.2, 0.88],
    [0.22, 0.92],
    [0.12, 1.0],
    [0.07, 1.04],
    [0.0, 1.05],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  root.add(new THREE.Mesh(keep(new THREE.LatheGeometry(capProf, 40)), iron));
  const bailPts: THREE.Vector3[] = [];
  for (let j = 0; j <= 20; j++) {
    const a = (j / 20) * Math.PI;
    bailPts.push(new THREE.Vector3(Math.cos(a) * 0.33, 0.62 + Math.sin(a) * 0.62, 0));
  }
  root.add(new THREE.Mesh(keep(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bailPts), 40, 0.012, 6, false)), iron));

  // ── the flame: two nested teardrops (a hot core and a softer outer flame) with a shader that licks ──
  const FLAME_Y = 0.36;
  const fProf: THREE.Vector2[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    fProf.push(new THREE.Vector2(Math.sin(Math.pow(t, 0.55) * Math.PI) * 0.045 * (1 - t * 0.35), t * 0.2));
  }
  const flameGeo = keep(new THREE.LatheGeometry(fProf, 24));
  const flameMat = (core: boolean) =>
    keep(
      new THREE.ShaderMaterial({
        uniforms: { uT: { value: 0 }, uLean: { value: new THREE.Vector2() }, uGutter: { value: 0 }, uPow: { value: 1 } },
        vertexShader: /* glsl */ `
          uniform float uT; uniform vec2 uLean; uniform float uGutter;
          varying float vH; varying vec3 vN; varying vec3 vV;
          void main() {
            vec3 p = position;
            float h = clamp(p.y / 0.2, 0.0, 1.0);
            vH = h;
            // licking: a wave travelling up the flame, stronger near the tip and when it gutters
            float lick = sin(uT * 13.0 - h * 7.0) * 0.006 + sin(uT * 23.0 + h * 11.0) * 0.003;
            p.x += (lick * (1.0 + uGutter * 3.0) + uLean.x * h * h * 0.12) ;
            p.z += (lick * 0.6 * (1.0 + uGutter * 3.0) + uLean.y * h * h * 0.12);
            p.y *= 1.0 + sin(uT * 9.0) * 0.04 + uGutter * 0.25 * sin(uT * 31.0);
            vN = normalize(normalMatrix * normal);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            vV = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: core
          ? /* glsl */ `
          uniform float uPow; varying float vH; varying vec3 vN; varying vec3 vV;
          void main() {
            float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.5);
            vec3 c = mix(vec3(0.35, 0.55, 1.6), vec3(3.2, 2.6, 1.4), smoothstep(0.0, 0.25, vH)); // blue root, white-yellow core
            gl_FragColor = vec4(c * uPow, edge * (1.0 - smoothstep(0.7, 1.0, vH)));
          }`
          : /* glsl */ `
          uniform float uPow; varying float vH; varying vec3 vN; varying vec3 vV;
          void main() {
            float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.2);
            vec3 c = mix(vec3(2.6, 1.3, 0.35), vec3(1.6, 0.45, 0.08), vH); // orange, reddening at the tip
            gl_FragColor = vec4(c * uPow, edge * 0.8 * (1.0 - smoothstep(0.55, 1.0, vH)) * smoothstep(0.0, 0.12, vH));
          }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
  const outer = flameMat(false);
  const coreM = flameMat(true);
  const flame = new THREE.Group();
  flame.position.y = FLAME_Y;
  const fo = new THREE.Mesh(flameGeo, outer);
  fo.scale.set(1.25, 1.35, 1.25);
  const fc = new THREE.Mesh(flameGeo, coreM);
  fc.scale.set(0.55, 0.75, 0.55);
  fo.renderOrder = fc.renderOrder = 5;
  flame.add(fo, fc);
  root.add(flame);

  // the flame points along world-up, expressed in the lantern's own frame, with lag
  const wq = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const localUp = new THREE.Vector3(0, 1, 0);
  const lagUp = new THREE.Vector3(0, 1, 0);
  const prevUp = new THREE.Vector3(0, 1, 0);
  const tmpQ = new THREE.Quaternion();
  const lean = new THREE.Vector2();
  let gutter = 0;
  let seed = Math.random() * 100;

  root.userData.flameY = FLAME_Y;
  root.userData.update = (dt: number, t: number) => {
    root.updateWorldMatrix(true, false);
    root.getWorldQuaternion(wq);
    localUp.copy(up).applyQuaternion(wq.invert()).normalize();
    // how fast the lantern is turning: the change of "up" in its own frame
    const turn = localUp.distanceTo(prevUp) / Math.max(dt, 1e-3);
    prevUp.copy(localUp);
    gutter += (Math.min(1, turn * 0.6) - gutter) * (1 - Math.exp(-6 * dt));
    // the flame swings toward world-up a little behind the lantern, so it leans against the motion
    lagUp.lerp(localUp, 1 - Math.exp(-7 * dt)).normalize();
    flame.quaternion.copy(tmpQ.setFromUnitVectors(up, lagUp));
    lean.set(localUp.x - lagUp.x, localUp.z - lagUp.z).multiplyScalar(-6);
    // a living flame: steady, breathing, with the odd draught; guttering when moved hard
    seed += dt;
    const breathe = 0.9 + Math.sin(t * 2.3) * 0.03 + Math.sin(t * 7.7 + seed) * 0.025 + Math.sin(t * 17.3) * 0.015;
    const pow = Math.max(0.35, breathe - gutter * (0.25 + 0.2 * Math.sin(t * 29)));
    for (const m of [outer, coreM]) {
      m.uniforms.uT.value = t;
      m.uniforms.uLean.value.copy(lean);
      m.uniforms.uGutter.value = gutter;
      m.uniforms.uPow.value = pow;
    }
    glass.opacity = 0.1 + 0.08 * pow;
    return pow;
  };
  root.userData.dispose = () => bag.forEach((d) => d.dispose());
  return root;
}
