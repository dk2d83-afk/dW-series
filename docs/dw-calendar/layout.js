/* =========================================================================
 * dW_Calendar 웹 — 위쪽 단추 배치 (v1.0.46)
 *  1줄: ‹ 년·월 › 🔍 ⚙   2줄: 오늘 · 미루기 · D-Day · 정렬   3줄: 일 · 주 · 월
 * ========================================================================= */
(function setupTopLayout() {
  const sub = $('navSub'), mode = $('navMode'), top = $('navTop');
  if (sub) ['todayBtn', 'postBtn', 'ddayBtn', 'sortBtn'].forEach((id) => { const b = $(id); if (b) sub.appendChild(b); });
  if (top) ['searchBtn', 'settingsBtn'].forEach((id) => { const b = $(id); if (b) top.appendChild(b); });
  const bar = $('modeBar'); if (mode && bar) mode.appendChild(bar);
  document.querySelectorAll('.spBox').forEach((b) => { if (!b.children.length) b.remove(); });
})();
