/* =========================================================================
 * dW_Calendar 웹 — 일정 편집 (안드로이드 Calendar+ 와 맞춤, v1.0.2)
 *  · 색 고르기 · 알림(몇 분 전) · 반복(2주마다·음력 매년 포함)
 *  · 반복 일정 수정: 이 회차만 / 모든 반복,  [반복 풀기]
 *  · 반복 일정 삭제: 이 일정만 / 이 일정 및 향후 / 모든 반복
 * views.js 의 openEventEditor · saveEvent · deleteEvent 를 이 파일이 대신한다.
 * 제작자 도희아빠
 * ========================================================================= */
'use strict';

const REMIND_TIMED = [['default', '기본 (캘린더 설정)'], ['-1', '알림 없음'], ['0', '정각(0분 전)'], ['5', '5분 전'],
  ['10', '10분 전'], ['30', '30분 전'], ['60', '1시간 전'], ['120', '2시간 전'], ['1440', '1일 전']];
// 구글 캘린더는 종일 일정 알림을 '그날 0시 기준 몇 분 전' 으로만 받는다 (당일 오전 9시는 못 넣음)
const REMIND_ALLDAY = [['default', '기본 (캘린더 설정)'], ['-1', '알림 없음'], ['180', '전날 오후 9시'],
  ['900', '전날 오전 9시'], ['2340', '2일 전 오전 9시']];
const REPEATS = [['', '반복 안 함'], ['DAILY', '매일'], ['WEEKLY', '매주'], ['BIWEEKLY', '2주마다'],
  ['MONTHLY', '매월'], ['YEARLY', '매년'], ['LUNAR', '음력 매년 (10년치)']];

const ED = { color: '', scope: 'one' };

/* ---------- 편집 창에 칸 덧붙이기 (한 번만) ---------- */
function setupEditorExtras() {
  if ($('evColors')) return;
  const calField = $('evCal').closest('.field');
  const colors = document.createElement('div');
  colors.className = 'field';
  colors.innerHTML = '<span>색</span><div id="evColors" class="swatches"></div>';
  calField.after(colors);
  const box = $('evColors');
  const opts = [['', '기본']].concat(Object.keys(EVENT_COLORS).map((k) => [k, '']));
  box.innerHTML = opts.map(([k]) => `<button type="button" class="sw${k ? '' : ' base'}" data-c="${k}" title="${k ? '' : '기본(캘린더 색)'}"`
    + (k ? ` style="background:${EVENT_COLORS[k]}"` : '') + `>${k ? '' : '기본'}</button>`).join('');
  box.querySelectorAll('.sw').forEach((b) => b.addEventListener('click', () => setEdColor(b.dataset.c)));

  const endRow = $('evEndDate').closest('.row2');
  const rem = document.createElement('label');
  rem.className = 'field';
  rem.innerHTML = '<span>🔔 알림</span><select id="evRemind"></select>';
  endRow.after(rem);

  const rep = $('evRepeat');
  const scope = document.createElement('div');
  scope.id = 'evScopeBox';
  scope.className = 'scopeBox';
  scope.innerHTML = '<div class="scopeNote">🔁 저장 범위 — [저장]할 때 어디에 적용할까요?</div>'
    + '<label class="check"><input type="radio" name="evScope" value="one" checked> 이 회차만</label>'
    + '<label class="check"><input type="radio" name="evScope" value="all"> 모든 반복 일정</label>'
    + '<div class="scopeOff"><span>반복을 그만두려면</span><button type="button" id="evUnrepeat" class="pill small">반복 풀기</button></div>';
  rep.closest('.field').before(scope);
  scope.querySelectorAll('input[name="evScope"]').forEach((r) => r.addEventListener('change', () => {
    ED.scope = r.value; syncRepeatEnabled();
  }));
  $('evUnrepeat').addEventListener('click', unrepeatEditing);
  $('evAllDay').addEventListener('change', () => fillRemind(null));
  $('evCal').addEventListener('change', () => { if (typeof renderSwatches === 'function') renderSwatches(); syncBaseSwatch(); });
}

