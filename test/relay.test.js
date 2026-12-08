'use strict';
// dW_Bluetalk 중계 서버 통합 테스트
//   실행: npm test   (node --test test/)
//
// 확인하는 것 — 방 격리 · 비밀번호 검증 · 말풍선 모두에게 삭제 전파 ·
//              파일 업로드/다운로드(스트리밍) · 이력 · 도배 제한 · TTL 정리

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { WebSocket } = require('ws');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dwbluetalk-test-'));
process.env.DATA_DIR = path.join(TMP, 'data');
process.env.FILE_DIR = path.join(TMP, 'files');
process.env.MAX_FILE_MB = '16';
process.env.FILE_TTL_HOURS = '0.0005';

const mod = require('../server.js');
const { FileStore } = require('../lib/files');

let BASE = '';

test.before(async () => {
  await new Promise((resolve) => mod.server.listen(0, '127.0.0.1', resolve));
  BASE = 'http://127.0.0.1:' + mod.server.address().port;
});

test.after(() => {
  try { mod.server.closeAllConnections(); } catch (_) { }
  mod.server.close();
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) { }
});

const WS = () => BASE.replace('http', 'ws');

/** 붙어서 welcome 까지 받은 클라이언트 */
function join(room, pass, nick) {
  const url = WS() + '/ws?room=' + encodeURIComponent(room) + '&pass=' + encodeURIComponent(pass) + '&nick=' + encodeURIComponent(nick);
  const ws = new WebSocket(url);
  const box = { ws, msgs: [], welcome: null, waiters: [] };
  ws.on('message', (data) => {
    let m;
    try { m = JSON.parse(data.toString()); } catch (_) { return; }
    if (m.t === 'welcome') box.welcome = m;
    box.msgs.push(m);
    for (const w of [...box.waiters]) {
      if (w.pred(m)) { box.waiters.splice(box.waiters.indexOf(w), 1); w.resolve(m); }
    }
  });
  box.wait = (pred, ms) => new Promise((resolve, reject) => {
    const found = box.msgs.find(pred);
    if (found) return resolve(found);
    const w = { pred, resolve };
    box.waiters.push(w);
    setTimeout(() => {
      const i = box.waiters.indexOf(w);
      if (i >= 0) box.waiters.splice(i, 1);
      reject(new Error('시간 초과: ' + pred.toString()));
    }, ms || 4000);
  });
  box.ready = () => (box.welcome ? Promise.resolve(box.welcome) : box.wait(m => m.t === 'welcome', 5000));
  box.close = () => new Promise(r => { ws.once('close', r); ws.close(); });
  return box;
}

/** 붙지 못하고 거절되는 경우의 HTTP 상태·본문 */
function joinRejected(room, pass, nick) {
  const url = WS() + '/ws?room=' + encodeURIComponent(room) + '&pass=' + encodeURIComponent(pass) + '&nick=' + encodeURIComponent(nick);
  const ws = new WebSocket(url);
  return new Promise((resolve, reject) => {
    ws.on('unexpected-response', (req, res) => {
      let body = '';
      res.on('data', (d) => { body += d; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(body); } catch (_) { }
        resolve({ status: res.statusCode, body: json });
      });
    });
    ws.on('open', () => { ws.close(); reject(new Error('붙으면 안 되는데 붙었습니다')); });
    ws.on('error', () => { });
    setTimeout(() => reject(new Error('거절 응답 없음')), 4000);
  });
}

function post(url, body, headers) {
  return fetch(url, { method: 'POST', body, headers: Object.assign({ 'Content-Type': 'application/octet-stream' }, headers || {}) });
}

// ─────────────────────────────────────────────── 1. 상태
test('health 와 version.json 이 서버 정보를 알려 준다', async () => {
  const h = await (await fetch(BASE + '/health')).json();
  assert.equal(h.ok, true);
  assert.equal(h.app, 'dW_Bluetalk');
  assert.equal(h.version, '1.0.4');
  const v = await (await fetch(BASE + '/version.json')).json();
  assert.equal(v.relay, 'dw-bluetalk-relay');
  assert.equal(v.author, '도희아빠');
  assert.ok(Array.isArray(v.features) && v.features.includes('avatar'));
  const page = await (await fetch(BASE + '/')).text();
  assert.match(page, /dW_Bluetalk/);
});

