const STATUSES = ['todo', 'in_progress', 'done'];
const STATUS_LABELS = {
  todo: 'To Do',
  in_progress: 'In Progress',
  done: 'Done',
};

const state = {
  tasks: [],
  editingId: null,
  filters: {
    search: '',
    priority: 'all',
    status: 'all',
  },
};

const els = {
  newTaskBtn: document.getElementById('new-task-btn'),
  clearCompletedBtn: document.getElementById('clear-completed-btn'),
  searchInput: document.getElementById('search-input'),
  priorityFilter: document.getElementById('priority-filter'),
  statusFilter: document.getElementById('status-filter'),
  statTotal: document.getElementById('stat-total'),
  statTodo: document.getElementById('stat-todo'),
  statInProgress: document.getElementById('stat-in-progress'),
  statRate: document.getElementById('stat-rate'),
  progressFill: document.getElementById('progress-fill'),
  dialog: document.getElementById('task-dialog'),
  dialogTitle: document.getElementById('dialog-title'),
  form: document.getElementById('task-form'),
  closeDialogBtn: document.getElementById('close-dialog-btn'),
  cancelDialogBtn: document.getElementById('cancel-dialog-btn'),
  fieldTitle: document.getElementById('field-title'),
  fieldDescription: document.getElementById('field-description'),
  fieldStatus: document.getElementById('field-status'),
  fieldPriority: document.getElementById('field-priority'),
  fieldDueDate: document.getElementById('field-due-date'),
  formError: document.getElementById('form-error'),
  toast: document.getElementById('toast'),
};

let toastTimer = null;

function showToast(message, isError = false) {
  clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.classList.toggle('toast-error', isError);
  els.toast.hidden = false;
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 3000);
}

async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers ?? {}) },
    ...options,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error ?? 'Request failed');
  }
  return data;
}

function buildFilterQuery() {
  const params = new URLSearchParams();
  if (state.filters.search.trim()) params.set('search', state.filters.search.trim());
  if (state.filters.priority !== 'all') params.set('priority', state.filters.priority);
  if (state.filters.status !== 'all') params.set('status', state.filters.status);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

async function refreshAll() {
  try {
    const [tasksData, statsData] = await Promise.all([
      apiRequest(`/api/tasks${buildFilterQuery()}`),
      apiRequest('/api/stats'),
    ]);
    state.tasks = tasksData.tasks;
    renderBoard();
    renderStats(statsData);
  } catch (err) {
    showToast(err.message, true);
  }
}

function renderStats(stats) {
  els.statTotal.textContent = String(stats.total);
  els.statTodo.textContent = String(stats.byStatus.todo);
  els.statInProgress.textContent = String(stats.byStatus.in_progress);
  els.statRate.textContent = `${stats.completionRate}%`;
  els.progressFill.style.width = `${stats.completionRate}%`;
}

function isOverdue(task) {
  if (!task.dueDate || task.status === 'done') return false;
  const today = new Date().toISOString().slice(0, 10);
  return task.dueDate < today;
}

function createTaskCard(task) {
  const card = document.createElement('article');
  card.className = 'task-card';
  card.dataset.id = String(task.id);

  const top = document.createElement('div');
  top.className = 'task-top';

  const title = document.createElement('h3');
  title.className = 'task-title';
  title.textContent = task.title;
  top.appendChild(title);
  card.appendChild(top);

  if (task.description) {
    const desc = document.createElement('p');
    desc.className = 'task-desc';
    desc.textContent = task.description;
    card.appendChild(desc);
  }

  const badges = document.createElement('div');
  badges.className = 'badge-row';

  const priorityBadge = document.createElement('span');
  priorityBadge.className = `badge priority-${task.priority}`;
  priorityBadge.textContent = `${task.priority} priority`;
  badges.appendChild(priorityBadge);

  if (task.dueDate) {
    const dueBadge = document.createElement('span');
    dueBadge.className = `badge due-badge${isOverdue(task) ? ' due-overdue' : ''}`;
    dueBadge.textContent = isOverdue(task) ? `Overdue: ${task.dueDate}` : `Due ${task.dueDate}`;
    badges.appendChild(dueBadge);
  }
  card.appendChild(badges);

  const actions = document.createElement('div');
  actions.className = 'task-actions';

  const statusSelect = document.createElement('select');
  statusSelect.className = 'status-select';
  statusSelect.setAttribute('aria-label', `Change status for ${task.title}`);
  for (const status of STATUSES) {
    const option = document.createElement('option');
    option.value = status;
    option.textContent = STATUS_LABELS[status];
    option.selected = task.status === status;
    statusSelect.appendChild(option);
  }
  statusSelect.addEventListener('change', async () => {
    await updateTaskStatus(task.id, statusSelect.value);
  });

  const btnGroup = document.createElement('div');
  btnGroup.className = 'card-btn-group';

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'mini-btn';
  editBtn.textContent = 'Edit';
  editBtn.addEventListener('click', () => openEditDialog(task));

  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'mini-btn mini-btn-danger';
  deleteBtn.textContent = 'Delete';
  deleteBtn.addEventListener('click', () => deleteTask(task.id));

  btnGroup.append(editBtn, deleteBtn);
  actions.append(statusSelect, btnGroup);
  card.appendChild(actions);

  return card;
}

function renderBoard() {
  const grouped = { todo: [], in_progress: [], done: [] };
  for (const task of state.tasks) {
    if (grouped[task.status]) grouped[task.status].push(task);
  }

  for (const status of STATUSES) {
    const listEl = document.getElementById(`list-${status}`);
    const countEl = document.getElementById(`count-${status}`);
    const items = grouped[status];

    countEl.textContent = String(items.length);
    listEl.replaceChildren();

    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = `No ${STATUS_LABELS[status].toLowerCase()} tasks`;
      listEl.appendChild(empty);
      continue;
    }

    for (const task of items) {
      listEl.appendChild(createTaskCard(task));
    }
  }
}

