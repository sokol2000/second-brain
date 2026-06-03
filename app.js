/* ===== Second Brain — task PWA ===== */

const STORAGE_KEY = 'memo.state.v1';

const DEFAULT_STATE = () => ({
  folders: [
    { id: uid(), name: 'Generale', createdAt: Date.now() }
  ],
  tasks: [],   // { id, folderId, title, done, subtasks: [{id, title, done}], createdAt, updatedAt }
  trash: [],   // tasks with deletedAt set
  currentFolderId: null,
  viewingTrash: false,
  theme: 'auto', // 'auto' | 'light' | 'dark'
  sidebarHidden: false,
});

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// ===== State =====

let state = loadState();
if (state.currentFolderId == null && state.folders.length) {
  state.currentFolderId = state.folders[0].id;
}
migrateState();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE();
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_STATE(), ...parsed };
  } catch {
    return DEFAULT_STATE();
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

// ===== DOM refs =====

const folderListEl   = document.getElementById('folderList');
const newFolderBtn   = document.getElementById('newFolderBtn');
const trashBtn       = document.getElementById('trashBtn');
const trashBadge     = document.getElementById('trashBadge');
const folderTitle    = document.getElementById('folderTitle');
const folderSubtitle = document.getElementById('folderSubtitle');
const renameFolderBtn = document.getElementById('renameFolderBtn');
const deleteFolderBtn = document.getElementById('deleteFolderBtn');
const newTaskInput   = document.getElementById('newTaskInput');
const addTaskBtn     = document.getElementById('addTaskBtn');
const taskListEl     = document.getElementById('taskList');
const emptyState     = document.getElementById('emptyState');
const searchInput    = document.getElementById('searchInput');
const newTaskWrap    = document.querySelector('.new-task-wrap');

// ===== Render =====

let searchQuery = '';

function render() {
  closePriorityPopover();
  renderSidebar();
  renderContent();
  applyPendingFocus();
}

function renderSidebar() {
  // folders
  folderListEl.innerHTML = '';
  for (const folder of state.folders) {
    const count = state.tasks.filter(t => t.folderId === folder.id && !t.done).length;
    const el = document.createElement('div');
    el.className = 'folder-item' + (!state.viewingTrash && folder.id === state.currentFolderId ? ' active' : '');
    el.dataset.id = folder.id;
    el.innerHTML = `
      <svg class="folder-icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.59a1.5 1.5 0 0 1 1.06.44l.91.91A1.5 1.5 0 0 0 9.12 4.8H12.5A1.5 1.5 0 0 1 14 6.3v5.2A1.5 1.5 0 0 1 12.5 13h-9A1.5 1.5 0 0 1 2 11.5v-7Z"/>
      </svg>
      <span class="folder-name"></span>
      <span class="folder-count">${count || ''}</span>
    `;
    el.querySelector('.folder-name').textContent = folder.name;
    el.addEventListener('click', () => selectFolder(folder.id));
    el.addEventListener('dblclick', () => beginRenameFolder(folder.id));
    folderListEl.appendChild(el);
  }

  // trash badge
  trashBadge.textContent = state.trash.length || '';
  trashBtn.classList.toggle('active', state.viewingTrash);
}

function renderContent() {
  if (state.viewingTrash) {
    folderTitle.textContent = 'Cestino';
    folderSubtitle.textContent = state.trash.length
      ? `${state.trash.length} ${state.trash.length === 1 ? 'task' : 'task'} eliminat${state.trash.length === 1 ? 'o' : 'i'}`
      : 'Vuoto';
    newTaskWrap.style.display = 'none';
    renameFolderBtn.disabled = true;
    deleteFolderBtn.disabled = state.trash.length === 0;
    deleteFolderBtn.title = 'Svuota cestino';
    renderTrashList();
  } else {
    const folder = currentFolder();
    if (!folder) {
      folderTitle.textContent = 'Nessuna cartella';
      folderSubtitle.textContent = 'Crea una cartella per iniziare';
      newTaskWrap.style.display = 'none';
      renameFolderBtn.disabled = true;
      deleteFolderBtn.disabled = true;
      taskListEl.innerHTML = '';
      emptyState.hidden = true;
      return;
    }
    folderTitle.textContent = folder.name;
    const tasks = visibleTasks();
    const open = tasks.filter(t => !t.done).length;
    folderSubtitle.textContent = open === 0
      ? (tasks.length === 0 ? 'Nessun task' : 'Tutto fatto')
      : `${open} ${open === 1 ? 'task da fare' : 'task da fare'}`;
    newTaskWrap.style.display = '';
    renameFolderBtn.disabled = false;
    deleteFolderBtn.disabled = false;
    deleteFolderBtn.title = 'Elimina cartella';
    renderTaskList(tasks);
  }
}

function currentFolder() {
  return state.folders.find(f => f.id === state.currentFolderId) || null;
}

function visibleTasks() {
  const q = searchQuery.trim().toLowerCase();
  let tasks = state.tasks.filter(t => t.folderId === state.currentFolderId);
  if (q) {
    tasks = tasks.filter(t =>
      t.title.toLowerCase().includes(q) ||
      (t.subtasks || []).some(s => s.title.toLowerCase().includes(q))
    );
  }
  return tasks;
}

function sortActiveTasks(tasks) {
  // Manual order — keep tasks in their state.tasks array order.
  return tasks;
}

function migrateState() {
  if (!state.migratedToManualOrder) {
    state.tasks.sort((a, b) => {
      const pa = a.priority || 99;
      const pb = b.priority || 99;
      if (pa !== pb) return pa - pb;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    state.migratedToManualOrder = true;
    saveState();
  }
}

function sortCompletedTasks(tasks) {
  return tasks.slice().sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
}

let completedCollapsed = false;

function formatCompletedAt(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  const time = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  const startToday = new Date(now); startToday.setHours(0, 0, 0, 0);
  const startTask = new Date(d); startTask.setHours(0, 0, 0, 0);
  const dayDiff = Math.round((startToday - startTask) / 86400000);
  if (dayDiff === 0) return `oggi · ${time}`;
  if (dayDiff === 1) return `ieri · ${time}`;
  if (dayDiff < 7) return `${dayDiff} g fa · ${time}`;
  return d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) + ` · ${time}`;
}

function renderTaskList(tasks) {
  taskListEl.innerHTML = '';
  if (tasks.length === 0) {
    emptyState.hidden = false;
    return;
  }
  emptyState.hidden = true;

  const active = sortActiveTasks(tasks.filter(t => !t.done));
  const completed = sortCompletedTasks(tasks.filter(t => t.done));

  for (const task of active) {
    taskListEl.appendChild(buildTaskEl(task));
  }

  if (completed.length > 0) {
    const header = document.createElement('div');
    header.className = 'completed-header' + (completedCollapsed ? ' collapsed' : '');
    header.innerHTML = `
      <svg class="caret" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M5 6l3 3 3-3"/>
      </svg>
      <span>Completati</span>
      <span class="count">${completed.length}</span>
    `;
    header.addEventListener('click', () => {
      completedCollapsed = !completedCollapsed;
      render();
    });
    taskListEl.appendChild(header);

    if (!completedCollapsed) {
      for (const task of completed) {
        taskListEl.appendChild(buildTaskEl(task));
      }
    }
  }
}

const FLAG_SVG = '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M4.5 2.5a.85.85 0 0 0-.85.85v13.3a.85.85 0 0 0 1.7 0v-4.9h9.7a.6.6 0 0 0 .48-.95L13.4 7.85l2.13-2.95a.6.6 0 0 0-.49-.95H5.35V3.35a.85.85 0 0 0-.85-.85Z"/></svg>';
const FLAG_SVG_OUTLINE = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 3.35v13.3"/><path d="M4.5 4h11l-2.3 3 2.3 3h-11"/></svg>';

function buildTaskEl(task) {
  const el = document.createElement('div');
  const p = task.priority || 0;
  el.className = 'task' + (task.done ? ' done' : '') + (p ? ' p' + p : '');
  el.dataset.id = task.id;

  if (!task.done) attachTaskDrag(el, task);

  const row = document.createElement('div');
  row.className = 'task-row';

  // drag handle (only for active tasks)
  if (!task.done) {
    const handle = document.createElement('button');
    handle.className = 'drag-handle';
    handle.type = 'button';
    handle.tabIndex = -1;
    handle.title = 'Trascina per riordinare';
    handle.setAttribute('aria-label', 'Trascina per riordinare');
    handle.innerHTML = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="6" cy="4" r="1.2"/><circle cx="6" cy="8" r="1.2"/><circle cx="6" cy="12" r="1.2"/><circle cx="10" cy="4" r="1.2"/><circle cx="10" cy="8" r="1.2"/><circle cx="10" cy="12" r="1.2"/></svg>';
    row.appendChild(handle);
  }

  // checkbox
  const cb = document.createElement('button');
  cb.className = 'task-checkbox';
  cb.type = 'button';
  cb.setAttribute('aria-label', 'Completa');
  cb.innerHTML = '<svg viewBox="0 0 16 16" fill="none"><path d="M3.5 8.5l3 3 6-6.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  cb.addEventListener('click', () => toggleTaskDone(task.id));

  // title
  const title = document.createElement('input');
  title.className = 'task-title';
  title.type = 'text';
  title.value = task.title;
  title.addEventListener('change', () => updateTaskTitle(task.id, title.value));
  title.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); title.blur(); }
  });

  // priority flag (always visible)
  const flag = document.createElement('button');
  flag.className = 'priority-flag' + (p ? ' p' + p : '');
  flag.type = 'button';
  flag.title = p ? `Priorità P${p}` : 'Imposta priorità';
  flag.innerHTML = p ? FLAG_SVG : FLAG_SVG_OUTLINE;
  flag.addEventListener('click', e => {
    e.stopPropagation();
    openPriorityPopover(flag, task.id);
  });

  // actions (hover only)
  const actions = document.createElement('div');
  actions.className = 'task-actions';

  const addSubBtn = document.createElement('button');
  addSubBtn.className = 'task-action';
  addSubBtn.type = 'button';
  addSubBtn.title = 'Aggiungi sotto-task';
  addSubBtn.innerHTML = '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M8 3.25a.75.75 0 0 1 .75.75v3.25H12a.75.75 0 0 1 0 1.5H8.75V12a.75.75 0 0 1-1.5 0V8.75H4a.75.75 0 0 1 0-1.5h3.25V4A.75.75 0 0 1 8 3.25Z"/></svg>';
  addSubBtn.addEventListener('click', () => createEmptySubtask(task.id));

  const delBtn = document.createElement('button');
  delBtn.className = 'task-action danger';
  delBtn.type = 'button';
  delBtn.title = 'Sposta nel cestino';
  delBtn.innerHTML = '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M6 2a1 1 0 0 0-1 1v.5H3a.75.75 0 0 0 0 1.5h.39l.7 8.34A2 2 0 0 0 6.08 15h3.84a2 2 0 0 0 1.99-1.66L12.61 5H13a.75.75 0 0 0 0-1.5h-2V3a1 1 0 0 0-1-1H6Z"/></svg>';
  delBtn.addEventListener('click', () => deleteTask(task.id));

  actions.append(addSubBtn, delBtn);
  row.append(cb, title);
  if (task.done && task.completedAt) {
    const time = document.createElement('span');
    time.className = 'task-completed-time';
    time.textContent = formatCompletedAt(task.completedAt);
    row.append(time);
  }
  row.append(flag, actions);
  el.appendChild(row);

  // subtasks
  if (task.subtasks && task.subtasks.length) {
    const subs = document.createElement('div');
    subs.className = 'subtasks';
    for (const sub of task.subtasks) {
      subs.appendChild(buildSubtaskEl(task.id, sub));
    }
    el.appendChild(subs);
  }

  return el;
}