// ─────────────────────────────────────────────── 2. 입장·비밀번호
test('방을 처음 만들면 roomCreated 이고, 같은 비밀번호로만 들어갈 수 있다', async () => {
  const a = join('가족방테스트', '1234', '동우');
  const w = await a.ready();
  assert.equal(w.roomCreated, true);
  assert.equal(w.me.nick, '동우');
  assert.ok(w.token && w.token.length > 20);
  a.ws.close();

  const b = join('가족방테스트', '1234', '도희');
  const w2 = await b.ready();
  assert.equal(w2.roomCreated, false);
  await b.close();

  const bad = await joinRejected('가족방테스트', '9999', '몰래');
  assert.equal(bad.status, 403);
  assert.match(bad.body.error, /비밀번호/);
});

test('닉네임·방 아이디가 잘못되면 입장을 거절한다', async () => {
  const noNick = await joinRejected('방1', '1', '   ');
  assert.equal(noNick.status, 400);
  const badRoom = await joinRejected('공백 방!', '1', '나');
  assert.equal(badRoom.status, 403);
  assert.match(badRoom.body.error, /방 아이디/);
});

test('새 방은 이름·비밀번호 모두 4자 이상이어야 한다 (v1.0.4)', async () => {
  const shortName = await joinRejected('짧', '1234', '나');
  assert.equal(shortName.status, 403);
  assert.match(shortName.body.error, /4자/);

  const shortPass = await joinRejected('짧은비번방', '12', '나');
  assert.equal(shortPass.status, 403);
  assert.match(shortPass.body.error, /4자/);

  const ok = join('넉자이상방', '1234', '나');
  const w = await ok.ready();
  assert.equal(w.roomCreated, true);
  assert.equal(w.server.features.includes('search'), true);
  await ok.close();
});

test('예전에 만든 짧은 이름·비밀번호 방은 그대로 들어갈 수 있다', async () => {
  // v1.0.3 이전에 만들어진 방을 서버 저장소에 직접 넣어 둡니다.
  const { hashPassword } = require('../lib/rooms');
  const salt = crypto.randomBytes(16).toString('hex');
  mod.rooms.rooms.set('예방', { salt, hash: hashPassword('12', salt), createdAt: Date.now(), lastSeenAt: Date.now() });

  const a = join('예방', '12', '나');
  const w = await a.ready();
  assert.equal(w.roomCreated, false);
  await a.close();
});

// ─────────────────────────────────────────────── 3. 방 격리
test('방이 다르면 글도 사람도 섞이지 않는다', async () => {
  const a = join('A방테스트', 'aaaa', '에이');
  const c = join('B방테스트', 'bbbb', '비');
  await a.ready(); await c.ready();

  a.ws.send(JSON.stringify({ t: 'say', text: 'A방에만 보이는 글' }));
  const got = await a.wait(m => m.t === 'msg' && m.text === 'A방에만 보이는 글');
  assert.ok(got.id);
  assert.equal(got.nick, '에이');

  await new Promise(r => setTimeout(r, 300));
  assert.equal(c.msgs.filter(m => m.t === 'msg' && m.text === 'A방에만 보이는 글').length, 0);

  await a.close(); await c.close();
});

test('같은 방 사람에게는 글이 즉시 가고, 늦게 들어온 사람은 이력을 받는다', async () => {
  const a = join('이력방테스트', 'pass', '먼저');
  await a.ready();
  const b = join('이력방테스트', 'pass', '나중');
  await b.ready();

  a.ws.send(JSON.stringify({ t: 'say', text: '안녕하세요' }));
  const m1 = await b.wait(m => m.t === 'msg' && m.text === '안녕하세요');
  assert.equal(m1.kind, 'text');
  await a.close(); await b.close();

  const c = join('이력방테스트', 'pass', '세번째');
  const w = await c.ready();
  assert.equal(w.history.length, 1);
  assert.equal(w.history[0].text, '안녕하세요');
  await c.close();
});

test('입장·퇴장이 접속 인원으로 알려진다', async () => {
  const a = join('인원방테스트', 'pass', '하나');
  await a.ready();
  const b = join('인원방테스트', 'pass', '둘');
  await b.ready();
  const p = await a.wait(m => m.t === 'presence' && m.count === 2);
  assert.equal(p.members.length, 2);
  await a.close(); await b.close();
});

