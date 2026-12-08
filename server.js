'use strict';
// dW_Bluetalk 중계 서버 v1.0.0
// ─ 제작자: 도희아빠
//
// 안드로이드 앱 `dW_Bluetalk`(com.dw.bluetalk)만을 위한 초경량 중계 서버입니다.
//  · 방 = 방 아이디 + 비밀번호 (방마다 완전히 분리, 처음 들어온 비밀번호로 방이 만들어짐)
//  · 실시간 글 중계 (WebSocket) · 모두에게 삭제 전파 · 입장 이력 동기화
//  · 사진·모든 종류의 파일을 스트리밍으로 올리고 내려받기 (HTTP, 24시간 보관)
//
// 의존성은 `ws` 하나뿐이고, 무료 플랜(512MB RAM·512MB 디스크)에서 돌도록
// 방·연결·파일 수와 보관 시간에 상한을 두었습니다.

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const { RoomStore, normalizeNick } = require('./lib/rooms');
const { FileStore } = require('./lib/files');
const { AvatarStore, normalizeAvatar, isImageMime } = require('./lib/avatars');

const VERSION = '1.0.4';
const APP = 'dW_Bluetalk';
const PORT = parseInt(process.env.PORT || '8080', 10);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const FILE_DIR = process.env.FILE_DIR || path.join(DATA_DIR, 'files');
const AVATAR_DIR = process.env.AVATAR_DIR || path.join(DATA_DIR, 'avatars');

const MAX_TEXT = 8000;
const HISTORY_MAX = 300;
const MAX_ROOM_CLIENTS = 50;
const MAX_TOTAL_CLIENTS = 200;
const MSG_BURST = 20;              // 10초에 20개까지 (도배 방지)
const MSG_WINDOW_MS = 10000;
const TOKEN_TTL_MS = 12 * 3600 * 1000;
const IDLE_ROOM_MS = 30 * 24 * 3600 * 1000;
const MAX_ROOMS = 500;
const MAX_AVATAR_BYTES = parseInt(process.env.MAX_AVATAR_KB || '256', 10) * 1024;

const rooms = new RoomStore(path.join(DATA_DIR, 'rooms.json'));
const files = new FileStore({
  dir: FILE_DIR,
  maxBytes: parseInt(process.env.MAX_FILE_MB || '500', 10) * 1024 * 1024,
  ttlMs: parseFloat(process.env.FILE_TTL_HOURS || '24') * 3600 * 1000,
});
const avatars = new AvatarStore({
  dir: AVATAR_DIR,
  maxBytes: MAX_AVATAR_BYTES,
  ttlMs: parseFloat(process.env.AVATAR_TTL_DAYS || '30') * 24 * 3600 * 1000,
});

// ─────────────────────────────────────────────────────────── 방
/** @type {Map<string, Room>} */
const live = new Map();

class Room {
  constructor(id) {
    this.id = id;
    /** @type {Set<Client>} */
    this.clients = new Set();
    this.history = [];
    this.seq = 0;
    this.lastActive = Date.now();
  }

  broadcast(obj, except) {
    const text = JSON.stringify(obj);
    for (const c of this.clients) {
      if (c === except) continue;
      c.sendText(text);
    }
  }

  addMessage(m) {
    this.lastActive = Date.now();
    this.history.push(m);
    if (this.history.length > HISTORY_MAX) this.history.splice(0, this.history.length - HISTORY_MAX);
    return m;
  }

  deleteMessage(id) {
    const i = this.history.findIndex(m => m.id === id);
    if (i < 0) return null;
    const [m] = this.history.splice(i, 1);
    if (m.kind === 'file' && m.file && m.file.id) files.remove(m.file.id);
    return m;
  }

  memberList() {
    const out = [];
    for (const c of this.clients) out.push({ id: c.id, nick: c.nick, av: c.av });
    return out;
  }
}

function roomOf(id) {
  let r = live.get(id);
  if (!r) {
    r = new Room(id);
    live.set(id, r);
  }
  return r;
}

