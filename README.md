# P2PBG Cleanup

A Chrome/Edge (Manifest V3) extension that cleans up [p2pbg.com](https://www.p2pbg.com):

- **Hides XXX categories** — removes rows for XXX, XXX Pictures, BG Amateurs, Hentai, XXX 4K, XXX VR, XXX OF and XXX HD (matched by category name *and* category id), including their preview rows, and auto-submits the category filter on change.
- **Blocks category image downloads** — `declarativeNetRequest` rules prevent the hidden categories' icons (`xxx*.png`, `hentai*.png`, `*amateur*.png`, `xxhd*.png` under `images/categories/` and `images/smCategories/`) from being fetched at all.
- **Hover poster previews** — hovering a torrent title or category icon shows the poster image in a small tooltip following the cursor.
- **Real download buttons** — replaces the marketplace "Свали" cell with the primary download button from `/api/torrent/preview/{hash}` (same button the site's preview toolbar uses). Fetches run 6 at a time, viewport rows first, with a 15s timeout per request and up to 3 attempts with backoff on failure.
- **Site-change alarm** — if the site's markup hooks disappear or the preview API stops returning a primary action button, the whole page background turns **pink** so breakage is obvious. Check the console for `[P2PBG Cleanup] Site may have changed:` to see which check fired.

## Install

**Load unpacked (development):**

1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select this folder.

**Packaged `.zip`:** the repo root can be zipped as-is for the Chrome Web Store upload, or use `package` instructions below. Only `manifest.json`, `content.js`, `content.css` and `rules.json` are required at the zip root.

## Files

| File           | Purpose                                                        |
| -------------- | -------------------------------------------------------------- |
| `manifest.json`| MV3 manifest, content script + DNR rule registration           |
| `content.js`   | All page logic (hiding, hover preview, button promotion, alarm)|
| `content.css`  | Instant-hide CSS, tooltip styles, pink alarm                   |
| `rules.json`   | DNR block rules for hidden category images                     |

## Notes

- The extension only matches `*.p2pbg.com` pages.
- `declarativeNetRequest` is used read-only (block rules shipped with the extension); no `webRequest` permission is needed.
- If the site changes its markup, expect the pink background — update the selectors in `content.js` / `HIDE_CATEGORY_IDS` / `HIDE_ALT_TEXTS` and the `regexFilter` in `rules.json` to match.
