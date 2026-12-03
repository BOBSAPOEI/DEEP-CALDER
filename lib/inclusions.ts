import * as THREE from "three";

/**
 * Things frozen inside the ice blocks of the sunlit zone, each modelled in code and alive:
 * they animate on their own, quicken while the pointer is over their block (hover) and do something
 * on a click / tap. Every inclusion is sized by `r` (roughly its radius) and centred on 0.
 */
export type Inclusion = {
  root: THREE.Object3D;
  update: (dt: number, t: number) => void;
  hover: (on: boolean) => void;
  click: () => void;
  dispose: () => void;
};

type Bag = { dispose: () => void }[];
const keepIn = (bag: Bag) => <T extends { dispose: () => void }>(x: T) => (bag.push(x), x);
const approach = (v: number, to: number, rate: number, dt: number) => v + (to - v) * (1 - Math.exp(-rate * dt));
/**
 * Glowing, see-through parts inside the ice. The ice is a transmission material, and three.js only
 * draws opaque-list objects into the picture the ice refracts; anything marked `transparent` is drawn
 * after the ice and hidden behind its front face. So these stay out of the transparent list
 * (`transparent: false`) and glow additively instead, drawn after the solid scene (renderOrder 1)
 * without writing depth.
 */
const GLOW = { transparent: false, blending: THREE.AdditiveBlending } as const;

/** A jellyfish: a frilled, translucent bell that pulses and trailing tentacles that sway with it. */
export function createJellyfish(r: number): Inclusion {
  const bag: Bag = [];
  const keep = keepIn(bag);
  const root = new THREE.Group();
  // bell: a lathed dome with a scalloped rim
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 0.5;
    prof.push(new THREE.Vector2(Math.sin(a) * r * 0.62, Math.cos(a) * r * 0.48));
  }
  prof.push(new THREE.Vector2(r * 0.55, -r * 0.04));
  const bellGeo = keep(new THREE.LatheGeometry(prof, 64));
  // scallop the rim
  const bp = bellGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i);
    const z = bp.getZ(i);
    const y = bp.getY(i);
    if (y < r * 0.06) {
      const a = Math.atan2(z, x);
      const k = 1 + 0.06 * Math.cos(a * 16);
      bp.setXYZ(i, x * k, y - Math.abs(Math.sin(a * 8)) * r * 0.03, z * k);
    }
  }
  bellGeo.computeVertexNormals();
  const bellMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: "#bfe9ff",
      roughness: 0.15,
      opacity: 0.55,
      side: THREE.DoubleSide,
      emissive: new THREE.Color("#5fd6ff"),
      emissiveIntensity: 0.35,
      depthWrite: false,
      iridescence: 0.6,
      ...GLOW,
    }),
  );
  const bell = new THREE.Mesh(bellGeo, bellMat);
  root.add(bell);
  // inner glowing gonads: four soft rings
  const ringGeo = keep(new THREE.TorusGeometry(r * 0.12, r * 0.03, 10, 32));
  const glowMat = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff9be0").multiplyScalar(1.6), opacity: 0.8, toneMapped: false, depthWrite: false, ...GLOW }));
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Mesh(ringGeo, glowMat);
    const a = (i / 4) * Math.PI * 2;
    g.position.set(Math.cos(a) * r * 0.18, r * 0.2, Math.sin(a) * r * 0.18);
    g.rotation.x = Math.PI / 2;
    bell.add(g);
  }
  // tentacles: lines whose points are re-laid every frame
  const T = 14;
  const SEG = 22;
  const lineMat = keep(new THREE.LineBasicMaterial({ color: new THREE.Color("#a8eaff").multiplyScalar(1.3), opacity: 0.7, toneMapped: false, depthWrite: false, ...GLOW }));
  const tentacles: { geo: THREE.BufferGeometry; a: number; len: number; ph: number }[] = [];
  for (let i = 0; i < T; i++) {
    const geo = keep(new THREE.BufferGeometry());
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array((SEG + 1) * 3), 3));
    const line = new THREE.Line(geo, lineMat);
    line.frustumCulled = false; // its points move every frame, so its first bounding sphere is no guide
    root.add(line);
    tentacles.push({ geo, a: (i / T) * Math.PI * 2, len: r * (0.75 + Math.random() * 0.4), ph: Math.random() * 6 });
  }
  // oral arms: a few thicker frilly ribbons
  const armMat = keep(new THREE.MeshStandardMaterial({ color: "#ffd2f0", emissive: new THREE.Color("#ff8fd6"), emissiveIntensity: 0.5, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false, ...GLOW }));
  const arms: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const g = keep(new THREE.PlaneGeometry(r * 0.12, r * 0.7, 1, 16));
    g.translate(0, -r * 0.35, 0);
    const m = new THREE.Mesh(g, armMat);
    m.rotation.y = (i / 4) * Math.PI;
    arms.push(m);
    root.add(m);
  }
  root.traverse((o) => (o.renderOrder = 1)); // after the solid scene, so nothing behind paints over the glow
  let hover = 0;
  let hoverT = 0;
  let jet = 0;
  let phase = 0;
  const update = (dt: number, t: number) => {
    hover = approach(hover, hoverT, 4, dt);
    jet = Math.max(0, jet - dt * 0.9);
    phase += dt * (1.6 + hover * 2.2 + jet * 4);
    const p = Math.max(0, Math.sin(phase)); // contraction
    bell.scale.set(1 - p * 0.16, 1 + p * 0.1, 1 - p * 0.16);
    root.position.y = Math.sin(t * 0.5) * r * 0.05 + jet * r * 0.3 * Math.sin(jet * 3);
    bellMat.emissiveIntensity = 0.35 + hover * 0.5 + jet * 0.8 + p * 0.2;
    glowMat.opacity = 0.6 + hover * 0.4;
    for (const tn of tentacles) {
      const pos = tn.geo.attributes.position as THREE.BufferAttribute;
      const rr = r * 0.5 * (1 - p * 0.16);
      for (let j = 0; j <= SEG; j++) {
        const s = j / SEG;
        const sway = Math.sin(phase - s * 4 + tn.ph) * s * r * (0.12 + jet * 0.25);
        const x = Math.cos(tn.a) * (rr * (1 - s * 0.4)) + Math.cos(tn.a + 1.5) * sway;
        const z = Math.sin(tn.a) * (rr * (1 - s * 0.4)) + Math.sin(tn.a + 1.5) * sway;
        pos.setXYZ(j, x, -s * tn.len * (1 - p * 0.15), z);
      }
      pos.needsUpdate = true;
    }
    arms.forEach((m, i) => (m.rotation.z = Math.sin(phase * 0.7 + i) * 0.15));
  };
  return {
    root,
    update,
    hover: (on) => (hoverT = on ? 1 : 0),
    click: () => (jet = 1.4),
    dispose: () => bag.forEach((d) => d.dispose()),
  };
}

