/* =========================================================================
 * dW_Calendar 웹 — D-Day · 검색 · 날씨 상세 (안드로이드 Calendar+ 와 맞춤, v1.0.3)
 *  · D-Day: 구글 일정의 extendedProperties.private (dw_dday · dw_dday_mode · dw_dday_fmt)
 *           → 앱과 같은 값이라 폰·웹 어디서 켜도 함께 보인다
 *  · 검색: 일정(제목·메모·장소) + 메모(제목·내용), 여러 낱말은 모두 들어 있어야 함
 *  · 날씨 상세: 시간대별 기온·날씨·강수확률 + 미세먼지·초미세먼지 (Open-Meteo)
 * 제작자 도희아빠
 * ========================================================================= */
'use strict';

/* ---------------- 공통: 간단한 창 ---------------- */
function xModal(title, bodyHtml, wide) {
  closeXModal();
  const m = document.createElement('div');
  m.className = 'modal'; m.id = 'xModal';
  m.innerHTML = `<div class="modalBox${wide ? ' wide' : ''}"><div class="modalHead"><strong>${title}</strong>`
    + `<button class="icon-btn" data-x="close">✕</button></div><div class="modalBody xBody">${bodyHtml}</div></div>`;
  document.body.appendChild(m);
  m.addEventListener('click', (x) => { if (x.target === m || x.target.closest('[data-x="close"]')) closeXModal(); });
  return m;
}
function closeXModal() { const m = $('xModal'); if (m) m.remove(); }
document.addEventListener('keydown', (k) => { if (k.key === 'Escape') closeXModal(); });

/* ---------------- D-Day ---------------- */
function ddayInfo(ev) {
  const p = ev && ev.raw && ev.raw.extendedProperties && ev.raw.extendedProperties.private;
  if (!p || p.dw_dday !== '1') return null;
  const ic = p.dw_dday_icon == null || p.dw_dday_icon === '' ? -2 : (Number(p.dw_dday_icon) | 0);
  return { anniv: p.dw_dday_mode === 'anniv', fmt: Number(p.dw_dday_fmt || 0) || 0, pin: p.dw_dday_pin === '1', icon: ic };
}
/* v1.0.34: 디데이 아이콘 번호(앱 DdayIcon 0~11, 없음 -1) — 구글 일정 속성 dw_dday_icon 으로 앱과 같이 씀.
   -2 = 속성이 아예 없음(예전 일정) → 저장할 때 건드리지 않음 */
const DDI = { sel: -2 };
function ddayGlyph(i) {
  return (typeof TITLE_ICONS !== 'undefined' && i >= 0 && i < TITLE_ICONS.length) ? TITLE_ICONS[i][0] : '';
}

const fmtNum = (n) => Number(n).toLocaleString('ko-KR');

function ddayBadge(day, info, today) {
  const t0 = today || new Date();
  const a = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const b = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate());
  const d = Math.round((a - b) / 86400000);
  if (d > 0) return 'D-' + fmtNum(d);
  if (d === 0) return info.anniv ? '1일' : 'D-Day';
  if (info.fmt === 1) {          // 년·개월·일
    let y = b.getFullYear() - a.getFullYear(), m = b.getMonth() - a.getMonth(), dd = b.getDate() - a.getDate();
    if (dd < 0) { m--; dd += new Date(b.getFullYear(), b.getMonth(), 0).getDate(); }
    if (m < 0) { y--; m += 12; }
    const s = (y > 0 ? fmtNum(y) + '년 ' : '') + (m > 0 ? m + '개월 ' : '') + (dd > 0 || (!y && !m) ? dd + '일' : '');
    return s.trim();
  }
  if (info.fmt === 2) {          // 년·일
    let y = b.getFullYear() - a.getFullYear();
    let k = new Date(a.getFullYear() + y, a.getMonth(), a.getDate());
    if (k > b) { y--; k = new Date(a.getFullYear() + y, a.getMonth(), a.getDate()); }
    const dd = Math.round((b - k) / 86400000);
    return ((y > 0 ? fmtNum(y) + '년 ' : '') + (dd > 0 || y === 0 ? fmtNum(dd) + '일' : '')).trim();
  }
  return info.anniv ? fmtNum(1 - d) + '일' : 'D+' + fmtNum(-d);
}

