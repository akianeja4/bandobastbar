import { describe, it, expect } from "vitest";
import {
  applyCommand,
  commandSchema,
  emptySnapshot,
  type Actor,
  type Command,
} from "../lib/register-model";
import { memberBill, localMemberReport, type Member } from "../lib/membership";
import { replay } from "../lib/offline-model";
import type { Line } from "../lib/pos";
const admin: Actor = {
  id: "admin",
  name: "Owner",
  email: "owner@example.test",
  role: "admin",
  isAdmin: true,
};
const member: Member = {
  id: "member",
  number: "M100",
  name: "Test member",
  kind: "percentage",
  value: 10,
  rates: [],
};
const line: Line = {
  id: "line",
  itemId: "food",
  name: "Food",
  kind: "food",
  qty: 1,
  price: 1000,
  tax: 10,
  inclusive: false,
  unit: "plate",
  ml: 0,
  sent: 1,
  note: "",
  recipe: [],
};
const time = Date.UTC(2026, 11, 27, 10);
function setup() {
  const s = emptySnapshot();
  s.catalog.members = [member];
  const t = s.register.tables.find((t) => t.id === "T1")!;
  t.lines = [{ ...line }];
  t.discount = 20;
  return s;
}
const select: Command = { type: "selectMember", revision: 0, table: "T1", id: "member" };
describe("Membership benefits and access", () => {
  it("keeps inclusive taxes inside the discounted price", () => {
    const b = memberBill([{ ...line, price: 1100, inclusive: true }], 20, member);
    expect(b.total).toBe(792);
    expect(b.tax).toBe(72);
    expect(b.discount).toBe(308);
  });
  it("aggregates today's historical members even after directory removal", () => {
    const sale = {
      id: "sale",
      table: "Table 1",
      time,
      lines: [line],
      total: 792,
      tax: 72,
      discount: 280,
      member,
      memberDiscount: 100,
      customer: "",
      payments: [{ method: "UPI", amount: 792 }],
    };
    expect(
      localMemberReport(
        [sale, { ...sale, id: "second" }, { ...sale, time: time - 86400000 }],
        time,
      ),
    ).toEqual([
      { member_number: "M100", member_name: "Test member", bills: 2, total: 1584, discount: 200 },
    ]);
  });
  it("combines member percentage first and manual percentage on the remainder with recomputed tax", () => {
    const b = memberBill([line], 20, member);
    expect(b.subtotal).toBe(1000);
    expect(b.memberDiscount).toBe(100);
    expect(b.discount).toBe(280);
    expect(b.tax).toBe(72);
    expect(b.total).toBe(792);
  });
  it("combines flat benefit and manual percentage without negative totals", () => {
    const b = memberBill([line], 20, { ...member, kind: "flat", value: 100 });
    expect(b.memberDiscount).toBe(100);
    expect(b.discount).toBe(280);
    expect(b.total).toBe(792);
    expect(memberBill([line], 20, { ...member, kind: "flat", value: 2000 }).total).toBe(0);
  });
  it("applies only exact member rates, combining with manual discount", () => {
    const b = memberBill([line, { ...line, id: "other", unit: "Half" }], 20, {
      ...member,
      kind: "rates",
      rates: [{ itemId: "food", unit: "plate", price: 800 }],
    });
    expect(b.subtotal).toBe(2000);
    expect(b.memberDiscount).toBe(200);
    expect(b.discount).toBe(560);
    expect(b.total).toBe(1584);
  });
  it.each(["cashier", "manager", "captain"] as const)(
    "lets %s look up members but not change the directory",
    (role) => {
      const staff = { ...admin, role, isAdmin: false };
      expect(
        applyCommand(setup(), select, staff, time, () => "id").snapshot.register.tables.find(
          (t) => t.id === "T1",
        )!.member?.number,
      ).toBe("M100");
      for (const c of [
        { type: "saveMember", revision: 0, member },
        { type: "deleteMember", revision: 0, id: member.id },
      ] as Command[])
        expect(() => applyCommand(setup(), c, staff, time, () => "id")).toThrow(
          "Only designated Admin",
        );
    },
  );
  it("enforces unique member numbers and percentage limits", () => {
    expect(() =>
      applyCommand(
        setup(),
        { type: "saveMember", revision: 0, member: { ...member, id: "other", number: "m100" } },
        admin,
        time,
        () => "id",
      ),
    ).toThrow("already in use");
    expect(
      commandSchema.safeParse({
        type: "saveMember",
        revision: 0,
        member: { ...member, value: 101 },
      }).success,
    ).toBe(false);
  });
  it("snapshots selected benefits, preserves manual discount, saves sale and clears paid membership", () => {
    const s = applyCommand(setup(), select, admin, time, () => "id").snapshot;
    s.catalog.members = [];
    const r = applyCommand(
      s,
      {
        type: "settle",
        revision: 0,
        table: "T1",
        mode: "All",
        ids: [],
        method: "UPI",
        tender: 0,
        cash: 0,
        customer: "",
      },
      admin,
      time,
      () => "id",
    );
    expect(r.sale?.member?.name).toBe("Test member");
    expect(r.sale?.memberDiscount).toBe(100);
    expect(r.sale?.total).toBe(792);
    expect(r.tickets[0]?.member?.number).toBe("M100");
    expect(r.snapshot.register.tables.find((t) => t.id === "T1")?.member).toBeUndefined();
  });
  it("allocates a flat discount across split payments without granting it twice", () => {
    const s = setup();
    s.catalog.members = [{ ...member, kind: "flat", value: 100 }];
    const selected = applyCommand(s, select, admin, time, () => "id").snapshot;
    const payment: Command = {
      type: "settle",
      revision: 0,
      table: "T1",
      mode: "Equally",
      ids: [],
      method: "UPI",
      tender: 0,
      cash: 0,
      customer: "",
    };
    const first = applyCommand(selected, payment, admin, time, () => "first");
    expect(first.sale?.total).toBe(396);
    const second = applyCommand(
      first.snapshot,
      { ...payment, mode: "All" },
      admin,
      time,
      () => "second",
    );
    expect(second.sale?.total).toBe(396);
    expect((first.sale?.memberDiscount ?? 0) + (second.sale?.memberDiscount ?? 0)).toBe(100);
  });
  it("supports prepared offline directory updates and lookup through signed replay", () => {
    const s = replay(
      emptySnapshot(),
      { type: "saveMember", revision: 0, member },
      admin,
      time,
      [],
    ).snapshot;
    const r = replay(
      s,
      { ...select, revision: 1 },
      { ...admin, role: "cashier", isAdmin: false },
      time,
      [],
    );
    expect(r.snapshot.register.tables.find((t) => t.id === "T1")?.member?.number).toBe("M100");
  });
});
