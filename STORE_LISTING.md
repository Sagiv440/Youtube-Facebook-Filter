# Chrome Web Store listing: FeedCleaner

Text to paste into the Chrome Web Store Developer Dashboard, tab by tab.

## Package

- **File to upload:** a zip of the extension files only (manifest.json, the .js, .css and .html files, and icons/). Leave out `docs/`, `screenshots/`, `README.md`, this file and `.git`.
- **Version:** whatever `version` in manifest.json says. Raise it for every new upload.

## Store listing tab

**Name** (taken from manifest.json)
FeedCleaner

**Summary** (taken from manifest.json, max 132 characters)
Clear up your feed by hiding creators you don't want to see, plus YouTube Shorts and Facebook Reels. Focus on what's important.

**Description**

```
Clear up your feed by hiding videos from creators you don't want to see. Hide YouTube Shorts and Facebook Reels so you can keep focusing on what's important.

BLOCK A CREATOR IN ONE CLICK
• Point at any video and click the Block button that appears on its thumbnail.
• On a video or channel page, click "Block" next to the Subscribe button.
• Or type a name, @handle or channel link into the extension's menu.
Every video from that creator disappears from your home page, search results, the sidebar next to videos, and Shorts. Changed your mind? Click Undo, or remove them from your list.

HIDE SHORTS AND REELS
• Hide YouTube Shorts: removes Shorts from your feeds, search and the sidebar, and opens Shorts links as regular videos.
• Hide Facebook Reels: removes Reels from your Facebook feed and menus. If you open a Reel, a cover appears with a button back to your feed, or you can watch that one anyway.
Each one has its own switch, so you can use one, both, or neither.

YOUR LIST, YOUR WAY
• Search your blocklist when it gets long.
• Your list syncs between your computers through your Chrome account.
• Works with names in any language.

PRIVATE BY DESIGN
FeedCleaner has no servers and sends nothing anywhere. Your blocklist and settings are stored only in your own Chrome storage. No accounts, no tracking, no ads.

FeedCleaner is an independent project and is not affiliated with or endorsed by YouTube, Google or Meta.
```

**Category:** Productivity (alternative: Social & Communication)

**Language:** English

**Graphic assets**
- Store icon, 128×128: `icons/icon128.png`
- Screenshots, 1280×800, in this order:
  1. `screenshots/1-hover-block-button.png`
  2. `screenshots/2-block-next-to-subscribe.png`
  3. `screenshots/3-popup.png`
  4. `screenshots/4-facebook-reels-cover.png`
- Small promo tile, 440×280: `screenshots/promo-440x280.png`

## Privacy tab

**Single purpose description**

```
FeedCleaner hides content the user chooses not to see on YouTube and Facebook: videos from creators the user has blocked, YouTube Shorts, and Facebook Reels.
```

**Permission justification: storage**

```
Stores the user's list of blocked creators and their on/off settings (hide Shorts, hide Reels, debug overlay) in chrome.storage.sync, so the list is kept between visits and synced across the user's own browsers. Nothing is sent to any server.
```

**Permission justification: host permissions** (www.youtube.com, m.youtube.com, www.facebook.com, web.facebook.com, m.facebook.com)

```
The extension runs a content script on these sites only, to hide videos from creators the user blocked, hide YouTube Shorts and Facebook Reels, and add a "Block" button to YouTube pages. It reads the page only to find channel names and Reel links, and does not collect, store or transmit any page content.
```

**Are you using remote code?**
No, I am not using remote code. (All JavaScript is included in the package. The extension loads no external scripts and makes no network requests.)

**Data usage**
Leave every data type unchecked. The extension collects none of them.

Then tick all three certifications:
- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL**
Not required when no user data is collected. If the dashboard asks for one anyway, use this text on any public page (for example a GitHub page) and paste its link:

```
FeedCleaner privacy policy

FeedCleaner does not collect, transmit, sell or share any personal or browsing data. The list of creators you block and your settings are stored in Chrome's own extension storage (chrome.storage.sync) and synced only through your own Chrome account. The extension has no servers and makes no network requests. Uninstalling the extension removes this data.
```

## Distribution tab

- **Visibility:** Public, or Unlisted (only people with the link can find and install it).
- **Regions:** All regions.
- **Pricing:** Free.
