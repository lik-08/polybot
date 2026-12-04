"""Pair anonymous Polymarket US quotes with an authorized local BRTI input."""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from decimal import Decimal
import json
import os
from pathlib import Path
import tempfile
import time
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener

from .alert_robot import LIMIT, read_snapshot
from .engine import BRTI_SOURCES, MAX_BOOK_AGE, MAX_REFERENCE_AGE, _parse_time

HOST = "https://gateway.polymarket.us"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def clock():
    return datetime.now(timezone.utc)


def get_json(path):
    opener = build_opener(NoRedirect)
    with opener.open(Request(HOST + path, headers={"Accept": "application/json"}), timeout=3) as response:
        data = response.read(LIMIT + 1)
    if len(data) > LIMIT:
        raise ValueError("oversized response")
    return json.loads(data)


def current_ids(now):
    start = datetime.fromtimestamp(int(now.timestamp()) // 900 * 900, timezone.utc)
    event = start.strftime("btc-updown-15m-%Y-%m-%d-%H%Mz")
    return "cpc-" + event, event


def usd_number(value):
    if value["currency"] != "USD":
        raise ValueError("unexpected currency")
    number = Decimal(str(value["value"]))
    if not number.is_finite() or number <= 0:
        raise ValueError("invalid USD value")
    return number


def levels(data):
    cleaned = []
    for row in data:
        quote = usd_number(row["px"])
        qty = Decimal(str(row["qty"]))
        if quote >= 1 or not qty.is_finite() or qty <= 0:
            raise ValueError("invalid book level")
        cleaned.append({"price": str(quote), "quantity": str(qty)})
    if not cleaned:
        raise ValueError("empty book side")
    return cleaned


def combine(reference_input, market_response, book_response, now):
    """Return a locally assembled snapshot. Never use local receipt as exchange time."""
    if not isinstance(reference_input, dict):
        raise ValueError("authorized BRTI input missing")
    market, book = market_response["market"], book_response["marketData"]
    terms = market["assetPriceTerms"]
    slug, event = current_ids(now)
    if market["slug"] != slug or book["marketSlug"] != slug:
        raise ValueError("market/book mismatch")
    if (market["active"] is not True or market["closed"] is not False or
            book["state"] != "MARKET_STATE_OPEN" or terms["asset"]["symbol"].lower() != "btc" or
            terms["indexSymbol"] != "BRTI" or terms["horizon"] != "15m" or
            terms["marketType"] != "ASSET_PRICE_MARKET_TYPE_UP_DOWN"):
        raise ValueError("unexpected or closed market")
    start, end = _parse_time(terms["windowStart"]), _parse_time(terms["windowEnd"])
    if not (start <= now < end and (end - start).total_seconds() == 900
            and start.strftime("btc-updown-15m-%Y-%m-%d-%H%Mz") == event):
        raise ValueError("window mismatch")
    stamp = _parse_time(book["transactTime"])
    age = (now - stamp).total_seconds()
    if not 0 <= age < MAX_BOOK_AGE:
        raise ValueError("exchange quote stale or future")
    ref = reference_input["reference"]
    chart = reference_input["chart"]
    if ref["source"] not in BRTI_SOURCES or chart["source"] != "brti" or chart["interval"] != "1M":
        raise ValueError("BRTI input missing or incorrect")
    if not 0 <= (now - _parse_time(ref["observedAt"])).total_seconds() <= MAX_REFERENCE_AGE:
        raise ValueError("BRTI input stale or future")
    bids, asks = levels(book["bids"]), levels(book["offers"])
    bid = max(Decimal(row["price"]) for row in bids)
    ask = min(Decimal(row["price"]) for row in asks)
    if bid > ask:
        raise ValueError("book is crossed")
    return {
        "capturedAt": now.isoformat(),
        "market": {"slug": slug, "event": event, "windowStart": terms["windowStart"],
                   "windowEnd": terms["windowEnd"], "priceToBeat": str(usd_number(terms["priceToBeat"])),
                   "feeCoefficient": market["feeCoefficient"], "minimumTradeQty": market["minimumTradeQty"]},
        "reference": {key: ref[key] for key in ("source", "observedAt", "price")},
        "quotes": {"bookState": book["state"], "bookTimestamp": stamp.isoformat(), "bookAgeSeconds": age,
                   "upBuy": str(ask), "upSell": str(bid), "downBuy": str(1-bid), "downSell": str(1-ask),
                   "bids": bids, "asks": asks},
        "chart": {"source": "brti", "interval": "1M"},
        "recentCandles": [{key: bar[key] for key in ("close", "tickCount", "time")}
                          for bar in reference_input["recentCandles"][-61:]],
        "dataCheck": {"state": "BRIDGED_PAPER_INPUT"},
    }


def publish(path, payload):
    data = json.dumps(payload, separators=(",", ":"), allow_nan=False).encode()
    if len(data) > LIMIT:
        raise ValueError("oversized assembled snapshot")
    temp = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
            temp = Path(stream.name)
            stream.write(data)
        os.replace(temp, path)
    finally:
        if temp is not None:
            temp.unlink(missing_ok=True)


def collect(output, reference, *, get=get_json, now=clock):
    # Publish a SKIP if any current input is unavailable; never leave an old candidate active.
    slug, _ = current_ids(now())
    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            metadata = pool.submit(get, f"/v1/market/slug/{slug}")
            book = pool.submit(get, f"/v1/markets/{slug}/book")
            market_data, book_data = metadata.result(), book.result()
        incoming = combine(reference, market_data, book_data, now())
        publish(output, incoming)
        return {"status": "OBSERVED_PAPER_INPUT", "slug": slug,
                "bookAgeSeconds": round(incoming["quotes"]["bookAgeSeconds"], 3)}
    except (ArithmeticError, AttributeError, KeyError, TypeError, ValueError, OSError) as error:
        publish(output, {"dataCheck": {"state": "SKIP"}, "capturedAt": now().isoformat()})
        reason = f"public feed HTTP {error.code}" if isinstance(error, HTTPError) else (
            str(error) if type(error) is ValueError and str(error) in {
                "authorized BRTI input missing", "BRTI input stale or future",
                "exchange quote stale or future", "market/book mismatch",
                "unexpected or closed market", "window mismatch"
            } else "feed data unavailable or invalid")
        return {"status": "SKIP", "slug": slug, "reason": reason}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reference", type=Path, required=True)
    parser.add_argument("--inbox", type=Path, required=True)
    parser.add_argument("--once", action="store_true")
    args = parser.parse_args()
    if args.reference.resolve() == args.inbox.resolve():
        parser.error("reference and inbox must be separate files")
    while True:
        print(json.dumps(collect(args.inbox, read_snapshot(args.reference))), flush=True)
        if args.once:
            return
        time.sleep(5)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
