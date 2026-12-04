# Equity profit harvesting — handoff

Status: isolated paper-only research module; no validated trading edge, no live orders. Parent branch: preview/control-center. Do not merge without owner approval.

## Scope
Compare buy-and-hold, partial rally trimming with a pullback/time-stop reentry, and daily late-session exit/next-session entry on the same chronological equity observations. The module is src/lib/equity-harvesting.mjs; npm test includes tests/equity-harvesting.test.mjs. Keep equity research separate from BTC contracts.

Input: array of session records, date (YYYY-MM-DD), openSignal, morningFill, lateSignal, lateFill, close. Research data must use separate chronological signal and subsequent executable observations, e.g. 09:30, 09:35, 15:45, 15:50, official close ET, with holiday/early close handling. No fabricated fills, forward-filling missing sessions, or signal-time execution. Synthetic fixtures are not evidence of real profitability. Defaults (3% rally, 1% pullback, 25% trim, 3-session time stop, 10 bps one-way cost) are illustrative research parameters, not trade recommendations. Metrics are close-marked equity, close-to-close maximum drawdown, costs and fills; no taxes, intraday drawdown, liquidity constraints, dividends, or corporate actions modeled. Compare against adjusted, appropriately licensed data with explicit treatment of splits/dividends and realistic spread/slippage; avoid survivorship and lookahead bias.

The strategy applies its usual late-session exit or trim on the last sampled day, just as on any other day. Close-marked equity includes cash and any retained shares; there is no forced final liquidation or reentry. This keeps historical fills and marks unchanged when newer sessions are appended.

## Dot / Codex execution order
1. Inspect existing branches and local QUANT_ENGINE work first; reconcile duplicates before integration. The local QUANT_ENGINE checkout was not visible in the GitHub branch inventory.
2. Run targeted tests and existing npm test/lint/build; review failures. Do not claim full integration until tested.
3. Reuse existing data and paper research interfaces. Run out-of-sample comparisons with predeclared assumptions, multiple market regimes, sufficient trades and cost sensitivity. Report net excess return, drawdown and missed upside. Do not optimize on the holdout.
4. Default NO TRADE unless evidence supports further paper testing. No broker connection, keys, live orders or automated execution.
5. Finish existing control center acceptance criteria before creating UI or new services. Only add a minimal read-only result view if research integration warrants it.

Use GitHub branches and PRs as shared checkpoints; read current commits and update status before doing more work. No personal holdings or credentials in this public repository. No merge, production deploy, paid services, or trading without owner approval.
