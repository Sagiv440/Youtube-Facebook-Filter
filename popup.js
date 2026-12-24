const listEl = document.getElementById('list');
const formEl = document.getElementById('add-form');
const inputEl = document.getElementById('add-input');
const msgEl = document.getElementById('form-msg');
const summaryEl = document.getElementById('summary');
const filterEl = document.getElementById('filter');
const emptyEl = document.getElementById('empty');
const noResultsEl = document.getElementById('no-results');
const hideShortsToggle = document.getElementById('hide-shorts-toggle');
const hideReelsToggle = document.getElementById('hide-reels-toggle');
const showDebugToggle = document.getElementById('show-debug-toggle');

const AVATAR_COLORS = ['#e5484d', '#f76b15', '#d6a10b', '#30a46c', '#12a594', '#0090ff', '#3e63dd', '#8e4ec6', '#d6409f'];
const REMOVE_ICON =
  '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">' +
  '<path d="M7 7l10 10M17 7L7 17" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

let entries = [];

function colorFor(str) {
  let h = 0;
  for (const ch of str) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

function subtitleFor(e) {
  if (e.id.startsWith('name:')) return 'Matched by name';
  if (e.id.startsWith('/@')) return e.id.slice(1);
  return e.id.replace(/^\//, '');
}

function showMessage(text, kind = '') {
  msgEl.textContent = text;
  msgEl.className = 'form-msg' + (kind ? ' ' + kind : '');
}

function render() {
  const n = entries.length;
  summaryEl.textContent = n === 0 ? 'No creators blocked' : `${n} creator${n === 1 ? '' : 's'} blocked`;
  emptyEl.hidden = n > 0;
  filterEl.hidden = n < 6;

  const q = filterEl.hidden ? '' : filterEl.value.trim().toLowerCase();
  const shown = entries
    .filter((e) => !q || e.name.toLowerCase().includes(q) || e.id.includes(q))
    .sort((a, b) => b.added - a.added || a.name.localeCompare(b.name));
  noResultsEl.hidden = n === 0 || shown.length > 0;

  listEl.replaceChildren(
    ...shown.map((e) => {
      const li = document.createElement('li');
      li.className = 'item';

      const avatar = document.createElement('span');
      avatar.className = 'avatar';
      avatar.style.background = colorFor(e.id);
      avatar.textContent = [...e.name.replace(/^@/, '')][0] || '?';

      const text = document.createElement('span');
      text.className = 'item-text';
      const name = document.createElement('span');
      name.className = 'item-name';
      name.dir = 'auto';
      name.textContent = e.name;
      const sub = document.createElement('span');
      sub.className = 'item-sub';
      sub.dir = 'ltr';
      sub.textContent = subtitleFor(e);
      text.append(name, sub);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'remove-btn';
      btn.title = `Unblock ${e.name}`;
      btn.setAttribute('aria-label', `Unblock ${e.name}`);
      btn.innerHTML = REMOVE_ICON;
      btn.addEventListener('click', async () => {
        await YCF.unblock(e.id);
        showMessage(`Unblocked ${e.name}.`);
      });

      li.append(avatar, text, btn);
      return li;
    })
  );
}

async function load() {
  const { entries: list, settings } = await YCF.getAll();
  entries = list;
  hideShortsToggle.checked = settings.hideShorts;
  hideReelsToggle.checked = settings.hideReels;
  showDebugToggle.checked = settings.showDebug;
  render();
}

formEl.addEventListener('submit', async (e) => {
  e.preventDefault();
  const info = YCF.parseInput(inputEl.value);
  if (!info) {
    showMessage('Enter a creator name, an @handle or a channel link.', 'error');
    return;
  }
  try {
    const added = await YCF.block(info.id, info.name);
    showMessage(added ? `Blocked ${info.name}.` : `${info.name} is already blocked.`, added ? 'ok' : '');
    inputEl.value = '';
  } catch (err) {
    showMessage(`Couldn't save: ${err.message}`, 'error');
  }
});

filterEl.addEventListener('input', render);

hideShortsToggle.addEventListener('change', () => {
  chrome.storage.sync.set({ hideShorts: hideShortsToggle.checked });
});

hideReelsToggle.addEventListener('change', () => {
  chrome.storage.sync.set({ hideReels: hideReelsToggle.checked });
});

showDebugToggle.addEventListener('change', () => {
  chrome.storage.sync.set({ showDebug: showDebugToggle.checked });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync') load();
});

load();
