# Revised POS

- [x] Empty initial data and exactly Counter Sale plus Table 1–12; no legacy data imported or deleted.
- [x] Cloud-backed authoritative inventory, orders, sales and settings with revision-checked transactional writes.
- [x] Designated Admin editing, user/role management and private salted counter credentials.
- [x] Account-bound counter verification, immutable server-time access/audit records and paginated Admin exports.
- [x] Preserved billing, stock, KOT/BOT, reprints, splits, transfer/merge, reports, cash close and printer controls.
- [x] Tested clean floor, real Cloud Cashier loading, access locks, CSV export and pure billing/permission rules.
- [x] Reserved both owner-authorized Admin emails for confirmation-triggered access.
- [ ] Owners must create and confirm their accounts; successful Admin management and counter opening need their account/password and configured staff PINs.
- [ ] Physical printer/drawer tests require the actual restaurant hardware.
- [ ] Confirm Maharashtra tax treatment and enter the real menu before live service.

# Bottle-wise inventory

- [x] Separate sealed sizes, open pouring bottles and authoritative deductions.
- [x] Inventory controls and daily bottle sheet with physical checks.
- [x] Bottle-rule tests and Admin browser verification of editing and CSV download.
- [ ] Royal Stag size-wise stock awaits actual counts; no legacy volume converted or real stock changed during checks.

# Offline access and sample EOD

- [x] Isolated sample report with screen preview, 80mm/A4 print and CSV.
- [x] Prepared-device password/PIN verification, 24-hour expiry, working inventory and orders in IndexedDB.
- [x] Append-only signed local event queue, idempotent Cloud replay and Admin conflict review/export.
- [x] Guarded published offline app shell and reconnect status.
- [x] 78 tests and isolated-device browser checks, plus Admin sample printing and downloads.
- [ ] Published offline reopening, real staff preparation and end-to-end Cloud reconnect require publishing and owner account/device checks; physical drawer/printing requires hardware.

- [x] Ensure bottle-labelled measures never deduct pouring stock, including recipe paths and offline replay.

# Admin role-update repair

- [x] Verified non-recursive role policies and server-only update permissions; reserved Sarthak's Admin email.
- [x] Atomic upsert/PIN updates, old-to-new audit and offline-lease revocation with actual errors.
- [x] Staff refresh and local credential invalidation; 94 tests, real Admin directory/error checks and isolated success-response browser check.
- [ ] Successful live role changes with a valid Admin password remain an owner check; Sarthak must create and confirm his account.

# Parcel takeaway

- [x] Dedicated navigation and separate Admin-configured menu/rates, without changing twelve tables or Counter Sale.
- [x] Strict 90ml/180ml/750ml liquor sales, sealed-stock deductions, receipts and offline replay.
- [x] 108 tests; isolated offline rate editing/payment/bill navigation and real Admin Parcel/editor reads passed.
- [ ] Enter actual Parcel rates and bottle counts through Admin; live payment/reconnect and physical printing remain owner/device checks.

# Manual pouring source

- [x] Explicit source selection in orders (90ml, 180ml, 750ml, 1L, 2L only), separate open balances by size, no automatic replacement after exhaustion.
- [x] Source recorded in bills, audit, stock sheet and offline events; sealed sales unchanged.
- [x] 125 tests and isolated browser selection/editing/BOT/offline payment checks passed; no live restaurant stock changed.

# PIN-only counter and drawer opening

- [x] Replace password prompts with verified staff PINs for counter and manual cash drawer opening, including online/offline paths.
- [x] 141 tests and isolated browser checks cover PIN rejection, successful opening, and unchanged privileged password approvals. Physical drawer operation still requires restaurant hardware.

# After-login PIN approvals and counter recovery

- [x] Replace daily POS password approvals with staff PIN verification online and offline, retaining role checks.
- [x] Add explicit Admin counter takeover preserving bills and audit attribution; live signed-in Akshat account confirmed as existing operator without changing live ownership.
- [x] 152 tests and isolated browser checks cover role restrictions, PIN rejection, takeover, closing and cash approvals; live takeover and physical hardware remain owner checks.
- [x] Owner confirmed daily POS approvals only; Admin security settings and offline-device setup retain passwords.

# Printer shortcut

- [x] Add Connect printer beside the top online indicator, using existing USB/Serial controls.
- [x] Browser checks at 1280px, 942px and 375px verify placement, error feedback and simulated USB success; physical printing requires hardware.

# Easier stock updates and membership permissions

- [x] Inline searchable Admin stock editor with six bottle sizes, +/− controls, and one atomic Save Changes.
- [x] Preserve open bottles and daily reconciliation; record old/new counts online and offline.
- [x] Exercise permissions, validation, batch saving, failure retention and phone layout.
- [x] Add Admin-only membership directory, checkout lookup, percentage/flat/special rates, receipts and offline replay.
- [x] Combine membership benefits with PIN-approved manual discounts and verify split-payment allocation.

- [x] 175 tests and browser checks passed for live Admin screens/report reads, isolated offline stock/member edits, payments, receipts and Manager read-only permissions.
- [ ] Live membership/stock writes and prepared-device reconnect await owner use; verification did not alter real stock or add real members.

# Measured open bottles and sales reset

- [x] Add Admin entry for open bottles by pouring size and remaining 30ml pegs, including offline replay and reconciliation.
- [x] Clear the open Counter Sale bill (51 lines) with the counter kept open under its operator.
- [x] Delete the three completed bills and restore the stock they consumed.

# Staff password recovery

- [x] Check managerbandobast@gmail.com existence, email confirmation and ban status.
- [ ] Add Forgot password and public reset page with a 12-character minimum; verify success and invalid-link handling.

# Receipt printing repair

- [x] Reproduce blank browser printing without changing a bill.
- [ ] Show receipt preview and add a browser printer test; preserve direct-print errors and provide fallback.
- [ ] Check browser print contents and direct USB/serial failure handling.
- [ ] Physical printer output awaits the owner's printer/device details and a paper test.

# Cash credit collection
- [ ] Add Cash received beside UPI received, with confirmation and matching payment/audit records.
- [ ] Test collection methods, duplicate-collection protection, permissions and screen behavior without altering real credit bills.

# Dependency security updates
- [x] Apply scanner-provided recursive updates; verify locked js-yaml 4.3.3 and semver 6.3.2/7.8.6. Compilation and all 200 tests passed.
- [ ] ExcelJS: unzipper 0.10.14 and uuid 8.3.2 remain vulnerable. Latest ExcelJS 4.4.0 excludes the required fixed versions; awaiting a compatible upstream release.
- [ ] vite-plugin-pwa: glob 11.1.0 and its minimatch 10.2.6 remain vulnerable. Latest plugin 2.0.0 / workbox-build 7.4.1 exclude the required fixed versions; awaiting compatible upstream releases. No forced overrides applied.

# Selected security findings
- [x] Neutralize formula-leading text in shared CSV exports while preserving numeric accounting values.
- [x] Bind database staff-role checks to the signed-in user's own identity; migration regression checks cover own, cross-account and unauthenticated calls.
- [x] Keep member search in memory and strip legacy member-search address parameters; signed-in browser checks passed.
- [x] Compilation and all 208 tests passed after these selected fixes.
- [x] Disable offline sign-in, offline till commands and cached offline sales/report reads; staff must verify online after access changes. Legacy queued events remain for online review/sync.
- [x] Added online-only revocation regression tests; prepared credentials cannot reopen cached records.
