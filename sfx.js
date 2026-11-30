const sfx = (() => {
  const PENTATONIC = [0, 2, 4, 7, 9, 12, 14, 16];
  const POP_ROOT = 523.25;
  const MASTER_GAIN = 0.7;
  let ctx = null;
  let master = null;
  let noise = null;
  let muted = false;
  let drone = null;
  let rattle = null;

  try { muted = localStorage.getItem("muted") === "1"; } catch (e) {}

  function wake() {
    if (!ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      ctx = new Ctx();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.ratio.value = 8;
      master = ctx.createGain();
      master.gain.value = muted ? 0 : MASTER_GAIN;
      master.connect(limiter).connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  function envelope(gain, at, peak, attack, release) {
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + release);
  }

  function tone({ freq, to = freq, type = "sine", peak = 0.3, attack = 0.005, release = 0.2, delay = 0, out = master }) {
    if (!wake()) return;
    const at = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(to, at + attack + release);
    envelope(gain, at, peak, attack, release);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + attack + release + 0.05);
  }

  function hiss({ filter = "bandpass", from = 1000, to = from, q = 1, peak = 0.2, attack = 0.01, release = 0.3, delay = 0 }) {
    if (!wake()) return;
    const at = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, at);
    f.frequency.exponentialRampToValueAtTime(to, at + attack + release);
    const gain = ctx.createGain();
    envelope(gain, at, peak, attack, release);
    src.connect(f).connect(gain).connect(master);
    src.start(at, Math.random());
    src.stop(at + attack + release + 0.05);
  }

  function semitone(root, steps) {
    return root * 2 ** (steps / 12);
  }

  function fadeOut(nodes, gain) {
    const at = ctx.currentTime;
    gain.gain.cancelScheduledValues(at);
    gain.gain.setTargetAtTime(0.0001, at, 0.08);
    nodes.forEach(n => n.stop(at + 0.5));
  }

  return {
    wake,
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      try { localStorage.setItem("muted", muted ? "1" : "0"); } catch (e) {}
      if (wake()) master.gain.setTargetAtTime(muted ? 0 : MASTER_GAIN, ctx.currentTime, 0.02);
      return muted;
    },

    click() {
      tone({ freq: 1400, to: 900, type: "triangle", peak: 0.12, release: 0.05 });
    },

    start() {
      [0, 4, 7, 12].forEach((step, i) =>
        tone({ freq: semitone(392, step), type: "triangle", peak: 0.18, release: 0.35, delay: i * 0.06 }));
    },

    tick(left) {
      const freq = { 3: 660, 2: 784, 1: 988 }[left];
      if (!freq) {
        tone({ freq: 520, type: "sine", peak: 0.05, release: 0.06 });
        return;
      }
      tone({ freq, type: "sine", peak: 0.22, release: 0.12 });
      tone({ freq: freq * 2, type: "sine", peak: 0.05, release: 0.08 });
    },

    impact() {
      tone({ freq: 110, to: 32, type: "sine", peak: 0.6, attack: 0.004, release: 0.9 });
      tone({ freq: 220, to: 55, type: "square", peak: 0.055, attack: 0.004, release: 0.25 });
      hiss({ filter: "lowpass", from: 3000, to: 120, peak: 0.24, release: 0.6 });
      [0, 1, 6].forEach((step, i) =>
        tone({ freq: semitone(311, step), type: "sawtooth", peak: 0.035, attack: 0.02, release: 1.4, delay: 0.02 * i }));
    },

    heartbeat(progress) {
      const peak = 0.24 + 0.3 * progress;
      tone({ freq: 70, to: 38, type: "sine", peak, attack: 0.008, release: 0.18 });
      tone({ freq: 62, to: 34, type: "sine", peak: peak * 0.7, attack: 0.008, release: 0.16, delay: 0.17 });
    },

    pop(rare, progress) {
      const shift = -7 * progress;
      if (rare) {
        [0, 4, 7, 11, 14, 19, 23].forEach((step, i) =>
          tone({ freq: semitone(POP_ROOT, step + shift), type: "triangle", peak: 0.02, release: 0.5, delay: i * 0.07 }));
        hiss({ filter: "highpass", from: 6000, to: 9000, peak: 0.008, attack: 0.2, release: 0.8 });
        return;
      }
      const step = PENTATONIC[Math.floor(Math.random() * PENTATONIC.length)] + shift;
      const freq = semitone(POP_ROOT, step);
      tone({ freq: freq * 0.6, to: freq, type: "sine", peak: 0.03, attack: 0.01, release: 0.16 });
      tone({ freq: freq * 1.5, type: "triangle", peak: 0.007, attack: 0.02, release: 0.3, delay: 0.03 });
    },

    whoosh() {
      hiss({ filter: "bandpass", from: 400, to: 4000, q: 2, peak: 0.25, attack: 0.08, release: 0.2 });
      tone({ freq: 300, to: 900, type: "sine", peak: 0.15, attack: 0.02, release: 0.15 });
    },

    droneOn() {
      if (drone || !wake()) return;
      const at = ctx.currentTime;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.04, at + 2);
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 180;
      filter.Q.value = 6;
      const oscs = [55, 55.4, 82.4].map(freq => {
        const osc = ctx.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.value = freq;
        osc.connect(filter);
        osc.start(at);
        return osc;
      });
      filter.connect(gain).connect(master);
      drone = { gain, filter, oscs };
    },

    drone(progress) {
      if (!drone) return;
      const at = ctx.currentTime;
      drone.filter.frequency.setTargetAtTime(180 + 1400 * progress ** 1.5, at, 0.3);
      drone.oscs[1].detune.setTargetAtTime(30 + 120 * progress, at, 0.3);
      drone.gain.gain.setTargetAtTime(0.04 + 0.07 * progress, at, 0.5);
    },

    rattleOn() {
      if (rattle || !wake()) return;
      const at = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = 1800;
      band.Q.value = 3;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const out = ctx.createGain();
      out.gain.setValueAtTime(0.0001, at);
      out.gain.exponentialRampToValueAtTime(1, at + 0.15);
      const lfo = ctx.createOscillator();
      lfo.type = "square";
      lfo.frequency.value = 17;
      const depth = ctx.createGain();
      depth.gain.value = 0.08;
      lfo.connect(depth).connect(gain.gain);
      const buzzA = ctx.createOscillator();
      const buzzB = ctx.createOscillator();
      buzzA.type = buzzB.type = "square";
      buzzA.frequency.value = 116;
      buzzB.frequency.value = 123;
      const buzzGain = ctx.createGain();
      buzzGain.gain.value = 0.025;
      buzzA.connect(buzzGain);
      buzzB.connect(buzzGain);
      buzzGain.connect(gain);
      src.connect(band).connect(gain).connect(out).connect(master);
      [src, lfo, buzzA, buzzB].forEach(n => n.start(at));
      rattle = { nodes: [src, lfo, buzzA, buzzB], gain: out };
      tone({ freq: 60, to: 30, type: "sine", peak: 0.55, release: 0.6 });
    },

    silence() {
      if (!ctx) return;
      if (drone) { fadeOut(drone.oscs, drone.gain); drone = null; }
      if (rattle) { fadeOut(rattle.nodes, rattle.gain); rattle = null; }
    },
  };
})();
