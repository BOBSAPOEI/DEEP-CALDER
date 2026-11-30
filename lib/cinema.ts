import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";

/**
 * The "AI film" look, built in-house: bloom, then a final lens pass in display space —
 * chromatic aberration, teal/orange grade with an S-curve, lifted blacks, vignette,
 * animated film grain, a red pulse when the megalodon closes in and 2.39:1 letterbox bars.
 */
const CinemaShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uDeep: { value: 0 },
    uThreat: { value: 0 },
    uBars: { value: 0 },
    uFlash: { value: 0 },
    uAspect: { value: 1 },
    uRes: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uDeep, uThreat, uBars, uAspect, uFlash;
    uniform vec2 uRes;
    varying vec2 vUv;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

    void main() {
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      float r2 = dot(c * vec2(uAspect, 1.0), c * vec2(uAspect, 1.0));

      // subtle barrel distortion, like an anamorphic lens
      uv = 0.5 + c * (1.0 + 0.018 * r2);

      // chromatic aberration, stronger at the edges, when deep, and when the shark lunges
      float ca = (0.0005 + 0.0008 * uDeep + 0.005 * uThreat + 0.03 * uFlash) * (0.2 + r2 * 2.0);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c * ca).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c * ca).b;

      // unsharp mask: restores micro-contrast lost to MSAA/bloom so textures read as HD
      vec2 px = 1.0 / uRes;
      vec3 blur = (texture2D(tDiffuse, uv + vec2(px.x, 0.0)).rgb + texture2D(tDiffuse, uv - vec2(px.x, 0.0)).rgb
                 + texture2D(tDiffuse, uv + vec2(0.0, px.y)).rgb + texture2D(tDiffuse, uv - vec2(0.0, px.y)).rgb) * 0.25;
      col = max(col + (col - blur) * 0.55, 0.0);

      // grade: teal shadows, warm highlights, gentle S-curve, lifted blacks
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.32);
      col += vec3(-0.006, 0.012, 0.018) * (1.0 - smoothstep(0.0, 0.45, l));
      col += vec3(0.035, 0.016, -0.02) * smoothstep(0.45, 1.0, l);
      col = col * 0.965 + vec3(0.008, 0.014, 0.018);
      col = mix(vec3(l), col, 0.9 + 0.1 * (1.0 - uDeep)); // a touch desaturated in the deep

      // vignette, deeper in the abyss; pulsing dark red when the megalodon is close
      float vig = smoothstep(0.95, 0.18, r2);
      col *= mix(1.0, vig, 0.42 + 0.4 * uDeep);
      float pulse = 0.65 + 0.35 * sin(uTime * 6.5);
      col = mix(col, vec3(0.32, 0.0, 0.02), (1.0 - vig) * uThreat * 0.55 * pulse);

      // jump-scare flash: a hard red-white hit that bleeds out from the centre
      col = mix(col, vec3(1.0, 0.35, 0.3), uFlash * 0.4 * (0.5 + 0.5 * (1.0 - vig)));
      col += vec3(0.9, 0.12, 0.08) * uFlash * 0.35;

      // film grain (luma-weighted, animated at 24 fps)
      float f = floor(uTime * 24.0);
      float g = hash(vUv * uRes + f) - 0.5;
      col += g * (0.016 + 0.026 * uDeep) * (0.6 + 0.4 * (1.0 - l));

      // 2.39:1 letterbox
      float target = 1.0 / 2.39;
      float current = 1.0 / uAspect;
      // full 2.39:1 on landscape screens; on portrait phones just a thin band, so the picture is never crushed
      float bar = min(max(0.0, (current - target) / current * 0.5), uAspect < 1.0 ? 0.06 : 0.5) * uBars;
      float edge = smoothstep(bar, bar + 0.002, vUv.y) * smoothstep(bar, bar + 0.002, 1.0 - vUv.y);
      col *= edge;

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export function createCinema(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, initialPixelRatio: number) {
  let pixelRatio = initialPixelRatio;
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(pixelRatio);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.35, 0.4, 0.86);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const lens = new ShaderPass(CinemaShader);
  composer.addPass(lens);

  return {
    setPixelRatio(pr: number) {
      pixelRatio = pr;
      composer.setPixelRatio(pr);
    },
    setSize(w: number, h: number) {
      composer.setSize(w, h);
      bloom.setSize(w, h);
      lens.uniforms.uAspect.value = w / h;
      lens.uniforms.uRes.value.set(w * pixelRatio, h * pixelRatio);
    },
    render(o: { time: number; deep: number; threat: number; bars: number; dt: number; flash?: number }) {
      lens.uniforms.uTime.value = o.time;
      lens.uniforms.uDeep.value = o.deep;
      lens.uniforms.uThreat.value = o.threat;
      lens.uniforms.uBars.value = o.bars;
      lens.uniforms.uFlash.value = o.flash ?? 0;
      bloom.strength = 0.3 + o.deep * 0.2;
      composer.render(o.dt);
    },
    dispose() {
      composer.dispose();
      target.dispose();
      bloom.dispose();
    },
  };
}

