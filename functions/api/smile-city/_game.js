// Shared helpers for the Alegra City game (functions/api/smile-city/).
// Not an endpoint itself — files starting with "_" are not routed.
// Alegra City is HLO's own board game about money: original board, art,
// properties and card text. It is NOT Monopoly — no Hasbro art, board
// layout, or rulebook text is used anywhere. Play money only, no real
// money, no chat with strangers, no loot boxes, nothing for sale.
//
// The server is authoritative: dice rolls and card draws happen here
// (seeded PRNG), every move is validated here before it counts, and the
// finance summary is computed here from the same events — the client
// only renders what the server returns. A player cannot award
// themselves points from the browser console: points are paid only by
// /api/points/earn (reason "board_game") after it checks the finished
// game row in D1.
import { str } from "../_lib.js";

// --- Board (20 spaces, original layout) ------------------------------------
// Spaces: 0 Start, 10 Rest, 4 Bus Stop, 8 Side Job, 6 Chance spaces,
// 10 buyable properties. Rent is 10% of the price, rounded.
export const BOARD = [
  { kind: "start", id: "home-base", name: "Home Base" },
  { kind: "property", id: "maple-house", name: "Maple House", price: 12000 },
  { kind: "chance", id: "chance-1" },
  { kind: "property", id: "corner-market", name: "Corner Market", price: 10000 },
  { kind: "transport", id: "bus-stop", name: "Bus Stop", fare: 400 },
  { kind: "property", id: "school-garden", name: "School Garden", price: 14000 },
  { kind: "chance", id: "chance-2" },
  { kind: "property", id: "park-cafe", name: "Park Café", price: 16000 },
  { kind: "payday", id: "side-job", name: "Side Job Saturday" },
  { kind: "property", id: "bike-shop", name: "Bike Shop", price: 18000 },
  { kind: "rest", id: "rainy-day", name: "Rainy Day Rest" },
  { kind: "property", id: "library-corner", name: "Library Corner", price: 20000 },
  { kind: "chance", id: "chance-3" },
  { kind: "property", id: "bakery", name: "Bakery", price: 22000 },
  { kind: "property", id: "farmers-market", name: "Farmers Market", price: 24000 },
  { kind: "chance", id: "chance-4" },
  { kind: "property", id: "repair-stand", name: "Repair Stand", price: 26000 },
  { kind: "chance", id: "chance-5" },
  { kind: "property", id: "neighborhood-hall", name: "Neighborhood Hall", price: 30000 },
  { kind: "chance", id: "chance-6" },
];

export const BOARD_SIZE = BOARD.length;
export const START_CASH_CENTS = 100000; // $1,000 play money each
export const WIN_PROPERTIES = 6; // first to 6 properties wins
export const MAX_TURNS = 30; // 15 turns each, then net worth decides
export const MIN_TURNS_FOR_POINTS = 10; // a game must last this long to pay points

export const DIFFICULTIES = ["friendly", "smart", "expert"];

// --- Lifestyle tiers --------------------------------------------------------
// One lap around the board is one week. Salary, housing and utilities are
// per lap (per week), in cents. Amounts are realistic approximations for
// a modest / comfortable / higher-income household in Massachusetts —
// the page says so, and never claims false precision.
export const TIERS = {
  modest: {
    id: "modest",
    salary: 40000, // ~$400/week take-home
    housing: 14000, // rent share
    utilities: 3500,
    multiplier: 1.0, // chance-card amounts are the base amounts
  },
  comfortable: {
    id: "comfortable",
    salary: 65000,
    housing: 22000,
    utilities: 4500,
    multiplier: 1.4,
  },
  higher: {
    id: "higher",
    salary: 95000,
    housing: 32000,
    utilities: 6000,
    multiplier: 1.9,
  },
};

// --- Chance cards -----------------------------------------------------------
// 12 original cards. category is a Finance Tracker category name, so the
// game summary and the real tracker speak the same language. amount is
// the BASE amount in cents (positive = income, negative = expense) and is
// scaled by the tier multiplier, rounded to whole dollars. Text lives in
// the client strings (assets/smile-city.js) under card.<id>.* — the server
// only sends the id, category and amount.
export const CHANCE_CARDS = [
  { id: "groceries", category: "Groceries", amount: -4500 },
  { id: "dining-out", category: "Eating Out", amount: -3800 },
  { id: "bus-pass", category: "Transport", amount: -3000 },
  { id: "electric-bill", category: "Utilities", amount: -6000 },
  { id: "clinic-visit", category: "Health", amount: -2500 },
  { id: "movie-night", category: "Entertainment", amount: -1800 },
  { id: "new-shoes", category: "Shopping", amount: -4000 },
  { id: "side-job", category: "Income — Other", amount: 8000 },
  { id: "birthday-gift", category: "Income — Other", amount: 2000 },
  { id: "flu-medicine", category: "Health", amount: -1200 },
  { id: "book-sale", category: "Entertainment", amount: -800 },
  { id: "school-supplies", category: "Shopping", amount: -2200 },
];

