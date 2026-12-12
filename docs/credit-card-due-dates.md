# Credit card due dates

Card list and card detail endpoints resolve the same source-aware date. Valid issuer statement data takes priority for linked cards; a recorded manual paid cycle stays ahead of an issuer that has not rolled that cycle forward yet. When issuer data is unavailable, show a labeled last-known or recorded/manual date rather than inventing one. Existing household bill paid_date + next due_date records are read immediately without advancing the date again. Imported MM/DD/YY, MM/DD/YYYY, ISO strings, and Postgres dates normalize to calendar dates.

The Credit Cards page checks statement dates on load, throttled to six hours per link. Sync also refreshes statement dates. Date sync is independent of balances and transactions, and reports unsupported or reconnecting links without deleting saved dates. Last statement checks are tracked separately from transaction/balance sync timestamps.

Linked statement fields come from Plaid Liabilities:
https://plaid.com/docs/api/products/liabilities/
Optional Liabilities consent is requested for new connections where available. Existing items may need reconnection or product permission. A verified null next_payment_due_date means the issuer reports no payment due; a missing account/failed response does not mean that.

Record payment only records a payment already made; it does not transfer funds or reduce the balance. Users explicitly confirm the required payment for the cycle is covered. Partial/extra payments must not advance a cycle. Date rollover advances one cycle, preserving the day of month across February and other short months. The card and its single recurring household bill update atomically; retries for the same covered cycle are idempotent. Household Bills' monthly card-payment action uses the same recorder. Extra one-time bills are not modified.

Card balance zero never implies payment or a new cycle. Provider refresh never marks a bill paid, overwrites a manual payment amount, or uses the entire card balance as a monthly payment. Card edits are partial so omitted Plaid identifiers and due-date metadata survive.

Before changes: data/backups/before-card-due-dates-2026-12-12T17-52-05-112Z.json contains live card, bill, and archived-bill records. Regular SQLite snapshots are in data/backups/. Private backups are never committed.

## Enabling statement access for existing connections
The existing live links returned ADDITIONAL_CONSENT_REQUIRED on December 12, 2026. Enable issuer dates opens Plaid update mode for the existing owner's access token, requesting additional_consented_products=['liabilities']. The user must approve the provider consent screen. No token exchange, new item, duplicate account, or manual payment is created. After approval, force-refresh only that connection and reload its dates. API requests are owner-scoped and example accounts cannot request consent.
Reference: https://plaid.com/docs/link/update-mode/#requesting-additional-consented-products
