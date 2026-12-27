import { z } from "zod";
import {
  commandSchema,
  applyCommand,
  indiaDay,
  type Actor,
  type Snapshot,
  type Command,
} from "./register-model";
import type { Sale } from "./pos";
export const OFFLINE_HOURS = 24;
export type Lease = {
  id: string;
  actor: Actor;
  expiresAt: number;
  issuedAt: number;
  pinVerified: boolean;
};
export const eventSchema = z.object({
  event_id: z.string().uuid(),
  lease_id: z.string().uuid(),
  user_id: z.string().uuid(),
  user_email: z.string().email(),
  role: z.string(),
  action_type: z.string().max(100),
  device_timestamp: z.string().datetime(),
  previous_hash: z.string(),
  payload: z.object({ command: commandSchema, ids: z.array(z.string().uuid()).max(100) }),
  signature: z.string().max(1000),
});
export type DeviceEvent = z.infer<typeof eventSchema>;
export type SyncReceipt = {
  event_id: string;
  status: "synced" | "conflict" | "rejected" | "dismissed";
  reason: string;
  revision: number | null;
};
export function canonical(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
  return (
    "{" +
    Object.keys(v)
      .sort()
      .map((k) => JSON.stringify(k) + ":" + canonical((v as Record<string, unknown>)[k]))
      .join(",") +
    "}"
  );
}
export function unsigned(e: DeviceEvent) {
  const { signature, ...v } = e;
  return canonical(v);
}
export function cleanCommand(c: Command): Command {
  const { password, pin, ...v } = c;
  return commandSchema.parse({ ...v, ...(c.type === "counter" ? { pin: "" } : {}) });
}
export function validLease(lease: Lease, time: number) {
  return (
    time >= lease.issuedAt &&
    time < lease.expiresAt &&
    lease.expiresAt - lease.issuedAt <= OFFLINE_HOURS * 3600000
  );
}
export function replay(
  snapshot: Snapshot,
  c: Command,
  a: Actor,
  time: number,
  ids: string[],
  cash = 0,
) {
  if (c.revision !== snapshot.revision)
    throw Error("Live till differs from this device. Admin review required.");
  if (c.type === "print" && c.saleId)
    throw Error("Historical invoice reprints require an online connection.");
  if (
    c.type === "close" &&
    snapshot.register.closes.some((x) => indiaDay(x.time) === indiaDay(time))
  )
    throw Error("This cash day is already closed.");
  let index = 0;
  const r = applyCommand(
    snapshot,
    cleanCommand(c),
    a,
    time,
    () => {
      const id = ids[index++];
      if (!id) throw Error("Missing event identifier.");
      return id;
    },
    cash,
  );
  if (r.pulse && c.type !== "counter") {
    if (snapshot.register.counterOwner !== a.id)
      throw Error("Open Counter Sale before receiving cash.");
    r.counterAction = "Cash Payment Drawer";
  }
  r.snapshot.revision = snapshot.revision + 1;
  return r;
}
export function expectedCash(snapshot: Snapshot, sales: Sale[], time: number) {
  return (
    snapshot.catalog.settings.float +
    snapshot.register.cash
      .filter((x) => indiaDay(x.time) === indiaDay(time))
      .reduce((n, x) => n + x.amount, 0) +
    sales
      .filter((x) => indiaDay(x.time) === indiaDay(time))
      .flatMap((x) => x.payments)
      .filter((x) => x.method === "Cash")
      .reduce((n, x) => n + x.amount, 0)
  );
}

export function localReport(sales: Sale[], time: number) {
  const today = sales.filter((s) => indiaDay(s.time) === indiaDay(time));
  const payments: Record<string, number> = {};
  for (const sale of today)
    for (const p of sale.payments) payments[p.method] = (payments[p.method] ?? 0) + p.amount;
  return {
    total: today.reduce((n, s) => n + s.total, 0),
    count: today.length,
    food: today
      .flatMap((s) => s.lines)
      .filter((l) => l.kind === "food")
      .reduce((n, l) => n + l.price * l.qty, 0),
    bar: today
      .flatMap((s) => s.lines)
      .filter((l) => l.kind === "drink")
      .reduce((n, l) => n + l.price * l.qty, 0),
    payments,
  };
}
