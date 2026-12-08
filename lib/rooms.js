'use strict';
// dW_Bluetalk 중계 서버 — 방(아이디 + 비밀번호) 저장소
//
// 방은 처음 들어온 사람의 비밀번호로 만들어지고, 그 뒤에는 같은 비밀번호만 들어갈 수 있습니다.
// 방 아이디가 다르면 서로 완전히 다른 방입니다(대화·파일·이력이 섞이지 않음).
// 서버가 다시 시작해도 방 비밀번호가 유지되도록 rooms.json 에 남깁니다.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SCRYPT_KEYLEN = 32;
const MAX_ROOM_ID = 64;
const MAX_PASSWORD = 64;
/** v1.0.4 — 새로 만드는 방은 이름·비밀번호 모두 4자 이상 (예전에 만든 방은 그대로 들어갈 수 있음) */
const MIN_ROOM_ID = 4;
const MIN_PASSWORD = 4;

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), Buffer.from(salt, 'hex'), SCRYPT_KEYLEN).toString('hex');
}

function safeEqualHex(a, b) {
  const ba = Buffer.from(String(a), 'hex');
  const bb = Buffer.from(String(b), 'hex');
  if (ba.length !== bb.length || ba.length === 0) return false;
  return crypto.timingSafeEqual(ba, bb);
}

/** 방 아이디로 쓸 수 있는 글자인지 — 한글·영문·숫자와 . _ - 만 (앞뒤 공백은 다듬은 뒤 검사) */
function normalizeRoomId(raw) {
  if (typeof raw !== 'string') return '';
  const s = raw.trim().replace(/\s+/g, '');
  if (s.length < 1 || s.length > MAX_ROOM_ID) return '';
  if (!/^[0-9A-Za-z가-힣._-]+$/.test(s)) return '';
  return s;
}

function normalizePassword(raw) {
  if (typeof raw !== 'string') return '';
  if (raw.length < 1 || raw.length > MAX_PASSWORD) return '';
  return raw;
}

/** 닉네임 — 제어문자·줄바꿈 제거, 20자까지 */
function normalizeNick(raw) {
  if (typeof raw !== 'string') return '';
  const s = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 20);
  return s;
}

class RoomStore {
  constructor(file) {
    this.file = file;
    this.rooms = new Map();   // roomId -> {salt, hash, createdAt, lastSeenAt}
    this.saveTimer = null;
    this.load();
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      for (const [id, v] of Object.entries(raw.rooms || {})) {
        if (!v || typeof v.hash !== 'string' || typeof v.salt !== 'string') continue;
        this.rooms.set(id, v);
      }
    } catch (_) {
      // 파일이 없거나 깨졌으면 빈 상태로 시작합니다(방은 다시 만들어집니다).
    }
  }

  saveSoon() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.saveNow();
    }, 400);
    if (this.saveTimer.unref) this.saveTimer.unref();
  }

  saveNow() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const out = { version: 1, rooms: {} };
      for (const [id, v] of this.rooms) out.rooms[id] = v;
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(out));
      fs.renameSync(tmp, this.file);
    } catch (_) { /* 디스크가 없어도 방은 메모리에서 계속 돕니다 */ }
  }

  has(roomId) {
    return this.rooms.has(roomId);
  }

  /**
   * 입장 검사. 방이 없으면 이 비밀번호로 새로 만듭니다.
   * @returns {{ok:boolean, created:boolean, error?:string}}
   */
  join(roomId, password) {
    const id = normalizeRoomId(roomId);
    if (!id) return { ok: false, created: false, error: '방 아이디는 한글·영문·숫자와 . _ - 로 1~64자까지 쓸 수 있습니다.' };
    const pass = normalizePassword(password);
    if (!pass) return { ok: false, created: false, error: '비밀번호를 1~64자로 입력해 주세요.' };

    const now = Date.now();
    const room = this.rooms.get(id);
    if (!room) {
      // 새로 만드는 방만 4자 규칙 — v1.0.4 앱과 같은 규칙입니다(앱에서 먼저 막습니다).
      if (id.length < MIN_ROOM_ID) {
        return { ok: false, created: false, error: '방 이름은 최소 ' + MIN_ROOM_ID + '자 이상이어야 합니다.' };
      }
      if (pass.length < MIN_PASSWORD) {
        return { ok: false, created: false, error: '비밀번호는 최소 ' + MIN_PASSWORD + '자 이상이어야 합니다.' };
      }
      const salt = crypto.randomBytes(16).toString('hex');
      this.rooms.set(id, {
        salt,
        hash: hashPassword(pass, salt),
        createdAt: now,
        lastSeenAt: now,
      });
      this.saveSoon();
      return { ok: true, created: true };
    }
    const want = hashPassword(pass, room.salt);
    if (!safeEqualHex(want, room.hash)) {
      return { ok: false, created: false, error: `비밀번호가 맞지 않습니다. 방 ${id} 의 비밀번호를 확인해 주세요.` };
    }
    room.lastSeenAt = now;
    this.saveSoon();
    return { ok: true, created: false };
  }

  count() {
    return this.rooms.size;
  }

  forget(roomId) {
    if (this.rooms.delete(roomId)) this.saveSoon();
  }
}

module.exports = { RoomStore, hashPassword, safeEqualHex, normalizeRoomId, normalizePassword, normalizeNick, MIN_ROOM_ID, MIN_PASSWORD };
