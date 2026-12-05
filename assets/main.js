/* Healthy Living Organization — shared script
   Plain vanilla JavaScript, no libraries, no build step. */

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
  "ad-submit": "/api/ad-submit"
};

document.addEventListener("DOMContentLoaded", function () {
  // ---- Mobile navigation toggle ----
  var navToggle = document.querySelector(".nav-toggle");
  var nav = document.querySelector(".site-nav");
  if (navToggle && nav) {
    navToggle.addEventListener("click", function () {
      nav.classList.toggle("open");
    });
  }

  // ---- Forms: POST JSON to the matching /api/... endpoint ----
  document.querySelectorAll("form[data-form]").forEach(function (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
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
      if (msg) {
        msg.textContent = "Sending…";
        msg.style.display = "block";
      }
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
          if (!result.body || result.body.ok !== true) {
            if (msg) {
              msg.textContent = (result.body && result.body.error) ||
                "Sorry — something went wrong sending your message. Please try again or email us directly.";
              msg.style.display = "block";
            }
            return;
          }
          if (msg) {
            msg.textContent = result.body.message || "Thank you! Your message was sent.";
            msg.style.display = "block";
          }
          form.reset();
        })
        .catch(function () {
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
      amount = parseInt(customAmount.value, 10) || 0;
      updateDonateSummary();
    });
  }

  function updateDonateSummary() {
    var summary = document.getElementById("donate-summary");
    var designation = document.getElementById("designation");
    if (!summary) return;
    var where = designation ? designation.options[designation.selectedIndex].text : "HLO generally";
    var amountText = amount > 0 ? "$" + amount : "an amount you choose";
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
          memoryStatus.textContent = "Well done! You matched all 8 pairs in " + moves + " moves.";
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
      forgotMsg.textContent = "Password reset will be available when accounts launch.";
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
    var revealEls = document.querySelectorAll(
      "section.block, .card, .pillar, .post-card, .game-box, .give-box"
    );
    revealEls.forEach(function (el) {
      el.classList.add("reveal");
    });
    // Stagger cards inside the same grid so they rise one after another.
    document.querySelectorAll(".cards, .pillars").forEach(function (grid) {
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
      revealEls.forEach(function (el) { revealObserver.observe(el); });
    } else {
      revealEls.forEach(function (el) { showEl(el); });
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
});
