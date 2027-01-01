<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

# Architecture
- Use TanStack Start with the fixed file router and React/Tailwind/Lucide; the POS UI lives in src/components/pos so route modules stay small.
- Lovable Cloud is authoritative for catalog, register, sales and immutable logs; validated server commands recompute totals and use revision-checked atomic transactions. Never import legacy local till data automatically.
- Use protected pos_staff_roles and designated confirmed owner emails for Admin access; verify salted staff PINs for daily POS approvals after sign-in, retaining role checks and password reauthentication for security settings. Role/PIN changes use the server-only pos_change_staff transaction with audit and lease revocation to avoid partial access changes; counter takeover is an explicit Admin-only, revision-checked command preserving orders and prior-operator audit.
- Till access is online-only: offline sign-in, local till commands and cached sales views are disabled so staff revocation takes effect before access. Legacy signed events may be replayed only through Cloud role-checked, revision-checked, idempotent sync; never persist password/PIN plaintext or trust claimed roles.
- Generate the published offline shell with vite-plugin-pwa; its single registration wrapper refuses dev, iframes and all Lovable preview hosts and supports ?sw=off. Do not cache auth or server-function responses.
- Keep billing, permission and stock rules in tested pure helpers; server commands apply them to authoritative data rather than trusting client totals or roles.
- Keep liquor bottle movements in src/lib/bottle-stock.ts and explicit per-ingredient source sizes on order lines; persist size-wise open balances with catalog items through atomic commands so offline replay, sealed sales and reconciliation remain consistent.
- Keep membership rules in src/lib/membership.ts and synchronize pos_members atomically from pos_state catalog changes; bill/sale member snapshots preserve historical benefits and the existing signed offline replay path.
