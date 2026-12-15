/* =========================================================================
 * dW_Calendar 웹 — 일정 편집 창을 안드로이드 앱과 같게 (v1.0.24)
 *  ① 제목 앞 아이콘 고르기 [없음 ▾]           ② 😊 이모티콘 상자 (⭐ 자주 쓰는 · 길게 눌러 지정)
 *  ③ [★ 자주 쓰는 일정] [+ 등록]               ④ 반복 표시 `매주 금 · 1/15부터`
 *  ⑤ D-Day 알약 · 지금 배지 미리보기          ⑥ 고친 내용이 있으면 닫을 때 저장할지 묻기
 *  ②③ 은 이 브라우저에 저장 (앱도 폰에만 저장)
 * 제작자 도희아빠
 * ========================================================================= */
'use strict';

const TITLE_ICONS = [['📅', '달력'], ['🎂', '생일'], ['💍', '결혼'], ['✈️', '여행'], ['📝', '시험'], ['💼', '회사'],
  ['🏥', '병원'], ['🎉', '축하'], ['⭐', '중요'], ['❤️', '기념'], ['🎁', '선물'], ['🏃', '운동']];
const EMOJI_TABS = [
  ['⭐ 자주 쓰는', null],
  ['😀 표정', '😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 😉 😍 🥰 😘 😋 😜 🤪 😎 🤓 🥳 😏 😒 😞 😔 😟 😢 😭 😤 😠 😡 🤯 😳 🥺 😱 😴 🤒 🤕 🤧 😷 🤔 🤗 🙄 😬 🤐'],
  ['👍 손·사람', '👍 👎 👌 ✌️ 🤞 👏 🙌 🙏 💪 👋 🤝 ✍️ 👀 👶 👦 👧 👨 👩 👴 👵 👪 👨‍👧 🧑‍💼 👷 👮 🧑‍⚕️ 🧑‍🏫 🧑‍🍳'],
  ['🍚 음식', '🍚 🍜 🍲 🍛 🍣 🍱 🍙 🍗 🍖 🥩 🍔 🍕 🌭 🥪 🍞 🥐 🍰 🎂 🍦 🍩 🍪 🍫 🍎 🍓 🍉 🍇 ☕ 🍵 🥤 🍺 🍻 🍷 🥂 🍶'],
  ['🚗 활동·장소', '🚗 🚕 🚌 🚆 🚇 ✈️ 🚢 🚲 ⛽ 🏠 🏢 🏫 🏥 🏦 🏪 ⛪ 🏖️ ⛰️ 🏕️ 🎡 ⚽ ⚾ 🏀 🎾 ⛳ 🎣 🏃 🚴 🏊 🧗 🎮 🎬 🎤 🎧 🎨 📚'],
  ['💼 사물', '💼 📅 📆 🗓️ 📝 📌 📎 ✂️ 📦 📮 ✉️ 📞 📱 💻 🖨️ 🔧 🔨 🪛 ⚙️ 🔑 💡 🔋 💊 💉 🩺 🧾 💳 💰 🎁 🎈 🎉 🛒 👔 👗 👟 ⌚'],
  ['❤️ 기호', '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 ❗ ❓ ⭐ 🌟 ✨ ⚡ 🔥 💯 ✅ ☑️ ❌ ⭕ 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ ⬆️ ⬇️ ➡️ ⬅️ 🔁 🔔 ⏰ ⌛ 🚫 ⚠️'],
  ['🌤 날씨·자연', '☀️ 🌤️ ⛅ ☁️ 🌧️ ⛈️ 🌩️ ❄️ ☃️ 🌈 🌙 ⭐ 🌊 🌸 🌷 🌹 🌻 🍀 🍁 🍂 🌲 🐶 🐱 🐰 🐻 🐼 🐥 🐟 🦋'],
];
const ED2 = { snap: '', force: false, favMode: false, emojiTarget: null };