/** Full-screen sea gradient drawn behind everything (replaces the CSS background so the lens pass covers it). */
export function createBackdrop() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTop: { value: new THREE.Color() }, uBot: { value: new THREE.Color() } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uBot;
      varying vec2 vUv;
      void main() { gl_FragColor = vec4(mix(uBot, uTop, vUv.y), 1.0); }
    `,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return {
    mesh,
    set(top: string, bot: string) {
      mat.uniforms.uTop.value.setStyle(top);
      mat.uniforms.uBot.value.setStyle(bot);
    },
  };
}

/**
 * The hero wordmark as a plane in the scene (so the crystal floats in front of it and the lens pass grades it).
 * It is laid out from the hidden DOM wordmark, so type, size and position match the CSS exactly.
 */
export function createHeroTitle() {
  const canvas = document.createElement("canvas");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.renderOrder = -10;
  let logo: HTMLImageElement | null = null;

  async function layout(camera: THREE.PerspectiveCamera, baseZ: number, baseFov: number) {
    const mark = document.querySelector<HTMLElement>(".hero-mark");
    const hero = document.querySelector<HTMLElement>(".home > .hero");
    if (!mark || !hero) return;
    const img = mark.querySelector<HTMLImageElement>("img");
    const cs = getComputedStyle(mark);
    await document.fonts.ready;
    if (img && !logo) {
      logo = new Image();
      logo.src = img.currentSrc || img.src;
      await logo.decode().catch(() => undefined);
    }

    // layout box (offset metrics ignore the transforms HomeStory applies while scrolling)
    const x0 = mark.offsetLeft;
    const y0 = mark.offsetTop;
    const w = mark.offsetWidth;
    const h = mark.offsetHeight;
    const scale = Math.min(2, window.devicePixelRatio || 1) * 1.5;
    canvas.width = Math.max(2, Math.round(w * scale));
    canvas.height = Math.max(2, Math.round(h * scale * 1.25));
    const g = canvas.getContext("2d")!;
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.scale(scale, scale);
    const fs = parseFloat(cs.fontSize);
    g.font = `${cs.fontWeight} ${fs}px ${cs.fontFamily}`;
    (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing;
    g.textBaseline = "alphabetic";
    const text = (mark.firstChild?.textContent ?? "Calder").trim();
    const metrics = g.measureText(text);
    const base = metrics.fontBoundingBoxAscent || fs * 0.8;
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0.2, "#e6ecf4");
    grd.addColorStop(1, "#98a1ae");
    g.fillStyle = grd;
    // line-height .8 in CSS: the glyphs sit a little above the box's top edge
    const top = (h - fs * 1.15) / 2;
    g.fillText(text, 0, top + base);
    if (img && logo) {
      const ix = img.offsetLeft;
      const iy = img.offsetTop;
      g.shadowColor = "rgba(0,240,255,0.35)";
      g.shadowBlur = fs * 0.12;
      g.drawImage(logo, ix, iy, img.offsetWidth, img.offsetHeight);
    }
    tex.needsUpdate = true;

    // map the DOM box onto the plane z = 0 seen from the resting camera
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const H = 2 * baseZ * Math.tan(THREE.MathUtils.degToRad(baseFov / 2));
    const W = H * (vw / vh);
    const pw = (w / vw) * W;
    const ph = ((h * 1.25) / vh) * H;
    const cx = ((x0 + hero.offsetLeft + w / 2) / vw - 0.5) * W;
    const cy = (0.5 - (y0 + hero.offsetTop + (h * 1.25) / 2) / vh) * H;
    mesh.scale.set(pw, ph, 1);
    mesh.position.set(cx, cy, 0);
    void camera;
  }

  return {
    mesh,
    layout,
    setOpacity(o: number) {
      mat.opacity = o;
      mesh.visible = o > 0.005;
    },
    dispose() {
      tex.dispose();
      mat.dispose();
      mesh.geometry.dispose();
    },
  };
}
