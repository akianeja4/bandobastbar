import { describe, expect, it } from "vitest";
import { applyCommand } from "../lib/register-model";
import { newBottleStock, openBottle } from "../lib/bottle-stock";
import { bottleShortage, type Item, type Line } from "../lib/pos";

const setup = () => {
  const bottles = newBottleStock();
  bottles.sealed["2000"] = 2;
  const item = { id: "rum", unit: "ml", recipe: [], variants: [], bottles } as unknown as Item;
  const line = { itemId: "rum", ml: 60, unit: "60ml peg", recipe: [], qty: 1, sent: 0 };
  return { item, bottles, line: line as unknown as Line };
};
describe("open bottle shortage", () => {
  it("asks when nothing is open, not when the open bottle is enough", () => {
    const { item, bottles, line } = setup();
    expect(bottleShortage([item], [], line)?.id).toBe("rum");
    openBottle(bottles, 0);
    expect(bottleShortage([item], [], line)).toBeUndefined();
  });
  it("counts unserved drinks and carries a small leftover into the new bottle", () => {
    const { item, bottles, line } = setup();
    openBottle(bottles, 0);
    bottles.open!.remaining = 30;
    bottles.opened = { "2000": 30 };
    expect(bottleShortage([item], [], line)?.id).toBe("rum");
    openBottle(bottles, 0);
    expect(bottles.open!.remaining).toBe(2030);
    expect(bottleShortage([item], [{ ...line, qty: 33 }], line)?.id).toBe("rum");
  });
});

describe("edit open bottle", () => {
  it("lets Admin change or close an open bottle without touching sealed counts", () => {
    const { item, bottles } = setup();
    openBottle(bottles, 0);
    const state = {
      revision: 0,
      catalog: { items: [item], settings: {} },
      register: { tables: [], audit: [] },
    } as never;
    const command = {
      revision: 0,
      type: "editOpen" as const,
      id: "rum",
      source: 2000 as const,
      ml: 0,
      reason: "broken",
    };
    const actor = { id: "a", name: "A", role: "Admin", isAdmin: true } as never;
    const next = applyCommand(state, command, actor, 0, () => "x").snapshot;
    expect(next.catalog.items[0]?.bottles?.open?.remaining).toBe(0);
    expect(next.catalog.items[0]?.bottles?.sealed["2000"]).toBe(1);
  });
});