function buildSubtaskEl(taskId, sub) {
  const wrap = document.createElement('div');
  wrap.className = 'subtask' + (sub.done ? ' done' : '');

  const row = document.createElement('div');
  row.className = 'subtask-row';

  const cb = document.createElement('button');
  cb.className = 'subtask-checkbox';
  cb.type = 'button';
  cb.innerHTML = '<svg viewBox="0 0 16 16" fill="none"><path d="M3.5 8.5l3 3 6-6.5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  cb.addEventListener('click', () => toggleSubtaskDone(taskId, sub.id));

  const title = document.createElement('input');
  title.className = 'subtask-title';
  title.type = 'text';
  title.value = sub.title;
  title.placeholder = 'Sotto-task...';
  title.dataset.subId = sub.id;
  title.addEventListener('change', () => updateSubtaskTitle(taskId, sub.id, title.value));
  title.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const v = title.value.trim();
      if (v) {
        updateSubtaskTitle(taskId, sub.id, v);
        createEmptySubtask(taskId);
      } else {
        title.blur();
      }
    } else if (e.key === 'Escape') {
      title.blur();
    }
  });
  title.addEventListener('blur', () => {
    if (!title.value.trim()) deleteSubtask(taskId, sub.id);
  });

  const actions = document.createElement('div');
  actions.className = 'subtask-actions';
  const del = document.createElement('button');
  del.className = 'subtask-action danger';
  del.type = 'button';
  del.title = 'Elimina';
  del.innerHTML = '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M6 2a1 1 0 0 0-1 1v.5H3a.75.75 0 0 0 0 1.5h.39l.7 8.34A2 2 0 0 0 6.08 15h3.84a2 2 0 0 0 1.99-1.66L12.61 5H13a.75.75 0 0 0 0-1.5h-2V3a1 1 0 0 0-1-1H6Z"/></svg>';
  del.addEventListener('mousedown', e => e.preventDefault()); // avoid blur-then-delete double-fire
  del.addEventListener('click', () => deleteSubtask(taskId, sub.id));
  actions.append(del);

  row.append(cb, title, actions);
  wrap.appendChild(row);
  return wrap;
}

