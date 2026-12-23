/* Восемь машинок, рисованных кодом. Все смотрят вправо, холст 120×64. */
(function () {
  const K = '#15161a', G = '#cfe9f5';
  const w = (x, r = 10, y = 52) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${K}"/><circle cx="${x}" cy="${y}" r="${r * .42}" fill="#fff"/>`;
  const S = `stroke="${K}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
  const draw = [
    // болид
    c => `<path d="M6 24h12v18H6z" fill="${K}"/><path d="M10 48V38l26-4 12-10h16l8 10 40 8v6z" fill="${c}" ${S}/><path d="M48 33l6-7h8l5 7z" fill="${G}" ${S}/><path d="M100 50h16" ${S}/>${w(28, 11)}${w(90, 11)}`,
    // джип
    c => `<path d="M12 46V28h22l8-16h34l10 16h22v18z" fill="${c}" ${S}/><path d="M42 27l6-10h10v10zM63 27V17h10l6 10z" fill="${G}" ${S}/><path d="M8 24v18" ${S}/><path d="M103 33h5" stroke="#ffd60a" stroke-width="5"/>${w(32, 12, 50)}${w(88, 12, 50)}`,
    // автобус
    c => `<rect x="6" y="10" width="108" height="40" rx="7" fill="${c}" ${S}/><path d="M14 18h16v13H14zM35 18h16v13H35zM56 18h16v13H56z" fill="${G}" ${S}/><path d="M96 18h17v16H96z" fill="${G}" ${S}/><path d="M78 18h12v31H78z" fill="#fff" ${S}/>${w(28, 9)}${w(94, 9)}`,
    // ракета
    c => `<path d="M22 32L4 22l8 10-8 10z" fill="#ff8a00" ${S}/><path d="M22 20L14 6h20l14 12zM22 44l-8 14h20l14-12z" fill="${c}" ${S}/><path d="M20 18h58c18 0 32 8 38 14-6 6-20 14-38 14H20z" fill="#fff" ${S}/><path d="M88 19c12 2 22 8 28 13-6 5-16 11-28 13z" fill="${c}" ${S}/><circle cx="66" cy="32" r="8" fill="${G}" ${S}/>`,
    // грузовик
    c => `<rect x="4" y="8" width="68" height="38" rx="3" fill="#fff" ${S}/><path d="M4 26h68" stroke="${c}" stroke-width="9"/><path d="M76 46V16h20l16 16v14z" fill="${c}" ${S}/><path d="M84 31v-8h10l8 8z" fill="${G}" ${S}/><path d="M4 48h108" ${S}/>${w(22, 9)}${w(44, 9)}${w(94, 9)}`,
    // летающая тарелка
    c => `<path d="M38 30c0-26 44-26 44 0z" fill="${G}" ${S}/><circle cx="60" cy="22" r="7" fill="#7ed957"/><path d="M57 21h1M63 21h1" ${S}/><ellipse cx="60" cy="36" rx="54" ry="13" fill="${c}" ${S}/><g fill="#ffd60a"><circle cx="24" cy="37" r="4"/><circle cx="48" cy="41" r="4"/><circle cx="72" cy="41" r="4"/><circle cx="96" cy="37" r="4"/></g><path d="M42 54l-4 7M60 55v7M78 54l4 7" ${S}/>`,
    // тапок на колёсах
    c => `<path d="M6 46c0-12 6-16 18-15 14 1 22 4 34 3 24-3 50-4 54 6 1 4-1 6-6 6z" fill="#fff" ${S}/><path d="M50 40c4-20 22-28 40-22 14 5 22 14 24 24-20 4-44 4-64-2z" fill="${c}" ${S}/><path d="M66 24l20 12M84 20L70 38" stroke="#fff" stroke-width="4" stroke-linecap="round"/>${w(26, 9)}${w(92, 9)}`,
    // ванна
    c => `<g fill="#fff" ${S}><circle cx="34" cy="17" r="9"/><circle cx="52" cy="13" r="10"/><circle cx="70" cy="17" r="9"/></g><path d="M8 24h104c0 14-8 22-20 22H28C16 46 8 38 8 24z" fill="${c}" ${S}/><path d="M4 23h112" stroke="${K}" stroke-width="6" stroke-linecap="round"/><path d="M102 22V8h-12v6" fill="none" ${S}/>${w(34, 9)}${w(86, 9)}`
  ];
  const svg = (i, color) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 64" width="240" height="128">${draw[i](color)}</svg>`;
  // Для тёмного экрана: та же машинка со светлым контуром
  const glow = (i, color) => { const d = draw[i](color); return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -3.2 132 70.4" width="264" height="141"><style>.o *{stroke:#eef0ff;stroke-width:9;stroke-linejoin:round;stroke-linecap:round}</style><g class="o">${d}</g>${d}</svg>`; };
  window.VEHICLES = { colors: ['#e5261f', '#ff8a00', '#ffd021', '#7ac70c', '#12a150', '#00b8c4', '#1f7ae0', '#3b3fd9', '#8b3fd9', '#ff4fa3', '#8a5a33', '#f4f5fa'], count: draw.length, svg, glow: (i, c) => 'data:image/svg+xml,' + encodeURIComponent(glow(i, c)), url: (i, c) => 'data:image/svg+xml,' + encodeURIComponent(svg(i, c)) };
})();