/* ---------- 칸 붙이기 (한 번만) ---------- */
function setupEditor2() {
  if ($('evIconBtn')) return;
  // ① 제목 줄: [아이콘 ▾] [제목 칸] [😊]
  const sum = $('evSummary');
  const row = document.createElement('div'); row.className = 'titleRow';
  sum.parentNode.insertBefore(row, sum);
  const ib = document.createElement('button'); ib.type = 'button'; ib.id = 'evIconBtn'; ib.className = 'iconPick';
  ib.addEventListener('click', (x) => { x.stopPropagation(); openIconList(ib); });
  row.appendChild(ib); row.appendChild(sum);
  row.appendChild(emojiBtn(sum));
  sum.addEventListener('input', syncIconBtn);
  // ② 메모 칸에도 😊
  const desc = $('evDesc');
  const dwrap = document.createElement('div'); dwrap.className = 'titleRow';
  desc.parentNode.insertBefore(dwrap, desc); dwrap.appendChild(desc);
  const dbtn = document.createElement('div'); dbtn.className = 'descBtns';
  dbtn.appendChild(emojiBtn(desc)); dbtn.appendChild(memoBigBtn());
  dwrap.appendChild(dbtn);
  // ③ 자주 쓰는 일정 단추
  const q = document.createElement('div'); q.className = 'quickRow';
  q.innerHTML = '<button type="button" class="pill small" id="evQuick">★ 자주 쓰는 일정</button><button type="button" class="pill small" id="evQuickAdd">+ 등록</button>';
  row.parentNode.after(q);
  $('evQuick').addEventListener('click', openQuickList);
  $('evQuickAdd').addEventListener('click', addQuick);
  // ④ 반복 표시
  const rl = document.createElement('div'); rl.id = 'evRepLabel'; rl.className = 'xHint';
  $('evRepeat').after(rl);
  ['evRepeat', 'evStartDate'].forEach((id) => $(id).addEventListener('change', syncRepLabel));
  // ⑤ D-Day 알약
  setupDdayPills();
  // ⑥ 닫을 때 확인
  ['evClose', 'evCancel'].forEach((id) => $(id).addEventListener('click', (x) => { x.stopImmediatePropagation(); closeEventEditor(); }, true));
  $('eventModal').addEventListener('click', (x) => { if (!x.target.closest('.emojiBox,.iconList,.emojiBtn,.iconPick')) closePops(); });
}

/* ---------- ① 제목 앞 아이콘 ---------- */
function stripIcon(t) {
  for (const [g] of TITLE_ICONS) {
    const base = g.replace('️', '');
    if (t.startsWith(g) || t.startsWith(base)) { let r = t.slice(t.startsWith(g) ? g.length : base.length); if (r.startsWith('️')) r = r.slice(1); return r.replace(/^ /, ''); }
  }
  return t;
}
function iconOf(t) { for (const [g, n] of TITLE_ICONS) { const b = g.replace('️', ''); if (t.startsWith(g) || t.startsWith(b)) return g; } return ''; }
const ddOn = () => !!($('evDday') && $('evDday').checked);
function syncIconBtn() {
  // 디데이를 켠 일정은 아이콘을 제목에 넣지 않고 디데이 속성으로 따로 둔다 (앱과 같음)
  const g = ddOn() ? ddayGlyph(DDI.sel) : iconOf($('evSummary').value);
  $('evIconBtn').textContent = (g || '없음') + ' ▾';
}
const iconIdx = (g) => TITLE_ICONS.findIndex(([x]) => x === g);
function openIconList(btn) {
  closePops();
  const l = document.createElement('div'); l.className = 'iconList';
  l.innerHTML = '<button data-g="">없음</button>' + TITLE_ICONS.map(([g, n]) => `<button data-g="${g}" title="${n}">${g}<small>${n}</small></button>`).join('');
  btn.parentNode.appendChild(l);
  l.addEventListener('click', (x) => {
    const b = x.target.closest('button'); if (!b) return;
    const rest = stripIcon($('evSummary').value);
    if (ddOn()) { DDI.sel = b.dataset.g ? iconIdx(b.dataset.g) : -1; $('evSummary').value = rest; }
    else $('evSummary').value = b.dataset.g ? b.dataset.g + ' ' + rest : rest;
    syncIconBtn(); closePops(); $('evSummary').focus();
  });
}

