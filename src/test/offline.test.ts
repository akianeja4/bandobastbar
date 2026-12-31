import { describe, it, expect, beforeEach, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { indexedDB, IDBKeyRange } from "fake-indexeddb";
import { emptySnapshot, type Actor, type Command } from "../lib/register-model";
import {
  validLease,
  canonical,
  cleanCommand,
  replay,
  expectedCash,
  type Lease,
} from "../lib/offline-model";
import { newBottleStock } from "../lib/bottle-stock";
import {
  makeVerifier,
  matches,
  prepareCache,
  offlineLogin,
  offlineCommand,
  get,
  rawGet,
  put,
  entries,
  publicKey,
  invalidateOfflineAccess,
  currentPrepared,
} from "../lib/offline-store";
import { sampleSales, sampleExpected, sampleStock } from "../lib/sample-eod";
import { blockedOfflineHost } from "../lib/offline";
const a: Actor = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "offline@example.test",
  name: "Offline Test",
  role: "admin",
  isAdmin: true,
};
const time = Date.UTC(2026, 11, 26, 14);
function lease(): Lease {
  const now = Date.now();
  return {
    id: "22222222-2222-4222-8222-222222222222",
    actor: a,
    issuedAt: now - 1000,
    expiresAt: now + 86399000,
    pinVerified: true,
  };
}
function setup() {
  const s = emptySnapshot();
  s.catalog.items = [
    {
      id: "bar",
      name: "Test brand",
      category: "Bar",
      kind: "drink",
      unit: "ml",
      price: 200,
      tax: 0,
      inclusive: false,
      stock: 0,
      opening: 0,
      low: 0,
      variants: [{ label: "60ml", ml: 60, price: 200 }],
      recipe: [],
      bottles: {
        ...newBottleStock(),
        sealed: { "90": 0, "180": 0, "750": 0, "2000": 2 },
        source: 2000,
      },
    },
  ];
  return s;
}
beforeEach(async () => {
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("indexedDB", indexedDB);
  vi.stubGlobal("IDBKeyRange", IDBKeyRange);
  Object.defineProperty(navigator, "locks", {
    configurable: true,
    value: { request: async (_n: string, f: () => unknown) => f() },
  });
  for (const store of ["meta", "credentials", "events", "receipts"]) {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("bandobast-offline-v1", 1);
      request.onupgradeneeded = () => {
        for (const n of ["meta", "credentials", "events", "receipts"])
          request.result.createObjectStore(n);
      };
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(store, "readwrite");
        tx.objectStore(store).clear();
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
      };
      request.onerror = () => reject(request.error);
    });
  }
});
describe("Offline access and commands", () => {
  it("verifies daily approval PINs offline and removes them from queued commands", async () => {
    await prepareCache(lease(), "a-long-test-password", "1234");
    await put("meta", "working", { snapshot: setup(), report: {}, sales: [] });
    await offlineLogin(a.email, "a-long-test-password");
    await expect(
      offlineCommand({ type: "discount", table: "T1", revision: 0, amount: 10, pin: "9999" }),
    ).rejects.toThrow("did not match");
    const result = await offlineCommand({
      type: "discount",
      table: "T1",
      revision: 0,
      amount: 10,
      pin: "1234",
    });
    expect(result.snapshot.register.tables.find((t) => t.id === "T1")?.discount).toBe(10);
    const event = (await entries()).find((e) => e.payload.command.type === "discount");
    expect(event?.payload.command.pin).toBeUndefined();
    expect(event?.payload.command.password).toBeUndefined();
  });
  it.each(["Opened Counter", "Manual Drawer Open"] as const)(
    "verifies Admin PIN without a password for %s and strips credentials from events",
    async (action) => {
      await prepareCache(lease(), "a-long-test-password", "1234");
      await put("meta", "working", { snapshot: setup(), report: {}, sales: [] });
      await offlineLogin(a.email, "a-long-test-password");
      await expect(
        offlineCommand({ type: "counter", revision: 0, action, pin: "9999" }),
      ).rejects.toThrow("did not match");
      expect(
        (await get<{ snapshot: ReturnType<typeof setup> }>("meta", "working"))?.snapshot.revision,
      ).toBe(0);
      const result = await offlineCommand({ type: "counter", revision: 0, action, pin: "1234" });
      expect(result.counterAction).toBe(action);
      expect(result.snapshot.revision).toBe(1);
      if (action === "Opened Counter") expect(result.snapshot.register.counterOwner).toBe(a.id);
      else expect(result.pulse).toBe(true);
      const e = (await entries()).find((e) => e.action_type === action);
      expect(e?.payload.command).toMatchObject({ pin: "" });
      expect(e?.payload.command.password).toBeUndefined();
    },
  );
  it("requires a prepared PIN for Admin drawer access, not just a cached password", async () => {
    await prepareCache({ ...lease(), pinVerified: false }, "a-long-test-password");
    await put("meta", "working", { snapshot: setup(), report: {}, sales: [] });
    await offlineLogin(a.email, "a-long-test-password");
    await expect(
      offlineCommand({ type: "counter", revision: 0, action: "Manual Drawer Open", pin: "1234" }),
    ).rejects.toThrow("did not match");
  });
  it("invalidates changed staff access without removing queued actions or stock", async () => {
    await prepareCache(lease(), "a-long-test-password");
    await put("meta", "working", { snapshot: setup(), report: {}, sales: [] });
    await offlineLogin(a.email, "a-long-test-password");
    const before = await entries();
    expect(before).toHaveLength(1);
    await invalidateOfflineAccess(a.id);
    expect(await currentPrepared()).toBeUndefined();
    expect(await get("credentials", a.id)).toBeUndefined();
    expect(await entries()).toEqual(before);
    // The stock record is kept, but the removed account can no longer read it.
    expect(await rawGet("meta", "working")).toBeDefined();
    expect(await get("meta", "working")).toBeUndefined();
    await expect(offlineLogin(a.email, "a-long-test-password")).rejects.toThrow(
      "No valid offline access",
    );
  });
  it("leaves a different staff member's prepared access intact", async () => {
    await prepareCache(lease(), "a-long-test-password");
    await invalidateOfflineAccess("another-user");
    expect((await currentPrepared())?.lease.actor.id).toBe(a.id);
  });
  it("expires precisely after the user-selected 24 hours", () => {
    const l = { ...lease(), issuedAt: time, expiresAt: time + 86400000 };
    expect(validLease(l, time + 86399999)).toBe(true);
    expect(validLease(l, time + 86400000)).toBe(false);
    expect(validLease(l, time - 1)).toBe(false);
  });
  it("never persists passwords or PINs in exported commands", () => {
    const c: Command = {
      revision: 0,
      type: "counter",
      action: "Opened Counter",
      password: "a-long-test-password",
      pin: "1234",
    };
    const clean = cleanCommand(c);
    expect(JSON.stringify(clean)).not.toContain("a-long-test-password");
    expect(JSON.stringify(clean)).not.toContain("1234");
    expect(clean).not.toHaveProperty("password");
  });
  it("uses salted PBKDF2 verifiers and rejects wrong secrets", async () => {
    const x = await makeVerifier("a-long-test-password"),
      y = await makeVerifier("a-long-test-password");
    expect(new Uint8Array(x.hash)).not.toEqual(new Uint8Array(y.hash));
    expect(await matches("a-long-test-password", x)).toBe(true);
    expect(await matches("wrong-password", x)).toBe(false);
  });
  it("denies unprepared and expired offline logins", async () => {
    await expect(offlineLogin(a.email, "a-long-test-password")).rejects.toThrow(
      "No valid offline access",
    );
    const l = lease();
    l.expiresAt = Date.now() - 1;
    await prepareCache(l, "a-long-test-password", "1234");
    await expect(offlineLogin(a.email, "a-long-test-password")).rejects.toThrow(
      "No valid offline access",
    );
  });
  it("records offline login as a queued signed event without changing the till", async () => {
    await prepareCache(lease(), "a-long-test-password", "1234");
    await put("meta", "working", { snapshot: setup(), report: {}, sales: [] });
    await offlineLogin(a.email, "a-long-test-password");
    const logs = await entries();
    expect(logs).toHaveLength(1);
    expect(logs[0]?.action_type).toBe("Login");
    expect(logs[0]?.sync_status).toBe("queued");
    expect(
      (await get<{ snapshot: { revision: number } }>("meta", "working"))?.snapshot.revision,
    ).toBe(0);
    expect(logs[0]?.signature.length).toBeGreaterThan(20);
  });
  it("retains atomically queued counter and stock movements and uses deterministic invoice IDs", async () => {
    await prepareCache(lease(), "a-long-test-password", "1234");
    await put("meta", "working", { snapshot: setup(), report: {}, sales: [] });
    const r = await offlineCommand({
      type: "counter",
      revision: 0,
      action: "Opened Counter",
      pin: "1234",
    });
    expect(r.snapshot.register.counterOwner).toBe(a.id);
    await offlineCommand({
      type: "add",
      revision: 1,
      table: "T1",
      itemId: "bar",
      sources: { bar: 2000 },
      variant: 0,
      note: "",
    });
    const sent = await offlineCommand({ type: "send", revision: 2, table: "T1" });
    expect(sent.snapshot.catalog.items[0]?.bottles?.sealed["2000"]).toBe(1);
    expect(sent.snapshot.catalog.items[0]?.bottles?.open?.remaining).toBe(1940);
    const logs = await entries();
    expect(logs).toHaveLength(3);
    expect(logs.every((e) => e.sync_status === "queued")).toBe(true);
    expect(JSON.stringify(logs)).not.toContain("a-long-test-password");
    expect(logs[2]?.previous_hash).toHaveLength(64);
  });
  it("requires the prepared Counter PIN for cashiers", async () => {
    const l = lease();
    l.actor = { ...a, role: "cashier", isAdmin: false };
    l.pinVerified = false;
    await prepareCache(l, "a-long-test-password");
    await put("meta", "working", { snapshot: setup(), report: {}, sales: [] });
    await expect(
      offlineCommand({
        type: "counter",
        revision: 0,
        action: "Opened Counter",
        pin: "1234",
        password: "a-long-test-password",
      }),
    ).rejects.toThrow("did not match");
    expect(await entries()).toHaveLength(0);
  });
  it("does not overwrite another revision", () => {
    const s = setup();
    s.revision = 3;
    expect(() =>
      replay(
        s,
        { type: "add", revision: 2, table: "T1", itemId: "bar", variant: 0, note: "" },
        a,
        time,
        [],
      ),
    ).toThrow("Admin review");
    expect(s.register.tables[1]?.lines).toHaveLength(0);
  });
  it("blocks further changes after a conflict", async () => {
    await prepareCache(lease(), "a-long-test-password", "1234");
    await put("meta", "working", { snapshot: setup(), report: {}, sales: [] });
    await offlineLogin(a.email, "a-long-test-password");
    const log = (await entries())[0]!;
    await put("receipts", log.event_id, {
      event_id: log.event_id,
      status: "conflict",
      reason: "stock differs",
      revision: null,
    });
    await expect(
      offlineCommand({
        type: "add",
        revision: 0,
        table: "T1",
        itemId: "bar",
        variant: 0,
        note: "",
      }),
    ).rejects.toThrow("Admin must review");
  });
  it("exports only a public device key", async () => {
    const key = await publicKey();
    expect(key.kty).toBe("EC");
    expect(key).not.toHaveProperty("d");
    expect(canonical({ b: 1, a: 2 })).toBe(canonical({ a: 2, b: 1 }));
  });
  it("keeps published hosts eligible but refuses every editor preview family", () => {
    expect(blockedOfflineHost("bandobastbar.lovable.app")).toBe(false);
    expect(blockedOfflineHost("id-preview--abc.lovable.app")).toBe(true);
    expect(blockedOfflineHost("preview-v2--abc.gpt-eng.com")).toBe(true);
    expect(blockedOfflineHost("project--abc-dev.lovable.app")).toBe(true);
    expect(blockedOfflineHost("preview-v2--shop.example.com")).toBe(false);
  });
});
describe("Sample report calculations", () => {
  it("balances gross minus discounts plus illustrative taxes and all payments", () => {
    expect(sampleSales.gross - sampleSales.discounts + sampleSales.gst + sampleSales.vat).toBe(
      sampleSales.net,
    );
    expect(sampleSales.cash + sampleSales.upi + sampleSales.card + sampleSales.credit).toBe(
      sampleSales.net,
    );
    expect(sampleExpected).toBe(22200);
    expect(sampleSales.actual - sampleExpected).toBe(-50);
  });
  it("balances every bottle size without combining volume", () => {
    expect(
      sampleStock.every((r) => r.opening - r.sold - r.opened === r.closing && r.closing >= 0),
    ).toBe(true);
    expect(new Set(sampleStock.filter((r) => !r.item.includes("Beer")).map((r) => r.size))).toEqual(
      new Set(["90ml", "180ml", "750ml", "2L"]),
    );
  });
});
