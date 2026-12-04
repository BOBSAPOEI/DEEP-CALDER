import * as THREE from "three";

/**
 * Pointer interaction for the 3D objects of the dive:
 *  - hover: cursor → grab, the object leans toward the pointer, grows a touch and is picked out by a soft light
 *  - drag (mouse/pen): spin the object, with inertia when released
 *  - click / tap: a spin impulse (and a crystal "ping" — see abyss.ping)
 * Touch never captures the drag, so scrolling the page with a finger keeps working.
 */
export type Target = {
  /** what the ray is tested against */
  hit: THREE.Object3D;
  /** the node that gets spun (rotation is added on top of its own animation) */
  spin: THREE.Object3D;
  /** the node that gets the hover scale / lean */
  scaleNode: THREE.Object3D;
  /** optional cheap hit test (e.g. a sphere around a skinned mesh) */
  test?: (ray: THREE.Ray) => boolean;
  onHover?: (on: boolean) => void;
  onClick?: () => void;
};

type State = { vx: number; vy: number; hover: number; baseScale: THREE.Vector3 | null; lastHoverAt: number };

export function createInteraction(camera: THREE.PerspectiveCamera, scene: THREE.Scene, opts: { reduced: boolean; onPing?: () => void }) {
  const targets: Target[] = [];
  const state = new Map<Target, State>();
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2(-10, -10);
  let moved = false;
  let hovered: Target | null = null;
  let dragging: Target | null = null;
  let down: { x: number; y: number; t: number } | null = null;
  let last = { x: 0, y: 0 };
  const light = new THREE.PointLight(0xcfe6ff, 0, 18, 1.6);
  scene.add(light);
  const center = new THREE.Vector3();
  const box = new THREE.Box3();
  const LIGHT_OFFSET = new THREE.Vector3(0, 1.5, 4);

  const st = (t: Target) => {
    let s = state.get(t);
    if (!s) state.set(t, (s = { vx: 0, vy: 0, hover: 0, baseScale: null, lastHoverAt: 0 }));
    return s;
  };

  const blocked = (e: Event) => {
    const el = e.target as HTMLElement | null;
    return !!el?.closest?.("a, button, input, textarea, select, label, [role='dialog'], .menu.is-open, .cf.is-open");
  };

  const onMove = (e: PointerEvent) => {
    ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    moved = true;
    if (dragging && e.pointerType !== "touch") {
      const s = st(dragging);
      const dx = e.clientX - last.x;
      const dy = e.clientY - last.y;
      s.vy = dx * 0.012;
      s.vx = dy * 0.012;
      dragging.spin.rotation.y += dx * 0.012;
      dragging.spin.rotation.x += dy * 0.012;
    }
    last = { x: e.clientX, y: e.clientY };
  };
  const onDown = (e: PointerEvent) => {
    if (blocked(e) || !hovered) return;
    down = { x: e.clientX, y: e.clientY, t: performance.now() };
    last = { x: e.clientX, y: e.clientY };
    if (e.pointerType !== "touch") {
      dragging = hovered;
      document.documentElement.style.cursor = "grabbing";
    }
  };
  const onUp = (e: PointerEvent) => {
    const t = dragging ?? hovered;
    if (down && t && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && performance.now() - down.t < 400) {
      const s = st(t);
      s.vy += (Math.random() < 0.5 ? -1 : 1) * 0.35;
      s.vx += 0.12;
      t.onClick?.();
      opts.onPing?.();
    }
    dragging = null;
    down = null;
    document.documentElement.style.cursor = hovered ? "grab" : "";
  };
  // touch: a tap on an object (the page still scrolls normally)
  const onTouch = (e: PointerEvent) => {
    if (e.pointerType !== "touch" || blocked(e)) return;
    onMove(e);
    pick();
    if (hovered) onDown(e);
  };

  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("pointerdown", onTouch, { passive: true });
  const onMouseDown = (e: PointerEvent) => {
    if (e.pointerType !== "touch") onDown(e);
  };
  window.addEventListener("pointerdown", onMouseDown, { passive: true });
  window.addEventListener("pointerup", onUp, { passive: true });
  const onLeave = () => {
    ndc.set(-10, -10);
    moved = true;
  };
  document.addEventListener("pointerleave", onLeave);
  document.documentElement.addEventListener("pointerleave", onLeave);
  // a finger is not a cursor: once it lifts (or the browser takes it over to scroll), nothing stays
  // hovered and the fish word and the snow stop parting around the spot where it last touched
  const onTouchEnd = (e: PointerEvent) => {
    if (e.pointerType !== "touch") return;
    if (e.type === "pointercancel") down = null;
    onLeave();
  };
  window.addEventListener("pointerup", onTouchEnd, { passive: true });
  window.addEventListener("pointercancel", onTouchEnd, { passive: true });

  function pick() {
    moved = false;
    if (dragging) return;
    ray.setFromCamera(ndc, camera);
    let best: Target | null = null;
    let bestD = Infinity;
    for (const t of targets) {
      if (!t.hit.visible || !isVisible(t.hit)) continue;
      if (t.test) {
        if (t.test(ray.ray)) {
          const d = ray.ray.origin.distanceTo(t.hit.getWorldPosition(center));
          if (d < bestD) {
            bestD = d;
            best = t;
          }
        }
        continue;
      }
      // cheap bounding-box test first, exact triangles only if it passes
      box.setFromObject(t.hit);
      if (!ray.ray.intersectsBox(box)) continue;
      const hits = ray.intersectObject(t.hit, true);
      if (hits.length && hits[0].distance < bestD) {
        bestD = hits[0].distance;
        best = t;
      }
    }
    if (best !== hovered) {
      hovered?.onHover?.(false);
      best?.onHover?.(true);
      hovered = best;
      document.documentElement.style.cursor = best ? "grab" : "";
    }
  }

  const isVisible = (o: THREE.Object3D) => {
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
    return true;
  };

  /** dt in seconds; scrollVel = scroll progress per second (for the wobble) */
  function update(dt: number, scrollVel: number) {
    if (moved) pick();
    const wob = THREE.MathUtils.clamp(scrollVel * 6, -1.5, 1.5);
    for (const t of targets) {
      const s = st(t);
      const isH = t === hovered || t === dragging;
      s.hover += ((isH ? 1 : 0) - s.hover) * (1 - Math.exp(-dt * 8));
      if (!s.baseScale) s.baseScale = t.scaleNode.scale.clone();
      const k = 1 + s.hover * 0.06;
      t.scaleNode.scale.set(s.baseScale.x * k, s.baseScale.y * k, s.baseScale.z * k);
      if (t !== dragging) {
        // inertia, plus a lean toward the pointer while hovered, plus a wobble with scroll speed
        t.spin.rotation.y += s.vy;
        t.spin.rotation.x += s.vx;
        const damp = Math.exp(-dt * 2.4);
        s.vy *= damp;
        s.vx *= damp;
        if (!opts.reduced) {
          t.spin.rotation.y += ndc.x * s.hover * dt * 0.8;
          t.spin.rotation.x += -ndc.y * s.hover * dt * 0.5 + wob * dt * 0.6;
        }
      }
    }
    // the hover light follows the picked object
    const h = dragging ?? hovered;
    if (h) {
      box.setFromObject(h.hit).getCenter(center);
      light.position.copy(center).add(LIGHT_OFFSET);
    }
    light.intensity += ((h ? 40 : 0) - light.intensity) * (1 - Math.exp(-dt * 6));
  }

  function add(t: Target) {
    targets.push(t);
  }
  function remove(pred: (t: Target) => boolean) {
    for (let i = targets.length - 1; i >= 0; i--) if (pred(targets[i])) targets.splice(i, 1);
  }

  function dispose() {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerdown", onTouch);
    window.removeEventListener("pointerdown", onMouseDown);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointerup", onTouchEnd);
    window.removeEventListener("pointercancel", onTouchEnd);
    document.removeEventListener("pointerleave", onLeave);
    document.documentElement.removeEventListener("pointerleave", onLeave);
    document.documentElement.style.cursor = "";
    scene.remove(light);
    light.dispose();
  }

  return { add, remove, update, dispose, pointer: ndc };
}
