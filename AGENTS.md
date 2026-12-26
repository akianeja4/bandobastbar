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
- Use protected pos_staff_roles and designated confirmed owner emails for Admin access; private salted Counter PINs supplement account passwords, and privileged actions require password reauthentication.
- The revised Cloud register requires connectivity; unregister legacy app-shell caching and keep a same-path kill switch for returning installations.
- Keep billing, permission and stock rules in tested pure helpers; server commands apply them to authoritative data rather than trusting client totals or roles.
- Keep liquor bottle movements in src/lib/bottle-stock.ts, persisted with each catalog item through the existing atomic register command; this keeps sealed counts, open sources and daily reconciliation consistent.
