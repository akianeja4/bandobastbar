import { describe, it, expect, beforeEach, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { indexedDB, IDBKeyRange } from "fake-indexeddb";
import { emptySnapshot, type Actor, type Command } from "../lib/register-model";
import { validLease, canonical, cleanCommand, replay, type Lease } from "../lib/offline-model";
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
  lockOffline,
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

describe("Online-only staff access", () => {
  it("refuses offline sign-in even with a valid prepared lease and keeps cached sales locked", async () => {
    await prepareCache(lease(), "a-long-test-password", "1234");
    await put("meta", "working", { snapshot: setup(), report: {}, sales: [] });
    await lockOffline();
    await expect(offlineLogin(a.email, "a-long-test-password")).rejects.toThrow(
      "Offline staff access is disabled",
    );
    expect(await currentPrepared()).toBeUndefined();
    expect(await get("meta", "working")).toBeUndefined();
    expect(await entries()).toHaveLength(0);
  });
  it("refuses offline commands without changing local records", async () => {
    await prepareCache(lease(), "a-long-test-password", "1234");
    await put("meta", "working", { snapshot: setup(), report: {}, sales: [] });
    const before = JSON.stringify(await rawGet("meta", "working"));
    await expect(
      offlineCommand({ type: "discount", table: "T1", revision: 0, amount: 10, pin: "1234" }),
    ).rejects.toThrow("Offline till changes are disabled");
    expect(JSON.stringify(await rawGet("meta", "working"))).toBe(before);
    expect(await entries()).toHaveLength(0);
  });
  it("invalidates changed staff access without removing queued actions or stock", async () => {
    await prepareCache(lease(), "a-long-test-password");
    await put("meta", "working", { snapshot: setup(), report: {}, sales: [] });
    await invalidateOfflineAccess(a.id);
    expect(await currentPrepared()).toBeUndefined();
    expect(await get("credentials", a.id)).toBeUndefined();
    expect(await rawGet("meta", "working")).toBeDefined();
    await expect(offlineLogin(a.email, "a-long-test-password")).rejects.toThrow(
      "Offline staff access is disabled",
    );
  });
  it("leaves a different staff member's prepared access intact", async () => {
    await prepareCache(lease(), "a-long-test-password");
    await invalidateOfflineAccess("another-user");
    expect((await currentPrepared())?.lease.actor.id).toBe(a.id);
  });
});

describe("Pure offline replay safeguards", () => {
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