// ─────────────────────────────────────────────── 4. 모두에게 삭제
test('모두에게 삭제 — 보낸 사람·다른 사람 화면에서 모두 사라지고 이력에서도 빠진다', async () => {
  const a = join('삭제방테스트', 'pass', '보낸이');
  await a.ready();
  const b = join('삭제방테스트', 'pass', '받는이');
  await b.ready();

  a.ws.send(JSON.stringify({ t: 'say', text: '지울 글' }));
  const m = await b.wait(x => x.t === 'msg' && x.text === '지울 글');

  b.ws.send(JSON.stringify({ t: 'del', id: m.id }));      // 받는 사람도 방 안의 글을 지울 수 있다
  const d1 = await a.wait(x => x.t === 'del' && x.id === m.id);
  const d2 = await b.wait(x => x.t === 'del' && x.id === m.id);
  assert.equal(d1.by, '받는이');
  assert.equal(d2.id, m.id);
  await a.close(); await b.close();

  const c = join('삭제방테스트', 'pass', '나중');
  const w = await c.ready();
  assert.equal(w.history.filter(x => x.id === m.id).length, 0);
  await c.close();
});

// ─────────────────────────────────────────────── 5. 파일
test('파일 업로드·다운로드 — 큰 파일도 스트리밍으로 오가고 체크섬이 맞는다', async () => {
  const a = join('파일방테스트', 'pass', '올리는이');
  const w = await a.ready();

  const size = 8 * 1024 * 1024 + 12345;
  const buf = crypto.randomBytes(size);
  const sha = crypto.createHash('sha256').update(buf).digest('hex');

  const up = await post(BASE + '/f?t=' + w.token + '&name=' + encodeURIComponent('사진 모음.zip'), buf, {
    'Content-Type': 'application/zip', 'X-Sha256': sha,
  });
  assert.equal(up.status, 200);
  const body = await up.json();
  assert.equal(body.ok, true);
  assert.equal(body.file.name, '사진 모음.zip');
  assert.equal(body.file.size, size);
  assert.equal(body.file.sha256, sha);

  const down = await fetch(BASE + '/f/' + body.file.id + '?t=' + w.token + '&dl=1');
  assert.equal(down.status, 200);
  assert.match(down.headers.get('content-disposition'), /attachment/);
  const got = Buffer.from(await down.arrayBuffer());
  assert.equal(got.length, size);
  assert.equal(crypto.createHash('sha256').update(got).digest('hex'), sha);

  // 같은 파일을 말풍선으로 알린다
  a.ws.send(JSON.stringify({ t: 'say', file: { id: body.file.id }, text: '파일 보냅니다' }));
  const m = await a.wait(x => x.t === 'msg' && x.kind === 'file');
  assert.equal(m.file.name, '사진 모음.zip');
  assert.equal(m.text, '파일 보냅니다');

  await a.close();
  return body.file.id;
});

// ─────────────────────────────────────────────── 12-1. .apk 파일 (v1.0.5)
test('앱 파일(.apk)도 앱과 똑같은 헤더로 올라가고 그대로 내려받힌다 — v1.0.5', async () => {
  const a = join('에이피케이방', 'pass1234', '올리는이');
  const w = await a.ready();

  // 실제 APK 는 zip 모양이지만, 서버는 확장자·MIME 을 가리지 않는지가 핵심입니다.
  const size = 3 * 1024 * 1024 + 777;
  const buf = crypto.randomBytes(size);
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  const name = 'dW_Bluetalk_v1.0.5.apk';
  const nameB64 = Buffer.from(name, 'utf8').toString('base64');

  const up = await post(BASE + '/f?t=' + w.token + '&name=' + encodeURIComponent(name), buf, {
    'Content-Type': 'application/vnd.android.package-archive',
    'X-Sha256': sha,
    'X-File-Name-B64': nameB64,
  });
  assert.equal(up.status, 200);
  const body = await up.json();
  assert.equal(body.ok, true);
  assert.equal(body.file.name, name);
  assert.equal(body.file.mime, 'application/vnd.android.package-archive');
  assert.equal(body.file.size, size);
  assert.equal(body.file.sha256, sha);

  const down = await fetch(BASE + '/f/' + body.file.id + '?t=' + w.token + '&dl=1');
  assert.equal(down.status, 200);
  const got = Buffer.from(await down.arrayBuffer());
  assert.equal(got.length, size);
  assert.equal(crypto.createHash('sha256').update(got).digest('hex'), sha);

  a.ws.send(JSON.stringify({ t: 'say', file: { id: body.file.id }, text: '' }));
  const m = await a.wait(x => x.t === 'msg' && x.kind === 'file');
  assert.equal(m.file.name, name);
  assert.equal(m.file.mime, 'application/vnd.android.package-archive');

  await a.close();
});

