/* =========================================================================
 * dW_Calendar 웹 — 일 · 주 · 월 보기 (v1.0.9)
 *  · 위쪽 [일][주][월] 로 바꿈 (이 브라우저에 기억)
 *  · 일·주: 세로 시간표 — 종일 일정은 맨 위 줄, 시간 일정은 시간 칸에 블록
 *  · 빈 칸을 누르면 그 날·그 시각으로 새 일정, 블록을 누르면 편집
 *  · 블록을 끌면 다른 날·다른 시각으로 옮김 (15분 단위), 종일 일정은 날짜만
 *  · ‹ › 는 일 보기에서 하루, 주 보기에서 한 주씩
 * 제작자 도희아빠
 * ========================================================================= */
'use strict';

const TV = { hourH: 48, gutter: 46 };
S.mode = (store.get && store.get('mode', 'month')) || 'month';
S.focus = new Date();

/* ---------- 보기 전환 단추 ---------- */
(function setupModeBar() {
  const tabs = document.querySelector('.tabs');
  if (!tabs || $('modeBar')) return;
  const bar = document.createElement('div');
  bar.id = 'modeBar'; bar.className = 'modeBar';
  bar.innerHTML = '<button data-m="day">일</button><button data-m="week">주</button><button data-m="month">월</button>';
  tabs.appendChild(bar);
  bar.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.m)));
  const tv = document.createElement('div');
  tv.id = 'timeView'; tv.className = 'timeView'; tv.hidden = true;
  $('viewMonth').appendChild(tv);
  // 오늘 · 제목 단추는 일·주 보기에서도 오늘로
  ['todayBtn', 'titleBtn'].forEach((id) => $(id).addEventListener('click', () => { S.focus = new Date(); }, true));
})();

function setMode(m) {
  S.mode = m;
  try { store.set('mode', m); } catch (e) {}
  if (m !== 'month') {
    const f = S.sel || S.focus || new Date();
    S.focus = new Date(f.getFullYear(), f.getMonth(), f.getDate());
    if (S.sel) closeSheet();
    if (S.focus.getMonth() !== S.cursor.getMonth() || S.focus.getFullYear() !== S.cursor.getFullYear()) {
      gotoMonth(S.focus.getFullYear(), S.focus.getMonth()); return;
    }
  }
  renderTitle(); renderGrid();
}

/* ---------- 보기마다 그리기 ---------- */
const renderGridMonth = renderGrid;
renderGrid = function () {
  const month = S.mode === 'month';
  document.querySelectorAll('#modeBar button').forEach((b) => b.classList.toggle('on', b.dataset.m === S.mode));
  $('weekHead').hidden = !month;
  document.querySelector('#viewMonth .gridwrap').hidden = !month;
  const tv = $('timeView'); if (tv) tv.hidden = month;
  if (month) renderGridMonth(); else renderTimeView();
};

const shiftMonthBase = shiftMonth;
shiftMonth = function (n) {
  if (S.mode === 'month') return shiftMonthBase(n);
  const f = addDays(S.focus, n * (S.mode === 'week' ? 7 : 1));
  S.focus = f;
  const days = viewDays();
  // 보이는 날이 지금 불러온 달 범위를 벗어나면 그 달로 다시 불러옴
  const mid = days[Math.floor(days.length / 2)];
  if (mid.getMonth() !== S.cursor.getMonth() || mid.getFullYear() !== S.cursor.getFullYear()) gotoMonth(mid.getFullYear(), mid.getMonth());
  else { renderTitle(); renderGrid(); }
};

const renderTitleBase = renderTitle;
renderTitle = function () {
  if (S.mode === 'month' || !S.focus) return renderTitleBase();
  const days = viewDays(), a = days[0], b = days[days.length - 1];
  $('titleBtn').textContent = S.mode === 'day'
    ? `${a.getFullYear()}년 ${a.getMonth() + 1}월 ${a.getDate()}일 (${WD[a.getDay()]})`
    : `${a.getFullYear()}년 ${a.getMonth() + 1}.${a.getDate()} – ${b.getMonth() + 1}.${b.getDate()}`;
};