/** v1.0.30: '기본' 동그라미를 지금 고른 캘린더 색으로 칠함 (앱의 Default 와 같음) */
function syncBaseSwatch() {
  const b = document.querySelector('#evColors .sw.base'); if (!b) return;
  const cal = calById($('evCal').value) || (S.editing && calById(S.editing.calId));
  const col = cal ? cal.color : '#888';
  b.style.background = col;
  b.style.color = '#fff';
  b.title = '기본 — 캘린더 색 (' + (cal ? cal.name : '') + ')';
}

function setEdColor(c) {
  syncBaseSwatch();
  ED.color = c || '';
  document.querySelectorAll('#evColors .sw').forEach((b) => b.classList.toggle('on', b.dataset.c === ED.color));
}

function fillRemind(value) {
  const sel = $('evRemind');
  const prev = value != null ? value : sel.value;
  const list = $('evAllDay').checked ? REMIND_ALLDAY : REMIND_TIMED;
  sel.innerHTML = list.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
  sel.value = list.some(([v]) => v === prev) ? prev : 'default';
}

function remindOf(raw) {
  const r = raw && raw.reminders;
  if (!r || r.useDefault) return 'default';
  const o = (r.overrides || []).find((x) => x.method === 'popup') || (r.overrides || [])[0];
  return o ? String(o.minutes) : '-1';
}

function remindBody() {
  const v = $('evRemind').value;
  if (v === 'default') return { useDefault: true };
  if (v === '-1') return { useDefault: false, overrides: [] };
  return { useDefault: false, overrides: [{ method: 'popup', minutes: Number(v) }] };
}

function fillRepeat(recurring) {
  const list = recurring ? [['KEEP', '그대로 두기']].concat(REPEATS.filter(([v]) => v !== 'LUNAR')) : REPEATS;
  $('evRepeat').innerHTML = list.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
  $('evRepeat').value = recurring ? 'KEEP' : '';
}

function syncRepeatEnabled() {
  const ev = S.editing;
  const lock = !!(ev && ev.recurring && ED.scope === 'one');
  $('evRepeat').disabled = lock;
  $('evRepeat').style.opacity = lock ? .45 : 1;
}

function ruleOf(v) {
  if (v === 'BIWEEKLY') return 'RRULE:FREQ=WEEKLY;INTERVAL=2';
  return v ? 'RRULE:FREQ=' + v : '';
}

/* v1.0.48: 삭제 옆 [완료]/[완료취소] — 누르면 바로 저장 */
function syncDoneBtn() {
  const b = $('evDone'); if (!b) return;
  const ev = S.editing;
  b.hidden = !ev;
  if (ev) b.textContent = ev.done ? '완료취소' : '완료';
}
async function toggleDoneInEditor() {
  const ev = S.editing, b = $('evDone'); if (!ev || !b) return;
  b.disabled = true;
  let ok = false;
  try { ok = await toggleDone(ev); } finally { b.disabled = false; }
  if (ok === 'detached') { if (S.editing === ev) { if (typeof ED2 !== 'undefined') ED2.force = true; closeEventEditor(); } return; }
  if (S.editing !== ev || !ok) return;   // v1.0.50: 실패하면 '완료를 취소했습니다' 를 띄우지 않음
  const fresh = S.events.find((e) => e.id === ev.id && e.calId === ev.calId);
  if (fresh) { fresh.raw = fresh.raw || ev.raw; S.editing = fresh; }   // 구글이 돌려준 값으로 편집 창을 맞춤
  const cur = S.editing;
  setEdColor(cur.done ? '' : (cur.labelId ? 'L:' + cur.labelId : cur.colorId));
  syncDoneBtn();
  if (typeof syncDdayPills === 'function') syncDdayPills();
  if (typeof ED2 !== 'undefined' && typeof snapState === 'function') ED2.snap = snapState();
  toast(cur.done ? '완료로 표시했습니다' : '완료를 취소했습니다');
}

