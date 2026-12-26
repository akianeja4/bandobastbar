import { describe, it, expect } from "vitest";
import { makeState, totals, stockAfter, rate } from "../lib/pos";
describe("POS rules", () => {
  it("adds food GST separately", () => {
    const l = makeState().tables[1]!.lines.find((l) => l.kind === "food")!;
    expect(totals([{ ...l, price: 100, qty: 2, tax: 5 }]).total).toBe(210);
  });
  it("extracts included tax without charging twice", () => {
    const l = makeState().tables[1]!.lines[0]!;
    expect(totals([{ ...l, price: 118, qty: 1, tax: 18, inclusive: true }])).toMatchObject({
      total: 118,
      tax: 18,
    });
  });
  it("deducts exact ml for a large peg", () => {
    const s = makeState();
    const l = s.tables[1]!.lines[0]!;
    expect(
      stockAfter(s.items, [{ ...l, ml: 60, qty: 2 }]).find((i) => i.id === l.itemId)!.stock,
    ).toBe(5880);
  });
  it("deducts cocktail ingredients", () => {
    const s = makeState();
    const l = s.tables[7]!.lines[0]!;
    expect(stockAfter(s.items, [{ ...l, qty: 1 }]).find((i) => i.id === "i11")!.stock).toBe(2190);
  });
  it("discounts taxable base", () => {
    const l = makeState().tables[1]!.lines[0]!;
    expect(totals([{ ...l, price: 100, qty: 1, tax: 5 }], 10).total).toBe(94.5);
  });
  it("applies section and happy hour rate", () => {
    const s = makeState().settings;
    s.tiers["Garden"] = 1.2;
    s.happyDiscount = 10;
    expect(rate(100, "Garden", s, new Date(2026, 0, 1, 18, 0))).toBe(108);
    expect(rate(100, "Garden", s, new Date(2026, 0, 1, 20, 0))).toBe(120);
  });
});
describe("Additional stock and split rules", () => {
  it("restores ml for a cancelled sent peg", () => {
    const s = makeState();
    const l = s.tables[1]!.lines[0]!;
    expect(
      stockAfter(s.items, [{ ...l, qty: -1, ml: 60 }]).find((i) => i.id === l.itemId)!.stock,
    ).toBe(6060);
  });
  it("keeps two equal shares equal to the original total", () => {
    const s = makeState();
    const lines = s.tables[1]!.lines;
    const half = lines.map((l) => ({ ...l, qty: l.qty / 2, sent: l.sent / 2 }));
    expect(totals(half).total * 2).toBe(totals(lines).total);
  });
  it("does not double-deduct sent items on settlement", () => {
    const s = makeState();
    const lines = s.tables[1]!.lines.map((l) => ({ ...l, qty: Math.max(0, l.qty - l.sent) }));
    expect(stockAfter(s.items, lines)).toEqual(s.items);
  });
});
describe("Happy hour boundaries", () => {
  it("supports a schedule spanning midnight", () => {
    const s = makeState().settings;
    s.happyStart = "22:00";
    s.happyEnd = "02:00";
    s.happyDiscount = 20;
    expect(rate(100, "AC Dining", s, new Date(2026, 0, 1, 1, 0))).toBe(80);
    expect(rate(100, "AC Dining", s, new Date(2026, 0, 1, 3, 0))).toBe(100);
  });
});
