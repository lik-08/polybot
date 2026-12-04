# BTC alert robot (paper-only)
This executable runs independently of ChatGPT. It reads the latest terminal-format JSON snapshot from a local inbox once per second. The read-only quote bridge below supplies snapshots via atomic replace when an authorized BRTI source is available. Phone delivery and hosting are not wired. The robot does not need an account, paid service, API secret, or broker access.

From `btc-us`, run with Python:

```text
python -m polybot_us.alert_robot --inbox snapshot.json --state alerts.sqlite --paper-budget 1
python -m unittest discover -s tests -v
```

Use a private directory outside the repo for `--inbox` and `--state` in real runs. Use `--once` to check a single current snapshot. The runner does not replay old snapshots and does not generate a sample unless you run the test suite. The suite launches the actual process and uses a synthetic input. No alert is expected if a feed is missing.

Only BTC 15 minutes can emit paper candidates. The 15m target is the last 5 minutes, strictly before the existing 2-minute cutoff. The 5m target (2:00–1:30 left) is represented but intentionally cannot emit candidates until a separately tested 5m strategy exists. The 15m engine retains its original price-band and data-quality guards. Feed mode needs contemporaneous `capturedAt`, the exchange `bookTimestamp`, the BRTI observation, correctly formatted BTC contract metadata, minimum quantity, and book price/depth. The quote expires independently of the contract end. Any stale or insufficient data skips. A valid paper candidate prints one JSON line with side, maximum observed ask, modeled all-in paper cost, expiry and an uncalibrated estimate, and stores it in a local SQLite outbox keyed by market. Repeated snapshots and restarts cannot insert the same market twice. A future delivery worker must ignore expired rows and verify delivery latency; logging a candidate is not a notification receipt, fill or profitability evidence.

Next: feed identity and latency verification, untouched out-of-sample scoring against market prices, separate 5m verification, and authorized phone delivery that drops expired records. No live order code.

## Read-only quote bridge and timing check

The Polymarket US adapter now pulls the separate anonymous market and order book from the documented public gateway. It binds the book to the correct contract, checks the exchange timestamp, and writes the robot inbox atomically. It requires a separately authorized, timestamped terminal-format BRTI JSON reference with recent complete bars. Do not share that feed or source its latest values from an unlicensed webpage or from another BTC index. This bridge does **not** provide unattended BRTI access: direct CF Benchmarks API access requires authorized credentials. The existing BTC Terminal connector has been used for individual private captures only.

From `btc-us`, use separate private paths (replace the example filenames with your input and output locations):

```text
python -m polybot_us.quote_bridge --reference brti.json --inbox snapshot.json --once
python -m polybot_us.alert_robot --inbox snapshot.json --state alerts.sqlite
python -m polybot_us.alert_delivery --state alerts.sqlite
```

Without `--once`, the bridge refreshes every five seconds. Use it only where continuous feed access is authorized. The robot emits no order; the delivery command reads unexpired paper alerts from the local outbox and is not a phone push. It makes no claim about handset receipt or delivery latency. Do not use a ChatGPT daily check as a proxy for a real-time service. Verify phone receipt with synthetic alerts before delivering anything time-sensitive, and keep paper and future trade workflows separate.

### Optional licensed continuous BRTI input

The CF Benchmarks WebSocket adapter is prepared. It is not active without entitlement to the BRTI value stream. See the [official v4 connection and authentication guide](https://docs.cfbenchmarks.com/api/websocket/intro/). The reader expects `POLYBOT_CFB_USER` and `POLYBOT_CFB_KEY` from a local secret store or securely provisioned environment; never paste credentials in chat or into a file tracked by Git.

With authorized credentials and optional `websockets==16.0` installed into a dedicated Python environment, run:

```text
python -m polybot_us.brti_feed --output /private/brti.json
```

Point `quote_bridge --reference` at that file. This uses genuine per-second BRTI ticks, deduplicates seconds, requires at least 21 contiguous sufficiently complete minute bars at start, and invalidates output when the stream is stale or disconnects. Warm-up takes at least 21 minutes without a historical seed. No republished benchmark data or credentials are included. Production access, feed uptime, and actual end-to-phone notification timing have not been verified. The current outbound reader remains local; an approved private phone channel and a confirmation on the handset are required for a delivery test.
