/* =========================================================================
 * dW_Calendar 웹 — 정렬 기준 · 미루기 (안드로이드 Calendar+ v1.0.98 과 맞춤, v1.0.15)
 *  · [⇅ 정렬] 같은 날 일정 차례: 1차 → 2차 → 3차 (완료 일정은 언제나 맨 아래)
 *  · [⏭ 미루기] 어제까지 미완료 → 오늘·내일·모레·글피·직접 선택,  금일 미완료 → 내일·모레·글피·직접 선택 (v1.0.53)
 *    (디데이 · 여러 날 · 읽기 전용 · 완료 일정은 빼 둠)
 * 제작자 도희아빠
 * ========================================================================= */
'use strict';

const SORTS = [
  ['time', '시간순 (기본)', '종일 일정 → 이른 시각 → 제목 차례'],
  ['title_asc', '가나다 오름차순', '제목을 ㄱ→ㅎ / A→Z 로, 같으면 시각 차례'],
  ['title_desc', '가나다 내림차순', '제목을 ㅎ→ㄱ / Z→A 로, 같으면 시각 차례'],
  ['entered_asc', '입력한 순서 (먼저 넣은 것부터)', '일정을 만든(넣은) 차례대로'],
  ['entered_desc', '최신 입력순 (나중에 넣은 것부터)', '가장 최근에 만든 일정부터'],
  ['color', '색깔순', '같은 색깔 일정끼리 모아서, 그 안은 시각·제목 차례'],
  ['category', '카테고리순', '같은 캘린더끼리 모아서, 그 안은 시각·제목 차례'],
];
const SORT_PAIR = { title_asc: 'title_desc', title_desc: 'title_asc', entered_asc: 'entered_desc', entered_desc: 'entered_asc' };
S.sort = (store.get('sort', ['time']) || ['time']).filter((k) => SORTS.some((s) => s[0] === k));
if (!S.sort.length) S.sort = ['time'];

function hueKey(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return 999;
  const n = parseInt(m[1], 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d < 0.12) return 998;                                   // 회색·색 없음은 맨 뒤
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return Math.floor(h / 15);
}
const created = (e) => (e.raw && e.raw.created) || e.id || '';
const timeCmp = (a, b) => (a.allDay !== b.allDay ? (a.allDay ? -1 : 1) : (a.start - b.start) || a.title.localeCompare(b.title, 'ko'));
const ONE = {
  time: timeCmp,
  title_asc: (a, b) => a.title.localeCompare(b.title, 'ko'),
  title_desc: (a, b) => b.title.localeCompare(a.title, 'ko'),
  entered_asc: (a, b) => (created(a) < created(b) ? -1 : created(a) > created(b) ? 1 : 0),
  entered_desc: (a, b) => (created(a) > created(b) ? -1 : created(a) < created(b) ? 1 : 0),
  color: (a, b) => (hueKey(a.baseColor) - hueKey(b.baseColor)) || String(a.baseColor).localeCompare(String(b.baseColor)),
  category: (a, b) => String(a.calName).localeCompare(String(b.calName), 'ko') || String(a.calId).localeCompare(String(b.calId)),
};

/** 같은 날 일정 차례 (완료는 맨 아래 → 고른 기준 → 시각·제목) */
function evCmp(a, b) {
  if (a.done !== b.done) return a.done ? 1 : -1;
  for (const k of S.sort) { const r = ONE[k](a, b); if (r) return r; }
  return timeCmp(a, b);
}

const eventsOnBase = eventsOn;
eventsOn = function (date) { return eventsOnBase(date).sort(evCmp); };

