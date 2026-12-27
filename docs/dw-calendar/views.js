/* =========================================================================
 * dW_Calendar 웹 — 달력 화면 · 날짜 상세 · 일정 편집
 * ========================================================================= */
'use strict';

const HEADER_H = 48;      // 날짜 숫자·음력·공휴일이 들어가는 칸 머리 높이
const BAR_H = 29;

function renderWeekHead() {
  const el = $('weekHead');
  el.innerHTML = WD.map((w, i) => `<div class="${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${w}</div>`).join('');
}

function monthCells() {
  const first = startOfMonth(S.cursor);
  const start = addDays(first, -first.getDay());
  const out = [];
  for (let w = 0; w < 6; w++) {
    const week = [];
    for (let d = 0; d < 7; d++) {
      const date = addDays(start, w * 7 + d);
      week.push({ date, other: date.getMonth() !== S.cursor.getMonth() });
    }
    out.push(week);
  }
  return out;
}

/** 한 주에 걸치는 일정을 줄(lane)로 배치한다 */
function layoutWeek(week) {
  const ws = week[0].date;
  const we = addDays(week[6].date, 1);
  const list = S.events.filter((e) => e.start < we && e.end >= ws);
  list.sort((a, b) => {
    // v1.0.15: 여러 날 막대는 먼저(예전 그대로), 하루짜리는 고른 정렬 기준으로
    const ma = !sameDay(a.start, a.end), mb = !sameDay(b.start, b.end);
    if (ma !== mb) return ma ? -1 : 1;
    if (!ma && typeof evCmp === 'function') return evCmp(a, b);
    if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
    if (+a.start !== +b.start) return a.start - b.start;
    const da = +a.end - +a.start, db = +b.end - +b.start;
    if (da !== db) return db - da;
    return a.title.localeCompare(b.title);
  });
  const lanes = [];
  const placed = [];
  for (const e of list) {
    const from = e.start < ws ? ws : e.start;
    const to = e.end >= week[6].date ? week[6].date : e.end;
    const col = Math.round((+new Date(from.getFullYear(), from.getMonth(), from.getDate()) - +ws) / 86400000);
    const col2 = Math.round((+new Date(to.getFullYear(), to.getMonth(), to.getDate()) - +ws) / 86400000);
    const startCol = Math.max(0, Math.min(6, col));
    const endCol = Math.max(startCol, Math.min(6, col2));
    let lane = 0;
    while (lanes[lane] && lanes[lane].some((r) => !(endCol < r[0] || startCol > r[1]))) lane++;
    (lanes[lane] = lanes[lane] || []).push([startCol, endCol]);
    placed.push({ e, startCol, endCol, lane, openL: e.start < ws, openR: e.end >= week[6].date });
  }
  return { placed, laneCount: lanes.length };
}