/** 화면에서 한 시간이 차지하는 실제 픽셀 (확대·축소 반영) */
function hourPx(col) { const c = col || document.querySelector('.tvCol'); return c ? c.getBoundingClientRect().height / 24 : TV.hourH; }

function viewDays() {
  const f = new Date(S.focus.getFullYear(), S.focus.getMonth(), S.focus.getDate());
  if (S.mode === 'day') return [f];
  const s = addDays(f, -f.getDay());
  return [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(s, i));
}

/** 하루 안의 시간 일정을 겹치지 않게 칸 나누기 */
function layoutDay(list) {
  const items = list.map((e) => ({ e, s: e._s, t: e._t })).sort((a, b) => a.s - b.s || b.t - a.t);
  const out = []; let group = [], groupEnd = -1;
  const flush = () => {
    const cols = [];
    for (const it of group) {
      let c = 0; while (cols[c] != null && cols[c] > it.s) c++;
      cols[c] = it.t; it.col = c;
    }
    group.forEach((it) => { it.cols = cols.length; out.push(it); });
    group = []; groupEnd = -1;
  };
  for (const it of items) { if (group.length && it.s >= groupEnd) flush(); group.push(it); groupEnd = Math.max(groupEnd, it.t); }
  if (group.length) flush();
  return out;
}

