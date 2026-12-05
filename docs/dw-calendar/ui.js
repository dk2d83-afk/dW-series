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
}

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
  if (!S.sel || window.innerWidth >= 900) $('scrim').hidden = true;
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
  $('accountBtn').addEventListener('click', () => { if (!S.token) requestLogin(); else openSettings(); });
  $('googleBtn').addEventListener('click', requestLogin);

  // 탭
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => setView(b.dataset.tab)));

  // 날짜 상세
  $('sheetClose').addEventListener('click', closeSheet);
  $('sheetAdd').addEventListener('click', () => openEventEditor(null, S.sel || new Date()));
  $('scrim').addEventListener('click', () => { closeDrawer(); if (window.innerWidth < 900) closeSheet(); });

  // 일정 편집
  $('evClose').addEventListener('click', closeEventEditor);
  $('evCancel').addEventListener('click', closeEventEditor);
  $('evSave').addEventListener('click', saveEvent);
  $('evAllDay').addEventListener('change', syncAllDayFields);
  $('evDelete').addEventListener('click', async () => {
    const btn = $('evDelete');
    if (!btn._armed) {
      btn._armed = true; btn.textContent = '정말 삭제?';
      setTimeout(() => { btn._armed = false; btn.textContent = '삭제'; }, 2500);
      return;
    }
    if (S.editing) { const ev = S.editing; closeEventEditor(); await deleteEvent(ev); }
  });

  // 메모
  $('taskAdd').addEventListener('click', () => openTaskEditor(null));
  $('taskRefresh').addEventListener('click', () => { loadTasks(); toast('새로고침'); });
  $('tkClose').addEventListener('click', closeTaskEditor);
  $('tkCancel').addEventListener('click', closeTaskEditor);
  $('tkSave').addEventListener('click', saveTask);
  $('tkDelete').addEventListener('click', async () => {
    const btn = $('tkDelete');
    if (!btn._armed) {
      btn._armed = true; btn.textContent = '정말 삭제?';
      setTimeout(() => { btn._armed = false; btn.textContent = '삭제'; }, 2500);
      return;
    }
    if (S.editingTask) { const t = S.editingTask; closeTaskEditor(); await deleteTask(t); }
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

  // 키보드
  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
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
