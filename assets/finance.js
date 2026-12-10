// HLO Finance Tracker — shared client code for all /finance/ pages.
// Loaded ONLY by finance pages (not by main.js). Handles auth headers,
// IndexedDB receipt photos (device-local, never uploaded), Tesseract.js
// OCR (client-side, suggestions only), API calls, and service-worker
// registration. Bilingual (English / Spanish — "Cuentas Claras para
// Mamás"): the language switch is persisted per user in localStorage.
//
// Privacy promise: receipt/invoice photos stay in this browser's IndexedDB.
// Only numbers (amount, date, category, vendor, note) are sent to the API.
// Tesseract.js v7 (pinned CDN) — language data ~3 MB per language,
// cached in IndexedDB. Photos only: Tesseract.js does NOT accept PDF input.
(function () {
  "use strict";

  var TOKEN_KEY = "hlo-token";
  var CURRENCY_KEY = "hlo-finance-currency";
  var LANG_KEY = "hlo-finance-lang";
  var TESSERACT_CDN = "https://cdn.jsdelivr.net/npm/tesseract.js@7/dist/tesseract.min.js";

  // --- Language (English / Spanish) ---------------------------------------
  // The tracker is bilingual: English by default, Spanish ("Cuentas Claras
  // para Mamás") when the user picks Español. The choice is saved on this
  // device (localStorage) and applied to every finance page on load.
  // Strings live in STRINGS below; pages mark static text with
  // data-i18n / data-i18n-ph / data-i18n-content / data-i18n-aria, and
  // page scripts use F.t(key) for anything built in JavaScript.
  function getLang() {
    try {
      var l = localStorage.getItem(LANG_KEY);
      return l === "es" ? "es" : "en";
    } catch (e) { return "en"; }
  }
  function setLang(code) {
    var lang = code === "es" ? "es" : "en";
    try { localStorage.setItem(LANG_KEY, lang); } catch (e) {}
    window.location.reload();
  }
  // t("dash.h1") -> translated string for the current language, English
  // fallback. vars replaces {name} placeholders, e.g. t("x", {n: 3}).
  function t(key, vars) {
    var lang = getLang();
    var s = (STRINGS[lang] && STRINGS[lang][key]) || (STRINGS.en && STRINGS.en[key]) || "";
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        s = s.split("{" + k + "}").join(String(vars[k]));
      });
    }
    return s;
  }
  // Applies the current language to the static page: every [data-i18n]
  // element gets its translated text, placeholders / meta content /
  // aria-labels likewise, <html lang> is set, and the active language
  // button is marked. Runs once at load; changing language reloads.
  function applyI18n() {
    var lang = getLang();
    try { document.documentElement.setAttribute("lang", lang); } catch (e) {}
    var i, els;
    els = document.querySelectorAll("[data-i18n]");
    for (i = 0; i < els.length; i++) {
      var s = t(els[i].getAttribute("data-i18n"));
      if (s) els[i].textContent = s;
    }
    els = document.querySelectorAll("[data-i18n-ph]");
    for (i = 0; i < els.length; i++) {
      var p = t(els[i].getAttribute("data-i18n-ph"));
      if (p) els[i].setAttribute("placeholder", p);
    }
    els = document.querySelectorAll("[data-i18n-content]");
    for (i = 0; i < els.length; i++) {
      var c = t(els[i].getAttribute("data-i18n-content"));
      if (c) els[i].setAttribute("content", c);
    }
    els = document.querySelectorAll("[data-i18n-aria]");
    for (i = 0; i < els.length; i++) {
      var a = t(els[i].getAttribute("data-i18n-aria"));
      if (a) els[i].setAttribute("aria-label", a);
    }
    els = document.querySelectorAll("[data-fin-lang]");
    for (i = 0; i < els.length; i++) {
      var active = els[i].getAttribute("data-fin-lang") === lang;
      els[i].classList.toggle("active", active);
      els[i].setAttribute("aria-pressed", active ? "true" : "false");
    }
  }
  // Language switcher buttons: <button data-fin-lang="es">Español</button>.
  // Delegated so it works on every finance page without per-page code.
  function initLangSwitch() {
    document.addEventListener("click", function (e) {
      var btn = e.target && e.target.closest ? e.target.closest("[data-fin-lang]") : null;
      if (!btn) return;
      e.preventDefault();
      if (btn.getAttribute("data-fin-lang") !== getLang()) setLang(btn.getAttribute("data-fin-lang"));
    });
  }

  // Currencies offered in Setup and Settings. Latin American currencies
  // first (the Spanish audience), then the English tracker's original
  // list. Displayed in the current UI language.
  var CURRENCIES = [
    { code: "USD", en: "US Dollar", es: "Dólar estadounidense" },
    { code: "MXN", en: "Mexican Peso", es: "Peso mexicano" },
    { code: "COP", en: "Colombian Peso", es: "Peso colombiano" },
    { code: "ARS", en: "Argentine Peso", es: "Peso argentino" },
    { code: "CLP", en: "Chilean Peso", es: "Peso chileno" },
    { code: "PEN", en: "Peruvian Sol", es: "Sol peruano" },
    { code: "BRL", en: "Brazilian Real", es: "Real brasileño" },
    { code: "DOP", en: "Dominican Peso", es: "Peso dominicano" },
    { code: "GTQ", en: "Guatemalan Quetzal", es: "Quetzal guatemalteco" },
    { code: "EUR", en: "Euro", es: "Euro" },
    { code: "GBP", en: "British Pound", es: "Libra esterlina" },
    { code: "CAD", en: "Canadian Dollar", es: "Dólar canadiense" },
    { code: "AUD", en: "Australian Dollar", es: "Dólar australiano" },
    { code: "JPY", en: "Japanese Yen", es: "Yen japonés" },
    { code: "CHF", en: "Swiss Franc", es: "Franco suizo" },
    { code: "INR", en: "Indian Rupee", es: "Rupia india" },
  ];
  // Fills a <select> with the currency list (localized names) and selects
  // the user's saved currency.
  function buildCurrencyOptions(selectEl) {
    if (!selectEl) return;
    var lang = getLang();
    var cur = getCurrency();
    selectEl.innerHTML = CURRENCIES.map(function (c) {
      var name = lang === "es" ? c.es : c.en;
      return '<option value="' + c.code + '"' + (c.code === cur ? " selected" : "") + ">" +
        c.code + " — " + name + "</option>";
    }).join("");
  }

  // --- Strings ------------------------------------------------------------
  // Every visible Finance Tracker string, in English and in plain, warm,
  // neutral Latin American Spanish — for moms with little time, not
  // formal or business Spanish. User-entered data (category names,
  // vendors, notes) is never translated; only the app's own words are.
  // Keep en and es keys in sync: t() falls back to English when a key
  // is missing in Spanish.
  var STRINGS = {
    en: {
      "brand.eyebrow": "HLO Finance Tracker",
      "brand.eyebrowDash": "HLO Finance Tracker — free for everyone",
      "brand.byline": "A project of Healthy Living Organization — free, always.",
      "common.month": "Month",
      "common.loading": "Loading…",
      "common.loadFail": "Could not load: ",
      "common.retry": "Try again",
      "common.uncategorized": "Uncategorized",
      "common.moneyIn": "Money in",
      "common.moneyOut": "Money out",
      "common.balance": "Balance",
      "common.back": "← Back to dashboard",
      "common.signedOut": "Signed out — please sign in again.",
      "common.ocrLoadFail": "Could not load the OCR library. Check your connection and try again.",
      "common.fabAdd": "Add expense or income",
      "common.taxNote": "This is a record-keeping tool, not tax advice. Talk to a tax professional about your taxes.",
      "common.kindExpense": "Expense",
      "common.kindIncome": "Income",
      "common.save": "Save",
      "dash.title": "Finance Tracker — Healthy Living Organization (HLO), Quincy, MA",
      "dash.metaDesc": "Free finance tracker from HLO — photograph receipts, record income and expenses, and organize records for taxes. Your photos stay on your device.",
      "dash.h1": "Your money, organized",
      "dash.lead": "Photograph receipts, record income and expenses, and keep tidy records for taxes. Your photos never leave your device.",
      "dash.addBtn": "+ Add expense / income",
      "dash.allTxns": "All transactions",
      "dash.reports": "Reports",
      "dash.settings": "Settings",
      "dash.spendingByCat": "Spending by category",
      "dash.recent": "Recent transactions",
      "dash.noSpending": "No spending in this month yet. ",
      "dash.noSpendingLink": "Add an expense",
      "dash.noTxns": "No transactions in this month yet.",
      "dash.seeAll": "See all transactions →",
      "add.title": "Add Expense / Income — HLO Finance Tracker",
      "add.metaDesc": "Add an expense or income to your free HLO Finance Tracker — manual entry or photograph a receipt and let on-device OCR suggest the details.",
      "add.h1": "Add expense / income",
      "add.lead": "Enter it by hand, or photograph a receipt and let your device suggest the details — you check and correct everything before saving.",
      "add.type": "Type",
      "add.amount": "Amount",
      "add.date": "Date",
      "add.category": "Category",
      "add.manageCats": "Manage categories",
      "add.vendor": "Vendor / payer",
      "add.vendorPh": "e.g. Market Basket",
      "add.note": "Note",
      "add.notePh": "Optional note",
      "add.photoLabel": "Receipt / invoice photo (optional, photos only — not PDFs)",
      "add.takePhoto": "Take a photo",
      "add.chooseFiles": "Choose from files",
      "add.photoHelp": "Take a photo with your camera, or choose an existing photo or file from this device. The photo is stored only on this device (in your browser) and is never uploaded. If you clear browser data or lose this device, the photo is gone — the numbers you save are kept on our server.",
      "add.noPhoto": "No photo? No problem — just fill in the amount, date, and vendor above and press Save. Typing it in by hand always works, with or without a photo.",
      "add.scanBtn": "Scan this photo (suggest amount, date, vendor)",
      "add.scanFirst": "Take or choose a photo first. The scan reads that photo and suggests the amount, date, and vendor. Scanning runs entirely on your device; it only suggests values — always check and correct them before saving.",
      "add.scanning": "Scanning on your device… first scan downloads the {ocrLang} OCR data (~3 MB) once, then it is cached.",
      "add.scanDone": "Suggestions filled in — please check and correct the amount, date, and vendor before saving. OCR is often wrong on crumpled receipts.",
      "add.scanFail": "Scan failed: {msg} You can still enter everything by hand.",
      "add.editTitle": "Edit transaction",
      "add.saveChanges": "Save changes",
      "add.notFound": "Transaction not found.",
      "add.badAmount": "Please enter a valid amount, e.g. 12.34.",
      "add.pickDate": "Please pick a date.",
      "add.photoPreviewAlt": "Receipt photo preview",
      "add.savedPhotoAlt": "Saved receipt photo (on this device)",
      "add.photoNotHere": "A receipt photo was saved with this transaction, but it is not on this device (photos stay on the device where they were taken).",
      "add.ocrLangName": "English",
      "txns.title": "Transactions — HLO Finance Tracker",
      "txns.metaDesc": "Your Finance Tracker transactions — filter by month, category, or type; edit or delete any record.",
      "txns.h1": "Transactions",
      "txns.lead": "Filter, edit, or delete your records. Receipt photos (📷) live only on the device where they were taken.",
      "txns.category": "Category",
      "txns.type": "Type",
      "txns.allCats": "All categories",
      "txns.both": "Income & expenses",
      "txns.expOnly": "Expenses only",
      "txns.incOnly": "Income only",
      "txns.add": "+ Add",
      "txns.dashboard": "Dashboard",
      "txns.saved": "Saved.",
      "txns.noMatch": "No transactions match these filters. ",
      "txns.noMatchLink": "Add one",
      "txns.viewPhoto": "📷 View photo",
      "txns.edit": "Edit",
      "txns.delete": "Delete",
      "txns.confirmDelete": "Delete this transaction? This cannot be undone.",
      "txns.photoTitle": "Receipt photo (stored on this device)",
      "txns.close": "Close",
      "txns.photoNotHere": "That photo is not on this device. Receipt photos stay on the device where they were taken.",
      "txns.photoFail": "Could not open the photo: ",
      "reports.title": "Reports — HLO Finance Tracker",
      "reports.metaDesc": "Finance Tracker reports — totals by category for a year or quarter, ready to hand to your tax professional. CSV and JSON export included.",
      "reports.h1": "Reports",
      "reports.lead": "Totals by category for a year or quarter — numbers you can hand to your tax professional.",
      "reports.noteRest": "This page only adds up the records you entered. It does not say what is deductible, what you owe, or how to file.",
      "reports.year": "Year",
      "reports.period": "Period",
      "reports.fullYear": "Full year",
      "reports.q1": "Q1 (Jan–Mar)",
      "reports.q2": "Q2 (Apr–Jun)",
      "reports.q3": "Q3 (Jul–Sep)",
      "reports.q4": "Q4 (Oct–Dec)",
      "reports.csv": "Download CSV",
      "reports.json": "Download JSON",
      "reports.incomeByCat": "Income by category",
      "reports.expenseByCat": "Expenses by category",
      "reports.nothing": "Nothing in this period.",
      "settings.title": "Settings — HLO Finance Tracker",
      "settings.metaDesc": "Finance Tracker settings — export all your data, or delete all your Finance Tracker data. Your receipt photos stay on your device.",
      "settings.h1": "Settings",
      "settings.lead": "Your data, your control — export everything any time, or delete it all.",
      "settings.privacyH": "Your privacy",
      "settings.privacyLead": "Receipt and invoice photos stay on your device.",
      "settings.privacyRest": "They are stored only in this browser (or phone) and are never uploaded to our server — there is no image upload at all. Only the numbers you enter (amount, date, category, vendor, note) are saved to our server, and only you can see them: every record is tied to your signed-in account. HLO never sells data, shows ads, or shares your records. If you clear browser data or lose this device, the photos are gone; the numbers survive.",
      "settings.languageH": "Language",
      "settings.languageHelp": "Choose the language for this tracker. It is saved on this device. You can switch any time from any finance page.",
      "settings.currencyH": "Currency",
      "settings.currencyHelp": "Your currency is saved on this device and used for every amount in the tracker. Amounts are stored as whole cents — changing the currency only changes how amounts are shown, not what you saved.",
      "settings.currencySaved": "Currency saved on this device: {code}.",
      "settings.exportH": "Export your data",
      "settings.exportHelp": "Download everything — all transactions and all categories — any time. The CSV opens in any spreadsheet; the JSON has the same data in machine-readable form.",
      "settings.csv": "Download CSV",
      "settings.json": "Download JSON",
      "settings.csvDone": "CSV downloaded.",
      "settings.jsonDone": "JSON downloaded.",
      "settings.catsH": "Categories",
      "settings.catsLink": "Add, view, or delete your categories →",
      "settings.deleteH": "Delete my Finance Tracker data",
      "settings.deleteHelp": "This deletes all of your Finance Tracker transactions and categories from our server, and clears the receipt photos stored in this browser. Your HLO account itself is untouched, and you can start over any time.",
      "settings.deleteBtn": "Delete all my Finance Tracker data",
      "settings.confirm1": "Delete ALL of your Finance Tracker transactions and categories? This cannot be undone. Export first if you want a copy.",
      "settings.confirm2": "Are you really sure? This deletes everything, including the receipt photos stored in this browser.",
      "settings.deleted": "Deleted {tx} transaction(s) and {cat} categor(ies). Your HLO account is untouched.",
      "setup.title": "Set Up Finance Tracker — HLO Finance Tracker",
      "setup.metaDesc": "First-run setup for the free HLO Finance Tracker — pick your currency and create your categories.",
      "setup.h1": "Set up your tracker",
      "setup.lead": "One-time setup: pick your currency and create the categories you want to track. You can add, rename (by deleting and re-adding), or delete them later.",
      "setup.privacyLead": "Your photos stay on your device.",
      "setup.privacyRest": "Receipt and invoice photos are stored only in this browser (or phone) and are never uploaded. Only the numbers you type — amount, date, category, vendor, note — are saved to our server. If you clear browser data or lose this device, the photos are gone; the numbers survive.",
      "setup.currency": "Currency",
      "setup.currencyHelp": "Your currency choice is saved on this device. All amounts are stored as whole cents.",
      "setup.currencySaved": "Currency saved on this device: {code}.",
      "setup.useDefaults": "Use the default categories",
      "setup.seedHelp": "Adds Groceries, Rent & Housing, Transport, Utilities, Health, Eating Out, Shopping, Entertainment, Income — Salary, and Income — Other. You can add your own below and delete any you do not use (a category with transactions cannot be deleted).",
      "setup.addCat": "Add a category",
      "setup.catNamePh": "e.g. Childcare",
      "setup.type": "Type",
      "setup.addCatBtn": "Add category",
      "setup.yourCats": "Your categories",
      "setup.noCats": "No categories yet — use the defaults above or add your own.",
      "setup.done": "Done — go to my dashboard →",
      "setup.defaultsAdded": "Default categories added.",
      "setup.typeName": "Please type a category name.",
      "setup.catAdded": "Category added.",
      "setup.catDeleted": "Category deleted.",
      "setup.confirmDelCat": "Delete this category? It must have no transactions."
    },
    es: {
      "brand.eyebrow": "Cuentas Claras para Mamás",
      "brand.eyebrowDash": "Cuentas Claras para Mamás",
      "brand.byline": "Un proyecto de Healthy Living Organization — gratis, siempre.",
      "common.month": "Mes",
      "common.loading": "Cargando…",
      "common.loadFail": "No se pudo cargar: ",
      "common.retry": "Intentar de nuevo",
      "common.uncategorized": "Sin categoría",
      "common.moneyIn": "Ingresos",
      "common.moneyOut": "Gastos",
      "common.balance": "Saldo",
      "common.back": "← Volver al inicio",
      "common.signedOut": "Tu sesión terminó — vuelve a entrar.",
      "common.ocrLoadFail": "No se pudo cargar la herramienta de lectura. Revisa tu conexión e inténtalo de nuevo.",
      "common.fabAdd": "Agregar gasto o ingreso",
      "common.taxNote": "Esto es solo para llevar tus cuentas, no es asesoría de impuestos. Habla con un profesional de impuestos sobre tus impuestos.",
      "common.kindExpense": "Gasto",
      "common.kindIncome": "Ingreso",
      "common.save": "Guardar",
      "dash.title": "Cuentas Claras para Mamás — Healthy Living Organization (HLO)",
      "dash.metaDesc": "Rastreador de finanzas gratis de HLO — tómale foto a tus recibos, anota tus ingresos y gastos, y ten tus cuentas en orden para los impuestos. Tus fotos se quedan en tu teléfono.",
      "dash.h1": "Tu dinero, organizado",
      "dash.lead": "Tómale foto a tus recibos, anota tus ingresos y gastos, y ten tus cuentas en orden para los impuestos. Tus fotos nunca salen de tu teléfono.",
      "dash.addBtn": "+ Agregar gasto o ingreso",
      "dash.allTxns": "Todos los movimientos",
      "dash.reports": "Reportes",
      "dash.settings": "Ajustes",
      "dash.spendingByCat": "Gastos por categoría",
      "dash.recent": "Movimientos recientes",
      "dash.noSpending": "Todavía no hay gastos este mes. ",
      "dash.noSpendingLink": "Agrega un gasto",
      "dash.noTxns": "Todavía no hay movimientos este mes.",
      "dash.seeAll": "Ver todos los movimientos →",
      "add.title": "Agregar gasto o ingreso — Cuentas Claras para Mamás",
      "add.metaDesc": "Agrega un gasto o ingreso a tu rastreador gratis de HLO — anótalo a mano o tómale foto a un recibo y deja que la lectura en tu teléfono te sugiera los datos.",
      "add.h1": "Agregar gasto o ingreso",
      "add.lead": "Anótalo a mano, o tómale foto a un recibo y deja que tu teléfono te sugiera los datos — tú revisas y corriges todo antes de guardar.",
      "add.type": "Tipo",
      "add.amount": "Cantidad",
      "add.date": "Fecha",
      "add.category": "Categoría",
      "add.manageCats": "Administrar categorías",
      "add.vendor": "Tienda o persona",
      "add.vendorPh": "p. ej., el mercado",
      "add.note": "Nota",
      "add.notePh": "Nota opcional",
      "add.photoLabel": "Foto del recibo o factura (opcional, solo fotos — no PDF)",
      "add.takePhoto": "Tomar una foto",
      "add.chooseFiles": "Elegir de mis archivos",
      "add.photoHelp": "Toma una foto con tu cámara o elige una foto que ya tengas en este teléfono. La foto se guarda solo en este teléfono (en tu navegador) y nunca se sube a ningún lado. Si borras los datos del navegador o pierdes el teléfono, la foto se pierde — los números que guardes quedan en nuestro servidor.",
      "add.noPhoto": "¿Sin foto? No pasa nada — solo llena la cantidad, la fecha y la tienda arriba y pulsa Guardar. Anotarlo a mano siempre funciona, con foto o sin foto.",
      "add.scanBtn": "Leer esta foto (sugiere cantidad, fecha y tienda)",
      "add.scanFirst": "Primero toma o elige una foto. La lectura revisa esa foto y te sugiere la cantidad, la fecha y la tienda. Todo se hace en tu teléfono; solo son sugerencias — revisa y corrige todo antes de guardar.",
      "add.scanning": "Leyendo en tu teléfono… la primera vez se descarga el paquete de lectura en español (~3 MB) una sola vez, y luego queda guardado.",
      "add.scanDone": "Sugerencias listas — revisa y corrige la cantidad, la fecha y la tienda antes de guardar. La lectura suele fallar con recibos arrugados.",
      "add.scanFail": "No se pudo leer: {msg} Igual puedes anotar todo a mano.",
      "add.editTitle": "Editar movimiento",
      "add.saveChanges": "Guardar cambios",
      "add.notFound": "No se encontró ese movimiento.",
      "add.badAmount": "Escribe una cantidad válida, p. ej., 12.34.",
      "add.pickDate": "Elige una fecha.",
      "add.photoPreviewAlt": "Vista previa de la foto del recibo",
      "add.savedPhotoAlt": "Foto del recibo guardada (en este teléfono)",
      "add.photoNotHere": "Este movimiento tiene una foto guardada, pero no está en este teléfono (las fotos se quedan en el teléfono donde se tomaron).",
      "add.ocrLangName": "español",
      "txns.title": "Movimientos — Cuentas Claras para Mamás",
      "txns.metaDesc": "Tus movimientos del rastreador — filtra por mes, categoría o tipo; edita o borra cualquier registro.",
      "txns.h1": "Movimientos",
      "txns.lead": "Filtra, edita o borra tus registros. Las fotos de recibos (📷) viven solo en el teléfono donde se tomaron.",
      "txns.category": "Categoría",
      "txns.type": "Tipo",
      "txns.allCats": "Todas las categorías",
      "txns.both": "Ingresos y gastos",
      "txns.expOnly": "Solo gastos",
      "txns.incOnly": "Solo ingresos",
      "txns.add": "+ Agregar",
      "txns.dashboard": "Inicio",
      "txns.saved": "Guardado.",
      "txns.noMatch": "Ningún movimiento coincide con estos filtros. ",
      "txns.noMatchLink": "Agrega uno",
      "txns.viewPhoto": "📷 Ver foto",
      "txns.edit": "Editar",
      "txns.delete": "Borrar",
      "txns.confirmDelete": "¿Borrar este movimiento? No se puede deshacer.",
      "txns.photoTitle": "Foto del recibo (guardada en este teléfono)",
      "txns.close": "Cerrar",
      "txns.photoNotHere": "Esa foto no está en este teléfono. Las fotos de recibos se quedan en el teléfono donde se tomaron.",
      "txns.photoFail": "No se pudo abrir la foto: ",
      "reports.title": "Reportes — Cuentas Claras para Mamás",
      "reports.metaDesc": "Reportes del rastreador — totales por categoría para un año o trimestre, listos para entregarle a tu profesional de impuestos. Incluye descarga en CSV y JSON.",
      "reports.h1": "Reportes",
      "reports.lead": "Totales por categoría para un año o trimestre — números que le puedes entregar a tu profesional de impuestos.",
      "reports.noteRest": "Esta página solo suma los registros que anotaste. No dice qué se puede deducir, qué debes, ni cómo declarar.",
      "reports.year": "Año",
      "reports.period": "Periodo",
      "reports.fullYear": "Año completo",
      "reports.q1": "1er trim. (ene–mar)",
      "reports.q2": "2do trim. (abr–jun)",
      "reports.q3": "3er trim. (jul–sep)",
      "reports.q4": "4to trim. (oct–dic)",
      "reports.csv": "Descargar CSV",
      "reports.json": "Descargar JSON",
      "reports.incomeByCat": "Ingresos por categoría",
      "reports.expenseByCat": "Gastos por categoría",
      "reports.nothing": "Nada en este periodo.",
      "settings.title": "Ajustes — Cuentas Claras para Mamás",
      "settings.metaDesc": "Ajustes del rastreador — descarga todos tus datos, o borra todos tus datos del rastreador. Tus fotos de recibos se quedan en tu teléfono.",
      "settings.h1": "Ajustes",
      "settings.lead": "Tus datos, tú decides — descarga todo cuando quieras, o bórralo todo.",
      "settings.privacyH": "Tu privacidad",
      "settings.privacyLead": "Las fotos de recibos y facturas se quedan en tu teléfono.",
      "settings.privacyRest": "Se guardan solo en este navegador (o teléfono) y nunca se suben a nuestro servidor — no hay ninguna subida de imágenes. Solo los números que anotas (cantidad, fecha, categoría, tienda, nota) se guardan en nuestro servidor, y solo tú los puedes ver: cada registro está ligado a tu cuenta. HLO nunca vende datos, no muestra anuncios ni comparte tus registros. Si borras los datos del navegador o pierdes el teléfono, las fotos se pierden; los números quedan.",
      "settings.languageH": "Idioma",
      "settings.languageHelp": "Elige el idioma de este rastreador. Se guarda en este teléfono. Puedes cambiarlo cuando quieras desde cualquier página del rastreador.",
      "settings.currencyH": "Moneda",
      "settings.currencyHelp": "Tu moneda se guarda en este teléfono y se usa para todas las cantidades del rastreador. Las cantidades se guardan en centavos — cambiar la moneda solo cambia cómo se muestran las cantidades, no lo que guardaste.",
      "settings.currencySaved": "Moneda guardada en este teléfono: {code}.",
      "settings.exportH": "Descarga tus datos",
      "settings.exportHelp": "Descarga todo — todos tus movimientos y todas tus categorías — cuando quieras. El CSV se abre en cualquier hoja de cálculo; el JSON tiene los mismos datos en formato para computadora.",
      "settings.csv": "Descargar CSV",
      "settings.json": "Descargar JSON",
      "settings.csvDone": "CSV descargado.",
      "settings.jsonDone": "JSON descargado.",
      "settings.catsH": "Categorías",
      "settings.catsLink": "Agrega, mira o borra tus categorías →",
      "settings.deleteH": "Borrar todos mis datos del rastreador",
      "settings.deleteHelp": "Esto borra todos tus movimientos y categorías de nuestro servidor, y borra las fotos de recibos guardadas en este navegador. Tu cuenta de HLO no se toca, y puedes empezar de nuevo cuando quieras.",
      "settings.deleteBtn": "Borrar todos mis datos",
      "settings.confirm1": "¿Borrar TODOS tus movimientos y categorías? No se puede deshacer. Descarga una copia primero si quieres guardarla.",
      "settings.confirm2": "¿Segura? Esto borra todo, incluidas las fotos de recibos guardadas en este navegador.",
      "settings.deleted": "Se borraron {tx} movimiento(s) y {cat} categoría(s). Tu cuenta de HLO no se tocó.",
      "setup.title": "Configura tu rastreador — Cuentas Claras para Mamás",
      "setup.metaDesc": "Configuración inicial del rastreador gratis de HLO — elige tu moneda y crea tus categorías.",
      "setup.h1": "Configura tu rastreador",
      "setup.lead": "Configuración única: elige tu moneda y crea las categorías que quieres llevar. Puedes agregar, cambiar (borrando y volviendo a agregar) o borrar categorías después.",
      "setup.privacyLead": "Tus fotos se quedan en tu teléfono.",
      "setup.privacyRest": "Las fotos de recibos y facturas se guardan solo en este navegador (o teléfono) y nunca se suben a ningún lado. Solo los números que escribes — cantidad, fecha, categoría, tienda, nota — se guardan en nuestro servidor. Si borras los datos del navegador o pierdes el teléfono, las fotos se pierden; los números quedan.",
      "setup.currency": "Moneda",
      "setup.currencyHelp": "Tu moneda se guarda en este teléfono. Todas las cantidades se guardan en centavos.",
      "setup.currencySaved": "Moneda guardada en este teléfono: {code}.",
      "setup.useDefaults": "Usar las categorías comunes",
      "setup.seedHelp": "Agrega: Comida, Renta y vivienda, Transporte, Servicios, Salud, Comer fuera, Compras, Entretenimiento, Ingreso — Sueldo e Ingreso — Otro. Puedes agregar las tuyas abajo y borrar las que no uses (una categoría con movimientos no se puede borrar).",
      "setup.addCat": "Agregar una categoría",
      "setup.catNamePh": "p. ej., Cuidado de niños",
      "setup.type": "Tipo",
      "setup.addCatBtn": "Agregar categoría",
      "setup.yourCats": "Tus categorías",
      "setup.noCats": "Todavía no hay categorías — usa las comunes de arriba o agrega las tuyas.",
      "setup.done": "Listo — ir a mi inicio →",
      "setup.defaultsAdded": "Categorías comunes agregadas.",
      "setup.typeName": "Escribe el nombre de una categoría.",
      "setup.catAdded": "Categoría agregada.",
      "setup.catDeleted": "Categoría borrada.",
      "setup.confirmDelCat": "¿Borrar esta categoría? No debe tener movimientos."
    }
  };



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
      throw new Error(t("common.signedOut"));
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
      throw new Error(t("common.signedOut"));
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
    // Spanish UI formats numbers the Spanish way (12,34 US$) — same
    // amounts, local punctuation.
    var locale = getLang() === "es" ? "es" : undefined;
    try {
      return new Intl.NumberFormat(locale, {
        style: "currency", currency: cur,
      }).format(cents / 100);
    } catch (e) {
      return (cents / 100).toFixed(2) + " " + cur;
    }
  }
  // "12.34" (or "12,34" / "$12.34") -> 1234 cents, or null when invalid.
  function parseAmountToCents(text) {
    if (text === undefined || text === null) return null;
    var s = String(text).trim().replace(/[$€£¥\s]/g, "").replace(",", ".");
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
  // Default usage: createWorker('eng' | 'spa') -> recognize(image) ->
  // terminate(). Single-threaded core by default — no COOP/COEP headers
  // needed. Language data (~3 MB per language) downloads once and is
  // cached in IndexedDB. The worker language follows the UI language:
  // Spanish UI scans with "spa", English UI with "eng".
  // Photos only: Tesseract.js does not accept PDF input.
  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = TESSERACT_CDN;
      s.onload = function () { resolve(window.Tesseract); };
      s.onerror = function () { reject(new Error(t("common.ocrLoadFail"))); };
      document.head.appendChild(s);
    });
  }

  // Runs OCR on a File/Blob and returns best-guess { amount, date, vendor }
  // — SUGGESTIONS ONLY. The user must review and correct before saving.
  // The OCR language follows the UI language: Spanish UI scans with the
  // Spanish ("spa") traineddata (~3 MB, cached in IndexedDB like the
  // English one), English UI with "eng".
  async function scanReceipt(file, onProgress) {
    var Tesseract = await loadTesseract();
    var lang = getLang() === "es" ? "spa" : "eng";
    var worker = await Tesseract.createWorker(lang);
    try {
      var result = await worker.recognize(file);
      var text = (result.data && result.data.text) || "";
      return parseReceiptText(text, getLang());
    } finally {
      try { await worker.terminate(); } catch (e) {}
    }
  }

  function parseReceiptText(text, lang) {
    var isEs = lang === "es";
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
        // Ambiguous: US receipts are MM/DD/YYYY; Latin American receipts
        // are DD/MM/YYYY — follow the UI language.
        if (isEs) { d = dateMatch[1]; m = dateMatch[2]; }
        else { m = dateMatch[1]; d = dateMatch[2]; }
        y = dateMatch[3];
        if (y.length === 2) y = "20" + y;
      }
      var iso = y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
      if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
        var dt = new Date(iso + "T00:00:00Z");
        if (!isNaN(dt.getTime())) out.date = iso;
      }
    }

    // Amount: the largest $-style number near "total"/"amount"/"balance",
    // else the largest money-like number on the page. Spanish receipts
    // also use "importe", "total a pagar", "a pagar", "saldo", and write
    // decimals with a comma (12,34) — those are matched too.
    var amounts = [];
    var moneyRe = /\$?\s*(\d{1,3}(?:[,\s]\d{3})*|\d+)\.(\d{2})\b/g;
    var match;
    while ((match = moneyRe.exec(text)) !== null) {
      var cents = Math.round(parseFloat(match[1].replace(/[,\s]/g, "") + "." + match[2]) * 100);
      if (cents > 0) amounts.push({ cents: cents, idx: match.index });
    }
    if (isEs) {
      var commaRe = /(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})\b/g;
      while ((match = commaRe.exec(text)) !== null) {
        var centsEs = Math.round(parseFloat(match[1].replace(/\./g, "") + "." + match[2]) * 100);
        if (centsEs > 0) amounts.push({ cents: centsEs, idx: match.index });
      }
    }
    if (amounts.length) {
      var lower = text.toLowerCase();
      var totalAt = Math.max(
        lower.lastIndexOf("total"), lower.lastIndexOf("amount due"),
        lower.lastIndexOf("balance due"), lower.lastIndexOf("grand total"),
        lower.lastIndexOf("importe"), lower.lastIndexOf("total a pagar"),
        lower.lastIndexOf("a pagar"), lower.lastIndexOf("saldo"),
        lower.lastIndexOf("monto total")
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
    if (!el || !/Loading|Cargando/.test(el.textContent)) return;
    var safe = String(message == null ? "" : message).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
    el.innerHTML = "<p class=\"small\">" + t("common.loadFail") + safe + "</p>" +
      "<p><button type=\"button\" class=\"btn ghost\" data-retry>" + t("common.retry") + "</button></p>";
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
    fab.setAttribute("aria-label", t("common.fabAdd"));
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
    buildCurrencyOptions: buildCurrencyOptions,
    getLang: getLang,
    setLang: setLang,
    t: t,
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

  applyI18n();
  initLangSwitch();
  registerServiceWorker();
  initFab();
})();
