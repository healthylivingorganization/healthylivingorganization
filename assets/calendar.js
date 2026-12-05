/* Healthy Living Organization — site calendar renderer
   Plain vanilla JavaScript, no libraries, no build step.
   Reads assets/site-calendar.json (the single source of truth for every
   dated item on the site) and renders the dated sections from it, so a
   date is never hand-edited into an HTML page again.

   Rules (see files/Site-Dated-Content-Audit.md):
   - Upcoming planned items render with their date. Past-due planned items
     render flagged "status to confirm" — they are NEVER auto-marked done.
   - Done items move to an "Already happened" archive and disappear from
     the upcoming list. "Coming soon" copy disappears the same way, by
     itself, the moment the calendar item is marked done (with proof).
   - If the calendar cannot load, the static HTML fallback stays exactly
     as written — the page never goes blank.
   - Dates compare in America/New_York, as YYYY-MM-DD strings. */
(function () {
  "use strict";

  function todayStr() {
    try {
      return new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    } catch (e) {
      var d = new Date();
      return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    }
  }

  function formatDate(iso) {
    var d = new Date(iso + "T12:00:00");
    try {
      return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" });
    } catch (e) {
      return iso;
    }
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* Pure: render the Loyal Circle milestones for a given "today".
     Returns { upcoming: html, done: html }. Testable without a DOM. */
  function renderMilestones(items, today) {
    var list = items
      .filter(function (it) { return it.kind === "milestone" && it.page === "loyal-circle"; })
      .sort(function (a, b) { return (a.date || "") < (b.date || "") ? -1 : 1; });
    var upcoming = "";
    var done = "";
    list.forEach(function (it) {
      var bullets = (it.bullets || []).join("; ");
      if (bullets && bullets.slice(-1) !== ".") bullets += ".";
      if (it.status === "done") {
        done += "<p><strong>Done " + esc(formatDate(it.date)) + ":</strong> " + esc(it.doneNote || it.title) + "</p>";
        return;
      }
      var overdue = it.date && it.date < today;
      if (overdue || it.status === "check-needed") {
        upcoming += "<p><strong>Due " + esc(formatDate(it.date)) + " — status to confirm:</strong> " + esc(bullets) +
          " This date has passed and we have not confirmed these steps yet — see the monthly note for the real status.</p>";
      } else {
        upcoming += "<p><strong>By " + esc(formatDate(it.date)) + ":</strong> " + esc(bullets) + "</p>";
      }
    });
    if (!upcoming) {
      upcoming = list.length
        ? "<p>All of the milestones above are done. The next steps are being set in the monthly note.</p>"
        : "<p>What happens next is being set — read the monthly note, or email us.</p>";
    }
    return { upcoming: upcoming, done: done };
  }

  /* DOM: apply one calendar item to every element that names it.
     data-cal-pill="id"  -> status pill text (Live / Coming soon / Check needed)
     data-cal-copy="id"  -> paragraph copy (soonCopy until done, then liveCopy)
     data-cal-slot="id"  -> video player, inserted only when done AND a
                            real video file is named. Done without a file is
                            treated as check-needed, never as live. */
  function applyItem(doc, it) {
    var i, els;
    /* Done without proof is not done: a video marked live with no file
       linked is treated as check-needed everywhere, not just in its slot. */
    var effective = it.status;
    if (it.videoSrc !== undefined && it.status === "done" && !it.videoSrc) effective = "check-needed";
    if (it.pillSoon || it.pillLive) {
      els = doc.querySelectorAll('[data-cal-pill="' + it.id + '"]');
      for (i = 0; i < els.length; i++) {
        if (effective === "done") els[i].textContent = it.pillLive || it.pillSoon;
        else if (effective === "check-needed") els[i].textContent = "Check needed";
        else els[i].textContent = it.pillSoon || it.pillLive;
      }
    }
    if (it.soonCopy || it.liveCopy) {
      els = doc.querySelectorAll('[data-cal-copy="' + it.id + '"]');
      for (i = 0; i < els.length; i++) {
        els[i].innerHTML = effective === "done" ? (it.liveCopy || it.soonCopy) : it.soonCopy;
      }
    }
    if (it.videoSrc !== undefined) {
      els = doc.querySelectorAll('[data-cal-slot="' + it.id + '"]');
      for (i = 0; i < els.length; i++) {
        if (it.status === "done" && it.videoSrc) {
          els[i].innerHTML = '<video controls preload="metadata" style="width: 100%; max-width: 720px; display: block; margin: 12px 0; border-radius: 8px;" src="' + esc(it.videoSrc) + '">' +
            "Your browser does not support the video element. The full script is on this page." + "</video>";
        } else if (it.status === "done" && !it.videoSrc) {
          els[i].innerHTML = "<p><strong>Check needed:</strong> this video was marked live, but no video file is linked yet — so it is not shown as live.</p>";
        } else {
          els[i].innerHTML = "";
        }
      }
    }
  }

  function render(doc, data) {
    var items = (data && data.items) || [];
    var today = todayStr();
    var next = doc.getElementById("what-next-list");
    if (next) {
      var parts = renderMilestones(items, today);
      next.innerHTML = parts.upcoming;
      var archive = doc.getElementById("what-next-done");
      if (archive) {
        archive.innerHTML = parts.done
          ? "<h3>Already happened</h3>" + parts.done
          : "";
      }
    }
    items.forEach(function (it) { applyItem(doc, it); });
    var upd = doc.querySelector("[data-cal-updated]");
    if (upd && data.updated) {
      upd.textContent = "Dates on this page come from our public calendar, last updated " + formatDate(data.updated) + ".";
    }
  }

  function load() {
    if (typeof document === "undefined") return;
    function fail() { /* keep the static fallback exactly as written */ }
    fetch("/assets/site-calendar.json")
      .catch(function () { return fetch("assets/site-calendar.json"); })
      .then(function (r) { if (!r.ok) throw new Error("calendar " + r.status); return r.json(); })
      .then(function (data) { render(document, data); })
      .catch(fail);
  }

  var api = { todayStr: todayStr, formatDate: formatDate, renderMilestones: renderMilestones, applyItem: applyItem, render: render };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") { window.HLOCalendar = api; load(); }
})();
