// THE SECOND DRAFT — synthesized WebAudio sounds, no audio files.
let ctx = null;
let muted = false;

function ensure() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.14, when = 0, slide = 0) {
  if (muted) return;
  const ac = ensure();
  if (!ac) return;
  const t0 = ac.currentTime + when;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

export const sfx = {
  find(streak = 0) {
    const base = 620 + Math.min(streak, 8) * 55;
    tone(base, 0.16, 'triangle', 0.16);
    tone(base * 1.5, 0.22, 'triangle', 0.13, 0.07);
  },
  miss() { tone(180, 0.24, 'sawtooth', 0.07, 0, -70); },
  forger() {
    tone(96, 0.34, 'sine', 0.22, 0, -38); // chest thump: he struck
    tone(320, 0.3, 'square', 0.05, 0.02, -160);
    tone(210, 0.38, 'square', 0.05, 0.14, -90);
    tone(1240, 0.1, 'triangle', 0.06, 0.05, -700); // pen scratch sting
    // brush-stroke noise sweep
    if (!muted) {
      const ac = ensure();
      if (ac) {
        const len = Math.floor(ac.sampleRate * 0.45);
        const buf = ac.createBuffer(1, len, ac.sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = ac.createBufferSource(); src.buffer = buf;
        const filt = ac.createBiquadFilter(); filt.type = 'bandpass'; filt.Q.value = 1.2;
        filt.frequency.setValueAtTime(500, ac.currentTime);
        filt.frequency.exponentialRampToValueAtTime(2400, ac.currentTime + 0.4);
        const g = ac.createGain(); g.gain.value = 0.12;
        src.connect(filt).connect(g).connect(ac.destination);
        src.start();
      }
    }
  },
  seal() { tone(880, 0.2, 'sine', 0.14); tone(1320, 0.3, 'sine', 0.1, 0.09); },
  hint() { tone(990, 0.18, 'sine', 0.1); tone(990, 0.18, 'sine', 0.08, 0.2); },
  win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.34, 'triangle', 0.15, i * 0.13)); },
  lose() { [392, 330, 262].forEach((f, i) => tone(f, 0.36, 'triangle', 0.13, i * 0.16)); },
  click() { tone(520, 0.07, 'triangle', 0.08); },
  tick() { tone(1180, 0.05, 'square', 0.035); },
  streakUp(streak = 3) {
    const base = 660 + Math.min(streak, 9) * 40;
    [0, 4, 7].forEach((semi, i) =>
      tone(base * Math.pow(2, semi / 12), 0.18, 'triangle', 0.12, i * 0.06));
  },
  daily() { [659, 784, 988, 1319].forEach((f, i) => tone(f, 0.4, 'sine', 0.13, i * 0.14)); },
  toggleMute() { muted = !muted; return muted; },
  get muted() { return muted; },
};