/* ---------- 편집 창 열기 ---------- */
function openEventEditor(ev, date) {
  setupEditorExtras();
  S.editing = ev || null;
  ED.scope = 'one';
  const base = date || (ev ? ev.start : (S.sel || new Date()));
  $('evTitle').textContent = ev ? '일정 수정' : '새 일정';
  setEditorHeadTimes(ev);
  $('evSummary').value = ev ? ev.title : '';
  $('evAllDay').checked = ev ? ev.allDay : true;           // v1.0.25: 새 일정은 종일이 기본
  const st = ev ? ev.start : defaultStart(base);
  const en = ev ? ev.end : new Date(st.getTime() + 3600000);
  $('evStartDate').value = isoOf(st);
  $('evEndDate').value = isoOf(en);
  $('evStartTime').value = hhmm(st);
  $('evEndTime').value = hhmm(en);
  $('evDesc').value = ev ? ev.desc : '';
  $('evErr').hidden = true;
  $('evDelete').hidden = !ev;
  syncDoneBtn();
  fillCalSelect(ev ? ev.calId : null);
  $('evCal').disabled = !!ev;                 // 캘린더 옮기기는 지원 안 함 (안드로이드와 같음)
  if (typeof renderSwatches === 'function') renderSwatches();
  setEdColor(ev && !ev.done ? (ev.labelId ? 'L:' + ev.labelId : ev.colorId) : '');
  fillRemind(ev ? remindOf(ev.raw) : '-1');                // v1.0.25: 새 일정은 알림 없음이 기본
  fillRepeat(!!(ev && ev.recurring));
  $('evScopeBox').hidden = !(ev && ev.recurring);
  document.querySelectorAll('input[name="evScope"]').forEach((r) => { r.checked = r.value === 'one'; });
  syncRepeatEnabled();
  if (typeof fillDday === 'function') fillDday(ev);
  syncAllDayFields();
  $('eventModal').hidden = false;
  setTimeout(() => $('evSummary').focus(), 60);
}

/* ---------- 저장 ---------- */
function evUrl(calId, id) {
  return `/calendar/v3/calendars/${encodeURIComponent(calId)}/events` + (id ? '/' + encodeURIComponent(id) : '');
}

