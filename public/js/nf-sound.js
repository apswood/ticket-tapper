// nf-sound.js - departure board sound (TICK-P11-03).
// Everything is synthesised with Web Audio: no audio files, no dependencies.
// One graph: voices -> master gain -> limiter (DynamicsCompressor) -> speakers (S5).

export const SOUND_PREF_KEY = 'tt-board-sound';

/** Read the remembered Sound on/off setting (S6). Defaults to off. */
export function readSoundPref(storage) {
  try {
    return storage?.getItem(SOUND_PREF_KEY) === '1';
  } catch {
    return false;
  }
}

/** Remember the Sound on/off setting (S6). */
export function writeSoundPref(storage, on) {
  try {
    storage?.setItem(SOUND_PREF_KEY, on ? '1' : '0');
  } catch {
    /* private mode: setting just isn't remembered */
  }
}

/**
 * Group tile flips that land close together into one sound event (S1), so a full page
 * of letters ripples without stacking hundreds of voices.
 * @param {{at:number, settle?:boolean, word?:boolean}[]} flips times in ms from now; `word` marks a wide word-module flap
 * @param {number} windowMs flips within this gap of a group's first flip join it
 * @returns {{at:number, count:number, settles:number, words:number}[]} sorted by time
 */
export function groupFlips(flips, windowMs = 12) {
  const sorted = [...(flips || [])]
    .filter((f) => f && Number.isFinite(f.at) && f.at >= 0)
    .sort((a, b) => a.at - b.at);
  const groups = [];
  for (const f of sorted) {
    const last = groups[groups.length - 1];
    if (last && f.at - last.at <= windowMs) {
      last.count += 1;
      if (f.settle) last.settles += 1;
      if (f.word) last.words += 1;
    } else {
      groups.push({ at: f.at, count: 1, settles: f.settle ? 1 : 0, words: f.word ? 1 : 0 });
    }
  }
  return groups;
}

/** Loudness for a group of flips: grows with the number of flaps, but gently (S5). */
export function groupGain(count, settles = 0) {
  const n = Math.max(1, count);
  const base = 0.05 + 0.035 * Math.min(Math.sqrt(n), 4);
  return Math.min(0.22, base + (settles > 0 ? 0.03 : 0));
}

