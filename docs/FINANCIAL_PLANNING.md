# Financial planning engine — scenario prototype

The existing ContributionPlanner compares weekly contributions. This complementary pure module adds monthly income, expenses, separate cash and investment targets, a reserve and one-time cash events. Do not introduce another portfolio ledger or replace the existing planner before reviewing the integration.

Run `node --test tests/financial-planning.test.mjs`. The module has no external dependencies, transactions, credentials, persistence or market data. All money inputs are integer cents; months is a nonnegative integer. All fixtures are synthetic.

Sample allocation order: reserve, cash target, investment target, remaining surplus to goal cash. This is a scenario policy, not an investment recommendation. Buffer is segregated from goal cash and tracked separately; total is goal cash plus portfolio, not comprehensive net worth. Received refund represents confirmed unrestricted money, not promised or restricted student aid. Negative ending cash is a warning, not permission to borrow. The separate `upfrontLiquidityWarning` assumes car costs are paid before income or refunds arrive; it is a conservative timing scenario, not a complete affordability decision. BigInt intermediates preserve exact cents and reject final outputs outside the safe integer range. No market returns, interest, tax calculation, fees, or timing within a month are modeled.

Before UI integration: review existing accounting and contribution modules; reconcile dated balances with actual records; add editable allocation priorities, full reserve and expense timing, cash-flow period boundaries, input provenance, and restricted aid treatment. Keep private data outside GitHub. Validate whole-repository tests/build/lint and mobile UI; do not treat this standalone proof of concept as a production-ready implementation or authorized trade/transfer. Follow existing INTEGRATION_GATES.md.

This branch adds an isolated calculation module and regression tests; the existing UI and ledger are unchanged.

Independent local regression audit (Node.js 22.16.0): original suite 12/12; expanded suite before fix 13/17; after fix 17/17. Full application build and UI integration remain unverified.
