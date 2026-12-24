# YouTube Creator Filter

A Chrome extension that hides videos from creators you choose anywhere on
YouTube: the home feed, search results, the sidebar next to a video, channel
grids and playlists. It can also hide Shorts.

## Install (unpacked)

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select this folder.
4. Go to youtube.com. Point at any video and a round block button appears on
   the thumbnail's top-left corner; click it to block that creator (a toast
   lets you undo). Use the toolbar icon to see or remove blocked creators, or
   to add one by name, `@handle` or channel link.

After editing the code, click the reload icon on the extension's card in
`chrome://extensions` and refresh YouTube.

## Settings

- **Hide Shorts** (on by default): removes Shorts shelves, Shorts cards, the
  Shorts sidebar link and the Shorts tab on channel pages. Opening a
  `/shorts/…` link loads it as a regular video instead.
- **Debug overlay**: a small box on YouTube showing how many cards the filter
  found, how many it could identify the channel of, and how many it hid.
  Useful when YouTube changes its layout and something stops being hidden.

## How it works

- `content.js` finds YouTube's video cards (both the older `ytd-*-renderer`
  elements and the newer `yt-lockup-view-model` / Shorts lockups), reads each
  card's channel link or channel name, and hides the card if it matches.
  A `MutationObserver` keeps this working as you scroll and as YouTube
  navigates between pages (it's a single-page app).
- YouTube refers to the same channel in different ways (`/@handle` in one
  place, `/channel/UC…` in another, only the display name in the sidebar).
  When a card matches a blocked creator, the forms not seen before are saved
  with that creator, so later cards that show only those forms are hidden too.
- `shared.js` holds storage and parsing code used by both the content script
  and the popup. Each blocked creator is its own `chrome.storage.sync` key, so
  the list follows you across signed-in Chrome browsers without hitting the
  8 KB limit on a single key. Lists saved by version 1 are migrated
  automatically.

## Known limits

- YouTube changes its page structure often. If cards stop being hidden, turn
  on the debug overlay: "with channel" dropping well below "cards on page"
  means the selectors at the top of `content.js` need updating.
- Blocking by name matches every channel with that exact display name.
- Chrome sync storage holds about 500 keys, so roughly 500 blocked creators.
