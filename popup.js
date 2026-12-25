const listEl = document.getElementById('list');
const formEl = document.getElementById('add-form');
const inputEl = document.getElementById('add-input');
const msgEl = document.getElementById('form-msg');
const summaryEl = document.getElementById('summary');
const filterEl = document.getElementById('filter');
const searchEl = document.getElementById('search');
const clearFilterEl = document.getElementById('clear-filter');
const matchCountEl = document.getElementById('match-count');
const emptyEl = document.getElementById('empty');
const noResultsEl = document.getElementById('no-results');
const hideShortsToggle = document.getElementById('hide-shorts-toggle');
const hideReelsToggle = document.getElementById('hide-reels-toggle');
const showDebugToggle = document.getElementById('show-debug-toggle');

const AVATAR_COLORS = ['#e5484d', '#f76b15', '#d6a10b', '#30a46c', '#12a594', '#0090ff', '#3e63dd', '#8e4ec6', '#d6409f'];

// Built element by element: add-on stores flag innerHTML as unsafe.
function removeIcon() {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs) => {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  };
  const svg = el('svg', { viewBox: '0 0 24 24', width: '16', height: '16', 'aria-hidden': 'true' });
  svg.append(el('path', { d: 'M7 7l10 10M17 7L7 17', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round' }));
  return svg;
}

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

// Search ignores case, accents, spaces and punctuation ("mkbhd" finds
// "MKBHD", "marques" finds "Marques Brownlee"), and also looks at the
// @handle / channel address and the other names learned while browsing.
function matches(e, q) {
  if (!q) return true;
  const fields = [e.name, e.id.replace(/^name:/, ''), ...e.ids, ...e.names];
  return fields.some((f) => YCF.normalizeName(f).includes(q));
}

// The name with the searched text wrapped in <mark>, when it appears as
// typed; otherwise plain (it matched a handle or learned name instead).
function nameWithHighlight(name, raw) {
  const span = document.createElement('span');
  span.className = 'item-name';
  span.dir = 'auto';
  const i = raw ? name.toLowerCase().indexOf(raw.toLowerCase()) : -1;
  if (i < 0) {
    span.textContent = name;
    return span;
  }
  const mark = document.createElement('mark');
  mark.textContent = name.slice(i, i + raw.length);
  span.append(name.slice(0, i), mark, name.slice(i + raw.length));
  return span;
}

function render() {
  const n = entries.length;
  summaryEl.textContent = n === 0 ? 'No creators blocked' : `${n} creator${n === 1 ? '' : 's'} blocked`;
  emptyEl.hidden = n > 0;
  searchEl.hidden = n === 0;

  const raw = n === 0 ? '' : filterEl.value.trim();
  const q = YCF.normalizeName(raw);
  clearFilterEl.hidden = !filterEl.value;
  const shown = entries
    .filter((e) => matches(e, q))
    .sort((a, b) => b.added - a.added || a.name.localeCompare(b.name));
  matchCountEl.textContent = q && n > 0 ? `${shown.length} of ${n}` : '';
  noResultsEl.hidden = n === 0 || shown.length > 0;
  noResultsEl.textContent = `No blocked channels match “${raw}”.`;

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
      const name = nameWithHighlight(e.name, raw);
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
      btn.append(removeIcon());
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
filterEl.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && filterEl.value) {
    // Clear the search instead of closing the popup.
    e.preventDefault();
    filterEl.value = '';
    render();
  }
});
clearFilterEl.addEventListener('click', () => {
  filterEl.value = '';
  render();
  filterEl.focus();
});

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
