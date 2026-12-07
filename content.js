(() => {
  "use strict";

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
      // pending; hold the posters back until those buttons are in too.
      if (rowsPendingPromotion().length) {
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
  const downloadPromoteDone = new Set();
  const downloadPromoteAttempted = new Set();
  const downloadPromoteInFlight = new Set();
  const DOWNLOAD_FETCH_CONCURRENCY = 6;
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

  function promotePrimaryIntoRow(row, primaryEl) {
    if (!row || !primaryEl || row.dataset.p2pDownloadPromoted === "1") return;
    const cell = getDownloadCell(row);
    if (!cell) return;

    const clone = primaryEl.cloneNode(true);
    clone.classList.add("p2pbg-cleanup-download");
    cell.replaceChildren(clone);
    row.dataset.p2pDownloadPromoted = "1";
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
        promotePrimaryIntoRow(row, btn);
        downloadPromoteDone.add(hash);
        downloadPromoteAttempted.add(hash);
      });
  }

  async function fetchAndPromoteDownload(hash, row) {
    if (
      !hash ||
      !row ||
      downloadPromoteDone.has(hash) ||
      downloadPromoteAttempted.has(hash) ||
      downloadPromoteInFlight.has(hash) ||
      row.dataset.p2pDownloadPromoted === "1"
    ) {
      return;
    }

    downloadPromoteInFlight.add(hash);
    try {
      const res = await fetch(`/api/torrent/preview/${encodeURIComponent(hash)}`, {
        credentials: "same-origin",
        headers: {
          Accept: "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
      });
      if (!res.ok) return;
      const data = await res.json();
      const primary = extractPrimaryAction(data?.content || "");
      if (primary && row.isConnected) {
        promotePrimaryIntoRow(row, primary);
        downloadPromoteDone.add(hash);
      }
    } catch {
      // Keep the original marketplace link on failure.
    } finally {
      downloadPromoteAttempted.add(hash);
      downloadPromoteInFlight.delete(hash);
    }
  }

  function rowsPendingPromotion() {
    return [...document.querySelectorAll("tr.torrent-index__row[data-preview-card]")].filter(
      (row) => {
        const hash = row.getAttribute("data-preview-card");
        return hash && !downloadPromoteAttempted.has(hash);
      }
    );
  }

  function promoteDownloadButtons() {
    promoteFromOpenPreviews();

    const pending = rowsPendingPromotion().filter(
      (row) => !downloadPromoteInFlight.has(row.getAttribute("data-preview-card"))
    );

    if (!pending.length) {
      schedulePosterPreload();
      return;
    }

    downloadPromoteQueue = downloadPromoteQueue
      .then(async () => {
        for (let i = 0; i < pending.length; i += DOWNLOAD_FETCH_CONCURRENCY) {
          const batch = pending.slice(i, i + DOWNLOAD_FETCH_CONCURRENCY);
          await Promise.all(
            batch.map((row) =>
              fetchAndPromoteDownload(row.getAttribute("data-preview-card"), row)
            )
          );
        }
      })
      .then(schedulePosterPreload, schedulePosterPreload);
  }

  function clean() {
    removeRecommendedBlocks();
    removeRowsByCategoryAlt();
    removeRowsByCategoryLink();
    wirePreviewHover();
    wireCategoryAutoSubmit();
    promoteDownloadButtons();
  }

  clean();

  let cleanScheduled = false;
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
    if (!relevant || cleanScheduled) return;
    cleanScheduled = true;
    requestAnimationFrame(() => {
      cleanScheduled = false;
      clean();
    });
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
