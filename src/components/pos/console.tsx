import { useState, useEffect, type ReactNode } from "react";
import { useHydrated } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  LayoutGrid,
  UtensilsCrossed,
  ReceiptText,
  Package,
  ChartNoAxesCombined,
  Wallet,
  Settings,
  Plus,
  Search,
  Users,
  Clock3,
  ArrowRight,
  Printer,
  Minus,
  Check,
  ShieldCheck,
  Wifi,
  WifiOff,
  LogOut,
  Download,
  MoveRight,
  Merge,
  Split,
  Wine,
  LockKeyhole,
  ChevronDown,
  Keyboard,
  SlidersHorizontal,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import {
  readRegister,
  registerCommand,
  manageStaff,
  readAdmin,
  readSales,
  collectDue,
  readMemberReport,
} from "@/lib/register.functions";
import {
  emptySnapshot,
  withParcel,
  needsApproval,
  indiaDay,
  type Command,
  type StaffRow,
  type TaxSlab,
  type Log,
} from "@/lib/register-model";
import {
  money,
  totals,
  tableName,
  download,
  csv,
  exportExcel,
  type Item,
  type Line,
  type State,
  type Sale,
  sourceSummary,
  requiredSources,
  bottleShortage,
  istDateTime,
  exportDailyReport,
} from "@/lib/pos";
import {
  connectSerial,
  connectUSB,
  openDrawer,
  rawPrint,
  browserPrintReceipt,
} from "@/lib/hardware";
import { setupOfflineShell } from "@/lib/offline";
import { SampleEOD } from "./sample-eod";
import { OfflinePanel } from "./offline-panel";
import {
  prepareDevice,
  syncDeviceEvent,
  readSyncConflicts,
  reviewSyncConflicts,
  offlineHealth,
} from "@/lib/offline.functions";
import {
  publicKey,
  prepareCache,
  currentPrepared,
  offlineCommand,
  offlineLogin,
  isLocked,
  lockOffline,
  invalidateOfflineAccess,
  get,
  put,
  syncCounts,
  pendingEvents,
  appendNote,
  type Working,
} from "@/lib/offline-store";
import { validLease, type SyncReceipt } from "@/lib/offline-model";
import type { Actor } from "@/lib/register-model";
import {
  bottleSizes,
  defaultSource,
  newBottleStock,
  sealedSummary,
  openSummary,
  type BottleCounts,
  sizeName,
  remainingFor,
  type PouringSize,
  pouringSizes,
} from "@/lib/bottle-stock";
import { DailyZReport } from "./daily-z-report";
import { BottleInventory, OpenBottleButton, bottleSheetRows } from "./bottle-inventory";
import { QuickStock } from "./quick-stock";
import { Memberships, MemberLookup } from "./memberships";
import { memberBill, memberLinePrice, localMemberReport, type BillMember } from "@/lib/membership";
import type { Ticket } from "@/lib/register-model";
const isLowStock = (i: Item) =>
  i.unit === "ml"
    ? !i.bottles ||
      bottleSizes.every((size) => i.bottles!.sealed[String(size) as keyof BottleCounts] <= 1)
    : i.stock <= i.low;
