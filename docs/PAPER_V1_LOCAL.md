# POLYBOT paper v1: local launch
Use the review revision identified in PR #3. This is not the BTC-only `main` branch or the hosted app.

From the checkout, use Node.js (at least 20.9) and Python 3.10+ (the offline tests require no Python packages). On Windows PowerShell, point the app at the full path of an installed Python if the default Python 3.14 path is not correct:

```powershell
$env:POLYBOT_PYTHON = (py -3 -c "import sys; print(sys.executable)")
$env:NEXT_TELEMETRY_DISABLED = '1'
$env:POLYBOT_ACCESS_MODE = 'local'
npm ci
npm run build
npm start
```

On Linux/macOS, run the same npm commands; the default executable is `python3`. Override `POLYBOT_PYTHON` if needed. Use the default localhost address printed by the server. No brokerage, credentials, live feed, or paid service is needed.

Open `/btc`, load the synthetic example and assess it in historical replay. The expected result is **Paper candidate**, with a saved-snapshot ask (not a live quote). Evaluate the same snapshot at the current clock: expect **Data check failed**. Refresh history to inspect both. Follow the candidate's **Simulate settlement** link, enter opening and closing reference values, and calculate the paper outcome. Keep unverified assumptions distinct from a real settlement.

In a fresh disposable checkout only, after `npm ci` and `npm run build`, run:

```text
node scripts/paper-v1-smoke.mjs --disposable
```

It starts a loopback-only server and verifies replay, stale input rejection, cross-origin rejection, a retry-safe paper settlement, and persistence across restart. It writes synthetic records under `.local/`; leave the files in the disposable copy, never use the smoke check against your own history, and do not share real exports.

## Repeat the desktop and phone-width browser check

On Linux, use a fresh disposable checkout and keep the browser-only tools outside the project. These are not runtime dependencies. After `npm ci` and `npm run build`:

```bash
QA_TOOLS="$(mktemp -d)"
npm install --prefix "$QA_TOOLS" --no-save --no-package-lock playwright-core@1.65.2 @sparticuz/chromium@158.0.0
POLYBOT_BROWSER_QA_DEPS="$QA_TOOLS" node scripts/paper-ui-smoke.mjs --disposable
```

The browser test checks keyboard/pointer/touch chart controls, invalid JSON, fixture and file import, paper candidate and Pass, a stale rejection, review from history, settlement, report export, reload persistence, and page width at 1366 px and 390 px. It is a Chromium layout/interaction check, not native Windows or iOS Safari verification. Use a different fresh checkout for the API smoke check because both write synthetic local records.
