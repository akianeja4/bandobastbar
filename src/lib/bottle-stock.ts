import { z } from "zod";

export const bottleSizes = [90, 180, 750, 2000] as const;
export type BottleSize = (typeof bottleSizes)[number];
export const bottleSizeSchema = z.union([
  z.literal(90),
  z.literal(180),
  z.literal(750),
  z.literal(2000),
]);
export const pouringSizes = [90, 180, 750, 2000] as const;
export type PouringSize = (typeof pouringSizes)[number];
export const pouringSizeSchema = z.union([
  z.literal(90),
  z.literal(180),
  z.literal(750),
  z.literal(2000),
]);
export const sizeName = (size: number) => (size >= 1000 ? `${size / 1000}L` : `${size}ml`);
const count = z.number().int().min(0).max(1000000);
export const countsSchema = z.object({
  "90": count,
  "180": count,
  "750": count,
  "2000": count,
});
export type BottleCounts = z.infer<typeof countsSchema>;
export const emptyCounts = (): BottleCounts => ({
  "90": 0,
  "180": 0,
  "750": 0,
  "2000": 0,
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;
/** Moves retired 375ml / 1L data into `legacy`, so Admin can recount it instead of losing it. */
export function migrateBottles<T>(value: T): T {
  const b = value as Loose;
  if (!b?.sealed) return value;
  const legacy: Loose = { "375": 0, "1000": 0, openMl: 0, ...b.legacy };
  for (const key of ["375", "1000"]) {
    legacy[key] += b.sealed[key] ?? 0;
    for (const counts of [
      b.sealed,
      b.daily?.opening,
      b.daily?.sold,
      b.daily?.opened,
      b.daily?.adjustments,
    ])
      if (counts) delete counts[key];
  }
  const oneLitre = b.open?.size === 1000 ? b.open.remaining : (b.opened?.["1000"] ?? 0);
  legacy.openMl += oneLitre;
  if (b.opened) delete b.opened["1000"];
  if (b.open && [375, 1000].includes(b.open.size)) b.open = null;
  if ([375, 1000].includes(b.source)) b.source = 2000;
  if (b.daily && [375, 1000].includes(b.daily.physicalSize)) {
    b.daily.physicalSize = null;
    b.daily.physicalPegs = null;
  }
  if (legacy["375"] || legacy["1000"] || legacy.openMl) b.legacy = legacy;
  return value;
}
const bottleObject = z.object({
  legacy: z.object({ "375": z.number(), "1000": z.number(), openMl: z.number() }).optional(),
  openedInfo: z.record(z.string(), z.object({ at: z.number(), by: z.string() })).optional(),
  sealed: countsSchema,
  source: bottleSizeSchema,
  opened: z.record(z.string(), z.number().finite().min(0).max(2090)).optional(),
  display: z.enum(["pegs", "levels"]),
  open: z
    .object({
      size: bottleSizeSchema,
      remaining: z.number().finite().min(0).max(2090),
    })
    .nullable(),
  daily: z
    .object({
      day: z.string(),
      opening: countsSchema,
      sold: countsSchema,
      opened: countsSchema,
      adjustments: z.object({
        "90": z.number(),
        "180": z.number(),
        "750": z.number(),
        "2000": z.number(),
      }),
      openingOpen: z.string(),
      physicalPegs: z.number().finite().min(0).nullable(),
      physicalSize: bottleSizeSchema.nullable(),
    })
    .optional(),
});
export const bottleSchema = z.preprocess(migrateBottles, bottleObject);
export type BottleStock = z.infer<typeof bottleObject>;
export const newBottleStock = (): BottleStock => ({
  sealed: emptyCounts(),
  source: 2000,
  display: "pegs",
  open: null,
});
export const stockDay = (time: number) =>
  new Date(time).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
export function remainingFor(b: BottleStock, size: BottleSize) {
  return b.open?.size === size ? b.open.remaining : (b.opened?.[String(size)] ?? 0);
}
export type OpenBottleBalance = { size: BottleSize; remaining: number };
/** Every open size with liquor left, including balances that are not the active pouring source. */
export function openBottleBalances(b: BottleStock): OpenBottleBalance[] {
  return bottleSizes
    .map((size) => ({ size, remaining: remainingFor(b, size) }))
    .filter((bottle) => bottle.remaining > 0);
}
export function sealedSoldForDay(b: BottleStock, day: string) {
  const daily = b.daily;
  if (!daily || daily.day !== day) return 0;
  return bottleSizes.reduce(
    (total, size) => total + daily.sold[String(size) as keyof BottleCounts],
    0,
  );
}
export function chooseSource(b: BottleStock, size: BottleSize) {
  if (!pouringSizes.includes(size as (typeof pouringSizes)[number]))
    throw Error("Pouring sources must be 90ml, 180ml, 750ml or 2L.");
  if (b.open) b.opened = { ...b.opened, [String(b.open.size)]: b.open.remaining };
  b.source = size;
  const remaining = b.opened?.[String(size)];
  b.open = remaining === undefined ? null : { size, remaining };
}
const pourOrder = [2000, 750, 180, 90] as const;
/** Open 2L first, then the active or any open bottle, then a sealed one. */
export function defaultSource(b: BottleStock): PouringSize {
  if (remainingFor(b, 2000) > 0) return 2000;
  const active = pourOrder.find((s) => s === b.open?.size && b.open.remaining > 0);
  return (
    active ??
    pourOrder.find((s) => remainingFor(b, s) > 0) ??
    pourOrder.find((s) => b.sealed[String(s) as keyof BottleCounts] > 0) ??
    2000
  );
}
export function openSummary(b: BottleStock, display = b.display): string {
  const others = bottleSizes.filter((size) => size !== b.open?.size && remainingFor(b, size) > 0);
  if (others.length)
    return [
      b.open ? openSummary({ ...b, opened: {} }, display) : "",
      ...others.map((size) =>
        openSummary(
          { ...b, opened: {}, open: { size, remaining: remainingFor(b, size) } },
          display,
        ),
      ),
    ]
      .filter(Boolean)
      .join(" | ");
  if (!b.open) return "No open bottle";
  if (b.open.remaining === 0)
    return `Open ${sizeName(b.open.size)}: finished (empty). Open a new sealed bottle.`;
  const fraction = b.open.remaining / b.open.size;
  const level =
    fraction === 0 ? "Empty" : fraction > 0.75 ? "Full" : fraction > 0.25 ? "Half" : "Quarter";
  return `Open ${sizeName(b.open.size)}: ${fraction > 0 ? 1 : 0} btl (${display === "levels" ? level : `~${Math.floor(b.open.remaining / 60)} × 60ml pegs left`})`;
}
export function dailyStock(b: BottleStock, time: number) {
  if (b.daily?.day !== stockDay(time))
    b.daily = {
      day: stockDay(time),
      opening: { ...b.sealed },
      sold: emptyCounts(),
      opened: emptyCounts(),
      adjustments: emptyCounts(),
      openingOpen: openSummary(b, "pegs"),
      physicalPegs: null,
      physicalSize: null,
    };
  return b.daily!;
}
export function openBottle(b: BottleStock, time: number, pegs?: number, by = "system") {
  // Under one large peg, a new bottle of the same size may be opened; the leftover is carried over.
  const heel = pegs === undefined ? remainingFor(b, b.source) : 0;
  if (b.open && b.open.remaining > 0 && !(heel > 0 && heel < 90))
    throw Error("Finish the current open bottle before opening another.");
  const remaining = pegs === undefined ? b.source + heel : Math.round(pegs * 30 * 100) / 100;
  if (pegs !== undefined && (!Number.isFinite(pegs) || pegs <= 0 || remaining > b.source))
    throw Error("Remaining pegs must be greater than zero and fit inside the selected bottle.");
  const day = dailyStock(b, time);
  const key = String(b.source) as keyof BottleCounts;
  if (b.sealed[key] < 1)
    throw Error(`Insufficient sealed ${sizeName(b.source)} bottles for pouring.`);
  b.sealed[key] -= 1;
  day.opened[key] += 1;
  b.openedInfo = { ...b.openedInfo, [key]: { at: time, by } };
  day.physicalPegs = pegs ?? null;
  day.physicalSize = pegs === undefined ? null : b.source;
  b.open = { size: b.source, remaining };
  b.opened = { ...b.opened, [String(b.source)]: remaining };
}
export function pour(b: BottleStock, amount: number, time: number, by = "system") {
  if (amount <= 0) return; // A served peg cannot be returned to a sealed bottle.
  dailyStock(b, time);
  while (amount > 0) {
    if (remainingFor(b, b.source) <= 0) {
      const chosen = pouringSizes.find((s) => s === b.source) ?? 2000;
      const other = pourOrder.find((s) => remainingFor(b, s) > 0);
      const unused = b.open?.size !== chosen && b.opened?.[String(chosen)] === undefined;
      if (other) chooseSource(b, other);
      else {
        if (!(unused && b.sealed[String(chosen) as keyof BottleCounts] > 0)) {
          if (b.sealed["2000"] < 1)
            throw Error("Insufficient open stock. Use Open Bottle to open a new sealed bottle.");
          chooseSource(b, 2000);
        }
        openBottle(b, time, undefined, by);
      }
    } else if (b.open?.size !== b.source) chooseSource(b, b.source);
    const used = Math.min(amount, b.open!.remaining);
    b.open!.remaining = Math.round((b.open!.remaining - used) * 100) / 100;
    amount = Math.round((amount - used) * 100) / 100;
    b.opened = { ...b.opened, [String(b.open!.size)]: b.open!.remaining };
  }
}
export function sellBottle(b: BottleStock, size: number, qty: number, time: number) {
  if ((size === 375 || size === 1000) && qty < 0) {
    // Voiding an old sale of a retired size: record the return for Admin to recount.
    const legacy = (b.legacy ??= { "375": 0, "1000": 0, openMl: 0 });
    legacy[size === 375 ? "375" : "1000"] -= qty;
    return;
  }
  if (!bottleSizes.includes(size as BottleSize) || !Number.isInteger(qty))
    throw Error("Sealed bottles must be sold as whole bottles of a supported size.");
  const key = String(size) as keyof BottleCounts;
  const day = dailyStock(b, time);
  if (b.sealed[key] < qty) throw Error(`Insufficient sealed ${sizeName(size)} bottles.`);
  b.sealed[key] -= qty;
  if (qty >= 0) day.sold[key] += qty;
  else {
    const returnedToday = Math.min(-qty, day.sold[key]);
    day.sold[key] -= returnedToday;
    day.adjustments[key] += -qty - returnedToday;
  }
}
export const sealedSummary = (b: BottleStock) =>
  bottleSizes
    .map((size) => `${sizeName(size)}: ${b.sealed[String(size) as keyof BottleCounts]} btl`)
    .join(" | ");