function renderGrid() {
  const grid = $('grid');
  const cells = monthCells();
  const today = new Date();
  const narrow = window.innerWidth < 520;
  const html = [];

  for (const week of cells) {
    const { placed, laneCount } = layoutWeek(week);
    // v1.0.43: 한 주 12줄 제한을 풀었다 (완료 일정이 맨 아래로 가서 잘리던 문제) — 칸이 일정 수만큼 늘어난다
    const lanes = laneCount;
    const h = Math.max(narrow ? 58 : 74, HEADER_H + Math.max(laneCount, 1) * BAR_H + 4);
    const parts = [];
    for (let i = 0; i < 7; i++) {
      const { date, other } = week[i];
      const wd = i;
      const cls = ['day'];
      if (other) cls.push('other');
      if (wd === 0) cls.push('sun');
      if (wd === 6) cls.push('sat');
      if (sameDay(date, today)) cls.push('today');
      if (S.sel && sameDay(date, S.sel)) cls.push('sel');
      const y = date.getFullYear(), m = date.getMonth() + 1, d = date.getDate();
      const lunar = P.lunar ? LUNAR.of(y, m, d) : null;
      const lunTxt = lunar ? (lunar.leap ? '윤' : '') + lunar.m + '.' + lunar.d : '';
      const hol = holidayTextFor(y, m, d);
      const w = weatherAt(date);
      parts.push(`<div class="${cls.join(' ')}" data-iso="${isoOf(date)}" data-date="${y}-${m}-${d}">`
        + `<div class="daynum">${d}<button class="dayAdd" title="이 날 일정 추가">＋</button></div>`
        + (lunar ? `<div class="lun${lunar.d === 1 ? ' first' : ''}">${lunTxt}</div>` : '')
        + (hol ? `<div class="hol" title="${esc(hol)}">${esc(hol)}</div>` : '')
        + (w && w.tmax != null ? `<div class="wx">${WEATHER.iconOf(w.code)}${w.tmax}°</div>` : '')
        + `</div>`);
    }
    const bars = placed.filter((b) => b.lane < lanes).map((b) => {
      const left = (b.startCol / 7) * 100;
      const width = ((b.endCol - b.startCol + 1) / 7) * 100;
      const top = HEADER_H + b.lane * BAR_H;
      const cls = ['bar'];
      if (b.e.done) cls.push('done');
      if (b.openL) cls.push('cont-l');
      if (b.openR) cls.push('cont-r');
      if (b.startCol === b.endCol) cls.push('single');
      // v1.0.43: 막대 끝 체크 단추 (안드로이드처럼 눌러서 완료) — 쓰기 가능한 캘린더 · 다음 주로 이어지지 않는 마지막 조각만
      const bc = calById(b.e.calId);
      const chk = !b.openR && !(bc && !bc.writable);
      if (chk) cls.push('hasChk');
      const narrowBar = narrow && b.startCol === b.endCol && b.e.allDay === false;
      const dd = typeof ddayPrefix === 'function' ? ddayPrefix(b.e) : '';
      const label = dd + (b.e.allDay ? b.e.title
        : (narrowBar ? b.e.title : `${hhmm(b.e.start)} ${b.e.title}`));
      return `<div class="${cls.join(' ')}" style="left:calc(${left}% + 1px);width:calc(${width}% - 3px);top:${top}px;`
        + `background:${b.e.done ? '#8a8f98' : b.e.baseColor}" data-ev="${esc(b.e.id)}" data-cal="${esc(b.e.calId)}" data-lane="${b.lane}" `
        + `title="${esc(b.e.title)}">${esc(label)}`
        + (chk ? `<span class="barChk" data-act="done" title="${b.e.done ? '완료 취소' : '완료'}">${b.e.done ? '✓' : ''}</span>` : '')
        + `</div>`;
    });
    const overflow = '';
    html.push(`<div class="week" data-lanes="${Math.max(lanes, 1)}" style="min-height:${h}px"><div class="bars">${bars.join('')}</div>${parts.join('')}${overflow}</div>`);
  }

  grid.innerHTML = html.join('');
  fitWeekHeaders(grid, narrow);
  grid.querySelectorAll('.dayAdd').forEach((b) => b.addEventListener('click', (x) => {
    x.stopPropagation();
    const [y, m, d] = b.closest('.day').dataset.date.split('-').map(Number);
    openEventEditor(null, new Date(y, m - 1, d));
  }));
  grid.querySelectorAll('.day').forEach((el) => {
    el.addEventListener('click', () => {
      const [y, m, d] = el.dataset.date.split('-').map(Number);
      openSheet(new Date(y, m - 1, d));
    });
  });
  grid.querySelectorAll('.barChk').forEach((c) => {
    c.addEventListener('pointerdown', (x) => x.stopPropagation());      // 끌기 시작 막기
    c.addEventListener('click', (x) => {
      x.stopPropagation(); x.preventDefault();
      const bar = c.closest('.bar');
      const found = S.events.find((e) => e.id === bar.dataset.ev && e.calId === bar.dataset.cal);
      if (found) toggleDone(found);
    });
  });
  grid.querySelectorAll('.bar').forEach((el) => {
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const found = S.events.find((e) => e.id === el.dataset.ev && e.calId === el.dataset.cal);
      if (found) openEventEditor(found);
    });
  });
  if (typeof attachBarDrag === 'function') attachBarDrag();
}

/** v1.0.8: 칸 위쪽 글자(날짜·음력·공휴일)의 실제 높이를 재서 그 아래부터 막대를 그린다
 *  (확대(Ctrl+휠)·좁은 화면에서 글자와 막대가 겹쳐 뭉개지던 문제) */
