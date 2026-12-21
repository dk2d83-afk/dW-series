/* =========================================================================
 * dW_Calendar 웹 — 일정 옮기기 (안드로이드 Calendar+ 와 같은 방식)
 *  · 날짜 상세 창에서 일정을 길게 눌러(0.4초) 달력의 다른 날짜로 끌어다 놓기
 *  · 아래쪽 휴지통에 놓으면 삭제
 *  · 위쪽 ‹ › 단추 위에 잠깐 머물면 이전·다음 달로 넘어감
 *  · [↪] 버튼: 내일로 / 다음 주로 / 날짜 고르기
 *  · 반복 일정은 '이 회차만' 옮김
 * 제작자 도희아빠
 * ========================================================================= */
'use strict';

const DRAG = { ev: null, ghost: null, trash: null, over: null, overTrash: false, edgeTimer: null, edgeDir: 0, justDropped: 0 };

/** v1.0.14: 구글이 저장하고 돌려준 일정 하나만 화면에 바로 반영 (전체를 다시 받지 않음 → 되돌아가는 깜빡임 없음) */
function applySaved(ev, j) {
  if (j && j.id && j.status !== 'cancelled') {
    const n = normalizeEvent(j, calById(ev.calId) || { id: ev.calId, name: ev.calName, color: ev.baseColor });
    if (n) {
      const i = S.events.findIndex((e) => e.id === ev.id && e.calId === ev.calId);
      if (i >= 0) S.events[i] = n; else S.events.push(n);
    }
  }
  renderGrid(); if (S.sel) renderSheet();
}

/** 일정을 days 일만큼 옮긴다 (시각·길이는 그대로) */
async function moveEventBy(ev, days) {
  if (!ev || !days) return;
  const cal = calById(ev.calId);
  if (cal && !cal.writable) { toast('읽기 전용 캘린더라 옮길 수 없습니다'); return; }
  if (ev.recurring && !(await confirmBox('반복 일정 옮기기', '반복 일정입니다.\n이 회차만 옮길까요? (다른 회차는 그대로)', '이 회차만 옮기기', false))) return;
  const raw = ev.raw || {};
  const body = {};
  if (ev.allDay) {
    const s = addDays(new Date(raw.start.date + 'T00:00:00'), days);
    const e = addDays(new Date(((raw.end && raw.end.date) || raw.start.date) + 'T00:00:00'), days);
    body.start = { date: isoOf(s) };
    body.end = { date: isoOf(e > s ? e : addDays(s, 1)) };
  } else {
    const ms = days * 86400000;
    const tz = (raw.start && raw.start.timeZone) || 'Asia/Seoul';
    body.start = { dateTime: new Date(+ev.start + ms).toISOString(), timeZone: tz };
    body.end = { dateTime: new Date(+ev.end + ms).toISOString(), timeZone: (raw.end && raw.end.timeZone) || tz };
  }
  // 화면 먼저 옮겨 두고(빠르게 보이게), 실패하면 되돌림
  const before = { start: ev.start, end: ev.end };
  ev.start = addDays(ev.start, days); ev.end = addDays(ev.end, days);
  renderGrid(); if (S.sel) renderSheet();
  try {
    const j = await api(`/calendar/v3/calendars/${encodeURIComponent(ev.calId)}/events/${encodeURIComponent(ev.id)}`,
      { method: 'PATCH', body });
    const t = ev.start;
    toast(`${t.getMonth() + 1}월 ${t.getDate()}일로 옮겼습니다`);
    applySaved(ev, j);
  } catch (err) {
    ev.start = before.start; ev.end = before.end;
    renderGrid(); if (S.sel) renderSheet();
    if (err instanceof AuthError) needLogin();
    else toast('옮기기 실패: ' + err.message);
  }
}

function dayDiff(from, to) {
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const b = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / 86400000);
}

/** 일정 줄에 [↪] 빠른 옮기기 메뉴 */
function openMoveMenu(ev, anchor) {
  closeMoveMenu();
  const base = S.sel || ev.start;
  const m = document.createElement('div');
  m.className = 'moveMenu';
  m.innerHTML = '<button data-d="1">내일로</button><button data-d="7">다음 주로</button>'
    + '<label>날짜 고르기 <input type="date" value="' + isoOf(base) + '"></label>';
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  m.style.top = Math.min(window.innerHeight - m.offsetHeight - 8, r.bottom + 4) + 'px';
  m.style.left = Math.max(8, Math.min(window.innerWidth - m.offsetWidth - 8, r.right - m.offsetWidth)) + 'px';
  m.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    closeMoveMenu(); moveEventBy(ev, Number(b.dataset.d));
  }));
  m.querySelector('input').addEventListener('change', (x) => {
    const v = x.target.value; if (!v) return;
    closeMoveMenu(); moveEventBy(ev, dayDiff(base, new Date(v + 'T00:00:00')));
  });
  setTimeout(() => document.addEventListener('pointerdown', moveMenuOutside, true), 0);
}
function moveMenuOutside(x) { const m = document.querySelector('.moveMenu'); if (m && !m.contains(x.target)) closeMoveMenu(); }
function closeMoveMenu() {
  document.removeEventListener('pointerdown', moveMenuOutside, true);
  const m = document.querySelector('.moveMenu'); if (m) m.remove();
}