async function saveEvent() {
  const ev = S.editing;
  const title = $('evSummary').value.trim();
  const calId = ev ? ev.calId : $('evCal').value;
  if (!title) { showEvErr('제목을 넣어 주세요'); return; }
  if (!calId) { showEvErr('캘린더를 골라 주세요'); return; }
  const cal = calById(calId);
  if (ev && cal && !cal.writable) { showEvErr('이 캘린더는 읽기 전용이라 수정·삭제할 수 없습니다.'); return; }
  const allDay = $('evAllDay').checked;
  const sd = $('evStartDate').value, st = $('evStartTime').value || '09:00';
  const ed = $('evEndDate').value || sd, et = $('evEndTime').value || st;
  if (!sd) { showEvErr('시작 날짜를 골라 주세요'); return; }
  if (ed < sd) { showEvErr('끝 날짜가 시작보다 앞입니다'); return; }
  if (!allDay && ed === sd && et <= st) { showEvErr('끝 시간이 시작보다 뒤여야 합니다'); return; }

  const body = { summary: title, description: $('evDesc').value.trim(), reminders: remindBody() };
  if (ED.color && ED.color.indexOf('L:') === 0) { body.eventLabelId = ED.color.slice(2); }   // v1.0.33 라벨 · v1.0.51: 빈 colorId 는 구글이 거부 → 안 보냄
  else { const c = ED.color || (ev && ev.done ? GRAY_ID : ''); if (c) body.colorId = c; }   // v1.0.48: 완료 일정은 색을 안 고르면 완료 그대로 · v1.0.49: 기본색은 '' (null 은 구글이 무시)
  const tz = 'Asia/Seoul';
  if (allDay) {
    body.start = { date: sd, dateTime: null };
    body.end = { date: isoOf(addDays(new Date(ed + 'T00:00:00'), 1)), dateTime: null };
  } else {
    body.start = { dateTime: `${sd}T${st}:00`, timeZone: tz, date: null };
    body.end = { dateTime: `${ed}T${et}:00`, timeZone: tz, date: null };
  }
  if (!ev) { delete body.start.dateTime; delete body.end.dateTime; delete body.start.date; delete body.end.date;
    if (allDay) { body.start.date = sd; body.end.date = isoOf(addDays(new Date(ed + 'T00:00:00'), 1)); }
    else { body.start.dateTime = `${sd}T${st}:00`; body.end.dateTime = `${ed}T${et}:00`; } }
  const rep = $('evRepeat').value;
  const dd = typeof ddayBody === 'function' ? ddayBody(ev) : null;
  if (dd) body.extendedProperties = dd;

  const btn = $('evSave');
  btn.disabled = true; btn.textContent = '저장 중…';
  let quick = null;                    // 돌려받은 일정 하나만 바로 반영할 수 있으면 여기에
  try {
    if (rep === 'LUNAR') {
      await saveLunar(calId, body, ev, sd, ed);
    } else if (!ev) {
      if (rep) body.recurrence = [ruleOf(rep)];
      const j = await api(evUrl(calId), { method: 'POST', body });
      toast('일정을 추가했습니다');
      if (!rep) quick = j;
    } else if (!ev.recurring || ED.scope === 'one') {
      if (!ev.recurring && rep) body.recurrence = [ruleOf(rep)];
      const j = await api(evUrl(calId, ev.id), { method: 'PATCH', body });
      toast('일정을 저장했습니다');
      if (!rep || ev.recurring) quick = j;
    } else {
      await saveAllRepeats(ev, body, rep, allDay);
      toast('반복 일정 전체를 저장했습니다');
    }
    closeEventEditor();
    if (quick) applySaved(ev || { id: quick.id, calId }, quick);
    else await loadEvents();                       // 반복 일정을 새로 만들거나 바꾼 경우만 전체를 다시 받음
  } catch (err) {
    if (err instanceof AuthError) needLogin();
    else showEvErr('저장하지 못했습니다: ' + err.message);
  } finally {
    btn.disabled = false; btn.textContent = '저장';
  }
}

/** 모든 반복: 반복 본체를 고친다 (날짜는 본체 그대로, 시각·길이·내용만 바꿈) */
async function saveAllRepeats(ev, body, rep, allDay) {
  const masterId = ev.raw.recurringEventId || ev.id;
  const m = await api(evUrl(ev.calId, masterId));
  const patch = { summary: body.summary, description: body.description, reminders: body.reminders };
  if (body.colorId) patch.colorId = body.colorId;   // v1.0.51
  if (body.eventLabelId !== undefined) patch.eventLabelId = body.eventLabelId;
  if (body.extendedProperties) patch.extendedProperties = body.extendedProperties;
  const mAll = !!(m.start && m.start.date);
  const mStart = mAll ? new Date(m.start.date + 'T00:00:00') : new Date(m.start.dateTime);
  const ns = allDay ? new Date(body.start.date + 'T00:00:00') : new Date(body.start.dateTime);
  const ne = allDay ? new Date(body.end.date + 'T00:00:00') : new Date(body.end.dateTime);
  const dur = ne - ns;
  const s = new Date(mStart.getFullYear(), mStart.getMonth(), mStart.getDate(),
    allDay ? 0 : ns.getHours(), allDay ? 0 : ns.getMinutes());
  const e = new Date(+s + dur);
  if (allDay) { patch.start = { date: isoOf(s), dateTime: null }; patch.end = { date: isoOf(e), dateTime: null }; }
  else {
    const f = (d) => `${isoOf(d)}T${hhmm(d)}:00`;
    patch.start = { dateTime: f(s), timeZone: 'Asia/Seoul', date: null };
    patch.end = { dateTime: f(e), timeZone: 'Asia/Seoul', date: null };
  }
  if (rep && rep !== 'KEEP') patch.recurrence = rep ? [ruleOf(rep)] : [];
  else if (rep === '') patch.recurrence = [];
  await api(evUrl(ev.calId, masterId), { method: 'PATCH', body: patch });
}

