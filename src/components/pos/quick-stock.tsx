import { OpenBottleButton } from "./bottle-inventory";
import { useState } from "react";
import { Search, Minus, Plus, Check, LockKeyhole } from "lucide-react";
import {
  bottleSizes,
  sizeName,
  openSummary,
  pouringSizes,
  remainingFor,
  type BottleCounts,
  type PouringSize,
} from "@/lib/bottle-stock";
import type { Item } from "@/lib/pos";
import type { Command } from "@/lib/register-model";

type Change = Extract<Command, { type: "stockCounts" }>["changes"][number];
type Draft = { before: BottleCounts | number; values: Record<string, string> };
const keyFor = (size: number) => String(size) as keyof BottleCounts;

function OpenBottleEntry({
  item,
  busy,
  onOpen,
}: {
  item: Item;
  busy: boolean;
  onOpen: (id: string, source: PouringSize, pegs: number) => Promise<unknown>;
}) {
  const b = item.bottles!;
  const [source, setSource] = useState<PouringSize>(b.sealed["2000"] > 0 ? 2000 : 750);
  const [pegs, setPegs] = useState("");
  const [error, setError] = useState("");
  const amount = Number(pegs);
  const current = remainingFor(b, source);
  const sealed = b.sealed[keyFor(source)];
  const valid =
    pegs.trim() !== "" && Number.isFinite(amount) && amount > 0 && amount * 30 <= source;
  async function add() {
    if (!valid || current > 0 || sealed < 1) return;
    setError("");
    try {
      await onOpen(item.id, source, amount);
      setPegs("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "The open bottle was not saved.");
    }
  }
  return (
    <details className="open-bottle-entry">
      <summary>Add open bottle with remaining pegs</summary>
      <p>
        Move one sealed bottle into open stock and enter what is actually left. Pegs are measured as
        30ml; half pegs are allowed.
      </p>
      <div className="modifier-options" aria-label={`${item.name} open bottle size`}>
        {pouringSizes.map((size) => (
          <button
            type="button"
            key={size}
            className={source === size ? "active" : ""}
            aria-pressed={source === size}
            onClick={() => {
              setSource(size);
              setError("");
            }}
          >
            {sizeName(size)}
          </button>
        ))}
      </div>
      <div className="open-bottle-form">
        <label className="field">
          <span>Remaining pegs of 30ml</span>
          <input
            aria-label={`${item.name} remaining pegs`}
            type="number"
            inputMode="decimal"
            min="0.5"
            max={source / 30}
            step="0.5"
            value={pegs}
            disabled={busy}
            onChange={(e) => {
              setPegs(e.target.value);
              setError("");
            }}
          />
        </label>
        <button
          type="button"
          className="btn primary"
          disabled={busy || !valid || current > 0 || sealed < 1}
          onClick={() => void add()}
        >
          Add open bottle
        </button>
      </div>
      <small className="open-bottle-status">
        {sealed} sealed {sizeName(source)} bottle{sealed === 1 ? "" : "s"} available.
        {current > 0 ? ` An open ${sizeName(source)} bottle already has ${current}ml left.` : ""}
      </small>
      {current > 0 && (
        <p className="warning">
          Finish or physically check the existing {sizeName(source)} bottle before adding another of
          this size.
        </p>
      )}
      {sealed < 1 && <p className="warning">No sealed {sizeName(source)} bottle is available.</p>}
      {error && (
        <p className="warning" role="alert">
          {error} Your entry has been kept.
        </p>
      )}
    </details>
  );
}

export function QuickStock({
  items,
  isAdmin,
  busy,
  online,
  search,
  onSearch,
  onSave,
  onOpen,
  onOpenFull,
  onEdit,
}: {
  items: Item[];
  isAdmin: boolean;
  busy: boolean;
  online: boolean;
  search: string;
  onSearch: (value: string) => void;
  onSave: (changes: Change[]) => Promise<unknown>;
  onOpen: (id: string, source: PouringSize, pegs: number) => Promise<unknown>;
  onOpenFull: (id: string, source: PouringSize) => void;
  onEdit: (item: Item) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [error, setError] = useState("");
  const visible = items.filter((i) =>
    `${i.name} ${i.category}`.toLowerCase().includes(search.toLowerCase().trim()),
  );
  const valueFor = (item: Item, key: string) =>
    drafts[item.id]?.values[key] ??
    String(key === "units" ? item.stock : (item.bottles?.sealed[key as keyof BottleCounts] ?? 0));
  function edit(item: Item, key: string, value: string) {
    setError("");
    setDrafts((old) => {
      const draft = old[item.id] ?? {
        before: item.bottles ? { ...item.bottles.sealed } : item.stock,
        values: item.bottles
          ? Object.fromEntries(
              bottleSizes.map((size) => [String(size), String(item.bottles!.sealed[keyFor(size)])]),
            )
          : { units: String(item.stock) },
      };
      return { ...old, [item.id]: { ...draft, values: { ...draft.values, [key]: value } } };
    });
  }
  const dirty = Object.entries(drafts).filter(([, draft]) =>
    Object.entries(draft.values).some(
      ([key, value]) =>
        value === "" ||
        Number(value) !==
          (typeof draft.before === "number"
            ? draft.before
            : draft.before[key as keyof BottleCounts]),
    ),
  );
  const valid = dirty.every(([, d]) =>
    Object.values(d.values).every(
      (v) =>
        v.trim() !== "" &&
        Number.isFinite(Number(v)) &&
        Number(v) >= 0 &&
        (typeof d.before === "number" || (Number.isInteger(Number(v)) && Number(v) <= 1000000)),
    ),
  );
  async function save() {
    if (!isAdmin || !valid || !dirty.length) return;
    const changes: Change[] = dirty.map(([id, d]) =>
      typeof d.before === "number"
        ? { kind: "units", id, before: d.before, stock: Number(d.values["units"]) }
        : {
            kind: "bottles",
            id,
            before: d.before,
            sealed: Object.fromEntries(
              bottleSizes.map((size) => [String(size), Number(d.values[String(size)])]),
            ) as BottleCounts,
          },
    );
    setError("");
    try {
      await onSave(changes);
      setDrafts({});
    } catch (e) {
      setError(e instanceof Error ? e.message : "Stock was not saved. Your edits are still here.");
    }
  }
  function counter(item: Item, key: string, label: string) {
    const value = valueFor(item, key);
    const changed =
      drafts[item.id] &&
      (value === "" ||
        Number(value) !==
          (typeof drafts[item.id]!.before === "number"
            ? drafts[item.id]!.before
            : (drafts[item.id]!.before as BottleCounts)[key as keyof BottleCounts]));
    return (
      <div className={"stock-size" + (changed ? " stock-size-changed" : "")} key={key}>
        <label htmlFor={`stock-${item.id}-${key}`}>
          {label}
          <small>{key === "units" ? "units" : "sealed btl"}</small>
        </label>
        {isAdmin ? (
          <div className="stock-stepper">
            <button
              type="button"
              aria-label={`Decrease ${item.name} ${label}`}
              disabled={busy || Number(value) <= 0}
              onClick={() => edit(item, key, String(Math.max(0, Number(value || 0) - 1)))}
            >
              <Minus size={16} />
            </button>
            <input
              id={`stock-${item.id}-${key}`}
              aria-label={`${item.name} ${label} stock`}
              type="number"
              inputMode={key === "units" ? "decimal" : "numeric"}
              min="0"
              max={key === "units" ? undefined : 1000000}
              step={key === "units" ? "any" : 1}
              disabled={busy}
              value={value}
              onChange={(e) => edit(item, key, e.target.value)}
            />
            <button
              type="button"
              aria-label={`Increase ${item.name} ${label}`}
              disabled={busy || (key !== "units" && Number(value) >= 1000000)}
              onClick={() => edit(item, key, String(Number(value || 0) + 1))}
            >
              <Plus size={16} />
            </button>
          </div>
        ) : (
          <strong>{value}</strong>
        )}
      </div>
    );
  }
  return (
    <section className="quick-stock" aria-label="Quick stock editor">
      <div className="stock-toolbar">
        <label className="stock-search">
          <Search size={18} />
          <input
            aria-label="Search stock"
            placeholder="Search item or category…"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
          />
        </label>
        <span>
          {visible.length} of {items.length} items
        </span>
      </div>
      <p className="stock-help">
        Update the counts on your shelf. Sealed bottles only—open pouring balances stay unchanged.
      </p>
      {isAdmin && (
        <div className="stock-savebar">
          <div aria-live="polite">
            <b>
              {dirty.length
                ? `${dirty.length} item${dirty.length === 1 ? "" : "s"} changed`
                : "No unsaved changes"}
            </b>
            <small>
              {online
                ? "Save all edits together. Every adjustment is recorded under your name."
                : "Connect to the internet to save stock changes; offline editing is disabled."}
            </small>
          </div>
          <div className="stock-save-actions">
            <button
              className="btn"
              disabled={busy || !Object.keys(drafts).length}
              onClick={() => {
                setDrafts({});
                setError("");
              }}
            >
              Discard edits
            </button>
            <button
              className="btn primary"
              disabled={busy || !dirty.length || !valid}
              onClick={() => void save()}
            >
              <Check size={16} />
              {busy ? "Saving…" : "Save Changes"}
            </button>
          </div>
        </div>
      )}
      {!valid && (
        <p className="warning" role="alert">
          Enter non-negative counts. Sealed bottles must be whole numbers, up to 1,000,000.
        </p>
      )}
      {error && (
        <p className="warning" role="alert">
          {error} Your edits have been kept.
        </p>
      )}
      {!visible.length && (
        <p className="empty-text">
          {items.length
            ? "No matching items. Try another name or category."
            : "No menu items yet. Add your real items in Menu & prices."}
        </p>
      )}
      {visible.map((item) => (
        <article className="stock-item" key={item.id} aria-label={`${item.name} stock`}>
          <div className="stock-item-heading">
            <div>
              <h3>{item.name}</h3>
              <small>{item.category}</small>
            </div>
            {isAdmin ? (
              <button className="text-btn" disabled={busy} onClick={() => onEdit(item)}>
                Menu & prices
              </button>
            ) : (
              <LockKeyhole size={16} aria-label="Admin editing only" />
            )}
          </div>
          {item.unit === "ml" && !item.bottles ? (
            <p className="stock-help">
              Bottle counts need configuration.{" "}
              {isAdmin
                ? "Use Menu & prices to enter the initial bottle counts."
                : "Ask Admin to configure bottle counts."}
            </p>
          ) : (
            <div className="stock-size-grid">
              {item.unit === "ml"
                ? bottleSizes.map((size) => counter(item, String(size), sizeName(size)))
                : counter(item, "units", item.unit)}
            </div>
          )}
          {item.bottles && <p className="stock-open-balance">{openSummary(item.bottles)}</p>}
          {isAdmin && item.bottles && (
            <>
              <OpenBottleButton item={item} busy={busy} onOpen={onOpenFull} />
              <OpenBottleEntry item={item} busy={busy} onOpen={onOpen} />
            </>
          )}
        </article>
      ))}
    </section>
  );
}
