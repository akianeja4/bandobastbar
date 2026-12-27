import { useState } from "react";
import {
  bottleSizes,
  dailyStock,
  openSummary,
  sealedSummary,
  sizeName,
  type BottleCounts,
  type BottleSize,
  type PouringSize,
  remainingFor,
  pouringSizes,
} from "@/lib/bottle-stock";
import type { Item } from "@/lib/pos";

export function bottleSheetRows(items: Item[], time: number): (string | number)[][] {
  const rows: (string | number)[][] = [
    ["Item", "Day", "Movement", ...bottleSizes.map(sizeName), "Open bottle / physical check"],
  ];
  for (const item of items) {
    if (item.unit !== "ml") {
      rows.push([
        item.name,
        "",
        `Opening ${item.opening} ${item.unit}; Closing ${item.stock} ${item.unit}`,
        ...bottleSizes.map(() => ""),
        "",
      ]);
      continue;
    }
    if (!item.bottles) {
      rows.push([
        item.name,
        "",
        "Bottle counts need configuration",
        ...bottleSizes.map(() => ""),
        "",
      ]);
      continue;
    }
    const b = structuredClone(item.bottles);
    const d = dailyStock(b, time);
    for (const [label, counts] of [
      ["Opening bottles", d.opening],
      ["Sold bottles", d.sold],
      ["Newly opened for pegs", d.opened],
      ["Stock adjustments", d.adjustments],
      ["Closing sealed bottles", b.sealed],
    ] as const)
      rows.push([
        item.name,
        d.day,
        label,
        ...bottleSizes.map((size) => counts[String(size) as keyof BottleCounts]),
        label === "Opening bottles"
          ? d.openingOpen
          : label === "Closing sealed bottles"
            ? openSummary(b, "pegs")
            : "",
      ]);
    rows.push([
      item.name,
      d.day,
      "Physical open-bottle check",
      ...bottleSizes.map(() => ""),
      d.physicalPegs === null
        ? "Not checked"
        : `${sizeName(d.physicalSize ?? b.source)}: ${d.physicalPegs} pegs of 30ml`,
    ]);
  }
  return rows;
}

function BottleActions({
  item,
  busy,
  onOpen,
  onCheck,
}: {
  item: Item;
  busy: boolean;
  onOpen: (id: string, source: PouringSize) => void;
  onCheck: (id: string, pegs: number, source?: BottleSize) => void;
}) {
  const b = item.bottles!;
  const [source, setSource] = useState<PouringSize>(b.source === 375 ? 2000 : b.source);
  const [pegs, setPegs] = useState("");
  return (
    <div className="form-grid">
      <div className="modifier-options" aria-label={`${item.name} pouring source`}>
        {pouringSizes.map((size) => (
          <button
            key={size}
            className={source === size ? "active" : ""}
            onClick={() => setSource(size)}
            aria-pressed={source === size}
          >
            {sizeName(size)} pouring source
          </button>
        ))}
      </div>
      <button
        className="btn"
        disabled={
          busy || remainingFor(b, source) > 0 || b.sealed[String(source) as keyof BottleCounts] < 1
        }
        onClick={() => onOpen(item.id, source)}
      >
        Open New Bottle · {item.name}
      </button>
      {remainingFor(b, source) > 0 && (
        <div className="form-two">
          <label className="field">
            <span>{item.name} physical check — pegs of 30ml</span>
            <input
              type="number"
              min="0"
              step="0.5"
              value={pegs}
              onChange={(e) => setPegs(e.target.value)}
            />
          </label>
          <button
            className="btn"
            disabled={
              busy ||
              pegs === "" ||
              !Number.isFinite(Number(pegs)) ||
              Number(pegs) < 0 ||
              Number(pegs) * 30 > source
            }
            onClick={() => onCheck(item.id, Number(pegs), source)}
          >
            Save physical check · {item.name}
          </button>
        </div>
      )}
    </div>
  );
}

export function BottleInventory({
  items,
  isAdmin,
  busy,
  onOpen,
  onCheck,
}: {
  items: Item[];
  isAdmin: boolean;
  busy: boolean;
  onOpen: (id: string, source: PouringSize) => void;
  onCheck: (id: string, pegs: number, source?: BottleSize) => void;
}) {
  const liquor = items.filter((i) => i.unit === "ml");
  const rows = bottleSheetRows(liquor, Date.now());
  return (
    <section
      aria-label="Bottle-wise daily stock sheet"
      className="data-card"
      style={{ padding: 20, marginTop: 20 }}
    >
      <h2>Daily Bottle Stock Sheet</h2>
      <p>
        Whole sealed bottles by size. Staff choose the source bottle for each poured order. Open
        balances stay separate by size; no replacement bottle opens automatically on exhaustion.
      </p>
      {!liquor.length ? (
        <p>No liquor brands configured yet.</p>
      ) : (
        <>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", minWidth: 860, textAlign: "left" }}>
              <thead>
                <tr>
                  {rows[0]!.map((cell, n) => (
                    <th key={n} style={{ padding: 10 }}>
                      {cell}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(1).map((row, n) => (
                  <tr key={n}>
                    {row.map((cell, k) => (
                      <td key={k} style={{ padding: 10 }}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            Physical checks record measured pegs separately from calculated stock. Half pegs are
            allowed for a 15ml remainder.
          </p>
          {liquor.map((item) => (
            <div key={item.id} style={{ marginTop: 20 }}>
              <h3>{item.name}</h3>
              {item.bottles ? (
                <>
                  <p>{sealedSummary(item.bottles)}</p>
                  <p>{openSummary(item.bottles)}</p>
                  {isAdmin && (
                    <BottleActions item={item} busy={busy} onOpen={onOpen} onCheck={onCheck} />
                  )}
                </>
              ) : (
                <p>
                  Admin must enter bottle counts; legacy volume is not converted into guessed
                  bottles.
                </p>
              )}
            </div>
          ))}
        </>
      )}
    </section>
  );
}
