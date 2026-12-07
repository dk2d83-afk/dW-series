/* dW_Calendar 웹 — 배경 테마 (Canvas) */
const THEMES = (() => {
  const LIST = [
    { id: 'light', name: '라이트' },
    { id: 'dark', name: '다크' },
    { id: 'black', name: '리얼블랙' },
    { id: 'spring', name: '봄 · 벚꽃' },
    { id: 'summer', name: '여름 · 파도' },
    { id: 'autumn', name: '가을 · 단풍' },
    { id: 'winter', name: '겨울 · 눈' },
    { id: 'xmas', name: '크리스마스' },
    { id: 'halloween', name: '할로윈' },
    { id: 'aurora', name: '오로라' },
    { id: 'galaxy', name: '은하수' },
  ];

  const cvs = document.getElementById('bg');
  const ctx = cvs.getContext('2d');
  let W = 0, H = 0, raf = 0, theme = 'light', parts = [], t0 = 0;

  function size() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    cvs.width = Math.floor(W * dpr); cvs.height = Math.floor(H * dpr);
    cvs.style.width = W + 'px'; cvs.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const rnd = (a, b) => a + Math.random() * (b - a);

  function seedBase() {
    const base = document.body.dataset.theme;
    const dark = ['dark', 'black', 'summer', 'winter', 'xmas', 'halloween', 'aurora', 'galaxy', 'autumn'].includes(base);
    const g = ctx.createLinearGradient(0, 0, W * .3, H);
    if (base === 'light') { g.addColorStop(0, '#eef3fb'); g.addColorStop(1, '#e7ecf6'); }
    else if (base === 'spring') { g.addColorStop(0, '#3a2030'); g.addColorStop(.45, '#8a4c66'); g.addColorStop(1, '#f3c6d4'); }
    else if (base === 'summer') { g.addColorStop(0, '#062a45'); g.addColorStop(.55, '#0c5178'); g.addColorStop(1, '#1e7fa8'); }
    else if (base === 'autumn') { g.addColorStop(0, '#2a1608'); g.addColorStop(.5, '#6b3510'); g.addColorStop(1, '#b96a1e'); }
    else if (base === 'winter') { g.addColorStop(0, '#0a1424'); g.addColorStop(.55, '#16314f'); g.addColorStop(1, '#3f6285'); }
    else if (base === 'xmas') { g.addColorStop(0, '#08131f'); g.addColorStop(.6, '#132a3a'); g.addColorStop(1, '#1d3a2b'); }
    else if (base === 'halloween') { g.addColorStop(0, '#150a1e'); g.addColorStop(.6, '#2c1230'); g.addColorStop(1, '#4b1a1a'); }
    else if (base === 'aurora') { g.addColorStop(0, '#03101a'); g.addColorStop(1, '#071b2c'); }
    else if (base === 'galaxy') { g.addColorStop(0, '#05060f'); g.addColorStop(1, '#0b0d1f'); }
    else { g.addColorStop(0, '#0b1018'); g.addColorStop(1, '#141c29'); }
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    return dark;
  }

  function build() {
    parts = [];
    const n = Math.round(Math.min(90, Math.max(36, W / 16)));
    for (let i = 0; i < n; i++) {
      const p = { x: rnd(0, W), y: rnd(0, H), s: rnd(.6, 1.4), ph: rnd(0, 6.28), a: rnd(.35, .95), vy: rnd(.2, .9), vx: rnd(-.35, .35) };
      if (theme === 'winter' || theme === 'xmas') { p.r = rnd(1, 3); p.vy = rnd(.3, 1.2); p.vx = rnd(-.4, .4); }
      else if (theme === 'spring') { p.r = rnd(4, 9); p.vy = rnd(.35, 1.1); p.vx = rnd(-.7, .7); p.rot = rnd(0, 6.28); p.vr = rnd(-.02, .02); }
      else if (theme === 'autumn') { p.r = rnd(5, 11); p.vy = rnd(.4, 1.2); p.vx = rnd(-.8, .8); p.rot = rnd(0, 6.28); p.vr = rnd(-.03, .03); p.hue = rnd(18, 44); }
      else if (theme === 'galaxy') { p.r = rnd(.4, 1.6); p.vy = 0; p.vx = 0; p.tw = rnd(0, 6.28); }
      else if (theme === 'aurora') { p.r = rnd(1, 2); p.vy = 0; p.vx = 0; p.tw = rnd(0, 6.28); }
      else if (theme === 'halloween') { p.r = rnd(3, 7); p.vy = rnd(-.5, -.1); p.vx = rnd(-.5, .5); p.ph = rnd(0, 6.28); }
      else if (theme === 'summer') { p.r = rnd(1, 3.4); p.vy = rnd(-.7, -.2); p.vx = rnd(-.2, .2); }
      parts.push(p);
    }
  }

  function drawSpring(ts) {
    for (const p of parts) {
      p.rot += p.vr;
      p.y += p.vy; p.x += p.vx + Math.sin((ts / 1000) + p.ph) * .5;
      if (p.y > H + 20) { p.y = -20; p.x = rnd(0, W); }
      if (p.x < -20) p.x = W + 10; if (p.x > W + 20) p.x = -10;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = `rgba(255,205,222,${p.a})`;
      ctx.beginPath(); ctx.ellipse(0, 0, p.r, p.r * .62, 0, 0, 6.283); ctx.fill();
      ctx.restore();
    }
  }

  function drawAutumn(ts) {
    for (const p of parts) {
      p.rot += p.vr;
      p.y += p.vy; p.x += p.vx + Math.sin((ts / 900) + p.ph) * .8;
      if (p.y > H + 20) { p.y = -20; p.x = rnd(0, W); }
      if (p.x < -20) p.x = W + 10; if (p.x > W + 20) p.x = -10;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = `hsla(${p.hue}, 85%, 58%, ${p.a})`;
      ctx.beginPath();
      ctx.moveTo(0, -p.r); ctx.quadraticCurveTo(p.r, 0, 0, p.r); ctx.quadraticCurveTo(-p.r, 0, 0, -p.r);
      ctx.fill(); ctx.restore();
    }
  }

  function drawSnow(ts, warm) {
    for (const p of parts) {
      p.y += p.vy; p.x += p.vx + Math.sin((ts / 1400) + p.ph) * .35;
      if (p.y > H + 8) { p.y = -8; p.x = rnd(0, W); }
      if (p.x < -10) p.x = W + 5; if (p.x > W + 10) p.x = -5;
      ctx.fillStyle = `rgba(255,255,255,${p.a * .9})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill();
      if (warm && p.r > 2.4) {
        ctx.fillStyle = `hsla(${(p.ph * 57) % 360},90%,65%,${p.a * .5})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 2.4, 0, 6.283); ctx.fill();
      }
    }
  }

  function drawSummer(ts) {
    const t = ts / 1000;
    for (let layer = 0; layer < 3; layer++) {
      const amp = 16 + layer * 12, len = 260 + layer * 120, off = H * (.62 + layer * .1);
      ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 8) {
        const y = off + Math.sin((x / len) + t * (.35 + layer * .12) + layer) * amp;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W, H); ctx.closePath();
      ctx.fillStyle = `rgba(120,215,255,${.10 + layer * .05})`; ctx.fill();
    }
    for (const p of parts) {
      p.y += p.vy; p.x += p.vx + Math.sin(t + p.ph) * .3;
      if (p.y < -10) { p.y = H + 10; p.x = rnd(0, W); }
      ctx.strokeStyle = `rgba(200,240,255,${p.a * .55})`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 2.2, 0, 6.283); ctx.stroke();
    }
  }

  function drawHalloween(ts) {
    const t = ts / 1000;
    const g = ctx.createRadialGradient(W * .72, H * .16, 10, W * .72, H * .16, H * .38);
    g.addColorStop(0, 'rgba(255,190,90,.20)'); g.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (const p of parts) {
      p.y += p.vy; p.x += p.vx + Math.sin(t * 1.4 + p.ph) * .8;
      if (p.y < -30) { p.y = H + 20; p.x = rnd(0, W); }
      const f = Math.abs(Math.sin(t * 7 + p.ph));
      ctx.fillStyle = `rgba(30,10,30,${.55 * p.a})`;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.r * 1.9, p.r * (0.5 + f * 0.5), Math.sin(t + p.ph) * .3, 0, 6.283);
      ctx.fill();
    }
  }

  function drawAurora(ts) {
    const t = ts / 1000;
    const cols = ['rgba(56,232,200,.16)', 'rgba(143,123,255,.15)', 'rgba(56,160,255,.12)'];
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 10) {
        const y = H * .30 + Math.sin(x / 300 + t * .35 + i * 1.7) * 90 + Math.sin(x / 90 + t * .8) * 22 + i * 34;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W, H); ctx.closePath(); ctx.fillStyle = cols[i]; ctx.fill();
    }
    for (const p of parts) {
      const tw = .4 + .6 * Math.abs(Math.sin(t * 2 + p.tw));
      ctx.fillStyle = `rgba(220,255,250,${p.a * tw})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill();
    }
  }

  function drawGalaxy(ts) {
    const t = ts / 1000;
    const g = ctx.createRadialGradient(W * .3, H * .68, 20, W * .3, H * .68, Math.max(W, H) * .7);
    g.addColorStop(0, 'rgba(120,90,255,.20)'); g.addColorStop(.5, 'rgba(60,120,220,.10)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (const p of parts) {
      const tw = .35 + .65 * Math.abs(Math.sin(t * 1.5 + p.tw));
      ctx.fillStyle = `rgba(255,255,255,${p.a * tw})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill();
    }
  }

  function loop(ts) {
    raf = requestAnimationFrame(loop);
    if (!t0) t0 = ts;
    seedBase();
    if (theme === 'light' || theme === 'dark' || theme === 'black') {
      // 정적인 은은한 빛무리
      const g = ctx.createRadialGradient(W * .78, -H * .1, 10, W * .78, -H * .1, H * .9);
      g.addColorStop(0, theme === 'light' ? 'rgba(47,107,255,.10)' : 'rgba(80,140,255,.16)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      return;                  // 애니메이션 없음 — 다음 프레임도 같은 그림
    }
    if (theme === 'spring') drawSpring(ts);
    else if (theme === 'autumn') drawAutumn(ts);
    else if (theme === 'winter') drawSnow(ts, false);
    else if (theme === 'xmas') drawSnow(ts, true);
    else if (theme === 'summer') drawSummer(ts);
    else if (theme === 'halloween') drawHalloween(ts);
    else if (theme === 'aurora') drawAurora(ts);
    else if (theme === 'galaxy') drawGalaxy(ts);
  }

  function apply(id) {
    theme = LIST.some((t) => t.id === id) ? id : 'light';
    document.body.dataset.theme = theme;
    cancelAnimationFrame(raf); t0 = 0;
    size(); build();
    raf = requestAnimationFrame(loop);
  }

  window.addEventListener('resize', () => { size(); build(); });
  return { LIST, apply, get current() { return theme; } };
})();
