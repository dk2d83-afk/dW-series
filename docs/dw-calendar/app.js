/* =========================================================================
 * dW_Calendar 웹 v1.0.0 — 제작자 신동우(도희아빠)
 * 구글 캘린더 · 할 일(Tasks) 연동 / 음력 · 공휴일 · 날씨 / 테마
 * core: 설정 · 상태 · 인증 · API · 화면 전환
 * ========================================================================= */
'use strict';

/* 오류 수집 (화면이 조용히 멈추지 않게 — 콘솔 확인용) */
window.__dwerrors = [];
window.addEventListener('error', (e) => { window.__dwerrors.push(String((e && e.message) || e)); });
window.addEventListener('unhandledrejection', (e) => { window.__dwerrors.push('rejection: ' + String((e && e.reason && e.reason.message) || e.reason)); });

const CLIENT_ID = '1004570257773-nt5lclanm86dcp84avlndi9e0im0d8o6.apps.googleusercontent.com';
const SCOPES = [
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');
const VERSION = '1.0.0';
const API = 'https://www.googleapis.com';

const EVENT_COLORS = {
  1: '#7986cb', 2: '#33b679', 3: '#8e24aa', 4: '#e67c73', 5: '#f6bf26',
  6: '#f4511e', 7: '#039be5', 8: '#616161', 9: '#3f51b5', 10: '#0b8043', 11: '#d50000',
};
const GRAY_ID = '8';

/* ----------------------------- 저장 ----------------------------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('dwc.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('dwc.' + k, JSON.stringify(v)); } catch (e) {} },
};
const sess = {
  get(k, d) { try { const v = sessionStorage.getItem('dwc.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { sessionStorage.setItem('dwc.' + k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { sessionStorage.removeItem('dwc.' + k); } catch (e) {} },
};

const P = {
  theme: store.get('theme', 'light'),
  font: store.get('font', 'jua'),
  lunar: store.get('lunar', true),
  kr: store.get('kr', true),
  jp: store.get('jp', false),
  place: store.get('place', '서울'),
  hidden: store.get('hidden', []),
  aliases: store.get('aliases', {}),
  colors: store.get('colors', {}),
  doneColors: store.get('doneColors', {}),
  taskOrder: store.get('taskOrder', []),
};

function savePrefs() {
  for (const k of ['theme', 'font', 'lunar', 'kr', 'jp', 'place', 'hidden', 'aliases', 'colors', 'doneColors', 'taskOrder']) {
    store.set(k, P[k]);
  }
}

/* ----------------------------- 도우미 ----------------------------- */
const $ = (id) => document.getElementById(id);
const pad2 = (n) => String(n).padStart(2, '0');
const isoOf = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const startOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
const addDays = (d, n) => { const t = new Date(d); t.setDate(t.getDate() + n); return t; };
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hhmm = (d) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

function toast(msg) {
  const el = $('toast');
  el.textContent = msg; el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 3000);
}
function setSync(text) { $('syncState').textContent = text; }

/* ----------------------------- 상태 ----------------------------- */
const S = {
  token: sess.get('token', ''),
  exp: sess.get('exp', 0),
  email: sess.get('email', ''),
  cals: [],
  events: [],
  tasks: [],
  view: 'month',
  cursor: startOfMonth(new Date()),
  weather: new Map(),
  sel: null,
  editing: null,
  editingTask: null,
  authErr: false,
};

/* ----------------------------- 인증 ----------------------------- */
let tokenClient = null;

function initAuth() {
  if (!(window.google && google.accounts && google.accounts.oauth2)) {
    $('loginNote').textContent = '구글 로그인 스크립트를 불러오지 못했습니다. 새로고침 해 주세요.';
    return;
  }
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: CLIENT_ID,
    scope: SCOPES,
    callback: async (resp) => {
      if (resp.error) { $('loginNote').textContent = '로그인이 취소되었습니다 (' + resp.error + ')'; return; }
      acceptToken(resp.access_token, resp.expires_in);
      $('loginOverlay').hidden = true;
      await boot(true);
    },
    error_callback: (err) => {
      $('loginNote').textContent = '로그인 창을 열지 못했습니다 (' + (err && err.type || 'error') + ')';
    },
  });
}

function acceptToken(token, expiresIn) {
  S.token = token;
  S.exp = Date.now() + (Number(expiresIn || 3600) - 90) * 1000;
  sess.set('token', S.token); sess.set('exp', S.exp);
  S.authErr = false;
}