export const views = [
  "floor",
  "menu",
  "parcel",
  "bills",
  "inventory",
  "reports",
  "cash",
  "settings",
  "admin",
  "memberships",
];
const labels = [
  "Floor & tables",
  "New order",
  "Parcel",
  "Bills & tabs",
  "Inventory",
  "Reports",
  "Cash drawer",
  "Settings",
  "Admin dashboard",
  "Memberships",
];
const icons = [
  LayoutGrid,
  UtensilsCrossed,
  Package,
  ReceiptText,
  Package,
  ChartNoAxesCombined,
  Wallet,
  Settings,
  ShieldCheck,
  Users,
];
const mods = ["Ice", "Soda", "Water", "Less Spicy", "No Onion", "Extra Lime"];
function Btn({
  children,
  onClick,
  primary = false,
  disabled = false,
  className = "",
}: {
  children: ReactNode;
  onClick: () => void;
  primary?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      disabled={disabled}
      className={"btn " + (primary ? "primary " : "") + className}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
function Field({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string | number;
  onChange: (v: string) => void;
  type?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
function Choice({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label} className="choice-trigger">
          <SelectValue placeholder="Choose…" />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  );
}
function SourceChoices({
  item,
  items,
  sources,
  onChange,
  line,
  busy = false,
  onOpen,
}: {
  busy?: boolean;
  onOpen?: ((id: string, source: PouringSize) => void) | undefined;
  item: Item | null;
  items: Item[];
  sources: Record<string, PouringSize>;
  onChange: (sources: Record<string, PouringSize>) => void;
  line?: Line;
}) {
  if (!item) return null;
  const ingredients = line
    ? requiredSources(item, items, line.ml, line.unit)
    : items.filter((i) =>
        item.variants.some((v) =>
          requiredSources(item, items, v.ml, v.label).some((ingredient) => ingredient.id === i.id),
        ),
      );
  if (!ingredients.length) return null;
  return (
    <>
      {ingredients.map((ingredient) => {
        const b = ingredient.bottles;
        const open = b ? pouringSizes.filter((size) => remainingFor(b, size) > 0) : [];
        // Pegs come from open bottles; sealed sizes are offered only when nothing is open.
        const available = open.length
          ? open
          : b
            ? pouringSizes.filter((size) => b.sealed[String(size) as keyof BottleCounts] > 0)
            : [];
        return (
          <div key={ingredient.id}>
            <Choice
              label={`Select Source Bottle · ${ingredient.name}`}
              value={String(sources[ingredient.id] ?? (b ? defaultSource(b) : ""))}
              onChange={(value) =>
                onChange({ ...sources, [ingredient.id]: Number(value) as PouringSize })
              }
              options={available.map((size) => ({
                value: String(size),
                label: `${sizeName(size)} · ${remainingFor(b!, size) > 0 ? "Open bottle" : b!.sealed[String(size) as keyof BottleCounts] + " sealed btl"}`,
              }))}
            />
            {b && <p className="fineprint">{openSummary(b)}</p>}
            {onOpen && b && <OpenBottleButton item={ingredient} busy={busy} onOpen={onOpen} />}
            {!available.length && (
              <p className="warning">
                No source bottles available. Ask Admin to enter {ingredient.name}'s bottle counts.
              </p>
            )}
          </div>
        );
      })}
      <p className="fineprint">
        Pegs come from the open bottle (2L first). When nothing is open, the next sealed 2L is
        opened automatically.
      </p>
    </>
  );
}
export function POSConsole({
  view,
  onView,
  stockSearch = "",
  onStockSearch = () => {},
  memberSearch = "",
  onMemberSearch = () => {},
}: {
  view: string;
  onView: (v: string) => void;
  stockSearch?: string;
  onStockSearch?: (v: string) => void;
  memberSearch?: string;
  onMemberSearch?: (v: string) => void;
}) {
  const hydrated = useHydrated();
  const qc = useQueryClient();
  const [signed, setSigned] = useState(false);
  const [selected, setSelected] = useState(view === "parcel" ? "PARCEL" : "T1");
  useEffect(() => {
    if (view === "parcel") setSelected("PARCEL");
    else if (view === "menu") setSelected((id) => (id === "PARCEL" ? "T1" : id));
  }, [view]);
  const [modal, setModal] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("All tables");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All items");
  const [item, setItem] = useState<Item | null>(null);
  const [sources, setSources] = useState<Record<string, PouringSize>>({});
  const [sourceLine, setSourceLine] = useState<Line | null>(null);
  const [note, setNote] = useState("");
  const [customer, setCustomer] = useState("");
  const [tender, setTender] = useState("");
  const [payment, setPayment] = useState("Cash");
  const [part, setPart] = useState("");
  const [target, setTarget] = useState("");
  const [pin, setPin] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState<Command | null>(null);
  const [online, setOnline] = useState(true);
  const [localActor, setLocalActor] = useState<Actor | null>(null);
  const [working, setWorking] = useState<Working | null>(null);
  const [deviceReady, setDeviceReady] = useState(false);
  const [queueCount, setQueueCount] = useState(0);
  const [conflictCount, setConflictCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [offlinePanel, setOfflinePanel] = useState(false);
  const [samplePreview, setSamplePreview] = useState(false);
  const [connected, setConnected] = useState("");
  const [receiptText, setReceiptText] = useState("");
  const [now, setNow] = useState(0);
  const [email, setEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [name, setName] = useState("");
  const [signup, setSignup] = useState(false);
  const [forgotPassword, setForgotPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [mode, setMode] = useState("All");
  const [ids, setIds] = useState<string[]>([]);
  const [settings, setSettings] = useState<State["settings"] | null>(null);
  const [catName, setCatName] = useState("");
  const [tax, setTax] = useState<TaxSlab>({
    id: "",
    name: "",
    rate: 0,
    kind: "GST",
    inclusive: false,
  });
  const [cashKind, setCashKind] = useState<"Opening float" | "Pay in" | "Paid out">("Pay in");
  const [amount, setAmount] = useState("");
  const [staffEdit, setStaffEdit] = useState<StaffRow | null>(null);
  const [role, setRole] = useState("cashier");
  const [newPin, setNewPin] = useState("");
  const [offset, setOffset] = useState(0);
  const [adminOffset, setAdminOffset] = useState(0);
  const [exportBusy, setExportBusy] = useState(false);
  const [tableSeats, setTableSeats] = useState("4");
  const prepare = useServerFn(prepareDevice);
  const syncEvent = useServerFn(syncDeviceEvent);
  const health = useServerFn(offlineHealth);
  const conflictRead = useServerFn(readSyncConflicts);
  const conflictReview = useServerFn(reviewSyncConflicts);
  const read = useServerFn(readRegister);
  const cmd = useServerFn(registerCommand);
  const adminRead = useServerFn(readAdmin);
  const salesRead = useServerFn(readSales);
  const staffWrite = useServerFn(manageStaff);
  const dueWrite = useServerFn(collectDue);
  const memberReportRead = useServerFn(readMemberReport);
  const query = useQuery({
    queryKey: ["register"],
    queryFn: () => read(),
    enabled: hydrated && deviceReady && signed && online && queueCount === 0 && conflictCount === 0,
    retry: false,
    refetchInterval: 30000,
  });
  const useLocal = !!localActor && (!online || queueCount > 0 || conflictCount > 0);
  const data =
    useLocal && working
      ? { actor: localActor, snapshot: working.snapshot, report: working.report }
      : !online
        ? undefined
        : query.data;
  const actor = data?.actor;
  const can = !!actor && actor.role !== "pending";
  const isAdmin = actor?.isAdmin === true;
  const snapshot = withParcel(data?.snapshot ?? emptySnapshot());
  const catalog = snapshot.catalog;
  const register = snapshot.register;
  const table = register.tables.find((t) => t.id === selected);
  const bill = memberBill(table?.lines ?? [], table?.discount ?? 0, table?.member);
  const report = (data?.report ?? {}) as {
    total?: number;
    count?: number;
    food?: number;
    bar?: number;
    payments?: Record<string, number>;
    top?: { name: string; qty: number }[];
  };
  const sales = useQuery({
    queryKey: ["sales", offset, view],
    queryFn: () => salesRead({ data: { offset, credit: view === "reports", today: false } }),
    enabled: signed && online && can && (view === "bills" || view === "reports"),
    retry: false,
  });
  const visibleSales = online
    ? sales.data
    : working?.sales
        .filter((s) => view !== "reports" || s.payments.some((p) => p.method === "Credit"))
        .slice(offset, offset + 100);
  const membershipTotals = useQuery({
    queryKey: ["member-report"],
    queryFn: () => memberReportRead(),
    enabled: signed && online && can && view === "reports",
    retry: false,
  });
  const memberRows = online
    ? (membershipTotals.data ?? [])
    : localMemberReport(working?.sales ?? [], now);
  const admins = useQuery({
    queryKey: ["admin", adminOffset],
    queryFn: () => adminRead({ data: { offset: adminOffset } }),
    enabled: signed && online && isAdmin && view === "admin",
    retry: false,
  });
  useEffect(() => {
    if (!hydrated) return;
    void setupOfflineShell().catch(() =>
      setNotice("Offline screen caching is unavailable. Keep this page open during outages."),
    );
    const net = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine)
        void supabase.auth.getSession().then(({ data }) => setSigned(!!data.session));
    };
    net();
    setNow(Date.now());
    window.addEventListener("online", net);
    window.addEventListener("offline", net);
    const timer = setInterval(() => setNow(Date.now()), 30000);
    if (navigator.onLine) void supabase.auth.getUser().then(({ data }) => setSigned(!!data.user));
    const onAuth = () =>
      void supabase.auth.getSession().then(({ data }) => {
        setSigned(!!data.session);
        if (!data.session) {
          setModal("");
          setNotice("");
          setPin("");
          setPassword("");
        }
      });
    window.addEventListener("pos-auth-changed", onAuth);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", net);
      window.removeEventListener("offline", net);
      window.removeEventListener("pos-auth-changed", onAuth);
    };
  }, [hydrated]);
  useEffect(() => {
    if (!hydrated) return;
    const load = async () => {
      const [w, counts, p] = await Promise.all([
        get<Working>("meta", "working"),
        syncCounts(),
        currentPrepared(),
      ]);
      setWorking(w ?? null);
      setDeviceReady(true);
      setQueueCount(counts.queued);
      setConflictCount(counts.conflicts);
      if (p && (!validLease(p.lease, Date.now()) || isLocked(p))) setLocalActor(null);
    };
    void load().catch(() => setDeviceReady(true));
    window.addEventListener("pos-offline-changed", load);
    const timer = setInterval(() => void load().catch(() => {}), 30000);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pos-offline-changed", load);
    };
  }, [hydrated]);
  useEffect(() => {
    if (!query.data?.snapshot || !online || queueCount || conflictCount) return;
    void (async () => {
      const previous = await get<Working>("meta", "working");
      const w: Working = {
        ...(previous?.completeDay ? { completeDay: previous.completeDay } : {}),
        snapshot: query.data!.snapshot!,
        report: query.data!.report,
        sales: (await get<Sale[]>("meta", "todaySales")) ?? [],
      };
      await put("meta", "working", w);
      setWorking(w);
    })();
  }, [query.data, online, queueCount, conflictCount]);
  useEffect(() => {
    if (!hydrated || !signed) return;
    let cancelled = false;
    const ping = async () => {
      try {
        const p = await currentPrepared();
        const checked = await health({ data: { ...(p ? { leaseId: p.lease.id } : {}) } });
        if (p && !checked.leaseValid) {
          await invalidateOfflineAccess(p.lease.actor.id);
          if (!cancelled) setLocalActor(null);
        }
        if (!cancelled) setOnline(true);
      } catch {
        if (!cancelled) setOnline(false);
      }
    };
    const timer = setInterval(() => {
      if (navigator.onLine) void ping();
    }, 60000);
    if (navigator.onLine) void ping();
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [hydrated, signed, health]);
  useEffect(() => {
    if (!online || !signed || !queueCount || conflictCount || syncing) return;
    let stopped = false;
    setSyncing(true);
    void (async () => {
      let count = 0;
      try {
        for (const e of await pendingEvents()) {
          if (stopped) break;
          const receipt = await syncEvent({ data: e });
          await put("receipts", e.event_id, receipt);
          if (receipt.status !== "synced") {
            setNotice(receipt.reason);
            break;
          }
          count++;
        }
        if (count) setNotice("Back online — " + count + " offline actions synced");
        if (
          !(await pendingEvents()).length &&
          !(await syncCounts()).conflicts
        ) {
          const fresh = await read();
          qc.setQueryData(["register"], fresh);
          const w = await get<Working>("meta", "working");
          if (fresh.snapshot && w)
            await put("meta", "working", { ...w, snapshot: fresh.snapshot, report: fresh.report });
          setLocalActor(null);
        }
        window.dispatchEvent(new Event("pos-offline-changed"));
      } catch (e) {
        setNotice(e instanceof Error ? e.message : "Sync paused; actions remain on this device.");
        setOnline(false);
      } finally {
        setSyncing(false);
      }
    })();
    return () => {
      stopped = true;
    };
  }, [online, signed, queueCount, conflictCount]);
  const remoteConflicts = useQuery({
    queryKey: ["sync-conflicts"],
    queryFn: () => conflictRead({ data: { offset: 0 } }),
    enabled: online && signed && isAdmin && view === "admin",
    retry: false,
  });
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["register"] });
    void qc.invalidateQueries({ queryKey: ["sales"] });
    void qc.invalidateQueries({ queryKey: ["admin"] });
    void qc.invalidateQueries({ queryKey: ["member-report"] });
  };
  function ticket(
    kind: string,
    tab: string,
    lines: Line[],
    discount = 0,
    copy = false,
    member?: BillMember,
    charged?: Ticket["charged"],
  ) {
    if (!lines.length) return;
    const relevant =
      kind === "Tax Invoice"
        ? lines
        : lines.filter((l) => (kind === "KOT" ? l.kind === "food" : l.kind === "drink"));
    if (!relevant.length) return;
    const t = charged ?? memberBill(relevant, discount, member);
    const text = [
      catalog.settings.name,
      catalog.settings.header ?? "Bar & Restaurant",
      kind + (copy ? " · COPY" : ""),
      tab,
      ...(member && kind === "Tax Invoice" ? [`Member ${member.number} · ${member.name}`] : []),
      new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
      ...(catalog.settings.gstin ? ["GSTIN " + catalog.settings.gstin] : []),
      ...(catalog.settings.fssai ? ["FSSAI " + catalog.settings.fssai] : []),
      ...relevant.map(
        (l) =>
          `${l.qty} × ${l.name} (${l.unit})${kind === "Tax Invoice" ? " " + money(l.price * l.qty) : ""}${sourceSummary(l, catalog.items) ? "\n  Source: " + sourceSummary(l, catalog.items) : ""}${l.note ? "\n  " + l.note : ""}`,
      ),
      ...(kind === "Tax Invoice"
        ? [
            "Subtotal " + money(t.subtotal),
            "Discount " + money(t.discount),
            ...(member ? ["Member benefit " + money(t.memberDiscount)] : []),
            "Tax " + money(t.tax),
            "TOTAL " + money(t.total),
            catalog.settings.footer,
          ]
        : []),
    ].join("\n");
    setReceiptText(text);
    if (connected) {
      void rawPrint(text).catch((e) => {
        setNotice(e instanceof Error ? e.message : "Print failed");
        setModal("receiptPreview");
      });
      return text;
    }
    setModal("receiptPreview");
    return text;
  }
  const mutation = useMutation({
    networkMode: "always",
    mutationFn: async (c: Command) => {
      if (!online || queueCount) return offlineCommand(c);
      if ((await pendingEvents()).length)
        throw Error("Sync pending device actions before changing the online till.");
      const r = await cmd({ data: c });
      if (actor)
        await appendNote(actor, r.action, c).catch(() =>
          setNotice("Cloud saved; local backup unavailable."),
        );
      return r;
    },
    onSuccess: async (r, c) => {
      if (online && c.password) {
        try {
          const lease = await prepare({
            data: {
              password: c.password,
              ...(c.type === "counter" && c.pin ? { pin: c.pin } : {}),
              publicKey: (await publicKey()) as Record<string, unknown>,
            },
          });
          await prepareCache(
            lease,
            c.password,
            c.type === "counter" ? c.pin || undefined : undefined,
          );
        } catch {
          setNotice("Action saved; prepare offline access separately.");
        }
      }
      if (!online || queueCount) {
        const p = await currentPrepared();
        setWorking((w) => (w ? { ...w, snapshot: r.snapshot } : w));
        setLocalActor(p?.lease.actor ?? null);
        window.dispatchEvent(new Event("pos-offline-changed"));
      } else if (data) {
        qc.setQueryData(["register"], { ...data, snapshot: r.snapshot });
        const w = await get<Working>("meta", "working");
        if (w) {
          const next = {
            ...w,
            snapshot: r.snapshot,
            sales: r.sale ? [r.sale, ...w.sales] : w.sales,
          };
          await put("meta", "working", next);
          await put("meta", "todaySales", next.sales);
          setWorking(next);
        }
      }

      if (r.counterAction === "Opened Counter") {
        setSelected("COUNTER");
        onView("menu");
      }
      setModal("");
      setPending(null);
      setPin("");
      setPassword("");
      setNotice(r.message);
      invalidate();
      const receiptCopies = r.tickets
        .map((t) =>
          ticket(
            t.kind,
            /^T\d+$/.test(t.table) ? tableName(t.table) : t.table,
            t.lines,
            t.discount ?? table?.discount ?? 0,
            false,
            t.member,
            t.charged,
          ),
        )
        .filter((text): text is string => !!text);
      if (receiptCopies.length > 1)
        setReceiptText(receiptCopies.join("\n\n------------------------------\n\n"));
      if (r.pulse) {
        if (connected)
          void openDrawer(r.snapshot.catalog.settings.drawerPin)
            .then(() => setNotice(r.message + " Drawer pulse sent."))
            .catch((e) =>
              setNotice(
                "Cloud action recorded, but drawer pulse failed: " +
                  (e instanceof Error ? e.message : "hardware unavailable"),
              ),
            );
        else setNotice(r.message + " No direct printer connected; drawer did not open.");
      }
    },
    onError: (e) => {
      setPassword("");
      setPin("");
      setNotice(e instanceof Error ? e.message : "Cloud action failed.");
    },
  });
  const staffMutation = useMutation({
    networkMode: "always",
    mutationFn: (d: Parameters<typeof staffWrite>[0]) => {
      if (!online) throw Error("Staff access changes require online verification.");
      return staffWrite(d);
    },
    onSuccess: async (r) => {
      qc.setQueriesData<{ staff: StaffRow[] }>({ queryKey: ["admin"] }, (old) =>
        old
          ? {
              ...old,
              staff: old.staff.map((s) =>
                s.user_id === r.userId
                  ? {
                      ...s,
                      role: r.role === "pending" ? null : r.role,
                      enabled: r.role !== "pending",
                      has_pin: s.has_pin || r.hasPin,
                    }
                  : s,
              ),
            }
          : old,
      );
      let cacheFailed = false;
      try {
        await invalidateOfflineAccess(r.userId);
        if (localActor?.id === r.userId) setLocalActor(null);
      } catch {
        cacheFailed = true;
      }
      setModal("");
      setPassword("");
      setNewPin("");
      setNotice(
        cacheFailed
          ? "Staff access saved online. Local access could not be cleared; reconnect before offline use."
          : "Staff access saved. Updated users must prepare offline access again.",
      );
      await qc.invalidateQueries({ queryKey: ["admin"] });
      void qc.invalidateQueries({ queryKey: ["register"] });
    },
    onError: (e) => {
      setPassword("");
      setNewPin("");
      setNotice(e instanceof Error ? e.message : "Role update failed");
    },
  });
  const dueMutation = useMutation({
    networkMode: "always",
    mutationFn: ({ id, method }: { id: string; method: "Cash" | "UPI" }) => {
      if (!online) throw Error("Historical Khata collection needs online access.");
      return dueWrite({ data: { id, method } });
    },
    onSuccess: (_result, { method }) => {
      setNotice("Khata payment recorded as received via " + method + ".");
      invalidate();
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "Collection failed"),
  });
  const busy = mutation.isPending || staffMutation.isPending || dueMutation.isPending || syncing;
  const [shortage, setShortage] = useState<{ command: Command; id: string } | null>(null);
  function shortFor(c: Command) {
    const { items } = snapshot.catalog;
    const tables = snapshot.register.tables;
    let added: Line | undefined;
    if (c.type === "quantity" && c.delta === 1)
      added = tables.find((t) => t.id === c.table)?.lines.find((l) => l.id === c.lineId);
    else if (c.type === "add" && c.table !== "PARCEL") {
      const found = items.find((i) => i.id === c.itemId);
      const v = found?.variants[c.variant];
      if (found && v)
        added = { itemId: found.id, ml: v.ml, unit: v.label, recipe: found.recipe } as Line;
    }
    return (
      added &&
      bottleShortage(
        items,
        tables.flatMap((t) => t.lines),
        added,
      )
    );
  }
  async function openAndAdd(source?: PouringSize) {
    if (!shortage) return;
    const { command, id } = shortage;
    setShortage(null);
    try {
      let revision = command.revision;
      if (source) {
        const r = await mutation.mutateAsync({ revision, type: "openBottle", id, source });
        revision = r.snapshot.revision;
      }
      await mutation.mutateAsync({ ...command, revision });
    } catch {
      // The mutation's onError already shows the reason to the cashier.
    }
  }
  function send(c: Command) {
    if (!deviceReady) {
      setNotice("Preparing device storage…");
      return;
    }
    if (!can) {
      setNotice("Sign in with a confirmed account; Admin must assign your staff role.");
      setModal("auth");
      return;
    }
    if (conflictCount) {
      setNotice("Resolve sync conflicts before changing this device's till.");
      setOfflinePanel(true);
      return;
    }
    if (!online && !localActor) {
      setNotice("Sign in offline with an account prepared on this device.");
      setModal("auth");
      return;
    }
    const low = shortFor(c);
    if (low) {
      setModal("");
      setShortage({ command: c, id: low.id });
      return;
    }
    if (c.type === "counter" || needsApproval(c, snapshot)) {
      setPending(c);
      setPin("");
      setPassword("");
      setNotice("");
      setModal("pin");
    } else mutation.mutate(c);
  }
  const base = { revision: snapshot.revision };
  const go = (v: string) => {
    setNotice("");
    setSearch("");
    setOffset(0);
    if (v === "parcel") setSelected("PARCEL");
    onView(v);
  };
  function selectTable(id: string) {
    if (id === "COUNTER" && register.counterOwner !== actor?.id) {
      send({
        ...base,
        type: "counter",
        action: register.counterOwner && isAdmin ? "Take Over Counter" : "Opened Counter",
        pin: "",
      });
      return;
    }
    setSelected(id);
  }
  function newOrder() {
    const t = register.tables.find((t) => /^T\d+$/.test(t.id) && t.status === "available");
    if (t) {
      setSelected(t.id);
      go("menu");
    } else setNotice("All twelve tables are occupied. Use Counter Sale if available.");
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key === "F9") {
        e.preventDefault();
        send({ ...base, type: "counter", action: "Manual Drawer Open", pin: "" });
      }
      if (e.key === "F2") {
        e.preventDefault();
        newOrder();
      }
      if (e.key === "F8") {
        e.preventDefault();
        if (table?.lines.length) {
          setMode("All");
          setModal("payment");
        }
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const istDay = (time: number) =>
    new Date(time).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const [reportDay, setReportDay] = useState(() => istDay(Date.now()));
  const [zReport, setZReport] = useState<{ day: string; sales: Sale[] } | null>(null);
  async function downloadDaily(pdf = false) {
    setExportBusy(true);
    try {
      let all: Sale[] = online
        ? []
        : (working?.sales ?? []).filter((s) => istDay(s.time) === reportDay);
      while (online) {
        const page = await salesRead({
          data: { offset: all.length, credit: false, today: false, date: reportDay },
        });
        if (!page.length) break;
        all = all.concat(page);
      }
      if (pdf) {
        setZReport({ day: reportDay, sales: all });
        return;
      }
      await exportDailyReport(all, reportDay);
      setNotice(
        online
          ? `Daily report downloaded: ${all.length} bills.`
          : "Daily report downloaded from this device only; it may be incomplete.",
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not download the report.");
    } finally {
      setExportBusy(false);
    }
  }
  async function exportInvoices(excel = false) {
    setExportBusy(true);
    try {
      let all: Sale[] = [];
      let off = 0;
      if (!online) all = working?.sales ?? [];
      for (; online;) {
        const page = await salesRead({ data: { offset: off, credit: false, today: true } });
        if (!page.length) break;
        all = all.concat(page);
        off += page.length;
      }
      if (excel) await exportExcel(all);
      else
        download(
          csv([
            [
              "Invoice",
              "Table",
              "Server date",
              "Total",
              "Tax",
              "Payment",
              "Customer",
              "Member number",
              "Member name",
              "Member discount",
            ],
            ...all.map((s) => [
              s.id,
              s.table,
              istDateTime(s.time),
              s.total,
              s.tax,
              s.payments.map((p) => p.method + ": " + p.amount).join("; "),
              s.customer,
              s.member?.number ?? "",
              s.member?.name ?? "",
              s.memberDiscount ?? 0,
            ]),
          ]),
          "bandobast-sales.csv",
        );
      setNotice(
        online
          ? "Today’s invoices exported from Cloud."
          : "Device-cached invoices exported; sync before final accounting.",
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Export failed. No file was offered.");
    } finally {
      setExportBusy(false);
    }
  }
  async function exportLogs() {
    setExportBusy(true);
    try {
      let logs: Log[] = [];
      let off = 0;
      for (;;) {
        const p = await adminRead({ data: { offset: off } });
        if (!p.logs.length) break;
        logs = logs.concat(p.logs);
        off += p.logs.length;
      }
      download(
        csv([
          ["User ID", "Name", "Email", "Role", "Action", "Server time — IST (UTC+05:30)"],
          ...logs.map((l) => [
            l.user_id,
            l.user_name,
            l.user_email ?? "",
            l.assigned_role ?? "",
            l.action,
            istDateTime(Date.parse(l.created_at)),
          ]),
        ]),
        "counter-access-logs.csv",
      );
      setNotice("Counter access log exported.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Log export failed.");
    } finally {
      setExportBusy(false);
    }
  }
  function newItem() {
    setItem({
      id: crypto.randomUUID(),
      name: "",
      category: catalog.categories[0] ?? "",
      kind: "food",
      price: 0,
      unit: "plate",
      tax: 0,
      inclusive: false,
      taxKind: "GST",
      stock: 0,
      opening: 0,
      low: 0,
      variants: [
        { label: "Full", price: 0, ml: 0 },
        { label: "Half", price: 0, ml: 0 },
      ],
      recipe: [],
    });
    setModal("edit");
  }
  const statusCounts = {
    available: register.tables.filter((t) => /^T\d+$/.test(t.id) && t.status === "available")
      .length,
    running: register.tables.filter((t) => /^T\d+$/.test(t.id) && t.status === "running").length,
    printed: register.tables.filter((t) => /^T\d+$/.test(t.id) && t.status === "printed").length,
  };
  const paymentLines =
    mode === "By item"
      ? (table?.lines.filter((l) => ids.includes(l.id)) ?? [])
      : mode === "Food vs liquor"
        ? (table?.lines.filter((l) => l.kind === "food") ?? [])
        : mode === "Equally"
          ? (table?.lines.map((l) => ({ ...l, qty: l.qty / 2, sent: l.sent / 2 })) ?? [])
          : (table?.lines ?? []);
  const collectTotal = memberBill(
    paymentLines,
    table?.discount ?? 0,
    table?.member,
    table?.lines ?? [],
  ).total;
  function settle() {
    send({
      ...base,
      type: "settle",
      table: selected,
      mode: mode as "All" | "By item" | "Equally" | "Food vs liquor",
      ids,
      method: payment as "Cash" | "UPI" | "Card" | "Split" | "Credit",
      tender: Number(tender),
      cash: Number(part),
      customer,
    });
  }
  function startPayment(split = false) {
    setMode(split ? "By item" : "All");
    setIds([]);
    setTender("");
    setPart("");
    setCustomer("");
    setPayment("Cash");
    setModal(split ? "split" : "payment");
  }
  const stockExport = () =>
    download(csv(bottleSheetRows(catalog.items, Date.now())), "bandobast-stock.csv");
  const locked = (
    <div className="empty-state">
      <LockKeyhole size={32} />
      <h2>Admin access only</h2>
      <p>Only designated Admin accounts can change menu, rates, tax slabs and settings.</p>
      <Btn onClick={() => setModal("auth")}>Sign in as Admin</Btn>
    </div>
  );
  return (
    <div className="pos-shell">
      {samplePreview && <SampleEOD onClose={() => setSamplePreview(false)} />}
      {offlinePanel && can && (signed || !!localActor) && (
        <OfflinePanel
          onClose={() => setOfflinePanel(false)}
          admin={isAdmin}
          online={online}
          onPrepare={async (input) => {
            if (queueCount || conflictCount)
              throw Error("Sync or review pending actions before preparing this account again.");
            const lease = await prepare({ data: input });
            let invoices: Sale[] = [];
            let offset = 0;
            for (;;) {
              const page = await salesRead({ data: { offset, credit: false, today: true } });
              if (!page.length) break;
              invoices.push(...page);
              offset += page.length;
            }
            const fresh = await read();
            if (fresh.snapshot) {
              await put("meta", "working", {
                snapshot: fresh.snapshot,
                report: fresh.report,
                sales: invoices,
                completeDay: indiaDay(Date.now()),
              });
              await put("meta", "todaySales", invoices);
              qc.setQueryData(["register"], fresh);
            }
            return lease;
          }}
          onReview={async (ids, password) => {
            await conflictReview({ data: { ids, password } });
          }}
          onReload={async () => {
            const fresh = await read();
            qc.setQueryData(["register"], fresh);
            if (fresh.snapshot)
              await put("meta", "working", {
                snapshot: fresh.snapshot,
                report: fresh.report,
                sales: [],
              });
            setLocalActor(null);
            window.dispatchEvent(new Event("pos-offline-changed"));
          }}
        />
      )}
      <aside className="rail">
        <button className="brand-mark" onClick={() => go("floor")} aria-label="Bandobast home">
          B<span>•</span>
        </button>
        <div className="rail-links">
          {views.map((v, i) => {
            const Icon = icons[i] ?? LayoutGrid;
            return (
              <button
                key={v}
                className={"rail-link " + (view === v ? "active" : "")}
                aria-label={labels[i]}
                onClick={() => go(v)}
              >
                <Icon size={21} />
                <span>
                  {
                    [
                      "Floor",
                      "Order",
                      "Parcel",
                      "Bills",
                      "Stock",
                      "Reports",
                      "Cash",
                      "Settings",
                      "Admin",
                      "Members",
                    ][i]
                  }
                </span>
              </button>
            );
          })}
        </div>
        <button
          className="rail-link bottom"
          aria-label="Keyboard shortcuts"
          onClick={() => setModal("shortcuts")}
        >
          <Keyboard size={21} />
          <span>Shortcuts</span>
        </button>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="business">
            <strong>
              {catalog.settings.name}
              <span> BAR & RESTAURANT</span>
            </strong>
            <span className="business-sub">
              Point of sale <span className="sep">/</span> Maharashtra
            </span>
          </div>
          <div className="top-right">
            <span className={"connection " + (!online ? "offline" : "")}>
              {online ? <Wifi size={14} /> : <WifiOff size={14} />}{" "}
              {online ? "Online" : "Offline · device mode"}
            </span>
            <button
              className="btn printer-connect"
              aria-label={connected ? "Printer connected · " + connected : "Connect printer"}
              onClick={() => {
                setNotice("");
                setModal("printer");
              }}
            >
              <Printer size={16} />
              <span>{connected ? "Printer · " + connected : "Connect printer"}</span>
            </button>
            <div className="header-divider" />
            <span className="date">
              {now
                ? new Date(now).toLocaleDateString("en-IN", {
                    timeZone: "Asia/Kolkata",
                    day: "numeric",
                    month: "short",
                  })
                : "—"}
              <small>
                {now
                  ? new Date(now).toLocaleTimeString("en-IN", {
                      timeZone: "Asia/Kolkata",
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "—"}
              </small>
            </span>
            <button
              className={
                "sync-status " +
                (syncing
                  ? "syncing"
                  : !online || queueCount || conflictCount
                    ? "offline"
                    : "synced")
              }
              onClick={() => {
                if (can && (signed || localActor)) setOfflinePanel(true);
                else setModal("auth");
              }}
            >
              {syncing
                ? "Syncing…"
                : conflictCount
                  ? "Sync Conflicts · " + conflictCount
                  : !online
                    ? "Offline — " + queueCount + " actions queued"
                    : queueCount
                      ? queueCount + " actions queued"
                      : "Synced"}
            </button>
            <button className="staff-switch" onClick={() => setModal("auth")}>
              <span className="avatar">{actor?.name.slice(0, 1) ?? "S"}</span>
              <span>
                {actor?.name ?? "Sign in"}
                <small>
                  {actor ? (actor.isAdmin ? "Admin" : actor.role) : "Staff account required"}
                </small>
              </span>
              <ChevronDown size={15} />
            </button>
          </div>
        </header>
        <div className="console-body">
          <main className="main-content">
            <div className="page-heading">
              <div>
                <div className="eyebrow">
                  SERVICE REGISTER <span className="live-dot" /> CLOUD
                </div>
                <h1>{labels[views.indexOf(view)] ?? "Floor & tables"}</h1>
                <p>
                  {view === "floor"
                    ? "One counter. Twelve tables. A smooth flow of service."
                    : view === "menu"
                      ? `Taking orders for ${tableName(selected)}`
                      : view === "parcel"
                        ? "Takeaway orders · Separate Parcel rates · Sealed 90ml, 180ml and 750ml liquor bottles only."
                        : view === "inventory"
                          ? "Update shelf counts directly. Save all your changes together."
                          : view === "memberships"
                            ? "Member benefits, ready at checkout. Admin-only directory editing."
                            : view === "admin"
                              ? "Staff access and exact server-time counter records."
                              : "Every order and every rupee, accounted for."}
                </p>
              </div>
              <div className="heading-actions">
                {view === "floor" && (
                  <Btn primary disabled={busy || !can} onClick={newOrder}>
                    <Plus size={18} /> New order <kbd>F2</kbd>
                  </Btn>
                )}
                {view === "inventory" && isAdmin && (
                  <>
                    <Btn onClick={() => setModal("categories")}>Categories & taxes</Btn>
                    <Btn primary onClick={newItem}>
                      <Plus size={17} /> Add item
                    </Btn>
                  </>
                )}
                {(view === "reports" || view === "bills") && (
                  <>
                    <Btn disabled={!can || exportBusy} onClick={() => void exportInvoices()}>
                      <Download size={16} /> Export CSV
                    </Btn>
                    <Btn disabled={!can || exportBusy} onClick={() => void exportInvoices(true)}>
                      Excel
                    </Btn>
                  </>
                )}
              </div>
            </div>
            {!signed && !localActor && hydrated && (
              <div className="warning">
                Sign in to load the protected Cloud till. The floor below is empty, not sample
                service data.{" "}
                <button className="text-btn" onClick={() => setModal("auth")}>
                  Staff sign in
                </button>
              </div>
            )}
            {signed && online && !useLocal && query.isPending && (
              <div className="warning">Loading the Cloud till…</div>
            )}
            {online && query.error && (
              <div className="warning">
                {query.error instanceof Error ? query.error.message : "Could not load register."}
                <Btn onClick={() => void query.refetch()}>Retry Cloud load</Btn>
              </div>
            )}
            {signed && actor?.role === "pending" && (
              <div className="warning">
                Your account is confirmed, but an Admin must assign an active role before you can
                access the register.
              </div>
            )}
            {view === "floor" && (
              <>
                <div className="stats-grid revised-stats">
                  {[
                    ["Available", statusCounts.available, "Ready for guests", "available"],
                    ["Running", statusCounts.running, "Orders in service", "running"],
                    ["Bill printed", statusCounts.printed, "Awaiting payment", "printed"],
                  ].map(([label, n, sub, status]) => (
                    <button
                      key={String(status)}
                      className={"stat-card " + status}
                      onClick={() => setFilter(filter === label ? "All tables" : String(label))}
                    >
                      <div>
                        <span className="status-dot" />
                        {label}
                      </div>
                      <strong>{String(n).padStart(2, "0")}</strong>
                      <small>{sub}</small>
                    </button>
                  ))}
                </div>
                <section className="floor-section">
                  <div className="section-title">
                    <Wine size={16} />
                    <h2>Counter Sale</h2>
                    <div />
                    <span>Direct walk-in billing</span>
                  </div>
                  <div className="counter-card">
                    <div>
                      <strong>Counter Sale</strong>
                      <p>
                        {register.counterOwner
                          ? register.counterOwner === actor?.id
                            ? "Open · You are the operator"
                            : isAdmin
                              ? "Open · Another operator · Take over with your PIN"
                              : "Open · Another staff member is operating · Ask Admin to transfer access"
                          : "Closed · Enter your staff PIN to open"}
                      </p>
                    </div>
                    <Btn
                      primary
                      disabled={
                        busy ||
                        !can ||
                        (!!register.counterOwner && register.counterOwner !== actor?.id && !isAdmin)
                      }
                      onClick={() => {
                        if (register.counterOwner === actor?.id) {
                          setSelected("COUNTER");
                          go("menu");
                        } else
                          send({
                            ...base,
                            type: "counter",
                            action:
                              register.counterOwner && isAdmin
                                ? "Take Over Counter"
                                : "Opened Counter",
                            pin: "",
                          });
                      }}
                    >
                      {register.counterOwner === actor?.id
                        ? "Go to counter"
                        : register.counterOwner && isAdmin
                          ? "Take over counter"
                          : "Open Counter Sale"}{" "}
                      <ArrowRight size={17} />
                    </Btn>
                    {(register.counterOwner === actor?.id ||
                      (isAdmin && !!register.counterOwner)) && (
                      <Btn
                        disabled={busy}
                        onClick={() =>
                          send({ ...base, type: "counter", action: "Closed Counter", pin: "" })
                        }
                      >
                        Close counter
                      </Btn>
                    )}
                  </div>
                </section>
                <section className="floor-section">
                  <div className="section-title">
                    <UtensilsCrossed size={16} />
                    <h2>12 Tables</h2>
                    <span>Table 1–12</span>
                    <div />
                  </div>
                  <div className="floor-toolbar">
                    <div className="search-box">
                      <Search size={17} />
                      <input
                        aria-label="Search tables"
                        placeholder="Search table or guest…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </div>
                    <button
                      className="filter-btn"
                      onClick={() => setFilter(filter === "All tables" ? "Running" : "All tables")}
                    >
                      <SlidersHorizontal size={16} />
                      {filter}
                    </button>
                  </div>
                  <div className="table-grid">
                    {register.tables
                      .filter(
                        (t) =>
                          /^T\d+$/.test(t.id) &&
                          (filter === "All tables" ||
                            t.status ===
                              (
                                {
                                  Running: "running",
                                  Available: "available",
                                  "Bill printed": "printed",
                                } as Record<string, string>
                              )[filter]) &&
                          (tableName(t.id).toLowerCase().includes(search.toLowerCase()) ||
                            t.guest.toLowerCase().includes(search.toLowerCase())),
                      )
                      .map((t) => (
                        <button
                          key={t.id}
                          aria-label={tableName(t.id)}
                          className={
                            "table-tile " + t.status + (selected === t.id ? " selected" : "")
                          }
                          onClick={() => selectTable(t.id)}
                          onDoubleClick={() => {
                            selectTable(t.id);
                            go("menu");
                          }}
                        >
                          <div className="tile-top">
                            <span>{tableName(t.id)}</span>
                            <span className="tile-seats">
                              <Users size={13} />
                              {t.seats}
                            </span>
                          </div>
                          <span className="tile-status">
                            <span className="status-dot" />
                            {t.status === "printed"
                              ? "Printed / awaiting payment"
                              : t.status === "running"
                                ? "Running"
                                : "Available"}
                          </span>
                          {t.lines.length ? (
                            <strong>
                              {money(memberBill(t.lines, t.discount, t.member).total)}
                            </strong>
                          ) : (
                            <span className="table-empty">Ready to seat</span>
                          )}
                          <div className="tile-bottom">
                            {t.lines.length && t.started ? (
                              <>
                                <Clock3 size={12} />
                                {Math.max(0, Math.floor((now - t.started) / 60000))} min
                                <span>{t.lines.reduce((n, l) => n + l.qty, 0)} items</span>
                              </>
                            ) : (
                              <>
                                <span>Dine in</span>
                                <Plus size={14} />
                              </>
                            )}
                          </div>
                        </button>
                      ))}
                  </div>
                </section>
                <div className="floor-note">
                  <ShieldCheck size={16} />
                  <span>
                    Authoritative orders, stock and logs live in Cloud. Prepared devices can work
                    offline and save changes.
                  </span>
                </div>
              </>
            )}
            {(view === "menu" || view === "parcel") && (
              <>
                {view === "menu" && (
                  <div className="order-table-selector">
                    {register.tables
                      .filter((t) => t.id !== "PARCEL")
                      .map((t) => (
                        <button
                          key={t.id}
                          className={selected === t.id ? "active" : ""}
                          onClick={() => selectTable(t.id)}
                        >
                          {tableName(t.id)}
                          {t.lines.length > 0 && (
                            <small>{money(memberBill(t.lines, t.discount, t.member).total)}</small>
                          )}
                        </button>
                      ))}
                  </div>
                )}
                <div className="search-box menu-search">
                  <Search size={17} />
                  <input
                    aria-label="Search menu"
                    placeholder="Search your menu…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <div className="category-list">
                  {["All items", ...catalog.categories].map((c) => (
                    <button
                      key={c}
                      className={category === c ? "active" : ""}
                      onClick={() => setCategory(c)}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                {catalog.items.some((i) => view !== "parcel" || i.parcelVariants?.length) ? (
                  <div className="menu-grid">
                    {catalog.items
                      .filter(
                        (i) =>
                          (category === "All items" || i.category === category) &&
                          (view !== "parcel" || !!i.parcelVariants?.length) &&
                          i.name.toLowerCase().includes(search.toLowerCase()),
                      )
                      .map((i) => (
                        <button
                          key={i.id}
                          className={"menu-item " + i.kind}
                          disabled={!can || busy}
                          onClick={() => {
                            setItem(i);
                            setSources({});
                            setNote("");
                            setModal("variant");
                          }}
                        >
                          <span className="menu-type">
                            {i.kind === "food" ? <UtensilsCrossed size={18} /> : <Wine size={18} />}{" "}
                            {i.category}
                            <Plus size={17} />
                          </span>
                          <strong>{i.name}</strong>
                          <small>
                            {(view === "parcel" ? i.parcelVariants : i.variants)?.[0]?.label} ·{" "}
                            {i.tax}% {i.taxKind}
                          </small>
                          <div>
                            <b>
                              {money(
                                (view === "parcel" ? i.parcelVariants : i.variants)?.[0]?.price ??
                                  i.price,
                              )}
                            </b>
                            <span className={isLowStock(i) ? "low-text" : ""}>
                              {isLowStock(i) ? "Low stock" : "In stock"}
                            </span>
                          </div>
                        </button>
                      ))}
                  </div>
                ) : (
                  <div className="empty-state">
                    <UtensilsCrossed size={32} />
                    <h2>
                      {view === "parcel" ? "No Parcel items configured" : "No menu items yet"}
                    </h2>
                    <p>
                      {view === "parcel"
                        ? "Admin can open an item in Inventory Manager and configure Parcel Rates. Dine-in rates are never copied automatically."
                        : "Admin can add categories and items in Inventory Manager."}
                    </p>
                    <Btn onClick={() => go("inventory")}>Inventory Manager</Btn>
                  </div>
                )}
              </>
            )}
            {view === "inventory" && (
              <>
                {!isAdmin && (
                  <div className="warning">
                    <LockKeyhole size={16} /> Inventory editing is locked. Only designated Admin
                    accounts can add, edit or delete.
                  </div>
                )}
                <div className="inventory-summary">
                  <span>{catalog.items.length} menu items</span>
                  <span className="low-text">
                    {catalog.items.filter((i) => isLowStock(i)).length} low-stock alerts
                  </span>
                  <Btn disabled={!can} onClick={stockExport}>
                    <Download size={16} /> Stock sheet
                  </Btn>
                  {isAdmin && (
                    <Btn onClick={() => send({ ...base, type: "openingStock" })}>
                      Set opening stock
                    </Btn>
                  )}
                </div>
                <QuickStock
                  items={catalog.items}
                  isAdmin={isAdmin}
                  busy={busy}
                  online={online}
                  search={stockSearch}
                  onSearch={onStockSearch}
                  onSave={async (changes) => {
                    if (!deviceReady || !can || !isAdmin)
                      throw Error("Sign in as Admin to update stock.");
                    if (conflictCount) throw Error("Resolve sync conflicts before saving stock.");
                    if (!online && !localActor)
                      throw Error("Sign in offline with an account prepared on this device.");
                    return mutation.mutateAsync({ ...base, type: "stockCounts", changes });
                  }}
                  onOpen={async (id, source, pegs) => {
                    if (!deviceReady || !can || !isAdmin)
                      throw Error("Sign in as Admin to update stock.");
                    if (conflictCount) throw Error("Resolve sync conflicts before saving stock.");
                    if (!online && !localActor)
                      throw Error("Sign in offline with an account prepared on this device.");
                    return mutation.mutateAsync({ ...base, type: "openBottle", id, source, pegs });
                  }}
                  onOpenFull={(id, source) => send({ ...base, type: "openBottle", id, source })}
                  onEdit={(i) => {
                    setItem(structuredClone(i));
                    setModal("edit");
                  }}
                />
                <details className="stock-details">
                  <summary>Daily bottle sheet & open-bottle checks</summary>
                  <BottleInventory
                    items={catalog.items}
                    isAdmin={isAdmin}
                    busy={busy}
                    onOpen={(id, source) => send({ ...base, type: "openBottle", id, source })}
                    onEditOpen={(id, source, ml, reason) =>
                      send({ ...base, type: "editOpen", id, source, ml, reason })
                    }
                    onClear={(id) => send({ ...base, type: "clearLegacy", id })}
                    onCheck={(id, pegs, source) =>
                      send({
                        ...base,
                        type: "physicalBottle",
                        id,
                        pegs,
                        ...(source ? { source } : {}),
                      })
                    }
                  />
                </details>
                <details className="stock-details">
                  <summary>Menu & prices · {catalog.items.length} items</summary>
                  {catalog.items.length ? (
                    <div className="data-card inventory-card">
                      <div className="inventory-head">
                        <span>ITEM / CATEGORY</span>
                        <span>RATE</span>
                        <span>STOCK</span>
                        <span>TAX</span>
                        <span />
                      </div>
                      {catalog.items.map((i) => (
                        <div className="inventory-row" key={i.id}>
                          <div>
                            <b>{i.name}</b>
                            <small>{i.category}</small>
                          </div>
                          <span>{money(i.price)}</span>
                          <span className={isLowStock(i) ? "low-text" : ""}>
                            {i.unit === "ml"
                              ? i.bottles
                                ? sealedSummary(i.bottles) + " | " + openSummary(i.bottles)
                                : "Configure bottle counts"
                              : `${i.stock} ${i.unit}`}
                          </span>
                          <span>{i.tax}%</span>
                          {isAdmin ? (
                            <button
                              className="text-btn"
                              onClick={() => {
                                setItem(structuredClone(i));
                                setModal("edit");
                              }}
                            >
                              Edit
                            </button>
                          ) : (
                            <LockKeyhole size={16} />
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="empty-state">
                      <Package size={32} />
                      <h2>No menu items yet</h2>
                      <p>
                        No sample categories, items or prices. Admin can create your real menu from
                        scratch.
                      </p>
                      {isAdmin ? (
                        <div className="heading-actions">
                          <Btn onClick={() => setModal("categories")}>Add categories & taxes</Btn>
                          <Btn primary onClick={newItem}>
                            Add your first item
                          </Btn>
                        </div>
                      ) : (
                        <Btn onClick={() => setModal("auth")}>Sign in as Admin</Btn>
                      )}
                    </div>
                  )}
                </details>
              </>
            )}
            {view === "memberships" && (
              <Memberships
                members={catalog.members ?? []}
                items={catalog.items}
                isAdmin={isAdmin}
                busy={busy}
                search={memberSearch}
                onSearch={onMemberSearch}
                onSave={async (c) => {
                  if (!deviceReady || !can || !isAdmin)
                    throw Error("Sign in as Admin to manage members.");
                  if (conflictCount) throw Error("Resolve sync conflicts before changing members.");
                  if (!online && !localActor)
                    throw Error("Sign in offline with a prepared Admin account.");
                  return mutation.mutateAsync({ ...base, ...c });
                }}
              />
            )}
            {view === "bills" && (
              <>
                <div className="data-card">
                  <h2>Open bills</h2>
                  {register.tables
                    .filter((t) => t.lines.length)
                    .map((t) => (
                      <div className="data-row" key={t.id}>
                        <div>
                          <b>{tableName(t.id)}</b>
                          <small>
                            {t.guest || "No guest name"} · {t.lines.length} lines
                          </small>
                        </div>
                        <strong>{money(memberBill(t.lines, t.discount, t.member).total)}</strong>
                        <Btn
                          onClick={() => {
                            selectTable(t.id);
                            go(t.id === "PARCEL" ? "parcel" : "menu");
                          }}
                        >
                          View bill
                        </Btn>
                      </div>
                    ))}
                  {!register.tables.some((t) => t.lines.length) && (
                    <p className="empty-text">No open orders. Select a table to start service.</p>
                  )}
                </div>
                <div className="data-card">
                  <h2>
                    {online ? "Completed Cloud invoices" : "Device-cached invoices · pending sync"}
                  </h2>
                  {sales.error && <p className="warning">Could not load invoices.</p>}
                  {visibleSales?.map((s) => (
                    <div className="data-row" key={s.id}>
                      <div>
                        <b>
                          {s.id.slice(0, 18)} · {s.table}
                        </b>
                        <small>
                          {istDateTime(s.time)} · {s.payments.map((p) => p.method).join(" + ")}
                          {s.member && (
                            <>
                              {" "}
                              · Member {s.member.number} · {s.member.name} · Benefit{" "}
                              {money(s.memberDiscount ?? 0)}
                            </>
                          )}
                        </small>
                      </div>
                      <strong>{money(s.total)}</strong>
                      <Btn
                        onClick={() =>
                          send({
                            ...base,
                            type: "print",
                            table: selected,
                            kind: "Tax Invoice",
                            reprint: true,
                            saleId: s.id,
                          })
                        }
                      >
                        <Printer size={16} /> Reprint
                      </Btn>
                    </div>
                  ))}
                  {!visibleSales?.length && (
                    <p className="empty-text">No completed invoices yet.</p>
                  )}
                  <div className="heading-actions">
                    <Btn
                      disabled={offset === 0}
                      onClick={() => setOffset(Math.max(0, offset - 100))}
                    >
                      Previous
                    </Btn>
                    <Btn
                      disabled={!visibleSales?.length}
                      onClick={() => setOffset(offset + (visibleSales?.length ?? 0))}
                    >
                      Next
                    </Btn>
                  </div>
                </div>
              </>
            )}
            {view === "reports" && (
              <>
                {isAdmin && (
                  <div className="data-card">
                    <h2>Sample EOD report</h2>
                    <p>Illustration only — no changes to live sales or inventory.</p>
                    <Btn onClick={() => setSamplePreview(true)}>
                      Preview Sample EOD Report (Demo)
                    </Btn>
                  </div>
                )}
                {!online && (
                  <p className="fineprint">
                    Cloud report totals may be stale while offline. Pending sales remain in the
                    device log until synced.
                  </p>
                )}
                <div className="data-card">
                  <h2>Daily sales report</h2>
                  <label className="field">
                    <span>Date (IST)</span>
                    <input
                      type="date"
                      value={reportDay}
                      max={istDay(Date.now())}
                      onChange={(e) => setReportDay(e.target.value)}
                    />
                  </label>
                  <Btn
                    disabled={!can || exportBusy || !reportDay}
                    onClick={() => void downloadDaily(true)}
                  >
                    <Download size={16} /> Daily report (PDF)
                  </Btn>
                  <Btn
                    disabled={!can || exportBusy || !reportDay}
                    onClick={() => void downloadDaily()}
                  >
                    <Download size={16} /> Excel
                  </Btn>
                </div>
                <div className="report-stats">
                  <div className="metric">
                    <small>TOTAL SALES · TODAY</small>
                    <strong>{money(Number(report.total ?? 0))}</strong>
                    <span>{report.count ?? 0} settled bills</span>
                  </div>
                  <div className="metric">
                    <small>FOOD SALES</small>
                    <strong>{money(Number(report.food ?? 0))}</strong>
                    <span>Kitchen performance</span>
                  </div>
                  <div className="metric">
                    <small>BAR SALES</small>
                    <strong>{money(Number(report.bar ?? 0))}</strong>
                    <span>Drinks & mixers</span>
                  </div>
                </div>
                <div className="report-columns">
                  <div className="data-card">
                    <h2>Payment breakdown</h2>
                    {["Cash", "UPI", "Card", "Credit"].map((m) => (
                      <div className="payment-report" key={m}>
                        <span>{m}</span>
                        <div>
                          <i
                            style={{
                              width:
                                Math.min(
                                  100,
                                  (Number(report.payments?.[m] ?? 0) / Number(report.total || 1)) *
                                    100,
                                ) + "%",
                            }}
                          />
                        </div>
                        <b>{money(Number(report.payments?.[m] ?? 0))}</b>
                      </div>
                    ))}
                  </div>
                  <div className="data-card">
                    <h2>Top-selling items</h2>
                    {report.top?.map((t) => (
                      <div className="data-row" key={t.name}>
                        <b>{t.name}</b>
                        <span>{t.qty} sold</span>
                      </div>
                    ))}
                    {!report.top?.length && (
                      <p className="empty-text">Your real sales will appear here.</p>
                    )}
                  </div>
                </div>
                <div className="data-card">
                  <h2>Today's membership sales</h2>
                  {!online && (
                    <p className="stock-help">
                      Device-cached sales only; pending online reconciliation.
                    </p>
                  )}
                  {membershipTotals.error && online && (
                    <p className="warning">Could not load membership totals.</p>
                  )}
                  {memberRows.map((r) => (
                    <div
                      className="data-row"
                      key={JSON.stringify([r.member_number, r.member_name])}
                    >
                      <div>
                        <b>
                          {r.member_name} · #{r.member_number}
                        </b>
                        <small>
                          {r.bills} bills · Membership benefit {money(r.discount)}
                        </small>
                      </div>
                      <strong>{money(r.total)}</strong>
                    </div>
                  ))}
                  {!memberRows.length && !membershipTotals.error && (
                    <p className="empty-text">No member sales today.</p>
                  )}
                </div>
                <div className="data-card">
                  <h2>Credit / Khata</h2>
                  {visibleSales?.map((s) => (
                    <div className="data-row" key={s.id}>
                      <div>
                        <b>{s.customer}</b>
                        <small>{s.id.slice(0, 18)}</small>
                      </div>
                      <strong>
                        {money(
                          s.payments
                            .filter((p) => p.method === "Credit")
                            .reduce((n, p) => n + p.amount, 0),
                        )}
                      </strong>
                      <div className="heading-actions">
                        {(["UPI", "Cash"] as const).map((method) => (
                          <Btn
                            key={method}
                            disabled={busy || !online || !can || actor?.role === "captain"}
                            onClick={() => {
                              if (
                                window.confirm(
                                  method === "Cash"
                                    ? "Have you received the full outstanding amount in cash from this customer?"
                                    : "Has this customer paid via UPI outside this app?",
                                )
                              )
                                dueMutation.mutate({ id: s.id, method });
                            }}
                          >
                            {method === "Cash" ? "Record cash received" : "Record UPI received"}
                          </Btn>
                        ))}
                      </div>
                    </div>
                  ))}
                  {!visibleSales?.length && (
                    <p className="empty-text">No outstanding credit found.</p>
                  )}
                  <Btn
                    disabled={!visibleSales?.length}
                    onClick={() => setOffset(offset + (visibleSales?.length ?? 0))}
                  >
                    Next credit page
                  </Btn>
                </div>
                {isAdmin && <Btn onClick={() => go("admin")}>View cancellation & audit trail</Btn>}
              </>
            )}
            {view === "cash" && (
              <>
                <div className="report-stats">
                  <div className="metric">
                    <small>OPENING FLOAT</small>
                    <strong>{money(catalog.settings.float)}</strong>
                    <Btn
                      disabled={!can}
                      onClick={() => {
                        setCashKind("Opening float");
                        setAmount("");
                        setNote("");
                        setModal("cash");
                      }}
                    >
                      Set opening float
                    </Btn>
                  </div>
                  <div className="metric">
                    <small>PAY INS LESS PAID OUTS</small>
                    <strong>{money(register.cash.reduce((n, c) => n + c.amount, 0))}</strong>
                    <span>Current cash day</span>
                  </div>
                  <div className="metric">
                    <small>BLIND DAY-END CLOSE</small>
                    <strong>Count. Close.</strong>
                    <Btn
                      primary
                      disabled={!can}
                      onClick={() => {
                        setAmount("");
                        setModal("close");
                      }}
                    >
                      Close the day
                    </Btn>
                  </div>
                </div>
                <div className="heading-actions cash-actions">
                  <Btn
                    disabled={!can}
                    onClick={() => {
                      setCashKind("Pay in");
                      setAmount("");
                      setNote("");
                      setModal("cash");
                    }}
                  >
                    Cash in / Pay in
                  </Btn>
                  <Btn
                    disabled={!can}
                    onClick={() => {
                      setCashKind("Paid out");
                      setAmount("");
                      setNote("");
                      setModal("cash");
                    }}
                  >
                    Cash out / Paid out
                  </Btn>
                  <Btn
                    disabled={!can}
                    onClick={() =>
                      send({ ...base, type: "counter", action: "Manual Drawer Open", pin: "" })
                    }
                  >
                    <Wallet size={16} /> Open Drawer (F9)
                  </Btn>
                </div>
                <div className="data-card">
                  <h2>Cash ledger</h2>
                  {register.cash.map((c, i) => (
                    <div className="data-row" key={i}>
                      <div>
                        <b>{c.note}</b>
                        <small>{istDateTime(c.time)}</small>
                      </div>
                      <strong>{money(c.amount)}</strong>
                    </div>
                  ))}
                  {!register.cash.length && (
                    <p className="empty-text">No cash movements recorded.</p>
                  )}
                </div>
                <div className="data-card">
                  <h2>Z-reports</h2>
                  {isAdmin &&
                    register.closes.some((c) => indiaDay(c.time) === indiaDay(Date.now())) && (
                      <ReopenDay
                        saved={register.closes.some(
                          (c) => indiaDay(c.time) === indiaDay(Date.now()) && !!c.restore,
                        )}
                        busy={busy || !online}
                        onReopen={(float, reason) =>
                          send({ ...base, type: "reopenDay", float, reason })
                        }
                      />
                    )}
                  {register.closes.map((c) => (
                    <div className="data-row" key={c.time}>
                      <div>
                        <b>
                          {new Date(c.time).toLocaleDateString("en-IN", {
                            timeZone: "Asia/Kolkata",
                          })}
                        </b>
                        <small>
                          Expected {money(c.expected)} · Counted {money(c.actual)}
                        </small>
                      </div>
                      <strong className={c.expected !== c.actual ? "low-text" : ""}>
                        Difference {money(c.actual - c.expected)}
                      </strong>
                    </div>
                  ))}
                </div>
              </>
            )}
            {view === "settings" &&
              (isAdmin ? (
                <>
                  <div className="settings-grid">
                    <div className="data-card">
                      <h2>Business & tax invoice</h2>
                      <p className="muted">
                        Configure your header, GSTIN, FSSAI, footer and receipt width.
                      </p>
                      <Btn
                        onClick={() => {
                          setSettings(structuredClone(catalog.settings));
                          setModal("settings");
                        }}
                      >
                        Edit business settings
                      </Btn>
                      <p className="warning">
                        Confirm Maharashtra liquor tax treatment with your accountant. No sample tax
                        rates are configured.
                      </p>
                    </div>
                    <div className="data-card">
                      <h2>Hardware & Printer Settings</h2>
                      <p>GOBBLER GS-406A · 6 bill / 4 coin drawer</p>
                      <p className="muted">
                        Connect the RJ11/RJ12 cable to your thermal printer. Desktop Chrome / Edge
                        supports direct USB and serial connections.
                      </p>
                      <div className="heading-actions">
                        <Btn
                          onClick={() =>
                            void connectUSB()
                              .then(() => {
                                setConnected("USB");
                                setNotice("USB printer connected.");
                              })
                              .catch((e) => setNotice(e.message))
                          }
                        >
                          Connect USB
                        </Btn>
                        <Btn
                          onClick={() =>
                            void connectSerial()
                              .then(() => {
                                setConnected("Serial");
                                setNotice("Serial printer connected.");
                              })
                              .catch((e) => setNotice(e.message))
                          }
                        >
                          Connect Serial
                        </Btn>
                      </div>
                      <p className="fineprint">
                        {connected || "No direct printer connected"} · Browser print fallback
                        available. Browser printing cannot send drawer pulses.
                      </p>
                      <Btn
                        onClick={() =>
                          send({ ...base, type: "counter", action: "Manual Drawer Open", pin: "" })
                        }
                      >
                        Test drawer
                      </Btn>
                      <Btn
                        onClick={() =>
                          void rawPrint("Bandobast\nPrinter test\n")
                            .then(() => setNotice("Print test sent."))
                            .catch((e) => setNotice(e.message))
                        }
                      >
                        Raw print test
                      </Btn>
                      <Btn
                        onClick={() => {
                          setSettings(structuredClone(catalog.settings));
                          setModal("settings");
                        }}
                      >
                        58 / 80 mm · Drawer pin 2 / 5
                      </Btn>
                    </div>
                    <div className="data-card">
                      <h2>Table settings</h2>
                      <p>
                        The floor always has exactly Table 1 through Table 12 and Counter Sale. Only
                        guest capacity is editable.
                      </p>
                      <Btn
                        onClick={() => {
                          setTableSeats(String(table?.seats ?? 4));
                          setModal("tableSettings");
                        }}
                      >
                        Edit {tableName(selected)} seats
                      </Btn>
                    </div>
                    <div className="data-card">
                      <h2>Cloud records & staff</h2>
                      <p>
                        Inventory, orders, sales, settings and logs are protected in Cloud. Legacy
                        browser data is not imported or deleted.
                      </p>
                      <Btn onClick={() => go("admin")}>User & Role Management</Btn>
                    </div>
                  </div>
                </>
              ) : (
                locked
              ))}
            {view === "admin" &&
              (isAdmin ? (
                <>
                  <div className="data-card">
                    <h2>Sync Conflicts</h2>
                    <Btn onClick={() => setOfflinePanel(true)}>
                      Review this device & export logs
                    </Btn>
                    {remoteConflicts.data?.map((e) => (
                      <div className="data-row" key={e.event_id}>
                        <div>
                          <b>{e.status}</b>
                          <small>{e.reason}</small>
                          <small>
                            {istDateTime(Date.parse(e.device_timestamp))} · {e.event_id}
                          </small>
                        </div>
                      </div>
                    ))}
                    <p className="fineprint">
                      Other-device conflicts must be reconciled on their originating device. Showing
                      the oldest 100 unresolved events.
                    </p>
                  </div>
                  <div className="data-card">
                    <h2>User & Role Management</h2>
                    <p className="fineprint">
                      Registered users have no till access until assigned a role. Admin can only be
                      granted to designated email addresses. Counter PINs supplement personal
                      accounts; daily POS approvals use staff PINs and role checks.
                    </p>
                    {admins.error && <p className="warning">{admins.error.message}</p>}
                    {admins.data?.staff.map((s) => (
                      <div className="data-row" key={s.user_id}>
                        <div>
                          <b>{s.display_name}</b>
                          <small>
                            {s.email} · {s.confirmed ? "Confirmed" : "Awaiting confirmation"} ·{" "}
                            {s.role ?? "Unassigned"} · {s.has_pin ? "PIN set" : "No PIN"}
                          </small>
                        </div>
                        <Btn
                          onClick={() => {
                            setStaffEdit(s);
                            setRole(s.role ?? "pending");
                            setNewPin("");
                            setPassword("");
                            setModal("staff");
                          }}
                        >
                          Manage user
                        </Btn>
                      </div>
                    ))}
                    {!admins.data?.staff.length && (
                      <p className="empty-text">Registered staff will appear here.</p>
                    )}
                  </div>
                  <div className="data-card">
                    <h2>
                      Counter Access Log <span className="muted">Immutable · IST (UTC+05:30)</span>
                    </h2>
                    <Btn disabled={exportBusy} onClick={() => void exportLogs()}>
                      <Download size={16} /> Export Counter CSV
                    </Btn>
                    {admins.data?.logs.map((l) => (
                      <div className="data-row" key={l.id}>
                        <ShieldCheck size={18} />
                        <div>
                          <b>{l.action}</b>
                          <small>
                            {l.user_name} · {l.user_email} · {l.assigned_role}
                            <br />
                            {istDateTime(Date.parse(l.created_at))} · {l.user_id}
                          </small>
                        </div>
                      </div>
                    ))}
                    {!admins.data?.logs.length && (
                      <p className="empty-text">No counter access events yet.</p>
                    )}
                  </div>
                  <div className="data-card">
                    <h2>
                      Edits, cancellations & audit trail{" "}
                      <span className="muted">IST (UTC+05:30)</span>
                    </h2>
                    {admins.data?.audit.map((l) => (
                      <div className="data-row" key={l.id}>
                        <div>
                          <b>{l.action}</b>
                          <small>
                            {l.user_name} · {l.role} · {istDateTime(Date.parse(l.created_at))} ·{" "}
                            {l.user_id}
                          </small>
                        </div>
                      </div>
                    ))}
                    {!admins.data?.audit.length && (
                      <p className="empty-text">No service activity yet.</p>
                    )}
                  </div>
                  <div className="heading-actions">
                    <Btn
                      disabled={adminOffset === 0}
                      onClick={() => setAdminOffset(Math.max(0, adminOffset - 100))}
                    >
                      Previous records
                    </Btn>
                    <Btn
                      disabled={
                        !admins.data?.logs.length &&
                        !admins.data?.staff.length &&
                        !admins.data?.audit.length
                      }
                      onClick={() =>
                        setAdminOffset(
                          adminOffset +
                            Math.max(
                              admins.data?.logs.length ?? 0,
                              admins.data?.staff.length ?? 0,
                              admins.data?.audit.length ?? 0,
                            ),
                        )
                      }
                    >
                      Next records
                    </Btn>
                  </div>
                </>
              ) : (
                locked
              ))}
          </main>
          <aside className="bill-panel">
            <div className="bill-header">
              <div>
                <span className="eyebrow">CURRENT ORDER</span>
                <h2>
                  {tableName(selected)}{" "}
                  <span className={"mini-status " + (table?.status ?? "available")}>
                    {table?.status === "printed"
                      ? "Printed"
                      : table?.lines.length
                        ? "Running"
                        : "Available"}
                  </span>
                </h2>
              </div>
              <button
                className="icon-btn"
                aria-label="Table operations"
                disabled={!can}
                onClick={() => setModal("operations")}
              >
                <SlidersHorizontal size={18} />
              </button>
            </div>
            <div className="bill-meta">
              <span>
                <Users size={14} /> {table?.seats ?? 0} guests
              </span>
              <span>
                <Clock3 size={14} />{" "}
                {table?.lines.length && table.started
                  ? Math.max(0, Math.floor((now - table.started) / 60000))
                  : 0}{" "}
                min
              </span>
              <span>
                {selected === "PARCEL"
                  ? "Parcel / Takeaway"
                  : selected === "COUNTER"
                    ? "Counter Sale"
                    : "Dine in"}
              </span>
            </div>
            <div className="bill-order-tools">
              <button
                className="text-btn"
                disabled={!can}
                onClick={() => {
                  setCustomer(table?.guest ?? "");
                  setModal("guest");
                }}
              >
                {table?.guest || "Add guest details"} <Plus size={14} />
              </button>
              <span>Cloud register</span>
            </div>
            <MemberLookup
              members={catalog.members ?? []}
              selected={table?.member}
              busy={busy}
              disabled={!can}
              onSelect={(id) => send({ ...base, type: "selectMember", table: selected, id })}
            />
            <div className="bill-lines">
              {table?.lines.length ? (
                <>
                  <div className="line-labels">
                    <span>ITEM</span>
                    <span>QTY</span>
                    <span>AMOUNT</span>
                  </div>
                  {table.lines.map((l) => (
                    <div className="bill-line" key={l.id}>
                      <div className="bill-item-name">
                        <span className={"food-indicator " + l.kind} />
                        <div>
                          <b>{l.name}</b>
                          <small>
                            {l.unit} {l.sent > 0 && <span className="sent-label">· Sent</span>}
                          </small>
                          {l.note && <small>{l.note}</small>}
                          {table?.member?.kind === "rates" &&
                            memberLinePrice(l, table.member) !== l.price && (
                              <small>Member rate: {money(memberLinePrice(l, table.member))}</small>
                            )}
                          {sourceSummary(l, catalog.items) && (
                            <small>Source: {sourceSummary(l, catalog.items)}</small>
                          )}
                          {!l.sent &&
                          catalog.items.some(
                            (i) =>
                              i.id === l.itemId &&
                              requiredSources(i, catalog.items, l.ml, l.unit).length > 0,
                          ) ? (
                            <button
                              className="text-btn"
                              disabled={busy || !can}
                              onClick={() => {
                                setSourceLine(l);
                                setSources(l.sources ?? {});
                                setModal("sources");
                              }}
                            >
                              Select Source Bottle
                            </button>
                          ) : null}
                        </div>
                      </div>
                      <div className="quantity">
                        <button
                          disabled={busy || !can}
                          aria-label={"Decrease " + l.name}
                          onClick={() =>
                            send({
                              ...base,
                              type: "quantity",
                              table: selected,
                              lineId: l.id,
                              delta: -1,
                            })
                          }
                        >
                          <Minus size={12} />
                        </button>
                        <span>{l.qty}</span>
                        <button
                          disabled={busy || !can}
                          aria-label={"Increase " + l.name}
                          onClick={() =>
                            send({
                              ...base,
                              type: "quantity",
                              table: selected,
                              lineId: l.id,
                              delta: 1,
                            })
                          }
                        >
                          <Plus size={12} />
                        </button>
                      </div>
                      <strong>{money(l.price * l.qty)}</strong>
                    </div>
                  ))}
                  <button
                    className="add-items"
                    onClick={() => go(selected === "PARCEL" ? "parcel" : "menu")}
                  >
                    <Plus size={17} /> Add more items
                  </button>
                </>
              ) : (
                <div className="empty-bill">
                  <UtensilsCrossed size={35} />
                  <h3>A table full of possibilities.</h3>
                  <p>
                    {catalog.items.length
                      ? "Add the first item to start an order."
                      : "No menu items yet. Admin can add your real menu."}
                  </p>
                  <Btn
                    primary
                    disabled={!can || !catalog.items.length}
                    onClick={() => go(selected === "PARCEL" ? "parcel" : "menu")}
                  >
                    <Plus size={17} /> Add items
                  </Btn>
                </div>
              )}
            </div>
            <div className="bill-footer">
              <button
                className="order-note"
                disabled={!can}
                onClick={() => {
                  setNote("");
                  setModal("note");
                }}
              >
                <ReceiptText size={16} /> Add order note <Plus size={14} />
              </button>
              <div className="total-row">
                <span>Subtotal</span>
                <span>{money(bill.subtotal)}</span>
              </div>
              <div className="total-row">
                <span>
                  Tax <small>(item-wise)</small>
                </span>
                <span>{money(bill.tax)}</span>
              </div>
              <div className="total-row">
                <button
                  className="text-btn"
                  disabled={!can}
                  onClick={() => {
                    setAmount("");
                    setModal("discount");
                  }}
                >
                  Discount <Plus size={13} />
                </button>
                <span>
                  {bill.discount - bill.memberDiscount
                    ? "-" + money(bill.discount - bill.memberDiscount)
                    : "—"}
                </span>
              </div>
              {table?.member && (
                <div className="total-row">
                  <span>Membership benefit</span>
                  <span>
                    {bill.memberDiscount >= 0 ? "-" : "+"}
                    {money(Math.abs(bill.memberDiscount))}
                  </span>
                </div>
              )}
              <div className="grand-total">
                <span>
                  Total payable
                  <small>{table?.lines.reduce((n, l) => n + l.qty, 0) ?? 0} items</small>
                </span>
                <strong>{money(bill.total)}</strong>
              </div>
              <div className="bill-buttons">
                <Btn
                  disabled={busy || !can || !table?.lines.length}
                  onClick={() => send({ ...base, type: "send", table: selected })}
                >
                  <Printer size={16} /> Send KOT / BOT
                </Btn>
                <Btn
                  disabled={busy || !can || !table?.lines.length}
                  onClick={() =>
                    send({
                      ...base,
                      type: "print",
                      table: selected,
                      kind: "Tax Invoice",
                      reprint: table?.status === "printed",
                    })
                  }
                >
                  <ReceiptText size={16} /> Print bill
                </Btn>
              </div>
              <Btn
                primary
                className="settle"
                disabled={busy || !can || !table?.lines.length}
                onClick={() => startPayment()}
              >
                Settle payment <ArrowRight size={18} />
                <kbd>F8</kbd>
              </Btn>
              <div className="bill-ops">
                <button disabled={!can} onClick={() => setModal("operations")}>
                  <MoveRight size={14} /> Transfer
                </button>
                <button disabled={!can} onClick={() => setModal("operations")}>
                  <Merge size={14} /> Merge
                </button>
                <button disabled={!can} onClick={() => startPayment(true)}>
                  <Split size={14} /> Split bill
                </button>
              </div>
            </div>
          </aside>
        </div>
        <footer className="statusbar">
          <span>
            <span className="live-dot" /> Till 01 ·{" "}
            {busy
              ? online
                ? "Saving to Cloud…"
                : "Saving on device…"
              : can
                ? online
                  ? "Cloud records loaded"
                  : "Offline device records"
                : "Sign in required"}
          </span>
          <span>Touch-friendly. Rush-ready.</span>
          <button
            disabled={!can || busy}
            onClick={() =>
              send({ ...base, type: "counter", action: "Manual Drawer Open", pin: "" })
            }
          >
            <Wallet size={14} /> Open Drawer (F9)
          </button>
        </footer>
      </div>
      <div id="receipt" className="receipt">
        {receiptText ||
          "No receipt selected.\nClose this print window. Use Print bill or Reprint in the POS, then Print / Save as PDF in Receipt preview.\nFor a printer check, open Connect printer and choose Browser print test."}
      </div>
      {notice && !modal && (
        <div className="toast" role="status">
          <Check size={18} />
          {notice}
          <button onClick={() => setNotice("")} aria-label="Dismiss notification">
            ×
          </button>
        </div>
      )}
      {zReport && (
        <DailyZReport
          day={zReport.day}
          sales={zReport.sales}
          items={catalog.items}
          register={snapshot.register}
          name={catalog.settings.name}
          float={catalog.settings.float}
          onClose={() => setZReport(null)}
        />
      )}
      <Dialog open={!!shortage} onOpenChange={(o) => !o && setShortage(null)}>
        <DialogContent className="pos-dialog">
          <DialogTitle>Open a new bottle</DialogTitle>
          {(() => {
            const low = catalog.items.find((i) => i.id === shortage?.id);
            const b = low?.bottles;
            if (!low || !b) return null;
            const sizes = pouringSizes.filter(
              (size) =>
                b.sealed[String(size) as keyof BottleCounts] > 0 && remainingFor(b, size) < 90,
            );
            return (
              <>
                <DialogDescription>
                  Not enough open {low.name} for this drink. {openSummary(b)}
                </DialogDescription>
                {[...sizes].reverse().map((size) => (
                  <Btn key={size} primary disabled={busy} onClick={() => void openAndAdd(size)}>
                    Open {sizeName(size)} and add drink
                  </Btn>
                ))}
                {!sizes.length && <p className="warning">No sealed bottle can be opened now.</p>}
                <Btn disabled={busy} onClick={() => void openAndAdd()}>
                  Add drink without opening
                </Btn>
                <Btn onClick={() => setShortage(null)}>Cancel</Btn>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!modal}
        onOpenChange={(o) => {
          if (!o) {
            setModal("");
            setPassword("");
            setPin("");
            setAuthPassword("");
          }
        }}
      >
        <DialogContent className="pos-dialog">
          <DialogTitle>
            {(
              {
                auth: "Staff sign in",
                printer: "Connect printer",
                receiptPreview: "Receipt preview",
                pin: "Staff PIN verification",
                approval: "Staff PIN approval",
                variant: item?.name,
                edit: "Menu & inventory editor",
                sources: "Select Source Bottle",
                categories: "Categories & tax slabs",
                settings: "Business & hardware settings",
                payment: "Settle payment",
                split: "Split bill",
                operations: "Table operations",
                guest: "Guest details",
                note: "Order note",
                discount: "Manual discount",
                cash: cashKind,
                close: "Blind day-end close",
                staff: "User & Role Management",
                tableSettings: "Table settings",
                shortcuts: "Keyboard shortcuts",
              } as Record<string, string | undefined>
            )[modal] ?? "Register"}
          </DialogTitle>
          <DialogDescription>
            {modal === "pin" || modal === "approval"
              ? "Enter your four-digit staff PIN to verify this action. Your role still determines what you can approve. No account password is needed."
              : "Bandobast · Protected Cloud register"}
          </DialogDescription>
          {notice && (
            <div className="dialog-notice" role="status">
              {notice}
              <button aria-label="Dismiss dialog notification" onClick={() => setNotice("")}>
                ×
              </button>
            </div>
          )}
          {modal === "receiptPreview" && (
            <>
              <p className="fineprint">
                Check the receipt below, then select your installed receipt printer in the browser
                print window. Paper width: {catalog.settings.width}mm.
              </p>
              <pre className="receipt-preview">{receiptText}</pre>
              <Btn
                primary
                onClick={() => {
                  try {
                    browserPrintReceipt(receiptText, catalog.settings.width);
                  } catch (e) {
                    setNotice(e instanceof Error ? e.message : "Could not open print preview.");
                  }
                }}
              >
                Print / Save as PDF
              </Btn>
              {connected && (
                <Btn
                  onClick={() =>
                    void rawPrint(receiptText)
                      .then(() => setNotice("Receipt sent to printer."))
                      .catch((e) => setNotice(e instanceof Error ? e.message : "Print failed"))
                  }
                >
                  Retry direct print
                </Btn>
              )}
            </>
          )}
          {modal === "printer" && (
            <>
              <p className="fineprint">
                Choose your thermal printer connection. Direct printing uses desktop Chrome or Edge
                and works without internet once connected.
              </p>
              <div className="heading-actions">
                <Btn
                  onClick={() =>
                    void connectUSB()
                      .then(() => {
                        setConnected("USB");
                        setNotice("USB printer connected.");
                      })
                      .catch((e) =>
                        setNotice(e instanceof Error ? e.message : "Printer connection failed."),
                      )
                  }
                >
                  Connect USB
                </Btn>
                <Btn
                  onClick={() =>
                    void connectSerial()
                      .then(() => {
                        setConnected("Serial");
                        setNotice("Serial printer connected.");
                      })
                      .catch((e) =>
                        setNotice(e instanceof Error ? e.message : "Printer connection failed."),
                      )
                  }
                >
                  Connect Serial
                </Btn>
              </div>
              <p className="fineprint">
                {connected ? connected + " printer connected" : "No direct printer connected"}.
                Browser printing is still available; it cannot open the cash drawer.
              </p>
              <Btn
                onClick={() => {
                  setReceiptText(
                    `${catalog.settings.name}\nPRINTER TEST — NOT A SALE\n${istDateTime(Date.now())}\nPaper width: ${catalog.settings.width}mm\n1234567890\nThank you!`,
                  );
                  setNotice("");
                  setModal("receiptPreview");
                }}
              >
                Browser print test
              </Btn>
              {receiptText && (
                <Btn onClick={() => setModal("receiptPreview")}>Preview last receipt</Btn>
              )}
              {connected && (
                <Btn
                  onClick={() => {
                    setConnected("");
                    setNotice(
                      "Browser printing selected. Choose your installed printer when printing a receipt.",
                    );
                  }}
                >
                  Use browser printing
                </Btn>
              )}
            </>
          )}
          {modal === "auth" && (
            <>
              <form
                className="form-grid"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setAuthBusy(true);
                  setNotice("");
                  try {
                    if (forgotPassword) {
                      if (!online) throw Error("Connect to the internet to reset your password.");
                      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
                        redirectTo: `${window.location.origin}/reset-password`,
                      });
                      if (error) throw error;
                      setNotice(
                        "If an account matches this email, a password reset link has been sent. Check your inbox and spam folder.",
                      );
                    } else if (!online) {
                      if (signup) throw Error("New accounts must be created online.");
                      const a = await offlineLogin(email, authPassword);
                      setLocalActor(a);
                      setModal("");
                      setNotice("Offline staff access verified; actions will be queued.");
                      window.dispatchEvent(new Event("pos-offline-changed"));
                    } else if (signup) {
                      if (authPassword.length < 12)
                        throw Error(
                          "Use an account password of at least 12 characters to sign in. After login, daily POS approvals use your staff PIN.",
                        );
                      const { error } = await supabase.auth.signUp({
                        email,
                        password: authPassword,
                        options: {
                          emailRedirectTo: window.location.origin,
                          data: { display_name: name || "Staff" },
                        },
                      });
                      if (error) throw error;
                      setNotice(
                        "Check your email to confirm. New staff need an Admin-assigned role before using the till.",
                      );
                    } else {
                      const { error } = await supabase.auth.signInWithPassword({
                        email,
                        password: authPassword,
                      });
                      if (error) throw error;
                      setSigned(true);
                      try {
                        const lease = await prepare({
                          data: {
                            password: authPassword,
                            publicKey: (await publicKey()) as Record<string, unknown>,
                          },
                        });
                        await prepareCache(lease, authPassword);
                      } catch {
                        setNotice("Signed in online; prepare offline access separately.");
                      }
                      setLocalActor(null);
                      setModal("");
                      invalidate();
                    }
                    setAuthPassword("");
                  } catch (e) {
                    setNotice(e instanceof Error ? e.message : "Sign in failed.");
                  } finally {
                    setAuthBusy(false);
                  }
                }}
              >
                {signup && !forgotPassword && (
                  <Field label="Display name" value={name} onChange={setName} />
                )}
                <Field label="Email" value={email} onChange={setEmail} type="email" />
                {!forgotPassword && (
                  <Field
                    label="Account password"
                    value={authPassword}
                    onChange={setAuthPassword}
                    type="password"
                  />
                )}
                <button className="btn primary" disabled={authBusy}>
                  {authBusy
                    ? "Please wait…"
                    : forgotPassword
                      ? "Send reset link"
                      : signup
                        ? "Create account"
                        : "Sign in"}
                </button>
              </form>
              {!signup && (
                <button
                  className="text-btn"
                  disabled={authBusy}
                  onClick={() => {
                    setForgotPassword(!forgotPassword);
                    setAuthPassword("");
                    setNotice("");
                  }}
                >
                  {forgotPassword ? "Back to sign in" : "Forgot password"}
                </button>
              )}
              {!forgotPassword && (
                <button className="text-btn" disabled={authBusy} onClick={() => setSignup(!signup)}>
                  {signup ? "Already registered? Sign in" : "New staff? Create an account"}
                </button>
              )}
              {(signed || localActor) && (
                <Btn
                  onClick={async () => {
                    await qc.cancelQueries();
                    qc.clear();
                    await lockOffline();
                    setLocalActor(null);
                    await supabase.auth.signOut({ scope: "local" });
                    setSigned(false);
                    setModal("");
                  }}
                >
                  <LogOut size={16} /> Sign out
                </Btn>
              )}
              <p className="fineprint">
                Only designated owner emails receive Admin access after email confirmation. Other
                registered accounts start unassigned.
              </p>
            </>
          )}
          {(modal === "pin" || modal === "approval") && (
            <>
              <div className="approval-box">
                <ShieldCheck size={30} />
                <b>{pending?.type === "counter" ? pending.action : "Approve " + pending?.type}</b>
                <span>
                  {actor?.name} · {actor?.isAdmin ? "Admin" : actor?.role}
                </span>
              </div>
              {(modal === "pin" || modal === "approval") && (
                <>
                  <Field
                    label="Your 4-digit staff PIN"
                    value={pin}
                    onChange={(v) => setPin(v.replace(/\D/g, "").slice(0, 4))}
                    type="password"
                  />

                  <div className="keypad">
                    {["1", "2", "3", "4", "5", "6", "7", "8", "9", "Clear", "0", "⌫"].map((k) => (
                      <button
                        key={k}
                        onClick={() =>
                          setPin(
                            k === "Clear"
                              ? ""
                              : k === "⌫"
                                ? pin.slice(0, -1)
                                : (pin + k).slice(0, 4),
                          )
                        }
                      >
                        {k}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <Btn
                primary
                disabled={busy || pin.length !== 4}
                onClick={() => {
                  if (pending)
                    mutation.mutate({
                      ...pending,
                      pin,
                    });
                }}
              >
                Verify & record action
              </Btn>
              {pending?.type === "counter" && pending.action === "Take Over Counter" && (
                <p className="fineprint">
                  This transfers counter responsibility to you, preserves all orders, and records
                  the previous operator.
                </p>
              )}
              {pending?.type === "counter" && pending.action === "Opened Counter" && (
                <p className="fineprint">After opening, select Counter Sale to begin billing.</p>
              )}
            </>
          )}
          {modal === "variant" && item && (
            <>
              {selected !== "PARCEL" && (
                <SourceChoices
                  busy={busy}
                  onOpen={
                    isAdmin
                      ? (id, source) => send({ ...base, type: "openBottle", id, source })
                      : undefined
                  }
                  item={item}
                  items={catalog.items}
                  sources={sources}
                  onChange={setSources}
                />
              )}
              <div className="variant-options">
                {(selected === "PARCEL" ? (item.parcelVariants ?? []) : item.variants).map(
                  (v, i) => (
                    <button
                      key={i}
                      disabled={busy}
                      onClick={() =>
                        send({
                          ...base,
                          type: "add",
                          table: selected,
                          itemId: item.id,
                          variant: i,
                          note,
                          sources,
                        })
                      }
                    >
                      <b>{v.label}</b>
                      <span>{money(v.price)}</span>
                      <Plus size={16} />
                    </button>
                  ),
                )}
              </div>
              <div className="modifier-options">
                {mods.map((m) => (
                  <button
                    key={m}
                    className={note.includes(m) ? "active" : ""}
                    onClick={() =>
                      setNote(
                        note.includes(m)
                          ? note
                              .split(", ")
                              .filter((n) => n !== m)
                              .join(", ")
                          : [note, m].filter(Boolean).join(", "),
                      )
                    }
                  >
                    {m}
                  </button>
                ))}
              </div>
              <Field label="Kitchen / bar note" value={note} onChange={setNote} />
            </>
          )}
          {modal === "sources" && sourceLine && (
            <>
              <SourceChoices
                busy={busy}
                onOpen={
                  isAdmin
                    ? (id, source) => send({ ...base, type: "openBottle", id, source })
                    : undefined
                }
                item={catalog.items.find((i) => i.id === sourceLine.itemId) ?? null}
                items={catalog.items}
                sources={sources}
                onChange={setSources}
                line={sourceLine}
              />
              <Btn
                primary
                disabled={busy}
                onClick={() =>
                  send({
                    ...base,
                    type: "lineSources",
                    table: selected,
                    lineId: sourceLine.id,
                    sources,
                  })
                }
              >
                Save source bottles
              </Btn>
            </>
          )}
          {modal === "edit" && item && (
            <ItemEditor
              item={item}
              setItem={setItem}
              categories={catalog.categories}
              slabs={catalog.taxSlabs}
              items={catalog.items}
              save={() => send({ ...base, type: "saveItem", item })}
              remove={() => send({ ...base, type: "deleteItem", id: item.id })}
              busy={busy}
            />
          )}
          {modal === "categories" && isAdmin && (
            <>
              <h3>Categories</h3>
              <Field label="New category name" value={catName} onChange={setCatName} />
              <Btn
                primary
                disabled={busy || !catName.trim()}
                onClick={() => send({ ...base, type: "category", name: catName, remove: false })}
              >
                Add category
              </Btn>
              {catalog.categories.map((c) => (
                <div className="data-row" key={c}>
                  <b>{c}</b>
                  <Btn
                    onClick={() => {
                      const next = window.prompt("Rename category", c);
                      if (next?.trim())
                        send({
                          ...base,
                          type: "category",
                          name: next.trim(),
                          previous: c,
                          remove: false,
                        });
                    }}
                  >
                    Rename
                  </Btn>
                  <Btn onClick={() => send({ ...base, type: "category", name: c, remove: true })}>
                    Delete category
                  </Btn>
                </div>
              ))}
              <h3>Tax slabs</h3>
              <Field
                label="Tax slab name"
                value={tax.name}
                onChange={(v) => setTax({ ...tax, name: v })}
              />
              <Choice
                label="Tax type"
                value={tax.kind}
                onChange={(v) => setTax({ ...tax, kind: v as TaxSlab["kind"] })}
                options={["GST", "VAT", "Exempt"].map((v) => ({ value: v, label: v }))}
              />
              <Field
                label="Tax percentage"
                value={tax.rate}
                onChange={(v) => setTax({ ...tax, rate: Number(v) })}
                type="number"
              />
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={tax.inclusive}
                  onChange={(e) => setTax({ ...tax, inclusive: e.target.checked })}
                />
                Tax-inclusive price
              </label>
              <Btn
                primary
                disabled={busy || !tax.name.trim()}
                onClick={() =>
                  send({
                    ...base,
                    type: "tax",
                    slab: { ...tax, id: tax.id || crypto.randomUUID() },
                    remove: false,
                  })
                }
              >
                Save tax slab
              </Btn>
              {catalog.taxSlabs.map((t) => (
                <div className="data-row" key={t.id}>
                  <div>
                    <b>{t.name}</b>
                    <small>
                      {t.kind} · {t.rate}% {t.inclusive ? "inclusive" : ""}
                    </small>
                  </div>
                  <Btn onClick={() => setTax(structuredClone(t))}>Edit tax slab</Btn>
                  <Btn onClick={() => send({ ...base, type: "tax", slab: t, remove: true })}>
                    Delete tax slab
                  </Btn>
                </div>
              ))}
            </>
          )}
          {modal === "settings" && settings && isAdmin && (
            <>
              <Field
                label="Business name"
                value={settings.name}
                onChange={(v) => setSettings({ ...settings, name: v })}
              />
              <Field
                label="Invoice header"
                value={settings.header ?? ""}
                onChange={(v) => setSettings({ ...settings, header: v })}
              />
              <div className="form-two">
                <Field
                  label="GSTIN"
                  value={settings.gstin}
                  onChange={(v) => setSettings({ ...settings, gstin: v })}
                />
                <Field
                  label="FSSAI number"
                  value={settings.fssai}
                  onChange={(v) => setSettings({ ...settings, fssai: v })}
                />
              </div>
              <Field
                label="Receipt footer"
                value={settings.footer}
                onChange={(v) => setSettings({ ...settings, footer: v })}
              />
              <div className="modifier-options">
                {["58", "80"].map((w) => (
                  <button
                    key={w}
                    className={settings.width === w ? "active" : ""}
                    onClick={() => setSettings({ ...settings, width: w })}
                  >
                    {w} mm
                  </button>
                ))}
                {[0, 1].map((p) => (
                  <button
                    key={p}
                    className={settings.drawerPin === p ? "active" : ""}
                    onClick={() => setSettings({ ...settings, drawerPin: p })}
                  >
                    Drawer pin {p === 0 ? "2" : "5"}
                  </button>
                ))}
              </div>
              <div className="form-two">
                <Field
                  label="Happy hour start"
                  value={settings.happyStart}
                  onChange={(v) => setSettings({ ...settings, happyStart: v })}
                  type="time"
                />
                <Field
                  label="Happy hour end"
                  value={settings.happyEnd}
                  onChange={(v) => setSettings({ ...settings, happyEnd: v })}
                  type="time"
                />
              </div>
              <Field
                label="Happy hour discount %"
                value={settings.happyDiscount}
                onChange={(v) => setSettings({ ...settings, happyDiscount: Number(v) })}
                type="number"
              />
              <Btn
                primary
                disabled={busy}
                onClick={() =>
                  send({
                    ...base,
                    type: "settings",
                    settings: {
                      ...settings,
                      width: settings.width === "58" ? "58" : "80",
                      pinHash: "",
                    },
                  })
                }
              >
                Save settings
              </Btn>
            </>
          )}
          {(modal === "payment" || modal === "split") && (
            <>
              {modal === "split" && (
                <>
                  <div className="modifier-options">
                    {["By item", "Equally", "Food vs liquor"].map((m) => (
                      <button
                        key={m}
                        className={mode === m ? "active" : ""}
                        onClick={() => setMode(m)}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  {mode === "By item" &&
                    table?.lines.map((l) => (
                      <label className="checkbox-row" key={l.id}>
                        <input
                          type="checkbox"
                          checked={ids.includes(l.id)}
                          onChange={(e) =>
                            setIds(
                              e.target.checked ? [...ids, l.id] : ids.filter((id) => id !== l.id),
                            )
                          }
                        />
                        {l.name} <b>{money(l.price * l.qty)}</b>
                      </label>
                    ))}
                  {mode === "Equally" && (
                    <p className="fineprint">
                      Collect one of two equal shares. The remainder stays open for a second
                      invoice.
                    </p>
                  )}
                  {mode === "Food vs liquor" && (
                    <p className="fineprint">
                      Collect food first. Liquor remains on a separate open bill.
                    </p>
                  )}
                </>
              )}
              <div className="payment-total">
                <small>AMOUNT TO COLLECT</small>
                <strong>{money(collectTotal)}</strong>
              </div>
              <div className="payment-methods">
                {["Cash", "UPI", "Card", "Split", "Credit"].map((p) => (
                  <button
                    key={p}
                    className={payment === p ? "active" : ""}
                    onClick={() => setPayment(p)}
                  >
                    {p}
                  </button>
                ))}
              </div>
              {payment === "Cash" && (
                <>
                  <Field
                    label="Tendered amount"
                    value={tender}
                    onChange={setTender}
                    type="number"
                  />
                  <div className="quick-notes">
                    {[100, 200, 500, 2000].map((n) => (
                      <button key={n} onClick={() => setTender(String(Number(tender) + n))}>
                        + ₹{n}
                      </button>
                    ))}
                    <button onClick={() => setTender(String(collectTotal))}>Exact</button>
                  </div>
                  <div className="keypad">
                    {["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"].map((k) => (
                      <button
                        key={k}
                        onClick={() => setTender(k === "⌫" ? tender.slice(0, -1) : tender + k)}
                      >
                        {k}
                      </button>
                    ))}
                  </div>
                  <div className="total-row">
                    <b>Change</b>
                    <strong>{money(Math.max(0, Number(tender) - collectTotal))}</strong>
                  </div>
                </>
              )}
              {payment === "Split" && (
                <Field
                  label="Cash portion (remainder UPI)"
                  value={part}
                  onChange={setPart}
                  type="number"
                />
              )}
              {payment === "Credit" && (
                <Field
                  label="Customer name / Khata reference"
                  value={customer}
                  onChange={setCustomer}
                />
              )}
              <Btn primary disabled={busy || !paymentLines.length} onClick={settle}>
                Confirm {payment} payment
              </Btn>
              <p className="fineprint">
                UPI and Card record money received externally. This app does not charge a card or
                collect UPI automatically. Cash requires you to open Counter Sale first.
              </p>
            </>
          )}
          {modal === "operations" && (
            <>
              <div className="operation-targets">
                {register.tables
                  .filter((t) => t.id !== selected && t.id !== "PARCEL" && selected !== "PARCEL")
                  .map((t) => (
                    <button
                      key={t.id}
                      className={target === t.id ? "active" : ""}
                      onClick={() => setTarget(t.id)}
                    >
                      {tableName(t.id)}
                      <small>{t.status}</small>
                    </button>
                  ))}
              </div>
              <div className="heading-actions">
                <Btn
                  disabled={busy || !target}
                  onClick={() =>
                    send({ ...base, type: "transfer", table: selected, target, merge: false })
                  }
                >
                  Transfer
                </Btn>
                <Btn
                  disabled={busy || !target}
                  onClick={() =>
                    send({ ...base, type: "transfer", table: selected, target, merge: true })
                  }
                >
                  Merge with approval
                </Btn>
              </div>
              <div className="heading-actions">
                {["KOT", "BOT", "Tax Invoice"].map((k) => (
                  <Btn
                    key={k}
                    disabled={busy || !table?.lines.length}
                    onClick={() =>
                      send({
                        ...base,
                        type: "print",
                        table: selected,
                        kind: k as "KOT" | "BOT" | "Tax Invoice",
                        reprint: true,
                      })
                    }
                  >
                    Reprint {k}
                  </Btn>
                ))}
              </div>
            </>
          )}
          {(modal === "guest" || modal === "note") && (
            <>
              <Field
                label={modal === "guest" ? "Guest name" : "Order preparation note"}
                value={modal === "guest" ? customer : note}
                onChange={modal === "guest" ? setCustomer : setNote}
              />
              <Btn
                primary
                disabled={busy}
                onClick={() =>
                  send({
                    ...base,
                    type: "note",
                    table: selected,
                    note: modal === "guest" ? customer : note,
                    guest: modal === "guest",
                  })
                }
              >
                Save details
              </Btn>
            </>
          )}
          {modal === "discount" && (
            <>
              <Field
                label="Discount percentage (0–100)"
                value={amount}
                onChange={setAmount}
                type="number"
              />
              <Btn
                primary
                disabled={busy}
                onClick={() =>
                  send({ ...base, type: "discount", table: selected, amount: Number(amount) })
                }
              >
                Request account approval
              </Btn>
            </>
          )}
          {modal === "cash" && (
            <>
              <Field label="Amount" value={amount} onChange={setAmount} type="number" />
              <Field label="Reason / vendor" value={note} onChange={setNote} />
              <Btn
                primary
                disabled={busy}
                onClick={() =>
                  send({ ...base, type: "cash", amount: Number(amount), kind: cashKind, note })
                }
              >
                Save with approval
              </Btn>
            </>
          )}
          {modal === "close" && (
            <>
              <p className="fineprint">
                Count the physical 6-bill / 4-coin drawer. Expected cash is revealed only after
                submitting your count.
              </p>
              <Field
                label="Actual counted cash"
                value={amount}
                onChange={setAmount}
                type="number"
              />
              <Btn
                primary
                disabled={busy || amount === ""}
                onClick={() => send({ ...base, type: "close", actual: Number(amount) })}
              >
                Submit blind count
              </Btn>
            </>
          )}
          {modal === "staff" && staffEdit && (
            <>
              {!online && (
                <p className="warning">Staff access changes require online verification.</p>
              )}
              <p>
                {staffEdit.display_name} · {staffEdit.email}
              </p>
              <Choice
                label="Assigned role"
                value={role}
                onChange={setRole}
                options={["pending", "cashier", "captain", "manager", "admin"].map((v) => ({
                  value: v,
                  label:
                    v === "pending"
                      ? "Revoke till access"
                      : v === "captain"
                        ? "Waiter / Captain"
                        : v.slice(0, 1).toUpperCase() + v.slice(1),
                }))}
              />
              <Field
                label="Set / reset 4-digit Counter PIN (optional)"
                value={newPin}
                onChange={(v) => setNewPin(v.replace(/\D/g, "").slice(0, 4))}
                type="password"
              />
              <Field
                label="Your Admin account password (12+ characters)"
                value={password}
                onChange={setPassword}
                type="password"
              />
              <Btn
                primary
                disabled={
                  !online || busy || password.length < 12 || (!!newPin && newPin.length !== 4)
                }
                onClick={() =>
                  staffMutation.mutate({
                    data: {
                      userId: staffEdit.user_id,
                      role: role as "admin" | "manager" | "cashier" | "captain" | "pending",
                      password,
                      ...(newPin ? { pin: newPin } : {}),
                    },
                  })
                }
              >
                Save staff access
              </Btn>
            </>
          )}
          {modal === "tableSettings" && (
            <>
              <p>{tableName(selected)} · Fixed floor position</p>
              <Field
                label="Guest capacity"
                value={tableSeats}
                onChange={setTableSeats}
                type="number"
              />
              <Btn
                primary
                disabled={busy}
                onClick={() =>
                  send({
                    ...base,
                    type: "tableSettings",
                    table: selected,
                    seats: Number(tableSeats),
                  })
                }
              >
                Save table capacity
              </Btn>
            </>
          )}
          {modal === "shortcuts" && (
            <div className="shortcut-list">
              <div>
                <kbd>F2</kbd> Start an available table order
              </div>
              <div>
                <kbd>F8</kbd> Settle the current bill
              </div>
              <div>
                <kbd>F9</kbd> Verify & log drawer access
              </div>
              <div>Double-tap a table to open its menu.</div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
function ItemEditor({
  item,
  setItem,
  categories,
  slabs,
  items,
  save,
  remove,
  busy,
}: {
  item: Item;
  setItem: (i: Item) => void;
  categories: string[];
  slabs: TaxSlab[];
  items: Item[];
  save: () => void;
  remove: () => void;
  busy: boolean;
}) {
  const change = (p: Partial<Item>) => setItem({ ...item, ...p });
  const [rateMode, setRateMode] = useState("Dine-In Rates");
  const parcelVariants = item.parcelVariants ?? [];
  return (
    <div className="form-grid">
      <Field label="Item name" value={item.name} onChange={(v) => change({ name: v })} />
      <Choice
        label="Category"
        value={item.category}
        onChange={(v) => change({ category: v })}
        options={categories.map((c) => ({ value: c, label: c }))}
      />
      {!categories.length && (
        <p className="warning">Create a category before saving your first item.</p>
      )}
      <div className="modifier-options">
        {(["food", "drink"] as const).map((k) => (
          <button
            key={k}
            className={item.kind === k ? "active" : ""}
            onClick={() => change({ kind: k })}
          >
            {k === "food" ? "Food → KOT" : "Drink → BOT"}
          </button>
        ))}
      </div>
      <Choice
        label="Stock unit"
        value={item.unit}
        onChange={(v) =>
          change({ unit: v, ...(v === "ml" ? { bottles: item.bottles ?? newBottleStock() } : {}) })
        }
        options={["ml", "bottle", "can", "plate", "piece", "glass"].map((v) => ({
          value: v,
          label: v === "ml" ? "Liquor — bottle-wise stock" : v,
        }))}
      />
      <div className="form-two">
        <Field
          label="Base selling rate"
          value={item.price}
          onChange={(v) => change({ price: Number(v) })}
          type="number"
        />
        {item.unit !== "ml" && (
          <Field
            label="Current stock"
            value={item.stock}
            onChange={(v) => change({ stock: Number(v), opening: Number(v) })}
            type="number"
          />
        )}
        <Field
          label={
            item.unit === "ml" ? "Low stock threshold (not used for liquor)" : "Low stock threshold"
          }
          value={item.low}
          onChange={(v) => change({ low: Number(v) })}
          type="number"
        />
        <Field
          label="Tax percentage"
          value={item.tax}
          onChange={(v) => change({ tax: Number(v) })}
          type="number"
        />
      </div>
      {item.unit === "ml" && (
        <>
          <h3>Sealed bottle counts</h3>
          <div className="form-two">
            {bottleSizes.map((size) => (
              <Field
                key={size}
                label={`${sizeName(size)} sealed bottles`}
                type="number"
                value={item.bottles?.sealed[String(size) as keyof BottleCounts] ?? 0}
                onChange={(value) => {
                  const b = item.bottles ?? newBottleStock();
                  change({
                    bottles: { ...b, sealed: { ...b.sealed, [String(size)]: Number(value) } },
                  });
                }}
              />
            ))}
          </div>
          <p>
            Pouring sources are selected by staff in the order item screen, not assigned
            automatically here.
          </p>
          <Choice
            label="Open bottle display"
            value={item.bottles?.display ?? "pegs"}
            onChange={(value) =>
              change({
                bottles: {
                  ...(item.bottles ?? newBottleStock()),
                  display: value as "pegs" | "levels",
                },
              })
            }
            options={[
              { value: "pegs", label: "Exact full 60ml pegs remaining" },
              { value: "levels", label: "Full / Half / Quarter" },
            ]}
          />
          <p>
            30ml and 60ml are pegs. All larger measures are sealed bottles. Open bottles are managed
            in the Daily Bottle Stock Sheet.
          </p>
        </>
      )}
      <Choice
        label="Tax treatment"
        value={item.taxKind ?? "GST"}
        onChange={(v) => change({ taxKind: v, ...(v === "Exempt" ? { tax: 0 } : {}) })}
        options={["GST", "VAT", "Exempt"].map((v) => ({ value: v, label: v }))}
      />
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={item.inclusive}
          onChange={(e) => change({ inclusive: e.target.checked })}
        />
        Price includes tax
      </label>
      {slabs.length > 0 && (
        <div className="modifier-options">
          {slabs.map((s) => (
            <button
              key={s.id}
              onClick={() => change({ tax: s.rate, taxKind: s.kind, inclusive: s.inclusive })}
            >
              Use {s.name}
            </button>
          ))}
        </div>
      )}
      <h3>Measures & selling rates</h3>
      <div className="modifier-options">
        {["Dine-In Rates", "Parcel Rates"].map((label) => (
          <button
            key={label}
            className={rateMode === label ? "active" : ""}
            onClick={() => setRateMode(label)}
          >
            {label}
          </button>
        ))}
      </div>
      {rateMode === "Parcel Rates" ? (
        <>
          <p className="fineprint">
            Only configured Parcel measures appear in the takeaway menu. Liquor uses sealed 90ml,
            180ml and 750ml bottles; rates stay separate from dine-in and happy-hour pricing.
          </p>
          <Btn
            onClick={() =>
              change({
                parcelVariants:
                  item.unit === "ml"
                    ? [90, 180, 750].map(
                        (ml) =>
                          parcelVariants.find((v) => v.ml === ml) ?? {
                            label: `${ml}ml bottle`,
                            ml,
                            price: 0,
                          },
                      )
                    : item.variants.map((v) => ({
                        ...v,
                        price: parcelVariants.find((p) => p.label === v.label)?.price ?? 0,
                      })),
              })
            }
          >
            {item.unit === "ml" ? "Configure 90ml / 180ml / 750ml" : "Configure Parcel measures"}
          </Btn>
          {parcelVariants.map((v, n) => (
            <div className="form-two" key={n}>
              <Field
                label={`Parcel ${v.label} price`}
                type="number"
                value={v.price}
                onChange={(price) =>
                  change({
                    parcelVariants: parcelVariants.map((p, index) =>
                      index === n ? { ...p, price: Number(price) } : p,
                    ),
                  })
                }
              />
              <button
                className="text-btn danger"
                onClick={() =>
                  change({ parcelVariants: parcelVariants.filter((_, index) => index !== n) })
                }
              >
                Remove {v.label} from Parcel
              </button>
            </div>
          ))}
          <Btn disabled={!parcelVariants.length} onClick={() => change({ parcelVariants: [] })}>
            Remove item from Parcel
          </Btn>
        </>
      ) : (
        <>
          <div className="heading-actions">
            <Btn
              onClick={() =>
                change({
                  unit: "ml",
                  bottles: item.bottles ?? newBottleStock(),
                  variants: [30, 60, ...bottleSizes].map((ml) => ({
                    label: ml <= 60 ? ml + "ml peg" : sizeName(ml) + " bottle",
                    price: 0,
                    ml,
                  })),
                })
              }
            >
              Add bar measures
            </Btn>
            <Btn
              onClick={() =>
                change({
                  variants: [
                    { label: "Half", price: 0, ml: 0 },
                    { label: "Full", price: 0, ml: 0 },
                  ],
                })
              }
            >
              Half / Full
            </Btn>
          </div>
          {item.variants.map((v, n) => (
            <div className="variant-edit" key={n}>
              <Field
                label="Measure"
                value={v.label}
                onChange={(label) =>
                  change({ variants: item.variants.map((x, i) => (i === n ? { ...x, label } : x)) })
                }
              />
              <Field
                label="Selling price"
                value={v.price}
                type="number"
                onChange={(p) =>
                  change({
                    variants: item.variants.map((x, i) =>
                      i === n ? { ...x, price: Number(p) } : x,
                    ),
                  })
                }
              />
              <div>
                <Field
                  label="Measure size (ml)"
                  value={v.ml}
                  type="number"
                  onChange={(p) =>
                    change({
                      variants: item.variants.map((x, i) =>
                        i === n ? { ...x, ml: Number(p) } : x,
                      ),
                    })
                  }
                />
                <button
                  className="text-btn danger"
                  onClick={() => change({ variants: item.variants.filter((_, i) => i !== n) })}
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
          <Btn
            onClick={() => change({ variants: [...item.variants, { label: "", price: 0, ml: 0 }] })}
          >
            Add variant
          </Btn>
        </>
      )}
      <h3>Recipe stock deduction</h3>
      <p className="fineprint">
        Bottle sales use sealed counts only; they never deduct open pouring stock or pouring
        ingredients. Recipes apply to poured drinks.
      </p>
      {item.recipe.map((r, n) => (
        <div className="form-two" key={n}>
          <Choice
            label="Ingredient"
            value={r.id}
            onChange={(id) =>
              change({ recipe: item.recipe.map((x, i) => (i === n ? { ...x, id } : x)) })
            }
            options={items
              .filter((i) => i.id !== item.id)
              .map((i) => ({ value: i.id, label: i.name + " (" + i.unit + ")" }))}
          />
          <div>
            <Field
              label="Quantity per sale"
              value={r.amount}
              onChange={(v) =>
                change({
                  recipe: item.recipe.map((x, i) => (i === n ? { ...x, amount: Number(v) } : x)),
                })
              }
              type="number"
            />
            <button
              className="text-btn danger"
              onClick={() => change({ recipe: item.recipe.filter((_, i) => i !== n) })}
            >
              Remove ingredient
            </button>
          </div>
        </div>
      ))}
      <Btn onClick={() => change({ recipe: [...item.recipe, { id: "", amount: 0 }] })}>
        Add recipe ingredient
      </Btn>
      <div className="heading-actions">
        <Btn primary disabled={busy || !categories.length} onClick={save}>
          Save item
        </Btn>
        <Btn disabled={busy} onClick={remove}>
          Delete item
        </Btn>
      </div>
    </div>
  );
}

function ReopenDay({
  saved,
  busy,
  onReopen,
}: {
  saved: boolean;
  busy: boolean;
  onReopen: (float: number, reason: string) => void;
}) {
  const [float, setFloat] = useState("");
  const [reason, setReason] = useState("");
  return (
    <details>
      <summary>Reopen today</summary>
      {!saved && (
        <label className="field">
          <span>Opening float this morning</span>
          <input type="number" min={0} value={float} onChange={(e) => setFloat(e.target.value)} />
        </label>
      )}
      <label className="field">
        <span>Reason</span>
        <input value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <button
        type="button"
        className="btn"
        disabled={busy || reason.trim().length < 3 || (!saved && float === "")}
        onClick={() => onReopen(Number(float || 0), reason.trim())}
      >
        Reopen day
      </button>
    </details>
  );
}
