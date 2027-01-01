/* Healthy Living Organization — shared script
   Plain vanilla JavaScript, no libraries, no build step. */

// ---------------------------------------------------------------------------
// SMILE POINTS: awarding after a finished game.
// hloAwardGamePoints(game, statusEl, completionText) is shared by the
// games in this file (Memory Match, ESP Trainer) and by assets/games.js
// (Reaction Time, Stroop, Number Memory). It POSTs to /api/points/earn;
// the SERVER decides the amount (+5) and enforces once-per-game-per-day
// plus the +15/day cap, so a double call or a forged request pays
// nothing twice. The server verifies only that a completion happened,
// never the score. Guests see "Sign in to earn Smile Points" instead.
// A failed award never breaks the game — the completion text stays.
// ---------------------------------------------------------------------------
var hloAwardedGames = {}; // "game:YYYY-MM-DD" -> true, in-memory only
function hloAwardGamePoints(game, statusEl, completionText) {
  if (!statusEl) return;
  function setStatus(text) { statusEl.textContent = text; }
  var today = new Date().toISOString().slice(0, 10);
  var key = game + ":" + today;
  if (hloAwardedGames[key]) {
    setStatus(completionText + " You already earned your 5 Smile Points for this game today.");
    return;
  }
  var token = null;
  try { token = localStorage.getItem("hlo-token"); } catch (e) { token = null; }
  if (!token) {
    setStatus(completionText + " Sign in to earn Smile Points.");
    return;
  }
  fetch("/api/points/earn", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
    body: JSON.stringify({ reason: "game_day", game: game })
  })
    .then(function (response) {
      return response.json().then(function (body) {
        return { status: response.status, body: body };
      }).catch(function () { return { status: response.status, body: {} }; });
    })
    .then(function (result) {
      hloAwardedGames[key] = true;
      if (result.body && result.body.ok) {
        setStatus(completionText + " You earned 5 Smile Points!");
        if (typeof hloRefreshPointsChip === "function") hloRefreshPointsChip(true);
      } else if (result.body && result.body.error) {
        setStatus(completionText + " " + result.body.error);
      } else {
        setStatus(completionText);
      }
    })
    .catch(function () { setStatus(completionText); });
}

// ---------------------------------------------------------------------------
// FORMS: every form[data-form] POSTs JSON to its matching Cloudflare Pages
// Function under /api/... (functions/api/*.js), backed by the D1 database
// bound as DB. The "not sent yet" placeholder is gone: forms really send.
// The card-donate button on donate.html is NOT a form — it still honestly
// says card payments are being set up (see below); no payment is taken.
// ---------------------------------------------------------------------------
const FORM_ENDPOINTS = {
  "registration": "/api/register",
  "signin": "/api/signin",
  "blog-submission": "/api/blog-submit",
  "contact": "/api/contact",
  "project-proposal": "/api/proposal",
  "accessory-interest": "/api/sauna-preorder",
  "sauna-waiting-list": "/api/sauna-waitlist",
  "corporate": "/api/corporate",
  "franchise": "/api/franchise",
  "partnership": "/api/partnership",
  "vendor": "/api/vendor",
  "ad-submit": "/api/ad-submit",
  "fundraiser-create": "/api/fundraisers"
};


// ---- Lead source tracking (#35): first-touch, privacy-light ----
// Stores UTM/ref + referrer DOMAIN + landing path in sessionStorage on
// first landing; attached as _source to every form submit. No IP,
// fingerprint, cookies, or full referrer URL.
(function(){
  try{
    var KEY='hlo-lead-source';
    if(!sessionStorage.getItem(KEY)){
      var q=new URLSearchParams(window.location.search);
      var refDomain=null;
      try{ if(document.referrer){ var u=new URL(document.referrer); if(u.hostname!==window.location.hostname) refDomain=u.hostname; } }catch(e){}
      var src={source:q.get('utm_source')||q.get('source')||(refDomain||'direct'),
        medium:q.get('utm_medium'),campaign:q.get('utm_campaign'),ref:q.get('ref'),
        referrer_domain:refDomain,landing_page:window.location.pathname};
      sessionStorage.setItem(KEY,JSON.stringify(src));
    }
  }catch(e){}
  window.hloLeadSource=function(){
    var base={};
    try{ base=JSON.parse(sessionStorage.getItem('hlo-lead-source')||'{}'); }catch(e){}
    base.form_page=window.location.pathname;
    return base;
  };
})();

