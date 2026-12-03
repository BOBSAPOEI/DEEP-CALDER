"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { mergeVertices, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createMegalodon } from "@/lib/megalodon";
import { createSeabed, SEABED_Y } from "@/lib/seabed";
import { createTitanic } from "@/lib/titanic";
import { createInteraction } from "@/lib/interact";
import { createBackdrop, createCinema } from "@/lib/cinema";
import { abyss } from "@/lib/abyssState";
import { SEG, WORLD, camYAt, depthAt, smooth } from "@/lib/dive";
import { createFishSchool } from "@/lib/fishSchool";
import { createBubbles } from "@/lib/bubbles";
import { createSakura } from "@/lib/sakura";
import { createAmmonite, createCoral, createJellyfish, createPlanktonVortex, createPocketWatch, type Inclusion } from "@/lib/inclusions";

/**
 * The dive: a fixed WebGL layer driven by the dive timeline (lib/dive.ts).
 *  - sunlight zone: sun shafts, navy water, big ice crystals with a glowing core drifting past
 *  - the plunge to the abyss: water turns black, marine snow turns bioluminescent
 *  - abyss: the megalodon circles the camera and sweeps close past it
 */
const COLUMN = 200; // world units of marine snow below the surface

const SEA = [
  { at: 0, top: [0x12, 0x20, 0x3a], bot: [0x05, 0x0b, 0x18] },
  { at: 180, top: [0x0b, 0x15, 0x29], bot: [0x03, 0x07, 0x10] },
  { at: 1500, top: [0x03, 0x08, 0x0a], bot: [0x01, 0x03, 0x04] },
  { at: 4800, top: [0x02, 0x06, 0x06], bot: [0x00, 0x01, 0x01] },
];
function seaAt(m: number) {
  let i = 0;
  while (i < SEA.length - 2 && m > SEA[i + 1].at) i++;
  const a = SEA[i];
  const b = SEA[i + 1];
  const t = Math.min(1, Math.max(0, (m - a.at) / (b.at - a.at)));
  const mix = (x: number[], y: number[]) => `rgb(${x.map((v, k) => Math.round(v + (y[k] - v) * t)).join(",")})`;
  return [mix(a.top, b.top), mix(a.bot, b.bot)];
}

const snowVert = /* glsl */ `
  uniform float uTime;
  uniform float uPixel;
  uniform vec2 uPointer;
  uniform float uAspect;
  attribute float aSize;
  attribute float aSeed;
  varying float vAlpha;
  varying float vDeep;
  varying float vSeed;
  varying float vSoft;
  void main() {
    vSeed = aSeed;
    vec3 p = position;
    p.x += sin(uTime * 0.15 + aSeed * 6.28) * 0.6;
    p.y -= mod(uTime * (0.05 + aSeed * 0.12), 4.0);
    p.z += cos(uTime * 0.12 + aSeed * 3.1) * 0.4;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    // marine snow drifts out of the pointer's way
    vec2 sp = gl_Position.xy / gl_Position.w;
    vec2 dd = (sp - uPointer) * vec2(uAspect, 1.0);
    float push = exp(-dot(dd, dd) * 28.0) * 0.07;
    gl_Position.xy += normalize(dd + 1e-5) / vec2(uAspect, 1.0) * push * gl_Position.w;
    gl_PointSize = aSize * uPixel * (24.0 / -mv.z);
    vAlpha = 0.35 + 0.65 * abs(sin(uTime * (0.6 + aSeed) + aSeed * 10.0));
    // per-particle size/blur variety, plus out-of-focus softening away from ~17 units
    vSoft = clamp(fract(aSeed * 7.31) * 0.45 + abs(-mv.z - 17.0) * 0.03, 0.0, 0.9);
    vDeep = clamp(-position.y / ${COLUMN.toFixed(1)}, 0.0, 1.0);
  }
`;
const snowFrag = /* glsl */ `
  varying float vAlpha;
  varying float vDeep;
  varying float vSeed;
  varying float vSoft;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float soft = vSoft;
    float a = smoothstep(0.5, 0.5 * (1.0 - soft), d) * (1.0 - soft * 0.55);
    vec3 surface = vec3(0.86, 0.92, 1.0);
    vec3 glow = vSeed < 0.6 ? vec3(0.0, 0.94, 1.0) : (vSeed < 0.85 ? vec3(0.94, 0.24, 0.71) : vec3(0.78, 1.0, 0.24));
    vec3 col = mix(surface, glow, smoothstep(0.55, 0.85, vDeep));
    gl_FragColor = vec4(col, a * vAlpha * 0.85);
  }
`;

const rayVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const rayFrag = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uSeed;
  varying vec2 vUv;
  void main() {
    float edge = smoothstep(0.0, 0.5, vUv.x) * smoothstep(1.0, 0.5, vUv.x);
    float fall = smoothstep(0.0, 0.85, vUv.y);
    float flicker = 0.7 + 0.3 * sin(uTime * 0.4 + uSeed * 9.0 + vUv.y * 3.0);
    gl_FragColor = vec4(vec3(0.62, 0.75, 1.0), edge * fall * flicker * uOpacity);
  }
