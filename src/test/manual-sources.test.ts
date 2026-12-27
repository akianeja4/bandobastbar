import { describe, expect, it } from "vitest";
import {
  applyCommand,
  commandSchema,
  emptySnapshot,
  type Actor,
  type Command,
} from "../lib/register-model";
import {
  chooseSource,
  dailyStock,
  newBottleStock,
  openSummary,
  pour,
  pouringSizes,
  remainingFor,
  type PouringSize,
} from "../lib/bottle-stock";
import { stockAfter, type Item } from "../lib/pos";
import { replay, cleanCommand } from "../lib/offline-model";
const time = Date.UTC(2026, 11, 27, 10);
const actor: Actor = {
  id: "staff",
  name: "Staff",
  email: "staff@example.test",
  role: "cashier",
  isAdmin: false,
};
function setup() {
  const snapshot = emptySnapshot();
  const item: Item = {
    id: "bar",
    name: "Test whisky",
    category: "Bar",
    kind: "drink",
    unit: "ml",
    price: 100,
    tax: 0,
    inclusive: false,
    stock: 0,
    opening: 0,
    low: 0,
    recipe: [],
    variants: [
      { label: "60ml peg", ml: 60, price: 100 },
      { label: "750ml bottle", ml: 750, price: 1000 },
    ],
    bottles: {
      ...newBottleStock(),
      sealed: { "90": 2, "180": 2, "375": 2, "750": 2, "1000": 2, "2000": 2 },
      open: { size: 2000, remaining: 840 },
    },
  };
  snapshot.catalog.items = [item];
  snapshot.catalog.categories = ["Bar"];
  return snapshot;
}
const add = (source: PouringSize): Extract<Command, { type: "add" }> => ({
  type: "add",
  revision: 0,
  table: "T1",
  itemId: "bar",
  variant: 0,
  note: "",
  sources: { bar: source },
});
describe("Explicit bottle sources", () => {
  it.each(pouringSizes)(
    "deducts a peg from selected %iml only, preserving other open sources",
    (source) => {
      const ordered = applyCommand(setup(), add(source), actor, time, () => "line").snapshot;
      const served = applyCommand(
        ordered,
        { type: "send", revision: 0, table: "T1" },
        actor,
        time,
        () => "ticket",
      );
      const stock = served.snapshot.catalog.items[0]!.bottles!;
      expect(remainingFor(stock, source)).toBe((source === 2000 ? 840 : source) - 60);
      expect(stock.sealed[String(source) as "90" | "180" | "750" | "1000" | "2000"]).toBe(
        source === 2000 ? 2 : 1,
      );
      if (source !== 2000) expect(remainingFor(stock, 2000)).toBe(840);
      expect(stock.sealed["375"]).toBe(2);
      expect(served.tickets[0]?.lines[0]?.sources).toEqual({ bar: source });
    },
  );
  it("requires a selection even when a large bottle is already open", () => {
    const { sources, ...command } = add(750);
    expect(() => applyCommand(setup(), command, actor, time, () => "line")).toThrow(
      "Select Source Bottle",
    );
  });
  it("rejects 375ml as a pouring source while allowing sealed 375ml stock", () => {
    expect(commandSchema.safeParse({ ...add(750), sources: { bar: 375 } }).success).toBe(false);
    expect(() => chooseSource(setup().catalog.items[0]!.bottles!, 375)).toThrow(
      "sealed-sale stock only",
    );
  });
  it("does not pre-open a replacement after exact exhaustion", () => {
    const b = newBottleStock();
    b.sealed["180"] = 2;
    chooseSource(b, 180);
    pour(b, 180, time);
    expect(remainingFor(b, 180)).toBe(0);
    expect(b.sealed["180"]).toBe(1);
    expect(dailyStock(b, time).opened["180"]).toBe(1);
  });
  it("never falls back to a different size when selected stock runs out", () => {
    const s = setup();
    s.catalog.items[0]!.bottles!.sealed["90"] = 1;
    let ordered = applyCommand(s, add(90), actor, time, () => "line").snapshot;
    ordered = applyCommand(ordered, add(90), actor, time, () => "line2").snapshot;
    expect(() =>
      applyCommand(
        ordered,
        { type: "send", revision: 0, table: "T1" },
        actor,
        time,
        () => "ticket",
      ),
    ).toThrow("Insufficient sealed 90ml");
    expect(s.catalog.items[0]!.bottles!.open?.remaining).toBe(840);
  });
  it("keeps separate cart lines when staff select different source sizes", () => {
    let s = applyCommand(setup(), add(750), actor, time, () => "line1").snapshot;
    const r = applyCommand(s, add(180), actor, time, () => "line2");
    expect(r.snapshot.register.tables[1]?.lines).toHaveLength(2);
    expect(r.action).toContain("Test whisky: 180ml");
    expect(
      openSummary(
        applyCommand(
          r.snapshot,
          { type: "send", revision: 0, table: "T1" },
          actor,
          time,
          () => "ticket",
        ).snapshot.catalog.items[0]!.bottles!,
      ),
    ).toContain("Open 750ml");
  });
  it("reuses a partially open source after switching away and back", () => {
    const b = setup().catalog.items[0]!.bottles!;
    chooseSource(b, 750);
    pour(b, 60, time);
    chooseSource(b, 180);
    pour(b, 60, time);
    chooseSource(b, 750);
    pour(b, 60, time);
    expect(remainingFor(b, 750)).toBe(630);
    expect(remainingFor(b, 180)).toBe(120);
    expect(remainingFor(b, 2000)).toBe(840);
    expect(b.sealed["750"]).toBe(1);
  });
  it("allows source editing before serving, but not after serving", () => {
    const s = applyCommand(setup(), add(750), actor, time, () => "line").snapshot;
    const command: Command = {
      type: "lineSources",
      revision: 0,
      table: "T1",
      lineId: "line",
      sources: { bar: 180 },
    };
    const edited = applyCommand(s, command, actor, time, () => "id").snapshot;
    expect(edited.register.tables[1]?.lines[0]?.sources).toEqual({ bar: 180 });
    const served = applyCommand(
      edited,
      { type: "send", revision: 0, table: "T1" },
      actor,
      time,
      () => "ticket",
    ).snapshot;
    expect(() => applyCommand(served, command, actor, time, () => "id")).toThrow(
      "Served source bottles cannot be changed",
    );
  });
  it("lets existing unsent orders select a source instead of assuming one", () => {
    const s = applyCommand(setup(), add(750), actor, time, () => "line").snapshot;
    delete s.register.tables[1]!.lines[0]!.sources;
    expect(() =>
      applyCommand(s, { type: "send", revision: 0, table: "T1" }, actor, time, () => "ticket"),
    ).toThrow("Select Source Bottle");
    expect(
      applyCommand(
        s,
        { type: "lineSources", revision: 0, table: "T1", lineId: "line", sources: { bar: 180 } },
        actor,
        time,
        () => "id",
      ).snapshot.register.tables[1]?.lines[0]?.sources,
    ).toEqual({ bar: 180 });
  });
  it("preserves explicit sources through offline replay and doesn't deduct sent stock twice", () => {
    const ordered = replay(setup(), cleanCommand(add(750)), actor, time, ["line"]);
    const sent = replay(
      ordered.snapshot,
      { type: "send", revision: 1, table: "T1" },
      actor,
      time + 1,
      ["ticket"],
    );
    const paid = replay(
      sent.snapshot,
      {
        type: "settle",
        revision: 2,
        table: "T1",
        mode: "All",
        ids: [],
        method: "UPI",
        cash: 0,
        tender: 0,
        customer: "",
      },
      actor,
      time + 2,
      ["sale"],
    );
    expect(paid.sale?.lines[0]?.sources).toEqual({ bar: 750 });
    expect(remainingFor(paid.snapshot.catalog.items[0]!.bottles!, 750)).toBe(690);
  });
  it("sealed bottle sales ignore supplied pouring choices", () => {
    const s = applyCommand(
      setup(),
      { ...add(180), variant: 1 },
      actor,
      time,
      () => "line",
    ).snapshot;
    expect(s.register.tables[1]?.lines[0]?.sources).toEqual({});
    const result = stockAfter(s.catalog.items, s.register.tables[1]!.lines, time);
    expect(result[0]?.bottles?.sealed["750"]).toBe(1);
    expect(result[0]?.bottles?.open?.remaining).toBe(840);
  });
  it("item editing cannot forge or erase other partially open sources", () => {
    const s = setup();
    const b = s.catalog.items[0]!.bottles!;
    chooseSource(b, 750);
    pour(b, 60, time);
    const edited = structuredClone(s.catalog.items[0]!);
    edited.bottles!.opened = { "2000": 2000, "750": 750 };
    const r = applyCommand(
      s,
      { type: "saveItem", revision: 0, item: edited },
      { ...actor, role: "admin", isAdmin: true },
      time,
      () => "id",
    );
    expect(remainingFor(r.snapshot.catalog.items[0]!.bottles!, 2000)).toBe(840);
    expect(remainingFor(r.snapshot.catalog.items[0]!.bottles!, 750)).toBe(690);
  });
  it("physical checks can target a previously opened size without losing other balances", () => {
    const s = setup();
    chooseSource(s.catalog.items[0]!.bottles!, 180);
    pour(s.catalog.items[0]!.bottles!, 60, time);
    const r = applyCommand(
      s,
      { type: "physicalBottle", revision: 0, id: "bar", source: 2000, pegs: 14 },
      { ...actor, role: "admin", isAdmin: true },
      time,
      () => "id",
    );
    expect(remainingFor(r.snapshot.catalog.items[0]!.bottles!, 180)).toBe(120);
    expect(r.snapshot.catalog.items[0]!.bottles!.daily?.physicalSize).toBe(2000);
    expect(r.action).toContain("2000ml");
  });
});
