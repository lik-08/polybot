"""Publish entitled CF Benchmarks BRTI ticks as private paper-robot input."""
from __future__ import annotations

import argparse
import asyncio
from base64 import b64encode
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
import json
import os
from pathlib import Path

from .quote_bridge import publish
from .engine import MAX_REFERENCE_AGE

WS_URL = "wss://www.cfbenchmarks.com/ws/v4"
SUBSCRIBE = {"type":"subscribe", "id":"BRTI", "stream":"value", "maxResolution":"PER_SECOND"}
SOURCE = "CF Benchmarks BRTI"


class BRTIHistory:
    def __init__(self):
        self.ticks = {}

    def update(self, frame, now):
        try:
            if frame.get("type") != "value" or frame.get("id") != "BRTI":
                return False
            raw = frame["time"]
            if type(raw) not in (int,str) or not str(raw).isdigit() or len(str(raw)) != 13:
                return False
            seconds, fraction = divmod(int(raw), 1000)
            value = Decimal(str(frame["value"]))
            if fraction or seconds > now.timestamp() or now.timestamp() - seconds >= 3720:
                return False
            if frame.get("repeatOfPreviousValue") is True or not value.is_finite() or not 0 < value < 1_000_000_000:
                self.ticks.pop(seconds,None)
                return False
            self.ticks[seconds] = value
            self.ticks = {s:v for s,v in self.ticks.items() if now.timestamp() - s < 3720}
            return True
        except (AttributeError, KeyError, TypeError, ValueError, InvalidOperation, OverflowError):
            return False

    def snapshot(self, now):
        if not self.ticks:
            return None
        second = max(self.ticks)
        if not 0 <= now.timestamp() - second <= MAX_REFERENCE_AGE:
            return None
        current = int(now.timestamp()) // 60 * 60
        bars = []
        # Require contiguous recent complete-minute buckets; never fill missing ticks.
        for start in range(current - 60, current - 3661, -60):
            ticks = sorted(s for s in range(start,start+60) if s in self.ticks)
            if len(ticks) < 55:
                break
            bars.append({"time":start,"close":str(self.ticks[ticks[-1]]),"tickCount":len(ticks)})
        if len(bars) < 21:
            return None
        return {
            "reference":{"source":SOURCE,"observedAt":datetime.fromtimestamp(second,timezone.utc).isoformat(),
                         "price":str(self.ticks[second])},
            "chart":{"source":"brti","interval":"1M"},
            "recentCandles":bars[::-1],
        }


def invalidate(output):
    publish(output, {"dataCheck":{"state":"SKIP"},"reason":"BRTI stream not ready"})


async def stream(output, connect, auth, *, now=lambda: datetime.now(timezone.utc)):
    history = BRTIHistory()
    invalidate(output)
    try:
        async with connect(WS_URL, additional_headers={"Authorization":auth},
                           open_timeout=6, close_timeout=2, max_size=8192, ping_interval=20, proxy=None) as socket:
            await socket.send(json.dumps(SUBSCRIBE))
            while True:
                frame = json.loads(await asyncio.wait_for(socket.recv(), timeout=MAX_REFERENCE_AGE))
                if isinstance(frame,dict) and frame.get("type") == "subscribe" and frame.get("success") is False:
                    raise PermissionError("BRTI subscription not authorized")
                current = now()
                history.update(frame,current)
                # An invalidated latest tick can remove a formerly usable observation.
                snapshot = history.snapshot(current)
                if snapshot is None:
                    invalidate(output)
                else:
                    publish(output,snapshot)
    finally:
        invalidate(output)


async def run(output, connect, auth):
    from websockets.exceptions import InvalidStatus, WebSocketException

    delay = 2
    while True:
        try:
            await stream(output,connect,auth)
        except InvalidStatus as error:
            if error.response.status_code in (401,403):
                raise PermissionError("CF Benchmarks credentials were not authorized") from None
            print(f"BRTI service HTTP {error.response.status_code}; waiting to reconnect.",flush=True)
        except (OSError, WebSocketException, ValueError):
            print("BRTI disconnected or stale; no reference published. Waiting to reconnect.",flush=True)
        await asyncio.sleep(delay)
        delay = min(delay*2,60)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output",required=True,type=Path,help="private BRTI reference output file")
    args = parser.parse_args()
    user,key = os.getenv("POLYBOT_CFB_USER"),os.getenv("POLYBOT_CFB_KEY")
    if not user or not key or ":" in user:
        parser.exit(2,"Continuous BRTI is not configured. Licensed read-only access is required.\n")
    try:
        from websockets.asyncio.client import connect
    except ImportError:
        parser.exit(2,"Install optional websockets==16.0 in the runner environment.\n")
    auth = "Basic " + b64encode(f"{user}:{key}".encode()).decode("ascii")
    try:
        asyncio.run(run(args.output,connect,auth))
    except PermissionError:
        parser.exit(2,"CF Benchmarks did not authorize the BRTI connection.\n")
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
