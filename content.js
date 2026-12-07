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

  const HOVER_DELAY_MS = 120;
  const PREVIEW_WIDTH = 280;

  let hoverTimer = null;
  let activeTitle = null;
  let tip = null;

  function ensureTip() {
    if (tip) return tip;
    tip = document.createElement("div");
    tip.id = "p2pbg-cleanup-preview";
    tip.setAttribute("aria-hidden", "true");
    document.documentElement.appendChild(tip);
    return tip;
  }

  function hideTip() {
    if (hoverTimer) {
      clearTimeout(hoverTimer);
      hoverTimer = null;
    }
    activeTitle = null;
    const el = tip || document.getElementById("p2pbg-cleanup-preview");
    if (!el) return;
    el.classList.remove("is-visible");
    el.innerHTML = "";
  }

  function extractImageSrc(overlibHtml) {
    if (!overlibHtml) return null;
    const doc = new DOMParser().parseFromString(overlibHtml, "text/html");
    const img = doc.querySelector("img[src]");
    return img?.getAttribute("src") || null;
  }

  function findPosterOverlib(titleLink) {
    const name = titleLink.closest(".torrent-index__name") || titleLink.parentElement;
    if (!name) return null;

    const posterLink =
      name.querySelector("a.torrent-list-meta-link:has(img.torrent-list-meta-icon--poster)") ||
      [...name.querySelectorAll("a.torrent-list-meta-link[data-overlib]")].find((a) =>
        /<img[\s\S]*src=/i.test(a.getAttribute("data-overlib") || "")
      );

    return posterLink?.getAttribute("data-overlib") || null;
  }

  function positionTip(anchor, tipEl) {
    const rect = anchor.getBoundingClientRect();
    const tipRect = tipEl.getBoundingClientRect();
    const gap = 12;
    const margin = 8;

    let left = rect.right + gap;
    let top = rect.top;

    if (left + tipRect.width > window.innerWidth - margin) {
      left = rect.left - tipRect.width - gap;
    }
    if (left < margin) left = margin;

    if (top + tipRect.height > window.innerHeight - margin) {
      top = window.innerHeight - tipRect.height - margin;
    }
    if (top < margin) top = margin;

    tipEl.style.left = `${Math.round(left)}px`;
    tipEl.style.top = `${Math.round(top)}px`;
  }

  function showTipForTitle(titleLink) {
    const overlibHtml = findPosterOverlib(titleLink);
    const src = extractImageSrc(overlibHtml);
    if (!src) return;

    const tipEl = ensureTip();
    tipEl.innerHTML = "";

    const img = document.createElement("img");
    img.src = src;
    img.alt = "";
    img.width = PREVIEW_WIDTH;
    img.decoding = "async";
    tipEl.appendChild(img);

    tipEl.classList.add("is-visible");

    const place = () => positionTip(titleLink, tipEl);
    if (img.complete) place();
    else img.addEventListener("load", place, { once: true });
    place();
  }

  function onTitleEnter(event) {
    const titleLink = event.currentTarget;
    if (activeTitle === titleLink) return;

    hideTip();
    activeTitle = titleLink;
    hoverTimer = setTimeout(() => {
      if (activeTitle === titleLink) showTipForTitle(titleLink);
    }, HOVER_DELAY_MS);
  }

  function onTitleLeave(event) {
    const related = event.relatedTarget;
    if (related && (related === tip || tip?.contains(related))) return;
    hideTip();
  }

  function isTitleLink(anchor) {
    if (!(anchor instanceof HTMLAnchorElement)) return false;
    if (!anchor.closest(".torrent-index__name")) return false;
    if (anchor.classList.contains("torrent-list-meta-link")) return false;
    if (anchor.querySelector("img.torrent-list-meta-icon--magnet")) return false;
    return true;
  }

  function wireTitleHover() {
    document.querySelectorAll(".torrent-index__name > a[href]").forEach((link) => {
      if (!isTitleLink(link) || link.dataset.p2pPreviewBound === "1") return;
      link.dataset.p2pPreviewBound = "1";
      link.addEventListener("mouseenter", onTitleEnter);
      link.addEventListener("mouseleave", onTitleLeave);
      link.addEventListener("focus", onTitleEnter);
      link.addEventListener("blur", hideTip);
    });
  }

  function removeRecommendedBlocks() {
    for (const selector of RECOMMENDED_SELECTORS) {
      document.querySelectorAll(selector).forEach((el) => {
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
    wireTitleHover();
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
