"""Bounded stdin adapter for the local UI. Imports only the offline engine.

Replay changes the evaluation clock, never the strategy or snapshot timestamps.
"""
import hashlib
import json
import math
from pathlib import Path
import sys
from datetime import datetime, timezone

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from polybot_us import engine  # noqa: E402


def finite_tree(value, depth=0):
    if depth > 24:
        raise ValueError("Snapshot nesting exceeds 24 levels")
    if isinstance(value, float) and not math.isfinite(value):
        raise ValueError("Snapshot numbers must be finite")
    if isinstance(value, dict):
        for item in value.values():
            finite_tree(item, depth + 1)
    elif isinstance(value, list):
        for item in value:
            finite_tree(item, depth + 1)


def evaluate(payload):
    if not isinstance(payload, dict) or payload.get("mode") not in ("current", "replay"):
        raise ValueError("Select current or replay evaluation")
    snapshot = payload.get("snapshot")
    if not isinstance(snapshot, dict):
        raise ValueError("Snapshot must be a JSON object")
    finite_tree(snapshot)
    try:
        captured = engine._parse_time(snapshot.get("capturedAt"))
    except (ValueError, OverflowError):
        captured = None
    now = datetime.now(timezone.utc)
    if payload["mode"] == "replay":
        if captured is None:
            raise ValueError("Replay requires capturedAt with a time zone")
        now = captured
    try:
        result = engine.assess_snapshot(snapshot, now=now)
    except (AttributeError, TypeError, ValueError, KeyError, OverflowError, RecursionError):
        result = {"status": "SKIP", "reason": "Malformed snapshot data", "real_orders_enabled": False}
    config = {key: value for key, value in vars(engine).items() if key.isupper()}
    config_json = json.dumps(config, sort_keys=True, separators=(",", ":"), allow_nan=False)
    return {
        "assessment": result,
        "evaluatedAt": now.isoformat(),
        "snapshotAgeSeconds": (now - captured).total_seconds() if captured is not None else None,
        "engineVersion": hashlib.sha256(Path(engine.__file__).read_bytes()).hexdigest(),
        "configVersion": hashlib.sha256(config_json.encode()).hexdigest(),
        "config": config,
    }


def replay_dataset(snapshots):
    """Replay distinct observations in time order using the single-snapshot evaluator."""
    if not isinstance(snapshots, list) or not 1 <= len(snapshots) <= 40:
        raise ValueError("Use 1 to 40 snapshots")

    timeline = {}
    for snapshot in snapshots:
        if not isinstance(snapshot, dict):
            raise ValueError("Each replay item must be a snapshot")
        market = snapshot.get("market")
        slug = market.get("slug") if isinstance(market, dict) else None
        timestamp = snapshot.get("capturedAt")
        if not isinstance(slug, str) or not slug.strip() or len(slug) > 128:
            raise ValueError("Each snapshot requires a market slug")
        if not isinstance(timestamp, str) or len(timestamp) > 64:
            raise ValueError("Each snapshot requires a captured timestamp")
        captured = engine._parse_time(timestamp)
        key = (captured, slug)
        if key in timeline:
            raise ValueError("Duplicate market and capture time")
        timeline[key] = snapshot

    rows = []
    counts = {"PAPER_CANDIDATE": 0, "NO_EDGE": 0, "SKIP": 0}
    for captured, slug in sorted(timeline):
        snapshot = timeline[(captured, slug)]
        result = evaluate({"mode": "replay", "snapshot": snapshot})
        assessment = result["assessment"]
        selected = assessment.get("selected") or {}
        counts[assessment["status"]] += 1
        rows.append({
            "market": slug,
            "capturedAt": snapshot["capturedAt"],
            "evaluatedAt": result["evaluatedAt"],
            "status": assessment["status"],
            "reason": assessment["reason"][:300],
            "side": selected.get("side"),
            "netEdgeEstimate": selected.get("net_edge_per_contract_estimate"),
        })

    return {
        "rows": rows,
        "counts": counts,
        "engineVersion": result["engineVersion"],
        "configVersion": result["configVersion"],
        "ordersEnabled": False,
    }


def settle_simulation(terms):
    """Apply the existing counterfactual settlement to trusted candidate terms."""
    if not isinstance(terms, dict):
        raise ValueError("Simulation terms are required")
    numeric_fields = (
        "entry_ask", "fee_coefficient", "opening_brti_average",
        "closing_brti_average", "contracts", "slippage_per_contract", "max_paper_stake_usd",
    )
    for field in numeric_fields:
        value = terms.get(field)
        if type(value) not in (int, float) or not math.isfinite(value):
            raise ValueError("Simulation values must be finite numbers")
    if terms.get("side") not in ("UP", "DOWN"):
        raise ValueError("Invalid candidate side")

    ask = terms["entry_ask"]
    coefficient = terms["fee_coefficient"]
    contracts = terms["contracts"]
    slippage = terms["slippage_per_contract"]
    maximum = terms["max_paper_stake_usd"]
    if (
        not 0 < ask < 1 or not 0 <= coefficient <= 1
        or type(contracts) is not int or contracts <= 0
        or slippage < 0 or maximum <= 0
        or terms["opening_brti_average"] <= 0 or terms["closing_brti_average"] <= 0
    ):
        raise ValueError("Invalid simulation terms")

    fee = contracts * coefficient * ask * (1.0 - ask)
    # The engine reports a rounded cost. Enforce the cap on the full cost first.
    if contracts * (ask + slippage) + fee > maximum:
        return {"stakeLimitExceeded": True}
    result = engine.settle_paper_position(
        side=terms["side"],
        entry_ask=ask,
        fee_coefficient=coefficient,
        opening_brti_average=terms["opening_brti_average"],
        closing_brti_average=terms["closing_brti_average"],
        contracts=contracts,
        slippage_per_contract=slippage,
    )
    return {
        "outcome": result["outcome"],
        "wins": result["wins"],
        "entryCostUsd": result["entry_cost_usd"],
        "payoutUsd": result["payout_usd"],
        "pnlUsd": result["pnl_usd"],
        "feeUsd": round(fee, 4),
        "slippageUsd": round(contracts * slippage, 4),
        "verifiedOutcome": result["verified_outcome"],
        "ordersEnabled": result["real_orders_enabled"],
    }


if __name__ == "__main__":
    try:
        raw = sys.stdin.buffer.read(512 * 1024 + 1)
        if len(raw) > 512 * 1024:
            raise ValueError("Snapshot exceeds 512 KB")
        payload = json.loads(raw)
        mode = payload.get("mode") if isinstance(payload, dict) else None
        if mode == "dataset-replay":
            output = replay_dataset(payload.get("snapshots"))
        elif mode == "paper-settlement":
            output = settle_simulation(payload.get("terms"))
        else:
            output = evaluate(payload)
        print(json.dumps(output, allow_nan=False))
    except (ValueError, TypeError, OverflowError, RecursionError):
        print(json.dumps({"error": "Invalid snapshot or replay timestamp"}))
        sys.exit(2)