/** 음력 매년: 같은 음력 날짜로 10년치 일정을 따로 만든다 (안드로이드와 같음) */
async function saveLunar(calId, body, ev, sd, ed) {
  if (ev && ev.recurring) throw new Error('이 일정은 이미 반복 중입니다. 반복을 먼저 풀고 음력 매년을 골라 주세요');
  const s0 = new Date(sd + 'T00:00:00');
  const L = LUNAR.of(s0.getFullYear(), s0.getMonth() + 1, s0.getDate());
  if (!L) throw new Error('이 날짜는 음력으로 계산할 수 없습니다 (1900~2050년)');
  const span = dayDiff(s0, new Date(ed + 'T00:00:00'));
  let made = 0;
  for (let k = 0; k < 10; k++) {
    let so = LUNAR.solarOf(L.y + k, L.m, L.d, L.leap) || LUNAR.solarOf(L.y + k, L.m, L.d, false)
      || LUNAR.solarOf(L.y + k, L.m, Math.min(L.d, 29), false);
    if (!so) continue;
    const day = so instanceof Date ? so : new Date(so.y, so.m - 1, so.d);
    const b = JSON.parse(JSON.stringify(body));
    b.summary = body.summary;
    const ds = isoOf(day), de = isoOf(addDays(day, span));
    if (b.start.date) { b.start = { date: ds }; b.end = { date: isoOf(addDays(day, span + 1)) }; }
    else {
      b.start = { dateTime: ds + body.start.dateTime.slice(10), timeZone: 'Asia/Seoul' };
      b.end = { dateTime: de + body.end.dateTime.slice(10), timeZone: 'Asia/Seoul' };
    }
    b.description = (body.description ? body.description + '\n' : '') + '음력 매년 일정 ' + L.m + '.' + L.d;
    if (k === 0 && ev) await api(evUrl(calId, ev.id), { method: 'PATCH', body: b });
    else await api(evUrl(calId), { method: 'POST', body: b });
    made++;
    setSaveText(`음력 일정 ${made}건을 만드는 중…`);
  }
  toast(`음력 매년 일정 ${made}건을 만들었습니다`);
}
function setSaveText(t) { $('evSave').textContent = t; }

/** 반복 풀기 (v1.0.56): 이 일정만 빼기 / 이후 반복 지우기 — 지난 일정은 언제나 그대로 */
async function unrepeatEditing() {
  const ev = S.editing;
  if (!ev || !ev.recurring || ev.detaching) return;
  if (typeof ED2 !== 'undefined' && ED2.snap && snapState() !== ED2.snap) { showEvErr('고친 내용이 있습니다. 먼저 저장한 뒤 반복을 풀어 주세요'); return; }
  const how = await askChoice('반복 풀기', [['one', '이 일정만 빼기'], ['future', '이후 반복 지우기']],
    '반복을 어떻게 풀까요?\n\n· 이 일정만 빼기 — 다른 날짜의 반복은 그대로 둡니다\n· 이후 반복 지우기 — 이 일정과 지난 일정은 남깁니다');
  if (!how) return;
  ev.detaching = true;
  try {
    const made = await detachSeries(ev, null, how === 'one');
    if (P.doneColors[ev.id] !== undefined) { P.doneColors[made.id] = P.doneColors[ev.id]; savePrefs(); }
    toast(how === 'one' ? '이 일정만 반복에서 뺐습니다' : '이후 반복을 지웠습니다');
    closeEventEditor();
    await loadEvents();
  } catch (err) {
    if (err instanceof AuthError) needLogin(); else showEvErr('바꾸지 못했습니다: ' + err.message);
  } finally { ev.detaching = false; }
}

