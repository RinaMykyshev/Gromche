'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const QRCode = require('qrcode');
const { WebSocketServer } = require('ws');
const access = require('./access.js');

const PORT = process.env.PORT || 3000;
// Заполняется программой-запускалкой (launcher.js): публичная ссылка для QR
const link = { managed: false, state: 'wait', urls: [], sure: [] };
let readAsset = null, onLoadTest = null, turn = 0;
const VERSION = '10';
const MAX_PLAYERS = 400;  // рассчитано на 300 человек, остальное запас
const TRACK = { short: 14, mid: 24, long: 40 };       // секунд до финиша при максимальном крике
const SENS = { high: 0.7, normal: 1, low: 1.6 };      // степень: меньше = легче ехать
const GRACE = 12;                                     // секунд на доезд после первого финиша
const COUNTDOWN = 4000;
const COLORS = ['#e5261f', '#ff8a00', '#ffd021', '#7ac70c', '#12a150', '#00b8c4', '#1f7ae0', '#3b3fd9', '#8b3fd9', '#ff4fa3', '#8a5a33', '#f4f5fa'];  // те же, что в vehicles.js

/* ---------- HTTP ---------- */
const PAGES = { '/': 'host.html', '/play': 'play.html', '/vehicles.js': 'vehicles.js', '/audio.js': 'audio.js' };
const FONTS = { unbounded: 'unbounded', golos: 'golos-text' };
const fontFile = (font, f) => path.join(__dirname, 'node_modules', '@fontsource-variable', FONTS[font], f);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg' };

function sendFile(res, file, cache, key) {
  const read = readAsset ? cb => { try { cb(null, readAsset(key)); } catch (e) { cb(e); } } : cb => fs.readFile(file, cb);
  read((err, data) => {
    if (err) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': cache });
    res.end(data);
  });
}

// Страница телефона одним файлом: меньше запросов, когда 250 человек сканируют QR одновременно
let playPage = null;
function sendPlay(res) {
  try {
    if (!playPage) {
      const get = (file, key) => String(readAsset ? readAsset(key) : fs.readFileSync(file));
      const css = f => get(fontFile(f, 'index.css'), `fonts/${f}/index.css`).replace(/url\(\.\/files\//g, `url(/fonts/${f}/files/`);
      playPage = zlib.gzipSync(get(path.join(__dirname, 'play.html'), 'play.html')
        .replace(/<link rel="stylesheet" href="\/fonts\/(\w+)\/index\.css">/g, (_, f) => `<style>${css(f)}</style>`)
        .replace('<script src="/vehicles.js"></script>', () => `<script>${get(path.join(__dirname, 'vehicles.js'), 'vehicles.js')}</script>`));
    }
    res.writeHead(200, { 'Content-Type': MIME['.html'], 'Content-Encoding': 'gzip', 'Cache-Control': 'no-cache' });
    res.end(playPage);
  } catch (e) { res.writeHead(500); res.end(); }
}

const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400); return res.end(); }
  const p = url.pathname.length > 1 ? url.pathname.replace(/\/$/, '') : url.pathname;
  if (p === '/health') { res.writeHead(200); return res.end('gromche ' + VERSION); }
  if (p === '/admin/api') return access.handle(req, res);
  if (p === '/admin') return sendFile(res, path.join(__dirname, 'admin.html'), 'no-store', 'admin.html');
  if (p === '/link') {
    // Каждому следующему телефону другой порядок ссылок, чтобы нагрузка делилась поровну
    const urls = link.sure.length ? link.sure : link.urls;
    const k = urls.length ? turn++ % urls.length : 0;
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    return res.end(JSON.stringify([...urls.slice(k), ...urls.slice(0, k)]));
  }
  if (p === '/play') return sendPlay(res);
  if (PAGES[p]) return sendFile(res, path.join(__dirname, PAGES[p]), 'no-cache', PAGES[p]);
  const f = p.match(/^\/fonts\/(unbounded|golos)\/((?:files\/)?[\w-]+\.(?:css|woff2))$/);
  if (f) return sendFile(res, fontFile(f[1], f[2]), 'public, max-age=604800', `fonts/${f[1]}/${f[2]}`);
  const a = p.match(/^\/sfx\/([a-z]+)\.mp3$/);
  if (a) return sendFile(res, path.join(__dirname, 'sfx', a[1] + '.mp3'), 'public, max-age=604800', `sfx/${a[1]}.mp3`);
  if (p === '/qr.svg') {
    const code = String(url.searchParams.get('room') || '');
    if (!/^\d{4}$/.test(code)) { res.writeHead(400); return res.end(); }
    const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0];
    const u = url.searchParams.get('u');
    const base = link.urls.includes(u) ? u : link.urls[0];
    if (link.managed && !base) { res.writeHead(503); return res.end(); }
    try {
      const svg = await QRCode.toString(`${base || `${proto}://${req.headers.host}`}/play?r=${code}`,
        { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: { dark: '#15161a', light: '#ffffff' } });
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
      return res.end(svg);
    } catch { res.writeHead(500); return res.end(); }
  }
  res.writeHead(404); res.end('404');
});

