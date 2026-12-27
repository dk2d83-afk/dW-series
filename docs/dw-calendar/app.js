/* =========================================================================
 * dW_Calendar 웹 v1.0.58 — 제작자 도희아빠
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
  'https://www.googleapis.com/auth/drive.file',      // v1.0.16: 앱과 같은 메모 고정·색 파일
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');
const VERSION = '1.0.58';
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
/* v1.0.38 — 창을 닫아도 로그인이 유지되게 sessionStorage → localStorage */
const sess = {
  get(k, d) { try { const v = localStorage.getItem('dwc.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('dwc.' + k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem('dwc.' + k); } catch (e) {} },
};

const P = {
  calOrder: store.get('calOrder', []),     // v1.0.57: 캘린더 목록 순서 (캘린더 id 차례)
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
  barStyle: store.get('barStyle', 'soft'),
  refreshMin: store.get('refreshMin', 5),   // v1.0.43: 자동 새로고침 주기(분, 0 = 끔)   // v1.0.37: 일정 색 — vivid(원색) · soft(차분, 기본) · stripe(왼쪽 띠)
};

/* v1.0.37 (실기: "웹 화면이 너무 쨍하다") — 일정 막대 색 진하기. 막대마다 칠한 라벨 색은 그대로 두고
   CSS 가 그 위에 어두운 막을 한 겹 덮는다(색 계열은 앱과 같고 눈부심만 줄어듦). */
function applyBarStyle() {
  const v = ['vivid', 'soft', 'stripe'].includes(P.barStyle) ? P.barStyle : 'soft';
  document.body.classList.remove('cs-vivid', 'cs-soft', 'cs-stripe');
  document.body.classList.add('cs-' + v);
}
try { applyBarStyle(); } catch (e) {}

function savePrefs() {
  for (const k of ['theme', 'font', 'lunar', 'kr', 'jp', 'place', 'hidden', 'aliases', 'colors', 'doneColors', 'taskOrder', 'calOrder', 'barStyle', 'refreshMin']) {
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
  rt: sess.get('rt', ''),          // v1.0.38: 인증 서버가 준 암호화된 refresh token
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
/* v1.0.38 — dw-calendar-auth(Cloudflare Worker) 인증 서버
   · 구글 refresh token을 서버가 AES-256-GCM으로 암호화해 주고, 웹캘린더는 그 암호문을
     localStorage에 둔다. access token이 만료되면 /refresh 로 새 토큰을 받는다.
   · 그래서 창을 닫아도, 한 시간이 지나도, 서드파티 쿠키가 막혀 있어도 로그인이 유지된다. */
const AUTH = 'https://dw-calendar-auth.dk2d83.workers.dev';
let tokenClient = null;      // 예비 경로 — 인증 서버에 연결하지 못할 때만 쓰는 구글 GIS
let refreshTask = null;

function saveSession() {
  sess.set('token', S.token); sess.set('exp', S.exp);
  sess.set('email', S.email); sess.set('rt', S.rt);
}
function clearSession() {
  S.token = ''; S.exp = 0; S.email = ''; S.rt = '';
  sess.del('token'); sess.del('exp'); sess.del('email'); sess.del('rt');
}

/* 암호화된 refresh token으로 새 access token 받기 */
async function refreshToken() {
  if (!S.rt) throw new AuthError('no refresh token');
  if (refreshTask) return refreshTask;
  refreshTask = (async () => {
    const res = await fetch(AUTH + '/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rt: S.rt }),
    });
    if (res.status === 401) { clearSession(); throw new AuthError('reauth'); }
    if (!res.ok) throw new Error('인증 서버 오류 ' + res.status);
    const j = await res.json();
    if (!j.access_token) throw new Error('토큰을 받지 못했습니다');
    S.token = j.access_token;
    S.exp = Date.now() + Math.max(60, Number(j.expires_in || 3600) - 60) * 1000;
    if (j.email) {
      S.email = j.email;
      const ab = $('accountBtn'); if (ab) ab.textContent = S.email;   // 계정 칸에 바로 보이게
    }
    S.authErr = false; S.scopeMsg = '';
    saveSession();
    return S.token;
  })();
  try { return await refreshTask; } finally { refreshTask = null; }
}

/* 지금 쓸 수 있는 토큰이 있는지 (없으면 조용히 새로 받아 옴) */
async function ensureSession() {
  if (S.token && (!S.exp || Date.now() < S.exp)) return true;
  if (!S.rt) return false;
  try { await refreshToken(); return true; } catch (e) { return false; }
}

/* 구글 로그인에서 돌아올 때 주소 끝(#auth=암호문 / #err=이유)을 읽어 보관 */
function readLoginHash() {
  const h = location.hash || '';
  if (!h || h.indexOf('=') < 0) return false;
  const q = new URLSearchParams(h.slice(1));
  const auth = q.get('auth'), err = q.get('err');
  if (!auth && !err) return false;
  if (auth) { S.rt = auth; sess.set('rt', auth); }
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
  if (err) {
    S.authErr = true;
    $('loginNote').textContent = err === 'norefresh'
      ? '구글에서 로그인 동의를 받지 못했습니다. 다시 한 번 눌러 주세요.'
      : '로그인에 실패했습니다 (' + err + ')';
  }
  return !!auth;
}

/* 예비 경로: 인증 서버가 응답하지 않을 때 쓰는 구글 GIS(1시간짜리 토큰) */
function initAuth() {
  if (!(window.google && google.accounts && google.accounts.oauth2)) return;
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
  saveSession();
  S.authErr = false;
}

/* 기본 로그인은 항상 인증 서버(Refresh Token) 쪽으로 보낸다 */
function requestLogin() {
  const back = location.origin + location.pathname;
  location.href = AUTH + '/login?return=' + encodeURIComponent(back);
}

/* 예비 로그인 — 인증 서버가 응답하지 않을 때만 쓰는 구글 GIS(1시간짜리 토큰) */
function requestLoginFallback() {
  if (!tokenClient) initAuth();
  if (!tokenClient) { toast('구글 로그인을 준비하지 못했습니다'); return; }
  try { tokenClient.requestAccessToken({ prompt: S.authErr ? 'consent' : '' }); }
  catch (e) { tokenClient.requestAccessToken(); }
}

/* 로그아웃 — 이 브라우저에서만 세션을 지운다. 구글 쪽 연결까지 끊지 않아
   다음에 로그인할 때 동의 화면을 처음부터 다시 고르지 않아도 된다. */
async function signOut() {
  if (S.token && window.google && google.accounts && google.accounts.oauth2) {
    try { google.accounts.oauth2.revoke(S.token, () => {}); } catch (e) {}
  }
  clearSession();
  S.cals = []; S.events = []; S.tasks = [];
  $('loginOverlay').hidden = false;
  $('accountBtn').textContent = '로그인';
  $('stAccount').textContent = '연결되지 않음';
  renderCalList(); renderGrid(); renderTasks();
  toast('로그아웃했습니다');
}

function needLogin(msg) {
  S.authErr = true;
  $('loginNote').textContent = msg || S.scopeMsg || '연결이 만료되었습니다. 다시 로그인해 주세요.';
  $('loginOverlay').hidden = false;
}

class AuthError extends Error {}

/* 토큰이 필요한 모든 요청의 공통 통로 — 만료·401이면 조용히 새 토큰을 받아 다시 보낸다 */
async function authFetch(url, opts = {}) {
  if (!(await ensureSession())) throw new AuthError('no token');
  const send = () => fetch(url, Object.assign({}, opts, {
    headers: Object.assign({ Authorization: 'Bearer ' + S.token }, (opts && opts.headers) || {}),
  }));
  let res = await send();
  if (res.status === 401 && S.rt) {
    try { await refreshToken(); } catch (e) { if (e instanceof AuthError) throw e; }
    res = await send();
  }
  return res;
}

async function api(path, opts = {}) {
  const res = await authFetch(API + path, {
    method: opts.method || 'GET',
    headers: opts.body ? { 'Content-Type': 'application/json' } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401) throw new AuthError('unauthorized');
  if (res.status === 204) return null;
  if (!res.ok) {
    let detail = '';
    try { const j = await res.json(); detail = (j.error && (j.error.message || j.error.status)) || ''; } catch (e) {}
    /* v1.0.40: 로그인할 때 구글 동의 화면에서 권한을 덜 고르면 여기로 온다 */
    if (res.status === 403 && /insufficient/i.test(detail)) {
      S.authErr = true;
      S.scopeMsg = '권한이 부족합니다. [Google로 로그인]을 다시 눌러 캘린더·할 일·드라이브 권한을 모두 허용해 주세요.';
      throw new AuthError('scope');
    }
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

/* ----------------------------- 새로고침 (v1.0.43) ----------------------------- */
let refreshing = false;
async function refreshNow(manual) {
  if (refreshing || !S.token) return;
  refreshing = true;
  const btn = $('refreshBtn');
  if (btn) btn.classList.add('spin');
  try {
    if (manual) await loadAll();
    else {
      await loadEvents();
      setSync('동기화됨 · ' + new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }));
    }
    if (typeof loadTasks === 'function') await loadTasks();
    if (manual) toast('새로고침했습니다');
  } catch (err) {
    if (err instanceof AuthError) { needLogin(); setSync('로그인 필요'); }
    else if (manual) toast('새로고침 실패: ' + err.message);
  } finally {
    refreshing = false;
    if (btn) btn.classList.remove('spin');
  }
}
/* 편집 창·끌기 중에는 건너뛴다 (쓰던 내용이 바뀌지 않게) */
function autoRefreshTick() {
  const min = +P.refreshMin || 0;
  if (!min || document.hidden || !S.token) return;
  if (Date.now() - (S.lastLoad || 0) < min * 60 * 1000) return;
  if (document.body.classList.contains('dragging')) return;
  const busy = ['eventModal', 'taskModal'].some((id) => { const m = $(id); return m && !m.hidden; });
  if (busy || document.querySelector('.modal:not([hidden]) input:focus, .modal:not([hidden]) textarea:focus')) return;
  refreshNow(false);
}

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
    color: P.colors[c.id] || calEventColor(c.backgroundColor),
    primary: !!c.primary,
    writable: c.accessRole === 'writer' || c.accessRole === 'owner',
  }));
  sortCals();
  if (!S.cals.length) S.cals = [{ id: 'primary', name: '내 캘린더', color: '#2f6bff', primary: true, writable: true }];
  // v1.0.33: 캘린더마다 정해 둔 라벨(이름·색) — 안드로이드 앱과 같은 색 목록 (구글 REST labelProperties)
  await Promise.all(S.cals.map(async (c) => {
    c.labels = [];
    if (!c.writable) return;
    try {
      const lj = await api(`/calendar/v3/calendars/${encodeURIComponent(c.id)}?fields=labelProperties`);
      const ls = (lj && lj.labelProperties && lj.labelProperties.eventLabels) || [];
      c.labels = ls.filter((l) => l && l.id && l.backgroundColor).map((l) => ({ id: l.id, name: l.name || '', color: l.backgroundColor }));
    } catch (e) { if (e instanceof AuthError) throw e; }
  }));
  renderCalList(); fillCalSelect();
}

/** v1.0.57: 정해 둔 차례대로 — 처음 보는 캘린더는 맨 아래 */
function sortCals() {
  const at = (c) => { const i = P.calOrder.indexOf(c.id); return i < 0 ? 1e6 : i; };
  S.cals = S.cals.map((c, i) => [c, i]).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map((x) => x[0]);
}
function visibleCals() { return S.cals.filter((c) => !P.hidden.includes(c.id)); }
/* v1.0.28: 구글 캘린더 기본색(밝은 파스텔)을 구글이 실제 일정 칸에 칠하는 짙은 짝 색으로 (안드로이드 GColor 와 같은 표) */
const CAL_LIGHT = ['#ac725e', '#d06b64', '#f83a22', '#fa573c', '#ff7537', '#ffad46', '#42d692', '#16a765', '#7bd148', '#b3dc6c', '#fbe983', '#fad165',
  '#92e1c0', '#9fe1e7', '#9fc6e7', '#4986e7', '#9a9cff', '#b99aff', '#c2c2c2', '#cabdbf', '#cca6ac', '#f691b2', '#cd74e6', '#a47ae2'];
const CAL_EVENT = ['#795548', '#e67c73', '#d50000', '#f4511e', '#ef6c00', '#f09300', '#009688', '#0b8043', '#7cb342', '#c0ca33', '#e4c441', '#f6bf26',
  '#33b679', '#039be5', '#4285f4', '#3f51b5', '#7986cb', '#b39ddb', '#616161', '#a79b8e', '#ad1457', '#d81b60', '#8e24aa', '#9e69af'];
function calEventColor(light) {
  if (!light) return '#2f6bff';
  const k = String(light).toLowerCase();
  const i = CAL_LIGHT.indexOf(k);
  if (i >= 0) return CAL_EVENT[i];
  const m = /^#?([0-9a-f]{6})$/.exec(k); if (!m) return light;
  // 표에 없는 색은 같은 색조로 조금 짙게 (앱의 tone 과 같은 규칙)
  const n = parseInt(m[1], 16); let r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = d === 0 ? 0 : mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360;
  let s = mx === 0 ? 0 : d / mx, v = mx;
  s = Math.max(s, 0.35); v = Math.max(0.45, Math.min(0.92, v * 0.82));
  const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), o = v - c;
  [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  const hx = (q) => Math.round((q + o) * 255).toString(16).padStart(2, '0');
  return '#' + hx(r) + hx(g) + hx(b);
}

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
  S.lastLoad = Date.now();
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
  // v1.0.33: 라벨이 붙은 일정은 라벨 색이 구글이 실제로 보여 주는 색 (색 번호보다 우선)
  const lab = e.eventLabelId && cal.labels ? cal.labels.find((l) => l.id === e.eventLabelId) : null;
  return {
    id: e.id, calId: cal.id, calName: cal.name,
    baseColor: colorId === GRAY_ID ? EVENT_COLORS[GRAY_ID] : (lab ? lab.color : (EVENT_COLORS[colorId] || cal.color)),
    labelId: e.eventLabelId || '',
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
  $('accountBtn').textContent = mail || S.email || '연결됨';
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
  const gis = $('gisLogin');
  if (gis) gis.addEventListener('click', (e) => { e.preventDefault(); requestLoginFallback(); });
  const fromHash = readLoginHash();          // 구글 로그인에서 돌아온 경우
  (async () => {
    if (await ensureSession()) { await boot(fromHash); }
    else { $('loginOverlay').hidden = false; renderGrid(); renderTasks(); }
  })();
  /* 창을 켜 둔 동안에도 만료 5분 전에 미리 새 토큰을 받아 둔다 (1시간마다 풀리지 않게) */
  setInterval(() => {
    if (S.rt && S.token && S.exp && Date.now() > S.exp - 5 * 60 * 1000) refreshToken().catch(() => {});
  }, 60 * 1000);
  /* 탭으로 돌아왔을 때 만료됐으면 바로 갱신 */
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && S.rt && S.exp && Date.now() > S.exp) refreshToken().catch(() => {});
    if (!document.hidden) autoRefreshTick();
  });
  /* v1.0.43: 설정한 주기마다 일정·메모를 다시 받는다 */
  setInterval(autoRefreshTick, 30 * 1000);
});
window.addEventListener('resize', () => { if (S.view === 'month') renderGrid(); if (S.sel) $('scrim').hidden = false; });
