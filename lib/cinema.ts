import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import { BokehPass } from "three/examples/jsm/postprocessing/BokehPass.js";

/**
 * The film look, built in-house as one restrained lens pass (display space, after SMAA):
 * chromatic aberration only at the screen edges (0.0006), a gentle grade with lifted blacks,
 * vignette (0.35), soft-light film grain (0.03) at 24 fps, plus the megalodon's red pulse/flash.
 */
const CinemaShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uDeep: { value: 0 },
    uThreat: { value: 0 },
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
    uniform float uTime, uDeep, uThreat, uAspect, uFlash;
    uniform vec2 uRes;
    varying vec2 vUv;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

    void main() {
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      float r2 = dot(c * vec2(uAspect, 1.0), c * vec2(uAspect, 1.0));

      // chromatic aberration: 0.0006 at the edges only (0 at the centre); stronger only during the scare
      float edge = smoothstep(0.08, 0.6, r2);
      float ca = (0.0006 + 0.004 * uThreat + 0.03 * uFlash) * edge;
      vec2 dir = normalize(c + 1e-5);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + dir * ca).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - dir * ca).b;

      // light unsharp mask to keep texture micro-contrast after bloom
      vec2 px = 1.0 / uRes;
      vec3 blur = (texture2D(tDiffuse, uv + vec2(px.x, 0.0)).rgb + texture2D(tDiffuse, uv - vec2(px.x, 0.0)).rgb
                 + texture2D(tDiffuse, uv + vec2(0.0, px.y)).rgb + texture2D(tDiffuse, uv - vec2(0.0, px.y)).rgb) * 0.25;
      col = max(col + (col - blur) * 0.3, 0.0);

      // gentle grade: soft S-curve, cool shadows, lifted blacks
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.2);
      col += vec3(-0.004, 0.006, 0.012) * (1.0 - smoothstep(0.0, 0.45, l));
      col = col * 0.975 + vec3(0.006, 0.009, 0.012);

      // vignette 0.35
      float vig = smoothstep(0.95, 0.15, r2);
      col *= mix(1.0, vig, 0.35);

      // the megalodon: dark red pulse at the edges while it is close, a hard flash on impact
      float pulse = 0.65 + 0.35 * sin(uTime * 6.5);
      col = mix(col, vec3(0.32, 0.0, 0.02), (1.0 - vig) * uThreat * 0.5 * pulse);
      col = mix(col, vec3(1.0, 0.35, 0.3), uFlash * 0.4 * (0.5 + 0.5 * (1.0 - vig)));
      col += vec3(0.9, 0.12, 0.08) * uFlash * 0.35;

      // film grain, soft-light blend at 0.03, re-seeded 24 times a second
      float n = hash(vUv * uRes + floor(uTime * 24.0));
      vec3 sl = mix(2.0 * col * n + col * col * (1.0 - 2.0 * n), sqrt(max(col, 0.0)) * (2.0 * n - 1.0) + 2.0 * col * (1.0 - n), step(0.5, n));
      col = mix(col, sl, 0.03);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

/**
 * Guards the HDR buffer: a single NaN/Inf pixel (a degenerate normal, a specular spike past the half-float
 * range) gets smeared by bloom/DOF into flickering black squares. Bad pixels are replaced by the average of
 * their healthy neighbours, and everything is clamped to a sane HDR ceiling.
 */
const SanitizeShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uRes;
    varying vec2 vUv;
    bool bad(vec4 c) { return any(isnan(c)) || any(isinf(c)); }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      if (bad(c)) {
        vec2 px = 1.0 / uRes;
        vec4 sum = vec4(0.0);
        float n = 0.0;
        for (int i = 0; i < 4; i++) {
          vec2 o = i == 0 ? vec2(px.x, 0.0) : i == 1 ? vec2(-px.x, 0.0) : i == 2 ? vec2(0.0, px.y) : vec2(0.0, -px.y);
          vec4 s = texture2D(tDiffuse, vUv + o);
          if (!bad(s)) { sum += s; n += 1.0; }
        }
        c = n > 0.0 ? sum / n : vec4(0.0, 0.0, 0.0, 1.0);
      }
      gl_FragColor = vec4(clamp(c.rgb, 0.0, 48.0), 1.0);
    }
  `,
};

/** Quality ladder used by the adaptive controller (0 = lowest). */
export type CinemaQuality = { dof: boolean };

export function createCinema(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, initialPixelRatio: number) {
  let pixelRatio = initialPixelRatio;
  // antialias:false on the context — SMAA does the edges, so no MSAA buffer here
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(pixelRatio);
  composer.addPass(new RenderPass(scene, camera));
  const clean1 = new ShaderPass(SanitizeShader);
  composer.addPass(clean1);
  // light depth of field on the focus object (disabled on weak GPUs and with reduced motion)
  const bokeh = new BokehPass(scene, camera, { focus: 14, aperture: 0.0012, maxblur: 0.0045 });
  composer.addPass(bokeh);
  const clean2 = new ShaderPass(SanitizeShader);
  composer.addPass(clean2);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.4, 0.4, 0.8);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const smaa = new SMAAPass(1, 1);
  composer.addPass(smaa);
  const lens = new ShaderPass(CinemaShader);
  composer.addPass(lens);
  let w = 1;
  let h = 1;

  return {
    setPixelRatio(pr: number) {
      pixelRatio = pr;
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
      lens.uniforms.uRes.value.set(w * pr, h * pr);
      for (const c of [clean1, clean2]) c.uniforms.uRes.value.set(w * pr, h * pr);
    },
    setQuality(q: CinemaQuality) {
      bokeh.enabled = q.dof;
    },
    setSize(nw: number, nh: number) {
      w = nw;
      h = nh;
      composer.setSize(w, h);
      lens.uniforms.uAspect.value = w / h;
      lens.uniforms.uRes.value.set(w * pixelRatio, h * pixelRatio);
      for (const c of [clean1, clean2]) c.uniforms.uRes.value.set(w * pixelRatio, h * pixelRatio);
    },
    render(o: { time: number; deep: number; threat: number; dt: number; flash?: number; focus?: number }) {
      lens.uniforms.uTime.value = o.time;
      lens.uniforms.uDeep.value = o.deep;
      lens.uniforms.uThreat.value = o.threat;
      lens.uniforms.uFlash.value = o.flash ?? 0;
      if (o.focus !== undefined) (bokeh.uniforms as Record<string, { value: number }>).focus.value = o.focus;
      composer.render(o.dt);
    },
    dispose() {
      composer.dispose();
      target.dispose();
      bloom.dispose();
      bokeh.dispose();
      smaa.dispose();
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
