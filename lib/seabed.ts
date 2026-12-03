import * as THREE from "three";
import { createOilLantern } from "./lantern";

/**
 * Props from Poly Haven (CC0, https://polyhaven.com) placed along the dive:
 *  - a marble bust tumbling between the ice crystals (sunlight zone)
 *  - a gothic statue sinking past the camera during the plunge
 *  - the abyss: the sand floor (the liner wreck itself lives in lib/titanic.ts)
 * Each model is fetched only when the camera gets near its depth.
 */
/** Poly Haven models, optimised with gltf-transform (meshopt geometry, WebP textures). */
const BASE = "/models/opt/";

type Prop = {
  id: string;
  /** largest dimension after scaling, in world units */
  size: number;
  pos: [number, number, number];
  rot: [number, number, number];
  /** start loading once the camera is below this height */
  loadBelow: number;
  /** slow drift/tumble for floating props */
  float?: boolean;
  /** extra copies (boulders) */
  copies?: { pos: [number, number, number]; rot: [number, number, number]; size: number }[];
  tint?: number;
  /** hangs from its top and swings (pendulum) */
  swing?: boolean;
  /** carries a flame (the oil lantern) */
  lamp?: boolean;
  /** drifts toward the camera by this many units as the camera passes its depth */
  approach?: number;
};

export const SEABED_Y = -186;

/** A floating prop that has finished loading: what the pointer can grab and spin. */
export type SeabedProp = { id: string; root: THREE.Object3D; spin: THREE.Object3D; scaleNode: THREE.Object3D };