/** 날짜 상세 창의 일정 줄에 길게 눌러 끌기 붙이기 (renderSheet 뒤에 호출) */
function attachSheetDrag() {
  document.querySelectorAll('#sheetEvents .sev').forEach((row) => {
    const ev = S.events.find((e) => e.id === row.dataset.id && e.calId === row.dataset.cal);
    if (!ev) return;
    const mv = document.createElement('button');
    mv.className = 'sevMove'; mv.title = '다른 날로 옮기기 (길게 눌러 끌어도 됨)'; mv.textContent = '↪';
    mv.addEventListener('click', (x) => { x.stopPropagation(); openMoveMenu(ev, mv); });
    row.insertBefore(mv, row.querySelector('.sevDel'));

    let timer = null, sx = 0, sy = 0;
    const cancel = () => { if (timer) { clearTimeout(timer); timer = null; } };
    row.addEventListener('pointerdown', (p) => {
      if (p.button !== 0 || p.target.closest('button,.sevCheck')) return;
      sx = p.clientX; sy = p.clientY;
      cancel();
      timer = setTimeout(() => { timer = null; evStartDrag(ev, row, sx, sy); }, 400);
      document.addEventListener('pointerup', cancel, { once: true, capture: true });   // 어디서 떼든 풀기
    });
    row.addEventListener('pointermove', (p) => { if (timer && Math.hypot(p.clientX - sx, p.clientY - sy) > 8) cancel(); });
    row.addEventListener('pointerup', cancel);
    row.addEventListener('pointercancel', cancel);
    row.addEventListener('contextmenu', (x) => x.preventDefault());
    // 끌고 난 뒤의 클릭은 무시 (편집 창이 뜨지 않게)
    row.addEventListener('click', (x) => { if (Date.now() - DRAG.justDropped < 400) { x.stopPropagation(); x.preventDefault(); } }, true);
  });
}

function evStartDrag(ev, row, x, y) {
  const cal = calById(ev.calId);
  if (cal && !cal.writable) { toast('읽기 전용 캘린더라 옮길 수 없습니다'); return; }
  if (navigator.vibrate) try { navigator.vibrate(25); } catch (e) {}
  DRAG.ev = ev;
  try { window.getSelection().removeAllRanges(); } catch (e) {}
  document.body.classList.add('dragging');
  const g = document.createElement('div');
  g.className = 'dragGhost';
  g.style.background = ev.done ? '#8a8f98' : ev.baseColor;
  g.textContent = ev.title;
  // v1.0.10: 잡은 블록 모양 그대로, 잡은 점이 커서 끝에 붙어 따라오게
  const rr = row.getBoundingClientRect();
  const gw = Math.min(rr.width, 320);
  g.style.width = gw + 'px'; g.style.height = Math.min(rr.height, 40) + 'px'; g.style.padding = '0 6px';
  g.style.lineHeight = Math.min(rr.height, 40) + 'px';
  DRAG.offX = Math.max(4, Math.min(x - rr.left, gw - 4));
  DRAG.offY = Math.max(2, Math.min(y - rr.top, Math.min(rr.height, 40) - 2));
  document.body.appendChild(g);
  DRAG.ghost = g;
  const t = document.createElement('div');
  t.className = 'dragTrash'; t.textContent = '🗑 여기(아래쪽)에 놓으면 삭제';
  document.body.appendChild(t);
  DRAG.trash = t;
  moveGhost(x, y);
  document.addEventListener('pointermove', onDragMove, true);
  document.addEventListener('pointerup', onDragEnd, true);
  document.addEventListener('pointercancel', onDragCancel, true);
  DRAG.safety = setTimeout(onDragCancel, 15000);
}

function moveGhost(x, y) {
  const g = DRAG.ghost; if (!g) return;
  // v1.0.8: 미리보기는 마우스 끝 바로 오른쪽 아래 (놓이는 칸 = 마우스 끝이 가리키는 칸)
  g.style.left = (x - (DRAG.offX || 0)) + 'px';
  g.style.top = (y - (DRAG.offY || 0)) + 'px';
  // 휴지통
  const tr = DRAG.trash.getBoundingClientRect();
  DRAG.overTrash = y >= tr.top - 6;
  DRAG.trash.classList.toggle('hot', DRAG.overTrash);
  // 날짜 칸
  g.style.display = 'none';
  const el = document.elementFromPoint(x, y);
  g.style.display = '';
  const day = !DRAG.overTrash && el ? el.closest('#grid .day') : null;
  if (day !== DRAG.over) {
    if (DRAG.over) DRAG.over.classList.remove('drop');
    DRAG.over = day;
    if (day) day.classList.add('drop');
  }
  // v1.0.8: 위쪽 ‹ › 단추 위에 0.7초 머물 때만 달 넘기기 (달력 칸 안에서는 넘어가지 않음)
  const nav = el && !DRAG.overTrash ? el.closest('#prevBtn,#nextBtn') : null;
  const dir = nav ? (nav.id === 'prevBtn' ? -1 : 1) : 0;
  if (dir !== DRAG.edgeDir) {
    DRAG.edgeDir = dir;
    document.querySelectorAll('#prevBtn,#nextBtn').forEach((b) => b.classList.toggle('dropNav', b === nav));
    if (DRAG.edgeTimer) { clearInterval(DRAG.edgeTimer); DRAG.edgeTimer = null; }
    if (dir) DRAG.edgeTimer = setInterval(() => shiftMonth(DRAG.edgeDir), 700);
  }
}

