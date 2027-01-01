import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { put, syncCounts } from "../lib/offline-store";
it("returns only queue counts without loading staff event bodies", async () => {
  for (const [id, status] of [["one", "queued"], ["two", "conflict"], ["three", "synced"]]) {
    await put("events", id!, { user_email: "private@example.test", payload: "private" });
    await put("receipts", id!, { status });
  }
  expect(await syncCounts()).toEqual({ queued: 1, conflicts: 1 });
});