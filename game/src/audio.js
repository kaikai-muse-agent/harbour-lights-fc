// Program-synthesised sound: no audio files. A pass thuds, a shot booms,
// the whistle cuts through, and the crowd swells when the ball crosses the line.
export function createAudio() {
  let ctx = null;
  const api = {
    muted: false,
    ensure() {
      if (!ctx) {
        try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
      }
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    },
    tone(freq, dur, type, vol, slideTo) {
      if (this.muted) return;
      const c = this.ensure(); if (!c) return;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, c.currentTime);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, c.currentTime + dur);
      g.gain.setValueAtTime(vol, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
      o.connect(g).connect(c.destination);
      o.start(); o.stop(c.currentTime + dur);
    },
    noise(dur, vol, filterFreq, type = 'lowpass') {
      if (this.muted) return;
      const c = this.ensure(); if (!c) return;
      const len = Math.floor(c.sampleRate * dur);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = c.createBufferSource(); src.buffer = buf;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = filterFreq;
      const g = c.createGain(); g.gain.setValueAtTime(vol, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
      src.connect(f).connect(g).connect(c.destination);
      src.start();
    },
    pass() { this.noise(0.09, 0.25, 900); this.tone(140, 0.08, 'sine', 0.18, 70); },
    shoot(power) { this.noise(0.16, 0.2 + 0.35 * power, 2400, 'bandpass'); this.tone(90, 0.18, 'sine', 0.3, 45); },
    bounce() { this.tone(180, 0.05, 'sine', 0.1, 120); },
    whistle(long = false) {
      this.tone(2350, long ? 0.5 : 0.18, 'square', 0.06);
      if (long) setTimeout(() => this.tone(2350, 0.4, 'square', 0.06), 550);
    },
    cheer(big = false) {
      this.noise(big ? 2.4 : 1.1, big ? 0.5 : 0.28, 1400, 'bandpass');
      this.tone(520, 0.5, 'sine', 0.05, 780);
    },
    click() { this.tone(660, 0.05, 'sine', 0.12); },
    save() { this.noise(0.12, 0.3, 1600); this.tone(220, 0.1, 'sine', 0.15, 110); },
  };
  return api;
}
