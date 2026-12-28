/* Healthy Living Organization — SINGLE SOURCE OF TRUTH for sitewide facts.
 *
 * Change a fact HERE, then run the change bot to sync every static copy
 * (footers, meta tags, JSON-LD, templates) and bump asset versions:
 *
 *   python3 ~/workspace/goals/healthy-living-organization-website-base44/hidden_files/site-change-bot.py \
 *     --root <site-worktree> --apply
 *   python3 .../site-change-bot.py --root <site-worktree> --check
 *
 * The bot fails --check if any previous phone number remains anywhere
 * public, if a page is missing this script, or if asset versions drift.
 * At runtime this file also rewrites every [data-hlo-phone] element and
 * a[data-hlo-phone-link] href from the config below, so a config-only
 * change reaches visitors even before the static copies are re-synced.
 */
window.HLO_SITE_CONFIG = {
  siteVersion: "2026.12.28.2",
  phoneDisplay: "(617) 544-9372",
  phoneIntl: "+1-617-544-9372",
  phoneTel: "tel:+16175449372",
  email: "healthylivingorganization@outlook.com",
  // Retired numbers are tracked inside the (hidden) change bot, not
  // here, so an old number never appears on the public site.
  previousPhones: []
};

(function () {
  "use strict";
  function applyConfig() {
    var cfg = window.HLO_SITE_CONFIG;
    if (!cfg) return;
    Array.prototype.forEach.call(
      document.querySelectorAll("[data-hlo-phone]"),
      function (el) { el.textContent = cfg.phoneDisplay; }
    );
    Array.prototype.forEach.call(
      document.querySelectorAll("a[data-hlo-phone-link]"),
      function (a) { a.href = cfg.phoneTel; }
    );
    Array.prototype.forEach.call(
      document.querySelectorAll("[data-hlo-version]"),
      function (el) { el.textContent = cfg.siteVersion; }
    );
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", applyConfig);
  } else {
    applyConfig();
  }
})();
