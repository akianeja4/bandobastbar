import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import {
  applyCommand,
  commandSchema,
  emptySnapshot,
  type Actor,
  type Command,
} from "../lib/register-model";
import { newBottleStock, emptyCounts } from "../lib/bottle-stock";
import { replay } from "../lib/offline-model";
import { QuickStock } from "../components/pos/quick-stock";
import type { Item } from "../lib/pos";
const admin: Actor = {
  id: "admin",
  name: "Admin",
  email: "admin@example.test",
  role: "admin",
  isAdmin: true,
};
const item = (): Item => ({
  id: "bar",
  name: "Test whisky",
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
  variants: [{ label: "60ml peg", price: 100, ml: 60 }],
  bottles: {
    ...newBottleStock(),
    sealed: { ...emptyCounts(), "90": 3 },
    open: { size: 2000, remaining: 840 },
    opened: { "1000": 300 },
  },
});
function setup() {
  const s = emptySnapshot();
  s.catalog.items = [
    item(),
    { ...item(), id: "food", name: "Food", unit: "plate", bottles: undefined, stock: 8 },
  ];
  return s;
}
function command(): Extract<Command, { type: "stockCounts" }> {
  return {
    type: "stockCounts",
    revision: 0,
    changes: [
      {
        kind: "bottles",
        id: "bar",
        before: { ...item().bottles!.sealed },
        sealed: { ...item().bottles!.sealed, "90": 5 },
      },
      { kind: "units", id: "food", before: 8, stock: 10 },
    ],
  };
}
const time = Date.UTC(2026, 11, 27, 10);
describe("Inline stock updates", () => {
  it("saves all counts atomically, keeps pouring balances and records old/new movements", () => {
    const r = applyCommand(setup(), command(), admin, time, () => "id");
    const b = r.snapshot.catalog.items[0]!.bottles!;
    expect(b.sealed["90"]).toBe(5);
    expect(b.open).toEqual({ size: 2000, remaining: 840 });
    expect(b.legacy?.openMl).toBe(300);
    expect(b.daily!.opening["90"]).toBe(3);
    expect(b.daily!.adjustments["90"]).toBe(2);
    expect(b.daily!.sold["90"]).toBe(0);
    expect(r.snapshot.catalog.items[1]!.stock).toBe(10);
    expect(r.action).toContain("Test whisky 90ml: 3 → 5 btl");
    expect(r.action).toContain("Food: 8 → 10 plate");
  });
  it.each(["cashier", "manager", "captain"] as const)("refuses %s stock editing", (role) =>
    expect(() =>
      applyCommand(setup(), command(), { ...admin, role, isAdmin: false }, time, () => "id"),
    ).toThrow("Only designated Admin"),
  );
  it("rejects stale counts without partially changing the input snapshot", () => {
    const s = setup();
    s.catalog.items[1]!.stock = 9;
    expect(() => applyCommand(s, command(), admin, time, () => "id")).toThrow("stock changed");
    expect(s.catalog.items[0]!.bottles!.sealed["90"]).toBe(3);
  });
  it("rejects invalid, duplicate and missing item updates", () => {
    const c = command();
    c.changes[0] = {
      kind: "bottles",
      id: "bar",
      before: emptyCounts(),
      sealed: { ...emptyCounts(), "90": 0.5 },
    };
    expect(commandSchema.safeParse(c).success).toBe(false);
    expect(() =>
      applyCommand(
        setup(),
        { ...command(), changes: [command().changes[0]!, command().changes[0]!] },
        admin,
        time,
        () => "id",
      ),
    ).toThrow("only once");
    expect(() =>
      applyCommand(
        setup(),
        { ...command(), changes: [{ kind: "units", id: "missing", before: 0, stock: 1 }] },
        admin,
        time,
        () => "id",
      ),
    ).toThrow("removed");
  });
  it("replays the same adjustment with protected roles and daily reconciliation", () => {
    const r = replay(setup(), command(), admin, time, []);
    expect(r.snapshot.revision).toBe(1);
    expect(r.snapshot.catalog.items[0]!.bottles!.daily!.adjustments["90"]).toBe(2);
  });
  it("keeps invalid and failed edits until discarded, then saves valid counts", async () => {
    const save = vi.fn().mockRejectedValueOnce(Error("Till changed")).mockResolvedValueOnce({});
    render(
      <QuickStock
        items={[item()]}
        isAdmin
        busy={false}
        online
        search=""
        onSearch={() => {}}
        onEdit={() => {}}
        onSave={save}
        onOpen={vi.fn()}
        onOpenFull={() => {}}
      />,
    );
    const input = screen.getByRole("spinbutton", { name: "Test whisky 90ml stock" });
    fireEvent.change(input, { target: { value: "3.5" } });
    expect(screen.getByRole("button", { name: "Save Changes" })).toBeDisabled();
    fireEvent.change(input, { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    await screen.findByText(/Till changed/);
    expect(input).toHaveValue(5);
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save Changes" })).toBeDisabled(),
    );
    expect(save.mock.calls[1]![0][0].sealed["90"]).toBe(5);
  });
  it("keeps a measured open-bottle entry after failure and submits its size and pegs", async () => {
    const stock = item();
    stock.bottles!.sealed["750"] = 2;
    const open = vi
      .fn()
      .mockRejectedValueOnce(Error("Cloud save failed"))
      .mockResolvedValueOnce({});
    render(
      <QuickStock
        items={[stock]}
        isAdmin
        busy={false}
        online
        search=""
        onSearch={() => {}}
        onEdit={() => {}}
        onSave={vi.fn()}
        onOpen={open}
        onOpenFull={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "750ml", exact: true }));
    const input = screen.getByRole("spinbutton", { name: "Test whisky remaining pegs" });
    fireEvent.change(input, { target: { value: "12.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Add open bottle", exact: true }));
    await screen.findByText(/Cloud save failed/);
    expect(input).toHaveValue(12.5);
    fireEvent.click(screen.getByRole("button", { name: "Add open bottle", exact: true }));
    await waitFor(() => expect(open).toHaveBeenCalledTimes(2));
    expect(open.mock.calls[1]).toEqual(["bar", 750, 12.5]);
  });
});
