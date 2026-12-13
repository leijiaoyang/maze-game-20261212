// audio.js — every sound is synthesised with WebAudio; no audio files.
// A soft two-oscillator pad breathes under the game, and short enveloped
// tones cover pickups, the key, the gate, wisp alarms and fanfares.
// The context is created lazily on the first user gesture (browser policy)
// and stays silent in screenshot presets.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.padNodes = null;
    this.stepFlip = false;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    this.startPad();
    return true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.9;
  }

  // A slow, quiet chord pad (root + fifth) with a breathing filter.
  startPad() {
    if (!this.ctx || this.padNodes) return;
    const ctx = this.ctx;
    const gain = ctx.createGain(); gain.gain.value = 0.035;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 420; filter.Q.value = 0.6;
    const oscA = ctx.createOscillator(); oscA.type = 'sine'; oscA.frequency.value = 110;
    const oscB = ctx.createOscillator(); oscB.type = 'sine'; oscB.frequency.value = 164.81;
    const oscC = ctx.createOscillator(); oscC.type = 'triangle'; oscC.frequency.value = 220;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 140;
    lfo.connect(lfoGain); lfoGain.connect(filter.frequency);
    oscA.connect(filter); oscB.connect(filter); oscC.connect(filter);
    filter.connect(gain); gain.connect(this.master);
    oscA.start(); oscB.start(); oscC.start(); lfo.start();
    this.padNodes = { oscA, oscB, oscC, lfo, gain };
  }

  // One enveloped tone; the building block for every effect below.
  tone(freq, { type = 'sine', seconds = 0.18, volume = 0.16, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), start + seconds);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(gain); gain.connect(this.master);
    osc.start(start); osc.stop(start + seconds + 0.05);
  }

  noise({ seconds = 0.25, volume = 0.12, freq = 800, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource(); source.buffer = buffer;
    const filter = ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = freq;
    const gain = ctx.createGain(); gain.gain.value = volume;
    source.connect(filter); filter.connect(gain); gain.connect(this.master);
    source.start(start);
  }

  footstep() {
    this.stepFlip = !this.stepFlip;
    this.noise({ seconds: 0.07, volume: 0.045, freq: this.stepFlip ? 300 : 360 });
  }
  gem() { this.tone(1180, { type: 'triangle', seconds: 0.14, volume: 0.1, slideTo: 1560 }); }
  shard() {
    [880, 1174.66, 1567.98].forEach((f, i) =>
      this.tone(f, { type: 'sine', seconds: 0.34, volume: 0.14, delay: i * 0.07 }));
  }
  key() {
    [659.25, 987.77, 1318.51].forEach((f, i) =>
      this.tone(f, { type: 'square', seconds: 0.12, volume: 0.05, delay: i * 0.06 }));
    this.noise({ seconds: 0.1, volume: 0.05, freq: 3200, delay: 0.16 });
  }
  locked() { this.tone(196, { type: 'square', seconds: 0.16, volume: 0.07 }); this.tone(185, { type: 'square', seconds: 0.2, volume: 0.07, delay: 0.13 }); }
  gateOpen() {
    this.tone(98, { type: 'sawtooth', seconds: 0.9, volume: 0.08, slideTo: 65 });
    this.noise({ seconds: 0.8, volume: 0.07, freq: 240 });
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
      this.tone(f, { type: 'triangle', seconds: 0.5, volume: 0.13, delay: 0.35 + i * 0.11 }));
  }
  flare() { this.noise({ seconds: 0.45, volume: 0.1, freq: 1400 }); this.tone(440, { seconds: 0.4, volume: 0.06, slideTo: 880 }); }
  hint() { this.tone(740, { type: 'sine', seconds: 0.3, volume: 0.09, slideTo: 1108 }); }
  wispAlarm() {
    this.tone(1567.98, { type: 'sawtooth', seconds: 0.22, volume: 0.07, slideTo: 1174.66 });
    this.tone(1567.98, { type: 'sawtooth', seconds: 0.22, volume: 0.07, slideTo: 1174.66, delay: 0.26 });
  }
  hurt() {
    this.tone(392, { type: 'sawtooth', seconds: 0.35, volume: 0.13, slideTo: 130.81 });
    this.noise({ seconds: 0.3, volume: 0.12, freq: 500 });
  }
  tick() { this.tone(1046.5, { type: 'square', seconds: 0.05, volume: 0.035 }); }
  levelClear() {
    [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) =>
      this.tone(f, { type: 'triangle', seconds: 0.55, volume: 0.14, delay: i * 0.12 }));
  }
  victory() {
    [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.51, 1567.98].forEach((f, i) =>
      this.tone(f, { type: 'triangle', seconds: 0.7, volume: 0.15, delay: i * 0.16 }));
  }
  gameOver() {
    [392, 349.23, 311.13, 261.63].forEach((f, i) =>
      this.tone(f, { type: 'triangle', seconds: 0.7, volume: 0.14, delay: i * 0.24 }));
  }
  click() { this.tone(660, { type: 'triangle', seconds: 0.07, volume: 0.07 }); }
}
