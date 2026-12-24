# YouTube Creator Filter

A Chrome extension that hides videos from specific creators anywhere in your
YouTube feed (home, search results, sidebar recommendations, shorts,
playlists).

## Install (unpacked)

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select this folder.
4. Go to youtube.com — a 🚫 button appears when you hover any video; click it
   to block that creator. Use the extension's toolbar icon to view or remove
   blocked creators, or add one manually by `@handle` or channel URL.

## How it works

- `content.js` scans YouTube's video renderer elements, reads each video's
  channel link, and hides the whole item if its channel is on the blocklist.
  A `MutationObserver` keeps this working as you scroll and as YouTube
  navigates between pages (it's a single-page app).
- Blocked channels are stored in `chrome.storage.sync`, so the list follows
  you across signed-in Chrome browsers.
