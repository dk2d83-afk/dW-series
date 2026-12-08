'use strict';
// 배포된 중계 서버에 실제로 붙어 보는 확인 스크립트
//   node scripts/live_smoke.js https://dw-bluetalk-relay.onrender.com
//
// 방 하나를 임시로 만들어(이름에 시각이 들어감) 글이 오가는지, 모두에게 삭제가 퍼지는지,
// 파일을 올리고 그대로 내려받아 SHA-256 이 맞는지 확인한 뒤 스스로 정리합니다.

const crypto = require('crypto');
const { WebSocket } = require('ws');

const BASE = (process.argv[2] || 'https://dw-bluetalk-relay.onrender.com').replace(/\/+$/, '');
const WS_BASE = BASE.replace(/^http/, 'ws');
const ROOM = 'smoke-' + Date.now().toString(36);
const PASS = 'test-' + crypto.randomBytes(3).toString('hex');

function join(room, pass, nick) {
  const url = WS_BASE + '/ws?room=' + encodeURIComponent(room) + '&pass=' + encodeURIComponent(pass) + '&nick=' + encodeURIComponent(nick);
  const ws = new WebSocket(url);
  const box = { ws, msgs: [], welcome: null, waiters: [] };
  ws.on('message', (d) => {
    let m;
    try { m = JSON.parse(d.toString()); } catch (_) { return; }
    if (m.t === 'welcome') box.welcome = m;
    box.msgs.push(m);
    box.waiters = box.waiters.filter((w) => {
      if (w.pred(m)) { w.resolve(m); return false; }
      return true;
    });
  });
  box.wait = (pred, ms) => new Promise((resolve, reject) => {
    const found = box.msgs.find(pred);
    if (found) return resolve(found);
    const w = { pred, resolve };
    box.waiters.push(w);
    setTimeout(() => reject(new Error('시간 초과: ' + pred)), ms || 20000);
  });
  box.ready = () => (box.welcome ? Promise.resolve(box.welcome) : box.wait((m) => m.t === 'welcome', 30000));
  box.close = () => new Promise((r) => { ws.once('close', r); ws.close(); });
  return box;
}

function check(name, ok, extra) {
  console.log((ok ? '  OK  ' : ' FAIL ') + name + (extra ? ' — ' + extra : ''));
  if (!ok) process.exitCode = 1;
}

(async () => {
  console.log('서버: ' + BASE);
  const t0 = Date.now();
  const health = await (await fetch(BASE + '/health')).json();
  console.log('health: ' + JSON.stringify(health) + ' (' + (Date.now() - t0) + 'ms)');
  check('health ok', health.ok === true && health.app === 'dW_Bluetalk');

  const a = join(ROOM, PASS, '확인1');
  const wa = await a.ready();
  check('방 만들기', wa.roomCreated === true, 'room=' + ROOM);

  const b = join(ROOM, PASS, '확인2');
  const wb = await b.ready();
  check('같은 비밀번호로 입장', wb.roomCreated === false && wb.room === ROOM);

  a.ws.send(JSON.stringify({ t: 'say', text: '안녕하세요 — 실제 서버 확인' }));
  const m = await b.wait((x) => x.t === 'msg' && x.text === '안녕하세요 — 실제 서버 확인');
  check('글 중계', m.nick === '확인1');

  b.ws.send(JSON.stringify({ t: 'del', id: m.id }));
  const d = await a.wait((x) => x.t === 'del' && x.id === m.id);
  check('모두에게 삭제 전파', d.by === '확인2');

  const buf = crypto.randomBytes(2 * 1024 * 1024 + 77);
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  const up = await fetch(BASE + '/f?t=' + wa.token + '&name=' + encodeURIComponent('확인용 파일.zip'), {
    method: 'POST', body: buf, headers: { 'Content-Type': 'application/zip', 'X-Sha256': sha },
  });
  const upj = await up.json();
  check('파일 올리기(2MB)', up.status === 200 && upj.ok === true, 'id=' + (upj.file && upj.file.id));

  const down = await fetch(BASE + '/f/' + upj.file.id + '?t=' + wa.token + '&dl=1');
  const got = Buffer.from(await down.arrayBuffer());
  const gotSha = crypto.createHash('sha256').update(got).digest('hex');
  check('파일 내려받기(무결성)', down.status === 200 && got.length === buf.length && gotSha === sha,
    got.length + ' bytes');

  a.ws.send(JSON.stringify({ t: 'say', file: { id: upj.file.id }, text: '' }));
  const fm = await b.wait((x) => x.t === 'msg' && x.kind === 'file');
  check('파일 말풍선', fm.file.name === '확인용 파일.zip');
  a.ws.send(JSON.stringify({ t: 'del', id: fm.id }));
  await b.wait((x) => x.t === 'del' && x.id === fm.id);
  const gone = await fetch(BASE + '/f/' + upj.file.id + '?t=' + wa.token);
  check('삭제한 파일은 서버에서도 사라짐', gone.status === 404);

  const badStatus = await new Promise((resolve) => {
    const bad = new WebSocket(WS_BASE + '/ws?room=' + encodeURIComponent(ROOM)
      + '&pass=' + encodeURIComponent('wrong') + '&nick=x');
    bad.on('unexpected-response', (req, res) => resolve(res.statusCode));
    bad.on('open', () => { bad.close(); resolve(200); });
    bad.on('error', () => resolve(0));
    setTimeout(() => resolve(-1), 8000);
  });
  check('틀린 비밀번호 거절', badStatus === 403, 'HTTP ' + badStatus);

  await a.close();
  await b.close();
  console.log(process.exitCode ? '실패한 항목이 있습니다.' : '모두 통과');
})().catch((e) => {
  console.error('확인 중 오류: ' + e.message);
  process.exit(1);
});
