import { beforeEach, describe, expect, it, vi } from "vitest";
import { scryptSync } from "node:crypto";
import { applyCommand, emptySnapshot, type Command } from "../lib/register-model";
const fake = vi.hoisted(() => ({
  role: "admin",
  pinHash: "",
  attemptsAllowed: true,
  writes: 0,
  passwordCalls: 0,
  state: null as unknown,
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      signInWithPassword: async () => {
        fake.passwordCalls++;
        return { data: { user: null }, error: { message: "No password supplied" } };
      },
    },
  }),
}));
vi.mock("../integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const q = {
        select: () => q,
        eq: () => q,
        single: async () => ({ data: fake.state, error: null }),
        maybeSingle: async () => ({
          data: fake.pinHash ? { pin_hash: fake.pinHash } : null,
          error: null,
        }),
        delete: () => q,
        in: async () => ({ error: null }),
      };
      return q;
    },
    rpc: async (name: string) => {
      if (name === "pos_commit") {
        fake.writes++;
        return { data: 1, error: null };
      }
      return { data: name === "pos_take_attempt" ? fake.attemptsAllowed : {}, error: null };
    },
  },
}));
import { execute } from "../lib/register.server";
const id = "11111111-1111-4111-8111-111111111111";
const client = {
  auth: {
    getUser: async () => ({ data: { user: { id, email: "staff@example.test" } }, error: null }),
  },
  from: () => {
    const q = {
      select: () => q,
      eq: () => q,
      single: async () => ({ data: { display_name: "Test Staff" }, error: null }),
      maybeSingle: async () => ({ data: { role: fake.role, enabled: true }, error: null }),
    };
    return q;
  },
  rpc: async () => ({ data: fake.role === "admin", error: null }),
} as unknown as Parameters<typeof execute>[0];
beforeEach(() => {
  fake.role = "admin";
  fake.pinHash = "test-salt:" + scryptSync("1234", "test-salt", 64).toString("hex");
  fake.attemptsAllowed = true;
  fake.writes = 0;
  fake.passwordCalls = 0;
  fake.state = emptySnapshot();
});
describe("PIN-only register opening", () => {
  it.each(["manager", "cashier", "captain"])(
    "%s cannot submit membership or stock edits directly",
    async (role) => {
      fake.role = role;
      const commands: Command[] = [
        {
          type: "saveMember",
          revision: 0,
          member: {
            id: "member",
            number: "M1",
            name: "Member",
            kind: "percentage",
            value: 10,
            rates: [],
          },
        },
        { type: "deleteMember", revision: 0, id: "member" },
        {
          type: "stockCounts",
          revision: 0,
          changes: [{ kind: "units", id: "food", before: 0, stock: 1 }],
        },
      ];
      for (const c of commands)
        await expect(execute(client, id, c)).rejects.toThrow("Only designated Admin");
      expect(fake.writes).toBe(0);
    },
  );
  for (const role of ["admin", "manager", "cashier"]) {
    it.each(["Opened Counter", "Manual Drawer Open"] as const)(
      `${role} uses only a verified PIN for %s`,
      async (action) => {
        fake.role = role;
        const result = await execute(client, id, {
          type: "counter",
          action,
          revision: 0,
          pin: "1234",
        });
        expect(result.counterAction).toBe(action);
        expect(fake.passwordCalls).toBe(0);
        expect(fake.writes).toBe(1);
        if (action === "Opened Counter") expect(result.snapshot.register.counterOwner).toBe(id);
        else expect(result.pulse).toBe(true);
      },
    );
  }
  it.each(["9999", "", "123"])(
    "rejects incorrect or incomplete PIN %s without a write",
    async (pin) => {
      await expect(
        execute(client, id, { type: "counter", action: "Opened Counter", revision: 0, pin }),
      ).rejects.toThrow(/PIN/);
      expect(fake.writes).toBe(0);
    },
  );
  it("requires Admins to have a configured PIN", async () => {
    fake.pinHash = "";
    await expect(
      execute(client, id, {
        type: "counter",
        action: "Manual Drawer Open",
        revision: 0,
        pin: "1234",
      }),
    ).rejects.toThrow("set your Counter PIN");
    expect(fake.writes).toBe(0);
  });
  it("retains PIN attempt limits", async () => {
    fake.attemptsAllowed = false;
    await expect(
      execute(client, id, { type: "counter", action: "Opened Counter", revision: 0, pin: "1234" }),
    ).rejects.toThrow("Too many");
    expect(fake.writes).toBe(0);
  });
  it("uses a PIN instead of password approval for cash movements", async () => {
    const command = {
      type: "cash",
      revision: 0,
      amount: 100,
      note: "Opening",
      kind: "Pay in",
      pin: "1234",
    } as Command;
    const result = await execute(client, id, command);
    expect(result.snapshot.register.cash[0]?.amount).toBe(100);
    expect(fake.passwordCalls).toBe(0);
    expect(fake.writes).toBe(1);
  });
});

