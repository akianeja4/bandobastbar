import { useState } from "react";
import {
  bottleSizes,
  defaultSource,
  migrateBottles,
  stockDay,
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
    const b = migrateBottles(structuredClone(item.bottles));
    if (b.legacy)
      rows.push([
        item.name,
        stockDay(time),
        "Retired sizes (recount and clear)",
        ...bottleSizes.map(() => ""),
        `375ml: ${b.legacy["375"]} btl; 1L: ${b.legacy["1000"]} btl; open 1L: ${b.legacy.openMl}ml`,
      ]);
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

export function OpenBottleButton({
  item,
  busy,
  onOpen,
}: {
  item: Item;
  busy: boolean;
  onOpen: (id: string, source: PouringSize) => void;
}) {
  const b = item.bottles!;
  const [picked, setPicked] = useState<PouringSize | null>(null);
  const fallback: PouringSize = b.sealed["2000"] > 0 ? 2000 : 750;
  const source = picked ?? fallback;
  const sealed = b.sealed[String(source) as keyof BottleCounts] ?? 0;
  const open = remainingFor(b, source);
  return (
    <div className="open-bottle-form">
      <label className="field">
        <span>Source bottle</span>
        <select
          aria-label={`${item.name} source bottle`}
          value={source}
          onChange={(e) => setPicked(Number(e.target.value) as PouringSize)}
        >
          {pouringSizes.map((size) => (
            <option key={size} value={size}>
              {sizeName(size)}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="btn"
        disabled={busy || open >= 60 || sealed < 1}
        onClick={() => onOpen(item.id, source)}
      >
        Open Bottle
      </button>
      <small>
        {open > 0
          ? `A ${sizeName(source)} is already open (${open}ml left).`
          : `${sealed} sealed available.`}
      </small>
    </div>
  );
}
function EditOpen({
  label,
  ml,
  busy,
  onSave,
}: {
  label: string;
  ml: number;
  busy: boolean;
  onSave: (ml: number, reason: string) => void;
}) {
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  return (
    <details>
      <summary>Edit quantity</summary>
      <label className="field">
        <span>Remaining ml (0 closes the bottle)</span>
        <input
          type="number"
          min={0}
          aria-label={`${label} remaining ml`}
          placeholder={String(ml)}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      <label className="field">
        <span>Reason</span>
        <input
          aria-label={`${label} edit reason`}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <button
        type="button"
        className="btn"
        disabled={busy || value === "" || Number(value) < 0 || reason.trim().length < 3}
        onClick={() => {
          onSave(Number(value), reason.trim());
          setValue("");
          setReason("");
        }}
      >
        Save quantity
      </button>
    </details>
  );
}
function OpenList({
  item,
  busy,
  onEdit,
}: {
  item: Item;
  busy: boolean;
  onEdit?: ((id: string, source: PouringSize, ml: number, reason: string) => void) | undefined;
}) {
  const b = item.bottles!;
  return (
    <ul>
      {pouringSizes
        .filter((size) => remainingFor(b, size) > 0)
        .map((size) => {
          const info = b.openedInfo?.[String(size)];
          return (
            <li key={size}>
              {sizeName(size)}: {remainingFor(b, size)}ml left
              {info &&
                ` · opened ${new Date(info.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} by ${info.by}`}
              {onEdit && (
                <EditOpen
                  label={`${item.name} ${sizeName(size)}`}
                  ml={remainingFor(b, size)}
                  busy={busy}
                  onSave={(ml, reason) => onEdit(item.id, size, ml, reason)}
                />
              )}
            </li>
          );
        })}
    </ul>
  );
}
function Legacy({
  item,
  busy,
  onClear,
}: {
  item: Item;
  busy: boolean;
  onClear?: ((id: string) => void) | undefined;
}) {
  const old = migrateBottles(structuredClone(item.bottles!)).legacy;
  if (!old) return null;
  return (
    <p className="warning">
      Retired sizes on record: 375ml {old["375"]} btl, 1L {old["1000"]} btl, open 1L {old.openMl}ml.
      {onClear && (
        <button type="button" className="text-btn" disabled={busy} onClick={() => onClear(item.id)}>
          Clear after recounting
        </button>
      )}
    </p>
  );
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
  const [source, setSource] = useState<PouringSize>(defaultSource(b));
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
      <OpenBottleButton item={item} busy={busy} onOpen={onOpen} />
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
  onClear,
  onEditOpen,
}: {
  onClear?: (id: string) => void;
  onEditOpen?: (id: string, source: PouringSize, ml: number, reason: string) => void;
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
                  <OpenList item={item} busy={busy} onEdit={isAdmin ? onEditOpen : undefined} />
                  <Legacy item={item} onClear={isAdmin ? onClear : undefined} busy={busy} />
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
