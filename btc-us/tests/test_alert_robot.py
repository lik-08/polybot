import json
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

from polybot_us.alert_robot import candidate_alert
from test_engine import sample


def snapshot(now, remaining=240, minutes=15):
    x = sample()
    end = now + timedelta(seconds=remaining)
    start = end - timedelta(minutes=minutes)
    event = "btc-updown-" + str(minutes) + "m-" + start.strftime("%Y-%m-%d-%H%Mz")
    x["capturedAt"] = now.isoformat()
    x["market"].update(event=event, slug="cpc-" + event, windowStart=start.isoformat(),
                       windowEnd=end.isoformat(), minimumTradeQty=0.01)
    x["reference"]["observedAt"] = now.isoformat()
    x["quotes"].update(bookTimestamp=(now - timedelta(seconds=1)).isoformat(),
                       asks=[{"price": 0.62, "quantity": 5}], bids=[{"price": 0.60, "quantity": 5}])
    latest = int(now.timestamp() // 60 * 60) - 60
    for index, candle in enumerate(reversed(x["recentCandles"])):
        candle["time"] = latest - index * 60
    return x


class AlertRobotTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 4, 10, 0, tzinfo=timezone.utc)

    def test_paper_only_uses_price_depth_and_budget(self):
        x = snapshot(self.now)
        result = candidate_alert(x, self.now)
        self.assertIsNotNone(result)
        self.assertEqual(result["side"], "UP")
        self.assertEqual(result["paperContracts"], 1)
        self.assertEqual(result["maxQuoteUsd"], "0.62")
        self.assertLess(Decimal(result["paperCostUsd"]), Decimal("1"))
        self.assertFalse(result["realOrdersEnabled"])
        self.assertIsNone(candidate_alert(x, self.now, budget=Decimal("0.50")))
        self.assertIsNone(candidate_alert(x, self.now, budget=Decimal("5.01")))

    def test_down_uses_complementary_bid_depth(self):
        x = snapshot(self.now)
        x["reference"]["price"] = 74800
        x["quotes"].update(upBuy=0.40, upSell=0.38, downBuy=0.6200000000000001,
                           downSell=0.60, bids=[{"price": 0.38, "quantity": 2}])
        result = candidate_alert(x, self.now)
        self.assertEqual(result["side"], "DOWN")
        self.assertEqual(result["maxQuoteUsd"], "0.62")

    def test_stale_depth_and_timing_fail_closed(self):
        for seconds, minutes in [(301, 15), (120, 15), (121, 15), (100, 5)]:
            self.assertIsNone(candidate_alert(snapshot(self.now, seconds, minutes), self.now))
        x = snapshot(self.now)
        x["quotes"]["bookTimestamp"] = (self.now - timedelta(seconds=11)).isoformat()
        self.assertIsNone(candidate_alert(x, self.now))
        x = snapshot(self.now)
        x["quotes"]["asks"][0]["quantity"] = 0.5
        self.assertIsNone(candidate_alert(x, self.now))

    def test_process_polls_and_deduplicates_after_restart(self):
        with tempfile.TemporaryDirectory() as directory:
            inbox, state = Path(directory) / "snapshot.json", Path(directory) / "alerts.db"
            command = [sys.executable, "-B", "-m", "polybot_us.alert_robot", "--inbox",
                       str(inbox), "--state", str(state)]
            with tempfile.TemporaryFile() as out:
                process = subprocess.Popen(command, stdout=out)
                try:
                    now = datetime.now(timezone.utc)
                    source = inbox.with_suffix(".tmp")
                    source.write_text(json.dumps(snapshot(now)), encoding="utf-8")
                    source.replace(inbox)
                    deadline = time.monotonic() + 5
                    while out.tell() == 0 and time.monotonic() < deadline:
                        time.sleep(0.05)
                    out.seek(0)
                    self.assertEqual(json.loads(out.readline())["type"], "PAPER_CANDIDATE")
                finally:
                    process.terminate()
                    process.wait(timeout=5)
            restarted = subprocess.check_output(command + ["--once"], timeout=5)
            self.assertEqual(restarted, b"")
            with sqlite3.connect(state) as database:
                self.assertEqual(database.execute("SELECT COUNT(*) FROM paper_alerts").fetchone()[0], 1)


if __name__ == "__main__":
    unittest.main()
