import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { money, type Item, type Sale } from "@/lib/pos";
import {
  bottleSizes,
  emptyCounts,
  openSummary,
  sizeName,
  type BottleCounts,
} from "@/lib/bottle-stock";
import type { Register } from "@/lib/register-model";

const istDay = (time: number) =>
  new Date(time).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

function Amounts({ rows }: { rows: [string, number][] }) {
  return (
    <dl>
      {rows.map(([label, value], index) => (
        <div key={index}>
          <dt>{label}</dt>
          <dd>{money(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function DailyZReport({
  day,
  sales,
  items,
  register,
  name,
  float,
  onClose,
}: {
  day: string;
  sales: Sale[];
  items: Item[];
  register: Register;
  name: string;
  float: number;
  onClose: () => void;
}) {
  const sum = (values: number[]) => Math.round(values.reduce((a, b) => a + b, 0) * 100) / 100;
  const lines = sales.flatMap((s) => s.lines);
  const gross = (kind: "food" | "drink") =>
    sum(lines.filter((l) => l.kind === kind).map((l) => l.qty * l.price));
  const paid = (method: string) =>
    sum(sales.flatMap((s) => s.payments.filter((p) => p.method === method).map((p) => p.amount)));
  const methods = [
    ...new Set([
      "Cash",
      "UPI",
      "Card",
      "Credit",
      ...sales.flatMap((s) => s.payments.map((p) => p.method)),
    ]),
  ];
  const entries = register.cash.filter((c) => istDay(c.time) === day);
  const closes = register.closes.filter((c) => istDay(c.time) === day);
  const close = closes[closes.length - 1];
  const today = day === istDay(Date.now());
  const liquor = items.filter((i) => i.bottles);
  const stock = liquor.flatMap((item) => {
    const b = item.bottles!;
    const d =
      b.daily?.day === day
        ? b.daily
        : {
            opening: b.sealed,
            sold: emptyCounts(),
            opened: emptyCounts(),
            adjustments: emptyCounts(),
          };
    return bottleSizes
      .map((size) => {
        const key = String(size) as keyof BottleCounts;
        return {
          key: item.id + key,
          cells: [
            item.name,
            sizeName(size),
            d.opening[key],
            d.sold[key],
            d.opened[key],
            d.adjustments[key],
            b.sealed[key],
          ],
        };
      })
      .filter((row) => row.cells.slice(2).some((n) => n !== 0));
  });
  const print = () => {
    document.body.dataset["samplePrint"] = "A4";
    const style = document.createElement("style");
    style.textContent = "@media print { @page { size: A4; margin: 12mm; } }";
    document.head.append(style);
    window.print();
    style.remove();
    delete document.body.dataset["samplePrint"];
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="pos-dialog sample-eod-dialog">
        <DialogTitle>Daily sales report</DialogTitle>
        <DialogDescription>
          Tap Save as PDF, then choose “Save as PDF” as the printer.
        </DialogDescription>
        <div className="sample-controls">
          <button type="button" className="btn primary" onClick={print}>
            Save as PDF / Print
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
        <article className="sample-eod-report">
          <header>
            <h2>{name}</h2>
            <p>END-OF-DAY Z-REPORT</p>
            <p>
              {day} · IST · {sales.length} bills
            </p>
          </header>
          <section>
            <h3>Sales summary</h3>
            <Amounts
              rows={[
                ["Gross sales", sum([gross("food"), gross("drink")])],
                ["Food", gross("food")],
                ["Drinks", gross("drink")],
                ["Discounts (incl. member)", -sum(sales.map((s) => s.discount))],
                ["Tax", sum(sales.map((s) => s.tax))],
                ["Net payable", sum(sales.map((s) => s.total))],
              ]}
            />
          </section>
          <section>
            <h3>Payments & cash drawer</h3>
            <Amounts
              rows={[
                ["Opening float (current setting)", float],
                ...methods.map((m): [string, number] => [
                  m === "Cash" ? "Cash sales" : m === "Credit" ? "Credit / Khata" : m,
                  paid(m),
                ]),
                ...entries.map((c): [string, number] => [`Cash entry · ${c.note}`, c.amount]),
                ...(close
                  ? ([
                      ["Expected drawer cash", close.expected],
                      ["Actual counted cash", close.actual],
                      ["Variance", close.actual - close.expected],
                    ] as [string, number][])
                  : []),
              ]}
            />
            {!close && <p>Cash drawer not closed for this date.</p>}
          </section>
          <section>
            <h3>Bottle-wise liquor movement</h3>
            {today ? (
              <>
                <div className="sample-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        {[
                          "Item",
                          "Size",
                          "Opening",
                          "Sold",
                          "Opened for Pegs",
                          "Adjusted",
                          "Closing Sealed",
                        ].map((h) => (
                          <th key={h}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {stock.map((row) => (
                        <tr key={row.key}>
                          {row.cells.map((cell, index) => (
                            <td key={index}>{cell}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <h3>Open pouring bottles</h3>
                {liquor
                  .filter((i) => i.bottles!.open)
                  .map((i) => (
                    <p key={i.id}>
                      {i.name}: {openSummary(i.bottles!)}
                    </p>
                  ))}
              </>
            ) : (
              <p>Bottle movement is only available for today’s report.</p>
            )}
          </section>
          <section>
            <p>Cashier: ____________________</p>
            <p>Manager: ____________________</p>
          </section>
        </article>
      </DialogContent>
    </Dialog>
  );
}