// ─────────────────────────────────────────────────────────── 접속 토큰 (파일 올리기/내려받기용)
/** @type {Map<string, {room:string, exp:number}>} */
const tokens = new Map();

function issueToken(room) {
  const t = crypto.randomBytes(18).toString('hex');
  tokens.set(t, { room, exp: Date.now() + TOKEN_TTL_MS });
  return t;
}

function checkToken(token) {
  if (!token || typeof token !== 'string') return '';
  const v = tokens.get(token);
  if (!v) return '';
  if (v.exp < Date.now()) { tokens.delete(token); return ''; }
  return v.room;
}

// ─────────────────────────────────────────────────────────── 클라이언트
let clientSeq = 0;

class Client {
  constructor(ws, room, nick, av) {
    this.ws = ws;
    this.room = room;
    this.nick = nick;
    /** 프로필 — '' 이면 예전 앱(c0~c7 색)이나 사진 없음, 'a…' 이면 올린 사진 */
    this.av = normalizeAvatar(av);
    this.id = 'c' + (++clientSeq).toString(36) + crypto.randomBytes(2).toString('hex');
    this.hits = [];
    this.alive = true;
  }

  sendText(text) {
    if (this.ws.readyState !== 1) return;
    try { this.ws.send(text, { binary: false }); } catch (_) { }
  }

  send(obj) {
    this.sendText(JSON.stringify(obj));
  }

  allow() {
    const now = Date.now();
    this.hits = this.hits.filter(t => now - t < MSG_WINDOW_MS);
    if (this.hits.length >= MSG_BURST) return false;
    this.hits.push(now);
    return true;
  }
}

function newMessageId() {
  return Date.now().toString(36) + '-' + crypto.randomBytes(4).toString('hex');
}

// ─────────────────────────────────────────────────────────── HTTP
function sendJson(res, code, obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readToken(req, url) {
  const auth = req.headers['authorization'] || '';
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  return url.searchParams.get('t') || '';
}

function contentDisposition(name) {
  const fallback = String(name || 'file').replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(name || 'file');
  return 'attachment; filename="' + fallback + '"; filename*=UTF-8\'\'' + encoded;
}

async function handleUpload(req, res, url) {
  const room = checkToken(readToken(req, url));
  if (!room) return sendJson(res, 401, { ok: false, error: '입장 정보가 만료되었습니다. 대화방에 다시 들어가 주세요.' });

  let name = url.searchParams.get('name') || '';
  if (req.headers['x-file-name-b64']) {
    try { name = Buffer.from(String(req.headers['x-file-name-b64']), 'base64').toString('utf8'); } catch (_) { }
  }
  name = name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120);
  if (!name) name = 'file';
  const mime = String(req.headers['content-type'] || 'application/octet-stream').split(';')[0].trim();
  const wantSha = String(req.headers['x-sha256'] || '').trim();

  try {
    const meta = await files.save(req, { room, name, mime, sha256: wantSha, by: url.searchParams.get('nick') || '' });
    files.trimToLimit();
    sendJson(res, 200, {
      ok: true,
      file: { id: meta.id, name: meta.name, size: meta.size, mime: meta.mime, sha256: meta.sha256, url: '/f/' + meta.id },
    });
  } catch (e) {
    const code = e.code === 'too_large' ? 413 : (e.code === 'checksum' ? 400 : 500);
    sendJson(res, code, { ok: false, error: e.message || '업로드에 실패했습니다.' });
  }
}

