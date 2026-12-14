/**
 * Simple WebAudio sound effects - no audio files, works offline.
 * The game is designed to be fun with sound off, so every effect is optional.
 */
let ctx = null;
let master = null;
let muted = false;

export function setMuted(m) {
  muted = !!m;
  if (master) master.gain.value = muted ? 0 : 0.6;
}
export const isMuted = () => muted;

/** Call from a user gesture (browsers block audio until then). */
export function unlock() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.6;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch { /* audio is optional */ }
}

function tone(freq, dur, { type = 'sine', vol = 0.25, delay = 0, slide = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g); g.connect(master);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]; // major pentatonic-ish steps
const note = (base, step) => base * Math.pow(2, SCALE[Math.min(step, SCALE.length - 1)] / 12);

export const sfx = {
  tap()     { tone(520, 0.05, { type: 'triangle', vol: 0.12 }); },
  drop()    { tone(170, 0.12, { type: 'sine', vol: 0.3, slide: -90 }); },
  invalid() { tone(140, 0.18, { type: 'square', vol: 0.12, slide: -40 }); },
  clear(step = 1) {
    const f = note(392, step - 1);
    tone(f, 0.18, { type: 'triangle', vol: 0.28 });
    tone(f * 1.5, 0.22, { type: 'sine', vol: 0.18, delay: 0.06 });
  },
  combo(step = 2) {
    for (let i = 0; i < Math.min(step + 1, 5); i++) tone(note(523, i), 0.12, { type: 'triangle', vol: 0.2, delay: i * 0.06 });
  },
  coin()    { tone(988, 0.07, { type: 'square', vol: 0.1 }); tone(1319, 0.14, { type: 'square', vol: 0.1, delay: 0.07 }); },
  revive()  { [392, 523, 659, 784].forEach((f, i) => tone(f, 0.16, { type: 'triangle', vol: 0.22, delay: i * 0.08 })); },
  over()    { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.28, { type: 'sawtooth', vol: 0.12, delay: i * 0.16 })); },
  win()     { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.2, { type: 'triangle', vol: 0.22, delay: i * 0.1 })); },
};
