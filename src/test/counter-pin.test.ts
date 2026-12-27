import { beforeEach, describe, expect, it, vi } from "vitest";
import { scryptSync } from "node:crypto";
import { emptySnapshot, type Command } from "../lib/register-model";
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
  it("does not allow a PIN to replace approval for cash movements", async () => {
    const command = {
      type: "cash",
      revision: 0,
      amount: 100,
      note: "Opening",
      kind: "Pay in",
    } as Command;
    await expect(execute(client, id, command)).rejects.toThrow("account password");
    expect(fake.writes).toBe(0);
  });
});