// Tracker categories the game uses, in display order.
export const CATEGORIES = [
  "Income — Salary",
  "Income — Other",
  "Groceries",
  "Rent & Housing",
  "Transport",
  "Utilities",
  "Health",
  "Eating Out",
  "Shopping",
  "Entertainment",
];

// Needs vs wants, for the teaching summary. Needs are the things you must
// pay; wants are choices.
export const NEEDS = ["Groceries", "Rent & Housing", "Transport", "Utilities", "Health"];
export const WANTS = ["Eating Out", "Entertainment", "Shopping"];

// --- Seeded PRNG (mulberry32) ------------------------------------------------
// Deterministic per game: seed stored in the game row, counter increments
// every roll. The client never sees the seed, so it cannot predict a roll.
export function rngFor(seed, counter) {
  let a = (seed ^ Math.imul(counter + 1, 0x9e3779b1)) >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rollDice(rng) {
  return [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)];
}

// Round a tier-scaled amount to whole dollars (cents divisible by 100).
export function scaleAmount(baseCents, multiplier) {
  return Math.round((baseCents * multiplier) / 100) * 100;
}

// --- Game state ---------------------------------------------------------------
// Stored as JSON in smile_city_games.state. Money is always integer cents.
export function newGameState(userId, difficulty, tierId) {
  const seed = Math.floor(Math.random() * 0x7fffffff);
  return {
    version: 1,
    userId,
    difficulty,
    tier: tierId,
    seed,
    moveCount: 0,
    turnCount: 0, // individual turns played (human + bot)
    turn: "you", // whose turn it is now
    status: "active", // 'active' | 'finished'
    winner: null, // 'you' | 'bot' | 'draw'
    endReason: null,
    pending: null, // { space: <index> } when the human must buy/pass
    players: {
      you: { cash: START_CASH_CENTS, pos: 0, props: [] },
      bot: { cash: START_CASH_CENTS, pos: 0, props: [] },
    },
    // Finance summary, computed server-side from the same events.
    // income / expenses map tracker category -> cents.
    finance: { income: {}, expenses: {} },
    log: [], // structured events, rendered client-side
  };
}

export function newGameId() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return "SC-" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export function publicState(state) {
  // Everything the client needs; the seed is never sent.
  const { seed, userId, ...rest } = state;
  return rest;
}

export function addIncome(state, category, cents) {
  if (!cents) return;
  state.finance.income[category] = (state.finance.income[category] || 0) + cents;
}

export function addExpense(state, category, cents) {
  if (!cents) return;
  state.finance.expenses[category] = (state.finance.expenses[category] || 0) + cents;
}

export function sumFinance(finance) {
  const sum = (m) => Object.values(m || {}).reduce((a, b) => a + b, 0);
  const moneyIn = sum(finance.income);
  const moneyOut = sum(finance.expenses);
  return { moneyIn, moneyOut, savings: moneyIn - moneyOut };
}

export function netWorth(state, who) {
  const p = state.players[who];
  const props = p.props.reduce((sum, idx) => sum + BOARD[idx].price, 0);
  return p.cash + props;
}

export function ownerOf(state, spaceIdx) {
  if (state.players.you.props.includes(spaceIdx)) return "you";
  if (state.players.bot.props.includes(spaceIdx)) return "bot";
  return null;
}

export function rentFor(spaceIdx) {
  return Math.round(BOARD[spaceIdx].price / 10);
}

// Bot buy decision, by difficulty. Bots play by exactly the same rules
// as a human — same prices, same rent, same cash.
export function botWantsToBuy(state, spaceIdx) {
  const bot = state.players.bot;
  const price = BOARD[spaceIdx].price;
  const after = bot.cash - price;
  if (after < 0) return false;
  if (state.difficulty === "friendly") return price <= 18000 && after >= 30000;
  if (state.difficulty === "smart") return price <= 24000 && after >= 20000;
  // expert: buys anything it can afford while keeping a small buffer,
  // and always buys when one property away from winning.
  if (bot.props.length >= WIN_PROPERTIES - 1) return after >= 0;
  return after >= 15000;
}

