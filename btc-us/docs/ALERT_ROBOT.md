# BTC alert robot (paper-only)
This executable runs independently of ChatGPT. It reads the latest terminal-format JSON snapshot from a local inbox once per second. A separate, read-only producer must supply snapshots via atomic replace. No producer, phone delivery or hosting is wired here. The robot does not need an account, paid service, API secret, or broker access.

From `btc-us`, run with Python:

```text
python -m polybot_us.alert_robot --inbox snapshot.json --state alerts.sqlite --paper-budget 1
python -m unittest discover -s tests -v
```

Use a private directory outside the repo for `--inbox` and `--state` in real runs. Use `--once` to check a single current snapshot. The runner does not replay old snapshots and does not generate a sample unless you run the test suite. The suite launches the actual process and uses a synthetic input. No alert is expected if a feed is missing.

Only BTC 15 minutes can emit paper candidates. The 15m target is the last 5 minutes, strictly before the existing 2-minute cutoff. The 5m target (2:00–1:30 left) is represented but intentionally cannot emit candidates until a separately tested 5m strategy exists. The 15m engine retains its original price-band and data-quality guards. Feed mode needs contemporaneous `capturedAt`, the exchange `bookTimestamp`, the BRTI observation, correctly formatted BTC contract metadata, minimum quantity, and book price/depth. The quote expires independently of the contract end. Any stale or insufficient data skips. A valid paper candidate prints one JSON line with side, maximum observed ask, modeled all-in paper cost, expiry and an uncalibrated estimate, and stores it in a local SQLite outbox keyed by market. Repeated snapshots and restarts cannot insert the same market twice. A future delivery worker must ignore expired rows and verify delivery latency; logging a candidate is not a notification receipt, fill or profitability evidence.

Next: feed identity and latency verification, untouched out-of-sample scoring against market prices, separate 5m verification, and authorized phone delivery that drops expired records. No live order code.
