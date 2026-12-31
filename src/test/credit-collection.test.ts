import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../integrations/supabase/types";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc } }));
import { collect } from "../lib/register.server";

function client(role: string) {
  return {
    auth: {
      getUser: async () => ({
        data: { user: { id: "staff", email: "staff@example.test" } },
        error: null,
      }),
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: { display_name: "Test staff" }, error: null }),
          maybeSingle: async () => ({
            data: table === "pos_staff_roles" ? { role, enabled: true } : null,
            error: null,
          }),
        }),
      }),
    }),
    rpc: async () => ({ data: role === "admin", error: null }),
  } as unknown as SupabaseClient<Database>;
}

beforeEach(() => rpc.mockReset().mockResolvedValue({ error: null }));
describe("Credit collection", () => {
  it.each(["Cash", "UPI"] as const)(
    "records %s against the existing bill with the verified staff identity",
    async (method) => {
      await expect(collect(client("cashier"), "staff", "existing-credit", method)).resolves.toEqual(
        { ok: true, method },
      );
      expect(rpc).toHaveBeenCalledExactlyOnceWith("pos_collect_due", {
        _id: "existing-credit",
        _user_id: "staff",
        _name: "Test staff",
        _role: "cashier",
        _method: method,
      });
    },
  );
  it("keeps older UPI calls compatible", async () => {
    await collect(client("manager"), "staff", "credit");
    expect(rpc.mock.calls[0]?.[1]._method).toBe("UPI");
  });
  it.each(["captain", "pending"])("blocks %s from collecting cash", async (role) => {
    await expect(collect(client(role), "staff", "credit", "Cash")).rejects.toThrow(
      "Cashier access required",
    );
    expect(rpc).not.toHaveBeenCalled();
  });
  it("does not report success when the locked bill is already collected", async () => {
    rpc.mockResolvedValue({ error: { message: "No outstanding credit found" } });
    await expect(collect(client("cashier"), "staff", "credit", "Cash")).rejects.toThrow(
      "may already be settled",
    );
  });
});
