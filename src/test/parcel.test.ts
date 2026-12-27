import { describe, expect, it } from "vitest";
import {
  applyCommand,
  commandSchema,
  emptySnapshot,
  withParcel,
  type Actor,
  type Command,
} from "../lib/register-model";
import { newBottleStock } from "../lib/bottle-stock";
import { replay } from "../lib/offline-model";
import { tableName, type Item } from "../lib/pos";

const actor: Actor = {
  id: "staff",
  name: "Test staff",
  email: "staff@example.test",
  role: "admin",
  isAdmin: true,
};
const time = Date.UTC(2026, 11, 27, 12);
const item: Item = {
  id: "bar",
  name: "Test liquor",
  category: "Bar",
  kind: "drink",
  price: 100,
  unit: "ml",
  tax: 0,
  inclusive: false,
  stock: 0,
  opening: 0,
  low: 0,
  recipe: [],
  bottles: {
    ...newBottleStock(),
    sealed: { "90": 3, "180": 3, "375": 3, "750": 3, "1000": 3, "2000": 3 },
    open: { size: 2000, remaining: 840 },
  },
  variants: [{ label: "60ml peg", price: 100, ml: 60 }],
  parcelVariants: [90, 180, 750].map((ml) => ({ label: `${ml}ml bottle`, price: ml * 2, ml })),
};
function setup() {
  const snapshot = emptySnapshot();
  snapshot.catalog.items = [structuredClone(item)];
  snapshot.catalog.categories = ["Bar"];
  snapshot.catalog.settings.tiers["Tables"] = 2;
  snapshot.catalog.settings.happyDiscount = 50;
  return snapshot;
}
const add = (variant = 0): Extract<Command, { type: "add" }> => ({
  type: "add",
  revision: 0,
  table: "PARCEL",
  itemId: item.id,
  variant,
  note: "",
});
const settle: Command = {
  type: "settle",
  revision: 0,
  table: "PARCEL",
  mode: "All",
  ids: [],
  method: "UPI",
  tender: 0,
  cash: 0,
  customer: "",
};
describe("Parcel takeaway", () => {
  it("adds one empty Parcel area without changing Counter Sale or twelve tables", () => {
    const s = setup();
    const normalized = withParcel(s);
    expect(normalized.register.tables.filter((t) => /^T\d+$/.test(t.id))).toHaveLength(12);
    expect(normalized.register.tables.filter((t) => t.id === "COUNTER")).toHaveLength(1);
    expect(normalized.register.tables.find((t) => t.id === "PARCEL")?.lines).toEqual([]);
    expect(withParcel(normalized).register.tables).toHaveLength(14);
    expect(s.register.tables).toHaveLength(13);
    expect(tableName("PARCEL")).toBe("Parcel");
  });
  it("uses independent Parcel rates without dine-in multiplier or happy-hour discount", () => {
    const r = applyCommand(setup(), add(), actor, time, () => "line");
    expect(r.snapshot.register.tables.find((t) => t.id === "PARCEL")?.lines[0]?.price).toBe(180);
    const dineIn = applyCommand(
      setup(),
      { ...add(), table: "T1", sources: { bar: 2000 } },
      actor,
      time,
      () => "line",
    );
    expect(dineIn.snapshot.register.tables.find((t) => t.id === "T1")?.lines[0]?.price).toBe(100);
  });
  it.each([90, 180, 750])(
    "sells a sealed %iml bottle without touching the open pouring source",
    (size) => {
      const variant = item.parcelVariants!.findIndex((v) => v.ml === size);
      const ordered = applyCommand(setup(), add(variant), actor, time, () => "line").snapshot;
      const paid = applyCommand(ordered, settle, actor, time, () => "sale");
      const stock = paid.snapshot.catalog.items[0]!.bottles!;
      expect(stock.sealed[String(size) as "90" | "180" | "750"]).toBe(2);
      expect(stock.open).toEqual(item.bottles!.open);
      expect(stock.sealed["1000"]).toBe(3);
      expect(paid.sale?.table).toBe("Parcel");
      expect(paid.sale?.total).toBe(size * 2);
      expect(paid.snapshot.register.tables.find((t) => t.id === "PARCEL")?.started).toBe(0);
    },
  );
  it.each([30, 60, 375, 1000, 2000])(
    "refuses %iml liquor in Parcel at both setup and ordering",
    (ml) => {
      const s = setup();
      const invalid = { ...item, parcelVariants: [{ label: `${ml}ml`, ml, price: 100 }] };
      expect(() =>
        applyCommand(s, { type: "saveItem", revision: 0, item: invalid }, actor, time, () => "id"),
      ).toThrow("sealed 90ml, 180ml and 750ml");
      s.catalog.items = [invalid];
      expect(() => applyCommand(s, add(), actor, time, () => "id")).toThrow(
        "sealed 90ml, 180ml and 750ml",
      );
    },
  );
  it("does not fall back to dine-in rates when Parcel is not configured", () => {
    const s = setup();
    delete s.catalog.items[0]!.parcelVariants;
    expect(() => applyCommand(s, add(), actor, time, () => "line")).toThrow(
      "variant no longer exists",
    );
  });
  it("keeps Parcel rate editing restricted to Admin and prevents duplicate measures", () => {
    const command: Command = { type: "saveItem", revision: 0, item };
    expect(() =>
      applyCommand(
        setup(),
        command,
        { ...actor, role: "cashier", isAdmin: false },
        time,
        () => "id",
      ),
    ).toThrow("Only designated Admin");
    expect(() =>
      applyCommand(
        setup(),
        {
          ...command,
          item: { ...item, parcelVariants: [item.parcelVariants![0]!, item.parcelVariants![0]!] },
        },
        actor,
        time,
        () => "id",
      ),
    ).toThrow("only one rate");
    const saved = applyCommand(setup(), commandSchema.parse(command), actor, time, () => "id");
    expect(saved.snapshot.catalog.items[0]?.parcelVariants).toEqual(item.parcelVariants);
  });
  it("preserves separate rates through offline replay and settlement", () => {
    const ordered = replay(setup(), add(), actor, time, ["line"]);
    const paid = replay(ordered.snapshot, { ...settle, revision: 1 }, actor, time + 1, ["sale"]);
    expect(paid.sale?.total).toBe(180);
    expect(paid.snapshot.catalog.items[0]?.bottles?.sealed["90"]).toBe(2);
    expect(paid.snapshot.catalog.items[0]?.bottles?.open).toEqual(item.bottles?.open);
  });
  it("blocks transferring between Parcel and dine-in to prevent wrong rates", () => {
    const s = applyCommand(setup(), add(), actor, time, () => "line").snapshot;
    expect(() =>
      applyCommand(
        s,
        { type: "transfer", revision: 0, table: "PARCEL", target: "T1", merge: false },
        actor,
        time,
        () => "id",
      ),
    ).toThrow("Parcel has separate rates");
  });
});