function handleDownload(req, res, url, id) {
  const room = checkToken(readToken(req, url));
  if (!room) return sendJson(res, 401, { ok: false, error: '입장 정보가 만료되었습니다. 대화방에 다시 들어가 주세요.' });
  const meta = files.get(id);
  if (!meta || meta.room !== room) return sendJson(res, 404, { ok: false, error: '파일이 없습니다(보관 기간이 지났을 수 있습니다).' });

  const p = files.pathOf(meta.id);
  let st;
  try { st = fs.statSync(p); } catch (_) { return sendJson(res, 404, { ok: false, error: '파일이 없습니다.' }); }

  const inline = url.searchParams.get('dl') !== '1';
  res.writeHead(200, {
    'Content-Type': meta.mime || 'application/octet-stream',
    'Content-Length': st.size,
    'Content-Disposition': inline ? 'inline; filename*=UTF-8\'\'' + encodeURIComponent(meta.name) : contentDisposition(meta.name),
    'Cache-Control': 'private, max-age=3600',
  });
  const stream = fs.createReadStream(p);
  stream.on('error', () => { try { res.destroy(); } catch (_) { } });
  stream.pipe(res);
}

// ─────────────────────────────────────────────────────────── 프로필 사진 (v1.0.3)
/** 요청 본문을 크기 상한까지 모읍니다(프로필 사진은 작아서 메모리에 받아도 됩니다). */
function readSmallBody(req, max) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (d) => {
      size += d.length;
      if (size > max) {
        const e = new Error('프로필 사진이 너무 큽니다. ' + Math.floor(max / 1024) + 'KB까지 됩니다.');
        e.code = 'too_large';
        try { req.destroy(); } catch (_) { }
        reject(e);
        return;
      }
      chunks.push(d);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function handleAvatarUpload(req, res, url) {
  const room = checkToken(readToken(req, url));
  if (!room) return sendJson(res, 401, { ok: false, error: '입장 정보가 만료되었습니다. 대화방에 다시 들어가 주세요.' });
  const declared = parseInt(req.headers['content-length'] || '0', 10);
  if (declared > MAX_AVATAR_BYTES) {
    return sendJson(res, 413, { ok: false, error: '프로필 사진이 너무 큽니다. ' + Math.floor(MAX_AVATAR_BYTES / 1024) + 'KB까지 됩니다.' });
  }
  let buf;
  try {
    buf = await readSmallBody(req, MAX_AVATAR_BYTES);
  } catch (e) {
    return sendJson(res, 413, { ok: false, error: e.message });
  }
  const mime = String(req.headers['content-type'] || '').split(';')[0].trim();
  if (!isImageMime(mime, buf)) {
    return sendJson(res, 415, { ok: false, error: '사진(JPEG·PNG·WebP)만 프로필로 올릴 수 있습니다.' });
  }
  try {
    const meta = avatars.save(buf, { room, mime });
    return sendJson(res, 200, { ok: true, avatar: 'a' + meta.id, size: meta.size, mime: meta.mime });
  } catch (e) {
    const code = e.code === 'too_large' ? 413 : 500;
    return sendJson(res, code, { ok: false, error: e.message || '프로필 사진을 저장하지 못했습니다.' });
  }
}

function handleAvatarDownload(req, res, url, id) {
  const room = checkToken(readToken(req, url));
  if (!room) return sendJson(res, 401, { ok: false, error: '입장 정보가 만료되었습니다. 대화방에 다시 들어가 주세요.' });
  const meta = avatars.get(id);
  if (!meta || meta.room !== room) return sendJson(res, 404, { ok: false, error: '프로필 사진이 없습니다.' }); 
  let st;
  try { st = fs.statSync(avatars.pathOf(id)); } catch (_) { return sendJson(res, 404, { ok: false, error: '프로필 사진이 없습니다.' }); }
  res.writeHead(200, {
    'Content-Type': meta.mime || 'application/octet-stream',
    'Content-Length': st.size,
    'Cache-Control': 'private, max-age=86400',
  });
  const stream = fs.createReadStream(avatars.pathOf(id));
  stream.on('error', () => { try { res.destroy(); } catch (_) { } });
  stream.pipe(res);
}

const STATUS_HTML = `<!doctype html><html lang="ko"><meta charset="utf-8">
<title>dW_Bluetalk 중계 서버</title>
<style>body{font-family:system-ui,-apple-system,'Malgun Gothic',sans-serif;background:#0f172a;color:#e8f1ff;margin:0;padding:40px}
.card{max-width:560px;margin:auto;background:#16223c;border-radius:18px;padding:28px}
h1{font-size:22px;margin:0 0 4px}small{color:#8fa8c8}
b{color:#39d3c0}code{background:#0d1729;padding:2px 6px;border-radius:6px}</style>
<div class=card><h1>dW_Bluetalk 중계 서버 <b>v${VERSION}</b></h1>
<small>제작자 도희아빠 · 안드로이드 앱 전용 실시간 채팅 중계</small>
<p>서버가 살아 있습니다. 앱의 <b>[서버 주소]</b> 칸에 이 주소를 그대로 넣으세요.</p>
<p><code>GET /health</code> 상태 · <code>WS /ws</code> 대화 · <code>POST /f</code> 파일 · <code>POST /a</code> 프로필 사진</p>
<p id=st></p></div>
<script>fetch('/health').then(r=>r.json()).then(j=>{document.getElementById('st').textContent=
'방 '+j.rooms+'개 · 접속 '+j.clients+'명 · 파일 '+j.files+'개';}).catch(()=>{})</script>`;

const server = http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch (_) { return sendJson(res, 400, { ok: false, error: 'bad url' }); }
  const p = url.pathname;

  if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
    const body = Buffer.from(STATUS_HTML, 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': body.length });
    return res.end(body);
  }
  if (req.method === 'GET' && p === '/health') {
    return sendJson(res, 200, {
      ok: true, app: APP, version: VERSION, rooms: live.size, clients: totalClients(),
      files: files.stats().files, bytes: files.stats().bytes,
      avatars: avatars.stats().avatars, uptime: Math.round(process.uptime()),
      maxFileMB: Math.floor(files.maxBytes / (1024 * 1024)),
      minNameLen: 4,
      minPassLen: 4,
      features: ['profile', 'avatar', 'search'],
    });
  }
  if (req.method === 'GET' && p === '/version.json') {
    return sendJson(res, 200, { app: APP, relay: 'dw-bluetalk-relay', version: VERSION, author: '도희아빠', features: ['profile', 'avatar', 'search'] });
  }
  if ((req.method === 'POST' || req.method === 'PUT') && p === '/f') {
    return handleUpload(req, res, url).catch(() => sendJson(res, 500, { ok: false, error: 'upload failed' }));
  }
  if ((req.method === 'POST' || req.method === 'PUT') && p === '/a') {
    return handleAvatarUpload(req, res, url).catch(() => sendJson(res, 500, { ok: false, error: 'avatar upload failed' }));
  }
  const am = p.match(/^\/a\/([0-9a-f]{24})$/);
  if (req.method === 'GET' && am) {
    return handleAvatarDownload(req, res, url, am[1]);
  }
  const m = p.match(/^\/f\/([0-9a-f]{24})$/);
  if ((req.method === 'GET' || req.method === 'HEAD') && m) {
    if (req.method === 'HEAD') {
      const meta = files.get(m[1]);
      if (!meta) return sendJson(res, 404, { ok: false, error: '파일이 없습니다.' });
      res.writeHead(200, { 'Content-Type': meta.mime, 'Content-Length': meta.size });
      return res.end();
    }
    return handleDownload(req, res, url, m[1]);
  }
  sendJson(res, 404, { ok: false, error: '없는 주소입니다.' });
});

