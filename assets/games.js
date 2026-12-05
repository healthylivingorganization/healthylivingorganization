/* Healthy Living Organization — Brain Games, part 2
   Plain vanilla JavaScript, no libraries, no build step, no network calls.
   New games only: Reaction Time, Stroop, and Number Memory.
   (Memory Match and the ESP Trainer live in assets/main.js.)
   Results are session-only: nothing is saved or sent anywhere. */

/* ---- Pure helpers (also exported for testing when loaded in node) ---- */

// Pick one Stroop round: a color word printed in a DIFFERENT ink color.
function pickStroopRound(colors) {
  var word = colors[Math.floor(Math.random() * colors.length)];
  var ink = colors[Math.floor(Math.random() * colors.length)];
  while (ink.name === word.name) {
    ink = colors[Math.floor(Math.random() * colors.length)];
  }
  return { word: word.name, ink: ink.name, inkHex: ink.hex };
}

// A random digit string of length n (first digit never 0, so the length
// is unambiguous when the player types it back).
function randomDigits(n) {
  var out = String(1 + Math.floor(Math.random() * 9));
  for (var i = 1; i < n; i++) out += String(Math.floor(Math.random() * 10));
  return out;
}

// Best (fastest) and average of a list of reaction times in ms.
function reactionStats(times) {
  if (!times.length) return { best: 0, average: 0 };
  var best = times[0];
  var sum = 0;
  for (var i = 0; i < times.length; i++) {
    if (times[i] < best) best = times[i];
    sum += times[i];
  }
  return { best: best, average: Math.round(sum / times.length) };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { pickStroopRound: pickStroopRound, randomDigits: randomDigits, reactionStats: reactionStats };
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", function () {

    // ---- Game 3: Reaction Time (best of 5) ----
    var rtPad = document.getElementById("rt-pad");
    if (rtPad) {
      var RT_ROUNDS = 5;
      var rtStatus = document.getElementById("rt-status");
      var rtStart = document.getElementById("rt-start");
      var rtTimes = [];
      var rtState = "idle"; // idle | waiting | ready | done
      var rtTimer = null;
      var rtStartTime = 0;

      function rtSetStatus(text) {
        if (rtStatus) rtStatus.textContent = text;
      }

      function rtShowTimes() {
        var stats = reactionStats(rtTimes);
        var list = rtTimes.map(function (t, i) { return "Try " + (i + 1) + ": " + t + " ms"; }).join(" · ");
        return list + " — Best: " + stats.best + " ms · Average: " + stats.average + " ms";
      }

      function rtBeginAttempt() {
        rtState = "waiting";
        rtPad.className = "rt-pad rt-wait";
        rtPad.textContent = "Wait for green…";
        rtSetStatus("Attempt " + (rtTimes.length + 1) + " of " + RT_ROUNDS + " — wait for the pad to turn green, then click it as fast as you can.");
        rtTimer = setTimeout(function () {
          rtState = "ready";
          rtPad.className = "rt-pad rt-go";
          rtPad.textContent = "CLICK NOW!";
          rtStartTime = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
        }, 1000 + Math.random() * 3000);
      }

      function rtEndSet() {
        rtState = "done";
        rtPad.className = "rt-pad rt-idle";
        rtPad.textContent = "Finished — click Start to play again";
        rtSetStatus("All 5 tries done! " + rtShowTimes());
        if (rtStart) rtStart.textContent = "Play Again";
      }

      rtPad.addEventListener("click", function () {
        if (rtState === "waiting") {
          clearTimeout(rtTimer);
          rtState = "idle";
          rtPad.className = "rt-pad rt-idle";
          rtPad.textContent = "Too soon! Click Start to try that attempt again.";
          rtSetStatus("Too soon — you clicked before the pad turned green. That try does not count. Click Start to try again.");
        } else if (rtState === "ready") {
          var now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
          var ms = Math.round(now - rtStartTime);
          rtTimes.push(ms);
          rtState = "idle";
          rtPad.className = "rt-pad rt-idle";
          rtPad.textContent = ms + " ms — nice!";
          if (rtTimes.length >= RT_ROUNDS) {
            rtEndSet();
          } else {
            rtSetStatus(rtShowTimes() + " — next try starting…");
            rtTimer = setTimeout(rtBeginAttempt, 1200);
          }
        }
      });

      if (rtStart) {
        rtStart.addEventListener("click", function () {
          clearTimeout(rtTimer);
          rtTimes = [];
          rtState = "idle";
          rtStart.textContent = "Start";
          rtBeginAttempt();
        });
      }
    }

    // ---- Game 4: Stroop color-word test (20 rounds) ----
    var stroopArea = document.getElementById("stroop-game");
    if (stroopArea) {
      var STROOP_ROUNDS = 20;
      var stroopColors = [
        { name: "Red", hex: "#c0392b" },
        { name: "Green", hex: "#1e8449" },
        { name: "Blue", hex: "#2471a3" },
        { name: "Yellow", hex: "#9a7d0a" }
      ];
      var stroopWord = document.getElementById("stroop-word");
      var stroopStatus = document.getElementById("stroop-status");
      var stroopFeedback = document.getElementById("stroop-feedback");
      var stroopButtons = stroopArea.querySelectorAll(".stroop-btn");
      var stroopRestart = document.getElementById("stroop-restart");
      var stroopRound = 0;
      var stroopScore = 0;
      var stroopInk = null;

      function stroopAccuracy() {
        if (stroopRound === 0) return 100;
        return Math.round((stroopScore / stroopRound) * 100);
      }

      function stroopUpdateStatus() {
        if (stroopStatus) {
          stroopStatus.textContent = "Round " + Math.min(stroopRound + 1, STROOP_ROUNDS) + " of " + STROOP_ROUNDS +
            " · Score: " + stroopScore + " · Accuracy: " + stroopAccuracy() + "%";
        }
      }

      function stroopNextRound() {
        if (stroopRound >= STROOP_ROUNDS) {
          if (stroopWord) stroopWord.textContent = "Done!";
          if (stroopFeedback) stroopFeedback.textContent =
            "Finished! You picked the ink color correctly " + stroopScore + " out of " + STROOP_ROUNDS +
            " times (" + stroopAccuracy() + "% accuracy).";
          if (stroopStatus) stroopStatus.textContent = "Round " + STROOP_ROUNDS + " of " + STROOP_ROUNDS +
            " · Score: " + stroopScore + " · Accuracy: " + stroopAccuracy() + "%";
          stroopButtons.forEach(function (b) { b.disabled = true; });
          return;
        }
        var round = pickStroopRound(stroopColors);
        stroopInk = round.ink;
        if (stroopWord) {
          stroopWord.textContent = round.word.toUpperCase();
          stroopWord.style.color = round.inkHex;
        }
        stroopUpdateStatus();
      }

      stroopButtons.forEach(function (btn) {
        btn.addEventListener("click", function () {
          if (!stroopInk || stroopRound >= STROOP_ROUNDS) return;
          stroopRound++;
          var guess = btn.getAttribute("data-color");
          if (guess === stroopInk) {
            stroopScore++;
            if (stroopFeedback) stroopFeedback.textContent = "Correct! The ink was " + stroopInk + ".";
          } else {
            if (stroopFeedback) stroopFeedback.textContent = "Not quite — the ink was " + stroopInk + ", not " + guess + ".";
          }
          stroopInk = null;
          stroopNextRound();
        });
      });

      if (stroopRestart) {
        stroopRestart.addEventListener("click", function () {
          stroopRound = 0;
          stroopScore = 0;
          stroopInk = null;
          if (stroopFeedback) stroopFeedback.textContent = "Pick the INK color — not the word itself.";
          stroopButtons.forEach(function (b) { b.disabled = false; });
          stroopNextRound();
        });
      }
      stroopNextRound();
    }

    // ---- Game 5: Number Memory (digit span) ----
    var digitArea = document.getElementById("digit-game");
    if (digitArea) {
      var digitDisplay = document.getElementById("digit-display");
      var digitStatus = document.getElementById("digit-status");
      var digitInput = document.getElementById("digit-input");
      var digitCheck = document.getElementById("digit-check");
      var digitStart = document.getElementById("digit-start");
      var digitRestart = document.getElementById("digit-restart");
      var digitAnswerRow = document.getElementById("digit-answer-row");
      var digitLength = 3;
      var digitBest = 0;
      var digitSequence = "";
      var digitTimer = null;
      var digitPlaying = false;

      function digitSetStatus(text) {
        if (digitStatus) digitStatus.textContent = text;
      }

      function digitShowSequence() {
        digitPlaying = true;
        digitSequence = randomDigits(digitLength);
        if (digitAnswerRow) digitAnswerRow.style.display = "none";
        if (digitDisplay) digitDisplay.textContent = digitSequence;
        digitSetStatus("Memorize this " + digitLength + "-digit number…");
        // Show about 0.9 seconds per digit, then hide it and ask for it back.
        digitTimer = setTimeout(function () {
          if (digitDisplay) digitDisplay.textContent = "• • •";
          if (digitAnswerRow) digitAnswerRow.style.display = "flex";
          if (digitInput) { digitInput.value = ""; digitInput.focus(); }
          digitSetStatus("Now type the number you just saw, then press Check.");
        }, Math.max(2000, digitLength * 900));
      }

      function digitCheckAnswer() {
        if (!digitPlaying) return;
        var typed = digitInput ? digitInput.value.replace(/\D/g, "") : "";
        if (typed === digitSequence) {
          digitBest = digitLength;
          digitLength++;
          digitPlaying = false;
          digitSetStatus("Correct! Your longest sequence so far is " + digitBest + " digits. Next up: " + digitLength + " digits.");
          if (digitDisplay) digitDisplay.textContent = "✓ Correct!";
          digitTimer = setTimeout(digitShowSequence, 1200);
        } else {
          digitPlaying = false;
          if (digitDisplay) digitDisplay.textContent = "The number was " + digitSequence;
          digitSetStatus("Not quite — the number was " + digitSequence + ". Your longest correct sequence was " +
            digitBest + (digitBest === 1 ? " digit." : " digits.") + " Click Play Again to try for a longer one.");
          if (digitAnswerRow) digitAnswerRow.style.display = "none";
        }
      }

      function digitReset() {
        clearTimeout(digitTimer);
        digitLength = 3;
        digitBest = 0;
        digitSequence = "";
        digitPlaying = false;
        if (digitDisplay) digitDisplay.textContent = "Press Start to see your first number.";
        if (digitAnswerRow) digitAnswerRow.style.display = "none";
        digitSetStatus("Longest sequence: 0 digits · Starting at 3 digits.");
      }

      if (digitCheck) digitCheck.addEventListener("click", digitCheckAnswer);
      if (digitInput) {
        digitInput.addEventListener("keydown", function (event) {
          if (event.key === "Enter") { event.preventDefault(); digitCheckAnswer(); }
        });
      }
      if (digitStart) {
        digitStart.addEventListener("click", function () {
          clearTimeout(digitTimer);
          digitLength = 3;
          digitBest = 0;
          digitShowSequence();
        });
      }
      if (digitRestart) digitRestart.addEventListener("click", digitReset);
      digitReset();
    }

  });
}
