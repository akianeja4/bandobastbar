import { describe, it, expect, beforeEach, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { emptySnapshot, type Actor } from "../lib/register-model";
import { canonical, type DeviceEvent, type Lease } from "../lib/offline-model";
const fake = vi.hoisted(() => ({
  actor: null as any,
  lease: null as any,
  state: null as any,
  events: new Map<string, any>(),
  role: "admin",
  calls: 0,
}));
vi.mock("../lib/register.server", () => ({
  actor: async () => fake.actor,
  verifyPassword: async () => {},
  verifyPin: async () => {},
}));
vi.mock("../integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      let id = "";
      let insert: any = null;
      const q: any = {
        select: () => q,
        eq: (_k: string, v: string) => {
          id = v;
          return q;
        },
        single: async () => ({ data: fake.state, error: null }),
        maybeSingle: async () => ({
          data:
            table === "pos_sync_events"
              ? (fake.events.get(id) ?? null)
              : table === "pos_device_leases"
                ? fake.lease
                : table === "pos_staff_roles"
                  ? { role: fake.role, enabled: true }
                  : table === "owner_reservations"
                    ? { email: fake.actor.email }
                    : null,
          error: null,
        }),
        insert: (v: any) => {
          insert = v;
          return {
            then: (resolve: any) => {
              fake.events.set(v.event_id, v);
              resolve({ error: null });
            },
          };
        },
      };
      return q;
    },
    auth: {
      admin: {
        getUserById: async () => ({
          data: { user: { email_confirmed_at: new Date().toISOString() } },
          error: null,
        }),
      },
    },
    rpc: async (name: string, args: any) => {
      fake.calls++;
      const e = args._event;
      fake.events.set(e.event_id, {
        event_id: e.event_id,
        user_id: e.user_id,
        status: "synced",
        reason: null,
        revision: fake.state.revision + (name === "pos_commit_device_event" ? 1 : 0),
        event: e,
      });
      if (name === "pos_commit_device_event")
        fake.state = {
          revision: fake.state.revision + 1,
          catalog: args._catalog,
          register: args._register,
        };
      return { data: fake.state.revision, error: null };
    },
  },
}));
import { sync, deviceAccess, prepare } from "../lib/offline.server";
let privateKey: CryptoKey;
const a: Actor = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "test@example.test",
  name: "Test Owner",
  role: "admin",
  isAdmin: true,
};
beforeEach(async () => {
  vi.stubGlobal("crypto", webcrypto);
  fake.actor = a;
  fake.state = emptySnapshot();
  fake.events.clear();
  fake.role = "admin";
  fake.calls = 0;
  const keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, [
    "sign",
    "verify",
  ]);
  privateKey = keys.privateKey;
  fake.lease = {
    id: "22222222-2222-4222-8222-222222222222",
    user_id: a.id,
    actor: a,
    public_key: await crypto.subtle.exportKey("jwk", keys.publicKey),
    issued_at: new Date(Date.now() - 1000).toISOString(),
    expires_at: new Date(Date.now() + 86399000).toISOString(),
    pin_verified: true,
    revoked: false,
  };
});
async function event(type = "counter"): Promise<DeviceEvent> {
  const unsigned = {
    event_id: crypto.randomUUID(),
    lease_id: fake.lease.id,
    user_id: a.id,
    user_email: a.email,
    role: a.role,
    action_type: type === "login" ? "Login" : type === "discount" ? "discount" : "Opened Counter",
    device_timestamp: new Date().toISOString(),
    previous_hash: "",
    payload: {
      command:
        type === "login"
          ? { type: "note" as const, revision: 0, table: "T1", note: "", guest: false }
          : type === "discount"
            ? { type: "discount" as const, revision: 0, table: "T1", amount: 10 }
            : { type: "counter" as const, revision: 0, action: "Opened Counter" as const, pin: "" },
      ids: [],
    },
  };
  const sig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    new TextEncoder().encode(canonical(unsigned)),
  );
  return { ...unsigned, signature: Buffer.from(sig).toString("base64") };
}
describe("Verified Cloud replay", () => {
  it("does not issue new offline leases", async () => {
    await expect(
      prepare({} as any, a.id, {
        password: "a-long-test-password",
        publicKey: { kty: "EC", crv: "P-256" },
      }),
    ).rejects.toThrow("Offline device preparation is disabled");
  });
  it("rejects daily PIN approvals without a PIN-verified lease", async () => {
    fake.lease.pin_verified = false;
    expect((await sync({} as any, a.id, await event("discount"))).status).toBe("rejected");
    expect(fake.calls).toBe(0);
  });
  it("invalidates revoked or stale-role device access on online verification", async () => {
    expect((await deviceAccess({} as any, a.id, fake.lease.id)).leaseValid).toBe(true);
    fake.lease.revoked = true;
    expect((await deviceAccess({} as any, a.id, fake.lease.id)).leaseValid).toBe(false);
    fake.lease.revoked = false;
    fake.actor = { ...a, role: "cashier", isAdmin: false };
    expect((await deviceAccess({} as any, a.id, fake.lease.id)).leaseValid).toBe(false);
  });
  it("never accepts another staff member's prepared access", async () => {
    fake.lease.user_id = "33333333-3333-4333-8333-333333333333";
    expect((await deviceAccess({} as any, a.id, fake.lease.id)).leaseValid).toBe(false);
  });
  it("applies a valid signed command once and returns the same receipt on retry", async () => {
    const e = await event();
    const first = await sync({} as any, a.id, e);
    const second = await sync({} as any, a.id, e);
    expect(first.status).toBe("synced");
    expect(second.status).toBe("synced");
    expect(fake.calls).toBe(1);
    expect(fake.state.register.counterOwner).toBe(a.id);
    expect(fake.state.revision).toBe(1);
  });
  it("records signed offline login without changing inventory or till revision", async () => {
    const e = await event("login");
    expect((await sync({} as any, a.id, e)).status).toBe("synced");
    expect(fake.state.revision).toBe(0);
    expect(fake.state.register.counterOwner).toBeNull();
  });
  it("rejects Admin counter opening without a PIN-verified device lease", async () => {
    fake.lease.pin_verified = false;
    expect((await sync({} as any, a.id, await event())).status).toBe("rejected");
    expect(fake.calls).toBe(0);
    expect(fake.state.register.counterOwner).toBeNull();
  });
  it("rejects altered payload signatures before any Cloud write", async () => {
    const e = await event();
    e.payload.command.revision = 9;
    await expect(sync({} as any, a.id, e)).rejects.toThrow("signature did not match");
    expect(fake.events.size).toBe(0);
    expect(fake.calls).toBe(0);
  });
  it("flags competing revisions without overwriting live stock or orders", async () => {
    const e = await event();
    fake.state.revision = 2;
    expect((await sync({} as any, a.id, e)).status).toBe("conflict");
    expect(fake.state.revision).toBe(2);
    expect(fake.state.register.counterOwner).toBeNull();
    expect(fake.calls).toBe(0);
  });
  it("rejects staff role changes even when a device has an old Admin lease", async () => {
    const e = await event();
    fake.role = "pending";
    expect((await sync({} as any, a.id, e)).status).toBe("rejected");
    expect(fake.calls).toBe(0);
  });
  it("rejects revoked device verification before replay", async () => {
    const e = await event();
    fake.lease.revoked = true;
    expect((await sync({} as any, a.id, e)).status).toBe("rejected");
    expect(fake.calls).toBe(0);
  });
});
