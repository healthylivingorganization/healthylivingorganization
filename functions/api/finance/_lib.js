// Shared helpers for the Finance Tracker API (functions/api/finance/_lib.js).
// Not an endpoint itself — files starting with "_" are not routed by Pages.
// Every endpoint requires a valid session and scopes EVERY query by the
// session user_id. Never trust a user_id from the client.
import { fail, str, getSessionUser } from "../_lib.js";

export async function requireFinanceUser(request, db) {
  const user = await getSessionUser(request, db);
  if (!user) return { error: fail("Please sign in to use the Finance Tracker.", 401) };
  return { user };
}

export function isValidKind(kind) {
  return kind === "income" || kind === "expense";
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

// Accepts a YYYY-MM-DD string that is a real calendar date, or "".
export function isValidDate(value) {
  if (typeof value !== "string") return false;
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

// amount_cents must be a positive integer (max $10,000,000 sanity cap).
export function parseAmountCents(value) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n) || n <= 0 || n > 1000000000000) return null;
  return n;
}

// Currency: 3-letter code, default USD.
export function parseCurrency(value) {
  const c = str(value, 3).toUpperCase();
  return /^[A-Z]{3}$/.test(c) ? c : "USD";
}

// A small palette cycled through for seeded / new categories.
export const PALETTE = [
  "#14684a", "#ef7d1a", "#0f4d38", "#1d8560", "#8a5a00",
  "#5b4a8a", "#a03a3a", "#2f6f8f", "#6b7c2a", "#7a4a21",
];

// Default categories created by POST /api/finance/categories { seed: true }.
export const SEED_CATEGORIES = [
  { name: "Groceries", kind: "expense" },
  { name: "Rent & Housing", kind: "expense" },
  { name: "Transport", kind: "expense" },
  { name: "Utilities", kind: "expense" },
  { name: "Health", kind: "expense" },
  { name: "Eating Out", kind: "expense" },
  { name: "Shopping", kind: "expense" },
  { name: "Entertainment", kind: "expense" },
  { name: "Income — Salary", kind: "income" },
  { name: "Income — Other", kind: "income" },
];

// Same defaults in Spanish ("Cuentas Claras para Mamás"): a Spanish user
// who taps "Use the default categories" gets Spanish categories, not
// English ones. Used when the seed request carries { lang: "es" }.
export const SEED_CATEGORIES_ES = [
  { name: "Comida", kind: "expense" },
  { name: "Renta y vivienda", kind: "expense" },
  { name: "Transporte", kind: "expense" },
  { name: "Servicios", kind: "expense" },
  { name: "Salud", kind: "expense" },
  { name: "Comer fuera", kind: "expense" },
  { name: "Compras", kind: "expense" },
  { name: "Entretenimiento", kind: "expense" },
  { name: "Ingreso — Sueldo", kind: "income" },
  { name: "Ingreso — Otro", kind: "income" },
];

export function categoryRow(row) {
  return { id: row.id, name: row.name, kind: row.kind, color: row.color || null };
}

export function transactionRow(row) {
  return {
    id: row.id,
    category_id: row.category_id,
    category_name: row.category_name || null,
    kind: row.kind,
    amount_cents: row.amount_cents,
    currency: row.currency,
    txn_date: row.txn_date,
    vendor: row.vendor || "",
    note: row.note || "",
    photo_id: row.photo_id || null,
    created_at: row.created_at,
  };
}

// Builds a WHERE clause + bindings for the shared list filters.
export function txnFilters(url, userId) {
  const from = url.searchParams.get("from") || "";
  const to = url.searchParams.get("to") || "";
  const categoryId = url.searchParams.get("category_id") || "";
  const kind = url.searchParams.get("kind") || "";
  const conds = ["t.user_id = ?"];
  const binds = [userId];
  if (isValidDate(from)) {
    conds.push("t.txn_date >= ?");
    binds.push(from);
  }
  if (isValidDate(to)) {
    conds.push("t.txn_date <= ?");
    binds.push(to);
  }
  if (/^\d+$/.test(categoryId)) {
    conds.push("t.category_id = ?");
    binds.push(Number(categoryId));
  }
  if (isValidKind(kind)) {
    conds.push("t.kind = ?");
    binds.push(kind);
  }
  return { where: conds.join(" AND "), binds };
}