`;

/**
 * Ice chunk: a dense sphere sculpted by a dozen random cutting planes, like a block of broken ice —
 * big flat facets, sharp ridges, an irregular silhouette — plus a whisper of noise so no facet is perfect.
 */
function crystalGeometry(r: number, seed: number, stretch: number) {
  // Antarctic brash ice: a few big calving cuts (near-vertical cliffs), a flat top and bottom, the whole
  // chunk wider than it is tall, its edges softened a little the way sea water melts and rounds them.
  const g = new THREE.IcosahedronGeometry(1, 12); // dense enough that the worn surface reads smooth, not as a mosaic
  const pos = g.attributes.position as THREE.BufferAttribute;
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const planes: { n: THREE.Vector3; d: number }[] = [
    { n: new THREE.Vector3((rnd() - 0.5) * 0.25, 1, (rnd() - 0.5) * 0.25).normalize(), d: 0.5 + rnd() * 0.12 }, // flat, slightly tilted top
    { n: new THREE.Vector3((rnd() - 0.5) * 0.3, -1, (rnd() - 0.5) * 0.3).normalize(), d: 0.55 + rnd() * 0.15 }, // underside
  ];
  const count = 6 + Math.floor(rnd() * 4);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rnd() * 1.1;
    // cliffs: steep faces leaning at different angles, cut to different depths
    const n = new THREE.Vector3(Math.cos(a), (rnd() - 0.5) * 0.9, Math.sin(a)).normalize();
    planes.push({ n, d: 0.5 + rnd() * 0.32 });
  }
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    for (const p of planes) {
      const k = v.dot(p.n);
      if (k > p.d) v.addScaledVector(p.n, (p.d - k) * 0.97 + (k - p.d) * 0.03 * Math.sin(v.x * 9 + v.z * 7)); // cut, with a faint melt ripple
    }
    // sculpted, wave-worn surface on top of the cuts
    const wob = 1 + (Math.sin(v.x * 5.1 + seed) * Math.sin(v.y * 4.3) * Math.sin(v.z * 4.7 + seed)) * 0.045 + Math.sin(v.x * 17 + v.z * 13 + seed) * 0.008;
    pos.setXYZ(i, v.x * r * 1.12 * wob, v.y * r * stretch * 0.82 * wob, v.z * r * 1.05 * wob);
  }
  // smooth shading across the gently worn surface, crisp only where two cuts meet at a real edge
  return toCreasedNormals(g, Math.PI / 6);
}

/** Snow crust: the upward-facing facets of an ice chunk, lifted a hair off the surface. */
function snowCap(src: THREE.BufferGeometry, r: number) {
  const p = src.attributes.position as THREE.BufferAttribute;
  const n = src.attributes.normal as THREE.BufferAttribute;
  const out: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  for (let i = 0; i < p.count; i += 3) {
    const ny = (n.getY(i) + n.getY(i + 1) + n.getY(i + 2)) / 3;
    if (ny < 0.5) continue;
    for (let k = 0; k < 3; k++) {
      // lift straight up (not along each facet's normal) so neighbouring crust facets stay sealed, no seams
      out.push(p.getX(i + k), p.getY(i + k) + r * 0.012, p.getZ(i + k));
      nrm.push(n.getX(i + k), n.getY(i + k), n.getZ(i + k));
      // the crust thins out softly toward the steeper sides instead of stopping at a jagged triangle edge
      const a = THREE.MathUtils.smoothstep(n.getY(i + k), 0.55, 0.9);
      col.push(1, 1, 1, a);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
  return g;
}

/** The milky, frozen cloud trapped inside the ice. */
function coreGeometry(r: number, seed: number, stretch: number) {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 4);
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  g = mergeVertices(g);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = Math.sin(v.x * 3.1 + seed) * Math.cos(v.y * 2.7) * 0.28 + Math.sin(v.z * 5.3 + v.x * 2.1 + seed) * 0.16;
    const k = r * (0.3 + n * 0.8);
    // off-centre and flattened, like a cloud frozen in one side of the block
    pos.setXYZ(i, v.x * k * 0.8 + r * 0.08, v.y * k * stretch * 0.95 - r * 0.06, v.z * k * 0.5);
  }
  g.computeVertexNormals();
  return g;
}

/** Frost: fine scratches and pitting as a tiling normal map (keeps the facets from looking like plastic). */
function frostNormalMap() {
  const N = 256;
  const h = new Float32Array(N * N);
  let s = 4242;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < h.length; i++) h[i] = rnd() * 0.35;
  for (let k = 0; k < 140; k++) {
    // scratches
    let x = rnd() * N;
    let y = rnd() * N;
    const a = rnd() * Math.PI;
    const len = 10 + rnd() * 70;
    for (let t = 0; t < len; t++) {
      x += Math.cos(a);
      y += Math.sin(a);
      h[(((y | 0) + N) % N) * N + (((x | 0) + N) % N)] += 0.9;
    }
  }
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const g = c.getContext("2d")!;
  const img = g.createImageData(N, N);
  const at = (x: number, y: number) => h[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 1.4;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 1.4;
      const l = Math.hypot(dx, dy, 1);
      const o = (y * N + x) * 4;
      img.data[o] = (-dx / l) * 127 + 128;
      img.data[o + 1] = (-dy / l) * 127 + 128;
      img.data[o + 2] = (1 / l) * 127 + 128;
      img.data[o + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 3);
  return t;
}

/**
 * Reflection environment: an underwater "light studio" — dim blue water all round, a bright sun disc and
 * window high above, and long light strips at the sides. Facets on the ice and props catch these as crisp
 * highlights, which is what makes faceted glass read as solid 3D.
 */
function underwaterStudio() {
  const sc = new THREE.Scene();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(50, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader:
        "varying vec3 vP; void main(){ float h = vP.y * 0.5 + 0.5; vec3 c = mix(vec3(0.004,0.01,0.02), vec3(0.08,0.16,0.3), pow(h, 1.6)); gl_FragColor = vec4(c, 1.0); }",
    }),
  );
  sc.add(dome);
  const panel = (w: number, h: number, color: number, intensity: number, pos: [number, number, number]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    sc.add(m);
  };
  panel(18, 18, 0xdfeaff, 7, [0, 40, 6]); // the sun / surface window
  panel(6, 34, 0x9fc8ff, 4, [-38, 6, 10]); // cool strip, left
  panel(4, 30, 0xffe2c4, 3, [36, 2, -14]); // warm strip, right
  panel(30, 3, 0x7fb0e0, 2, [0, -6, -40]); // horizon glow behind
  // a ring of thin light strips so every facet, whatever its angle, catches a crisp highlight
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const y = -10 + ((i * 7) % 5) * 9;
    panel(1.6, 16, i % 2 ? 0xcfe2ff : 0xa9c6ef, 2.6, [Math.cos(a) * 42, y, Math.sin(a) * 42]);
  }
  return sc;
}

export function Ocean() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mobile = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 700;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: false, powerPreference: "high-performance" });
    } catch {
      return; // no WebGL: the CSS water stays
    }
    // DPR range [1, 2]: start at the device ratio (2 on Retina / 4K-class screens), let the monitor below adjust it
    const DPR_MAX = Math.min(window.devicePixelRatio || 1, 2);
    let dpr = mobile ? Math.min(DPR_MAX, 1.75) : DPR_MAX;
    renderer.setPixelRatio(dpr);
    renderer.setClearColor(0x000000, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    const fog = new THREE.FogExp2(0x02050c, 0.02);
    scene.fog = fog;
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 260);
    camera.position.set(0, 0, 14);

    // cinematic pipeline: the sea gradient and the hero wordmark live inside the render, so the lens pass grades everything
    const backdrop = createBackdrop();
    scene.add(backdrop.mesh);
    const cinema = createCinema(renderer, scene, camera, dpr);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = underwaterStudio();
    const env = pmrem.fromScene(envScene, 0.02).texture;
    scene.environment = env;

    const ambient = new THREE.AmbientLight(0x6f8fb8, 0.6);
    scene.add(ambient);
    const sun = new THREE.DirectionalLight(0xdfeaff, 2.6);
    sun.position.set(-4, 12, 6);
    scene.add(sun);
    const rim = new THREE.PointLight(0x00f0ff, 30, 34);
    scene.add(rim);
    const torch = new THREE.PointLight(0xbcd6ff, 0, 90, 1.1);
    scene.add(torch);
    // cold light from above for the abyss, so the megalodon reads as a silhouette with lit flanks
    const deep = new THREE.DirectionalLight(0x8fb4d8, 0);
    deep.position.set(-6, 20, 10);
    scene.add(deep);
    scene.add(deep.target);
    const sharkLight = new THREE.PointLight(0x9fc4ff, 0, 45, 1.4);
    scene.add(sharkLight);

    // Marine snow
    const COUNT = reduced ? 1200 : mobile ? 1800 : 3600;
    const pos = new Float32Array(COUNT * 3);
    const size = new Float32Array(COUNT);
    const seed = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 50;
      pos[i * 3 + 1] = 8 - Math.random() * (COLUMN + 10);
      pos[i * 3 + 2] = (Math.random() - 0.5) * 30 - 4;
      size[i] = Math.random() < 0.06 ? 3 + Math.random() * 3 : 0.6 + Math.random() * 1.4;
      seed[i] = Math.random();
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    snowGeo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    snowGeo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    const snowMat = new THREE.ShaderMaterial({
      vertexShader: snowVert,
      fragmentShader: snowFrag,
      uniforms: { uTime: { value: 0 }, uPixel: { value: dpr }, uPointer: { value: new THREE.Vector2(-10, -10) }, uAspect: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    scene.add(new THREE.Points(snowGeo, snowMat));

    // Sun shafts (sunlight zone)
    const rays: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
    for (let i = 0; i < 8; i++) {
      const m = new THREE.ShaderMaterial({
        vertexShader: rayVert,
        fragmentShader: rayFrag,
        uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.1 }, uSeed: { value: Math.random() } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const r = new THREE.Mesh(new THREE.PlaneGeometry(1.6 + Math.random() * 2.8, 40), m);
      r.position.set(-16 + i * 4.6 + Math.random() * 2, 4, -8 - Math.random() * 6);
      r.rotation.z = 0.42 + Math.random() * 0.08;
      rays.push(r);
      scene.add(r);
    }

    // Ice crystals: the hero one in front of the wordmark, then a field of them down the sunlight zone.
    // Real refraction (transmission): the sea, light shafts and wordmark bend through the ice.
    const frost = frostNormalMap();
    const iceMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transmission: 1,
      thickness: 2.4,
      ior: 1.31,
      roughness: 0.1,
      metalness: 0,
      attenuationColor: new THREE.Color(0x5fb8e6), // glacial blue that deepens with thickness
      attenuationDistance: 2.6,
      specularIntensity: 1,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      dispersion: 0.25,
      normalMap: frost,
      normalScale: new THREE.Vector2(0.28, 0.28),
      envMapIntensity: 3.2,
    });
    const darkIceMat = iceMat.clone();
    darkIceMat.attenuationColor = new THREE.Color(0x1f6f9e); // old, dense blue ice
    darkIceMat.attenuationDistance = 1.4;
    darkIceMat.roughness = 0.2;
    darkIceMat.envMapIntensity = 2;
    // facet shell: per-facet key light + fresnel edges, layered additively over the glass so every face of the
    // chunk has its own value (light / mid / dark) and the silhouette rims with light — this is what sells it as 3D
    const shellMat = new THREE.ShaderMaterial({
      uniforms: { uKey: { value: new THREE.Vector3(-0.4, 0.85, 0.35).normalize() } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying vec3 vO;
        void main() {
          vN = normalize(normalMatrix * normal);
          vO = position;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uKey; varying vec3 vN; varying vec3 vV; varying vec3 vO;
        void main() {
          vec3 n = normalize(vN);
          vec3 key = normalize((viewMatrix * vec4(uKey, 0.0)).xyz);
          float lam = max(dot(n, key), 0.0);
          float spec = pow(max(dot(reflect(-key, n), vV), 0.0), 40.0);
          float fres = pow(1.0 - max(dot(n, vV), 0.0), 3.0);
          vec3 c = vec3(0.45, 0.78, 0.95) * (lam * 0.16 + fres * 0.5) + vec3(1.0) * spec * 0.9;
          // annual layers of compacted snow: fine, slightly wavy horizontal bands through the ice
          // irregular: two frequencies, warped, and fading in and out across the block
          float warp = sin(vO.x * 2.3 + vO.z * 1.7) * 1.6 + sin(vO.x * 5.9 - vO.z * 4.1) * 0.5;
          float band = sin(vO.y * 17.0 + warp) * 0.6 + sin(vO.y * 41.0 + warp * 1.7) * 0.4;
          float mottle = 0.5 + 0.5 * sin(vO.x * 3.7 + vO.y * 2.1 + vO.z * 2.9); // ("patch" is a reserved word in GLSL)
          c += vec3(0.6, 0.85, 1.0) * smoothstep(0.82, 1.0, band) * 0.03 * mottle;
          c += vec3(0.1, 0.35, 0.55) * smoothstep(0.3, -0.6, vO.y) * 0.05; // deeper blue low in the block
          gl_FragColor = vec4(c, 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    // the blossom block: clearer, thinner-looking ice so the flower inside reads sharp, not smeared
    const clearIceMat = iceMat.clone();
    clearIceMat.roughness = 0.02;
    clearIceMat.thickness = 1.1;
    clearIceMat.dispersion = 0.06;
    clearIceMat.attenuationColor = new THREE.Color(0x8fd2f2);
    clearIceMat.attenuationDistance = 6;
    // wind-packed snow crusting the tops: matte, slightly translucent at the edges, faintly sparkling
    const crustMat = new THREE.MeshStandardMaterial({ color: 0xc9d9e4, vertexColors: true, roughness: 1, metalness: 0, transparent: true, opacity: 0.68, envMapIntensity: 0.25, normalMap: frost, normalScale: new THREE.Vector2(1, 1) }); // matte, never brighter than the light it gets
    const coreMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: new THREE.Color(0xf2f6ff), emissiveIntensity: 0.38 });
    type Ice = { g: THREE.Group; spin: THREE.Vector3; baseY: number; bob: number; sway?: boolean; inc?: Pick<Inclusion, "update"> };
    const ices: Ice[] = [];
    const sakuras: ReturnType<typeof createSakura>[] = [];
    const inclusions: Inclusion[] = [];
    // what is frozen in each clear block (by its index in ICE), and how big it is relative to the block
    const INCLUDE: Record<number, [(r: number) => Inclusion, number]> = {
      2: [createJellyfish, 0.4],
      4: [createAmmonite, 0.5],
      7: [createPocketWatch, 0.5],
      9: [createCoral, 0.52],
      11: [createPlanktonVortex, 0.7],
    };
    // pointer interaction: hover / drag-to-spin / click on every 3D object
    const interact = createInteraction(camera, scene, { reduced, onPing: () => abyss.ping++ });
    const ICE = [
      // x, y, z, radius, stretch, glowing core?
      [6.2, 0.2, -2, 1.6, 1.35, 1], // hero crystal: to the right of the wordmark, never across it
      [-7.5, 3.6, -5, 0.6, 1.2, 0],
      [-1.5, -9, 1, 1.9, 1.3, 1],
      [5.5, -11, -4, 0.8, 1.1, 0],
      [3.2, -18, 3.5, 2.6, 0.75, 1],
      [-6, -23, -3, 1.2, 1.2, 0],
      [-0.5, -30, 2, 2.4, 1.1, 0],
      [4.5, -36, 0, 1.8, 1.35, 1],
      [-4.5, -42, 3, 2.2, 0.9, 0],
      [2, -49, -1, 2.8, 1.2, 1],
      [-3, -56, 4, 2.0, 1.25, 0],
      [5, -61, -3, 1.4, 1.1, 1],
    ];
    ICE.forEach(([x, y, z, r, st, core], i) => {
      const grp = new THREE.Group();
      const body = new THREE.Group(); // spins as one: the ice and the cloud frozen inside it
      const geo = crystalGeometry(r, 11 + i * 17, st);
      body.add(new THREE.Mesh(geo, i === 0 || INCLUDE[i] ? clearIceMat : core ? iceMat : darkIceMat));
      const shell = new THREE.Mesh(geo, shellMat);
      shell.renderOrder = 2;
      body.add(shell);
      const snow = new THREE.Mesh(snowCap(geo, r), crustMat);
      snow.renderOrder = 3;
      body.add(snow);
      let inc: Pick<Inclusion, "update" | "hover" | "click"> | undefined;
      if (i === 0) {
        // the hero block holds a cherry blossom frozen mid-bloom, facing out of the ice
        const blossom = createSakura(r * 0.52);
        blossom.root.rotation.set(-0.15, 0.25, 0.3);
        body.add(blossom.root);
        sakuras.push(blossom);
        inc = blossom;
      } else if (INCLUDE[i]) {
        // the other clear blocks each hold something alive: hover quickens it, a tap sets it off
        const [make, k] = INCLUDE[i];
        const it = make(r * k);
        body.add(it.root);
        inclusions.push(it);
        inc = it;
      } else if (core) body.add(new THREE.Mesh(coreGeometry(r, 5 + i * 3, st), coreMat));
      grp.add(body);
      interact.add({ hit: body, spin: body, scaleNode: grp, onHover: (on) => inc?.hover(on), onClick: () => inc?.click() });
      // on phones the hero crystal floats above the wordmark instead of beside it
      if (mobile && i === 0) grp.position.set(2.4, 6.6, -4);
      else if (mobile && i === 1) grp.position.set(-3.1, 5.6, -6); // clear of the wordmark on a narrow screen
      else grp.position.set(mobile ? x * 0.55 : x, y, z);
      scene.add(grp);
      ices.push({
        g: grp,
        spin: new THREE.Vector3((Math.random() - 0.5) * 0.25, 0.1 + Math.random() * 0.2, (Math.random() - 0.5) * 0.15),
        baseY: grp.position.y,
        bob: Math.random() * 6,
        sway: i === 0, // the blossom block turns gently back and forth so the flower keeps facing out
        inc,
      });
    });

    // The megalodon — big, circling in the abyss
    const SHARK_L = mobile ? 33 : 50; // a true megalodon: more than twice the length of a great white
    const shark = createMegalodon(SHARK_L);
    // the megalodon can't be grabbed — touch it and it whips away
    let spook = 0;
    const sharkProbe = new THREE.Object3D();
    const sharkTmp = new THREE.Vector3();
    interact.add({
      hit: shark.root,
      spin: sharkProbe,
      scaleNode: sharkProbe,
      test: (ray) => shark.root.visible && ray.distanceSqToPoint(shark.root.getWorldPosition(sharkTmp)) < (SHARK_L * 0.22) ** 2,
      onHover: (on) => {
        if (on) spook = 1;
      },
      onClick: () => {
        spook = 1.4;
      },
    });
    scene.add(shark.root);
    // the school it hunts: in the abyss they flee ahead of it, then gather into the word CALDER
    const fish = createFishSchool({ mobile, reduced });
    scene.add(fish.mesh);
    const schoolC = new THREE.Vector3();
    // THE RISE — how the megalodon first shows itself, on the way down through the midnight zone:
    // sonar contact, two red eyes far below in the black, then it tears straight up past the lens in a
    // wake of bubbles, crests above, and sinks back into the deep to wait.
    const spawn = { state: (reduced ? "done" : "wait") as "wait" | "run" | "done", t0: 0, thumped: false };
    const bubbles = createBubbles(mobile ? 260 : 420);
    bubbles.setPixelRatio(dpr);
    scene.add(bubbles.points);
    const sp0 = new THREE.Vector3();
    const sp1 = new THREE.Vector3();
    const sp2 = new THREE.Vector3();
    const spRight = new THREE.Vector3();
    const spUp = new THREE.Vector3();
    const spWake = new THREE.Vector3();
    const sonarRange = () => document.getElementById("sonar-range");
    const schoolH = new THREE.Vector3();
    const schoolT = new THREE.Vector3();
    let schoolInit = false;
    let sharkY = WORLD.abyssTop - 45; // waits below, rises into view on the plunge
    let theta = Math.PI * 0.85;
    // hunting: every few seconds in the abyss it charges the school, snout up, jaws open, and snaps
    const hunt = { t0: -100, next: 0 };
    let scatterKick = 0;
    const scare = { state: "armed" as "armed" | "run" | "cool", t0: -100, fired: false };
    // ?slowscare plays the jump scare in slow motion (for reviewing it frame by frame)
    const slowScare = Number(new URLSearchParams(window.location.search).get("slowscare")) || 1;
    let flash = 0;
    let crackV = 0; // cracked-glass strength after the bite
    let crackHold = 0; // seconds the crack stays at full strength before it starts to fade
    const lastShark = new THREE.Vector3();
    const mouthW = new THREE.Vector3();
    const fwd = new THREE.Vector3();
    const ahead = new THREE.Vector3();
    const RX = mobile ? 15 : 25;
    const RZ = mobile ? 21 : 27;
    const CZ = mobile ? -23 : -33; // the circuit stays close, so its size reads: the near pass is ~20 units from the lens // nearest pass ≈ 18 units from the lens: huge, but never blurry // near edge of the loop passes in front of the camera

    // Poly Haven props: bust, statue, shipwreck, cannon, boulders, shell (loaded on approach)
    const seabed = createSeabed(scene, mobile, (pr) => interact.add({ hit: pr.root, spin: pr.spin, scaleNode: pr.scaleNode }));
    // the wreck: an Olympic-class liner in two pieces on the sea floor
    const titanic = createTitanic(mobile);
    scene.add(titanic.root, titanic.lights);
    titanic.place(SEABED_Y, mobile ? 0.6 : 1);

    // State
    let current = 0;
    let prevP = 0;
    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    const progress = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      return max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    };
    const onMove = (e: PointerEvent) => {
      mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.ty = (e.clientY / window.innerHeight) * 2 - 1;
    };
    let baseFov = 38;
    let fov = 38;
    const BASE_Z = 17; // pulled back to keep the old framing with the longer lens
    // Perlin-ish 1D noise for the handheld camera
    const n1 = (x: number) => Math.sin(x) * 0.5 + Math.sin(x * 2.17 + 1.3) * 0.3 + Math.sin(x * 4.73 + 2.1) * 0.2;
    let sized = "";
    const resize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const key = `${w}x${h}@${dpr}`;
      if (key === sized) return; // nothing changed: keep the render targets as they are
      sized = key;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // ~45 mm lens: 38° vertical on landscape; on portrait screens hold the same horizontal angle (capped)
      const aspect = w / h;
      baseFov = aspect >= 1 ? 38 : Math.min(64, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(19)) * 1.55 / aspect)));
      camera.fov = baseFov;
      camera.updateProjectionMatrix();
      cinema.setSize(w, h);
    };
    resize();
    current = progress();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });

    const clock = new THREE.Clock();
    let raf = 0;
    let visible = true;
    const onVis = () => {
      visible = !document.hidden;
      // the frame queued before the tab was hidden is still pending: cancel it, or every return
      // to the tab would start one more render loop running alongside the others
      cancelAnimationFrame(raf);
      if (visible) {
        clock.getDelta(); // no catch-up jump for the time spent away
        raf = requestAnimationFrame(loop);
      }
    };
    document.addEventListener("visibilitychange", onVis);

    // performance monitor (like drei's PerformanceMonitor): 1 s windows; two windows under 50 fps step
    // quality down (DOF off first, then DPR −0.25 down to 1); four windows at ≥ 58 fps step it back up
    const dofAllowed = !reduced && !mobile;
    let dof = dofAllowed;
    cinema.setQuality({ dof });
    let winFrames = 0;
    let winTime = 0;
    let lowRuns = 0;
    let highRuns = 0;
    const applyDpr = (v: number) => {
      dpr = Math.round(v * 4) / 4;
      renderer.setPixelRatio(dpr);
      cinema.setPixelRatio(dpr);
      bubbles.setPixelRatio(dpr);
      snowMat.uniforms.uPixel.value = dpr;
      resize();
      document.documentElement.dataset.dpr = String(dpr);
    };
    document.documentElement.dataset.dpr = String(dpr);
    const loop = () => {
      if (!visible) return;
      const rawDt = clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      if (clock.elapsedTime > 3 && !document.querySelector(".loader")) {
        winFrames++;
        winTime += rawDt;
        if (winTime >= 1) {
          const fps = winFrames / winTime;
          winFrames = 0;
          winTime = 0;
          if (fps < 50) {
            highRuns = 0;
            if (++lowRuns >= 2) {
              lowRuns = 0;
              if (dof) cinema.setQuality({ dof: (dof = false) });
              else if (dpr > 1) applyDpr(Math.max(1, dpr - 0.25));
            }
          } else if (fps >= 58) {
            lowRuns = 0;
            if (++highRuns >= 4) {
              highRuns = 0;
              if (dpr < DPR_MAX) applyDpr(Math.min(DPR_MAX, dpr + 0.25));
              else if (!dof && dofAllowed) cinema.setQuality({ dof: (dof = true) });
            }
          } else {
            lowRuns = 0;
            highRuns = 0;
          }
        }
      }
      const t = clock.elapsedTime * (reduced ? 0.2 : 1);
      // Lenis already smooths the scroll; follow it closely
      current += (progress() - current) * (1 - Math.pow(0.00002, dt));
      // pointer parallax, damped (off with reduced motion)
      mouse.x += ((reduced ? 0 : mouse.tx) - mouse.x) * dt * 2;
      mouse.y += ((reduced ? 0 : mouse.ty) - mouse.y) * dt * 2;

      const p = current;
      const m = depthAt(p);
      const camY = camYAt(p);
      // in the abyss the camera tips down a little, so the wreck on the sea floor is in frame
      const down = smooth(-70, -150, camY) * 3.2;

      // ── camera language ──
      // intro push-in once the loader lifts
      const intro = Math.min(1, Math.max(0, (clock.elapsedTime - 2.3) / 2.8));
      const push = (1 - Math.pow(1 - intro, 3)) * (reduced ? 0 : 1);
      // a slow arc through the chapters
      const arc = Math.sin(Math.min(1, Math.max(0, camY / WORLD.chaptersEnd)) * Math.PI * 3) * 1.1;
      // dolly zoom on the plunge: the camera pushes in while the lens widens (vertigo)
      const dl = Math.min(1, Math.max(0, (camY - WORLD.chaptersEnd) / (WORLD.abyssTop - WORLD.chaptersEnd)));
      const vertigo = Math.sin(dl * Math.PI) * (reduced ? 0 : 1);
      // handheld drift
      const hx = n1(t * 0.55) * 0.16;
      const hy = n1(t * 0.71 + 7) * 0.11;
      const camZ = BASE_Z + (1 - push) * 10 - vertigo * 6;
      camera.position.set(mouse.x * 0.7 + arc + hx, camY + hy, camZ);
      camera.lookAt(mouse.x * 0.2 + arc * 0.6, camY - down - mouse.y * 0.3, 0);
      camera.rotateZ(n1(t * 0.33 + 3) * 0.012);

      // light: sunlit near the top, dark below
      const sunny = 1 - smooth(-40, -110, camY); // 1 in the sunlight zone → 0 in the abyss
      snowMat.uniforms.uTime.value = t;
      seabed.update(camY, t, abyss.hush);
      titanic.update(t, camera, smooth(-110, -150, camY), abyss.hush);
      const scrollVel = (p - prevP) / Math.max(dt, 1e-3);
      prevP = p;
      interact.update(dt, scrollVel);
      snowMat.uniforms.uPointer.value.copy(interact.pointer);
      snowMat.uniforms.uAspect.value = camera.aspect;
      for (const r of rays) {
        r.material.uniforms.uTime.value = t;
        r.material.uniforms.uOpacity.value = 0.13 * sunny;
        r.position.y = camY + 6;
        r.visible = sunny > 0.01;
      }
      sun.intensity = 2.6 * Math.max(0.12, sunny);
      ambient.intensity = 0.25 + 0.45 * sunny;
      fog.color.setRGB(0.01 * sunny + 0.0006 * (1 - sunny), 0.03 * sunny + 0.0018 * (1 - sunny), 0.06 * sunny + 0.0019 * (1 - sunny));
      fog.density = 0.009 + (1 - sunny) * 0.004; // thicker the deeper you go (kept clear enough to read the wreck)

      // ice
      for (const ice of ices) {
        const near = Math.abs(ice.g.position.y - camY) < 40;
        if (near && ice.inc) ice.inc.update(dt, t);
        ice.g.visible = near;
        if (!near) continue;
        if (ice.sway) {
          ice.g.rotation.y = Math.sin(t * 0.32) * 0.55 + mouse.x * 0.15;
          ice.g.rotation.x = Math.sin(t * 0.23 + 1) * 0.16 - mouse.y * 0.1;
        } else {
          ice.g.children[0].rotation.x += ice.spin.x * dt;
          ice.g.children[0].rotation.y += ice.spin.y * dt + mouse.x * 0.002;
          ice.g.children[0].rotation.z += ice.spin.z * dt;
        }
        ice.g.position.y = ice.baseY + Math.sin(t * 0.5 + ice.bob) * 0.25;
      }

      // megalodon: follows the camera once it is in the abyss
      const zoneY = Math.min(WORLD.abyssTop + 4, Math.max(WORLD.floor, camY));
      const finaleOn = camY < WORLD.abyssBottom - 1; // at the finale it dives away, out of the call to action
      const target = camY > WORLD.chaptersEnd - 20 ? WORLD.abyssTop - 45 : finaleOn ? camY - 60 : zoneY - 2;
      sharkY += (target - sharkY) * (1 - Math.pow(finaleOn ? 0.01 : 0.15, dt));
      spook = Math.max(0, spook - dt * 0.6);
      theta += dt * (0.3 + abyss.threat * 0.12 + spook * 1.1) * (reduced ? 0.4 : 1);
      const abyssSpan = SEG.abyss[1] - SEG.abyss[0];
      const abyssForm = smooth(SEG.abyss[0] + abyssSpan * 0.38, SEG.abyss[0] + abyssSpan * 0.78, p);
      let huntBite = 0;
      let huntGap = 0.8; // how far ahead of its jaws the school swims, in body lengths
      scatterKick = 0;
      if (!reduced && spawn.state === "done" && scare.state !== "run" && camY < WORLD.abyssTop + 3 && camY > WORLD.abyssBottom - 1 && abyssForm < 0.35 && t > hunt.next) {
        hunt.t0 = t;
        hunt.next = t + 6.5 + Math.random() * 4;
      }
      {
        const hu = t - hunt.t0;
        if (hu < 2.2) {
          const charge = hu < 0.85 ? Math.sin((hu / 0.85) * Math.PI * 0.5) : Math.max(0, 1 - (hu - 0.85) / 1.35);
          theta += dt * 1.5 * charge; // the burst of speed
          huntGap = 0.8 - 0.77 * charge; // it closes on the school until the fish are inside its mouth
          // jaws open on the approach, SNAP shut on the fish, a quick second chomp
          huntBite = hu < 0.82 ? THREE.MathUtils.smoothstep(hu, 0.12, 0.62) : hu > 1.0 && hu < 1.16 ? 0.65 : 0;
          if (hu >= 0.82 && hu - dt < 0.82) {
            scatterKick = 1; // the snap: the school bursts apart
            abyss.chomp++;
          }
        }
      }
      // now and then its circuit swings in close over the lens: the belly passes overhead, blotting out the light
      const flyby = scare.state === "run" || spawn.state !== "done" ? 0 : Math.pow(Math.max(0, Math.sin((t * Math.PI * 2) / 26 - 1)), 8);
      let sx = Math.cos(theta) * RX;
      let sz = CZ + Math.sin(theta) * RZ + flyby * (mobile ? 4 : 7);
      let sy = sharkY + Math.sin(theta * 2) * 3 + flyby * Math.max(0, camY + 6 - sharkY) * 0.5;

      let bite = Math.max(Math.min(1, spook) * 0.55, huntBite); // touched, it bares its teeth; hunting, it gapes
      // ── THE RISE ──
      let spawnOrient: "" | "cam" | "vel" = "";
      let spawnDim = 0; // lights sink while it is down there
      let rumble = 0;
      let eyes = 0;
      // (not at the finale: if the model only finishes loading down there, it waits until we are back up in the dark)
      if (spawn.state === "wait" && camY < WORLD.chaptersEnd - 30 && !finaleOn && shark.ready()) {
        spawn.state = "run";
        spawn.t0 = clock.elapsedTime;
        spawn.thumped = false;
        abyss.spawn++;
        document.documentElement.dataset.spawn = "warn";
      }
      if (spawn.state === "run") {
        const T = (clock.elapsedTime - spawn.t0) * slowScare;
        camera.getWorldDirection(fwd);
        spRight.crossVectors(fwd, THREE.Object3D.DEFAULT_UP).normalize();
        spUp.crossVectors(spRight, fwd).normalize();
        const L = SHARK_L;
        // far below in front, the pass just off-centre of the lens, the crest up and to the left
        sp0.copy(camera.position).addScaledVector(fwd, L * 1.6).addScaledVector(spUp, -L * 0.42).addScaledVector(spRight, L * 0.08);
        sp1.copy(camera.position).addScaledVector(fwd, L * 0.55).addScaledVector(spRight, L * 0.06).addScaledVector(spUp, -L * 0.05);
        sp2.copy(camera.position).addScaledVector(fwd, L * 0.85).addScaledVector(spRight, -L * 0.3).addScaledVector(spUp, L * 0.7);
        if (T < 1.8) {
          // contact: just the eyes, burning far below, creeping up
          const k = T / 1.8;
          const p0 = sp0.clone().addScaledVector(spUp, L * 0.12 * k);
          sx = p0.x;
          sy = p0.y;
          sz = p0.z;
          spawnOrient = "cam";
          spawnDim = Math.min(1, T / 0.6);
          eyes = Math.min(1, T / 0.9) * (Math.sin(T * 3.1) > -0.85 ? 1 : 0.1); // one slow blink
          if (sonarRange()) sonarRange()!.textContent = String(Math.round(320 - 260 * k));
        } else if (T < 3.5) {
          // the rise: it comes up fast, passing right across the lens
          if (document.documentElement.dataset.spawn !== "rise") document.documentElement.dataset.spawn = "rise";
          const u = (T - 1.8) / 1.7;
          const s2 = u * u * (3 - 2 * u);
          const a = 1 - s2;
          // quadratic bezier through the pass point
          const cx = 2 * sp1.x - 0.5 * (sp0.x + sp2.x);
          const cy = 2 * sp1.y - 0.5 * (sp0.y + sp2.y);
          const cz = 2 * sp1.z - 0.5 * (sp0.z + sp2.z);
          sx = a * a * sp0.x + 2 * a * s2 * cx + s2 * s2 * sp2.x;
          sy = a * a * sp0.y + 2 * a * s2 * cy + s2 * s2 * sp2.y;
          sz = a * a * sp0.z + 2 * a * s2 * cz + s2 * s2 * sp2.z;
          spawnOrient = "vel";
          spawnDim = 1 - s2 * 0.6;
          eyes = Math.max(0, 1 - u * 1.5);
          rumble = Math.exp(-Math.pow((s2 - 0.5) * 5, 2)); // peaks as it passes the lens
          bite = Math.max(bite, Math.sin(u * Math.PI) * 0.45);
          // the wake: bubbles torn off its flanks and tail
          spWake.set(sx - lastShark.x, sy - lastShark.y, sz - lastShark.z).multiplyScalar(-0.15 / Math.max(dt, 1e-3));
          bubbles.emit(shark.root.position, L * 0.25, Math.ceil((mobile ? 90 : 160) * dt * (0.4 + rumble)), spWake);
          if (sonarRange()) sonarRange()!.textContent = String(Math.max(0, Math.round(60 * (1 - u * 2))));
        } else if (T < 6) {
          // it rolls over the top and sinks back into the deep, into its circuit
          if (document.documentElement.dataset.spawn) delete document.documentElement.dataset.spawn;
          const u = (T - 3.5) / 2.5;
          const e = u * u * (3 - 2 * u);
          sx = sp2.x + (sx - sp2.x) * e;
          sy = sp2.y + (sy - sp2.y) * e;
          sz = sp2.z + (sz - sp2.z) * e;
          spawnOrient = u < 0.7 ? "vel" : "";
        } else {
          spawn.state = "done";
          delete document.documentElement.dataset.spawn; // in case a long frame skipped the step that clears it
        }
      }
      // deep down its eyes keep a faint red catchlight; the rim brightens with the dark
      shark.eyeGlow(Math.max(eyes, abyss.threat * 0.12)); // eyeshine only when it rises out of the dark, or is right on you
      shark.rim(0.03 + (1 - sunny) * 0.07); // only a whisper of silhouette, no sheen

      // ── JUMP SCARE ── the first time we reach the abyss: the lights die, a beat of silence,
      // then the megalodon comes out of the black straight at the lens, hits, and peels away past the camera.
      const inAbyss = camY < WORLD.abyssTop + 3 && !finaleOn;
      if (scare.state === "cool" && camY > WORLD.chaptersEnd && clock.elapsedTime - scare.t0 > 15) scare.state = "armed";
      if (scare.state === "armed" && inAbyss && shark.ready() && !reduced && spawn.state !== "run") {
        scare.state = "run";
        scare.t0 = clock.elapsedTime;
        scare.fired = false;
        document.documentElement.dataset.scare = "run";
      }
      let hush = 0;
      let lunge = 0;
      let centre = 0; // how strongly the mouth is pinned to the lens axis
      let joltX = 0;
      let joltY = 0;
      let mouthD = 0; // distance of the mouth from the lens while it is pinned
      if (scare.state === "run") {
        const T = (clock.elapsedTime - scare.t0) * slowScare;
        // the attack runs along the camera's line of sight, so it comes dead centre of frame
        camera.getWorldDirection(fwd);
        const at = (d: number, ox = 0, oy = 0) => {
          sx = camera.position.x + fwd.x * d + ox;
          sy = camera.position.y + fwd.y * d + oy;
          sz = camera.position.z + fwd.z * d;
        };
        const NEAR = SHARK_L * 0.56; // snout right on the glass
        const LIFT = 0; // the mouth is re-centred on the lens axis after the swim pose is applied
        const MD = SHARK_L * 0.4; // at the bite the gaping mouth fills the frame, teeth on the glass
        const HIT = 1.85;
        if (T < 0.95) {
          // blackout: everything goes quiet and dark; the shark waits far out in front
          hush = Math.min(1, T / 0.25);
          at(90);
        } else if (T < HIT) {
          // the rush: out of the black, accelerating straight down the lens, jaws dropping open
          const k = Math.pow((T - 0.95) / (HIT - 0.95), 1.8);
          at(90 + (NEAR - 90) * k, 0, LIFT * k);
          lunge = k;
          hush = 1;
          bite = THREE.MathUtils.smoothstep(k, 0.08, 0.5);
          centre = 1;
          mouthD = 90 + (MD - 90) * k;
        } else if (T < 2.6) {
          // the bite: the jaws slam shut on the lens and the glass gives; it thrashes, chomps again
          if (!scare.fired) {
            scare.fired = true;
            abyss.scare++;
            flash = 1;
            cinema.crack();
            crackV = 1;
            crackHold = 2.2;
          }
          const u = T - HIT;
          const thrash = Math.sin(u * 38) * Math.exp(-u * 3) * SHARK_L * 0.025;
          at(NEAR - 0.6 * Math.exp(-u * 10), 0, LIFT);
          centre = 1;
          mouthD = MD - SHARK_L * 0.05 * Math.exp(-u * 8); // the impact shoves it into the glass
          joltX = thrash;
          joltY = thrash * 0.4;
          lunge = 1;
          // teeth hit the glass wide open, then the jaws slam shut; a second gape and chomp
          // the jaws slam shut the instant it hits the glass (with the crack and the flash), then a second chomp
          bite = u > 0.34 && u < 0.52 ? 0.7 : 0;
          if (u > 0.52 && u - dt * slowScare <= 0.52) flash = Math.max(flash, 0.55);
        } else if (T < 3.7) {
          // let go and peel away up and to the left, past the camera, back into the dark
          const k = (T - 2.6) / 1.1;
          const e = 1 - Math.pow(1 - k, 2);
          at(NEAR + 4 * e, (-RX - 0.6) * e, LIFT + 9 * e);
          lunge = 1 - e;
          centre = 1 - e;
          mouthD = MD + 4 * e;
        } else {
          scare.state = "cool";
          theta = Math.PI; // rejoin the orbit where the scare left it
          document.documentElement.dataset.scare = "done";
        }
      }
      if (finaleOn) {
        // the call to action gets clean glass: a crack still on screen clears quickly
        crackHold = 0;
        crackV = Math.max(0, crackV - dt * 1.6);
      } else if (crackHold > 0) crackHold -= dt;
      else crackV = Math.max(0, crackV - dt * 0.45);
      abyss.hush = hush;

      shark.root.position.set(sx, sy, sz);
      shark.root.visible = spawn.state !== "wait" && !(finaleOn && scare.state !== "run");
      if (spawnOrient === "cam") {
        shark.root.lookAt(camera.position);
      } else if (spawnOrient === "vel") {
        ahead.set(sx - lastShark.x, sy - lastShark.y, sz - lastShark.z);
        if (ahead.lengthSq() > 1e-6) shark.root.lookAt(ahead.normalize().add(shark.root.position));
      } else if (scare.state === "run" && (clock.elapsedTime - scare.t0) * slowScare < 2.6) {
        shark.root.lookAt(camera.position); // jaws first
      } else if (scare.state === "run") {
        ahead.set(sx - lastShark.x, sy - lastShark.y, sz - lastShark.z);
        if (ahead.lengthSq() > 1e-6) shark.root.lookAt(ahead.normalize().add(shark.root.position));
      } else {
        ahead.set(-Math.sin(theta) * RX, Math.cos(theta * 2) * 6 * 0.5, Math.cos(theta) * RZ).normalize();
        shark.root.lookAt(ahead.add(shark.root.position));
        shark.root.rotateZ(-Math.cos(theta) * 0.22);
      }
      lastShark.set(sx, sy, sz);
      const dist = shark.root.position.distanceTo(camera.position);
      const threat = Math.max(lunge, THREE.MathUtils.clamp(1 - (dist - SHARK_L * 0.45) / (SHARK_L * 0.9), 0, 1));
      flash = Math.max(0, flash - dt * 1.8);
      shark.update(dt, Math.max(threat, spook), bite);
      if (centre > 0) {
        // keep the mouth itself dead centre on the lens axis (the body's bounding-box centre drifts with the swim)
        // a few passes: aim at the lens, measure where the mouth landed, move the body to put it on the axis
        for (let pass = 0; pass < 3; pass++) {
          if (centre > 0.5) {
            shark.root.lookAt(camera.position);
            shark.root.rotateX(-0.28); // the rig carries its head pitched down: lift the snout so the gape faces the lens
          }
          shark.mouth(mouthW);
          mouthW.sub(camera.position);
          const along = mouthW.dot(fwd);
          mouthW.addScaledVector(fwd, -along);
          shark.root.position.addScaledVector(mouthW, -centre);
          shark.root.position.addScaledVector(fwd, (mouthD - along) * centre);
        }
        shark.root.position.x += joltX;
        shark.root.position.y += joltY;
      }
      abyss.depth = Math.min(1, m / 4800);
      abyss.threat = threat;

      // the school: always a little ahead of the hunter on its circuit
      {
        if (scare.state !== "run" && spawn.state === "done" && shark.ready()) {
          // the school flees just in front of the jaws, so when they snap shut they close on the fish
          schoolH.set(0, 0, 1).applyQuaternion(shark.root.quaternion).normalize();
          shark.mouth(schoolT).addScaledVector(schoolH, SHARK_L * huntGap);
        } else {
          const lead = theta + 0.6;
          schoolT.set(Math.cos(lead) * RX, sharkY + Math.sin(lead * 2) * 3 + 1.5, CZ + Math.sin(lead) * RZ);
          schoolH.set(-Math.sin(lead) * RX, Math.cos(lead * 2) * 3, Math.cos(lead) * RZ).normalize();
        }
        if (!schoolInit) {
          schoolC.copy(schoolT);
          schoolInit = true;
        } else schoolC.lerp(schoolT, 1 - Math.pow(0.00002, dt));
        const form = abyssForm;
        const vis = p > SEG.abyss[0] - 0.012 && p < SEG.finale[0] - 0.004 ? 1 : 0; // gone before the call to action arrives
        fish.update({ dt, t, camera, center: schoolC, heading: schoolH, form, visible: vis, pointer: interact.pointer, scatter: scatterKick, hunter: shark.root.position });
      }

      bubbles.update(dt, t);
      const lit = (1 - hush * 0.92) * (1 - spawnDim * 0.6) * (1 - flyby * 0.45) * (rumble > 0.3 ? 0.55 + 0.45 * Math.abs(Math.sin(t * 47)) : 1); // blackout, the dim before the rise, flicker as it passes
      deep.intensity = (1 - sunny) * 1.8 * lit + lunge * 1.2;
      deep.position.set(-6, camY + 20, 10);
      deep.target.position.set(0, camY, -10);
      // in the rush the light rides just in front of the snout, so the face is what you see
      if (lunge > 0 && scare.state === "run") sharkLight.position.copy(camera.position).addScaledVector(fwd, 1).y += 5;
      else sharkLight.position.set(sx, sy + SHARK_L * 0.35, sz + 6);
      sharkLight.intensity = scare.state === "run" && lunge > 0 ? 220 - 140 * lunge * lunge : (1 - sunny) * 42 * lit; // dims as it closes so the skin never blows out
      sharkLight.distance = scare.state === "run" ? 140 : 45; // a headlamp that reaches the shark as it comes out of the dark
      torch.position.copy(camera.position);
      torch.intensity = ((1 - sunny) * 14 * (1 - threat * 0.4)) * lit + lunge * 30;
      rim.position.set(6, camY - 2, 6);
      rim.intensity = 30 * (1 - threat * 0.8) * lit;
      ambient.intensity *= (1 - threat * 0.4) * lit;
      // crash zoom as the megalodon lunges, plus the vertigo widening
      const targetFov = baseFov + vertigo * 20 - Math.pow(threat, 2) * 9 - lunge * 8;
      fov += (targetFov - fov) * (1 - Math.pow(threat > 0.5 ? 0.0005 : 0.02, dt));
      if (Math.abs(camera.fov - fov) > 0.01) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      if ((threat > 0.5 || flash > 0 || rumble > 0.02) && !reduced) {
        const k = Math.max((threat - 0.5) * 0.2, flash * 1.4, rumble * 0.45);
        camera.position.x += n1(t * 23.0) * k;
        camera.position.y += n1(t * 19.0 + 5.0) * k;
      }

      const [top, bot] = seaAt(m);
      backdrop.set(top, bot);

      // hero wordmark: fades in with the push-in, sinks away with the hero

      // letterbox bars come down for the plunge and the abyss, lift for the finale
      // depth of field focuses on the megalodon when it's near, otherwise on the scene plane
      const focus = threat > 0.05 ? shark.root.position.distanceTo(camera.position) : camera.position.z;
      cinema.render({ time: t, deep: 1 - sunny, threat, dt, flash, focus, crack: crackV });
      raf = requestAnimationFrame(loop);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVis);
      shark.dispose();
      fish.dispose();
      sakuras.forEach((b) => b.dispose());
      inclusions.forEach((b) => b.dispose());
      bubbles.dispose();
      delete document.documentElement.dataset.spawn;
      interact.dispose();
      seabed.dispose();
      titanic.dispose();
      delete document.documentElement.dataset.scare;
      abyss.depth = 0;
      abyss.threat = 0;
      abyss.hush = 0; // leaving mid-blackout must not keep the sound ducked on the next page
      cinema.dispose();
      scene.traverse((o) => {
        const mm = o as THREE.Mesh;
        mm.geometry?.dispose();
        const mat = mm.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      frost.dispose();
      env.dispose();
      envScene.traverse((o) => {
        const mm = o as THREE.Mesh;
        mm.geometry?.dispose();
        (mm.material as THREE.Material | undefined)?.dispose();
      });
      pmrem.dispose();
      // leave the context clean for whoever gets this canvas next (React's development double mount
      // does): three.js makes its placeholder 3D textures before it sets any unpack flags, and a
      // FLIP_Y left on by an image texture makes that upload fail with INVALID_OPERATION
      const gl = renderer.getContext();
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      renderer.dispose();
    };
  }, []);

  return (
    <>
      <canvas ref={canvasRef} className="webgl" aria-hidden="true" />
    </>
  );
}