function renderTimeView() {
  const tv = $('timeView'); if (!tv) return;
  renderTitle();
  const days = viewDays();
  const today = new Date();
  const H = TV.hourH;
  const prevScroll = tv.querySelector('.tvBody') ? tv.querySelector('.tvBody').scrollTop : null;

  // 머리줄 + 종일 줄
  let head = `<div class="tvHead" style="grid-template-columns:${TV.gutter}px repeat(${days.length},minmax(0,1fr))"><div></div>`;
  let allRow = `<div class="tvAll" style="grid-template-columns:${TV.gutter}px repeat(${days.length},minmax(0,1fr))"><div class="tvAllLbl">종일</div>`;
  let cols = '';
  days.forEach((d, i) => {
    const wd = d.getDay();
    const hol = holidayTextFor(d.getFullYear(), d.getMonth() + 1, d.getDate());
    const cls = ['tvDay']; if (sameDay(d, today)) cls.push('today'); if (wd === 0 || hol) cls.push('sun'); if (wd === 6) cls.push('sat');
    head += `<div class="${cls.join(' ')}" data-iso="${isoOf(d)}"><span class="wd">${WD[wd]}</span><b>${d.getDate()}</b>${hol ? `<small>${esc(hol)}</small>` : ''}</div>`;
    const evs = eventsOn(d);
    const alls = evs.filter((e) => e.allDay || !sameDay(e.start, e.end) && (e.end - e.start) >= 86400000);
    allRow += `<div class="tvAllCell" data-iso="${isoOf(d)}">` + alls.map((e) =>
      `<div class="tvChip" data-ev="${esc(e.id)}" data-cal="${esc(e.calId)}" style="background:${e.done ? '#8a8f98' : e.baseColor}" title="${esc(e.title)}">${esc(ddayPrefix ? ddayPrefix(e) : '')}${esc(e.title)}</div>`).join('') + '</div>';
    // 시간 일정
    const d0 = new Date(d.getFullYear(), d.getMonth(), d.getDate()), d1 = addDays(d0, 1);
    const timed = evs.filter((e) => !alls.includes(e)).map((e) => {
      const s = e.start < d0 ? 0 : (e.start - d0) / 60000;
      const t = e.end > d1 ? 1440 : Math.max(s + 20, (e.end - d0) / 60000);
      return Object.assign(Object.create(Object.getPrototypeOf(e)), e, { _s: s, _t: t, _ref: e });
    });
    const laid = layoutDay(timed);
    cols += `<div class="tvCol${sameDay(d, today) ? ' today' : ''}" data-iso="${isoOf(d)}">` + laid.map((it) => {
      const e = it.e._ref, top = it.s / 60 * H, h = Math.max(18, (it.t - it.s) / 60 * H - 2);
      const w = 100 / it.cols;
      return `<div class="tvEv${e.done ? ' done' : ''}" data-ev="${esc(e.id)}" data-cal="${esc(e.calId)}" `
        + `style="top:${top}px;height:${h}px;left:calc(${it.col * w}% + 1px);width:calc(${w}% - 3px);background:${e.done ? '#8a8f98' : e.baseColor}" title="${esc(e.title)}">`
        + `<b>${esc((typeof ddayPrefix === 'function' ? ddayPrefix(e) : '') + e.title)}</b>${h > 30 ? `<small>${hhmm(e.start)}–${hhmm(e.end)}</small>` : ''}</div>`;
    }).join('') + (sameDay(d, today) ? `<div class="tvNow" style="top:${(today.getHours() * 60 + today.getMinutes()) / 60 * H}px"></div>` : '') + '</div>';
  });
  head += '</div>'; allRow += '</div>';
  let gutter = '<div class="tvGutter">';
  for (let h = 0; h < 24; h++) gutter += `<div style="height:${H}px"><span>${h === 0 ? '' : (h < 12 ? '오전 ' + h : h === 12 ? '오후 12' : '오후 ' + (h - 12))}</span></div>`;
  gutter += '</div>';
  tv.innerHTML = head + allRow
    + `<div class="tvBody"><div class="tvInner" style="grid-template-columns:${TV.gutter}px repeat(${days.length},minmax(0,1fr));height:${24 * H}px">${gutter}${cols}</div></div>`;

  const body = tv.querySelector('.tvBody');
  body.scrollTop = prevScroll != null ? prevScroll : Math.max(0, (days.some((d) => sameDay(d, today)) ? today.getHours() - 2 : 8) * H);

  // 누르기: 빈 칸 → 새 일정, 블록 → 편집, 날짜 머리 → 그 날 일 보기
  tv.querySelectorAll('.tvCol').forEach((col) => col.addEventListener('click', (x) => {
    if (x.target.closest('.tvEv') || Date.now() - DRAG.justDropped < 400) return;
    const r = col.getBoundingClientRect();
    const min = Math.floor(((x.clientY - r.top) / hourPx(col) * 60) / 30) * 30;
    const d = new Date(col.dataset.iso + 'T00:00:00'); d.setMinutes(min);
    openEventEditor(null, d);
    if (typeof setNewStart === 'function') setNewStart(d);
  }));
  tv.querySelectorAll('.tvAllCell').forEach((c) => c.addEventListener('click', (x) => {
    if (x.target.closest('.tvChip')) return;
    const d = new Date(c.dataset.iso + 'T00:00:00');
    openEventEditor(null, d); $('evAllDay').checked = true; syncAllDayFields();
  }));
  tv.querySelectorAll('.tvDay').forEach((c) => c.addEventListener('click', () => {
    if (S.mode === 'week') { S.focus = new Date(c.dataset.iso + 'T00:00:00'); setMode('day'); }
  }));
  tv.querySelectorAll('.tvEv,.tvChip').forEach((el) => {
    const ev = S.events.find((e) => e.id === el.dataset.ev && e.calId === el.dataset.cal);
    if (!ev) return;
    el.addEventListener('click', (x) => { x.stopPropagation(); if (Date.now() - DRAG.justDropped < 400) return; openEventEditor(ev); });
    attachTimeDrag(el, ev, el.classList.contains('tvChip'));
  });
}

/** 새 일정 창의 시작 시각을 눌린 칸 시각으로 */
function setNewStart(d) {
  $('evAllDay').checked = false; syncAllDayFields(); fillRemind('-1');   // 시간 칸을 눌렀으면 그 시각 일정
  $('evStartDate').value = isoOf(d); $('evEndDate').value = isoOf(d);
  $('evStartTime').value = hhmm(d); $('evEndTime').value = hhmm(new Date(+d + 3600000));
}

