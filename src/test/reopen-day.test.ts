import { expect, it } from "vitest";
import { applyCommand } from "../lib/register-model";

const actor = { id: "a", name: "A", role: "Admin", isAdmin: true } as never;
const state = (close: object) =>
  ({
    revision: 0,
    catalog: { items: [], settings: { float: 0 } },
    register: { tables: [], audit: [], cash: [], day: "", closes: [close] },
  }) as never;
const reopen = { revision: 0, type: "reopenDay" as const, float: 500, reason: "mistake" };
const time = Date.parse("2026-12-31T18:00:00+05:30");

it("restores what the close cleared, or takes the float for older closes", () => {
  const restore = { float: 3000, cash: [{ time, amount: -100, note: "ice" }], day: "2026-12-31" };
  const saved = applyCommand(
    state({ time, expected: 1, actual: 1, restore }),
    reopen,
    actor,
    time,
    () => "x",
  );
  expect(saved.snapshot.catalog.settings.float).toBe(3000);
  expect(saved.snapshot.register.cash).toHaveLength(1);
  expect(saved.snapshot.register.closes).toHaveLength(0);
  const old = applyCommand(state({ time, expected: 1, actual: 1 }), reopen, actor, time, () => "x");
  expect(old.snapshot.catalog.settings.float).toBe(500);
});
