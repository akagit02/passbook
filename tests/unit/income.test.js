import { describe, expect, it } from "vitest";
import { normaliseIncomeHistory, incomeForPeriod, upsertIncome } from "../../src/income/index.js";

describe("normaliseIncomeHistory", () => {
  it("falls back to a flat legacy figure covering every period when there's no history yet", () => {
    expect(normaliseIncomeHistory(null, 3000)).toEqual([{ from: "0000-01", amount: 3000 }]);
    expect(normaliseIncomeHistory([], 3000)).toEqual([{ from: "0000-01", amount: 3000 }]);
    expect(normaliseIncomeHistory(null, null)).toEqual([]);
  });

  it("keeps real history as-is, sorted, dropping anything malformed", () => {
    const raw = [{ from: "2026-07", amount: 3200 }, { from: "2026-01", amount: 3000 }, { bad: true }, null];
    expect(normaliseIncomeHistory(raw, 9999)).toEqual([{ from: "2026-01", amount: 3000 }, { from: "2026-07", amount: 3200 }]);
  });
});

describe("incomeForPeriod", () => {
  const history = [{ from: "0000-01", amount: 3000 }, { from: "2026-07", amount: 3200 }];

  it("resolves the latest entry at or before the period", () => {
    expect(incomeForPeriod(history, "2026-01")).toBe(3000);
    expect(incomeForPeriod(history, "2026-06")).toBe(3000);
    expect(incomeForPeriod(history, "2026-07")).toBe(3200);
    expect(incomeForPeriod(history, "2027-01")).toBe(3200);
  });

  it("is null before anything was ever set", () => {
    expect(incomeForPeriod([], "2026-01")).toBe(null);
    expect(incomeForPeriod([{ from: "2026-07", amount: 3200 }], "2026-01")).toBe(null);
  });
});

describe("upsertIncome", () => {
  const base = [{ from: "0000-01", amount: 3000 }];

  it("applied to just one period leaves periods before and after it untouched", () => {
    const history = upsertIncome(base, "2026-07", 5000, false);
    expect(incomeForPeriod(history, "2026-06")).toBe(3000);
    expect(incomeForPeriod(history, "2026-07")).toBe(5000);
    expect(incomeForPeriod(history, "2026-08")).toBe(3000);
    expect(incomeForPeriod(history, "2027-01")).toBe(3000);
  });

  it("applied to future periods governs from then on", () => {
    const history = upsertIncome(base, "2026-07", 3200, true);
    expect(incomeForPeriod(history, "2026-06")).toBe(3000);
    expect(incomeForPeriod(history, "2026-07")).toBe(3200);
    expect(incomeForPeriod(history, "2027-01")).toBe(3200);
  });

  it("a second rise applied to the future supersedes the first's reach, not the periods before it", () => {
    let history = upsertIncome(base, "2026-07", 3200, true); // rise from July onward
    history = upsertIncome(history, "2027-01", 3500, true); // second rise, next January onward
    expect(incomeForPeriod(history, "2026-06")).toBe(3000);
    expect(incomeForPeriod(history, "2026-07")).toBe(3200);
    expect(incomeForPeriod(history, "2026-12")).toBe(3200);
    expect(incomeForPeriod(history, "2027-01")).toBe(3500);
    expect(incomeForPeriod(history, "2028-01")).toBe(3500);
  });

  it("a one-off correction after a scheduled future rise doesn't erase it", () => {
    let history = upsertIncome(base, "2027-01", 3500, true); // a rise already scheduled for next January
    history = upsertIncome(history, "2026-07", 2800, false); // a one-off correction this July only
    expect(incomeForPeriod(history, "2026-06")).toBe(3000);
    expect(incomeForPeriod(history, "2026-07")).toBe(2800);
    expect(incomeForPeriod(history, "2026-08")).toBe(3000); // reverted, not stuck at the correction
    expect(incomeForPeriod(history, "2027-01")).toBe(3500); // the scheduled rise still happens
  });

  it("editing the same period twice just replaces it", () => {
    let history = upsertIncome(base, "2026-07", 5000, false);
    history = upsertIncome(history, "2026-07", 4000, false);
    expect(incomeForPeriod(history, "2026-07")).toBe(4000);
    expect(incomeForPeriod(history, "2026-08")).toBe(3000);
  });

  it("clearing income for just one period (null) reverts the next period rather than staying cleared", () => {
    const history = upsertIncome(base, "2026-07", null, false);
    expect(incomeForPeriod(history, "2026-07")).toBe(null);
    expect(incomeForPeriod(history, "2026-08")).toBe(3000);
  });

  it("setting a first figure ever for just one period doesn't leak into the next", () => {
    const history = upsertIncome([], "2026-07", 3000, false);
    expect(incomeForPeriod(history, "2026-07")).toBe(3000);
    expect(incomeForPeriod(history, "2026-08")).toBe(null);
    expect(incomeForPeriod(history, "2026-06")).toBe(null);
  });
});
