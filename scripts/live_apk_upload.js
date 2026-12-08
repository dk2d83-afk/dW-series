'use strict';
// 배포된 중계 서버에 **실제 .apk 파일**을 앱과 똑같은 방식으로 올려 보고 내려받아 확인합니다.
//   node scripts/live_apk_upload.js https://dw-bluetalk-relay.onrender.com ../../downloads/dW_Bluetalk_v1.0.4.apk
//
// 앱(HttpFile.java)이 보내는 것과 같은 헤더를 씁니다:
//   POST /f?t=<token>&name=<파일이름>
//   Content-Type: application/vnd.android.package-archive
//   X-Sha256: <64자리>   X-File-Name-B64: <base64 이름>

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { WebSocket } = require('ws');

const BASE = (process.argv[2] || 'https://dw-bluetalk-relay.onrender.com').replace(/\/+$/, '');
const FILE = process.argv[3] || path.join(__dirname, '../../downloads/dW_Bluetalk_v1.0.4.apk');
const WS_BASE = BASE.replace(/^http/, 'ws');
const ROOM = 'apk-' + Date.now().toString(36);
const PASS = 'apk-test-' + crypto.randomBytes(2).toString('hex');

function check(name, ok, extra) {
  console.log((ok ? '  OK  ' : ' FAIL ') + name + (extra ? ' — ' + extra : ''));
  if (!ok) process.exitCode = 1;
}

function join(room, pass, nick) {
  const url = WS_BASE + '/ws?room=' + encodeURIComponent(room) + '&pass=' + encodeURIComponent(pass) + '&nick=' + encodeURIComponent(nick);
  const ws = new WebSocket(url);
  const box = { ws, msgs: [], welcome: null, waiters: [] };
  ws.on('message', (d) => {
    let m;
    try { m = JSON.parse(d.toString()); } catch (_) { return; }
    if (m.t === 'welcome') box.welcome = m;
    box.msgs.push(m);
    box.waiters = box.waiters.filter((w) => { if (w.pred(m)) { w.resolve(m); return false; } return true; });
  });
  box.wait = (pred, ms) => new Promise((resolve, reject) => {
    const found = box.msgs.find(pred);
    if (found) return resolve(found);
    const w = { pred, resolve };
    box.waiters.push(w);
    setTimeout(() => reject(new Error('시간 초과')), ms || 30000);
  });
  box.ready = () => (box.welcome ? Promise.resolve(box.welcome) : box.wait((m) => m.t === 'welcome', 40000));
  box.close = () => new Promise((r) => { ws.once('close', r); ws.close(); });
  return box;
}

(async () => {
  const buf = fs.readFileSync(FILE);
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  const name = path.basename(FILE);
  console.log('서버: ' + BASE);
  console.log('파일: ' + name + ' · ' + buf.length + ' bytes · sha256 ' + sha.slice(0, 12) + '…');

  const a = join(ROOM, PASS, 'APK확인');
  const w = await a.ready();
  check('방 만들기', w.roomCreated === true);

  const t0 = Date.now();
  const up = await fetch(BASE + '/f?t=' + encodeURIComponent(w.token) + '&name=' + encodeURIComponent(name), {
    method: 'POST',
    body: buf,
    headers: {
      'Content-Type': 'application/vnd.android.package-archive',
      'X-Sha256': sha,
      'X-File-Name-B64': Buffer.from(name, 'utf8').toString('base64'),
    },
  });
  const upj = await up.json().catch(() => ({}));
  check('APK 올리기 (HTTP ' + up.status + ')', up.status === 200 && upj.ok === true,
    (Date.now() - t0) + 'ms · id=' + (upj.file && upj.file.id));
  if (upj.file) {
    check('APK 로 이름·MIME 이 그대로', upj.file.name === name
      && upj.file.mime === 'application/vnd.android.package-archive', upj.file.mime);
    check('APK 크기 그대로', upj.file.size === buf.length, upj.file.size + ' bytes');
    check('APK SHA-256 그대로', upj.file.sha256 === sha);
  }

  // 방 사람에게 파일 말풍선이 가는지
  if (upj.file) {
    a.ws.send(JSON.stringify({ t: 'say', file: { id: upj.file.id }, text: '' }));
    const fm = await a.wait((x) => x.t === 'msg' && x.kind === 'file');
    check('파일 말풍선(.apk)', fm.file.name === name, fm.file.mime);
    a.ws.send(JSON.stringify({ t: 'del', id: fm.id }));
    await a.wait((x) => x.t === 'del' && x.id === fm.id);
    const gone = await fetch(BASE + '/f/' + upj.file.id + '?t=' + encodeURIComponent(w.token));
    check('삭제하면 APK 도 서버에서 사라짐', gone.status === 404);
  }

  await a.close();
  console.log(process.exitCode ? '실패한 항목이 있습니다.' : '모두 통과');
})().catch((e) => { console.error('확인 중 오류: ' + (e && e.stack || e)); process.exit(1); });