function openSortDialog() {
  const opts = (lv, used) => '<option value="">선택 안 함</option>' + SORTS.filter(([k]) => !used.includes(k) && !used.includes(SORT_PAIR[k]) || S.sort[lv] === k)
    .map(([k, t]) => `<option value="${k}"${S.sort[lv] === k ? ' selected' : ''}>${t}</option>`).join('');
  const draw = () => {
    const body = $('xModal').querySelector('.xBody');
    body.innerHTML = '<div class="xHint">하루 칸과 날짜 창에서 같은 날 일정이 뜰 차례 — 완료(회색) 일정은 언제나 맨 아래</div>'
      + [0, 1, 2].map((lv) => `<label class="field"><span>${lv + 1}차 기준</span><select data-lv="${lv}"${lv && !S.sort[lv - 1] ? ' disabled' : ''}>${opts(lv, S.sort.slice(0, lv))}</select></label>`).join('')
      + `<div class="xHint" id="sortDesc"></div>`;
    $('sortDesc').textContent = S.sort.map((k) => (SORTS.find((s) => s[0] === k) || [])[2]).filter(Boolean).join('  →  ');
    body.querySelectorAll('select').forEach((s) => s.addEventListener('change', () => {
      const lv = Number(s.dataset.lv);
      const next = S.sort.slice(0, lv); if (s.value) next.push(s.value);
      if (s.value) S.sort.slice(lv + 1).forEach((k) => { if (!next.includes(k) && !next.includes(SORT_PAIR[k])) next.push(k); });
      S.sort = next.length ? next.slice(0, 3) : ['time'];
      store.set('sort', S.sort); renderGrid(); if (S.sel) renderSheet(); draw();
    }));
  };
  xModal('⇅ 일정 정렬 기준', ''); draw();
}

/* ---------------- 미루기 ---------------- */
function postponable(e) {
  if (e.done) return false;
  if (typeof ddayInfo === 'function' && ddayInfo(e)) return false;
  const c = calById(e.calId); if (c && !c.writable) return false;
  return true;
}
const seriesKey = (e) => e.calId + '|' + ((e.raw && e.raw.recurringEventId) || e.id);
const origStart = (e) => { const o = e.raw && e.raw.originalStartTime; return o ? +new Date(o.date ? o.date + 'T00:00:00' : o.dateTime) : +e.start; };
const day0 = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

async function collectPostpone() {
  const today = day0(new Date());
  const from = addDays(today, -60);
  const all = [];
  await Promise.all(visibleCals().map(async (c) => {
    const q = new URLSearchParams({ timeMin: from.toISOString(), timeMax: addDays(today, 1).toISOString(), singleEvents: 'true', maxResults: '2500' });
    const j = await api(`/calendar/v3/calendars/${encodeURIComponent(c.id)}/events?${q}`);
    (j.items || []).forEach((e) => { const ev = normalizeEvent(e, c); if (ev) all.push(ev); });
  }));
  const overdue = [], todayList = []; let skipOver = false, skipToday = false;
  for (const e of all) {
    const s0 = day0(e.start), e0 = day0(e.end);
    const endsBeforeToday = e.allDay ? e0 < today : e.end <= today;
    if (endsBeforeToday) { if (e.done) continue; if (postponable(e)) overdue.push(e); else skipOver = true; continue; }
    if (+s0 === +today && +e0 === +today) { if (e.done) continue; if (postponable(e)) todayList.push(e); else skipToday = true; }
    else if (s0 < today && e0 >= today && !e.done) skipOver = true;           // 오늘까지 이어지는 여러 날
    else if (+s0 === +today && !e.done) skipToday = true;                       // 내일로 넘어가는 여러 날
  }
  // v1.0.55: 지난 반복 일정은 반복마다 가장 최근 회차 하나만 (매일 반복이 수십 개 몰려 옮겨지지 않게)
  const seen = store.get('ppSeries', {}), last = {};
  overdue.forEach((e) => { if (e.recurring) { const k = seriesKey(e); if (!last[k] || origStart(e) > origStart(last[k])) last[k] = e; } });
  const keep = overdue.filter((e) => !e.recurring || (last[seriesKey(e)] === e && !(origStart(e) <= (seen[seriesKey(e)] || 0))));
  overdue.length = 0; overdue.push(...keep);
  overdue.sort((a, b) => a.start - b.start); todayList.sort(timeCmp);
  return { overdue, todayList, skipOver, skipToday };
}

