import { expect, it } from "vitest";
import { newBottleStock } from "../lib/bottle-stock";
import { stockAfter, type Item, type Line } from "../lib/pos";

const run = (unit: string) => {
  const bottles = newBottleStock();
  bottles.sealed["90"] = 5;
  bottles.sealed["2000"] = 1;
  const item = { id: "rum", unit: "ml", bottles } as unknown as Item;
  const line = { itemId: "rum", ml: 90, unit, qty: 1, recipe: [] } as unknown as Line;
  return stockAfter([item], [line])[0]!.bottles!;
};
it("pours a 90ml peg from the open bottle", () => {
  const b = run("90ml peg");
  expect(b.sealed["90"]).toBe(5);
  expect(b.open).toEqual({ size: 2000, remaining: 1910 });
});
it("still sells a 90ml bottle as sealed stock", () => {
  const b = run("90ml bottle");
  expect(b.sealed["90"]).toBe(4);
  expect(b.sealed["2000"]).toBe(1);
});
