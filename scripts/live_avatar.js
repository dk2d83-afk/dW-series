'use strict';
// dW_Bluetalk v1.0.3 — 배포 서버에서 프로필(색·사진)이 실제로 오가는지 확인
//
//   node scripts/live_avatar.js https://dw-bluetalk-relay.onrender.com
//
// 확인: 색 아바타가 welcome·글·접속 인원에 실리는지 · 사진을 올려 프로필로 알리면 다른 사람에게
//      prof 가 가는지 · 그 사진을 방 사람은 받고 다른 방은 못 받는지 · 예전 앱(av 없음)과도 글이 오가는지.

const { WebSocket } = require('ws');

const BASE = (process.argv[2] || 'https://dw-bluetalk-relay.onrender.com').replace(/\/$/, '');
const WSURL = BASE.replace('http', 'ws');
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64');

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  OK  ' + name + (detail ? ' — ' + detail : '')); }
  else { fail++; console.log(' FAIL ' + name + (detail ? ' — ' + detail : '')); }
}

function join(room, nick, av) {
  const url = WSURL + '/ws?room=' + encodeURIComponent(room) + '&pass=' + encodeURIComponent('pw-' + room)
    + '&nick=' + encodeURIComponent(nick) + '&v=1.0.3' + (av ? '&av=' + encodeURIComponent(av) : '');
  const ws = new WebSocket(url);
  const box = { ws, msgs: [], welcome: null, waiters: [] };
  ws.on('message', (d) => {
    let m; try { m = JSON.parse(d.toString()); } catch (_) { return; }
    if (m.t === 'welcome') box.welcome = m;
    box.msgs.push(m);
    for (const w of [...box.waiters]) if (w.pred(m)) { box.waiters.splice(box.waiters.indexOf(w), 1); w.resolve(m); }
  });
  box.wait = (pred, ms) => {
    const found = box.msgs.find(pred);
    if (found) return Promise.resolve(found);
    return new Promise((res, rej) => {
      const w = { pred, resolve: res };
      box.waiters.push(w);
      setTimeout(() => rej(new Error('시간 초과')), ms || 15000);
    });
  };
  box.ready = () => (box.welcome ? Promise.resolve(box.welcome) : box.wait(m => m.t === 'welcome', 30000));
  box.close = () => new Promise(r => { ws.once('close', r); ws.close(); });
  return box;
}

(async () => {
  console.log('서버: ' + BASE);
  const health = await (await fetch(BASE + '/health')).json();
  ok('서버가 v1.0.3', health.version === '1.0.3', health.version + ' · maxFileMB=' + health.maxFileMB);
  ok('프로필 기능 알림', Array.isArray(health.features) && health.features.includes('avatar'));
  ok('한 파일 500MB', health.maxFileMB === 500, String(health.maxFileMB));

  const room = 'live-av-' + Date.now().toString(36);
  const a = join(room, '가', 'c3');
  const wa = await a.ready();
  ok('색 아바타가 welcome 에', wa.me.av === 'c3', wa.me.av);
  const b = join(room, '나');
  const wb = await b.ready();
  ok('예전 앱(av 없음)도 입장', wb.me.av === '', JSON.stringify(wb.me.av));

  a.ws.send(JSON.stringify({ t: 'say', text: '색 프로필 글' }));
  const m1 = await b.wait(x => x.t === 'msg' && x.text === '색 프로필 글');
  ok('글에 아바타가 함께', m1.av === 'c3', m1.av);

  const up = await fetch(BASE + '/a?t=' + wa.token, {
    method: 'POST', body: PNG, headers: { 'Content-Type': 'image/png' },
  });
  const ub = await up.json();
  ok('프로필 사진 올리기', up.status === 200 && /^a[0-9a-f]{24}$/.test(ub.avatar || ''), ub.avatar || JSON.stringify(ub));

  a.ws.send(JSON.stringify({ t: 'profile', av: ub.avatar }));
  const prof = await b.wait(x => x.t === 'prof' && x.av === ub.avatar);
  ok('프로필 바뀜을 방 사람에게', prof.cid === wa.me.id);

  a.ws.send(JSON.stringify({ t: 'say', text: '사진 프로필 글' }));
  const m2 = await b.wait(x => x.t === 'msg' && x.text === '사진 프로필 글');
  ok('사진 프로필이 글에', m2.av === ub.avatar);

  const mine = await fetch(BASE + '/a/' + ub.avatar.slice(1) + '?t=' + wb.token);
  ok('방 사람은 사진을 받음', mine.status === 200 && mine.headers.get('content-type') === 'image/png',
    String(mine.status));

  const other = join('live-av-other-' + Date.now().toString(36), '남');
  const wo = await other.ready();
  const cross = await fetch(BASE + '/a/' + ub.avatar.slice(1) + '?t=' + wo.token);
  ok('다른 방은 못 받음', cross.status === 404, String(cross.status));
  const noToken = await fetch(BASE + '/a/' + ub.avatar.slice(1));
  ok('토큰 없으면 안 됨', noToken.status === 401, String(noToken.status));

  await a.close(); await b.close(); await other.close();
  console.log('\n통과 ' + pass + ' · 실패 ' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('확인 중 오류:', e.message); process.exit(1); });
