/* =========================================================================
 * dW_Calendar 웹 — 메모 고정 · 색 (안드로이드 Calendar+ 와 같은 드라이브 파일, v1.0.16)
 *  · 앱이 쓰는 드라이브 파일 dW_calendar_memo_sync.json (폴더 dW_Calendar_백업) 을 읽어
 *    고정(📌)·카드 색을 그대로 보여 줌 — 고정된 메모는 맨 위
 *  · 웹에서 📌 를 누르면 같은 파일에 적어 폰·태블릿과 함께 맞춤
 *  · 권한: drive.file (이 앱이 만든 드라이브 파일만 보임)
 * 제작자 도희아빠
 * ========================================================================= */
'use strict';

const MM = { FILE: 'dW_calendar_memo_sync.json', FOLDER: 'dW_Calendar_백업', fileId: null, doc: null, map: new Map(), needScope: false, loading: false };
const MEMO_COLORS_LIGHT = ['#FFFFFF', '#FFF1E6', '#FFF8D6', '#E6F6EC', '#E3F4F6', '#E7F0FF', '#EFE9FB', '#FCE8F1', '#EFF1F4', '#FFFDE7'];
const MEMO_COLORS_DARK = ['#1B2029', '#3A2A1E', '#3A3418', '#1E3328', '#18323A', '#1C2A44', '#2C2440', '#3A2230', '#272B33', '#33301A'];
const DRIVE = 'https://www.googleapis.com/drive/v3';

async function driveFetch(url, opts) {
  const res = await fetch(url, Object.assign({}, opts, { headers: Object.assign({ Authorization: 'Bearer ' + S.token }, (opts && opts.headers) || {}) }));
  if (res.status === 401) throw new AuthError('unauthorized');
  if (res.status === 403) { MM.needScope = true; throw new Error('scope'); }
  if (!res.ok) throw new Error('drive ' + res.status);
  return res;
}

async function findMetaFile() {
  const q = encodeURIComponent(`name='${MM.FILE}' and trashed=false`);
  const j = await (await driveFetch(`${DRIVE}/files?q=${q}&spaces=drive&pageSize=5&orderBy=modifiedTime desc&fields=files(id,name)`)).json();
  return (j.files && j.files[0] && j.files[0].id) || null;
}

async function loadMemoMeta() {
  if (!S.token || MM.loading) return;
  MM.loading = true;
  try {
    MM.fileId = MM.fileId || await findMetaFile();
    if (!MM.fileId) { MM.doc = { app: 'dW_calendar', kind: 'memo_meta', items: [], tombs: {} }; }
    else {
      const txt = await (await driveFetch(`${DRIVE}/files/${MM.fileId}?alt=media`)).text();
      try { MM.doc = JSON.parse(txt || '{}'); } catch (e) { MM.doc = {}; }
      MM.doc.items = MM.doc.items || []; MM.doc.tombs = MM.doc.tombs || {};
    }
    MM.map = new Map(MM.doc.items.filter((o) => o && o.key).map((o) => [o.key, o]));
    MM.needScope = false;
  } catch (err) {
    if (err instanceof AuthError) needLogin();
  } finally {
    MM.loading = false;
    sortTasks(); renderTasks();
  }
}

const metaOf = (t) => MM.map.get('t:' + t.id) || null;
const isPinned = (t) => { const m = metaOf(t); return !!(m && m.pinned); };

/* 고정된 메모를 맨 위로 (그 안은 원래 차례) */
const sortTasksBase3 = sortTasks;
sortTasks = function () {
  sortTasksBase3();
  const rank = new Map(S.tasks.map((t, i) => [t, i]));
  S.tasks.sort((a, b) => (isPinned(b) - isPinned(a)) || (rank.get(a) - rank.get(b)));
};

/* 카드에 📌 단추 · 색 입히기 */
const renderTasksBase3 = renderTasks;
renderTasks = function () {
  renderTasksBase3();
  const box = $('taskGrid'); if (!box) return;
  const dark = document.body.dataset.theme !== 'light';
  box.querySelectorAll('.task').forEach((card) => {
    const t = S.tasks.find((x) => x.id === card.dataset.id); if (!t) return;
    const m = metaOf(t);
    const ci = m ? Number(m.color) || 0 : 0;
    if (ci > 0 && ci < 10) { card.style.background = (dark ? MEMO_COLORS_DARK : MEMO_COLORS_LIGHT)[ci]; card.classList.add('tinted'); }
    const pin = document.createElement('button');
    pin.className = 'tpin' + (m && m.pinned ? ' on' : '');
    pin.title = m && m.pinned ? '고정 풀기' : '맨 위에 고정';
    pin.textContent = '📌';
    pin.addEventListener('click', (x) => { x.stopPropagation(); togglePin(t); });
    card.appendChild(pin);
    attachMemoPress(card, t);
  });
  let note = $('pinNote');
  if (MM.needScope) {
    if (!note) {
      note = document.createElement('div'); note.id = 'pinNote'; note.className = 'pinNote';
      note.innerHTML = '📌 앱의 메모 고정·색을 함께 쓰려면 드라이브 권한이 필요합니다 <button class="pill accent">권한 허용</button>';
      note.querySelector('button').addEventListener('click', () => {
        if (!tokenClient) initAuth();
        const prev = tokenClient.callback;
        tokenClient.callback = async (resp) => { tokenClient.callback = prev; if (prev) await prev(resp); MM.needScope = false; loadMemoMeta(); };
        tokenClient.requestAccessToken({ prompt: 'consent' });
      });
      box.before(note);
    }
  } else if (note) note.remove();
};

