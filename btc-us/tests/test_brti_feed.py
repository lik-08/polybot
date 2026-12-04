from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
import json
import tempfile
import unittest

from polybot_us.brti_feed import BRTIHistory, WS_URL, SUBSCRIBE, stream
from polybot_us.quote_bridge import combine
from polybot_us.alert_robot import candidate_alert
from test_quote_bridge import wire_input


NOW = datetime(2026,12,4,10,11,3,tzinfo=timezone.utc)


def frame(second, **custom):
    return {"type":"value","id":"BRTI","time":second*1000,"value":str(75100+(second%19)),**custom}


def sample_frames(now=NOW):
    end=int(now.timestamp())
    start=end//60*60 - 22*60
    return [frame(i) for i in range(start,end+1)]


class BRTIHistoryTests(unittest.TestCase):
    def test_contiguous_warmup_and_exact_provenance_in_robot(self):
        h=BRTIHistory()
        for row in sample_frames():
            self.assertTrue(h.update(row,NOW))
        data=h.snapshot(NOW)
        self.assertEqual(data["reference"]["source"],"CF Benchmarks BRTI")
        self.assertEqual(len(data["recentCandles"]),22)
        self.assertTrue(all(c["tickCount"]==60 for c in data["recentCandles"]))
        _, market, book = wire_input(NOW)
        alert = candidate_alert(combine(data,market,book,NOW),NOW)
        self.assertEqual(alert["type"],"PAPER_CANDIDATE")
        self.assertFalse(alert["realOrdersEnabled"])
        self.assertIsNone(h.snapshot(NOW+timedelta(seconds=11)))

    def test_future_other_index_missing_minute_and_duplicate_ticks(self):
        h=BRTIHistory()
        end=int(NOW.timestamp())
        self.assertFalse(h.update(frame(end+1),NOW))
        self.assertFalse(h.update(frame(end,id="BRR"),NOW))
        start=end//60*60 - 60
        for row in sample_frames():
            if not start <= row["time"]//1000 < start+10:
                h.update(row,NOW)
                h.update(row,NOW)
        self.assertIsNone(h.snapshot(NOW))

    def test_repeat_of_previous_value_removes_that_tick(self):
        h=BRTIHistory()
        end=int(NOW.timestamp())
        for row in sample_frames():
            h.update(row,NOW)
        h.update(frame(end,repeatOfPreviousValue=True),NOW)
        self.assertEqual(h.snapshot(NOW)["reference"]["observedAt"],
                         (NOW-timedelta(seconds=1)).isoformat())


class BRTIStreamTests(unittest.IsolatedAsyncioTestCase):
    async def test_subscribe_write_and_revoke_on_disconnect(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/"reference.json"
            frames=iter(sample_frames())
            class FixtureSocket:
                async def send(self,message):
                    assert json.loads(message)==SUBSCRIBE
                async def recv(self):
                    row=next(frames,None)
                    if row is None:
                        assert json.loads(path.read_text())["reference"]["source"]=="CF Benchmarks BRTI"
                        raise OSError("synthetic drop")
                    return json.dumps(row)
            @asynccontextmanager
            async def connect(url,*,additional_headers,**kwargs):
                self.assertEqual(url,WS_URL)
                self.assertEqual(additional_headers,{"Authorization":"Basic synthetic"})
                yield FixtureSocket()
            with self.assertRaises(OSError):
                await stream(path,connect,"Basic synthetic",now=lambda:NOW)
            self.assertEqual(json.loads(path.read_text())["dataCheck"]["state"],"SKIP")
