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
      const url = new URL(href, document.baseURI);
      // Only links that actually target the browse page carry category
      // filters — ?sc=34 resolving on any other path is unrelated.
      if (!/^\/browse\/?$/.test(url.pathname)) return false;
      if (url.searchParams.get("c") === ZONA_HIDDEN_CATEGORY_ID) return true;
      const sc = url.searchParams.get("sc");
      return sc != null && ZONA_HIDDEN_SUBCATEGORY_IDS.has(sc);
    } catch {
      return (
        /(^|\/)browse\/?/.test(href) &&
        (/[?&]c=10(&|$)/.test(href) || /[?&]sc=(34|35|36|37|38)(&|$)/.test(href))
      );
    }
  }

  function zonaCardIsHidden(card) {
    // Check every link: category params only count on browse paths, which
    // the resolver in zonaLinkIsHidden verifies.
    for (const a of card.querySelectorAll("a[href]")) {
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
      // Drop the whole grid column only when it is dedicated to this
      // card; a col-* parent can also hold sibling cards, which must stay.
      const column = card.parentElement;
      if (
        column &&
        typeof column.className === "string" &&
        column.className.includes("col-") &&
        column.children.length === 1
      ) {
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

    // Torrent entries are leaf .card elements that link to /details/ —
    // generic .card wrappers (e.g. the categories panel) and /browse/
    // navigation links elsewhere on the page don't count as hooks.
    const entryCards = [...document.querySelectorAll(".card")].filter(
      (card) =>
        !card.querySelector(".card") &&
        card.querySelector('a[href*="/details/"]')
    );

    const hooksAlive =
      entryCards.length > 0 &&
      entryCards.some((card) =>
        card.querySelector(
          'a[href*="/browse/"], img.tcard-cover, .card-title-link'
        )
      );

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
