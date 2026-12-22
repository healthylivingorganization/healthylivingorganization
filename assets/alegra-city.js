// Alegra City — HLO's own board game about money (assets/alegra-city.js).
// Loaded ONLY by alegra-city.html. Plain vanilla JavaScript, no libraries.
// Bilingual (English / Spanish) using the same strings pattern as the
// Finance Tracker: pages mark static text with data-i18n, and page
// scripts use t(key) for anything built in JavaScript. The language
// choice is saved on this device (localStorage); if the player already
// picked a language in the Finance Tracker, the game follows it.
//
// The server is authoritative: dice rolls, card draws, money and the
// finance summary all come from /api/smile-city/* — this file only
// renders what the server returns. Points are paid by /api/points/earn
// (reason "board_game") after the server checks the finished game row.
(function () {
  "use strict";

  var TOKEN_KEY = "hlo-token";
  var LANG_KEY = "hlo-smile-city-lang";
  var FIN_LANG_KEY = "hlo-finance-lang";

  // --- Language --------------------------------------------------------------
  function getLang() {
    try {
      var l = localStorage.getItem(LANG_KEY) || localStorage.getItem(FIN_LANG_KEY);
      return l === "es" ? "es" : "en";
    } catch (e) { return "en"; }
  }
  function setLang(code) {
    var lang = code === "es" ? "es" : "en";
    try { localStorage.setItem(LANG_KEY, lang); } catch (e) {}
    window.location.reload();
  }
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
  function applyI18n() {
    var lang = getLang();
    try { document.documentElement.setAttribute("lang", lang); } catch (e) {}
    var i, els;
    els = document.querySelectorAll("[data-i18n]");
    for (i = 0; i < els.length; i++) {
      var s = t(els[i].getAttribute("data-i18n"));
      if (s) els[i].textContent = s;
    }
    els = document.querySelectorAll("[data-fin-lang]");
    for (i = 0; i < els.length; i++) {
      var active = els[i].getAttribute("data-fin-lang") === lang;
      els[i].classList.toggle("active", active);
      els[i].setAttribute("aria-pressed", active ? "true" : "false");
    }
  }

  // --- Money -------------------------------------------------------------------
  // Play money is in US dollars ($), whole dollars only — like the tracker
  // default. Amounts in the game are approximations, and the page says so.
  function fmt(cents) {
    var sign = cents < 0 ? "−$" : "$";
    var abs = Math.abs(Math.round(cents / 100));
    return sign + abs;
  }

  // --- Strings -----------------------------------------------------------------
  // Source of truth for the learning goals is
  // hidden_files/smile-city-age-learning-goals-2026-12-10.md — the lines
  // below are copied from it, in both languages.
  var STRINGS = {
    en: {
      "page.title": "Alegra City — a board game about money",
      "page.lead": "Play with play money, learn real money skills. Free — no real money anywhere.",
      "select.bandLabel": "Who is playing? Pick the age group closest to you. We do not ask your age or store it — this is just a guide to what each board teaches.",
      "band.6-9": "Ages 6–9",
      "band.10-12": "Ages 10–12",
      "band.13-17": "Ages 13–17",
      "band.18-29": "Ages 18–29",
      "band.30-49": "Ages 30–49",
      "band.50+": "Ages 50+",
      "board.earth.name": "Earth — Home",
      "board.earth.desc": "A neighbourhood: houses, a market, a school, a park.",
      "board.space.name": "Space — Planets",
      "board.space.desc": "Planets and stations, long journeys between them.",
      "board.business.name": "Business — Main Street",
      "board.business.desc": "Shops, a bakery, a repair stand, a market stall.",
      "board.family.name": "Family — Home Together",
      "board.family.desc": "A family house: kitchen, garden, savings jar, rainy-day fund.",
      "board.play": "Play this board",
      "board.soon": "Coming soon",
      "board.teaches": "What you learn:",
      "goal.earth.6-9": "Money is for choosing: needs first, wants after. Saving a little each week adds up to something big.",
      "goal.earth.10-12": "A budget is a plan: rent, food and bus fares come first, fun money is what is left.",
      "goal.earth.13-17": "Rent vs. buy, and why saving for a goal beats spending on the moment.",
      "goal.earth.18-29": "Your first household budget: housing is the biggest cost, and cooking at home is the fastest saving.",
      "goal.earth.30-49": "Running a household like a small business: fixed costs, variable costs, and a rainy-day fund.",
      "goal.earth.50+": "Making a fixed income stretch: needs, wants, and leaving something for the next generation.",
      "goal.space.6-9": "Waiting pays: money set aside grows while you travel.",
      "goal.space.10-12": "Small amounts, left alone, grow into bigger amounts — that is compound growth.",
      "goal.space.13-17": "Long journeys need a plan: start early, add a little at a time.",
      "goal.space.18-29": "Retirement feels far away — starting now is the cheapest way to get there.",
      "goal.space.30-49": "Long-term thinking: what you set aside today works for you for decades.",
      "goal.space.50+": "Harvesting what you planted: turning savings into steady income.",
      "goal.business.6-9": "A sale is not a profit: you only keep what is left after costs.",
      "goal.business.10-12": "Price what you sell: cover your costs first, then add a little for your work.",
      "goal.business.13-17": "Keep records: writing down every sale and every expense shows whether the business really earns.",
      "goal.business.18-29": "Pricing and profit: the exact skills for a first home business or market stall.",
      "goal.business.30-49": "Running a small business: costs, prices, records, and paying yourself fairly.",
      "goal.business.50+": "Turning a lifetime of know-how into a small business that pays its way.",
      "goal.family.6-9": "Saving together: everyone puts a little in the jar, and the family reaches the goal faster.",
      "goal.family.10-12": "An emergency fund: when a Chance card goes wrong, the family jar saves the day.",
      "goal.family.13-17": "The household as a team: separating the house money from the business money.",
      "goal.family.18-29": "Starting a family budget: saving for taxes and hard months before they arrive.",
      "goal.family.30-49": "The family safety net: taxes, hard months, and growing step by step — together.",
      "goal.family.50+": "Passing it on: teaching the next generation to save, share, and plan.",
      "tier.label": "How does your household live? This sets the game's money — pick the one closest to real life.",
      "tier.modest.name": "Cook at home",
      "tier.modest.desc": "Modest income. Groceries and cooking at home keep costs low.",
      "tier.comfortable.name": "A mix of home and eating out",
      "tier.comfortable.desc": "Comfortable income. Some cooking, some restaurants.",
      "tier.higher.name": "Dine out often",
      "tier.higher.desc": "Higher income. Restaurants and takeaway are a regular cost.",
      "diff.label": "How smart should the computer be?",
      "diff.friendly.name": "Friendly",
      "diff.friendly.desc": "Easy. The computer buys little and takes its time.",
      "diff.smart.name": "Smart",
      "diff.smart.desc": "A fair challenge.",
      "diff.expert.name": "Expert",
      "diff.expert.desc": "Hard. The computer buys almost everything it can afford.",
      "start.button": "Start game",
      "start.signin": "Sign in to play",
      "start.signinNote": "You can look around without signing in, but you need an account to play and earn Smile Points. It is free.",
      "start.local": "The game server is not ready yet, so this game runs on your device. Play the full game against the computer — finishing earns +5 Smile Points once a day. The +10 win bonus starts when the server game is switched on.",
      "start.error": "Something went wrong starting the game. Please try again.",
      "game.points.local": "On-device game: finishing earns +5 Smile Points once a day.",
      "invite.title": "Invite a friend",
      "invite.text": "Send them this link — they can try Alegra City too. (Playing together is coming in a later phase; for now each player plays against the computer.)",
      "invite.copy": "Copy invite link",
      "invite.copied": "Link copied!",
      "invite.whatsapp": "Share on WhatsApp",
      "invite.welcome": "A friend invited you to try Alegra City — welcome! Pick a board and play.",
      "info.howToPlay": "How to play",
      "info.points": "Smile Points",
      "info.allGames": "All brain games",
      "info.tracker": "Free Finance Tracker",
      "info.pointsLink": "How Smile Points work",
      "how.title": "How to play",
      "how.text": "Pick your age group, household, and computer level, then press Start game. Roll the dice: the number is hours passing in Alegra City, so morning becomes evening and days go by. Move around the map, buy places you land on if you can afford them, and watch your cash. First to 6 properties wins, or the richest player after 30 turns. Finishing signed in earns +5 Smile Points once a day; a verified win earns +10.",
      "parents.title": "A note for parents",
      "parents.text": "Alegra City uses play money only — no real money, no ads, no chat with strangers, nothing to buy. Children play against the computer, and a parent can play along. Smile Points are not money and cannot be cashed out. Learn more on the Smile Points page.",
      "disclaimer": "Alegra City is an original game by Healthy Living Organization. ",
      "game.cash": "Cash",
      "game.properties": "Properties",
      "game.netWorth": "Net worth",
      "game.roll": "Roll the dice",
      "game.buy": "Buy",
      "game.pass": "Pass",
      "game.yourTurn": "Your turn",
      "game.wait": "Please wait…",
      "game.offer": "Buy {name} for {price}? You have {cash}.",
      "game.turns": "Turn {n} of 30",
      "game.you": "You",
      "game.bot": "Computer",
      "game.fin.title.win": "You win!",
      "game.fin.title.lose": "The computer wins this time.",
      "game.fin.title.draw": "A draw!",
      "game.fin.reason.properties": "First to 6 properties.",
      "game.fin.reason.bankrupt": "One player ran out of play money.",
      "game.fin.reason.turns": "30 turns played — net worth decided it.",
      "game.points.finish": "You earned 5 Smile Points for finishing!",
      "game.points.win": "You earned 10 Smile Points for winning!",
      "game.points.signin": "Sign in to earn Smile Points.",
      "game.points.done": "You already earned Smile Points for Alegra City today.",
      "game.new": "Play again",
      "fin.title": "Your money in this game — by category",
      "fin.approx": "Approximate amounts, like real life: one lap around the board is one week. Salary comes in, housing and utilities go out, and Chance cards are everyday spending.",
      "fin.moneyIn": "Money in",
      "fin.moneyOut": "Money out",
      "fin.savings": "Savings so far",
      "fin.needs": "Needs (must pay)",
      "fin.wants": "Wants (choices)",
      "fin.category": "Category",
      "fin.tip1": "Cooking at home costs about a third of eating out — watch your Groceries line stay small and your Eating Out line stay low.",
      "fin.tip2": "Housing is the biggest cost in every household. What is left after housing is what you live on.",
      "fin.tip3": "Needs first, wants after — and a little set aside every week is the rainy-day fund.",
      "fin.tracker": "Track your real money the same way — free Finance Tracker",
      "space.home-base": "Home Base",
      "space.maple-house": "Maple House",
      "space.corner-market": "Corner Market",
      "space.bus-stop": "Bus Stop",
      "space.school-garden": "School Garden",
      "space.park-cafe": "Park Café",
      "space.bike-shop": "Bike Shop",
      "space.rainy-day": "Rainy Day Rest",
      "space.library-corner": "Library Corner",
      "space.bakery": "Bakery",
      "space.farmers-market": "Farmers Market",
      "space.repair-stand": "Repair Stand",
      "space.neighborhood-hall": "Neighborhood Hall",
      "space.chance": "Chance",
      "space.side-job": "Side Job Saturday",
      "card.groceries.text": "Weekly shop at the market.",
      "card.groceries.lesson": "Groceries are a need — and cooking at home stretches them further.",
      "card.dining-out.text": "Dinner with friends at a restaurant.",
      "card.dining-out.lesson": "Eating out is a want: fun, but about three times the cost of cooking the same meal.",
      "card.bus-pass.text": "Monthly bus pass.",
      "card.bus-pass.lesson": "Transport is a need — a bus pass costs far less than a car.",
      "card.electric-bill.text": "Electric bill for the month.",
      "card.electric-bill.lesson": "Utilities are a need: they arrive every month, whether you plan for them or not.",
      "card.clinic-visit.text": "Check-up at the clinic.",
      "card.clinic-visit.lesson": "Health is a need — and a check-up now is cheaper than a problem later.",
      "card.movie-night.text": "Movie night with friends.",
      "card.movie-night.lesson": "Entertainment is a want: worth it sometimes, and easy to overspend on.",
      "card.new-shoes.text": "New shoes for the winter.",
      "card.new-shoes.lesson": "Shopping can be a need or a want — ask: do I need this, or do I want it?",
      "card.side-job.text": "Weekend side job.",
      "card.side-job.lesson": "Extra work is extra income — and it is the fastest way to fill the savings jar.",
      "card.birthday-gift.text": "Birthday gift from a neighbour.",
      "card.birthday-gift.lesson": "Unexpected money is still money: put it in savings before it disappears.",
      "card.flu-medicine.text": "Flu medicine from the pharmacy.",
      "card.flu-medicine.lesson": "Small health costs add up — this is what the rainy-day fund is for.",
      "card.book-sale.text": "Library book sale — three books.",
      "card.book-sale.lesson": "Entertainment does not have to be expensive to be good.",
      "card.school-supplies.text": "School supplies for the term.",
      "card.school-supplies.lesson": "Supplies are a need for learning — and buying them on sale is a win.",
      "log.roll": "{who} rolled {d1} + {d2} and moved to {space}.",
      "log.salary": "{who} passed Home Base: salary {salary}, housing {housing}, utilities {utilities}.",
      "log.buy": "{who} bought {space} for {price}.",
      "log.pass": "{who} passed on {space}.",
      "log.rent": "{who} paid {amount} rent for {space}.",
      "log.chance": "{who} drew a Chance card: {card} ({amount}).",
      "log.fare": "{who} paid the bus fare ({amount}).",
      "log.payday": "{who} earned {amount} from a side job.",
      "log.rest": "{who} rested at Rainy Day Rest.",
      "log.own": "{who} is home at {space}.",
      "log.bankrupt": "{who} ran out of play money.",
      "log.end": "Game over.",
      "who.you": "You",
      "who.bot": "Computer",
      "game.logTitle": "What happened",
      "clock.day": "Day {n}",
      "clock.roll": "{who} rolled {sum} — {sum} hours pass.",
      "clock.morning": "Morning — the neighbourhood wakes up and the market opens.",
      "clock.midday": "Midday — errands, work, and lunch in the sun.",
      "clock.evening": "Evening — dinner time; lights come on in the windows.",
      "clock.night": "Night — the city sleeps; a new day is coming.",
      "clock.newDay": "A new day begins in Alegra City.",
      "clock.weekend": "Weekend — the farmers market is busy today.",
      "clock.rentDay": "Rent day on the calendar — a good moment to check what is left after housing."
    },
    es: {
      "page.title": "Ciudad Alegra — un juego de mesa sobre el dinero",
      "page.lead": "Juega con dinero de juguete y aprende habilidades reales con el dinero. Gratis, sin dinero real en ningún lugar.",
      "select.bandLabel": "¿Quién va a jugar? Elige el grupo de edad más cercano. No te preguntamos tu edad ni la guardamos — esto solo es una guía de lo que enseña cada tablero.",
      "band.6-9": "De 6 a 9 años",
      "band.10-12": "De 10 a 12 años",
      "band.13-17": "De 13 a 17 años",
      "band.18-29": "De 18 a 29 años",
      "band.30-49": "De 30 a 49 años",
      "band.50+": "De 50 años en adelante",
      "board.earth.name": "Tierra — Hogar",
      "board.earth.desc": "Un vecindario: casas, un mercado, una escuela, un parque.",
      "board.space.name": "Espacio — Planetas",
      "board.space.desc": "Planetas y estaciones, viajes largos entre ellos.",
      "board.business.name": "Negocios — Calle Principal",
      "board.business.desc": "Tiendas, una panadería, un taller de reparaciones, un puesto de mercado.",
      "board.family.name": "Familia — Hogar Juntos",
      "board.family.desc": "Una casa familiar: cocina, jardín, frasco de ahorros, fondo para días difíciles.",
      "board.play": "Jugar en este tablero",
      "board.soon": "Próximamente",
      "board.teaches": "Lo que aprendes:",
      "goal.earth.6-9": "El dinero es para elegir: primero lo necesario, después lo que quieres. Ahorrar un poquito cada semana suma hasta algo grande.",
      "goal.earth.10-12": "Un presupuesto es un plan: primero el alquiler, la comida y el autobús; el dinero para divertirse es lo que queda.",
      "goal.earth.13-17": "Alquilar o comprar, y por qué ahorrar para una meta es mejor que gastar en el momento.",
      "goal.earth.18-29": "Tu primer presupuesto de casa: la vivienda es el gasto más grande, y cocinar en casa es el ahorro más rápido.",
      "goal.earth.30-49": "Llevar la casa como un pequeño negocio: gastos fijos, gastos variables y un fondo para los días difíciles.",
      "goal.earth.50+": "Hacer rendir un ingreso fijo: lo necesario, lo que quieres, y dejar algo para la próxima generación.",
      "goal.space.6-9": "Esperar vale la pena: el dinero guardado crece mientras viajas.",
      "goal.space.10-12": "Cantidades pequeñas, dejadas en paz, se convierten en cantidades grandes: eso es el interés compuesto.",
      "goal.space.13-17": "Los viajes largos necesitan un plan: empieza temprano y agrega un poquito cada vez.",
      "goal.space.18-29": "La jubilación parece lejana: empezar ahora es la forma más barata de llegar.",
      "goal.space.30-49": "Pensar a largo plazo: lo que apartas hoy trabaja para ti durante décadas.",
      "goal.space.50+": "Cosechar lo que sembraste: convertir los ahorros en un ingreso constante.",
      "goal.business.6-9": "Una venta no es una ganancia: solo te quedas con lo que sobra después de los costos.",
      "goal.business.10-12": "Ponle precio a lo que vendes: cubre tus costos primero, y luego agrega un poco por tu trabajo.",
      "goal.business.13-17": "Lleva registros: anotar cada venta y cada gasto muestra si el negocio de verdad gana.",
      "goal.business.18-29": "Precios y ganancias: las habilidades exactas para un primer negocio desde casa o un puesto en el mercado.",
      "goal.business.30-49": "Llevar un pequeño negocio: costos, precios, registros y pagarte a ti misma lo justo.",
      "goal.business.50+": "Convertir toda una vida de saber en un pequeño negocio que se paga solo.",
      "goal.family.6-9": "Ahorrar juntos: cada uno pone un poquito en el frasco, y la familia llega a la meta más rápido.",
      "goal.family.10-12": "Un fondo de emergencia: cuando una carta de Azar sale mal, el frasco de la familia salva el día.",
      "goal.family.13-17": "La casa como equipo: separar el dinero de la casa del dinero del negocio.",
      "goal.family.18-29": "Empezar un presupuesto familiar: ahorrar para los impuestos y los meses difíciles antes de que lleguen.",
      "goal.family.30-49": "La red de seguridad de la familia: impuestos, meses difíciles y crecer paso a paso, juntos.",
      "goal.family.50+": "Pasarlo adelante: enseñar a la próxima generación a ahorrar, compartir y planear.",
      "tier.label": "¿Cómo vive tu hogar? Esto fija el dinero del juego — elige lo más cercano a la vida real.",
      "tier.modest.name": "Cocinar en casa",
      "tier.modest.desc": "Ingreso modesto. Las compras y cocinar en casa mantienen los costos bajos.",
      "tier.comfortable.name": "Una mezcla de casa y restaurantes",
      "tier.comfortable.desc": "Ingreso cómodo. Algo de cocina, algo de restaurantes.",
      "tier.higher.name": "Comer fuera a menudo",
      "tier.higher.desc": "Ingreso más alto. Los restaurantes y la comida para llevar son un gasto regular.",
      "diff.label": "¿Qué tan lista debe ser la computadora?",
      "diff.friendly.name": "Amable",
      "diff.friendly.desc": "Fácil. La computadora compra poco y se toma su tiempo.",
      "diff.smart.name": "Lista",
      "diff.smart.desc": "Un reto justo.",
      "diff.expert.name": "Experta",
      "diff.expert.desc": "Difícil. La computadora compra casi todo lo que puede pagar.",
      "start.button": "Empezar el juego",
      "start.signin": "Inicia sesión para jugar",
      "start.signinNote": "Puedes mirar sin iniciar sesión, pero necesitas una cuenta para jugar y ganar Smile Points. Es gratis.",
      "start.local": "El servidor del juego aún no está listo, así que esta partida funciona en tu dispositivo. Juega la partida completa contra la computadora — terminar gana +5 Smile Points una vez al día. El bono de +10 por ganar empieza cuando se active el juego en el servidor.",
      "start.error": "Algo salió mal al empezar el juego. Inténtalo de nuevo.",
      "game.points.local": "Partida en tu dispositivo: terminar gana +5 Smile Points una vez al día.",
      "invite.title": "Invita a una amiga o amigo",
      "invite.text": "Envíales este enlace — ellos también pueden probar Ciudad Alegra. (Jugar juntos llega en una fase posterior; por ahora cada persona juega contra la computadora.)",
      "invite.copy": "Copiar el enlace de invitación",
      "invite.copied": "¡Enlace copiado!",
      "invite.whatsapp": "Compartir por WhatsApp",
      "invite.welcome": "Una amiga o un amigo te invitó a probar Ciudad Alegra — ¡bienvenida, bienvenido! Elige un tablero y juega.",
      "info.howToPlay": "Cómo jugar",
      "info.points": "Smile Points",
      "info.allGames": "Todos los juegos",
      "info.tracker": "Finance Tracker gratis",
      "info.pointsLink": "Cómo funcionan los Smile Points",
      "how.title": "Cómo jugar",
      "how.text": "Elige tu edad, tu hogar y el nivel de la computadora, y pulsa Empezar. Tira los dados: el número son horas que pasan en Ciudad Alegra, así la mañana se vuelve tarde y pasan los días. Muévete por el mapa, compra los lugares donde caes si puedes pagarlos y cuida tu dinero. Gana quien tenga 6 propiedades primero, o la persona más rica después de 30 turnos. Terminar con sesión iniciada gana +5 Smile Points una vez al día; ganar verificado gana +10.",
      "parents.title": "Una nota para los padres",
      "parents.text": "Ciudad Alegra usa solo dinero de juguete — sin dinero real, sin anuncios, sin chat con desconocidos, nada que comprar. Los niños juegan contra la computadora, y un padre o madre puede jugar con ellos. Los Smile Points no son dinero y no se pueden cambiar por efectivo. Más información en la página de Smile Points.",
      "disclaimer": "Ciudad Alegra es un juego original de Healthy Living Organization. ",
      "game.cash": "Efectivo",
      "game.properties": "Propiedades",
      "game.netWorth": "Patrimonio",
      "game.roll": "Tirar los dados",
      "game.buy": "Comprar",
      "game.pass": "Pasar",
      "game.yourTurn": "Tu turno",
      "game.wait": "Espera, por favor…",
      "game.offer": "¿Comprar {name} por {price}? Tienes {cash}.",
      "game.turns": "Turno {n} de 30",
      "game.you": "Tú",
      "game.bot": "Computadora",
      "game.fin.title.win": "¡Ganaste!",
      "game.fin.title.lose": "La computadora gana esta vez.",
      "game.fin.title.draw": "¡Un empate!",
      "game.fin.reason.properties": "Primero en llegar a 6 propiedades.",
      "game.fin.reason.bankrupt": "Una persona se quedó sin dinero de juguete.",
      "game.fin.reason.turns": "30 turnos jugados — el patrimonio lo decidió.",
      "game.points.finish": "¡Ganaste 5 Smile Points por terminar!",
      "game.points.win": "¡Ganaste 10 Smile Points por ganar!",
      "game.points.signin": "Inicia sesión para ganar Smile Points.",
      "game.points.done": "Ya ganaste Smile Points por Ciudad Alegra hoy.",
      "game.new": "Jugar de nuevo",
      "fin.title": "Tu dinero en este juego — por categoría",
      "fin.approx": "Cantidades aproximadas, como en la vida real: una vuelta al tablero es una semana. El salario entra, la vivienda y los servicios salen, y las cartas de Azar son los gastos de todos los días.",
      "fin.moneyIn": "Dinero que entra",
      "fin.moneyOut": "Dinero que sale",
      "fin.savings": "Ahorros hasta ahora",
      "fin.needs": "Necesidades (hay que pagar)",
      "fin.wants": "Deseos (elecciones)",
      "fin.category": "Categoría",
      "fin.tip1": "Cocinar en casa cuesta como la tercera parte de comer fuera — mira cómo tu línea de Compras se mantiene pequeña y tu línea de Comer Fuera se mantiene baja.",
      "fin.tip2": "La vivienda es el gasto más grande de cada hogar. Lo que queda después de la vivienda es con lo que vives.",
      "fin.tip3": "Primero las necesidades, después los deseos — y un poquito apartado cada semana es el fondo para días difíciles.",
      "fin.tracker": "Lleva tus cuentas reales de la misma manera — Finance Tracker gratis",
      "space.home-base": "Base",
      "space.maple-house": "Casa Maple",
      "space.corner-market": "Mercado de la Esquina",
      "space.bus-stop": "Parada de Autobús",
      "space.school-garden": "Huerto Escolar",
      "space.park-cafe": "Café del Parque",
      "space.bike-shop": "Taller de Bicicletas",
      "space.rainy-day": "Descanso de Día Lluvioso",
      "space.library-corner": "Rincón de la Biblioteca",
      "space.bakery": "Panadería",
      "space.farmers-market": "Mercado de Agricultores",
      "space.repair-stand": "Puesto de Reparaciones",
      "space.neighborhood-hall": "Salón del Vecindario",
      "space.chance": "Azar",
      "space.side-job": "Trabajo de Fin de Semana",
      "card.groceries.text": "Compras de la semana en el mercado.",
      "card.groceries.lesson": "Las compras son una necesidad — y cocinar en casa las rinde más.",
      "card.dining-out.text": "Cena con amigos en un restaurante.",
      "card.dining-out.lesson": "Comer fuera es un deseo: divertido, pero cuesta como tres veces lo mismo cocinado en casa.",
      "card.bus-pass.text": "Pase mensual de autobús.",
      "card.bus-pass.lesson": "El transporte es una necesidad — un pase de autobús cuesta mucho menos que un auto.",
      "card.electric-bill.text": "Factura de electricidad del mes.",
      "card.electric-bill.lesson": "Los servicios son una necesidad: llegan cada mes, planees o no.",
      "card.clinic-visit.text": "Chequeo en la clínica.",
      "card.clinic-visit.lesson": "La salud es una necesidad — y un chequeo ahora es más barato que un problema después.",
      "card.movie-night.text": "Noche de cine con amigos.",
      "card.movie-night.lesson": "El entretenimiento es un deseo: vale la pena a veces, y es fácil gastar de más.",
      "card.new-shoes.text": "Zapatos nuevos para el invierno.",
      "card.new-shoes.lesson": "Las compras pueden ser necesidad o deseo — pregunta: ¿lo necesito o lo quiero?",
      "card.side-job.text": "Trabajo de fin de semana.",
      "card.side-job.lesson": "El trabajo extra es ingreso extra — y es la forma más rápida de llenar el frasco de ahorros.",
      "card.birthday-gift.text": "Regalo de cumpleaños de una vecina.",
      "card.birthday-gift.lesson": "El dinero inesperado sigue siendo dinero: guárdalo antes de que desaparezca.",
      "card.flu-medicine.text": "Medicina para la gripe de la farmacia.",
      "card.flu-medicine.lesson": "Los gastos pequeños de salud se suman — para eso es el fondo para días difíciles.",
      "card.book-sale.text": "Venta de libros de la biblioteca — tres libros.",
      "card.book-sale.lesson": "El entretenimiento no tiene que ser caro para ser bueno.",
      "card.school-supplies.text": "Útiles escolares para el semestre.",
      "card.school-supplies.lesson": "Los útiles son una necesidad para aprender — y comprarlos en oferta es un triunfo.",
      "log.roll": "{who} sacó {d1} + {d2} y se movió a {space}.",
      "log.salary": "{who} pasó por la Base: salario {salary}, vivienda {housing}, servicios {utilities}.",
      "log.buy": "{who} compró {space} por {price}.",
      "log.pass": "{who} pasó de {space}.",
      "log.rent": "{who} pagó {amount} de alquiler por {space}.",
      "log.chance": "{who} sacó una carta de Azar: {card} ({amount}).",
      "log.fare": "{who} pagó el pasaje de autobús ({amount}).",
      "log.payday": "{who} ganó {amount} con un trabajo extra.",
      "log.rest": "{who} descansó en el Descanso de Día Lluvioso.",
      "log.own": "{who} está en casa en {space}.",
      "log.bankrupt": "{who} se quedó sin dinero de juguete.",
      "log.end": "Fin del juego.",
      "who.you": "Tú",
      "who.bot": "Computadora",
      "game.logTitle": "Lo que pasó",
      "clock.day": "Día {n}",
      "clock.roll": "{who} sacó {sum} — pasan {sum} horas.",
      "clock.morning": "Mañana — el vecindario despierta y el mercado abre.",
      "clock.midday": "Mediodía — diligencias, trabajo y almuerzo al sol.",
      "clock.evening": "Tarde-noche — hora de cenar; se encienden las luces de las ventanas.",
      "clock.night": "Noche — la ciudad duerme; viene un día nuevo.",
      "clock.newDay": "Empieza un día nuevo en Ciudad Alegra.",
      "clock.weekend": "Fin de semana — hoy el mercado de agricultores está lleno.",
      "clock.rentDay": "Día de alquiler en el calendario — buen momento para revisar lo que queda después de la vivienda."
    }
  };

  // --- Board data (mirrors functions/api/smile-city/_game.js BOARD) ---------
  // The server owns the rules; this copy is only for drawing the board.
  var BOARD = [
    { kind: "start", id: "home-base" },
    { kind: "property", id: "maple-house", price: 12000 },
    { kind: "chance", id: "chance" },
    { kind: "property", id: "corner-market", price: 10000 },
    { kind: "transport", id: "bus-stop", fare: 400 },
    { kind: "property", id: "school-garden", price: 14000 },
    { kind: "chance", id: "chance" },
    { kind: "property", id: "park-cafe", price: 16000 },
    { kind: "payday", id: "side-job" },
    { kind: "property", id: "bike-shop", price: 18000 },
    { kind: "rest", id: "rainy-day" },
    { kind: "property", id: "library-corner", price: 20000 },
    { kind: "chance", id: "chance" },
    { kind: "property", id: "bakery", price: 22000 },
    { kind: "property", id: "farmers-market", price: 24000 },
    { kind: "chance", id: "chance" },
    { kind: "property", id: "repair-stand", price: 26000 },
    { kind: "chance", id: "chance" },
    { kind: "property", id: "neighborhood-hall", price: 30000 },
    { kind: "chance", id: "chance" }
  ];
  // Tracker category names, in display order, and their Spanish names.
  var CATEGORIES = [
    "Income — Salary", "Income — Other", "Groceries", "Rent & Housing",
    "Transport", "Utilities", "Health", "Eating Out", "Shopping", "Entertainment"
  ];
  var CAT_ES = {
    "Income — Salary": "Ingreso — Salario",
    "Income — Other": "Ingreso — Otro",
    "Groceries": "Mercado",
    "Rent & Housing": "Alquiler y Vivienda",
    "Transport": "Transporte",
    "Utilities": "Servicios",
    "Health": "Salud",
    "Eating Out": "Comer Fuera",
    "Shopping": "Compras",
    "Entertainment": "Entretenimiento"
  };
  var NEEDS = ["Groceries", "Rent & Housing", "Transport", "Utilities", "Health"];
  var WANTS = ["Eating Out", "Entertainment", "Shopping"];
  var BANDS = ["6-9", "10-12", "13-17", "18-29", "30-49", "50+"];
  var BOARDS = ["earth", "space", "business", "family"];
  var TIERS = ["modest", "comfortable", "higher"];
  var DIFFS = ["friendly", "smart", "expert"];

  function catName(cat) {
    return getLang() === "es" ? (CAT_ES[cat] || cat) : cat;
  }
  function spaceName(idx) {
    return t("space." + BOARD[idx].id);
  }

  // --- State -------------------------------------------------------------------
  var gameId = null;
  var state = null;
  var band = "10-12";
  var tier = "comfortable";
  var diff = "smart";
  var busy = false;
  var inviteCode = null;

  // --- API ---------------------------------------------------------------------
  function api(path, body) {
    var token = null;
    try { token = localStorage.getItem(TOKEN_KEY); } catch (e) { token = null; }
    var headers = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = "Bearer " + token;
    return fetch(path, { method: "POST", headers: headers, body: JSON.stringify(body || {}) })
      .then(function (r) {
        return r.json().then(function (b) { return { status: r.status, body: b }; })
          .catch(function () { return { status: r.status, body: {} }; });
      });
  }
  function signedIn() {
    try { return !!localStorage.getItem(TOKEN_KEY); } catch (e) { return false; }
  }

  // --- Board select --------------------------------------------------------------
  function renderGoals() {
    BOARDS.forEach(function (b) {
      var el = document.getElementById("goal-" + b);
      if (el) el.textContent = t("goal." + b + "." + band);
    });
    document.querySelectorAll("[data-band]").forEach(function (btn) {
      var active = btn.getAttribute("data-band") === band;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }
  function pickOption(kind, value) {
    if (kind === "tier") tier = value;
    if (kind === "diff") diff = value;
    document.querySelectorAll("[data-" + kind + "]").forEach(function (btn) {
      var active = btn.getAttribute("data-" + kind) === value;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  // --- Board drawing ---------------------------------------------------------------
  // 20 spaces around a 6x6 grid; the middle 4x4 holds the dice and controls.
  function cellPos(idx) {
    if (idx <= 5) return { r: 1, c: idx + 1 };
    if (idx <= 9) return { r: idx - 4, c: 6 };
    if (idx <= 15) return { r: 6, c: 16 - idx };
    return { r: 20 - idx, c: 1 };
  }
  var CELL_ICONS = {
    "home-base": "⌂", "maple-house": "⌂", "corner-market": "▦", "bus-stop": "▤",
    "school-garden": "❀", "park-cafe": "☕", "bike-shop": "⚙", "rainy-day": "☂",
    "library-corner": "▥", "bakery": "✿", "farmers-market": "❧", "repair-stand": "⚒",
    "neighborhood-hall": "★", "chance": "?", "side-job": "$"
  };
  // Surreal centre landscape, pure inline SVG (no image files): layered
  // hills, a winding river, tiny houses, and a sun/moon that travels
  // with the in-game clock. Gradients + glow give the painted look.
  var CENTER_SVG =
    '<svg viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Ciudad Alegra landscape">' +
    '<defs>' +
    '<linearGradient id="sc-sky" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#8ec9e8"/><stop offset=".55" stop-color="#cdeac0"/>' +
    '<stop offset="1" stop-color="#fdf0c0"/></linearGradient>' +
    '<linearGradient id="sc-hill1" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#57a773"/><stop offset="1" stop-color="#2e7d5b"/></linearGradient>' +
    '<linearGradient id="sc-hill2" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#40916c"/><stop offset="1" stop-color="#1b4332"/></linearGradient>' +
    '<radialGradient id="sc-sunglow"><stop offset="0" stop-color="#fff3b0" stop-opacity=".95"/>' +
    '<stop offset="1" stop-color="#fff3b0" stop-opacity="0"/></radialGradient>' +
    '</defs>' +
    '<rect width="400" height="400" fill="url(#sc-sky)"/>' +
    '<g id="sc-stars" fill="#ffffff" opacity="0">' +
    '<circle cx="40" cy="40" r="2"/><circle cx="120" cy="24" r="1.6"/><circle cx="210" cy="52" r="2"/>' +
    '<circle cx="300" cy="30" r="1.6"/><circle cx="362" cy="66" r="2"/><circle cx="76" cy="92" r="1.4"/>' +
    '<circle cx="330" cy="110" r="1.4"/></g>' +
    '<circle id="sc-sunhalo" cx="90" cy="90" r="64" fill="url(#sc-sunglow)"/>' +
    '<circle id="sc-sun" cx="90" cy="90" r="26" fill="#ffd166" stroke="#f4a259" stroke-width="3"/>' +
    '<path d="M0 210 Q 90 130 190 190 T 400 170 V400 H0 Z" fill="url(#sc-hill1)" opacity=".85"/>' +
    '<path d="M0 280 Q 110 200 220 260 T 400 250 V400 H0 Z" fill="url(#sc-hill2)"/>' +
    '<path d="M185 400 C 170 330, 235 300, 215 245 C 200 205, 150 200, 165 160" fill="none" ' +
    'stroke="#7fd4e8" stroke-width="17" stroke-linecap="round" opacity=".8"/>' +
    '<path d="M185 400 C 170 330, 235 300, 215 245 C 200 205, 150 200, 165 160" fill="none" ' +
    'stroke="#e8fbff" stroke-width="5" stroke-linecap="round" opacity=".9"/>' +
    '<g stroke="#ffe9a8" stroke-width="3" stroke-dasharray="2 9" stroke-linecap="round" fill="none" opacity=".95">' +
    '<path d="M28 372 H372 V28 H28 Z"/></g>' +
    '<g><rect x="58" y="286" width="34" height="26" rx="3" fill="#fff7e6"/>' +
    '<path d="M52 288 L75 268 L98 288 Z" fill="#c25436"/><rect x="70" y="296" width="10" height="16" fill="#7c4a21"/></g>' +
    '<g><rect x="292" y="300" width="38" height="28" rx="3" fill="#eafaf1"/>' +
    '<path d="M286 302 L311 280 L336 302 Z" fill="#128277"/><rect x="306" y="310" width="10" height="18" fill="#5b3a1a"/></g>' +
    '<g><rect x="238" y="150" width="28" height="22" rx="3" fill="#fdf2e0"/>' +
    '<path d="M233 152 L252 135 L271 152 Z" fill="#b45309"/></g>' +
    '<g fill="#1b4332"><circle cx="120" cy="330" r="17"/><circle cx="140" cy="318" r="13"/>' +
    '<circle cx="330" cy="205" r="15"/><circle cx="66" cy="205" r="13"/><circle cx="300" cy="120" r="11"/></g>' +
    '<g stroke="#5b3a1a" stroke-width="5"><path d="M128 342 V362"/><path d="M330 216 V234"/><path d="M66 214 V230"/></g>' +
    '<text x="200" y="382" text-anchor="middle" font-family="Georgia, serif" font-size="25" ' +
    'font-weight="700" fill="#ffffff" stroke="rgba(15,77,56,.55)" stroke-width="4" paint-order="stroke">Ciudad Alegra</text>' +
    '</svg>';
  function buildBoard() {
    var board = document.getElementById("sc-board");
    if (!board || board.dataset.built) return;
    board.dataset.built = "1";
    var center = document.getElementById("sc-center");
    if (center) center.innerHTML = CENTER_SVG;
    BOARD.forEach(function (space, idx) {
      var pos = cellPos(idx);
      var side = idx <= 5 ? 0 : idx <= 9 ? 1 : idx <= 15 ? 2 : 3;
      var cell = document.createElement("div");
      cell.className = "sc-cell sc-" + space.kind + " sc-side-" + side;
      cell.id = "sc-cell-" + idx;
      cell.style.gridRow = pos.r;
      cell.style.gridColumn = pos.c;
      var html = '<span class="sc-cell-icon" aria-hidden="true">' + (CELL_ICONS[space.id] || "★") + "</span>";
      html += '<span class="sc-cell-name">' + spaceName(idx) + "</span>";
      if (space.kind === "property") html += '<span class="sc-cell-price">' + fmt(space.price) + "</span>";
      html += '<span class="sc-cell-owner" id="sc-owner-' + idx + '"></span>';
      cell.innerHTML = html;
      board.appendChild(cell);
    });
    buildDice();
  }
  // --- 3D dice -------------------------------------------------------------
  var PIP_MAP = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  var FACE_TRANSFORM = {
    1: "rotateY(0deg) translateZ(29px)", 6: "rotateY(180deg) translateZ(29px)",
    3: "rotateY(90deg) translateZ(29px)", 4: "rotateY(-90deg) translateZ(29px)",
    2: "rotateX(90deg) translateZ(29px)", 5: "rotateX(-90deg) translateZ(29px)"
  };
  var LAND_ROTATION = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 2: [-90, 0], 5: [90, 0] };
  var dieSpins = [0, 0];
  function buildDice() {
    [1, 2].forEach(function (n) {
      var die = document.getElementById("sc-die-" + n);
      if (!die || die.children.length) return;
      [1, 2, 3, 4, 5, 6].forEach(function (face) {
        var f = document.createElement("div");
        f.className = "sc-die-face";
        f.style.transform = FACE_TRANSFORM[face];
        for (var i = 0; i < 9; i++) {
          var pip = document.createElement("span");
          pip.className = "sc-pip" + (PIP_MAP[face].indexOf(i) >= 0 ? " on" : "");
          f.appendChild(pip);
        }
        die.appendChild(f);
      });
      die.style.transform = "rotateX(-18deg) rotateY(24deg)";
    });
  }
  function reducedMotion() {
    try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
    catch (e) { return false; }
  }
  function sleep(ms) {
    return new Promise(function (res) { setTimeout(res, reducedMotion() ? 0 : ms); });
  }
  function tumbleDice(d1, d2) {
    [d1, d2].forEach(function (value, i) {
      var die = document.getElementById("sc-die-" + (i + 1));
      if (!die) return;
      dieSpins[i] += 2;
      var rot = LAND_ROTATION[value];
      die.style.transform = "rotateX(" + (rot[0] + 360 * dieSpins[i]) + "deg) rotateY(" +
        (rot[1] + 360 * dieSpins[i] + (i ? 0 : 0)) + "deg)";
    });
    return sleep(1080);
  }
  // --- In-game clock: dice sum = hours passing ------------------------------
  var clockHours = 8; // Day 1, 8:00 AM
  var visualPos = { you: 0, bot: 0 };
  function clockParts() {
    return { day: Math.floor(clockHours / 24) + 1, hour: clockHours % 24 };
  }
  function renderClock(note) {
    var parts = clockParts();
    var h12 = parts.hour % 12 === 0 ? 12 : parts.hour % 12;
    var ampm = parts.hour < 12 ? "AM" : "PM";
    setText("sc-clock-text", t("clock.day", { n: parts.day }) + " · " + h12 + ":00 " + ampm);
    if (note !== undefined) setText("sc-clock-note", note);
    var night = parts.hour >= 20 || parts.hour < 6;
    var dusk = (parts.hour >= 17 && parts.hour < 20) || (parts.hour >= 6 && parts.hour < 8);
    setText("sc-clock-icon", night ? "☾" : dusk ? "◐" : "☀");
    var board = document.getElementById("sc-board");
    if (board) {
      board.classList.toggle("sc-night", night);
      board.classList.toggle("sc-dusk", dusk);
    }
    // Sun/moon travels an arc across the centre landscape.
    var frac = ((parts.hour - 6 + 24) % 24) / 12; // 0 at 6AM, 1 at 6PM
    var cx = 45 + Math.min(Math.max(frac, 0), 1) * 310;
    var cy = night ? 62 : 118 - Math.sin(Math.min(Math.max(frac, 0), 1) * Math.PI) * 72;
    ["sc-sun", "sc-sunhalo"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) { el.setAttribute("cx", cx); el.setAttribute("cy", cy); }
    });
    var sun = document.getElementById("sc-sun");
    if (sun) sun.setAttribute("fill", night ? "#e8eef7" : dusk ? "#f4a259" : "#ffd166");
    var stars = document.getElementById("sc-stars");
    if (stars) stars.setAttribute("opacity", night ? "1" : "0");
  }
  function clockEventNote(prevDay, prevHour) {
    var parts = clockParts();
    if (parts.day !== prevDay) {
      if (parts.day % 7 === 6 || parts.day % 7 === 0) return t("clock.weekend");
      if (parts.day % 7 === 1 && parts.day > 1) return t("clock.rentDay");
      return t("clock.newDay");
    }
    if (prevHour < 12 && parts.hour >= 12) return t("clock.midday");
    if (prevHour < 17 && parts.hour >= 17) return t("clock.evening");
    if (prevHour < 20 && parts.hour >= 20) return t("clock.night");
    if (prevHour >= 20 || parts.hour < 12 && prevHour < 6) return t("clock.morning");
    return "";
  }
  // --- Tokens (initials gliding over the map) --------------------------------
  function placeToken(who) {
    var tok = document.getElementById("sc-token-" + who);
    var cell = document.getElementById("sc-cell-" + visualPos[who]);
    var board = document.getElementById("sc-board");
    if (!tok || !cell || !board) return;
    var off = who === "you" ? -13 : 13;
    tok.style.left = (board.offsetLeft + cell.offsetLeft + cell.offsetWidth / 2 + off) + "px";
    tok.style.top = (board.offsetTop + cell.offsetTop + cell.offsetHeight / 2) + "px";
  }
  function placeTokens() { placeToken("you"); placeToken("bot"); }
  function glideToken(who, from, to) {
    var steps = [];
    var cur = from;
    while (cur !== to) { cur = (cur + 1) % BOARD.length; steps.push(cur); }
    var chain = Promise.resolve();
    steps.forEach(function (idx, i) {
      chain = chain.then(function () {
        visualPos[who] = idx;
        placeToken(who);
        var cell = document.getElementById("sc-cell-" + idx);
        if (cell) {
          cell.classList.add(i === steps.length - 1 ? "sc-landed" : "sc-trail");
          setTimeout(function () { cell.classList.remove("sc-trail"); }, 650);
          if (i === steps.length - 1) {
            setTimeout(function () { cell.classList.remove("sc-landed"); }, 1600);
          }
        }
        return sleep(300);
      });
    });
    return chain;
  }
  function netWorth(who) {
    var p = state.players[who];
    var props = p.props.reduce(function (sum, idx) { return sum + BOARD[idx].price; }, 0);
    return p.cash + props;
  }
  function renderState() {
    if (!state) return;
    BOARD.forEach(function (space, idx) {
      var ownerEl = document.getElementById("sc-owner-" + idx);
      if (ownerEl) {
        var owner = state.players.you.props.indexOf(idx) >= 0 ? "you"
          : state.players.bot.props.indexOf(idx) >= 0 ? "bot" : null;
        ownerEl.textContent = owner ? (owner === "you" ? "●" : "●") : "";
        ownerEl.className = "sc-cell-owner" + (owner ? " sc-owner-" + owner : "");
      }
    });
    setText("sc-cash-you", fmt(state.players.you.cash));
    setText("sc-cash-bot", fmt(state.players.bot.cash));
    setText("sc-props-you", String(state.players.you.props.length));
    setText("sc-props-bot", String(state.players.bot.props.length));
    setText("sc-worth-you", fmt(netWorth("you")));
    setText("sc-worth-bot", fmt(netWorth("bot")));
    setText("sc-turns", t("game.turns", { n: Math.min(state.turnCount + 1, 30) }));
    var rollBtn = document.getElementById("sc-roll");
    var offerBox = document.getElementById("sc-offer");
    var turnEl = document.getElementById("sc-turn");
    if (state.status === "finished") {
      if (rollBtn) rollBtn.disabled = true;
      if (offerBox) offerBox.style.display = "none";
      if (turnEl) turnEl.textContent = "";
      showFinish();
    } else if (state.pending) {
      if (rollBtn) rollBtn.disabled = true;
      if (offerBox) {
        offerBox.style.display = "block";
        var space = BOARD[state.pending.space];
        setText("sc-offer-text", t("game.offer", {
          name: spaceName(state.pending.space),
          price: fmt(space.price),
          cash: fmt(state.players.you.cash)
        }));
        var buyBtn = document.getElementById("sc-buy");
        if (buyBtn) buyBtn.disabled = state.players.you.cash < space.price;
      }
      if (turnEl) turnEl.textContent = t("game.yourTurn");
    } else {
      if (rollBtn) rollBtn.disabled = busy;
      if (offerBox) offerBox.style.display = "none";
      if (turnEl) turnEl.textContent = t("game.yourTurn");
    }
    renderFinance();
    renderClock();
    requestAnimationFrame(placeTokens);
  }
  function setText(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  // --- Finance summary -------------------------------------------------------------
  // Computed server-side from the same events; this only renders it.
  function renderFinance() {
    if (!state) return;
    var fin = state.finance || { income: {}, expenses: {} };
    var body = document.getElementById("sc-fin-body");
    if (!body) return;
    var rows = "";
    var moneyIn = 0, moneyOut = 0, needs = 0, wants = 0;
    CATEGORIES.forEach(function (cat) {
      var inn = fin.income[cat] || 0;
      var out = fin.expenses[cat] || 0;
      if (!inn && !out) return;
      moneyIn += inn; moneyOut += out;
      if (NEEDS.indexOf(cat) >= 0) needs += out;
      if (WANTS.indexOf(cat) >= 0) wants += out;
      rows += "<tr><td>" + catName(cat) + "</td><td>" + (inn ? fmt(inn) : "—") +
        "</td><td>" + (out ? fmt(out) : "—") + "</td></tr>";
    });
    body.innerHTML = rows || '<tr><td colspan="3">—</td></tr>';
    setText("sc-fin-in", fmt(moneyIn));
    setText("sc-fin-out", fmt(moneyOut));
    setText("sc-fin-save", fmt(moneyIn - moneyOut));
    setText("sc-fin-needs", fmt(needs));
    setText("sc-fin-wants", fmt(wants));
  }

  // --- Game log -----------------------------------------------------------------------
  function eventText(ev) {
    var who = t(ev.who === "you" ? "who.you" : "who.bot");
    switch (ev.type) {
      case "roll": return t("log.roll", { who: who, d1: ev.dice[0], d2: ev.dice[1], space: spaceName(ev.to) });
      case "salary": return t("log.salary", { who: who, salary: fmt(ev.salary), housing: fmt(ev.housing), utilities: fmt(ev.utilities) });
      case "buy": return t("log.buy", { who: who, space: spaceName(ev.space), price: fmt(ev.price) });
      case "pass": return t("log.pass", { who: who, space: spaceName(ev.space) });
      case "rent": return t("log.rent", { who: who, amount: fmt(ev.amount), space: spaceName(ev.space) });
      case "chance": return t("log.chance", { who: who, card: t("card." + ev.card + ".text"), amount: fmt(ev.amount) });
      case "fare": return t("log.fare", { who: who, amount: fmt(ev.amount) });
      case "payday": return t("log.payday", { who: who, amount: fmt(ev.amount) });
      case "rest": return t("log.rest", { who: who });
      case "own": return t("log.own", { who: who, space: spaceName(ev.space) });
      case "bankrupt": return t("log.bankrupt", { who: who });
      case "end": return t("log.end");
      default: return "";
    }
  }
  function renderEvents(events) {
    var log = document.getElementById("sc-log");
    if (!log || !events) return;
    events.forEach(function (ev) {
      if (ev.type === "offer") return;
      var text = eventText(ev);
      if (!text) return;
      var li = document.createElement("li");
      li.textContent = text;
      if (ev.type === "chance") {
        var lesson = document.createElement("span");
        lesson.className = "sc-lesson";
        lesson.textContent = " " + t("card." + ev.card + ".lesson");
        li.appendChild(lesson);
      }
      log.appendChild(li);
    });
    while (log.children.length > 40) log.removeChild(log.firstChild);
    log.scrollTop = log.scrollHeight;
  }


  // --- On-device fallback engine -------------------------------------------------
  // Mirrors functions/api/smile-city/_game.js exactly (same board, tiers,
  // cards, bot rules). Used ONLY when the server game cannot start (for
  // example while the smile_city_games table is not switched on yet), so
  // Start always works. On-device finishes earn +5 once a day (brain-
  // game trust model); the +10 win bonus needs a verified server game.
  var localMode = false;
  var LOCAL_TIERS = {
    modest: { salary: 40000, housing: 14000, utilities: 3500, multiplier: 1.0 },
    comfortable: { salary: 65000, housing: 22000, utilities: 4500, multiplier: 1.4 },
    higher: { salary: 95000, housing: 32000, utilities: 6000, multiplier: 1.9 }
  };
  var LOCAL_CARDS = [
    { id: "groceries", category: "Groceries", amount: -4500 },
    { id: "dining-out", category: "Eating Out", amount: -3800 },
    { id: "bus-pass", category: "Transport", amount: -3000 },
    { id: "electric-bill", category: "Utilities", amount: -6000 },
    { id: "clinic-visit", category: "Health", amount: -2500 },
    { id: "movie-night", category: "Entertainment", amount: -1800 },
    { id: "new-shoes", category: "Shopping", amount: -4000 },
    { id: "side-job", category: "Income \u2014 Other", amount: 8000 },
    { id: "birthday-gift", category: "Income \u2014 Other", amount: 2000 },
    { id: "flu-medicine", category: "Health", amount: -1200 },
    { id: "book-sale", category: "Entertainment", amount: -800 },
    { id: "school-supplies", category: "Shopping", amount: -2200 }
  ];
  function localNewGame(difficulty, tierId) {
    return {
      version: 1, difficulty: difficulty, tier: tierId, turnCount: 0,
      turn: "you", status: "active", winner: null, endReason: null, pending: null,
      players: {
        you: { cash: 100000, pos: 0, props: [] },
        bot: { cash: 100000, pos: 0, props: [] }
      },
      finance: { income: {}, expenses: {} }, log: []
    };
  }
  function localAdd(map, category, cents) {
    if (cents) map[category] = (map[category] || 0) + cents;
  }
  function localOwner(st, idx) {
    if (st.players.you.props.indexOf(idx) >= 0) return "you";
    if (st.players.bot.props.indexOf(idx) >= 0) return "bot";
    return null;
  }
  function localBotWants(st, idx) {
    var bot = st.players.bot, price = BOARD[idx].price, after = bot.cash - price;
    if (after < 0) return false;
    if (st.difficulty === "friendly") return price <= 18000 && after >= 30000;
    if (st.difficulty === "smart") return price <= 24000 && after >= 20000;
    if (bot.props.length >= 5) return after >= 0;
    return after >= 15000;
  }
  function localPlayTurn(st, who) {
    var events = [], tier = LOCAL_TIERS[st.tier];
    var dice = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
    var player = st.players[who], from = player.pos, to = from + dice[0] + dice[1];
    var passed = false;
    if (to >= BOARD.length) { to -= BOARD.length; passed = true; }
    player.pos = to;
    events.push({ type: "roll", who: who, dice: dice, from: from, to: to });
    st.turnCount += 1;
    if (passed) {
      player.cash += tier.salary; localAdd(st.finance.income, "Income \u2014 Salary", tier.salary);
      player.cash -= tier.housing; localAdd(st.finance.expenses, "Rent & Housing", tier.housing);
      player.cash -= tier.utilities; localAdd(st.finance.expenses, "Utilities", tier.utilities);
      events.push({ type: "salary", who: who, salary: tier.salary, housing: tier.housing, utilities: tier.utilities });
    }
    var space = BOARD[to];
    if (space.kind === "property") {
      var owner = localOwner(st, to);
      if (!owner) {
        if (who === "you") {
          st.pending = { space: to };
          events.push({ type: "offer", who: who, space: to, price: space.price });
        } else if (localBotWants(st, to)) {
          player.cash -= space.price; player.props.push(to);
          localAdd(st.finance.expenses, "Rent & Housing", space.price);
          events.push({ type: "buy", who: who, space: to, price: space.price });
        } else {
          events.push({ type: "pass", who: who, space: to, price: space.price });
        }
      } else if (owner !== who) {
        var rent = Math.round(space.price / 10);
        player.cash -= rent; st.players[owner].cash += rent;
        localAdd(st.finance.expenses, "Rent & Housing", rent);
        localAdd(st.finance.income, "Income \u2014 Other", rent);
        events.push({ type: "rent", who: who, to: owner, space: to, amount: rent });
      } else {
        events.push({ type: "own", who: who, space: to });
      }
    } else if (space.kind === "chance") {
      var card = LOCAL_CARDS[Math.floor(Math.random() * LOCAL_CARDS.length)];
      var amount = Math.round((card.amount * tier.multiplier) / 100) * 100;
      if (amount >= 0) { player.cash += amount; localAdd(st.finance.income, card.category, amount); }
      else { player.cash += amount; localAdd(st.finance.expenses, card.category, -amount); }
      events.push({ type: "chance", who: who, card: card.id, category: card.category, amount: amount });
    } else if (space.kind === "transport") {
      player.cash -= space.fare; localAdd(st.finance.expenses, "Transport", space.fare);
      events.push({ type: "fare", who: who, amount: space.fare });
    } else if (space.kind === "payday") {
      var pay = Math.round((4000 * tier.multiplier) / 100) * 100;
      player.cash += pay; localAdd(st.finance.income, "Income \u2014 Other", pay);
      events.push({ type: "payday", who: who, amount: pay });
    } else if (space.kind === "rest") {
      events.push({ type: "rest", who: who });
    }
    if (player.cash < 0) {
      st.status = "finished"; st.winner = who === "you" ? "bot" : "you"; st.endReason = "bankrupt";
      events.push({ type: "bankrupt", who: who });
      return events;
    }
    if (player.props.length >= 6) {
      st.status = "finished"; st.winner = who; st.endReason = "properties";
      events.push({ type: "end", winner: who, reason: "properties" });
      return events;
    }
    if (st.turnCount >= 30) {
      var yw = st.players.you.cash + st.players.you.props.reduce(function (a, i) { return a + BOARD[i].price; }, 0);
      var bw = st.players.bot.cash + st.players.bot.props.reduce(function (a, i) { return a + BOARD[i].price; }, 0);
      st.status = "finished";
      st.winner = yw > bw ? "you" : bw > yw ? "bot" : "draw";
      st.endReason = "turns";
      events.push({ type: "end", winner: st.winner, reason: "turns" });
      return events;
    }
    return events;
  }
  function localBotTurn(st) {
    if (st.status !== "active" || st.pending) return [];
    return localPlayTurn(st, "bot");
  }
  function localMove(st) {
    var events = localPlayTurn(st, "you");
    st.turn = "bot";
    if (st.status === "active" && !st.pending) {
      events = events.concat(localBotTurn(st));
      st.turn = "you";
    }
    return events;
  }
  function localDecide(st, decision) {
    var idx = st.pending.space, space = BOARD[idx], events = [];
    if (decision === "buy") {
      var player = st.players.you;
      if (player.cash < space.price) return null;
      player.cash -= space.price; player.props.push(idx);
      localAdd(st.finance.expenses, "Rent & Housing", space.price);
      events.push({ type: "buy", who: "you", space: idx, price: space.price });
      if (player.props.length >= 6) {
        st.status = "finished"; st.winner = "you"; st.endReason = "properties";
        events.push({ type: "end", winner: "you", reason: "properties" });
      }
    } else {
      events.push({ type: "pass", who: "you", space: idx, price: space.price });
    }
    st.pending = null;
    if (st.status === "active") {
      events = events.concat(localBotTurn(st));
      st.turn = "you";
    }
    return events;
  }
  // Exposed for automated tests of the fallback engine.
  window.HLOSmileCityLocal = { newGame: localNewGame, move: localMove, decide: localDecide };

  // --- Playing ---------------------------------------------------------------------------
  function applyResult(result) {
    state = result.state;
    var events = result.events || [];
    var rolls = events.filter(function (ev) { return ev.type === "roll"; });
    if (!rolls.length || reducedMotion()) {
      visualPos.you = state.players.you.pos;
      visualPos.bot = state.players.bot.pos;
      rolls.forEach(function (ev) { clockHours += ev.dice[0] + ev.dice[1]; });
      if (rolls.length) {
        var last = rolls[rolls.length - 1];
        setText("sc-roll-result", t("clock.roll", {
          who: t(last.who === "you" ? "who.you" : "who.bot"), sum: last.dice[0] + last.dice[1]
        }));
      }
      renderEvents(events);
      renderState();
      return Promise.resolve();
    }
    busy = true;
    renderState();
    var chain = Promise.resolve();
    rolls.forEach(function (ev) {
      chain = chain.then(function () {
        var sum = ev.dice[0] + ev.dice[1];
        setText("sc-roll-result", t("clock.roll", {
          who: t(ev.who === "you" ? "who.you" : "who.bot"), sum: sum
        }));
        return tumbleDice(ev.dice[0], ev.dice[1]).then(function () {
          var prev = clockParts();
          clockHours += sum;
          renderClock(clockEventNote(prev.day, prev.hour));
          return glideToken(ev.who, ev.from, ev.to);
        });
      });
    });
    return chain.then(function () {
      busy = false;
      renderEvents(events);
      renderState();
    });
  }
  function roll() {
    if (busy || !state || state.status !== "active" || state.pending) return;
    if (localMode) { applyResult({ state: state, events: localMove(state) }); return; }
    busy = true;
    renderState();
    api("/api/smile-city/move", { game_id: gameId })
      .then(function (r) {
        if (r.body && r.body.ok) return applyResult(r.body);
        busy = false;
        if (r.body && r.body.error) alert(r.body.error);
        renderState();
        return null;
      })
      .catch(function () { busy = false; renderState(); });
  }
  function decide(decision) {
    if (busy || !state || !state.pending) return;
    if (localMode) {
      var ev = localDecide(state, decision);
      if (ev) applyResult({ state: state, events: ev });
      return;
    }
    busy = true;
    renderState();
    api("/api/smile-city/buy", { game_id: gameId, decision: decision })
      .then(function (r) {
        if (r.body && r.body.ok) return applyResult(r.body);
        busy = false;
        if (r.body && r.body.error) alert(r.body.error);
        renderState();
        return null;
      })
      .catch(function () { busy = false; renderState(); });
  }
  function showGame() {
    document.getElementById("sc-select").style.display = "none";
    document.getElementById("sc-game").style.display = "block";
    document.body.classList.add("sc-playing");
    clockHours = 8;
    visualPos = { you: state.players.you.pos, bot: state.players.bot.pos };
    buildBoard();
    var youTok = document.getElementById("sc-token-you");
    if (youTok) { youTok.textContent = getLang() === "es" ? "Tú" : "Y"; youTok.title = t("game.you"); }
    var botTok = document.getElementById("sc-token-bot");
    if (botTok) botTok.title = t("game.bot");
    setText("sc-roll-result", "");
    renderClock("");
    renderState();
    renderEvents([]);
    window.scrollTo(0, 0);
    requestAnimationFrame(placeTokens);
  }
  function startLocalGame() {
    localMode = true;
    gameId = null;
    state = localNewGame(diff, tier);
    var msg = document.getElementById("sc-start-msg");
    if (msg) msg.textContent = t("start.local");
    showGame();
  }
  function startGame() {
    if (busy) return;
    if (!signedIn()) { window.location.href = "signin.html?next=/alegra-city/"; return; }
    busy = true;
    api("/api/smile-city/new", { difficulty: diff, tier: tier })
      .then(function (r) {
        busy = false;
        if (r.body && r.body.ok) {
          localMode = false;
          gameId = r.body.gameId;
          state = r.body.state;
          showGame();
        } else if (r.status === 401) {
          window.location.href = "signin.html?next=/alegra-city/";
        } else {
          // Server game unavailable (e.g. its table is not switched on
          // yet): play the full game on this device instead of failing
          // silently. Finish points still count; win bonus waits.
          startLocalGame();
        }
      })
      .catch(function () { busy = false; startLocalGame(); });
  }

  // --- Finishing + points -------------------------------------------------------------------
  function showFinish() {
    var box = document.getElementById("sc-finish");
    if (!box || box.dataset.done) return;
    box.dataset.done = "1";
    box.style.display = "block";
    var title = state.winner === "you" ? t("game.fin.title.win")
      : state.winner === "bot" ? t("game.fin.title.lose") : t("game.fin.title.draw");
    var reason = state.endReason === "properties" ? t("game.fin.reason.properties")
      : state.endReason === "bankrupt" ? t("game.fin.reason.bankrupt")
      : t("game.fin.reason.turns");
    setText("sc-finish-title", title);
    setText("sc-finish-reason", reason);
    awardPoints();
  }
  function awardPoints() {
    var msg = document.getElementById("sc-points-msg");
    if (!msg) return;
    if (!signedIn()) { msg.textContent = t("game.points.signin"); return; }
    // On-device games earn the +5 finish award once a day (same daily
    // ref as a server finish — never double-paid). Win bonus is
    // server-verified only, so it is not requested in local mode.
    var finishBody = localMode
      ? { reason: "board_game", game: "smile-city", result: "finish", local: true, turns: state.turnCount }
      : { reason: "board_game", game: "smile-city", game_id: gameId, result: "finish" };
    api("/api/points/earn", finishBody)
      .then(function (r) {
        if (r.body && r.body.ok) {
          msg.textContent = t("game.points.finish");
          if (typeof hloRefreshPointsChip === "function") hloRefreshPointsChip(true);
        } else if (r.body && r.body.error) {
          msg.textContent = r.body.error;
        }
        if (!localMode && state.winner === "you") {
          return api("/api/points/earn", { reason: "board_game", game: "smile-city", game_id: gameId, result: "win" })
            .then(function (r2) {
              if (r2.body && r2.body.ok) {
                msg.textContent = msg.textContent + " " + t("game.points.win");
                if (typeof hloRefreshPointsChip === "function") hloRefreshPointsChip(true);
              } else if (r2.body && r2.body.error) {
                msg.textContent = msg.textContent + " " + r2.body.error;
              }
            });
        }
        return null;
      })
      .catch(function () { /* points never break the game */ });
  }

  // --- Invite ----------------------------------------------------------------------------------
  function getInviteCode() {
    if (!inviteCode) {
      var bytes = new Uint8Array(3);
      try { crypto.getRandomValues(bytes); } catch (e) { bytes = [1, 2, 3]; }
      inviteCode = "SC-" + Array.prototype.map.call(bytes, function (b) {
        return b.toString(16).padStart(2, "0");
      }).join("").toUpperCase();
    }
    return inviteCode;
  }
  function inviteLink() {
    var base = window.location.origin + window.location.pathname;
    return base + "?invite=" + encodeURIComponent(gameId || getInviteCode());
  }
  function inviteText() {
    return t("page.title") + " — " + inviteLink();
  }
  function updateInviteLink() {
    var wa = document.getElementById("sc-whatsapp");
    if (wa) wa.href = "https://wa.me/?text=" + encodeURIComponent(inviteText());
  }
  function copyInvite() {
    var link = inviteLink();
    var done = function () {
      var el = document.getElementById("sc-copy-msg");
      if (el) el.textContent = t("invite.copied");
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(done, function () { window.prompt(t("invite.copy"), link); });
    } else {
      window.prompt(t("invite.copy"), link);
    }
  }

  // --- Init ---------------------------------------------------------------------------------------
  document.addEventListener("DOMContentLoaded", function () {
    applyI18n();
    renderGoals();
    pickOption("tier", tier);
    pickOption("diff", diff);
    var params = new URLSearchParams(window.location.search || "");
    if (params.get("invite")) {
      var banner = document.getElementById("sc-invite-banner");
      if (banner) banner.style.display = "block";
    }
    document.querySelectorAll("[data-fin-lang]").forEach(function (btn) {
      btn.addEventListener("click", function () { setLang(btn.getAttribute("data-fin-lang")); });
    });
    document.querySelectorAll("[data-band]").forEach(function (btn) {
      btn.addEventListener("click", function () { band = btn.getAttribute("data-band"); renderGoals(); });
    });
    document.querySelectorAll("[data-tier]").forEach(function (btn) {
      btn.addEventListener("click", function () { pickOption("tier", btn.getAttribute("data-tier")); });
    });
    document.querySelectorAll("[data-diff]").forEach(function (btn) {
      btn.addEventListener("click", function () { pickOption("diff", btn.getAttribute("data-diff")); });
    });
    var startBtn = document.getElementById("sc-start");
    if (startBtn) {
      if (!signedIn()) startBtn.textContent = t("start.signin");
      startBtn.addEventListener("click", startGame);
    }
    var rollBtn = document.getElementById("sc-roll");
    if (rollBtn) rollBtn.addEventListener("click", roll);
    var buyBtn = document.getElementById("sc-buy");
    if (buyBtn) buyBtn.addEventListener("click", function () { decide("buy"); });
    var passBtn = document.getElementById("sc-pass");
    if (passBtn) passBtn.addEventListener("click", function () { decide("pass"); });
    window.addEventListener("resize", placeTokens);
    var againBtn = document.getElementById("sc-again");
    if (againBtn) againBtn.addEventListener("click", function () { window.location.href = "alegra-city.html"; });
  });
})();