/* ---------- 삭제 (반복이면 범위를 묻는다) ---------- */
/** v1.0.31: 별도 확인 창 — [확인(빨강)] [취소], Enter = 확인 · Esc = 취소 */
function confirmBox(title, msg, okLabel, danger) {
  return new Promise((done) => {
    const m = document.createElement('div');
    m.className = 'modal'; m.style.zIndex = 99;
    m.innerHTML = `<div class="modalBox confirmBox"><div class="modalHead"><strong>${esc(title)}</strong></div>`
      + `<div class="modalBody"><div class="cfMsg">${esc(msg).replace(/\n/g, '<br>')}</div></div>`
      + `<div class="modalFoot"><span class="spacer"></span><button class="pill" data-v="0">취소</button>`
      + `<button class="pill ${danger === false ? 'accent' : 'dangerFill'}" data-v="1">${esc(okLabel || '삭제')}</button></div></div>`;
    document.body.appendChild(m);
    const fin = (v) => { document.removeEventListener('keydown', key, true); m.remove(); done(v); };
    const key = (k) => { if (k.key === 'Escape') { k.stopPropagation(); k.preventDefault(); fin(false); } else if (k.key === 'Enter') { k.preventDefault(); fin(true); } };
    document.addEventListener('keydown', key, true);
    m.addEventListener('click', (x) => { const b = x.target.closest('button'); if (b) fin(b.dataset.v === '1'); else if (x.target === m) fin(false); });
    setTimeout(() => { const ok = m.querySelector('[data-v="1"]'); if (ok) ok.focus(); }, 0);
  });
}

function askChoice(title, choices, msg) {
  return new Promise((done) => {
    const m = document.createElement('div');
    m.className = 'modal';
    m.style.zIndex = 99;
    m.innerHTML = `<div class="modalBox"><div class="modalHead"><strong>${esc(title)}</strong></div>`
      + `<div class="modalBody choiceList">${msg ? `<div class="cfMsg">${esc(msg).replace(/\n/g, '<br>')}</div>` : ''}${choices.map(([v, t]) => `<button class="pill${v === 'all' ? ' danger' : ''}" data-v="${v}">${esc(t)}</button>`).join('')}`
      + `<button class="pill" data-v="">취소</button></div></div>`;
    document.body.appendChild(m);
    m.addEventListener('click', (x) => {
      const b = x.target.closest('button');
      if (!b && x.target !== m) return;
      m.remove(); done(b ? b.dataset.v : '');
    });
  });
}

async function deleteEvent(ev) {
  const cal = calById(ev.calId);
  if (cal && !cal.writable) { toast('이 캘린더는 읽기 전용이라 수정·삭제할 수 없습니다.'); return false; }
  let scope = 'one';
  if (ev.recurring) {
    scope = await askChoice('반복 일정 삭제', [['one', '이 일정만'], ['future', '이 일정 및 향후 일정'], ['all', '모든 반복 일정']]);
    if (!scope) return false;
  } else if (!(await confirmBox('일정 삭제', `'${ev.title}'\n이 일정을 삭제할까요?`))) return false;
  try {
    const masterId = ev.raw.recurringEventId || ev.id;
    if (scope === 'one') await api(evUrl(ev.calId, ev.id), { method: 'DELETE' });
    else if (scope === 'all') await api(evUrl(ev.calId, masterId), { method: 'DELETE' });
    else await cutFuture(ev, masterId);
    S.events = S.events.filter((e) => !(e.id === ev.id && e.calId === ev.calId));
    renderGrid(); if (S.sel) renderSheet();
    toast(scope === 'one' ? '일정을 삭제했습니다' : '반복 일정을 삭제했습니다');
    if (scope !== 'one') loadEvents().catch(() => {});      // 반복 여러 회차를 지웠을 때만 다시 받음
    return true;
  } catch (err) {
    if (err instanceof AuthError) needLogin();
    else toast('삭제하지 못했습니다: ' + err.message);
    return false;
  }
}

/** v1.0.55 반복 해제: 이 회차를 반복 없는 단일 일정으로 만들고, 이후 반복은 지운다 (지난 회차는 그대로)
 *  단일 일정을 먼저 만들고 반복을 자른다 — 자르기가 실패하면 만든 것을 지워 원래대로 둔다 */
