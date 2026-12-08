// Runs in the page's MAIN world (see manifest.json) so it can read the
// site's own window.torrentIndexConfig — invisible to isolated content
// scripts. Publishes only the fields the preview tab needs as JSON on
// <html data-p2p-torrent-index-config>, where p2pbg.js can read them.
(() => {
  "use strict";

  const CONFIG_FIELDS = [
    "thanksMessages",
    "favoriteMessages",
    "favoriteRoutes",
  ];

  function publishConfig() {
    const config = window.torrentIndexConfig;
    if (!config || typeof config !== "object") return;
    const subset = {};
    for (const key of CONFIG_FIELDS) {
      if (config[key] != null) subset[key] = config[key];
    }
    document.documentElement.dataset.p2pTorrentIndexConfig =
      JSON.stringify(subset);
  }

  publishConfig();
  // The site may populate the config after document_idle; refresh once
  // the page has fully loaded.
  window.addEventListener("load", publishConfig);
})();