/* ---------- 시간표에서 끌어 옮기기 ---------- */
function attachTimeDrag(el, ev, allDayChip) {
  let sx = 0, sy = 0, armed = false, touch = false, timer = null, grabMin = 0;
  const reset = () => { armed = false; if (timer) clearTimeout(timer); timer = null; document.removeEventListener('pointermove', onMove, true); };
  const begin = (x, y) => {
    reset();
    const cal = calById(ev.calId);
    if (cal && !cal.writable) { toast('읽기 전용 캘린더라 옮길 수 없습니다'); return; }
    const r = el.getBoundingClientRect();
    grabMin = allDayChip ? 0 : (sy - r.top) / hourPx() * 60;      // 블록 안에서 잡은 위치 (분)
    TD.ev = ev; TD.allDay = allDayChip; TD.grab = grabMin;
    try { window.getSelection().removeAllRanges(); } catch (e) {}
    document.body.classList.add('dragging');
    const g = document.createElement('div');
    g.className = 'dragGhost'; g.style.background = ev.baseColor; g.textContent = ev.title;
    // 잡은 블록 크기 그대로, 잡은 점이 커서 끝에 붙어 따라오게
    g.style.width = Math.min(r.width, 320) + 'px'; g.style.height = Math.min(r.height, 60) + 'px'; g.style.padding = '2px 6px';
    TD.offX = Math.max(4, Math.min(sx - r.left, Math.min(r.width, 320) - 4)); TD.offY = Math.max(2, Math.min(sy - r.top, Math.min(r.height, 60) - 2));
    document.body.appendChild(g); TD.ghost = g;
    document.addEventListener('pointermove', tdMove, true);
    document.addEventListener('pointerup', tdEnd, true);
    tdMove({ clientX: x, clientY: y, preventDefault() {} });
  };
  const onMove = (p) => {
    if (!armed) return;
    const far = Math.hypot(p.clientX - sx, p.clientY - sy);
    if (touch) { if (far > 8) reset(); }
    else if (far > 3 && (p.buttons & 1)) { p.preventDefault(); begin(p.clientX, p.clientY); }
  };
  el.addEventListener('pointerdown', (p) => {
    if (p.button !== 0) return;
    sx = p.clientX; sy = p.clientY; touch = p.pointerType !== 'mouse'; armed = true;
    if (touch) timer = setTimeout(() => begin(sx, sy), 400); else p.preventDefault();
    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('pointerup', reset, { once: true, capture: true });
  });
  el.addEventListener('contextmenu', (x) => x.preventDefault());
}

const TD = { ev: null, ghost: null, target: null, mark: null };

function tdTarget(x, y) {
  TD.ghost.style.display = 'none';
  const el = document.elementFromPoint(x, y);
  TD.ghost.style.display = '';
  if (!el) return null;
  if (TD.allDay) {
    const c = el.closest('.tvAllCell,.tvCol,.tvDay');
    return c ? { day: new Date(c.dataset.iso + 'T00:00:00'), el: c } : null;
  }
  const col = el.closest('.tvCol');
  if (!col) return null;
  const r = col.getBoundingClientRect();
  let min = (y - r.top) / hourPx(col) * 60 - TD.grab;
  min = Math.max(0, Math.min(1425, Math.round(min / 15) * 15));
  const d = new Date(col.dataset.iso + 'T00:00:00'); d.setMinutes(min);
  return { start: d, el: col, min };
}

function tdMove(p) {
  if (!TD.ev) return;
  p.preventDefault();
  TD.ghost.style.left = (p.clientX - TD.offX) + 'px'; TD.ghost.style.top = (p.clientY - TD.offY) + 'px';
  const t = tdTarget(p.clientX, p.clientY);
  TD.target = t;
  if (TD.mark) { TD.mark.remove(); TD.mark = null; }
  document.querySelectorAll('.tvAllCell.drop,.tvDay.drop').forEach((x) => x.classList.remove('drop'));
  if (!t) { TD.ghost.textContent = TD.ev.title; return; }
  if (TD.allDay) { t.el.classList.add('drop'); return; }
  const dur = Math.max(15, (TD.ev.end - TD.ev.start) / 60000);
  const m = document.createElement('div');
  m.className = 'tvMark';
  m.style.top = (t.min / 60 * TV.hourH) + 'px'; m.style.height = (dur / 60 * TV.hourH) + 'px';
  m.textContent = hhmm(t.start);
  t.el.appendChild(m); TD.mark = m;
  TD.ghost.textContent = `${hhmm(t.start)} ${TD.ev.title}`;
}

