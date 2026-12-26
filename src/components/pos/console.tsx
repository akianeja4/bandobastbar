import { useEffect, useState, type ReactNode } from "react";
import {
  LayoutGrid,
  UtensilsCrossed,
  Wine,
  ReceiptText,
  Package,
  ChartNoAxesCombined,
  Settings,
  ChevronDown,
  Plus,
  Search,
  Users,
  Clock3,
  ArrowUpRight,
  Printer,
  Wallet,
  ArrowRight,
  Minus,
  Trash2,
  Check,
  Keyboard,
  ShieldCheck,
  Wifi,
  WifiOff,
  LogOut,
  Download,
  MoveRight,
  Merge,
  Split,
  CheckCircle2,
  Banknote,
  CreditCard,
  Smartphone,
  Flame,
  Leaf,
  SlidersHorizontal,
  BookOpen,
  PanelLeftClose,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import {
  exportExcel,
  makeState,
  money,
  totals,
  stockAfter,
  rate,
  round,
  download,
  csv,
  type State,
  type Table,
  type Item,
  type Line,
} from "@/lib/pos";
import { connectSerial, connectUSB, openDrawer, rawPrint } from "@/lib/hardware";
import { registerOffline } from "@/lib/offline";
const icons = [
  LayoutGrid,
  UtensilsCrossed,
  ReceiptText,
  Package,
  ChartNoAxesCombined,
  Wallet,
  Settings,
];
export const views = ["floor", "menu", "bills", "inventory", "reports", "cash", "settings"];
const labels = [
  "Floor & tables",
  "New order",
  "Bills & tabs",
  "Inventory",
  "Reports",
  "Cash drawer",
  "Settings",
];
const mods = ["Ice", "Soda", "Water", "Less spicy", "No onion", "Extra lime"];
const uid = () => crypto.randomUUID();
function Field({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string | number;
  onChange: (s: string) => void;
  type?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={type === "email"}
      />
    </label>
  );
}
function Btn({
  children,
  onClick,
  primary = false,
  className = "",
  disabled = false,
}: {
  children: ReactNode;
  onClick: () => void;
  primary?: boolean;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      disabled={disabled}
      className={`btn ${primary ? "primary" : ""} ${className}`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
export function POSConsole({ view, onView }: { view: string; onView: (s: string) => void }) {
  const [s, setS] = useState<State | null>(null);
  const [selected, setSelected] = useState("T02");
  const [section, setSection] = useState("All sections");
  const [filter, setFilter] = useState("All tables");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All items");
  const [modal, setModal] = useState("");
  const [item, setItem] = useState<Item | null>(null);
  const [payment, setPayment] = useState("Cash");
  const [tender, setTender] = useState("");
  const [part, setPart] = useState("");
  const [customer, setCustomer] = useState("");
  const [note, setNote] = useState("");
  const [target, setTarget] = useState("");
  const [notice, setNotice] = useState("");
  const [online, setOnline] = useState(true);
  const [connected, setConnected] = useState("");
  const [now, setNow] = useState(Date.now());
  const [staff, setStaff] = useState({ id: "", name: "Cashier", role: "Cashier" });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [approval, setApproval] = useState<{ action: string; run: () => void } | null>(null);
  const [splitIds, setSplitIds] = useState<string[]>([]);
  const [splitMode, setSplitMode] = useState("By item");
  const [count, setCount] = useState("");
  const [cashAmount, setCashAmount] = useState("");
  const [cashKind, setCashKind] = useState("Pay in");
  const [storageError, setStorageError] = useState(false);
  const toast = (text: string) => setNotice(text);
  useEffect(() => {
    try {
      const saved = localStorage.getItem("bandobast-pos-v1");
      setS(saved ? (JSON.parse(saved) as State) : makeState());
    } catch {
      setStorageError(true);
      setS(makeState());
    }
    setOnline(navigator.onLine);
    void registerOffline();
    const net = () => setOnline(navigator.onLine);
    window.addEventListener("online", net);
    window.addEventListener("offline", net);
    const timer = setInterval(() => setNow(Date.now()), 30000);
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) setStaff({ id: "", name: "Cashier", role: "Cashier" });
      else setTimeout(() => void refreshStaff(), 0);
    });
    void refreshStaff();
    return () => {
      subscription.unsubscribe();
      clearInterval(timer);
      window.removeEventListener("online", net);
      window.removeEventListener("offline", net);
    };
  }, []);
  async function refreshStaff() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    const [p, r] = await Promise.all([
      supabase.from("profiles").select("display_name").eq("id", user.id).single(),
      supabase.from("user_roles").select("role").eq("user_id", user.id),
    ]);
    setStaff({
      id: user.id,
      name: p.data?.display_name ?? "Staff",
      role: r.data?.some((x) => x.role === "manager")
        ? "Manager"
        : r.data?.some((x) => x.role === "captain")
          ? "Captain"
          : "Cashier",
    });
  }
  const persist = (next: State) => {
    try {
      localStorage.setItem("bandobast-pos-v1", JSON.stringify(next));
      setS(next);
      setStorageError(false);
      return true;
    } catch {
      setStorageError(true);
      toast("Storage is full or unavailable. Export a backup before continuing.");
      return false;
    }
  };
  const update = (fn: (x: State) => State) => {
    if (s) persist(fn(s));
  };
  const audit = (state: State, action: string) => ({
    ...state,
    audit: [{ id: uid(), time: Date.now(), staff: staff.name, action }, ...state.audit],
  });
  const table = s?.tables.find((t) => t.id === selected);
  const bill = totals(table?.lines ?? [], table?.discount ?? 0);
  const active = s?.tables.filter((t) => t.lines.length) ?? [];
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "F9") {
        e.preventDefault();
        guard("Manual cash drawer open", () => void drawer());
      }
      if (e.key === "F2") {
        e.preventDefault();
        newOrder();
      }
      if (e.key === "F8") {
        e.preventDefault();
        if (table?.lines.length) {
          setPayment("Cash");
          setTender("");
          setModal("payment");
        }
      }
      if (e.key === "Escape") setModal("");
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  async function guard(action: string, run: () => void) {
    if (!navigator.onLine) {
      toast("Manager approval requires an internet connection. Ordinary orders remain available.");
      return;
    }
    setApproval({ action, run });
    setModal("approval");
  }
  async function approve() {
    if (!approval) return;
    setBusy(true);
    try {
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();
      if (error || !user) throw Error("Sign in with a confirmed manager account first.");
      const { error: err } = await supabase
        .from("manager_approvals")
        .insert({ manager_id: user.id, action: approval.action });
      if (err) throw Error("This account has no Manager role. Owner provisioning is required.");
      const run = approval.run;
      setModal("");
      setApproval(null);
      setNotice("");
      run();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Approval failed");
    } finally {
      setBusy(false);
    }
  }
  async function drawer() {
    try {
      await openDrawer(s?.settings.drawerPin ?? 0);
      toast("Drawer pulse sent.");
      update((x) => audit(x, "Opened cash drawer"));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Drawer unavailable");
    }
  }
  if (!s) return <div className="loading">Preparing your till…</div>;
  const settings = s.settings;
  const sections = ["All sections", "AC Dining", "Bar & Lounge", "Garden", "Takeaway"];
  const available = s.tables.filter((t) => t.status === "available").length;
  const counts = {
    available,
    running: s.tables.filter((t) => t.status === "running").length,
    printed: s.tables.filter((t) => t.status === "printed").length,
    reserved: s.tables.filter((t) => t.status === "reserved").length,
  };
  const setTable = (change: Partial<Table>) =>
    update((x) => ({
      ...x,
      tables: x.tables.map((t) => (t.id === selected ? { ...t, ...change } : t)),
    }));
  const newOrder = (takeaway = false) => {
    const free = s.tables.find((t) => t.status === "available");
    if (takeaway) {
      const id = "TA" + (s.tables.filter((t) => t.section === "Takeaway").length + 1);
      update((x) => ({
        ...x,
        tables: [
          ...x.tables,
          {
            id,
            section: "Takeaway",
            seats: 0,
            status: "available",
            started: 0,
            lines: [],
            guest: "",
            discount: 0,
          },
        ],
      }));
      setSelected(id);
    } else if (free) setSelected(free.id);
    else {
      toast("All tables occupied. Open a named bar tab instead.");
      return;
    }
    onView("menu");
  };
  function add(it: Item, variant: { label: string; price: number; ml: number }) {
    if (!table) return;
    const price = rate(variant.price, table.section, settings, new Date());
    const match = table.lines.find(
      (l) => l.itemId === it.id && l.unit === variant.label && l.note === note && l.price === price,
    );
    const lines = match
      ? table.lines.map((l) => (l.id === match.id ? { ...l, qty: l.qty + 1 } : l))
      : [
          ...table.lines,
          {
            id: uid(),
            itemId: it.id,
            name: it.name,
            kind: it.kind,
            qty: 1,
            price,
            unit: variant.label,
            ml: variant.ml,
            tax: it.tax,
            inclusive: it.inclusive,
            sent: 0,
            note,
            recipe: it.recipe,
          },
        ];
    setTable({ lines, status: "running", started: table.started || Date.now() });
    setModal("");
    setNote("");
  }
  function changeQty(l: Line, d: number) {
    if (!table) return;
    const run = () =>
      update((x) =>
        audit(
          {
            ...x,
            items:
              l.qty + d < l.sent
                ? stockAfter(x.items, [{ ...l, qty: -Math.min(l.sent - l.qty - d, -d) }])
                : x.items,
            tables: x.tables.map((t) =>
              t.id === selected
                ? {
                    ...t,
                    lines: t.lines
                      .map((y) =>
                        y.id === l.id
                          ? { ...y, qty: y.qty + d, sent: Math.min(y.sent, y.qty + d) }
                          : y,
                      )
                      .filter((y) => y.qty > 0),
                  }
                : t,
            ),
          },
          `${l.qty + d < l.sent ? "Cancelled sent item" : "Quantity change"}: ${l.name} (${d}) at ${selected}`,
        ),
      );
    if (l.qty + d < l.sent) void guard("Cancel sent item: " + l.name, run);
    else run();
  }
  function printTicket(
    kind: string,
    lines: Line[] = table?.lines ?? [],
    reprint = false,
    context?: { table: string; discount: number; id: string },
  ) {
    if (!lines.length) {
      toast("Nothing to print.");
      return;
    }
    const filtered =
      kind === "KOT"
        ? lines.filter((l) => l.kind === "food")
        : kind === "BOT"
          ? lines.filter((l) => l.kind === "drink")
          : lines;
    if (!filtered.length) return;
    const t = totals(filtered, context?.discount ?? table?.discount ?? 0);
    const el = document.getElementById("receipt");
    if (el) {
      el.replaceChildren();
      const h = document.createElement("h2");
      h.textContent = settings.name + " Bar & Restaurant";
      el.appendChild(h);
      for (const text of [
        kind + (reprint ? " · COPY" : "") + (context ? " · " + context.id : ""),
        "Table / Tab: " + (context?.table ?? selected),
        new Date().toLocaleString("en-IN"),
        ...(settings.gstin ? ["GSTIN: " + settings.gstin] : []),
        ...(settings.fssai ? ["FSSAI: " + settings.fssai] : []),
        ...filtered.map(
          (l) =>
            `${l.qty} × ${l.name} (${l.unit}) ${kind === "Tax Invoice" ? money(l.qty * l.price) : ""}${l.note ? " — " + l.note : ""}`,
        ),
        ...(kind === "Tax Invoice"
          ? [
              "Subtotal: " + money(t.subtotal),
              "Discount: " + money(t.discount),
              "Tax: " + money(t.tax),
              "TOTAL: " + money(t.total),
              settings.footer,
            ]
          : []),
      ]) {
        const p = document.createElement("p");
        p.textContent = text;
        el.appendChild(p);
      }
      el.style.width = settings.width + "mm";
      document.documentElement.style.setProperty("--receipt-width", settings.width + "mm");
      if (connected)
        void rawPrint(el.innerText)
          .then(() => toast(kind + " sent to printer."))
          .catch((e) => toast(e instanceof Error ? e.message : "Print failed"));
      else window.print();
    }
  }
  async function sendTickets() {
    if (!s || !table) return;
    const pending = table.lines
      .filter((l) => l.qty > l.sent)
      .map((l) => ({ ...l, qty: l.qty - l.sent }));
    if (!pending.length) {
      toast("All items already sent.");
      return;
    }
    const stock = stockAfter(s.items, pending);
    if (stock.some((i) => i.stock < 0)) {
      toast("Insufficient stock. Update inventory before sending.");
      return;
    }
    update((x) =>
      audit(
        {
          ...x,
          items: stock,
          tables: x.tables.map((t) =>
            t.id === selected ? { ...t, lines: t.lines.map((l) => ({ ...l, sent: l.qty })) } : t,
          ),
        },
        `Sent KOT/BOT for ${selected}`,
      ),
    );
    printTicket("KOT", pending);
    printTicket("BOT", pending);
    toast("Order sent. Food → kitchen · Drinks → bar.");
  }
  const payLines =
    splitMode === "Equally" && modal === "split"
      ? (table?.lines.map((l) => ({ ...l, qty: l.qty / 2, sent: l.sent / 2 })) ?? [])
      : splitMode === "By item" && modal === "split"
        ? (table?.lines.filter((l) => splitIds.includes(l.id)) ?? [])
        : splitMode === "Food vs liquor" && modal === "split"
          ? (table?.lines.filter((l) => l.kind === "food") ?? [])
          : (table?.lines ?? []);
  function settle(lines: Line[] = table?.lines ?? [], keepRest = false) {
    if (!s || !table || !lines.length) return;
    const total = totals(lines, table.discount);
    let payments = [{ method: payment, amount: total.total }];
    if (payment === "Cash" && Number(tender) < total.total) {
      toast("Tendered cash must cover the total.");
      return;
    }
    if (payment === "Split") {
      const cash = Number(part);
      if (!(cash >= 0 && cash <= total.total)) {
        toast("Cash portion must be between zero and bill total.");
        return;
      }
      payments = [
        { method: "Cash", amount: cash },
        { method: "UPI", amount: round(total.total - cash) },
      ];
    }
    if (payment === "Credit" && !customer.trim()) {
      toast("Enter the customer name for Khata.");
      return;
    }
    const pending = lines.map((l) => ({ ...l, qty: Math.max(0, l.qty - l.sent) }));
    const stock = stockAfter(s.items, pending);
    if (stock.some((i) => i.stock < 0)) {
      toast("Insufficient stock for this sale.");
      return;
    }
    const remaining = keepRest
      ? table.lines
          .map((l) => {
            const paid = lines.find((y) => y.id === l.id);
            return paid
              ? { ...l, qty: l.qty - paid.qty, sent: Math.max(0, l.sent - paid.sent) }
              : l;
          })
          .filter((l) => l.qty > 0)
      : [];
    const sale = {
      id: "INV-" + String(s.sales.length + 1).padStart(4, "0"),
      table: selected,
      time: Date.now(),
      lines,
      total: total.total,
      tax: total.tax,
      discount: total.discount,
      payments,
      customer,
    };
    if (
      persist(
        audit(
          {
            ...s,
            items: stock,
            sales: [sale, ...s.sales],
            tables: s.tables.map((t) =>
              t.id === selected
                ? {
                    ...t,
                    lines: remaining,
                    status: remaining.length ? "running" : "available",
                    started: remaining.length ? t.started : 0,
                    guest: remaining.length ? t.guest : "",
                    discount: remaining.length ? t.discount : 0,
                  }
                : t,
            ),
          },
          `Settled ${sale.id} · ${money(sale.total)}`,
        ),
      )
    ) {
      setModal("");
      setTender("");
      setCustomer("");
      toast(
        `${sale.id} settled · ${payment === "Cash" ? "Change " + money(Number(tender) - total.total) : payment}`,
      );
      if (payments.some((p) => p.method === "Cash" && p.amount > 0) && connected) void drawer();
    }
  }
  const today = new Date().toDateString();
  const sales = s.sales.filter((x) => new Date(x.time).toDateString() === today);
  const totalSales = sales.reduce((sum, x) => sum + x.total, 0);
  const low = s.items.filter((i) => i.stock <= i.low);
  const expected =
    settings.float +
    s.cash
      .filter((c) => new Date(c.time).toDateString() === today)
      .reduce((v, c) => v + c.amount, 0) +
    sales
      .flatMap((x) => x.payments)
      .filter((p) => p.method === "Cash")
      .reduce((sum, p) => sum + p.amount, 0);
  const exportSales = () =>
    download(
      csv([
        ["Invoice", "Table", "Date", "Total", "Tax", "Payment", "Customer"],
        ...sales.map((x) => [
          x.id,
          x.table,
          new Date(x.time).toISOString(),
          x.total,
          x.tax,
          x.payments.map((p) => p.method + ": " + p.amount).join("; "),
          x.customer,
        ]),
      ]),
      "bandobast-sales.csv",
    );
  const inventoryExport = () =>
    download(
      csv([
        ["Item", "Unit", "Opening", "Closing", "Used", "30ml pegs remaining"],
        ...s.items.map((i) => [
          i.name,
          i.unit,
          i.opening,
          i.stock,
          round(i.opening - i.stock),
          i.unit === "ml" ? Math.floor(i.stock / 30) : "",
        ]),
      ]),
      "bandobast-stock.csv",
    );
  const go = (v: string) => {
    setSearch("");
    onView(v);
  };
  return (
    <div className="pos-shell">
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
                className={`rail-link ${view === v ? "active" : ""}`}
                onClick={() => go(v)}
                title={labels[i]}
                aria-label={labels[i]}
              >
                <Icon size={22} />
                <span>
                  {["Floor", "Order", "Bills", "Stock", "Reports", "Cash", "Settings"][i]}
                </span>
              </button>
            );
          })}
        </div>
        <button
          className="rail-link bottom"
          onClick={() => setModal("shortcuts")}
          aria-label="Keyboard shortcuts"
        >
          <Keyboard size={22} />
          <span>Shortcuts</span>
        </button>
        <div className="rail-avatar">{staff.name.slice(0, 1)}</div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="business">
            <strong>
              {settings.name}
              <span> BAR & RESTAURANT</span>
            </strong>
            <span className="business-sub">
              Point of sale <span className="sep">/</span> Maharashtra
            </span>
          </div>
          <div className="top-right">
            <span className={`connection ${online ? "" : "offline"}`}>
              {online ? <Wifi size={14} /> : <WifiOff size={14} />} {online ? "Online" : "Offline"}
            </span>
            <div className="header-divider" />
            <span className="date">
              {new Date(now).toLocaleDateString("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
              <small>
                {new Date(now).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
              </small>
            </span>
            <button className="staff-switch" onClick={() => setModal("auth")}>
              <span className="avatar">{staff.name.slice(0, 1)}</span>
              <span>
                {staff.name}
                <small>{staff.role} · Switch user</small>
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
                  EVENING SERVICE <span className="live-dot" /> LIVE
                </div>
                <h1>{labels[views.indexOf(view)] ?? "Floor & tables"}</h1>
                <p>
                  {view === "floor"
                    ? "A clear view of your floor. A smooth flow of service."
                    : view === "menu"
                      ? `Taking orders for ${selected} · ${table?.section ?? "Select a table"}`
                      : view === "inventory"
                        ? "Every bottle, every peg, every plate. Accounted for."
                        : view === "reports"
                          ? "Your business, at a glance."
                          : view === "settings"
                            ? "Make this till work your way."
                            : view === "cash"
                              ? "Keep every rupee accounted for."
                              : "Open tabs and completed invoices, all in one place."}
                </p>
              </div>
              <div className="heading-actions">
                {view === "floor" ? (
                  <>
                    <Btn onClick={() => newOrder(true)}>
                      <Package size={17} /> Takeaway
                    </Btn>
                    <Btn primary onClick={() => newOrder()}>
                      <Plus size={19} /> New order <kbd>F2</kbd>
                    </Btn>
                  </>
                ) : view === "reports" || view === "bills" ? (
                  <div className="heading-actions">
                    <Btn onClick={exportSales}>
                      <Download size={17} /> Export CSV
                    </Btn>
                    <Btn
                      onClick={() =>
                        void exportExcel(sales).catch(() =>
                          toast("Excel export failed. Use CSV instead."),
                        )
                      }
                    >
                      Excel
                    </Btn>
                  </div>
                ) : view === "inventory" ? (
                  <Btn
                    primary
                    onClick={() => {
                      setItem({
                        id: uid(),
                        name: "",
                        category: "Starters",
                        kind: "food",
                        price: 0,
                        unit: "plate",
                        tax: 5,
                        inclusive: false,
                        stock: 0,
                        opening: 0,
                        low: 10,
                        variants: [{ label: "Full", price: 0, ml: 0 }],
                        recipe: [],
                      });
                      setModal("edit");
                    }}
                  >
                    <Plus size={18} /> Add item
                  </Btn>
                ) : null}
              </div>
            </div>
            {storageError && (
              <div className="warning">
                Local storage unavailable. Billing cannot be saved safely. Export your backup.
              </div>
            )}
            {view === "floor" && (
              <>
                <div className="stats-grid">
                  {(
                    [
                      ["Available", counts.available, "Ready for guests", "available"],
                      [
                        "Running",
                        counts.running,
                        money(
                          active
                            .filter((t) => t.status === "running")
                            .reduce((sum, t) => sum + totals(t.lines, t.discount).total, 0),
                        ) + " on floor",
                        "running",
                      ],
                      ["Bill printed", counts.printed, "Awaiting payment", "printed"],
                      ["Reserved", counts.reserved, "Guests on the way", "reserved"],
                    ] as const
                  ).map(([label, n, sub, status]) => (
                    <button
                      className={`stat-card ${status}`}
                      key={status}
                      onClick={() => setFilter(filter === label ? "All tables" : label)}
                    >
                      <div>
                        <span className="status-dot" />
                        {label}
                        <ArrowUpRight size={15} />
                      </div>
                      <strong>{String(n).padStart(2, "0")}</strong>
                      <small>{sub}</small>
                    </button>
                  ))}
                </div>
                <div className="section-tabs">
                  {sections.map((sec) => (
                    <button
                      key={sec}
                      className={section === sec ? "active" : ""}
                      onClick={() => setSection(sec)}
                    >
                      {sec}
                      {sec === "All sections" && <span>{s.tables.length}</span>}
                    </button>
                  ))}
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
                    <kbd>/</kbd>
                  </div>
                  <button
                    className="filter-btn"
                    onClick={() => setFilter(filter === "All tables" ? "Running" : "All tables")}
                  >
                    <SlidersHorizontal size={16} />
                    {filter}
                    <ChevronDown size={15} />
                  </button>
                  <span className="floor-count">
                    {
                      s.tables.filter((t) => section === "All sections" || t.section === section)
                        .length
                    }{" "}
                    tables <LayoutGrid size={16} />
                  </span>
                </div>
                {["AC Dining", "Bar & Lounge", "Garden", "Takeaway"]
                  .filter((sec) => section === "All sections" || section === sec)
                  .map((sec) => {
                    const tables = s.tables.filter(
                      (t) =>
                        t.section === sec &&
                        (t.id.toLowerCase().includes(search.toLowerCase()) ||
                          t.guest.toLowerCase().includes(search.toLowerCase())) &&
                        (filter === "All tables" ||
                          t.status ===
                            (
                              {
                                Available: "available",
                                Running: "running",
                                "Bill printed": "printed",
                                Reserved: "reserved",
                              } as Record<string, string>
                            )[filter]),
                    );
                    if (!tables.length) return null;
                    return (
                      <section className="floor-section" key={sec}>
                        <div className="section-title">
                          <span className="section-icon">
                            {sec === "Bar & Lounge" ? (
                              <Wine size={15} />
                            ) : sec === "Garden" ? (
                              <Leaf size={15} />
                            ) : (
                              <UtensilsCrossed size={15} />
                            )}
                          </span>
                          <h2>{sec}</h2>
                          <span>{tables.length} tables</span>
                          <div />
                          <small>
                            {sec === "AC Dining"
                              ? "Comfort meets conversation"
                              : sec === "Bar & Lounge"
                                ? "Good spirits. Great company."
                                : sec === "Garden"
                                  ? "Under the open sky"
                                  : ""}
                          </small>
                        </div>
                        <div className="table-grid">
                          {tables.map((t) => (
                            <button
                              key={t.id}
                              aria-label={`Table ${t.id}`}
                              className={`table-tile ${t.status} ${selected === t.id ? "selected" : ""}`}
                              onClick={() => setSelected(t.id)}
                              onDoubleClick={() => go("menu")}
                            >
                              <div className="tile-top">
                                <span>{t.id}</span>
                                <span className="tile-seats">
                                  <Users size={13} />
                                  {t.seats}
                                </span>
                              </div>
                              <span className="tile-status">
                                <span className="status-dot" />
                                {t.status === "printed"
                                  ? "Bill printed"
                                  : t.status === "available"
                                    ? "Available"
                                    : t.status === "reserved"
                                      ? "Reserved"
                                      : "Running"}
                              </span>
                              {t.lines.length ? (
                                <strong>{money(totals(t.lines, t.discount).total)}</strong>
                              ) : (
                                <span className="table-empty">
                                  {t.status === "reserved" ? "Expected guests" : "Ready to seat"}
                                </span>
                              )}
                              <div className="tile-bottom">
                                {t.started ? (
                                  <>
                                    <Clock3 size={12} />
                                    {Math.max(0, Math.floor((now - t.started) / 60000))} min
                                    <span>{t.lines.reduce((n, l) => n + l.qty, 0)} items</span>
                                  </>
                                ) : (
                                  <>
                                    <span>
                                      {t.status === "reserved"
                                        ? "Reservation"
                                        : sec === "Bar & Lounge"
                                          ? "Bar service"
                                          : "Dine in"}
                                    </span>
                                    <Plus size={14} />
                                  </>
                                )}
                              </div>
                              {selected === t.id && (
                                <span className="selected-check">
                                  <Check size={11} />
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      </section>
                    );
                  })}
                <div className="floor-note">
                  <ShieldCheck size={16} />
                  <span>
                    All orders are saved on this till. Keep serving, even if Wi-Fi takes a break.
                  </span>
                  <span className="saved">
                    <span className="live-dot" /> Locally saved
                  </span>
                </div>
              </>
            )}
            {view === "menu" && (
              <>
                <div className="order-table-selector">
                  {active.map((t) => (
                    <button
                      className={selected === t.id ? "active" : ""}
                      key={t.id}
                      onClick={() => setSelected(t.id)}
                    >
                      {t.id} <small>{money(totals(t.lines, t.discount).total)}</small>
                    </button>
                  ))}
                  <Btn onClick={() => newOrder()}>
                    <Plus size={16} /> Table
                  </Btn>
                </div>
                <div className="search-box menu-search">
                  <Search size={18} />
                  <input
                    placeholder="Search your menu…"
                    aria-label="Search menu"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  <span>{s.items.length} items</span>
                </div>
                <div className="category-list">
                  {["All items", ...new Set(s.items.map((i) => i.category))].map((c) => (
                    <button
                      key={c}
                      className={category === c ? "active" : ""}
                      onClick={() => setCategory(c)}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <div className="menu-grid">
                  {s.items
                    .filter(
                      (i) =>
                        (category === "All items" || i.category === category) &&
                        i.name.toLowerCase().includes(search.toLowerCase()),
                    )
                    .map((i) => (
                      <button
                        className={`menu-item ${i.kind}`}
                        key={i.id}
                        onClick={() => {
                          setItem(i);
                          setModal("variant");
                          setNote("");
                        }}
                      >
                        <span className="menu-type">
                          {i.kind === "drink" ? <Wine size={18} /> : <UtensilsCrossed size={18} />}
                          <span>{i.category}</span>
                          <Plus size={17} />
                        </span>
                        <strong>{i.name}</strong>
                        <small>
                          {i.variants[0]?.label} · {i.tax ? i.tax + "% tax" : "Tax not configured"}
                        </small>
                        <div>
                          <b>
                            {money(
                              rate(i.price, table?.section ?? "AC Dining", settings, new Date()),
                            )}
                          </b>
                          <span className={i.stock <= i.low ? "low-text" : ""}>
                            {i.stock <= i.low ? "Low stock" : "In stock"}
                          </span>
                        </div>
                      </button>
                    ))}
                </div>
                {!s.items.length && (
                  <div className="empty-state">
                    <BookOpen />
                    <h2>Your menu starts here</h2>
                    <p>Add your first item in Inventory.</p>
                    <Btn primary onClick={() => go("inventory")}>
                      Manage menu
                    </Btn>
                  </div>
                )}
              </>
            )}
            {view === "bills" && (
              <>
                <div className="section-tabs">
                  <button className="active">
                    Open tabs <span>{active.length}</span>
                  </button>
                  <button onClick={() => setModal("tab")}>
                    <Plus size={16} /> Named bar tab
                  </button>
                </div>
                <div className="data-card">
                  <h2>On the floor</h2>
                  {active.map((t) => (
                    <div className="data-row" key={t.id}>
                      <span className="row-icon">
                        <ReceiptText size={19} />
                      </span>
                      <div>
                        <b>
                          {t.id} {t.guest && "· " + t.guest}
                        </b>
                        <small>
                          {t.section} · {t.lines.length} line items
                        </small>
                      </div>
                      <strong>{money(totals(t.lines, t.discount).total)}</strong>
                      <Btn
                        onClick={() => {
                          setSelected(t.id);
                          go("menu");
                        }}
                      >
                        View bill <ArrowRight size={16} />
                      </Btn>
                    </div>
                  ))}
                </div>
                <div className="data-card">
                  <h2>
                    Completed invoices <span className="muted">{sales.length} today</span>
                  </h2>
                  {sales.map((sale) => (
                    <div className="data-row" key={sale.id}>
                      <div>
                        <b>
                          {sale.id} · {sale.table}
                        </b>
                        <small>
                          {new Date(sale.time).toLocaleTimeString()} ·{" "}
                          {sale.payments.map((p) => p.method).join(" + ")}{" "}
                          {sale.customer && "· " + sale.customer}
                        </small>
                      </div>
                      <strong>{money(sale.total)}</strong>
                      <Btn
                        onClick={() =>
                          void guard("Reprint " + sale.id, () =>
                            printTicket("Tax Invoice", sale.lines, true, {
                              table: sale.table,
                              discount: sale.lines.length
                                ? round(
                                    (sale.discount /
                                      sale.lines.reduce((sum, l) => sum + l.price * l.qty, 0)) *
                                      100,
                                  )
                                : 0,
                              id: sale.id,
                            }),
                          )
                        }
                      >
                        <Printer size={16} /> Reprint
                      </Btn>
                    </div>
                  ))}
                  {!sales.length && (
                    <p className="empty-text">
                      Settled bills will appear here. A fresh service awaits.
                    </p>
                  )}
                </div>
              </>
            )}
            {view === "inventory" && (
              <>
                <div className="inventory-summary">
                  <div>
                    <Package size={21} />
                    <span>
                      <b>{s.items.length}</b> menu items
                    </span>
                  </div>
                  <div>
                    <Wine size={21} />
                    <span>
                      <b>{s.items.filter((i) => i.unit === "ml").length}</b> liquor bottles
                    </span>
                  </div>
                  <div className="low-text">
                    <Flame size={21} />
                    <span>
                      <b>{low.length}</b> low-stock alerts
                    </span>
                  </div>
                  <Btn onClick={inventoryExport}>
                    <Download size={16} /> Stock sheet
                  </Btn>
                  <Btn
                    onClick={() =>
                      void guard("Set daily opening stock", () =>
                        update((x) =>
                          audit(
                            { ...x, items: x.items.map((i) => ({ ...i, opening: i.stock })) },
                            "Set daily opening stock",
                          ),
                        ),
                      )
                    }
                  >
                    Set opening stock
                  </Btn>
                </div>
                <div className="search-box menu-search">
                  <Search size={17} />
                  <input
                    placeholder="Search inventory…"
                    aria-label="Search inventory"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <div className="data-card inventory-card">
                  <div className="inventory-head">
                    <span>ITEM / CATEGORY</span>
                    <span>SELLING RATE</span>
                    <span>STOCK</span>
                    <span>TAX</span>
                    <span />
                  </div>
                  {s.items
                    .filter((i) => i.name.toLowerCase().includes(search.toLowerCase()))
                    .map((i) => (
                      <div className="inventory-row" key={i.id}>
                        <div>
                          <b>{i.name}</b>
                          <small>
                            {i.category} · {i.unit}
                          </small>
                        </div>
                        <span>{money(i.price)}</span>
                        <span className={i.stock <= i.low ? "low-text" : ""}>
                          {i.stock.toLocaleString()} {i.unit}
                        </span>
                        <span>
                          {i.tax}% {i.inclusive ? "incl." : ""}
                        </span>
                        <button
                          className="text-btn"
                          onClick={() => {
                            setItem(structuredClone(i));
                            setModal("edit");
                          }}
                        >
                          Edit <ArrowUpRight size={14} />
                        </button>
                      </div>
                    ))}
                </div>
                <div className="floor-note">
                  <ShieldCheck size={17} />
                  <span>
                    Sample menu & floor data. Replace with your real menu before live service.
                  </span>
                  <button
                    className="text-btn danger"
                    onClick={() =>
                      void guard("Wipe sample menu", () => {
                        if (
                          s.sales.length ||
                          active.some((t) => t.lines.some((l) => !l.id.startsWith("demo-")))
                        ) {
                          toast("Clear live orders first. Sales history will never be wiped here.");
                          return;
                        }
                        update((x) =>
                          audit(
                            {
                              ...x,
                              items: [],
                              tables: x.tables.map((t) => ({
                                ...t,
                                lines: [],
                                status: "available",
                                started: 0,
                              })),
                            },
                            "Wiped sample menu",
                          ),
                        );
                      })
                    }
                  >
                    Wipe sample data
                  </button>
                </div>
              </>
            )}
            {view === "reports" && (
              <>
                <div className="report-stats">
                  <div className="metric">
                    <small>TOTAL SALES · TODAY</small>
                    <strong>{money(totalSales)}</strong>
                    <span>{sales.length} settled bills</span>
                  </div>
                  <div className="metric">
                    <small>FOOD SALES</small>
                    <strong>
                      {money(
                        sales.reduce(
                          (n, x) => n + totals(x.lines.filter((l) => l.kind === "food")).subtotal,
                          0,
                        ),
                      )}
                    </strong>
                    <span>Kitchen performance</span>
                  </div>
                  <div className="metric">
                    <small>BAR SALES</small>
                    <strong>
                      {money(
                        sales.reduce(
                          (n, x) => n + totals(x.lines.filter((l) => l.kind === "drink")).subtotal,
                          0,
                        ),
                      )}
                    </strong>
                    <span>Drinks & mixers</span>
                  </div>
                </div>
                <div className="report-columns">
                  <div className="data-card">
                    <h2>Payment breakdown</h2>
                    {["Cash", "UPI", "Card", "Credit"].map((method) => {
                      const amount = sales
                        .flatMap((x) => x.payments)
                        .filter((p) => p.method === method)
                        .reduce((n, p) => n + p.amount, 0);
                      return (
                        <div className="payment-report" key={method}>
                          <span>{method}</span>
                          <div>
                            <i
                              style={{
                                width: Math.max(2, (amount / (totalSales || 1)) * 100) + "%",
                              }}
                            />
                          </div>
                          <b>{money(amount)}</b>
                        </div>
                      );
                    })}
                  </div>
                  <div className="data-card">
                    <h2>Top-selling items</h2>
                    {Object.entries(
                      sales
                        .flatMap((x) => x.lines)
                        .reduce(
                          (a, l) => ({ ...a, [l.name]: (a[l.name] ?? 0) + l.qty }),
                          {} as Record<string, number>,
                        ),
                    )
                      .sort((a, b) => b[1] - a[1])
                      .slice(0, 5)
                      .map(([name, qty], i) => (
                        <div className="data-row" key={name}>
                          <span className="rank">0{i + 1}</span>
                          <b>{name}</b>
                          <span>{qty} sold</span>
                        </div>
                      ))}
                    {!sales.length && (
                      <p className="empty-text">Your bestsellers will show after the first sale.</p>
                    )}
                  </div>
                </div>
                <div className="data-card">
                  <h2>
                    Cancelled sent items{" "}
                    <span className="muted">
                      {s.audit.filter((a) => a.action.startsWith("Cancelled sent item")).length}{" "}
                      events
                    </span>
                  </h2>
                  {s.audit
                    .filter((a) => a.action.startsWith("Cancelled sent item"))
                    .map((a) => (
                      <div className="data-row" key={a.id}>
                        <div>
                          <b>{a.action}</b>
                          <small>
                            {a.staff} · {new Date(a.time).toLocaleString()}
                          </small>
                        </div>
                      </div>
                    ))}
                  <Btn
                    onClick={() =>
                      download(
                        csv([
                          ["Time", "Staff", "Action"],
                          ...s.audit.map((a) => [
                            new Date(a.time).toISOString(),
                            a.staff,
                            a.action,
                          ]),
                        ]),
                        "bandobast-audit.csv",
                      )
                    }
                  >
                    Export audit CSV
                  </Btn>
                </div>
                <div className="data-card">
                  <h2>
                    Audit trail <span className="muted">Sensitive actions & service activity</span>
                  </h2>
                  {s.audit.slice(0, 30).map((a) => (
                    <div className="data-row" key={a.id}>
                      <ShieldCheck size={17} />
                      <div>
                        <b>{a.action}</b>
                        <small>
                          {a.staff} · {new Date(a.time).toLocaleString()}
                        </small>
                      </div>
                    </div>
                  ))}
                  {!s.audit.length && (
                    <p className="empty-text">
                      No activity yet. Manager approvals are also recorded online.
                    </p>
                  )}
                </div>
                <div className="data-card">
                  <h2>Credit / Khata</h2>
                  {s.sales
                    .filter((x) => x.payments.some((p) => p.method === "Credit"))
                    .map((x) => (
                      <div className="data-row" key={x.id}>
                        <div>
                          <b>{x.customer}</b>
                          <small>{x.id}</small>
                        </div>
                        <strong>
                          {money(
                            x.payments
                              .filter((p) => p.method === "Credit")
                              .reduce((n, p) => n + p.amount, 0),
                          )}
                        </strong>
                        <Btn
                          onClick={() => {
                            setTarget(x.id);
                            setModal("credit");
                          }}
                        >
                          Collect due
                        </Btn>
                      </div>
                    ))}
                </div>
              </>
            )}
            {view === "cash" && (
              <>
                <div className="report-stats">
                  <div className="metric">
                    <small>OPENING FLOAT</small>
                    <strong>{money(settings.float)}</strong>
                    <Btn
                      onClick={() => {
                        setCashKind("Opening float");
                        setCashAmount(String(settings.float));
                        setModal("cashmove");
                      }}
                    >
                      Set opening float
                    </Btn>
                  </div>
                  <div className="metric">
                    <small>CASH MOVEMENTS</small>
                    <strong>
                      {money(
                        s.cash
                          .filter((c) => new Date(c.time).toDateString() === today)
                          .reduce((v, c) => v + c.amount, 0),
                      )}
                    </strong>
                    <span>Pay ins less paid outs</span>
                  </div>
                  <div className="metric">
                    <small>BLIND DAY-END CLOSE</small>
                    <strong>Count. Close.</strong>
                    <Btn
                      primary
                      onClick={() => {
                        setCount("");
                        setModal("close");
                      }}
                    >
                      Close the day <ArrowRight size={17} />
                    </Btn>
                  </div>
                </div>
                <div className="heading-actions">
                  <Btn
                    onClick={() => {
                      setCashKind("Pay in");
                      setModal("cashmove");
                    }}
                  >
                    Cash in / Pay in <Plus size={16} />
                  </Btn>
                  <Btn
                    onClick={() => {
                      setCashKind("Paid out");
                      setModal("cashmove");
                    }}
                  >
                    Cash out / Paid out <Minus size={16} />
                  </Btn>
                  <Btn onClick={() => void guard("Manual drawer open", () => void drawer())}>
                    <Wallet size={17} /> Open drawer <kbd>F9</kbd>
                  </Btn>
                </div>
                <div className="data-card">
                  <h2>Cash ledger</h2>
                  {s.cash.map((c) => (
                    <div className="data-row" key={c.time}>
                      <div>
                        <b>{c.note}</b>
                        <small>{new Date(c.time).toLocaleString()}</small>
                      </div>
                      <strong>{money(c.amount)}</strong>
                    </div>
                  ))}
                  {!s.cash.length && <p className="empty-text">No cash movements recorded.</p>}
                </div>
                <div className="data-card">
                  <h2>Z-reports</h2>
                  {s.closes.map((c) => (
                    <div className="data-row" key={c.time}>
                      <div>
                        <b>{new Date(c.time).toLocaleDateString()}</b>
                        <small>
                          Expected {money(c.expected)} · Counted {money(c.actual)}
                        </small>
                      </div>
                      <strong className={c.actual !== c.expected ? "low-text" : ""}>
                        Difference {money(c.actual - c.expected)}
                      </strong>
                    </div>
                  ))}
                </div>
              </>
            )}
            {view === "settings" && (
              <SettingsPanel
                state={s}
                update={update}
                connected={connected}
                connect={async (kind) => {
                  try {
                    if (kind === "USB") await connectUSB();
                    else await connectSerial();
                    setConnected(kind);
                    toast(kind + " printer connected.");
                  } catch (e) {
                    toast(e instanceof Error ? e.message : "Connection failed");
                  }
                }}
                guard={guard}
                drawer={drawer}
                onAuth={() => setModal("auth")}
                toast={toast}
              />
            )}
          </main>
          <aside className="bill-panel">
            <div className="bill-header">
              <div>
                <span className="eyebrow">CURRENT ORDER</span>
                <h2>
                  {table?.id ?? "Select table"}{" "}
                  <span className={`mini-status ${table?.status ?? "available"}`}>
                    {table?.status === "printed"
                      ? "Bill printed"
                      : table?.lines.length
                        ? "Running"
                        : "Available"}
                  </span>
                </h2>
              </div>
              <button
                className="icon-btn"
                aria-label="Table operations"
                onClick={() => setModal("operations")}
              >
                <SlidersHorizontal size={19} />
              </button>
            </div>
            <div className="bill-meta">
              <span>
                <Users size={14} /> {table?.seats ?? 0} guests
              </span>
              <span>
                <Clock3 size={14} />{" "}
                {table?.started ? Math.floor((now - table.started) / 60000) : 0} min
              </span>
              <span>{table?.section}</span>
            </div>
            <div className="bill-order-tools">
              <button className="text-btn" onClick={() => setModal("guest")}>
                <Users size={14} />
                {table?.guest || "Add guest details"} <Plus size={13} />
              </button>
              <span>#{table?.id.replace("T", "00")}</span>
            </div>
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
                        <span className={`food-indicator ${l.kind}`} />
                        <div>
                          <b>{l.name}</b>
                          <small>
                            {l.unit} {l.sent > 0 && <span className="sent-label">· Sent</span>}
                          </small>
                          {l.note && <small>{l.note}</small>}
                        </div>
                      </div>
                      <div className="quantity">
                        <button aria-label={"Decrease " + l.name} onClick={() => changeQty(l, -1)}>
                          <Minus size={12} />
                        </button>
                        <span>{l.qty}</span>
                        <button aria-label={"Increase " + l.name} onClick={() => changeQty(l, 1)}>
                          <Plus size={12} />
                        </button>
                      </div>
                      <strong>{money(l.price * l.qty)}</strong>
                    </div>
                  ))}
                  <button className="add-items" onClick={() => go("menu")}>
                    <Plus size={17} /> Add more items
                  </button>
                </>
              ) : (
                <div className="empty-bill">
                  <UtensilsCrossed size={35} />
                  <h3>A table full of possibilities.</h3>
                  <p>Add the first item to start an order.</p>
                  <Btn primary onClick={() => go("menu")}>
                    <Plus size={17} /> Add items
                  </Btn>
                </div>
              )}
            </div>
            <div className="bill-footer">
              <button className="order-note" onClick={() => setModal("ordernote")}>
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
                <button className="text-btn" onClick={() => setModal("discount")}>
                  Discount <Plus size={12} />
                </button>
                <span>{bill.discount ? "-" + money(bill.discount) : "—"}</span>
              </div>
              <div className="grand-total">
                <span>
                  Total payable
                  <small>{table?.lines.reduce((n, l) => n + l.qty, 0) ?? 0} items</small>
                </span>
                <strong>{money(bill.total)}</strong>
              </div>
              <div className="bill-buttons">
                <Btn disabled={!table?.lines.length} onClick={() => void sendTickets()}>
                  <Printer size={17} /> Send KOT / BOT
                </Btn>
                <Btn
                  disabled={!table?.lines.length}
                  onClick={() => {
                    if (table?.status === "printed")
                      void guard("Reprint tax invoice " + selected, () =>
                        printTicket("Tax Invoice", table.lines, true),
                      );
                    else {
                      printTicket("Tax Invoice");
                      setTable({ status: "printed" });
                    }
                  }}
                >
                  <ReceiptText size={17} /> Print bill
                </Btn>
              </div>
              <Btn
                primary
                className="settle"
                disabled={!table?.lines.length}
                onClick={() => {
                  setPayment("Cash");
                  setTender("");
                  setModal("payment");
                }}
              >
                Settle payment <ArrowRight size={18} />
                <kbd>F8</kbd>
              </Btn>
              <div className="bill-ops">
                <button onClick={() => setModal("operations")}>
                  <MoveRight size={14} /> Transfer
                </button>
                <button onClick={() => setModal("operations")}>
                  <Merge size={14} /> Merge
                </button>
                <button
                  onClick={() => {
                    setSplitMode("By item");
                    setSplitIds([]);
                    setModal("split");
                  }}
                >
                  <Split size={14} /> Split bill
                </button>
              </div>
            </div>
          </aside>
        </div>
        <footer className="statusbar">
          <span>
            <span className="live-dot" /> Till 01 <span className="sep">·</span>{" "}
            {storageError ? "Save failed" : "All changes saved locally"}
          </span>
          <span>
            <Keyboard size={13} /> Touch-friendly. Rush-ready.<span className="sep">·</span>{" "}
            <b>BANDObast POS</b>
          </span>
          <button onClick={() => void guard("Manual drawer open", () => void drawer())}>
            <Wallet size={14} /> Open drawer <kbd>F9</kbd>
          </button>
        </footer>
      </div>
      <div id="receipt" className="receipt" />
      {notice && !modal && (
        <div className="toast" role="status">
          <CheckCircle2 size={18} />
          <span>{notice}</span>
          <button onClick={() => setNotice("")} aria-label="Dismiss notification">
            ×
          </button>
        </div>
      )}
      <Dialog open={!!modal} onOpenChange={(open) => !open && setModal("")}>
        <DialogContent className="pos-dialog">
          <DialogTitle>
            {(
              {
                variant: item?.name,
                edit: "Menu & inventory editor",
                payment: "Settle payment",
                auth: "Staff sign in",
                approval: "Manager approval",
                operations: "Table operations",
                guest: "Guest details",
                tab: "Open a bar tab",
                discount: "Apply discount",
                split: "Split bill",
                cashmove: cashKind,
                close: "Blind day-end close",
                shortcuts: "Keyboard shortcuts",
                credit: "Collect customer due",
                ordernote: "Order note",
              } as Record<string, string | undefined>
            )[modal] ?? "Order"}
          </DialogTitle>
          <DialogDescription>
            {modal === "auth"
              ? "Individual verified accounts. New staff start as cashiers."
              : modal === "approval"
                ? "An online Manager account must approve this action."
                : modal === "variant"
                  ? "Choose a measure and any preparation notes."
                  : modal === "close"
                    ? "Count the drawer first. Expected cash is revealed after submission."
                    : "Bandobast · Till 01"}
          </DialogDescription>
          {notice && (
            <div className="dialog-notice" role="status">
              {notice}
              <button onClick={() => setNotice("")} aria-label="Dismiss dialog notification">
                ×
              </button>
            </div>
          )}
          {modal === "variant" && item && (
            <>
              <div className="variant-options">
                {item.variants.map((v) => (
                  <button key={v.label} onClick={() => add(item, v)}>
                    <b>{v.label}</b>
                    <span>
                      {money(rate(v.price, table?.section ?? "AC Dining", settings, new Date()))}
                    </span>
                    <Plus size={17} />
                  </button>
                ))}
              </div>
              <div className="modifier-options">
                {mods.map((m) => (
                  <button
                    key={m}
                    className={note.includes(m) ? "active" : ""}
                    onClick={() =>
                      setNote(
                        note.includes(m)
                          ? note.replace(m, "").replace(/^, |, $/g, "")
                          : note
                            ? note + ", " + m
                            : m,
                      )
                    }
                  >
                    {m}
                  </button>
                ))}
              </div>
              <Field label="Kitchen / bar note" value={note} onChange={setNote} />
              {item.tax === 0 && (
                <p className="warning">
                  Liquor tax is not configured. Confirm Maharashtra rates in Inventory before live
                  billing.
                </p>
              )}
            </>
          )}
          {modal === "edit" && item && (
            <ItemEditor
              items={s.items}
              item={item}
              setItem={setItem}
              save={() => {
                if (
                  !item.name.trim() ||
                  !item.category.trim() ||
                  item.price < 0 ||
                  item.tax < 0 ||
                  item.stock < 0 ||
                  item.variants.some((v) => v.price < 0) ||
                  !item.variants.length ||
                  item.recipe.some((r) => !r.id || r.amount < 0)
                ) {
                  toast("Check name, category, positive prices and stock.");
                  return;
                }
                void guard("Save menu item " + item.name, () => {
                  update((x) =>
                    audit(
                      {
                        ...x,
                        items: x.items.some((i) => i.id === item.id)
                          ? x.items.map((i) => (i.id === item.id ? item : i))
                          : [...x.items, item],
                      },
                      "Updated menu: " + item.name,
                    ),
                  );
                });
              }}
              remove={() =>
                void guard("Delete menu item " + item.name, () => {
                  if (s.tables.some((t) => t.lines.some((l) => l.itemId === item.id))) {
                    toast("Item belongs to an open order. Settle that order before deleting.");
                    return;
                  }
                  update((x) =>
                    audit(
                      { ...x, items: x.items.filter((i) => i.id !== item.id) },
                      "Deleted " + item.name,
                    ),
                  );
                })
              }
            />
          )}
          {(modal === "payment" || modal === "split") && (
            <>
              {modal === "split" && (
                <>
                  <div className="modifier-options">
                    {["By item", "Equally", "Food vs liquor"].map((m) => (
                      <button
                        key={m}
                        className={splitMode === m ? "active" : ""}
                        onClick={() => setSplitMode(m)}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  {splitMode === "By item" &&
                    table?.lines.map((l) => (
                      <label className="checkbox-row" key={l.id}>
                        <input
                          type="checkbox"
                          checked={splitIds.includes(l.id)}
                          onChange={(e) =>
                            setSplitIds(
                              e.target.checked
                                ? [...splitIds, l.id]
                                : splitIds.filter((x) => x !== l.id),
                            )
                          }
                        />
                        {l.name} · {l.qty} <b>{money(l.price * l.qty)}</b>
                      </label>
                    ))}
                  {splitMode === "Equally" && (
                    <p className="warning">
                      Two equal shares: collect {money(bill.total / 2)} now. The remaining half
                      stays open for a second invoice.
                    </p>
                  )}
                  {splitMode === "Food vs liquor" && (
                    <p className="warning">
                      Settle food first; liquor stays on this table for a separate invoice.
                    </p>
                  )}
                </>
              )}
              <div className="payment-total">
                <small>AMOUNT TO COLLECT</small>
                <strong>
                  {money(
                    totals(
                      modal === "split" ? payLines : (table?.lines ?? []),
                      table?.discount ?? 0,
                    ).total,
                  )}
                </strong>
              </div>
              <div className="payment-methods">
                {[
                  ["Cash", Banknote],
                  ["UPI", Smartphone],
                  ["Card", CreditCard],
                  ["Split", Split],
                  ["Credit", BookOpen],
                ].map(([method, Icon]) => {
                  const I = Icon as typeof Banknote;
                  return (
                    <button
                      key={String(method)}
                      className={payment === method ? "active" : ""}
                      onClick={() => setPayment(String(method))}
                    >
                      <I size={20} />
                      {String(method)}
                    </button>
                  );
                })}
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
                    <button
                      onClick={() =>
                        setTender(
                          String(
                            totals(
                              modal === "split" ? payLines : (table?.lines ?? []),
                              table?.discount ?? 0,
                            ).total,
                          ),
                        )
                      }
                    >
                      Exact
                    </button>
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
                    <strong>
                      {money(
                        Math.max(
                          0,
                          Number(tender) -
                            totals(
                              modal === "split" ? payLines : (table?.lines ?? []),
                              table?.discount ?? 0,
                            ).total,
                        ),
                      )}
                    </strong>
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
              <Btn
                primary
                disabled={busy || !table?.lines.length || (modal === "split" && !payLines.length)}
                onClick={() =>
                  settle(modal === "split" ? payLines : table?.lines, modal === "split")
                }
              >
                <Check size={18} /> Confirm {payment} payment
              </Btn>
              <p className="fineprint">
                UPI and Card record a payment received externally. No payment is charged here.
              </p>
            </>
          )}
          {modal === "auth" && (
            <>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  try {
                    if (signup) {
                      const { error } = await supabase.auth.signUp({
                        email,
                        password,
                        options: {
                          emailRedirectTo: window.location.origin,
                          data: { display_name: displayName || "Staff" },
                        },
                      });
                      if (error) throw error;
                      toast("Check your email to confirm your staff account, then sign in.");
                    } else {
                      const { error } = await supabase.auth.signInWithPassword({ email, password });
                      if (error) throw error;
                      await refreshStaff();
                      setModal("");
                      toast("Staff signed in.");
                    }
                    setPassword("");
                  } catch (e) {
                    toast(e instanceof Error ? e.message : "Sign in failed");
                  } finally {
                    setBusy(false);
                  }
                }}
                className="form-grid"
              >
                {signup && (
                  <Field label="Staff display name" value={displayName} onChange={setDisplayName} />
                )}
                <Field label="Email" value={email} onChange={setEmail} type="email" />
                <Field label="Password" value={password} onChange={setPassword} type="password" />
                <button className="btn primary" disabled={busy}>
                  {busy ? "Please wait…" : signup ? "Create staff account" : "Sign in"}
                </button>
              </form>
              <button className="text-btn" onClick={() => setSignup(!signup)}>
                {signup ? "Already have an account? Sign in" : "New staff? Create an account"}
              </button>
              {staff.id && (
                <Btn
                  onClick={() => {
                    void supabase.auth.signOut();
                    setModal("");
                  }}
                >
                  <LogOut size={16} /> Sign out
                </Btn>
              )}
              <p className="warning">
                Manager/Owner access is granted only to your confirmed owner account. Till-local
                data can still be altered by someone with device access.
              </p>
            </>
          )}
          {modal === "approval" && (
            <>
              <div className="approval-box">
                <ShieldCheck size={32} />
                <b>{approval?.action}</b>
                <span>
                  Signed in as {staff.name} · {staff.role}
                </span>
              </div>
              <Btn primary disabled={busy} onClick={() => void approve()}>
                {busy ? "Verifying…" : "Verify & approve online"}
              </Btn>
              <Btn onClick={() => setModal("auth")}>Sign in as a manager</Btn>
            </>
          )}
          {modal === "operations" && (
            <>
              <div className="operation-targets">
                {s.tables
                  .filter((t) => t.id !== selected)
                  .map((t) => (
                    <button
                      key={t.id}
                      className={target === t.id ? "active" : ""}
                      onClick={() => setTarget(t.id)}
                    >
                      {t.id}
                      <small>{t.status}</small>
                    </button>
                  ))}
              </div>
              <div className="heading-actions">
                <Btn
                  disabled={!target || !table}
                  onClick={() => {
                    const dest = s.tables.find((t) => t.id === target);
                    if (!dest || !table) return;
                    if (dest.lines.length || dest.status === "reserved") {
                      toast("Transfer requires an available table.");
                      return;
                    }
                    update((x) =>
                      audit(
                        {
                          ...x,
                          tables: x.tables.map((t) =>
                            t.id === dest.id
                              ? {
                                  ...t,
                                  lines: table.lines,
                                  status: table.status,
                                  started: table.started,
                                  guest: table.guest,
                                  discount: table.discount,
                                }
                              : t.id === selected
                                ? {
                                    ...t,
                                    lines: [],
                                    status: "available",
                                    started: 0,
                                    guest: "",
                                    discount: 0,
                                  }
                                : t,
                          ),
                        },
                        `Transferred ${selected} to ${target}`,
                      ),
                    );
                    setSelected(target);
                    setModal("");
                  }}
                >
                  Transfer <MoveRight size={17} />
                </Btn>
                <Btn
                  disabled={!target || !table}
                  onClick={() =>
                    void guard(`Merge ${selected} into ${target}`, () => {
                      const dest = s.tables.find((t) => t.id === target);
                      if (!dest || !table) return;
                      if (dest.discount !== table.discount) {
                        toast("Match discount percentages before merging.");
                        return;
                      }
                      update((x) =>
                        audit(
                          {
                            ...x,
                            tables: x.tables.map((t) =>
                              t.id === target
                                ? {
                                    ...t,
                                    lines: [...t.lines, ...table.lines],
                                    status: "running",
                                    started: t.started || table.started,
                                  }
                                : t.id === selected
                                  ? { ...t, lines: [], status: "available", started: 0 }
                                  : t,
                            ),
                          },
                          `Merged ${selected} into ${target}`,
                        ),
                      );
                      setSelected(target);
                    })
                  }
                >
                  Merge <Merge size={17} />
                </Btn>
              </div>
              <Btn
                onClick={() => {
                  if (table?.lines.length) {
                    toast("Only empty tables can be reserved.");
                    return;
                  }
                  setTable({ status: table?.status === "reserved" ? "available" : "reserved" });
                  setModal("");
                }}
              >
                Toggle reservation
              </Btn>
              <div className="heading-actions">
                {["KOT", "BOT"].map((k) => (
                  <Btn
                    key={k}
                    onClick={() =>
                      void guard("Reprint " + k, () => printTicket(k, table?.lines, true))
                    }
                  >
                    <Printer size={15} /> Reprint {k}
                  </Btn>
                ))}
              </div>
            </>
          )}
          {(modal === "guest" || modal === "tab") && (
            <>
              <Field label="Guest name / tab name" value={customer} onChange={setCustomer} />
              <Btn
                primary
                onClick={() => {
                  if (!customer.trim()) {
                    toast("Enter a guest name.");
                    return;
                  }
                  if (modal === "guest") setTable({ guest: customer });
                  else {
                    const id = "TAB" + (s.tables.filter((t) => t.id.startsWith("TAB")).length + 1);
                    update((x) => ({
                      ...x,
                      tables: [
                        ...x.tables,
                        {
                          id,
                          section: "Bar & Lounge",
                          seats: 1,
                          status: "running",
                          started: Date.now(),
                          lines: [],
                          guest: customer,
                          discount: 0,
                        },
                      ],
                    }));
                    setSelected(id);
                    go("menu");
                  }
                  setCustomer("");
                  setModal("");
                }}
              >
                Save guest
              </Btn>
            </>
          )}
          {modal === "discount" && (
            <>
              <Field
                label="Discount percentage (0–100)"
                value={part}
                onChange={setPart}
                type="number"
              />
              <Btn
                primary
                onClick={() => {
                  if (Number(part) < 0 || Number(part) > 100) {
                    toast("Discount must be 0–100%.");
                    return;
                  }
                  void guard("Manual discount " + part + "%", () =>
                    update((x) =>
                      audit(
                        {
                          ...x,
                          tables: x.tables.map((t) =>
                            t.id === selected ? { ...t, discount: Number(part) } : t,
                          ),
                        },
                        "Discount " + part + "% on " + selected,
                      ),
                    ),
                  );
                }}
              >
                Request manager approval
              </Btn>
            </>
          )}
          {modal === "ordernote" && (
            <>
              <Field label="Order preparation note" value={note} onChange={setNote} />
              <Btn
                primary
                onClick={() => {
                  setTable({ lines: table?.lines.map((l) => ({ ...l, note })) ?? [] });
                  setNote("");
                  setModal("");
                }}
              >
                Save note on all items
              </Btn>
            </>
          )}
          {modal === "cashmove" && (
            <>
              <Field label="Amount" value={cashAmount} onChange={setCashAmount} type="number" />
              <Field label="Reason / vendor" value={note} onChange={setNote} />
              <Btn
                primary
                onClick={() => {
                  if (!(Number(cashAmount) >= 0) || !note.trim()) {
                    toast("Enter a positive amount and reason.");
                    return;
                  }
                  void guard(cashKind + " " + cashAmount, () => {
                    update((x) =>
                      audit(
                        cashKind === "Opening float"
                          ? { ...x, settings: { ...x.settings, float: Number(cashAmount) } }
                          : {
                              ...x,
                              cash: [
                                {
                                  time: Date.now(),
                                  amount: Number(cashAmount) * (cashKind === "Paid out" ? -1 : 1),
                                  note,
                                },
                                ...x.cash,
                              ],
                            },
                        cashKind + " · " + note,
                      ),
                    );
                    setNote("");
                    setCashAmount("");
                  });
                }}
              >
                Save with manager approval
              </Btn>
            </>
          )}
          {modal === "close" && (
            <>
              <Field
                label="Actual counted cash (6 bill / 4 coin drawer)"
                value={count}
                onChange={setCount}
                type="number"
              />
              <Btn
                primary
                onClick={() => {
                  if (count === "" || Number(count) < 0) {
                    toast("Enter counted cash.");
                    return;
                  }
                  void guard("Day-end close", () => {
                    update((x) =>
                      audit(
                        {
                          ...x,
                          closes: [
                            { time: Date.now(), expected, actual: Number(count) },
                            ...x.closes,
                          ],
                        },
                        "Blind Z-report closed",
                      ),
                    );
                    toast(
                      `Expected ${money(expected)} · Counted ${money(Number(count))} · Difference ${money(Number(count) - expected)}`,
                    );
                  });
                }}
              >
                Submit blind count
              </Btn>
            </>
          )}
          {modal === "credit" && (
            <>
              <p>Record an externally received payment against this customer’s due.</p>
              <Btn
                primary
                onClick={() => {
                  update((x) =>
                    audit(
                      {
                        ...x,
                        sales: x.sales.map((z) =>
                          z.id === target
                            ? {
                                ...z,
                                payments: z.payments.map((p) =>
                                  p.method === "Credit" ? { ...p, method: "UPI" } : p,
                                ),
                              }
                            : z,
                        ),
                      },
                      "Collected Khata " + target,
                    ),
                  );
                  setModal("");
                }}
              >
                Mark received via UPI
              </Btn>
            </>
          )}
          {modal === "shortcuts" && (
            <div className="shortcut-list">
              <div>
                <kbd>F9</kbd> Open drawer (online manager approval)
              </div>
              <div>
                <kbd>Esc</kbd> Close dialog
              </div>
              <div>Double-tap a table to open its menu.</div>
              <div>
                <kbd>F2</kbd> New table order
              </div>
              <div>
                <kbd>F8</kbd> Settle current payment
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
function ItemEditor({
  items,
  item,
  setItem,
  save,
  remove,
}: {
  items: Item[];
  item: Item;
  setItem: (i: Item) => void;
  save: () => void;
  remove: () => void;
}) {
  const change = (p: Partial<Item>) => setItem({ ...item, ...p });
  return (
    <div className="form-grid">
      <Field label="Item name" value={item.name} onChange={(name) => change({ name })} />
      <div className="form-two">
        <Field
          label="Category (editable)"
          value={item.category}
          onChange={(category) => change({ category })}
        />
        <Field
          label="Stock unit (ml, bottle, plate)"
          value={item.unit}
          onChange={(unit) => change({ unit })}
        />
      </div>
      <div className="modifier-options">
        {(["food", "drink"] as const).map((kind) => (
          <button
            key={kind}
            className={item.kind === kind ? "active" : ""}
            onClick={() => change({ kind })}
          >
            {kind === "food" ? "Food → KOT" : "Drink → BOT"}
          </button>
        ))}
      </div>
      <div className="form-two">
        <Field
          label="Base selling rate"
          value={item.price}
          onChange={(v) => change({ price: Number(v) })}
          type="number"
        />
        <Field
          label="Tax percentage"
          value={item.tax}
          onChange={(v) => change({ tax: Number(v) })}
          type="number"
        />
        <Field
          label="Current stock"
          value={item.stock}
          onChange={(v) => change({ stock: Number(v) })}
          type="number"
        />
        <Field
          label="Low stock threshold"
          value={item.low}
          onChange={(v) => change({ low: Number(v) })}
          type="number"
        />
      </div>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={item.inclusive}
          onChange={(e) => change({ inclusive: e.target.checked })}
        />
        Tax included in selling rate
      </label>
      <div className="modifier-options">
        {["GST", "VAT", "Exempt"].map((taxKind) => (
          <button
            key={taxKind}
            className={
              (item.taxKind ?? (item.kind === "food" ? "GST" : "VAT")) === taxKind ? "active" : ""
            }
            onClick={() => change({ taxKind, ...(taxKind === "Exempt" ? { tax: 0 } : {}) })}
          >
            {taxKind}
          </button>
        ))}
      </div>
      <h3>Variant rates</h3>
      {item.variants.map((v, idx) => (
        <div className="variant-edit" key={idx}>
          <Field
            label="Measure"
            value={v.label}
            onChange={(label) =>
              change({ variants: item.variants.map((x, n) => (n === idx ? { ...x, label } : x)) })
            }
          />
          <Field
            label="Price"
            value={v.price}
            type="number"
            onChange={(p) =>
              change({
                variants: item.variants.map((x, n) => (n === idx ? { ...x, price: Number(p) } : x)),
              })
            }
          />
          <div>
            <Field
              label="ml used"
              value={v.ml}
              type="number"
              onChange={(p) =>
                change({
                  variants: item.variants.map((x, n) => (n === idx ? { ...x, ml: Number(p) } : x)),
                })
              }
            />
            <button
              className="text-btn danger"
              onClick={() => change({ variants: item.variants.filter((_, n) => n !== idx) })}
            >
              Remove variant
            </button>
          </div>
        </div>
      ))}
      <Btn
        onClick={() =>
          change({ variants: [...item.variants, { label: "New", price: item.price, ml: 0 }] })
        }
      >
        <Plus size={15} /> Add variant
      </Btn>
      <h3>Recipe deductions</h3>
      {item.recipe.map((r, n) => (
        <div className="form-two" key={n}>
          <div>
            <span className="muted">
              Ingredient: {items.find((i) => i.id === r.id)?.name ?? "Choose ingredient"}
            </span>
            <div className="modifier-options">
              {items
                .filter((i) => i.id !== item.id && i.unit === "ml")
                .map((i) => (
                  <button
                    key={i.id}
                    className={r.id === i.id ? "active" : ""}
                    onClick={() =>
                      change({
                        recipe: item.recipe.map((x, idx) => (idx === n ? { ...x, id: i.id } : x)),
                      })
                    }
                  >
                    {i.name}
                  </button>
                ))}
            </div>
          </div>
          <Field
            label="Quantity used per sale"
            value={r.amount}
            type="number"
            onChange={(v) =>
              change({
                recipe: item.recipe.map((x, i) => (i === n ? { ...x, amount: Number(v) } : x)),
              })
            }
          />
        </div>
      ))}
      <p className="fineprint">
        Recipes deduct the specified quantity from each selected ingredient.
      </p>
      <Btn onClick={() => change({ recipe: [...item.recipe, { id: "", amount: 30 }] })}>
        Add recipe ingredient
      </Btn>
      <div className="heading-actions">
        <Btn primary onClick={save}>
          Save item
        </Btn>
        <Btn onClick={remove}>
          <Trash2 size={16} /> Delete
        </Btn>
      </div>
    </div>
  );
}
function SettingsPanel({
  state,
  update,
  connected,
  connect,
  guard,
  drawer,
  onAuth,
  toast,
}: {
  state: State;
  update: (fn: (s: State) => State) => void;
  connected: string;
  connect: (s: string) => Promise<void>;
  guard: (a: string, r: () => void) => Promise<void>;
  drawer: () => Promise<void>;
  onAuth: () => void;
  toast: (s: string) => void;
}) {
  const [draft, setDraft] = useState(state.settings);
  const change = (p: Partial<State["settings"]>) => setDraft({ ...draft, ...p });
  return (
    <div className="settings-grid">
      <div className="data-card">
        <h2>
          <UtensilsCrossed size={19} /> Business & tax invoice
        </h2>
        <div className="form-grid">
          <Field label="Business name" value={draft.name} onChange={(name) => change({ name })} />
          <div className="form-two">
            <Field label="GSTIN" value={draft.gstin} onChange={(gstin) => change({ gstin })} />
            <Field
              label="FSSAI number"
              value={draft.fssai}
              onChange={(fssai) => change({ fssai })}
            />
          </div>
          <Field
            label="Receipt footer"
            value={draft.footer}
            onChange={(footer) => change({ footer })}
          />
          <p className="warning">
            Maharashtra liquor VAT / excise treatment must be confirmed with your accountant. Set
            rates and inclusive / exempt treatment per item in Inventory; sample liquor has 0%
            unconfigured tax.
          </p>
        </div>
      </div>
      <div className="data-card">
        <h2>
          <Printer size={19} /> Hardware & printer settings
        </h2>
        <p>GOBBLER GS-406A · 6 bill / 4 coin drawer</p>
        <p className="muted">
          Connect the RJ11/RJ12 cable to your thermal printer, not directly to this device. Desktop
          Chrome / Edge supports direct connections.
        </p>
        <div className="modifier-options">
          {["58", "80"].map((width) => (
            <button
              key={width}
              className={draft.width === width ? "active" : ""}
              onClick={() => change({ width })}
            >
              {width} mm
            </button>
          ))}
        </div>
        <div className="modifier-options">
          {[0, 1].map((pin) => (
            <button
              key={pin}
              className={draft.drawerPin === pin ? "active" : ""}
              onClick={() => change({ drawerPin: pin })}
            >
              Pin {pin === 0 ? "2" : "5"}
            </button>
          ))}
        </div>
        <div className="heading-actions">
          <Btn onClick={() => void connect("USB")}>Connect USB</Btn>
          <Btn onClick={() => void connect("Serial")}>Connect Serial</Btn>
        </div>
        <p className="fineprint">
          {connected
            ? connected + " connected"
            : "No raw printer connected · Browser print available"}
        </p>
        <div className="heading-actions">
          <Btn onClick={() => void guard("Hardware drawer test", () => void drawer())}>
            Test drawer
          </Btn>
          <Btn
            onClick={() =>
              void rawPrint("BANDObast\nPrinter test\n80/58mm ESC/POS\n")
                .then(() => toast("Test sent."))
                .catch((e) => toast(e.message))
            }
          >
            Raw print test
          </Btn>
        </div>
        <p className="fineprint">
          Cash payments trigger the drawer only when a direct printer is connected. Browser print
          cannot open a drawer. Devices may need compatible USB drivers.
        </p>
      </div>
      <div className="data-card">
        <h2>
          <Clock3 size={19} /> Rates & happy hour
        </h2>
        <div className="form-two">
          <Field
            label="Happy hour start"
            value={draft.happyStart}
            onChange={(happyStart) => change({ happyStart })}
            type="time"
          />
          <Field
            label="Happy hour end"
            value={draft.happyEnd}
            onChange={(happyEnd) => change({ happyEnd })}
            type="time"
          />
        </div>
        <Field
          label="Scheduled discount %"
          value={draft.happyDiscount}
          onChange={(v) => change({ happyDiscount: Number(v) })}
          type="number"
        />
        {Object.entries(draft.tiers).map(([section, amount]) => (
          <Field
            key={section}
            label={section + " rate multiplier"}
            value={amount}
            onChange={(v) => change({ tiers: { ...draft.tiers, [section]: Number(v) } })}
            type="number"
          />
        ))}
      </div>
      <div className="data-card">
        <h2>
          <ShieldCheck size={19} /> Staff & data
        </h2>
        <p>
          Staff profiles and manager approval are verified by Lovable Cloud. Billing and stock
          remain on this till for offline service.
        </p>
        <Btn onClick={onAuth}>Sign in / Add staff account</Btn>
        <StaffManager toast={toast} />
        <p className="warning">
          The owner must confirm their account before the first Manager role can be assigned. No
          default PIN or automatic owner grant is used.
        </p>
        <Btn
          onClick={() =>
            download(JSON.stringify(state, null, 2), "bandobast-backup.json", "application/json")
          }
        >
          <Download size={17} /> Export full backup
        </Btn>
        <label className="btn backup-import">
          Restore backup
          <input
            aria-label="Restore backup file"
            type="file"
            accept=".json"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                const parsed = JSON.parse(await file.text()) as State;
                if (
                  parsed.version !== 1 ||
                  !Array.isArray(parsed.items) ||
                  !Array.isArray(parsed.tables) ||
                  !Array.isArray(parsed.sales) ||
                  !parsed.settings
                )
                  throw Error("Invalid backup");
                if (
                  !window.confirm(
                    "Replace this till’s data with the selected backup? Export current data first.",
                  )
                )
                  return;
                void guard("Restore till backup", () => update(() => parsed));
              } catch {
                toast("Invalid or unreadable backup file.");
              }
            }}
          />
        </label>
        <p className="fineprint">
          Backup includes orders, menu, sales, cash and local audit. Keep it private. Clearing this
          browser deletes till data.
        </p>
      </div>
      <Btn
        primary
        className="save-settings"
        onClick={() => {
          if (
            !draft.name.trim() ||
            draft.happyDiscount < 0 ||
            draft.happyDiscount > 100 ||
            Object.values(draft.tiers).some((v) => v <= 0)
          ) {
            toast("Check business name, discount and rate multipliers.");
            return;
          }
          void guard("Update POS settings", () => update((x) => ({ ...x, settings: draft })));
        }}
      >
        Save settings with manager approval
      </Btn>
    </div>
  );
}

function StaffManager({ toast }: { toast: (s: string) => void }) {
  const [rows, setRows] = useState<
    { staff_id: string; display_name: string; staff_role: "cashier" | "captain" | "manager" }[]
  >([]);
  return (
    <div className="staff-manager">
      <Btn
        onClick={async () => {
          const { data, error } = await supabase.rpc("list_staff");
          if (error) {
            toast("Sign in as a Manager to view staff.");
            return;
          }
          setRows(data ?? []);
        }}
      >
        Manage staff roles
      </Btn>
      {rows.map((r) => (
        <div className="staff-role" key={r.staff_id + r.staff_role}>
          <b>{r.display_name}</b>
          <small>{r.staff_role}</small>
          <div className="modifier-options">
            {(["cashier", "captain", "manager"] as const).map((role) => (
              <button
                key={role}
                className={r.staff_role === role ? "active" : ""}
                onClick={async () => {
                  if (!window.confirm("Assign " + role + " to " + r.display_name + "?")) return;
                  const { error } = await supabase.rpc("set_staff_role", {
                    _staff_id: r.staff_id,
                    _role: role,
                  });
                  if (error) {
                    toast("Role change refused. Owner access is protected.");
                    return;
                  }
                  setRows(
                    rows.map((x) => (x.staff_id === r.staff_id ? { ...x, staff_role: role } : x)),
                  );
                  toast("Staff role updated and logged online.");
                }}
              >
                {role}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