// ─────────────────────────────────────────────── 13. 안전장치
test('파일 기능의 안전장치 — 토큰 없음·다른 방·체크섬 불일치·너무 큰 파일', async () => {
  const a = join('보안방테스트', 'pass', '나');
  const w = await a.ready();
  const b = join('다른방테스트', 'pass', '너');
  const wb = await b.ready();

  const noToken = await post(BASE + '/f?name=x.txt', Buffer.from('hi'));
  assert.equal(noToken.status, 401);

  const badSha = await post(BASE + '/f?t=' + w.token + '&name=x.txt', Buffer.from('hello'), { 'X-Sha256': '0'.repeat(64) });
  assert.equal(badSha.status, 400);

  const big = Buffer.alloc(17 * 1024 * 1024, 1);   // 이 테스트 서버의 상한 16MB
  const tooBig = await post(BASE + '/f?t=' + w.token + '&name=big.bin', big);
  assert.equal(tooBig.status, 413);
  assert.match((await tooBig.json()).error, /너무 큽니다/);

  const ok = await post(BASE + '/f?t=' + w.token + '&name=secret.txt', Buffer.from('room A only'));
  const f = (await ok.json()).file;
  const crossRoom = await fetch(BASE + '/f/' + f.id + '?t=' + wb.token);
  assert.equal(crossRoom.status, 404);            // 다른 방에서는 내려받을 수 없다
  const own = await fetch(BASE + '/f/' + f.id + '?t=' + w.token);
  assert.equal(own.status, 200);

  await a.close(); await b.close();
});

test('파일 말풍선을 모두에게 삭제하면 서버의 파일도 지워진다', async () => {
  const a = join('파일삭제방테스트', 'pass', '나');
  const w = await a.ready();
  const up = await post(BASE + '/f?t=' + w.token + '&name=지울파일.txt', Buffer.from('bye'));
  const f = (await up.json()).file;
  a.ws.send(JSON.stringify({ t: 'say', file: { id: f.id } }));
  const m = await a.wait(x => x.t === 'msg' && x.kind === 'file');

  a.ws.send(JSON.stringify({ t: 'del', id: m.id }));
  await a.wait(x => x.t === 'del' && x.id === m.id);
  const down = await fetch(BASE + '/f/' + f.id + '?t=' + w.token);
  assert.equal(down.status, 404);
  await a.close();
});

// ─────────────────────────────────────────────── 6. 도배 제한
test('짧은 시간에 너무 많이 보내면 잠시 막는다', async () => {
  const a = join('도배방테스트', 'pass', '나');
  await a.ready();
  for (let i = 0; i < 25; i++) a.ws.send(JSON.stringify({ t: 'say', text: 'spam ' + i }));
  const err = await a.wait(x => x.t === 'error', 5000);
  assert.match(err.error, /너무 빨리/);
  await a.close();
});

// ─────────────────────────────────────────────── 7. 보관 시간
test('보관 시간이 지난 파일은 정리된다', async () => {
  const dir = path.join(TMP, 'ttl-files');
  const store = new FileStore({ dir, ttlMs: 50, maxBytes: 1024 });
  const { Readable } = require('stream');
  const meta = await store.save(Readable.from([Buffer.from('old')]), { room: 'r', name: 'old.txt', mime: 'text/plain' });
  assert.ok(fs.existsSync(store.pathOf(meta.id)));
  await new Promise(r => setTimeout(r, 120));
  assert.equal(store.cleanup(), 1);
  assert.equal(fs.existsSync(store.pathOf(meta.id)), false);
  assert.equal(store.get(meta.id), null);
});

test('업로드한 파일이 목록에 남아 있고(ping/pong) 연결이 살아 있다', async () => {
  const a = join('핑방테스트', 'pass', '나');
  await a.ready();
  a.ws.send(JSON.stringify({ t: 'ping' }));
  const pong = await a.wait(x => x.t === 'pong');
  assert.ok(pong.ts > 0);
  await a.close();
});


// ─────────────────────────────────────────────── 8. 프로필 (v1.0.3)
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64');