/* ---------- ② 이모티콘 상자 ---------- */
const favs = () => store.get('emojiFav', ['❤️', '⭐', '✅', '📌', '🎂', '💼', '🏃', '🍺']);
function emojiBtn(target) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'emojiBtn'; b.textContent = '😊'; b.title = '이모티콘 넣기';
  b.addEventListener('click', (x) => { x.stopPropagation(); openEmojiBox(target, b); });
  return b;
}
function closePops() { document.querySelectorAll('#eventModal .emojiBox,#eventModal .iconList').forEach((e) => e.remove()); }
function openEmojiBox(target, btn) {
  closePops();
  ED2.emojiTarget = target; ED2.favMode = false;
  const box = document.createElement('div'); box.className = 'emojiBox';
  btn.parentNode.appendChild(box);
  let tab = 0;
  const draw = () => {
    const list = tab === 0 ? favs() : EMOJI_TABS[tab][1].split(' ');
    const fs = favs();
    box.innerHTML = '<div class="ebTabs">' + EMOJI_TABS.map(([n], i) => `<button data-t="${i}" class="${i === tab ? 'on' : ''}">${n}</button>`).join('')
      + `<button data-fav class="${ED2.favMode ? 'on' : ''}" title="켜 두면 누를 때마다 자주 쓰는 이모티콘으로 지정·해제">⭐ 지정</button><button data-x>✕</button></div>`
      + (ED2.favMode ? '<div class="xHint">⭐ 지정 중: 누르면 자주 쓰는 이모티콘에 더하거나 뺍니다</div>' : '')
      + '<div class="ebGrid">' + (list.length ? list.map((e) => `<button data-e="${e}" class="${fs.includes(e) ? 'fav' : ''}">${e}</button>`).join('')
        : '<div class="xHint">아직 없습니다 — 이모티콘을 길게 누르거나 [⭐ 지정] 을 켜고 눌러 보세요</div>') + '</div>';
  };
  draw();
  const toggleFav = (e) => {
    const f = favs(); const i = f.indexOf(e);
    if (i >= 0) f.splice(i, 1); else f.push(e);
    store.set('emojiFav', f); draw();
  };
  let pressT = null, pressed = 0;
  box.addEventListener('pointerdown', (x) => {
    const b = x.target.closest('[data-e]'); if (!b) return;
    pressT = setTimeout(() => { pressed = Date.now(); toggleFav(b.dataset.e); toast('자주 쓰는 이모티콘을 바꿨습니다'); }, 550);
  });
  box.addEventListener('pointerup', () => clearTimeout(pressT));
  box.addEventListener('pointerleave', () => clearTimeout(pressT));
  box.addEventListener('contextmenu', (x) => { const b = x.target.closest('[data-e]'); if (b) { x.preventDefault(); toggleFav(b.dataset.e); } });
  box.addEventListener('click', (x) => {
    x.stopPropagation();
    const b = x.target.closest('button'); if (!b) return;
    if (b.dataset.t != null) { tab = Number(b.dataset.t); draw(); return; }
    if (b.hasAttribute('data-x')) { closePops(); return; }
    if (b.hasAttribute('data-fav')) { ED2.favMode = !ED2.favMode; draw(); return; }
    if (b.dataset.e) {
      if (Date.now() - pressed < 500) return;
      if (ED2.favMode) { toggleFav(b.dataset.e); return; }
      insertAtCaret(ED2.emojiTarget, b.dataset.e);     // 창은 열어 둔다 (여러 개 잇달아)
    }
  });
}
function insertAtCaret(el, s) {
  const a = el.selectionStart != null ? el.selectionStart : el.value.length, b = el.selectionEnd != null ? el.selectionEnd : a;
  el.value = el.value.slice(0, a) + s + el.value.slice(b);
  const p = a + s.length; el.focus(); try { el.setSelectionRange(p, p); } catch (e) {}
  el.dispatchEvent(new Event('input'));
}