/** 달력 칸·목록에 붙일 `[D-5] ` (디데이가 아니면 빈 글) */
function ddayPrefix(ev) {
  const i = ddayInfo(ev);
  if (!i || (ev && ev.done)) return '';          // v1.0.47: 완료한 일정은 디데이도 끝 (앱과 같음)
  const g = ddayGlyph(i.icon);
  return '[' + ddayBadge(ev.start, i) + '] ' + (g ? g + ' ' : '');
}

/** 편집 창: D-Day 칸 붙이기 · 값 넣기 · 저장할 값 */
function setupDdayFields() {
  if ($('evDday')) return;
  const box = document.createElement('div');
  box.className = 'scopeBox';
  box.innerHTML = '<label class="check"><input id="evDday" type="checkbox"> 디데이(D-Day) 표시</label>'
    + '<div id="evDdayOpts" class="ddayOpts">'
    + '<select id="evDdayMode"><option value="target">다가오는 날 (D-5 → D-Day)</option><option value="anniv">기념일 · 1일부터</option></select>'
    + '<select id="evDdayFmt"><option value="0">일수로만</option><option value="1">년·개월·일</option><option value="2">년·일</option></select>'
    + '</div>';
  $('evDesc').closest('.field').before(box);
  $('evDday').addEventListener('change', () => { $('evDdayOpts').hidden = !$('evDday').checked; });
}
function fillDday(ev) {
  setupDdayFields();
  const i = ddayInfo(ev);
  $('evDday').checked = !!i;
  $('evDdayMode').value = i && i.anniv ? 'anniv' : 'target';
  $('evDdayFmt').value = String(i ? i.fmt : 0);
  $('evDdayOpts').hidden = !i;
  DDI.sel = i ? i.icon : -2;
}
function ddayBody(ev) {
  const old = (ev && ev.raw && ev.raw.extendedProperties && ev.raw.extendedProperties.private) || {};
  if (!$('evDday').checked && old.dw_dday !== '1') return null;      // 원래 없던 건 건드리지 않음
  return { private: {
    dw_dday: $('evDday').checked ? '1' : '0',
    dw_dday_mode: $('evDdayMode').value,
    dw_dday_fmt: $('evDdayFmt').value,
    dw_dday_pin: old.dw_dday_pin || '0',            // 폰 알림창 띄우기는 앱에서만 바꿈
    ...($('evDday').checked && DDI.sel !== -2 ? { dw_dday_icon: String(DDI.sel) } : {}),
  } };
}

/** D-Day 목록 (전체 기간) */
async function openDdayList() {
  const m = xModal('D-Day', '<div class="empty">불러오는 중…</div>', true);
  if (!S.token) { m.querySelector('.xBody').innerHTML = '<div class="empty">로그인하면 볼 수 있습니다</div>'; return; }
  try {
    const all = [];
    await Promise.all(visibleCals().map(async (c) => {
      const q = new URLSearchParams({ privateExtendedProperty: 'dw_dday=1', singleEvents: 'true', maxResults: '500',
        timeMin: '1900-01-01T00:00:00Z' });
      const j = await api(`/calendar/v3/calendars/${encodeURIComponent(c.id)}/events?${q}`);
      (j.items || []).forEach((e) => { const ev = normalizeEvent(e, c); if (ev && !ev.done) all.push(ev); });   // v1.0.47: 완료 일정은 빼 둠
    }));
    // 반복 일정은 가장 가까운 회차 하나만
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const byKey = new Map();
    for (const ev of all) {
      const k = ev.calId + '|' + (ev.raw.recurringEventId || ev.id);
      const cur = byKey.get(k);
      const score = (e) => (e.start >= today ? +e.start - +today : 1e15 + (+today - +e.start));
      if (!cur || score(ev) < score(cur)) byKey.set(k, ev);
    }
    const list = [...byKey.values()].sort((a, b) => a.start - b.start);
    const body = m.querySelector('.xBody');
    if (!list.length) { body.innerHTML = '<div class="empty">디데이로 표시한 일정이 없습니다<br>일정 편집 창에서 [디데이(D-Day) 표시] 를 켜 주세요</div>'; return; }
    body.innerHTML = `<div class="xHint">디데이로 표시한 일정 ${list.length}개 — 누르면 그 날짜로 갑니다</div>`
      + list.map((ev, i) => {
        const bd = ddayBadge(ev.start, ddayInfo(ev));
        const hot = bd === 'D-Day' || bd === '1일';
        return `<button class="xRow" data-i="${i}"><span class="ddBadge${hot ? ' hot' : ''}">${esc(bd)}</span>`
          + `<span class="xMain"><b>${esc((ddayGlyph(ddayInfo(ev).icon) ? ddayGlyph(ddayInfo(ev).icon) + ' ' : '') + ev.title)}</b><small>${ev.start.getFullYear()}.${ev.start.getMonth() + 1}.${ev.start.getDate()} · ${esc(ev.calName)}</small></span></button>`;
      }).join('');
    body.querySelectorAll('.xRow').forEach((r) => r.addEventListener('click', () => goDate(list[Number(r.dataset.i)].start)));
  } catch (err) {
    if (err instanceof AuthError) { closeXModal(); needLogin(); }
    else m.querySelector('.xBody').innerHTML = '<div class="empty">불러오지 못했습니다: ' + esc(err.message) + '</div>';
  }
}

