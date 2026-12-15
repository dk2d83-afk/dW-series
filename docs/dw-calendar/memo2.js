/* =========================================================================
 * dW_Calendar 웹 — 메모 검색 · 자동 동기화 (v1.0.5)
 *  · 메모 탭 위 검색 칸: 제목·내용에 낱말이 모두 들어 있는 메모만 보이기
 *  · 자동 동기화: 5분마다, 그리고 다른 창에 갔다가 돌아왔을 때(1분 넘게 지났으면)
 *    일정·메모를 다시 받아 옴 (안드로이드 앱의 '정해진 시간마다 동기화' 와 같은 역할)
 * 제작자 도희아빠
 * ========================================================================= */
'use strict';

const MEMO2 = { q: '', last: 0 };

const renderTasksBase = renderTasks;
renderTasks = function () {
  renderTasksBase();
  const box = $('taskGrid'); if (!box) return;
  const words = MEMO2.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let shown = 0;
  box.querySelectorAll('.task').forEach((card) => {
    const t = S.tasks.find((x) => x.id === card.dataset.id);
    const s = t ? (t.title + ' ' + t.notes).toLowerCase() : '';
    const ok = words.every((w) => s.includes(w));
    card.hidden = !ok; if (ok) shown++;
  });
  if (S.tasks.length) $('memoCount').textContent = words.length ? `찾은 메모 ${shown}개 / 전체 ${S.tasks.length}개` : `메모 ${S.tasks.length}개`;
};

(function setupMemo2() {
  const ref = $('taskRefresh');
  if (ref && !$('memoQ')) {
    const q = document.createElement('input');
    q.id = 'memoQ'; q.type = 'search'; q.className = 'memoQ'; q.placeholder = '🔍 메모 검색';
    q.addEventListener('input', () => { MEMO2.q = q.value; renderTasks(); });
    ref.before(q);
  }
  async function autoSync(why) {
    if (!S.token || S.authErr || document.hidden) return;
    if (typeof DRAG !== 'undefined' && DRAG.ev) return;                 // 끄는 중엔 건드리지 않음
    if (!$('eventModal').hidden || $('xModal') || document.querySelector('#taskModal:not([hidden])')) return;   // 편집 중
    MEMO2.last = Date.now();
    try {
      await Promise.all([loadEvents(), loadTasks()]);
      const n = new Date();
      setSync(`${n.getHours()}:${String(n.getMinutes()).padStart(2, '0')} 동기화됨`);
    } catch (err) { if (err instanceof AuthError) needLogin(); }
  }
  MEMO2.last = Date.now();
  setInterval(() => autoSync('timer'), 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - MEMO2.last > 60 * 1000) autoSync('focus');
  });
})();