async function openPostpone() {
  if (!S.token) { toast('로그인한 뒤 쓸 수 있습니다'); return; }
  const m = xModal('⏭ 어떤 일정을 미룰까요?', '<div class="empty">찾는 중…</div>');
  let r;
  try { r = await collectPostpone(); } catch (err) {
    if (err instanceof AuthError) { closeXModal(); needLogin(); } else m.querySelector('.xBody').innerHTML = '<div class="empty">불러오지 못했습니다: ' + esc(err.message) + '</div>';
    return;
  }
  const n1 = r.overdue.length, n2 = r.todayList.length;
  m.querySelector('.xBody').innerHTML = `<button class="xRow" data-k="over"${n1 ? '' : ' disabled'}><span class="xIcon">⏪</span><span class="xMain"><b>어제까지 미완료 일정</b><small>${n1 ? `지난 미완료 일정 ${n1}개 · 오늘·내일·모레·글피·직접 선택` : '지난 미완료 일정 없음'}</small></span></button>`
    + `<button class="xRow" data-k="today"${n2 ? '' : ' disabled'}><span class="xIcon">📅</span><span class="xMain"><b>금일 일정</b><small>${n2 ? `오늘 미완료 일정 ${n2}개 · 내일·모레·글피·직접 선택` : '오늘 미완료 일정 없음'}</small></span></button>`;
  m.querySelectorAll('.xRow').forEach((b) => b.addEventListener('click', () => showPostponeList(b.dataset.k === 'over' ? 'over' : 'today', r)));
}

