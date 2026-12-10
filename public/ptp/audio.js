/* Pens To Planes — sound, synthesised. Silent until the visitor asks for it. */
(function () {
  const PTP = (window.PTP = window.PTP || {});
  let ctx = null, master = null, wind = null, windGain = null, windFilter = null, noiseBuf = null, on = false;

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); let last = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = last * 0.96 + w * 0.04; d[i] = last * 6 + w * 0.12; }
    wind = ctx.createBufferSource(); wind.buffer = noiseBuf; wind.loop = true;
    windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 420; windFilter.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0.0;
    wind.connect(windFilter); windFilter.connect(windGain); windGain.connect(master); wind.start();
  }
  PTP.audio = {
    get on() { return on; },
    toggle() {
      if (!ctx) build();
      on = !on;
      if (on) ctx.resume();
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.linearRampToValueAtTime(on ? 0.9 : 0, ctx.currentTime + 0.4);
      if (on) this.chime(0);
      return on;
    },
    // airflow: follows scroll speed and how far the wind tunnel is open
    air(speed, tunnel) {
      if (!on) return;
      const g = Math.min(0.5, 0.035 + speed * 0.22 + tunnel * 0.14);
      windGain.gain.setTargetAtTime(g, ctx.currentTime, 0.18);
      windFilter.frequency.setTargetAtTime(360 + speed * 900 + tunnel * 260, ctx.currentTime, 0.2);
    },
    // a paper crease: a short dry tick of filtered noise
    crease(strength = 1) {
      if (!on) return;
      const t = ctx.currentTime;
      for (let k = 0; k < 3; k++) {
        const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 2.2 + Math.random() * 1.6;
        const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2400 + Math.random() * 1800;
        const g = ctx.createGain(); const t0 = t + k * 0.045 + Math.random() * 0.02;
        g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.5 * strength, t0 + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.07 + Math.random() * 0.05);
        s.connect(f); f.connect(g); g.connect(master); s.start(t0, Math.random() * 1.5, 0.2);
      }
    },
    // section change: two soft partials a fifth apart
    chime(step) {
      if (!on) return;
      const t = ctx.currentTime, base = [392, 440, 494, 523.25, 587.33, 659.25][step % 6];
      for (const [mul, vol, dec] of [[1, 0.09, 2.4], [1.5, 0.05, 1.9], [3, 0.016, 1.1]]) {
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = base * mul;
        const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0002, t + dec);
        o.connect(g); g.connect(master); o.start(t); o.stop(t + dec + 0.1);
      }
    },
  };
})();
