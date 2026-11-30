import * as THREE from "three";

/**
 * Props from Poly Haven (CC0, https://polyhaven.com) placed along the dive:
 *  - a marble bust tumbling between the ice crystals (sunlight zone)
 *  - a gothic statue sinking past the camera during the plunge
 *  - the seabed of the abyss: a Dutch shipwreck, a cannon, boulders and a shell
 * Each model is fetched only when the camera gets near its depth.
 */
const BASE = "/models/polyhaven/";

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
};

export const SEABED_Y = -186;

export function createSeabed(scene: THREE.Scene, mobile: boolean) {
  const k = mobile ? 0.55 : 1; // pull things toward the centre on narrow screens
  const PROPS: Prop[] = [
    { id: "marble_bust_01", size: 3, pos: [-5.5 * k, -27, 4], rot: [0.3, 0.8, -0.2], loadBelow: 10, float: true, tint: 0x7f8c9a },
    { id: "gothic_statue", size: 9, pos: [3 * k, -79, 4], rot: [0.15, -0.6, 0.4], loadBelow: -15, float: true, tint: 0x8fa3b5 },
    { id: "dutch_ship_medium", size: 46, pos: [-18 * k, SEABED_Y - 3, -62], rot: [0.08, 0.75, 0.32], loadBelow: -55, tint: 0x9aa6a8 },
    { id: "cannon_01", size: 5, pos: [9 * k, SEABED_Y + 0.6, -10], rot: [0.1, -0.9, 0.18], loadBelow: -60, tint: 0x8a9698 },
    { id: "lambis_shell", size: 2.2, pos: [2.5 * k, SEABED_Y + 0.4, 5], rot: [-0.2, 1.1, 0.15], loadBelow: -60 },
    {
      id: "namaqualand_boulder_02",
      size: 9,
      pos: [16 * k, SEABED_Y + 1, -22],
      rot: [0, 0.4, 0],
      loadBelow: -60,
      tint: 0x55656b,
      copies: [
        { pos: [-11 * k, SEABED_Y + 0.5, -2], rot: [0.2, 2.1, 0.1], size: 5 },
        { pos: [-30 * k, SEABED_Y + 2, -38], rot: [0, 4.2, 0.15], size: 14 },
        { pos: [28 * k, SEABED_Y + 2, -55], rot: [0.1, 1.2, 0], size: 16 },
        { pos: [6 * k, SEABED_Y, -34], rot: [0, 5.3, 0.1], size: 6 },
      ],
    },
  ];

  const group = new THREE.Group();
  scene.add(group);

  // the sea floor itself: dark silt with gentle dunes, fading into the fog
  const floorGeo = new THREE.PlaneGeometry(420, 420, 120, 120);
  floorGeo.rotateX(-Math.PI / 2);
  const fp = floorGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < fp.count; i++) {
    const x = fp.getX(i);
    const z = fp.getZ(i);
    fp.setY(i, Math.sin(x * 0.045) * 1.2 + Math.cos(z * 0.06 + x * 0.02) * 0.9 + Math.sin((x + z) * 0.15) * 0.25);
  }
  floorGeo.computeVertexNormals();
  const floor = new THREE.Mesh(floorGeo, new THREE.MeshStandardMaterial({ color: 0x0e1517, roughness: 1, metalness: 0 }));
  floor.position.y = SEABED_Y;
  group.add(floor);

  type Live = { obj: THREE.Object3D; base: THREE.Vector3; baseRot: THREE.Euler; float: boolean; phase: number };
  const live: Live[] = [];
  const state = new Map<string, "idle" | "loading" | "done">();
  let disposed = false;
  let loaderP: Promise<typeof import("three/examples/jsm/loaders/GLTFLoader.js")> | null = null;

  const normalise = (src: THREE.Object3D, size: number) => {
    const box = new THREE.Box3().setFromObject(src);
    const dims = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    const s = size / Math.max(dims.x, dims.y, dims.z, 0.001);
    const wrap = new THREE.Group();
    src.position.sub(c); // centre on the origin…
    src.position.y += dims.y / 2; // …but sit on the ground
    wrap.add(src);
    wrap.scale.setScalar(s);
    return wrap;
  };

  const place = (wrap: THREE.Object3D, pos: [number, number, number], rot: [number, number, number], float: boolean) => {
    wrap.position.set(...pos);
    wrap.rotation.set(...rot);
    group.add(wrap);
    live.push({ obj: wrap, base: wrap.position.clone(), baseRot: wrap.rotation.clone(), float, phase: Math.random() * 6 });
  };

  const load = (p: Prop) => {
    state.set(p.id, "loading");
    loaderP ??= import("three/examples/jsm/loaders/GLTFLoader.js");
    loaderP.then(({ GLTFLoader }) => {
      if (disposed) return;
      new GLTFLoader().load(`${BASE}${p.id}/${p.id}.gltf`, (gltf) => {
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
        place(normalise(gltf.scene, p.size), p.pos, p.rot, !!p.float);
        for (const c of p.copies ?? []) place(normalise(gltf.scene.clone(true), c.size), c.pos, c.rot, false);
        state.set(p.id, "done");
      });
    });
  };

  function update(camY: number, t: number) {
    for (const p of PROPS) if (!state.has(p.id) && camY < p.loadBelow) load(p);
    for (const l of live) {
      // only draw what is within reach of the camera
      l.obj.visible = Math.abs(l.base.y - camY) < 70;
      if (!l.float || !l.obj.visible) continue;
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
    scene.remove(group);
  }

  return { update, dispose };
}
