# GroveClearing — Financial operations control desk
An independent consumer-brand AP/AR operations prototype. It models invoice aging, bank reconciliation evidence, duplicate quarantine, explicit exception decisions, payment-capacity planning, and traceable reviewer actions across three fictional brand accounts.

## Run
Node 22+; no API keys or dependencies.
- `npm test`: exact-amount one-to-one reconciliation, aging oracle, duplicate quarantine, approval limits, stale versions, journal corruption and export safety.
- `npm run build`: syntax-check and copy static assets to public/.
- Deploy this project directory on Vercel for the POST /api/analyze stateless implementation.

## Review workflow
1. Open an operational workspace and inspect the AP/AR aging summaries.
2. Review exact matches and ambiguous evidence. Match only after documenting reasoning; amount, currency and direction must agree, and records cannot match twice.
3. Void a confirmed duplicate only after review. The group is quarantined until resolved, so amounts are not double counted.
4. Review the cash-limited queue oldest-due-first. Explicitly reserve a qualifying AP invoice, hold or revoke a reservation. No funds move.
5. Export aging and journal CSV files or back up/restore the entire JSON workspace. Invalid JSON, duplicate IDs, stale revisions and impossible transitions are rejected.

## Architecture
Versioned journal replay reconstructs invoice decisions; integer cents and deterministic rules protect exact matches and the cash floor. Candidate suggestions are reference/party/amount/date-aware and competing matches are held for review. Signed-off reviewer decisions are explicit, not autonomous payments. Each workspace is locally saved in one browser. Server-side computation is stateless and checked against the local core; no shared authentication/database, actual bank connection, or live LLM. Aging excludes unresolved duplicates rather than claiming the quarantined value is payable; partial bank transfers stay unmatched. The planner is greedy in due-date order and does not claim global optimization or future cash forecasting. CSV text fields are escaped to defend against spreadsheet formula injection.

Synthetic fictional brands; no payment execution.
