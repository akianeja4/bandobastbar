import { istDateTime } from "@/lib/pos";
import { useCallback, useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { download, csv } from "@/lib/pos";
import { entries, put, publicKey, prepareCache } from "@/lib/offline-store";
import type { Lease, SyncReceipt } from "@/lib/offline-model";
export function OfflinePanel({
  onClose,
  onPrepare,
  onReview,
  onReload,
  admin,
  online,
}: {
  onClose: () => void;
  onPrepare: (input: {
    password: string;
    pin?: string;
    publicKey: Record<string, unknown>;
  }) => Promise<Lease>;
  onReview: (ids: string[], password: string) => Promise<void>;
  onReload: () => Promise<void>;
  admin: boolean;
  online: boolean;
}) {
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState<Awaited<ReturnType<typeof entries>>>([]);
  const [logVersion, setLogVersion] = useState(0);
  const load = useCallback(() => setLogVersion((version) => version + 1), []);
  useEffect(() => {
    // Do not read staff activity at all for non-Admins, even if the dialog is open.
    setLogs([]);
    if (!admin) return;
    let active = true;
    void entries().then(
      (records) => { if (active) setLogs(records); },
      () => { if (active) setNotice("Could not load the local action log."); },
    );
    return () => { active = false; };
  }, [admin, logVersion]);
  async function prepare() {
    setBusy(true);
    try {
      const key = await publicKey();
      const lease = await onPrepare({
        password,
        ...(pin ? { pin } : {}),
        publicKey: key as Record<string, unknown>,
      });
      await prepareCache(lease, password, pin || undefined);
      setPassword("");
      setPin("");
      setNotice(
        "This staff account is prepared for 24 hours. Each staff member must prepare separately. Verify a Counter PIN here before offline cashier access.",
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Preparation failed.");
    } finally {
      setBusy(false);
    }
  }
  const review = async () => {
    if (!admin) return;
    if (
      !window.confirm(
        "Do not discard real cash sales without reconciling them. Mark all unsynced device actions as reviewed and reload Cloud? Their log stays available; no stock or table is overwritten.",
      )
    )
      return;
    setBusy(true);
    try {
      const unsynced = logs.filter(
        (e) => e.sync_status !== "synced" && e.sync_status !== "dismissed",
      );
      if (unsynced.length)
        await onReview(
          unsynced.map((e) => e.event_id),
          password,
        );
      for (const e of unsynced)
        await put("receipts", e.event_id, {
          event_id: e.event_id,
          status: "dismissed",
          reason: "Reviewed on device by Admin. Reconcile manually.",
          revision: null,
        } satisfies SyncReceipt);
      await onReload();
      setPassword("");
      setNotice("Log retained. Live till reloaded; manually reconcile any genuine transactions.");
      load();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Review failed.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="pos-dialog">
        <DialogTitle>Offline device & sync conflicts</DialogTitle>
        <DialogDescription>
          24-hour offline verification. Device owners can alter local data; Cloud rechecks roles and
          totals on sync.
        </DialogDescription>
        <label className="field">
          <span>Your account password (12+ characters)</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <label className="field">
          <span>Your Counter PIN (optional; required for offline cashiers)</span>
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
          />
        </label>
        <button
          className="btn primary"
          disabled={busy || !online || password.length < 12}
          onClick={() => void prepare()}
        >
          Prepare this staff account offline
        </button>
        <p className="fineprint">
          Open the published app online first to cache its screens. Offline reopening is disabled in
          editor previews. Password and PIN verifiers stay on this device and are never in exports.
          Clearing browser storage removes pending transactions. Offline staff management and
          historical invoice/Khata edits require online access.
        </p>
        {notice && <p role="status">{notice}</p>}
        {admin && (
          <>
            <h3>Local action log</h3>
            <p>
              {logs.filter((e) => e.sync_status === "queued").length} queued ·{" "}
              {logs.filter((e) => ["conflict", "rejected"].includes(e.sync_status)).length}{" "}
              conflicts
            </p>
            <div className="sample-controls">
              <button
                className="btn"
                onClick={() =>
                  download(
                    logs.map((e) => JSON.stringify(e)).join("\n") + "\n",
                    "bandobast-local-log.jsonl",
                    "application/x-ndjson",
                  )
                }
              >
                Export Local Log JSONL
              </button>
              <button
                className="btn"
                onClick={() =>
                  download(
                    csv([
                      [
                        "event_id",
                        "user_id",
                        "email",
                        "role",
                        "action",
                        "device_time",
                        "sync_status",
                        "payload",
                        "reason",
                      ],
                      ...logs.map((e) => [
                        e.event_id,
                        e.user_id,
                        e.user_email,
                        e.role,
                        e.action_type,
                        istDateTime(Date.parse(e.device_timestamp)),
                        e.sync_status,
                        JSON.stringify(e.payload),
                        e.reason,
                      ]),
                    ]),
                    "bandobast-local-log.csv",
                  )
                }
              >
                Export Local Log CSV
              </button>
            </div>
            {logs
              .filter((e) => ["conflict", "rejected", "queued"].includes(e.sync_status))
              .map((e) => (
                <div className="data-row" key={e.event_id}>
                  <div>
                    <b>{e.action_type}</b>
                    <small>
                      {e.user_email} · {istDateTime(Date.parse(e.device_timestamp))}
                    </small>
                    <small>
                      {e.reason || e.sync_status} · {e.event_id}
                    </small>
                  </div>
                </div>
              ))}
            <button
              className="btn"
              disabled={
                busy ||
                !online ||
                password.length < 12 ||
                !logs.some((e) => ["conflict", "rejected", "queued"].includes(e.sync_status))
              }
              onClick={() => void review()}
            >
              Mark reviewed & reload Cloud
            </button>
            <p className="fineprint">
              Never blindly replay conflicting sales. Check cash, invoices and physical bottles
              first; then enter any missing genuine transactions manually.
            </p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
