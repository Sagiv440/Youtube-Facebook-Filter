// Hides YouTube feed items from blocked creators (and, optionally, all
// Shorts), and shows a "block" button on the video under the pointer.
// Uses YCF from shared.js, which the manifest loads first.
(() => {
  const HIDE_ATTR = 'data-ycf-hidden';
  const BTN_CLASS = 'ycf-block-btn';
  // The mobile site: its own page elements, and touch instead of hover.
  const IS_MOBILE = location.hostname === 'm.youtube.com';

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
    'ytm-shorts-lockup-view-model',
    // Mobile site.
    'ytm-rich-item-renderer',
    'ytm-video-with-context-renderer',
    'ytm-compact-video-renderer',
    'ytm-playlist-video-renderer'
  ].join(',');

  // Where a card names its channel, most specific first. These are tried
  // one by one (a single comma-joined selector would return whichever comes
  // first in the page, not the most reliable one).
  const CHANNEL_LINK_SELECTORS = [
    'ytd-channel-name a',
    '#channel-name a',
    'yt-content-metadata-view-model a'
  ];
  // Any link to a channel, e.g. the avatar, when there's no name link.
  const ANY_CHANNEL_LINK = 'a[href^="/@"], a[href^="/channel/"], a[href^="/c/"], a[href^="/user/"]';
  // Cards with no channel link at all, such as the watch-page sidebar,
  // still show the channel name as plain text.
  const CHANNEL_TEXT_SELECTORS = [
    'ytd-channel-name #text',
    '#channel-name #text',
    // Newer cards: the first metadata line under the title is the channel.
    // Matched by position, because YouTube renamed these classes in 2026
    // (e.g. "yt-content-metadata-view-model__metadata-row" became
    // "ytContentMetadataViewModelMetadataRow") and may again.
    'yt-content-metadata-view-model > :first-child a',
    'yt-content-metadata-view-model > :first-child span[role="text"]',
    'yt-content-metadata-view-model > :first-child',
    // Mobile site: "Channel • 3M views • 2 days ago".
    '.ytmBadgeAndBylineRendererItemByline'
  ];

  const SHORTS_LINK = 'a[href^="/shorts/"]';
  const SHORTS_CARD_TAGS = new Set([
    'ytd-reel-item-renderer',
    'ytm-shorts-lockup-view-model',
    'ytm-shorts-lockup-view-model-v2'
  ]);
  // Shelves that may hold Shorts; one is hidden only if it really does.
  const SHELF_SELECTOR =
    'ytd-rich-section-renderer, ytd-rich-shelf-renderer, ytd-reel-shelf-renderer, grid-shelf-view-model, ' +
    'ytm-rich-section-renderer, ytm-reel-shelf-renderer';
  const SHORTS_NAV_SELECTOR = 
    'ytd-guide-entry-renderer, ytd-mini-guide-entry-renderer, ytm-pivot-bar-item-renderer';
  const SHORTS_NAV_LINK = 'a[href="/shorts"], a[href="/shorts/"], a[href^="/shorts?"], a#endpoint[title="Shorts"], .pivot-shorts';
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

  // Built element by element: YouTube enforces Trusted Types, which blocks
  // assigning HTML strings (innerHTML) in the page.
  function blockIcon() {
    const NS = 'http://www.w3.org/2000/svg';
    const el = (tag, attrs) => {
      const node = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
      return node;
    };
    const svg = el('svg', { viewBox: '0 0 24 24', width: '16', height: '16', 'aria-hidden': 'true' });
    svg.append(
      el('circle', { cx: '12', cy: '12', r: '8.5', fill: 'none', stroke: 'currentColor', 'stroke-width': '2' }),
      el('path', { d: 'M6 6l12 12', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round' })
    );
    return svg;
  }

  // --- The round "block channel" button ---
  //
  // One shared button floats above the whole page and moves onto whichever
  // video the pointer is over. (Earlier versions gave every card its own
  // button, which vanished as soon as YouTube's hover preview opened: the
  // preview is a separate layer laid over the thumbnail, so the card stopped
  // counting as hovered, and the layer could also cover the button.)

  // YouTube's hover preview and the players it uses. While the pointer is
  // on one of these, it's still on the video the preview belongs to.
  const PREVIEW_SELECTOR = 'ytd-video-preview, #video-preview, #inline-preview-player, ytd-moving-thumbnail-renderer';
  // The thumbnail inside a card, where the button is placed.
  const THUMB_SELECTOR = [
    'ytd-thumbnail',
    'yt-thumbnail-view-model',
    '.yt-lockup-view-model__content-image',
    'a#thumbnail',
    'a[href^="/watch"]',
    'a[href^="/shorts/"]'
  ].join(',');
  const BTN_INSET = 8;
  const BTN_SIZE = 30;
  // YouTube's fixed top bar, and the row of topic chips that sticks under
  // it on some pages.
  const HEADER_SELECTOR = '#masthead-container, ytd-masthead, #chips-wrapper';

  function headerBottom() {
    let bottom = 0;
    for (const el of document.querySelectorAll(HEADER_SELECTOR)) {
      const r = el.getBoundingClientRect();
      // Only bars stacked at the top of the window: the top bar, then a
      // chip row starting where the bar ends (the page lists them in that
      // order). A chip row further down the page scrolls like content.
      if (r.height > 0 && r.top <= bottom + 1 && r.bottom > bottom && r.bottom < 220) bottom = r.bottom;
    }
    return bottom;
  }

  let floatBtn = null;
  let hoverCard = null;

  function getFloatBtn() {
    if (!floatBtn) {
      floatBtn = document.createElement('button');
      floatBtn.type = 'button';
      floatBtn.className = BTN_CLASS;
      const text = document.createElement('span');
      text.className = 'ycf-block-label';
      text.textContent = 'Block channel';
      floatBtn.append(blockIcon(), text);
      floatBtn.addEventListener('click', onBlockClick);
      // Keep YouTube from treating the press as a click on the video.
      for (const type of ['pointerdown', 'mousedown', 'mouseup']) {
        floatBtn.addEventListener(type, (e) => e.stopPropagation());
      }
    }
    if (!floatBtn.isConnected) document.body.appendChild(floatBtn);
    return floatBtn;
  }

  function outerCard(el) {
    let card = el.closest(CARD_SELECTOR);
    let up;
    while (card && card.parentElement && (up = card.parentElement.closest(CARD_SELECTOR))) card = up;
    return card;
  }

  function setHoverCard(card) {
    if (card && (card.getAttribute(HIDE_ATTR) === '1' || !getChannelInfo(card))) card = null;
    if (card === hoverCard) return;
    hoverCard = card;
    placeFloatBtn();
  }

  function placeFloatBtn() {
    const btn = getFloatBtn();
    if (!hoverCard || !hoverCard.isConnected || hoverCard.getAttribute(HIDE_ATTR) === '1') {
      hoverCard = null;
      btn.classList.remove('ycf-block-btn--show');
      return;
    }
    const thumb = hoverCard.querySelector(THUMB_SELECTOR);
    let r = (thumb || hoverCard).getBoundingClientRect();
    if (r.width < 40 || r.height < 30) r = hoverCard.getBoundingClientRect();
    // The button floats above everything, YouTube's top bar included, so
    // keep it below the bar: slide it down the thumbnail as the thumbnail
    // scrolls under the bar, and hide it once there's no room left.
    const top = Math.max(r.top, headerBottom()) + BTN_INSET;
    if (top + BTN_SIZE > r.bottom - BTN_INSET) {
      btn.classList.remove('ycf-block-btn--show');
      return;
    }
    btn.style.transform = `translate(${Math.round(r.left + BTN_INSET)}px, ${Math.round(top)}px)`;
    const info = getChannelInfo(hoverCard);
    const label = `Block ${(info && (info.name || info.id)) || 'channel'}`;
    if (btn.title !== label) {
      btn.title = label;
      btn.setAttribute('aria-label', label);
    }
    btn.classList.add('ycf-block-btn--show');
  }

  function onPointerOver(e) {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (t.closest(`.${BTN_CLASS}`)) return;
    const card = outerCard(t);
    if (card) {
      setHoverCard(card);
    } else if (!t.closest(PREVIEW_SELECTOR)) {
      setHoverCard(null);
    }
  }

  let placeQueued = false;
  function queuePlace() {
    if (placeQueued || !hoverCard) return;
    placeQueued = true;
    requestAnimationFrame(() => {
      placeQueued = false;
      placeFloatBtn();
    });
  }

  // On the mobile site every card has its own button instead (see below).
  if (!IS_MOBILE) document.addEventListener('pointerover', onPointerOver, true);
  document.documentElement.addEventListener('mouseleave', () => setHoverCard(null));
  window.addEventListener('scroll', queuePlace, { capture: true, passive: true });
  window.addEventListener('resize', queuePlace, { passive: true });

  function onBlockClick(e) {
    e.preventDefault();
    e.stopPropagation();
    blockCard(hoverCard);
  }

  function blockCard(card) {
    const info = card && card.isConnected && getChannelInfo(card);
    if (!info) return;
    const id = info.id || YCF.nameId(info.name);
    const name = info.name || info.id.replace(/^\/(channel\/|c\/|user\/)?/, '');
    if (!id) return;
    setHidden(card, true);
    setHoverCard(null);
    YCF.block(id, name)
      .then(() => showToast(name, id))
      .catch((err) => {
        setHidden(card, false);
        console.error('YCF: could not save block', err);
      });
  }

  // --- Mobile site: a block button on every card, next to its "⋮" menu ---

  const CARD_BTN_CLASS = 'ycf-card-btn';
  const CARD_MENU_SELECTOR = 'ytm-bottom-sheet-renderer, .ytLockupMetadataViewModelMenuButton';

  function ensureCardButton(card, info) {
    // Deleted videos in playlists have a single line, "No views", where
    // others have the channel and then the views.
    const meta = card.querySelector('yt-content-metadata-view-model');
    const menu = info && !(meta && meta.children.length < 2) && card.querySelector(CARD_MENU_SELECTOR);
    let btn = card.querySelector(`.${CARD_BTN_CLASS}`);
    if (!menu) {
      if (btn) btn.remove();
      return;
    }
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = CARD_BTN_CLASS;
      btn.append(blockIcon());
      // The card is looked up when tapped, since YouTube reuses cards.
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        blockCard(outerCard(e.currentTarget));
      });
    }
    if (btn.nextElementSibling !== menu) menu.before(btn);
    const label = `Block ${info.name || info.id}`;
    if (btn.getAttribute('aria-label') !== label) btn.setAttribute('aria-label', label);
  }

  let toastEl = null;
  let toastTimer = null;
  function showToast(name, id) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = IS_MOBILE ? 'ycf-toast ycf-toast--mobile' : 'ycf-toast';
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

  // --- "Block" button next to Subscribe, on video and channel pages ---

  const PAGE_BTN_CLASS = 'ycf-page-btn';
  // The channel box under the video being watched.
  const WATCH_OWNER = 'ytd-watch-metadata ytd-video-owner-renderer';
  const WATCH_SUBSCRIBE = 'ytd-watch-metadata #subscribe-button';
  // Channel page header: the 2024+ layout, then the older one.
  const CHANNEL_HEADER = 'yt-page-header-view-model, ytd-c4-tabbed-header-renderer';
  const CHANNEL_ACTIONS = 'yt-flexible-actions-view-model, #subscribe-button';
  const CHANNEL_NAME = 'h1, yt-dynamic-text-view-model, #channel-name #text';

  // Mobile video page. The channel box there has no link, but the line under
  // the title shows the channel's @handle.
  const MOBILE_CHANNEL_BAR = 'yt-compact-channel-bar-view-model';
  const MOBILE_SUBTITLE = 'yt-video-subtitle-view-model';

  function getMobileWatchChannel() {
    const bar = document.querySelector(MOBILE_CHANNEL_BAR);
    const sub = bar && bar.querySelector('yt-subscribe-button-view-model');
    const handle = textOf(document.querySelector(MOBILE_SUBTITLE)).match(/@[\p{L}\p{M}\p{N}._·-]+/u);
    const id = handle && YCF.normalizeId('/' + handle[0]);
    if (!sub || !id) return null;
    // The display name appears only in labels: "Rick Astley 4.5M subscribers"
    // and "Subscribe to Rick Astley." It's the start of the first that the
    // second also contains.
    const header = bar.querySelector('yt-channel-bar-header-view-model');
    const subBtn = sub.querySelector('button[aria-label]');
    const words = ((header && header.getAttribute('aria-label')) || '').split(' ');
    const subLabel = (subBtn && subBtn.getAttribute('aria-label')) || '';
    let name = '';
    for (let n = words.length; n > 0 && !name; n--) {
      const start = words.slice(0, n).join(' ');
      if (subLabel.includes(start)) name = start;
    }
    return { info: { id, name: name || handle[0] }, place: (btn) => sub.after(btn), anchor: sub, compact: true };
  }

  /** The channel the current page is about, and where its button goes. */
  function getPageChannel() {
    if (location.pathname === '/watch') {
      if (IS_MOBILE) return getMobileWatchChannel();
      const owner = document.querySelector(WATCH_OWNER);
      const sub = document.querySelector(WATCH_SUBSCRIBE);
      const info = owner && getChannelInfo(owner);
      if (info && info.id && sub) return { info, place: (btn) => sub.after(btn), anchor: sub };
      return null;
    }
    const id = YCF.normalizeId(location.pathname);
    if (!id) return null;
    const header = document.querySelector(CHANNEL_HEADER);
    const actions = header && header.querySelector(CHANNEL_ACTIONS);
    if (!actions) return null;
    const name = textOf(header.querySelector(CHANNEL_NAME));
    const place = actions.localName === 'yt-flexible-actions-view-model'
      ? (btn) => actions.appendChild(btn)
      : (btn) => actions.after(btn);
    return { info: { id, name }, place, anchor: actions };
  }

  function ensurePageButton() {
    const page = getPageChannel();
    const existing = document.querySelectorAll(`.${PAGE_BTN_CLASS}`);
    if (!page) {
      existing.forEach((b) => b.remove());
      return;
    }
    let btn = existing[0];
    // Drop a button left behind by YouTube re-drawing the header.
    existing.forEach((b, i) => { if (i > 0 || !b.isConnected) b.remove(); });
    const stale = btn && btn.parentElement !== page.anchor.parentElement && btn.parentElement !== page.anchor;
    if (btn && stale) {
      btn.remove();
      btn = null;
    }
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = PAGE_BTN_CLASS;
      // The mobile video page has no room for a label next to Like and Share.
      if (page.compact) btn.classList.add('ycf-page-btn--icon');
      btn.addEventListener('click', onPageButtonClick);
      page.place(btn);
    }
    const { info } = page;
    const entryId = (info.id && idIndex.get(info.id)) || nameIndex.get(YCF.normalizeName(info.name)) || null;
    const label = info.name || info.id.replace(/^\/@?/, '');
    const wanted = entryId ? 'Blocked' : 'Block';
    // The id and name are checked too: YouTube keeps the button in place when
    // moving to another channel's video.
    if (
      btn.dataset.entry !== (entryId || '') ||
      btn.dataset.id !== info.id ||
      btn.dataset.name !== label ||
      btn.textContent !== wanted
    ) {
      btn.dataset.entry = entryId || '';
      btn.dataset.id = info.id;
      btn.dataset.name = label;
      btn.textContent = wanted;
      btn.classList.toggle('is-blocked', !!entryId);
      if (page.compact) btn.setAttribute('aria-label', `Block ${label}`);
      btn.title = entryId ? `Unblock ${label}` : `Hide ${label}'s videos from your feed`;
      btn.setAttribute('aria-pressed', entryId ? 'true' : 'false');
    }
  }

  function onPageButtonClick(e) {
    e.preventDefault();
    e.stopPropagation();
    const btn = e.currentTarget;
    const { entry, id, name } = btn.dataset;
    if (entry) {
      YCF.unblock(entry).catch((err) => console.error('YCF: could not unblock', err));
      return;
    }
    YCF.block(id, name)
      .then(() => showToast(name, id))
      .catch((err) => console.error('YCF: could not save block', err));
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
        const hide = (hideShorts && isShort(card)) || !!matchBlocked(info);
        setHidden(card, hide);
        if (hide) hidden++;
        else if (IS_MOBILE) ensureCardButton(card, info);
      } catch (err) {
        console.error('YCF: card filtering failed', err, card);
      }
    }
    // Cards may have moved or been hidden by this scan.
    if (hoverCard) placeFloatBtn();
    try {
      ensurePageButton();
    } catch (err) {
      console.error('YCF: page button failed', err);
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
      `FeedCleaner\n` +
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
    return node.nodeType === 1 && [BTN_CLASS, PAGE_BTN_CLASS, CARD_BTN_CLASS].some((c) => node.classList.contains(c));
  }

  // Ignore changes that can't add cards: the player updates its text (time,
  // captions) constantly while a video plays, and this script's own button,
  // toast and debug overlay would otherwise retrigger a scan forever.
  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      const t = m.target;
      if (t.closest && t.closest('#movie_player, ytm-video-preview, .ycf-debug, .ycf-toast, .ycf-page-btn, .ycf-block-btn, .ycf-card-btn')) continue;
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
