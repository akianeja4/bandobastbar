import { z } from "zod";
import { totals, round, type Line } from "./pos";

export const memberSchema = z
  .object({
    id: z.string().min(1).max(80),
    number: z.string().trim().min(1).max(40),
    name: z.string().trim().min(1).max(100),
    kind: z.enum(["percentage", "flat", "rates"]),
    value: z.number().finite().min(0).max(1000000),
    rates: z
      .array(
        z.object({
          itemId: z.string().min(1),
          unit: z.string().min(1).max(30),
          price: z.number().finite().min(0).max(1000000),
        }),
      )
      .max(100),
  })
  .refine((m) => m.kind !== "percentage" || m.value <= 100, {
    message: "Percentage discount must be between 0 and 100.",
  });
export type Member = z.infer<typeof memberSchema>;
export type BillMember = Member & { remainingFlat?: number };
export type MemberReportRow = {
  member_number: string;
  member_name: string;
  bills: number;
  total: number;
  discount: number;
};
export function localMemberReport(sales: import("./pos").Sale[], time: number): MemberReportRow[] {
  const day = new Date(time).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const rows = new Map<string, MemberReportRow>();
  for (const sale of sales) {
    if (
      !sale.member ||
      new Date(sale.time).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) !== day
    )
      continue;
    const key = JSON.stringify([sale.member.number, sale.member.name]);
    const row = rows.get(key) ?? {
      member_number: sale.member.number,
      member_name: sale.member.name,
      bills: 0,
      total: 0,
      discount: 0,
    };
    row.bills++;
    row.total = round(row.total + sale.total);
    row.discount = round(row.discount + (sale.memberDiscount ?? 0));
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => a.member_number.localeCompare(b.member_number));
}
export function memberLinePrice(line: Line, member?: BillMember | undefined) {
  return member?.kind === "rates"
    ? (member.rates.find((r) => r.itemId === line.itemId && r.unit === line.unit)?.price ??
        line.price)
    : line.price;
}
export function memberBill(
  lines: Line[],
  discount = 0,
  member?: BillMember | undefined,
  wholeLines = lines,
) {
  if (!member) return { ...totals(lines, discount), memberDiscount: 0, flatUsed: 0 };
  const rated = lines.map((line) => ({ ...line, price: memberLinePrice(line, member) }));
  const subtotal = round(lines.reduce((sum, line) => sum + line.price * line.qty, 0));
  const wholeSubtotal = wholeLines.reduce((sum, line) => sum + line.price * line.qty, 0);
  const flatUsed =
    member.kind === "flat"
      ? round(
          Math.min(
            subtotal,
            (member.remainingFlat ?? member.value) *
              (wholeSubtotal > 0 ? subtotal / wholeSubtotal : 0),
          ),
        )
      : 0;
  const memberOnly = totals(rated, member.kind === "percentage" ? member.value : 0, flatUsed);
  const manualFactor = 1 - Math.min(100, Math.max(0, discount)) / 100;
  const combinedPercentage =
    (1 - (member.kind === "percentage" ? 1 - member.value / 100 : 1) * manualFactor) * 100;
  const result = totals(rated, combinedPercentage, flatUsed * manualFactor);
  const savings = round(subtotal - result.subtotal + result.discount);
  const memberDiscount = round(subtotal - memberOnly.subtotal + memberOnly.discount);
  return { ...result, subtotal, discount: savings, memberDiscount, flatUsed };
}
export function memberBenefit(member: Member) {
  return member.kind === "percentage"
    ? `${member.value}% discount`
    : member.kind === "flat"
      ? `₹${member.value} off per bill`
      : `${member.rates.length} special member rate${member.rates.length === 1 ? "" : "s"}`;
}