function renderTrashList() {
  taskListEl.innerHTML = '';
  if (state.trash.length === 0) {
    emptyState.hidden = false;
    emptyState.querySelector('h3').textContent = 'Cestino vuoto';
    emptyState.querySelector('p').textContent = 'I task eliminati appariranno qui.';
    return;
  }
  emptyState.hidden = true;

  for (const task of state.trash.slice().sort((a, b) => b.deletedAt - a.deletedAt)) {
    const el = document.createElement('div');
    el.className = 'task' + (task.done ? ' done' : '');

    const row = document.createElement('div');
    row.className = 'task-row';

    const icon = document.createElement('span');
    icon.style.cssText = 'width:20px;height:20px;display:inline-flex;align-items:center;justify-content:center;color:var(--text-faint);flex-shrink:0;';
    icon.innerHTML = '<svg viewBox="0 0 16 16" fill="currentColor" style="width:14px;height:14px;"><path d="M6 2a1 1 0 0 0-1 1v.5H3a.75.75 0 0 0 0 1.5h.39l.7 8.34A2 2 0 0 0 6.08 15h3.84a2 2 0 0 0 1.99-1.66L12.61 5H13a.75.75 0 0 0 0-1.5h-2V3a1 1 0 0 0-1-1H6Z"/></svg>';

    const title = document.createElement('div');
    title.className = 'task-title';
    title.style.padding = '2px 4px';
    title.textContent = task.title;

    const actions = document.createElement('div');
    actions.className = 'task-actions';
    actions.style.opacity = '1';

    const restore = document.createElement('button');
    restore.className = 'task-action restore';
    restore.type = 'button';
    restore.title = 'Ripristina';
    restore.innerHTML = '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M8 3a5 5 0 1 1-4.33 7.5.75.75 0 1 1 1.3-.75A3.5 3.5 0 1 0 8 4.5V6a.5.5 0 0 1-.85.35l-2-2a.5.5 0 0 1 0-.7l2-2A.5.5 0 0 1 8 2v1Z"/></svg>';
    restore.addEventListener('click', () => restoreFromTrash(task.id));

    const purge = document.createElement('button');
    purge.className = 'task-action danger';
    purge.type = 'button';
    purge.title = 'Elimina definitivamente';
    purge.innerHTML = '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M3.5 3.5l9 9m0-9l-9 9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    purge.addEventListener('click', () => purgeTask(task.id));

    actions.append(restore, purge);
    row.append(icon, title, actions);
    el.appendChild(row);

    const meta = document.createElement('div');
    meta.className = 'trash-meta';
    const folderName = (state.folders.find(f => f.id === task.folderId) || {}).name || 'Cartella eliminata';
    meta.textContent = `${folderName} · eliminato ${formatRelative(task.deletedAt)}`;
    el.appendChild(meta);

    taskListEl.appendChild(el);
  }
}

