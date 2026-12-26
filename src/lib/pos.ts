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
  low: number;
  variants: { label: string; price: number; ml: number }[];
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
};
export type Table = {
  id: string;
  section: string;
  seats: number;
  status: "available" | "running" | "printed" | "reserved";
  started: number;
  lines: Line[];
  guest: string;
  discount: number;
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
  closes: { time: number; expected: number; actual: number }[];
  settings: {
    name: string;
    gstin: string;
    fssai: string;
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
export function totals(lines: Line[], discount = 0) {
  const subtotal = round(lines.reduce((s, l) => s + l.price * l.qty, 0));
  const factor = 1 - Math.min(100, Math.max(0, discount)) / 100;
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
export function stockAfter(items: Item[], lines: Line[]) {
  return items.map((i) => {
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
  const hh = time.toTimeString().slice(0, 5);
  const start = settings.happyStart,
    end = settings.happyEnd;
  const active = start !== end && (start < end ? hh >= start && hh < end : hh >= start || hh < end);
  return round(
    price * (settings.tiers[section] ?? 1) * (active ? 1 - settings.happyDiscount / 100 : 1),
  );
}
export function makeState(): State {
  const rows: [string, string, string, number, string, number][] = [
    ["Jameson Irish Whisky", "Whisky", "drink", 220, "ml", 6000],
    ["Johnnie Walker Black Label", "Whisky", "drink", 320, "ml", 4500],
    ["Blenders Pride", "Whisky", "drink", 140, "ml", 7500],
    ["Royal Stag", "Whisky", "drink", 110, "ml", 6000],
    ["Jack Daniel’s", "Whisky", "drink", 280, "ml", 3000],
    ["Chivas Regal 12 Years", "Whisky", "drink", 340, "ml", 2250],
    ["Kingfisher Premium", "Beer", "drink", 220, "bottle", 48],
    ["Budweiser Magnum", "Beer", "drink", 320, "bottle", 36],
    ["Bira 91 White", "Beer", "drink", 280, "bottle", 24],
    ["Old Monk", "Rum & Vodka", "drink", 100, "ml", 4500],
    ["Absolut Vodka", "Rum & Vodka", "drink", 220, "ml", 3000],
    ["Bacardi White", "Rum & Vodka", "drink", 180, "ml", 2250],
    ["Classic Mojito", "Cocktails", "drink", 350, "glass", 30],
    ["Whisky Sour", "Cocktails", "drink", 390, "glass", 30],
    ["Paneer Tikka", "Starters", "food", 280, "plate", 40],
    ["Chicken Tikka", "Starters", "food", 340, "plate", 40],
    ["Masala Papad", "Starters", "food", 80, "plate", 60],
    ["French Fries", "Starters", "food", 160, "plate", 50],
    ["Butter Chicken", "Main Course", "food", 420, "plate", 30],
    ["Dal Tadka", "Main Course", "food", 220, "plate", 40],
    ["Butter Naan", "Breads", "food", 60, "piece", 100],
    ["Soda", "Mixers", "drink", 40, "bottle", 100],
    ["Tonic Water", "Mixers", "drink", 100, "can", 60],
  ];
  const items: Item[] = rows.map((r, i) => ({
    id: "i" + i,
    name: r[0],
    category: r[1],
    kind: r[2] as "food" | "drink",
    price: r[3],
    unit: r[4],
    tax: r[2] === "food" ? 5 : r[1] === "Mixers" ? 18 : 0,
    inclusive: false,
    stock: r[5],
    opening: r[5],
    low: r[4] === "ml" ? 750 : 10,
    variants:
      r[4] === "ml"
        ? [30, 60, 90, 180, 375, 750].map((ml) => ({
            label: ml + " ml",
            price: round((r[3] * ml) / 30),
            ml,
          }))
        : r[2] === "food"
          ? [
              { label: "Full", price: r[3], ml: 0 },
              { label: "Half", price: round(r[3] * 0.6), ml: 0 },
            ]
          : [{ label: r[4], price: r[3], ml: 0 }],
    recipe: i === 12 ? [{ id: "i11", amount: 60 }] : i === 13 ? [{ id: "i0", amount: 60 }] : [],
  }));
  const tables: Table[] = Array.from({ length: 18 }, (_, i) => ({
    id: "T" + String(i + 1).padStart(2, "0"),
    section: i < 8 ? "AC Dining" : i < 14 ? "Bar & Lounge" : "Garden",
    seats: i % 3 === 0 ? 6 : 4,
    status: "available",
    started: 0,
    lines: [],
    guest: "",
    discount: 0,
  }));
  const line = (id: string, qty: number): Line => {
    const it = items.find((x) => x.id === id)!;
    return {
      id: "demo-" + id,
      itemId: id,
      name: it.name,
      kind: it.kind,
      qty,
      price: it.price,
      unit: it.variants[0]?.label ?? it.unit,
      ml: it.variants[0]?.ml ?? 0,
      tax: it.tax,
      inclusive: it.inclusive,
      sent: qty,
      note: "",
      recipe: it.recipe,
    };
  };
  for (const [idx, ids] of [
    [1, ["i0", "i14"]],
    [3, ["i7", "i15"]],
    [4, ["i2", "i16"]],
    [7, ["i12"]],
    [9, ["i6", "i17"]],
    [11, ["i10"]],
    [15, ["i18", "i20"]],
  ] as [number, string[]][]) {
    const t = tables[idx];
    if (t) {
      t.lines = ids.map((x) => line(x, 2));
      t.status = idx === 4 ? "printed" : "running";
      t.started = Date.now() - (idx + 5) * 60000;
    }
  }
  if (tables[6]) tables[6].status = "reserved";
  return {
    version: 1,
    items,
    tables,
    sales: [],
    audit: [],
    staff: [{ id: "s1", name: "Cashier", role: "Cashier" }],
    cash: [],
    closes: [],
    settings: {
      name: "Bandobast",
      gstin: "",
      fssai: "",
      footer: "Thank you. See you again!",
      width: "80",
      float: 0,
      pinHash: "",
      happyStart: "17:00",
      happyEnd: "19:00",
      happyDiscount: 0,
      tiers: { "AC Dining": 1, "Bar & Lounge": 1, Garden: 1, Takeaway: 1 },
      drawerPin: 0,
    },
  };
}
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
export const csv = (rows: (string | number)[][]) =>
  "\uFEFF" +
  rows.map((r) => r.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(",")).join("\r\n");
export async function hash(value: string) {
  const data = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(data), (x) => x.toString(16).padStart(2, "0")).join("");
}
export async function exportExcel(sales: Sale[]) {
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Sales");
  sheet.addRow(["Invoice", "Table", "Date", "Total", "Tax", "Payment", "Customer"]);
  for (const sale of sales)
    sheet.addRow([
      sale.id,
      sale.table,
      new Date(sale.time).toISOString(),
      sale.total,
      sale.tax,
      sale.payments.map((p) => p.method + ": " + p.amount).join("; "),
      sale.customer,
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
