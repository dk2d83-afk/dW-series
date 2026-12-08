'use strict';
// dW_Bluetalk 중계 서버 — 프로필 사진(아바타) 보관소
//
// 방 사람들이 서로의 프로필 사진을 볼 수 있도록, 앱이 올린 작은 그림(JPEG/PNG/WebP,
// 한 장 256KB까지)을 방 단위로 보관합니다. 파일 이름은 24자리 16진수이고,
// 내려받을 때는 그 사람이 들어 있는 방의 입장 토큰이 있어야 합니다.
//
// · 기본 배경색 아바타(c0~c7)는 그림이 아니라 이름만 오가므로 여기 저장하지 않습니다.
// · 사진은 마지막으로 쓴 때부터 AVATAR_TTL_DAYS(기본 30일) 뒤에 지웁니다.
// · 방 하나에 AVATARS_PER_ROOM 장까지 두고, 넘으면 오래된 것부터 지웁니다.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SAFE_ID = /^[0-9a-f]{24}$/;
/** 앱과 서버가 함께 쓰는 아바타 이름 규칙 — c0~c7(색) 또는 a + 24자리 16진수(사진) */
const AVATAR_RE = /^(c[0-7]|a[0-9a-f]{24})$/;

function normalizeAvatar(v) {
  const s = String(v == null ? '' : v).trim();
  return AVATAR_RE.test(s) ? s : '';
}

class AvatarStore {
  constructor(opt) {
    this.dir = opt.dir;
    this.maxBytes = opt.maxBytes || 256 * 1024;
    this.ttlMs = opt.ttlMs || 30 * 24 * 3600 * 1000;
    this.perRoom = opt.perRoom || 300;
    this.index = new Map();   // id -> {id, room, size, mime, createdAt, usedAt}
    fs.mkdirSync(this.dir, { recursive: true });
    this.loadIndex();
  }

  loadIndex() {
    let names = [];
    try { names = fs.readdirSync(this.dir); } catch (_) { return; }
    for (const n of names) {
      if (!n.endsWith('.json')) continue;
      try {
        const meta = JSON.parse(fs.readFileSync(path.join(this.dir, n), 'utf8'));
        if (meta && SAFE_ID.test(meta.id) && fs.existsSync(this.pathOf(meta.id))) this.index.set(meta.id, meta);
      } catch (_) { /* 깨진 기록은 건너뜀 */ }
    }
  }

  pathOf(id) {
    return path.join(this.dir, id);
  }

  get(id) {
    if (!SAFE_ID.test(String(id))) return null;
    const m = this.index.get(id);
    if (!m) return null;
    m.usedAt = Date.now();
    return m;
  }

  /** 그림 바이트(Buffer)를 받아 저장하고 id 를 돌려줍니다. */
  save(buf, opt) {
    if (!Buffer.isBuffer(buf) || buf.length === 0) {
      const e = new Error('빈 그림은 올릴 수 없습니다.');
      e.code = 'empty';
      throw e;
    }
    if (buf.length > this.maxBytes) {
      const e = new Error('프로필 사진이 너무 큽니다. ' + Math.floor(this.maxBytes / 1024) + 'KB까지 됩니다.');
      e.code = 'too_large';
      throw e;
    }
    const id = crypto.randomBytes(12).toString('hex');
    const meta = {
      id,
      room: String((opt && opt.room) || ''),
      size: buf.length,
      mime: (opt && opt.mime) || sniffMime(buf),
      createdAt: Date.now(),
      usedAt: Date.now(),
    };
    fs.writeFileSync(this.pathOf(id), buf);
    fs.writeFileSync(path.join(this.dir, id + '.json'), JSON.stringify(meta));
    this.index.set(id, meta);
    this.trimRoom(meta.room);
    return meta;
  }

  remove(id) {
    if (!this.index.has(id)) return false;
    this.index.delete(id);
    try { fs.unlinkSync(this.pathOf(id)); } catch (_) { }
    try { fs.unlinkSync(path.join(this.dir, id + '.json')); } catch (_) { }
    return true;
  }

  /** 한 방에 너무 많이 쌓이면 오래 쓴 것부터 지웁니다. */
  trimRoom(room) {
    const mine = [...this.index.values()].filter(m => m.room === room)
      .sort((a, b) => (a.usedAt || 0) - (b.usedAt || 0));
    while (mine.length > this.perRoom) this.remove(mine.shift().id);
  }

  cleanup(now) {
    const t = now || Date.now();
    let n = 0;
    for (const [id, m] of [...this.index]) {
      if (t - (m.usedAt || m.createdAt || 0) > this.ttlMs) { this.remove(id); n++; }
    }
    return n;
  }

  stats() {
    return { avatars: this.index.size };
  }
}

/** 앞 몇 바이트로 그림 종류를 알아봅니다(앱이 Content-Type 을 빠뜨려도 받아 주려고). */
function sniffMime(buf) {
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) return 'image/png';
  if (buf.length > 3 && buf[0] === 0xFF && buf[1] === 0xD8) return 'image/jpeg';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.length > 6 && buf.toString('ascii', 0, 3) === 'GIF') return 'image/gif';
  return 'application/octet-stream';
}

function isImageMime(mime, buf) {
  const m = String(mime || '').toLowerCase();
  if (m.startsWith('image/')) return true;
  return sniffMime(buf).startsWith('image/');
}

module.exports = { AvatarStore, normalizeAvatar, AVATAR_RE, sniffMime, isImageMime };
