/* =========================================================================
 * dW_Calendar 웹 — 메모 · 할 일 (Google Tasks)
 * ========================================================================= */
'use strict';

const TASKS_URL = '/tasks/v1/lists/@default/tasks';
let taskListId = '@default';

async function loadTasks() {
  if (!S.token) { renderTasks(); return; }
  try {
    const items = [];
    let pageToken = '';
    for (let page = 0; page < 5; page++) {
      const q = new URLSearchParams({ showCompleted: 'false', showHidden: 'false', maxResults: '100' });
      if (pageToken) q.set('pageToken', pageToken);
      const j = await api(`${TASKS_URL}?${q}`);
      items.push(...(j.items || []));
      pageToken = j.nextPageToken || '';
      if (!pageToken) break;
    }
    S.tasks = items.map((t) => ({
      id: t.id,
      title: t.title || '(제목 없음)',
      notes: t.notes || '',
      due: t.due ? t.due.slice(0, 10) : '',
      done: t.status === 'completed',
      pos: t.position || '',
      raw: t,
    }));
    sortTasks();
    renderTasks();
  } catch (err) {
    if (err instanceof AuthError) { needLogin(); return; }
    toast('할 일을 불러오지 못했습니다: ' + err.message);
    renderTasks();
  }
}

function sortTasks() {
  const idx = (id) => {
    const i = P.taskOrder.indexOf(id);
    return i < 0 ? 1e9 : i;
  };
  S.tasks.sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    const ia = idx(a.id), ib = idx(b.id);
    if (ia !== ib) return ia - ib;
    return (a.pos || '').localeCompare(b.pos || '');
  });
}

function renderTasks() {
  const box = $('taskGrid');
  if (!box) return;
  const active = S.tasks.filter((t) => !t.done).length;
  $('memoCount').textContent = `${active}개 남음 · 전체 ${S.tasks.length}개`;
  if (!S.tasks.length) {
    box.innerHTML = `<div class="empty" style="grid-column:1/-1">${S.token ? '메모가 없습니다. [+ 새 메모]로 추가해 보세요.' : '로그인하면 메모 · 할 일이 보입니다'}</div>`;
    return;
  }
  box.innerHTML = S.tasks.map((t) => `
    <div class="task${t.done ? ' done' : ''}" data-id="${esc(t.id)}" draggable="false">
      <span class="tdrag" title="끌어서 순서 변경">⠿</span>
      <div class="taskTop">
        <span class="tcheck" data-act="done">${t.done ? '✓' : ''}</span>
        <div class="tname" data-act="edit">${esc(t.title)}</div>
      </div>
      ${t.notes ? `<div class="tnotes" data-act="edit">${esc(t.notes)}</div>` : ''}
      ${t.due ? `<div class="tdue" data-act="edit">📅 ${esc(dueText(t.due))}</div>` : ''}
    </div>`).join('');

  box.querySelectorAll('.task').forEach((card) => {
    const task = S.tasks.find((t) => t.id === card.dataset.id);
    if (!task) return;
    card.querySelector('[data-act="done"]').addEventListener('click', (e) => { e.stopPropagation(); toggleTask(task); });
    card.querySelectorAll('[data-act="edit"]').forEach((el) => el.addEventListener('click', () => openTaskEditor(task)));
    card.querySelector('.tdrag').addEventListener('pointerdown', (e) => startDrag(e, task, card));
  });
}

function dueText(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const t = new Date();
  const today = new Date(t.getFullYear(), t.getMonth(), t.getDate());
  const diff = Math.round((dt - today) / 86400000);
  const base = `${m}월 ${d}일`;
  if (diff === 0) return '오늘 · ' + base;
  if (diff === 1) return '내일 · ' + base;
  if (diff === -1) return '어제 · ' + base;
  return base;
}

