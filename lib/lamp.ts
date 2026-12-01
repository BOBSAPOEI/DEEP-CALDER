import * as THREE from "three";

/**
 * An old industrial pendant lamp, modelled in code: a weathered enamel dome shade (dark outside, cream
 * inside), a brass socket, an Edison bulb of amber glass with a glowing looped filament, and a wire guard
 * around the bulb. Built standing on y = 0 (the bottom of the guard) with the cable attachment at the top.
 * `userData.bulbY` is the height of the filament; `userData.setPower(0–1)` dims it (for the flicker).
 */
export function createPendantLamp() {
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(x: T) => (disposables.push(x), x);

  // ── shade: a lathed enamel dome ──
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    // from the neck (narrow, top) curving out to a flared rim
    const r = 0.085 + 0.47 * Math.pow(Math.sin(t * Math.PI * 0.5), 1.35) + (t > 0.92 ? (t - 0.92) * 0.6 : 0);
    const y = 1.32 - 0.56 * Math.pow(t, 1.15);
    prof.push(new THREE.Vector2(r, y));
  }
  const rimPt = prof[prof.length - 1].clone();
  prof.reverse(); // bottom-up, so the lathe's normals face outward (the dark enamel outside, cream inside)
  const shadeGeo = keep(new THREE.LatheGeometry(prof, 64));
  const outer = keep(new THREE.MeshStandardMaterial({ color: "#1c2421", roughness: 0.78, metalness: 0.3, envMapIntensity: 0.12 })); // old green-black enamel, dull
  const inner = keep(new THREE.MeshStandardMaterial({ color: "#d9d1bd", roughness: 0.55, metalness: 0, side: THREE.BackSide, envMapIntensity: 0.2, emissive: new THREE.Color("#ffcf96"), emissiveIntensity: 0.18 }));
  const innerShell = new THREE.Mesh(shadeGeo, inner);
  innerShell.scale.setScalar(0.975); // sits just inside the outer shell so the two never fight for the same pixels
  innerShell.position.y = 0.02;
  root.add(new THREE.Mesh(shadeGeo, outer), innerShell);
  // rolled rim
  const rimGeo = keep(new THREE.TorusGeometry(rimPt.x, 0.016, 10, 80));
  const rim = new THREE.Mesh(rimGeo, outer);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = rimPt.y;
  root.add(rim);

  // ── brass socket and the cable stub ──
  const brass = keep(new THREE.MeshStandardMaterial({ color: "#6e5430", roughness: 0.5, metalness: 1, envMapIntensity: 0.3 }));
  const socketGeo = keep(new THREE.CylinderGeometry(0.06, 0.07, 0.42, 24));
  const socket = new THREE.Mesh(socketGeo, brass);
  socket.position.y = 1.06; // reaches down out of the shade so the bulb hangs below the rim
  root.add(socket);
  const capGeo = keep(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 24));
  const cap = new THREE.Mesh(capGeo, outer);
  cap.position.y = 1.35;
  root.add(cap);
  const cordGeo = keep(new THREE.CylinderGeometry(0.018, 0.018, 0.6, 8));
  const cord = new THREE.Mesh(cordGeo, keep(new THREE.MeshStandardMaterial({ color: "#121416", roughness: 0.8 })));
  cord.position.y = 1.65;
  root.add(cord);

  // ── Edison bulb: a teardrop of amber glass ──
  const bp: THREE.Vector2[] = [];
  for (let i = 0; i <= 30; i++) {
    const t = i / 30; // 0 = bottom tip, 1 = neck
    const y = 0.25 + t * 0.62;
    const r = t < 0.55 ? Math.sin((t / 0.55) * Math.PI * 0.5) * 0.17 : 0.17 - (t - 0.55) * 0.24;
    bp.push(new THREE.Vector2(Math.max(0.001, r), y));
  }
  const bulbGeo = keep(new THREE.LatheGeometry(bp, 40));
  const glass = keep(
    new THREE.MeshStandardMaterial({
      color: "#ffdcb0",
      roughness: 0.08,
      metalness: 0,
      transparent: true,
      opacity: 0.32,
      emissive: new THREE.Color("#ff9a3c"),
      emissiveIntensity: 0.55,
      depthWrite: false,
    }),
  );
  const bulb = new THREE.Mesh(bulbGeo, glass);
  bulb.renderOrder = 3;
  root.add(bulb);

  // ── the filament: a squirrel-cage of glowing loops on two support wires ──
  const BULB_Y = 0.5;
  const filPts: THREE.Vector3[] = [];
  const loops = 6;
  for (let i = 0; i <= loops * 24; i++) {
    const a = (i / 24) * Math.PI * 2 * 0.5;
    const lp = Math.floor(i / 24);
    const ang = (lp / loops) * Math.PI * 2;
    const tt = (i % 24) / 24;
    const y = BULB_Y + Math.sin(tt * Math.PI) * 0.14 - 0.02;
    const rr = 0.045 + Math.sin(tt * Math.PI) * 0.015;
    filPts.push(new THREE.Vector3(Math.cos(ang + a * 0.02) * rr, y, Math.sin(ang + a * 0.02) * rr));
  }
  const filGeo = keep(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(filPts), 220, 0.0045, 5, false));
  const filament = keep(new THREE.MeshStandardMaterial({ color: "#000000", emissive: new THREE.Color("#ffc983"), emissiveIntensity: 9, toneMapped: false }));
  root.add(new THREE.Mesh(filGeo, filament));
  const wireGeo = keep(new THREE.CylinderGeometry(0.003, 0.003, 0.3, 4));
  const wireMat = keep(new THREE.MeshStandardMaterial({ color: "#3a3a36", roughness: 0.5, metalness: 1, envMapIntensity: 0.3 }));
  for (const sx of [-1, 1]) {
    const w = new THREE.Mesh(wireGeo, wireMat);
    w.position.set(sx * 0.012, BULB_Y + 0.26, 0);
    root.add(w);
  }

  // ── wire guard around the bulb ──
  const guard = keep(new THREE.MeshStandardMaterial({ color: "#1d2120", roughness: 0.6, metalness: 0.8, envMapIntensity: 0.25 }));
  const ribs = 8;
  for (let i = 0; i < ribs; i++) {
    const ang = (i / ribs) * Math.PI * 2;
    const pts: THREE.Vector3[] = [];
    for (let j = 0; j <= 16; j++) {
      const t = j / 16; // from the shade rim down round the bottom
      const r = 0.3 * Math.sin((1 - t) * Math.PI * 0.5) + 0.02;
      const y = 0.78 - 0.76 * Math.sin(t * Math.PI * 0.5);
      pts.push(new THREE.Vector3(Math.cos(ang) * r, y, Math.sin(ang) * r));
    }
    const g = keep(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.008, 5, false));
    root.add(new THREE.Mesh(g, guard));
  }
  for (const [y, r] of [
    [0.78, 0.32],
    [0.42, 0.27],
    [0.12, 0.14],
  ] as const) {
    const g = keep(new THREE.TorusGeometry(r, 0.009, 6, 48));
    const ring = new THREE.Mesh(g, guard);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    root.add(ring);
  }

  root.userData.bulbY = BULB_Y;
  root.userData.setPower = (f: number) => {
    filament.emissiveIntensity = 9 * f;
    glass.emissiveIntensity = 0.55 * f;
    glass.opacity = 0.22 + 0.12 * f;
    inner.emissiveIntensity = 0.18 * f;
  };
  root.userData.dispose = () => disposables.forEach((d) => d.dispose());
  return root;
}
