import * as THREE from "three";

/**
 * Real asset progress for the preloader: everything loaded through three's DefaultLoadingManager
 * (GLTFLoader, TextureLoader) is counted here.
 */
type Listener = (loaded: number, total: number) => void;
const listeners = new Set<Listener>();
let loaded = 0;
let total = 0;

const mgr = THREE.DefaultLoadingManager;
mgr.onStart = (_url, l, t) => {
  loaded = l;
  total = t;
  listeners.forEach((f) => f(loaded, total));
};
mgr.onProgress = (_url, l, t) => {
  loaded = l;
  total = t;
  listeners.forEach((f) => f(loaded, total));
};
mgr.onError = () => {
  loaded++;
  listeners.forEach((f) => f(loaded, total));
};

export function onAssetProgress(f: Listener) {
  listeners.add(f);
  f(loaded, total);
  return () => void listeners.delete(f);
}