/* ---------- ③ 자주 쓰는 일정 ---------- */
function formState() {
  return {
    title: $('evSummary').value, cal: $('evCal').value, color: ED.color, allDay: $('evAllDay').checked,
    st: $('evStartTime').value, et: $('evEndTime').value, remind: $('evRemind').value, desc: $('evDesc').value,
    dday: $('evDday') ? $('evDday').checked : false, mode: $('evDdayMode') ? $('evDdayMode').value : 'target', fmt: $('evDdayFmt') ? $('evDdayFmt').value : '0', ddIcon: DDI.sel,
  };
}
function addQuick() {
  const f = formState();
  if (!f.title.trim()) { showEvErr('제목을 넣은 뒤 등록해 주세요'); return; }
  const list = store.get('quickEvents', []).filter((q) => q.title !== f.title);
  list.unshift(f); store.set('quickEvents', list.slice(0, 50));
  toast(`'${f.title}' 을(를) 자주 쓰는 일정에 등록했습니다`);
}
function openQuickList() {
  const list = store.get('quickEvents', []);
  const draw = (m) => {
    const l = store.get('quickEvents', []);
    m.querySelector('.xBody').innerHTML = l.length ? l.map((q, i) => `<div class="xRow qRow"><span class="sevColor" style="background:${EVENT_COLORS[q.color] || (calById(q.cal) || {}).color || '#888'}"></span>`
      + `<span class="xMain" data-i="${i}"><b>${esc(q.title)}</b><small>${q.allDay ? '종일' : esc(q.st + '–' + q.et)} · ${esc((calById(q.cal) || {}).name || '')}${q.dday ? ' · D-Day' : ''}</small></span>`
      + `<button class="icon-btn" data-del="${i}" title="지우기">🗑</button></div>`).join('')
      : '<div class="empty">등록된 일정이 없습니다<br>제목 등을 넣고 [+ 등록] 을 누르세요</div>';
    m.querySelectorAll('[data-i]').forEach((r) => r.addEventListener('click', () => { applyQuick(l[Number(r.dataset.i)]); closeXModal(); }));
    m.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => { const a = store.get('quickEvents', []); a.splice(Number(b.dataset.del), 1); store.set('quickEvents', a); draw(m); }));
  };
  const m = xModal('★ 자주 쓰는 일정', '', false);
  m.style.zIndex = 98; draw(m);
}
function applyQuick(q) {
  $('evSummary').value = q.title; syncIconBtn();
  if (!S.editing && q.cal && [...$('evCal').options].some((o) => o.value === q.cal)) $('evCal').value = q.cal;
  setEdColor(q.color || '');
  $('evAllDay').checked = !!q.allDay; syncAllDayFields();
  if (!q.allDay) { $('evStartTime').value = q.st; $('evEndTime').value = q.et; }
  fillRemind(q.remind || 'default');
  $('evDesc').value = q.desc || '';
  if ($('evDday')) { $('evDday').checked = !!q.dday; $('evDdayMode').value = q.mode || 'target'; $('evDdayFmt').value = q.fmt || '0'; $('evDdayOpts').hidden = !q.dday; if (q.ddIcon != null) DDI.sel = q.ddIcon; syncDdayPills(); syncIconBtn(); }
}

