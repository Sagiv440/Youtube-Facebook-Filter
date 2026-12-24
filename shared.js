// Storage and parsing helpers shared by the content script and the popup.
//
// Each blocked creator is stored under its own chrome.storage.sync key
// ("bc:<id>"). Older versions kept every creator in one "blockedChannels"
// array, but sync storage caps a single key at 8 KB, so after ~100 creators
// new blocks silently failed to save. getAll() migrates the old format.
//
// An entry looks like: { name, added, ids: [...], names: [...] }
// - the key's <id> is the channel path it was blocked by ("/@mkbhd",
//   "/channel/uc...") or "name:<normalized name>" for name-only blocks;
// - ids / names are aliases learned while browsing, because YouTube links
//   the same channel by handle in one place and by /channel/UC... in
//   another, and some cards show only the channel's display name.
// eslint-disable-next-line no-var
var YCF = (() => {
  const PREFIX = 'bc:';
  const MAX_ALIASES = 6;
  const DEFAULT_SETTINGS = { hideShorts: true, hideReels: true, showDebug: false };

  // Letters and digits in any script. The old version kept only a-z0-9, so
  // names written in e.g. Hebrew, Arabic or Japanese normalized to "" and
  // could never be matched.
  function normalizeName(str) {
    return (str || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  }

  // "/@MKBHD/videos", "https://www.youtube.com/channel/UC123?x=1" ->
  // "/@mkbhd", "/channel/uc123". Non-channel links return null.
  function normalizeId(href) {
    if (!href) return null;
    let path;
    try {
      path = decodeURIComponent(new URL(href, 'https://www.youtube.com').pathname);
    } catch {
      return null;
    }
    const m = path.match(/^\/(@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)/i);
    return m ? '/' + m[1].toLowerCase() : null;
  }

  function nameId(name) {
    const n = normalizeName(name);
    return n ? 'name:' + n : null;
  }

  // Popup input: "@handle", a channel URL or path, or a plain display name.
  function parseInput(raw) {
    const value = (raw || '').trim();
    if (!value) return null;
    if (/^(https?:\/\/|www\.|youtube\.com|m\.youtube\.com)/i.test(value) || value.startsWith('/')) {
      const url = /^https?:\/\//i.test(value) || value.startsWith('/') ? value : 'https://' + value;
      const id = normalizeId(url);
      if (!id) return null;
      return { id, name: id.replace(/^\/(channel\/|c\/|user\/)?/, '') };
    }
    if (value.startsWith('@')) {
      const id = normalizeId('/' + value.split(/\s/)[0]);
      return id ? { id, name: value.split(/\s/)[0] } : null;
    }
    // A channel's handle often doesn't match its display name ("Marques
    // Brownlee" is "@mkbhd"), so match plain names against the name shown
    // on each video rather than guessing a handle.
    const id = nameId(value);
    return id ? { id, name: value } : null;
  }

  function toEntry(key, v) {
    const id = key.slice(PREFIX.length);
    return {
      id,
      name: (v && v.name) || id,
      added: (v && v.added) || 0,
      ids: (v && Array.isArray(v.ids) && v.ids) || [],
      names: (v && Array.isArray(v.names) && v.names) || []
    };
  }

  async function migrate(list) {
    const items = {};
    for (const c of list) {
      if (c && typeof c.id === 'string' && c.id) {
        items[PREFIX + c.id] = { name: c.name || c.id, added: 0 };
      }
    }
    if (Object.keys(items).length) await chrome.storage.sync.set(items);
    await chrome.storage.sync.remove('blockedChannels');
  }

  async function getAll() {
    let data = await chrome.storage.sync.get(null);
    if (Array.isArray(data.blockedChannels)) {
      await migrate(data.blockedChannels);
      data = await chrome.storage.sync.get(null);
    }
    const entries = Object.keys(data)
      .filter((k) => k.startsWith(PREFIX))
      .map((k) => toEntry(k, data[k]));
    const settings = { ...DEFAULT_SETTINGS };
    for (const k of Object.keys(DEFAULT_SETTINGS)) {
      if (k in data) settings[k] = data[k];
    }
    return { entries, settings };
  }

  /** @returns {Promise<boolean>} false if it was already blocked */
  async function block(id, name) {
    const key = PREFIX + id;
    const cur = await chrome.storage.sync.get(key);
    if (cur[key]) return false;
    await chrome.storage.sync.set({ [key]: { name: name || id, added: Date.now() } });
    return true;
  }

  async function unblock(id) {
    await chrome.storage.sync.remove(PREFIX + id);
  }

  async function addAlias(entryId, { id, name }) {
    const key = PREFIX + entryId;
    const cur = (await chrome.storage.sync.get(key))[key];
    if (!cur) return;
    const ids = Array.isArray(cur.ids) ? cur.ids : [];
    const names = Array.isArray(cur.names) ? cur.names : [];
    let changed = false;
    if (id && id !== entryId && !ids.includes(id) && ids.length < MAX_ALIASES) {
      ids.push(id);
      changed = true;
    }
    const n = normalizeName(name);
    if (n && !names.includes(n) && names.length < MAX_ALIASES) {
      names.push(n);
      changed = true;
    }
    if (changed) await chrome.storage.sync.set({ [key]: { ...cur, ids, names } });
  }

  function isEntryKey(key) {
    return key.startsWith(PREFIX);
  }

  return {
    DEFAULT_SETTINGS,
    normalizeName,
    normalizeId,
    nameId,
    parseInput,
    getAll,
    block,
    unblock,
    addAlias,
    isEntryKey
  };
})();
