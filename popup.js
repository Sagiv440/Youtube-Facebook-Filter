const listEl = document.getElementById('list');
const formEl = document.getElementById('add-form');
const inputEl = document.getElementById('add-input');
const emptyState = document.getElementById('empty-state');
const hideShortsToggle = document.getElementById('hide-shorts-toggle');
const showDebugToggle = document.getElementById('show-debug-toggle');

function normalizeName(str) {
  return str.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function normalizeInput(raw) {
  const value = raw.trim();
  if (!value) return null;

  if (/^https?:\/\//i.test(value)) {
    let id;
    try {
      id = new URL(value).pathname.replace(/\/+$/, '');
    } catch {
      return null;
    }
    if (!id) return null;
    return { id: id.toLowerCase(), name: id.replace(/^\/(@|channel\/|c\/)/, '') };
  }

  if (value.startsWith('/')) {
    const id = value.replace(/\/+$/, '');
    if (!id) return null;
    return { id: id.toLowerCase(), name: id.replace(/^\/(@|channel\/|c\/)/, '') };
  }

  if (value.startsWith('@')) {
    return { id: ('/' + value).toLowerCase(), name: value.slice(1) };
  }

  // Plain creator name (no @handle or URL given): a channel's real handle
  // often doesn't match its display name (e.g. "Marques Brownlee" is
  // "@mkbhd"), so match by the name shown on each video instead of guessing
  // a handle from it.
  return { id: 'name:' + normalizeName(value), name: value };
}

function render(list) {
  listEl.innerHTML = '';
  emptyState.style.display = list.length ? 'none' : 'block';
  list
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .forEach((c) => {
      const li = document.createElement('li');

      const span = document.createElement('span');
      span.textContent = c.name;

      const btn = document.createElement('button');
      btn.textContent = 'Remove';
      btn.className = 'remove-btn';
      btn.addEventListener('click', () => removeChannel(c.id));

      li.appendChild(span);
      li.appendChild(btn);
      listEl.appendChild(li);
    });
}

function load() {
  chrome.storage.sync.get({ blockedChannels: [] }, (data) => render(data.blockedChannels));
}

function loadSettings() {
  chrome.storage.sync.get({ hideShorts: true, showDebug: false }, (data) => {
    hideShortsToggle.checked = data.hideShorts;
    showDebugToggle.checked = data.showDebug;
  });
}

hideShortsToggle.addEventListener('change', () => {
  chrome.storage.sync.set({ hideShorts: hideShortsToggle.checked });
});

showDebugToggle.addEventListener('change', () => {
  chrome.storage.sync.set({ showDebug: showDebugToggle.checked });
});

function removeChannel(id) {
  chrome.storage.sync.get({ blockedChannels: [] }, (data) => {
    const updated = data.blockedChannels.filter((c) => c.id !== id);
    chrome.storage.sync.set({ blockedChannels: updated }, load);
  });
}

formEl.addEventListener('submit', (e) => {
  e.preventDefault();
  const info = normalizeInput(inputEl.value);
  if (!info) return;

  chrome.storage.sync.get({ blockedChannels: [] }, (data) => {
    const list = data.blockedChannels;
    if (!list.some((c) => c.id === info.id)) {
      list.push(info);
      chrome.storage.sync.set({ blockedChannels: list }, load);
    }
    inputEl.value = '';
  });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync') return;
  if (changes.blockedChannels) render(changes.blockedChannels.newValue);
  if (changes.hideShorts) hideShortsToggle.checked = changes.hideShorts.newValue;
  if (changes.showDebug) showDebugToggle.checked = changes.showDebug.newValue;
});

load();
loadSettings();