function fitWeekHeaders(grid, narrow) {
  grid.querySelectorAll('.week').forEach((wk) => {
    let hdr = 0;
    wk.querySelectorAll('.day').forEach((d) => {
      for (const c of d.children) {
        if (c.classList.contains('wx')) continue;          // 날씨는 오른쪽 위에 떠 있음
        hdr = Math.max(hdr, c.offsetTop + c.offsetHeight);
      }
    });
    hdr = Math.ceil(hdr) + 3;
    const barH = (wk.querySelector('.bar') || {}).offsetHeight || BAR_H - 1;
    const step = Math.max(BAR_H, barH + 1);
    wk.querySelectorAll('.bar').forEach((b) => { b.style.top = (hdr + Number(b.dataset.lane) * step) + 'px'; });
    const lanes = Number(wk.dataset.lanes) || 1;
    const need = hdr + lanes * step + 4;
    if (wk.offsetHeight < need) wk.style.minHeight = need + 'px';
  });
}

function holidayTextFor(y, m, d) {
  const c = [];
  if (P.kr) c.push(HOLIDAYS.KR);
  if (P.jp) c.push(HOLIDAYS.JP);
  if (!c.length) return '';
  try { return HOLIDAYS.text(y, m, d, c); } catch (e) { return ''; }
}

/** 이 날(을 포함하는) 일정들 — 여러 날 일정 포함 */
function eventsOn(date) {
  const d0 = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const d1 = addDays(d0, 1);
  return S.events
    .filter((e) => e.start < d1 && e.end >= d0)
    .sort((a, b) => {
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      if (+a.start !== +b.start) return a.start - b.start;
      return a.title.localeCompare(b.title);
    });
}

/* ----------------------------- 날짜 상세 ----------------------------- */
function openSheet(date) {
  S.sel = date;
  $('daySheet').classList.add('open');
  $('daySheet').setAttribute('aria-hidden', 'false');
  $('scrim').hidden = false;                 // v1.0.21: PC 도 가운데 창 뒤를 어둡게
  renderGrid();
  renderSheet();
}
function closeSheet() {
  $('daySheet').classList.remove('open');
  $('daySheet').setAttribute('aria-hidden', 'true');
  $('scrim').hidden = true;
  S.sel = null;
  renderGrid();
}

function renderSheet() {
  if (!S.sel) return;
  const d = S.sel;
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
  $('sheetDate').textContent = `${m}월 ${day}일 ${WD[d.getDay()]}요일`;
  const L = LUNAR.of(y, m, day);
  const bits = [];
  if (L) bits.push('음력 ' + (L.leap ? '윤' : '') + L.m + '.' + L.d);
  const hol = holidayTextFor(y, m, day);
  if (hol) bits.push('🎌 ' + hol);
  $('sheetSub').textContent = bits.join('  ·  ');

  const w = weatherAt(d);
  $('sheetWeather').textContent = w && w.tmax != null
    ? `${WEATHER.iconOf(w.code)} ${WEATHER.textOf(w.code)} · 최고 ${w.tmax}° 최저 ${w.tmin}°`
      + (w.pop != null ? ` · 강수 ${w.pop}%` : '') + '   ·  상세 ›'
    : '';

  const list = eventsOn(d);
  const box = $('sheetEvents');
  if (!list.length) {
    box.innerHTML = '<div class="empty">일정이 없습니다</div>';
    return;
  }
  box.innerHTML = list.map((e) => {
    const time = e.allDay ? '종일' : (sameDay(e.start, d) ? hhmm(e.start) : '이어짐')
      + (e.end > e.start ? '–' + (sameDay(e.end, d) ? hhmm(e.end) : '') : '');
    const rep = e.recurring ? ' · 🔁' : '';
    return `<div class="sev tint${e.done ? ' done' : ''}" style="--rc:${e.done ? '#8a8f98' : e.baseColor}" data-id="${esc(e.id)}" data-cal="${esc(e.calId)}">`
      + `<span class="sevCheck" data-act="done" title="완료">${e.done ? '✓' : ''}</span>`
      + `<span class="sevColor" style="background:${e.done ? '#8a8f98' : e.baseColor}"></span>`
      + `<div class="sevMain" data-act="edit">`
      + `<div class="sevTitle">${esc((typeof ddayPrefix === 'function' ? ddayPrefix(e) : '') + e.title)}</div>`
      + `<div class="sevTime"><span class="calTag" style="--cc:${(calById(e.calId) || {}).color || e.baseColor}">${esc(e.calName)}</span> ${time}${rep}</div>`
      + `</div>`
      + `<button class="sevDel" data-act="del" title="삭제">🗑</button>`
      + `</div>`;
  }).join('');

  box.querySelectorAll('.sev').forEach((row) => {
    const ev = S.events.find((e) => e.id === row.dataset.id && e.calId === row.dataset.cal);
    if (!ev) return;
    row.querySelector('[data-act="edit"]').addEventListener('click', () => openEventEditor(ev));
    row.querySelector('[data-act="done"]').addEventListener('click', () => toggleDone(ev));
    row.querySelector('[data-act="del"]').addEventListener('click', (x) => quickDelete(ev, x.currentTarget));
  });
  if (typeof attachSheetDrag === 'function') attachSheetDrag();
}

