/* Healthy Living Organization — shared "Spread the word" share component.
 *
 * SINGLE SOURCE OF TRUTH for share-section design. Any page that wants
 * the sitewide share block adds one placeholder:
 *
 *   <div data-hlo-share
 *        data-share-url="https://healthylivingorganization.pages.dev/page"
 *        data-share-title="Page title"
 *        data-share-label="Share this page"></div>
 *   <script src="assets/share.js"></script>
 *
 * and this script renders the canonical left-aligned card: heading,
 * subtitle, three pills (Share our Mission / Press Kit / Monthly Note
 * Sign-up), divider, and the eight share tiles (Copy link, Facebook, X,
 * WhatsApp, Email, LinkedIn, Telegram, Reddit) with the shared
 * lift-and-glow styles from assets/styles.css. Change the design HERE
 * (and in styles.css) and every page using the component updates at
 * once — no per-page markup to drift out of sync.
 *
 * Optional attributes: data-share-sub (subtitle text),
 * data-share-base (path prefix for pill links, e.g. "../" from /blog/),
 * data-share-variant="compact" + data-share-heading="..." renders ONLY
 * that heading and the tiles (no "Spread the word" title, subtitle, or
 * pills) — for pages like the Alegra City game where the full block is
 * unnecessary. Tiles/buttons stay canonical either way.
 * Pages with hand-written share markup (home, blog posts, fundraiser)
 * are checked against this design by
 * hidden_files/check-share-consistency.py.
 */
(function () {
  "use strict";

  var ICONS = {
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
    facebook: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5 21v-7h2.4l.4-3h-2.8V9.1c0-.9.3-1.5 1.6-1.5h1.3V4.9c-.2 0-1.1-.1-2.1-.1-2.1 0-3.6 1.3-3.6 3.7V11H8v3h2.5v7h3z"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z"/></svg>',
    whatsapp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5a9.5 9.5 0 0 0-8.2 14.3L2.5 21.5l4.8-1.3A9.5 9.5 0 1 0 12 2.5z"/><path d="M9 8.6c.4 2.3 2.3 4.2 4.6 4.6l1.2-1.3 1.9.9c-.4 1.3-1.3 1.9-2.6 1.4-3.3-1.2-5.9-3.8-7.1-7.1-.5-1.3.1-2.2 1.4-2.6l.9 1.9L9 8.6z" fill="currentColor" stroke="none"/></svg>',
    email: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m2 7 10 6L22 7"/></svg>',
    linkedin: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9h4v12H3zM9 9h3.8v1.7h.1c.5-1 1.8-2 3.7-2 4 0 4.7 2.6 4.7 6V21h-4v-5.5c0-1.3 0-3-1.9-3s-2.2 1.4-2.2 2.9V21H9z"/></svg>',
    telegram: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"/></svg>',
    reddit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="13" r="7"/><circle cx="9.2" cy="12.4" r=".6" fill="currentColor"/><circle cx="14.8" cy="12.4" r=".6" fill="currentColor"/><path d="M9 15.6c.9.8 5.1.8 6 0M12 6l1.2-3.2L17 3.6"/><circle cx="18.2" cy="3.8" r="1.1"/></svg>'
  };

  function tile(href, icon, label, aria) {
    return '<a class="share-tile" href="' + href + '" target="_blank" rel="noopener" aria-label="' + aria + '">' +
      '<span class="share-tile-icon">' + ICONS[icon] + '</span>' +
      '<span class="share-tile-label">' + label + '</span></a>';
  }

  function render(el) {
    var url = el.getAttribute("data-share-url") || window.location.href;
    var title = el.getAttribute("data-share-title") || document.title;
    var label = el.getAttribute("data-share-label") || "Share this page";
    var sub = el.getAttribute("data-share-sub") ||
      "Inspire others on their wellness journey. Share our guides and community initiatives.";
    var base = el.getAttribute("data-share-base") || "";
    var compact = el.getAttribute("data-share-variant") === "compact";
    var heading = el.getAttribute("data-share-heading") || label;
    var u = encodeURIComponent(url);
    var t = encodeURIComponent(title);

    el.innerHTML =
      '<div class="share-card' + (compact ? ' share-card-compact' : '') + '">' +
      (compact
        ? '<h2 class="share-card-title">' + heading + '</h2>'
        : '<h2 class="share-card-title">Spread the word</h2>' +
          '<p class="share-card-sub">' + sub + '</p>' +
          '<div class="share-pills">' +
          '<a class="share-pill share-pill-terra" href="' + base + '#spread-the-word">Share our Mission</a>' +
          '<a class="share-pill share-pill-teal" href="' + base + 'press">Press Kit</a>' +
          '<a class="share-pill share-pill-dark" href="' + base + 'loyal-circle">Monthly Note Sign-up</a>' +
          '</div>' +
          '<div class="share-divider" aria-hidden="true"></div>' +
          '<p class="share-tiles-label">' + label + '</p>') +
      '<div class="share-tiles">' +
      '<button class="share-tile" type="button" data-hlo-copy aria-label="Copy link to this page">' +
      '<span class="share-tile-icon">' + ICONS.copy + '</span>' +
      '<span class="share-tile-label">Copy link</span></button>' +
      tile("https://www.facebook.com/sharer/sharer.php?u=" + u, "facebook", "Facebook", "Share on Facebook") +
      tile("https://twitter.com/intent/tweet?url=" + u + "&amp;text=" + t, "x", "X", "Share on X") +
      tile("https://api.whatsapp.com/send?text=" + t + "%20" + u, "whatsapp", "WhatsApp", "Share on WhatsApp") +
      tile("mailto:?subject=" + t + "&amp;body=" + u, "email", "Email", "Share by email") +
      tile("https://www.linkedin.com/sharing/share-offsite/?url=" + u, "linkedin", "LinkedIn", "Share on LinkedIn") +
      tile("https://t.me/share/url?url=" + u + "&amp;text=" + t, "telegram", "Telegram", "Share on Telegram") +
      tile("https://www.reddit.com/submit?url=" + u + "&amp;title=" + t, "reddit", "Reddit", "Share on Reddit") +
      '</div>' +
      '<p class="share-card-note">Sharing is free and takes a minute. We never track who shares, and we never ask anyone to share — only if you want to.</p>' +
      '</div>';

    var copyBtn = el.querySelector("[data-hlo-copy]");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        var labelEl = copyBtn.querySelector(".share-tile-label");
        function done() {
          if (!labelEl) return;
          labelEl.textContent = "Link copied!";
          setTimeout(function () { labelEl.textContent = "Copy link"; }, 2000);
        }
        function fallback() {
          var ta = document.createElement("textarea");
          ta.value = url;
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand("copy"); done(); }
          catch (e) { window.prompt("Copy this link:", url); }
          document.body.removeChild(ta);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(done).catch(fallback);
        } else {
          fallback();
        }
      });
    }
  }

  function init() {
    var els = document.querySelectorAll("[data-hlo-share]");
    for (var i = 0; i < els.length; i++) render(els[i]);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
