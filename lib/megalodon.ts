import * as THREE from "three";

/**
 * The megalodon: the rigged, animated shark model (GLB with embedded textures) from /public/models/megalodon.
 * Loads asynchronously; `root` is an empty group until the model arrives.
 * The model faces +X; `root` is set up to face +Z so it can be oriented with Object3D.lookAt().
 */
const BASE = "/models/megalodon/";

/** Grain tile (value noise) used to add micro detail on top of the upscaled textures. */
function noiseTile(size: number, scale: number, seed: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const img = g.createImageData(size, size);
  const n = size / scale;
  const grid = new Float32Array((n + 1) * (n + 1));
  let s = seed;
  for (let i = 0; i < grid.length; i++) grid[i] = (s = (s * 16807) % 2147483647) / 2147483647;
  // wrap edges so the tile repeats seamlessly
  for (let i = 0; i <= n; i++) {
    grid[i * (n + 1) + n] = grid[i * (n + 1)];
    grid[n * (n + 1) + i] = grid[i];
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = x / scale;
      const gy = y / scale;
      const x0 = Math.floor(gx);
      const y0 = Math.floor(gy);
      const tx = gx - x0;
      const ty = gy - y0;
      const sx = tx * tx * (3 - 2 * tx);
      const sy = ty * ty * (3 - 2 * ty);
      const at = (i: number, j: number) => grid[j * (n + 1) + i];
      const v = (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy;
      const o = (y * size + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = v * 255;
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Tangent-space normal tile derived from a height tile (dermal denticles / fine scratches). */
function normalTile(height: HTMLCanvasElement, strength: number) {
  const size = height.width;
  const src = height.getContext("2d")!.getImageData(0, 0, size, size).data;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const out = g.createImageData(size, size);
  const h = (x: number, y: number) => src[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
      const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const o = (y * size + x) * 4;
      out.data[o] = (-dx / len) * 127 + 128;
      out.data[o + 1] = (-dy / len) * 127 + 128;
      out.data[o + 2] = (1 / len) * 127 + 128;
      out.data[o + 3] = 255;
    }
  }
  g.putImageData(out, 0, 0);
  return c;
}

/** contrast(c) brightness(b) saturate(k), in that order, as the CSS filter functions define them */
function gradeByHand(g: CanvasRenderingContext2D, W: number, H: number, c: number, b: number, k: number) {
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  const cl = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
  for (let i = 0; i < d.length; i += 4) {
    const r = cl(cl((d[i] / 255 - 0.5) * c + 0.5) * b);
    const gg = cl(cl((d[i + 1] / 255 - 0.5) * c + 0.5) * b);
    const bb = cl(cl((d[i + 2] / 255 - 0.5) * c + 0.5) * b);
    d[i] = cl((0.213 + 0.787 * k) * r + (0.715 - 0.715 * k) * gg + (0.072 - 0.072 * k) * bb) * 255;
    d[i + 1] = cl((0.213 - 0.213 * k) * r + (0.715 + 0.285 * k) * gg + (0.072 - 0.072 * k) * bb) * 255;
    d[i + 2] = cl((0.213 - 0.213 * k) * r + (0.715 - 0.715 * k) * gg + (0.072 + 0.928 * k) * bb) * 255;
  }
  g.putImageData(img, 0, 0);
}

/**
 * HD skin: the model ships 1024² / 512² textures, which go soft up close. Upscale them with
 * high-quality filtering, grade them darker for the abyss, and layer tiling micro-detail on top.
 */
async function hdSkin(W: number) {
  const H = W / 2;
  const load = (f: string) =>
    new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = BASE + f;
    });
  const [albedo, normal] = await Promise.all([load("greatwhiteshark_alt.jpg"), load("greatwhiteshark_n.jpg")]);

  const fine = noiseTile(256, 3, 7);
  const coarse = noiseTile(256, 24, 13);

  const a = document.createElement("canvas");
  a.width = W;
  a.height = H;
  const ag = a.getContext("2d")!;
  ag.imageSmoothingEnabled = true;
  ag.imageSmoothingQuality = "high";
  // Safari before 18 has no canvas filters: there the same grade is applied to the pixels by hand
  const canFilter = typeof ag.filter === "string";
  if (canFilter) ag.filter = "contrast(1.22) brightness(0.8) saturate(0.8)";
  ag.drawImage(albedo, 0, 0, W, H);
  if (canFilter) ag.filter = "none";
  else gradeByHand(ag, W, H, 1.22, 0.8, 0.8);
  ag.globalCompositeOperation = "overlay";
  ag.globalAlpha = 0.22;
  ag.fillStyle = ag.createPattern(fine, "repeat")!;
  ag.fillRect(0, 0, W, H);
  ag.globalAlpha = 0.18;
  ag.fillStyle = ag.createPattern(coarse, "repeat")!;
  ag.fillRect(0, 0, W, H);
  // fine pale scratches and scars
  ag.globalCompositeOperation = "soft-light";
  ag.globalAlpha = 0.5;
  ag.strokeStyle = "#e6edf2";
  let s = 99;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const len = (6 + rnd() * 40) * (W / 2048);
    const ang = (rnd() - 0.5) * 0.9;
    ag.lineWidth = (0.6 + rnd() * 1.4) * (W / 2048);
    ag.beginPath();
    ag.moveTo(x, y);
    ag.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ag.stroke();
  }
  ag.globalAlpha = 1;
  ag.globalCompositeOperation = "source-over";

  const nm = document.createElement("canvas");
  nm.width = W;
  nm.height = H;
  const ng = nm.getContext("2d")!;
  ng.imageSmoothingEnabled = true;
  ng.imageSmoothingQuality = "high";
  ng.drawImage(normal, 0, 0, W, H);
  ng.globalCompositeOperation = "overlay";
  ng.globalAlpha = 0.55;
  ng.fillStyle = ng.createPattern(normalTile(fine, 2.2), "repeat")!;
  ng.fillRect(0, 0, W, H);
  ng.globalAlpha = 0.35;
  ng.fillStyle = ng.createPattern(normalTile(coarse, 6), "repeat")!;
  ng.fillRect(0, 0, W, H);

  const map = new THREE.CanvasTexture(a);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = new THREE.CanvasTexture(nm);
  for (const t of [map, normalMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 16;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
  }
  return { map, normalMap };
}

export function createMegalodon(L = 14) {
  const root = new THREE.Group();
  const holder = new THREE.Group();
  holder.rotation.y = -Math.PI / 2; // model +X → root +Z
  root.add(holder);

  let mixer: THREE.AnimationMixer | null = null;
  let action: THREE.AnimationAction | null = null;
  let disposed = false;
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];
  let model: THREE.Object3D | null = null;
  let jaw: THREE.Object3D | null = null;
  let skull: THREE.Object3D | null = null;
  // the jaw hinge, in skull space: the rig's own Jaw pivot sits too far back and low, so rotating
  // about it swings the chin back through the throat. The bite rotates about a point near the corner
  // of the mouth instead (found by comparing renders), so the chin drops down and forward like a real one.
  const hinge = new THREE.Vector3();
  let haveHinge = false;
  const jawAxis = new THREE.Vector3();
  const skullBase = new THREE.Quaternion();
  const jawBaseQ = new THREE.Quaternion();
  const jawBaseP = new THREE.Vector3();
  let posed = false;
  const jawTurn = new THREE.Quaternion();
  const rimU = { value: 0.08 };
  let eyeMat: THREE.MeshStandardMaterial | null = null;
  // eyeshine: two soft red glows riding the skull, seen long before the body is
  const glowTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,235,220,1)");
    gr.addColorStop(0.18, "rgba(255,60,30,0.9)");
    gr.addColorStop(0.5, "rgba(180,10,0,0.25)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const glowMat = new THREE.SpriteMaterial({ map: glowTex, color: "#ffffff", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const glows = [new THREE.Sprite(glowMat), new THREE.Sprite(glowMat)];
  // a marker riding the skull at the centre of the teeth: the point that must meet the lens in the bite
  const mouthMark = new THREE.Object3D();
  const mouthLocal = new THREE.Vector3();
  let haveMouth = false;
  let gape = 0; // smoothed jaw opening, 0–1
  let tAcc = 0;

  // Shark as GLB (rig + swim clip + embedded textures), converted from the supplied FBX so no external
  // .tga lookups happen. Materials are upgraded in place: physical skin, then a 4K skin once it's built.
  Promise.all([import("three/examples/jsm/loaders/GLTFLoader.js"), import("three/examples/jsm/libs/meshopt_decoder.module.js")]).then(([{ GLTFLoader }, { MeshoptDecoder }]) => {
    if (disposed) return;
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load("/models/opt/megalodon.glb", (gltf) => {
      if (disposed) return;
      const scene = gltf.scene;
      let skin: THREE.MeshPhysicalMaterial | null = null;
      scene.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!m.isMesh) return;
        m.frustumCulled = false; // skinned bounds don't follow the animation
        const up = (src: THREE.Material) => {
          const s0 = src as THREE.MeshStandardMaterial;
          for (const t of [s0.map, s0.normalMap]) if (t) t.wrapS = t.wrapT = THREE.RepeatWrapping; // UVs run outside 0–1
          if (s0.map) s0.map.anisotropy = 8;
          if (src.name === "skin") {
            // real shark skin is matte: dermal denticles scatter light, no wet gloss, no clearcoat
            const p = new THREE.MeshPhysicalMaterial({
              map: s0.map,
              normalMap: s0.normalMap,
              normalScale: new THREE.Vector2(1.35, 1.35),
              roughness: 0.82,
              metalness: 0,
              specularIntensity: 0.35,
              envMapIntensity: 0.12,
            });
            // a cold rim of light along the silhouette, the way a lamp catches a body in murky water
            p.onBeforeCompile = (sh) => {
              sh.uniforms.uRim = rimU;
              sh.fragmentShader = sh.fragmentShader
                .replace("#include <common>", "#include <common>\nuniform float uRim;")
                .replace(
                  "#include <emissivemap_fragment>",
                  "#include <emissivemap_fragment>\n  float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);\n  totalEmissiveRadiance += vec3(0.32, 0.55, 0.72) * fres * uRim;",
                );
            };
            skin = p;
            materials.push(p);
            return p;
          }
          if (src.name === "teeth") {
            const s1 = src as THREE.MeshStandardMaterial;
            s1.color = new THREE.Color("#efe6d2"); // ivory, not paper white
            s1.roughness = 0.45;
            s1.metalness = 0;
            s1.envMapIntensity = 0.8;
          }
          if (src.name === "eye") {
            s0.roughness = 0.3; // a dull, dark eye: no mirror highlights
            s0.envMapIntensity = 0.5;
            s0.emissive = new THREE.Color("#ff1a0a");
            s0.emissiveIntensity = 0.06;
            eyeMat = s0;
          }
          materials.push(src);
          return src;
        };
        m.material = Array.isArray(m.material) ? m.material.map(up) : up(m.material);
      });
      scene.traverse((c) => {
        const t = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (t?.map) textures.push(t.map);
      });

      hdSkin(window.innerWidth < 700 ? 2048 : 4096)
        .then(({ map, normalMap }) => {
          if (disposed || !skin) {
            map.dispose();
            normalMap.dispose();
            return;
          }
          skin.map = map;
          skin.normalMap = normalMap;
          skin.needsUpdate = true;
          textures.push(map, normalMap);
        })
        .catch(() => {});

      // centre and scale the model so it is L units long
      const box = new THREE.Box3().setFromObject(scene);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const k = L / Math.max(size.x, 0.001);
      scene.scale.multiplyScalar(k);
      scene.position.set(-center.x * k, -center.y * k, -center.z * k);
      holder.add(scene);
      model = scene;
      jaw = scene.getObjectByName("Jaw") ?? null;
      skull = scene.getObjectByName("Head") ?? null;
      const head = scene.getObjectByName("Head");
      if (head) {
        // the teeth geometry is in bind pose: its centre is the middle of the mouth
        scene.updateMatrixWorld(true);
        let teethMesh: THREE.Mesh | null = null;
        scene.traverse((o) => {
          const me = o as THREE.Mesh;
          if (me.isMesh && !Array.isArray(me.material) && me.material.name === "teeth") teethMesh = me;
        });
        const tm = teethMesh as THREE.Mesh | null;
        // Measure in the model's OWN space (+X forward, +Y up, Z across), not world space: by now the
        // shark is already turned and scaled in the scene, and world axes would put the hinge and the
        // eyes in the wrong places.
        const toModel = scene.matrixWorld.clone().invert();
        const boxInModel = (me: THREE.Mesh) => {
          me.geometry.computeBoundingBox();
          return me.geometry.boundingBox!.clone().applyMatrix4(toModel.clone().multiply(me.matrixWorld));
        };
        const modelToHead = (v: THREE.Vector3) => head.worldToLocal(v.applyMatrix4(scene.matrixWorld));
        if (tm) {
          const tb = boxInModel(tm);
          const tc = tb.getCenter(new THREE.Vector3());
          mouthMark.position.copy(modelToHead(tc.clone()));
          const jb = scene.getObjectByName("Jaw");
          if (jb) {
            // the corner of the mouth: the back of the tooth rows, halfway between upper and lower
            const corner = modelToHead(new THREE.Vector3(tb.min.x + (tb.max.x - tb.min.x) * 0.06, tc.y, tc.z));
            hinge.copy(jb.position).lerp(corner, 0.3);
            haveHinge = true;
          }
        }
        head.add(mouthMark);
        // eyes: the eye geometry's box holds both, one at each end across the head (model Z)
        let eyeMesh: THREE.Mesh | null = null;
        scene.traverse((o) => {
          const me = o as THREE.Mesh;
          if (me.isMesh && !Array.isArray(me.material) && me.material.name === "eye") eyeMesh = me;
        });
        const em = eyeMesh as THREE.Mesh | null;
        if (em) {
          const bb = boxInModel(em);
          const c = bb.getCenter(new THREE.Vector3());
          const size = bb.getSize(new THREE.Vector3());
          const hs = head.getWorldScale(new THREE.Vector3()).x || 1;
          glows.forEach((gl, i) => {
            gl.position.copy(modelToHead(c.clone().add(new THREE.Vector3(0, 0, (i ? 1 : -1) * size.z * 0.45))));
            gl.scale.setScalar((L * 0.035) / hs);
            head.add(gl);
          });
        }
      }

      if (gltf.animations.length) {
        mixer = new THREE.AnimationMixer(scene);
        action = mixer.clipAction(gltf.animations[0]);
        action.play();
      }
    });
  });

  /**
   * speed 0–1 quickens the tail beat as the shark closes in.
   * bite 0–1 opens the jaws (1 = full gape); the jaw follows with a fast open and a near-instant snap shut.
   */
  function update(dt: number, speed: number, bite = 0) {
    if (!mixer || !action) return;
    tAcc += dt;
    action.timeScale = 0.62 + speed * 0.95; // heavy, unhurried strokes for something this big
    // Put the skull and jaw back to the pose the animation gave them last frame BEFORE the mixer runs.
    // The mixer only writes a bone when its animated value changes, and this clip's jaw never moves, so
    // without this our bite offsets would pile up frame after frame and spin the jaw through the head.
    if (posed) {
      if (skull) skull.quaternion.copy(skullBase);
      if (jaw) {
        jaw.quaternion.copy(jawBaseQ);
        jaw.position.copy(jawBaseP);
      }
    }
    mixer.update(dt);
    if (skull) skullBase.copy(skull.quaternion);
    if (jaw) {
      jawBaseQ.copy(jaw.quaternion);
      jawBaseP.copy(jaw.position);
    }
    posed = true;
    // a live shark never quite closes its mouth: a slow, slightly uneven breathing gape
    const idle = 0.05 + 0.035 * (0.5 + 0.5 * Math.sin(tAcc * 1.3)) * (0.7 + 0.3 * Math.sin(tAcc * 0.37));
    const goal = Math.max(idle, bite);
    gape += (goal - gape) * (1 - Math.pow(goal < gape ? 1e-13 : 0.004, dt)); // shut fast, open quick
    // a real bite: the snout lifts first and the lower jaw drops, instead of the jaw swinging off its hinge
    const lift = Math.pow(Math.max(0, gape - 0.08) / 0.92, 0.7);
    if (skull) skull.rotateZ(0.09 * lift); // just a slight lift: the lower jaw does the biting
    if (jaw) {
      const a = -0.6 * gape;
      if (haveHinge) {
        // rotate about the hinge: move the bone's pivot around it by the same turn
        jawAxis.set(0, 0, 1).applyQuaternion(jaw.quaternion);
        jawTurn.setFromAxisAngle(jawAxis, a);
        jaw.position.sub(hinge).applyQuaternion(jawTurn).add(hinge);
      }
      jaw.rotateZ(a);
    }
    // remember where the mouth sits on the body while the jaws are shut; aiming uses this fixed point,
    // so opening and snapping the jaws never swings the whole body around
    if (gape < 0.12 && mouthMark.parent) {
      root.updateMatrixWorld(true);
      root.worldToLocal(mouthMark.getWorldPosition(mouthLocal));
      haveMouth = true;
    }
  }

  function dispose() {
    disposed = true;
    mixer?.stopAllAction();
    model?.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    materials.forEach((m) => m.dispose());
    glowMat.dispose();
    glowTex.dispose();
    textures.forEach((t) => t.dispose());
  }

  /** World position of the middle of the mouth (the centre of the teeth). */
  function mouth(out: THREE.Vector3) {
    root.updateMatrixWorld(true);
    return haveMouth ? root.localToWorld(out.copy(mouthLocal)) : root.getWorldPosition(out);
  }

  /** strength of the cold silhouette rim (0 = none) */
  function rim(v: number) {
    rimU.value = v;
  }

  /** 0–1: the eyes catch the light and burn red in the dark (the spawn's first sign of it). */
  function eyeGlow(v: number) {
    if (eyeMat) eyeMat.emissiveIntensity = 0.04 + v * 2.5; // a dull red sheen on the eye itself, never a glowing bulb
    glowMat.opacity = v;
    glows.forEach((g) => (g.visible = v > 0.01));
  }

  return { root, update, mouth, eyeGlow, rim, dispose, ready: () => model !== null };
}