/** v1.0.55: 이 회차를 완료로 남기고 반복은 해제 */
async function finishAndDetach(ev) {
  if (S.editing === ev && typeof ED2 !== 'undefined' && ED2.snap && snapState() !== ED2.snap) {
    toast('고친 내용이 있습니다. 먼저 저장한 뒤 완료해 주세요'); return false;
  }
  if (ev.detaching) return false;
  ev.detaching = true;
  try {
    const made = await detachSeries(ev, { colorId: GRAY_ID });
    P.doneColors[made.id] = ev.labelId ? 'L:' + ev.labelId : (ev.colorId || '');
    savePrefs();
    toast('완료로 표시하고 반복을 해제했습니다');
    loadEvents().catch(() => {});
    return 'detached';
  } catch (err) {
    if (err instanceof AuthError) needLogin(); else toast('반복 해제 실패: ' + err.message);
    return false;
  } finally { ev.detaching = false; }
}

async function toggleDone(ev) {
  const cal = calById(ev.calId);
  if (cal && !cal.writable) { toast('읽기 전용 캘린더입니다'); return; }
  const next = !ev.done;
  if (next && ev.recurring) {            // v1.0.55: 반복 일정을 완료하면 반복을 풀지 먼저 묻는다
    const how = await askChoice('반복 일정 완료', [['off', '반복 해제'], ['one', '이번만 완료']],
      `'${ev.title}'\n반복 일정입니다. 반복을 해제할까요?\n\n· 반복 해제 — 이 일정만 완료로 남기고 이후 반복은 지웁니다 (지난 일정은 그대로)\n· 이번만 완료 — 반복은 그대로 둡니다`);
    if (!how) return false;
    if (how === 'off') return finishAndDetach(ev);
  }
  const body = {};
  if (next) {
    P.doneColors[ev.id] = ev.labelId ? 'L:' + ev.labelId : (ev.colorId || '');
    body.colorId = GRAY_ID;
  } else {
    const back = P.doneColors[ev.id] || '';
    if (back.indexOf('L:') === 0) { body.eventLabelId = back.slice(2); }   // v1.0.33: 완료 전 라벨로 되돌림 (v1.0.51: 빈 colorId 안 보냄)
    else body.colorId = back || '';
  }
  savePrefs();
  const before = { done: ev.done, colorId: ev.colorId, baseColor: ev.baseColor, color: ev.baseColor };
  ev.done = next;
  ev.colorId = next ? GRAY_ID : (body.colorId || '');
  if (!next && body.eventLabelId) { const lb = (cal && cal.labels || []).find((l) => l.id === body.eventLabelId); if (lb) { ev.baseColor = lb.color; } }
  ev.baseColor = next ? EVENT_COLORS[GRAY_ID] : (EVENT_COLORS[ev.colorId] || (cal ? cal.color : '#2f6bff'));
  renderGrid(); if (S.sel) renderSheet();

  try {
    const j = next
      ? await api(`/calendar/v3/calendars/${encodeURIComponent(ev.calId)}/events/${encodeURIComponent(ev.id)}`, { method: 'PATCH', body })
      : await undoGray(ev.calId, ev.id, body);   // v1.0.50: 완료 해제는 회색 라벨까지 벗김
    if (!next) { delete P.doneColors[ev.id]; savePrefs(); }
    if (typeof applySaved === 'function') applySaved(ev, j);
    return true;
  } catch (err) {
    Object.assign(ev, { done: before.done, colorId: before.colorId, baseColor: before.color });
    renderGrid(); if (S.sel) renderSheet();
    if (err instanceof AuthError) needLogin();
    else toast('완료 표시 실패: ' + err.message);
    return false;
  }
}

