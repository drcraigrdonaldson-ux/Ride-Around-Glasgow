// All sound is synthesised in the browser: no recordings.
import { clamp } from './core.js';
export class Sound {
  constructor() { this.on = true; }
  start() {
    if (this.c) return; const C = this.c = new (window.AudioContext || window.webkitAudioContext)(); this.m = C.createGain(); this.m.gain.value = .8; const k = C.createDynamicsCompressor(); this.m.connect(k).connect(C.destination);
    const b = C.createBuffer(2, C.sampleRate * 4, C.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } this.nb = b;
    const noise = (type, f, q, g) => { const s = C.createBufferSource(); s.buffer = b; s.loop = true; const fl = C.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const v = C.createGain(); v.gain.value = g; s.connect(fl).connect(v).connect(this.m); s.start(0, Math.random() * 3); return { v: v.gain, f: fl.frequency }; };
    this.city = noise('lowpass', 210, .4, .16); this.rain = noise('highpass', 2400, .3, 0); this.rain2 = noise('bandpass', 900, .5, 0); this.tyre = noise('bandpass', 700, .8, 0); this.wind = noise('lowpass', 420, .6, 0); this.chat = noise('bandpass', 520, 2.2, 0);
    const conv = this.rev = C.createConvolver(), ir = C.createBuffer(2, C.sampleRate * 1.8, C.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2); } conv.buffer = ir; const rg = C.createGain(); rg.gain.value = .22; conv.connect(rg).connect(this.m); this.tick = 0; this.bus = {}; this.nt = 0; this.pt = 0;
  }
  mute(v) { this.on = !v; if (this.c) this.m.gain.setTargetAtTime(v ? 0 : .8, this.c.currentTime, .05); }
  note(f, t, d, g, type = 'sine', out, a = .005) { const C = this.c, o = C.createOscillator(), v = C.createGain(); o.type = type; o.frequency.value = f; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + a); v.gain.exponentialRampToValueAtTime(.0004, t + d); o.connect(v); v.connect(out || this.m); if (!out) v.connect(this.rev); o.start(t); o.stop(t + d + .05); }
  bell() { if (!this.c) return; const t = this.c.currentTime; for (const k of [0, .13]) for (const [f, g] of [[2210, .16], [2225, .12], [5480, .06], [3710, .05]]) this.note(f, t + k, 1.3, g); }
  cone() { if (!this.c) return; const t = this.c.currentTime; [523, 659, 784, 1047, 1319].forEach((f, i) => this.note(f, t + i * .07, .7, .13, 'triangle')); }
  thud() { if (!this.c) return; const t = this.c.currentTime; this.note(90, t, .25, .5); this.burst(400, .12, .3); }
  horn() { if (!this.c) return; const t = this.c.currentTime; for (const f of [392, 494]) this.note(f, t, .45, .07, 'sawtooth', null, .02); }
  burst(f, d, g) { const C = this.c, s = C.createBufferSource(), fl = C.createBiquadFilter(), v = C.createGain(), t = C.currentTime; s.buffer = this.nb; fl.type = 'bandpass'; fl.frequency.value = f; v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(.001, t + d); s.connect(fl).connect(v).connect(this.m); s.start(t, Math.random() * 3, d); }
  flap() { if (this.c) for (let i = 0; i < 9; i++) setTimeout(() => this.burst(900 + Math.random() * 900, .06, .16), i * 55 + Math.random() * 25); }
  update(dt, s) {
    if (!this.c) return; const t = this.c.currentTime, S = (p, v) => p.setTargetAtTime(v, t, .15); S(this.rain.v, s.rain * .11); S(this.rain2.v, s.rain * .06); S(this.tyre.v, clamp(s.v / 9) * (.03 + s.wet * .07)); S(this.tyre.f, 500 + s.v * 90 + s.wet * 700); S(this.wind.v, clamp(s.v / 12) ** 2 * .22); S(this.chat.v, s.crowd * .03);
    if (!s.pedal && s.v > .8) { this.tick -= dt * s.v * 5.2; if (this.tick <= 0) { this.tick = 1; this.note(3600, t, .012, .022, 'square'); } }
    // buskers: a guitarist and a piper, playing pentatonic tunes made up on the spot
    for (const b of s.buskers) { const k = b.id, d = Math.hypot(b.x - s.x, b.z - s.z), g = clamp(1 - d / 48) ** 2; let u = this.bus[k]; if (!u) { const v = this.c.createGain(), p = this.c.createStereoPanner(); v.gain.value = 0; v.connect(p).connect(this.m); v.connect(this.rev); u = this.bus[k] = { v, p, n: 0, i: 2, st: 0 }; if (b.pipe) for (const f of [116.5, 117.1, 233.1]) { const o = this.c.createOscillator(), dv = this.c.createGain(); o.type = 'sawtooth'; o.frequency.value = f; dv.gain.value = .022; const lp = this.c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1300; o.connect(lp).connect(dv).connect(v); o.start(); } }
      S(u.v.gain, g * (b.pipe ? .55 : 1)); u.p.pan.setTargetAtTime(clamp(((b.x - s.x) * s.rx + (b.z - s.z) * s.rz) / 18, -1, 1), t, .1); if (!g) { u.n = 0; continue; } if (u.n < t) u.n = t + .05;
      while (u.n < t + .25) { const sc = b.pipe ? [466, 524, 587, 699, 784, 932, 1048] : [196, 220, 247, 294, 330, 392, 440, 494, 587]; u.i = clamp(u.i + Math.round((Math.random() - .5) * 4), 0, sc.length - 1); const bt = b.pipe ? .2 : .24, len = Math.random() < .3 ? 2 : 1; if (b.pipe) { if (Math.random() < .5) this.note(932, u.n, .04, .05, 'sawtooth', u.v); this.note(sc[u.i], u.n + .03, bt * len * 1.5, .06, 'sawtooth', u.v, .012); } else { this.note(sc[u.i], u.n, 1.1, .11, 'triangle', u.v); if (u.st % 4 === 0) { const r = [98, 131, 147, 110][Math.floor(u.st / 8) % 4]; this.note(r, u.n, 1.6, .13, 'triangle', u.v); this.note(r * 1.5, u.n + .02, 1.4, .07, 'triangle', u.v); } } u.st += len; u.n += bt * len; } }
  }
}
