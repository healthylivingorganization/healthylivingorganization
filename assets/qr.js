// Minimal QR Code encoder — Model 2, byte mode, error correction level L,
// mask 0, versions 1–6. Written for HLO Smile Points venue codes.
// No dependencies, no network, no service: the code is drawn entirely
// in the visitor's browser. Exposes window.hloQRCode(text) and
// window.hloQRCodeSVG(text); in Node, module.exports = { encodeQR, qrSVG }.
//
// A QR code is a grid of dark/light squares ("modules"). The data is
// protected with Reed–Solomon error correction, so a code still scans
// with a little damage. Level L (the lightest protection) is enough
// here: the codes are shown on a clean phone screen, and L holds the
// most data per version. Version is picked automatically from the
// length of the text (version 5 holds the full preview verify URL).

(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.hloQRCode = api.encodeQR;
    root.hloQRCodeSVG = api.qrSVG;
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // --- Galois field GF(256), primitive polynomial 0x11D -------------------
  var EXP = new Uint8Array(512);
  var LOG = new Uint8Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  // --- Reed–Solomon --------------------------------------------------------
  // Generator polynomial of the given degree: (x - a^0)(x - a^1)...
  // Returned highest-degree coefficient first; gen[0] is always 1.
  function rsGenerator(degree) {
    var poly = [1];
    for (var i = 0; i < degree; i++) {
      var a = EXP[i];
      var next = new Array(poly.length + 1);
      for (var k = 0; k < next.length; k++) next[k] = 0;
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j]; // times x
        next[j + 1] ^= gfMul(poly[j], a); // times a
      }
      poly = next;
    }
    return poly;
  }

  // Error-correction codewords for `data` (array of bytes).
  function rsEncode(data, degree) {
    var gen = rsGenerator(degree);
    var res = new Array(degree);
    for (var k = 0; k < degree; k++) res[k] = 0;
    for (var i = 0; i < data.length; i++) {
      var factor = data[i] ^ res[0];
      for (var j = 0; j < degree - 1; j++) res[j] = res[j + 1];
      res[degree - 1] = 0;
      for (var m = 0; m < degree; m++) res[m] ^= gfMul(gen[m + 1], factor);
    }
    return res;
  }

  // --- Version table, error correction level L ----------------------------
  // version: [error-correction codewords per block, number of blocks,
  //           total codewords in the symbol]
  // Data codewords = total - ecPerBlock * numBlocks; byte-mode capacity
  // is two fewer (mode indicator + character count take 12 bits).
  var EC_TABLE = {
    1: [7, 1, 26],
    2: [10, 1, 44],
    3: [15, 1, 70],
    4: [20, 1, 100],
    5: [26, 1, 134],
    6: [18, 2, 172],
  };

  // Alignment-pattern centres (version 1 has none).
  var ALIGN = { 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34] };

  function dataCapacity(version) {
    var t = EC_TABLE[version];
    return t[2] - t[0] * t[1] - 2;
  }

  function pickVersion(byteLength) {
    for (var v = 1; v <= 6; v++) {
      if (byteLength <= dataCapacity(v)) return v;
    }
    return 0; // too long for this encoder (max 134 bytes)
  }

  // --- Data encoding (byte mode) -------------------------------------------
  function pushBits(bits, value, length) {
    for (var i = length - 1; i >= 0; i--) bits.push((value >> i) & 1);
  }

  function encodeData(bytes, version) {
    var t = EC_TABLE[version];
    var dataCodewords = t[2] - t[0] * t[1];
    var bits = [];
    pushBits(bits, 4, 4); // byte mode indicator 0100
    pushBits(bits, bytes.length, 8); // character count (versions 1–9)
    for (var i = 0; i < bytes.length; i++) pushBits(bits, bytes[i], 8);
    var capacityBits = dataCodewords * 8;
    var term = Math.min(4, capacityBits - bits.length);
    pushBits(bits, 0, term);
    while (bits.length % 8 !== 0) pushBits(bits, 0, 1);
    var pad = 0xec;
    while (bits.length < capacityBits) {
      pushBits(bits, pad, 8);
      pad = pad === 0xec ? 0x11 : 0xec;
    }
    var codewords = [];
    for (var j = 0; j < bits.length; j += 8) {
      var w = 0;
      for (var k = 0; k < 8; k++) w = (w << 1) | bits[j + k];
      codewords.push(w);
    }
    return codewords;
  }

  // Split data codewords into blocks, add error correction per block,
  // then interleave data columns followed by error-correction columns.
  function interleave(dataCodewords, ecPerBlock, numBlocks) {
    var total = dataCodewords.length;
    var shortLen = Math.floor(total / numBlocks);
    var longCount = total % numBlocks; // blocks one codeword longer
    var blocks = [];
    var eccBlocks = [];
    var pos = 0;
    for (var b = 0; b < numBlocks; b++) {
      var len = b < numBlocks - longCount ? shortLen : shortLen + 1;
      var block = dataCodewords.slice(pos, pos + len);
      pos += len;
      blocks.push(block);
      eccBlocks.push(rsEncode(block, ecPerBlock));
    }
    var out = [];
    var maxData = 0;
    for (var i = 0; i < blocks.length; i++) {
      if (blocks[i].length > maxData) maxData = blocks[i].length;
    }
    for (var r = 0; r < maxData; r++) {
      for (var c = 0; c < blocks.length; c++) {
        if (r < blocks[c].length) out.push(blocks[c][r]);
      }
    }
    for (var e = 0; e < ecPerBlock; e++) {
      for (var d = 0; d < eccBlocks.length; d++) out.push(eccBlocks[d][e]);
    }
    return out;
  }

  // --- Format information (error level L, mask 0) --------------------------
  // 15 bits: 5 data bits (level 01 + mask 000), 10 BCH check bits,
  // XORed with the mask pattern 101010000010010.
  function formatBits() {
    var data = 8; // 0b01000: level L (01) + mask 0 (000)
    var rem = data;
    for (var i = 0; i < 10; i++) {
      rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  // --- Matrix ---------------------------------------------------------------
  function buildMatrix(finalCodewords, version) {
    var size = 17 + 4 * version;
    var modules = [];
    var isFunction = [];
    for (var r = 0; r < size; r++) {
      modules.push(new Array(size).fill(null));
      isFunction.push(new Array(size).fill(false));
    }
    function setModule(row, col, value, fn) {
      modules[row][col] = value;
      if (fn) isFunction[row][col] = true;
    }

    // Finder patterns (7x7) in three corners, with white separators.
    function finder(row, col) {
      for (var dr = -1; dr < 8; dr++) {
        for (var dc = -1; dc < 8; dc++) {
          var rr = row + dr;
          var cc = col + dc;
          if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
          var inPattern = dr >= 0 && dr < 7 && dc >= 0 && dc < 7;
          var dark = false;
          if (inPattern) {
            dark =
              dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
              (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4);
          }
          setModule(rr, cc, dark ? 1 : 0, true);
        }
      }
    }
    finder(0, 0);
    finder(0, size - 7);
    finder(size - 7, 0);

    // Timing patterns (row 6 and column 6, skipping the finders).
    for (var i = 8; i < size - 8; i++) {
      var v = i % 2 === 0 ? 1 : 0;
      setModule(6, i, v, true);
      setModule(i, 6, v, true);
    }

    // Alignment pattern (5x5) — one for versions 2–6, away from finders.
    if (ALIGN[version]) {
      var c = ALIGN[version][1];
      for (var ar = -2; ar <= 2; ar++) {
        for (var ac = -2; ac <= 2; ac++) {
          var dark = Math.max(Math.abs(ar), Math.abs(ac)) !== 1;
          setModule(c + ar, c + ac, dark ? 1 : 0, true);
        }
      }
    }

    // Dark module (always dark), just left of the bottom-left finder.
    setModule(4 * version + 9, 8, 1, true);

    // Reserve the format-information areas (filled in after the data).
    // Copy 1: row 8 cols 0–8 and column 8 rows 0–8 (skipping the timing
    // pattern at (8,6)/(6,8)). Copy 2: row 8 cols size-8..size-1 and
    // column 8 rows size-7..size-1 — note the vertical half is only
    // 7 modules: (size-8, 8) is the dark module, not format info.
    for (var f = 0; f < 9; f++) {
      if (f !== 6) {
        setModule(8, f, 0, true);
        setModule(f, 8, 0, true);
      }
      if (f < 8) {
        setModule(8, size - 1 - f, 0, true);
      }
      if (f < 7) {
        setModule(size - 1 - f, 8, 0, true);
      }
    }
    setModule(8, 8, 0, true);

    // Data placement: zig-zag up and down in two-column strips from the
    // bottom right, skipping column 6 (timing) and every function module.
    // Mask 0 flips a data module when (row + column) is even.
    var bits = [];
    for (var w = 0; w < finalCodewords.length; w++) {
      for (var b = 7; b >= 0; b--) bits.push((finalCodewords[w] >> b) & 1);
    }
    var bitIndex = 0;
    var upward = true;
    for (var col = size - 1; col > 0; col -= 2) {
      if (col === 6) col = 5; // skip the vertical timing pattern
      for (var n = 0; n < size; n++) {
        var row = upward ? size - 1 - n : n;
        for (var cc = 0; cc < 2; cc++) {
          var ccol = col - cc;
          if (isFunction[row][ccol]) continue;
          var bit = bitIndex < bits.length ? bits[bitIndex] : 0;
          bitIndex++;
          if ((row + ccol) % 2 === 0) bit ^= 1; // mask 0
          modules[row][ccol] = bit;
        }
      }
      upward = !upward;
    }

    // Format information, written in both standard places.
    // Copy 1 (top-left): row 8 cols 0–5 = bits 14–9, (8,7) = bit 8,
    // (8,8) = bit 7, (7,8) = bit 6, column 8 rows 5–0 = bits 5–0.
    // Copy 2: column 8 rows size-1 down to size-7 = bits 14–8,
    // row 8 cols size-8 to size-1 = bits 7–0.
    var fmt = formatBits();
    function fmtBit(i) {
      return (fmt >> i) & 1;
    }
    for (var i2 = 0; i2 < 6; i2++) {
      setModule(8, i2, fmtBit(14 - i2), true);
      setModule(i2, 8, fmtBit(i2), true);
    }
    setModule(8, 7, fmtBit(8), true);
    setModule(8, 8, fmtBit(7), true);
    setModule(7, 8, fmtBit(6), true);
    for (var j2 = 0; j2 < 7; j2++) {
      setModule(size - 1 - j2, 8, fmtBit(14 - j2), true);
    }
    for (var k2 = 0; k2 < 8; k2++) {
      setModule(8, size - 8 + k2, fmtBit(7 - k2), true);
    }

    return { size: size, modules: modules };
  }

  // --- Public API ------------------------------------------------------------
  function encodeQR(text) {
    if (typeof text !== "string") text = String(text);
    var bytes;
    if (typeof TextEncoder !== "undefined") {
      bytes = Array.from(new TextEncoder().encode(text));
    } else {
      // ASCII-only fallback (Node always has TextEncoder; old browsers too).
      bytes = [];
      for (var i = 0; i < text.length; i++) bytes.push(text.charCodeAt(i) & 0xff);
    }
    var version = pickVersion(bytes.length);
    if (!version) throw new Error("Text is too long for this QR encoder (max 134 bytes).");
    var t = EC_TABLE[version];
    var dataCodewords = encodeData(bytes, version);
    var finalCodewords = interleave(dataCodewords, t[0], t[1]);
    var matrix = buildMatrix(finalCodewords, version);
    matrix.version = version;
    return matrix;
  }

  // SVG string for a QR code: white background, dark modules as one path,
  // a 4-module quiet zone around it (scanners need the white border).
  function qrSVG(text, opts) {
    opts = opts || {};
    var qr = encodeQR(text);
    var size = qr.size;
    var quiet = 4;
    var total = size + quiet * 2;
    var scale = opts.scale || 8;
    var path = "";
    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) {
        if (qr.modules[r][c]) {
          path += "M" + (c + quiet) + " " + (r + quiet) + "h1v1h-1z";
        }
      }
    }
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + " " + total + '" ' +
      'width="' + total * scale + '" height="' + total * scale + '" role="img" aria-label="QR code">' +
      '<rect width="' + total + '" height="' + total + '" fill="#ffffff"/>' +
      '<path d="' + path + '" fill="#062e22"/></svg>'
    );
  }

  // Test-only internals (not used by the pages): lets the harness check
  // the Reed–Solomon codewords and the format bits independently.
  return {
    encodeQR: encodeQR,
    qrSVG: qrSVG,
    _internals: {
      gfMul: gfMul,
      rsEncode: rsEncode,
      rsGenerator: rsGenerator,
      formatBits: formatBits,
      encodeData: encodeData,
      interleave: interleave,
      EC_TABLE: EC_TABLE,
      dataCapacity: dataCapacity,
      pickVersion: pickVersion,
    },
  };
});
