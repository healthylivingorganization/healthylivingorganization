// GET /fundraise/:slug — one supporter-hosted fundraiser campaign.
// Server-rendered HTML (not client-side JS): social crawlers do NOT run
// JavaScript, so the Open Graph tags that make the shared link unfurl
// with a thumbnail + title + description must be in the initial HTML.
// Only approved campaigns render; pending/rejected/unknown slugs get a
// 404 page, so unapproved campaigns are never revealed.
// No payments here: the Donate button links to the Donate page.
import { str, dbOrFail } from "../api/_lib.js";

// _headers does not apply to Pages Functions; mirror the static baseline.
// CSP stays report-only (inline copy-link script); no-store keeps approval
// or status changes from being served stale.
const HTML_SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "SAMEORIGIN",
  "Permissions-Policy": "camera=(self), microphone=(), geolocation=(), payment=(self)",
  "Content-Security-Policy-Report-Only":
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self' https://cdn.jsdelivr.net; worker-src 'self' blob: https://cdn.jsdelivr.net; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
};

const SITE = "https://healthylivingorganization.pages.dev";
const IMAGES = {
  birthday: { file: "fundraiser-birthday.jpg", alt: "Friends laughing around a birthday cake with candles" },
  gathering: { file: "fundraiser-gathering.jpg", alt: "Neighbors sharing food and laughing at an outdoor garden table" },
  challenge: { file: "fundraiser-challenge.jpg", alt: "A runner on a forest trail at sunrise" },
};
const TYPE_LABELS = { birthday: "Birthday", gathering: "Group gathering", challenge: "Challenge" };

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function money(cents) {
  const n = Number(cents) || 0;
  return "$" + (n / 100).toLocaleString("en-US", { minimumFractionDigits: n % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 });
}