document.addEventListener("DOMContentLoaded", function () {
  // ---- Mobile navigation toggle ----
  var navToggle = document.querySelector(".nav-toggle");
  var nav = document.querySelector(".site-nav");
  if (navToggle && nav) {
    navToggle.addEventListener("click", function () {
      nav.classList.toggle("open");
    });
  }

  // ---- Signed-in state -----------------------------------------------------
  // A session token from POST /api/signin lives in localStorage ("hlo-token").
  // On every page load we check it against GET /api/session; a dead token
  // is dropped. The "Sign In" nav link becomes "Sign out (Firstname)".
  var HLO_TOKEN_KEY = "hlo-token";
  var HLO_USER_KEY = "hlo-user";
  function hloToken() {
    try { return localStorage.getItem(HLO_TOKEN_KEY); } catch (e) { return null; }
  }
  function hloUser() {
    try {
      var raw = localStorage.getItem(HLO_USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function hloAuthHeaders() {
    var t = hloToken();
    return t ? { "Authorization": "Bearer " + t } : {};
  }
  function updateSignedInUI() {
    var user = hloUser();
    var token = hloToken();
    // The nav "Sign In" link is spelled differently per folder: "signin.html"
    // on root pages, "../signin.html" or "../signin" on pages in subfolders
    // (blog, projects, services, finance, ...). Matching the exact string
    // "signin.html" silently matched nothing on every subdirectory page,
    // so the header never showed the signed-in state there. Match by the
    // href's ending instead, and remember the link's original href so the
    // signed-out state restores exactly what was there.
    var signedIn = !!(user && token);
    // Match by the stored original href as well as the live one: once
    // signed in, the nav link's href becomes "#", so matching only the
    // live href would lose the link on every later call (and it would
    // never flip back to "Sign In" after signing out without a reload).
    var signinLink = null;
    Array.prototype.forEach.call(document.querySelectorAll(".site-nav a"), function (a) {
      var h = a.getAttribute("data-signin-href") || a.getAttribute("href") || "";
      if (/(^|\/)signin(\.html)?$/.test(h)) signinLink = a;
    });
    if (signinLink) {
      if (!signinLink.getAttribute("data-signin-href")) {
        signinLink.setAttribute("data-signin-href", signinLink.getAttribute("href"));
      }
      if (signedIn) {
        signinLink.textContent = "Sign out (" + user.name.split(" ")[0] + ")";
        signinLink.href = "#";
        if (!signinLink.getAttribute("data-signout-bound")) {
          signinLink.setAttribute("data-signout-bound", "1");
          signinLink.addEventListener("click", function (event) {
            // This handler stays bound for the life of the page, including
            // after sign-out flips the link back to "Sign In". Only
            // intercept the click while actually signed in; otherwise let
            // the restored sign-in href navigate normally. (Without this
            // guard, clicking "Sign In" after logging out did nothing
            // until a manual reload — reported 2026-12-28.)
            if (!(hloUser() && hloToken())) return;
            event.preventDefault();
            hloSignOut();
          });
        }
      } else {
        signinLink.textContent = "Sign In";
        signinLink.href = signinLink.getAttribute("data-signin-href");
      }
    }
    // While signed in, the header "Register" link and every other
    // "Sign In" link on the page (e.g. the footer one) are hidden, so
    // the only account action showing is "Sign out (Name)". The
    // register link's original href is remembered the same way as the
    // sign-in link's (data-register-href), even though hiding it never
    // changes the href — so a later change of behaviour cannot lose it.
    var registerLink = null;
    Array.prototype.forEach.call(document.querySelectorAll(".site-nav a"), function (a) {
      var h = a.getAttribute("data-register-href") || a.getAttribute("href") || "";
      if (/(^|\/)register(\.html)?$/.test(h)) registerLink = a;
    });
    if (registerLink) {
      if (!registerLink.getAttribute("data-register-href")) {
        registerLink.setAttribute("data-register-href", registerLink.getAttribute("href"));
      }
      registerLink.style.display = signedIn ? "none" : "";
    }
    Array.prototype.forEach.call(document.querySelectorAll("a"), function (a) {
      if (a === signinLink) return; // the nav one became "Sign out", above
      var h = a.getAttribute("data-signin-href") || a.getAttribute("href") || "";
      if (/(^|\/)signin(\.html)?$/.test(h)) a.style.display = signedIn ? "none" : "";
    });
    // Every other "Register" link on the page (e.g. the footer one) is
    // hidden while signed in too — the nav one is handled above, this
    // loop covers the rest, the same way the "Sign In" links are.
    // The footer is per-page markup, but this script is shared
    // site-wide, so the fix applies on every page at once.
    Array.prototype.forEach.call(document.querySelectorAll("a"), function (a) {
      if (a === registerLink) return; // the nav one, handled above
      var h = a.getAttribute("data-register-href") || a.getAttribute("href") || "";
      if (/(^|\/)register(\.html)?$/.test(h)) a.style.display = signedIn ? "none" : "";
    });
    // Sign-in page: say who is signed in, when someone is.
    var signedInNote = document.getElementById("signed-in-note");
    if (signedInNote) {
      if (user && token) {
        signedInNote.textContent = "You are signed in as " + user.name + " (" + user.email + ").";
        signedInNote.style.display = "block";
      } else {
        signedInNote.textContent = "";
        signedInNote.style.display = "none";
      }
    }
    // Smile Points header chip follows the same signed-in state.
    hloRefreshPointsChip(false);
  }
  function hloSignOut() {
    fetch("/api/signout", { method: "POST", headers: hloAuthHeaders() }).catch(function () {});
    try {
      localStorage.removeItem(HLO_TOKEN_KEY);
      localStorage.removeItem(HLO_USER_KEY);
    } catch (e) {}
    updateSignedInUI();
    // On sign-in, moderation, and finance pages, reload after signing out
    // so the page reflects the signed-out state (finance pages would
    // otherwise keep showing the signed-in user's data until the next
    // navigation). Pathnames are extensionless ("/signin", not
    // "/signin.html") since the clean-URL migration.
    if (/^\/(signin|moderation)(\.html)?$/.test(window.location.pathname) ||
        window.location.pathname.indexOf("/finance/") === 0) window.location.reload();
  }
  // ---- Smile Points header chip -------------------------------------------
  // Shown only when signed in: "Smile Points: N", linking to points.html.
  // Guests see nothing — points are a reason to sign in, not clutter.
  // The chip is created here (not in the HTML) so every page gets it
  // from this one shared script, the same way the theme toggle is.
  var pointsChip = null;
  var pointsChipFetchedAt = 0;
  function ensurePointsChip() {
    if (pointsChip) return pointsChip;
    var navEl2 = document.querySelector(".site-nav");
    if (!navEl2) return null;
    pointsChip = document.createElement("a");
    pointsChip.href = "points.html";
    pointsChip.className = "points-chip";
    pointsChip.style.display = "none";
    navEl2.appendChild(pointsChip);
    return pointsChip;
  }
  function hloRefreshPointsChip(force) {
    var chip = ensurePointsChip();
    if (!chip) return;
    var t = hloToken();
    if (!t) { chip.style.display = "none"; return; }
    var now = Date.now();
    if (!force && now - pointsChipFetchedAt < 60000 && chip.textContent) return;
    pointsChipFetchedAt = now;
    chip.style.display = "";
    if (!chip.textContent) chip.textContent = "Smile Points: …";
    fetch("/api/points/balance", { headers: hloAuthHeaders() })
      .then(function (r) { return r.json().catch(function () { return {}; }); })
      .then(function (body) {
        if (body && body.ok && typeof body.balance === "number") {
          chip.textContent = "Smile Points: " + body.balance;
        } else {
          // Points not available (e.g. the migration has not been applied
          // yet): hide the chip rather than showing a placeholder.
          chip.style.display = "none";
        }
      })
      .catch(function () { chip.style.display = "none"; });
  }
  // Games call this after an award so the chip updates without a reload.
  window.hloRefreshPointsChip = hloRefreshPointsChip;
  updateSignedInUI();
  // Visible site-version stamp in the footer (single source:
  // assets/site-config.js). Lets anyone confirm at a glance whether they
  // are looking at the current deploy or a stale cached page.
  (function stampVersion() {
    var cfg = window.HLO_SITE_CONFIG;
    var footerBottom = document.querySelector(".footer-bottom");
    if (!cfg || !cfg.siteVersion || !footerBottom) return;
    if (footerBottom.querySelector("[data-hlo-version-stamp]")) return;
    var p = document.createElement("p");
    p.className = "small";
    p.setAttribute("data-hlo-version-stamp", "1");
    p.textContent = "Site version " + cfg.siteVersion;
    footerBottom.appendChild(p);
  })();
  (function checkSession() {
    if (!hloToken()) return;
    fetch("/api/session", { headers: hloAuthHeaders() })
      .then(function (response) {
        return response.json().then(function (body) {
          return { status: response.status, body: body };
        }).catch(function () {
          return { status: response.status, body: {} };
        });
      })
      .then(function (result) {
        if (result.status === 200 && result.body && result.body.user) {
          try { localStorage.setItem(HLO_USER_KEY, JSON.stringify(result.body.user)); } catch (e) {}
        } else {
          try {
            localStorage.removeItem(HLO_TOKEN_KEY);
            localStorage.removeItem(HLO_USER_KEY);
          } catch (e) {}
        }
        updateSignedInUI();
      })
      .catch(function () { /* offline: keep the stored state, do not sign out */ });
  })();


  // ---- Email typo suggestion (#35): "Did you mean ...?" without asking
  // the visitor to type the address twice. Common domains only; the
  // visitor chooses Use suggestion or keeps what they typed.
  var COMMON_EMAIL_DOMAINS=["gmail.com","yahoo.com","outlook.com","hotmail.com","icloud.com","aol.com","proton.me","protonmail.com","live.com","msn.com","comcast.net","verizon.net","att.net","sbcglobal.net","bridgew.edu","gmail.co.uk","yahoo.co.uk"];
  function editDistance(a,b){var m=[];for(var i=0;i<=b.length;i++)m[i]=[i];for(var j=0;j<=a.length;j++)m[0][j]=j;for(i=1;i<=b.length;i++)for(j=1;j<=a.length;j++)m[i][j]=Math.min(m[i-1][j]+1,m[i][j-1]+1,m[i-1][j-1]+(b.charAt(i-1)===a.charAt(j-1)?0:1));return m[b.length][a.length];}
  function emailSuggestion(value){
    var parts=String(value||"").trim().toLowerCase().split("@");
    if(parts.length!==2||!parts[0]||!parts[1])return null;
    var domain=parts[1];
    if(COMMON_EMAIL_DOMAINS.indexOf(domain)>-1)return null;
    var best=null,bestD=3;
    COMMON_EMAIL_DOMAINS.forEach(function(d){var dist=editDistance(domain,d);if(dist<bestD){bestD=dist;best=d;}});
    // Also catch missing dot: gmailcom -> gmail.com
    if(!best){var squashed=domain.replace(/\./g,"");COMMON_EMAIL_DOMAINS.forEach(function(d){if(d.replace(/\./g,"")===squashed)best=d;});}
    return best?parts[0]+"@"+best:null;
  }
  window.hloEmailSuggestion=emailSuggestion;
  document.querySelectorAll('input[type="email"]').forEach(function(input){
    var hint=document.createElement("p");
    hint.className="email-typo-hint";hint.setAttribute("role","status");hint.style.display="none";
    input.insertAdjacentElement("afterend",hint);
    function check(){
      var suggestion=emailSuggestion(input.value);
      if(!suggestion){hint.style.display="none";hint.textContent="";return;}
      hint.textContent="";
      hint.appendChild(document.createTextNode("Did you mean "));
      var btn=document.createElement("button");btn.type="button";btn.textContent=suggestion;
      btn.addEventListener("click",function(){input.value=suggestion;hint.style.display="none";input.focus();});
      hint.appendChild(btn);
      hint.appendChild(document.createTextNode("? Tap it to fix, or keep what you typed."));
      hint.style.display="block";
    }
    input.addEventListener("blur",check);
    input.addEventListener("input",function(){hint.style.display="none";});
  });

  // ---- Contact email help (#35): junk-folder note + repeat inquiry ----
  // After a successful contact inquiry, remember only that name/email on
  // this device. If the same name returns here, offer the previous address;
  // we never look up or reveal an address from the server by name.
  var LAST_CONTACT_KEY = "hlo-last-contact";
  function normalizedContactName(value) {
    return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
  }
  function lastContact() {
    try {
      var saved = JSON.parse(localStorage.getItem(LAST_CONTACT_KEY) || "null");
      return saved && saved.name && saved.email ? saved : null;
    } catch (e) { return null; }
  }
  document.querySelectorAll('form[data-form="contact"]').forEach(function (form) {
    var nameInput = form.querySelector('input[name="name"]');
    var emailInput = form.querySelector('input[name="email"]');
    if (!nameInput || !emailInput) return;
    var note = document.createElement("p");
    note.className = "contact-email-note";
    note.textContent = "Please double-check your email address. Our automated confirmation may arrive in your Spam, Junk, or Promotions folder.";
    emailInput.insertAdjacentElement("afterend", note);
    var previous = document.createElement("p");
    previous.className = "contact-email-note contact-previous-email";
    previous.setAttribute("role", "status");
    previous.style.display = "none";
    note.insertAdjacentElement("afterend", previous);
    // Bounce warning (#35): if our confirmation to this name+email came
    // back undeliverable last time, warn before they send again. The
    // server only answers when the name matches the earlier inquiry.
    var bounceCache = {};
    var refreshToken = 0;
    function checkBounced(name, email, done) {
      var key = normalizedContactName(name) + "|" + email.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(bounceCache, key)) {
        done(bounceCache[key]);
        return;
      }
      fetch("/api/contact-email-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name, email: email })
      }).then(function (r) { return r.json(); }).then(function (body) {
        bounceCache[key] = !!(body && body.bounced);
        done(bounceCache[key]);
      }).catch(function () { done(false); });
    }
    function showBounceWarning(email) {
      previous.textContent = "Last time, our confirmation email to " + email +
        " bounced back as undeliverable. Please check the spelling, or use a different email address so we can reply to you.";
      previous.style.display = "block";
    }
    function hidePrevious() {
      previous.style.display = "none";
      previous.textContent = "";
    }
    function refreshPrevious() {
      var token = ++refreshToken;
      var saved = lastContact();
      var entered = emailInput.value.trim().toLowerCase();
      var nameMatchesSaved = saved &&
        normalizedContactName(nameInput.value) === normalizedContactName(saved.name);
      // Same address entered again (this device or not): warn if it bounced.
      if (entered && nameInput.value.trim().length >= 2 && entered.indexOf("@") > 0) {
        checkBounced(nameInput.value, entered, function (bounced) {
          if (token !== refreshToken) return;
          if (bounced) { showBounceWarning(entered); return; }
          if (!nameMatchesSaved || entered === saved.email.toLowerCase()) { hidePrevious(); return; }
          offerSaved(saved, token);
        });
        return;
      }
      if (!nameMatchesSaved) { hidePrevious(); return; }
      offerSaved(saved, token);
    }
    function offerSaved(saved, token) {
      // Never offer back an address that bounced last time.
      checkBounced(saved.name, saved.email, function (bounced) {
        if (token !== refreshToken) return;
        if (bounced) { showBounceWarning(saved.email); return; }
        var corrected = emailSuggestion(saved.email);
        var offered = corrected || saved.email;
        if (emailInput.value.trim().toLowerCase() === offered.toLowerCase()) {
          hidePrevious();
          return;
        }
        previous.textContent = "";
        previous.appendChild(document.createTextNode(corrected ?
          "Welcome back. Last time, you used " + saved.email + ", which may contain a typo. Did you mean " :
          "Welcome back. Last time, you used "));
        var useButton = document.createElement("button");
        useButton.type = "button";
        useButton.textContent = offered;
        useButton.addEventListener("click", function () {
          emailInput.value = offered;
          hidePrevious();
          emailInput.focus();
        });
        previous.appendChild(useButton);
        previous.appendChild(document.createTextNode(corrected ?
          "? Tap to use the corrected address, or continue with a new email address." :
          ". Tap to use it again, or continue with a new email address."));
        previous.style.display = "block";
      });
    }
    var refreshTimer = null;
    function refreshSoon() {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(refreshPrevious, 600);
    }
    nameInput.addEventListener("input", refreshSoon);
    nameInput.addEventListener("blur", refreshPrevious);
    emailInput.addEventListener("input", refreshSoon);
    emailInput.addEventListener("blur", refreshPrevious);
    refreshPrevious();
  });

  // ---- Forms: POST JSON to the matching /api/... endpoint ----
  document.querySelectorAll("form[data-form]").forEach(function (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      // Guard against double submits while a send is in flight.
      if (form.dataset.sending === "1") return;
      var submitBtns = form.querySelectorAll('[type="submit"]');
      function setSending(on) {
        form.dataset.sending = on ? "1" : "";
        submitBtns.forEach(function (b) { b.disabled = on; });
      }
      var msg = form.querySelector(".form-msg") || form.parentElement.querySelector(".form-msg");
      // Register form: the two passwords must match before anything else.
      if (form.id === "register-form") {
        var pw = form.querySelector("#reg-password");
        var pw2 = form.querySelector("#reg-password-confirm");
        if (pw && pw2 && pw.value !== pw2.value) {
          if (msg) {
            msg.textContent = "The two passwords do not match. Please type them again.";
            msg.style.display = "block";
          }
          return;
        }
      }
      var endpoint = FORM_ENDPOINTS[form.getAttribute("data-form")];
      if (!endpoint) {
        if (msg) {
          msg.textContent = "Sorry — this form is not connected yet. Please email us directly.";
          msg.style.display = "block";
        }
        return;
      }
      // Build a plain JSON object from the form. Multi-value fields
      // (e.g. the "interests" checkboxes) become arrays.
      var formData = new FormData(form);
      var data = {};
      formData.forEach(function (value, key) {
        if (Object.prototype.hasOwnProperty.call(data, key)) {
          if (Array.isArray(data[key])) data[key].push(value);
          else data[key] = [data[key], value];
        } else {
          data[key] = value;
        }
      });
      data._source = window.hloLeadSource ? window.hloLeadSource() : {};
      if (msg) {
        msg.textContent = "Sending…";
        msg.style.display = "block";
      }
      setSending(true);
      fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      })
        .then(function (response) {
          return response.json().then(function (body) {
            return { status: response.status, body: body };
          }).catch(function () {
            return { status: response.status, body: {} };
          });
        })
        .then(function (result) {
          setSending(false);
          if (!result.body || result.body.ok !== true) {
            if (msg) {
              msg.textContent = (result.body && result.body.error) ||
                "Sorry — something went wrong sending your message. Please try again or email us directly.";
              msg.style.display = "block";
            }
            return;
          }
          if (msg) {
            var successText = result.body.message || "Thank you! Your message was sent.";
            if (form.getAttribute("data-form") === "contact" && data.email) {
              if (result.body.confirmation_queued !== false) {
                successText += " We will reply to " + data.email + ". Please look for our automated confirmation from HealthyLivingOrganization@outlook.com in your inbox, including your Spam, Junk, or Promotions folder. If you do not receive it, please check that your email address was typed correctly — we need a working address to answer your inquiry.";
              }
              try {
                localStorage.setItem(LAST_CONTACT_KEY, JSON.stringify({ name: data.name || "", email: data.email }));
              } catch (e) { /* private mode: repeat-email help simply will not persist */ }
            } else if (data.email && form.getAttribute("data-form") !== "signin" &&
                       form.getAttribute("data-form") !== "registration") {
              // Inquiry forms only. Sign-in sends no email (the address was
              // confirmed at registration) and registration's own message
              // already covers its automated welcome email.
              successText += " We will reply to " + data.email + " — please check that address is correct.";
            }
            msg.textContent = successText;
            if (form.getAttribute("data-form") === "signin") {
              // Returning member: useful next steps, no email language.
              msg.appendChild(document.createTextNode(" See your "));
              var pointsLink = document.createElement("a");
              pointsLink.href = "points";
              pointsLink.textContent = "Smile Points";
              msg.appendChild(pointsLink);
              msg.appendChild(document.createTextNode(" or visit the "));
              var circleLink = document.createElement("a");
              circleLink.href = "loyal-circle";
              circleLink.textContent = "Loyal Circle";
              msg.appendChild(circleLink);
              msg.appendChild(document.createTextNode("."));
            }
            msg.style.display = "block";
          }
          // Sign-in success: keep the session token so the site knows the
          // visitor is signed in on later pages.
          if (form.getAttribute("data-form") === "signin" && result.body.token) {
            try {
              localStorage.setItem(HLO_TOKEN_KEY, result.body.token);
              if (result.body.user) localStorage.setItem(HLO_USER_KEY, JSON.stringify(result.body.user));
            } catch (e) { /* private mode: the session simply does not persist */ }
            updateSignedInUI();
            // If a page sent the user here with ?next=..., send them back
            // there now that they are signed in. Allowlist only (no open
            // redirect): the moderation page (admin only), Alegra City,
            // and Finance Tracker pages. Anything else is ignored and
            // normal sign-in behaviour above is unchanged.
            var next = null;
            try { next = new URLSearchParams(window.location.search).get("next"); } catch (e) {}
            var safeNext = null;
            if (next && next.indexOf("\\") === -1 && next.indexOf("..") === -1 && !/[\u0000-\u001f\u007f]/.test(next)) {
              if (/^\/moderation(\.html)?$/.test(next)) {
                if (result.body.user && result.body.user.is_admin) {
                  safeNext = "/moderation";
                } else if (msg) {
                  msg.appendChild(document.createTextNode(
                    " The moderation page is for the site owner only."));
                }
              } else if (/^\/alegra-city\/?$/.test(next)) {
                safeNext = "/alegra-city/";
              } else if (/^\/finance(\/[A-Za-z0-9._~\/-]*)?(\?[A-Za-z0-9._~=&%+-]*)?$/.test(next)) {
                safeNext = next;
              }
            }
            if (safeNext) window.location.href = safeNext;
          }
          form.reset();
        })
        .catch(function () {
          setSending(false);
          if (msg) {
            msg.textContent = "Sorry — something went wrong sending your message. Please try again or email us directly.";
            msg.style.display = "block";
          }
        });
    });
  });

  // ---- Donate page: frequency toggle + amount picker ----
  var freqButtons = document.querySelectorAll("[data-frequency]");
  var frequency = "one-time";
  freqButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      freqButtons.forEach(function (b) { b.classList.remove("selected"); });
      btn.classList.add("selected");
      frequency = btn.getAttribute("data-frequency");
      updateDonateSummary();
    });
  });

  var amountButtons = document.querySelectorAll("[data-amount]");
  var customAmount = document.getElementById("custom-amount");
  var amount = 25;
  amountButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      amountButtons.forEach(function (b) { b.classList.remove("selected"); });
      btn.classList.add("selected");
      amount = parseInt(btn.getAttribute("data-amount"), 10);
      if (customAmount) customAmount.value = "";
      updateDonateSummary();
    });
  });
  if (customAmount) {
    customAmount.addEventListener("input", function () {
      amountButtons.forEach(function (b) { b.classList.remove("selected"); });
      amount = parseFloat(customAmount.value) || 0;
      updateDonateSummary();
    });
  }

  function updateDonateSummary() {
    var summary = document.getElementById("donate-summary");
    var designation = document.getElementById("designation");
    if (!summary) return;
    var where = designation ? designation.options[designation.selectedIndex].text : "HLO generally";
    var amountText = amount > 0 ? "$" + (Number.isInteger(amount) ? amount : amount.toFixed(2)) : "an amount you choose";
    summary.textContent =
      "You have chosen: " + amountText + " " + (frequency === "monthly" ? "every month" : "one time") +
      " for " + where + ".";
  }
  var designation = document.getElementById("designation");
  if (designation) designation.addEventListener("change", updateDonateSummary);
  // Preselect the project from ?project= links on project detail pages.
  var projectParam = new URLSearchParams(window.location.search).get("project");
  var projectMap = {
    "mobile-sauna": "sauna",
    "health-teachings": "teachings",
    "law-clinic": "law",
    "scholarships": "scholarships",
    "rural-housing": "housing",
    "hud-housing": "hud"
  };
  if (designation && projectParam && projectMap[projectParam]) {
    designation.value = projectMap[projectParam];
  }
  updateDonateSummary();

  // ---- Donate page: card button (no checkout exists yet) ----
  var cardBtn = document.getElementById("card-donate-btn");
  var cardMsg = document.getElementById("card-donate-msg");
  if (cardBtn && cardMsg) {
    cardBtn.addEventListener("click", function () {
      cardMsg.textContent =
        "Card payments are being set up — our Stripe account is in progress. No real payment is taken yet. " +
        "In the meantime, the fee-free ways to give below work right now.";
      cardMsg.style.display = "block";
    });
  }

  // ---- Game 1: Memory Match ----
  var memoryGrid = document.getElementById("memory-grid");
  if (memoryGrid) {
    var symbols = ["🌿", "☀️", "❤️", "🏠", "📚", "⚖️", "🎓", "🧘"];
    var deck = symbols.concat(symbols);
    var firstCard = null;
    var lockBoard = false;
    var matchedPairs = 0;
    var moves = 0;
    var memoryStatus = document.getElementById("memory-status");

    function shuffle(array) {
      for (var i = array.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = array[i]; array[i] = array[j]; array[j] = tmp;
      }
      return array;
    }

    function buildBoard() {
      memoryGrid.innerHTML = "";
      firstCard = null;
      lockBoard = false;
      matchedPairs = 0;
      moves = 0;
      shuffle(deck);
      deck.forEach(function (symbol) {
        var card = document.createElement("button");
        card.type = "button";
        card.className = "memory-card";
        card.textContent = "?";
        card.setAttribute("data-symbol", symbol);
        card.setAttribute("aria-label", "Hidden card");
        card.addEventListener("click", function () { flipCard(card); });
        memoryGrid.appendChild(card);
      });
      if (memoryStatus) memoryStatus.textContent = "Pairs found: 0 of 8 · Moves: 0";
    }

    function flipCard(card) {
      if (lockBoard || card.classList.contains("flipped") || card.classList.contains("matched")) return;
      card.classList.add("flipped");
      card.textContent = card.getAttribute("data-symbol");
      if (!firstCard) {
        firstCard = card;
        return;
      }
      moves++;
      if (firstCard.getAttribute("data-symbol") === card.getAttribute("data-symbol")) {
        firstCard.classList.add("matched");
        card.classList.add("matched");
        firstCard = null;
        matchedPairs++;
        if (memoryStatus) memoryStatus.textContent = "Pairs found: " + matchedPairs + " of 8 · Moves: " + moves;
        if (matchedPairs === 8 && memoryStatus) {
          // Smile Points: finishing all 8 pairs earns 5 points (once per
          // game per day, max 15/day from games — enforced server-side).
          hloAwardGamePoints("memory", memoryStatus, "Well done! You matched all 8 pairs in " + moves + " moves.");
        }
      } else {
        lockBoard = true;
        var first = firstCard;
        firstCard = null;
        if (memoryStatus) memoryStatus.textContent = "Pairs found: " + matchedPairs + " of 8 · Moves: " + moves;
        setTimeout(function () {
          first.classList.remove("flipped");
          first.textContent = "?";
          card.classList.remove("flipped");
          card.textContent = "?";
          lockBoard = false;
        }, 800);
      }
    }

    document.getElementById("memory-restart").addEventListener("click", buildBoard);
    buildBoard();
  }

  // ---- Game 2: ESP Trainer ----
  var espArea = document.getElementById("esp-game");
  if (espArea) {
    var espSymbols = [
      { name: "star", glyph: "★" },
      { name: "circle", glyph: "●" },
      { name: "square", glyph: "■" },
      { name: "waves", glyph: "≈" },
      { name: "cross", glyph: "✚" }
    ];
    var round = 0;
    var score = 0;
    var hidden = null;
    var espResult = document.getElementById("esp-result");
    var espStatus = document.getElementById("esp-status");
    var espButtons = document.querySelectorAll(".esp-btn");
    var espNext = document.getElementById("esp-next");

    function startRound() {
      if (round >= 25) {
        if (espResult) espResult.textContent = "Finished! You guessed " + score + " out of 25 correctly.";
        if (espStatus) espStatus.textContent = "Round 25 of 25 · Score: " + score;
        espButtons.forEach(function (b) { b.disabled = true; });
        if (espNext) espNext.textContent = "Play again";
        return;
      }
      hidden = espSymbols[Math.floor(Math.random() * espSymbols.length)];
      round++;
      if (espStatus) espStatus.textContent = "Round " + round + " of 25 · Score: " + score;
      if (espResult) espResult.textContent = "Which symbol is hidden? Take your best guess.";
      espButtons.forEach(function (b) { b.disabled = false; });
      if (espNext) espNext.style.display = "none";
    }

    espButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!hidden) return;
        espButtons.forEach(function (b) { b.disabled = true; });
        var guess = btn.getAttribute("data-symbol");
        if (guess === hidden.name) {
          score++;
          if (espResult) espResult.textContent = "Correct! It was the " + hidden.name + " " + hidden.glyph + ".";
        } else {
          if (espResult) espResult.textContent = "Not this time — it was the " + hidden.name + " " + hidden.glyph + ".";
        }
        if (espStatus) espStatus.textContent = "Round " + round + " of 25 · Score: " + score;
        if (round >= 25) {
          // Smile Points: finishing all 25 rounds earns 5 points (once
          // per game per day, max 15/day from games — enforced server-side).
          if (espResult) {
            hloAwardGamePoints("esp", espResult, "Finished! You guessed " + score + " out of 25 correctly.");
          }
          if (espNext) { espNext.style.display = "inline-block"; espNext.textContent = "Play again"; }
        } else if (espNext) {
          espNext.style.display = "inline-block";
          espNext.textContent = "Next round";
        }
      });
    });

    if (espNext) {
      espNext.addEventListener("click", function () {
        if (round >= 25) {
          round = 0;
          score = 0;
        }
        startRound();
      });
    }
    startRound();
  }

  // ---- Sign-in page: "Forgot password?" ----
  var forgotLink = document.getElementById("forgot-password-link");
  var forgotMsg = document.getElementById("forgot-msg");
  if (forgotLink && forgotMsg) {
    forgotLink.addEventListener("click", function (event) {
      event.preventDefault();
      forgotMsg.textContent = "The site cannot email you a reset link — HLO has no custom domain for sending mail. If you forgot your password, email healthylivingorganization@outlook.com and the site owner can set a new temporary password for you.";
      forgotMsg.style.display = "block";
    });
  }

  // ---- Motion package (interactive preview): scroll reveal, hero
  // parallax, goal count-up. Plain JS, no libraries. Everything here
  // is skipped when the user prefers reduced motion, and content stays
  // fully visible if IntersectionObserver is unavailable.
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var canObserve = typeof IntersectionObserver !== "undefined";

  if (!reduceMotion) {
    // -- Scroll reveal: sections and cards fade + rise as they enter view.
    // Elements already inside the initial viewport are left visible:
    // hiding them behind the reveal kept above-the-fold content (e.g. the
    // first game box on games.html, inside one very tall section whose
    // 12% visibility threshold is not met on first paint) blank until
    // the visitor scrolled (audit 2026-12-05).
    // NOTE (2026-12-05, donate.html white-page bug): `section.block` is
    // deliberately NOT a reveal target. A section is a container, and a
    // very tall one can never reach the observer's 12% visibility
    // threshold — on a phone, donate.html's single section holding all
    // eleven give-boxes is ~8,000px tall against a ~700px viewport, so
    // it could never become 12% visible; once its top scrolled below
    // the fold it was given .reveal and stayed at opacity 0 forever,
    // hiding the whole page body while header and footer (not reveal
    // targets) still showed. The boxes inside still reveal individually.
    // The height guard below is the same protection for any other
    // element too tall to ever meet the threshold.
    var revealEls = document.querySelectorAll(
      ".card, .pillar, .post-card, .game-box, .give-box, .numbers-strip, .picker-card, .timeline-item, .share-card"
    );
    var toReveal = [];
    revealEls.forEach(function (el) {
      var rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight && rect.bottom > 0) return; // in view on load: keep visible
      if (rect.height > window.innerHeight / 0.12) return; // too tall to ever reach the 12% threshold: keep visible
      el.classList.add("reveal");
      toReveal.push(el);
    });
    // Stagger cards inside the same grid so they rise one after another.
    document.querySelectorAll(".cards, .pillars, .picker-grid, .timeline-track").forEach(function (grid) {
      Array.prototype.forEach.call(grid.children, function (child, i) {
        child.style.transitionDelay = (i * 70) + "ms";
      });
    });
    function showEl(el) {
      el.classList.add("is-visible");
      // Once revealed, drop the .reveal class (and the stagger delay)
      // so the element's own hover transition applies from then on.
      var delay = parseInt(el.style.transitionDelay, 10) || 0;
      setTimeout(function () {
        el.classList.remove("reveal");
        el.style.transitionDelay = "";
      }, 700 + delay);
    }
    if (canObserve) {
      var revealObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            showEl(entry.target);
            revealObserver.unobserve(entry.target);
          }
        });
      }, { threshold: 0.12, rootMargin: "0px 0px -48px 0px" });
      toReveal.forEach(function (el) { revealObserver.observe(el); });
    } else {
      toReveal.forEach(function (el) { showEl(el); });
    }

    // -- Goal amounts: count up from $0 when they scroll into view.
    // The original text is restored exactly at the end, so nothing
    // about the goal ever changes — only how it appears.
    var goalEls = document.querySelectorAll(".goal");
    function animateGoal(el) {
      var match = el.textContent.match(/\$([0-9,]+)/);
      if (!match) return;
      var target = parseInt(match[1].replace(/,/g, ""), 10);
      var original = el.textContent;
      var start = null;
      var duration = 1200;
      function frame(now) {
        if (start === null) start = now;
        var progress = Math.min((now - start) / duration, 1);
        var eased = 1 - Math.pow(1 - progress, 3);
        var current = Math.round(target * eased);
        el.textContent = original.replace(/\$[0-9,]+/, "$" + current.toLocaleString("en-US"));
        if (progress < 1) requestAnimationFrame(frame);
        else el.textContent = original;
      }
      requestAnimationFrame(frame);
    }
    if (canObserve) {
      var goalObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            animateGoal(entry.target);
            goalObserver.unobserve(entry.target);
          }
        });
      }, { threshold: 0.4 });
      goalEls.forEach(function (el) { goalObserver.observe(el); });
    }
    // (Without IntersectionObserver the goals simply keep their final
    // values — no animation, no content change.)

    // -- Hero parallax: the hero content drifts gently as you scroll.
    var hero = document.querySelector(".hero");
    var heroWrap = hero ? hero.querySelector(".wrap") : null;
    if (hero && heroWrap) {
      var ticking = false;
      window.addEventListener("scroll", function () {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(function () {
          var y = window.scrollY || window.pageYOffset;
          if (y < hero.offsetHeight) {
            heroWrap.style.transform = "translateY(" + Math.min(y * 0.2, 48) + "px)";
          }
          ticking = false;
        });
      }, { passive: true });
    }
  }

  // ---- Round 2: theme toggle, scroll progress, back-to-top, spotlight,
  // project filter, timeline, picker, numbers count-up. Plain JS, no
  // libraries. Everything here is skipped or softened when the user
  // prefers reduced motion.
  var rootEl = document.documentElement;

  // -- Theme: dark emerald is always the default; only an explicit stored
  // choice of light switches to the light theme. A tiny inline script in
  // <head> already applied the same choice before first paint; this
  // re-applies it (harmless if already set), keeps the toggle button in
  // sync, and handles clicks.
  try {
    var storedTheme = localStorage.getItem("hlo-theme");
    if (storedTheme === "light") rootEl.setAttribute("data-theme", "light");
    else rootEl.removeAttribute("data-theme");
  } catch (e) { /* private mode: the default dark theme simply stays */ }
  function currentTheme() {
    return rootEl.getAttribute("data-theme") === "light" ? "light" : "dark";
  }
  var themeBtn = null;
  function syncThemeButton() {
    if (!themeBtn) return;
    var theme = currentTheme();
    themeBtn.textContent = theme === "light" ? "☾" : "☀";
    var label = theme === "light" ? "Switch to dark theme" : "Switch to light theme";
    themeBtn.setAttribute("aria-label", label);
    themeBtn.setAttribute("title", label);
  }
  function applyTheme(theme) {
    if (theme === "light") rootEl.setAttribute("data-theme", "light");
    else rootEl.removeAttribute("data-theme");
    try { localStorage.setItem("hlo-theme", theme); } catch (e) {}
    syncThemeButton();
  }
  var navEl = document.querySelector(".site-nav");
  if (navEl) {
    themeBtn = document.createElement("button");
    themeBtn.type = "button";
    themeBtn.className = "theme-toggle";
    themeBtn.addEventListener("click", function () {
      applyTheme(currentTheme() === "light" ? "dark" : "light");
    });
    navEl.appendChild(themeBtn);
    syncThemeButton();
  }

  // -- Scroll progress bar + back-to-top button (created here so no
  // HTML file needs editing for them).
  var progressBar = document.createElement("div");
  progressBar.id = "scroll-progress";
  progressBar.setAttribute("aria-hidden", "true");
  document.body.appendChild(progressBar);
  var toTopBtn = document.createElement("button");
  toTopBtn.id = "to-top";
  toTopBtn.type = "button";
  toTopBtn.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M5 12l7-7 7 7"/></svg>';
  toTopBtn.setAttribute("aria-label", "Back to top");
  toTopBtn.addEventListener("click", function () {
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  });
  document.body.appendChild(toTopBtn);
  var chromeTicking = false;
  function onScrollChrome() {
    var doc = document.documentElement;
    var max = doc.scrollHeight - doc.clientHeight;
    var y = window.scrollY || window.pageYOffset;
    progressBar.style.width = (max > 0 ? (y / max) * 100 : 0) + "%";
    if (y > 600) toTopBtn.classList.add("show");
    else toTopBtn.classList.remove("show");
  }
  window.addEventListener("scroll", function () {
    if (chromeTicking) return;
    chromeTicking = true;
    requestAnimationFrame(function () { onScrollChrome(); chromeTicking = false; });
  }, { passive: true });
  onScrollChrome();

  // -- Spotlight glow: a soft light follows the mouse over cards.
  // (Pointer devices only; touch screens simply never trigger it.)
  if (window.matchMedia("(pointer: fine)").matches) {
    document.querySelectorAll(".card, .pillar, .post-card, .game-box, .give-box, .featured, .share-card, .picker-card, .timeline-item").forEach(function (el) {
      el.addEventListener("mousemove", function (event) {
        var rect = el.getBoundingClientRect();
        el.style.setProperty("--mx", (event.clientX - rect.left) + "px");
        el.style.setProperty("--my", (event.clientY - rect.top) + "px");
      });
    });
  }

  // -- Project explorer filter (projects.html only). Cards are matched
  // by the focus-area pill already printed on each card.
  var filterRow = document.getElementById("project-filters");
  if (filterRow) {
    var filterCount = document.getElementById("filter-count");
    var projectCards = Array.prototype.slice.call(document.querySelectorAll(".cards .card"));
    function applyFilter(value) {
      var shown = 0;
      projectCards.forEach(function (card) {
        var pill = card.querySelector(".pill");
        var category = pill ? pill.textContent.trim() : "";
        if (value === "all" || category === value) {
          shown++;
          card.classList.remove("is-hidden");
          if (!reduceMotion) {
            card.classList.remove("filter-pop");
            void card.offsetWidth; // restart the pop animation
            card.classList.add("filter-pop");
          }
        } else {
          card.classList.add("is-hidden");
          card.classList.remove("filter-pop");
        }
      });
      if (filterCount) {
        filterCount.textContent = "Showing " + shown + " of " + projectCards.length + " projects";
      }
    }
    filterRow.querySelectorAll(".filter-chip").forEach(function (chip) {
      chip.addEventListener("click", function () {
        filterRow.querySelectorAll(".filter-chip").forEach(function (c) {
          c.classList.remove("active");
          c.setAttribute("aria-pressed", "false");
        });
        chip.classList.add("active");
        chip.setAttribute("aria-pressed", "true");
        applyFilter(chip.getAttribute("data-filter"));
      });
    });
  }

  // -- Interactive timeline (our-mission.html only). Clicking (or
  // pressing Enter/Space on) a milestone marks it active; the arrows
  // scroll the track on wide screens.
  var timelineTrack = document.querySelector(".timeline-track");
  if (timelineTrack) {
    var timelineItems = Array.prototype.slice.call(timelineTrack.querySelectorAll(".timeline-item"));
    function activateTimeline(item) {
      timelineItems.forEach(function (it) {
        it.classList.remove("is-active");
        it.setAttribute("aria-pressed", "false");
      });
      item.classList.add("is-active");
      item.setAttribute("aria-pressed", "true");
    }
    timelineItems.forEach(function (item) {
      item.addEventListener("click", function () { activateTimeline(item); });
      item.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          activateTimeline(item);
        }
      });
    });
    var timelinePrev = document.getElementById("timeline-prev");
    var timelineNext = document.getElementById("timeline-next");
    function timelineStep(dir) {
      var step = timelineItems.length ? timelineItems[0].offsetWidth + 18 : 320;
      timelineTrack.scrollBy({ left: dir * step, behavior: reduceMotion ? "auto" : "smooth" });
    }
    if (timelinePrev) timelinePrev.addEventListener("click", function () { timelineStep(-1); });
    if (timelineNext) timelineNext.addEventListener("click", function () { timelineStep(1); });
  }

  // -- "I want to…" guided picker (home page only). A brief pressed
  // state plays, then the link is followed. Without JS the cards are
  // plain links and work as normal.
  document.querySelectorAll(".picker-card").forEach(function (card) {
    card.addEventListener("click", function (event) {
      event.preventDefault();
      var href = card.getAttribute("href");
      card.classList.add("picked");
      if (reduceMotion) {
        window.location.href = href;
      } else {
        setTimeout(function () { window.location.href = href; }, 180);
      }
    });
  });

  // -- "By the numbers" count-up (home page only). Same pattern as the
  // goal count-up: animate from 0, restore the exact original text.
  var statNums = document.querySelectorAll("[data-count]");
  function animateStat(el) {
    var target = parseInt(el.getAttribute("data-count"), 10);
    if (isNaN(target)) return;
    var original = el.textContent;
    if (reduceMotion) { el.textContent = original; return; }
    var start = null;
    var duration = 1100;
    function frame(now) {
      if (start === null) start = now;
      var progress = Math.min((now - start) / duration, 1);
      var eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = String(Math.round(target * eased));
      if (progress < 1) requestAnimationFrame(frame);
      else el.textContent = original;
    }
    requestAnimationFrame(frame);
  }
  if (statNums.length && canObserve) {
    var statObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          animateStat(entry.target);
          statObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.4 });
    statNums.forEach(function (el) { statObserver.observe(el); });
  }
  // (Without IntersectionObserver the numbers simply keep their values.)
});

// ---- Footer copyright year (freshness bot, 2026-12-05) ----------------------
// Every page hard-codes "&copy; 2026 ..." in its footer, which goes stale on
// Jan 1, 2027 on all 31 pages at once. Rewrite the year at load instead of
// editing every footer every January. Runs immediately: this script loads at
// the end of <body>, so the footer already exists.
(function () {
  var year = String(new Date().getFullYear());
  var ps = document.querySelectorAll(".footer-bottom p");
  for (var i = 0; i < ps.length; i++) {
    if (ps[i].textContent.indexOf("\u00a9 20") === 0) {
      ps[i].textContent = ps[i].textContent.replace(/^\u00a9 20\d\d/, "\u00a9 " + year);
    }
  }
})();