describe("Counter recovery and role restrictions", () => {
  it("Admin takeover preserves the counter bill and records the prior operator", async () => {
    const state = emptySnapshot();
    state.register.counterOwner = "previous-operator";
    const counter = state.register.tables.find((t) => t.id === "COUNTER")!;
    counter.guest = "Existing customer";
    counter.started = 123;
    counter.lines = [
      {
        id: "existing-line",
        itemId: "existing-food",
        name: "Existing order",
        kind: "food",
        qty: 2,
        price: 100,
        unit: "plate",
        ml: 0,
        tax: 0,
        inclusive: false,
        sent: 2,
        note: "Keep this bill",
        recipe: [],
      },
    ];
    fake.state = state;
    const result = await execute(client, id, {
      type: "counter",
      action: "Take Over Counter",
      revision: 0,
      pin: "1234",
    });
    expect(result.snapshot.register.counterOwner).toBe(id);
    expect(result.snapshot.register.tables.find((t) => t.id === "COUNTER")).toEqual(counter);
    expect(result.action).toContain("previous-operator");
    expect(fake.passwordCalls).toBe(0);
  });
  it("a password cannot substitute for a missing daily approval PIN", async () => {
    await expect(
      execute(client, id, {
        type: "cash",
        revision: 0,
        amount: 100,
        kind: "Pay in",
        note: "Test",
        password: "a-long-test-password",
      }),
    ).rejects.toThrow("four-digit");
    expect(fake.writes).toBe(0);
    expect(fake.passwordCalls).toBe(0);
  });
  it.each(["cashier", "manager"])(
    "%s cannot take over another staff member's counter",
    async (role) => {
      fake.role = role;
      await expect(
        execute(client, id, {
          type: "counter",
          action: "Take Over Counter",
          revision: 0,
          pin: "1234",
        }),
      ).rejects.toThrow("Only Admin");
      expect(fake.writes).toBe(0);
    },
  );
  it("counter closing uses the operator PIN without a password", async () => {
    const state = emptySnapshot();
    state.register.counterOwner = id;
    fake.state = state;
    const result = await execute(client, id, {
      type: "counter",
      action: "Closed Counter",
      revision: 0,
      pin: "1234",
    });
    expect(result.snapshot.register.counterOwner).toBeNull();
    expect(fake.passwordCalls).toBe(0);
  });
  it("a Cashier PIN cannot approve a discount", async () => {
    fake.role = "cashier";
    await expect(
      execute(client, id, { type: "discount", table: "T1", amount: 10, revision: 0, pin: "1234" }),
    ).rejects.toThrow("Manager or Admin");
    expect(fake.writes).toBe(0);
  });
  it("Admin discounts verify the PIN without an account password", async () => {
    const result = await execute(client, id, {
      type: "discount",
      table: "T1",
      amount: 10,
      revision: 0,
      pin: "1234",
    });
    expect(result.snapshot.register.tables.find((t) => t.id === "T1")?.discount).toBe(10);
    expect(fake.passwordCalls).toBe(0);
  });
  it("day close verifies the PIN without an account password", async () => {
    const result = await execute(client, id, {
      type: "close",
      actual: 0,
      revision: 0,
      pin: "1234",
    });
    expect(result.snapshot.register.closes).toHaveLength(1);
    expect(fake.passwordCalls).toBe(0);
  });
  it("counter takeover cannot bypass pure-model Admin enforcement", () => {
    expect(() =>
      applyCommand(
        emptySnapshot(),
        { type: "counter", action: "Take Over Counter", revision: 0, pin: "1234" },
        { id, name: "Cashier", email: "test@example.test", role: "cashier", isAdmin: false },
        Date.now(),
        () => "id",
      ),
    ).toThrow("Only Admin");
  });
});
