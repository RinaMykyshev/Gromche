/* Музыка и звуки игры: готовые записи под лицензией CC0, авторы в CREDITS.md */
(function () {
  const FILES = { lobby: .5, race: .5, riser: 1, count: .9, go: 1, join: .35, leader: .3, finish: .6, win: .8, applause: .8, popper: .6, firework: .75, boom: .5, sparkle: .35, engine: 1 };
  function Sound(ctx) {
    const master = ctx.createGain(), comp = ctx.createDynamicsCompressor(), music = ctx.createGain(), buf = {};
    comp.threshold.value = -12; comp.ratio.value = 5; master.connect(comp).connect(ctx.destination); music.connect(master);
    const now = () => ctx.currentTime, last = {};
    // Сначала то, что понадобится раньше
    const ready = name => buf[name] ||= fetch('/sfx/' + name + '.mp3').then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(b => ctx.decodeAudioData(b)).then(b => (ready[name] = b)).catch(e => { console.warn('sound', name, e.message); setTimeout(() => { delete buf[name]; }, 5000); });
    const all = Promise.all(Object.keys(FILES).map(ready));

    function shot(name, o = {}) {
      const b = ready[name]; if (!b) { ready(name); return; }
      if (o.gap && now() - (last[name] ?? -9) < o.gap) return; last[name] = now();
      const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; s.playbackRate.value = o.rate || 1; g.gain.value = FILES[name] * (o.vol ?? 1);
      s.connect(g).connect(master); s.start(now() + (o.at || 0)); return s;
    }
    let song = null, cur = null;
    function fade(c, t) { c.g.gain.cancelScheduledValues(now()); c.g.gain.setTargetAtTime(0, now(), t / 3); c.s.stop(now() + t * 2); }
    function music_(name) {
      if (name === song) return; song = name;
      if (cur) { fade(cur, .5); cur = null; }
      if (!name) return;
      ready(name).then(() => {
        if (song !== name || cur || !ready[name]) return;
        const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = ready[name]; s.loop = true; g.gain.value = 0; g.gain.setTargetAtTime(FILES[name], now(), .12);
        s.connect(g).connect(music); s.start(); cur = { s, g };
      });
    }
    let eng = null, riser = null;
    return {
      ctx, all,
      volume(v) { master.gain.setTargetAtTime(v, now(), .05); },
      music: music_,
      duck(on) { music.gain.setTargetAtTime(on ? .25 : 1, now(), .2); if (on) riser = shot('riser'); else if (riser) { try { riser.stop(now() + .1); } catch {} riser = null; } },
      engine(v) {
        if (!eng) { if (!v || !ready.engine) return; const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = ready.engine; s.loop = true; g.gain.value = 0; s.connect(g).connect(master); s.start(); eng = { s, g }; }
        eng.g.gain.setTargetAtTime(v ? .08 + v * .3 : 0, now(), .15); eng.s.playbackRate.setTargetAtTime(.7 + v * 1.1, now(), .2);
      },
      play: {
        count: n => shot('count', { rate: 1 + (3 - (n || 3)) * .08 }),
        go: () => { shot('go'); shot('leader', { vol: 1.6 }); },
        join: () => shot('join', { gap: .09, rate: .9 + Math.random() * .35 }),
        leader: () => shot('leader', { gap: 1.5 }),
        finish: () => { shot('finish'); shot('popper', { gap: .2 }); },
        win: () => { shot('win'); shot('applause', { at: .25 }); shot('applause', { at: 4, vol: .7 }); shot('popper', { at: .1 }); shot('sparkle', { at: .5 }); },
        boom: () => { shot('firework', { gap: 1.1, rate: .9 + Math.random() * .25 }); shot('boom', { gap: .35, rate: .8 + Math.random() * .4, vol: .6 }); }
      }
    };
  }
  window.GameSound = Sound;
})();