function formatRelative(ts) {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'ora';
  if (mins < 60) return `${mins} min fa`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} h fa`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days} g fa`;
  return new Date(ts).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
}

// ===== Actions =====

function selectFolder(id) {
  state.viewingTrash = false;
  state.currentFolderId = id;
  saveState();
  render();
}

function createFolder() {
  showModal({
    title: 'Nuova cartella',
    message: 'Inserisci un nome per la cartella.',
    input: true,
    placeholder: 'es. Sysadmin, Personale, Lavoro...',
    confirmText: 'Crea',
    onConfirm: (name) => {
      const trimmed = (name || '').trim();
      if (!trimmed) return;
      const folder = { id: uid(), name: trimmed, createdAt: Date.now() };
      state.folders.push(folder);
      state.currentFolderId = folder.id;
      state.viewingTrash = false;
      saveState();
      render();
    }
  });
}

function beginRenameFolder(folderId) {
  const folder = state.folders.find(f => f.id === folderId);
  if (!folder) return;
  showModal({
    title: 'Rinomina cartella',
    message: 'Nuovo nome per la cartella.',
    input: true,
    initialValue: folder.name,
    confirmText: 'Salva',
    onConfirm: (name) => {
      const trimmed = (name || '').trim();
      if (!trimmed) return;
      folder.name = trimmed;
      saveState();
      render();
    }
  });
}