async function togglePin(t) {
  if (MM.needScope) { toast('먼저 [권한 허용] 을 눌러 주세요'); return; }
  const key = 't:' + t.id;
  const cur = MM.map.get(key) || { key, color: 0, pinned: false };
  const next = Object.assign({}, cur, { pinned: !cur.pinned, updated: Date.now() });
  MM.map.set(key, next);
  sortTasks(); renderTasks();
  try {
    await saveMemoMeta(next);
    toast(next.pinned ? '맨 위에 고정했습니다' : '고정을 풀었습니다');
  } catch (err) {
    MM.map.set(key, cur); sortTasks(); renderTasks();
    if (err instanceof AuthError) needLogin(); else toast('고정을 저장하지 못했습니다' + (MM.needScope ? ' (권한 필요)' : ''));
  }
}

/** 최신 파일을 다시 읽어 이 항목만 바꿔 올림 (폰에서 바꾼 다른 메모는 그대로) */
async function saveMemoMeta(entry) {
  MM.fileId = MM.fileId || await findMetaFile();
  let doc = { app: 'dW_calendar', kind: 'memo_meta', items: [], tombs: {} };
  if (MM.fileId) {
    try { doc = JSON.parse(await (await driveFetch(`${DRIVE}/files/${MM.fileId}?alt=media`)).text() || '{}'); } catch (e) { if (MM.needScope) throw e; }
    doc.items = doc.items || []; doc.tombs = doc.tombs || {};
  }
  const i = doc.items.findIndex((o) => o && o.key === entry.key);
  if (i >= 0) { if ((doc.items[i].updated || 0) <= entry.updated) doc.items[i] = Object.assign({}, doc.items[i], { pinned: entry.pinned, color: entry.color, updated: entry.updated }); }
  else doc.items.push(entry);
  const body = JSON.stringify(doc);
  if (MM.fileId) {
    await driveFetch(`https://www.googleapis.com/upload/drive/v3/files/${MM.fileId}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
  } else {
    // 앱이 아직 파일을 만든 적이 없으면 같은 폴더에 새로 만든다
    const fq = encodeURIComponent(`name='${MM.FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const fj = await (await driveFetch(`${DRIVE}/files?q=${fq}&spaces=drive&pageSize=5&fields=files(id)`)).json();
    let folder = fj.files && fj.files[0] && fj.files[0].id;
    if (!folder) {
      folder = (await (await driveFetch(`${DRIVE}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: MM.FOLDER, mimeType: 'application/vnd.google-apps.folder' }) })).json()).id;
    }
    const meta = (await (await driveFetch(`${DRIVE}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: MM.FILE, mimeType: 'application/json', parents: [folder] }) })).json());
    MM.fileId = meta.id;
    await driveFetch(`https://www.googleapis.com/upload/drive/v3/files/${MM.fileId}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
  }
  MM.doc = doc; MM.map = new Map(doc.items.filter((o) => o && o.key).map((o) => [o.key, o]));
}

/* 메모를 불러올 때마다 고정 정보도 함께 */
const loadTasksBase3 = loadTasks;
loadTasks = async function () { await loadTasksBase3(); await loadMemoMeta(); };


/* ---------------- v1.0.18 메모를 꾹 누르면(또는 오른쪽 클릭) 앱처럼 메뉴 ---------------- */
const MEMO_COLOR_NAMES = ['기본', '살구', '노랑', '연두', '민트', '하늘', '보라', '분홍', '회색', '크림'];

async function setMemoColor(t, ci) {
  if (MM.needScope) { toast('먼저 [권한 허용] 을 눌러 주세요'); return; }
  const key = 't:' + t.id;
  const cur = MM.map.get(key) || { key, color: 0, pinned: false };
  const next = Object.assign({}, cur, { color: ci, updated: Date.now() });
  MM.map.set(key, next); renderTasks();
  try { await saveMemoMeta(next); toast('카드 색을 바꿨습니다'); }
  catch (err) { MM.map.set(key, cur); renderTasks(); if (err instanceof AuthError) needLogin(); else toast('색을 저장하지 못했습니다'); }
}

function closeMemoMenu() { const m = document.querySelector('.memoMenu'); if (m) m.remove(); document.removeEventListener('pointerdown', memoMenuOutside, true); }
function memoMenuOutside(x) { const m = document.querySelector('.memoMenu'); if (m && !m.contains(x.target)) closeMemoMenu(); }

function openMemoMenu(t, x, y) {
  closeMemoMenu();
  const pinned = isPinned(t);
  const m = document.createElement('div');
  m.className = 'memoMenu moveMenu';
  m.innerHTML = `<button data-a="pin">📌 ${pinned ? '고정 해제' : '상단 고정'}</button>`
    + '<button data-a="color">🎨 색 바꾸기</button>'
    + `<button data-a="done">${t.done ? '↩ 완료 취소' : '✓ 완료'}</button>`
    + '<button data-a="del" class="danger">🗑 삭제</button>';
  document.body.appendChild(m);
  m.style.left = Math.max(8, Math.min(window.innerWidth - m.offsetWidth - 8, x)) + 'px';
  m.style.top = Math.max(8, Math.min(window.innerHeight - m.offsetHeight - 8, y)) + 'px';
  m.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const a = b.dataset.a;
    if (a === 'pin') { closeMemoMenu(); togglePin(t); }
    else if (a === 'done') { closeMemoMenu(); toggleTask(t); }
    else if (a === 'del') { closeMemoMenu(); confirmBox('메모 삭제', '이 메모를 삭제할까요?\n\n' + t.title).then((ok) => { if (ok) deleteTask(t); }); }
    else if (a === 'color') {
      const cur = (metaOf(t) || {}).color || 0;
      const dark = document.body.dataset.theme !== 'light';
      m.innerHTML = '<div class="xHint" style="padding:4px 8px">카드 색</div><div class="memoSw">'
        + MEMO_COLOR_NAMES.map((n, i) => `<button data-c="${i}" title="${n}" class="${i === cur ? 'on' : ''}" style="background:${(dark ? MEMO_COLORS_DARK : MEMO_COLORS_LIGHT)[i]}">${i === cur ? '✓' : ''}</button>`).join('') + '</div>';
      m.querySelectorAll('[data-c]').forEach((s) => s.addEventListener('click', (ev) => { ev.stopPropagation(); closeMemoMenu(); setMemoColor(t, Number(s.dataset.c)); }));
    }
  });
  setTimeout(() => document.addEventListener('pointerdown', memoMenuOutside, true), 0);
}

/* 마우스: 누른 채 움직이면 바로 끌어 순서 바꾸기(상하좌우), 가만히 0.55초 누르면 메뉴
 * 손가락: 0.55초 집은 뒤 움직이면 끌기, 그대로 0.85초면 메뉴, 먼저 움직이면 스크롤 (앱과 같음) */
function attachMemoPress(card, t) {
  let timer = null, menuTimer = null, sx = 0, sy = 0, fired = 0, armed = false, held = false, touch = false;
  const cancel = () => { if (timer) clearTimeout(timer); if (menuTimer) clearTimeout(menuTimer); timer = menuTimer = null; armed = false; held = false; document.removeEventListener('pointermove', onMove, true); };
  const openMenu = () => { cancel(); fired = Date.now(); if (navigator.vibrate) try { navigator.vibrate(20); } catch (e) {} openMemoMenu(t, sx, sy); };
  const beginDrag = (p) => { cancel(); fired = Date.now(); closeMemoMenu(); startDrag({ preventDefault() {} }, t, card); };
  const onMove = (p) => {
    if (!armed) return;
    const far = Math.hypot(p.clientX - sx, p.clientY - sy);
    if (touch) { if (held && far > 8) { p.preventDefault(); beginDrag(p); } else if (!held && far > 8) cancel(); }
    else if (far > 5 && (p.buttons & 1)) { p.preventDefault(); beginDrag(p); }
  };
  card.addEventListener('pointerdown', (p) => {
    if (p.button !== 0 || p.target.closest('.tdrag,.tcheck,.tpin')) return;
    sx = p.clientX; sy = p.clientY; cancel(); armed = true; touch = p.pointerType !== 'mouse';
    if (touch) {
      timer = setTimeout(() => { held = true; if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {} }, 550);
      menuTimer = setTimeout(openMenu, 850);
    } else { p.preventDefault(); timer = setTimeout(openMenu, 550); }
    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('pointerup', () => { if (touch && held && armed) openMenu(); else cancel(); }, { once: true, capture: true });
  });
  card.addEventListener('contextmenu', (x) => { x.preventDefault(); cancel(); fired = Date.now(); sx = x.clientX; sy = x.clientY; openMemoMenu(t, sx, sy); });
  // 꾹 눌러 메뉴가 열린 뒤의 클릭은 편집 창을 열지 않게
  // v1.0.19: 메뉴를 연(또는 끈) 누르기 뒤의 클릭은 시간과 상관없이 한 번 막는다 (오래 누르고 있다 떼도 편집 창 안 열림)
  card.addEventListener('click', (x) => { if (fired) { fired = 0; x.stopPropagation(); x.preventDefault(); } }, true);
  card.addEventListener('pointerdown', () => { if (fired && Date.now() - fired > 3000) fired = 0; }, true);
}
