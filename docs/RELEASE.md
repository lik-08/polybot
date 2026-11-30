# Polybot Portfolio v1 private release

The private release runs the same Node app and offline Python assessment engine on one host. The supplied Docker Compose configuration uses Caddy for HTTPS. The app itself requires an owner password on the configured HTTPS domain. The application container has no published port. The portfolio statement and share quantities stay in the browser. Research run files are stored separately in the `research` volume.

## Use the local workspace

From the checkout, run `npm ci` if dependencies are missing, then `./Start-ControlCenter.ps1`. Visit [the local portfolio](http://127.0.0.1:3100/portfolio), review a Step statement with the [opening snapshot guide](OPENING_SNAPSHOTS.md), and save a private JSON backup. The quote refresh sends only tickers to the Polybot server and Alpaca. The displayed holdings value uses statement share quantities and excludes cash. With stale trades, the app labels the estimate as last known and preserves each trade timestamp. Missing prices or quantities make the estimate partial.

Run `./Set-AlpacaData.ps1` to enter both keys privately at a PowerShell prompt, then restart Polybot. This writes `ALPACA_API_KEY_ID` and `ALPACA_API_SECRET_KEY` to the ignored `.env.local` file. For a hosted release use the host's secret settings. The default `ALPACA_STOCK_FEED=iex` uses trades from one exchange. If the account has broader coverage, choose `sip` or `delayed_sip` as entitled. The app calls the [market data endpoint](https://docs.alpaca.markets/us/reference/stocksnapshots-1).

## Configure an owner-only host

1. Pick a host that can run Docker Compose and point an HTTPS hostname at it. Keep port 3000 private. Allow ports 80 and 443 to the Caddy service so it can obtain and serve a certificate.
2. Generate a long random password on a terminal you control with `node scripts/generate-owner-access.mjs`. Save the generated **password** in your password manager. Set the generated **hash**, `POLYBOT_OWNER_USER`, and `POLYBOT_DOMAIN` in the host's secret settings or a private `.env.release.local`. Use a hostname without a scheme or path, such as `portfolio.example.com`. The browser prompts for the username and password. Rotating the hash revokes that password. Close the browser session to clear the browser's saved HTTP authentication.
3. Review Compose configuration without printing its secrets. After publication is approved, provide `.env.release.local` to Compose with `--env-file`. Run the deployment on the selected host and verify TLS and access controls before entering real account data. Back up the research volume and keep the portfolio JSON backup private. Local browser backups are needed when switching devices or browser origins.

## Release acceptance

- Verify anonymous requests to the landing page, portfolio API and research API return an owner sign-in challenge. Confirm credentials for a different host and cross-origin writes fail.
- Verify sign-in over HTTPS before opening Portfolio Research. Test import and price refresh with synthetic holdings. Confirm limited, delayed, missing and stale data display accurately.
- Import one real Step statement in your browser and compare exact share quantities and cash. Record pass/fail on Finish Line without attaching the statement.
- Verify live quotes with the owner's selected Alpaca feed. Complete the configured AI explanation path and review its data handling before real account figures are used.
- Verify restart restores research history from its volume. Confirm backup and recovery and record the release version.

Before publication, a selected host must pass the deployed checks. The Docker/Caddy files define the deployment topology. Building and booting that container requires a Docker host.

## Render preview

The Render Blueprint builds the same Docker image as the private release and uses the HTTPS origin assigned by Render. Run the owner access generator from a terminal you control. Put the owner username and password hash in the service environment. Store the actual password in your password manager. Set the existing Alpaca data keys as secret service environment variables. Use the dashboard URL that Render assigns to the service. The free preview can sleep, and its research run files can be reset on restart or redeploy. Use it for local-browser portfolio snapshots and disposable research runs.

With a snapshot imported, use **Refresh stock prices** or turn on the optional one-minute refresh. **Stock history** shows daily closes from the past 90 calendar days and the latest close compared with its 20-session average. **Contribution planner** compares the default $50 weekly plan and an optional extra contribution at zero assumed return. Its amounts do not enter the ledger.

## Research team and simulated settlement

In **Agent Management**, start the synthetic team run to follow a saved BTC assessment through dataset replay and hypothetical settlement. Each worker reports its result before the next starts.

For your own research, assess a saved snapshot in **BTC Analysis**. Open **Simulate settlement** on a paper candidate, enter the opening and closing BRTI averages and the number of contracts, then review the costs, payout and profit or loss. The calculation uses the captured ask, market fee coefficient and existing slippage assumption. It assumes a full fill. Supply BRTI averages you can verify from your own source. Keep an exported copy of any simulation you want to retain on the free preview.
