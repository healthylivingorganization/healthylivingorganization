// HLO Finance Tracker — shared client code for all /finance/ pages.
// Loaded ONLY by finance pages (not by main.js). Handles auth headers,
// IndexedDB receipt photos (device-local, never uploaded), Tesseract.js
// OCR (client-side, suggestions only), API calls, and service-worker
// registration.
//
// Privacy promise: receipt/invoice photos stay in this browser's IndexedDB.
// Only numbers (amount, date, category, vendor, note) are sent to the API.
// Tesseract.js v7 (pinned CDN) — English data ~3 MB, cached in IndexedDB.
// Photos only: Tesseract.js does NOT accept PDF input.
(function () {
  "use strict";

  var TOKEN_KEY = "hlo-token";
  var CURRENCY_KEY = "hlo-finance-currency";
  // Exact-version pin + SRI: a floating "@7" would silently run any
  // future 7.x release (or a compromised CDN file) in these pages.
  // Hash verified 2026-12-20 against the served 7.0.0 file
  // (62,961 bytes; SHA-256 matches jsDelivr's data API listing).
  var TESSERACT_CDN = "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js";
  var TESSERACT_SRI = "sha384-2BQ3U30dK0b0Uczxqr41I9UvZkzr4V9Hv8uSzMMZAlmhsFClvdZX5wi5fDCzG+tM";

  // --- Auth ---------------------------------------------------------------
  function getToken() {
    try { return localStorage.getItem(TOKEN_KEY); } catch (e) { return null; }
  }

  // Sign-in URL that remembers where to return after login, so the
  // sign-in page can send the user back to the finance page they came from.
  function signinUrl() {
    var here = window.location.pathname + window.location.search;
    return "../signin?next=" + encodeURIComponent(here);
  }

  // Redirects to sign-in when there is no token. Returns the token otherwise.
  function requireAuth() {
    var token = getToken();
    if (!token) {
      window.location.href = signinUrl();
      return null;
    }
    return token;
  }

  // --- API ----------------------------------------------------------------
  async function api(path, options) {
    var token = getToken();
    var opts = options || {};
    var headers = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = "Bearer " + token;
    var res = await fetch(path, {
      method: opts.method || "GET",
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    var data = null;
    try { data = await res.json(); } catch (e) { /* non-JSON (e.g. export) */ }
    if (res.status === 401) {
      try { localStorage.removeItem(TOKEN_KEY); } catch (e) {}
      window.location.href = signinUrl();
      throw new Error("Signed out — please sign in again.");
    }
    if (!res.ok || (data && data.ok === false)) {
      throw new Error((data && data.error) || ("Request failed (" + res.status + ")"));
    }
    return data;
  }

  // Download (CSV/JSON export) with auth — fetch + blob, keeps the token
  // out of the URL.
  async function download(path, filename) {
    var token = getToken();
    var res = await fetch(path, { headers: { "Authorization": "Bearer " + token } });
    if (res.status === 401) {
      window.location.href = signinUrl();
      throw new Error("Signed out — please sign in again.");
    }
    if (!res.ok) throw new Error("Download failed (" + res.status + ")");
    var blob = await res.blob();
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
  }

  // --- Money --------------------------------------------------------------
  function getCurrency() {
    try { return localStorage.getItem(CURRENCY_KEY) || "USD"; } catch (e) { return "USD"; }
  }
  function setCurrency(code) {
    try { localStorage.setItem(CURRENCY_KEY, code); } catch (e) {}
  }
  function fmtCents(cents, currency) {
    var cur = currency || getCurrency();
    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency", currency: cur,
      }).format(cents / 100);
    } catch (e) {
      return (cents / 100).toFixed(2) + " " + cur;
    }
  }
  // "12.34", "12,34", "$12.34", US "1,234.56" and European
  // "1.234,56" -> cents, or null when invalid. When both separators
  // appear the last one is the decimal point and the other must be
  // valid thousands grouping. A lone separator with exactly three
  // digits after it ("1,234" / "1.234") stays invalid: ambiguous
  // between thousands and a 3-decimal fraction.
  function parseAmountToCents(text) {
    if (text === undefined || text === null) return null;
    var s = String(text).trim().replace(/[$€£¥\s]/g, "");
    var hasDot = s.indexOf(".") !== -1;
    var hasComma = s.indexOf(",") !== -1;
    if (hasDot && hasComma) {
      var dec = s.lastIndexOf(".") > s.lastIndexOf(",") ? "." : ",";
      var thou = dec === "." ? "," : ".";
      var parts = s.split(dec);
      if (parts.length !== 2) return null;
      var groups = parts[0].split(thou);
      if (!/^\d{1,3}$/.test(groups[0])) return null;
      for (var i = 1; i < groups.length; i++) {
        if (!/^\d{3}$/.test(groups[i])) return null;
      }
      s = groups.join("") + "." + parts[1];
    } else if (hasComma) {
      s = s.replace(",", ".");
    }
    if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
    var cents = Math.round(parseFloat(s) * 100);
    return cents > 0 && cents <= 1000000000000 ? cents : null;
  }

  // --- Dates --------------------------------------------------------------
  function monthRange(monthStr) {
    // monthStr "YYYY-MM" -> { from: "YYYY-MM-01", to: "YYYY-MM-<last>" }
    var parts = monthStr.split("-");
    var y = Number(parts[0]);
    var m = Number(parts[1]);
    var last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    var mm = String(m).padStart(2, "0");
    return { from: y + "-" + mm + "-01", to: y + "-" + mm + "-" + String(last).padStart(2, "0") };
  }
  function currentMonth() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
  }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" +
      String(d.getDate()).padStart(2, "0");
  }

  // --- IndexedDB: receipt photos (device-local only) ----------------------
  // Database "hlo-finance-photos", store "photos": key = photo_id (random),
  // value = { blob, name, created_at }. Nothing here is ever uploaded.
  var DB_NAME = "hlo-finance-photos";
  var STORE = "photos";

  function openPhotosDb() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        req.result.createObjectStore(STORE, { keyPath: "id" });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function newPhotoId() {
    var bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return "ph_" + Array.from(bytes).map(function (b) { return b.toString(16).padStart(2, "0"); }).join("");
  }

  // Stores a File/Blob, returns the photo_id to save with the transaction.
  async function savePhoto(file) {
    var db = await openPhotosDb();
    var id = newPhotoId();
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put({ id: id, blob: file, name: file.name || "receipt", created_at: new Date().toISOString() });
      tx.oncomplete = function () { resolve(id); };
      tx.onerror = function () { reject(tx.error); };
    });
  }

  async function getPhoto(photoId) {
    var db = await openPhotosDb();
    return new Promise(function (resolve, reject) {
      var req = db.transaction(STORE, "readonly").objectStore(STORE).get(photoId);
      req.onsuccess = function () { resolve(req.result || null); };
      req.onerror = function () { reject(req.error); };
    });
  }

  async function deletePhoto(photoId) {
    var db = await openPhotosDb();
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(photoId);
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
    });
  }

  async function clearAllPhotos() {
    var db = await openPhotosDb();
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).clear();
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
    });
  }

  // --- OCR (Tesseract.js v7, client-side, suggestions only) ---------------
  // Default usage: createWorker('eng') -> recognize(image) -> terminate().
  // Single-threaded core by default — no COOP/COEP headers needed.
  // English data (~3 MB) downloads once and is cached in IndexedDB.
  // Photos only: Tesseract.js does not accept PDF input.
  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = TESSERACT_CDN;
      s.integrity = TESSERACT_SRI;
      s.crossOrigin = "anonymous";
      s.onload = function () { resolve(window.Tesseract); };
      s.onerror = function () { reject(new Error("Could not load the OCR library. Check your connection and try again.")); };
      document.head.appendChild(s);
    });
  }

  // Runs OCR on a File/Blob and returns best-guess { amount, date, vendor }
  // — SUGGESTIONS ONLY. The user must review and correct before saving.
  async function scanReceipt(file, onProgress) {
    var Tesseract = await loadTesseract();
    // Exact-version paths for the parts SRI cannot cover (worker,
    // WASM core, language data): pinned, though not hash-verified.
    var worker = await Tesseract.createWorker("eng", 1, {
      workerPath: "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/worker.min.js",
      corePath: "https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0",
      langPath: "https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int"
    });
    try {
      var result = await worker.recognize(file);
      var text = (result.data && result.data.text) || "";
      return parseReceiptText(text);
    } finally {
      try { await worker.terminate(); } catch (e) {}
    }
  }

  function parseReceiptText(text) {
    var out = { amount: "", date: "", vendor: "", raw: text };
    var lines = text.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    if (lines.length) out.vendor = lines[0].slice(0, 120);

    // Date: prefer YYYY-MM-DD, then MM/DD/YYYY or DD/MM/YYYY, then
    // "12 Dec 2026" style. Returns YYYY-MM-DD or "".
    var dateMatch =
      text.match(/(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/) ||
      text.match(/(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})/);
    if (dateMatch) {
      var y, m, d;
      if (dateMatch[1].length === 4) {
        y = dateMatch[1]; m = dateMatch[2]; d = dateMatch[3];
      } else {
        // Ambiguous: assume MM/DD/YYYY (US receipts).
        m = dateMatch[1]; d = dateMatch[2]; y = dateMatch[3];
        if (y.length === 2) y = "20" + y;
      }
      var iso = y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
      if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
        var dt = new Date(iso + "T00:00:00Z");
        // Round-trip check: Date rolls Feb 31 over to Mar 3
        // instead of failing, so compare the parsed date back.
        if (!isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === iso) out.date = iso;
      }
    }

    // Amount: the largest $-style number near "total"/"amount"/"balance",
    // else the largest money-like number on the page.
    var amounts = [];
    var moneyRe = /\$?\s*(\d{1,3}(?:[,\s]\d{3})*|\d+)\.(\d{2})\b/g;
    var match;
    while ((match = moneyRe.exec(text)) !== null) {
      var cents = Math.round(parseFloat(match[1].replace(/[,\s]/g, "") + "." + match[2]) * 100);
      if (cents > 0) amounts.push({ cents: cents, idx: match.index });
    }
    // European style: dot thousands, comma decimal ("1.234,56").
    var moneyReEu = /[€$£]?\s*(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})\b/g;
    while ((match = moneyReEu.exec(text)) !== null) {
      var centsEu = Math.round(parseFloat(match[1].replace(/\./g, "") + "." + match[2]) * 100);
      if (centsEu > 0) amounts.push({ cents: centsEu, idx: match.index });
    }
    if (amounts.length) {
      var lower = text.toLowerCase();
      var totalAt = Math.max(
        lower.lastIndexOf("total"), lower.lastIndexOf("amount due"),
        lower.lastIndexOf("balance due"), lower.lastIndexOf("grand total"),
        lower.lastIndexOf("importe")
      );
      var nearTotal = amounts.filter(function (a) { return totalAt >= 0 && a.idx >= totalAt - 40 && a.idx <= totalAt + 200; });
      var pick = nearTotal.length
        ? nearTotal.reduce(function (a, b) { return b.cents > a.cents ? b : a; })
        : amounts.reduce(function (a, b) { return b.cents > a.cents ? b : a; });
      out.amount = (pick.cents / 100).toFixed(2);
    }
    return out;
  }

  // --- Categories ---------------------------------------------------------
  async function loadCategories() {
    var data = await api("/api/finance/categories");
    return data.categories || [];
  }

  // --- Service worker (finance scope only) --------------------------------
  // finance/sw.js lives under /finance/, so its default scope is /finance/*
  // — exactly the pages of this app. Registered only from finance pages.
  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {
        // Offline install is a nice-to-have; the app works without it.
      });
    });
  }

  // --- Small UI helpers ---------------------------------------------------
  function setMsg(el, text, isError) {
    if (!el) return;
    el.textContent = text || "";
    el.classList.toggle("error", !!isError);
  }

  // Replaces a "Loading…" placeholder with a visible error + a "Try again"
  // button. Use this whenever a list fails to load: without it a failed
  // fetch leaves the page looking silently stuck on "Loading…" with only
  // a small status line as a clue. Does nothing when the element no
  // longer shows a loading placeholder (content already rendered).
  function showLoadError(el, message, retryFn) {
    if (!el || !/Loading/.test(el.textContent)) return;
    var safe = String(message == null ? "" : message).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
    el.innerHTML = "<p class=\"small\">Could not load: " + safe + "</p>" +
      "<p><button type=\"button\" class=\"btn ghost\" data-retry>Try again</button></p>";
    var btn = el.querySelector("[data-retry]");
    if (btn && retryFn) btn.addEventListener("click", retryFn);
  }

  // Floating "+ Add" button (phones only): one tap to add an expense or
  // income from anywhere in the tracker. Shown on the dashboard,
  // transactions, reports, and settings pages — not on the add or setup
  // pages, where the form is already in front of you. CSS gates it to
  // phone widths; the link is extensionless, like every finance link.
  function initFab() {
    var path = window.location.pathname || "";
    if (path.indexOf("/finance/") !== 0) return;
    if (/\/finance\/(add|setup)(\.html)?$/.test(path)) return;
    var fab = document.createElement("a");
    fab.className = "fin-fab";
    fab.href = "add";
    fab.setAttribute("aria-label", "Add expense or income");
    fab.textContent = "+";
    document.body.appendChild(fab);
    fab.classList.add("show");
    // Lets CSS lift the back-to-top button above the FAB so the two
    // fixed circles never sit on top of each other.
    document.body.classList.add("has-fab");
  }

  // Expose the shared API to finance pages.
  window.HLOFinance = {
    requireAuth: requireAuth,
    getToken: getToken,
    api: api,
    download: download,
    getCurrency: getCurrency,
    setCurrency: setCurrency,
    fmtCents: fmtCents,
    parseAmountToCents: parseAmountToCents,
    monthRange: monthRange,
    currentMonth: currentMonth,
    todayStr: todayStr,
    savePhoto: savePhoto,
    getPhoto: getPhoto,
    deletePhoto: deletePhoto,
    clearAllPhotos: clearAllPhotos,
    scanReceipt: scanReceipt,
    loadCategories: loadCategories,
    registerServiceWorker: registerServiceWorker,
    setMsg: setMsg,
    showLoadError: showLoadError,
    NO_TAX_ADVICE: "This is a record-keeping tool, not tax advice. Talk to a tax professional about your taxes.",
  };

  registerServiceWorker();
  initFab();
})();