function deleteCurrentFolder() {
  if (state.viewingTrash) {
    if (state.trash.length === 0) return;
    showModal({
      title: 'Svuota il cestino?',
      message: `Verranno eliminati definitivamente ${state.trash.length} task. L'azione non può essere annullata.`,
      confirmText: 'Svuota',
      danger: true,
      onConfirm: () => {
        state.trash = [];
        saveState();
        render();
        toast('Cestino svuotato');
      }
    });
    return;
  }
  const folder = currentFolder();
  if (!folder) return;
  const inFolder = state.tasks.filter(t => t.folderId === folder.id);
  showModal({
    title: `Eliminare "${folder.name}"?`,
    message: inFolder.length
      ? `La cartella contiene ${inFolder.length} task che verranno spostati nel cestino.`
      : 'La cartella è vuota e verrà eliminata.',
    confirmText: 'Elimina',
    danger: true,
    onConfirm: () => {
      const now = Date.now();
      for (const t of inFolder) {
        state.trash.push({ ...t, deletedAt: now });
      }
      state.tasks = state.tasks.filter(t => t.folderId !== folder.id);
      state.folders = state.folders.filter(f => f.id !== folder.id);
      if (state.folders.length === 0) {
        state.currentFolderId = null;
      } else {
        state.currentFolderId = state.folders[0].id;
      }
      saveState();
      render();
      toast(inFolder.length ? 'Cartella eliminata · task nel cestino' : 'Cartella eliminata');
    }
  });
}