/** An ammonite: a pearly, ribbed logarithmic spiral shell. */
export function createAmmonite(r: number): Inclusion {
  const bag: Bag = [];
  const keep = keepIn(bag);
  const root = new THREE.Group();
  const turns = 3.6;
  const pts: THREE.Vector3[] = [];
  const N = 400;
  for (let i = 0; i <= N; i++) {
    const th = (i / N) * turns * Math.PI * 2;
    const rad = r * 0.08 * Math.exp(0.11 * th);
    pts.push(new THREE.Vector3(Math.cos(th) * rad, Math.sin(th) * rad, 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const tube = keep(new THREE.TubeGeometry(curve, 900, 1, 28, false));
  // grow the tube's radius along the spiral and add ribs
  const p = tube.attributes.position as THREE.BufferAttribute;
  const ring = 29;
  const fr = curve.computeFrenetFrames(900, false);
  for (let i = 0; i <= 900; i++) {
    const u = i / 900;
    const th = u * turns * Math.PI * 2;
    // tube radius as a fixed share of the spiral radius, so each whorl just wraps the one inside it
    const rad = r * 0.08 * Math.exp(0.11 * th) * 0.36;
    const rib = 1 + 0.06 * Math.pow(Math.abs(Math.sin(th * 7)), 5);
    const c = curve.getPointAt(u);
    for (let j = 0; j < ring; j++) {
      const a = (j / (ring - 1)) * Math.PI * 2;
      const n = fr.normals[i].clone().multiplyScalar(Math.cos(a)).add(fr.binormals[i].clone().multiplyScalar(Math.sin(a) * 0.75));
      const v = c.clone().addScaledVector(n, Math.max(rad, r * 0.004) * rib);
      p.setXYZ(i * ring + j, v.x, v.y, v.z);
    }
  }
  tube.computeVertexNormals();
  tube.center();
  tube.computeBoundingSphere();
  const fit = r / (tube.boundingSphere?.radius || r); // fit the whole shell inside radius r
  tube.scale(fit, fit, fit);
  const mat = keep(
    new THREE.MeshPhysicalMaterial({
      color: "#f2dcc2",
      roughness: 0.28,
      metalness: 0.05,
      iridescence: 1,
      iridescenceIOR: 1.6,
      iridescenceThicknessRange: [180, 620],
      clearcoat: 0.7,
      clearcoatRoughness: 0.2,
      emissive: new THREE.Color("#ffd9b0"),
      emissiveIntensity: 0.06,
    }),
  );
  const shell = new THREE.Mesh(tube, mat);
  root.add(shell);
  let hover = 0;
  let hoverT = 0;
  let spin = 0;
  return {
    root,
    update: (dt, t) => {
      hover = approach(hover, hoverT, 4, dt);
      spin = approach(spin, 0, 1.2, dt);
      shell.rotation.z += dt * (0.25 + spin * 6);
      shell.rotation.x = Math.sin(t * 0.4) * 0.25;
      mat.iridescenceThicknessRange = [180 + hover * 220, 620 + hover * 260];
      mat.emissiveIntensity = 0.06 + hover * 0.25;
    },
    hover: (on) => (hoverT = on ? 1 : 0),
    click: () => (spin = 1),
    dispose: () => bag.forEach((d) => d.dispose()),
  };
}

/** A brass pocket watch telling the real time; a click sends the hands whirling. */
export function createPocketWatch(r: number): Inclusion {
  const bag: Bag = [];
  const keep = keepIn(bag);
  const root = new THREE.Group();
  const brass = keep(new THREE.MeshStandardMaterial({ color: "#b58a45", roughness: 0.32, metalness: 1, envMapIntensity: 0.9 }));
  const caseGeo = keep(new THREE.CylinderGeometry(r * 0.62, r * 0.62, r * 0.14, 72));
  const body = new THREE.Mesh(caseGeo, brass);
  body.rotation.x = Math.PI / 2;
  root.add(body);
  const bezel = new THREE.Mesh(keep(new THREE.TorusGeometry(r * 0.62, r * 0.045, 16, 96)), brass);
  bezel.position.z = r * 0.07;
  root.add(bezel);
  const crown = new THREE.Mesh(keep(new THREE.CylinderGeometry(r * 0.07, r * 0.07, r * 0.12, 24)), brass);
  crown.position.y = r * 0.72;
  root.add(crown);
  const bow = new THREE.Mesh(keep(new THREE.TorusGeometry(r * 0.13, r * 0.022, 12, 40)), brass);
  bow.position.y = r * 0.86;
  root.add(bow);
  // enamel dial, drawn at 1024 px
  const c = document.createElement("canvas");
  c.width = c.height = 1024;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(512, 512, 50, 512, 512, 512);
  grd.addColorStop(0, "#fbf7ee");
  grd.addColorStop(1, "#e9e0cb");
  g.fillStyle = grd;
  g.fillRect(0, 0, 1024, 1024);
  g.translate(512, 512);
  g.strokeStyle = "#2a2018";
  for (let i = 0; i < 60; i++) {
    g.save();
    g.rotate((i / 60) * Math.PI * 2);
    g.lineWidth = i % 5 ? 3 : 8;
    g.beginPath();
    g.moveTo(0, -470);
    g.lineTo(0, i % 5 ? -440 : -415);
    g.stroke();
    g.restore();
  }
  g.fillStyle = "#2a2018";
  g.font = "600 92px Georgia, 'Times New Roman', serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  const roman = ["XII", "I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
  roman.forEach((s, i) => {
    const a = (i / 12) * Math.PI * 2;
    g.fillText(s, Math.sin(a) * 340, -Math.cos(a) * 340);
  });
  g.font = "italic 400 44px Georgia, serif";
  g.fillText("Calder", 0, -170);
  g.beginPath();
  g.arc(0, 220, 80, 0, Math.PI * 2);
  g.lineWidth = 3;
  g.stroke();
  const dialTex = keep(new THREE.CanvasTexture(c));
  dialTex.colorSpace = THREE.SRGBColorSpace;
  dialTex.anisotropy = 8;
  const dial = new THREE.Mesh(keep(new THREE.CircleGeometry(r * 0.58, 72)), keep(new THREE.MeshStandardMaterial({ map: dialTex, roughness: 0.35 })));
  dial.position.z = r * 0.071;
  root.add(dial);
  const handMat = keep(new THREE.MeshStandardMaterial({ color: "#1a1410", roughness: 0.4, metalness: 0.6 }));
  const mkHand = (len: number, w: number, z: number) => {
    const geo = keep(new THREE.BoxGeometry(w, len, r * 0.008));
    geo.translate(0, len * 0.42, 0);
    const m = new THREE.Mesh(geo, handMat);
    m.position.z = r * 0.075 + z;
    root.add(m);
    return m;
  };
  const hourH = mkHand(r * 0.3, r * 0.035, 0);
  const minH = mkHand(r * 0.45, r * 0.025, r * 0.01);
  const secH = mkHand(r * 0.5, r * 0.01, r * 0.02);
  const sub = mkHand(r * 0.07, r * 0.008, 0);
  sub.position.y = -r * 0.25;
  // glass dome
  const glass = keep(new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.02, transparent: true, opacity: 0.15, clearcoat: 1, depthWrite: false }));
  const dome = new THREE.Mesh(keep(new THREE.SphereGeometry(r * 0.6, 48, 16, 0, Math.PI * 2, 0, 0.45)), glass);
  dome.rotation.x = Math.PI / 2;
  dome.position.z = -r * 0.42;
  root.add(dome);
  let whirl = 0;
  let extra = 0;
  let hover = 0;
  let hoverT = 0;
  return {
    root,
    update: (dt, t) => {
      hover = approach(hover, hoverT, 4, dt);
      whirl = Math.max(0, whirl - dt * 0.6);
      extra += dt * whirl * whirl * 40; // hours of spin, easing back
      extra *= whirl > 0 ? 1 : 0.9;
      const now = new Date();
      const s = now.getSeconds() + now.getMilliseconds() / 1000;
      const m = now.getMinutes() + s / 60;
      const h = (now.getHours() % 12) + m / 60;
      hourH.rotation.z = -((h + extra / 12) / 12) * Math.PI * 2;
      minH.rotation.z = -((m + extra * 5) / 60) * Math.PI * 2;
      secH.rotation.z = -(s / 60) * Math.PI * 2 - extra * 3;
      sub.rotation.z = -t * 2;
      glass.opacity = 0.15 + hover * 0.15;
      brass.envMapIntensity = 0.9 + hover * 0.8;
      root.rotation.y = Math.sin(t * 0.35) * 0.35;
    },
    hover: (on) => (hoverT = on ? 1 : 0),
    click: () => (whirl = 1),
    dispose: () => bag.forEach((d) => d.dispose()),
  };
}

/** A branching coral with glowing polyp tips; hover lights them in a travelling wave. */
export function createCoral(r: number): Inclusion {
  const bag: Bag = [];
  const keep = keepIn(bag);
  const root = new THREE.Group();
  const mat = keep(new THREE.MeshStandardMaterial({ color: "#e0735f", roughness: 0.75, emissive: new THREE.Color("#5a1208"), emissiveIntensity: 0.3 }));
  const tips: THREE.Vector3[] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const branch = (from: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, depth: number) => {
    const pts = [from.clone()];
    let p = from.clone();
    const d = dir.clone();
    for (let i = 0; i < 5; i++) {
      d.add(new THREE.Vector3((rnd() - 0.5) * 0.35, 0.06, (rnd() - 0.5) * 0.35)).normalize();
      p = p.clone().addScaledVector(d, len / 5);
      pts.push(p);
    }
    const geo = keep(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, rad, 8, false));
    root.add(new THREE.Mesh(geo, mat));
    if (depth <= 0) {
      tips.push(p);
      return;
    }
    const n = 2 + (rnd() < 0.4 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd() * 1.2;
      const nd = d.clone().add(new THREE.Vector3(Math.cos(a) * 0.9, 0.25, Math.sin(a) * 0.9)).normalize();
      branch(p, nd, len * 0.78, rad * 0.7, depth - 1);
    }
  };
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    branch(new THREE.Vector3(Math.cos(a) * r * 0.08, -r * 0.75, Math.sin(a) * r * 0.08), new THREE.Vector3(Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35).normalize(), r * 0.42, r * 0.06, 3);
  }
  const tipGeo = keep(new THREE.SphereGeometry(r * 0.035, 12, 8));
  const tipMat = keep(new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false }));
  const polyps = new THREE.InstancedMesh(tipGeo, tipMat, tips.length);
  const m4 = new THREE.Matrix4();
  tips.forEach((tp, i) => polyps.setMatrixAt(i, m4.makeTranslation(tp.x, tp.y, tp.z)));
  root.add(polyps);
  const col = new THREE.Color();
  let hover = 0;
  let hoverT = 0;
  let wave = -10;
  return {
    root,
    update: (dt, t) => {
      hover = approach(hover, hoverT, 4, dt);
      if (wave > -10) wave += dt * r * 2.5;
      tips.forEach((tp, i) => {
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.2 + tp.y * 6 + i);
        const ripple = wave > -10 ? Math.exp(-Math.pow((tp.length() - wave) / (r * 0.18), 2)) : 0;
        const k = 0.35 + pulse * 0.4 + hover * (0.8 + Math.sin(t * 6 - tp.y * 10) * 0.6) + ripple * 3;
        polyps.setColorAt(i, col.setRGB(0.25 * k, 1.0 * k, 0.85 * k));
      });
      if (polyps.instanceColor) polyps.instanceColor.needsUpdate = true;
      if (wave > r * 2) wave = -10;
      root.rotation.y += dt * 0.15;
    },
    hover: (on) => (hoverT = on ? 1 : 0),
    click: () => (wave = 0),
    dispose: () => bag.forEach((d) => d.dispose()),
  };
}

