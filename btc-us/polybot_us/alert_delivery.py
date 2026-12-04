"""Read the newest unexpired paper alert for a local notification consumer."""
from datetime import datetime, timezone
import json
import sqlite3

from .engine import _parse_time


def latest_pending(database, now=None):
    """Return one unexpired card with measured age. This does not send a push."""
    now = now or datetime.now(timezone.utc)
    if now.utcoffset() is None:
        raise ValueError("delivery clock must include UTC offset")
    with sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True) as connection:
        rows = connection.execute("SELECT payload FROM paper_alerts ORDER BY rowid DESC LIMIT 32")
        for (payload,) in rows:
            try:
                alert = json.loads(payload)
                if alert["type"] != "PAPER_CANDIDATE" or alert["realOrdersEnabled"] is not False:
                    continue
                sent_by = _parse_time(alert["expiresAt"])
                created = _parse_time(alert["evaluatedAt"])
                if created <= now < sent_by:
                    return {**alert, "localDeliveryAgeMs": round((now - created).total_seconds() * 1000, 1)}
            except (KeyError, TypeError, ValueError, AttributeError):
                continue
    return None


def main():
    import argparse
    from pathlib import Path

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--state", type=Path, required=True)
    args = parser.parse_args()
    try:
        alert = latest_pending(args.state)
    except sqlite3.OperationalError:
        alert = None
    if alert:
        print(json.dumps(alert, allow_nan=False))


if __name__ == "__main__":
    main()