function goDate(d) {
  closeXModal();
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (day.getFullYear() !== S.cursor.getFullYear() || day.getMonth() !== S.cursor.getMonth()) gotoMonth(day.getFullYear(), day.getMonth());
  openSheet(day);
}

/* ---------------- 검색 ---------------- */
function openSearch() {
  const m = xModal('🔍 검색', '<input id="xq" class="xInput" type="search" placeholder="일정·메모에서 찾을 낱말 (여러 낱말은 모두 포함)">'
    + '<div id="xRes" class="xRes"><div class="empty">낱말을 넣으면 일정(제목·메모·장소)과 메모를 함께 찾습니다</div></div>', true);
  const inp = m.querySelector('#xq');
  let timer = null, seq = 0;
  inp.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => runSearch(inp.value, ++seq, () => seq), 350); });
  setTimeout(() => inp.focus(), 50);
}

async function runSearch(text, my, cur) {
  const box = $('xRes'); if (!box) return;
  const words = String(text).trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) { box.innerHTML = '<div class="empty">낱말을 넣어 주세요</div>'; return; }
  const hit = (...fields) => { const s = fields.join(' ').toLowerCase(); return words.every((w) => s.includes(w)); };
  box.innerHTML = '<div class="empty">찾는 중…</div>';
  const evs = [];
  if (S.token) {
    try {
      await Promise.all(visibleCals().map(async (c) => {
        const q = new URLSearchParams({ q: words[0], singleEvents: 'true', orderBy: 'startTime', maxResults: '250',
          timeMin: new Date(new Date().getFullYear() - 5, 0, 1).toISOString(), timeMax: new Date(new Date().getFullYear() + 5, 11, 31).toISOString() });
        const j = await api(`/calendar/v3/calendars/${encodeURIComponent(c.id)}/events?${q}`);
        (j.items || []).forEach((e) => { const ev = normalizeEvent(e, c); if (ev && hit(ev.title, ev.desc, ev.location)) evs.push(ev); });
      }));
    } catch (err) { if (err instanceof AuthError) { closeXModal(); needLogin(); return; } }
  }
  if (my !== cur()) return;                       // 그새 다른 낱말을 넣었으면 버림
  evs.sort((a, b) => a.start - b.start);
  const memos = (S.tasks || []).filter((t) => hit(t.title, t.notes));
  if (!evs.length && !memos.length) { box.innerHTML = '<div class="empty">찾은 것이 없습니다</div>'; return; }
  box.innerHTML = (evs.length ? `<div class="xHint">일정 ${evs.length}개</div>` : '')
    + evs.map((ev, i) => `<button class="xRow" data-e="${i}"><span class="sevColor" style="background:${ev.baseColor}"></span>`
      + `<span class="xMain"><b>${esc(ev.title)}</b><small>${ev.start.getFullYear()}.${ev.start.getMonth() + 1}.${ev.start.getDate()}`
      + `${ev.allDay ? '' : ' ' + hhmm(ev.start)} · ${esc(ev.calName)}${ev.desc ? ' · ' + esc(ev.desc.slice(0, 40)) : ''}</small></span></button>`).join('')
    + (memos.length ? `<div class="xHint">메모 ${memos.length}개</div>` : '')
    + memos.map((t, i) => `<button class="xRow" data-t="${i}"><span class="xIcon">📝</span>`
      + `<span class="xMain"><b>${esc(t.title)}</b><small>${esc((t.notes || '').slice(0, 60))}</small></span></button>`).join('');
  box.querySelectorAll('[data-e]').forEach((r) => r.addEventListener('click', () => {
    const ev = evs[Number(r.dataset.e)]; goDate(ev.start); openEventEditor(ev);
  }));
  box.querySelectorAll('[data-t]').forEach((r) => r.addEventListener('click', () => {
    closeXModal(); openTaskEditor(memos[Number(r.dataset.t)]);
  }));
}