const ICONS = {
  facebook:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.5 21v-7h2.4l.4-3h-2.8V9.1c0-.9.3-1.5 1.6-1.5h1.3V4.9c-.2 0-1.1-.1-2.1-.1-2.1 0-3.6 1.3-3.6 3.7V11H8v3h2.5v7h3z"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4l16 16M20 4L4 20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  whatsapp:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5.1-1.4A10 10 0 1 0 12 2zm0 2a8 8 0 1 1-4.1 14.9l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 0 1 12 4zm-3.4 4.2c-.3 0-.6.1-.8.4-.3.4-.9 1-.9 2.1s.7 2.1 1 2.5c.5.7 1.6 1.8 2.9 2.3 1.5.6 2.1.5 2.7.3.5-.2 1.1-.9 1.3-1.5.1-.4 0-.7-.2-.9l-1.6-.8c-.2-.1-.5-.1-.7.1l-.7.9c-.1.2-.4.2-.6.1-.7-.4-1.6-1.2-2-1.9-.2-.3-.2-.6 0-.8l.7-.7c.2-.2.3-.5.2-.7l-.6-1.4c-.2-.3-.4-.4-.7-.4h-.1z"/></svg>',
  telegram:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  messenger:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5.1-1.4A10 10 0 1 0 12 2zm-1.1 5.2 3.3 4.4c.2.3.1.6-.2.7l-2.6.8.9 2.6c.1.4-.3.7-.6.5l-4-3.2c-.2-.2-.2-.5 0-.7l2.5-4.4c.2-.3.5-.3.7.3z"/></svg>',
  linkedin:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9h4v12H3zM9 9h3.8v1.7h.1c.5-1 1.8-2 3.7-2 4 0 4.7 2.6 4.7 6V21h-4v-5.5c0-1.3 0-3-1.9-3s-2.2 1.4-2.2 2.9V21H9z"/></svg>',
  reddit:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="13" r="7"/><path d="M9 15.6c.9.8 5.1.8 6 0M12 6l1.2-3.2L17 3.6"/><circle cx="18.2" cy="3.8" r="1.1"/></g><circle cx="9.2" cy="12.4" r=".9" fill="currentColor"/><circle cx="14.8" cy="12.4" r=".9" fill="currentColor"/></svg>',
  email:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.5 7.5 12 13l8.5-5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1 1M14 10a5 5 0 0 0-7.1 0l-2 2a5 5 0 0 0 7.1 7.1l1-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v13M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

function pageShell(headExtra, body) {
  return (
    "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n  <meta charset=\"utf-8\">\n" +
    '  <meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    headExtra +
    '  <link rel="stylesheet" href="/assets/styles.css">\n' +
    '  <script>try{var hloTheme=localStorage.getItem("hlo-theme");if(hloTheme==="light"){document.documentElement.setAttribute("data-theme","light");}}catch(e){}</script>\n' +
    "</head>\n<body>\n" +
    '  <header class="site-header">\n    <div class="header-inner">\n' +
    '      <a class="brand" href="/">\n        <img src="/assets/logo.webp" alt="Healthy Living Organization logo — a green leaf-heart with a rising sun">\n        <span>\n          <span class="brand-name">Healthy Living Organization</span><br>\n          <span class="brand-tag">Smile for the best today is the good day!</span>\n        </span>\n      </a>\n' +
    '      <button class="nav-toggle" type="button" aria-label="Open navigation menu">☰ Menu</button>\n' +
    '      <nav class="site-nav" aria-label="Main navigation">\n        <a href="/">Home</a>\n        <a href="/our-mission">Our Mission</a>\n        <a href="/projects">Explore Projects</a>\n        <a href="/blog">Blog</a>\n        <a href="/donate" class="donate-btn">Donate</a>\n        <a href="/games">Brain Games</a>\n        <a href="/register">Register</a>\n        <a href="/signin">Sign In</a>\n        <a href="/projects#propose" class="launch-btn">Launch Health Initiative</a>\n      </nav>\n    </div>\n  </header>\n\n' +
    body +
    '\n  <footer class="site-footer">\n    <div class="footer-grid">\n      <div>\n        <h3>About HLO</h3>\n        <ul>\n          <li><a href="/our-mission">Our Mission</a></li>\n          <li><a href="/patents">Mobile Sauna&trade; Patents</a></li>\n          <li><a href="/leadership">Leadership &amp; Team</a></li>\n          <li><a href="/giving-guarantee">Giving Guarantee</a></li>\n          <li><a href="/nondiscrimination">Nondiscrimination</a></li>\n        </ul>\n      </div>\n      <div>\n        <h3>Services &amp; Programs</h3>\n        <ul>\n          <li><a href="/services/alternative-health">Alternative Health Teachings</a></li>\n          <li><a href="/services/law-clinic">Pro-Bono Law Clinic</a></li>\n          <li><a href="/services/law-clinic#cnap">CNAP Citizenship Program</a></li>\n          <li><a href="/services/senior-care">Senior Long-Term Care</a></li>\n        </ul>\n      </div>\n      <div>\n        <h3>Franchise &amp; Partners</h3>\n        <ul>\n          <li><a href="/franchise">Mobile Sauna Franchise</a></li>\n          <li><a href="/vendors">Vendor Support</a></li>\n          <li><a href="/corporate-wellness">Corporate Wellness</a></li>\n          <li><a href="/partners">Community Partnerships</a></li>\n        </ul>\n      </div>\n      <div>\n        <h3>Contact</h3>\n        <p>24 Beach St, Unit 3, Quincy, MA 02170</p>\n        <p>Phone: (781) 654-5522</p>\n        <p>Email: <a href="mailto:healthylivingorganization@outlook.com">healthylivingorganization@outlook.com</a></p>\n        <p><a href="/contact">Contact us</a> &middot; <a href="/sauna">Mobile Sauna Shop</a></p>\n      </div>\n    </div>\n    <div class="footer-bottom">\n      <p><a href="/blog">Blog</a> &middot; <a href="/press">Press</a> &middot; <a href="/volunteer">Volunteer</a> &middot; <a href="/fundraise">Fundraise</a> &middot; <a href="/donate">Donate</a> &middot; <a href="/register">Register</a> &middot; <a href="/signin">Sign In</a> &middot; <a href="/privacy">Privacy Policy</a> &middot; <a href="/terms">Terms &amp; Conditions</a> &middot; <a href="/legal">Legal Notice</a> &middot; <a href="https://app.joinhandshake.com/e/742053/" target="_blank" rel="noopener">Find us on Handshake</a></p>\n      <p>&copy; 2026 The Healthy Living Organization (HLO). HEALTHY LIVING ORGANIZATION, INC. is a Massachusetts nonprofit corporation. Contributions receive a written receipt; please check with your tax adviser about deductibility.</p>\n      <p>Smile for the best today is the good day!</p>\n    </div>\n  </footer>\n\n' +
    '  <script src="/assets/main.js"></script>\n</body>\n</html>\n'
  );
}

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const slug = str(context.params.slug, 80);
  const row = await db
    .prepare(
      "SELECT slug, title, host_name, type, story, goal_cents, image, " +
        "(EXISTS (SELECT 1 FROM fundraiser_images fi WHERE fi.slug = fundraisers.slug)) AS has_upload, created_at " +
        "FROM fundraisers WHERE slug = ? AND status = 'approved'"
    )
    .bind(slug)
    .first();

  if (!row) {
    const head =
      "  <title>Fundraiser not found — Healthy Living Organization (HLO), Quincy, MA</title>\n" +
      '  <meta name="description" content="That fundraiser was not found. It may not be approved yet.">\n' +
      '  <meta name="robots" content="noindex">\n';
    const body =
      '  <main>\n    <section class="hero">\n      <div class="wrap">\n' +
      '        <p class="eyebrow">Fundraise with friends</p>\n        <h1>Fundraiser not found</h1>\n' +
      '        <p class="lead">That fundraiser does not exist, or it has not been approved yet. Fundraisers go live only after review.</p>\n' +
      '        <div class="btn-row"><a class="btn" href="/fundraise">See all fundraisers</a></div>\n' +
      "      </div>\n    </section>\n  </main>\n";
    return new Response(pageShell(head, body), {
      status: 404,
      headers: { ...HTML_SECURITY_HEADERS, "Content-Type": "text/html; charset=utf-8" },
    });
  }

  const image = IMAGES[row.image] || IMAGES.birthday;
  const typeLabel = TYPE_LABELS[row.type] || "Fundraiser";
  const pageUrl = SITE + "/fundraise/" + row.slug;
  // An uploaded picture is the hero and the shared-link thumbnail;
  // otherwise the preset picture. The uploaded file is only reachable
  // here because the campaign is approved — pending campaigns 404 above.
  const imageUrl = row.has_upload
    ? SITE + "/api/fundraisers/" + row.slug + "/image"
    : SITE + "/assets/" + image.file;
  const imageSrc = row.has_upload
    ? "/api/fundraisers/" + row.slug + "/image"
    : "/assets/" + image.file;
  const imageAlt = row.has_upload ? row.title + " — campaign picture" : image.alt;
  // Short description for the preview card: first 160 characters of the story.
  const desc = String(row.story).replace(/\s+/g, " ").trim().slice(0, 160);
  const shareText = row.title + " — a fundraiser for Healthy Living Organization, a small nonprofit in Quincy, MA.";
  const encUrl = encodeURIComponent(pageUrl);
  const encText = encodeURIComponent(shareText);
  const encSubject = encodeURIComponent(row.title + " — fundraiser for HLO");

  const head =
    "  <title>" + esc(row.title) + " — Fundraiser for Healthy Living Organization (HLO)</title>\n" +
    '  <meta name="description" content="' + esc(desc) + '">\n' +
    '  <link rel="canonical" href="' + pageUrl + '">\n' +
    '  <meta property="og:type" content="website">\n' +
    '  <meta property="og:title" content="' + esc(row.title) + " — Healthy Living Organization" + '">\n' +
    '  <meta property="og:description" content="' + esc(desc) + '">\n' +
    '  <meta property="og:url" content="' + pageUrl + '">\n' +
    '  <meta property="og:site_name" content="Healthy Living Organization">\n' +
    '  <meta property="og:image" content="' + imageUrl + '">\n' +
    '  <meta property="og:image:width" content="1200">\n' +
    '  <meta property="og:image:height" content="630">\n' +
    '  <meta property="og:image:alt" content="' + esc(imageAlt) + '">\n' +
    '  <meta name="twitter:card" content="summary_large_image">\n' +
    '  <meta name="twitter:title" content="' + esc(row.title) + " — Healthy Living Organization" + '">\n' +
    '  <meta name="twitter:description" content="' + esc(desc) + '">\n' +
    '  <meta name="twitter:image" content="' + imageUrl + '">\n';

  // Raised amount: HLO has no per-campaign donation tracking yet, so the
  // honest number is $0 until a real donation is recorded — never invented.
  const raisedCents = 0;
  const goalLine = row.goal_cents
    ? "<strong>" + money(raisedCents) + " raised</strong> of " + money(row.goal_cents) + " goal"
    : "<strong>" + money(raisedCents) + " raised so far</strong> — no goal set, every gift helps";
  const pct = row.goal_cents ? Math.min(100, Math.round((raisedCents / row.goal_cents) * 100)) : 0;

  const storyHtml = String(row.story)
    .split(/\n\s*\n/)
    .map((p) => "          <p>" + esc(p.trim()).replace(/\n/g, "<br>") + "</p>")
    .join("\n");

  // Share links: plain links that open each platform's own share composer
  // with this campaign prefilled. The visitor confirms on their own
  // account; HLO never posts as anyone. Messenger has no working web-only
  // share link without a Facebook App ID (which HLO does not have), so it
  // uses the mobile deep link — the note below the buttons says so.
  const tile = (inner, label) =>
    '<span class="share-tile-icon">' + inner + '</span><span class="share-tile-label">' + label + "</span>";
  const shareRow =
    '          <div class="share-tiles">\n' +
    '            <button class="share-tile" type="button" data-copy-link aria-label="Copy link to this fundraiser">' + tile(ICONS.link, "Copy link") + "</button>\n" +
    '            <a class="share-tile" href="https://www.facebook.com/sharer/sharer.php?u=' + encUrl + '" target="_blank" rel="noopener" aria-label="Share on Facebook">' + tile(ICONS.facebook, "Facebook") + "</a>\n" +
    '            <a class="share-tile" href="https://twitter.com/intent/tweet?url=' + encUrl + "&text=" + encText + '" target="_blank" rel="noopener" aria-label="Share on X">' + tile(ICONS.x, "X") + "</a>\n" +
    '            <a class="share-tile" href="https://api.whatsapp.com/send?text=' + encText + "%20" + encUrl + '" target="_blank" rel="noopener" aria-label="Share on WhatsApp">' + tile(ICONS.whatsapp, "WhatsApp") + "</a>\n" +
    '            <a class="share-tile" href="mailto:?subject=' + encSubject + "&body=" + encText + "%20" + encUrl + '" aria-label="Share by email">' + tile(ICONS.email, "Email") + "</a>\n" +
    '            <a class="share-tile" href="https://www.linkedin.com/sharing/share-offsite/?url=' + encUrl + '" target="_blank" rel="noopener" aria-label="Share on LinkedIn">' + tile(ICONS.linkedin, "LinkedIn") + "</a>\n" +
    '            <a class="share-tile" href="https://t.me/share/url?url=' + encUrl + "&text=" + encText + '" target="_blank" rel="noopener" aria-label="Share on Telegram">' + tile(ICONS.telegram, "Telegram") + "</a>\n" +
    '            <a class="share-tile" href="fb-messenger://share/?link=' + encUrl + '" aria-label="Share on Messenger">' + tile(ICONS.messenger, "Messenger") + "</a>\n" +
    '            <a class="share-tile" href="https://www.reddit.com/submit?url=' + encUrl + "&title=" + encText + '" target="_blank" rel="noopener" aria-label="Share on Reddit">' + tile(ICONS.reddit, "Reddit") + "</a>\n" +
    "          </div>\n";

  const body =
    "  <main>\n" +
    '    <section class="hero">\n      <div class="wrap">\n' +
    '        <p class="eyebrow">' + esc(typeLabel) + " fundraiser</p>\n" +
    "        <h1>" + esc(row.title) + "</h1>\n" +
    '        <p class="lead">Hosted by ' + esc(row.host_name) + " — for Healthy Living Organization, a small nonprofit in Quincy, MA.</p>\n" +
    "      </div>\n    </section>\n" +
    '    <section class="block">\n      <div class="wrap">\n' +
    '        <div class="campaign-hero"><img src="' + imageSrc + '" alt="' + esc(imageAlt) + '"></div>\n' +
    '        <div class="give-box campaign-money">\n' +
    "          <p class=\"campaign-raised\">" + goalLine + "</p>\n" +
    '          <div class="campaign-bar" role="img" aria-label="' + pct + '% of the goal raised"><span style="width: ' + pct + '%"></span></div>\n' +
    "          <p class=\"small\">Gifts are counted by hand — the total here is updated when a gift is recorded. Nothing is invented.</p>\n" +
    '          <div class="btn-row">\n            <a class="btn" href="/donate">Donate</a>\n' +
    '            <button class="btn green" type="button" data-share data-share-title="' + esc(row.title + " — Healthy Living Organization") + '" data-share-text="' + esc(shareText) + '" data-share-url="' + pageUrl + '">Share this fundraiser</button>\n          </div>\n' +
    "          <p class=\"small\">Gifts go to HLO through our <a href=\"/donate\">Donate page</a>. To count your gift toward this fundraiser, email us at <a href=\"mailto:healthylivingorganization@outlook.com\">healthylivingorganization@outlook.com</a> with the fundraiser name — we record it by hand.</p>\n" +
    "        </div>\n" +
    '        <div class="share-card">\n' +
    '          <h2 class="share-card-title">Spread the Word</h2>\n' +
    '          <p class="share-card-sub">Share this fundraiser on your own account — the link, the title and the picture travel with it. Sharing works for everyone, signed in or not.</p>\n' +
    '          <div class="share-pills">\n' +
    '            <button class="share-pill share-pill-terra" type="button" data-share data-share-title="' + esc(row.title + " — Healthy Living Organization") + '" data-share-text="' + esc(shareText) + '" data-share-url="' + pageUrl + '"><span>Share this fundraiser</span></button>\n' +
    '            <a class="share-pill share-pill-teal" href="/press">Press Kit</a>\n' +
    '            <a class="share-pill share-pill-dark" href="/loyal-circle">Monthly Note Sign-up</a>\n' +
    "          </div>\n" +
    '          <div class="share-divider" aria-hidden="true"></div>\n' +
    '          <p class="share-tiles-label">Share this fundraiser</p>\n' +
    shareRow +
    '          <p class="share-card-note">Messenger sharing works on phones with the Messenger app installed; on a computer, use Share this fundraiser above — your own share sheet.</p>\n' +
    "        </div>\n" +
    '        <div class="give-box">\n          <h2>The story</h2>\n' +
    storyHtml +
    "\n        </div>\n" +
    '        <div class="give-box">\n          <h2>Two kinds of money — never mixed</h2>\n' +
    "          <p><strong>Gifts to HLO</strong> go directly to Healthy Living Organization, Inc. through the <a href=\"/donate\">Donate page</a>. HLO issues a written receipt; donors should check with their tax adviser about deductibility. The host never touches this money.</p>\n" +
    "          <p><strong>Money for the party itself</strong> — food, venue, cake — is the host's money, not HLO's. Guests who chip in for the party pay the host directly. That money is <strong>NOT tax-deductible, NOT a donation to HLO, never routed through HLO's accounts, and never handled by HLO</strong>.</p>\n" +
    "        </div>\n" +
    '        <p><a href="/fundraise">&larr; All fundraisers</a> &middot; <a href="/fundraise#start-fundraiser">Start your own</a></p>\n' +
    "      </div>\n    </section>\n  </main>\n" +
    "  <script>\n" +
    "    // Campaign page: native share (Web Share API) + copy-link fallback.\n" +
    "    // Same pattern as fundraise.html — plain JS, no libraries.\n" +
    "    (function () {\n" +
    "      var pageUrl = location.href.split('#')[0];\n" +
    "      function showFeedback(btn, doneText) {\n" +
    "        var label = btn.querySelector('.share-tile-label, span') || btn;\n" +
    "        var original = btn.getAttribute('data-original') || label.textContent;\n" +
    "        btn.setAttribute('data-original', original);\n" +
    "        label.textContent = doneText;\n" +
    "        setTimeout(function () { label.textContent = original; }, 2500);\n" +
    "      }\n" +
    "      function copyText(text, btn) {\n" +
    "        function done() { if (btn) showFeedback(btn, 'Copied \\u2713'); }\n" +
    "        function fallbackCopy() {\n" +
    "          var ta = document.createElement('textarea');\n" +
    "          ta.value = text; ta.setAttribute('readonly', '');\n" +
    "          ta.style.position = 'fixed'; ta.style.opacity = '0';\n" +
    "          document.body.appendChild(ta); ta.select();\n" +
    "          try { document.execCommand('copy'); done(); }\n" +
    "          catch (e) { if (btn) showFeedback(btn, 'Copy failed — long-press the link'); }\n" +
    "          document.body.removeChild(ta);\n" +
    "        }\n" +
    "        if (navigator.clipboard && navigator.clipboard.writeText) {\n" +
    "          navigator.clipboard.writeText(text).then(done, fallbackCopy);\n" +
    "        } else { fallbackCopy(); }\n" +
    "      }\n" +
    "      document.querySelectorAll('[data-share]').forEach(function (btn) {\n" +
    "        btn.addEventListener('click', function () {\n" +
    "          var data = { title: btn.getAttribute('data-share-title') || document.title,\n" +
    "            text: btn.getAttribute('data-share-text') || '',\n" +
    "            url: btn.getAttribute('data-share-url') || pageUrl };\n" +
    "          var textAndUrl = (data.text ? data.text + ' ' : '') + data.url;\n" +
    "          if (navigator.share) {\n" +
    "            navigator.share(data).catch(function (err) {\n" +
    "              if (err && err.name === 'AbortError') return;\n" +
    "              copyText(textAndUrl, btn);\n" +
    "            });\n" +
    "          } else { copyText(textAndUrl, btn); }\n" +
    "        });\n" +
    "      });\n" +
    "      document.querySelectorAll('[data-copy-link]').forEach(function (btn) {\n" +
    "        btn.addEventListener('click', function () { copyText(pageUrl, btn); });\n" +
    "      });\n" +
    "    })();\n" +
    "  </script>\n";

  return new Response(pageShell(head, body), {
    status: 200,
    headers: { ...HTML_SECURITY_HEADERS, "Content-Type": "text/html; charset=utf-8" },
  });
}
