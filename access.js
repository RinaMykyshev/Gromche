'use strict';
// Доступ по личным ссылкам. Включается, только если на сервере задан ADMIN_PASSWORD; без него игра открыта всем.
// Ссылка подписана, поэтому базы данных нет: сервер проверяет подпись и срок.
const crypto = require('crypto');
const PASSWORD = process.env.ADMIN_PASSWORD || '';
const on = PASSWORD.length > 0;
const short = on && PASSWORD.length < 10;   // игра закрыта, а страница продавца объяснит, что исправить
const secret = on ? crypto.scryptSync(PASSWORD, 'gromche-links-v1', 32) : null;
const revoked = new Set((process.env.REVOKED || '').split(/[\s,]+/).filter(Boolean));
const sign = s => crypto.createHmac('sha256', secret).update(s).digest('base64url').slice(0, 22);
const same = (a, b) => { const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest(); return crypto.timingSafeEqual(x, y); };

function issue(name, until) {
  const id = crypto.randomBytes(4).toString('hex');
  const body = Buffer.from(JSON.stringify({ i: id, n: name, e: Math.floor(until / 1000) })).toString('base64url');
  return { id, token: `${body}.${sign(body)}` };
}
function check(token) {
  if (!on) return { ok: true, id: null };
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig || !same(sig, sign(body))) return { ok: false, e: 'nokey' };
  let d; try { d = JSON.parse(Buffer.from(body, 'base64url')); } catch { return { ok: false, e: 'nokey' }; }
  if (revoked.has(d.i)) return { ok: false, e: 'revoked' };
  if (d.e * 1000 < Date.now()) return { ok: false, e: 'expired' };
  return { ok: true, id: d.i, name: d.n, until: d.e * 1000 };
}

const tries = new Map();   // адрес -> { n, t }
setInterval(() => { for (const [k, v] of tries) if (Date.now() - v.t > 600000) tries.delete(k); }, 60000).unref();
function handle(req, res) {
  const reply = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
  if (!on) return reply(404, { e: 'off' });
  if (short) return reply(403, { e: 'short' });
  if (req.method !== 'POST') return reply(405, { e: 'method' });
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim();
  const f = tries.get(ip); if (f && f.n >= 8 && Date.now() - f.t < 600000) return reply(429, { e: 'wait' });
  let s = '';
  req.on('data', d => { s += d; if (s.length > 2000) req.destroy(); });
  req.on('end', () => {
    let m; try { m = JSON.parse(s); } catch { return reply(400, { e: 'bad' }); }
    if (!m || !same(m.password, PASSWORD)) { tries.set(ip, { n: (f?.n || 0) + 1, t: Date.now() }); return reply(403, { e: 'password' }); }
    tries.delete(ip);
    if (m.check) return reply(200, { ok: true });
    const name = Array.from(String(m.name || '').replace(/[\p{C}\s]+/gu, ' ').trim()).slice(0, 40).join('');
    const until = Number(m.until);
    if (!name || !(until > Date.now()) || until > Date.now() + 3 * 366 * 864e5) return reply(400, { e: 'bad' });
    reply(200, { ...issue(name, until), name, until });
  });
}
module.exports = { on, check, handle, contact: (process.env.CONTACT || '').replace(/\D/g, '') };