function totalClients() {
  let n = 0;
  for (const r of live.values()) n += r.clients.size;
  return n;
}

// ─────────────────────────────────────────────────────────── WebSocket
const wss = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024, perMessageDeflate: false });

function rejectUpgrade(socket, code, obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  const reason = code === 403 ? 'Forbidden' : (code === 400 ? 'Bad Request' : 'Service Unavailable');
  socket.write('HTTP/1.1 ' + code + ' ' + reason + '\r\n' +
    'Content-Type: application/json; charset=utf-8\r\n' +
    'Content-Length: ' + body.length + '\r\n' +
    'Connection: close\r\n\r\n');
  socket.write(body);
  socket.destroy();
}

server.on('upgrade', (req, socket, head) => {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch (_) { return rejectUpgrade(socket, 400, { ok: false, error: 'bad url' }); }
  if (url.pathname !== '/ws') return rejectUpgrade(socket, 404, { ok: false, error: '없는 주소입니다. /ws 로 붙어 주세요.' });

  const roomIdRaw = url.searchParams.get('room') || '';
  const pass = url.searchParams.get('pass') || '';
  const nick = normalizeNick(url.searchParams.get('nick') || '');
  const av = normalizeAvatar(url.searchParams.get('av') || '');

  if (!nick) return rejectUpgrade(socket, 400, { ok: false, error: '내 닉네임을 입력해 주세요.' });
  if (totalClients() >= MAX_TOTAL_CLIENTS) return rejectUpgrade(socket, 503, { ok: false, error: '지금 접속자가 너무 많습니다. 잠시 뒤 다시 시도해 주세요.' });

  const joined = rooms.join(roomIdRaw, pass);
  if (!joined.ok) return rejectUpgrade(socket, 403, { ok: false, error: joined.error });
  const roomId = String(roomIdRaw).trim().replace(/\s+/g, '');

  const room = roomOf(roomId);
  if (room.clients.size >= MAX_ROOM_CLIENTS) return rejectUpgrade(socket, 503, { ok: false, error: '이 방의 접속자가 가득 찼습니다.' });

  wss.handleUpgrade(req, socket, head, (ws) => {
    const client = new Client(ws, room, nick, av);
    room.clients.add(client);
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });

    client.send({
      t: 'welcome',
      me: { id: client.id, nick: client.nick, av: client.av },
      room: roomId,
      roomCreated: joined.created,
      token: issueToken(roomId),
      tokenTtl: TOKEN_TTL_MS,
      maxFileMB: Math.floor(files.maxBytes / (1024 * 1024)),
      history: room.history,
      members: room.memberList(),
      server: { app: APP, version: VERSION, features: ['profile', 'avatar', 'search'] },
      ts: Date.now(),
    });
    room.broadcast({ t: 'presence', count: room.clients.size, members: room.memberList() });
    if (joined.created) console.log('[room] created ' + roomId);
    console.log('[join] ' + roomId + ' / ' + nick + ' (' + room.clients.size + ')');

    ws.on('message', (data, isBinary) => {
      ws.isAlive = true;
      if (isBinary) return;   // 글은 JSON 만 받습니다.
      let msg;
      try { msg = JSON.parse(data.toString('utf8')); } catch (_) { return; }
      if (!msg || typeof msg.t !== 'string') return;

      if (msg.t === 'ping') { client.send({ t: 'pong', ts: Date.now() }); return; }

      if (msg.t === 'say') {
        if (!client.allow()) { client.send({ t: 'error', error: '너무 빨리 보내고 있습니다. 잠시 쉬었다 보내 주세요.' }); return; }
        let text = typeof msg.text === 'string' ? msg.text.replace(/\u0000/g, '') : '';
        if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT);
        const fileIn = msg.file && typeof msg.file === 'object' ? msg.file : null;

        if (fileIn) {
          const meta = files.get(String(fileIn.id || ''));
          if (!meta || meta.room !== roomId) { client.send({ t: 'error', error: '파일 정보를 찾을 수 없습니다. 다시 올려 주세요.' }); return; }
          const m = room.addMessage({
            t: 'msg', id: newMessageId(), kind: 'file', text,
            file: { id: meta.id, name: meta.name, size: meta.size, mime: meta.mime, sha256: meta.sha256, url: '/f/' + meta.id },
            nick: client.nick, cid: client.id, av: client.av, ts: Date.now(),
          });
          room.broadcast(m);
          return;
        }

        text = text.trim();
        if (!text) return;
        const m = room.addMessage({ t: 'msg', id: newMessageId(), kind: 'text', text, nick: client.nick, cid: client.id, av: client.av, ts: Date.now() });
        room.broadcast(m);
        return;
      }

      if (msg.t === 'del') {
        if (!client.allow()) return;
        const id = String(msg.id || '');
        if (!id) return;
        const gone = room.deleteMessage(id);
        if (gone) room.broadcast({ t: 'del', id, by: client.nick, cid: client.id });
        return;
      }

      if (msg.t === 'profile') {
        // 프로필 사진(c0~c7 색 · a… 올린 사진)을 바꿉니다. 사진은 이 방 사람만 볼 수 있습니다.
        const next = normalizeAvatar(msg.av || '');
        if (!next) { client.send({ t: 'error', error: '프로필 정보를 알아볼 수 없습니다.' }); return; }
        if (next.charAt(0) === 'a') {
          const meta = avatars.get(next.slice(1));
          if (!meta || meta.room !== roomId) { client.send({ t: 'error', error: '프로필 사진을 찾을 수 없습니다. 다시 올려 주세요.' }); return; }
        }
        client.av = next;
        room.broadcast({ t: 'prof', cid: client.id, nick: client.nick, av: client.av });
        room.broadcast({ t: 'presence', count: room.clients.size, members: room.memberList() });
        return;
      }

      if (msg.t === 'nick') {
        const next = normalizeNick(msg.nick || '');
        if (!next) return;
        client.nick = next;
        room.broadcast({ t: 'presence', count: room.clients.size, members: room.memberList() });
      }
    });

    ws.on('close', () => {
      room.clients.delete(client);
      room.lastActive = Date.now();
      // 잠시 모두 나가도 방의 최근 대화는 남겨 둡니다(다시 들어오면 이어서 보입니다).
      if (room.clients.size > 0) room.broadcast({ t: 'presence', count: room.clients.size, members: room.memberList() });
      console.log('[leave] ' + roomId + ' / ' + client.nick);
    });

    ws.on('error', () => { });
  });
});