/* v1.0.50: 완료 해제
 *  구글은 회색(colorId 8)으로 바꿀 때 일정에 '회색 라벨'을 붙이고, 라벨 색이 색 번호를 이긴다.
 *  그래서 색 번호만 비우면(PATCH colorId '' 또는 null) 무시되고 회색이 남는다.
 *  ① 일정을 통째로 받아 색 번호·라벨을 빼고 통째로 다시 저장(PUT)
 *  ② 그래도 회색이면 캘린더 기본 라벨로 바꿈
 *  ③ 그래도 회색이면 오류 (화면이 몰래 되돌아가지 않게) */
async function undoGray(calId, id, body) {
  const url = `/calendar/v3/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(id)}`;
  const LV = '?eventLabelVersion=1';
  const gray = (e) => !!e && (e.colorId === GRAY_ID || isGrayLabel(calId, e.eventLabelId));
  const full = await apiBaseLabels(url + LV);
  delete full.colorId; delete full.eventLabelId;
  if (body.eventLabelId) full.eventLabelId = body.eventLabelId;
  else if (body.colorId) full.colorId = body.colorId;
  let j = await apiBaseLabels(url + LV, { method: 'PUT', body: full });
  if (!gray(j)) return j;
  const lb = baseLabel(calId);
  if (lb) {
    j = await apiBaseLabels(url + LV, { method: 'PATCH', body: { eventLabelId: lb.id } });
    if (!gray(j)) return j;
  }
  throw new Error('구글이 회색을 풀지 않았습니다');
}
function isGrayLabel(calId, labelId) {
  if (!labelId) return false;
  const c = calById(calId), l = c && (c.labels || []).find((x) => x.id === labelId);
  return !!l && /^#(616161|787878|8e8e8e|9e9e9e|a7a7a7|bdbdbd)$/i.test(l.color);
}
/* 캘린더 기본 라벨: 캘린더 색과 같은 라벨 → 없으면 회색이 아닌 첫 라벨 */
function baseLabel(calId) {
  const c = calById(calId); const ls = (c && c.labels) || [];
  return ls.find((l) => (l.color || '').toLowerCase() === (c.color || '').toLowerCase() && !isGrayLabel(calId, l.id))
    || ls.find((l) => !isGrayLabel(calId, l.id)) || null;
}

function quickDelete(ev, btn) {
  deleteEvent(ev);                 // v1.0.31: 확인은 deleteEvent 의 별도 창에서
}

async function deleteEvent(ev) {
  const cal = calById(ev.calId);
  if (cal && !cal.writable) { toast('읽기 전용 캘린더입니다'); return; }
  try {
    await api(`/calendar/v3/calendars/${encodeURIComponent(ev.calId)}/events/${encodeURIComponent(ev.id)}`,
      { method: 'DELETE' });
    S.events = S.events.filter((e) => !(e.id === ev.id && e.calId === ev.calId));
    renderGrid(); if (S.sel) renderSheet();
    toast('일정을 삭제했습니다');
    setTimeout(() => loadEvents().catch(() => {}), 700);
  } catch (err) {
    if (err instanceof AuthError) needLogin();
    else toast('삭제 실패: ' + err.message);
  }
}

