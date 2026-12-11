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
 * @param {{at:number, settle?:boolean}[]} flips times in ms from now
 * @param {number} windowMs flips within this gap of a group's first flip join it
 * @returns {{at:number, count:number, settles:number}[]} sorted by time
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
    } else {
      groups.push({ at: f.at, count: 1, settles: f.settle ? 1 : 0 });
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
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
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

  // One split-flap clack: a hard plastic tick with a little body resonance
  function clack(at, gain, settle) {
    const jitter = () => (Math.random() - 0.5) * 0.006;
    const voices = settle ? 2 : 1;
    for (let v = 0; v < voices; v++) {
      const t = at + (v ? 0.004 + Math.abs(jitter()) : 0);
      noiseHit(t, {
        freq: 1700 + Math.random() * 900,
        q: 1.6,
        peak: gain * (v ? 0.6 : 1),
        decay: settle ? 0.022 : 0.012,
        dur: 0.035,
        offset: Math.random() * 0.4,
      });
    }
    tone(at, settle ? 520 : 760, { peak: gain * 0.35, attack: 0.001, decay: settle ? 0.03 : 0.018 });
  }

  // ---- public sounds ----

  /** S1: tile flips. `flips` are ms from now, from flapCell's schedule. */
  function flips(list) {
    if (!ready()) return;
    const t0 = now();
    for (const g of groupFlips(list)) {
      clack(t0 + g.at / 1000, groupGain(g.count, g.settles), g.settles > 0);
    }
  }

  /** S2: switch click, then a bell-like ping. */
  function ping() {
    if (!ready()) return;
    const t = now();
    noiseHit(t, { freq: 3200, q: 1.2, peak: 0.12, decay: 0.008, dur: 0.02 });
    noiseHit(t + 0.018, { freq: 1200, q: 2, peak: 0.07, decay: 0.012, dur: 0.03 });
    tone(t, 140, { peak: 0.05, attack: 0.001, decay: 0.04 });
    bell(t + 0.07, 1318.5, 0.1, 1.4);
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

  /** S7: fluorescent tube start-up for the CRT backlit sign, timed to the 0.34 s flicker. */
  function tubeOn() {
    if (!ready()) return;
    const t = now();
    // Starter ticks, landing on the flicker's bright and dark beats
    [0, 0.022, 0.071, 0.128, 0.19, 0.236, 0.262].forEach((d, i) => {
      noiseHit(t + d, { freq: 4200 + (i % 3) * 700, q: 9, peak: 0.07 + (i % 2) * 0.03, decay: 0.01, dur: 0.025, offset: i * 0.05 });
      tone(t + d, 3100 + (i % 2) * 450, { peak: 0.018, attack: 0.001, decay: 0.03 });
    });
    // Faint crackle under the ticks
    for (let i = 0; i < 14; i++) {
      const d = Math.random() * 0.32;
      noiseHit(t + d, { freq: 6000, type: 'highpass', q: 0.7, peak: 0.02 + Math.random() * 0.025, decay: 0.003, dur: 0.008, offset: Math.random() * 0.4 });
    }
    // The tube buzzes to life (100 Hz from 50 Hz mains), then settles to near silence
    const hum = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    hum.gain.value = 0.0001;
    hum.gain.setValueAtTime(0.0001, t + 0.26);
    hum.gain.linearRampToValueAtTime(0.04, t + 0.34);
    hum.gain.setValueAtTime(0.04, t + 0.6);
    hum.gain.exponentialRampToValueAtTime(0.004, t + 1.9);
    hum.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    lp.connect(hum);
    hum.connect(master);
    [[100, 'sawtooth', 1], [50, 'sine', 0.6], [200, 'sine', 0.3]].forEach(([hz, type, amp]) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = hz;
      g.gain.value = amp;
      o.connect(g);
      g.connect(lp);
      o.start(t + 0.26);
      o.stop(t + 2.7);
    });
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