function openCreateDialog() {
  state.editingId = null;
  els.dialogTitle.textContent = 'New Task';
  els.form.reset();
  els.fieldStatus.value = 'todo';
  els.fieldPriority.value = 'medium';
  els.formError.hidden = true;
  els.dialog.showModal();
  els.fieldTitle.focus();
}

function openEditDialog(task) {
  state.editingId = task.id;
  els.dialogTitle.textContent = 'Edit Task';
  els.fieldTitle.value = task.title;
  els.fieldDescription.value = task.description ?? '';
  els.fieldStatus.value = task.status;
  els.fieldPriority.value = task.priority;
  els.fieldDueDate.value = task.dueDate ?? '';
  els.formError.hidden = true;
  els.dialog.showModal();
  els.fieldTitle.focus();
}

function closeDialog() {
  els.dialog.close();
}

async function updateTaskStatus(id, status) {
  try {
    await apiRequest(`/api/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    showToast(`Moved task to ${STATUS_LABELS[status]}`);
    await refreshAll();
  } catch (err) {
    showToast(err.message, true);
    await refreshAll();
  }
}

async function deleteTask(id) {
  try {
    await apiRequest(`/api/tasks/${id}`, { method: 'DELETE' });
    showToast('Task deleted');
    await refreshAll();
  } catch (err) {
    showToast(err.message, true);
  }
}

els.form.addEventListener('submit', async (event) => {
  event.preventDefault();
  els.formError.hidden = true;

  const payload = {
    title: els.fieldTitle.value.trim(),
    description: els.fieldDescription.value.trim(),
    status: els.fieldStatus.value,
    priority: els.fieldPriority.value,
    dueDate: els.fieldDueDate.value || null,
  };

  if (!payload.title) {
    els.formError.textContent = 'Please enter a task title.';
    els.formError.hidden = false;
    return;
  }

  try {
    if (state.editingId === null) {
      await apiRequest('/api/tasks', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      showToast('Task created');
    } else {
      await apiRequest(`/api/tasks/${state.editingId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      showToast('Task updated');
    }
    closeDialog();
    await refreshAll();
  } catch (err) {
    els.formError.textContent = err.message;
    els.formError.hidden = false;
  }
});

els.newTaskBtn.addEventListener('click', openCreateDialog);
els.closeDialogBtn.addEventListener('click', closeDialog);
els.cancelDialogBtn.addEventListener('click', closeDialog);

els.clearCompletedBtn.addEventListener('click', async () => {
  try {
    const result = await apiRequest('/api/tasks/completed', { method: 'DELETE' });
    showToast(
      result.deletedCount === 0
        ? 'No completed tasks to clear'
        : `Cleared ${result.deletedCount} completed task(s)`
    );
    await refreshAll();
  } catch (err) {
    showToast(err.message, true);
  }
});

let searchDebounce = null;
els.searchInput.addEventListener('input', () => {
  clearTimeout(searchDebounce);
  searchDebounce = setTimeout(() => {
    state.filters.search = els.searchInput.value;
    refreshAll();
  }, 180);
});

els.priorityFilter.addEventListener('change', () => {
  state.filters.priority = els.priorityFilter.value;
  refreshAll();
});

els.statusFilter.addEventListener('change', () => {
  state.filters.status = els.statusFilter.value;
  refreshAll();
});

refreshAll();