export function createSeabed(scene: THREE.Scene, mobile: boolean, onProp?: (p: SeabedProp) => void) {
  const k = mobile ? 0.55 : 1; // pull things toward the centre on narrow screens
  const PROPS: Prop[] = [
    { id: "marble_bust_01", size: 3, pos: [mobile ? 3.4 : 6, mobile ? -23.5 : -27, mobile ? -4 : 2], rot: [0.3, 0.8, -0.2], loadBelow: 10, float: true, tint: 0x9aa6b2 },
    { id: "gothic_statue", size: 9, pos: [mobile ? -1.4 : 3, -79, 4], rot: [0.15, -0.6, 0.4], loadBelow: -15, float: true, tint: 0xa4b4c2 },
    // a gas mask drifting up to the glass in the twilight, just before the plunge
    { id: "old_gas_mask", size: 3, pos: [1.8 * k, -59, -2], rot: [0.25, 0.15, -0.2], loadBelow: -10, float: true, approach: 6, tint: 0x9aa4ab },
    // a grandfather clock tumbling through the dark on the way down
    { id: "vintage_grandfather_clock_01", size: 8, pos: [-5.5 * k, -122, 0], rot: [0.5, 0.9, 1.05], loadBelow: -40, float: true, tint: 0x8a8f94 },
    // an old oil lantern adrift above the wreck, rocking in the current, its flame alive
    { id: "oil_lantern", size: 2.0, pos: [-3.5 * k, -156.5, 4], rot: [0, 0.4, 0], loadBelow: -60, swing: true, lamp: true },
  ];

  const group = new THREE.Group();
  scene.add(group);

  // the sea floor: real rippled sand (Poly Haven "aerial_beach_01", 2K PBR) on a dense mesh, displaced in 3D,
  // with long dunes on top; tinted cold and dark for the depth
  const tl = new THREE.TextureLoader();
  const sandTex = (name: string, srgb = false) => {
    const t = tl.load(`/textures/seabed/sand_${name}_2k.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(16, 16);
    t.anisotropy = 16;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const SEG = mobile ? 260 : 420;
  const floorGeo = new THREE.PlaneGeometry(300, 300, SEG, SEG);
  floorGeo.rotateX(-Math.PI / 2);
  const fp = floorGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < fp.count; i++) {
    const x = fp.getX(i);
    const z = fp.getZ(i);
    fp.setY(i, Math.sin(x * 0.045) * 1.4 + Math.cos(z * 0.06 + x * 0.02) * 1.0 + Math.sin((x + z) * 0.11) * 0.35);
  }
  floorGeo.computeVertexNormals();
  const sandMat = new THREE.MeshStandardMaterial({
    map: sandTex("diff", true),
    normalMap: sandTex("nor"),
    normalScale: new THREE.Vector2(1.6, 1.6),
    roughnessMap: sandTex("rough"),
    aoMap: sandTex("ao"),
    aoMapIntensity: 1,
    displacementMap: sandTex("disp"),
    displacementScale: 0.9,
    displacementBias: -0.45,
    color: new THREE.Color(0x6f8086),
    roughness: 1,
    metalness: 0,
    envMapIntensity: 0.2,
  });
  const floor = new THREE.Mesh(floorGeo, sandMat);
  floor.position.y = SEABED_Y;
  group.add(floor);

  type Live = { obj: THREE.Object3D; base: THREE.Vector3; baseRot: THREE.Euler; float: boolean; phase: number; swing?: boolean; approach?: number; light?: THREE.PointLight; lampUpdate?: (dt: number, t: number) => number; glow?: THREE.Sprite; bulbs?: THREE.MeshStandardMaterial[] };
  const live: Live[] = [];
  const state = new Map<string, "idle" | "loading" | "done">();
  let disposed = false;
  let loaderP: Promise<[typeof import("three/examples/jsm/loaders/GLTFLoader.js"), typeof import("three/examples/jsm/libs/meshopt_decoder.module.js")]> | null = null;

  const normalise = (src: THREE.Object3D, size: number) => {
    const box = new THREE.Box3().setFromObject(src);
    const dims = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    const s = size / Math.max(dims.x, dims.y, dims.z, 0.001);
    const wrap = new THREE.Group();
    // wrap (scale, sits on the ground) › spin (at the model's centre, so it turns in place) › model
    const spin = new THREE.Group();
    spin.position.y = dims.y / 2;
    src.position.sub(c); // centre on the spin node
    spin.add(src);
    wrap.add(spin);
    wrap.scale.setScalar(s);
    wrap.userData.spin = spin;
    return wrap;
  };

  const place = (wrap: THREE.Object3D, pos: [number, number, number], rot: [number, number, number], float: boolean, p?: Prop) => {
    let obj = wrap;
    let light: THREE.PointLight | undefined;
    let glow: THREE.Sprite | undefined;
    let lampUpdate: ((dt: number, t: number) => number) | undefined;
    const bulbs: THREE.MeshStandardMaterial[] = [];
    if (p?.swing) {
      // no cable: the lantern drifts free, hung from an invisible point above it, so the current rocks it
      // like a pendulum while it bobs
      const h = new THREE.Box3().setFromObject(wrap).getSize(new THREE.Vector3()).y;
      const pivot = new THREE.Group();
      wrap.position.y = -h * 0.6;
      pivot.add(wrap);
      if (p.lamp) {
        const lantern = wrap.userData.lampModel as THREE.Object3D | undefined;
        const flameAt = lantern ? -h * 0.6 + wrap.scale.x * (lantern.userData.flameY as number) + 0.12 : -h * 0.3;
        if (lantern) lampUpdate = lantern.userData.update as (dt: number, t: number) => number;
        // an oil flame lights all round, warm and soft; one light, no beam
        light = new THREE.PointLight(0xffb26b, 0, 24, 1.8);
        light.position.y = flameAt;
        pivot.add(light);
        glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffc98f, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        glow.scale.setScalar(h * 0.5);
        glow.position.y = flameAt;
        pivot.add(glow);
      }
      obj = pivot;
    }
    obj.position.set(...pos);
    obj.rotation.set(...rot);
    group.add(obj);
    live.push({ obj, base: obj.position.clone(), baseRot: obj.rotation.clone(), float, phase: Math.random() * 6, swing: p?.swing, approach: p?.approach, light, glow, bulbs, lampUpdate });
    // floating props (and the lamp) are interactive; the wreck stays put
    if (p && (float || p.swing) && wrap.userData.spin) onProp?.({ id: p.id, root: wrap, spin: wrap.userData.spin, scaleNode: wrap.userData.spin });
  };

  const lampDispose: (() => void)[] = [];
  let glowTexture: THREE.Texture | null = null;
  function glowTex() {
    if (glowTexture) return glowTexture;
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,240,220,1)");
    grd.addColorStop(0.12, "rgba(255,214,170,0.55)");
    grd.addColorStop(0.45, "rgba(255,180,120,0.08)");
    grd.addColorStop(1, "rgba(255,160,100,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    glowTexture = new THREE.CanvasTexture(c);
    return glowTexture;
  }

  const load = (p: Prop) => {
    state.set(p.id, "loading");
    if (p.lamp) {
      const model = createOilLantern();
      lampDispose.push(model.userData.dispose as () => void);
      const wrap = normalise(model, p.size);
      wrap.userData.lampModel = model;
      place(wrap, p.pos, p.rot, false, p);
      state.set(p.id, "done");
      return;
    }
    loaderP ??= Promise.all([import("three/examples/jsm/loaders/GLTFLoader.js"), import("three/examples/jsm/libs/meshopt_decoder.module.js")]);
    loaderP.then(([{ GLTFLoader }, { MeshoptDecoder }]) => {
      if (disposed) return;
      const go = (url: string) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(url, (gltf) => {
        if (disposed) return;
        gltf.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats as THREE.MeshStandardMaterial[]) {
            mat.envMapIntensity = 0.35; // underwater: very little reflected sky
            if (p.tint !== undefined && mat.color) mat.color.multiply(new THREE.Color(p.tint));
          }
        });
        place(normalise(gltf.scene, p.size), p.pos, p.rot, !!p.float, p);
        for (const c of p.copies ?? []) place(normalise(gltf.scene.clone(true), c.size), c.pos, c.rot, false);
        state.set(p.id, "done");
      });
      go(`${BASE}${p.id}.glb`);
    });
  };

  // a failing bulb: mostly on, with stutters and the odd blackout
  let flick = 1;
  let flickT = 0;
  let lastT = 0;
  function update(camY: number, t: number, hush = 0) {
    const dtL = Math.min(0.05, Math.max(0, t - lastT));
    lastT = t;
    // everything starts loading up front, so the preloader covers it and nothing pops in mid-dive
    for (const p of PROPS) if (!state.has(p.id)) load(p);
    if (t > flickT) {
      // an old lamp on a long cable: steady almost all the time, a soft sag now and then, very rarely out
      const r = Math.random();
      flick = r < 0.015 ? 0.08 : r < 0.07 ? 0.55 + Math.random() * 0.25 : 0.94 + Math.random() * 0.06;
      flickT = t + (r < 0.015 ? 0.15 + Math.random() * 0.25 : r < 0.07 ? 0.06 + Math.random() * 0.1 : 0.3 + Math.random() * 0.9);
    }
    for (const l of live) {
      // only draw what is within reach of the camera
      l.obj.visible = Math.abs(l.base.y - camY) < 70;
      if (!l.obj.visible) continue;
      if (l.swing) {
        l.obj.rotation.z = l.baseRot.z + Math.sin(t * 0.7 + l.phase) * 0.26 + Math.sin(t * 1.9 + l.phase) * 0.05;
        l.obj.rotation.x = l.baseRot.x + Math.sin(t * 0.53 + l.phase) * 0.14;
        l.obj.position.y = l.base.y + Math.sin(t * 0.45 + l.phase) * 0.35; // bobbing in the current
      }
      if (l.lampUpdate) {
        // the lantern runs its own flame (it reacts to how the lantern moves); the blackout snuffs it
        const f = l.lampUpdate(dtL, t) * (1 - hush);
        if (l.light) l.light.intensity = 10 * f;
        if (l.glow) (l.glow.material as THREE.SpriteMaterial).opacity = 0.35 * f;
      } else {
        const f = flick * (1 - hush);
        if (l.light) l.light.intensity = 9 * f;
        if (l.bulbs) for (const b of l.bulbs) b.emissiveIntensity = 1.8 * f;
      }
      if (l.approach) {
        // drifts toward the lens while the camera is level with it
        const near = Math.max(0, 1 - Math.abs(l.base.y - camY) / 22);
        l.obj.position.z = l.base.z + l.approach * near * near * (3 - 2 * near);
      }
      if (!l.float) continue;
      l.obj.position.y = l.base.y + Math.sin(t * 0.35 + l.phase) * 0.6;
      l.obj.rotation.y = l.baseRot.y + t * 0.06;
      l.obj.rotation.z = l.baseRot.z + Math.sin(t * 0.25 + l.phase) * 0.12;
    }
    floor.visible = camY < -100;
  }

  function dispose() {
    disposed = true;
    group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach((mat) => {
        Object.values(mat).forEach((v) => v instanceof THREE.Texture && v.dispose());
        mat.dispose();
      });
    });
    glowTexture?.dispose();
    lampDispose.forEach((d) => d());
    scene.remove(group);
  }

  return { update, dispose };
}