function addTask() {
  const title = newTaskInput.value.trim();
  if (!title || !state.currentFolderId) return;
  const task = {
    id: uid(),
    folderId: state.currentFolderId,
    title,
    done: false,
    priority: 0,
    subtasks: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  state.tasks.unshift(task);
  newTaskInput.value = '';
  saveState();
  render();
}

function updateTaskTitle(id, title) {
  const t = state.tasks.find(t => t.id === id);
  if (!t) return;
  const trimmed = title.trim();
  if (!trimmed) {
    deleteTask(id);
    return;
  }
  t.title = trimmed;
  t.updatedAt = Date.now();
  saveState();
}

function toggleTaskDone(id) {
  const t = state.tasks.find(t => t.id === id);
  if (!t) return;
  t.done = !t.done;
  if (t.done) t.completedAt = Date.now();
  else delete t.completedAt;
  t.updatedAt = Date.now();
  saveState();
  render();
}

function deleteTask(id) {
  const idx = state.tasks.findIndex(t => t.id === id);
  if (idx === -1) return;
  const [task] = state.tasks.splice(idx, 1);
  task.deletedAt = Date.now();
  state.trash.push(task);
  saveState();
  render();
  toast('Spostato nel cestino', {
    actionLabel: 'Annulla',
    onAction: () => {
      const tIdx = state.trash.findIndex(t => t.id === task.id);
      if (tIdx !== -1) {
        const [restored] = state.trash.splice(tIdx, 1);
        delete restored.deletedAt;
        state.tasks.push(restored);
        saveState();
        render();
      }
    }
  });
}

let pendingFocusSubId = null;

function createEmptySubtask(taskId) {
  const t = state.tasks.find(t => t.id === taskId);
  if (!t) return;
  t.subtasks = t.subtasks || [];
  // If last subtask is already empty, just focus it
  const last = t.subtasks[t.subtasks.length - 1];
  if (last && !last.title.trim()) {
    pendingFocusSubId = last.id;
    applyPendingFocus();
    return;
  }
  const newSub = { id: uid(), title: '', done: false };
  t.subtasks.push(newSub);
  t.updatedAt = Date.now();
  pendingFocusSubId = newSub.id;
  saveState();
  render();
}

function applyPendingFocus() {
  if (!pendingFocusSubId) return;
  const input = taskListEl.querySelector(`input.subtask-title[data-sub-id="${pendingFocusSubId}"]`);
  pendingFocusSubId = null;
  if (input) {
    input.focus();
    input.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

function updateSubtaskTitle(taskId, subId, title) {
  const t = state.tasks.find(t => t.id === taskId);
  if (!t) return;
  const s = (t.subtasks || []).find(s => s.id === subId);
  if (!s) return;
  const trimmed = title.trim();
  if (!trimmed) { deleteSubtask(taskId, subId); return; }
  s.title = trimmed;
  t.updatedAt = Date.now();
  saveState();
}

function toggleSubtaskDone(taskId, subId) {
  const t = state.tasks.find(t => t.id === taskId);
  if (!t) return;
  const s = (t.subtasks || []).find(s => s.id === subId);
  if (!s) return;
  s.done = !s.done;
  t.updatedAt = Date.now();
  saveState();
  render();
}

function deleteSubtask(taskId, subId) {
  const t = state.tasks.find(t => t.id === taskId);
  if (!t) return;
  t.subtasks = (t.subtasks || []).filter(s => s.id !== subId);
  t.updatedAt = Date.now();
  saveState();
  render();
}

// ===== Drag & drop reorder =====

let draggedTaskId = null;

function attachTaskDrag(el, task) {
  el.draggable = true;

  el.addEventListener('dragstart', e => {
    // Cancel drag if starting from an input — let text selection / editing happen.
    if (e.target.tagName === 'INPUT') {
      e.preventDefault();
      return;
    }
    draggedTaskId = task.id;
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', task.id); } catch {}
    el.classList.add('dragging');
  });

  el.addEventListener('dragend', () => {
    draggedTaskId = null;
    el.classList.remove('dragging');
    clearDropIndicators();
  });

  el.addEventListener('dragover', e => {
    if (!draggedTaskId || draggedTaskId === task.id) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const rect = el.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    clearDropIndicators();
    el.classList.add(e.clientY < midY ? 'drop-before' : 'drop-after');
  });

  el.addEventListener('dragleave', e => {
    if (!el.contains(e.relatedTarget)) {
      el.classList.remove('drop-before', 'drop-after');
    }
  });

  el.addEventListener('drop', e => {
    e.preventDefault();
    if (!draggedTaskId || draggedTaskId === task.id) return;
    const rect = el.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    const position = e.clientY < midY ? 'before' : 'after';
    moveTask(draggedTaskId, task.id, position);
    clearDropIndicators();
  });
}

function clearDropIndicators() {
  taskListEl.querySelectorAll('.task.drop-before, .task.drop-after').forEach(el => {
    el.classList.remove('drop-before', 'drop-after');
  });
}

function moveTask(sourceId, targetId, position) {
  const sIdx = state.tasks.findIndex(t => t.id === sourceId);
  if (sIdx === -1) return;
  const [task] = state.tasks.splice(sIdx, 1);
  let tIdx = state.tasks.findIndex(t => t.id === targetId);
  if (tIdx === -1) {
    state.tasks.splice(sIdx, 0, task);
    return;
  }
  if (position === 'after') tIdx += 1;
  state.tasks.splice(tIdx, 0, task);
  saveState();
  render();
}

// ===== Priority =====

function setTaskPriority(id, p) {
  const t = state.tasks.find(t => t.id === id);
  if (!t) return;
  t.priority = p || 0;
  t.updatedAt = Date.now();
  saveState();
  render();
}

let priorityPopover = null;
let priorityPopoverTaskId = null;

function openPriorityPopover(anchor, taskId) {
  if (priorityPopover && priorityPopoverTaskId === taskId) {
    closePriorityPopover();
    return;
  }
  closePriorityPopover();

  const task = state.tasks.find(t => t.id === taskId);
  if (!task) return;
  const current = task.priority || 0;

  const pop = document.createElement('div');
  pop.className = 'priority-popover';
  pop.innerHTML = `
    <button data-p="1" class="${current === 1 ? 'active' : ''}">
      <span class="swatch p1">${FLAG_SVG}</span>
      <span>Alta</span>
      <span class="label-tag">P1</span>
    </button>
    <button data-p="2" class="${current === 2 ? 'active' : ''}">
      <span class="swatch p2">${FLAG_SVG}</span>
      <span>Media</span>
      <span class="label-tag">P2</span>
    </button>
    <button data-p="3" class="${current === 3 ? 'active' : ''}">
      <span class="swatch p3">${FLAG_SVG}</span>
      <span>Bassa</span>
      <span class="label-tag">P3</span>
    </button>
    <button data-p="0" class="${current === 0 ? 'active' : ''}">
      <span class="swatch p0">${FLAG_SVG_OUTLINE}</span>
      <span>Nessuna</span>
    </button>
  `;
  pop.addEventListener('click', e => {
    const btn = e.target.closest('button[data-p]');
    if (!btn) return;
    const p = parseInt(btn.dataset.p, 10);
    setTaskPriority(taskId, p);
    closePriorityPopover();
  });

  document.body.appendChild(pop);
  priorityPopover = pop;
  priorityPopoverTaskId = taskId;

  // Position relative to anchor
  const r = anchor.getBoundingClientRect();
  const popW = 190;
  let left = r.right - popW;
  if (left < 8) left = 8;
  if (left + popW > window.innerWidth - 8) left = window.innerWidth - popW - 8;
  let top = r.bottom + 6;
  if (top + 200 > window.innerHeight) top = r.top - 200 - 6;
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';

  setTimeout(() => {
    document.addEventListener('click', onDocClickClosePriority, { once: true });
  }, 0);
}

function onDocClickClosePriority(e) {
  if (priorityPopover && !priorityPopover.contains(e.target)) closePriorityPopover();
}

function closePriorityPopover() {
  if (priorityPopover) {
    priorityPopover.remove();
    priorityPopover = null;
    priorityPopoverTaskId = null;
  }
  document.removeEventListener('click', onDocClickClosePriority);
}

window.addEventListener('resize', closePriorityPopover);
window.addEventListener('scroll', closePriorityPopover, true);

// ===== Trash =====

function openTrash() {
  state.viewingTrash = true;
  saveState();
  render();
}

function restoreFromTrash(id) {
  const idx = state.trash.findIndex(t => t.id === id);
  if (idx === -1) return;
  const [task] = state.trash.splice(idx, 1);
  delete task.deletedAt;
  // If original folder no longer exists, restore to first folder
  if (!state.folders.find(f => f.id === task.folderId)) {
    if (state.folders.length === 0) {
      const f = { id: uid(), name: 'Generale', createdAt: Date.now() };
      state.folders.push(f);
    }
    task.folderId = state.folders[0].id;
  }
  state.tasks.push(task);
  saveState();
  render();
  toast('Task ripristinato');
}

function purgeTask(id) {
  state.trash = state.trash.filter(t => t.id !== id);
  saveState();
  render();
}

// ===== Modal =====

const modalBackdrop = document.getElementById('modalBackdrop');
const modalTitle    = document.getElementById('modalTitle');
const modalMessage  = document.getElementById('modalMessage');
const modalInput    = document.getElementById('modalInput');
const modalCancel   = document.getElementById('modalCancel');
const modalConfirm  = document.getElementById('modalConfirm');

let modalResolver = null;

function showModal({ title, message, input = false, initialValue = '', placeholder = '', confirmText = 'Conferma', danger = false, onConfirm }) {
  modalTitle.textContent = title;
  modalMessage.textContent = message || '';
  modalMessage.style.display = message ? '' : 'none';
  modalInput.hidden = !input;
  if (input) {
    modalInput.value = initialValue;
    modalInput.placeholder = placeholder;
  }
  modalConfirm.textContent = confirmText;
  modalConfirm.classList.toggle('danger', !!danger);
  modalBackdrop.hidden = false;
  if (input) setTimeout(() => { modalInput.focus(); modalInput.select(); }, 50);
  else setTimeout(() => modalConfirm.focus(), 50);

  modalResolver = () => {
    const val = input ? modalInput.value : null;
    closeModal();
    onConfirm && onConfirm(val);
  };
}

function closeModal() {
  modalBackdrop.hidden = true;
  modalResolver = null;
}

modalCancel.addEventListener('click', closeModal);
modalConfirm.addEventListener('click', () => modalResolver && modalResolver());
modalBackdrop.addEventListener('click', e => {
  if (e.target === modalBackdrop) closeModal();
});
modalInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); modalResolver && modalResolver(); }
  if (e.key === 'Escape') { e.preventDefault(); closeModal(); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !modalBackdrop.hidden) closeModal();
});