/* ---------- Комнаты ---------- */
const rooms = new Map();
const now = () => Date.now();
// Зависшему телефону не копим очередь: свежие данные придут со следующим сообщением
const send = (ws, msg) => { if (ws && ws.readyState === 1 && ws.bufferedAmount < 1e6) ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); };

function createRoom(code, key) {
  if (!code || rooms.has(code)) {
    do { code = String(crypto.randomInt(1000, 10000)); } while (rooms.has(code));
  }
  const room = {
    code, key: key || crypto.randomBytes(12).toString('hex'), host: null, players: new Map(), nextId: 1,
    phase: 'lobby', lang: 'ru', track: 'mid', sens: 'normal', goAt: 0, startedAt: 0, endAt: 0, finished: 0,
    results: null, dirty: false, touched: now(), last: now(), tick: 0
  };
  rooms.set(code, room);
  return room;
}

const roster = r => [...r.players.values()].map(p => ({ id: p.id, name: p.name, car: p.car, color: p.color, mic: p.mic, on: !!p.ws, racing: p.racing }));
const roomMsg = r => ({
  t: 'room', phase: r.phase, lang: r.lang, track: r.track, sens: r.sens, players: roster(r), bots: r.bots || 0,
  goIn: Math.max(0, r.goAt - now()), elapsed: r.startedAt ? (now() - r.startedAt) / 1000 : 0, results: r.results
});
const toPlayers = (r, m) => { const s = JSON.stringify(m); for (const p of r.players.values()) send(p.ws, s); };
const youMsg = (r, p) => ({
  t: 'you', id: p.id, token: p.token, name: p.name, car: p.car, color: p.color, lang: r.lang, phase: r.phase, racing: p.racing,
  goIn: Math.max(0, r.goAt - now()), place: p.place, total: racers(r).length, pos: p.pos
});
const syncPlayers = r => { for (const p of r.players.values()) send(p.ws, youMsg(r, p)); };
const racers = r => [...r.players.values()].filter(p => p.racing);
const order = r => racers(r).sort((a, b) => (a.place || 1e9) - (b.place || 1e9) || b.pos - a.pos || a.id - b.id);

function toLobby(r) {
  r.phase = 'lobby'; r.results = null; r.startedAt = 0; r.endAt = 0; r.goAt = 0;
  for (const [tok, p] of r.players) {
    if (!p.ws) { r.players.delete(tok); continue; }
    Object.assign(p, { racing: false, pos: 0, speed: 0, place: 0, time: 0 });
  }
  r.dirty = true; syncPlayers(r);
}
function start(r) {
  if (r.phase === 'results') toLobby(r);
  if (r.phase !== 'lobby') return;
  const live = [...r.players.values()].filter(p => p.ws);
  if (!live.length) return;
  for (const p of live) Object.assign(p, { racing: true, pos: 0, speed: 0, place: 0, time: 0, peak: 0 });
  r.phase = 'countdown'; r.goAt = now() + COUNTDOWN; r.finished = 0; r.dirty = true;
  syncPlayers(r);
}
function finish(r) {
  const list = order(r);
  list.forEach((p, i) => { p.place = i + 1; });
  r.phase = 'results';
  r.results = list.map(p => ({ id: p.id, name: p.name, car: p.car, color: p.color, place: p.place, time: p.time, pct: Math.round(p.pos * 100) }));
  r.dirty = true; syncPlayers(r);
}