/* ----------------------------- 일정 편집 ----------------------------- */
function openEventEditor(ev, date) {
  S.editing = ev || null;
  const base = date || (ev ? ev.start : (S.sel || new Date()));
  $('evTitle').textContent = ev ? '일정 수정' : '일정 추가';
  $('evSummary').value = ev ? ev.title : '';
  $('evAllDay').checked = ev ? ev.allDay : false;
  const st = ev ? ev.start : defaultStart(base);
  const en = ev ? ev.end : new Date(st.getTime() + 3600000);
  $('evStartDate').value = isoOf(st);
  $('evEndDate').value = isoOf(en);
  $('evStartTime').value = hhmm(st);
  $('evEndTime').value = hhmm(en);
  $('evDesc').value = ev ? ev.desc : '';
  $('evRepeat').value = '';
  $('evErr').hidden = true;
  $('evDelete').hidden = !ev;
  fillCalSelect(ev ? ev.calId : null);
  syncAllDayFields();
  $('eventModal').hidden = false;
  setTimeout(() => $('evSummary').focus(), 60);
}

function defaultStart(base) {
  const t = new Date(base);
  const now = new Date();
  if (sameDay(t, now)) { t.setHours(now.getHours() + 1, 0, 0, 0); }
  else t.setHours(9, 0, 0, 0);
  return t;
}

function closeEventEditor() { $('eventModal').hidden = true; S.editing = null; }

function syncAllDayFields() {
  const all = $('evAllDay').checked;
  $('evStartTime').disabled = all;
  $('evEndTime').disabled = all;
  $('evStartTime').style.opacity = all ? .45 : 1;
  $('evEndTime').style.opacity = all ? .45 : 1;
}

function fillCalSelect(selected) {
  const sel = $('evCal');
  const list = S.cals.filter((c) => c.writable);
  const use = list.length ? list : S.cals;
  sel.innerHTML = use.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
  const pick = selected || (S.cals.find((c) => c.primary) || use[0] || {}).id;
  if (pick) sel.value = pick;
}

async function saveEvent() {
  const title = $('evSummary').value.trim();
  const calId = $('evCal').value;
  if (!title) { showEvErr('제목을 입력해 주세요'); return; }
  if (!calId) { showEvErr('캘린더를 선택해 주세요'); return; }
  const allDay = $('evAllDay').checked;
  const sd = $('evStartDate').value, st = $('evStartTime').value || '09:00';
  const ed = $('evEndDate').value || sd, et = $('evEndTime').value || st;
  if (!sd) { showEvErr('시작 날짜를 골라 주세요'); return; }

  const body = { summary: title, description: $('evDesc').value.trim() };
  if (allDay) {
    const endD = addDays(new Date(ed + 'T00:00:00'), 1);      // 종료일 다음날(미포함)
    body.start = { date: sd };
    body.end = { date: isoOf(endD) };
  } else {
    if (ed < sd || (ed === sd && et < st)) { showEvErr('끝 시각이 시작보다 빠릅니다'); return; }
    body.start = { dateTime: `${sd}T${st}:00`, timeZone: 'Asia/Seoul' };
    body.end = { dateTime: `${ed}T${et}:00`, timeZone: 'Asia/Seoul' };
  }
  const rep = $('evRepeat').value;
  if (rep && !S.editing) body.recurrence = [`RRULE:FREQ=${rep}`];
  else if (rep && S.editing && !S.editing.recurring) body.recurrence = [`RRULE:FREQ=${rep}`];

  const btn = $('evSave');
  btn.disabled = true; btn.textContent = '저장 중…';
  try {
    if (S.editing) {
      await api(`/calendar/v3/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(S.editing.id)}`,
        { method: 'PATCH', body });
      toast('일정을 수정했습니다');
    } else {
      await api(`/calendar/v3/calendars/${encodeURIComponent(calId)}/events`, { method: 'POST', body });
      toast('일정을 추가했습니다');
    }
    closeEventEditor();
    await loadEvents();
  } catch (err) {
    if (err instanceof AuthError) needLogin();
    else showEvErr('저장 실패: ' + err.message);
  } finally {
    btn.disabled = false; btn.textContent = '저장';
  }
}

function showEvErr(msg) { const el = $('evErr'); el.textContent = msg; el.hidden = false; }