function onDragMove(p) { p.preventDefault(); moveGhost(p.clientX, p.clientY); }

function endDragUi() {
  document.removeEventListener('pointermove', onDragMove, true);
  document.removeEventListener('pointerup', onDragEnd, true);
  document.removeEventListener('pointercancel', onDragCancel, true);
  if (DRAG.safety) clearTimeout(DRAG.safety);
  if (DRAG.edgeTimer) clearInterval(DRAG.edgeTimer);
  if (DRAG.ghost) DRAG.ghost.remove();
  if (DRAG.trash) DRAG.trash.remove();
  if (DRAG.over) DRAG.over.classList.remove('drop');
  document.querySelectorAll('.dropNav').forEach((b) => b.classList.remove('dropNav'));
  document.body.classList.remove('dragging');
  const r = { ev: DRAG.ev, over: DRAG.over, trash: DRAG.overTrash, from: DRAG.from };
  Object.assign(DRAG, { from: null, ev: null, ghost: null, trash: null, over: null, overTrash: false, edgeTimer: null, edgeDir: 0, safety: null, justDropped: Date.now() });
  return r;
}

function onDragCancel() { if (DRAG.ev) endDragUi(); }

function onDragEnd(p) {
  if (!DRAG.ev) return;
  p.preventDefault();
  const r = endDragUi();
  if (r.trash) {
    deleteEvent(r.ev);             // 확인 창은 deleteEvent 가 띄움
    return;
  }
  if (!r.over) return;                      // 칸 밖에서 놓으면 아무 일 없음
  const [y, m, d] = r.over.dataset.date.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const from = r.from ? r.from
    : (S.sel && r.ev.start < addDays(S.sel, 1) && r.ev.end >= S.sel ? S.sel : r.ev.start);
  const n = dayDiff(from, target);
  if (n) moveEventBy(r.ev, n);
}

/* v1.0.6: 달력의 일정 막대를 바로 끌어 옮기기
 *  · 마우스: 누른 채 조금 움직이면 바로 끌기 시작 (그냥 누르면 편집 창)
 *  · 손가락: 0.4초 길게 누른 뒤 끌기 (그냥 밀면 화면 스크롤)
 *  · 여러 날 일정은 잡은 날짜 기준으로 같은 만큼 옮김 */
function dayUnder(x, y, skip) {
  if (skip) skip.style.visibility = 'hidden';
  const el = document.elementFromPoint(x, y);
  if (skip) skip.style.visibility = '';
  const d = el && el.closest('#grid .day');
  if (!d) return null;
  const [yy, mm, dd] = d.dataset.date.split('-').map(Number);
  return new Date(yy, mm - 1, dd);
}

function attachBarDrag() {
  document.querySelectorAll('#grid .bar').forEach((bar) => {
    const ev = S.events.find((e) => e.id === bar.dataset.ev && e.calId === bar.dataset.cal);
    if (!ev) return;
    let timer = null, sx = 0, sy = 0, armed = false, touch = false;
    const reset = () => { if (timer) clearTimeout(timer); timer = null; armed = false; };
    const begin = () => {
      reset();
      const from = dayUnder(sx, sy, bar);
      evStartDrag(ev, bar, sx, sy);
      if (DRAG.ev) DRAG.from = from;
    };
    bar.addEventListener('pointerdown', (p) => {
      if (p.button !== 0) return;
      sx = p.clientX; sy = p.clientY; touch = p.pointerType !== 'mouse'; armed = true;
      if (touch) timer = setTimeout(begin, 400);
      document.addEventListener('pointerup', reset, { once: true, capture: true });   // 막대 밖에서 떼도 풀기
      if (!touch) p.preventDefault();                                                   // 글자 선택 막기
    });
    const onMove = (p) => {
      if (!armed || DRAG.ev) { document.removeEventListener('pointermove', onMove, true); return; }
      const far = Math.hypot(p.clientX - sx, p.clientY - sy);
      if (touch) { if (far > 8) reset(); }
      else if (far > 3 && (p.buttons & 1)) { p.preventDefault(); document.removeEventListener('pointermove', onMove, true); begin(); moveGhost(p.clientX, p.clientY); }
    };
    bar.addEventListener('pointerdown', () => document.addEventListener('pointermove', onMove, true));
    bar.addEventListener('pointerup', reset);
    bar.addEventListener('pointercancel', reset);
    bar.addEventListener('contextmenu', (x) => x.preventDefault());
    bar.addEventListener('click', (x) => { if (Date.now() - DRAG.justDropped < 400) { x.stopPropagation(); x.preventDefault(); } }, true);
  });
}
