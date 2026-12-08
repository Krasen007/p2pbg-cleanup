(() => {
  "use strict";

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
  // src -> object URL for posters already downloaded. Keeping the bytes
  // (not just warming the HTTP cache) means re-hovering never refetches,
  // even if the host sends no-store headers.
  const posterObjectUrls = new Map();
  const posterFetchInFlight = new Set();
  const POSTER_CACHE_MAX = 80;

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
    // Keep tipImg.src: dropping it forces a reload the next time the same
    // poster is hovered, and some poster hosts send no-store headers.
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
    // Rows can be re-used for a different torrent — only trust the cached
    // poster when it was stored for the row's current preview hash.
    const rowHash = row?.getAttribute("data-preview-card") || "";
    if (
      row?.dataset.p2pPosterSrc &&
      (row.dataset.p2pPosterHash || "") === rowHash
    ) {
      return row.dataset.p2pPosterSrc;
    }
    if (row?.dataset.p2pPosterSrc) {
      delete row.dataset.p2pPosterSrc;
      delete row.dataset.p2pPosterHash;
    }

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
    if (src && row) {
      row.dataset.p2pPosterSrc = src;
      row.dataset.p2pPosterHash = rowHash;
    }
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
    const displaySrc = posterObjectUrls.get(src) || src;
    if (tipImg.getAttribute("src") !== displaySrc) tipImg.src = displaySrc;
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

    // Warm the HTTP cache unconditionally — works for cross-origin
    // posters where fetch() would fail CORS.
    const img = new Image();
    img.decoding = "async";
    img.loading = "eager";
    img.src = src;

    // Additionally keep the bytes when a same-origin fetch succeeds, so
    // re-hovering never depends on the host's cache headers.
    if (posterObjectUrls.has(src) || posterFetchInFlight.has(src)) return;
    posterFetchInFlight.add(src);
    fetch(src, { credentials: "same-origin" })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.blob();
      })
      .then((blob) => {
        const objectUrl = URL.createObjectURL(blob);
        posterObjectUrls.set(src, objectUrl);
        // Bound memory: evict oldest entries, skipping the one the
        // tooltip is currently showing so its object URL stays valid.
        const displayedUrl = tipImg?.getAttribute("src");
        while (posterObjectUrls.size > POSTER_CACHE_MAX) {
          const oldestKey = [...posterObjectUrls.keys()].find(
            (key) => posterObjectUrls.get(key) !== displayedUrl
          );
          if (oldestKey === undefined) break;
          URL.revokeObjectURL(posterObjectUrls.get(oldestKey));
          posterObjectUrls.delete(oldestKey);
        }
        // A tooltip already showing this poster's remote URL can switch
        // to the local blob immediately.
        if (tipImg && tipImg.getAttribute("src") === src) {
          tipImg.src = objectUrl;
        }
      })
      .catch(() => {
        // Blob caching is best-effort; the Image() warm above already
        // ran, so leave preloadedSrcs alone.
      })
      .finally(() => posterFetchInFlight.delete(src));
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
      // until those buttons are in too (or their retries run out). Don't
      // poll here — promotion completion or the retry timer re-schedules
      // this check via promoteDownloadButtons().
      if (rowsPendingPromotion(true).length) return;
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
      let content = previewContentCache.get(hash);
      if (content == null) {
        content = await fetchPreviewContent(hash);
        cachePreviewContent(hash, content);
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

  // Fetched preview content is cached per hash so rows for the same
  // torrent don't repeat the /api/torrent/preview request.
  const previewContentCache = new Map();
  const PREVIEW_CONTENT_CACHE_MAX = 20;

  function cachePreviewContent(hash, content) {
    if (!content) return;
    previewContentCache.set(hash, content);
    // Bound memory: evict the oldest entry (Map iterates in insertion order).
    if (previewContentCache.size > PREVIEW_CONTENT_CACHE_MAX) {
      previewContentCache.delete(previewContentCache.keys().next().value);
    }
  }

  // Title links call showPreview(hash) inline, which toggles the site's
  // preview dropdown. Repoint them at the torrent's details page and drop
  // the inline handler so the href/status bar shows the real URL; the
  // capture-phase handler below still performs the navigation itself
  // because the site may trigger showPreview through other listeners.
  function wireDetailsNavigation() {
    document
      .querySelectorAll(".torrent-index__name > a[href]")
      .forEach((link) => {
        if (!isTitleLink(link) || link.dataset.p2pDetailsWired === "1") return;
        const hash =
          link.closest("[data-preview-card]")?.getAttribute("data-preview-card") ||
          (link.getAttribute("onclick") || "").match(
            /showPreview(['"]([^'"]+)['"])/
          )?.[1];
        if (!hash) return;
        link.dataset.p2pDetailsWired = "1";
        link.removeAttribute("onclick");
        link.href = `${location.origin}/torrents/${encodeURIComponent(hash)}`;
      });
  }

  function torrentHashForLink(link) {
    return (
      link.closest("[data-preview-card]")?.getAttribute("data-preview-card") ||
      (link.getAttribute("onclick") || "").match(
        /showPreview\(['"]([^'"]+)['"]\)/
      )?.[1] ||
      link.pathname.match(/\/torrents\/([^/]+)/)?.[1]
    );
  }

  // Intercept title-link clicks in the capture phase — before the site's
  // own handlers can preventDefault() and open the preview dropdown — and
  // navigate to the torrent's details page instead. Left click navigates
  // the same tab; middle click and modifier clicks open a new tab.
  function handleTorrentLinkClick(event) {
    const isAux = event.type === "auxclick";
    if (isAux && event.button !== 1) return;
    if (!isAux && event.button !== 0) return;
    const target = event.target;
    const link = target instanceof Element ? target.closest("a[href]") : null;
    if (!link || !isTitleLink(link)) return;

    const hash = torrentHashForLink(link);
    if (!hash) return;

    const url = `${location.origin}/torrents/${encodeURIComponent(hash)}`;
    event.preventDefault();
    event.stopPropagation();
    if (isAux || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      window.open(url, "_blank");
    } else {
      window.location.href = url;
    }
  }

  function clean() {
    if (IS_P2PBG) {
      removeRecommendedBlocks();
      removeRowsByCategoryAlt();
      removeRowsByCategoryLink();
      wirePreviewHover();
      wireCategoryAutoSubmit();
      wireDetailsNavigation();
      // Download posters as rows appear — preloadedSrcs dedupes repeats.
      preloadAllPosterImages();
      promoteDownloadButtons();
      checkSiteIntegrity();
    }
  }

  if (IS_P2PBG) {
    document.addEventListener("click", handleTorrentLinkClick, true);
    document.addEventListener("auxclick", handleTorrentLinkClick, true);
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
