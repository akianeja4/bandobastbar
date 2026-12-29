import { expect, it } from "vitest";
import { dailyReport, type Sale } from "../lib/pos";

it("totals one day by payment method and item", () => {
  const line = { name: "Royal Stag", unit: "60ml peg", qty: 2, price: 150 };
  const sale = {
    id: "1",
    table: "T1",
    time: 0,
    total: 300,
    tax: 0,
    discount: 0,
    customer: "",
    payments: [{ method: "Cash", amount: 300 }],
    lines: [line],
  } as unknown as Sale;
  const r = dailyReport([sale, { ...sale, id: "2" }], "2026-12-29");
  expect(r.summary).toContainEqual(["Total sales", 600]);
  expect(r.summary).toContainEqual(["Paid by Cash", 600]);
  expect(r.items).toEqual([["Royal Stag", "60ml peg", 4, 600]]);
});
