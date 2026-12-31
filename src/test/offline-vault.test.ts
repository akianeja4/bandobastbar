// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { expect, it, vi } from "vitest";
import { get, lockOffline, offlineLogin, prepareCache, put, rawGet } from "../lib/offline-store";
import type { Lease } from "../lib/offline-model";

const lease = (n: number): Lease => ({
  id: crypto.randomUUID(),
  actor: { id: crypto.randomUUID(), email: `u${n}@x.in`, name: "U", role: "manager" } as never,
  issuedAt: Date.now() - 1000,
  expiresAt: Date.now() + 3600000,
  pinVerified: false,
});
it("hides cached sales while locked and restores them on offline login", async () => {
  vi.stubGlobal("navigator", { locks: { request: async (_: string, f: () => unknown) => f() } });
  await put("meta", "working", { sales: ["old plain SECRET"] });
  await prepareCache(lease(1), "first password 1");
  expect(JSON.stringify(await rawGet("meta", "working"))).not.toContain("SECRET");
  await prepareCache(lease(2), "second password 2");
  await lockOffline();
  expect(await get("meta", "working")).toBeUndefined();
  await expect(offlineLogin("u1@x.in", "wrong password")).rejects.toThrow();
  for (const [email, password] of [
    ["u1@x.in", "first password 1"],
    ["u2@x.in", "second password 2"],
  ]) {
    await offlineLogin(email!, password!);
    expect(await get("meta", "working")).toEqual({ sales: ["old plain SECRET"] });
    await lockOffline();
  }
}, 30000);
