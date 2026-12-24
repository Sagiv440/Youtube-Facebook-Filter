// Hides YouTube feed items from blocked creators and injects a one-click
// "block" button on each video so new creators can be added from the feed.
(() => {
  const HIDE_ATTR = 'data-ycf-hidden';
  const PROCESSED_ATTR = 'data-ycf-processed';

  const RENDERER_SELECTOR = [
    'ytd-rich-item-renderer',
    'ytd-video-renderer',
    'ytd-compact-video-renderer',
    'ytd-grid-video-renderer',
    'ytd-playlist-video-renderer',
    'ytd-reel-item-renderer'
  ].join(',');

  // YouTube's newer "lockup" cards (no shadow DOM) just use a plain anchor
  // to the channel - matched by destination rather than by class name,
  // since class names on these components change often.
  const CHANNEL_LINK_SELECTOR = [
    'a[href^="/@"]',
    'a[href^="/channel/"]',
    'a[href^="/c/"]'
  ].join(',');

  // Wraps every kind of feed shelf (mixes, playlists, Shorts, ...); which
  // one is actually a Shorts shelf is decided by content, not this tag alone.
  const SHORTS_SHELF_SELECTOR = 'ytd-rich-section-renderer, ytd-reel-shelf-renderer';
  // A short's own player link, e.g. also present on channel "Shorts" tab
  // items that otherwise reuse the same renderer tag as regular videos.
  const SHORTS_LINK_SELECTOR = 'a[href^="/shorts/"]';
  // The "Shorts" entry in the left sidebar / mini guide navigation.
  const SHORTS_NAV_SELECTOR = 'ytd-mini-guide-entry-renderer, ytd-guide-entry-renderer';
  const SHORTS_NAV_LINK_SELECTOR = 'a[href="/shorts"], a[href^="/shorts?"]';

  /** @type {Map<string, string>} channel id -> display name */
  let blockedChannels = new Map();
  /** @type {Set<string>} normalized display names of all blocked channels */
  let blockedNames = new Set();
  let hideShorts = true;

  function setBlockedChannels(list) {
    blockedChannels = new Map(list.map((c) => [c.id, c.name]));
    blockedNames = new Set(list.map((c) => normalizeName(c.name)).filter(Boolean));
  }

  function normalizeId(href) {
    if (!href) return null;
    try {
      const url = new URL(href, location.origin);
      const path = url.pathname.replace(/\/+$/, '');
      return path.toLowerCase() || null;
    } catch {
      return null;
    }
  }

  // YouTube's video cards are custom elements with their own (open) shadow
  // roots, so the channel link usually isn't reachable via plain
  // querySelector - it lives inside nested shadow trees. Walk through them.
  function deepQuery(root, selector) {
    if (!root) return null;
    const direct = root.querySelector(selector);
    if (direct) return direct;
    const all = root.querySelectorAll('*');
    for (const el of all) {
      if (el.shadowRoot) {
        const found = deepQuery(el.shadowRoot, selector);
        if (found) return found;
      }
    }
    return null;
  }

  function normalizeName(str) {
    return str.toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function getChannelInfo(renderer) {
    const link = deepQuery(renderer, CHANNEL_LINK_SELECTOR);
    if (!link) return null;
    const id = normalizeId(link.getAttribute('href'));
    const name = link.textContent.trim();
    if (!id || !name) return null;
    return { id, name };
  }

  // YouTube links to the same channel differently in different contexts
  // (e.g. "/@handle" in one shelf, "/channel/UC..." in another), so an
  // id-only match can miss videos from an already-blocked creator. Fall
  // back to comparing the displayed channel name, which is consistent
  // regardless of which URL form was captured at block time.
  function isBlocked(info) {
    if (!info) return false;
    if (blockedChannels.has(info.id)) return true;
    return blockedNames.has(normalizeName(info.name));
  }

  function isShort(renderer) {
    if (renderer.tagName.toLowerCase() === 'ytd-reel-item-renderer') return true;
    return !!deepQuery(renderer, SHORTS_LINK_SELECTOR);
  }

  function applyFiltering() {
    // Each item is wrapped in its own try/catch: a thrown error inside one
    // forEach callback would otherwise abort the whole loop, silently
    // leaving every later item in that batch unfiltered.
    document.querySelectorAll(SHORTS_SHELF_SELECTOR).forEach((shelf) => {
      try {
        // ytd-rich-section-renderer wraps all kinds of shelves (mixes,
        // playlists, Shorts, ...), so only hide it when it actually
        // contains Shorts content.
        if (!deepQuery(shelf, SHORTS_LINK_SELECTOR)) return;
        if (hideShorts) {
          shelf.setAttribute(HIDE_ATTR, '1');
        } else {
          shelf.removeAttribute(HIDE_ATTR);
        }
      } catch (err) {
        console.error('YCF: shelf filtering failed', err, shelf);
      }
    });

    document.querySelectorAll(SHORTS_NAV_SELECTOR).forEach((entry) => {
      try {
        if (!deepQuery(entry, SHORTS_NAV_LINK_SELECTOR)) return;
        if (hideShorts) {
          entry.setAttribute(HIDE_ATTR, '1');
        } else {
          entry.removeAttribute(HIDE_ATTR);
        }
      } catch (err) {
        console.error('YCF: nav filtering failed', err, entry);
      }
    });

    document.querySelectorAll(RENDERER_SELECTOR).forEach((renderer) => {
      try {
        if (hideShorts && isShort(renderer)) {
          renderer.setAttribute(HIDE_ATTR, '1');
          return;
        }
        const info = getChannelInfo(renderer);
        if (isBlocked(info)) {
          renderer.setAttribute(HIDE_ATTR, '1');
        } else {
          renderer.removeAttribute(HIDE_ATTR);
        }
      } catch (err) {
        console.error('YCF: renderer filtering failed', err, renderer);
      }
    });
  }

  function blockChannel(id, name) {
    chrome.storage.sync.get({ blockedChannels: [] }, (data) => {
      const list = data.blockedChannels;
      if (!list.some((c) => c.id === id)) {
        list.push({ id, name });
        chrome.storage.sync.set({ blockedChannels: list });
      }
    });
  }

  function addBlockButton(renderer) {
    const info = getChannelInfo(renderer);
    if (!info) return false;
    if (!renderer.getAttribute(PROCESSED_ATTR)) {
      renderer.setAttribute(PROCESSED_ATTR, '1');

      const btn = document.createElement('button');
      btn.className = 'ycf-block-btn';
      btn.type = 'button';
      btn.title = `Block ${info.name}`;
      btn.textContent = '🚫';
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        blockChannel(info.id, info.name);
      });

      // Append inside the renderer's shadow root when possible: a plain
      // light-DOM child won't render unless the shadow template happens to
      // expose a slot for it, and appending it at the shadow-root level
      // (rather than nested inside an internal wrapper) keeps it from being
      // clipped by overflow.
      const container = renderer.shadowRoot || renderer;
      container.appendChild(btn);
    }
    return true;
  }

  let showDebug = false;
  let debugEl = null;
  function updateDebugHud(text) {
    if (!showDebug) {
      if (debugEl) {
        debugEl.remove();
        debugEl = null;
      }
      return;
    }
    if (!debugEl) {
      debugEl = document.createElement('div');
      debugEl.id = 'ycf-debug-hud';
      debugEl.style.cssText =
        'position:fixed;bottom:10px;right:10px;z-index:2147483647;' +
        'background:rgba(0,0,0,0.85);color:#0f0;font:12px/1.4 monospace;' +
        'padding:8px 10px;border-radius:6px;white-space:pre;pointer-events:none;';
      document.documentElement.appendChild(debugEl);
    }
    debugEl.textContent = text;
  }

  function scan() {
    const renderers = document.querySelectorAll(RENDERER_SELECTOR);
    let withInfo = 0;
    renderers.forEach((r) => {
      try {
        if (addBlockButton(r)) withInfo++;
      } catch (err) {
        console.error('YCF: addBlockButton failed', err, r);
      }
    });
    applyFiltering();
    updateDebugHud(
      `YCF debug\n` +
        `renderers found: ${renderers.length}\n` +
        `with channel info: ${withInfo}\n` +
        `buttons in DOM: ${document.querySelectorAll('.ycf-block-btn').length}\n` +
        `blocked rules loaded: ${blockedChannels.size} (${blockedNames.size} names)\n` +
        `hide shorts: ${hideShorts}`
    );
  }

  let debounceTimer = null;
  function scheduleScan() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(scan, 300);
  }

  function loadSettings(callback) {
    chrome.storage.sync.get({ blockedChannels: [], hideShorts: true, showDebug: false }, (data) => {
      setBlockedChannels(data.blockedChannels);
      hideShorts = data.hideShorts;
      showDebug = data.showDebug;
      if (callback) callback();
    });
  }

  const observer = new MutationObserver(scheduleScan);
  observer.observe(document.documentElement, { childList: true, subtree: true });

  // YouTube is a single-page app; this fires on client-side navigation.
  document.addEventListener('yt-navigate-finish', scheduleScan);

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    if (changes.blockedChannels) {
      setBlockedChannels(changes.blockedChannels.newValue);
    }
    if (changes.hideShorts) {
      hideShorts = changes.hideShorts.newValue;
    }
    if (changes.showDebug) {
      showDebug = changes.showDebug.newValue;
      scheduleScan();
    }
    if (changes.blockedChannels || changes.hideShorts) applyFiltering();
  });

  loadSettings(scan);
})();
