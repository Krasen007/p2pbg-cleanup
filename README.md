# P2PBG Cleanup

A Chrome/Edge (Manifest V3) extension that cleans up [p2pbg.com](https://www.p2pbg.com) torrent listings.

- **Hides selected categories** - removes rows for XXX, XXX Pictures, BG Amateurs, Hentai, XXX 4K, XXX VR, XXX OF and XXX HD (matched by category name *and* category id), including their preview rows, and auto-submits the category filter on change.
- **Blocks hidden category images** - `declarativeNetRequest` rules prevent hidden category icons (`xxx*.png`, `hentai*.png`, `*amateur*.png`, `xxhd*.png` under `images/categories/` and `images/smCategories/`) from being fetched.
- **Hover poster previews** - hovering a torrent title or category icon shows the poster image in a small tooltip that follows the cursor.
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

Permissions:
- `declarativeNetRequest`: blocks requests for hidden category icon images on p2pbg.com.
- Host access (`*://www.p2pbg.com/*`, `*://p2pbg.com/*`): required to run the content script and fetch preview data on listing pages.

Privacy:
- No analytics, no ads, no external servers.
- The extension only runs on p2pbg.com pages and uses the site's own preview endpoint to resolve download buttons.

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
Compress-Archive -Path .\manifest.json,.\content.js,.\content.css,.\rules.json,.\icon.png -DestinationPath .\p2pbg-cleanup.zip
```

## Files

| File            | Purpose                                                         |
| --------------- | --------------------------------------------------------------- |
| `manifest.json` | MV3 manifest, icons, content script + DNR rule registration    |
| `content.js`    | Page logic (hiding, hover preview, button promotion, alarm)     |
| `content.css`   | Instant-hide CSS, tooltip styles, pink alarm                   |
| `rules.json`    | DNR block rules for hidden category images                      |
| `icon.png`      | Extension icon (128x128)                                        |
| `icon.jpg`      | Source icon image                                               |

## Notes

- The extension only matches `*.p2pbg.com` pages.
- `declarativeNetRequest` is used only for static block rules shipped with the extension; no `webRequest` permission is needed.
- If the site changes its markup, expect the pink background - update selectors in `content.js` / `HIDE_CATEGORY_IDS` / `HIDE_ALT_TEXTS` and the `regexFilter` in `rules.json`.
