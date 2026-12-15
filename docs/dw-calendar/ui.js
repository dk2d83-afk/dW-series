/* =========================================================================
 * dW_Calendar 웹 — 설정 · 서랍 · 버튼 연결
 * ========================================================================= */
'use strict';

const FONTS = [
  { id: 'jua', name: '주아' },
  { id: 'dohyeon', name: '도현' },
  { id: 'gaegu', name: '개구' },
  { id: 'pen', name: '나눔손글씨 펜' },
  { id: 'orbit', name: '오비트' },
  { id: 'gowun', name: '고운돋움' },
  { id: 'system', name: '기본' },
];

/* v1.0.42 — 업데이트 내역: 한 관에 한 줄, 핵심만. 웹 버전은 앱과 따로 번호를 맥긴다. */
const HISTORY = [
  ['1.0.42', '12-11', '업데이트 내역 버튼 추가'],
  ['1.0.41', '12-10', '로그인하면 계정 칸에 메일 주소 표시'],
  ['1.0.40', '12-10', '로그아웃은 이 브라우저만 · 권한 안내 꾸밈'],
  ['1.0.39', '12-10', '로그인 예비 경로(구글 간편 로그인)'],
  ['1.0.38', '12-10', '창을 닫아도 로그인 유지 · 만료되면 자동 갱신'],
  ['1.0.37', '12-09', '일정 색 차분하게 · 원색 · 왼쪽 띠에서 골라'],
  ['1.0.36', '12-09', '로그인 화면에 버전 표시'],
  ['1.0.35', '12-09', '로그인 화면 크기 키움'],
  ['1.0.34', '12-08', '웹 버전 첫 공개 · 임시 테스트 시작'],
];

function openHistory() {
  const list = $('histList');
  if (list && !list.childElementCount) {
    list.innerHTML = HISTORY.map(([v, d, t]) =>
      `<li><b>웹 v${v}</b><span class="hd">${d}</span><span class="ht">${t}</span></li>`).join('');
  }
  $('histModal').hidden = false;
}
function closeHistory() { $('histModal').hidden = true; }

function buildSettings() {
  const tg = $('themeGrid');
  tg.innerHTML = THEMES.LIST.map((t) => `<button class="chip" data-theme-id="${t.id}">${t.name}</button>`).join('');
  tg.querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => {
    P.theme = b.dataset.themeId; savePrefs(); applyThemeFont(); markSettings();
  }));

  const fg = $('fontGrid');
  fg.innerHTML = FONTS.map((f) => `<button class="chip" data-font-id="${f.id}">${f.name}</button>`).join('');
  fg.querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => {
    P.font = b.dataset.fontId; savePrefs(); applyThemeFont(); markSettings();
  }));

  const ps = $('stPlace');
  ps.innerHTML = WEATHER.placeNames().map((n) => `<option>${n}</option>`).join('');
  ps.value = P.place;

  $('stLunar').checked = P.lunar;
  $('stKR').checked = P.kr;
  $('stJP').checked = P.jp;
  $('aboutText').innerHTML = `dW_Calendar 웹 <b>v${VERSION}</b> · 임시 테스트 중 · 제작자 도희아빠<br>`
    + '구글 캘린더 · 할 일 2-way 연동 · 음력 · 공휴일 · 날씨<br>'
    + '<a href="about.html" target="_blank" rel="noopener">앱 소개</a> · '
    + '<a href="privacy.html" target="_blank" rel="noopener">개인정보처리방침</a>';
  markSettings();
}

function markSettings() {
  document.querySelectorAll('#themeGrid .chip').forEach((b) => b.classList.toggle('on', b.dataset.themeId === P.theme));
  document.querySelectorAll('#fontGrid .chip').forEach((b) => b.classList.toggle('on', b.dataset.fontId === P.font));
  document.querySelectorAll('#barStyleGrid .chip').forEach((b) => b.classList.toggle('on', b.dataset.bar === (P.barStyle || 'soft')));
  document.querySelectorAll('#refreshGrid .chip').forEach((b) => b.classList.toggle('on', +b.dataset.rf === (+P.refreshMin || 0)));
}
/* v1.0.43: 자동 새로고침 주기 */
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('#refreshGrid .chip');
  if (!b) return;
  P.refreshMin = +b.dataset.rf || 0; savePrefs(); markSettings();
});
/* v1.0.37: 일정 색 (차분하게 · 원색 · 왼쪽 띠) */
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('#barStyleGrid .chip');
  if (!b) return;
  P.barStyle = b.dataset.bar; savePrefs(); applyBarStyle(); markSettings();
});

function openSettings() {
  markSettings();
  $('stLunar').checked = P.lunar;
  $('stKR').checked = P.kr;
  $('stJP').checked = P.jp;
  $('stPlace').value = P.place;
  $('stAccount').textContent = S.email || (S.token ? '연결됨' : '연결되지 않음');
  $('settingsModal').hidden = false;
}