// ─────────────────────────────────────────────────────────── 주기 정리
const sweeper = setInterval(() => {
  for (const [t, v] of tokens) if (v.exp < Date.now()) tokens.delete(t);
  const n = files.cleanup();
  if (n) console.log('[files] ttl removed ' + n);
  const na = avatars.cleanup();
  if (na) console.log('[avatars] ttl removed ' + na);

  // 오래 조용한 방은 메모리에서 닫습니다(비밀번호는 rooms.json 에 남습니다).
  const now = Date.now();
  for (const [id, room] of [...live]) {
    if (room.clients.size === 0 && now - (room.lastActive || 0) > IDLE_ROOM_MS) live.delete(id);
  }
  // 방이 너무 많아지면 가장 오래 조용했던 방부터 닫습니다.
  if (live.size > MAX_ROOMS) {
    const idle = [...live.entries()]
      .filter(([, r]) => r.clients.size === 0)
      .sort((a, b) => (a[1].lastActive || 0) - (b[1].lastActive || 0));
    for (const [id] of idle) {
      if (live.size <= MAX_ROOMS) break;
      live.delete(id);
    }
  }
}, 10 * 60 * 1000);
if (sweeper.unref) sweeper.unref();

const heartbeat = setInterval(() => {
  for (const room of live.values()) {
    for (const c of room.clients) {
      if (c.ws.isAlive === false) { try { c.ws.terminate(); } catch (_) { } continue; }
      c.ws.isAlive = false;
      try { c.ws.ping(); } catch (_) { }
    }
  }
}, 30 * 1000);
if (heartbeat.unref) heartbeat.unref();

function shutdown(signal) {
  console.log('[' + signal + '] 서버를 정리합니다.');
  try { rooms.saveNow(); } catch (_) { }
  try { server.close(); } catch (_) { }
  process.exit(0);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(APP + ' 중계 서버 v' + VERSION + ' — http://localhost:' + PORT);
    console.log('방 ' + rooms.count() + '개 기억 · 파일 보관 ' + path.resolve(FILE_DIR));
  });
}

module.exports = { server, rooms, files, avatars, live, VERSION };