/* ---------- ④ 반복 표시 ---------- */
function syncRepLabel() {
  const el = $('evRepLabel'); if (!el) return;
  const v = $('evRepeat').value, sd = $('evStartDate').value;
  const d = sd ? new Date(sd + 'T00:00:00') : null;
  const ev = S.editing;
  if (v === 'KEEP' && ev) { el.textContent = `🔁 반복 일정 · 이 회차 ${ev.start.getMonth() + 1}/${ev.start.getDate()}`; return; }
  if (!v || !d) { el.textContent = ''; return; }
  const w = WD[d.getDay()], md = `${d.getMonth() + 1}/${d.getDate()}`;
  const txt = { DAILY: '매일', WEEKLY: `매주 ${w}`, BIWEEKLY: `2주마다 ${w}`, MONTHLY: `매월 ${d.getDate()}일`, YEARLY: `매년 ${md}`,
    LUNAR: (() => { const L = LUNAR.of(d.getFullYear(), d.getMonth() + 1, d.getDate()); return L ? `음력 매년 ${L.leap ? '윤' : ''}${L.m}.${L.d}` : '음력 매년'; })() }[v] || '';
  el.textContent = txt ? `🔁 ${txt} · ${md}부터` : '';
}

/* ---------- ⑤ D-Day 알약 · 미리보기 ---------- */
function setupDdayPills() {
  if (!$('evDdayOpts') || $('evDdayPills')) return;
  const box = $('evDdayOpts');
  const p = document.createElement('div'); p.id = 'evDdayPills'; p.className = 'ddPills';
  p.innerHTML = '<div class="pillGroup" data-g="mode"><button type="button" data-v="target">다가오는 날</button><button type="button" data-v="anniv">기념일 · 1일부터</button></div>'
    + '<div class="pillGroup" data-g="fmt"><button type="button" data-v="0">일수로만</button><button type="button" data-v="1">년·개월·일</button><button type="button" data-v="2">년·일</button></div>'
    + '<div class="xHint" id="evDdayPrev"></div>';
  box.appendChild(p);
  $('evDdayMode').hidden = true; $('evDdayFmt').hidden = true;
  p.addEventListener('click', (x) => {
    const b = x.target.closest('button'); if (!b) return;
    const g = b.parentNode.dataset.g;
    $(g === 'mode' ? 'evDdayMode' : 'evDdayFmt').value = b.dataset.v; syncDdayPills();
  });
  $('evDday').addEventListener('change', () => {
    // 지난 날에 디데이를 켜면 '기념일 · 1일부터' 를 먼저 골라 둠 (앱과 같음)
    const sd = $('evStartDate').value;
    if ($('evDday').checked && sd && new Date(sd + 'T00:00:00') < new Date(new Date().toDateString())) $('evDdayMode').value = 'anniv';
    // 켜면 제목 앞 아이콘을 떼어 디데이 아이콘으로(없으면 📅), 끄면 제목 앞에 다시 붙임 (앱과 같음)
    const t = $('evSummary').value, g = iconOf(t);
    if ($('evDday').checked) {
      if (g) DDI.sel = iconIdx(g); else if (DDI.sel < 0) DDI.sel = 0;
      $('evSummary').value = stripIcon(t);
    } else if (DDI.sel >= 0 && !g) $('evSummary').value = ddayGlyph(DDI.sel) + ' ' + t;
    syncIconBtn(); syncDdayPills();
  });
  $('evStartDate').addEventListener('change', syncDdayPills);
}
function syncDdayPills() {
  const p = $('evDdayPills'); if (!p) return;
  p.querySelectorAll('[data-g="mode"] button').forEach((b) => b.classList.toggle('on', b.dataset.v === $('evDdayMode').value));
  p.querySelectorAll('[data-g="fmt"] button').forEach((b) => b.classList.toggle('on', b.dataset.v === $('evDdayFmt').value));
  const sd = $('evStartDate').value;
  const info = { anniv: $('evDdayMode').value === 'anniv', fmt: Number($('evDdayFmt').value) || 0 };
  $('evDdayPrev').textContent = sd ? '지금 배지 — ' + ddayBadge(new Date(sd + 'T00:00:00'), info) : '';
}

/* ---------- ⑥ 고친 내용 확인 ---------- */
const snapState = () => JSON.stringify([...document.querySelectorAll('#eventModal input,#eventModal select,#eventModal textarea')]
  .map((e) => (e.type === 'checkbox' || e.type === 'radio' ? e.checked : e.value)).concat([ED.color, DDI.sel]));

