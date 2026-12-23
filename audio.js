/* Музыка и звуки игры. Всё синтезируется в браузере, готовых мелодий и записей нет. */
(function () {
  const hz = m => 440 * 2 ** ((m - 69) / 12);
  function Sound(ctx) {
    const master = ctx.createGain(), comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 6; master.connect(comp).connect(ctx.destination);
    const music = ctx.createGain(), fx = ctx.createGain();
    music.gain.value = .5; fx.gain.value = 1.6; music.connect(master); fx.connect(master);
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    function tone(out, t, f, len, vol, type = 'triangle', to = 0, cut = 0) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + len);
      if (cut) { const l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = cut; o.connect(l).connect(g); } else o.connect(g);
      g.connect(out); o.start(t); o.stop(t + len + .02);
    }
    function noise(out, t, len, vol, type, f, to = 0) {
      const s = ctx.createBufferSource(), l = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = nb; l.type = type; l.frequency.setValueAtTime(f, t);
      if (to) l.frequency.exponentialRampToValueAtTime(to, t + len);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + len); s.connect(l).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + len);
    }
    const kick = (t, v) => tone(music, t, 150, .2, v, 'sine', 42);
    const hat = (t, v) => noise(music, t, .05, v, 'highpass', 8000);
    const snare = (t, v) => { noise(music, t, .16, v, 'bandpass', 1900); tone(music, t, 210, .1, v * .5, 'triangle', 130); };
    // щипок, похожий на домбру: два чуть расстроенных тона с коротким затуханием
    const pluck = (t, m, len, v) => { tone(music, t, hz(m), len, v, 'triangle'); tone(music, t, hz(m) * 2.004, len * .5, v * .35, 'sawtooth', 0, 2600); };

    // Партии: 64 шестнадцатых = 4 такта. null - пауза
    const _ = null;
    const SONGS = {
      lobby: { bpm: 108, roots: [45, 41, 48, 43],
        lead: [69, _, _, 72, _, _, 76, _, 74, _, 72, _, 69, _, _, _, 72, _, _, 69, _, _, 77, _, 76, _, 72, _, 69, _, _, _,
          67, _, _, 72, _, _, 76, _, 79, _, 76, _, 74, _, _, _, 74, _, 71, _, 67, _, 71, _, 74, _, 76, _, 74, _, _, _] },
      race: { bpm: 152, roots: [45, 45, 41, 43],
        lead: [69, _, 69, 72, _, 69, 76, _, 74, _, 72, 74, _, 72, 69, _, 69, _, 69, 72, _, 76, 79, _, 81, _, 79, 76, _, 74, 72, _,
          77, _, 77, 76, _, 72, 69, _, 72, _, 76, 77, _, 76, 72, _, 74, _, 74, 71, _, 74, 79, _, 78, _, 79, 83, _, 79, 74, _] }
    };
    function step(name, k, t, d) {
      const s = SONGS[name], bar = (k >> 4) & 3, i = k & 15, root = s.roots[bar], fast = name === 'race', loop = k >> 6;
      const n = s.lead[k & 63];
      if (n && (loop % 4 !== 3 || !fast)) pluck(t, n, fast ? .22 : .5, fast ? .2 : .24);
      if (fast) {
        if (i % 4 === 0) kick(t, .75); if (i % 8 === 4) snare(t, .32); if (i % 2) hat(t, i % 4 === 3 ? .16 : .09);
        tone(music, t, hz(root - (i % 4 === 2 ? 0 : 12)), d * .9, .3, 'sawtooth', 0, 420);
        if (loop % 2) tone(music, t, hz(root + 24 + [0, 7, 12, 15][i % 4] - (bar > 1 && i % 4 === 3 ? 1 : 0)), .09, .05, 'square', 0, 3000);
      } else {
        if (i === 0 || i === 10) kick(t, .45); if (i === 4 || i === 12) snare(t, .13); if (i % 4 === 2) hat(t, .08);
        if (i === 0 || i === 6 || i === 10) tone(music, t, hz(root - 12), d * 3, .32, 'triangle');
        if (i === 0) for (const x of [0, 7, 12]) tone(music, t, hz(root + 12 + x), d * 15, .045, 'sawtooth', 0, 900);
      }
    }
    let song = null, k = 0, next = 0;
    // Раскладываем ноты вперёд до времени until
    const run = until => {
      if (!song) return;
      const d = 60 / SONGS[song].bpm / 4;
      if (next < ctx.currentTime - .3) next = ctx.currentTime + .05;
      while (next < until) { step(song, k++, next, d); next += d; }
    };

    const eng = ctx.createGain(), el = ctx.createBiquadFilter(), eo = [55, 55.7, 110.4].map(f => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(el); o.start(); return o; });
    el.type = 'lowpass'; el.frequency.value = 200; eng.gain.value = 0; el.connect(eng).connect(fx);

    const at = () => ctx.currentTime + .01, last = {};
    const once = (name, gap) => { const n = ctx.currentTime; if (n - (last[name] ?? -9) < gap) return false; last[name] = n; return true; };
    const play = {
      count: () => { tone(fx, at(), 440, .18, .4, 'square', 0, 2400); tone(fx, at(), 880, .12, .18, 'sine'); },
      go: () => { const t = at(); for (const m of [69, 73, 76, 81]) tone(fx, t, hz(m), .75, .17, 'sawtooth', 0, 3200); noise(fx, t, .7, .22, 'bandpass', 500, 5000); },
      join: () => once('join', .09) && tone(fx, at(), 620 + Math.random() * 500, .12, .2, 'sine', 1300),
      leader: () => { if (!once('leader', 1.5)) return; const t = at(); tone(fx, t, hz(81), .09, .14, 'square', 0, 3000); tone(fx, t + .08, hz(86), .14, .14, 'square', 0, 3000); },
      finish: () => { const t = at(); [76, 81, 85, 88].forEach((m, i) => tone(fx, t + i * .07, hz(m), .4, .2, 'triangle')); },
      win: () => { const t = at(); [[69, 0], [69, .16], [69, .32], [74, .48], [73, .8], [76, .96], [81, 1.2]].forEach(([m, d], i) => { const L = i === 6 ? 1.3 : .28; for (const x of [0, 4, 7]) tone(fx, t + d, hz(m + x), L, .12, 'sawtooth', 0, 2800); });
        noise(fx, t + 1.2, 2.6, .16, 'bandpass', 1400, 900); },
      boom: () => { if (!once('boom', .12)) return; const t = at(); tone(fx, t, 110, .45, .4, 'sine', 32); noise(fx, t, .5, .2, 'lowpass', 1400, 200); noise(fx, t + .15, .6, .05, 'highpass', 5000); }
    };
    return {
      ctx, run, play,
      volume(v) { master.gain.setTargetAtTime(v, ctx.currentTime, .05); },
      music(name) { if (name === song) return; song = name; k = 0; next = ctx.currentTime + .06; },
      duck(on) { music.gain.setTargetAtTime(on ? .14 : .5, ctx.currentTime, .15); },
      engine(v) { eng.gain.setTargetAtTime(v * .16, ctx.currentTime, .1); el.frequency.setTargetAtTime(160 + v * 700, ctx.currentTime, .1); eo.forEach((o, i) => o.frequency.setTargetAtTime([55, 55.7, 110.4][i] * (1 + v * 1.1), ctx.currentTime, .15)); }
    };
  }
  window.GameSound = Sound;
})();
