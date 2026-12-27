import { useState } from "react";
import { Plus, Search, Users, LockKeyhole } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { memberSchema, memberBenefit, type Member } from "@/lib/membership";
import { money, type Item } from "@/lib/pos";
import type { Command } from "@/lib/register-model";

type MemberCommand = Extract<Command, { type: "saveMember" | "deleteMember" }>;
type MemberInput =
  | Omit<Extract<MemberCommand, { type: "saveMember" }>, "revision">
  | Omit<Extract<MemberCommand, { type: "deleteMember" }>, "revision">;
export function Memberships({
  members,
  items,
  isAdmin,
  busy,
  search,
  onSearch,
  onSave,
}: {
  members: Member[];
  items: Item[];
  isAdmin: boolean;
  busy: boolean;
  search: string;
  onSearch: (s: string) => void;
  onSave: (c: MemberInput) => Promise<unknown>;
}) {
  const [edit, setEdit] = useState<Member | null>(null);
  const [remove, setRemove] = useState<Member | null>(null);
  const [error, setError] = useState("");
  const options = items.flatMap((i) =>
    [
      ...new Set([
        ...i.variants.map((v) => v.label),
        ...(i.parcelVariants ?? []).map((v) => (i.unit === "ml" ? `${v.ml}ml bottle` : v.label)),
      ]),
    ].map((unit) => ({
      itemId: i.id,
      unit,
      label: `${i.name} · ${unit}`,
      key: JSON.stringify([i.id, unit]),
    })),
  );
  const found = members.filter((m) =>
    `${m.number} ${m.name}`.toLowerCase().includes(search.toLowerCase().trim()),
  );
  function change(update: Partial<Member>) {
    if (edit) setEdit({ ...edit, ...update });
  }
  async function save() {
    if (!edit || !isAdmin) return;
    const parsed = memberSchema.safeParse(edit);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the member details.");
      return;
    }
    try {
      await onSave({ type: "saveMember", member: parsed.data });
      setEdit(null);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Member could not be saved.");
    }
  }
  return (
    <section aria-label="Membership directory">
      <div className="stock-toolbar">
        <label className="stock-search">
          <Search size={18} />
          <input
            aria-label="Search members"
            placeholder="Search member number or name…"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
          />
        </label>
        {isAdmin && (
          <button
            className="btn primary"
            disabled={busy}
            onClick={() => {
              setEdit({
                id: crypto.randomUUID(),
                number: "",
                name: "",
                kind: "percentage",
                value: 0,
                rates: [],
              });
              setError("");
            }}
          >
            <Plus size={16} />
            Add member
          </button>
        )}
      </div>
      {!isAdmin && (
        <p className="warning">
          <LockKeyhole size={16} />
          Only Admins can add, edit or remove members. Staff can look up members on the bill.
        </p>
      )}
      <p className="stock-help">
        {members.length} members · Benefits combine with PIN-approved manual discounts. Prepared
        devices cache the directory for offline billing.
      </p>
      {!found.length && (
        <div className="empty-state">
          <Users size={30} />
          <h2>{members.length ? "No matching members" : "No members yet"}</h2>
          <p>
            {members.length
              ? "Try another number or name."
              : "Add real members and their benefits. No sample records are added."}
          </p>
        </div>
      )}
      {found.map((m) => (
        <article className="stock-item" key={m.id} aria-label={`Member ${m.number}`}>
          <div className="stock-item-heading">
            <div>
              <h3>{m.name}</h3>
              <small>Member #{m.number}</small>
            </div>
            {isAdmin && (
              <div className="heading-actions">
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => {
                    setEdit(structuredClone(m));
                    setError("");
                  }}
                >
                  Edit member
                </button>
                <button
                  className="text-btn"
                  disabled={busy}
                  onClick={() => {
                    setRemove(m);
                    setError("");
                  }}
                >
                  Remove member
                </button>
              </div>
            )}
          </div>
          <p>{memberBenefit(m)}</p>
          {m.kind === "rates" &&
            m.rates.map((r) => (
              <p className="stock-help" key={JSON.stringify([r.itemId, r.unit])}>
                {items.find((i) => i.id === r.itemId)?.name ?? "Removed item"} · {r.unit}:{" "}
                {money(r.price)}
              </p>
            ))}
        </article>
      ))}
      <Dialog
        open={!!edit}
        onOpenChange={(open) => {
          if (!open && !busy) setEdit(null);
        }}
      >
        <DialogContent>
          <DialogTitle>
            {members.some((m) => m.id === edit?.id) ? "Edit member" : "Add member"}
          </DialogTitle>
          <DialogDescription>
            Unique member number, name and one membership benefit. Only Admins can change these
            details.
          </DialogDescription>
          {edit && (
            <>
              <label className="field">
                <span>Member / Customer number</span>
                <input
                  value={edit.number}
                  maxLength={40}
                  onChange={(e) => change({ number: e.target.value })}
                  disabled={busy}
                />
              </label>
              <label className="field">
                <span>Full name</span>
                <input
                  value={edit.name}
                  maxLength={100}
                  onChange={(e) => change({ name: e.target.value })}
                  disabled={busy}
                />
              </label>
              <div className="modifier-options" aria-label="Member benefit type">
                {(["percentage", "flat", "rates"] as const).map((kind) => (
                  <button
                    key={kind}
                    aria-pressed={edit.kind === kind}
                    className={edit.kind === kind ? "active" : ""}
                    disabled={busy}
                    onClick={() => change({ kind, value: 0 })}
                  >
                    {kind === "percentage"
                      ? "Percentage discount"
                      : kind === "flat"
                        ? "Flat discount"
                        : "Special rates"}
                  </button>
                ))}
              </div>
              {edit.kind !== "rates" ? (
                <label className="field">
                  <span>
                    {edit.kind === "percentage"
                      ? "Discount percentage (0–100)"
                      : "Flat discount per bill (₹)"}
                  </span>
                  <input
                    type="number"
                    min="0"
                    max={edit.kind === "percentage" ? 100 : 1000000}
                    step="any"
                    value={edit.value}
                    disabled={busy}
                    onChange={(e) => change({ value: Number(e.target.value) })}
                  />
                </label>
              ) : (
                <>
                  {edit.rates.map((r, n) => (
                    <div className="member-rate" key={n}>
                      <Select
                        value={JSON.stringify([r.itemId, r.unit])}
                        disabled={busy}
                        onValueChange={(v) => {
                          const option = options.find((o) => o.key === v);
                          if (option)
                            change({
                              rates: edit.rates.map((rate, k) =>
                                k === n
                                  ? { itemId: option.itemId, unit: option.unit, price: r.price }
                                  : rate,
                              ),
                            });
                        }}
                      >
                        <SelectTrigger aria-label={`Member rate item ${n + 1}`}>
                          <SelectValue placeholder="Choose item measure" />
                        </SelectTrigger>
                        <SelectContent>
                          {options.map((o) => (
                            <SelectItem key={o.key} value={o.key}>
                              {o.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <label className="field">
                        <span>Member price {n + 1} (₹)</span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={r.price}
                          disabled={busy}
                          onChange={(e) =>
                            change({
                              rates: edit.rates.map((rate, k) =>
                                k === n ? { ...rate, price: Number(e.target.value) } : rate,
                              ),
                            })
                          }
                        />
                      </label>
                      <button
                        className="btn"
                        disabled={busy}
                        aria-label={`Remove member rate ${n + 1}`}
                        onClick={() => change({ rates: edit.rates.filter((_, k) => k !== n) })}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                  <button
                    className="btn"
                    disabled={busy || !options.length || edit.rates.length >= 100}
                    onClick={() =>
                      change({ rates: [...edit.rates, { itemId: "", unit: "", price: 0 }] })
                    }
                  >
                    Add special rate
                  </button>
                  <p className="fineprint">
                    Rates apply to the exact item and measure selected. Other items keep their
                    normal prices.
                  </p>
                </>
              )}
              {error && (
                <p role="alert" className="warning">
                  {error}
                </p>
              )}
              <button
                className="btn primary"
                disabled={busy || !edit.number.trim() || !edit.name.trim()}
                onClick={() => void save()}
              >
                {busy ? "Saving…" : "Save member"}
              </button>
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!remove}
        onOpenChange={(open) => {
          if (!open && !busy) setRemove(null);
        }}
      >
        <DialogContent>
          <DialogTitle>Remove member</DialogTitle>
          <DialogDescription>
            Remove {remove?.name} (#{remove?.number}) from future lookup? Existing bills and
            historical receipts keep their saved member details.
          </DialogDescription>
          {error && (
            <p role="alert" className="warning">
              {error}
            </p>
          )}
          <button className="btn" disabled={busy} onClick={() => setRemove(null)}>
            Keep member
          </button>
          <button
            className="btn primary"
            disabled={busy}
            onClick={async () => {
              if (!remove) return;
              try {
                await onSave({ type: "deleteMember", id: remove.id });
                setRemove(null);
              } catch (e) {
                setError(e instanceof Error ? e.message : "Member could not be removed.");
              }
            }}
          >
            Confirm removal
          </button>
        </DialogContent>
      </Dialog>
    </section>
  );
}

export function MemberLookup({
  members,
  selected,
  busy,
  disabled,
  onSelect,
}: {
  members: Member[];
  selected?: Member | undefined;
  busy: boolean;
  disabled: boolean;
  onSelect: (id: string | null) => void;
}) {
  const [query, setQuery] = useState("");
  const results = query.trim()
    ? members
        .filter((m) => `${m.number} ${m.name}`.toLowerCase().includes(query.trim().toLowerCase()))
        .slice(0, 8)
    : [];
  return (
    <div className="member-lookup">
      <label className="field">
        <span>Member Lookup</span>
        <input
          placeholder="Member number or name…"
          value={query}
          disabled={busy || disabled}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {selected && (
        <div className="member-selected">
          <div>
            <b>
              {selected.name} · #{selected.number}
            </b>
            <small>{memberBenefit(selected)}</small>
          </div>
          <button className="text-btn" disabled={busy || disabled} onClick={() => onSelect(null)}>
            Remove from bill
          </button>
        </div>
      )}
      {query.trim() && (
        <div className="member-results">
          {results.map((m) => (
            <button
              key={m.id}
              disabled={busy || disabled}
              onClick={() => {
                onSelect(m.id);
                setQuery("");
              }}
            >
              <b>{m.name}</b>
              <span>
                #{m.number} · {memberBenefit(m)}
              </span>
            </button>
          ))}
          {!results.length && <p>No matching members.</p>}
        </div>
      )}
    </div>
  );
}