function requestLogin() {
  if (!tokenClient) { initAuth(); }
  if (!tokenClient) { toast('구글 로그인을 준비하지 못했습니다'); return; }
  try { tokenClient.requestAccessToken({ prompt: S.authErr ? 'consent' : '' }); }
  catch (e) { tokenClient.requestAccessToken(); }
}

function signOut() {
  if (S.token && window.google && google.accounts && google.accounts.oauth2) {
    try { google.accounts.oauth2.revoke(S.token, () => {}); } catch (e) {}
  }
  S.token = ''; S.exp = 0; S.email = ''; S.cals = []; S.events = []; S.tasks = [];
  sess.del('token'); sess.del('exp'); sess.del('email');
  $('loginOverlay').hidden = false;
  $('accountBtn').textContent = '로그인';
  $('stAccount').textContent = '연결되지 않음';
  renderCalList(); renderGrid(); renderTasks();
  toast('로그아웃했습니다');
}

function needLogin(msg) {
  S.authErr = true;
  $('loginNote').textContent = msg || '연결이 만료되었습니다. 다시 로그인해 주세요.';
  $('loginOverlay').hidden = false;
}

class AuthError extends Error {}

async function api(path, opts = {}) {
  if (!S.token) throw new AuthError('no token');
  if (S.exp && Date.now() > S.exp) throw new AuthError('expired');
  const res = await fetch(API + path, {
    method: opts.method || 'GET',
    headers: Object.assign(
      { Authorization: 'Bearer ' + S.token },
      opts.body ? { 'Content-Type': 'application/json' } : {}
    ),
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401) throw new AuthError('unauthorized');
  if (res.status === 204) return null;
  if (!res.ok) {
    let detail = '';
    try { const j = await res.json(); detail = (j.error && (j.error.message || j.error.status)) || ''; } catch (e) {}
    throw new Error(detail || ('HTTP ' + res.status));
  }
  return res.json();
}

async function loadEmail() {
  if (S.email) return S.email;
  try {
    const j = await api('/oauth2/v3/userinfo');
    S.email = j.email || '';
    sess.set('email', S.email);
  } catch (e) {}
  return S.email;
}

/* ----------------------------- 날씨 ----------------------------- */
async function loadWeather() {
  const y = S.cursor.getFullYear(), m = S.cursor.getMonth() + 1;
  try {
    const got = await WEATHER.month(P.place, y, m);
    if (got && got.size) {
      const merged = new Map(S.weather);
      got.forEach((v, k) => merged.set(k, v));
      S.weather = merged;
      renderGrid();
      if (S.sel) renderSheet();
    }
  } catch (e) { /* 날씨가 없어도 달력은 뜬다 */ }
}
function weatherAt(d) { return S.weather.get(isoOf(d)) || null; }

/* ----------------------------- 월 이동 ----------------------------- */
function gotoMonth(y, m) {
  S.cursor = new Date(y, m, 1);
  renderTitle();
  loadAll();
}
function shiftMonth(n) {
  gotoMonth(S.cursor.getFullYear(), S.cursor.getMonth() + n);
}
function renderTitle() {
  const y = S.cursor.getFullYear(), m = S.cursor.getMonth() + 1;
  $('titleBtn').textContent = `${y}년 ${m}월`;
}

/* ----------------------------- 불러오기 ----------------------------- */
async function loadCalendars() {
  const j = await api('/calendar/v3/users/me/calendarList?maxResults=250&minAccessRole=reader');
  S.cals = (j.items || []).map((c) => ({
    id: c.id,
    name: P.aliases[c.id] || (c.summaryOverride || c.summary || c.id),
    color: P.colors[c.id] || c.backgroundColor || '#2f6bff',
    primary: !!c.primary,
    writable: c.accessRole === 'writer' || c.accessRole === 'owner',
  }));
  if (!S.cals.length) S.cals = [{ id: 'primary', name: '내 캘린더', color: '#2f6bff', primary: true, writable: true }];
  renderCalList(); fillCalSelect();
}

function visibleCals() { return S.cals.filter((c) => !P.hidden.includes(c.id)); }
function calById(id) { return S.cals.find((c) => c.id === id) || null; }

function gridRange() {
  const first = startOfMonth(S.cursor);
  const start = addDays(first, -first.getDay() - 7);
  return { start, end: addDays(start, 49) };
}

async function loadEvents() {
  const cals = visibleCals();
  if (!cals.length) { S.events = []; renderGrid(); return; }
  const { start, end } = gridRange();
  const q0 = { timeMin: start.toISOString(), timeMax: end.toISOString(), singleEvents: 'true',
    orderBy: 'startTime', maxResults: '2500', showDeleted: 'false' };

  const results = await Promise.all(cals.map(async (c) => {
    const q = new URLSearchParams(q0);
    try {
      const j = await api(`/calendar/v3/calendars/${encodeURIComponent(c.id)}/events?${q}`);
      return (j.items || []).map((e) => normalizeEvent(e, c)).filter(Boolean);
    } catch (err) {
      if (err instanceof AuthError) throw err;
      setSync(c.name + ' 읽기 실패');
      return [];
    }
  }));
  S.events = [].concat(...results);
  renderGrid();
  if (S.sel) renderSheet();
}

function normalizeEvent(e, cal) {
  if (!e || e.status === 'cancelled' || !e.start) return null;
  const allDay = !!e.start.date;
  const start = allDay ? new Date(e.start.date + 'T00:00:00') : new Date(e.start.dateTime);
  let end;
  if (allDay) {
    end = new Date((e.end && e.end.date ? e.end.date : e.start.date) + 'T00:00:00');
    end = new Date(end.getTime() - 86400000);
    if (!(end >= start)) end = new Date(start);
  } else {
    end = new Date((e.end && e.end.dateTime) || e.start.dateTime);
    if (!(end > start)) end = new Date(start.getTime() + 1800000);
  }
  const colorId = e.colorId || '';
  return {
    id: e.id, calId: cal.id, calName: cal.name,
    baseColor: EVENT_COLORS[colorId] || cal.color,
    colorId,
    done: colorId === GRAY_ID,
    title: e.summary || '(제목 없음)',
    desc: e.description || '',
    location: e.location || '',
    start, end, allDay,
    recurring: !!(e.recurrence || e.recurringEventId),
    htmlLink: e.htmlLink || '',
    raw: e,
  };
}

async function loadAll() {
  if (!S.token) { renderGrid(); return; }
  $('gridDim').hidden = false;
  setSync('불러오는 중…');
  try {
    if (!S.cals.length) await loadCalendars();
    await loadEvents();
    loadWeather();
    setSync('동기화됨 · ' + new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }));
  } catch (err) {
    if (err instanceof AuthError) { needLogin(); setSync('로그인 필요'); }
    else { setSync('오류: ' + err.message); toast('불러오기 실패: ' + err.message); }
  } finally {
    $('gridDim').hidden = true;
  }
}

