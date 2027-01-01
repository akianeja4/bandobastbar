import {
  bottleSizes,
  pouringSizes,
  defaultSource,
  remainingFor,
  migrateBottles,
  chooseSource,
  pour,
  sellBottle,
  type BottleSize,
  type BottleStock,
  type PouringSize,
} from "./bottle-stock";
import type { BillMember } from "./membership";
export type Category =
  | "Whisky"
  | "Beer"
  | "Rum & Vodka"
  | "Cocktails"
  | "Starters"
  | "Main Course"
  | "Breads"
  | "Mixers";
export type Item = {
  id: string;
  name: string;
  category: string;
  kind: "food" | "drink";
  price: number;
  unit: string;
  tax: number;
  inclusive: boolean;
  taxKind?: string;
  stock: number;
  opening: number;
  bottles?: BottleStock | undefined;
  low: number;
  variants: { label: string; price: number; ml: number }[];
  parcelVariants?: { label: string; price: number; ml: number }[] | undefined;
  recipe: { id: string; amount: number }[];
};
export type Line = {
  id: string;
  itemId: string;
  name: string;
  kind: "food" | "drink";
  qty: number;
  price: number;
  unit: string;
  ml: number;
  tax: number;
  inclusive: boolean;
  sent: number;
  note: string;
  recipe: { id: string; amount: number }[];
  sources?: Record<string, PouringSize> | undefined;
};
export function sourceSummary(line: Line, items: Item[]) {
  return Object.entries(line.sources ?? {})
    .map(
      ([id, size]) =>
        `${items.find((i) => i.id === id)?.name ?? id}: ${size >= 1000 ? size / 1000 + "L" : size + "ml"}`,
    )
    .join(", ");
}
export function requiredSources(item: Item, items: Item[], ml: number, label: string) {
  if (
    bottleLabel(label) ||
    bottleLabel(item.unit) ||
    (item.unit === "ml" && ml !== 90 && bottleSizes.includes(ml as BottleSize))
  )
    return [];
  return items.filter(
    (i) =>
      i.unit === "ml" &&
      ((i.id === item.id && [30, 60, 90].includes(ml)) ||
        item.recipe.some((r) => r.id === i.id && r.amount > 0)),
  );
}
export type Table = {
  id: string;
  section: string;
  seats: number;
  status: "available" | "running" | "printed" | "reserved";
  started: number;
  lines: Line[];
  guest: string;
  discount: number;
  member?: BillMember | undefined;
};
export type Sale = {
  id: string;
  table: string;
  time: number;
  lines: Line[];
  total: number;
  tax: number;
  discount: number;
  payments: { method: string; amount: number }[];
  customer: string;
  member?: BillMember | undefined;
  memberDiscount?: number | undefined;
};
export type Staff = { id: string; name: string; role: "Cashier" | "Captain" | "Manager" };
export type State = {
  version: 1;
  items: Item[];
  tables: Table[];
  sales: Sale[];
  audit: { id: string; time: number; staff: string; action: string }[];
  staff: Staff[];
  cash: { time: number; amount: number; note: string }[];
  closes: {
    time: number;
    expected: number;
    actual: number;
    /** What closing cleared, so an accidental close can be undone. */
    restore?: {
      float: number;
      cash: { time: number; amount: number; note: string }[];
      day: string;
    };
  }[];
  settings: {
    name: string;
    gstin: string;
    fssai: string;
    header?: string;
    footer: string;
    width: string;
    float: number;
    pinHash: string;
    happyStart: string;
    happyEnd: string;
    happyDiscount: number;
    tiers: Record<string, number>;
    drawerPin: number;
  };
};
export const money = (n: number) =>
  "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export function totals(lines: Line[], discount = 0, flat = 0) {
  const subtotal = round(lines.reduce((s, l) => s + l.price * l.qty, 0));
  const factor =
    subtotal > 0
      ? Math.max(0, 1 - Math.min(100, Math.max(0, discount)) / 100 - Math.max(0, flat) / subtotal)
      : 1;
  const tax = round(
    lines.reduce(
      (s, l) =>
        s +
        (l.inclusive
          ? l.price * l.qty * factor - (l.price * l.qty * factor) / (1 + l.tax / 100)
          : (l.price * l.qty * factor * l.tax) / 100),
      0,
    ),
  );
  const extra = round(
    lines
      .filter((l) => !l.inclusive)
      .reduce((s, l) => s + (l.price * l.qty * factor * l.tax) / 100, 0),
  );
  return {
    subtotal,
    tax,
    discount: round(subtotal * (1 - factor)),
    total: round(subtotal * factor + extra),
  };
}
export const bottleLabel = (label: string) => /\b(?:bottles?|btl)\b/i.test(label);
export function validateBottleMeasure(label: string, ml: number) {
  if (bottleLabel(label) && !bottleSizes.includes(ml as BottleSize))
    throw Error(
      "Bottle measures need an exact sealed size: 90ml, 180ml, 750ml or 2L. They cannot use pouring stock.",
    );
}
export function stockAfter(items: Item[], lines: Line[], time = Date.now(), by = "system") {
  return items.map((i) => {
    if (i.unit === "ml") {
      if (
        !i.bottles &&
        lines.some((l) => l.qty !== 0 && (l.itemId === i.id || l.recipe.some((r) => r.id === i.id)))
      )
        throw Error("Ask Admin to configure bottle counts and a pouring source first.");
      if (!i.bottles) return i;
      const bottles = migrateBottles(structuredClone(i.bottles));
      const selectedPour = (line: Line, amount: number) => {
        if (amount <= 0) return;
        const picked = line.sources?.[i.id];
        const source = pouringSizes.find((s) => s === picked) ?? defaultSource(bottles);
        chooseSource(bottles, source);
        pour(bottles, amount, time, by);
      };
      for (const l of lines) {
        if (l.qty === 0) continue;
        const sourceItem = items.find((item) => item.id === l.itemId);
        const sealedSale =
          bottleLabel(l.unit) ||
          bottleLabel(sourceItem?.unit ?? "") ||
          (sourceItem?.unit === "ml" && l.ml !== 90 && bottleSizes.includes(l.ml as BottleSize));
        if (l.itemId === i.id) {
          validateBottleMeasure(l.unit, l.ml);
          if (!sealedSale && [30, 60, 90].includes(l.ml)) selectedPour(l, l.ml * l.qty);
          else sellBottle(bottles, l.ml, l.qty, time);
        }
        for (const r of sealedSale ? [] : l.recipe.filter((r) => r.id === i.id))
          selectedPour(l, r.amount * l.qty);
      }
      return { ...i, bottles };
    }
    const deduction = lines.reduce(
      (sum, l) =>
        sum +
        (l.itemId === i.id ? (i.unit === "ml" ? l.ml : l.kind === "food" ? 1 : 1) * l.qty : 0) +
        l.recipe.filter((r) => r.id === i.id).reduce((s, r) => s + r.amount * l.qty, 0),
      0,
    );
    return { ...i, stock: round(i.stock - deduction) };
  });
}
export function rate(price: number, section: string, settings: State["settings"], time: Date) {
  const hh = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(time);
  const start = settings.happyStart,
    end = settings.happyEnd;
  const active = start !== end && (start < end ? hh >= start && hh < end : hh >= start || hh < end);
  return round(
    price * (settings.tiers[section] ?? 1) * (active ? 1 - settings.happyDiscount / 100 : 1),
  );
}
export function makeState(): State {
  return {
    version: 1,
    items: [],
    tables: Array.from({ length: 13 }, (_, n) => ({
      id: n === 0 ? "COUNTER" : "T" + n,
      section: n === 0 ? "Counter Sale" : "12 Tables",
      seats: n === 0 ? 0 : 4,
      status: "available",
      started: 0,
      lines: [],
      guest: "",
      discount: 0,
    })),
    sales: [],
    audit: [],
    staff: [],
    cash: [],
    closes: [],
    settings: {
      name: "Bandobast",
      gstin: "",
      fssai: "",
      header: "Bar & Restaurant",
      footer: "Thank you. See you again!",
      width: "80",
      float: 0,
      pinHash: "",
      happyStart: "17:00",
      happyEnd: "19:00",
      happyDiscount: 0,
      tiers: { Tables: 1, "Counter Sale": 1 },
      drawerPin: 0,
    },
  };
}
export const tableName = (id: string) =>
  id === "PARCEL" ? "Parcel" : id === "COUNTER" ? "Counter Sale" : "Table " + id.replace(/^T/, "");