/** A swirling galaxy of bioluminescent plankton; a click blows it apart and it gathers again. */
export function createPlanktonVortex(r: number): Inclusion {
  const bag: Bag = [];
  const keep = keepIn(bag);
  const N = 2200;
  const pos = new Float32Array(N * 3);
  const seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    seed[i] = Math.random();
    pos.set([0, 0, 0], i * 3);
  }
  const geo = keep(new THREE.BufferGeometry());
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  const mat = keep(
    new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uSpin: { value: 0 }, uBurst: { value: 0 }, uR: { value: r }, uPx: { value: Math.min(window.devicePixelRatio || 1, 2) } },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uT, uSpin, uBurst, uR, uPx;
        varying float vS;
        void main() {
          vS = aSeed;
          float arm = floor(aSeed * 3.0);
          float rad = pow(fract(aSeed * 7.31), 0.7) * uR * 0.75;
          float ang = arm * 2.094 + rad / uR * 4.0 + uSpin * (1.4 - rad / uR) + (fract(aSeed * 17.3) - 0.5) * 1.8;
          rad += (fract(aSeed * 29.1) - 0.5) * uR * 0.22;
          vec3 p = vec3(cos(ang) * rad, (fract(aSeed * 13.7) - 0.5) * uR * 0.16 * (1.0 - rad / uR), sin(ang) * rad);
          vec3 dir = normalize(p + vec3(0.0001, 0.05, 0.0));
          p += dir * uBurst * uR * (0.4 + fract(aSeed * 3.3));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = uPx * (1.0 + fract(aSeed * 5.1) * 1.8) * 10.0 / -mv.z;
        }`,
      fragmentShader: /* glsl */ `
        varying float vS;
        uniform float uT;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float tw = 0.6 + 0.4 * sin(uT * (2.0 + vS * 3.0) + vS * 50.0);
          vec3 c = mix(vec3(0.2, 0.9, 1.0), vec3(0.75, 0.5, 1.0), fract(vS * 9.0));
          gl_FragColor = vec4(c, smoothstep(0.5, 0.0, d) * tw * 0.9);
        }`,
      depthWrite: false,
      ...GLOW,
    }),
  );
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 1;
  const root = new THREE.Group();
  root.add(pts);
  root.rotation.x = 0.5;
  let hover = 0;
  let hoverT = 0;
  let spin = 0;
  let burst = 0;
  return {
    root,
    update: (dt, t) => {
      hover = approach(hover, hoverT, 3, dt);
      burst = approach(burst, 0, 1.6, dt);
      spin += dt * (0.5 + hover * 2.5);
      mat.uniforms.uT.value = t;
      mat.uniforms.uSpin.value = spin;
      mat.uniforms.uBurst.value = burst;
    },
    hover: (on) => (hoverT = on ? 1 : 0),
    click: () => (burst = 1),
    dispose: () => bag.forEach((d) => d.dispose()),
  };
}
