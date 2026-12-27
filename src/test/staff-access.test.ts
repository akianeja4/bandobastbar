import { beforeEach, describe, expect, it, vi } from "vitest";
const fake = vi.hoisted(() => ({
  role: "admin",
  designated: true,
  confirmed: true,
  passwordOk: true,
  rpcError: null as { message: string } | null,
  writes: [] as { name: string; args: Record<string, unknown> }[],
}));
const ownerId = "11111111-1111-4111-8111-111111111111";
const targetId = "22222222-2222-4222-8222-222222222222";
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      signInWithPassword: async () => ({
        data: { user: { id: "11111111-1111-4111-8111-111111111111" } },
        error: fake.passwordOk ? null : { message: "Invalid login credentials" },
      }),
    },
  }),
}));
vi.mock("../integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    auth: {
      admin: {
        getUserById: async () => ({
          data: {
            user: {
              id: "22222222-2222-4222-8222-222222222222",
              email: "staff@example.test",
              email_confirmed_at: fake.confirmed ? "2026-12-27T00:00:00Z" : null,
            },
          },
          error: null,
        }),
      },
    },
    from: () => {
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({
          data: fake.designated ? { email: "staff@example.test" } : null,
          error: null,
        }),
      };
      return q;
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      fake.writes.push({ name, args });
      return { error: fake.rpcError };
    },
  },
}));
import { changeStaff } from "../lib/register.server";
const client = {
  auth: {
    getUser: async () => ({
      data: { user: { id: ownerId, email: "owner@example.test" } },
      error: null,
    }),
  },
  from: (table: string) => {
    const q = {
      select: () => q,
      eq: () => q,
      single: async () => ({ data: { display_name: "Owner" }, error: null }),
      maybeSingle: async () => ({
        data: table === "pos_staff_roles" ? { role: fake.role, enabled: true } : null,
        error: null,
      }),
    };
    return q;
  },
  rpc: async () => ({ data: fake.role === "admin", error: null }),
} as unknown as Parameters<typeof changeStaff>[0];
const request = { userId: targetId, role: "cashier", password: "a-long-test-password" };
beforeEach(() => {
  fake.role = "admin";
  fake.designated = true;
  fake.confirmed = true;
  fake.passwordOk = true;
  fake.rpcError = null;
  fake.writes.length = 0;
});
describe("Protected staff updates", () => {
  it("uses the dedicated update RPC on repeated role changes", async () => {
    await expect(changeStaff(client, ownerId, request)).resolves.toMatchObject({
      userId: targetId,
      role: "cashier",
    });
    await changeStaff(client, ownerId, { ...request, role: "manager" });
    expect(fake.writes.map((w) => [w.name, w.args["_role"]])).toEqual([
      ["pos_change_staff", "cashier"],
      ["pos_change_staff", "manager"],
    ]);
  });
  it("returns the actual database failure, not a generic update message", async () => {
    fake.rpcError = { message: "Confirmed staff account required" };
    await expect(changeStaff(client, ownerId, request)).rejects.toThrow(
      "Confirmed staff account required",
    );
  });
  it("requires Admin access before any write", async () => {
    fake.role = "cashier";
    await expect(changeStaff(client, ownerId, request)).rejects.toThrow("Designated Admin access");
    expect(fake.writes).toEqual([]);
  });
  it("requires password approval before any write", async () => {
    fake.passwordOk = false;
    await expect(changeStaff(client, ownerId, request)).rejects.toThrow(
      "Account verification failed",
    );
    expect(fake.writes).toEqual([]);
  });
  it("refuses Admin assignment to undesignated accounts", async () => {
    fake.designated = false;
    await expect(changeStaff(client, ownerId, { ...request, role: "admin" })).rejects.toThrow(
      "Only designated Admin emails",
    );
    expect(fake.writes).toEqual([]);
  });
  it("refuses self-demotion", async () => {
    await expect(changeStaff(client, ownerId, { ...request, userId: ownerId })).rejects.toThrow(
      "cannot revoke your own Admin",
    );
    expect(fake.writes).toEqual([]);
  });
  it("requires staff confirmation", async () => {
    fake.confirmed = false;
    await expect(changeStaff(client, ownerId, request)).rejects.toThrow("confirm their account");
    expect(fake.writes).toEqual([]);
  });
});