/* ----------------------------- 캘린더 목록 ----------------------------- */
/** v1.0.57: ≡ 를 끌어(마우스·터치) 캘린더 순서 바꾸기, 키보드는 위·아래 화살표 */
function saveCalOrder(box) {
  const ids = [...box.querySelectorAll('.calrow')].map((r) => r.dataset.cal);
  P.calOrder = ids.concat(P.calOrder.filter((x) => !ids.includes(x)));
  savePrefs(); sortCals(); fillCalSelect($('evCal').value);
}
function bindCalGrip(grip, row, box) {
  grip.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); });
  grip.addEventListener('keydown', (e) => {
    const up = e.key === 'ArrowUp', dn = e.key === 'ArrowDown'; if (!up && !dn) return;
    e.preventDefault();
    const o = up ? row.previousElementSibling : row.nextElementSibling; if (!o) return;
    if (up) o.before(row); else o.after(row);
    grip.focus(); saveCalOrder(box);
  });
  grip.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    e.preventDefault(); e.stopPropagation(); grip.focus();
    row.classList.add('caldrag');
    const pid = e.pointerId;
    const move = (m) => {
      if (m.pointerId !== pid) return;
      m.preventDefault();
      const others = [...box.querySelectorAll('.calrow')].filter((r) => r !== row);
      const next = others.find((r) => { const b = r.getBoundingClientRect(); return m.clientY < b.top + b.height / 2; });
      if (next) { if (row.nextElementSibling !== next) next.before(row); }
      else if (box.lastElementChild !== row) box.append(row);
    };
    const end = (u) => {
      if (u.pointerId !== pid) return;
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end);
      row.classList.remove('caldrag'); saveCalOrder(box);
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
  });
}

function renderCalList() {
  const box = $('calList');
  if (!S.cals.length) {
    box.innerHTML = '<div class="empty">로그인하면 캘린더가 보입니다</div>';
    return;
  }
  box.innerHTML = S.cals.map((c) => {
    const on = !P.hidden.includes(c.id);
    return `<div class="calrow" data-cal="${esc(c.id)}">`
      + `<button type="button" class="calgrip" title="끌어서 순서 바꾸기" aria-label="${esc(c.name)} 순서 바꾸기 (위·아래 화살표)">≡</button>`
      + `<input type="checkbox" ${on ? 'checked' : ''}>`
      + `<span class="dot" style="background:${c.color}"></span>`
      + `<span class="calname">${esc(c.name)}</span>`
      + `<button class="caledit icon-btn" title="별칭·색">✎</button>`
      + `</div>`;
  }).join('');

  box.querySelectorAll('.calrow').forEach((row) => {
    const id = row.dataset.cal;
    row.querySelector('input').addEventListener('change', (e) => {
      if (e.target.checked) P.hidden = P.hidden.filter((x) => x !== id);
      else if (!P.hidden.includes(id)) P.hidden.push(id);
      savePrefs(); loadEvents().catch(() => {});
    });
    row.querySelector('.caledit').addEventListener('click', (e) => {
      e.stopPropagation();
      editCalRow(row, id);
    });
    bindCalGrip(row.querySelector('.calgrip'), row, box);
  });
}

function editCalRow(row, id) {
  const cal = calById(id);
  if (!cal) return;
  const name = row.querySelector('.calname');
  if (row.querySelector('.calalias')) return;
  name.innerHTML = `<input class="calalias" style="width:120px;font:inherit;font-size:12px;background:var(--chip);`
    + `border:1px solid var(--line);border-radius:6px;color:var(--text);padding:2px 4px" value="${esc(P.aliases[id] || cal.name)}">`
    + `<input class="calcolor" type="color" style="width:22px;height:20px;border:0;background:none" value="${cal.color}">`;
  const input = row.querySelector('.calalias');
  const color = row.querySelector('.calcolor');
  input.focus(); input.select();
  const done = () => {
    const v = input.value.trim();
    if (v && v !== cal.name) P.aliases[id] = v; else delete P.aliases[id];
    P.colors[id] = color.value;
    cal.name = v || cal.name; cal.color = color.value;
    savePrefs(); renderCalList(); fillCalSelect(); renderGrid();
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(); if (e.key === 'Escape') renderCalList(); });
  color.addEventListener('change', done);
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== color) done(); }, 150));
}
