# Ternwell — Consumer-brand cash intelligence
A working, independent finance-operations prototype for three fictional retail brands. The operator configures a 13-week forecast, changes operating assumptions, integrates scheduled payables and receivables, detects liquidity-floor breaches, inspects accrual-vs-cash differences, and exports a spreadsheet-ready model.

## Run
Node 22+; no account, dependency install or API keys required.
- `npm test`: core financial invariants, scenario timing, independent oracle, validation and export checks.
- `npm run build`: syntax-check and copy static assets to public/.
- Deploy the project directory to Vercel (the API route is included). Static previews can use a local HTTP server; the browser calculation is the same deterministic engine.

## Worked scenario
Select a fictional brand, compare baseline/downsides, extend payout timing, examine the lowest cash week and cash bridge. Add a supplier invoice or import the CSV schedule. Verify the 13-week closing cash roll-forward; inspect the operating P&L (e-commerce accrual only; old wholesale balances are collections, not new sales). Export the modeled weekly rows to Excel/Sheets with editable numeric inputs and spreadsheet formulas. Paste an external assistant's structured cash claim into Validation & export to compare its closing cash and shortfall against the reference model.

## Architecture and controls
- Integer-cent financial engine, settlement carry, invoice schedules, cash floor, P&L and case drivers.
- Stateless POST /api/forecast validates the workspace and computes a result; browser runs the same core and checks parity when the endpoint is available.
- Browser-local, versioned per-brand state; no shared database and no real bank credentials.
- All due weeks and inputs are validated. Duplicate invoice IDs, invalid amounts, unsupported types and bad CSV schedules are rejected atomically. Historical settlements are accounted separately from new forecast sales.
- Formula CSV uses known formulas and numeric inputs; it is not an audited financial statement or native XLSX. The P&L excludes prior-period wholesale receivables, taxes, interest and capital accounting. Predefined assumptions do not predict actual outcomes.
- Diagnostics are deterministic, linked to the underlying rows, not a live LLM. External JSON claim evaluation can test assistant outputs without trusting model arithmetic.

Synthetic fictional brands; no financial advice or payment execution.