// --- Move resolution ----------------------------------------------------------
// Plays ONE turn for `who` ("you" or "bot") and returns the events.
// Mutates state. Assumes it is that player's turn and no decision is
// pending. Sets state.pending when the human lands on a buyable property.
export function playTurn(state, who) {
  const events = [];
  const tier = TIERS[state.tier];
  const rng = rngFor(state.seed, state.moveCount);
  state.moveCount += 1;
  const dice = rollDice(rng);
  const steps = dice[0] + dice[1];
  const player = state.players[who];
  const from = player.pos;
  let to = from + steps;
  let passedStart = false;
  if (to >= BOARD_SIZE) {
    to -= BOARD_SIZE;
    passedStart = true;
  }
  player.pos = to;
  events.push({ type: "roll", who, dice, from, to });
  state.turnCount += 1;

  if (passedStart) {
    // One lap = one week: salary in, housing + utilities out.
    player.cash += tier.salary;
    addIncome(state, "Income — Salary", tier.salary);
    player.cash -= tier.housing;
    addExpense(state, "Rent & Housing", tier.housing);
    player.cash -= tier.utilities;
    addExpense(state, "Utilities", tier.utilities);
    events.push({ type: "salary", who, salary: tier.salary, housing: tier.housing, utilities: tier.utilities });
  }

  const space = BOARD[to];
  if (space.kind === "property") {
    const owner = ownerOf(state, to);
    if (!owner) {
      if (who === "you") {
        state.pending = { space: to };
        events.push({ type: "offer", who, space: to, price: space.price });
      } else if (botWantsToBuy(state, to)) {
        player.cash -= space.price;
        player.props.push(to);
        addExpense(state, "Rent & Housing", space.price);
        events.push({ type: "buy", who, space: to, price: space.price });
      } else {
        events.push({ type: "pass", who, space: to, price: space.price });
      }
    } else if (owner !== who) {
      const rent = rentFor(to);
      player.cash -= rent;
      state.players[owner].cash += rent;
      addExpense(state, "Rent & Housing", rent);
      addIncome(state, "Income — Other", rent);
      events.push({ type: "rent", who, to: owner, space: to, amount: rent });
    } else {
      events.push({ type: "own", who, space: to });
    }
  } else if (space.kind === "chance") {
    const card = CHANCE_CARDS[Math.floor(rng() * CHANCE_CARDS.length)];
    const amount = scaleAmount(card.amount, tier.multiplier);
    if (amount >= 0) {
      player.cash += amount;
      addIncome(state, card.category, amount);
    } else {
      player.cash -= -amount;
      addExpense(state, card.category, -amount);
    }
    events.push({ type: "chance", who, card: card.id, category: card.category, amount });
  } else if (space.kind === "transport") {
    player.cash -= space.fare;
    addExpense(state, "Transport", space.fare);
    events.push({ type: "fare", who, amount: space.fare });
  } else if (space.kind === "payday") {
    const amount = scaleAmount(4000, tier.multiplier);
    player.cash += amount;
    addIncome(state, "Income — Other", amount);
    events.push({ type: "payday", who, amount });
  } else if (space.kind === "rest") {
    events.push({ type: "rest", who });
  }

  // Bankruptcy: a player who cannot pay what they owe is out.
  if (player.cash < 0) {
    state.status = "finished";
    state.winner = who === "you" ? "bot" : "you";
    state.endReason = "bankrupt";
    events.push({ type: "bankrupt", who });
    return events;
  }

  // First to 6 properties wins.
  if (player.props.length >= WIN_PROPERTIES) {
    state.status = "finished";
    state.winner = who;
    state.endReason = "properties";
    events.push({ type: "end", winner: who, reason: "properties" });
    return events;
  }

  // Turn limit: net worth decides.
  if (state.turnCount >= MAX_TURNS) {
    const youWorth = netWorth(state, "you");
    const botWorth = netWorth(state, "bot");
    state.status = "finished";
    state.winner = youWorth > botWorth ? "you" : botWorth > youWorth ? "bot" : "draw";
    state.endReason = "turns";
    events.push({ type: "end", winner: state.winner, reason: "turns", youWorth, botWorth });
    return events;
  }

  return events;
}

// Plays the bot's turn (bot never has a pending decision — it decides
// immediately inside playTurn). No-op when the game is over.
export function playBotTurn(state) {
  if (state.status !== "active" || state.pending) return [];
  return playTurn(state, "bot");
}

// --- D1 helpers ----------------------------------------------------------------
export async function loadGame(db, gameId, userId) {
  const row = await db
    .prepare("SELECT id, user_id, difficulty, tier, state, status, winner, turns FROM smile_city_games WHERE id = ?")
    .bind(gameId)
    .first();
  if (!row) return null;
  if (row.user_id !== userId) return { forbidden: true };
  return { row, state: JSON.parse(row.state) };
}

export async function saveGame(db, gameId, state) {
  await db
    .prepare(
      "UPDATE smile_city_games SET state = ?, status = ?, winner = ?, turns = ?, updated_at = datetime('now') WHERE id = ?"
    )
    .bind(JSON.stringify(state), state.status, state.winner, state.turnCount, gameId)
    .run();
}

export function validateGameInput(body) {
  const difficulty = str(body.difficulty, 20);
  const tier = str(body.tier, 20);
  if (!DIFFICULTIES.includes(difficulty)) return { error: "Please pick a difficulty: Friendly, Smart, or Expert." };
  if (!TIERS[tier]) return { error: "Please pick how your household lives: cook at home, a mix, or dine out often." };
  return { difficulty, tier };
}
