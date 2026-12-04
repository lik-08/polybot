from datetime import timedelta
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest

from polybot_us.alert_delivery import latest_pending
from polybot_us.quote_bridge import clock, collect, current_ids
from test_alert_robot import snapshot


def wire_input(now):
    slug, event = current_ids(now)
    start = now.replace(second=0, microsecond=0, minute=(now.minute // 15) * 15)
    end = start + timedelta(minutes=15)
    reference = snapshot(now)
    market = {"market": {
        "slug": slug, "active": True, "closed": False, "feeCoefficient": 0.095, "minimumTradeQty": 0.01,
        "assetPriceTerms": {"asset": {"symbol": "btc"}, "indexSymbol": "BRTI", "horizon": "15m",
            "windowStart": start.isoformat(), "windowEnd": end.isoformat(),
            "marketType": "ASSET_PRICE_MARKET_TYPE_UP_DOWN", "priceToBeat": {"value":"75000","currency":"USD"}}}}
    book = {"marketData": {"marketSlug": slug, "state": "MARKET_STATE_OPEN",
        "transactTime": (now - timedelta(seconds=1)).isoformat(),
        "bids": [{"px": {"value":"0.60","currency":"USD"}, "qty":"8"}],
        "offers": [{"px": {"value":"0.62","currency":"USD"}, "qty":"8"}]}}
    return reference, market, book


class QuoteBridgeTests(unittest.TestCase):
    def test_bridge_robot_outbox_and_expiry(self):
        # Freeze a time inside the desired window; test the pipeline as three independent stages.
        from datetime import datetime, timezone
        from polybot_us.alert_robot import candidate_alert, read_snapshot, remember
        now = datetime(2026,12,4,10,11,0,tzinfo=timezone.utc)
        reference, market, book = wire_input(now)
        get = lambda path: book if path.endswith("/book") else market
        with tempfile.TemporaryDirectory() as raw:
            root = Path(raw)
            inbox, state = root/"inbox.json", root/"paper.sqlite"
            self.assertEqual(collect(inbox, reference, get=get, now=lambda: now)["status"],"OBSERVED_PAPER_INPUT")
            alert = candidate_alert(read_snapshot(inbox), now)
            self.assertIsNotNone(alert)
            with sqlite3.connect(state) as connection:
                self.assertTrue(remember(connection, alert))
                self.assertFalse(remember(connection, alert))
            delivery = latest_pending(state, now + timedelta(milliseconds=125))
            self.assertEqual(delivery["localDeliveryAgeMs"],125)
            self.assertFalse(delivery["realOrdersEnabled"])
            self.assertIsNone(latest_pending(state, now + timedelta(seconds=30)))

    def test_stale_reference_and_stale_quote_replace_old_inbox(self):
        now = clock()
        reference, market, book = wire_input(now)
        get = lambda path: book if path.endswith("/book") else market
        with tempfile.TemporaryDirectory() as raw:
            inbox = Path(raw)/"inbox"
            inbox.write_text('{"oldCandidate":true}')
            reference["reference"]["observedAt"] = (now - timedelta(seconds=30)).isoformat()
            outcome = collect(inbox, reference, get=get, now=lambda: now)
            self.assertEqual(outcome["reason"], "BRTI input stale or future")
            self.assertEqual(json.loads(inbox.read_text())["dataCheck"]["state"],"SKIP")
            reference["reference"]["observedAt"] = now.isoformat()
            book["marketData"]["transactTime"] = (now - timedelta(seconds=40)).isoformat()
            self.assertEqual(collect(inbox, reference, get=get, now=lambda: now)["reason"],
                             "exchange quote stale or future")
            book["marketData"]["transactTime"] = now.isoformat()
            book["marketData"]["marketSlug"] = "wrong-market"
            self.assertEqual(collect(inbox, reference, get=get, now=lambda: now)["reason"],"market/book mismatch")

    def test_running_robot_local_delivery_latency(self):
        # A temporary test feed and fixed in-window clock for the child; wall time measures transport only.
        from datetime import datetime, timezone
        now = datetime(2026,12,4,10,11,0,tzinfo=timezone.utc)
        reference, market, book = wire_input(now)
        with tempfile.TemporaryDirectory() as raw:
            inbox, state = Path(raw)/"inbox.json", Path(raw)/"paper.sqlite"
            child = """from datetime import datetime,timezone
import sys
from polybot_us import alert_robot
class TestClock(datetime):
    @classmethod
    def now(cls, tz=None):
        return cls(2026,12,4,10,11,tzinfo=timezone.utc)
alert_robot.datetime=TestClock
sys.argv=sys.argv[1:]
alert_robot.main()
"""
            with tempfile.TemporaryFile() as stdout:
                robot = subprocess.Popen([sys.executable, "-B", "-c", child, "alert_robot",
                                          "--inbox", str(inbox), "--state", str(state)], stdout=stdout)
                try:
                    time.sleep(0.1)
                    start = time.monotonic()
                    collect(inbox, reference, get=lambda path: book if path.endswith('/book') else market,
                            now=lambda: now)
                    alert = None
                    while time.monotonic() - start < 4:
                        try:
                            alert = latest_pending(state, now+timedelta(seconds=1))
                        except sqlite3.OperationalError:
                            pass
                        if alert:
                            break
                        time.sleep(0.025)
                    latency = time.monotonic() - start
                    self.assertIsNotNone(alert)
                    print(f"local synthetic bridge → robot → delivery read: {latency:.3f}s")
                finally:
                    robot.terminate()
                    robot.wait(timeout=4)