function showPostponeList(kind, r) {
  const list = kind === 'over' ? r.overdue : r.todayList;
  const skip = kind === 'over' ? r.skipOver : r.skipToday;
  // v1.0.53 휴대폰 앱과 같은 미루기 창: 전체 선택/해제 · 내일(+1)·모레(+2)·글피(+3) · 직접 선택
  const days = kind === 'over' ? [[0, '오늘'], [1, '내일(+1)'], [2, '모레(+2)'], [3, '글피(+3)']]
                               : [[1, '내일(+1)'], [2, '모레(+2)'], [3, '글피(+3)']];
  const m = xModal(kind === 'over' ? '⏭ 미완료 일정 미루기' : '⏭ 금일 일정 미루기',
    `<div class="xHint">${kind === 'over' ? `지난 미완료 일정 ${list.length}개 — 미룰 날짜를 골라 주세요` : `금일 미완료 일정 ${list.length}개 — 미룰 날짜를 골라 주세요`}</div>`
    + '<div class="ppAll"><button class="pill" data-all="1">전체 선택</button><button class="pill" data-all="0">전체 해제</button></div>'
    + '<div class="ppList">' + list.map((e, i) => `<label class="ppRow"><input type="checkbox" data-i="${i}" checked>`
      + `<span class="sevColor" style="background:${e.baseColor}"></span><span class="xMain"><b>${e.recurring ? '🔁 ' : ''}${esc(e.title)}</b>`
      + `<small>${e.start.getMonth() + 1}.${e.start.getDate()} ${e.allDay ? '종일' : hhmm(e.start)} · ${esc(e.calName)}</small></span></label>`).join('') + '</div>'
    + (skip ? `<div class="xHint">${kind === 'over' ? '디데이 일정·오늘까지 이어지는 일정은 빼 두었습니다' : '디데이 일정·여러 날 일정은 빼 두었습니다'}</div>` : '')
    + '<div class="xHint ppCount"></div>'
    + '<div class="ppBtns ppDays">' + days.map(([to, nm]) => `<button class="pill accent" data-to="${to}">${nm}</button>`).join('') + '</div>'
    + '<button class="ppDirect" type="button"><span class="ppDirectMain">📅 직접 선택</span><small>날짜를 눌러 고르기</small><span class="ppDirectArrow">›</span></button>'
    + '<div class="ppPick" hidden><input type="date" class="ppDate"><button class="pill accent ppGo">이 날짜로 미루기</button></div>'
    + '<div class="ppBtns"><button class="pill ppCancel">취소</button></div>', true);
  const picked = () => [...m.querySelectorAll('.ppRow input:checked')].map((c) => list[Number(c.dataset.i)]);
  const dayBtns = [...m.querySelectorAll('.ppDays button')];
  const goBtn = m.querySelector('.ppGo');
  const dateIn = m.querySelector('.ppDate');
  const label = () => {
    const n = picked().length;
    m.querySelector('.ppCount').textContent = `미룰 날짜를 골라 주세요 · ${n}개`;
    dayBtns.forEach((b) => { b.disabled = !n; });
    goBtn.textContent = `이 날짜로 미루기 (${n})`;
    goBtn.disabled = !n || !dateIn.value;
  };
  m.querySelectorAll('.ppRow input').forEach((c) => c.addEventListener('change', label));
  m.querySelectorAll('[data-all]').forEach((b) => b.addEventListener('click', () => {
    m.querySelectorAll('.ppRow input').forEach((c) => { c.checked = b.dataset.all === '1'; }); label();
  }));
  m.querySelector('.ppCancel').addEventListener('click', closeXModal);
  m.querySelector('.ppDirect').addEventListener('click', () => {
    const pick = m.querySelector('.ppPick'); pick.hidden = false;
    if (!dateIn.value) dateIn.value = isoOf(addDays(day0(new Date()), 1));
    dateIn.min = isoOf(day0(new Date())); label();
    if (dateIn.showPicker) { try { dateIn.showPicker(); } catch (e) { dateIn.focus(); } } else dateIn.focus();
  });
  dateIn.addEventListener('change', label);
  async function move(target, where, btn) {
    const items = picked(); if (!items.length) { toast('옮길 일정을 고르지 않았습니다'); return; }
    const reps = items.filter((e) => e.recurring);
    let off = false;
    if (reps.length) {                     // v1.0.55: 반복 일정이 있으면 한 번만 묻고 모두 함께 옮긴다
      const how = await askChoice('반복 일정 미루기', [['off', '반복 해제하고 옮기기'], ['one', '이번만 옮기기']],
        `고른 일정에 반복 일정이 ${reps.length}개 있습니다. 반복을 해제할까요?\n\n· 반복 해제 — 이 일정만 옮기고 이후 반복은 지웁니다 (지난 일정은 그대로)\n· 이번만 옮기기 — 반복은 그대로 둡니다`);
      if (!how) return;
      off = how === 'off';
    }
    m.querySelectorAll('button').forEach((x) => { x.disabled = true; }); btn.textContent = '옮기는 중…';
    let ok = 0, fail = 0;
    for (const e of items) {
      try {
        const n = dayDiff(e.start, target);
        const raw = e.raw, body = {};
        if (e.allDay) {
          body.start = { date: isoOf(addDays(new Date(raw.start.date + 'T00:00:00'), n)) };
          body.end = { date: isoOf(addDays(new Date(((raw.end && raw.end.date) || raw.start.date) + 'T00:00:00'), n)) };
        } else {
          const tz = (raw.start && raw.start.timeZone) || 'Asia/Seoul';
          body.start = { dateTime: addDays(e.start, n).toISOString(), timeZone: tz };
          body.end = { dateTime: addDays(e.end, n).toISOString(), timeZone: (raw.end && raw.end.timeZone) || tz };
        }
        if (off && e.recurring) await detachSeries(e, body);
        else await api(`/calendar/v3/calendars/${encodeURIComponent(e.calId)}/events/${encodeURIComponent(e.id)}`, { method: 'PATCH', body });
        if (e.recurring) { const sm = store.get('ppSeries', {}); sm[seriesKey(e)] = Math.max(sm[seriesKey(e)] || 0, origStart(e)); store.set('ppSeries', sm); }
        ok++;
      } catch (err) { if (err instanceof AuthError) { closeXModal(); needLogin(); return; } fail++; }
    }
    closeXModal();
    toast(`미완료 일정 ${ok}개를 ${where}로 미뤘습니다` + (fail ? ` · ${fail}개는 옮기지 못했습니다` : ''));
    loadEvents().catch(() => {});
  }
  const whereOf = { 0: '오늘', 1: '내일', 2: '모레', 3: '글피' };
  dayBtns.forEach((b) => b.addEventListener('click', () =>
    move(addDays(day0(new Date()), Number(b.dataset.to)), whereOf[b.dataset.to], b)));
  goBtn.addEventListener('click', () => {
    if (!dateIn.value) { toast('날짜를 골라 주세요'); return; }
    const t = new Date(dateIn.value + 'T00:00:00');
    move(t, `${t.getMonth() + 1}월 ${t.getDate()}일`, goBtn);
  });
  label();
}

