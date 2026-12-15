/* =========================================================================
 * dW_Calendar 웹 — 캘린더 라벨 색 (안드로이드 앱과 같은 색 목록, v1.0.33)
 *  · 요즘 구글 캘린더는 캘린더마다 '라벨'(이름·색)을 두고, 라벨 색이 색 번호(colorId)를 이긴다
 *  · 라벨이 있는 캘린더는 편집 창 색 줄에 [기본] + 그 캘린더의 라벨 색만 (이름은 마우스를 올리면)
 *  · 라벨이 없는 캘린더는 예전처럼 구글 기본 11색
 *  · 라벨을 쓰는 저장은 ?eventLabelVersion=1 과 eventLabelId 로 (앱과 같음)
 * 제작자 도희아빠
 * ========================================================================= */
'use strict';

/* 라벨을 싣는 요청에는 eventLabelVersion=1 을 붙인다 */
const apiBaseLabels = api;
api = function (path, opts) {
  if (opts && opts.body && opts.body.eventLabelId !== undefined && /\/events/.test(path) && path.indexOf('eventLabelVersion') < 0) {
    path += (path.indexOf('?') < 0 ? '?' : '&') + 'eventLabelVersion=1';
  }
  return apiBaseLabels(path, opts);
};

function renderSwatches() {
  const box = $('evColors'); if (!box) return;
  const cal = calById($('evCal').value) || (S.editing && calById(S.editing.calId));
  const labels = (cal && cal.labels) || [];
  const keep = ED.color;
  if (labels.length) {
    box.innerHTML = '<button type="button" class="sw base" data-c="">기본</button>'
      + labels.map((l) => `<button type="button" class="sw" data-c="L:${esc(l.id)}" title="${esc(l.name || '')}" style="background:${l.color}"></button>`).join('');
  } else {
    box.innerHTML = '<button type="button" class="sw base" data-c="">기본</button>'
      + Object.keys(EVENT_COLORS).map((k) => `<button type="button" class="sw" data-c="${k}" style="background:${EVENT_COLORS[k]}"></button>`).join('');
  }
  box.querySelectorAll('.sw').forEach((b) => b.addEventListener('click', () => setEdColor(b.dataset.c)));
  // 캘린더를 바꿔 지금 고른 색이 없어졌으면 기본으로
  const ok = [...box.querySelectorAll('.sw')].some((b) => b.dataset.c === keep);
  setEdColor(ok ? keep : '');
}
