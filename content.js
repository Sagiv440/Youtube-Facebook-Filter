// Hides YouTube feed items from blocked creators (and, optionally, all
// Shorts), and adds a "block" button to each video card. Uses YCF from
// shared.js, which the manifest loads first.
(() => {
  const HIDE_ATTR = 'data-ycf-hidden';
  const BTN_CLASS = 'ycf-block-btn';

  // Every kind of video card YouTube currently renders. The newer
  // "*-view-model" lockups replaced most ytd-*-renderer cards in 2025, but
  // both still appear depending on page and rollout, so match all of them.
  // A card nested inside another matched card (e.g. yt-lockup-view-model
  // inside ytd-rich-item-renderer on the home feed) is handled through its
  // outermost card, so the whole grid cell is hidden, not just its inside.
  const CARD_SELECTOR = [
    'ytd-rich-item-renderer',
    'ytd-video-renderer',
    'ytd-compact-video-renderer',
    'ytd-grid-video-renderer',
    'ytd-playlist-video-renderer',
    'ytd-reel-item-renderer',
    'yt-lockup-view-model',
    'ytm-shorts-lockup-view-model-v2',
    'ytm-shorts-lockup-view-model'
  ].join(',');

  // Where a card names its channel, most specific first. These are tried
  // one by one (a single comma-joined selector would return whichever comes
  // first in the page, not the most reliable one).
  const CHANNEL_LINK_SELECTORS = [
    'ytd-channel-name a',
    '#channel-name a',
    '.yt-content-metadata-view-model__metadata-row a',
    'yt-content-metadata-view-model a'
  ];
  // Any link to a channel, e.g. the avatar, when there's no name link.
  const ANY_CHANNEL_LINK = 'a[href^="/@"], a[href^="/channel/"], a[href^="/c/"], a[href^="/user/"]';
  // Cards with no channel link at all, such as the watch-page sidebar,
  // still show the channel name as plain text.
  const CHANNEL_TEXT_SELECTORS = [
    'ytd-channel-name #text',
    '#channel-name #text',
    '.yt-content-metadata-view-model__metadata-row:first-child .yt-core-attributed-string'
  ];

  const SHORTS_LINK = 'a[href^="/shorts/"]';
  const SHORTS_CARD_TAGS = new Set([
    'ytd-reel-item-renderer',
    'ytm-shorts-lockup-view-model',
    'ytm-shorts-lockup-view-model-v2'
  ]);
  // Shelves that may hold Shorts; one is hidden only if it really does.
  const SHELF_SELECTOR =
    'ytd-rich-section-renderer, ytd-rich-shelf-renderer, ytd-reel-shelf-renderer, grid-shelf-view-model';
  const SHORTS_NAV_SELECTOR = 'ytd-guide-entry-renderer, ytd-mini-guide-entry-renderer';
  const SHORTS_NAV_LINK = 'a[href="/shorts"], a[href="/shorts/"], a[href^="/shorts?"], a#endpoint[title="Shorts"]';
  const SHORTS_TAB_SELECTOR = 'yt-tab-shape[tab-title="Shorts"]';

  let settings = { ...YCF.DEFAULT_SETTINGS };
  /** channel path or alias -> entry id */
  let idIndex = new Map();
  /** normalized display name or alias -> entry id */
  let nameIndex = new Map();
  let entryNames = new Map();
  /** aliases already being saved, so a scan doesn't write them twice */
  const learning = new Set();

  function setEntries(entries) {
    idIndex = new Map();
    nameIndex = new Map();
    entryNames = new Map();
    for (const e of entries) {
      entryNames.set(e.id, e.name);
      if (e.id.startsWith('name:')) {
        nameIndex.set(e.id.slice(5), e.id);
      } else {
        idIndex.set(e.id, e.id);
      }
      for (const id of e.ids) idIndex.set(id, e.id);
      const n = YCF.normalizeName(e.name);
      if (n) nameIndex.set(n, e.id);
      for (const alias of e.names) nameIndex.set(alias, e.id);
    }
  }

  function textOf(el) {
    return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
  }

  function getChannelInfo(card) {
    let id = null;
    let name = '';
    for (const sel of CHANNEL_LINK_SELECTORS) {
      const a = card.querySelector(sel);
      const linkId = a && YCF.normalizeId(a.getAttribute('href'));
      if (linkId) {
        id = linkId;
        name = textOf(a);
        break;
      }
    }
    if (!id) {
      for (const a of card.querySelectorAll(ANY_CHANNEL_LINK)) {
        id = YCF.normalizeId(a.getAttribute('href'));
        if (id) break;
      }
    }
    // Shorts lockups show view counts where other cards show the channel,
    // so don't read a "name" from their metadata.
    if (!name && !SHORTS_CARD_TAGS.has(card.localName)) {
      for (const sel of CHANNEL_TEXT_SELECTORS) {
        name = textOf(card.querySelector(sel));
        if (name) break;
      }
    }
    if (!id && !name) return null;
    return { id, name };
  }

  // Returns the blocked entry's id, or null. When a card matches, any form
  // of the channel's identity not seen before (its /channel/UC... path, its
  // display name) is saved on the entry, so cards that show only that form
  // get hidden too.
  function matchBlocked(info) {
    if (!info) return null;
    const norm = YCF.normalizeName(info.name);
    const entryId = (info.id && idIndex.get(info.id)) || (norm && nameIndex.get(norm)) || null;
    if (!entryId) return null;
    const newId = info.id && !idIndex.has(info.id) ? info.id : null;
    const newName = norm && !nameIndex.has(norm) ? info.name : null;
    if (newId || newName) {
      const key = `${entryId}|${newId}|${newName}`;
      if (!learning.has(key)) {
        learning.add(key);
        YCF.addAlias(entryId, { id: newId, name: newName }).catch(() => learning.delete(key));
      }
    }
    return entryId;
  }

  function isShort(card) {
    return SHORTS_CARD_TAGS.has(card.localName) || !!card.querySelector(SHORTS_LINK);
  }

  function setHidden(el, hidden) {
    if (hidden) el.setAttribute(HIDE_ATTR, '1');
    else el.removeAttribute(HIDE_ATTR);
  }

  // Outermost cards only.
  function getCards() {
    return [...document.querySelectorAll(CARD_SELECTOR)].filter(
      (c) => !c.parentElement || !c.parentElement.closest(CARD_SELECTOR)
    );
  }

  const BLOCK_ICON =
    '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/>' +
    '<path d="M6 6l12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

  function ensureButton(card, info) {
    let btn = card.querySelector(`:scope > .${BTN_CLASS}`);
    if (!info) {
      if (btn) btn.remove();
      return;
    }
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = BTN_CLASS;
      btn.innerHTML = BLOCK_ICON + '<span class="ycf-block-label">Block channel</span>';
      btn.addEventListener('click', onBlockClick, true);
      card.appendChild(btn);
    }
    // Cards are recycled as you scroll and navigate, so the label is
    // refreshed on every scan; the click handler reads the card afresh.
    const label = `Block ${info.name || info.id}`;
    if (btn.title !== label) {
      btn.title = label;
      btn.setAttribute('aria-label', label);
    }
  }

  function onBlockClick(e) {
    e.preventDefault();
    e.stopPropagation();
    const card = e.currentTarget.parentElement;
    const info = card && getChannelInfo(card);
    if (!info) return;
    const id = info.id || YCF.nameId(info.name);
    const name = info.name || info.id.replace(/^\/(channel\/|c\/|user\/)?/, '');
    if (!id) return;
    setHidden(card, true);
    YCF.block(id, name)
      .then(() => showToast(name, id))
      .catch((err) => {
        setHidden(card, false);
        console.error('YCF: could not save block', err);
      });
  }

  let toastEl = null;
  let toastTimer = null;
  function showToast(name, id) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'ycf-toast';
      toastEl.setAttribute('role', 'status');
      document.body.appendChild(toastEl);
    }
    toastEl.replaceChildren();
    const msg = document.createElement('span');
    msg.textContent = `Blocked ${name}`;
    msg.dir = 'auto';
    const undo = document.createElement('button');
    undo.type = 'button';
    undo.textContent = 'Undo';
    undo.addEventListener('click', () => {
      YCF.unblock(id);
      toastEl.classList.remove('ycf-toast--show');
    });
    toastEl.append(msg, undo);
    // Restart the enter transition.
    toastEl.classList.remove('ycf-toast--show');
    void toastEl.offsetWidth;
    toastEl.classList.add('ycf-toast--show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('ycf-toast--show'), 5000);
  }

  function redirectShortsPage() {
    if (!settings.hideShorts) return;
    const m = location.pathname.match(/^\/shorts\/([\w-]+)/);
    if (m) location.replace(`/watch?v=${m[1]}`);
  }

  let stats = { cards: 0, identified: 0, hidden: 0 };

  function scan() {
    if (!chrome.runtime || !chrome.runtime.id) {
      // The extension was reloaded or removed; this copy is orphaned.
      observer.disconnect();
      return;
    }
    redirectShortsPage();
    const hideShorts = settings.hideShorts;

    document.querySelectorAll(SHELF_SELECTOR).forEach((shelf) => {
      const hasShorts =
        !!shelf.querySelector(SHORTS_LINK) ||
        !!shelf.querySelector('ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2') ||
        shelf.hasAttribute('is-shorts');
      setHidden(shelf, hideShorts && hasShorts);
    });
    document.querySelectorAll(SHORTS_NAV_SELECTOR).forEach((entry) => {
      setHidden(entry, hideShorts && !!entry.querySelector(SHORTS_NAV_LINK));
    });
    document.querySelectorAll(SHORTS_TAB_SELECTOR).forEach((tab) => setHidden(tab, hideShorts));

    const cards = getCards();
    let identified = 0;
    let hidden = 0;
    for (const card of cards) {
      try {
        const info = getChannelInfo(card);
        if (info) identified++;
        ensureButton(card, info);
        const hide = (hideShorts && isShort(card)) || !!matchBlocked(info);
        setHidden(card, hide);
        if (hide) hidden++;
      } catch (err) {
        console.error('YCF: card filtering failed', err, card);
      }
    }
    stats = { cards: cards.length, identified, hidden };
    updateDebugHud();
  }

  let debugEl = null;
  function updateDebugHud() {
    if (!settings.showDebug) {
      if (debugEl) debugEl.remove();
      debugEl = null;
      return;
    }
    if (!debugEl) {
      debugEl = document.createElement('div');
      debugEl.className = 'ycf-debug';
      document.documentElement.appendChild(debugEl);
    }
    const text =
      `Creator Filter\n` +
      `cards on page   ${stats.cards}\n` +
      `with channel    ${stats.identified}\n` +
      `hidden          ${stats.hidden}\n` +
      `blocked rules   ${entryNames.size}\n` +
      `hide Shorts     ${settings.hideShorts ? 'on' : 'off'}`;
    if (debugEl.textContent !== text) debugEl.textContent = text;
  }

  let scanTimer = null;
  function scheduleScan() {
    if (scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      scan();
    }, 200);
  }

  function isOwnButton(node) {
    return node.nodeType === 1 && node.classList.contains(BTN_CLASS);
  }

  // Ignore changes that can't add cards: the player updates its text (time,
  // captions) constantly while a video plays, and this script's own button,
  // toast and debug overlay would otherwise retrigger a scan forever.
  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      const t = m.target;
      if (t.closest && t.closest('#movie_player, .ycf-debug, .ycf-toast')) continue;
      if (!m.removedNodes.length && [...m.addedNodes].every(isOwnButton)) continue;
      scheduleScan();
      return;
    }
  });

  async function reload() {
    try {
      const { entries, settings: s } = await YCF.getAll();
      setEntries(entries);
      settings = s;
    } catch (err) {
      console.error('YCF: could not load settings', err);
    }
    scan();
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    if (Object.keys(changes).some((k) => YCF.isEntryKey(k) || k in YCF.DEFAULT_SETTINGS)) {
      reload();
    }
  });

  observer.observe(document.documentElement, { childList: true, subtree: true });
  // YouTube is a single-page app; this fires on client-side navigation.
  document.addEventListener('yt-navigate-finish', scheduleScan);
  reload();
})();