// ===== Toast =====

const toastStack = document.getElementById('toastStack');

function toast(message, { actionLabel, onAction, duration = 3500 } = {}) {
  const el = document.createElement('div');
  el.className = 'toast';
  const text = document.createElement('span');
  text.textContent = message;
  el.appendChild(text);
  if (actionLabel) {
    const btn = document.createElement('button');
    btn.textContent = actionLabel;
    btn.addEventListener('click', () => {
      onAction && onAction();
      dismiss();
    });
    el.appendChild(btn);
  }
  toastStack.appendChild(el);
  const dismiss = () => {
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 200);
  };
  setTimeout(dismiss, duration);
}

// ===== Events =====

newFolderBtn.addEventListener('click', createFolder);
trashBtn.addEventListener('click', openTrash);
renameFolderBtn.addEventListener('click', () => {
  if (state.viewingTrash || !state.currentFolderId) return;
  beginRenameFolder(state.currentFolderId);
});
deleteFolderBtn.addEventListener('click', deleteCurrentFolder);

addTaskBtn.addEventListener('click', addTask);
newTaskInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); addTask(); }
});

searchInput.addEventListener('input', () => {
  searchQuery = searchInput.value;
  if (state.viewingTrash) return;
  renderContent();
});

// Sidebar toggle
const appEl = document.querySelector('.app');
const sidebarToggleClose = document.getElementById('sidebarToggleClose');
const sidebarToggleOpen = document.getElementById('sidebarToggleOpen');

