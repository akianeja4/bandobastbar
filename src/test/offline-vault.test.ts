// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { get, lockOffline, offlineLogin, prepareCache, put, rawGet } from "../lib/offline-store";
import type { Lease } from "../lib/offline-model";

const lease = (): Lease => ({
  id: crypto.randomUUID(),
  actor: { id: crypto.randomUUID(), email: "u1@x.in", name: "U", role: "manager" } as never,
  issuedAt: Date.now() - 1000,
  expiresAt: Date.now() + 3600000,
  pinVerified: false,
});
it("keeps cached sales locked because offline sign-in is disabled", async () => {
  const prepared = lease();
  await put("meta", "working", { sales: ["old plain SECRET"] });
  await prepareCache(prepared, "first password 1");
  expect(JSON.stringify(await rawGet("meta", "working"))).not.toContain("SECRET");
  await lockOffline();
  expect(await get("meta", "working")).toBeUndefined();
  await expect(offlineLogin("u1@x.in", "first password 1")).rejects.toThrow(
    "Offline staff access is disabled",
  );
  expect(await get("meta", "working")).toBeUndefined();
}, 30000);
