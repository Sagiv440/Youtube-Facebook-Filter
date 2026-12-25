// Hides Facebook Reels: Reels posts and "Reels and short videos" shelves in
// the feed, the Reels link in the navigation, and Reels tiles elsewhere
// (Watch, search, profiles). Opening a Reel directly shows a cover page
// instead of playing it. Uses YCF from shared.js, which the manifest loads
// first.
//
// Facebook's class names are generated and change with every release, so
// nothing here relies on them. Reels are found by their links ("/reel/…",
// "/reels/…"), and the element to hide by ARIA roles and data attributes,
// which are far more stable.
(() => {
  const HIDE_ATTR = 'data-ycf-hidden';
  const REEL_LINK = 'a[href*="/reel/"], a[href*="/reels/"]';
  const REEL_PAGE = /^\/(reel|reels)(\/|$)/;
  // A shelf of Reels holds several Reel links; a single Reel post holds one.
  const SHELF_MIN_LINKS = 2;

  // Facebook's phone layout (which phones also get on www.facebook.com) has no
  // links and no ARIA feed. Its posts are the tracked children of a scroller.
  const MOBILE_ITEM = '[data-type="vscroller"] > [data-tracking-duration-id]';

  let hideReels = YCF.DEFAULT_SETTINGS.hideReels;
  /** Reel page the person chose to watch anyway. */
  let allowedPath = null;

  function setHidden(el, hidden) {
    if (hidden) el.setAttribute(HIDE_ATTR, '1');
    else el.removeAttribute(HIDE_ATTR);
  }

  // A post or shelf in a feed. Facebook marks each item of the news feed,
  // group feeds and Watch as a child of role="feed", or with a FeedUnit
  // pagelet on some pages.
  function feedItemOf(el) {
    const unit = el.closest('[data-pagelet^="FeedUnit"]');
    if (unit) return unit;
    let node = el;
    while (node && node.parentElement) {
      if (node.parentElement.getAttribute('role') === 'feed') return node;
      node = node.parentElement;
    }
    return null;
  }

  // The element to hide for one Reel link.
  function containerOf(link) {
    // Left-hand menu, top bar and bookmarks: hide the whole menu entry.
    const nav = link.closest('[role="navigation"], [role="banner"]');
    if (nav) return link.closest('li') || link;

    const item = feedItemOf(link);
    // A Reel link inside a comment hides only that comment, not the post.
    const comment = link.closest('[role="article"]');
    if (comment && item && item !== comment && item.contains(comment) && isComment(comment, item)) {
      return comment;
    }
    if (item) return item;
    if (comment) return comment;
    // Reels tiles on Watch, search and profile pages are usually the link
    // itself, or a list item around it.
    return link.closest('[role="listitem"]') || link;
  }

  // On some pages the post itself is role="article", on others only its
  // comments are, so being an article isn't enough. Comments are an article
  // nested in another article, or an article in a list (Facebook renders
  // comment threads as ul > li).
  function isComment(article, item) {
    const outer = article.parentElement && article.parentElement.closest('[role="article"]');
    if (outer && item.contains(outer)) return true;
    const li = article.closest('li');
    return !!li && item.contains(li);
  }

  // In the phone layout a Reel has a "Reels" heading, which Facebook leaves in
  // English in at least some other languages (seen in Hebrew), or a player
  // marked as Reels. Ordinary videos say data-is-reels="false".
  function isMobileReel(item) {
    if (item.querySelector('[data-is-reels="true"]')) return true;
    for (const el of item.querySelectorAll('span')) {
      if (el.childElementCount) continue;
      // Without the invisible marks used in right-to-left languages.
      const text = el.textContent.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
      if (/^reels?$/i.test(text)) return true;
    }
    return false;
  }

  function scan() {
    if (!chrome.runtime || !chrome.runtime.id) {
      observer.disconnect();
      return;
    }
    updateReelCover();

    if (!hideReels) {
      document.querySelectorAll(`[${HIDE_ATTR}]`).forEach((el) => setHidden(el, false));
      return;
    }

    const links = document.querySelectorAll(REEL_LINK);
    const perItem = new Map();
    for (const link of links) {
      try {
        const item = feedItemOf(link);
        if (item) perItem.set(item, (perItem.get(item) || 0) + 1);
        setHidden(containerOf(link), true);
      } catch (err) {
        console.error('YCF: reel filtering failed', err, link);
      }
    }
    // Set both ways, in case Facebook reuses an element for another post.
    document.querySelectorAll(MOBILE_ITEM).forEach((item) => setHidden(item, isMobileReel(item)));

    // Shelves: hide the whole feed item, heading included.
    for (const [item, count] of perItem) {
      if (count >= SHELF_MIN_LINKS) setHidden(item, true);
    }
  }

  // --- Cover shown on a Reel page ---

  let coverEl = null;

  function onReelPage() {
    return REEL_PAGE.test(location.pathname);
  }

  function updateReelCover() {
    const show = hideReels && onReelPage() && location.pathname !== allowedPath;
    if (!show) {
      if (coverEl) {
        coverEl.remove();
        coverEl = null;
      }
      return;
    }
    if (!coverEl) coverEl = buildCover();
    if (!coverEl.isConnected) document.body.appendChild(coverEl);
    // The Reel autoplays, with sound, behind the cover.
    document.querySelectorAll('video').forEach((v) => {
      if (!v.paused) v.pause();
    });
  }

  function buildCover() {
    const el = document.createElement('div');
    el.className = 'ycf-cover';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'ycf-cover-title');

    const card = document.createElement('div');
    card.className = 'ycf-cover-card';

    const icon = document.createElement('div');
    icon.className = 'ycf-cover-icon';
    // Built element by element rather than with innerHTML, which pages
    // enforcing Trusted Types block.
    const NS = 'http://www.w3.org/2000/svg';
    const svgEl = (tag, attrs) => {
      const node = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
      return node;
    };
    const svg = svgEl('svg', { viewBox: '0 0 24 24', width: '28', height: '28', 'aria-hidden': 'true' });
    svg.append(
      svgEl('rect', { x: '4', y: '5', width: '16', height: '14', rx: '3.5', fill: 'none', stroke: 'currentColor', 'stroke-width': '2' }),
      svgEl('path', { d: 'M5 4l14 16', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round' })
    );
    icon.append(svg);

    const title = document.createElement('h2');
    title.id = 'ycf-cover-title';
    title.textContent = 'Reels are hidden';

    const text = document.createElement('p');
    text.textContent = 'FeedCleaner is hiding Facebook Reels. You can turn this off in the extension’s menu.';

    const actions = document.createElement('div');
    actions.className = 'ycf-cover-actions';

    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'ycf-cover-primary';
    back.textContent = 'Go to Feed';
    back.addEventListener('click', () => {
      location.assign('/');
    });

    const watch = document.createElement('button');
    watch.type = 'button';
    watch.className = 'ycf-cover-secondary';
    watch.textContent = 'Watch this one';
    watch.addEventListener('click', () => {
      allowedPath = location.pathname;
      updateReelCover();
    });

    actions.append(back, watch);
    card.append(icon, title, text, actions);
    el.append(card);
    return el;
  }

  // --- Wiring ---

  let scanTimer = null;
  function scheduleScan() {
    if (scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      scan();
    }, 200);
  }

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.target.closest && m.target.closest('.ycf-cover')) continue;
      scheduleScan();
      return;
    }
  });

  async function reload() {
    try {
      const { settings } = await YCF.getAll();
      hideReels = settings.hideReels;
    } catch (err) {
      console.error('YCF: could not load settings', err);
    }
    scan();
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.hideReels) reload();
  });

  observer.observe(document.documentElement, { childList: true, subtree: true });
  // Facebook navigates without reloading; back/forward fires popstate, and
  // other navigations change the page enough to trigger the observer.
  window.addEventListener('popstate', scheduleScan);
  reload();
})();
