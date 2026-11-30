"""One-shot, anonymous BTC market discovery and quote inspection. No orders."""
from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
import json
from typing import Any

from .engine import MAX_BOOK_AGE
from .us_probe import probe_market


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def timestamp(value: str) -> datetime:
    stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if stamp.tzinfo is None:
        raise ValueError("timestamp requires a timezone")
    return stamp.astimezone(timezone.utc)


def is_current(market: dict[str, Any], now: datetime) -> bool:
    try:
        terms = market["assetPriceTerms"]
        start, end = timestamp(terms["windowStart"]), timestamp(terms["windowEnd"])
        return (
            market.get("active") is True and market.get("closed") is False
            and terms["asset"]["symbol"].lower() == "btc"
            and terms["indexSymbol"] == "BRTI" and terms["horizon"] == "15m"
            and terms["marketType"] == "ASSET_PRICE_MARKET_TYPE_UP_DOWN"
            and (end - start).total_seconds() == 900 and start <= now < end
        )
    except (KeyError, TypeError, ValueError, AttributeError):
        return False


def select_current_market(response: dict[str, Any], now: datetime) -> str | None:
    slugs = {
        market["slug"]
        for event in response.get("events", [])
        for market in event.get("markets", [])
        if is_current(market, now) and isinstance(market.get("slug"), str)
    }
    # Conflicting matches need investigation; do not silently choose the first.
    return next(iter(slugs)) if len(slugs) == 1 else None


def skip(reason: str, **fields: Any) -> dict[str, Any]:
    return {"status": "SKIP", "reason": reason, "orders_enabled": False, **fields}


def price(level: dict[str, Any]) -> Decimal:
    if level["px"]["currency"] != "USD":
        raise ValueError("unexpected price currency")
    p, q = Decimal(str(level["px"]["value"])), Decimal(str(level["qty"]))
    if not p.is_finite() or not q.is_finite() or not 0 < p < 1 or q <= 0:
        raise ValueError("invalid price or quantity")
    return p


def summarize(observation: dict[str, Any], now: datetime) -> dict[str, Any]:
    if observation.get("status") != "OBSERVED_UNVERIFIED":
        return observation
    try:
        slug = observation["marketSlug"]
        market = observation["market"]["market"]
        book = observation["orderBook"]
        bbo = observation["bestBidOffer"]
        if any(item.get(key) != slug for item, key in (
            (market, "slug"), (book, "marketSlug"), (bbo, "marketSlug")
        )):
            return skip("market and quote identifiers do not match", marketSlug=slug)
        if not is_current(market, now):
            return skip("contract is no longer a current open BTC 15-minute market", marketSlug=slug)
        if book.get("state") != "MARKET_STATE_OPEN" or bbo.get("state") != "MARKET_STATE_OPEN":
            return skip("order book is not confirmed open", marketSlug=slug)
        age = (now - timestamp(book["transactTime"])).total_seconds()
        if not 0 <= age <= MAX_BOOK_AGE:
            return skip("order book timestamp is stale or in the future", marketSlug=slug,
                        bookAgeSeconds=round(age, 3), maximumBookAgeSeconds=MAX_BOOK_AGE)
        if not book.get("bids") or not book.get("offers"):
            return skip("order book has no two-sided depth", marketSlug=slug)
        bid = max(price(level) for level in book["bids"])
        ask = min(price(level) for level in book["offers"])
        if bid > ask:
            return skip("order book prices are crossed", marketSlug=slug)
        terms = market["assetPriceTerms"]
        return {
            "status": "OBSERVED_UNVERIFIED", "marketSlug": slug,
            "capturedAt": observation["capturedAt"],
            "windowStart": terms["windowStart"], "windowEnd": terms["windowEnd"],
            "bookBid": str(bid), "bookAsk": str(ask), "spread": str(ask - bid),
            "bookTimestamp": book["transactTime"], "bookAgeSeconds": round(age, 3),
            "orders_enabled": False,
            "note": "One-time quote check only. Live BRTI and paper assessment are not connected.",
        }
    except (KeyError, TypeError, ValueError, AttributeError, ArithmeticError):
        return skip("missing or malformed market, timestamp, or order-book data")


def check_current(client: Any) -> dict[str, Any]:
    try:
        response = client.search.query({"query": "BTC Up or Down 15m", "status": "active", "limit": 20})
        slug = select_current_market(response, utc_now())
        if slug is None:
            return skip("search returned no unique current BTC contract; run again shortly")
        observation = probe_market(slug, client)
        # Recheck the window after network calls in case a rollover occurred.
        return summarize(observation, utc_now())
    except Exception as exc:
        return skip("official US public lookup failed", error_type=type(exc).__name__)


def main() -> None:
    try:
        from polymarket_us import PolymarketUS
    except ImportError:
        print(json.dumps(skip("Install the official SDK: py -m pip install polymarket-us"), indent=2))
        return
    with PolymarketUS(timeout=15, max_retries=0) as client:
        print(json.dumps(check_current(client), indent=2))


if __name__ == "__main__":
    main()