async function toggleTask(task) {
  const next = !task.done;
  task.done = next;
  sortTasks(); renderTasks();
  try {
    await api(`${TASKS_URL}/${encodeURIComponent(task.id)}`, {
      method: 'PATCH',
      body: next ? { status: 'completed' } : { status: 'needsAction', completed: null },
    });
    // v1.0.4: 웹에서는 완료된 메모를 가져오지 않는다 → 완료하면 잠깐 뒤 목록에서 뺀다
    if (next) setTimeout(() => { S.tasks = S.tasks.filter((t) => t !== task || !t.done); renderTasks(); toast('완료한 메모는 목록에서 뺐습니다'); }, 600);
  } catch (err) {
    task.done = !next; sortTasks(); renderTasks();
    if (err instanceof AuthError) needLogin(); else toast('변경 실패: ' + err.message);
  }
}

/* ----------------------------- 편집 ----------------------------- */
function openTaskEditor(task, presetTitle) {
  S.editingTask = task || null;
  $('tkTitle').textContent = task ? '메모 수정' : '새 메모';
  $('tkName').value = task ? task.title : (presetTitle || '');
  $('tkNotes').value = task ? task.notes : '';
  $('tkDue').value = task ? task.due : '';
  $('tkDelete').hidden = !task;
  $('taskModal').hidden = false;
  setTimeout(() => $('tkName').focus(), 60);
}
function closeTaskEditor() { $('taskModal').hidden = true; S.editingTask = null; }

async function saveTask() {
  const title = $('tkName').value.trim();
  if (!title) { toast('제목을 입력해 주세요'); return; }
  const notes = $('tkNotes').value;
  const due = $('tkDue').value;
  const body = { title, notes };
  if (due) body.due = due + 'T00:00:00.000Z';   // 구글 Tasks 는 UTC 자정 기준
  const btn = $('tkSave');
  btn.disabled = true; btn.textContent = '저장 중…';
  try {
    if (S.editingTask) {
      const j = await api(`${TASKS_URL}/${encodeURIComponent(S.editingTask.id)}`, { method: 'PATCH', body });
      const t = S.tasks.find((x) => x.id === S.editingTask.id);
      if (t) { t.title = j.title || title; t.notes = j.notes || ''; t.due = j.due ? j.due.slice(0, 10) : ''; }
    } else {
      const j = await api(TASKS_URL, { method: 'POST', body });
      const t = { id: j.id, title: j.title || title, notes: j.notes || '', due: j.due ? j.due.slice(0, 10) : '', done: false, pos: j.position || '' };
      S.tasks.unshift(t);
      P.taskOrder.unshift(t.id); savePrefs();
    }
    closeTaskEditor();
    sortTasks(); renderTasks();
  } catch (err) {
    if (err instanceof AuthError) needLogin(); else toast('저장 실패: ' + err.message);
  } finally {
    btn.disabled = false; btn.textContent = '저장';
  }
}

async function deleteTask(task) {
  try {
    await api(`${TASKS_URL}/${encodeURIComponent(task.id)}`, { method: 'DELETE' });
    S.tasks = S.tasks.filter((t) => t.id !== task.id);
    P.taskOrder = P.taskOrder.filter((id) => id !== task.id); savePrefs();
    renderTasks();
    toast('메모를 삭제했습니다');
  } catch (err) {
    if (err instanceof AuthError) needLogin(); else toast('삭제 실패: ' + err.message);
  }
}

/* ----------------------------- 끌어서 순서 ----------------------------- */
function startDrag(e, task, card) {
  e.preventDefault();
  const box = $('taskGrid');
  let ghost = null;
  const move = (ev) => {
    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    const over = el && el.closest && el.closest('.task');
    if (!over || over === card) return;
    const overTask = S.tasks.find((t) => t.id === over.dataset.id);
    if (!overTask || overTask.done !== task.done) return;
    const order = S.tasks.map((t) => t.id);
    const from = order.indexOf(task.id), to = order.indexOf(overTask.id);
    if (from < 0 || to < 0) return;
    order.splice(to, 0, order.splice(from, 1)[0]);
    P.taskOrder = order.concat(order.filter(() => false));  // 화면 순서 그대로 저장
    S.tasks.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    renderTasks();
    const again = box.querySelector(`.task[data-id="${CSS.escape(task.id)}"]`);
    if (again) again.classList.add('dragging');
  };
  const up = () => {
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', up);
    savePrefs();
    renderTasks();
  };
  card.classList.add('dragging');
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', up);
}