/* ---------------- 날씨 상세 ---------------- */
function pmGrade(v, pm25) {
  if (v == null) return ['-', ''];
  const t = pm25 ? [15, 35, 75] : [30, 80, 150];
  if (v <= t[0]) return ['좋음', 'g1'];
  if (v <= t[1]) return ['보통', 'g2'];
  if (v <= t[2]) return ['나쁨', 'g3'];
  return ['매우나쁨', 'g4'];
}

async function openWeatherDetail(date) {
  const city = WEATHER.findCity(P.place);
  const iso = isoOf(date);
  const m = xModal(`🌤 날씨 상세 · ${date.getMonth() + 1}월 ${date.getDate()}일 (${esc(city[0])})`, '<div class="empty">불러오는 중…</div>');
  const body = m.querySelector('.xBody');
  try {
    const base = `latitude=${city[1]}&longitude=${city[2]}&timezone=Asia%2FSeoul&start_date=${iso}&end_date=${iso}`;
    const [wr, ar] = await Promise.all([
      fetch('https://api.open-meteo.com/v1/forecast?' + base + '&hourly=temperature_2m,precipitation_probability,weather_code'),
      fetch('https://air-quality-api.open-meteo.com/v1/air-quality?' + base + '&hourly=pm10,pm2_5').catch(() => null),
    ]);
    if (!wr.ok) throw new Error('이 날짜는 예보가 없습니다 (오늘부터 약 2주까지)');
    const w = (await wr.json()).hourly || {};
    let pm10 = null, pm25 = null;
    if (ar && ar.ok) {
      const a = (await ar.json()).hourly || {};
      const avg = (arr) => { const v = (arr || []).filter((x) => x != null); return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null; };
      pm10 = avg(a.pm10); pm25 = avg(a.pm2_5);
    }
    const g10 = pmGrade(pm10, false), g25 = pmGrade(pm25, true);
    const rows = (w.time || []).map((t, i) => {
      const h = t.slice(11, 13);
      const pop = w.precipitation_probability ? w.precipitation_probability[i] : null;
      return `<div class="hrRow"><span>${h}시</span><span>${WEATHER.iconOf(w.weather_code[i])}</span>`
        + `<b>${Math.round(w.temperature_2m[i])}°</b><span class="pop">${pop != null ? '💧' + pop + '%' : ''}</span></div>`;
    }).join('');
    body.innerHTML = `<div class="pmRow"><span>미세먼지</span><b>${pm10 != null ? pm10 + ' ㎍/㎥' : '-'}</b><em class="${g10[1]}">${g10[0]}</em></div>`
      + `<div class="pmRow"><span>초미세먼지</span><b>${pm25 != null ? pm25 + ' ㎍/㎥' : '-'}</b><em class="${g25[1]}">${g25[0]}</em></div>`
      + `<div class="xHint">시간별 (하루 평균 먼지 · 설정의 지역 기준)</div><div class="hrList">${rows || '<div class="empty">자료가 없습니다</div>'}</div>`;
  } catch (err) {
    body.innerHTML = '<div class="empty">' + esc(err.message) + '</div>';
  }
}

/* ---------------- 화면에 단추 붙이기 ---------------- */
(function setupExtrasUi() {
  const set = $('settingsBtn');
  if (set && !$('searchBtn')) {
    const s = document.createElement('button');
    s.id = 'searchBtn'; s.className = 'icon-btn'; s.title = '일정·메모 검색'; s.textContent = '🔍';
    s.addEventListener('click', openSearch);
    const d = document.createElement('button');
    d.id = 'ddayBtn'; d.className = 'pill'; d.title = 'D-Day 목록 (전체 기간)'; d.textContent = 'D-Day';
    d.addEventListener('click', openDdayList);
    const sub = $('navSub');
    if (sub) sub.appendChild(d); else set.before(d);
    set.before(s);
  }
  const wx = $('sheetWeather');
  if (wx) wx.addEventListener('click', () => { if (S.sel && wx.textContent) openWeatherDetail(S.sel); });
})();
