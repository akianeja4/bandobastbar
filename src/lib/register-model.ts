import { z } from "zod";
import { memberSchema, memberBill, type Member, type BillMember } from "./membership";
import {
  bottleSchema,
  defaultSource,
  migrateBottles,
  countsSchema,
  bottleSizes,
  dailyStock,
  openBottle,
  openSummary,
  sizeName,
  stockDay,
  bottleSizeSchema,
  chooseSource,
  remainingFor,
  pouringSizeSchema,
  pouringSizes,
} from "./bottle-stock";
import {
  makeState,
  totals,
  round,
  stockAfter,
  validateBottleMeasure,
  rate,
  tableName,
  sourceSummary,
  requiredSources,
  type Item,
  type Line,
  type Table,
  type Sale,
  type State,
} from "./pos";
const finite = z.number().finite();
const positive = finite.min(0);
export const itemSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().trim().min(1).max(100),
  category: z.string().trim().min(1).max(60),
  kind: z.enum(["food", "drink"]),
  price: positive,
  unit: z.string().trim().min(1).max(30),
  tax: positive.max(100),
  inclusive: z.boolean(),
  taxKind: z.string().max(20).optional(),
  stock: positive,
  opening: positive,
  low: positive,
  bottles: bottleSchema.optional(),
  variants: z
    .array(z.object({ label: z.string().trim().min(1).max(30), price: positive, ml: positive }))
    .min(1)
    .max(20),
  recipe: z.array(z.object({ id: z.string().min(1), amount: positive })).max(20),
  parcelVariants: z
    .array(z.object({ label: z.string().trim().min(1).max(30), price: positive, ml: positive }))
    .max(20)
    .optional(),
});
export const settingsSchema = z.object({
  name: z.string().trim().min(1).max(80),
  gstin: z.string().max(40),
  fssai: z.string().max(40),
  header: z.string().max(200).optional(),
  footer: z.string().max(300),
  width: z.enum(["58", "80"]),
  float: positive,
  pinHash: z.literal(""),
  happyStart: z.string().regex(/^\d{2}:\d{2}$/),
  happyEnd: z.string().regex(/^\d{2}:\d{2}$/),
  happyDiscount: positive.max(100),
  tiers: z.record(z.string(), finite.min(0.01).max(10)),
  drawerPin: z.number().int().min(0).max(1),
});
export type TaxSlab = {
  id: string;
  name: string;
  rate: number;
  kind: "GST" | "VAT" | "Exempt";
  inclusive: boolean;
};
export type Catalog = {
  items: Item[];
  members?: Member[] | undefined;
  categories: string[];
  taxSlabs: TaxSlab[];
  settings: State["settings"];
};
export type Register = {
  tables: Table[];
  cash: State["cash"];
  closes: State["closes"];
  counterOwner: string | null;
  day: string;
};
export type Snapshot = { revision: number; catalog: Catalog; register: Register };
export type Role = "admin" | "manager" | "cashier" | "captain" | "pending";
export type Actor = { id: string; name: string; email: string; role: Role; isAdmin: boolean };
export type Log = {
  id: string;
  user_id: string;
  user_name: string;
  role?: string;
  assigned_role?: string;
  action: string;
  user_email?: string;
  created_at: string;
};
export type StaffRow = {
  user_id: string;
  display_name: string;
  email: string;
  confirmed: boolean;
  role: string | null;
  enabled: boolean;
  has_pin: boolean;
};
const base = {
  revision: z.number().int().min(0),
  password: z.string().max(200).optional(),
  pin: z.string().max(20).optional(),
};
export const commandSchema = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("saveItem"), item: itemSchema }),
  z.object({ ...base, type: z.literal("saveMember"), member: memberSchema }),
  z.object({ ...base, type: z.literal("deleteMember"), id: z.string().min(1) }),
  z.object({
    ...base,
    type: z.literal("selectMember"),
    table: z.string(),
    id: z.string().nullable(),
  }),
  z.object({ ...base, type: z.literal("deleteItem"), id: z.string() }),
  z.object({
    ...base,
    type: z.literal("category"),
    name: z.string().trim().min(1).max(60),
    previous: z.string().max(60).optional(),
    remove: z.boolean(),
  }),
  z.object({
    ...base,
    type: z.literal("tax"),
    slab: z.object({
      id: z.string(),
      name: z.string().trim().min(1).max(60),
      rate: positive.max(100),
      kind: z.enum(["GST", "VAT", "Exempt"]),
      inclusive: z.boolean(),
    }),
    remove: z.boolean(),
  }),
  z.object({ ...base, type: z.literal("settings"), settings: settingsSchema }),
  z.object({
    ...base,
    type: z.literal("tableSettings"),
    table: z.string(),
    seats: positive.int().max(30),
  }),
  z.object({ ...base, type: z.literal("openingStock") }),
  z.object({
    ...base,
    type: z.literal("stockCounts"),
    changes: z
      .array(
        z.discriminatedUnion("kind", [
          z.object({
            kind: z.literal("bottles"),
            id: z.string().min(1),
            before: countsSchema,
            sealed: countsSchema,
          }),
          z.object({
            kind: z.literal("units"),
            id: z.string().min(1),
            before: positive,
            stock: positive,
          }),
        ]),
      )
      .min(1)
      .max(500),
  }),
  z.object({
    ...base,
    type: z.literal("openBottle"),
    id: z.string(),
    source: pouringSizeSchema,
    pegs: finite
      .gt(0)
      .max(2000 / 30)
      .optional(),
  }),
  z.object({
    ...base,
    type: z.literal("editOpen"),
    id: z.string(),
    source: pouringSizeSchema,
    ml: z.number().min(0).max(2090),
    reason: z.string().trim().min(3).max(200),
  }),
  z.object({
    ...base,
    type: z.literal("reopenDay"),
    float: z.number().min(0).max(10000000),
    reason: z.string().trim().min(3).max(200),
  }),
  z.object({
    ...base,
    type: z.literal("clearLegacy"),
    id: z.string(),
  }),
  z.object({
    ...base,
    type: z.literal("physicalBottle"),
    id: z.string(),
    pegs: positive.max(2000 / 30),
    source: bottleSizeSchema.optional(),
  }),
  z.object({
    ...base,
    type: z.literal("add"),
    table: z.string(),
    itemId: z.string(),
    variant: z.number().int().min(0),
    note: z.string().max(300),
    sources: z.record(z.string(), pouringSizeSchema).optional(),
  }),
  z.object({
    ...base,
    type: z.literal("lineSources"),
    table: z.string(),
    lineId: z.string(),
    sources: z.record(z.string(), pouringSizeSchema),
  }),
  z.object({
    ...base,
    type: z.literal("quantity"),
    table: z.string(),
    lineId: z.string(),
    delta: z.union([z.literal(1), z.literal(-1)]),
  }),
  z.object({
    ...base,
    type: z.literal("note"),
    table: z.string(),
    note: z.string().max(300),
    guest: z.boolean(),
  }),
  z.object({ ...base, type: z.literal("send"), table: z.string() }),
  z.object({
    ...base,
    type: z.literal("print"),
    table: z.string(),
    kind: z.enum(["KOT", "BOT", "Tax Invoice"]),
    reprint: z.boolean(),
    saleId: z.string().optional(),
  }),
  z.object({ ...base, type: z.literal("discount"), table: z.string(), amount: positive.max(100) }),
  z.object({
    ...base,
    type: z.literal("transfer"),
    table: z.string(),
    target: z.string(),
    merge: z.boolean(),
  }),
  z.object({
    ...base,
    type: z.literal("settle"),
    table: z.string(),
    mode: z.enum(["All", "By item", "Equally", "Food vs liquor"]),
    ids: z.array(z.string()).max(200),
    method: z.enum(["Cash", "UPI", "Card", "Split", "Credit"]),
    tender: positive,
    cash: positive,
    customer: z.string().max(100),
  }),
  z.object({
    ...base,
    type: z.literal("cash"),
    amount: positive,
    kind: z.enum(["Opening float", "Pay in", "Paid out"]),
    note: z.string().trim().min(1).max(200),
  }),
  z.object({ ...base, type: z.literal("close"), actual: positive }),
  z.object({
    ...base,
    type: z.literal("counter"),
    action: z.enum(["Opened Counter", "Closed Counter", "Manual Drawer Open", "Take Over Counter"]),
    pin: z.string().max(20),
  }),
]);
export type Command = z.infer<typeof commandSchema>;
export type Ticket = {
  kind: string;
  table: string;
  lines: Line[];
  discount?: number;
  member?: BillMember | undefined;
  charged?:
    | Pick<
        ReturnType<typeof memberBill>,
        "subtotal" | "discount" | "tax" | "total" | "memberDiscount"
      >
    | undefined;
};
export function withParcel(snapshot: Snapshot): Snapshot {
  if (snapshot.register.tables.some((t) => t.id === "PARCEL")) return snapshot;
  return {
    ...snapshot,
    register: {
      ...snapshot.register,
      tables: [
        ...snapshot.register.tables,
        {
          id: "PARCEL",
          section: "Parcel",
          seats: 0,
          status: "available",
          started: 0,
          lines: [],
          guest: "",
          discount: 0,
        },
      ],
    },
  };
}
export function emptySnapshot(): Snapshot {
  const s = makeState();
  return {
    revision: 0,
    catalog: { items: [], categories: [], taxSlabs: [], settings: s.settings },
    register: { tables: s.tables, cash: [], closes: [], counterOwner: null, day: "" },
  };
}
export const privileged = (role: Role, isAdmin = false) => isAdmin || role === "manager";
export function needsApproval(c: Command, s: Snapshot) {
  for (const i of s.catalog.items) {
    if (i.unit !== "ml") continue;
    if (i.bottles) migrateBottles(i.bottles);
    const keep = (v: { ml: number }) => v.ml !== 375 && v.ml !== 1000;
    const variants = i.variants.filter(keep);
    i.variants = variants.length ? variants : [{ label: "30ml peg", ml: 30, price: i.price }];
    if (i.parcelVariants) i.parcelVariants = i.parcelVariants.filter(keep);
  }
  const t = "table" in c ? s.register.tables.find((t) => t.id === c.table) : null;
  return (
    c.type === "discount" ||
    c.type === "close" ||
    c.type === "cash" ||
    (c.type === "print" && (c.reprint || !!c.saleId || t?.status === "printed")) ||
    (c.type === "transfer" && c.merge) ||
    (c.type === "quantity" && !!t?.lines.some((l) => l.id === c.lineId && l.qty + c.delta < l.sent))
  );
}
export function indiaDay(time: number) {
  return new Date(time).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}
