// Shared cause totals for front page, projects list, project pages, sauna page.
// Ordinary gifts and explicitly public test gifts are shown separately.
// A test gift never replaces the founding-donor invitation.
(function () {
  function money(cents) {
    var dollars = cents / 100;
    return "$" + dollars.toLocaleString("en-US", {
      minimumFractionDigits: Number.isInteger(dollars) ? 0 : 2,
      maximumFractionDigits: 2
    });
  }

  fetch("/api/donation-totals")
    .then(function (r) { return r.json(); })
    .then(function (d) {
      (d.causes || []).forEach(function (c) {
        if (!c.goal_cents) return;
        var raised = Number(c.raised_cents) || 0;
        var test = Number(c.test_raised_cents) || 0;
        if (raised <= 0 && test <= 0) return;

        var parts = [];
        if (raised > 0) parts.push(money(raised) + " raised");
        if (test > 0) parts.push(money(test) + " test gift recorded");
        var text = parts.join(" + ") + " of " + money(c.goal_cents) +
          " goal — Be a founding donor, help us get started.";

        document.querySelectorAll('[data-cause="' + c.code + '"]').forEach(function (el) {
          el.textContent = text;
        });
      });
    })
    .catch(function () {});
})();
