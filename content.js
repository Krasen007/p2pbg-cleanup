(() => {
  "use strict";

  // Add more alts here if you want other categories stripped too
  // e.g. "XXX", "XXX HD", "XXX VR"
  const HIDE_ALT_TEXTS = new Set(["XXX 4K", "XXX"]);

  const RECOMMENDED_SELECTORS = [
    "section.torrent-index__table-shell--recommended",
    "table.torrent-index__table--recommended",
    // Fallback matching the DevTools path you shared
    "#bodyarea > table > tbody > tr > td:nth-child(4) > div.torrent-index > section.torrent-index__table-shell.torrent-index__table-shell--recommended > div > table",
  ];

  function removeRecommendedBlocks() {
    for (const selector of RECOMMENDED_SELECTORS) {
      document.querySelectorAll(selector).forEach((el) => {
        // Prefer removing the whole recommended section when possible
        const section = el.closest("section.torrent-index__table-shell--recommended") || el;
        section.remove();
      });
    }
  }

  function removeRowsByCategoryAlt() {
    const images = document.querySelectorAll("img.torrent-index__category-image[alt]");
    for (const img of images) {
      if (!HIDE_ALT_TEXTS.has(img.alt.trim())) continue;

      const row = img.closest("tr.torrent-index__row") || img.closest("tr");
      if (!row) {
        img.remove();
        continue;
      }

      // Preview rows are siblings right after the torrent row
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
  }

  function clean() {
    removeRecommendedBlocks();
    removeRowsByCategoryAlt();
  }

  clean();

  // Site may re-render lists / inject rows later
  const observer = new MutationObserver(() => clean());
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
})();
