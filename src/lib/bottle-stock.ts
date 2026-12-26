import { z } from "zod";

export const bottleSizes = [90, 180, 375, 750, 1000, 2000] as const;
export type BottleSize = (typeof bottleSizes)[number];
export const sizeName = (size: number) => (size >= 1000 ? `${size / 1000}L` : `${size}ml`);
const count = z.number().int().min(0).max(1000000);
export const countsSchema = z.object({
  "90": count,
  "180": count,
  "375": count,
  "750": count,
  "1000": count,
  "2000": count,
});
export type BottleCounts = z.infer<typeof countsSchema>;
export const emptyCounts = (): BottleCounts => ({
  "90": 0,
  "180": 0,
  "375": 0,
  "750": 0,
  "1000": 0,
  "2000": 0,
});
export const bottleSchema = z.object({
  sealed: countsSchema,
  source: z.union([z.literal(1000), z.literal(2000)]),
  display: z.enum(["pegs", "levels"]),
  open: z
    .object({
      size: z.union([z.literal(1000), z.literal(2000)]),
      remaining: z.number().finite().min(0).max(2000),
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
        "375": z.number(),
        "750": z.number(),
        "1000": z.number(),
        "2000": z.number(),
      }),
      openingOpen: z.string(),
      physicalPegs: z.number().finite().min(0).nullable(),
      physicalSize: z.union([z.literal(1000), z.literal(2000)]).nullable(),
    })
    .optional(),
});
export type BottleStock = z.infer<typeof bottleSchema>;
export const newBottleStock = (): BottleStock => ({
  sealed: emptyCounts(),
  source: 2000,
  display: "pegs",
  open: null,
});
export const stockDay = (time: number) =>
  new Date(time).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
export function openSummary(b: BottleStock, display = b.display) {
  if (!b.open) return "No open bottle";
  const fraction = b.open.remaining / b.open.size;
  const level =
    fraction === 0 ? "Empty" : fraction > 0.75 ? "Full" : fraction > 0.25 ? "Half" : "Quarter";
  return `Open ${sizeName(b.open.size)}: ${fraction > 0 ? 1 : 0} btl (${display === "levels" ? level : `approx. ${Math.floor(b.open.remaining / 60)} pegs of 60ml left`})`;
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
export function openBottle(b: BottleStock, time: number) {
  if (b.open && b.open.remaining > 0)
    throw Error("Finish the current open bottle before opening another.");
  const day = dailyStock(b, time);
  const key = String(b.source) as keyof BottleCounts;
  if (b.sealed[key] < 1)
    throw Error(`Insufficient sealed ${sizeName(b.source)} bottles for pouring.`);
  b.sealed[key] -= 1;
  day.opened[key] += 1;
  day.physicalPegs = null;
  day.physicalSize = null;
  b.open = { size: b.source, remaining: b.source };
}
export function pour(b: BottleStock, amount: number, time: number) {
  if (amount <= 0) return; // A served peg cannot be returned to a sealed bottle.
  dailyStock(b, time);
  while (amount > 0) {
    if (!b.open || b.open.remaining === 0) openBottle(b, time);
    const used = Math.min(amount, b.open!.remaining);
    b.open!.remaining = Math.round((b.open!.remaining - used) * 100) / 100;
    amount = Math.round((amount - used) * 100) / 100;
  }
  // Replenish immediately on exhaustion if another source bottle is available.
  if (b.open?.remaining === 0 && b.sealed[String(b.source) as keyof BottleCounts] > 0)
    openBottle(b, time);
}
export function sellBottle(b: BottleStock, size: number, qty: number, time: number) {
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
