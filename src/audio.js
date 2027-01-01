// Plays what compose.js writes, plus wind, tyres, freewheel and birds. Everything is synthesised; there are no sound files.
import { composer, tempoFor, GENRES } from './compose.js';
import { clamp } from './world.js';
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

export function createAudio(ctx = new AudioContext(), random = Math.random) {
  const t0 = () => ctx.currentTime, gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.connect(ctx.destination);
  const master = gain(0.8, comp), music = gain(0.55, master), nature = gain(0.7, master);
  const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 700; tone.connect(music); // the haze muffles the music
  const drums = gain(0.9, tone);
  // reverb from decaying noise
  const rate = ctx.sampleRate, ir = ctx.createBuffer(2, rate * 2.6, rate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (random() * 2 - 1) * (1 - i / d.length) ** 2.6; }
  const rev = ctx.createConvolver(); rev.buffer = ir; rev.connect(gain(0.5, music)); const wet = gain(0.5, rev);
  const nb = ctx.createBuffer(1, rate * 3, rate); { const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = random() * 2 - 1; }
  const hiss = (type, f, q, to) => { const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = gain(0, to); s.buffer = nb; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; s.connect(b); b.connect(g); s.start(0, random() * 2); return { b, g }; };
  const wind = hiss('bandpass', 380, 0.5, nature), tyre = hiss('bandpass', 1500, 0.8, nature), air = hiss('lowpass', 260, 0.3, nature), vinyl = hiss('highpass', 5200, 0.3, music), drops = hiss('highpass', 2600, 0.2, nature), patter = hiss('bandpass', 700, 0.4, nature);

  const env = (t, a, peak, d, to) => { const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); g.connect(to); return g; };
  const osc = (type, f, t, end, to, detune = 0) => { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune; o.connect(to); o.start(t); o.stop(end); return o; };
  const burst = (t, len, type, f, vel, to) => { const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(); s.buffer = nb; b.type = type; b.frequency.value = f; s.connect(b); b.connect(env(t, 0.001, vel, len, to)); s.start(t, random() * 2.5, len + 0.05); };
  const play = {
    keys(t, f, len, v) { const e = env(t, 0.008, v * 0.42, len + 0.5, tone); e.connect(wet); osc('sine', f, t, t + len + 0.6, e); osc('triangle', f, t, t + len + 0.6, e, 5); osc('sine', f * 2, t, t + 0.5, env(t, 0.004, v * 0.1, 0.35, tone)); },
    bass(t, f, len, v) { const e = env(t, 0.012, v * 0.6, len + 0.15, tone); osc('sine', f, t, t + len + 0.25, e); osc('triangle', f, t, t + len + 0.25, env(t, 0.01, v * 0.12, len, tone)); },
    saw(t, f, len, v) { const b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.setValueAtTime(900, t); b.frequency.exponentialRampToValueAtTime(180, t + len + 0.1); b.connect(env(t, 0.005, v * 0.5, len + 0.1, tone)); osc('sawtooth', f, t, t + len + 0.2, b); osc('sawtooth', f, t, t + len + 0.2, b, 9); },
    pad(t, f, len, v) { const g = ctx.createGain(), a = Math.min(len * 0.35, 2.2); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v * 0.36, t + a); g.gain.setValueAtTime(v * 0.36, t + len * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + len * 1.15); const b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = 1100; b.connect(g); g.connect(tone); g.connect(wet); for (const d of [-8, 7]) osc('sawtooth', f, t, t + len * 1.2, b, d); },
    pluck(t, f, len, v) { const e = env(t, 0.004, v * 0.55, len * 0.6 + 0.25, tone); e.connect(wet); osc('triangle', f, t, t + len + 0.5, e); osc('sine', f * 3, t, t + 0.12, env(t, 0.002, v * 0.08, 0.09, tone)); },
    bell(t, f, len, v) { const e = env(t, 0.006, v * 0.6, len + 1.2, wet); e.connect(tone); osc('sine', f, t, t + len + 1.4, e); osc('sine', f * 2.76, t, t + 0.9, env(t, 0.003, v * 0.12, 0.8, wet)); },
    lead(t, f, len, v) { const b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = 2400; const e = env(t, 0.03, v * 0.4, len + 0.3, tone); e.connect(wet); b.connect(e); osc('sawtooth', f, t, t + len + 0.4, b, -6); osc('square', f, t, t + len + 0.4, b, 6); },
    kick(t, f, len, v) { const o = osc('sine', 120, t, t + 0.35, env(t, 0.002, v * 0.9, 0.26, drums)); o.frequency.exponentialRampToValueAtTime(44, t + 0.11); },
    snare(t, f, len, v) { burst(t, 0.16, 'bandpass', 1900, v * 0.7, drums); osc('triangle', 185, t, t + 0.12, env(t, 0.001, v * 0.3, 0.09, drums)); },
    hat(t, f, len, v) { burst(t, 0.03 + len * 0.025, 'highpass', 7200, v * 0.6, drums); },
  };

  const S = { mode: 'off', flow: 0, cadence: 0, speed: 0, next: 0, bar: null, i: 0, barAt: 0, step: 0.2, compose: null, click: 0, bird: 0, on: false, played: 0, rain: 0, night: 0, cricket: 0 };
  function chirp(t) { // a short song made of a few gliding notes
    const base = 2300 + random() * 1900, n = 2 + Math.floor(random() * 5), pan = ctx.createStereoPanner(); pan.pan.value = random() * 1.6 - 0.8; pan.connect(nature); let u = t; const v = 0.02 + random() * 0.035;
    for (let i = 0; i < n; i++) { const d = 0.05 + random() * 0.09, o = osc('sine', base * (0.9 + random() * 0.3), u, u + d + 0.05, env(u, 0.01, v, d, pan)); o.frequency.exponentialRampToValueAtTime(base * (0.8 + random() * 0.5), u + d); u += d + 0.03 + random() * 0.09; }
  }
  function schedule(ahead) {
    if (!S.on) return;
    const now = t0(), end = now + ahead;
    if (S.compose) {
      if (S.barAt < now - 1) { S.bar = null; S.barAt = now + 0.1; } // woke up late: carry on from here
      for (let guard = 0; guard < 400; guard++) {
        if (!S.bar) { S.bar = S.compose(); S.i = 0; S.step = 60 / tempoFor(S.mode, S.cadence) / 4; }
        const e = S.bar[S.i]; if (!e) { const at = S.barAt + 16 * S.step; if (at > end) break; S.barAt = at; S.bar = null; continue; }
        const sw = GENRES[S.mode].swing, k = Math.floor(e.step) % 4, t = S.barAt + (e.step + (k === 2 ? sw * 1.2 : k % 2 ? sw : 0)) * S.step;
        if (t > end) break; S.i++;
        if (e.need <= S.flow + 0.02) { play[e.inst](Math.max(t, now), hz(e.midi), e.len * S.step, e.vel); S.played++; }
      }
    }
    if (S.mode !== 'off') {
      if (S.click < now) S.click = now; while (S.click < end) { if (S.cadence < 15 && S.speed > 1.5) burst(S.click, 0.012, 'highpass', 3600, 0.1, nature); S.click += clamp(0.42 / Math.max(S.speed, 1), 0.028, 0.3); }
      if (S.cricket < now) S.cricket = now + random(); while (S.cricket < end) { if (S.night > 0.6 && S.rain < 0.2) for (let i = 0; i < 3; i++) osc('sine', 4350, S.cricket + i * 0.055, S.cricket + i * 0.055 + 0.05, env(S.cricket + i * 0.055, 0.008, 0.012, 0.035, nature)); S.cricket += 0.6 + random() * 0.7; }
      if (S.bird < now) S.bird = now + random() * 2; while (S.bird < end) { if (random() < (0.35 + 0.6 * S.flow) * (1 - S.night) * (1 - 0.8 * S.rain)) chirp(S.bird); S.bird += 1.5 + random() * (9 - 5 * S.flow); }
    }
  }
  const glide = (p, v, s = 0.4) => p.setTargetAtTime(v, t0(), s);
  const api = {
    ctx, state: S, schedule,
    start() { if (ctx instanceof AudioContext) ctx.resume().catch(() => {}); S.on = true; S.barAt = t0() + 0.15; if (!api.timer && typeof setInterval !== 'undefined' && !(ctx instanceof OfflineAudioContext)) api.timer = setInterval(() => schedule(document.hidden ? 2.5 : 0.25), 60); },
    pause(p) { S.on = !p; glide(master.gain, p ? 0 : api.volume, 0.15); if (!p) S.barAt = t0() + 0.15; },
    volume: 0.8, setVolume(v) { api.volume = v; glide(master.gain, S.on ? v : 0, 0.05); },
    setMode(m) { S.mode = m; S.compose = GENRES[m] ? composer(m, random) : null; S.bar = null; S.barAt = t0() + 0.15; glide(vinyl.g.gain, m === 'lofi' ? 0.012 : 0); glide(music.gain, GENRES[m] ? 0.55 : 0, 0.2); glide(nature.gain, m === 'off' ? 0 : GENRES[m] ? 0.45 : 2, 0.2); },
    update(flow, cadence, speed, gravel, { rain = 0, night = 0 } = {}) { S.rain = rain; S.night = night; glide(drops.g.gain, rain * 0.16, 1); glide(patter.g.gain, rain * 0.22, 1); S.flow = flow; S.cadence = cadence; S.speed = speed; const v = speed / 28;
      glide(tone.frequency, 500 * 2 ** (flow * 4.6)); glide(air.g.gain, 0.12); glide(wind.g.gain, clamp(v * v * 0.9 + v * 0.12, 0, 0.7)); glide(wind.b.frequency, 300 + v * 700); glide(tyre.g.gain, clamp(v * (gravel ? 0.5 : 0.14), 0, 0.3)); glide(tyre.b.frequency, gravel ? 900 : 1700); },
    pip() { if (S.on && S.mode !== 'off') { const t = t0() + 0.02, e = env(t, 0.004, 0.05, 0.4, master); osc('sine', hz(84), t, t + 0.3, e); } }, // counts down the last seconds of a workout step
    chime(up) { if (S.on && S.mode !== 'off') { const t = t0() + 0.02; for (const [i, m] of (up ? [72, 79] : [79, 72]).entries()) { const e = env(t + i * 0.16, 0.005, 0.12, 0.7, master); osc('sine', hz(m), t + i * 0.16, t + i * 0.16 + 0.9, e); } } },
  };
  api.setMode('off'); return api;
}
