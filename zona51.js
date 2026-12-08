(() => {
  "use strict";

  // Torrent cards link their category in a breadcrumb (/browse/?c=10 for
  // XXX, ?sc=34..38 for its subcategories). Cards using the nsfw.png
  // cover placeholder are XXX too. Remove the whole grid column so the
  // layout doesn't leave empty cells.
  const ZONA_HIDDEN_CATEGORY_ID = "10";
  const ZONA_HIDDEN_SUBCATEGORY_IDS = new Set(["34", "35", "36", "37", "38"]);

  function zonaLinkIsHidden(href) {
    try {
      const url = new URL(href, location.origin);
      if (url.searchParams.get("c") === ZONA_HIDDEN_CATEGORY_ID) return true;
      const sc = url.searchParams.get("sc");
      return sc != null && ZONA_HIDDEN_SUBCATEGORY_IDS.has(sc);
    } catch {
      return /[?&]c=10(&|$)/.test(href) || /[?&]sc=(34|35|36|37|38)(&|$)/.test(href);
    }
  }

  function zonaCardIsHidden(card) {
    for (const a of card.querySelectorAll('a[href*="/browse/"]')) {
      if (zonaLinkIsHidden(a.getAttribute("href"))) return true;
    }
    return !!card.querySelector('img[src*="nsfw.png"], [style*="nsfw.png"]');
  }

  function cleanZona() {
    document.querySelectorAll(".card").forEach((card) => {
      if (!card.isConnected) return;
      // Skip wrapper cards that contain nested .card elements (e.g. the
      // categories panel) — only leaf cards are torrent/category entries.
      if (card.querySelector(".card")) return;
      if (!zonaCardIsHidden(card)) return;
      const column = card.parentElement;
      if (column && typeof column.className === "string" && column.className.includes("col-")) {
        column.remove();
      } else {
        card.remove();
      }
    });
  }

  // Visual alarm: when the site's markup drifts from what this extension
  // expects, paint the page pink so the breakage is obvious.
  let siteChangeFlagged = false;
  function flagSiteChange() {
    if (siteChangeFlagged) return;
    siteChangeFlagged = true;
    document.documentElement.classList.add("p2pbg-site-changed");
  }

  function checkZonaIntegrity() {
    if (siteChangeFlagged) return;

    // Only judge pages that actually show torrent entries; empty or
    // fully-filtered listings have nothing to compare against.
    const torrentLinks = document.querySelectorAll('a[href*="/details/"]').length;
    if (!torrentLinks) return;

    const hooksAlive =
      document.querySelectorAll(".card").length > 0 &&
      (document.querySelectorAll('a[href*="/browse/"]').length > 0 ||
        !!document.querySelector("img.tcard-cover, .card-title-link"));

    if (!hooksAlive) {
      flagSiteChange();
    }
  }

  function clean() {
    cleanZona();
    checkZonaIntegrity();
  }

  clean();

  // Throttle clean() so bursts of DOM mutations don't trigger a full
  // document scan on every animation frame.
  let cleanTimer = null;
  let lastCleanAt = 0;
  const CLEAN_MIN_INTERVAL_MS = 100;
  const observer = new MutationObserver(() => {
    if (cleanTimer !== null) return;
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
})();
