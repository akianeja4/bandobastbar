import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { passwordRecoveryError } from "@/lib/password-recovery";

export function PasswordReset() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<"checking" | "ready" | "invalid" | "done">("checking");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    let recovery = new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery";
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" && session) {
        recovery = true;
        if (active) setStatus("ready");
      }
    });
    void (async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error || !data.session || !recovery) {
          if (active) setStatus("invalid");
          return;
        }
        const verified = await supabase.auth.getUser();
        if (active) setStatus(verified.error || !verified.data.user ? "invalid" : "ready");
      } catch {
        if (active) setStatus("invalid");
      }
    })();
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);
  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-background">
      <section className="w-full max-w-md rounded-xl border border-border bg-card p-6 space-y-5">
        <p className="fineprint">Bandobast Bar &amp; Restaurant</p>
        <h1 className="text-2xl font-bold">Reset your password</h1>
        {status === "checking" && <p role="status">Checking your reset link…</p>}
        {status === "invalid" && (
          <p role="alert">
            This reset link is invalid or expired. Return to sign in and request a new link using
            Forgot password.
          </p>
        )}
        {status === "done" && (
          <p role="status">
            Password updated. Return to sign in with your new password. Offline till access is
            disabled; sign in online to verify staff access.
          </p>
        )}
        {status === "ready" && (
          <form
            className="form-grid"
            onSubmit={async (event) => {
              event.preventDefault();
              const validation = passwordRecoveryError(password, confirmation);
              if (validation) {
                setMessage(validation);
                return;
              }
              setBusy(true);
              setMessage("");
              try {
                const { error } = await supabase.auth.updateUser({ password });
                if (error) throw error;
                setPassword("");
                setConfirmation("");
                await qc.cancelQueries();
                qc.clear();
                await supabase.auth.signOut({ scope: "local" });
                setStatus("done");
              } catch (error) {
                setMessage(
                  error instanceof Error
                    ? error.message
                    : "Could not update your password. Request a new reset link and try again.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <p className="fineprint">Choose a new password with at least 12 characters.</p>
            <label className="field">
              <span>New password</span>
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={12}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Confirm new password</span>
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={12}
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
              />
            </label>
            {message && <p role="alert">{message}</p>}
            <button className="btn primary" disabled={busy}>
              {busy ? "Saving…" : "Set new password"}
            </button>
          </form>
        )}
        <Link className="text-btn" to="/">
          Back to sign in
        </Link>
      </section>
    </main>
  );
}
