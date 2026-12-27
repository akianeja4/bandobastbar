import { describe, it, expect } from "vitest";
import { makeState, totals, stockAfter, rate, type Item, type Line } from "../lib/pos";
import {
  emptySnapshot,
  applyCommand,
  needsApproval,
  type Actor,
  type Command,
} from "../lib/register-model";
import { newBottleStock } from "../lib/bottle-stock";
const liquor: Item = {
  id: "liquor",
  name: "Test liquor",
  category: "Bar",
  kind: "drink",
  price: 100,
  unit: "ml",
  tax: 0,
  inclusive: false,
  stock: 0,
  opening: 0,
  bottles: {
    ...newBottleStock(),
    source: 1000,
    sealed: { "90": 12, "180": 8, "375": 5, "750": 4, "1000": 2, "2000": 1 },
  },
  low: 90,
  variants: [{ label: "60 ml", price: 200, ml: 60 }],
  recipe: [],
};
const food: Item = {
  ...liquor,
  id: "food",
  bottles: undefined,
  name: "Test food",
  category: "Food",
  kind: "food",
  unit: "plate",
  tax: 5,
  price: 100,
  stock: 20,
  opening: 20,
  variants: [{ label: "Full", price: 100, ml: 0 }],
};
const admin: Actor = {
  id: "admin-id",
  name: "Owner",
  email: "owner@example.test",
  role: "admin",
  isAdmin: true,
};
const cashier: Actor = { ...admin, id: "cashier-id", role: "cashier", isAdmin: false };
const captain: Actor = { ...cashier, role: "captain" };
const time = Date.UTC(2026, 11, 26, 14);
let sequence = 0;
const uid = () => String(++sequence);
function setup() {
  const s = emptySnapshot();
  s.catalog.items = [structuredClone(liquor), structuredClone(food)];
  s.catalog.categories = ["Bar", "Food"];
  return s;
}
function add(s = setup(), id = "liquor") {
  return applyCommand(
    s,
    {
      type: "add",
      revision: s.revision,
      table: "T1",
      itemId: id,
      variant: 0,
      note: "",
      sources: { liquor: 1000 },
    },
    cashier,
    time,
    uid,
  ).snapshot;
}
function settleCommand(): Extract<Command, { type: "settle" }> {
  return {
    type: "settle",
    revision: 0,
    table: "T1",
    mode: "All",
    ids: [],
    method: "UPI",
    tender: 0,
    cash: 0,
    customer: "",
  };
}
describe("Revised clean POS", () => {
  it("starts with zero menus, rates and fake orders", () => {
    const s = makeState();
    expect(s.items).toEqual([]);
    expect(s.sales).toEqual([]);
    expect(s.tables.every((t) => t.lines.length === 0 && t.status === "available")).toBe(true);
  });
  it("has exactly Counter Sale and Table 1 through 12", () => {
    const s = makeState();
    expect(s.tables.map((t) => t.id)).toEqual([
      "COUNTER",
      ...Array.from({ length: 12 }, (_, i) => "T" + (i + 1)),
    ]);
    expect(new Set(s.tables.map((t) => t.section))).toEqual(new Set(["Counter Sale", "12 Tables"]));
  });
  it("denies cashier item and configuration edits", () => {
    expect(() =>
      applyCommand(setup(), { type: "saveItem", revision: 0, item: food }, cashier, time, uid),
    ).toThrow("Only designated Admin");
    expect(() =>
      applyCommand(
        setup(),
        {
          type: "settings",
          revision: 0,
          settings: { ...makeState().settings, width: "80", pinHash: "" },
        },
        cashier,
        time,
        uid,
      ),
    ).toThrow("Only designated Admin");
  });
  it("requires active staff role", () => {
    expect(() =>
      applyCommand(
        setup(),
        { type: "category", revision: 0, name: "X", remove: false },
        { ...cashier, role: "pending" },
        time,
        uid,
      ),
    ).toThrow("active staff role");
  });
  it("rejects an Admin label without designated Admin verification", () => {
    expect(() =>
      applyCommand(
        setup(),
        { type: "category", revision: 0, name: "X", remove: false },
        { ...cashier, role: "admin" },
        time,
        uid,
      ),
    ).toThrow("designated Admin");
  });
  it("denies captain payment and counter operations", () => {
    expect(() => applyCommand(add(), settleCommand(), captain, time, uid)).toThrow("Cashier");
    expect(() =>
      applyCommand(
        setup(),
        { type: "counter", revision: 0, action: "Opened Counter", pin: "0000" },
        captain,
        time,
        uid,
      ),
    ).toThrow("Cashier");
  });
  it("does not allow Counter Sale edits before personal opening", () => {
    expect(() =>
      applyCommand(
        setup(),
        { type: "add", revision: 0, table: "COUNTER", itemId: "food", variant: 0, note: "" },
        cashier,
        time,
        uid,
      ),
    ).toThrow("Open Counter Sale");
  });
  it("records counter ownership and immutable action intent", () => {
    const r = applyCommand(
      setup(),
      { type: "counter", revision: 0, action: "Opened Counter", pin: "0000" },
      cashier,
      time,
      uid,
    );
    expect(r.snapshot.register.counterOwner).toBe(cashier.id);
    expect(r.counterAction).toBe("Opened Counter");
  });
  it("cannot replace another counter operator", () => {
    const s = setup();
    s.register.counterOwner = "other";
    expect(() =>
      applyCommand(
        s,
        { type: "counter", revision: 0, action: "Opened Counter", pin: "0000" },
        cashier,
        time,
        uid,
      ),
    ).toThrow("Another staff");
  });
});
describe("Billing and stock", () => {
  const line: Line = {
    id: "l",
    itemId: "liquor",
    name: "Test liquor",
    kind: "drink",
    qty: 1,
    price: 100,
    unit: "60 ml",
    ml: 60,
    tax: 5,
    inclusive: false,
    sent: 0,
    note: "",
    recipe: [],
    sources: { liquor: 1000 },
  };
  it("adds 5% food tax", () =>
    expect(totals([{ ...line, price: 100, qty: 2, tax: 5 }]).total).toBe(210));
  it("extracts inclusive tax without charging twice", () =>
    expect(totals([{ ...line, price: 118, tax: 18, inclusive: true }])).toMatchObject({
      total: 118,
      tax: 18,
    }));
  it("discounts taxable base", () => expect(totals([line], 10).total).toBe(94.5));
  it("deducts exact 60ml only once", () => {
    const s = add();
    const sent = applyCommand(s, { type: "send", revision: 0, table: "T1" }, cashier, time, uid);
    expect(sent.snapshot.catalog.items[0]!.bottles!.open!.remaining).toBe(940);
    const paid = applyCommand(sent.snapshot, settleCommand(), cashier, time, uid);
    expect(paid.snapshot.catalog.items[0]!.bottles!.open!.remaining).toBe(940);
  });
  it.each(["Cash", "UPI", "Card", "Split", "Credit"] as const)(
    "resets the table timer after full %s settlement and starts fresh on the next order",
    (method) => {
      const s = add();
      expect(s.register.tables[1]!.started).toBe(time);
      const settledAt = time + 45 * 60000;
      const paid = applyCommand(
        s,
        { ...settleCommand(), method, tender: 200, cash: 100, customer: "Test guest" },
        cashier,
        settledAt,
        uid,
      );
      expect(paid.snapshot.register.tables[1]).toMatchObject({
        started: 0,
        status: "available",
        lines: [],
      });
      const nextAt = settledAt + 10 * 60000;
      const next = applyCommand(
        paid.snapshot,
        {
          type: "add",
          revision: 0,
          table: "T1",
          itemId: "liquor",
          variant: 0,
          note: "",
          sources: { liquor: 1000 },
        },
        cashier,
        nextAt,
        uid,
      );
      expect(next.snapshot.register.tables[1]!.started).toBe(nextAt);
    },
  );
  it("separates food KOT and drink BOT", () => {
    const s = add(add(), "food");
    const r = applyCommand(s, { type: "send", revision: 0, table: "T1" }, cashier, time, uid);
    expect(r.tickets.map((t) => [t.kind, t.lines[0]?.kind])).toEqual([
      ["KOT", "food"],
      ["BOT", "drink"],
    ]);
  });
  it("deducts recipe ingredient ml", () => {
    const cocktail = {
      ...liquor,
      id: "cocktail",
      unit: "glass",
      stock: 20,
      bottles: undefined,
      variants: [{ label: "glass", price: 250, ml: 0 }],
      recipe: [{ id: "liquor", amount: 60 }],
    };
    const s = setup();
    s.catalog.items.push(cocktail);
    const r = applyCommand(add(s, "cocktail"), settleCommand(), cashier, time, uid);
    expect(r.snapshot.catalog.items.find((i) => i.id === "liquor")!.bottles!.open!.remaining).toBe(
      940,
    );
  });
  it("does not return a served peg to a sealed bottle on privileged cancellation", () => {
    const s = applyCommand(
      add(),
      { type: "send", revision: 0, table: "T1" },
      cashier,
      time,
      uid,
    ).snapshot;
    const c: Command = {
      type: "quantity",
      revision: 0,
      table: "T1",
      lineId: s.register.tables[1]!.lines[0]!.id,
      delta: -1,
    };
    expect(needsApproval(c, s)).toBe(true);
    expect(() => applyCommand(s, c, cashier, time, uid)).toThrow("approval");
    expect(
      applyCommand(s, c, admin, time, uid).snapshot.catalog.items[0]!.bottles!.open!.remaining,
    ).toBe(940);
  });
  it("requires manager or Admin for discounts and reprints", () => {
    const s = add();
    expect(() =>
      applyCommand(
        s,
        { type: "discount", revision: 0, table: "T1", amount: 10 },
        cashier,
        time,
        uid,
      ),
    ).toThrow("approval");
    expect(() =>
      applyCommand(
        s,
        { type: "print", revision: 0, table: "T1", kind: "Tax Invoice", reprint: true },
        cashier,
        time,
        uid,
      ),
    ).toThrow("approval");
  });
  it("retains remaining half after equal settlement", () => {
    const s = add();
    const r = applyCommand(
      s,
      {
        ...settleCommand(),
        type: "settle",
        mode: "Equally",
        ids: [],
        table: "T1",
        method: "UPI",
        tender: 0,
        cash: 0,
        customer: "",
        revision: 0,
      },
      cashier,
      time,
      uid,
    );
    expect(r.sale?.total).toBe(100);
    expect(r.snapshot.register.tables[1]!.started).toBe(time);
    expect(totals(r.snapshot.register.tables[1]!.lines).total).toBe(100);
    expect(r.snapshot.catalog.items[0]!.bottles!.open!.remaining).toBe(940);
  });
  it("requires cash tender and Khata name", () => {
    expect(() =>
      applyCommand(
        add(),
        {
          ...settleCommand(),
          type: "settle",
          method: "Cash",
          mode: "All",
          ids: [],
          table: "T1",
          tender: 0,
          cash: 0,
          customer: "",
          revision: 0,
        },
        cashier,
        time,
        uid,
      ),
    ).toThrow("Cash tender");
    expect(() =>
      applyCommand(
        add(),
        {
          ...settleCommand(),
          type: "settle",
          method: "Credit",
          mode: "All",
          ids: [],
          table: "T1",
          tender: 0,
          cash: 0,
          customer: "",
          revision: 0,
        },
        cashier,
        time,
        uid,
      ),
    ).toThrow("Customer name");
  });
  it("rejects insufficient stock without mutating input", () => {
    const s = add();
    s.catalog.items[0]!.bottles!.sealed["1000"] = 0;
    expect(() => applyCommand(s, settleCommand(), cashier, time, uid)).toThrow("Insufficient");
    expect(s.catalog.items[0]!.bottles!.sealed["1000"]).toBe(0);
  });
  it("transfers and empties source while retaining fixed layout", () => {
    const r = applyCommand(
      add(),
      { type: "transfer", revision: 0, table: "T1", target: "T2", merge: false },
      cashier,
      time,
      uid,
    );
    expect(r.snapshot.register.tables.filter((t) => t.id !== "PARCEL")).toHaveLength(13);
    expect(r.snapshot.register.tables[1]!.lines).toHaveLength(0);
    expect(r.snapshot.register.tables[2]!.lines).toHaveLength(1);
  });
  it("happy hour supports midnight", () => {
    const s = makeState().settings;
    s.happyStart = "22:00";
    s.happyEnd = "02:00";
    s.happyDiscount = 20;
    expect(rate(100, "Tables", s, new Date("2026-01-01T01:00:00+05:30"))).toBe(80);
    expect(rate(100, "Tables", s, new Date("2026-01-01T03:00:00+05:30"))).toBe(100);
  });
  it("blind close uses server expected cash and resets float", () => {
    const s = setup();
    s.catalog.settings.float = 100;
    const r = applyCommand(s, { type: "close", revision: 0, actual: 175 }, admin, time, uid, 200);
    expect(r.snapshot.register.closes[0]).toMatchObject({ expected: 200, actual: 175 });
    expect(r.snapshot.catalog.settings.float).toBe(0);
  });
});
describe("Admin catalog integrity", () => {
  it("renames a category and its items together", () => {
    const s = setup();
    const r = applyCommand(
      s,
      { type: "category", revision: 0, name: "Kitchen", previous: "Food", remove: false },
      admin,
      time,
      uid,
    );
    expect(r.snapshot.catalog.categories).toContain("Kitchen");
    expect(r.snapshot.catalog.items.find((i) => i.id === "food")!.category).toBe("Kitchen");
  });
  it("rejects liquor measures with no millilitre deduction", () => {
    const invalid = { ...liquor, variants: [{ label: "60 ml", price: 200, ml: 0 }] };
    expect(() =>
      applyCommand(setup(), { type: "saveItem", revision: 0, item: invalid }, admin, time, uid),
    ).toThrow("ml deduction");
  });
  it("keeps a closed day from accepting further payments", () => {
    const s = add();
    s.register.closes = [{ time, expected: 0, actual: 0 }];
    expect(() => applyCommand(s, settleCommand(), cashier, time, uid)).toThrow(
      "Today has been closed",
    );
  });
});