export function applyCommand(
  snapshot: Snapshot,
  c: Command,
  actor: Actor,
  time: number,
  uid: () => string,
  expectedCash = 0,
) {
  const s = structuredClone(withParcel(snapshot));
  let sale: Sale | null = null;
  let tickets: Ticket[] = [];
  let message = "Saved to Cloud.";
  let action: string = c.type;
  let counterAction: string | null = null;
  let pulse = false;
  if (actor.role === "pending") throw Error("An Admin must assign an active staff role first.");
  const config = [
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
  ].includes(c.type);
  // Any staff may open a full sealed bottle; measured (pegs) entries stay Admin-only.
  const fullOpen = c.type === "openBottle" && c.pegs === undefined;
  if (config && !fullOpen && !actor.isAdmin)
    throw Error("Only designated Admin accounts can edit the menu or settings.");
  if (needsApproval(c, s) && !privileged(actor.role, actor.isAdmin))
    throw Error("Manager or Admin approval required.");
  if (actor.role === "captain" && ["settle", "cash", "close", "counter"].includes(c.type))
    throw Error("Cashier, Manager or Admin access required.");
  const t = "table" in c ? s.register.tables.find((t) => t.id === c.table) : undefined;
  if ("table" in c && !t) throw Error("Select one of the twelve tables, Counter Sale or Parcel.");
  if (t?.id === "COUNTER" && c.type !== "tableSettings" && s.register.counterOwner !== actor.id)
    throw Error("Open Counter Sale with your own account verification first.");
  const deduct = (ls: Line[]) => {
    s.catalog.items = stockAfter(s.catalog.items, ls, time, actor.id);
    if (s.catalog.items.some((i) => i.unit !== "ml" && i.stock < 0))
      throw Error("Insufficient stock. Ask Admin to update inventory.");
  };
  const day = indiaDay(time);
  if (
    ["settle", "cash"].includes(c.type) &&
    s.register.closes.some((close) => indiaDay(close.time) === day)
  )
    throw Error("Today has been closed. Start the next cash day tomorrow.");
  switch (c.type) {
    case "saveMember": {
      const members = s.catalog.members ?? [];
      if (
        members.some(
          (m) =>
            m.id !== c.member.id &&
            m.number.trim().toLowerCase() === c.member.number.trim().toLowerCase(),
        )
      )
        throw Error("This member number is already in use.");
      if (c.member.kind === "percentage" && c.member.value > 100)
        throw Error("Percentage discount must be between 0 and 100.");
      if (
        new Set(c.member.rates.map((r) => `${r.itemId}|${r.unit}`)).size !== c.member.rates.length
      )
        throw Error("Each item measure can have only one member rate.");
      if (
        c.member.kind === "rates" &&
        (!c.member.rates.length ||
          c.member.rates.some(
            (r) =>
              !s.catalog.items.some(
                (i) =>
                  i.id === r.itemId &&
                  [...i.variants, ...(i.parcelVariants ?? [])].some(
                    (v) => v.label === r.unit || (i.unit === "ml" && `${v.ml}ml bottle` === r.unit),
                  ),
              ),
          ))
      )
        throw Error("Choose valid item measures for the member rates.");
      if (!members.some((m) => m.id === c.member.id) && members.length >= 1000)
        throw Error("This offline till supports up to 1,000 members.");
      s.catalog.members = [...members.filter((m) => m.id !== c.member.id), c.member];
      action = "Saved member: " + c.member.number + " · " + c.member.name;
      message = "Member saved.";
      break;
    }
    case "deleteMember":
      s.catalog.members = (s.catalog.members ?? []).filter((m) => m.id !== c.id);
      action = "Removed member: " + c.id;
      message = "Member removed. Existing bills and sales retain their member details.";
      break;
    case "selectMember": {
      if (!t) break;
      if (
        t.member?.kind === "flat" &&
        t.member.remainingFlat !== undefined &&
        t.member.remainingFlat !== t.member.value
      )
        throw Error("Finish this partially paid member bill before changing membership.");
      if (c.id === null) delete t.member;
      else {
        const member = s.catalog.members?.find((m) => m.id === c.id);
        if (!member) throw Error("Member no longer exists. Refresh the directory.");
        t.member = structuredClone(member);
      }
      action = t.member
        ? "Selected member: " + t.member.number + " · " + tableName(t.id)
        : "Removed bill member · " + tableName(t.id);
      break;
    }
    case "saveItem": {
      const parcel = c.item.parcelVariants ?? [];
      if (c.item.unit === "ml" && parcel.some((v) => ![90, 180, 750].includes(v.ml)))
        throw Error("Parcel liquor supports sealed 90ml, 180ml and 750ml bottles only.");
      if (
        new Set(parcel.map((v) => (c.item.unit === "ml" ? v.ml : v.label))).size !== parcel.length
      )
        throw Error("Each Parcel measure must have only one rate.");
      if (c.item.unit === "ml" && c.item.variants.some((v) => v.ml <= 0))
        throw Error("Each liquor measure must specify ml deduction.");
      if (c.item.unit === "ml") {
        c.item.variants.forEach((v) => validateBottleMeasure(v.label, v.ml));
        if (!c.item.bottles) throw Error("Enter sealed bottle counts and choose a pouring source.");
        if (c.item.variants.some((v) => ![30, 60, ...bottleSizes].includes(v.ml)))
          throw Error("Use 30ml/60ml/90ml pegs or a 90ml, 180ml, 750ml or 2L sealed bottle.");
        const previous = s.catalog.items.find((i) => i.id === c.item.id);
        const b = c.item.bottles;
        // Open volume and daily movements may only change through stock commands.
        b.open = previous?.bottles?.open ? structuredClone(previous.bottles.open) : null;
        b.opened = { ...previous?.bottles?.opened };
        b.source = previous?.bottles?.source ?? b.source;
        b.openedInfo = { ...previous?.bottles?.openedInfo };
        if (previous?.bottles?.legacy) b.legacy = { ...previous.bottles.legacy };
        if (previous?.bottles) {
          const old = structuredClone(previous.bottles);
          b.daily = dailyStock(old, time);
          for (const size of bottleSizes) {
            const key = String(size) as keyof typeof b.sealed;
            b.daily.adjustments[key] += b.sealed[key] - old.sealed[key];
          }
        } else {
          delete b.daily;
          dailyStock(b, time);
        }
      }
      const prior = s.catalog.items.find((i) => i.id === c.item.id);
      if (prior?.bottles && c.item.unit !== "ml")
        throw Error(
          "Keep liquor in bottle-wise tracking; create a separate non-liquor item instead.",
        );
      if (!s.catalog.categories.includes(c.item.category))
        throw Error("Create this category first.");
      if (
        c.item.recipe.some((r) => !s.catalog.items.some((i) => i.id === r.id && i.id !== c.item.id))
      )
        throw Error("Choose valid recipe ingredients.");
      if (c.item.taxKind === "Exempt" && c.item.tax !== 0)
        throw Error("Exempt items must have zero tax.");
      if (s.catalog.items.some((i) => i.id === c.item.id))
        s.catalog.items = s.catalog.items.map((i) =>
          i.id === c.item.id ? { ...c.item, taxKind: c.item.taxKind ?? "GST" } : i,
        );
      else {
        if (s.catalog.items.length >= 500) throw Error("This till supports up to 500 menu items.");
        s.catalog.items.push({ ...c.item, taxKind: c.item.taxKind ?? "GST" });
      }
      action = "Saved menu item: " + c.item.name;
      break;
    }
    case "deleteItem":
      if (
        s.register.tables.some((t) =>
          t.lines.some((l) => l.itemId === c.id || l.recipe.some((r) => r.id === c.id)),
        ) ||
        s.catalog.items.some((i) => i.recipe.some((r) => r.id === c.id))
      )
        throw Error("Item is used by an open order or recipe.");
      s.catalog.items = s.catalog.items.filter((i) => i.id !== c.id);
      action = "Deleted menu item";
      break;
    case "category":
      if (c.previous) {
        if (s.catalog.categories.includes(c.name)) throw Error("Category name already exists.");
        s.catalog.categories = s.catalog.categories.map((n) => (n === c.previous ? c.name : n));
        s.catalog.items = s.catalog.items.map((i) =>
          i.category === c.previous ? { ...i, category: c.name } : i,
        );
        action = "Renamed category: " + c.previous + " → " + c.name;
        break;
      }
      if (c.remove) {
        if (s.catalog.items.some((i) => i.category === c.name))
          throw Error("Move or delete category items first.");
        s.catalog.categories = s.catalog.categories.filter((n) => n !== c.name);
      } else if (!s.catalog.categories.includes(c.name)) s.catalog.categories.push(c.name);
      action = (c.remove ? "Deleted" : "Added") + " category: " + c.name;
      break;
    case "tax":
      s.catalog.taxSlabs = c.remove
        ? s.catalog.taxSlabs.filter((t) => t.id !== c.slab.id)
        : [
            ...s.catalog.taxSlabs.filter((t) => t.id !== c.slab.id),
            { ...c.slab, rate: c.slab.kind === "Exempt" ? 0 : c.slab.rate },
          ];
      action = "Updated tax slabs";
      break;
    case "settings":
      s.catalog.settings = { ...c.settings, header: c.settings.header ?? "" };
      action = "Updated business and hardware settings";
      break;
    case "tableSettings":
      if (t) t.seats = c.seats;
      action = "Updated table seats";
      break;
    case "stockCounts": {
      if (new Set(c.changes.map((change) => change.id)).size !== c.changes.length)
        throw Error("Each item can appear only once in a stock update.");
      const movements: string[] = [];
      for (const change of c.changes) {
        const item = s.catalog.items.find((i) => i.id === change.id);
        if (!item) throw Error("An item was removed. Refresh stock before saving.");
        if (change.kind === "bottles") {
          if (item.unit !== "ml" || !item.bottles)
            throw Error("Configure this item's bottle counts in Menu & prices first.");
          const b = item.bottles;
          if (
            bottleSizes.some(
              (size) =>
                b.sealed[String(size) as keyof typeof b.sealed] !==
                change.before[String(size) as keyof typeof change.before],
            )
          )
            throw Error(
              `${item.name}'s stock changed. Discard these edits and re-enter the current count.`,
            );
          const d = dailyStock(b, time);
          for (const size of bottleSizes) {
            const key = String(size) as keyof typeof b.sealed;
            const old = b.sealed[key];
            const next = change.sealed[key];
            if (old !== next) {
              d.adjustments[key] += next - old;
              b.sealed[key] = next;
              movements.push(
                `${item.name} ${size >= 1000 ? size / 1000 + "L" : size + "ml"}: ${old} → ${next} btl`,
              );
            }
          }
        } else {
          if (item.unit === "ml") throw Error("Liquor requires separate bottle counts.");
          if (item.stock !== change.before)
            throw Error(
              `${item.name}'s stock changed. Discard these edits and re-enter the current count.`,
            );
          if (item.stock !== change.stock) {
            movements.push(`${item.name}: ${item.stock} → ${change.stock} ${item.unit}`);
            item.stock = change.stock;
          }
        }
      }
      if (!movements.length) throw Error("No stock counts changed.");
      action = "Stock adjustment · " + movements.join("; ");
      message = "Stock changes saved.";
      break;
    }
    case "openingStock":
      s.catalog.items = s.catalog.items.map((i) => {
        if (i.bottles) {
          if (i.bottles.daily?.day === stockDay(time))
            throw Error(
              "Today's bottle opening is already recorded; edit counts for a stock adjustment instead.",
            );
          dailyStock(i.bottles, time);
        }
        return { ...i, opening: i.stock };
      });
      action = "Recorded daily opening stock";
      break;
    case "openBottle": {
      const item = s.catalog.items.find((i) => i.id === c.id);
      if (!item || item.unit !== "ml" || !item.bottles)
        throw Error("Configure this liquor item's bottle stock first.");
      chooseSource(item.bottles, c.source);
      openBottle(item.bottles, time, c.pegs, actor.id);
      action =
        c.pegs === undefined
          ? `Opened pouring bottle: ${item.name} · ${openSummary(item.bottles)}`
          : `Added open bottle: ${item.name} · ${sizeName(c.source)} · ${c.pegs} pegs of 30ml`;
      if (c.pegs !== undefined) message = "Open bottle saved with its remaining pegs.";
      break;
    }
    case "editOpen": {
      const item = s.catalog.items.find((i) => i.id === c.id);
      const b = item?.bottles;
      const key = String(c.source) as "90" | "180" | "750" | "2000";
      const before = b
        ? (b.opened?.[key] ?? (b.open?.size === c.source ? b.open.remaining : undefined))
        : undefined;
      if (!item || !b || before === undefined) throw Error("That bottle has not been opened.");
      if (c.ml > Math.max(c.source, before))
        throw Error("Remaining ml cannot exceed the bottle size.");
      b.opened = { ...b.opened, [key]: c.ml };
      if (b.open?.size === c.source) b.open.remaining = c.ml;
      action = `Edited open bottle: ${item.name} ${c.source}ml · ${before}ml to ${c.ml}ml · ${c.reason}`;
      break;
    }
    case "clearLegacy": {
      const item = s.catalog.items.find((i) => i.id === c.id);
      const old = item?.bottles?.legacy;
      if (!item || !old) throw Error("No retired-size stock to clear.");
      action = `Cleared retired sizes: ${item.name} · 375ml ${old["375"]} btl · 1L ${old["1000"]} btl · open 1L ${old.openMl}ml`;
      delete item.bottles!.legacy;
      break;
    }
    case "physicalBottle": {
      const item = s.catalog.items.find((i) => i.id === c.id);
      if (item?.bottles && c.source) chooseSource(item.bottles, c.source);
      if (!item?.bottles?.open || item.bottles.open.remaining <= 0)
        throw Error("No currently open pouring bottle to check.");
      if (c.pegs * 30 > item.bottles.open.size)
        throw Error("Physical pegs exceed this bottle's capacity.");
      const d = dailyStock(item.bottles, time);
      d.physicalPegs = c.pegs;
      d.physicalSize = item.bottles.open.size;
      action = `Physical bottle check: ${item.name} · ${item.bottles.open.size}ml · ${c.pegs} pegs of 30ml`;
      break;
    }
    case "add": {
      if (!t) break;
      if (t.lines.length >= 200) throw Error("This order has reached its line limit.");
      const item = s.catalog.items.find((i) => i.id === c.itemId);
      const parcel = t.id === "PARCEL";
      const v = parcel ? item?.parcelVariants?.[c.variant] : item?.variants[c.variant];
      if (!item || !v) throw Error("Menu item or variant no longer exists.");
      if (parcel && item.unit === "ml" && ![90, 180, 750].includes(v.ml))
        throw Error("Parcel liquor supports sealed 90ml, 180ml and 750ml bottles only.");
      if (item.unit === "ml") validateBottleMeasure(v.label, v.ml);
      const label = parcel && item.unit === "ml" ? `${v.ml}ml bottle` : v.label;
      const required = requiredSources(item, s.catalog.items, v.ml, label);
      const sources: NonNullable<Line["sources"]> = {};
      for (const ingredient of required) {
        const size =
          c.sources?.[ingredient.id] ??
          (ingredient.bottles ? defaultSource(ingredient.bottles) : undefined);
        if (!size || !pouringSizes.includes(size))
          throw Error(`Select Source Bottle for ${ingredient.name}.`);
        if (
          !ingredient.bottles ||
          (remainingFor(ingredient.bottles, size) <= 0 &&
            ingredient.bottles.sealed[String(size) as keyof typeof ingredient.bottles.sealed] < 1)
        )
          throw Error(`Insufficient ${size}ml source bottles for ${ingredient.name}.`);
        sources[ingredient.id] = size;
      }
      const price = parcel
        ? v.price
        : rate(
            v.price,
            t.id === "COUNTER" ? "Counter Sale" : "Tables",
            s.catalog.settings,
            new Date(time),
          );
      const existing = t.lines.find(
        (l) =>
          l.itemId === item.id &&
          l.unit === label &&
          l.note === c.note &&
          l.price === price &&
          JSON.stringify(l.sources ?? {}) === JSON.stringify(sources),
      );
      if (existing) existing.qty += 1;
      else
        t.lines.push({
          id: uid(),
          itemId: item.id,
          name: item.name,
          kind: item.kind,
          qty: 1,
          price,
          unit: label,
          ml: v.ml,
          tax: item.tax,
          inclusive: item.inclusive,
          sent: 0,
          note: c.note,
          recipe: parcel && item.unit === "ml" ? [] : item.recipe,
          sources,
        });
      t.status = "running";
      t.started = t.started || time;
      action = "Added " + item.name + " to " + tableName(t.id);
      if (Object.keys(sources).length)
        action += " · Source bottles: " + sourceSummary({ sources } as Line, s.catalog.items);
      break;
    }
    case "lineSources": {
      const line = t?.lines.find((l) => l.id === c.lineId);
      if (!line) throw Error("Order line no longer exists.");
      if (line.sent > 0)
        throw Error("Served source bottles cannot be changed. Add a new order line.");
      const item = s.catalog.items.find((i) => i.id === line.itemId);
      if (!item) throw Error("Item no longer exists.");
      const sources: NonNullable<Line["sources"]> = {};
      for (const ingredient of requiredSources(item, s.catalog.items, line.ml, line.unit)) {
        const size = c.sources[ingredient.id];
        if (!size || !pouringSizes.includes(size))
          throw Error(`Select Source Bottle for ${ingredient.name}.`);
        if (
          !ingredient.bottles ||
          (remainingFor(ingredient.bottles, size) <= 0 &&
            ingredient.bottles.sealed[String(size) as keyof typeof ingredient.bottles.sealed] < 1)
        )
          throw Error(`Insufficient source bottles for ${ingredient.name}.`);
        sources[ingredient.id] = size;
      }
      line.sources = sources;
      action = "Selected source bottles: " + sourceSummary(line, s.catalog.items);
      break;
    }
    case "quantity": {
      if (!t) break;
      const l = t.lines.find((l) => l.id === c.lineId);
      if (!l) throw Error("Order line changed. Refresh first.");
      const sentRemoved = Math.max(0, l.sent - l.qty - c.delta);
      if (sentRemoved) deduct([{ ...l, qty: -sentRemoved }]);
      l.qty += c.delta;
      l.sent = Math.min(l.sent, l.qty);
      t.lines = t.lines.filter((l) => l.qty > 0);
      t.status = t.lines.length ? "running" : "available";
      action = (sentRemoved ? "Cancelled sent item: " : "Changed quantity: ") + l.name;
      break;
    }
    case "note":
      if (t) {
        if (c.guest) t.guest = c.note;
        else t.lines = t.lines.map((l) => ({ ...l, note: c.note }));
      }
      action = c.guest ? "Updated guest" : "Updated order note";
      break;
    case "send": {
      if (!t?.lines.length) throw Error("No order items to send.");
      const pending = t.lines
        .filter((l) => l.qty > l.sent)
        .map((l) => ({ ...l, qty: l.qty - l.sent }));
      if (!pending.length) throw Error("All items are already sent.");
      deduct(pending);
      t.lines.forEach((l) => (l.sent = l.qty));
      tickets = ["KOT", "BOT"]
        .map((kind) => ({
          kind,
          table: t.id,
          lines: pending.filter((l) => (kind === "KOT" ? l.kind === "food" : l.kind === "drink")),
        }))
        .filter((x) => x.lines.length);
      action = "Sent KOT / BOT · " + tableName(t.id);
      const sourceDetails = pending.map((l) => sourceSummary(l, s.catalog.items)).filter(Boolean);
      if (sourceDetails.length) action += " · Source bottles: " + sourceDetails.join("; ");
      message = "Order saved. Food → kitchen · Drinks → bar.";
      break;
    }
    case "print":
      if (!t?.lines.length && !c.saleId) throw Error("No items to print.");
      if (!c.saleId && t) {
        tickets = [
          {
            kind: c.kind,
            table: t.id,
            discount: t.discount,
            ...(c.kind === "Tax Invoice" && t.member ? { member: structuredClone(t.member) } : {}),
            lines: t.lines.filter(
              (l) =>
                c.kind === "Tax Invoice" ||
                (c.kind === "KOT" ? l.kind === "food" : l.kind === "drink"),
            ),
          },
        ];
        if (c.kind === "Tax Invoice") t.status = "printed";
      }
      action = (c.reprint || c.saleId ? "Reprinted " : "Printed ") + c.kind;
      break;
    case "discount":
      if (t) t.discount = c.amount;
      action = "Manual discount " + c.amount + "% · " + tableName(c.table);
      break;
    case "transfer": {
      if (!t || t.id === c.target) throw Error("Choose a different destination.");
      const dest = s.register.tables.find((t) => t.id === c.target);
      if (!dest) throw Error("Invalid destination.");
      if ((t.id === "PARCEL") !== (dest.id === "PARCEL"))
        throw Error("Parcel has separate rates. Start a new order in the destination instead.");
      if (dest.id === "COUNTER" && s.register.counterOwner !== actor.id)
        throw Error("Open your counter before transferring into it.");
      if (!c.merge && dest.lines.length) throw Error("Transfer requires an empty destination.");
      if (c.merge && dest.discount !== t.discount) throw Error("Match discounts before merging.");
      if (c.merge && (t.member || dest.member))
        throw Error("Settle member bills separately; membership benefits cannot be merged.");
      dest.lines = [...dest.lines, ...t.lines];
      dest.status = dest.lines.length ? "running" : "available";
      dest.started = dest.started || t.started;
      dest.discount = t.discount;
      dest.guest = dest.guest || t.guest;
      if (t.member) dest.member = t.member;
      else delete dest.member;
      t.lines = [];
      t.status = "available";
      t.started = 0;
      t.discount = 0;
      t.guest = "";
      delete t.member;
      action =
        (c.merge ? "Merged " : "Transferred ") + tableName(t.id) + " → " + tableName(dest.id);
      break;
    }
    case "settle": {
      if (!t?.lines.length) throw Error("No order to settle.");
      if (c.mode === "Equally") {
        // Split the charge, never a physical sealed bottle or its stock movement.
        const bottleLines = t.lines.filter((l) =>
          s.catalog.items.some((i) => i.id === l.itemId && i.unit === "ml"),
        );
        deduct(bottleLines.map((l) => ({ ...l, qty: Math.max(0, l.qty - l.sent) })));
        bottleLines.forEach((l) => (l.sent = l.qty));
      }
      let lines =
        c.mode === "By item"
          ? t.lines.filter((l) => c.ids.includes(l.id))
          : c.mode === "Food vs liquor"
            ? t.lines.filter((l) => l.kind === "food")
            : c.mode === "Equally"
              ? t.lines.map((l) => ({ ...l, qty: l.qty / 2, sent: l.sent / 2 }))
              : t.lines;
      if (!lines.length) throw Error("Select bill items to settle.");
      const total = memberBill(lines, t.discount, t.member, t.lines);
      if (c.method === "Cash" && c.tender < total.total)
        throw Error("Cash tender must cover the bill.");
      if (c.method === "Split" && c.cash > total.total)
        throw Error("Cash portion exceeds the bill.");
      if (c.method === "Credit" && !c.customer.trim())
        throw Error("Customer name is required for Khata.");
      deduct(lines.map((l) => ({ ...l, qty: Math.max(0, l.qty - l.sent) })));
      sale = {
        id: "INV-" + uid(),
        table: tableName(t.id),
        time,
        lines,
        total: total.total,
        tax: total.tax,
        discount: total.discount,
        payments:
          c.method === "Split"
            ? [
                { method: "Cash", amount: c.cash },
                { method: "UPI", amount: round(total.total - c.cash) },
              ]
            : [{ method: c.method, amount: total.total }],
        customer: c.customer,
        ...(t.member
          ? { member: structuredClone(t.member), memberDiscount: total.memberDiscount }
          : {}),
      };
      if (t.member?.kind === "flat")
        t.member.remainingFlat = round((t.member.remainingFlat ?? t.member.value) - total.flatUsed);
      t.lines = t.lines
        .map((l) => {
          const paid = lines.find((p) => p.id === l.id);
          return paid
            ? { ...l, qty: round(l.qty - paid.qty), sent: Math.max(0, round(l.sent - paid.sent)) }
            : l;
        })
        .filter((l) => l.qty > 0);
      t.status = t.lines.length ? "running" : "available";
      if (!t.lines.length) {
        t.started = 0;
        t.guest = "";
        t.discount = 0;
        delete t.member;
      }
      pulse = sale.payments.some((p) => p.method === "Cash" && p.amount > 0);
      action = "Settled " + sale.id;
      if (sale.member) action += " · Member " + sale.member.number;
      if (sale.member)
        tickets = [
          {
            kind: "Tax Invoice",
            table: t.id,
            lines: sale.lines,
            member: sale.member,
            charged: total,
          },
        ];
      const paidSources = lines.map((l) => sourceSummary(l, s.catalog.items)).filter(Boolean);
      if (paidSources.length) action += " · Source bottles: " + paidSources.join("; ");
      message =
        "Payment recorded." +
        (c.method === "Cash" ? " Change " + round(c.tender - total.total) : "");
      break;
    }
    case "cash":
      if (s.register.day && s.register.day !== day)
        throw Error("Close the previous day before cash movements.");
      s.register.day = day;
      if (c.kind === "Opening float") s.catalog.settings.float = c.amount;
      else {
        s.register.cash.push({
          time,
          amount: c.kind === "Paid out" ? -c.amount : c.amount,
          note: c.note,
        });
        if (s.register.cash.length > 300)
          throw Error("Close the current cash day before adding more movements.");
      }
      action = c.kind + " · " + c.note;
      break;
    case "reopenDay": {
      const closed = s.register.closes.find((x) => indiaDay(x.time) === day);
      if (!closed) throw Error("Today has not been closed.");
      s.register.closes = s.register.closes.filter((x) => x !== closed);
      // Closes made before this update did not keep these, so Admin supplies the float.
      s.catalog.settings.float = closed.restore?.float ?? c.float;
      s.register.cash = [...(closed.restore?.cash ?? []), ...s.register.cash];
      s.register.day = closed.restore?.day ?? day;
      action = `Day reopened · counted ${closed.actual}, expected ${closed.expected} · ${c.reason}`;
      message = "Day reopened.";
      break;
    }
    case "close":
      s.register.closes = [
        {
          time,
          expected: expectedCash,
          actual: c.actual,
          restore: {
            float: s.catalog.settings.float,
            cash: s.register.cash,
            day: s.register.day,
          },
        },
        ...s.register.closes,
      ].slice(0, 31);
      s.register.cash = [];
      s.catalog.settings.float = 0;
      s.register.day = "";
      action = "Blind day-end close";
      message =
        "Expected " +
        round(expectedCash) +
        " · Counted " +
        c.actual +
        " · Difference " +
        round(c.actual - expectedCash);
      break;
    case "counter": {
      if (c.action === "Take Over Counter") {
        if (!actor.isAdmin) throw Error("Only Admin can take over another operator's counter.");
        const previous = s.register.counterOwner;
        s.register.counterOwner = actor.id;
        action = "Take Over Counter · Previous operator: " + (previous ?? "none");
      } else if (c.action === "Opened Counter") {
        if (s.register.counterOwner && s.register.counterOwner !== actor.id)
          throw Error("Another staff member has this counter open.");
        s.register.counterOwner = actor.id;
      } else if (c.action === "Closed Counter") {
        if (s.register.counterOwner !== actor.id && !actor.isAdmin)
          throw Error("Only the current operator or Admin can close the counter.");
        if (s.register.tables.find((t) => t.id === "COUNTER")?.lines.length)
          throw Error("Settle or transfer the counter bill before closing.");
        s.register.counterOwner = null;
      } else pulse = true;
      counterAction = c.action;
      if (c.action !== "Take Over Counter") action = c.action;
      message = c.action + " recorded online.";
      break;
    }
  }
  return { snapshot: s, sale, tickets, message, action, counterAction, pulse };
}