(function setupSortPost() {
  const z = $('zoomBox') || $('modeBar'); if (!z || $('sortBtn')) return;
  const box = document.createElement('div'); box.className = 'spBox';
  box.innerHTML = '<button id="postBtn" class="pill" title="지난·오늘 미완료 일정을 한 번에 미루기">⏭ 미루기</button>'
    + '<button id="sortBtn" class="pill" title="같은 날 일정 정렬 기준">⇅ 정렬</button>';
  z.before(box);
  // v1.0.45 미루기 단추는 위쪽 년·월 아래로
  const sub = $('navSub'); if (sub) sub.prepend($('postBtn'));
  $('postBtn').addEventListener('click', openPostpone);
  $('sortBtn').addEventListener('click', openSortDialog);
})();

/* ---------------- v1.0.15 제목(년·월) 누르면 년·월 고르기 ---------------- */
function openMonthPicker() {
  let y = (S.mode === 'month' || !S.focus) ? S.cursor.getFullYear() : S.focus.getFullYear();
  const draw = () => {
    const body = $('xModal').querySelector('.xBody');
    const cm = S.cursor.getMonth(), cy = S.cursor.getFullYear(), t = new Date();
    body.innerHTML = `<div class="ymHead"><button class="icon-btn" data-y="-1">‹</button><b>${y}년</b><button class="icon-btn" data-y="1">›</button></div>`
      + '<div class="ymGrid">' + Array.from({ length: 12 }, (_, i) => `<button class="pill${y === cy && i === cm ? ' accent' : ''}${y === t.getFullYear() && i === t.getMonth() ? ' ymToday' : ''}" data-m="${i}">${i + 1}월</button>`).join('') + '</div>'
      + '<button class="pill" data-today="1" style="width:100%">오늘로</button>';
    body.querySelectorAll('[data-y]').forEach((b) => b.addEventListener('click', () => { y += Number(b.dataset.y); draw(); }));
    body.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => jumpTo(y, Number(b.dataset.m))));
    body.querySelector('[data-today]').addEventListener('click', () => { const n = new Date(); S.focus = n; jumpTo(n.getFullYear(), n.getMonth(), n); });
  };
  xModal('📅 년 · 월 이동', ''); draw();
}
function jumpTo(y, m, day) {
  closeXModal();
  S.focus = day || new Date(y, m, 1);
  gotoMonth(y, m);
}
(function setupTitleJump() {
  const t = $('titleBtn'); if (!t) return;
  t.title = '눌러서 년·월 고르기';
  t.addEventListener('click', (x) => { x.stopImmediatePropagation(); openMonthPicker(); }, true);
})();
