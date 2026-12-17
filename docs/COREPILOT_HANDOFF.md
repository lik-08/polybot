# CorePilot — portfolio guidance / implementation handoff
Working name only; keep inside existing Polybot portfolio. Do not create a duplicate app.
Owner objective: accumulate VOO as primary long-term core; harvest excessive satellite concentration into core, not daily gains automatically. Show whether a position is large enough to make a meaningful dollar contribution. No private holdings, credentials, account values or screenshots in GitHub.

## Existing integration
Base: preview/control-center. Inspect local HQ and current commits first. Existing src/components/OpeningWorkspace.tsx renders reviewed StepOpeningImport, PortfolioPrices, StockHistory and ContributionPlanner. Reuse OpeningSnapshot and analyzeOpening in src/lib/opening.mjs. Add CorePilot panel here; share a deterministic pure calculation module across opening and manual-ledger modes after validating compatible input. Preserve existing features. Do not make second ledger or claim a read-only chat connector is a brokerage API.

## Versioned proposal, owner editable
Ticker | target % | upper review limit %
VOO | 50 | no individual cap (review overall risk)
VXUS | 10 | 15
BRK.B | 7 | 9
SCHD | 3 | 5
MSFT, GOOG, AMZN, AVGO | 3 each | 4 each
AAPL, META, MU, ANET, ETN, LLY | 2 each | 3 each
VRT, GEV, CEG | 1.5 each | 2 each
XOM | 1 | 1.5
WM | 0.5 | 1
DASH | 0 | 0.25
Core target 70%, satellite target 30%; validate sum =100%, cap >= target, unique tickers, target/cap nonnegative finite. No assumed targets for NVDA, AMD, AVUV or newly imported symbols. Unknown positions must be classified explicitly, not silently assigned a zero target. BRK.B/BRK-B aliases should be normalized only for same share class; GOOG/GOOGL remain distinct.
Compute from a positive, reconciled, dated USD portfolio total including confirmed brokerage cash. Dollar targets = total * target%; caps = total * cap%; floor cents for cap, document rounding. Weight = holding / total. Below target eligible for review, between target and cap hold, above cap review. Excess above cap = max(0, current-cap); trim-to-target shown separately only when cap breached. Unknown values, missing cash, stale or unreconciled inputs must disable actionable transfer estimates. Show timestamp, provenance, freshness and confidence. Excess position value is not realized gains. Show cost basis or unknown and tax/fees/settlement caveats. No automatic sell, no orders. Allocate hypothetical proceeds first to VOO target deficit, then other approved core deficits; do not imply remaining proceeds must be spent. Allow user review/edit/version policy; don't silently alter weights based on latest market gains. Direct and look-through exposure separately with dated fund constituent data; Berkshire is an individual issuer, not a fund.

## New requirement: meaningful dollar-return / income scenarios
For each ticker show current value and proposed target, plus scenario dollar gain/loss = value * user-selected total return (default illustrative 10%, adjustable including negative). For goal G > 0 and scenario return r > 0, required capital = G / (r/100); show amount needed at 5%, 10%, 20% and losses under negative scenarios. If required capital > position cap, flag goal inconsistent with diversification limit; never recommend increasing concentration automatically. No required minimum number of shares and no promise of gain. For ETFs with documented dated yield, display separate illustrative annual cash income = value * yield; required capital = annual income goal / yield. Example SCHD official 30-day SEC yield 3.36% on 2026-12-15, trailing distribution yield 2.98% 2026-11-30 (https://www.schwabassetmanagement.com/products/schd). These are historical/current measures, not guaranteed future payouts, and must not be hardcoded as perpetual current rates. Show yield source/date/type and leave missing yields unknown; do not add income to total-return scenario, which already includes distributions. Show goal options $5/$10/$25/$50/$100, user-defined timeframe; distinguish annual from one-time returns. Small positions may be research allocations, not automatically bad. Show portfolio contribution (position weight * return), overlapping exposures, and purpose of each holding (core, factor/dividend, satellite, watchlist).
 
## Completion and data gates
1. Reconcile local and remote work, then build pure module + regression tests and accessible panel in existing PortfolioHub. Add interactive portfolio-size and dollar-goal scenario controls clearly separated from actual imported values. Use synthetic fixtures only; no personal data.
2. Cover rounding, boundary equality, zero/missing balances, partial snapshots, cash, unknown/unclassified symbols, alias duplicates, stale inputs, negative return, zero/negative yield, no double counting, policy sum, no order side effects. Validate npm ci/test/lint/build, browser mobile + keyboard, existing features unaffected.
3. Reuse reviewed private Step CSV/manual import initially. Verify official Step export/read-only integration support and any third-party provider's actual compatibility before claiming live connection. No scraping, credential handling in chat, or unsupported broker integrations. A quote feed alone cannot update share quantities or transactions. Require explicit consent for external API/accounts/billing. Follow docs/INTEGRATION_GATES.md; authenticated owner-only storage before any cloud personal data. No production deployment, merges, paid services, trading, or permission changes without approval.
4. Keep current policy/version in app, persist owner-approved settings privately, produce test evidence and PR. Dot should pass this document to Codex, then Claude independently reviews. Update implementation status only with evidence. Future AI upgrades may propose changes; deterministic math remains auditable and policy changes require owner review. 