/* ----------------------------- 부팅 ----------------------------- */
async function boot(fresh) {
  renderTitle();
  renderWeekHead();
  applyThemeFont();
  buildSettings();
  if (!S.token) {
    $('loginOverlay').hidden = false;
    renderGrid(); renderTasks();
    return;
  }
  $('loginOverlay').hidden = true;
  await loadAll();
  await loadTasks();
  const mail = await loadEmail();
  $('accountBtn').textContent = mail || '연결됨';
  $('stAccount').textContent = mail || '연결됨';
}

/* ----------------------------- 테마 · 글씨 ----------------------------- */
function applyThemeFont() {
  document.body.dataset.font = P.font;
  THEMES.apply(P.theme);
}

/* ----------------------------- 화면 전환 ----------------------------- */
function setView(v) {
  S.view = v;
  if (v !== 'month') { closeSheet(); closeDrawer(); }
  $('viewMonth').hidden = v !== 'month';
  $('viewMemos').hidden = v !== 'memos';
  $('monthNav').style.visibility = v === 'month' ? 'visible' : 'hidden';
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === v));
  if (v === 'memos' && S.token) loadTasks();
}

/* ----------------------------- 시작 ----------------------------- */
window.addEventListener('DOMContentLoaded', () => {
  renderTitle();
  renderWeekHead();
  applyThemeFont();
  wireUI();
  buildSettings();
  if (S.token) boot(false);
  else { $('loginOverlay').hidden = false; renderGrid(); renderTasks(); }
  const t = setInterval(() => {
    if (window.google && google.accounts && google.accounts.oauth2) { initAuth(); clearInterval(t); }
  }, 300);
});
window.addEventListener('resize', () => { if (S.view === 'month') renderGrid(); if (S.sel) $('scrim').hidden = window.innerWidth >= 900; });
