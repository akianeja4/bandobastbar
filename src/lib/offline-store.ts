import type { Actor, Snapshot, Command } from "./register-model";
import { needsApproval } from "./register-model";
import type { Sale } from "./pos";
import {
  canonical,
  unsigned,
  validLease,
  cleanCommand,
  replay,
  expectedCash,
  localReport,
  type Lease,
  type DeviceEvent,
  type SyncReceipt,
} from "./offline-model";
import {
  forget,
  openVault,
  seal,
  isSealed,
  unseal,
  unlockedFor,
  type Vault,
} from "./offline-vault";
// Only called from browser effects/events. The working copy is explicitly requested by the owner.
export type Verifier = { salt: Uint8Array; hash: ArrayBuffer };
type Prepared = { lease: Lease; password: Verifier; pin: Verifier | null; vault?: Vault };
const PRIVATE = ["working", "todaySales"];
const isPrivate = (store: string, key: IDBValidKey) =>
  store === "meta" && PRIVATE.includes(String(key));
/** Encrypts for every prepared user. Devices not yet re-prepared keep the old format. */
async function protect(value: unknown) {
  const readers = (await all<Prepared>("credentials")).flatMap((p) =>
    p.vault ? [[p.lease.actor.id, p.vault.publicKey] as [string, JsonWebKey]] : [],
  );
  return readers.length ? seal(value, readers) : value;
}
export const isLocked = (p: Prepared) => !!p.vault && !unlockedFor(p.lease.actor.id);
export type Working = { snapshot: Snapshot; report: unknown; sales: Sale[]; completeDay?: string };
function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("bandobast-offline-v1", 1);
    r.onupgradeneeded = () => {
      for (const n of ["meta", "credentials", "events", "receipts"]) r.result.createObjectStore(n);
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
export async function get<T>(store: string, key: IDBValidKey): Promise<T | undefined> {
  const value = await rawGet<T>(store, key);
  return isSealed(value) ? ((await unseal(value)) as T | undefined) : value;
}
export async function rawGet<T>(store: string, key: IDBValidKey): Promise<T | undefined> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store);
    const r = t.objectStore(store).get(key);
    r.onsuccess = () => resolve(r.result as T);
    r.onerror = () => reject(r.error);
    t.oncomplete = () => db.close();
  });
}
export async function put(store: string, key: IDBValidKey, value: unknown) {
  if (isPrivate(store, key)) value = await protect(value);
  const db = await openDB();
  return new Promise<void>((resolve, reject) => {
    const t = db.transaction(store, "readwrite");
    t.objectStore(store).put(value, key);
    t.oncomplete = () => {
      db.close();
      resolve();
    };
    t.onerror = () => reject(t.error);
  });
}
export async function all<T>(store: string): Promise<T[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store);
    const r = t.objectStore(store).getAll();
    r.onsuccess = () => resolve(r.result as T[]);
    r.onerror = () => reject(r.error);
    t.oncomplete = () => db.close();
  });
}
export async function makeVerifier(secret: string): Promise<Verifier> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt, hash: await derive(secret, salt) };
}
async function derive(secret: string, salt: Uint8Array): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  return crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt as Uint8Array<ArrayBuffer>, iterations: 310000, hash: "SHA-256" },
    key,
    256,
  );
}
export async function matches(secret: string, v: Verifier) {
  const actual = new Uint8Array(await derive(secret, v.salt));
  const expected = new Uint8Array(v.hash);
  let diff = actual.length ^ expected.length;
  for (let i = 0; i < actual.length; i++) diff |= actual[i]! ^ expected[i]!;
  return diff === 0;
}
export async function deviceKey() {
  let keys = await get<CryptoKeyPair>("meta", "keys");
  if (!keys) {
    keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, [
      "sign",
      "verify",
    ]);
    await put("meta", "keys", keys);
  }
  return keys;
}
export async function publicKey() {
  return crypto.subtle.exportKey("jwk", (await deviceKey()).publicKey);
}
export async function prepareCache(lease: Lease, password: string, pin?: string) {
  const old = await get<Prepared>("credentials", lease.actor.id);
  // Read with whoever is unlocked now, so the records can be re-encrypted for the new user too.
  const kept = await Promise.all(PRIVATE.map((key) => get("meta", key)));
  const vault = await openVault(lease.actor.id, password, old?.vault);
  await put("credentials", lease.actor.id, {
    vault,
    lease,
    password: await makeVerifier(password),
    pin: pin ? await makeVerifier(pin) : lease.pinVerified ? (old?.pin ?? null) : null,
  } satisfies Prepared);
  await put("meta", "active", lease.actor.id);
  for (const [i, key] of PRIVATE.entries()) {
    const value = kept[i] ?? (await get("meta", key));
    if (value !== undefined) await put("meta", key, value);
  }
  window.dispatchEvent(new Event("pos-offline-changed"));
}
export async function currentPrepared() {
  const id = await get<string>("meta", "active");
  return id ? await get<Prepared>("credentials", id) : undefined;
}
export async function lockOffline() {
  forget();
  await put("meta", "active", null);
  window.dispatchEvent(new Event("pos-offline-changed"));
}
export async function invalidateOfflineAccess(userId: string) {
  // Never rewrite a signed lease with a new role. Re-prepare it online instead.
  if (unlockedFor(userId)) forget();
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["credentials", "meta"], "readwrite");
    tx.objectStore("credentials").delete(userId);
    const active = tx.objectStore("meta").get("active");
    active.onsuccess = () => {
      if (active.result === userId) tx.objectStore("meta").put(null, "active");
    };
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
  // Keep all queued actions and working stock for reconciliation.
  window.dispatchEvent(new Event("pos-offline-changed"));
}
async function verifySecret(p: Prepared, password: string | null, pin?: string) {
  const key = "attempts:" + p.lease.actor.id;
  const attempts = await get<{ count: number; until: number }>("meta", key);
  if (attempts && attempts.count >= 5 && attempts.until > Date.now())
    throw Error("Too many offline attempts. Try again in 15 minutes.");
  if (
    (password !== null && !(await matches(password, p.password))) ||
    (pin !== undefined && (!p.pin || !p.lease.pinVerified || !(await matches(pin, p.pin))))
  ) {
    await put("meta", key, {
      count: (attempts && attempts.until > Date.now() ? attempts.count : 0) + 1,
      until: Date.now() + 900000,
    });
    throw Error(
      password === null
        ? "Offline Counter PIN did not match or is not prepared on this device. Prepare your PIN online first."
        : "Offline password or Counter PIN did not match. Prepare this account online first.",
    );
  }
  await put("meta", key, { count: 0, until: 0 });
}
export async function offlineLogin(email: string, password: string) {
  const p = (await all<Prepared>("credentials")).find(
    (p) => p.lease.actor.email.toLowerCase() === email.toLowerCase(),
  );
  if (!p || !validLease(p.lease, Date.now()))
    throw Error(
      "No valid offline access on this device. Sign in online to prepare it (24-hour limit).",
    );
  await verifySecret(p, password);
  const plain = await Promise.all(
    PRIVATE.map(async (key) => {
      const value = await rawGet("meta", key);
      return isSealed(value) ? undefined : value;
    }),
  );
  const vault = await openVault(p.lease.actor.id, password, p.vault);
  if (vault !== p.vault) await put("credentials", p.lease.actor.id, { ...p, vault });
  for (const [i, key] of PRIVATE.entries())
    if (plain[i] !== undefined) await put("meta", key, plain[i]);
  await put("meta", "active", p.lease.actor.id);
  await navigator.locks.request("bandobast-register", () => appendNote(p.lease.actor, "Login"));
  window.dispatchEvent(new Event("pos-offline-changed"));
  return p.lease.actor;
}
export async function entries() {
  const [events, receipts] = await Promise.all([
    all<DeviceEvent>("events"),
    all<SyncReceipt>("receipts"),
  ]);
  return events
    .sort(
      (a, b) =>
        a.device_timestamp.localeCompare(b.device_timestamp) ||
        a.event_id.localeCompare(b.event_id),
    )
    .map((e) => ({
      ...e,
      sync_status: receipts.find((r) => r.event_id === e.event_id)?.status ?? "queued",
      reason: receipts.find((r) => r.event_id === e.event_id)?.reason ?? "",
    }));
}
export async function pendingEvents() {
  return (await entries()).filter((e) => e.sync_status === "queued");
}
/** Status controls need counts, never staff identities or action payloads. */
export async function syncCounts() {
  const db = await openDB();
  return new Promise<{ queued: number; conflicts: number }>((resolve, reject) => {
    const tx = db.transaction(["events", "receipts"]);
    let queued = 0;
    let conflicts = 0;
    const cursor = tx.objectStore("events").openKeyCursor();
    cursor.onsuccess = () => {
      const next = cursor.result;
      if (!next) return;
      const receipt = tx.objectStore("receipts").get(next.key);
      receipt.onsuccess = () => {
        const status = (receipt.result as SyncReceipt | undefined)?.status ?? "queued";
        if (status === "queued") queued++;
        if (status === "conflict" || status === "rejected") conflicts++;
        next.continue();
      };
    };
    tx.oncomplete = () => { db.close(); resolve({ queued, conflicts }); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}
async function signEvent(e: Omit<DeviceEvent, "signature">) {
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    (await deviceKey()).privateKey,
    new TextEncoder().encode(canonical(e)),
  );
  return { ...e, signature: btoa(String.fromCharCode(...new Uint8Array(signature))) };
}
export async function appendNote(a: Actor, action: string, c?: Command) {
  const p = await currentPrepared();
  const eventTime = Math.max(Date.now(), ((await get<number>("meta", "lastEventTime")) ?? 0) + 1);
  const e = await signEvent({
    event_id: crypto.randomUUID(),
    lease_id: p?.lease.id ?? crypto.randomUUID(),
    user_id: a.id,
    user_email: a.email,
    role: a.role,
    action_type: action,
    device_timestamp: new Date(eventTime).toISOString(),
    previous_hash: (await get<string>("meta", "head")) ?? "",
    payload: {
      command: cleanCommand(
        c ?? { type: "note", revision: 0, table: "T1", note: "", guest: false },
      ),
      ids: [],
    },
  });
  await append(e);
  await put("meta", "lastEventTime", eventTime);
  if (action !== "Login")
    await put("receipts", e.event_id, {
      event_id: e.event_id,
      status: "synced",
      reason: "Local activity record; online command already recorded or local login.",
      revision: null,
    });
}
async function append(e: DeviceEvent) {
  await put("events", e.event_id, e);
  await put("meta", "head", await digest(unsigned(e)));
}
export async function digest(value: string) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))),
  )
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}
export async function offlineCommand(c: Command) {
  if (!navigator.locks)
    throw Error(
      "Offline operation needs a browser with device locking, such as current Chrome or Edge.",
    );
  return navigator.locks.request("bandobast-register", async () => {
    const p = await currentPrepared();
    if (!p || !validLease(p.lease, Date.now()))
      throw Error("Offline access expired. Verify online again (24 hours).");
    if ((await entries()).some((e) => e.sync_status === "conflict" || e.sync_status === "rejected"))
      throw Error("Sync conflicts block further device changes. Admin must review them online.");
    const w = await get<Working>("meta", "working");
    if (!w && isLocked(p)) throw Error("Till is locked. Sign in with your offline password again.");
    if (!w) throw Error("Load the live till online before offline use.");
    if (c.type === "counter" || needsApproval(c, w.snapshot))
      await verifySecret(p, null, c.pin ?? "");
    const ids = Array.from({ length: 10 }, () => crypto.randomUUID());
    const time = Math.max(Date.now(), ((await get<number>("meta", "lastEventTime")) ?? 0) + 1);
    if (
      c.type === "close" &&
      w.completeDay !== new Date(time).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
    )
      throw Error(
        "Prepare this device online with today's complete invoices before offline cash close.",
      );
    const r = replay(
      w.snapshot,
      c,
      p.lease.actor,
      time,
      ids,
      expectedCash(w.snapshot, w.sales, time),
    );
    const e = await signEvent({
      event_id: crypto.randomUUID(),
      lease_id: p.lease.id,
      user_id: p.lease.actor.id,
      user_email: p.lease.actor.email,
      role: p.lease.actor.role,
      action_type: r.action,
      device_timestamp: new Date(time).toISOString(),
      previous_hash: (await get<string>("meta", "head")) ?? "",
      payload: { command: cleanCommand(c), ids },
    });
    const nextSales = r.sale ? [r.sale, ...w.sales] : w.sales;
    const next = {
      ...w,
      snapshot: r.snapshot,
      sales: nextSales,
      report: w.completeDay ? localReport(nextSales, time) : w.report,
    };
    const stored = await protect(next);
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const t = db.transaction(["events", "meta"], "readwrite");
      t.objectStore("events").add(e, e.event_id);
      t.objectStore("meta").put(stored, "working");
      t.objectStore("meta").put(time, "lastEventTime");
      t.oncomplete = () => {
        db.close();
        resolve();
      };
      t.onerror = () => reject(t.error);
    });
    await put("meta", "head", await digest(unsigned(e)));
    window.dispatchEvent(new Event("pos-offline-changed"));
    return {
      ...r,
      message:
        r.message.replaceAll("Cloud", "device").replaceAll("online", "offline") +
        " Queued for sync.",
    };
  });
}