export function createBoardSound({ storage = typeof localStorage !== 'undefined' ? localStorage : null } = {}) {
  let ctx = null;
  let master = null;
  let noise = null;
  let on = readSoundPref(storage);

  function ensure() {
    if (ctx) return true;
    const Ctx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!Ctx) return false;
    try {
      ctx = new Ctx();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -16;
      limiter.knee.value = 6;
      limiter.ratio.value = 10;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.12;
      master = ctx.createGain();
      master.gain.value = 0.85;
      master.connect(limiter);
      limiter.connect(ctx.destination);
      const len = Math.floor(ctx.sampleRate * 0.5);
      noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = noise.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      return true;
    } catch {
      ctx = null;
      return false;
    }
  }

  function ready() {
    if (!on || !ensure()) return false;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return true;
  }

  const now = () => ctx.currentTime + 0.012;

  // ---- voices ----
  function env(at, peak, attack, decay) {
    const g = ctx.createGain();
    // Start silent: a gain node defaults to 1 until its first event, and that can leak a full-level
    // spike at the start of a voice (it was part of the old Solari buzz)
    g.gain.value = 0;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.setTargetAtTime(0, at + attack, decay / 9); // same decay shape as an exponential fall to -80 dB
    g.connect(master);
    return g;
  }

  function noiseHit(at, { freq = 2000, q = 2, type = 'bandpass', peak = 0.1, decay = 0.015, dur = 0.03, offset = 0 } = {}) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, at);
    f.Q.value = q;
    src.connect(f);
    f.connect(env(at, peak, 0.0015, decay));
    src.start(at, offset % 0.45);
    src.stop(at + dur);
  }

  function tone(at, hz, { type = 'sine', peak = 0.08, attack = 0.004, decay = 0.3, glideTo = null } = {}) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(hz, at);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, at + attack + decay * 0.5);
    o.connect(env(at, peak, attack, decay));
    o.start(at);
    o.stop(at + attack + decay + 0.05);
  }

  // A bell: inharmonic partials that die away at different rates
  function bell(at, hz, peak = 0.09, decay = 1.2) {
    [[1, 1, 1], [2.76, 0.45, 0.6], [5.4, 0.22, 0.38], [8.93, 0.1, 0.22]].forEach(([ratio, amp, life]) => {
      tone(at, hz * ratio, { peak: peak * amp, attack: 0.003, decay: decay * life });
    });
  }

  // One split-flap flip: a dry, very short plastic click. No tonal body, so a fast run of flips
  // rattles instead of buzzing. A letter settling adds the flap hitting its stop: a lower clack.
  function click(at, gain) {
    noiseHit(at, { freq: 3800 + Math.random() * 1400, type: 'highpass', q: 0.7, peak: gain, decay: 0.0035, dur: 0.012, offset: Math.random() * 0.45 });
    noiseHit(at, { freq: 2300 + Math.random() * 600, q: 3, peak: gain * 0.5, decay: 0.006, dur: 0.015, offset: Math.random() * 0.45 });
  }

  function clackStop(at, gain) {
    noiseHit(at, { freq: 1100 + Math.random() * 300, q: 2.5, peak: gain, decay: 0.012, dur: 0.03, offset: Math.random() * 0.45 });
    noiseHit(at + 0.0015, { freq: 4200, type: 'highpass', q: 0.7, peak: gain * 0.6, decay: 0.003, dur: 0.01, offset: Math.random() * 0.45 });
  }

  // A group of flips spreads its clicks over a few ms at random, so the evenly spaced
  // animation steps don't line up into a steady pulse (which the ear hears as a buzz)
  function clack(at, gain, settle, count = 1) {
    const n = Math.min(3, count);
    for (let i = 0; i < n; i++) {
      const t = at + (i === 0 ? 0 : 0.004 + Math.random() * 0.018);
      click(t, gain * (i === 0 ? 0.7 : 0.4));
    }
    if (settle) clackStop(at + 0.006 + Math.random() * 0.01, gain * 1.1);
  }

  // A word module: one wide flap, so a deeper, broader slap than a letter tile, and a heavier stop
  function wordSlap(at, gain, settle) {
    noiseHit(at, { freq: 1500 + Math.random() * 300, q: 1.2, peak: gain * 0.8, decay: 0.008, dur: 0.02, offset: Math.random() * 0.45 });
    noiseHit(at, { freq: 3600, type: 'highpass', q: 0.7, peak: gain * 0.35, decay: 0.003, dur: 0.01, offset: Math.random() * 0.45 });
    if (settle) noiseHit(at + 0.008, { freq: 750 + Math.random() * 150, q: 2, peak: gain * 1.1, decay: 0.018, dur: 0.04, offset: Math.random() * 0.45 });
  }

  // ---- public sounds ----

  /** S1: tile flips. `flips` are ms from now, from flapCell's schedule. */
  function flips(list) {
    if (!ready()) return;
    const t0 = now();
    for (const g of groupFlips(list)) {
      const at = t0 + g.at / 1000 + (Math.random() - 0.5) * 0.008;
      const letters = g.count - g.words;
      if (letters > 0) clack(at, groupGain(letters, g.settles), g.settles > 0, letters);
      if (g.words > 0) wordSlap(at + (letters > 0 ? 0.005 : 0), groupGain(g.words, g.settles), g.settles > 0);
    }
  }

  /** S2: switch click, then a bell-like ping. */
  function ping() {
    if (!ready()) return;
    const t = now();
    // Soft switch tick, then a rounded chime: sine fundamental and a quiet octave, slow attack
    noiseHit(t, { freq: 900, type: 'lowpass', q: 0.7, peak: 0.05, decay: 0.01, dur: 0.025 });
    tone(t + 0.06, 880, { peak: 0.055, attack: 0.018, decay: 0.9 });
    tone(t + 0.06, 1760, { peak: 0.012, attack: 0.018, decay: 0.45 });
  }

  /** S3: page-turn sound for each era (Solari uses flips instead). */
  function pageTurn(era) {
    if (!ready()) return;
    const t = now();
    switch (era) {
      case 'slats':
        // Wooden slats dropping into place
        [0, 0.07].forEach((d, i) => {
          noiseHit(t + d, { freq: 850, q: 4, peak: i ? 0.12 : 0.09, decay: 0.05, dur: 0.08 });
          tone(t + d, 190, { peak: 0.07, attack: 0.002, decay: 0.07 });
        });
        break;
      case 'lightboxes':
        // Relay click and a brief flicker of hum
        noiseHit(t, { freq: 2600, type: 'highpass', q: 0.8, peak: 0.08, decay: 0.008, dur: 0.02 });
        tone(t + 0.01, 100, { type: 'sawtooth', peak: 0.025, attack: 0.02, decay: 0.25 });
        tone(t + 0.01, 200, { type: 'sine', peak: 0.015, attack: 0.02, decay: 0.2 });
        break;
      case 'crt':
        tone(t, 880, { peak: 0.09, attack: 0.004, decay: 0.08, glideTo: 1320 });
        break;
      case 'dotmatrix':
        [0, 0.026].forEach((d) => noiseHit(t + d, { freq: 3400, q: 3, peak: 0.08, decay: 0.006, dur: 0.015 }));
        break;
      case 'solari':
        // Only used when tiles don't animate (reduced motion): one short rattle
        [0, 0.03, 0.06].forEach((d, i) => clack(t + d, 0.1, i === 2));
        break;
      default:
        // Modern: a gentle two-note chime
        [[587.33, 0], [783.99, 0.13]].forEach(([hz, d]) => tone(t + d, hz, { peak: 0.06, attack: 0.012, decay: 0.45 }));
    }
  }

  /** S4: station ding-dong when the next train changes or turns Due. */
  function dingDong() {
    if (!ready()) return;
    const t = now();
    bell(t, 659.25, 0.09, 1.3);
    bell(t + 0.42, 523.25, 0.09, 1.6);
  }

  // Magnetic ballast hum: 50 Hz mains, strongest at 100 Hz, rounded off by a low-pass filter
  function ballast(at, dur, level, { rise = 0.01, fall = 0.03 } = {}) {
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 650;
    g.gain.value = 0.0001;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(level, at + rise);
    g.gain.setValueAtTime(level, at + Math.max(rise, dur - fall));
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    lp.connect(g);
    g.connect(master);
    [[50, 'sine', 0.5], [100, 'sawtooth', 1], [150, 'sine', 0.18]].forEach(([hz, type, amp]) => {
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.type = type;
      o.frequency.value = hz;
      og.gain.value = amp;
      o.connect(og);
      og.connect(lp);
      o.start(at);
      o.stop(at + dur + 0.05);
    });
  }

  // Starter snap: the bimetallic switch closing or opening. A sharp transient with a short metallic ring
  function starterSnap(at, level = 1) {
    noiseHit(at, { freq: 1800, type: 'highpass', q: 0.7, peak: 0.09 * level, decay: 0.004, dur: 0.015, offset: Math.random() * 0.45 });
    noiseHit(at, { freq: 3300, q: 14, peak: 0.06 * level, decay: 0.035, dur: 0.06, offset: Math.random() * 0.45 });
    tone(at, 140, { peak: 0.05 * level, attack: 0.001, decay: 0.03 });
  }

  // Ignition crackle: sparse, uneven discharge snaps
  function crackle(at, dur, level) {
    const n = Math.round(dur * 45);
    for (let i = 0; i < n; i++) {
      const d = Math.random() * dur;
      noiseHit(at + d, { freq: 5000, type: 'highpass', q: 0.7, peak: level * (0.4 + Math.random() * 0.6), decay: 0.002, dur: 0.006, offset: Math.random() * 0.45 });
    }
  }

  /**
   * S7: fluorescent tube start-up for the CRT backlit sign, timed to the 0.8 s nfd-tube-on flicker.
   * Starter click-clack, five quick stuttering ignition attempts with buzz and crackle, then the arc holds
   * and the ballast hum settles and fades.
   */
  function tubeOn() {
    if (!ready()) return;
    const t = now();
    starterSnap(t, 1);
    starterSnap(t + 0.06, 0.7);
    // Attempts land on the flicker's bright blinks (0.14, 0.30, 0.36, 0.47 and 0.58 s)
    [[0.14, 0.05], [0.3, 0.04], [0.36, 0.025], [0.47, 0.04], [0.58, 0.04]].forEach(([d, len], i) => {
      starterSnap(t + d - 0.01, 0.75 + i * 0.04);
      ballast(t + d, len, 0.035 + i * 0.004, { rise: 0.005, fall: 0.015 });
      crackle(t + d, len, 0.035);
    });
    // The arc holds: steady hum, then it fades to near silence so the board stays quiet
    starterSnap(t + 0.67, 0.6);
    ballast(t + 0.68, 2.4, 0.042, { rise: 0.03, fall: 1.6 });
    crackle(t + 0.68, 0.16, 0.02);
  }

  return {
    isOn: () => on,
    setOn(next) {
      on = Boolean(next);
      writeSoundPref(storage, on);
      if (on) ready();
    },
    /** Resume audio inside a user gesture. Returns true if sound is on. */
    unlock() {
      return ready();
    },
    isRunning: () => Boolean(ctx && ctx.state === 'running'),
    flips,
    ping,
    pageTurn,
    dingDong,
    tubeOn,
  };
}
