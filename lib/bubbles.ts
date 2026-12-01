import * as THREE from "three";

/**
 * A wake of bubbles and stirred-up silt: emit() drops particles where the megalodon tears through the
 * water; they wobble upward, swell a little and fade out. Ring buffer, one draw call.
 */
export function createBubbles(max = 420) {
  const pos = new Float32Array(max * 3);
  const vel = new Float32Array(max * 3);
  const life = new Float32Array(max); // 1 → 0
  const size = new Float32Array(max);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("aLife", new THREE.BufferAttribute(life, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uPixel: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aLife;
      attribute float aSize;
      uniform float uPixel;
      varying float vLife;
      void main() {
        vLife = aLife;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aLife > 0.0 ? aSize * (1.4 - aLife * 0.4) * uPixel * 300.0 / -mv.z : 0.0;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vLife;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c);
        if (r > 0.5) discard;
        // a bubble: bright thin rim, a glint, a faint body
        float rim = smoothstep(0.5, 0.42, r) * smoothstep(0.3, 0.44, r);
        float glint = smoothstep(0.12, 0.0, length(c - vec2(-0.14, 0.14)));
        float a = (rim * 0.85 + glint + 0.08) * smoothstep(0.0, 0.25, vLife) * min(1.0, vLife * 3.0);
        gl_FragColor = vec4(vec3(0.75, 0.9, 1.0) * (rim + glint * 1.5 + 0.2), a * 0.8);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  let head = 0;
  let alive = 0;

  function emit(at: THREE.Vector3, spread: number, n: number, drift: THREE.Vector3) {
    for (let k = 0; k < n; k++) {
      const i = head;
      head = (head + 1) % max;
      pos[i * 3] = at.x + (Math.random() - 0.5) * spread;
      pos[i * 3 + 1] = at.y + (Math.random() - 0.5) * spread;
      pos[i * 3 + 2] = at.z + (Math.random() - 0.5) * spread;
      vel[i * 3] = drift.x * Math.random() + (Math.random() - 0.5) * 0.8;
      vel[i * 3 + 1] = drift.y * Math.random() + 1 + Math.random() * 2.2;
      vel[i * 3 + 2] = drift.z * Math.random() + (Math.random() - 0.5) * 0.8;
      life[i] = 1;
      size[i] = 0.05 + Math.pow(Math.random(), 3) * 0.32;
    }
    alive = max;
    geo.attributes.aSize.needsUpdate = true;
  }

  function update(dt: number, t: number) {
    if (!alive) return;
    let any = 0;
    for (let i = 0; i < max; i++) {
      if (life[i] <= 0) continue;
      any++;
      life[i] -= dt / (2.2 + (i % 7) * 0.25);
      const i3 = i * 3;
      vel[i3] *= 1 - dt * 1.2;
      vel[i3 + 2] *= 1 - dt * 1.2;
      vel[i3 + 1] += dt * 0.8; // buoyancy
      pos[i3] += (vel[i3] + Math.sin(t * 6 + i) * 0.3) * dt;
      pos[i3 + 1] += vel[i3 + 1] * dt;
      pos[i3 + 2] += (vel[i3 + 2] + Math.cos(t * 5 + i) * 0.3) * dt;
      if (life[i] < 0) life[i] = 0;
    }
    if (!any) alive = 0;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aLife.needsUpdate = true;
  }

  return {
    points,
    emit,
    update,
    setPixelRatio: (pr: number) => (mat.uniforms.uPixel.value = pr),
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