function step(r) {
  const t = now(), dt = Math.min(0.25, (t - r.last) / 1000);
  r.last = t; r.tick++;
  if (r.phase === 'countdown' && t >= r.goAt) {
    r.phase = 'race'; r.startedAt = t; r.endAt = t + TRACK[r.track] * 5000; r.dirty = true; syncPlayers(r);
  }
  if (r.phase === 'race') {
    for (const p of racers(r)) {
      if (p.place) continue;
      const lv = p.ws && t - p.lvAt < 600 ? Math.pow(p.lv, SENS[r.sens]) : 0;
      const target = lv < 0.06 ? 0 : Math.pow(lv, 1.3);
      p.speed += (target - p.speed) * Math.min(1, dt * 6);
      p.pos += p.speed * dt / TRACK[r.track];
    }
    // Если за один тик финишировали несколько, выше тот, кто проехал дальше
    for (const p of racers(r).filter(p => !p.place && p.pos >= 1).sort((a, b) => b.pos - a.pos)) {
      p.pos = 1; p.place = ++r.finished; p.time = (t - r.startedAt) / 1000;
      if (r.finished === 1) r.endAt = Math.min(r.endAt, t + GRACE * 1000);
      send(p.ws, youMsg(r, p));
      send(r.host, { t: 'fin', id: p.id, place: p.place });
    }
    const left = racers(r).filter(p => !p.place && p.ws);
    if (!left.length || t >= r.endAt) finish(r);
  }
  if (r.dirty && r.tick % 3 === 0) { r.dirty = false; send(r.host, roomMsg(r)); }
  if (r.phase === 'race' || (r.phase === 'lobby' && r.tick % 3 === 0)) {
    send(r.host, {
      t: 'tick', e: r.startedAt ? (t - r.startedAt) / 1000 : 0, left: r.finished ? Math.max(0, (r.endAt - t) / 1000) : null,
      p: [...r.players.values()].map(p => [p.id, +p.pos.toFixed(4), +(t - p.lvAt < 600 ? p.lv : 0).toFixed(2)])
    });
  }
  if (r.phase === 'race' && r.tick % 6 === 0) {
    const list = order(r);
    list.forEach((p, i) => send(p.ws, { t: 'me', pos: +p.pos.toFixed(3), rank: i + 1, total: list.length }));
  }
}

setInterval(() => {
  const t = now();
  for (const r of rooms.values()) {
    step(r);
    if (r.tick % 20) continue;
    if (r.host || [...r.players.values()].some(p => p.ws)) r.touched = t;
    if (r.phase === 'lobby') for (const [tok, p] of r.players) if (!p.ws && t - p.leftAt > 20000) { r.players.delete(tok); r.dirty = true; }
    if (t - r.touched > 60 * 60 * 1000) rooms.delete(r.code);
  }
}, 66);

/* ---------- WebSocket ---------- */
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024, perMessageDeflate: false });
wss.on('error', () => {}); // ошибки порта обрабатывает тот, кто запускает server


function cleanName(raw, r, self) {
  const base = Array.from(String(raw || '').replace(/[\p{C}\s]+/gu, ' ').trim()).slice(0, 16).join('') || 'Racer';
  const used = new Set([...r.players.values()].filter(p => p !== self).map(p => p.name.toLowerCase()));
  let name = base, n = 2;
  while (used.has(name.toLowerCase())) name = `${base} ${n++}`;
  return name;
}

function hostMsg(r, m) {
  if (m.t === 'start') start(r);
  else if (m.t === 'stop' && r.phase === 'race') finish(r);
  else if (m.t === 'lobby' && r.phase !== 'lobby') toLobby(r);
  else if (m.t === 'set') {
    if (['ru', 'kk'].includes(m.lang) && m.lang !== r.lang) { r.lang = m.lang; toPlayers(r, { t: 'lang', lang: r.lang }); }
    if (r.phase === 'lobby' || r.phase === 'results') {
      if (Object.hasOwn(TRACK, m.track)) r.track = m.track;
      if (Object.hasOwn(SENS, m.sens)) r.sens = m.sens;
    }
    r.dirty = true;
  } else if (m.t === 'kick') {
    for (const [tok, p] of r.players) if (p.id === m.id) {
      r.players.delete(tok); r.dirty = true;
      send(p.ws, { t: 'kicked' }); if (p.ws) p.ws.close();
    }
  }
}