async function detachSeries(ev, change, onlyThis) {
  const raw = ev.raw || {};
  const masterId = raw.recurringEventId || ev.id;
  const body = {};
  ['summary', 'description', 'location', 'start', 'end', 'reminders', 'extendedProperties', 'attendees',
    'conferenceData', 'visibility', 'transparency'].forEach((k) => { if (raw[k] !== undefined) body[k] = raw[k]; });
  if (raw.eventLabelId) body.eventLabelId = raw.eventLabelId; else if (raw.colorId) body.colorId = raw.colorId;
  Object.assign(body, change || {});
  if (change && change.colorId) delete body.eventLabelId;
  const base = `/calendar/v3/calendars/${encodeURIComponent(ev.calId)}/events`;
  const made = await api(base + (body.conferenceData ? '?conferenceDataVersion=1' : ''), { method: 'POST', body });
  try {
    if (onlyThis) { await api(evUrl(ev.calId, ev.id), { method: 'DELETE' }); return made; }   // 이 회차만 빼고 반복은 그대로
    const o = raw.originalStartTime;      // 옮긴 회차라도 원래 자리에서 자른다
    const at = o ? new Date(o.date ? o.date + 'T00:00:00' : o.dateTime) : ev.start;
    await cutFuture(Object.assign({}, ev, { start: at }), masterId);
  } catch (err) {
    try { await api(evUrl(ev.calId, made.id), { method: 'DELETE' }); } catch (e2) {}
    throw err;
  }
  return made;
}

/** 이 일정 및 향후: 반복 규칙을 이 회차 바로 앞에서 끝나게 자른다 */
async function cutFuture(ev, masterId) {
  const m = await api(evUrl(ev.calId, masterId));
  const mStart = m.start.date ? new Date(m.start.date + 'T00:00:00') : new Date(m.start.dateTime);
  if (ev.start <= mStart) { await api(evUrl(ev.calId, masterId), { method: 'DELETE' }); return; }
  const p2 = (n) => String(n).padStart(2, '0');
  let until;
  if (m.start.date) { const d = addDays(ev.start, -1); until = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}`; }
  else { const d = new Date(+ev.start - 1000); until = d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z'); }
  const rec = (m.recurrence || []).map((r) => {
    if (!/^RRULE:/.test(r)) return r;
    const parts = r.slice(6).split(';').filter((x) => !/^(UNTIL|COUNT)=/.test(x));
    parts.push('UNTIL=' + until);
    return 'RRULE:' + parts.join(';');
  });
  await api(evUrl(ev.calId, masterId), { method: 'PATCH', body: { recurrence: rec } });
}

/* v1.0.22 편집 창 제목 줄 — 앱과 같음: 왼쪽 `오늘 26.12.07(월)`, 오른쪽 `등록 26.12.01 14:20 · 수정 26.12.07 03:59` */
function shortStamp(d, withTime) {
  const p2 = (n) => String(n).padStart(2, '0');
  const s = `${String(d.getFullYear()).slice(2)}.${p2(d.getMonth() + 1)}.${p2(d.getDate())}`;
  return withTime ? `${s} ${p2(d.getHours())}:${p2(d.getMinutes())}` : s;
}
function setEditorHeadTimes(ev) {
  const head = $('evTitle').parentElement;
  let today = $('evToday'), reg = $('evStamps');
  if (!today) {
    today = document.createElement('span'); today.id = 'evToday'; today.className = 'evHeadDim';
    $('evTitle').after(today);
    reg = document.createElement('span'); reg.id = 'evStamps'; reg.className = 'evHeadDim evStamps';
    $('evClose').before(reg);
  }
  const t = new Date();
  today.textContent = `오늘 ${shortStamp(t)}(${WD[t.getDay()]})`;
  const raw = ev && ev.raw;
  const c = raw && raw.created ? new Date(raw.created) : null;
  const u = raw && raw.updated ? new Date(raw.updated) : null;
  const bits = [];
  if (c && !isNaN(c)) bits.push('등록 ' + shortStamp(c, true));
  if (u && !isNaN(u) && (!c || Math.abs(u - c) > 60000)) bits.push('수정 ' + shortStamp(u, true));
  reg.textContent = bits.join(' · ');
  reg.hidden = !bits.length;
}