function tdEnd(p) {
  if (!TD.ev) return;
  p.preventDefault();
  document.removeEventListener('pointermove', tdMove, true);
  document.removeEventListener('pointerup', tdEnd, true);
  const ev = TD.ev, t = TD.target, allDay = TD.allDay;
  if (TD.ghost) TD.ghost.remove();
  if (TD.mark) TD.mark.remove();
  document.querySelectorAll('.drop').forEach((x) => x.classList.remove('drop'));
  document.body.classList.remove('dragging');
  Object.assign(TD, { ev: null, ghost: null, target: null, mark: null });
  DRAG.justDropped = Date.now();
  if (!t) return;
  if (allDay || ev.allDay) {
    const day = t.day || new Date(t.start.getFullYear(), t.start.getMonth(), t.start.getDate());
    const n = dayDiff(ev.start, day); if (n) moveEventBy(ev, n);
    return;
  }
  const delta = t.start - ev.start;
  if (Math.abs(delta) >= 60000) moveEventMs(ev, delta);
}

/** 시간 일정을 delta(밀리초)만큼 옮긴다 (길이 그대로) */
async function moveEventMs(ev, delta) {
  const cal = calById(ev.calId);
  if (cal && !cal.writable) { toast('읽기 전용 캘린더라 옮길 수 없습니다'); return; }
  if (ev.recurring && !(await confirmBox('반복 일정 옮기기', '반복 일정입니다.\n이 회차만 옮길까요? (다른 회차는 그대로)', '이 회차만 옮기기', false))) return;
  const raw = ev.raw || {};
  const tz = (raw.start && raw.start.timeZone) || 'Asia/Seoul';
  const body = {
    start: { dateTime: new Date(+ev.start + delta).toISOString(), timeZone: tz },
    end: { dateTime: new Date(+ev.end + delta).toISOString(), timeZone: (raw.end && raw.end.timeZone) || tz },
  };
  const before = { start: ev.start, end: ev.end };
  ev.start = new Date(+ev.start + delta); ev.end = new Date(+ev.end + delta);
  renderGrid();
  try {
    const j = await api(`/calendar/v3/calendars/${encodeURIComponent(ev.calId)}/events/${encodeURIComponent(ev.id)}`, { method: 'PATCH', body });
    toast(`${ev.start.getMonth() + 1}월 ${ev.start.getDate()}일 ${hhmm(ev.start)} 로 옮겼습니다`);
    applySaved(ev, j);
  } catch (err) {
    ev.start = before.start; ev.end = before.end; renderGrid();
    if (err instanceof AuthError) needLogin(); else toast('옮기기 실패: ' + err.message);
  }
}

// 1분마다 '지금' 선 다시 그리기
setInterval(() => { if (S.mode !== 'month' && S.view === 'month' && !TD.ev && !DRAG.ev) renderGrid(); }, 60000);

/* ---------- v1.0.11 화면 확대 · 축소 (달력 부분만, 이 브라우저에 기억) ---------- */
const ZOOMS = [0.8, 0.9, 1, 1.1, 1.2, 1.35, 1.5, 1.7];
S.zoom = Number(store.get('zoom', 1)) || 1;
function applyZoom() {
  $('viewMonth').style.zoom = S.zoom;
  const l = $('zoomLbl'); if (l) l.textContent = Math.round(S.zoom * 100) + '%';
}
function stepZoom(dir) {
  let i = ZOOMS.findIndex((z) => Math.abs(z - S.zoom) < 0.01); if (i < 0) i = 2;
  i = dir === 0 ? 2 : Math.max(0, Math.min(ZOOMS.length - 1, i + dir));
  S.zoom = ZOOMS[i]; store.set('zoom', S.zoom); applyZoom(); renderGrid();
}
(function setupZoom() {
  const bar = $('modeBar'); if (!bar || $('zoomBox')) return;
  const z = document.createElement('div');
  z.id = 'zoomBox'; z.className = 'zoomBox';
  z.innerHTML = '<button data-z="-1" title="작게">－</button><button id="zoomLbl" data-z="0" title="100%로">100%</button><button data-z="1" title="크게">＋</button>';
  bar.before(z);
  z.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => stepZoom(Number(b.dataset.z))));
  applyZoom();
})();