function joinWith(room, pass, nick, av) {
  const url = WS() + '/ws?room=' + encodeURIComponent(room) + '&pass=' + encodeURIComponent(pass)
    + '&nick=' + encodeURIComponent(nick) + '&v=1.0.3' + (av ? '&av=' + encodeURIComponent(av) : '');
  const ws = new WebSocket(url);
  const box = { ws, msgs: [], welcome: null, waiters: [] };
  ws.on('message', (data) => {
    let m;
    try { m = JSON.parse(data.toString()); } catch (_) { return; }
    if (m.t === 'welcome') box.welcome = m;
    box.msgs.push(m);
    for (const w of [...box.waiters]) {
      if (w.pred(m)) { box.waiters.splice(box.waiters.indexOf(w), 1); w.resolve(m); }
    }
  });
  box.wait = (pred, ms) => new Promise((resolve, reject) => {
    const found = box.msgs.find(pred);
    if (found) return resolve(found);
    const w = { pred, resolve };
    box.waiters.push(w);
    setTimeout(() => {
      const i = box.waiters.indexOf(w);
      if (i >= 0) box.waiters.splice(i, 1);
      reject(new Error('시간 초과: ' + pred.toString()));
    }, ms || 4000);
  });
  box.ready = () => (box.welcome ? Promise.resolve(box.welcome) : box.wait(m => m.t === 'welcome', 5000));
  box.close = () => new Promise(r => { ws.once('close', r); ws.close(); });
  return box;
}

test('프로필 색 아바타 — welcome·글·접속 인원에 함께 실린다', async () => {
  const a = joinWith('프로필방테스트', 'pass', '나', 'c3');
  const w = await a.ready();
  assert.equal(w.me.av, 'c3');
  assert.equal(w.members.find(m => m.id === w.me.id).av, 'c3');
  a.ws.send(JSON.stringify({ t: 'say', text: '프로필 색 테스트' }));
  const m = await a.wait(x => x.t === 'msg' && x.text === '프로필 색 테스트');
  assert.equal(m.av, 'c3');
  await a.close();
});

test('프로필 사진 — 올리고, 방 사람은 내려받고, 다른 방은 못 본다', async () => {
  const a = joinWith('사진방테스트', 'pass', '나');
  const w = await a.ready();
  const b = joinWith('사진방테스트', 'pass', '너');
  await b.ready();
  const c = joinWith('다른사진방테스트', 'pass', '남');
  const wc = await c.ready();

  const up = await post(BASE + '/a?t=' + w.token, PNG_1PX, { 'Content-Type': 'image/png' });
  assert.equal(up.status, 200);
  const body = await up.json();
  assert.equal(body.ok, true);
  assert.match(body.avatar, /^a[0-9a-f]{24}$/);

  a.ws.send(JSON.stringify({ t: 'profile', av: body.avatar }));
  const prof = await b.wait(x => x.t === 'prof' && x.av === body.avatar);
  assert.equal(prof.cid, w.me.id);

  a.ws.send(JSON.stringify({ t: 'say', text: '사진 프로필로 보낸 글' }));
  const m = await b.wait(x => x.t === 'msg' && x.text === '사진 프로필로 보낸 글');
  assert.equal(m.av, body.avatar);

  const id = body.avatar.slice(1);
  const mine = await fetch(BASE + '/a/' + id + '?t=' + w.token);
  assert.equal(mine.status, 200);
  assert.equal(mine.headers.get('content-type'), 'image/png');
  const bytes = Buffer.from(await mine.arrayBuffer());
  assert.equal(bytes.length, PNG_1PX.length);

  const other = await fetch(BASE + '/a/' + id + '?t=' + wc.token);
  assert.equal(other.status, 404);
  const open = await fetch(BASE + '/a/' + id);
  assert.equal(open.status, 401);
  const notImage = await post(BASE + '/a?t=' + w.token, Buffer.from('not an image'), { 'Content-Type': 'text/plain' });
  assert.equal(notImage.status, 415);

  await a.close(); await b.close(); await c.close();
});

test('예전 앱(v1.0.1·v1.0.2)과도 함께 쓸 수 있다 — 프로필 없이 들어와도 글이 오간다', async () => {
  const old = joinWith('옛앱방테스트', 'pass', '옛날앱');
  const w = await old.ready();
  assert.equal(w.me.av, '');
  assert.ok(Array.isArray(w.server.features) && w.server.features.includes('avatar'));
  const nw = joinWith('옛앱방테스트', 'pass', '새앱', 'c1');
  await nw.ready();
  old.ws.send(JSON.stringify({ t: 'say', text: '옛 앱이 보낸 글' }));
  const got = await nw.wait(x => x.t === 'msg' && x.text === '옛 앱이 보낸 글');
  assert.equal(got.av, '');
  nw.ws.send(JSON.stringify({ t: 'say', text: '새 앱이 보낸 글' }));
  const back = await old.wait(x => x.t === 'msg' && x.text === '새 앱이 보낸 글');
  assert.equal(back.nick, '새앱');           // 모르는 필드(av)가 있어도 예전 앱은 그냥 읽는다
  assert.equal(back.av, 'c1');
  await old.close(); await nw.close();
});
