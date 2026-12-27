import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { actor, verifyPassword, verifyPin } from "./register.server";
import {
  unsigned,
  validLease,
  replay,
  expectedCash,
  type Lease,
  type DeviceEvent,
  type SyncReceipt,
} from "./offline-model";
import { pinOnlyCounter, type Actor, type Snapshot } from "./register-model";
import type { Sale } from "./pos";
type Client = SupabaseClient<Database>;
async function db() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}
export async function deviceAccess(client: Client, id: string, leaseId?: string) {
  const a = await actor(client, id);
  if (!leaseId) return { ok: true, actor: a, leaseValid: false };
  const admin = await db();
  const { data: l, error } = await admin
    .from("pos_device_leases")
    .select("user_id,actor,revoked,issued_at,expires_at")
    .eq("id", leaseId)
    .maybeSingle();
  if (error) throw Error("Could not verify prepared device access.");
  const saved = l?.actor as unknown as Actor | undefined;
  const now = Date.now();
  return {
    ok: true,
    actor: a,
    leaseValid:
      !!l &&
      l.user_id === id &&
      !l.revoked &&
      a.role !== "pending" &&
      saved?.role === a.role &&
      saved.isAdmin === a.isAdmin &&
      now >= Date.parse(l.issued_at) &&
      now < Date.parse(l.expires_at),
  };
}
export async function prepare(
  client: Client,
  id: string,
  input: { password: string; pin?: string | undefined; publicKey: Record<string, unknown> },
) {
  const a = await actor(client, id);
  if (a.role === "pending") throw Error("Active staff access required.");
  await verifyPassword(a, input.password);
  if (input.pin) await verifyPin(a, input.pin);
  const key = input.publicKey;
  if (key["kty"] !== "EC" || key["crv"] !== "P-256" || key["d"])
    throw Error("Invalid device public key.");
  const admin = await db();
  const now = Date.now();
  const expiry = now + 24 * 3600000;
  const { data, error } = await admin
    .from("pos_device_leases")
    .insert({
      user_id: id,
      actor: a as unknown as NonNullable<Json>,
      public_key: key as NonNullable<Json>,
      pin_verified: !!input.pin,
      issued_at: new Date(now).toISOString(),
      expires_at: new Date(expiry).toISOString(),
    })
    .select("id")
    .single();
  if (error || !data) throw Error("Could not prepare offline access.");
  return {
    id: data.id,
    actor: a,
    expiresAt: expiry,
    issuedAt: now,
    pinVerified: !!input.pin,
  } satisfies Lease;
}
export async function sync(client: Client, id: string, e: DeviceEvent): Promise<SyncReceipt> {
  const uploader = await actor(client, id);
  if (uploader.role === "pending") throw Error("Active staff access required to sync.");
  const admin = await db();
  const { data: old, error: oldError } = await admin
    .from("pos_sync_events")
    .select("event_id,user_id,status,reason,revision,event")
    .eq("event_id", e.event_id)
    .maybeSingle();
  if (oldError) throw Error("Could not check event receipt.");
  const { data: l, error: le } = await admin
    .from("pos_device_leases")
    .select("*")
    .eq("id", e.lease_id)
    .maybeSingle();
  if (le || !l || l.user_id !== e.user_id) throw Error("Offline device access not recognized.");
  const lease: Lease = {
    id: l.id,
    actor: l.actor as unknown as Actor,
    issuedAt: Date.parse(l.issued_at),
    expiresAt: Date.parse(l.expires_at),
    pinVerified: l.pin_verified,
  };
  const publicKey = await crypto.subtle.importKey(
    "jwk",
    l.public_key as JsonWebKey,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  const signature = Uint8Array.from(atob(e.signature), (c) => c.charCodeAt(0));
  if (
    !(await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      publicKey,
      signature,
      new TextEncoder().encode(unsigned(e)),
    ))
  )
    throw Error("Device signature did not match.");
  if (old) {
    if (old.user_id !== e.user_id || unsigned(old.event as unknown as DeviceEvent) !== unsigned(e))
      throw Error("Event identifier was reused with different content.");
    return {
      event_id: e.event_id,
      status: old.status as SyncReceipt["status"],
      reason: old.reason ?? "",
      revision: old.revision,
    };
  }
  let reason = "";
  let status: SyncReceipt["status"] = "conflict";
  try {
    const time = Date.parse(e.device_timestamp);
    if (l.revoked || !validLease(lease, time) || time > Date.now() + 60000) {
      status = "rejected";
      throw Error("Device verification expired or was revoked.");
    }
    const [{ data: role, error: re }, { data: s, error: se }, { data: user, error: ue }] =
      await Promise.all([
        admin.from("pos_staff_roles").select("role,enabled").eq("user_id", e.user_id).maybeSingle(),
        admin.from("pos_state").select("revision,catalog,register").eq("id", 1).single(),
        admin.auth.admin.getUserById(e.user_id),
      ]);
    if (re || se || ue || !s) throw Error("Could not verify current staff and till.");
    if (
      !user.user?.email_confirmed_at ||
      !role?.enabled ||
      role.role !== lease.actor.role ||
      e.role !== lease.actor.role ||
      e.user_email !== lease.actor.email
    ) {
      status = "rejected";
      throw Error("Staff access changed. Admin must review this device's actions.");
    }
    if (e.action_type === "Login") {
      const { data: r, error } = await admin.rpc("pos_record_device_login", {
        _event: e as unknown as Json,
        _name: lease.actor.name,
        _role: lease.actor.role,
      });
      if (error) throw Error("Could not record offline login.");
      return { event_id: e.event_id, status: "synced", reason: "", revision: r };
    }
    if (lease.actor.isAdmin) {
      const { data: owner } = await admin
        .from("owner_reservations")
        .select("email")
        .eq("email", lease.actor.email.toLowerCase())
        .maybeSingle();
      if (!owner) {
        status = "rejected";
        throw Error("Designated Admin access changed.");
      }
    }
    const c = e.payload.command;
    if (c.password || (c.type === "counter" && c.pin)) {
      status = "rejected";
      throw Error("Credentials cannot be included in a device event.");
    }
    if (
      c.type === "counter" &&
      (pinOnlyCounter(c) || (!lease.actor.isAdmin && lease.actor.role !== "manager")) &&
      !lease.pinVerified
    ) {
      status = "rejected";
      throw Error("Counter PIN was not verified on this device.");
    }
    const snap = s as unknown as Snapshot;
    let cash = 0;
    if (c.type === "close") {
      const day = new Date(time).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      const from = new Date(day + "T00:00:00+05:30");
      const { data: report, error } = await admin.rpc("pos_daily_report", {
        _from: from.toISOString(),
        _to: new Date(from.getTime() + 86400000).toISOString(),
      });
      if (error) throw Error("Could not reconcile cash.");
      cash =
        expectedCash(snap, [], time) +
        Number((report as { payments?: Record<string, number> })?.payments?.["Cash"] ?? 0);
    }
    const r = replay(snap, c, lease.actor, time, e.payload.ids, cash);
    const { data: revision, error } = await admin.rpc("pos_commit_device_event", {
      _event: e as unknown as NonNullable<Json>,
      _catalog: r.snapshot.catalog as unknown as Json,
      _register: r.snapshot.register as unknown as Json,
      _sale: r.sale as unknown as Json,
      _name: lease.actor.name,
      _email: lease.actor.email,
      _role: lease.actor.role,
      _action: r.action + " · offline " + e.event_id,
      _counter_action: r.counterAction as unknown as string,
    });
    if (error || revision === null)
      throw Error("Live till changed while syncing. Admin review required.");
    return { event_id: e.event_id, status: "synced", reason: "", revision };
  } catch (error) {
    reason = error instanceof Error ? error.message : "Device event needs review.";
  }
  const { error } = await admin.from("pos_sync_events").insert({
    event_id: e.event_id,
    user_id: e.user_id,
    lease_id: e.lease_id,
    device_timestamp: e.device_timestamp,
    status,
    event: e as unknown as NonNullable<Json>,
    reason,
  });
  if (error) throw Error("Could not record conflict; event remains queued.");
  return { event_id: e.event_id, status, reason, revision: null };
}
export async function conflicts(client: Client, id: string, offset: number) {
  const a = await actor(client, id);
  if (!a.isAdmin) throw Error("Designated Admin access required.");
  const { data, error } = await (
    await db()
  )
    .from("pos_sync_events")
    .select("event_id,user_id,device_timestamp,status,reason,event")
    .in("status", ["conflict", "rejected"])
    .order("received_at")
    .order("event_id")
    .range(offset, offset + 99);
  if (error) throw Error("Conflicts could not load.");
  return data;
}
export async function review(
  client: Client,
  id: string,
  input: { ids: string[]; password: string },
) {
  const a = await actor(client, id);
  if (!a.isAdmin) throw Error("Designated Admin access required.");
  await verifyPassword(a, input.password);
  const admin = await db();
  const { error } = await admin
    .from("pos_sync_events")
    .update({
      status: "dismissed",
      reason: "Reviewed by Admin " + a.id + "; reconcile transactions manually, not overwritten.",
    })
    .in("event_id", input.ids)
    .in("status", ["conflict", "rejected"]);
  if (error) throw Error("Review could not be saved.");
  return { ok: true };
}
