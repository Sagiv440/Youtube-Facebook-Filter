# FeedCleaner

A Chrome and Firefox extension that hides videos from creators you choose anywhere on
YouTube: the home feed, search results, the sidebar next to a video, channel
grids and playlists. It also hides YouTube Shorts and Facebook Reels.

## Install (unpacked)

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select this folder.
4. Go to youtube.com. There are two ways to block a creator from the page:
   - point at any video and click the round button on the thumbnail's
     top-left corner;
   - on a video's page or a channel's page, click **Block** next to
     **Subscribe**. It turns into **Blocked**; click again to unblock.

   A message with **Undo** confirms each block. Use the toolbar icon to see,
   search or remove blocked creators, or to add one by name, `@handle` or channel
   link.

In Firefox (140 or newer), open `about:debugging#/runtime/this-firefox`, click
**Load Temporary Add-on** and select `manifest.json`. It's removed when Firefox
restarts; a permanent install needs a copy signed by Mozilla.

On the mobile site (`m.youtube.com`, e.g. in Firefox for Android), each video has
a block button next to its **⋮** menu instead of the one on the thumbnail.

After editing the code, click the reload icon on the extension's card in
`chrome://extensions` and refresh YouTube.

## Settings

- **Hide YouTube Shorts** (on by default): removes Shorts shelves, Shorts cards, the
  Shorts sidebar link and the Shorts tab on channel pages. Opening a
  `/shorts/…` link loads it as a regular video instead.
- **Hide Facebook Reels** (on by default): removes Reels posts and "Reels and
  short videos" shelves from your feed, the Reels link in the menu, and Reels
  tiles on Watch, search and profile pages. Opening a Reel directly shows a
  cover with **Go to Feed** and **Watch this one**.
- **Debug overlay** (YouTube only): a small box on YouTube showing how many cards the filter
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
- `facebook.js` finds Reels on facebook.com by their links (`/reel/…`,
  `/reels/…`) and hides the feed post, shelf, comment or menu entry holding
  them. Facebook's class names change constantly, so it relies only on links,
  ARIA roles (`role="feed"`, `role="article"`, `role="navigation"`) and
  `data-pagelet` attributes.
- `shared.js` holds storage and parsing code used by both the content script
  and the popup. Each blocked creator is its own `chrome.storage.sync` key, so
  the list follows you across signed-in Chrome browsers without hitting the
  8 KB limit on a single key. Lists saved by version 1 are migrated
  automatically.

## Known limits

- YouTube changes its page structure often. If cards stop being hidden, turn
  on the debug overlay: "with channel" dropping well below "cards on page"
  means the selectors at the top of `content.js` need updating.
- Facebook changes its pages often too. If Reels start showing again, the
  container logic at the top of `facebook.js` is the place to look.
- Facebook's phone layout has no links to find Reels by, so there they are found
  by their "Reels" heading or a marker on the video player. If Facebook
  translates that heading in your language, some Reels may still show.
- Blocking creators works on YouTube only.
- Blocking by name matches every channel with that exact display name.
- Chrome sync storage holds about 500 keys, so roughly 500 blocked creators.
