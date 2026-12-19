// Income domain.
// Monthly income used to be one flat figure for all time. It's now a history
// of changes instead, so editing it on Home can apply to just the period
// being viewed, or kick in from then on the way a real pay rise does — see
// upsertIncome. Every other domain that cares what income is in a given pay
// period reads it through incomeForPeriod rather than a flat scalar.
//
// Each entry is { from: periodKey, amount }: amount is the flat monthly
// figure effective from that period onward until a later entry overrides
// it. "0000-01" as `from` means "since before any real period key" — it's
// how a legacy flat figure (or a brand new one with no end in sight) covers
// every period without needing a real start date.

import { shiftMonth } from "../lib/index.js";

function byFrom(a, b) { return a.from < b.from ? -1 : a.from > b.from ? 1 : 0; }

// `raw` is the settings.income_history jsonb column; `legacyIncome` is the
// old flat settings.income column, used only when there's no history yet so
// an account that predates this feature keeps behaving exactly as before.
export function normaliseIncomeHistory(raw, legacyIncome) {
  var list = Array.isArray(raw) ? raw : [];
  var out = list
    .filter(function (e) { return e && typeof e.from === "string" && (e.amount == null || typeof e.amount === "number"); })
    .map(function (e) { return { from: e.from, amount: e.amount == null ? null : Number(e.amount) }; })
    .sort(byFrom);
  if (!out.length && legacyIncome != null) {
    out = [{ from: "0000-01", amount: Number(legacyIncome) }];
  }
  return out;
}

// The amount in effect for `periodKey`: whichever entry has the latest
// `from` at or before it, or null if nothing has ever been set that far back.
export function incomeForPeriod(history, periodKey) {
  var applicable = (history || []).filter(function (e) { return e.from <= periodKey; });
  if (!applicable.length) return null;
  return applicable.reduce(function (latest, e) { return e.from > latest.from ? e : latest; }).amount;
}

// Applies a new figure starting at `periodKey`. With `applyToFuture` false,
// only that one period changes — the period after reverts to whatever it
// would have resolved to before this edit, so a one-off correction doesn't
// leak forward. With `applyToFuture` true, this figure governs from
// `periodKey` onward, replacing any later scheduled change (a payrise
// supersedes whatever used to follow it).
export function upsertIncome(history, periodKey, amount, applyToFuture) {
  var sorted = (history || []).slice().sort(byFrom);
  var nextKey = shiftMonth(periodKey, 1);
  var carryForward = incomeForPeriod(sorted, nextKey);
  var kept = sorted.filter(function (e) { return e.from !== periodKey; });
  if (applyToFuture) {
    kept = kept.filter(function (e) { return e.from < periodKey; });
  } else if (carryForward !== amount && !kept.some(function (e) { return e.from === nextKey; })) {
    kept.push({ from: nextKey, amount: carryForward });
  }
  kept.push({ from: periodKey, amount: amount });
  return kept.sort(byFrom);
}