function openDrawer() {
  $('drawer').classList.add('open');
  $('drawer').setAttribute('aria-hidden', 'false');
  $('scrim').hidden = false;
}
function closeDrawer() {
  $('drawer').classList.remove('open');
  $('drawer').setAttribute('aria-hidden', 'true');
  if (!S.sel) $('scrim').hidden = true;
}

function wireUI() {
  // 상단
  $('menuBtn').addEventListener('click', openDrawer);
  $('drawerClose').addEventListener('click', closeDrawer);
  $('prevBtn').addEventListener('click', () => shiftMonth(-1));
  $('nextBtn').addEventListener('click', () => shiftMonth(1));
  $('titleBtn').addEventListener('click', () => {
    S.cursor = startOfMonth(new Date()); renderTitle(); loadAll();
  });
  $('todayBtn').addEventListener('click', () => {
    const t = new Date();
    S.cursor = startOfMonth(t); renderTitle(); loadAll();
    if (S.view === 'month') openSheet(t);
  });
  $('settingsBtn').addEventListener('click', openSettings);
  $('refreshBtn').addEventListener('click', () => refreshNow(true));
  $('accountBtn').addEventListener('click', () => { if (!S.token && !S.rt) requestLogin(); else openSettings(); });
  $('googleBtn').addEventListener('click', requestLogin);

  // 탭
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => setView(b.dataset.tab)));

  // 날짜 상세
  $('sheetClose').addEventListener('click', closeSheet);
  $('sheetAdd').addEventListener('click', () => openEventEditor(null, S.sel || new Date()));
  $('scrim').addEventListener('click', () => { closeDrawer(); if (S.sel) closeSheet(); });

  // 일정 편집
  $('evClose').addEventListener('click', closeEventEditor);
  $('evCancel').addEventListener('click', closeEventEditor);
  $('evSave').addEventListener('click', saveEvent);
  $('evAllDay').addEventListener('change', syncAllDayFields);
  $('evDone').addEventListener('click', toggleDoneInEditor);   // v1.0.48
  $('evDelete').addEventListener('click', async () => {
    // v1.0.31: 단추 글자가 바뀌는 대신 별도 확인 창 (deleteEvent 가 묻는다)
    const ev = S.editing; if (!ev) return;
    if (await deleteEvent(ev)) { if (typeof ED2 !== 'undefined') ED2.force = true; closeEventEditor(); }
  });

  // 메모
  $('taskAdd').addEventListener('click', () => openTaskEditor(null));
  $('taskRefresh').addEventListener('click', () => { loadTasks(); toast('새로고침'); });
  $('tkClose').addEventListener('click', closeTaskEditor);
  $('tkCancel').addEventListener('click', closeTaskEditor);
  $('tkSave').addEventListener('click', saveTask);
  $('tkDelete').addEventListener('click', async () => {
    const t = S.editingTask; if (!t) return;
    if (await confirmBox('메모 삭제', '이 메모를 삭제할까요?\n\n' + t.title)) { closeTaskEditor(); await deleteTask(t); }
  });

  // 설정
  $('stClose').addEventListener('click', () => { $('settingsModal').hidden = true; });
  $('stDone').addEventListener('click', () => { $('settingsModal').hidden = true; });
  $('drawerSettings').addEventListener('click', () => { closeDrawer(); openSettings(); });
  $('stLogout').addEventListener('click', () => { $('settingsModal').hidden = true; signOut(); });
  $('stLunar').addEventListener('change', (e) => { P.lunar = e.target.checked; savePrefs(); renderGrid(); });
  $('stKR').addEventListener('change', (e) => { P.kr = e.target.checked; savePrefs(); renderGrid(); if (S.sel) renderSheet(); });
  $('stJP').addEventListener('change', (e) => { P.jp = e.target.checked; savePrefs(); renderGrid(); if (S.sel) renderSheet(); });
  $('stPlace').addEventListener('change', (e) => {
    P.place = e.target.value; savePrefs();
    const city = WEATHER.findCity(P.place);
    S.weather = new Map(); loadWeather();
    toast(`${city[0]} 날씨로 바꿨습니다`);
  });

  // 업데이트 내역 (아래바 · 설정 · 로그인 화면)
  $('histBtn').addEventListener('click', openHistory);
  $('histInfo').addEventListener('click', openHistory);
  $('histClose').addEventListener('click', closeHistory);
  $('histDone').addEventListener('click', closeHistory);
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('#histLogin');
    if (!a) return;
    e.preventDefault(); openHistory();
  });

  // 키보드
  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (!$('histModal').hidden) {
      if (e.key === 'Escape') closeHistory();
      return;
    }
    if (!$('eventModal').hidden || !$('taskModal').hidden || !$('settingsModal').hidden) {
      if (e.key === 'Escape') { closeEventEditor(); closeTaskEditor(); $('settingsModal').hidden = true; }
      return;
    }
    if (e.key === 'Escape') { closeSheet(); closeDrawer(); return; }
    if (S.view === 'memos') return;
    if (e.key === 'ArrowLeft') shiftMonth(-1);
    else if (e.key === 'ArrowRight') shiftMonth(1);
    else if (e.key === 't' || e.key === 'T') $('todayBtn').click();
  });
}