export function download(text: string, name: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function csvCell(value: string | number) {
  const text = String(value);
  // Quoting alone does not prevent spreadsheet formula execution.
  const safe = typeof value === "string" && /^[\s\uFEFF]*[=+\-@]/u.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}
export const csv = (rows: (string | number)[][]) =>
  "\uFEFF" +
  rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
export async function hash(value: string) {
  const data = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(data), (x) => x.toString(16).padStart(2, "0")).join("");
}
export async function exportExcel(sales: Sale[]) {
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Sales");
  sheet.addRow([
    "Invoice",
    "Table",
    "Date",
    "Total",
    "Tax",
    "Payment",
    "Customer",
    "Member number",
    "Member name",
    "Member discount",
  ]);
  for (const sale of sales)
    sheet.addRow([
      sale.id,
      sale.table,
      istDateTime(sale.time),
      sale.total,
      sale.tax,
      sale.payments.map((p) => p.method + ": " + p.amount).join("; "),
      sale.customer,
      sale.member?.number ?? "",
      sale.member?.name ?? "",
      sale.memberDiscount ?? 0,
    ]);
  sheet.columns.forEach((c) => {
    c.width = 22;
  });
  sheet.getRow(1).font = { bold: true };
  const bytes = await book.xlsx.writeBuffer();
  const a = document.createElement("a");
  const url = URL.createObjectURL(
    new Blob([new Uint8Array(bytes)], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  a.href = url;
  a.download = "bandobast-sales.xlsx";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** The first liquor whose open bottles cannot cover this drink plus everything not yet served. */
export function bottleShortage(items: Item[], pending: Line[], added: Line) {
  const need = new Map<string, number>();
  const used = new Set<string>();
  for (const line of [...pending, { ...added, qty: 1, sent: 0 }]) {
    const item = items.find((i) => i.id === line.itemId);
    const qty = line.qty - line.sent;
    if (!item || qty <= 0) continue;
    for (const i of requiredSources(item, items, line.ml, line.unit)) {
      const recipe = line.recipe.filter((r) => r.id === i.id).reduce((n, r) => n + r.amount, 0);
      const direct = i.id === item.id && [30, 60, 90].includes(line.ml) ? line.ml : 0;
      need.set(i.id, (need.get(i.id) ?? 0) + (direct + recipe) * qty);
      if (line.itemId === added.itemId && line.ml === added.ml) used.add(i.id);
    }
  }
  return items.find((i) => {
    const b = i.bottles;
    if (!b || !used.has(i.id)) return false;
    const open = pouringSizes.reduce((n, size) => n + remainingFor(b, size), 0);
    return (need.get(i.id) ?? 0) > open;
  });
}

/** Date and time in India Standard Time, whatever the device is set to. */
export function istDateTime(time: number) {
  return (
    new Date(time).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }) + " IST (UTC+05:30)"
  );
}

/** Rows for one day's report: totals, payment methods, items sold and bills. */
export function dailyReport(sales: Sale[], day: string) {
  const money = (n: number) => Math.round(n * 100) / 100;
  const payments = new Map<string, number>();
  const items = new Map<string, { name: string; unit: string; qty: number; amount: number }>();
  for (const sale of sales) {
    for (const p of sale.payments) payments.set(p.method, (payments.get(p.method) ?? 0) + p.amount);
    for (const l of sale.lines) {
      const key = JSON.stringify([l.name, l.unit]);
      const row = items.get(key) ?? { name: l.name, unit: l.unit, qty: 0, amount: 0 };
      row.qty += l.qty;
      row.amount += l.qty * l.price;
      items.set(key, row);
    }
  }
  const sum = (pick: (s: Sale) => number) => money(sales.reduce((n, s) => n + pick(s), 0));
  return {
    summary: [
      ["Date (IST)", day],
      ["Bills", sales.length],
      ["Total sales", sum((s) => s.total)],
      ["Tax", sum((s) => s.tax)],
      ["Discount", sum((s) => s.discount)],
      ["Member discount", sum((s) => s.memberDiscount ?? 0)],
      ...[...payments].map(([method, amount]) => [`Paid by ${method}`, money(amount)]),
    ] as (string | number)[][],
    items: [...items.values()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((i) => [i.name, i.unit, i.qty, money(i.amount)]),
    bills: sales.map((s) => [
      s.id,
      s.table,
      istDateTime(s.time),
      s.total,
      s.tax,
      s.payments.map((p) => p.method + ": " + p.amount).join("; "),
      s.customer,
    ]),
  };
}
export async function exportDailyReport(sales: Sale[], day: string) {
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  const report = dailyReport(sales, day);
  const sheets: [string, (string | number)[][]][] = [
    ["Summary", [["Measure", "Value"], ...report.summary]],
    ["Items sold", [["Item", "Serving", "Qty", "Amount at menu price"], ...report.items]],
    [
      "Bills",
      [["Invoice", "Table", "Date", "Total", "Tax", "Payment", "Customer"], ...report.bills],
    ],
  ];
  for (const [name, rows] of sheets) {
    const sheet = book.addWorksheet(name);
    sheet.addRows(rows);
    sheet.getRow(1).font = { bold: true };
    sheet.columns.forEach((c) => {
      c.width = 24;
    });
  }
  const url = URL.createObjectURL(
    new Blob([new Uint8Array(await book.xlsx.writeBuffer())], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `bandobast-daily-report-${day}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