wss.on('connection', (ws, req) => {
  let room = null, player = null, isHost = false;
  const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.host || '');
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', buf => {
    if (player) { ws.via = req.headers.host; ws.seen = now(); }
    let m; try { m = JSON.parse(buf); } catch { return; }
    if (!m || typeof m !== 'object') return;

    if (!room) {
      if (m.t === 'host') {
        const pass = access.check(m.k);
        if (!pass.ok) return send(ws, { t: 'denied', e: pass.e, contact: access.contact });
        // Одна ссылка - один экран одновременно. Обновить страницу в том же браузере можно всегда
        if (pass.id) for (const r of rooms.values()) if (r.pass === pass.id && r.host && r.host.readyState === 1 && r.key !== m.key) return send(ws, { t: 'denied', e: 'busy', contact: access.contact });
        const code = /^\d{4}$/.test(m.code) ? m.code : null, key = /^[0-9a-f]{24}$/.test(m.key) ? m.key : null;
        const old = code && rooms.get(code);
        // После перезапуска сервера экран восстанавливает ту же комнату с тем же QR
        room = old && old.key === key ? old : createRoom(code && key ? code : null, key);
        isHost = true; room.pass = pass.id;
        if (room.host && room.host !== ws) { send(room.host, { t: 'replaced' }); room.host.close(); }
        room.host = ws;
        send(ws, { t: 'hosted', code: room.code, key: room.key, link, version: VERSION, until: pass.until, canTest: local && !!onLoadTest });
        send(ws, roomMsg(room));
      } else if (m.t === 'join') {
        const r = rooms.get(String(m.room));
        if (!r) return send(ws, { t: 'err', e: 'noroom' });
        const token = /^[0-9a-f]{24}$/.test(m.token) ? m.token : null;
        let p = token && r.players.get(token);
        if (!p) {
          if (r.players.size >= MAX_PLAYERS) return send(ws, { t: 'err', e: 'full' });
          p = { id: r.nextId++, token: token || crypto.randomBytes(12).toString('hex'), pos: 0, speed: 0, place: 0, time: 0, racing: false, lv: 0, lvAt: 0, leftAt: 0, ws: null };
          p.color = COLORS[(p.id - 1) % COLORS.length];
          r.players.set(p.token, p);
        } else if (p.ws && p.ws !== ws) { const o = p.ws; p.ws = null; o.close(); }
        p.name = cleanName(m.name, r, p);
        p.car = Number.isInteger(m.car) && m.car >= 0 && m.car < 8 ? m.car : 0;
        if (COLORS[m.color]) p.color = COLORS[m.color];
        p.mic = !!m.mic; p.ws = ws;
        room = r; player = p; r.dirty = true;
        send(ws, youMsg(r, p));
      }
      return;
    }
    if (isHost) { if (room.host !== ws) return;
      if (m.t === 'bots' && local && onLoadTest) { room.bots = onLoadTest(room, !!m.on); room.dirty = true; } else hostMsg(room, m);
      return; }
    if (player.ws !== ws) return;
    if (m.t === 'lv' && Number.isFinite(m.v)) { player.lv = Math.max(0, Math.min(1, m.v)); player.lvAt = now(); }
    else if (m.t === 'mic') { player.mic = !!m.on; room.dirty = true; }
    else if (m.t === 'car' && Number.isInteger(m.car) && m.car >= 0 && m.car < 8) {
      if (player.racing && room.phase !== 'results') return;   // во время гонки машину не меняют
      player.car = m.car; if (COLORS[m.color]) player.color = COLORS[m.color];
      room.dirty = true; send(ws, youMsg(room, player));
    }
  });
  ws.on('close', () => {
    if (!room) return;
    if (isHost) { if (room.host === ws) room.host = null; }
    else if (player.ws === ws) { player.ws = null; player.lv = 0; player.leftAt = now(); room.dirty = true; }
  });
});

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false; ws.ping();
  }
}, 15000);

function setLink(state, urls, sure) {
  Object.assign(link, { managed: true, state, urls: urls || [], sure: sure || urls || [] });
  for (const r of rooms.values()) {
    send(r.host, { t: 'link', link });
    if (link.urls.length) toPlayers(r, { t: 'links', urls: link.sure.length ? link.sure : link.urls });
  }
}
module.exports = { server, setLink, useAssets: fn => { readAsset = fn; }, onLoadTest: fn => { onLoadTest = fn; }, link, VERSION,
  // сколько игроков прямо сейчас шлют данные через этот адрес
  playersVia: host => [...wss.clients].filter(w => w.via === host && now() - w.seen < 5000).length };
if (require.main === module) server.on('error', e => { console.error(e.message); process.exit(1); }).listen(PORT, () => console.log(`Экран игры: http://localhost:${PORT}`));
