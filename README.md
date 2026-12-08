# P2PBG Cleanup

A Chrome/Edge (Manifest V3) extension that cleans up torrent index sites — currently **p2pbg.com** and **zona51.to**.

## p2pbg.com

- **Hides selected categories** - removes rows for XXX, XXX Pictures, BG Amateurs, Hentai, XXX 4K, XXX VR, XXX OF and XXX HD (matched by category name *and* category id), including their preview rows, and auto-submits the category filter on change.
- **Blocks hidden category images** - `declarativeNetRequest` rules prevent hidden category icons (`xxx*.png`, `hentai*.png`, `*amateur*.png`, `xxhd*.png` under `images/categories/` and `images/smCategories/`) from being fetched.
- **Hover poster previews** - hovering a torrent title or category icon shows the poster image in a small tooltip that follows the cursor.
- **Direct details navigation** - torrent title links open the torrent's details page (`/torrents/{hash}`) instead of the site's preview dropdown; a plain click navigates the same tab, while middle clicks and modifier clicks (Ctrl/Cmd/Shift/Alt) open a new tab.
- **Direct download buttons** - replaces the marketplace "Купи" (Buy) cell with the primary download button from `/api/torrent/preview/{hash}` (the same button used by the site's preview toolbar). Fetches run 6 at a time, viewport rows first, with a 15s timeout per request and up to 3 retry attempts with backoff.
- **Site-change alarm** - if the site's markup hooks disappear or the preview API stops returning a primary action button, the page background turns pink so breakage is obvious. Check the console for `[P2PBG Cleanup] Site may have changed:` for the reason.

## Chrome Web Store listing

**Name:** P2PBG Cleanup

**Short description (132 chars max):**
Clean up p2pbg.com listings: hide unwanted categories, show poster previews, and add direct download buttons.

**Detailed description:**
P2PBG Cleanup is a lightweight Manifest V3 extension for p2pbg.com that makes torrent browsing cleaner and faster.

What it does:
- Hides unwanted XXX-related categories (including XXX 4K, XXX HD, XXX VR, XXX OF, Hentai, and BG Amateurs) by category name and category ID.
- Removes matching preview rows and blocks hidden category icon downloads with declarativeNetRequest rules.
- Auto-submits the category filter when changed.
- Shows poster previews when hovering torrent titles or category icons.
- Replaces the marketplace "Купи" button with the real primary download button from the site's preview API.
- Turns the page pink and logs a console warning when p2pbg.com markup/API changes break expected selectors, making failures visible.

## zona51.to

- **Hides the XXX category** - removes any `.card` whose breadcrumb links to `/browse/?c=10` or its subcategories `?sc=34`–`38`, plus cards using the `covers/nsfw.png` placeholder. The whole grid column is removed so the layout stays clean.
- **Blocks the NSFW cover image** - `declarativeNetRequest` blocks `zona51.to/covers/nsfw.png` so it is never downloaded.

Permissions:
- `declarativeNetRequest`: blocks requests for hidden category/cover images on p2pbg.com and zona51.to.
- Host permissions are granted for exactly four hosts — `p2pbg.com`, `www.p2pbg.com`, `zona51.to` and `www.zona51.to` (no wildcard subdomains). The content scripts are registered for those same four hosts on all their pages, and the host permissions are what allow the scripts and preview fetches to run there.

Privacy:
- No analytics, no ads, no external servers.
- The extension only runs on `p2pbg.com`, `www.p2pbg.com`, `zona51.to` and `www.zona51.to` pages and uses the site's own preview endpoint to resolve download buttons.

**Category:** Productivity

**Language:** English

**Tags / keywords (for store metadata & listing copy):**
p2pbg, torrent, cleanup, content filter, category filter, download button, poster preview, productivity, chrome extension, manifest v3

## Install

**Load unpacked (development):**

1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select this folder.

**Chrome Web Store package:**

- Use `p2pbg-cleanup.zip` from the releases page (contains only the extension files at zip root).
- Rebuild after changes with PowerShell:

```powershell
Remove-Item .\p2pbg-cleanup.zip -ErrorAction SilentlyContinue
Compress-Archive -Path .\manifest.json,.\p2pbg.js,.\p2pbg.css,.\zona51.js,.\zona51.css,.\rules.json,.\icon.png -DestinationPath .\p2pbg-cleanup.zip
```

## Files

| File            | Purpose                                                         |
| --------------- | --------------------------------------------------------------- |
| `manifest.json` | MV3 manifest, icons, per-site content scripts + DNR rule registration |
| `p2pbg.js`      | p2pbg.com page logic (hiding, hover preview, button promotion, details navigation, alarm) |
| `p2pbg.css`     | p2pbg.com instant-hide CSS, tooltip styles, pink alarm, download button |
| `zona51.js`     | zona51.to page logic (XXX card removal, alarm)                          |
| `zona51.css`    | zona51.to pink alarm                                                   |
| `rules.json`    | DNR block rules for hidden category images                              |
| `icon.png`      | Extension icon (128x128)                                                |

## Notes

- The extension only runs on `p2pbg.com`, `www.p2pbg.com`, `zona51.to` and `www.zona51.to` pages.
- `declarativeNetRequest` is used only for static block rules shipped with the extension; no `webRequest` permission is needed.
- A pink background means the extension *detected* a markup/API change — check the console for `[P2PBG Cleanup] Site may have changed:` for the reason, then update selectors in `p2pbg.js` / `HIDE_CATEGORY_IDS` / `HIDE_ALT_TEXTS`, the `regexFilter` in `rules.json`, or the zona51.to card/category logic in `zona51.js`. A normal background does not prove the markup is intact: the checks only cover the hooks they know about, so silent breakage is still possible.
