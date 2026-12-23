// Проверка без людей: node bots.js <адрес> <код> [сколько]
const WebSocket = require('ws');
const [, , base = 'http://localhost:3000', room, n = '20'] = process.argv;
if (!room) { console.log('Пример: node bots.js https://моя-игра.onrender.com 1234 30'); process.exit(1); }
const names = ['Асылзат', 'Жасулан', 'Динара', 'Самурат', 'Алуа', 'Бека', 'Гүлнар', 'Олжас', 'Меруерт', 'Нұрлан', 'Айкөркем', 'Тимур'];
for (let i = 0; i < +n; i++) {
  const ws = new WebSocket(base.replace(/^http/, 'ws').replace(/\/$/, '') + '/ws');
  const power = 0.5 + Math.random() * 0.4;
  ws.on('open', () => {
    ws.send(JSON.stringify({ t: 'join', room, name: names[i % names.length], car: i % 8, mic: true }));
    setInterval(() => ws.readyState === 1 && ws.send(JSON.stringify({ t: 'lv', v: Math.max(0, Math.min(1, power + (Math.random() - 0.5) * 0.5)) })), 100);
  });
  ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'err') console.log('Ошибка:', m.e); });
  ws.on('error', e => console.log(e.message));
}
