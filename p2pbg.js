(() => {
  "use strict";

  // Pages we generate for the standalone preview tab carry this marker;
  // the cleanup/integrity logic below must not run on them.
  if (document.documentElement?.dataset.p2pPreviewTab === "1") return;

  const IS_P2PBG = /(^|\.)p2pbg\.com$/.test(location.hostname);

  // All categories under the site's XXX filter group
  const HIDE_ALT_TEXTS = new Set([
    "XXX",
    "XXX Pictures",
    "BG Amateurs",
    "Hentai",
    "XXX 4K",
    "XXX VR",
    "XXX OF",
    "XXX HD",
  ]);
  const HIDE_CATEGORY_IDS = new Set(["13", "32", "48", "53", "54", "56", "61", "66"]);

  const RECOMMENDED_SELECTORS = [
    "section.torrent-index__table-shell--recommended",
    "table.torrent-index__table--recommended",
    // Fallback matching the DevTools path you shared
    "#bodyarea > table > tbody > tr > td:nth-child(4) > div.torrent-index > section.torrent-index__table-shell.torrent-index__table-shell--recommended > div > table",
  ];

  const PREVIEW_WIDTH = 280;
  const POINTER_OFFSET_X = 16;
  const POINTER_OFFSET_Y = 16;

  let activeTarget = null;
  let tip = null;
  let tipImg = null;
  let pointerX = 0;
  let pointerY = 0;
  const preloadedSrcs = new Set();

  function ensureTip() {
    if (tip) return tip;
    tip = document.createElement("div");
    tip.id = "p2pbg-cleanup-preview";
    tip.setAttribute("aria-hidden", "true");

    tipImg = document.createElement("img");
    tipImg.alt = "";
    tipImg.width = PREVIEW_WIDTH;
    tipImg.decoding = "async";
    tip.appendChild(tipImg);

    document.documentElement.appendChild(tip);
    return tip;
  }

  function hideTip() {
    activeTarget = null;
    const el = tip || document.getElementById("p2pbg-cleanup-preview");
    if (!el) return;
    el.classList.remove("is-visible");
    if (tipImg) tipImg.removeAttribute("src");
  }

  function decodeEntities(value) {
    return value
      .replace(/&quot;/g, '"')
      .replace(/&#0?39;/g, "'")
      .replace(/&apos;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&");
  }

  function extractImageSrc(overlibHtml) {
    if (!overlibHtml) return null;
    // Fast path: avoid DOMParser on every hover. The (?:^|\s) guard keeps us
    // from matching inside other attribute names such as data-src=.
    const match = overlibHtml.match(
      /(?:^|\s)src\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i
    );
    const raw = match?.[1] ?? match?.[2] ?? match?.[3];
    if (raw) return decodeEntities(raw);
    const doc = new DOMParser().parseFromString(overlibHtml, "text/html");
    return doc.querySelector("img[src]")?.getAttribute("src") || null;
  }

  // Cached per-link extraction so repeated clean() passes don't re-parse.
  function overlibSrcFor(link) {
    if (!link) return null;
    if (link.dataset.p2pOverlibSrc !== undefined) {
      return link.dataset.p2pOverlibSrc || null;
    }
    const src = extractImageSrc(link.getAttribute("data-overlib"));
    link.dataset.p2pOverlibSrc = src || "";
    return src;
  }

  function findPosterSrc(fromEl) {
    const row = fromEl.closest("tr.torrent-index__row") || fromEl.closest("tr");
    if (row?.dataset.p2pPosterSrc) return row.dataset.p2pPosterSrc;

    const scope =
      row?.querySelector(".torrent-index__name") ||
      fromEl.closest(".torrent-index__name") ||
      fromEl.parentElement;
    if (!scope) return null;

    const posterLink =
      scope.querySelector("a.torrent-list-meta-link:has(img.torrent-list-meta-icon--poster)") ||
      [...scope.querySelectorAll("a.torrent-list-meta-link[data-overlib]")].find((a) =>
        /src\s*=/i.test(a.getAttribute("data-overlib") || "")
      );
    const overlibLink =
      [...scope.querySelectorAll("a[data-overlib]")].find((a) =>
        /src\s*=/i.test(a.getAttribute("data-overlib") || "")
      );

    const src = overlibSrcFor(posterLink) || overlibSrcFor(overlibLink);
    if (src && row) row.dataset.p2pPosterSrc = src;
    return src;
  }

  function positionTipAtPointer() {
    const tipEl = ensureTip();
    if (!tipEl.classList.contains("is-visible")) return;

    const tipRect = tipEl.getBoundingClientRect();
    const margin = 8;
    let left = pointerX + POINTER_OFFSET_X;
    let top = pointerY + POINTER_OFFSET_Y;

    if (left + tipRect.width > window.innerWidth - margin) {
      left = pointerX - tipRect.width - POINTER_OFFSET_X;
    }
    if (left < margin) left = margin;

    if (top + tipRect.height > window.innerHeight - margin) {
      top = pointerY - tipRect.height - POINTER_OFFSET_Y;
    }
    if (top < margin) top = margin;

    tipEl.style.left = `${Math.round(left)}px`;
    tipEl.style.top = `${Math.round(top)}px`;
  }

  function showTipFor(el) {
    const src = findPosterSrc(el);
    if (!src) {
      hideTip();
      return;
    }

    const tipEl = ensureTip();
    if (tipImg.getAttribute("src") !== src) tipImg.src = src;
    tipEl.classList.add("is-visible");
    positionTipAtPointer();

    if (!tipImg.complete) {
      tipImg.addEventListener("load", positionTipAtPointer, { once: true });
    }
  }

  function onPreviewEnter(event) {
    const target = event.currentTarget;
    if (typeof event.clientX === "number") {
      pointerX = event.clientX;
      pointerY = event.clientY;
    } else {
      // Focus has no pointer coordinates; anchor the tip to the element.
      const rect = target.getBoundingClientRect();
      pointerX = rect.left;
      pointerY = rect.top;
    }
    activeTarget = target;
    showTipFor(target);
  }

  function onPreviewMove(event) {
    pointerX = event.clientX;
    pointerY = event.clientY;
    if (activeTarget === event.currentTarget) positionTipAtPointer();
  }

  function onPreviewLeave() {
    hideTip();
  }

  function bindPreviewHover(el, { focusable = false } = {}) {
    if (el.dataset.p2pPreviewBound === "1") return;
    el.dataset.p2pPreviewBound = "1";
    el.addEventListener("mouseenter", onPreviewEnter);
    el.addEventListener("mousemove", onPreviewMove);
    el.addEventListener("mouseleave", onPreviewLeave);
    if (focusable) {
      el.addEventListener("focus", onPreviewEnter);
      el.addEventListener("blur", hideTip);
    }
  }

  function isTitleLink(anchor) {
    if (!(anchor instanceof HTMLAnchorElement)) return false;
    if (!anchor.closest(".torrent-index__name")) return false;
    if (anchor.classList.contains("torrent-list-meta-link")) return false;
    if (anchor.querySelector("img.torrent-list-meta-icon--magnet")) return false;
    return true;
  }

  function wirePreviewHover() {
    document.querySelectorAll(".torrent-index__name > a[href]").forEach((link) => {
      if (!isTitleLink(link)) return;
      bindPreviewHover(link, { focusable: true });
    });

    document.querySelectorAll("img.torrent-index__category-image").forEach((img) => {
      bindPreviewHover(img);
    });
  }

  function preloadSrc(src) {
    if (!src || preloadedSrcs.has(src)) return;
    preloadedSrcs.add(src);

    const img = new Image();
    img.decoding = "async";
    img.loading = "eager";
    img.src = src;
  }

  function preloadAllPosterImages() {
    document
      .querySelectorAll("a.torrent-list-meta-link[data-overlib]")
      .forEach((link) => {
        const src = overlibSrcFor(link);
        if (src) preloadSrc(src);
      });
  }

  // Poster preloading is deferred until every download button has been
  // promoted (or its fetch failed), so the button swap is what the user
  // sees first and the poster fetches never compete with the API calls.
  let posterPreloadScheduled = false;
  function schedulePosterPreload() {
    if (posterPreloadScheduled) return;
    posterPreloadScheduled = true;
    const run = () => {
      posterPreloadScheduled = false;
      // New rows may have arrived (scroll/pagination) with fetches still
      // pending or waiting out a retry backoff; hold the posters back
      // until those buttons are in too (or their retries run out).
      if (rowsPendingPromotion(true).length) {
        schedulePosterPreload();
        return;
      }
      preloadAllPosterImages();
    };
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(run, { timeout: 3000 });
    } else {
      setTimeout(run, 300);
    }
  }

  function removeRecommendedBlocks() {
    for (const selector of RECOMMENDED_SELECTORS) {
      document.querySelectorAll(selector).forEach((el) => {
        const section = el.closest("section.torrent-index__table-shell--recommended") || el;
        section.remove();
      });
    }
  }

  function categoryIdFromHref(href) {
    if (!href) return null;
    try {
      const url = new URL(href, location.origin);
      return url.searchParams.get("category");
    } catch {
      const match = href.match(/[?&]category=(\d+)/);
      return match?.[1] || null;
    }
  }

  function shouldHideCategoryImage(img) {
    const alt = (img.alt || "").trim();
    if (HIDE_ALT_TEXTS.has(alt) || /^XXX\b/i.test(alt)) return true;

    const link = img.closest("a[href]");
    const categoryId = categoryIdFromHref(link?.getAttribute("href"));
    return categoryId != null && HIDE_CATEGORY_IDS.has(categoryId);
  }

  function removeRowWithPreview(row) {
    const previewId = row.getAttribute("data-preview-card");
    const next = row.nextElementSibling;
    if (
      next &&
      (next.classList.contains("torrent-index__preview-row") ||
        (previewId && next.id === previewId))
    ) {
      next.remove();
    }
    row.remove();
  }

  function removeRowsByCategoryAlt() {
    const images = document.querySelectorAll("img.torrent-index__category-image");
    for (const img of images) {
      if (!shouldHideCategoryImage(img)) continue;

      const row = img.closest("tr.torrent-index__row") || img.closest("tr");
      if (!row) {
        img.remove();
        continue;
      }
      removeRowWithPreview(row);
    }
  }

  // CSS hides any row whose link carries a hidden category id; match that
  // here so rows without a .torrent-index__category-image are also removed
  // from the DOM (not just visually hidden) along with their preview rows.
  function removeRowsByCategoryLink() {
    const links = document.querySelectorAll('tr.torrent-index__row a[href*="category="]');
    for (const link of links) {
      const categoryId = categoryIdFromHref(link.getAttribute("href"));
      if (categoryId == null || !HIDE_CATEGORY_IDS.has(categoryId)) continue;

      const row = link.closest("tr");
      if (row?.isConnected) removeRowWithPreview(row);
    }
  }

  function wireCategoryAutoSubmit() {
    document
      .querySelectorAll('form.torrent-index__filters select.torrent-index__select[name="category"]')
      .forEach((select) => {
        if (select.dataset.p2pAutoSubmitBound === "1") return;
        select.dataset.p2pAutoSubmitBound = "1";
        select.addEventListener("change", () => {
          const form = select.closest("form");
          if (!form) return;
          if (typeof form.requestSubmit === "function") form.requestSubmit();
          else form.submit();
        });
      });
  }

  // Replace the marketplace "Свали" cell with the real primary download
  // button from /api/torrent/preview/{hash} (same as the open submenu toolbar).
  const downloadPromoteInFlight = new Set();
  // hash -> { tries, nextAt }: failed fetches retry with backoff instead of
  // being permanently abandoned (e.g. a transient 429/500).
  const downloadPromoteTries = new Map();
  const DOWNLOAD_FETCH_CONCURRENCY = 6;
  const DOWNLOAD_FETCH_TIMEOUT_MS = 15000;
  const DOWNLOAD_MAX_TRIES = 3;
  const THANKS_FETCH_TIMEOUT_MS = 15000;
  // Consecutive OK preview responses without a primary action button —
  // a high count means the preview API markup changed site-wide.
  const PREVIEW_API_MISSING_PRIMARY_LIMIT = 8;
  let previewApiMissingPrimary = 0;
  let downloadPromoteQueue = Promise.resolve();

  function getDownloadCell(row) {
    return row?.querySelector(":scope > td:nth-child(3)") || null;
  }

  function extractPrimaryAction(html) {
    if (!html) return null;
    const doc = new DOMParser().parseFromString(html, "text/html");
    return doc.querySelector(
      "a.torrent-preview-action.torrent-preview-action--primary"
    );
  }

  // The promoted action is our marker: the listing renderer may replace
  // row contents while a fetch is pending, so check the cell's DOM rather
  // than trusting a hash-level "done" flag.
  function rowHasDownloadAction(row) {
    return !!getDownloadCell(row)?.querySelector("a.p2pbg-cleanup-download");
  }

  function promotePrimaryIntoRow(row, primaryEl) {
    if (!row || !primaryEl) return false;
    const cell = getDownloadCell(row);
    if (!cell || cell.querySelector("a.p2pbg-cleanup-download")) return false;

    const clone = primaryEl.cloneNode(true);
    clone.classList.add("p2pbg-cleanup-download");
    cell.replaceChildren(clone);
    return true;
  }

  function promoteFromOpenPreviews() {
    document
      .querySelectorAll(
        "tr.torrent-index__preview-row a.torrent-preview-action.torrent-preview-action--primary"
      )
      .forEach((btn) => {
        const previewRow = btn.closest("tr.torrent-index__preview-row");
        const hash = previewRow?.id;
        if (!hash) return;
        const row = document.querySelector(
          `tr.torrent-index__row[data-preview-card="${CSS.escape(hash)}"]`
        );
        if (promotePrimaryIntoRow(row, btn)) {
          downloadPromoteTries.delete(hash);
        }
      });
  }

  function downloadPromoteEligible(hash) {
    const state = downloadPromoteTries.get(hash);
    if (!state) return true;
    return state.tries < DOWNLOAD_MAX_TRIES && Date.now() >= state.nextAt;
  }

  function noteDownloadPromoteFailure(hash) {
    const state = downloadPromoteTries.get(hash) || { tries: 0, nextAt: 0 };
    state.tries += 1;
    state.nextAt = Date.now() + Math.min(state.tries * 8000, 30000);
    downloadPromoteTries.set(hash, state);
    // Retry later even if the page stays static (no mutations to retrigger
    // clean()). Once tries are exhausted the hash is permanently ineligible,
    // so don't bother scheduling a scan for it.
    if (state.tries < DOWNLOAD_MAX_TRIES) {
      setTimeout(promoteDownloadButtons, state.nextAt - Date.now());
    }
  }

  // Shared fetch for /api/torrent/preview/{hash}: used both to promote the
  // download button and to fill the standalone preview tab, so a click on an
  // already-promoted row doesn't repeat the same request.
  async function fetchPreviewContent(hash) {
    const res = await fetch(`/api/torrent/preview/${encodeURIComponent(hash)}`, {
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(DOWNLOAD_FETCH_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return data?.content || "";
  }

  function cachePreviewTabContent(hash, content) {
    if (!content) return;
    previewTabCache.set(hash, content);
    // Bound memory: evict the oldest entry (Map iterates in insertion order).
    if (previewTabCache.size > PREVIEW_TAB_CACHE_MAX) {
      previewTabCache.delete(previewTabCache.keys().next().value);
    }
  }

  async function fetchAndPromoteDownload(hash, row) {
    if (
      !hash ||
      !row ||
      downloadPromoteInFlight.has(hash) ||
      !downloadPromoteEligible(hash) ||
      rowHasDownloadAction(row)
    ) {
      return;
    }

    downloadPromoteInFlight.add(hash);
    try {
      // This row may still lack the action even though the hash's preview
      // content was already fetched (e.g. a re-rendered row for the same
      // torrent), so serve it from the preview cache instead of skipping
      // it or refetching.
      let content = previewTabCache.get(hash);
      if (content == null) {
        content = await fetchPreviewContent(hash);
        cachePreviewTabContent(hash, content);
      }
      const primary = extractPrimaryAction(content);
      if (primary) {
        previewApiMissingPrimary = 0;
        // The row may have been re-used for a different torrent while the
        // fetch was in flight — only promote if it still shows this hash.
        if (
          row.isConnected &&
          row.getAttribute("data-preview-card") === hash &&
          promotePrimaryIntoRow(row, primary)
        ) {
          downloadPromoteTries.delete(hash);
          return;
        }
      } else {
        previewApiMissingPrimary += 1;
        if (previewApiMissingPrimary >= PREVIEW_API_MISSING_PRIMARY_LIMIT) {
          flagSiteChange("preview API no longer returns a primary action");
        }
      }
      noteDownloadPromoteFailure(hash);
    } catch {
      // Keep the original marketplace link on failure.
      noteDownloadPromoteFailure(hash);
    } finally {
      downloadPromoteInFlight.delete(hash);
    }
  }

  // includeBackoff also counts rows waiting out a retry delay — they are
  // not fetchable yet but still expect a button, so poster preloading
  // must keep waiting for them (unlike rows whose tries are exhausted).
  function rowsPendingPromotion(includeBackoff = false) {
    return [...document.querySelectorAll("tr.torrent-index__row[data-preview-card]")].filter(
      (row) => {
        const hash = row.getAttribute("data-preview-card");
        if (!hash || rowHasDownloadAction(row)) return false;
        if (downloadPromoteInFlight.has(hash) || downloadPromoteEligible(hash)) {
          return true;
        }
        if (!includeBackoff) return false;
        const state = downloadPromoteTries.get(hash);
        return !!state && state.tries < DOWNLOAD_MAX_TRIES;
      }
    );
  }

  // Rows inside the viewport get their buttons first; the rest follow in
  // DOM order so the swap the user is looking at isn't queued behind
  // below-the-fold fetches.
  function promotionPriority(row) {
    const rect = row.getBoundingClientRect();
    return rect.bottom < 0 || rect.top > window.innerHeight ? 1 : 0;
  }

  let downloadPromoteActive = false;

  function promoteDownloadButtons() {
    promoteFromOpenPreviews();
    if (downloadPromoteActive) return;
    downloadPromoteActive = true;

    const drain = async () => {
      try {
        for (;;) {
          const pending = rowsPendingPromotion()
            .filter(
              (row) =>
                !downloadPromoteInFlight.has(row.getAttribute("data-preview-card"))
            )
            .sort((a, b) => promotionPriority(a) - promotionPriority(b));
          if (!pending.length) break;
          await Promise.all(
            pending
              .slice(0, DOWNLOAD_FETCH_CONCURRENCY)
              .map((row) =>
                fetchAndPromoteDownload(row.getAttribute("data-preview-card"), row)
              )
          );
        }
      } finally {
        downloadPromoteActive = false;
      }
    };

    downloadPromoteQueue = downloadPromoteQueue
      .then(drain)
      .then(schedulePosterPreload, schedulePosterPreload);
  }

  // Visual alarm: when the site's markup or API drift from what this
  // extension expects, paint the page pink so the breakage is obvious.
  let siteChangeFlagged = false;
  function flagSiteChange(reason) {
    if (siteChangeFlagged) return;
    siteChangeFlagged = true;
    console.warn("[P2PBG Cleanup] Site may have changed:", reason);
    document.documentElement.classList.add("p2pbg-site-changed");
  }

  function checkSiteIntegrity() {
    if (siteChangeFlagged) return;

    const indexForm = document.querySelector(
      'form select[name="category"], form.torrent-index__filters'
    );
    const indexRows = document.querySelectorAll("tr.torrent-index__row");
    const nameCells = document.querySelectorAll(".torrent-index__name");
    const catImages = document.querySelectorAll("img.torrent-index__category-image");

    // Not a torrent index page (login, profile, details, etc.) — skip.
    if (
      !indexForm &&
      !indexRows.length &&
      !nameCells.length &&
      !catImages.length &&
      !document.querySelector("tr.torrent-index__preview-row")
    ) {
      return;
    }

    // Index page rendered but every markup hook we rely on is gone —
    // the site likely renamed its classes/structure.
    const hooksAlive =
      indexRows.length > 0 ||
      nameCells.length > 0 ||
      catImages.length > 0 ||
      !!document.querySelector(
        "tr.torrent-index__row[data-preview-card], select.torrent-index__select[name='category']"
      );

    if (!hooksAlive) {
      flagSiteChange("torrent index markup hooks missing");
    }
  }

  // ---------- open torrent preview in a new tab ----------
  // Title links call showPreview(hash) inline, which toggles the drawer row.
  // We intercept click/auxclick in the capture phase (before the inline
  // handler), fetch /api/torrent/preview/{hash} — the same payload the
  // drawer uses — and write it into a new tab that recreates the page
  // environment the preview markup expects: all of the site's stylesheets,
  // the page backdrop, and the modal overlays. The tab's CSP (inherited from
  // the opener) forbids scripts, so interactivity is wired from here —
  // about:blank is same-origin and fully reachable via win.document.
  const previewTabCache = new Map();
  const PREVIEW_TAB_CACHE_MAX = 20;

  // Latest thanks balance reported by a successful POST. The balance is
  // account-wide, so it is applied to every thank button — including
  // preview tabs whose cached HTML still carries the pre-payment value.
  let accountThanksBalance = null;
  let accountThanksBalanceDisplay = "";

  // window.torrentIndexConfig lives in the page's MAIN world, which
  // isolated content scripts cannot see. p2pbg-bridge.js (MAIN world)
  // publishes the fields we need as JSON on <html
  // data-p2p-torrent-index-config>; fall back to the page global in case
  // this script ever runs in the MAIN world itself.
  function readTorrentIndexConfig() {
    try {
      const raw = document.documentElement?.dataset.p2pTorrentIndexConfig;
      if (raw) return JSON.parse(raw);
    } catch {
      // Malformed JSON — fall through to the page global.
    }
    return window.torrentIndexConfig || {};
  }

  function escapeHtmlText(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // The site scatters <link>/<style> through the body (e.g. torrent-index.css
  // sits next to the torrent table), so collect them document-wide and dedupe.
  function collectPreviewTabStyles() {
    const seen = new Set();
    const parts = [];
    document
      .querySelectorAll("link[rel='stylesheet'], style")
      .forEach((el) => {
        const key =
          el.tagName === "LINK"
            ? el.href
            : el.textContent.length > 4000
              ? el.textContent.slice(0, 4000)
              : el.textContent;
        if (seen.has(key)) return;
        seen.add(key);
        parts.push(el.outerHTML);
      });
    return parts.join("");
  }

  function collectPreviewTabBodyExtras() {
    const parts = [];
    ["catalogue-trailer-modal", "torrent-thanks-modal", "p2p-confirm"].forEach(
      (id) => {
        const el = document.getElementById(id);
        if (!el) return;
        // The site's trailer iframe carries both `allow="…fullscreen…"` and a
        // legacy `allowfullscreen` attribute; the browser warns that `allow`
        // takes precedence, so drop the redundant one.
        parts.push(
          el.outerHTML.replace(/\s+allowfullscreen(="[^"]*")?/gi, "")
        );
      }
    );
    return parts.join("");
  }

  // The page backdrop comes from theme CSS/JS; read the computed values so
  // the standalone tab matches whatever theme the user has active.
  function collectPageBackground() {
    const read = (el) => {
      const cs = getComputedStyle(el);
      const decls = [];
      if (cs.backgroundColor && cs.backgroundColor !== "rgba(0, 0, 0, 0)") {
        decls.push(`background-color:${cs.backgroundColor};`);
      }
      if (cs.backgroundImage && cs.backgroundImage !== "none") {
        decls.push(`background-image:${cs.backgroundImage};`);
        decls.push(`background-repeat:${cs.backgroundRepeat};`);
        decls.push(`background-position:${cs.backgroundPosition};`);
        decls.push(`background-size:${cs.backgroundSize};`);
        decls.push(`background-attachment:${cs.backgroundAttachment};`);
      }
      return decls.join("");
    };
    // The body's theme backdrop wins; fall back to the root element.
    return read(document.body) || read(document.documentElement);
  }

  function buildPreviewTabHtml(content, title) {
    return (
      "<!DOCTYPE html><html data-p2p-preview-tab=\"1\"><head>" +
      '<meta charset="utf-8">' +
      `<base href="${location.origin}/">` +
      `<title>${escapeHtmlText(title)}</title>` +
      collectPreviewTabStyles() +
      `</head><body class="${escapeHtmlText(document.body.className)}">` +
      `<style>body{${collectPageBackground()}}` +
      ".p2p-preview-wrap{padding:16px;max-width:1100px;margin:0 auto;}</style>" +
      `<div class="torrent-card__preview-inner p2p-preview-wrap">${content}</div>` +
      collectPreviewTabBodyExtras() +
      `</body></html>`
    );
  }

  // Ports of the behaviours the site's torrent-index.js / rating.js provide,
  // re-targeted at the preview tab's document. Everything runs in this
  // (opener) realm, so fetches carry the session cookies and CSRF token.
  function wirePreviewTab(win, torrentHash) {
    const doc = win.document;
    const config = readTorrentIndexConfig();
    const thanksMessages = config.thanksMessages || {};
    const favoriteMessages = config.favoriteMessages || {};
    const favoriteRoutes = config.favoriteRoutes || {};
    const csrfToken =
      document.querySelector('meta[name="csrf-token"]')?.content || "";

    const byId = (id) => doc.getElementById(id);
    const trailerModal = byId("catalogue-trailer-modal");
    const trailerTitleNode = byId("catalogue-trailer-title");
    const trailerFrame = byId("catalogue-trailer-frame");
    const trailerExternalLink = byId("catalogue-trailer-external");
    const thanksModal = byId("torrent-thanks-modal");
    const thanksTitleNode = byId("torrent-thanks-title");
    const thanksBalanceNode = byId("torrent-thanks-balance");
    const thanksPresetsNode = byId("torrent-thanks-presets");
    const thanksCustomInput = byId("torrent-thanks-custom-amount");
    const thanksSubmitButton = byId("torrent-thanks-submit");
    const thanksNoticeNode = byId("torrent-thanks-notice");
    const confirmOverlay = byId("p2p-confirm");
    const confirmMessage = byId("p2p-confirm-message");
    const confirmYes = byId("p2p-confirm-yes");
    const confirmNo = byId("p2p-confirm-no");

    // Tabs written before a successful thanks POST still carry the old
    // balance in their markup; apply the latest account balance.
    if (accountThanksBalance != null) {
      syncThanksButtons(accountThanksBalance, accountThanksBalanceDisplay);
    }

    // Inline onclick handlers in the preview markup call window.p2pConfirm.
    // The tab's CSP blocks inline handlers, so onclick="p2pConfirm(...)"
    // calls are routed through the delegated click handler below instead.
    function confirmArgsFromOnclick(onclick) {
      const call = /p2pConfirm\s*\(([^)]*)\)/.exec(onclick);
      if (!call) return null;
      const args = [];
      const re = /"([^"]*)"|'([^']*)'|([^,\s]+)/g;
      let m;
      while ((m = re.exec(call[1])) !== null && args.length < 2) {
        args.push(m[1] ?? m[2] ?? m[3] ?? "");
      }
      return args.length ? { url: args[0], text: args[1] || "" } : null;
    }

    let pendingUrl = "";
    win.p2pConfirm = function (url, text) {
      pendingUrl = url || "";
      if (confirmMessage) confirmMessage.textContent = text || "";
      if (confirmOverlay) confirmOverlay.style.display = "block";
      return false;
    };
    function closeConfirm() {
      if (confirmOverlay) confirmOverlay.style.display = "none";
      pendingUrl = "";
    }
    confirmYes?.addEventListener("click", () => {
      // pendingUrl comes from the site's inline p2pConfirm(url, text)
      // handlers — normally a URL string, but submit-capable objects
      // (e.g. a form) are handled too just in case.
      if (pendingUrl && typeof pendingUrl.submit === "function") {
        pendingUrl.submit();
      } else if (pendingUrl) {
        win.location.href = pendingUrl;
      }
      closeConfirm();
    });
    confirmNo?.addEventListener("click", closeConfirm);
    confirmOverlay?.addEventListener("click", (e) => {
      if (e.target === confirmOverlay) closeConfirm();
    });

    // --- trailer modal ---
    function closeTrailerModal() {
      if (!trailerModal) return;
      trailerModal.classList.remove("is-visible");
      trailerModal.hidden = true;
      if (trailerFrame) trailerFrame.src = "";
      doc.body.style.overflow = "";
    }
    function openTrailerModal(button) {
      if (!trailerModal || !button) return;
      const embedUrl = button.getAttribute("data-trailer-embed-url") || "";
      if (!embedUrl) return;
      if (trailerTitleNode)
        trailerTitleNode.textContent =
          button.getAttribute("data-trailer-title") || "";
      if (trailerFrame) trailerFrame.src = embedUrl;
      if (trailerExternalLink)
        trailerExternalLink.href =
          button.getAttribute("data-trailer-external-url") || embedUrl;
      trailerModal.hidden = false;
      trailerModal.classList.add("is-visible");
      doc.body.style.overflow = "hidden";
    }

    // --- thanks modal ---
    let thanksState = null;
    function formatThanksAmount(value) {
      const numeric = Number(value || 0);
      if (!Number.isFinite(numeric)) return "0";
      return Math.abs(numeric - Math.round(numeric)) < 0.00001
        ? String(Math.round(numeric))
        : numeric.toFixed(2);
    }
    function setThanksNotice(message, tone) {
      if (!thanksNoticeNode) return;
      thanksNoticeNode.textContent = message || "";
      thanksNoticeNode.hidden = !message;
      thanksNoticeNode.setAttribute("data-tone", tone || "");
    }
    // The balance is account-wide: update every thank button in the tab,
    // not just the ones sharing this POST url.
    function syncThanksButtons(balance, balanceDisplay) {
      doc.querySelectorAll("[data-thank-url]").forEach((node) => {
        node.setAttribute("data-thank-balance", String(balance));
        node.setAttribute("data-thank-balance-display", balanceDisplay);
      });
    }
    function updateThanksSubmitState() {
      if (!thanksSubmitButton || !thanksState) return;
      if (thanksState.sending) {
        thanksSubmitButton.disabled = true;
        return;
      }
      const amount = thanksCustomInput
        ? Number(thanksCustomInput.value)
        : Number.NaN;
      thanksSubmitButton.disabled =
        !Number.isFinite(amount) ||
        amount <= 0 ||
        amount > thanksState.balance;
    }
    function renderThanksPresets() {
      if (!thanksPresetsNode || !thanksBalanceNode || !thanksState) return;
      thanksBalanceNode.textContent = thanksState.balanceDisplay;
      thanksPresetsNode.textContent = "";
      thanksState.presets.forEach((amount) => {
        const button = doc.createElement("button");
        button.type = "button";
        button.className = "catalogue-trailer-button torrent-thanks-button";
        button.textContent = (thanksMessages.sendSb || "").replace(
          ":amount",
          formatThanksAmount(amount)
        );
        button.disabled =
          thanksState.sending || amount > thanksState.balance;
        button.addEventListener("click", () => submitThanksAmount(amount));
        thanksPresetsNode.appendChild(button);
      });
      updateThanksSubmitState();
    }
    function closeThanksModal() {
      if (!thanksModal || (thanksState && thanksState.sending)) return;
      thanksModal.classList.remove("is-visible");
      thanksModal.hidden = true;
      thanksState = null;
      if (thanksCustomInput) thanksCustomInput.value = "";
      setThanksNotice("", "");
      doc.body.style.overflow = "";
    }
    function openThanksModal(button) {
      if (!thanksModal) return;
      thanksState = {
        url: button.getAttribute("data-thank-url") || "",
        title:
          button.getAttribute("data-thank-title") ||
          thanksMessages.title ||
          "",
        balance:
          accountThanksBalance ??
          Number(button.getAttribute("data-thank-balance") || "0"),
        balanceDisplay:
          accountThanksBalanceDisplay ||
          button.getAttribute("data-thank-balance-display") ||
          "0",
        presets: (button.getAttribute("data-thank-presets") || "")
          .split(",")
          .map((v) => Number(v))
          .filter((v) => Number.isFinite(v) && v > 0),
        sending: false,
      };
      if (thanksTitleNode) thanksTitleNode.textContent = thanksState.title;
      if (thanksCustomInput) thanksCustomInput.value = "";
      setThanksNotice(
        thanksState.balance <= 0 ? thanksMessages.noBalance : "",
        thanksState.balance <= 0 ? "error" : ""
      );
      renderThanksPresets();
      thanksModal.hidden = false;
      thanksModal.classList.add("is-visible");
      doc.body.style.overflow = "hidden";
    }
    // Best-effort balance refresh after a timed-out thanks POST: refetch
    // this torrent's preview and read the balance the site now reports
    // for the same thank endpoint.
    async function refreshThanksBalance() {
      if (!torrentHash || !thanksState) return;
      try {
        const content = await fetchPreviewContent(torrentHash);
        const parsed = new DOMParser().parseFromString(
          content,
          "text/html"
        );
        const node = [...parsed.querySelectorAll("[data-thank-url]")].find(
          (el) => el.getAttribute("data-thank-url") === thanksState.url
        );
        if (!node) return;
        const balance = Number(node.getAttribute("data-thank-balance") || "0");
        if (!Number.isFinite(balance)) return;
        thanksState.balance = balance;
        thanksState.balanceDisplay =
          node.getAttribute("data-thank-balance-display") ||
          formatThanksAmount(balance);
        accountThanksBalance = balance;
        accountThanksBalanceDisplay = thanksState.balanceDisplay;
        syncThanksButtons(balance, thanksState.balanceDisplay);
      } catch {
        // Refresh is best-effort; the timeout notice still explains it.
      }
    }

    function submitThanksAmount(amount) {
      if (!thanksState || thanksState.sending) return;
      amount = Number(amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        setThanksNotice(thanksMessages.invalidAmount, "error");
        return;
      }
      if (amount > thanksState.balance) {
        setThanksNotice(thanksMessages.insufficient, "error");
        return;
      }
      thanksState.sending = true;
      setThanksNotice("", "");
      renderThanksPresets();
      fetch(thanksState.url, {
        method: "POST",
        credentials: "same-origin",
        signal: AbortSignal.timeout(THANKS_FETCH_TIMEOUT_MS),
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "X-CSRF-TOKEN": thanksModal
            ? thanksModal.getAttribute("data-csrf") || csrfToken
            : csrfToken,
          "X-Requested-With": "XMLHttpRequest",
        },
        body: new URLSearchParams({ amount: String(amount) }),
      })
        .then((response) =>
          response
            .json()
            .catch(() => ({
              ok: false,
              message: thanksMessages.invalidResponse,
            }))
            .then((payload) => ({ httpOk: response.ok, payload }))
        )
        .then((result) => {
          if (!result.httpOk || result.payload.ok !== true) {
            throw new Error(
              result.payload.message || thanksMessages.failed
            );
          }
          thanksState.balance = Number(result.payload.balance || 0);
          thanksState.balanceDisplay =
            result.payload.balanceDisplay ||
            formatThanksAmount(thanksState.balance);
          accountThanksBalance = thanksState.balance;
          accountThanksBalanceDisplay = thanksState.balanceDisplay;
          syncThanksButtons(
            thanksState.balance,
            thanksState.balanceDisplay
          );
          if (thanksCustomInput) thanksCustomInput.value = "";
          setThanksNotice(
            result.payload.message || thanksMessages.successFallback,
            "success"
          );
        })
        .catch(async (error) => {
          // A timed-out POST may still have been applied server-side, so
          // refresh the balance from a fresh preview before the user can
          // submit again (the finally block only runs once this settles).
          if (
            torrentHash &&
            error &&
            (error.name === "TimeoutError" || error.name === "AbortError")
          ) {
            await refreshThanksBalance();
          }
          setThanksNotice(
            error && error.message
              ? error.message
              : thanksMessages.failed,
            "error"
          );
        })
        .finally(() => {
          thanksState.sending = false;
          renderThanksPresets();
        });
    }

    // --- favorites ---
    function showToast(message, type) {
      const toast = doc.createElement("div");
      toast.textContent = message;
      toast.style.cssText =
        "position:fixed;top:16px;right:16px;z-index:9999;padding:12px 18px;border-radius:6px;font-size:13px;font-weight:700;box-shadow:0 4px 16px rgba(0,0,0,0.18);transition:opacity 0.3s ease;opacity:0;";
      if (type === "success") {
        toast.style.background = "#16723c";
        toast.style.color = "#fff";
      } else if (type === "error") {
        toast.style.background = "#c91c1c";
        toast.style.color = "#fff";
      } else {
        toast.style.background = "var(--p2p-poll-feedback-bg, #edf3f8)";
        toast.style.color = "var(--p2p-poll-card-text, #182538)";
      }
      doc.body.appendChild(toast);
      requestAnimationFrame(() => {
        toast.style.opacity = "1";
      });
      setTimeout(() => {
        toast.style.opacity = "0";
        setTimeout(() => toast.remove(), 300);
      }, 3000);
    }
    function syncFavoriteButtons(torrentId, isFavorited) {
      const label = isFavorited
        ? favoriteMessages.inFavorites
        : favoriteMessages.addFavorites;
      doc.querySelectorAll("[data-favorite-toggle]").forEach((node) => {
        if (
          parseInt(node.getAttribute("data-torrent-id") || "0", 10) !==
          torrentId
        ) {
          return;
        }
        if (isFavorited) {
          const link = doc.createElement("a");
          link.href = favoriteRoutes.index || "/favorites";
          link.className = node.className;
          link.style.textDecoration = "none";
          link.textContent = label;
          node.replaceWith(link);
          return;
        }
        node.textContent = label;
        node.setAttribute("data-is-favorited", isFavorited ? "1" : "0");
      });
    }
    function openFavoriteUpgrade(button, message, url) {
      const upgradeUrl =
        url ||
        button.getAttribute("data-favorite-upgrade-url") ||
        favoriteRoutes.upgrade ||
        "/marketplace";
      const upgradeMessage =
        message ||
        button.getAttribute("data-favorite-upgrade-message") ||
        favoriteMessages.upgradeRequired ||
        "Favorites are available for Super User and above. Open the Store?";
      if (typeof win.p2pConfirm === "function") {
        win.p2pConfirm(upgradeUrl, upgradeMessage);
        return;
      }
      if (win.confirm(upgradeMessage)) win.location.href = upgradeUrl;
    }
    async function handleFavoriteToggle(button) {
      if (button.getAttribute("data-favorite-upgrade") === "1") {
        openFavoriteUpgrade(button);
        return;
      }
      const torrentId = parseInt(
        button.getAttribute("data-torrent-id") || "0",
        10
      );
      const hash = button.getAttribute("data-torrent-hash") || "";
      if (!torrentId) return;
      button.disabled = true;
      try {
        const res = await fetch(favoriteRoutes.toggle, {
          method: "POST",
          credentials: "same-origin",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "X-CSRF-TOKEN": csrfToken,
            "X-Requested-With": "XMLHttpRequest",
          },
          body: JSON.stringify({ torrent_id: torrentId }),
        });
        const data = await res.json();
        if (!res.ok && data && data.code === "favorites_upgrade_required") {
          openFavoriteUpgrade(button, data.message, data.upgrade_url);
          return;
        }
        if (!res.ok || !data.success) {
          throw new Error(data.message || favoriteMessages.failed);
        }
        const isFavorited = data.action === "added";
        syncFavoriteButtons(torrentId, isFavorited);
        if (hash) previewTabCache.delete(hash);
        if (!isFavorited) {
          showToast(
            favoriteMessages.removedSuccess || "Removed from favorites",
            "success"
          );
        }
      } catch (error) {
        showToast(
          error && error.message ? error.message : favoriteMessages.failed,
          "error"
        );
      } finally {
        button.disabled = false;
      }
    }

    // --- star ratings (rating.js port) ---
    function getVotePayload(link) {
      try {
        const url = new URL(link.href, location.origin);
        const vote = url.searchParams.get("j") || "";
        const hash = url.searchParams.get("q") || "";
        const token = url.searchParams.get("t") || "";
        const units = url.searchParams.get("c") || "5";
        if (!vote || !hash || !token || !units) return null;
        return { vote, hash, token, units };
      } catch {
        return null;
      }
    }
    function applyRpcResponse(text) {
      const sep = text.indexOf("|");
      if (sep === -1) return false;
      const target = doc.getElementById(text.slice(0, sep));
      if (!target) return false;
      target.innerHTML = text.slice(sep + 1);
      return true;
    }
    async function sendVote(payload, fallbackUrl) {
      const list = doc.getElementById("unit_ul" + payload.hash);
      if (list) list.innerHTML = '<div class="loading"></div>';
      const params = new URLSearchParams({
        j: payload.vote,
        q: payload.hash,
        t: payload.token,
        c: payload.units,
      });
      try {
        const response = await fetch("/rpc.php?" + params.toString(), {
          method: "GET",
          credentials: "same-origin",
          headers: { "X-Requested-With": "XMLHttpRequest" },
        });
        if (!response.ok) throw new Error("HTTP " + response.status);
        const text = await response.text();
        if (!applyRpcResponse(text)) throw new Error("Unexpected RPC response");
      } catch {
        win.location.href = fallbackUrl;
      }
    }

    // --- delegation ---
    doc.addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof win.Element)) return;

      const trailerButton = target.closest("[data-trailer-open]");
      if (trailerButton) {
        event.preventDefault();
        openTrailerModal(trailerButton);
        return;
      }
      const thanksButton = target.closest("[data-thank-open]");
      if (thanksButton) {
        event.preventDefault();
        openThanksModal(thanksButton);
        return;
      }
      const favoriteButton = target.closest("[data-favorite-toggle]");
      if (favoriteButton) {
        event.preventDefault();
        handleFavoriteToggle(favoriteButton);
        return;
      }
      if (target.closest("[data-trailer-close]")) {
        event.preventDefault();
        closeTrailerModal();
        return;
      }
      if (target.closest("[data-thank-close]")) {
        event.preventDefault();
        closeThanksModal();
        return;
      }
      if (thanksSubmitButton && target.closest("#torrent-thanks-submit")) {
        event.preventDefault();
        submitThanksAmount(
          thanksCustomInput ? Number(thanksCustomInput.value) : NaN
        );
        return;
      }
      if (trailerModal && event.target === trailerModal) {
        closeTrailerModal();
        return;
      }
      if (thanksModal && event.target === thanksModal) {
        closeThanksModal();
        return;
      }

      // Inline onclick handlers are blocked by the tab's CSP, so markup
      // that asks for confirmation via onclick="p2pConfirm('url','text')"
      // is routed through the confirm overlay from here instead.
      const onclickEl = target.closest("[onclick]");
      if (onclickEl) {
        const args = confirmArgsFromOnclick(
          onclickEl.getAttribute("onclick") || ""
        );
        if (args) {
          event.preventDefault();
          win.p2pConfirm(args.url, args.text);
          return;
        }
      }

      const rater = target.closest("a.rater");
      if (rater) {
        const payload = getVotePayload(rater);
        if (payload) {
          event.preventDefault();
          sendVote(payload, rater.href);
        }
      }
    });

    thanksCustomInput?.addEventListener("input", updateThanksSubmitState);
    win.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      if (trailerModal && !trailerModal.hidden) closeTrailerModal();
      else if (thanksModal && !thanksModal.hidden) closeThanksModal();
    });
  }

  // The placeholder about:blank document is only safe to overwrite while
  // it is still the tab's active document — the user may have closed the
  // tab or navigated it elsewhere while the preview was being fetched.
  function previewTabWritable(win, placeholderDoc) {
    if (!win || win.closed || !placeholderDoc) return false;
    try {
      return win.document === placeholderDoc;
    } catch {
      return false;
    }
  }

  async function openPreviewTab(hash, link) {
    const title =
      (link.textContent || "").replace(/\s+/g, " ").trim() || "Preview";
    // Open synchronously inside the user gesture so popup blockers allow it;
    // the fetches happen after and we document.write() into this window.
    const win = window.open("about:blank", "_blank");
    let placeholderDoc = null;
    try {
      placeholderDoc = win ? win.document : null;
    } catch {
      // Cross-origin or already-gone tab — nothing we can write to.
    }
    let html;
    let content;
    try {
      content = previewTabCache.get(hash);
      if (content == null) {
        content = await fetchPreviewContent(hash);
        cachePreviewTabContent(hash, content);
      }
      if (!content) throw new Error("Preview response had no content");
      html = buildPreviewTabHtml(content, title);
    } catch {
      if (previewTabWritable(win, placeholderDoc)) {
        win.document.open();
        win.document.write(
          "<!DOCTYPE html><title>Error</title><p>Failed to load preview.</p>"
        );
        win.document.close();
      }
      return;
    }

    if (win && previewTabWritable(win, placeholderDoc)) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      wirePreviewTab(win, hash);
    } else if (!win) {
      // Popup was blocked — fall back to a blob tab (same-origin, but the
      // opener can no longer reach into it, so interactive bits degrade).
      const blobUrl = URL.createObjectURL(
        new Blob([html], { type: "text/html" })
      );
      window.open(blobUrl, "_blank");
      // Release the blob once the new tab has had time to load it.
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
    }
  }

  function handlePreviewLinkClick(event) {
    if (event.type === "auxclick" && event.button !== 1) return;
    // Let modified clicks (Ctrl/Cmd/Shift/Alt) keep their native
    // "open in new tab/window" behaviour instead of opening a preview tab.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const target = event.target;
    const link =
      target instanceof Element ? target.closest("a[href]") : null;
    if (!link || !isTitleLink(link)) return;

    const hash =
      link.closest("[data-preview-card]")?.getAttribute("data-preview-card") ||
      (link.getAttribute("onclick") || "").match(/showPreview\('([^']+)'\)/)?.[1];
    if (!hash) return;

    event.preventDefault();
    event.stopPropagation();
    openPreviewTab(hash, link);
  }

  function clean() {
    if (IS_P2PBG) {
      removeRecommendedBlocks();
      removeRowsByCategoryAlt();
      removeRowsByCategoryLink();
      wirePreviewHover();
      wireCategoryAutoSubmit();
      promoteDownloadButtons();
      checkSiteIntegrity();
    }
  }

  if (IS_P2PBG) {
    document.addEventListener("click", handlePreviewLinkClick, true);
    document.addEventListener("auxclick", handlePreviewLinkClick, true);
  }

  clean();

  // Throttle clean() so bursts of DOM mutations (infinite scroll, live
  // updates) don't trigger a full document scan on every animation frame.
  // clean() scans the whole document anyway, so coalescing mutations into
  // one pass loses nothing.
  let cleanTimer = null;
  let lastCleanAt = 0;
  const CLEAN_MIN_INTERVAL_MS = 100;
  const observer = new MutationObserver((mutations) => {
    const relevant = mutations.some((m) => {
      const t = m.target;
      if (t instanceof Element && t.closest("#p2pbg-cleanup-preview")) return false;
      if (m.addedNodes) {
        for (const n of m.addedNodes) {
          if (n instanceof Element && n.id === "p2pbg-cleanup-preview") return false;
        }
      }
      return true;
    });
    if (!relevant || cleanTimer !== null) return;
    const wait = Math.max(
      0,
      CLEAN_MIN_INTERVAL_MS - (performance.now() - lastCleanAt)
    );
    cleanTimer = setTimeout(() => {
      cleanTimer = null;
      lastCleanAt = performance.now();
      clean();
    }, wait);
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });

  window.addEventListener("scroll", hideTip, true);
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hideTip();
  });
})();
