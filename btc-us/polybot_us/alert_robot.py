"""Local, alert-only BTC paper robot. No network, account, or order code."""
from __future__ import annotations

import argparse
import json
import re
import sqlite3
import time
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation, ROUND_UP
from pathlib import Path

from .engine import (
    MAX_BOOK_AGE, MAX_PAPER_STAKE_USD, MAX_REFERENCE_AGE, MAX_SNAPSHOT_AGE,
    MIN_REMAINING_SECONDS, assess_snapshot, _parse_time,
)

LIMIT = 512 * 1024
WINDOWS = {300: (90, 120), 900: (120, 300)}
MIN_ALERT_LIFE = 2


def _amount(value):
    if isinstance(value, dict):
        value = value["value"]
    amount = Decimal(str(value))
    if not amount.is_finite():
        raise ValueError("nonfinite amount")
    return amount


def candidate_alert(snapshot, now, budget=Decimal("1")):
    """Calculate one paper card, or fail closed. Never evaluates at replay time."""
    try:
        if now.utcoffset() is None:
            return None
        budget = _amount(budget)
        if not 0 < budget <= _amount(MAX_PAPER_STAKE_USD):
            return None
        market, quotes, reference = (snapshot[key] for key in ("market", "quotes", "reference"))
        start, end = (_parse_time(market[key]) for key in ("windowStart", "windowEnd"))
        duration = (end - start).total_seconds()
        bounds = WINDOWS.get(duration)
        if bounds is None or not bounds[0] < (end - now).total_seconds() <= bounds[1]:
            return None
        if duration != 900:  # The existing strategy has not been validated for 5m.
            return None
        slug = market["slug"]
        expected = start.strftime("%Y-%m-%d-%H%Mz")
        if slug != "cpc-btc-updown-15m-" + expected or market["event"] != "btc-updown-15m-" + expected:
            return None
        captured = _parse_time(snapshot["capturedAt"])
        book = _parse_time(quotes["bookTimestamp"])
        ref_time = _parse_time(reference["observedAt"])
        if book > captured or ref_time > captured:
            return None
        expiry = min(
            end - timedelta(seconds=max(bounds[0], MIN_REMAINING_SECONDS)),
            book + timedelta(seconds=MAX_BOOK_AGE),
            captured + timedelta(seconds=MAX_SNAPSHOT_AGE),
            ref_time + timedelta(seconds=MAX_REFERENCE_AGE),
        )
        if (expiry - now).total_seconds() < MIN_ALERT_LIFE:
            return None
        result = assess_snapshot(snapshot, now=now)
        if result["status"] != "PAPER_CANDIDATE":
            return None
        selected = result["selected"]
        side = selected["side"]
        if side not in ("UP", "DOWN"):
            return None
        ask = _amount(quotes["upBuy" if side == "UP" else "downBuy"])
        # The terminal book is quoted in UP terms; its best UP bid is the complementary DOWN ask.
        levels = quotes["asks" if side == "UP" else "bids"]
        expected_price = ask if side == "UP" else 1 - ask
        prices = [_amount(level["price"]) for level in levels]
        if not prices:
            return None
        best = min(prices) if side == "UP" else max(prices)
        # The terminal can serialize a binary floating-point complement, e.g. 0.44999999999999996.
        if abs(best - expected_price) > Decimal("0.000000001"):
            return None
        ask = best if side == "UP" else 1 - best
        if not 0 < ask < 1:
            return None
        quantity = sum((_amount(level["quantity"]) for level in levels
                        if _amount(level["price"]) == best), Decimal(0))
        minimum = _amount(market["minimumTradeQty"])
        if not 0 < minimum <= quantity:
            return None
        fee = _amount(market["feeCoefficient"]) * ask * (1 - ask)
        cost = ask + fee + _amount(selected["assumed_slippage_per_contract_usd"])
        size = int(min(budget / cost, quantity))
        if size < max(1, minimum):
            return None
        total = (cost * size).quantize(Decimal("0.0001"), rounding=ROUND_UP)
        if total > budget:
            return None
        return {
            "type": "PAPER_CANDIDATE", "realOrdersEnabled": False, "market": slug,
            "durationMinutes": 15, "side": side, "maxQuoteUsd": str(ask),
            "paperContracts": size, "paperCostUsd": str(total), "paperBudgetUsd": str(budget),
            "bookTimestamp": book.isoformat(), "evaluatedAt": now.isoformat(),
            "expiresAt": expiry.isoformat(), "contractEndsAt": end.isoformat(),
            "secondsLeft": int((end - now).total_seconds()),
            "breakEvenProbabilityEstimate": round(float(cost), 6),
            "modelProbabilityUncalibrated": selected["robust_probability_estimate"],
            "netEdgeEstimate": round(selected["robust_probability_estimate"] - float(cost), 6),
        }
    except (ValueError, TypeError, KeyError, AttributeError, OverflowError, InvalidOperation):
        return None


def read_snapshot(path):
    try:
        with path.open("rb") as stream:
            data = stream.read(LIMIT + 1)
        if len(data) <= LIMIT:
            return json.loads(data)
    except (OSError, UnicodeError, ValueError, RecursionError):
        pass
    return None


def remember(connection, alert):
    """An atomic unique row prevents duplicate candidate emission on restart."""
    connection.execute("CREATE TABLE IF NOT EXISTS paper_alerts (market TEXT PRIMARY KEY, payload TEXT NOT NULL)")
    payload = json.dumps(alert, separators=(",", ":"), allow_nan=False)
    with connection:
        return connection.execute("INSERT OR IGNORE INTO paper_alerts VALUES (?, ?)",
                                  (alert["market"], payload)).rowcount == 1


def main():
    parser = argparse.ArgumentParser(description="Run the offline BTC paper alert robot.")
    parser.add_argument("--inbox", type=Path, required=True, help="latest JSON snapshot, atomically replaced by a feed producer")
    parser.add_argument("--state", type=Path, required=True, help="private SQLite alert history outside the repo")
    parser.add_argument("--paper-budget", default="1", help="pretend dollars per alert, up to 5")
    parser.add_argument("--once", action="store_true", help="check once rather than polling every second")
    args = parser.parse_args()
    if not re.fullmatch(r"(?:[0-4](?:\.\d{1,4})?|5(?:\.0{1,4})?)", args.paper_budget) or Decimal(args.paper_budget) <= 0:
        parser.error("--paper-budget must be between $0 and $5, exclusive of zero")
    if args.state.resolve() == args.inbox.resolve():
        parser.error("inbox and state must be separate files")
    with sqlite3.connect(args.state) as history:
        while True:
            snapshot = read_snapshot(args.inbox)
            alert = candidate_alert(snapshot, datetime.now(timezone.utc), Decimal(args.paper_budget))
            if alert and _parse_time(alert["expiresAt"]) > datetime.now(timezone.utc) and remember(history, alert):
                if _parse_time(alert["expiresAt"]) > datetime.now(timezone.utc):
                    print(json.dumps(alert, allow_nan=False), flush=True)
            if args.once:
                return
            time.sleep(1)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