const closeEventEditorBase = closeEventEditor;
closeEventEditor = async function () {
  if ($('eventModal').hidden) return closeEventEditorBase();
  if (ED2.force || !ED2.snap || snapState() === ED2.snap) { ED2.force = false; closePops(); return closeEventEditorBase(); }
  const a = await askChoice(S.editing ? '일정 수정' : '새 일정', [['save', '저장'], ['drop', '저장 안 함'], ['keep', '계속 편집']]);
  if (a === 'save') saveEvent();
  else if (a === 'drop') { closePops(); closeEventEditorBase(); }
};
const saveEventBase2 = saveEvent;
saveEvent = async function () { ED2.force = true; try { await saveEventBase2(); } finally { if (!$('eventModal').hidden) ED2.force = false; } };

/* ---------- 열 때마다 ---------- */
const openEventEditorBase2 = openEventEditor;
openEventEditor = function (ev, date) {
  setupEditor2();
  openEventEditorBase2(ev, date);
  closePops(); closeMemoBig(false); ED2.force = false;
  setupDdayPills();
  syncIconBtn(); syncRepLabel(); syncDdayPills();
  setTimeout(() => { ED2.snap = snapState(); syncRepLabel(); syncDdayPills(); }, 0);   // 부른 쪽이 시각을 채운 뒤 기준으로
};

/* ---------- ⑦ 메모 크게 쓰기 (v1.0.52) ---------- */
function memoBigBtn() {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'emojiBtn memoBigBtn'; b.textContent = '⤢'; b.title = '메모 크게 쓰기';
  b.addEventListener('click', (x) => { x.stopPropagation(); openMemoBig(); });
  return b;
}
function setupMemoBig() {
  if ($('memoBig')) return;
  const m = document.createElement('div'); m.id = 'memoBig'; m.className = 'memoBig'; m.hidden = true;
  m.innerHTML = '<div class="memoBigBox"><div class="modalHead"><strong>메모</strong><button type="button" class="icon-btn" id="memoBigX" title="닫기 (내용 반영)">✕</button></div>'
    + '<div class="memoBigBody"><textarea id="memoBigText" placeholder="메모 (선택)"></textarea></div>'
    + '<div class="modalFoot"><span id="memoBigEmo"></span><span class="spacer"></span>'
    + '<button type="button" class="pill" id="memoBigCancel">취소</button><button type="button" class="pill accent" id="memoBigOk">확인</button></div></div>';
  $('eventModal').appendChild(m);
  $('memoBigEmo').appendChild(emojiBtn($('memoBigText')));
  $('memoBigOk').addEventListener('click', () => closeMemoBig(true));
  $('memoBigX').addEventListener('click', () => closeMemoBig(true));
  $('memoBigCancel').addEventListener('click', () => closeMemoBig(false));
  m.addEventListener('click', (x) => { if (x.target === m) closeMemoBig(true); });
  m.addEventListener('keydown', (k) => { if (k.key === 'Escape') { k.stopPropagation(); k.preventDefault(); if (document.querySelector('#eventModal .emojiBox')) closePops(); else closeMemoBig(false); } });
}
function openMemoBig() {
  setupMemoBig(); closePops();
  const t = $('memoBigText'), d = $('evDesc');
  t.value = d.value; $('memoBig').hidden = false;
  const p = d.selectionStart != null ? d.selectionStart : t.value.length;
  t.focus(); try { t.setSelectionRange(p, p); } catch (e) {}
}
function closeMemoBig(apply) {
  const m = $('memoBig'); if (!m || m.hidden) return;
  const t = $('memoBigText'), d = $('evDesc');
  closePops();
  if (apply && d.value !== t.value) { d.value = t.value; d.dispatchEvent(new Event('input')); }
  t.value = ''; m.hidden = true; d.focus();
}
