import { useState } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { money, download, csv } from "@/lib/pos";
import {
  sampleSales as s,
  sampleExpected,
  sampleStock,
  samplePegs,
  sampleAudit,
  sampleRows,
} from "@/lib/sample-eod";
export function SampleEOD({ onClose }: { onClose: () => void }) {
  const [paper, setPaper] = useState("A4");
  const print = () => {
    document.body.dataset["samplePrint"] = paper;
    const style = document.createElement("style");
    style.textContent =
      "@media print { @page { size: " +
      (paper === "A4" ? "A4" : "80mm 297mm") +
      "; margin: " +
      (paper === "A4" ? "12mm" : "3mm") +
      "; } }";
    document.head.append(style);
    window.print();
    style.remove();
    delete document.body.dataset["samplePrint"];
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="pos-dialog sample-eod-dialog">
        <DialogTitle>Preview Sample EOD Report (Demo)</DialogTitle>
        <DialogDescription>
          Read-only illustration. Nothing here changes live sales, menu or stock.
        </DialogDescription>
        <div className="sample-controls">
          <label>
            Paper size{" "}
            <select
              aria-label="Sample paper size"
              value={paper}
              onChange={(e) => setPaper(e.target.value)}
            >
              <option>A4</option>
              <option>80mm</option>
            </select>
          </label>
          <button className="btn primary" onClick={print}>
            Print sample report
          </button>
          <button
            className="btn"
            onClick={() => download(csv(sampleRows()), "bandobast-SAMPLE-eod.csv")}
          >
            Download sample CSV
          </button>
          <button className="btn" onClick={onClose}>
            Close preview
          </button>
        </div>
        <article className="sample-eod-report">
          <div className="sample-banner">SAMPLE PREVIEW — NOT SAVED TO DATABASE</div>
          <header>
            <h2>Bandobast Bar & Restaurant</h2>
            <p>END-OF-DAY Z-REPORT · SAMPLE</p>
            <p>26 Dec 2026 · Evening shift 17:00–23:30 IST · Counter 1</p>
            <p>Cashier: Rohit Sharma · Manager: Neha Patil (fictional sign-offs)</p>
          </header>
          <section>
            <h3>Sales summary</h3>
            <dl>
              {[
                ["Gross sales", s.gross],
                ["Food & mixers", s.food],
                ["Liquor", s.liquor],
                ["Discounts", -s.discounts],
                ["GST · food/mixers (illustrative)", s.gst],
                ["VAT · liquor (illustrative); exempt sales ₹0", s.vat],
                ["Net payable · after discount + tax", s.net],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{money(Number(v))}</dd>
                </div>
              ))}
            </dl>
            <small>
              Illustrative tax amounts only. Confirm applicable Maharashtra treatment before live
              service.
            </small>
          </section>
          <section>
            <h3>Payments & cash drawer</h3>
            <p>GOBBLER GS-406A · 6-bill / 4-coin drawer</p>
            <dl>
              {[
                ["Opening float", s.float],
                ["Cash sales", s.cash],
                ["UPI", s.upi],
                ["Card", s.card],
                ["Credit / Khata", s.credit],
                ["Paid out · Ice & Lime vendor", s.paidOut],
                ["Expected drawer cash", sampleExpected],
                ["Actual counted cash", s.actual],
                ["Variance · short", s.actual - sampleExpected],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{money(Number(v))}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section>
            <h3>Bottle-wise liquor movement</h3>
            <div className="sample-table-wrap">
              <table>
                <thead>
                  <tr>
                    {["Item", "Size", "Opening", "Sold", "Opened for Pegs", "Closing Sealed"].map(
                      (h) => (
                        <th key={h}>{h}</th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {sampleStock.map((r) => (
                    <tr key={r.item + r.size}>
                      <td>{r.item}</td>
                      <td>{r.size}</td>
                      <td>{r.opening}</td>
                      <td>{r.sold}</td>
                      <td>{r.opened}</td>
                      <td>{r.closing}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <small>
              Whole bottle/can counts; beer sizes are separate from liquor bottle sizes.
            </small>
          </section>
          <section>
            <h3>1L / 2L open pouring bottles</h3>
            {samplePegs.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </section>
          <section>
            <h3>Counter access & void audit · sample</h3>
            {sampleAudit.map((r) => (
              <p key={r[0]}>{r.join(" · ")}</p>
            ))}
            <p>
              PIN values are never printed. Manager approvals use personal passwords, not PIN-only
              access.
            </p>
          </section>
          <footer>
            All names, sales, stock counts and sign-offs in this report are fictional. SAMPLE ONLY.
          </footer>
        </article>
      </DialogContent>
    </Dialog>
  );
}
