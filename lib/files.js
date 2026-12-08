'use strict';
// dW_Bluetalk 중계 서버 — 파일 보관소 (스트리밍 업로드/다운로드 + TTL 정리)
//
// 큰 파일도 메모리에 올리지 않습니다. 업로드는 요청 본문을 그대로 디스크로 흘려보내고,
// 다운로드는 파일 읽기 스트림을 그대로 응답에 붙입니다.
// Render 무료 플랜(디스크 512MB·RAM 512MB)에서도 안전하도록 총 용량·파일 수·보관 시간에 상한을 둡니다.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream/promises');

const SAFE_ID = /^[0-9a-f]{24}$/;

class FileStore {
  /**
   * @param {object} opt
   * @param {string} opt.dir       파일을 둘 폴더
   * @param {number} opt.maxBytes  한 파일 최대 크기
   * @param {number} opt.ttlMs     보관 시간(이 시간이 지나면 지움)
   * @param {number} opt.maxTotalBytes 전체 보관 용량 상한
   */
  constructor(opt) {
    this.dir = opt.dir;
    this.maxBytes = opt.maxBytes || 200 * 1024 * 1024;
    this.ttlMs = opt.ttlMs || 24 * 3600 * 1000;
    this.maxTotalBytes = opt.maxTotalBytes || 380 * 1024 * 1024;
    this.index = new Map();   // id -> {id, room, name, size, mime, sha256, createdAt, by}
    fs.mkdirSync(this.dir, { recursive: true });
    this.loadIndex();
  }

  loadIndex() {
    let files = [];
    try { files = fs.readdirSync(this.dir); } catch (_) { return; }
    for (const f of files) {
      if (!f.endsWith('.json')) continue;
      try {
        const meta = JSON.parse(fs.readFileSync(path.join(this.dir, f), 'utf8'));
        if (meta && SAFE_ID.test(meta.id) && fs.existsSync(this.pathOf(meta.id))) this.index.set(meta.id, meta);
      } catch (_) { /* 깨진 기록은 건너뜀 */ }
    }
  }

  pathOf(id) {
    return path.join(this.dir, id);
  }

  totalBytes() {
    let n = 0;
    for (const m of this.index.values()) n += m.size || 0;
    return n;
  }

  /**
   * 스트림을 받아 파일로 저장합니다.
   * @param {import('stream').Readable} stream
   * @returns {Promise<object>} 저장된 파일 정보. 크기 초과면 error.code='too_large'
   */
  async save(stream, opt) {
    const id = crypto.randomBytes(12).toString('hex');
    const dest = this.pathOf(id);
    const hash = crypto.createHash('sha256');
    let size = 0;
    let tooLarge = false;

    const counter = new (require('stream').Transform)({
      transform: (chunk, _enc, cb) => {
        size += chunk.length;
        if (size > this.maxBytes) {
          // 상한을 넘으면 더 쓰지 않고 **읽기만 계속** 합니다(그래야 클라이언트가
          // 연결 끊김(ECONNRESET) 대신 413 안내를 제대로 받습니다).
          tooLarge = true;
          cb();
          return;
        }
        hash.update(chunk);
        cb(null, chunk);
      },
    });

    try {
      await pipeline(stream, counter, fs.createWriteStream(dest));
    } catch (e) {
      try { fs.unlinkSync(dest); } catch (_) { }
      throw e;
    }

    if (tooLarge) {
      try { fs.unlinkSync(dest); } catch (_) { }
      const err = new Error('파일이 너무 큽니다. 한 파일은 ' + Math.floor(this.maxBytes / (1024 * 1024)) + 'MB까지 보낼 수 있습니다.');
      err.code = 'too_large';
      throw err;
    }

    if (size === 0) {
      try { fs.unlinkSync(dest); } catch (_) { }
      const err = new Error('빈 파일은 보낼 수 없습니다.');
      err.code = 'empty';
      throw err;
    }

    const sha256 = hash.digest('hex');
    if (opt.sha256 && String(opt.sha256).toLowerCase() !== sha256) {
      try { fs.unlinkSync(dest); } catch (_) { }
      const err = new Error('파일이 전송 중에 달라졌습니다(체크섬 불일치).');
      err.code = 'checksum';
      throw err;
    }

    const meta = {
      id,
      room: opt.room,
      name: opt.name,
      size,
      mime: opt.mime || 'application/octet-stream',
      sha256,
      createdAt: Date.now(),
      by: opt.by || '',
    };
    this.index.set(id, meta);
    try {
      fs.writeFileSync(path.join(this.dir, id + '.json'), JSON.stringify(meta));
    } catch (_) { }
    return meta;
  }

  get(id) {
    if (!SAFE_ID.test(String(id))) return null;
    return this.index.get(id) || null;
  }

  remove(id) {
    const meta = this.get(id);
    if (!meta) return false;
    this.index.delete(id);
    try { fs.unlinkSync(this.pathOf(id)); } catch (_) { }
    try { fs.unlinkSync(path.join(this.dir, id + '.json')); } catch (_) { }
    return true;
  }

  /** 보관 시간이 지난 파일을 지웁니다. */
  cleanup(now) {
    const t = now || Date.now();
    let removed = 0;
    for (const [id, m] of [...this.index]) {
      if (t - (m.createdAt || 0) > this.ttlMs) {
        this.remove(id);
        removed++;
      }
    }
    return removed;
  }

  /** 전체 용량이 상한을 넘으면 오래된 것부터 지웁니다. */
  trimToLimit() {
    const all = [...this.index.values()].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    let total = this.totalBytes();
    while (total > this.maxTotalBytes && all.length) {
      const m = all.shift();
      total -= m.size || 0;
      this.remove(m.id);
    }
  }

  stats() {
    return { files: this.index.size, bytes: this.totalBytes(), maxBytes: this.maxBytes, ttlMs: this.ttlMs };
  }
}

module.exports = { FileStore };
