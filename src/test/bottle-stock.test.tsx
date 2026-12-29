import { describe, it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  bottleSizes,
  bottleSchema,
  newBottleStock,
  openBottle,
  pour,
  sellBottle,
  type BottleCounts,
  dailyStock,
  stockDay,
  openSummary,
  openBottleBalances,
  sealedSoldForDay,
} from "../lib/bottle-stock";
import { applyCommand, commandSchema, emptySnapshot, type Actor } from "../lib/register-model";
import { BottleInventory, bottleSheetRows } from "../components/pos/bottle-inventory";
import { stockAfter, type Item, type Line } from "../lib/pos";
const time = Date.parse("2026-12-26T10:00:00+05:30");
const admin: Actor = {
  id: "owner",
  name: "Owner",
  email: "test@example.test",
  role: "admin",
  isAdmin: true,
};
const item = (): Item => ({
  id: "bar",
  name: "Real brand",
  category: "Bar",
  kind: "drink",
  price: 100,
  unit: "ml",
  tax: 0,
  inclusive: false,
  stock: 0,
  opening: 0,
  low: 0,
  bottles: {
    ...newBottleStock(),
    sealed: { "90": 12, "180": 8, "750": 4, "2000": 5 },
  },
  variants: [
    { label: "60ml peg", ml: 60, price: 100 },
    { label: "750ml bottle", ml: 750, price: 500 },
  ],
  recipe: [],
});
function setup() {
  const s = emptySnapshot();
  s.catalog.categories = ["Bar"];
  s.catalog.items = [item()];
  return s;
}
const uid = () => "id";
describe("Bottle-wise stock rules", () => {
  it("does not open another bottle automatically at exactly zero", () => {
    const b = item().bottles!;
    b.source = 750;
    openBottle(b, time);
    b.daily!.physicalPegs = 20;
    b.daily!.physicalSize = 750;
    pour(b, 750, time);
    expect(b.open).toEqual({ size: 750, remaining: 0 });
    expect(b.sealed["750"]).toBe(3);
    expect(b.daily!.opened["750"]).toBe(1);
    expect(b.daily!.physicalPegs).toBe(20);
  });
  it("restores a cancelled sealed bottle to its exact size with reconciled sold counts", () => {
    const b = item().bottles!;
    sellBottle(b, 180, 1, time);
    sellBottle(b, 180, -1, time);
    expect(b.sealed["180"]).toBe(8);
    expect(b.daily!.sold["180"]).toBe(0);
    expect(b.sealed["750"]).toBe(4);
  });
  for (const size of bottleSizes)
    it(`deducts one sealed ${size} bottle from that size only`, () => {
      const b = item().bottles!;
      const old = { ...b.sealed };
      sellBottle(b, size, 1, time);
      for (const other of bottleSizes)
        expect(b.sealed[String(other) as keyof typeof old]).toBe(
          old[String(other) as keyof typeof old] - (other === size ? 1 : 0),
        );
      expect(b.daily!.sold[String(size) as keyof typeof old]).toBe(1);
      expect(b.open).toBeNull();
    });
  for (const source of [750, 2000] as const)
    it(`pours 30 and 60ml only from ${source}`, () => {
      const b = item().bottles!;
      b.source = source;
      pour(b, 30, time);
      pour(b, 60, time);
      expect(b.open).toEqual({ size: source, remaining: source - 90 });
      expect(b.daily!.opened[String(source) as "750" | "2000"]).toBe(1);
      expect(b.sealed["90"]).toBe(12);
    });
  it("auto-opens the next sealed 2L and carries the partial peg", () => {
    const b = item().bottles!;
    pour(b, 2020, time, "u1");
    expect(b.open).toEqual({ size: 2000, remaining: 1980 });
    expect(b.sealed["2000"]).toBe(3);
    expect(b.openedInfo?.["2000"]).toEqual({ at: time, by: "u1" });
  });
  it("prompts when no open bottle or sealed 2L is left", () => {
    const b = item().bottles!;
    b.source = 750;
    pour(b, 750, time);
    b.sealed["2000"] = 0;
    expect(() => pour(b, 30, time)).toThrow("Open Bottle");
  });
  it("moves retired sizes into a recount record", () => {
    const b = item().bottles! as never as { sealed: Record<string, number> };
    b.sealed["375"] = 5;
    b.sealed["1000"] = 2;
    const parsed = bottleSchema.parse(b);
    expect(parsed.legacy).toEqual({ "375": 5, "1000": 2, openMl: 0 });
    expect(Object.keys(parsed.sealed)).toEqual(["90", "180", "750", "2000"]);
  });
  it("manual opening deducts a sealed bottle and rejects replacing a nonempty bottle", () => {
    const b = item().bottles!;
    openBottle(b, time);
    expect(b.sealed["2000"]).toBe(4);
    expect(() => openBottle(b, time)).toThrow("Finish");
  });
  it("adds a measured open bottle with remaining 30ml pegs and daily reconciliation", () => {
    const r = applyCommand(
      setup(),
      { type: "openBottle", revision: 0, id: "bar", source: 750, pegs: 12.5 },
      admin,
      time,
      uid,
    );
    const b = r.snapshot.catalog.items[0]!.bottles!;
    expect(b.sealed["750"]).toBe(3);
    expect(b.open).toEqual({ size: 750, remaining: 375 });
    expect(b.opened?.["750"]).toBe(375);
    expect(b.daily?.opened["750"]).toBe(1);
    expect(b.daily?.physicalPegs).toBe(12.5);
    expect(b.daily?.physicalSize).toBe(750);
    expect(r.action).toContain("12.5 pegs of 30ml");
    expect(() =>
      applyCommand(
        r.snapshot,
        { type: "openBottle", revision: 0, id: "bar", source: 750, pegs: 10 },
        admin,
        time,
        uid,
      ),
    ).toThrow("Finish");
  });
  it("summarizes sealed bottles sold and every open bottle balance for the report", () => {
    const b = item().bottles!;
    sellBottle(b, 90, 2, time);
    sellBottle(b, 750, 1, time);
    b.opened = { "90": 45, "750": 270 };
    b.open = { size: 180, remaining: 120 };
    expect(sealedSoldForDay(b, stockDay(time))).toBe(3);
    expect(sealedSoldForDay(b, "2026-12-27")).toBe(0);
    expect(openBottleBalances(b)).toEqual([
      { size: 90, remaining: 45 },
      { size: 180, remaining: 120 },
      { size: 750, remaining: 270 },
    ]);
  });
  it("rejects measured open bottles that are empty, over capacity or unsealed", () => {
    expect(
      commandSchema.safeParse({
        type: "openBottle",
        revision: 0,
        id: "bar",
        source: 750,
        pegs: 0,
      }).success,
    ).toBe(false);
    expect(() =>
      applyCommand(
        setup(),
        { type: "openBottle", revision: 0, id: "bar", source: 750, pegs: 26 },
        admin,
        time,
        uid,
      ),
    ).toThrow("fit inside");
    const s = setup();
    s.catalog.items[0]!.bottles!.sealed["750"] = 0;
    expect(() =>
      applyCommand(
        s,
        { type: "openBottle", revision: 0, id: "bar", source: 750, pegs: 10 },
        admin,
        time,
        uid,
      ),
    ).toThrow("Insufficient");
  });
  it("does not fall back to 750ml when source bottles run out", () => {
    const b = item().bottles!;
    b.sealed["2000"] = 0;
    expect(() => pour(b, 60, time)).toThrow("Insufficient");
    expect(b.sealed["750"]).toBe(4);
  });
  it("captures opening, sold, opened and closing separately", () => {
    const b = item().bottles!;
    sellBottle(b, 2000, 1, time);
    openBottle(b, time);
    expect(b.daily!.opening["2000"]).toBe(5);
    expect(b.daily!.sold["2000"]).toBe(1);
    expect(b.daily!.opened["2000"]).toBe(1);
    expect(b.sealed["2000"]).toBe(3);
    const next = dailyStock(b, time + 86400000);
    expect(next.opening["2000"]).toBe(3);
    expect(next.sold["2000"]).toBe(0);
    expect(next.openingOpen).toContain("Open 2L: 1 btl");
  });
  it("rejects fractional sealed counts and unsupported measures", () => {
    const i = item();
    i.bottles!.sealed["90"] = 0.5;
    expect(commandSchema.safeParse({ type: "saveItem", revision: 0, item: i }).success).toBe(false);
    expect(() => sellBottle(item().bottles!, 750, 0.5, time)).toThrow("whole bottles");
    const invalid = item();
    invalid.variants[0]!.ml = 120;
    expect(() =>
      applyCommand(setup(), { type: "saveItem", revision: 0, item: invalid }, admin, time, uid),
    ).toThrow("90ml, 180ml, 750ml or 2L");
  });
  it("records a physical open bottle check without changing calculated stock", () => {
    const s = setup();
    openBottle(s.catalog.items[0]!.bottles!, time);
    const r = applyCommand(
      s,
      { type: "physicalBottle", revision: 0, id: "bar", pegs: 14 },
      admin,
      time,
      uid,
    );
    expect(r.snapshot.catalog.items[0]!.bottles!.daily!.physicalPegs).toBe(14);
    expect(r.snapshot.catalog.items[0]!.bottles!.open!.remaining).toBe(2000);
    expect(() =>
      applyCommand(
        s,
        { type: "physicalBottle", revision: 0, id: "bar", pegs: 67 },
        admin,
        time,
        uid,
      ),
    ).toThrow("capacity");
    expect(() =>
      applyCommand(
        s,
        { type: "physicalBottle", revision: 0, id: "bar", pegs: 14 },
        { ...admin, isAdmin: false },
        time,
        uid,
      ),
    ).toThrow("designated Admin");
  });
  it("cannot reset today's opening or forge open volume through item editing", () => {
    const s = setup();
    openBottle(s.catalog.items[0]!.bottles!, time);
    pour(s.catalog.items[0]!.bottles!, 60, time);
    expect(() => applyCommand(s, { type: "openingStock", revision: 0 }, admin, time, uid)).toThrow(
      "already recorded",
    );
    const edited = structuredClone(s.catalog.items[0]!);
    edited.bottles!.open!.remaining = 2000;
    edited.bottles!.sealed["90"] = 13;
    const r = applyCommand(s, { type: "saveItem", revision: 0, item: edited }, admin, time, uid);
    expect(r.snapshot.catalog.items[0]!.bottles!.open!.remaining).toBe(1940);
    expect(r.snapshot.catalog.items[0]!.bottles!.daily!.adjustments["90"]).toBe(1);
  });
  it("equal payments deduct a full sealed bottle once, not half a bottle twice", () => {
    let s = applyCommand(
      setup(),
      { type: "add", revision: 0, table: "T1", itemId: "bar", variant: 1, note: "" },
      admin,
      time,
      uid,
    ).snapshot;
    const c = {
      type: "settle" as const,
      revision: 0,
      table: "T1",
      mode: "Equally" as const,
      ids: [],
      method: "UPI" as const,
      tender: 0,
      cash: 0,
      customer: "",
    };
    s = applyCommand(s, c, admin, time, uid).snapshot;
    expect(s.catalog.items[0]!.bottles!.sealed["750"]).toBe(3);
    s = applyCommand(s, { ...c, mode: "All" }, admin, time, uid).snapshot;
    expect(s.catalog.items[0]!.bottles!.sealed["750"]).toBe(3);
  });
  it("stock export has four size columns and bottle movements rather than combined volume", () => {
    const i = item();
    pour(i.bottles!, 60, time);
    const rows = bottleSheetRows([i], time);
    expect(rows[0]!.slice(3, 7)).toEqual(["90ml", "180ml", "750ml", "2L"]);
    expect(rows.find((r) => r[2] === "Closing sealed bottles")!.slice(3, 7)).toEqual([12, 8, 4, 4]);
    expect(rows.find((r) => r[2] === "Opening bottles")![1]).toBe(stockDay(time));
    expect(openSummary(i.bottles!)).toContain("32 × 60ml pegs left");
    i.bottles!.display = "levels";
    expect(openSummary(i.bottles!)).toContain("Full");
  });
  it("inventory controls submit selected source and editable physical pegs", () => {
    const i = item();
    openBottle(i.bottles!, time);
    let checked = -1;
    render(
      <BottleInventory
        items={[i]}
        isAdmin
        busy={false}
        onOpen={() => {}}
        onCheck={(_, pegs) => {
          checked = pegs;
        }}
      />,
    );
    fireEvent.change(screen.getByLabelText("Real brand physical check — pegs of 30ml"), {
      target: { value: "14" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save physical check · Real brand" }));
    expect(checked).toBe(14);
    expect(screen.getByRole("button", { name: "Open Bottle" })).toBeDisabled();
  });
});

describe("Bottle labels never use pouring stock", () => {
  const line = (ml: number, unit: string): Line => ({
    id: "line",
    itemId: "bar",
    name: "Real brand",
    kind: "drink",
    qty: 1,
    price: 500,
    unit,
    ml,
    tax: 0,
    inclusive: false,
    sent: 0,
    note: "",
    recipe: [
      { id: "bar", amount: 60 },
      { id: "ingredient", amount: 30 },
    ],
  });
  it.each(bottleSizes)(
    "deducts only sealed %i bottles, not open or recipe pouring bottles",
    (size) => {
      const bar = item();
      bar.bottles!.sealed[String(size) as keyof BottleCounts] = 3;
      bar.bottles!.open = { size: 2000, remaining: 840 };
      const ingredient = { ...item(), id: "ingredient" };
      ingredient.bottles!.open = { size: 750, remaining: 600 };
      const result = stockAfter([bar, ingredient], [line(size, "Bottle")], time);
      expect(result[0]?.bottles?.sealed[String(size) as keyof BottleCounts]).toBe(2);
      expect(result[0]?.bottles?.open).toEqual({ size: 2000, remaining: 840 });
      expect(result[1]?.bottles).toEqual(ingredient.bottles);
    },
  );
  it.each(["Bottle", "60ml bottle", "60ml BTL"])(
    "rejects %s with a peg-sized deduction rather than touching pouring stock",
    (label) => {
      const bar = item();
      bar.bottles!.open = { size: 2000, remaining: 840 };
      expect(() => stockAfter([bar], [line(60, label)], time)).toThrow("cannot use pouring stock");
      expect(bar.bottles!.open.remaining).toBe(840);
    },
  );
  it("rejects invalid bottle-labelled setup and existing menu ordering", () => {
    const s = setup();
    const bar = s.catalog.items[0]!;
    bar.variants[0]!.label = "Bottle";
    expect(() =>
      applyCommand(s, { type: "saveItem", revision: 0, item: bar }, admin, time, uid),
    ).toThrow("cannot use pouring stock");
    expect(() =>
      applyCommand(
        s,
        { type: "add", revision: 0, table: "T1", itemId: "bar", variant: 0, note: "" },
        admin,
        time,
        uid,
      ),
    ).toThrow("cannot use pouring stock");
  });
  it("keeps bottle-unit products out of pouring recipe stock even with a generic measure label", () => {
    const pouring = item();
    pouring.bottles!.open = { size: 2000, remaining: 840 };
    const product: Item = { ...item(), id: "product", unit: "bottle", stock: 5 };
    const bottle = line(0, "Full");
    bottle.itemId = "product";
    const result = stockAfter([product, pouring], [bottle], time);
    expect(result[0]?.stock).toBe(4);
    expect(result[1]?.bottles).toEqual(pouring.bottles);
  });
  it("still deducts 60ml pegs from the pouring bottle", () => {
    const bar = item();
    bar.bottles!.open = { size: 2000, remaining: 840 };
    const peg = line(60, "60ml peg");
    peg.sources = { bar: 2000 };
    peg.recipe = [];
    const result = stockAfter([bar], [peg], time);
    expect(result[0]?.bottles?.open?.remaining).toBe(780);
    expect(result[0]?.bottles?.sealed).toEqual(bar.bottles!.sealed);
  });
});
