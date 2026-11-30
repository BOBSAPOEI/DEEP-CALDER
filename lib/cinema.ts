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
