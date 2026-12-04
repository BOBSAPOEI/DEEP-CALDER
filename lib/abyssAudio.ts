import { abyss } from "./abyssState";

/**
 * Horror deep-sea soundscape, fully synthesized with Web Audio (no audio files):
 *  - water bed: filtered brown noise
 *  - abyss drone: detuned low saws + sub, swelling with depth
 *  - heartbeat: lub-dub thumps, faster and louder as the megalodon closes in
 *  - groans: distant whale-like moans through a long cavernous reverb
 *  - stinger: rumble + dissonant cluster + noise sweep when the shark passes close
 */
export function createAbyssAudio() {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AC();
  const now = () => ctx.currentTime;

  const out = ctx.createDynamicsCompressor();
  out.threshold.value = -14;
  out.ratio.value = 4;
  out.connect(ctx.destination);
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(out);

  // Cavernous reverb from a generated impulse
  const reverb = ctx.createConvolver();
  {
    const secs = 5;
    const len = ctx.sampleRate * secs;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    reverb.buffer = ir;
  }
  const wet = ctx.createGain();
  wet.gain.value = 0.55;
  reverb.connect(wet).connect(master);

  const noiseBuf = (() => {
    const len = ctx.sampleRate * 4;
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      d[i] = last * 3.5;
    }
    return b;
  })();
  const whiteBuf = (() => {
    const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  })();

  // Water bed
  const water = ctx.createBufferSource();
  water.buffer = noiseBuf;
  water.loop = true;
  const waterLp = ctx.createBiquadFilter();
  waterLp.type = "lowpass";
  waterLp.frequency.value = 420;
  const waterGain = ctx.createGain();
  waterGain.gain.value = 0.5;
  water.connect(waterLp).connect(waterGain).connect(master);
  water.start();

  // Abyss drone
  const droneLp = ctx.createBiquadFilter();
  droneLp.type = "lowpass";
  droneLp.frequency.value = 160;
  droneLp.Q.value = 6;
  const droneGain = ctx.createGain();
  droneGain.gain.value = 0;
  droneLp.connect(droneGain);
  droneGain.connect(master);
  droneGain.connect(reverb);
  for (const f of [41.2, 41.9, 61.7]) {
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = f;
    o.connect(droneLp);
    o.start();
  }
  const sub = ctx.createOscillator();
  sub.frequency.value = 27.5;
  const subGain = ctx.createGain();
  subGain.gain.value = 0.5;
  sub.connect(subGain).connect(droneGain);
  sub.start();
  const droneLfo = ctx.createOscillator();
  droneLfo.frequency.value = 0.05;
  const droneLfoGain = ctx.createGain();
  droneLfoGain.gain.value = 90;
  droneLfo.connect(droneLfoGain).connect(droneLp.frequency);
  droneLfo.start();

  // Heartbeat
  const heart = ctx.createGain();
  heart.gain.value = 0;
  heart.connect(master);
  const thump = (t: number, strength: number) => {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(62, t);
    o.frequency.exponentialRampToValueAtTime(32, t + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(strength, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    o.connect(g).connect(heart);
    o.start(t);
    o.stop(t + 0.32);
  };
  let nextBeat = 0;

  // Distant groan
  const groan = (t: number) => {
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    const f0 = 70 + Math.random() * 50;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f0 * 1.25, t + 1.2);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.45, t + 4.2);
    const vib = ctx.createOscillator();
    vib.frequency.value = 4 + Math.random() * 3;
    const vibG = ctx.createGain();
    vibG.gain.value = 3;
    vib.connect(vibG).connect(o.frequency);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 320;
    bp.Q.value = 5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 1.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 4.6);
    o.connect(bp).connect(g);
    g.connect(reverb);
    const dry = ctx.createGain();
    dry.gain.value = 0.25;
    g.connect(dry).connect(master);
    o.start(t);
    vib.start(t);
    o.stop(t + 4.8);
    vib.stop(t + 4.8);
  };
  let nextGroan = 0;

  // Stinger when the shark passes close
  const stinger = (t: number) => {
    // sub boom
    const boom = ctx.createOscillator();
    boom.frequency.setValueAtTime(55, t);
    boom.frequency.exponentialRampToValueAtTime(24, t + 2.5);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.0001, t);
    bg.gain.exponentialRampToValueAtTime(1.1, t + 0.05);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 3);
    boom.connect(bg).connect(master);
    boom.start(t);
    boom.stop(t + 3.1);
    // dissonant cluster (minor seconds + tritone)
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.0001, t);
    cg.gain.exponentialRampToValueAtTime(0.16, t + 0.9);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 5);
    const clp = ctx.createBiquadFilter();
    clp.type = "lowpass";
    clp.frequency.setValueAtTime(400, t);
    clp.frequency.linearRampToValueAtTime(2600, t + 1);
    clp.frequency.exponentialRampToValueAtTime(300, t + 5);
    clp.connect(cg);
    cg.connect(master);
    cg.connect(reverb);
    for (const f of [110, 116.5, 155.6, 233, 246.9]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(f, t);
      o.frequency.linearRampToValueAtTime(f * 0.97, t + 5);
      o.connect(clp);
      o.start(t);
      o.stop(t + 5.2);
    }
    // whoosh of displaced water
    const n = ctx.createBufferSource();
    n.buffer = whiteBuf;
    const nf = ctx.createBiquadFilter();
    nf.type = "bandpass";
    nf.Q.value = 1.2;
    nf.frequency.setValueAtTime(2400, t);
    nf.frequency.exponentialRampToValueAtTime(120, t + 1.8);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(0.5, t + 0.25);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 2);
    n.connect(nf).connect(ng).connect(master);
    n.start(t);
    n.stop(t + 2);
  };
  let lastThreat = 0;
  let stingerReadyAt = 0;

  // ── scarier layers ──
  // the jump-scare bus bypasses the (ducked) ambience so the hit lands out of silence
  const scareOut = ctx.createGain();
  scareOut.gain.value = 1;
  scareOut.connect(out);
  const drive = (amount: number) => {
    const ws = ctx.createWaveShaper();
    const n = 1024;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = ((1 + amount) * x) / (1 + amount * Math.abs(x));
    }
    ws.curve = curve;
    return ws;
  };

  /** The megalodon hit: roar + metal screech + noise blast + sub drop. */
  const jumpscare = (t: number) => {
    // sub drop
    const sub = ctx.createOscillator();
    sub.frequency.setValueAtTime(52, t);
    sub.frequency.exponentialRampToValueAtTime(19, t + 2.6);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, t);
    sg.gain.exponentialRampToValueAtTime(1.5, t + 0.02);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
    sub.connect(sg).connect(scareOut);
    sub.start(t);
    sub.stop(t + 2.9);

    // growling roar: low saws, amplitude-modulated at ~28 Hz, distorted, filter swept open then shut
    const roarG = ctx.createGain();
    roarG.gain.setValueAtTime(0.0001, t);
    roarG.gain.exponentialRampToValueAtTime(0.9, t + 0.04);
    roarG.gain.setTargetAtTime(0.0001, t + 0.9, 0.5);
    const am = ctx.createGain();
    am.gain.value = 0.5;
    const lfo = ctx.createOscillator();
    lfo.frequency.setValueAtTime(31, t);
    lfo.frequency.linearRampToValueAtTime(19, t + 2.2);
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.5;
    lfo.connect(lfoG).connect(am.gain);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 4;
    lp.frequency.setValueAtTime(240, t);
    lp.frequency.exponentialRampToValueAtTime(2200, t + 0.12);
    lp.frequency.exponentialRampToValueAtTime(260, t + 2.2);
    for (const f of [46, 69, 92.5]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(f * 1.25, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.8, t + 2.2);
      o.connect(am);
      o.start(t);
      o.stop(t + 2.6);
    }
    am.connect(drive(14)).connect(lp).connect(roarG);
    roarG.connect(scareOut);
    roarG.connect(reverb);
    lfo.start(t);
    lfo.stop(t + 2.6);

    // screech: a cluster of high, detuned saws bending down — like metal tearing / a scream
    const scr = ctx.createGain();
    scr.gain.setValueAtTime(0.0001, t);
    scr.gain.exponentialRampToValueAtTime(0.22, t + 0.015);
    scr.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 2400;
    bp.Q.value = 1.6;
    const vib = ctx.createOscillator();
    vib.frequency.value = 11;
    const vibG = ctx.createGain();
    vibG.gain.value = 40;
    vib.connect(vibG);
    for (let i = 0; i < 7; i++) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      const f = 1050 + Math.random() * 700;
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 1.4);
      vibG.connect(o.frequency);
      o.connect(bp);
      o.start(t);
      o.stop(t + 1.6);
    }
    bp.connect(scr);
    scr.connect(scareOut);
    scr.connect(reverb);
    vib.start(t);
    vib.stop(t + 1.6);

    // noise blast (displaced water)
    const n = ctx.createBufferSource();
    n.buffer = whiteBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 700;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(0.7, t + 0.01);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    n.connect(hp).connect(ng).connect(scareOut);
    n.start(t);
    n.stop(t + 0.8);

    // the bite on the glass: a jaw-slam thud, then the pane gives in a spray of cracks
    const slam = (at: number, gain: number) => {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(160, at);
      o.frequency.exponentialRampToValueAtTime(38, at + 0.12);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.0001, at);
      og.gain.exponentialRampToValueAtTime(1.6 * gain, at + 0.004);
      og.gain.exponentialRampToValueAtTime(0.0001, at + 0.25);
      o.connect(drive(6)).connect(og).connect(scareOut);
      o.start(at);
      o.stop(at + 0.3);
      // the crunch of teeth on glass
      const c = ctx.createBufferSource();
      c.buffer = whiteBuf;
      const cb = ctx.createBiquadFilter();
      cb.type = "bandpass";
      cb.frequency.value = 1800;
      cb.Q.value = 0.8;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.0001, at);
      cg.gain.exponentialRampToValueAtTime(0.9 * gain, at + 0.003);
      cg.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
      c.connect(cb).connect(cg).connect(scareOut);
      c.start(at);
      c.stop(at + 0.12);
    };
    slam(t, 1); // the jaws slam shut on the glass, with the crack
    slam(t + 0.52, 0.7); // the second chomp
    // glass cracking: a burst of tiny bright ticks spreading out over half a second, with a ringing pane
    for (let i = 0; i < 34; i++) {
      const at = t + 0.01 + Math.pow(Math.random(), 1.8) * 0.6;
      const c = ctx.createBufferSource();
      c.buffer = whiteBuf;
      const hp2 = ctx.createBiquadFilter();
      hp2.type = "highpass";
      hp2.frequency.value = 3000 + Math.random() * 5000;
      const g = ctx.createGain();
      const v = 0.25 + Math.random() * 0.45;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(v, at + 0.001);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.015 + Math.random() * 0.03);
      c.connect(hp2).connect(g).connect(scareOut);
      g.connect(reverb);
      c.start(at);
      c.stop(at + 0.06);
    }
    for (const f of [2630, 3910, 5270]) {
      const o = ctx.createOscillator();
      o.frequency.value = f * (0.97 + Math.random() * 0.06);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
      o.connect(g).connect(scareOut);
      g.connect(reverb);
      o.start(t);
      o.stop(t + 1.5);
    }

    // the heart races after the hit
    for (let i = 0; i < 8; i++) {
      thump(t + 0.9 + i * 0.36, 1);
      thump(t + 1.05 + i * 0.36, 0.6);
    }
  };

  /** Hull groans: a resonant filter swept through low noise, like steel creaking under pressure. */
  const creak = (t: number) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 28;
    const f0 = 140 + Math.random() * 120;
    bp.frequency.setValueAtTime(f0, t);
    bp.frequency.linearRampToValueAtTime(f0 * 2.6, t + 1.1 + Math.random());
    bp.frequency.linearRampToValueAtTime(f0 * 1.4, t + 2.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1.6, t + 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3);
    src.connect(bp).connect(g);
    g.connect(reverb);
    const dry = ctx.createGain();
    dry.gain.value = 0.35;
    g.connect(dry).connect(master);
    src.start(t, Math.random() * 2);
    src.stop(t + 3.1);
  };

  /** Something breathing in the dark: slow filtered-noise inhale / exhale. */
  const breath = (t: number) => {
    const src = ctx.createBufferSource();
    src.buffer = whiteBuf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 900;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(500, t);
    bp.frequency.linearRampToValueAtTime(800, t + 1.4);
    bp.frequency.linearRampToValueAtTime(380, t + 3.6);
    bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t + 1.4); // in
    g.gain.exponentialRampToValueAtTime(0.012, t + 1.7);
    g.gain.exponentialRampToValueAtTime(0.11, t + 2.2); // out
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3.8);
    src.connect(lp).connect(bp).connect(g);
    g.connect(master);
    g.connect(reverb);
    src.start(t);
    src.stop(t + 3.9);
  };

  // tension riser on the plunge: two detuned tones climbing with depth
  const riserG = ctx.createGain();
  riserG.gain.value = 0;
  riserG.connect(master);
  riserG.connect(reverb);
  const riserA = ctx.createOscillator();
  const riserB = ctx.createOscillator();
  riserA.type = "sawtooth";
  riserB.type = "sine";
  const riserLp = ctx.createBiquadFilter();
  riserLp.type = "lowpass";
  riserLp.frequency.value = 900;
  riserA.connect(riserLp);
  riserB.connect(riserLp);
  riserLp.connect(riserG);
  riserA.start();
  riserB.start();

  let lastScare = abyss.scare;
  let lastPing = abyss.ping;
  let lastSpawn = abyss.spawn;
  let lastChomp = abyss.chomp;

  /** It snaps at the school: a heavy wet clap of jaws and a muffled thump through the water. */
  const chomp = (t: number) => {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(32, t + 0.18);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.9, t + 0.006);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    o.connect(og).connect(scareOut);
    o.start(t);
    o.stop(t + 0.45);
    const n = ctx.createBufferSource();
    n.buffer = whiteBuf;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 900;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(0.5, t + 0.004);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    n.connect(lp).connect(ng).connect(scareOut);
    ng.connect(reverb);
    n.start(t);
    n.stop(t + 0.2);
  };

  /** The rise: sonar pings closing in, a low pressure swell, then the rush of water as it tears past. */
  const spawnCue = (t: number) => {
    // sonar: a pure ping with a long tail, each one sooner than the last
    let at = t;
    let gap = 0.62;
    for (let i = 0; i < 6; i++) {
      const o = ctx.createOscillator();
      o.frequency.value = 1180;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.16 + i * 0.03, at + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
      o.connect(g).connect(scareOut);
      g.connect(reverb);
      o.start(at);
      o.stop(at + 0.55);
      at += gap;
      gap *= 0.72;
    }
    // pressure swell from below
    const sw = ctx.createOscillator();
    sw.type = "sawtooth";
    sw.frequency.setValueAtTime(28, t);
    sw.frequency.exponentialRampToValueAtTime(55, t + 2.4);
    const swLp = ctx.createBiquadFilter();
    swLp.type = "lowpass";
    swLp.frequency.value = 140;
    const swG = ctx.createGain();
    swG.gain.setValueAtTime(0.0001, t);
    swG.gain.exponentialRampToValueAtTime(0.5, t + 1.8);
    swG.gain.exponentialRampToValueAtTime(0.0001, t + 3.4);
    sw.connect(swLp).connect(swG).connect(scareOut);
    sw.start(t);
    sw.stop(t + 3.5);
    // the rush: filtered noise sweeping up and past, with a sub hit as it crosses the lens
    const r = ctx.createBufferSource();
    r.buffer = whiteBuf;
    r.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(180, t + 1.8);
    bp.frequency.exponentialRampToValueAtTime(1600, t + 2.6);
    bp.frequency.exponentialRampToValueAtTime(220, t + 3.6);
    const rg = ctx.createGain();
    rg.gain.setValueAtTime(0.0001, t + 1.8);
    rg.gain.exponentialRampToValueAtTime(0.75, t + 2.6);
    rg.gain.exponentialRampToValueAtTime(0.0001, t + 3.9);
    r.connect(bp).connect(rg).connect(scareOut);
    rg.connect(reverb);
    r.start(t + 1.8);
    r.stop(t + 4);
    const sub = ctx.createOscillator();
    sub.frequency.setValueAtTime(70, t + 2.6);
    sub.frequency.exponentialRampToValueAtTime(24, t + 3.6);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, t + 2.6);
    sg.gain.exponentialRampToValueAtTime(1.3, t + 2.62);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 3.8);
    sub.connect(sg).connect(scareOut);
    sub.start(t + 2.6);
    sub.stop(t + 3.9);
    // and the heart
    for (let i = 0; i < 6; i++) thump(t + 3 + i * 0.42, 0.8);
  };

  /** Crystal ping on click: inharmonic sine partials ringing out into the reverb. */
  const ping = (t: number) => {
    const g = ctx.createGain();
    g.gain.value = 0.16;
    g.connect(master);
    g.connect(reverb);
    const base = 880 * Math.pow(2, Math.floor(Math.random() * 5) / 12);
    for (const [ratio, amp, dec] of [[1, 1, 1.8], [2.76, 0.45, 1.1], [5.4, 0.22, 0.6], [8.93, 0.1, 0.35]]) {
      const o = ctx.createOscillator();
      o.frequency.value = base * ratio;
      const e = ctx.createGain();
      e.gain.setValueAtTime(0.0001, t);
      e.gain.exponentialRampToValueAtTime(amp, t + 0.005);
      e.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(e).connect(g);
      o.start(t);
      o.stop(t + dec + 0.05);
    }
  };
  let nextCreak = 0;
  let nextBreath = 0;

  let on = false;
  const tick = () => {
    if (!on) return;
    const t = now();
    const d = abyss.depth;
    const th = abyss.threat;
    const deep = Math.min(1, Math.max(0, (d - 0.15) / 0.6));

    droneGain.gain.setTargetAtTime(0.04 + deep * 0.3 + th * 0.2, t, 0.8);
    waterLp.frequency.setTargetAtTime(420 - deep * 260, t, 1);
    heart.gain.setTargetAtTime(deep > 0.2 ? 0.25 + th * 0.9 : 0, t, 0.5);

    if (t >= nextBeat) {
      const interval = 1.5 - th * 1.0 - deep * 0.15;
      if (deep > 0.2) {
        thump(t + 0.02, 0.9);
        thump(t + 0.24, 0.55);
      }
      nextBeat = t + Math.max(0.42, interval);
    }
    if (t >= nextGroan) {
      if (deep > 0.1) groan(t + 0.05);
      nextGroan = t + 7 + Math.random() * 9 - deep * 3;
    }
    // ambience ducks to near-silence during the blackout before the scare
    master.gain.setTargetAtTime(0.8 * (1 - abyss.hush * 0.96), t, abyss.hush > 0.5 ? 0.08 : 0.4);
    if (abyss.ping !== lastPing) {
      lastPing = abyss.ping;
      ping(t + 0.005);
    }
    if (abyss.chomp !== lastChomp) {
      lastChomp = abyss.chomp;
      if (on) chomp(t + 0.01);
    }
    if (abyss.spawn !== lastSpawn) {
      lastSpawn = abyss.spawn;
      spawnCue(t + 0.01);
    }
    if (abyss.scare !== lastScare) {
      lastScare = abyss.scare;
      jumpscare(t + 0.005);
      stingerReadyAt = t + 12;
    }
    // the plunge: a rising whine between the sunlight zone and the abyss
    const plunge = d > 0.04 && d < 0.84 ? Math.sin(((d - 0.04) / 0.8) * Math.PI) : 0;
    const rf = 70 + Math.min(1, Math.max(0, (d - 0.04) / 0.8)) * 260;
    riserA.frequency.setTargetAtTime(rf, t, 0.3);
    riserB.frequency.setTargetAtTime(rf * 1.012, t, 0.3);
    riserG.gain.setTargetAtTime(plunge * 0.07, t, 0.4);
    if (deep > 0.6 && t >= nextCreak) {
      creak(t + 0.05);
      nextCreak = t + 5 + Math.random() * 7;
    }
    if (deep > 0.5 && t >= nextBreath) {
      breath(t + 0.05);
      nextBreath = t + 9 + Math.random() * 8;
    }
    if (th > 0.55 && lastThreat <= 0.55 && t > stingerReadyAt) {
      stinger(t + 0.01);
      stingerReadyAt = t + 9;
    }
    lastThreat = th;
  };
  const timer = window.setInterval(tick, 80);

  // a hidden tab (or a phone app in the background) goes quiet, and picks up again on return
  const quiet = () => {}; // a refused resume (no recent tap on iOS) just leaves it silent until the next toggle
  const onVis = () => {
    if (document.hidden) {
      if (ctx.state === "running") ctx.suspend().catch(quiet);
    } else if (on && ctx.state !== "running") ctx.resume().catch(quiet);
  };
  document.addEventListener("visibilitychange", onVis);

  return {
    set(v: boolean) {
      on = v;
      // "interrupted" (iOS, after a call or the app switcher) needs a resume as much as "suspended"
      if (ctx.state !== "running" && ctx.state !== "closed") ctx.resume().catch(quiet);
      if (v) {
        // only what happens from now on makes a sound: a scare, rise or bite that played out while
        // the sound was off must not all go off at once when it is turned back on
        lastScare = abyss.scare;
        lastPing = abyss.ping;
        lastSpawn = abyss.spawn;
        lastChomp = abyss.chomp;
      }
      const t = now();
      master.gain.cancelScheduledValues(t);
      master.gain.setTargetAtTime(v ? 0.8 : 0, t, 0.6);
      if (v) {
        nextBeat = t + 0.5;
        nextGroan = t + 2;
        nextCreak = t + 3;
        nextBreath = t + 6;
      }
    },
    dispose() {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
      ctx.close().catch(quiet);
    },
  };
}
