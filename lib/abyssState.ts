/** Shared, frame-updated state between the WebGL dive and the audio engine. */
export const abyss = {
  /** 0 (surface) → 1 (4,800 m) */
  depth: 0,
  /** 0 → 1: how close the megalodon is to the viewer */
  threat: 0,
  /** increments each time the megalodon jump scare fires (the audio engine listens for changes) */
  scare: 0,
  /** 1 during the blackout right before the scare (audio ducks to silence) */
  hush: 0,
  /** increments when the megalodon first rises out of the deep (the audio plays the spawn cue) */
  spawn: 0,
  /** increments each time the megalodon snaps at the fish school */
  chomp: 0,
  /** increments on each click/tap on a 3D object (a crystal ping) */
  ping: 0,
};