function applySidebarState() {
  appEl.classList.toggle('sidebar-hidden', !!state.sidebarHidden);
}

function toggleSidebar() {
  state.sidebarHidden = !state.sidebarHidden;
  saveState();
  applySidebarState();
}

sidebarToggleClose && sidebarToggleClose.addEventListener('click', toggleSidebar);
sidebarToggleOpen && sidebarToggleOpen.addEventListener('click', toggleSidebar);

applySidebarState();

// Keyboard: ⌘N new task, ⌘⇧N new folder, ⌘\ toggle sidebar, ⌘/ search
document.addEventListener('keydown', e => {
  const meta = e.metaKey || e.ctrlKey;
  if (!meta) return;
  const key = e.key.toLowerCase();
  if (key === 'n' && !e.shiftKey) {
    if (!state.currentFolderId || state.viewingTrash) return;
    e.preventDefault();
    newTaskInput.focus();
  } else if (key === 'n' && e.shiftKey) {
    e.preventDefault();
    createFolder();
  } else if (e.key === '\\') {
    e.preventDefault();
    toggleSidebar();
  } else if (e.key === '/') {
    if (state.sidebarHidden) return;
    e.preventDefault();
    searchInput.focus();
  }
});

// ===== Theme =====

const themeToggleBtn = document.getElementById('themeToggleBtn');
const themeMediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

function currentTheme() {
  // Legacy 'auto' is resolved against the system; otherwise use explicit value.
  if (state.theme === 'light' || state.theme === 'dark') return state.theme;
  return themeMediaQuery.matches ? 'dark' : 'light';
}

function applyTheme() {
  document.documentElement.setAttribute('data-theme', currentTheme());
}

function toggleTheme() {
  state.theme = currentTheme() === 'dark' ? 'light' : 'dark';
  saveState();
  applyTheme();
}

themeToggleBtn && themeToggleBtn.addEventListener('click', toggleTheme);

themeMediaQuery.addEventListener('change', () => {
  // If the user never picked an explicit theme, follow the system.
  if (state.theme !== 'light' && state.theme !== 'dark') applyTheme();
});

applyTheme();

// ===== Menu bar inbox polling =====

const INBOX_URL = 'http://localhost:38731/pending';
const INBOX_POLL_INTERVAL = 4000;

function ensureInboxFolder() {
  let inbox = state.folders.find(f => f.name === 'Inbox');
  if (!inbox) {
    inbox = { id: uid(), name: 'Inbox', createdAt: Date.now(), pinned: true };
    state.folders.unshift(inbox);
    saveState();
  }
  return inbox;
}

async function pollInbox() {
  let items;
  try {
    const res = await fetch(INBOX_URL, { cache: 'no-store' });
    if (!res.ok) return;
    items = await res.json();
  } catch {
    return; // menu bar app not running — silent
  }
  if (!Array.isArray(items) || items.length === 0) return;

  const inbox = ensureInboxFolder();
  for (const item of items) {
    if (!item || typeof item.title !== 'string') continue;
    state.tasks.unshift({
      id: uid(),
      folderId: inbox.id,
      title: item.title,
      done: false,
      priority: Number(item.priority) || 0,
      subtasks: [],
      createdAt: Number(item.createdAt) || Date.now(),
      updatedAt: Date.now(),
    });
  }
  saveState();
  render();
  toast(items.length === 1
    ? `1 task aggiunto all'Inbox`
    : `${items.length} task aggiunti all'Inbox`);
}

// Poll on boot + every N seconds
pollInbox();
setInterval(pollInbox, INBOX_POLL_INTERVAL);
// Also poll on window focus
window.addEventListener('focus', pollInbox);

// ===== Initial render =====
render();
