import { scrypt, timingSafeEqual, randomBytes } from "node:crypto";
import { promisify } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import {
  applyCommand,
  needsApproval,
  privileged,
  indiaDay,
  withParcel,
  type Actor,
  type Snapshot,
  type Command,
  type StaffRow,
  type Log,
} from "./register-model";
import type { Sale } from "./pos";
import type { MemberReportRow } from "./membership";
type Client = SupabaseClient<Database>;
const slow = promisify(scrypt);
const asJson = (v: unknown) => v as Json;
export async function actor(client: Client, id: string): Promise<Actor> {
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user || user.id !== id) throw Error("Sign in with a confirmed staff account.");
  const [p, r, a] = await Promise.all([
    client.from("profiles").select("display_name").eq("id", id).single(),
    client.from("pos_staff_roles").select("role,enabled").eq("user_id", id).maybeSingle(),
    client.rpc("pos_is_admin"),
  ]);
  if (p.error || r.error || a.error) throw Error("Could not verify staff access.");
  const role = r.data?.enabled ? r.data.role : "pending";
  return {
    id,
    name: p.data?.display_name ?? "Staff",
    email: user.email ?? "",
    role:
      role === "admin" || role === "manager" || role === "cashier" || role === "captain"
        ? role
        : "pending",
    isAdmin: a.data === true,
  };
}
async function adminClient() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}
async function snapshot() {
  const db = await adminClient();
  const { data, error } = await db
    .from("pos_state")
    .select("revision,catalog,register")
    .eq("id", 1)
    .single();
  if (error || !data) throw Error("Could not load the Cloud till.");
  return withParcel(data as unknown as Snapshot);
}
export async function verifyPassword(a: Actor, password?: string) {
  if (!password || password.length < 12)
    throw Error("Enter your account password (at least 12 characters) for privileged approval.");
  const client = createClient<Database>(
    process.env["SUPABASE_URL"]!,
    process.env["SUPABASE_PUBLISHABLE_KEY"]!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => {
          const h = new Headers(init?.headers);
          const k = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
          h.set("apikey", k);
          if (h.get("Authorization") === `Bearer ${k}`) h.delete("Authorization");
          return fetch(input, { ...init, headers: h });
        },
      },
    },
  );
  const { data, error } = await client.auth.signInWithPassword({ email: a.email, password });
  if (error || data.user?.id !== a.id) throw Error("Account verification failed.");
}
export async function verifyPin(a: Actor, pin: string) {
  if (!/^\d{4}$/.test(pin)) throw Error("Enter your four-digit Counter PIN.");
  const db = await adminClient();
  for (const [key, limit, minutes] of [
    ["pin:" + a.id, 5, 15],
    ["pin-day:" + a.id, 30, 1440],
  ] as const) {
    const { data, error } = await db.rpc("pos_take_attempt", {
      _key: key,
      _limit: limit,
      _minutes: minutes,
    });
    if (error || data !== true)
      throw Error("Too many incorrect PIN attempts. Ask Admin to reset your PIN.");
  }
  const { data, error } = await db
    .from("counter_credentials")
    .select("pin_hash")
    .eq("user_id", a.id)
    .maybeSingle();
  if (error || !data) throw Error("Ask Admin to set your Counter PIN.");
  const [salt, stored] = data.pin_hash.split(":");
  if (!salt || !stored) throw Error("Counter PIN is not configured.");
  const derived = (await slow(pin, salt, 64)) as Buffer;
  const expected = Buffer.from(stored, "hex");
  if (expected.length !== derived.length || !timingSafeEqual(expected, derived))
    throw Error("Incorrect Counter PIN.");
  await db
    .from("counter_attempts")
    .delete()
    .in("key", ["pin:" + a.id, "pin-day:" + a.id]);
}
function bounds(day = indiaDay(Date.now())) {
  return {
    from: new Date(day + "T00:00:00+05:30").toISOString(),
    to: new Date(new Date(day + "T00:00:00+05:30").getTime() + 86400000).toISOString(),
  };
}
export async function readTill(client: Client, id: string) {
  const a = await actor(client, id);
  if (a.role === "pending") return { actor: a, snapshot: null, report: null };
  const db = await adminClient();
  const b = bounds();
  const [s, r] = await Promise.all([
    snapshot(),
    db.rpc("pos_daily_report", { _from: b.from, _to: b.to }),
  ]);
  if (r.error) throw Error("Daily report could not load.");
  return { actor: a, snapshot: s, report: r.data };
}
export async function execute(client: Client, id: string, c: Command) {
  const a = await actor(client, id);
  if (a.role === "pending")
    throw Error("Admin must assign an active role before you can use the till.");
  if (
    [
      "saveItem",
      "saveMember",
      "deleteMember",
      "deleteItem",
      "category",
      "tax",
      "settings",
      "tableSettings",
      "openingStock",
      "stockCounts",
      "openBottle",
      "physicalBottle",
      "clearLegacy",
      "reopenDay",
      "editOpen",
    ].includes(c.type) &&
    !(c.type === "openBottle" && c.pegs === undefined) &&
    !a.isAdmin
  )
    throw Error("Only designated Admin accounts can change configuration.");
  const db = await adminClient();
  const s = await snapshot();
  if (c.revision !== s.revision) throw Error("Till changed. Refresh and try again.");
  if (needsApproval(c, s)) {
    if (!privileged(a.role, a.isAdmin)) throw Error("Manager or Admin approval required.");
    await verifyPin(a, c.pin ?? "");
  }
  if (c.type === "counter") {
    if (a.role === "captain") throw Error("Captains cannot open the register or drawer.");
    if (c.action === "Take Over Counter" && !a.isAdmin)
      throw Error("Only Admin can take over another operator's counter.");
    await verifyPin(a, c.pin);
  }
  const b = bounds();
  let expected =
    s.catalog.settings.float +
    s.register.cash
      .filter((x) => indiaDay(x.time) === indiaDay(Date.now()))
      .reduce((n, x) => n + x.amount, 0);
  if (c.type === "close") {
    const { data, error } = await db.rpc("pos_daily_report", { _from: b.from, _to: b.to });
    if (error) throw Error("Could not calculate cash for close.");
    const report = data as { payments?: Record<string, number> };
    expected += Number(report.payments?.["Cash"] ?? 0);
    const last = s.register.closes.find((x) => indiaDay(x.time) === indiaDay(Date.now()));
    if (last) throw Error("Today has already been closed. Start the next cash day tomorrow.");
  }
  const result = applyCommand(s, c, a, Date.now(), () => crypto.randomUUID(), expected);
  if (c.type === "print" && c.saleId) {
    const { data, error } = await db
      .from("pos_sales")
      .select("payload")
      .eq("id", c.saleId)
      .single();
    if (error || !data) throw Error("Invoice not found.");
    const sale = data.payload as unknown as Sale;
    result.tickets = [
      {
        kind: "Tax Invoice",
        table: sale.table,
        lines: sale.lines,
        ...(sale.member
          ? {
              member: sale.member,
              charged: {
                subtotal: sale.lines.reduce((sum, l) => sum + l.price * l.qty, 0),
                discount: sale.discount,
                tax: sale.tax,
                total: sale.total,
                memberDiscount: sale.memberDiscount ?? 0,
              },
            }
          : {}),
        discount: sale.lines.length
          ? (sale.discount / sale.lines.reduce((sum, l) => sum + l.price * l.qty, 0)) * 100
          : 0,
      },
    ];
  }
  if (result.pulse && c.type !== "counter") {
    if (s.register.counterOwner !== a.id)
      throw Error(
        "Open Counter Sale before receiving cash, so drawer access is attributed to you.",
      );
    result.counterAction = "Cash Payment Drawer";
  }
  const { data, error } = await db.rpc("pos_commit", {
    _revision: s.revision,
    _catalog: asJson(result.snapshot.catalog),
    _register: asJson(result.snapshot.register),
    _sale: asJson(result.sale),
    _user_id: a.id,
    _name: a.name,
    _email: a.email,
    _role: a.role,
    _action: result.action,
    _counter_action: result.counterAction as unknown as string,
  });
  if (error || data === null)
    throw Error(
      error?.message.includes("Till changed")
        ? "Till changed. Refresh and try again."
        : "Cloud save failed. Nothing was changed.",
    );
  result.snapshot.revision = data;
  return { ...result, snapshot: result.snapshot };
}
export async function changeStaff(
  client: Client,
  id: string,
  data: { userId: string; role: string; pin?: string; password: string },
) {
  const a = await actor(client, id);
  if (!a.isAdmin) throw Error("Designated Admin access required.");
  await verifyPassword(a, data.password);
  const db = await adminClient();
  const {
    data: { user },
    error,
  } = await db.auth.admin.getUserById(data.userId);
  if (error || !user || !user.email_confirmed_at)
    throw Error("Staff must create and confirm their account first.");
  const { data: reservation } = await db
    .from("owner_reservations")
    .select("email")
    .eq("email", (user.email ?? "").toLowerCase())
    .maybeSingle();
  if (data.role === "admin" && !reservation)
    throw Error("Only designated Admin emails can receive Admin access.");
  if (data.userId === id && data.role !== "admin")
    throw Error("You cannot revoke your own Admin access.");
  let pinHash: string | null = null;
  if (data.pin) {
    const salt = randomBytes(24).toString("hex");
    const derived = (await slow(data.pin, salt, 64)) as Buffer;
    pinHash = salt + ":" + derived.toString("hex");
  }
  const { error: changeError } = await db.rpc("pos_change_staff", {
    _actor: a.id,
    _actor_name: a.name,
    _target: data.userId,
    _role: data.role,
    _pin_hash: pinHash as unknown as string,
  });
  if (changeError) throw Error(changeError.message);
  return { ok: true, userId: data.userId, role: data.role, hasPin: !!data.pin };
}
export async function adminData(client: Client, id: string, offset: number) {
  const a = await actor(client, id);
  if (!a.isAdmin) throw Error("Designated Admin access required.");
  const db = await adminClient();
  const [staff, logs, audit] = await Promise.all([
    client.rpc("pos_staff_directory", { _offset: offset }),
    db
      .from("counter_access_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id")
      .range(offset, offset + 99),
    db
      .from("pos_audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id")
      .range(offset, offset + 99),
  ]);
  const recordsError = staff.error ?? logs.error ?? audit.error;
  if (recordsError) throw Error(recordsError.message);
  return { staff: staff.data as StaffRow[], logs: logs.data as Log[], audit: audit.data as Log[] };
}
export async function salesPage(
  client: Client,
  id: string,
  o: { offset: number; credit: boolean; today: boolean; date?: string | undefined },
) {
  const a = await actor(client, id);
  if (a.role === "pending") throw Error("Staff role required.");
  const db = await adminClient();
  let q = db
    .from("pos_sales")
    .select("payload")
    .order("created_at", { ascending: false })
    .order("id")
    .range(o.offset, o.offset + 99);
  if (o.today || o.date) {
    const b = bounds(o.date);
    q = q.gte("created_at", b.from).lt("created_at", b.to);
  }
  if (o.credit) q = q.contains("payload", { payments: [{ method: "Credit" }] });
  const { data, error } = await q;
  if (error) throw Error("Could not load invoices.");
  return (data ?? []).map((r) => r.payload as unknown as Sale);
}
export async function collect(
  client: Client,
  id: string,
  saleId: string,
  method: "Cash" | "UPI" = "UPI",
) {
  const a = await actor(client, id);
  if (a.role === "pending" || a.role === "captain") throw Error("Cashier access required.");
  const db = await adminClient();
  const { error } = await db.rpc("pos_collect_due", {
    _id: saleId,
    _user_id: id,
    _name: a.name,
    _role: a.role,
    _method: method,
  });
  if (error) throw Error("Could not collect this due. It may already be settled.");
  return { ok: true, method };
}
export async function membershipReport(client: Client, id: string) {
  const a = await actor(client, id);
  if (a.role === "pending") throw Error("Active staff access required.");
  const db = await adminClient();
  const b = bounds();
  const { data, error } = await db.rpc("pos_member_daily_report", { _from: b.from, _to: b.to });
  if (error) throw Error("Could not load membership totals.");
  return data as unknown as MemberReportRow[];
}
