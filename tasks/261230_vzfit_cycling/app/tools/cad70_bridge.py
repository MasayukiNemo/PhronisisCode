#!/usr/bin/env python3
"""Local BLE bridge for iGPSPORT CAD70 -> browser app.

Why: Web Bluetooth's navigator.bluetooth.getDevices() is still behind a Chrome flag, so a
web page normally has to show the device chooser again after every reload. This tiny
local server keeps the BLE connection itself and exposes the latest cadence over HTTP:

    python tools/cad70_bridge.py

The web app polls http://127.0.0.1:8765/cadence about every 0.8 s. If the bridge answers, the
app uses it automatically (no device chooser, survives browser reloads). If it is not
running, the app falls back to the normal Web Bluetooth flow unchanged. The bridge is
intended for local use only (bound to 127.0.0.1, no authentication).

Requires: Python 3.9+ and `pip install bleak` (already used for the initial CAD70 test).
"""
from __future__ import annotations

import asyncio
import json
import os
import struct
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

try:
    from bleak import BleakClient, BleakScanner
except ImportError:  # pragma: no cover
    raise SystemExit("bleak is not installed. Run: pip install bleak")

CSC_SERVICE = "00001816-0000-1000-8000-00805f9b34fb"
CSC_MEASUREMENT = "00002a5b-0000-1000-8000-00805f9b34fb"
HOST = "127.0.0.1"
PORT = int(os.environ.get("CAD70_BRIDGE_PORT", "8765"))
NAME_PREFIX = os.environ.get("CAD70_NAME_PREFIX", "CAD70")
CADENCE_TIMEOUT_S = 2.5


class CadenceTracker:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.connected = False
        self._reset_unlocked()

    def _reset_unlocked(self) -> None:
        self.prev: tuple[int, int] | None = None
        self.last_rpm = 0.0
        self.last_notify = 0.0
        self.last_move_at = 0.0
        self.last_move_interval = 0.0
        self.last_rev: int | None = None

    def reset(self) -> None:
        with self._lock:
            self._reset_unlocked()

    def set_connected(self, ok: bool) -> None:
        with self._lock:
            self.connected = ok
            if not ok:
                self._reset_unlocked()

    def feed(self, data: bytes) -> None:
        if len(data) < 1:
            return
        flags = data[0]
        # Crank revolution data must be present (bit 1).
        if not (flags & 0x02):
            return
        offset = 1
        # Wheel revolution data (bit 0) precedes crank data when present.
        if flags & 0x01:
            offset += 6
        if len(data) < offset + 4:
            return
        rev, crank_time = struct.unpack_from("<HH", data, offset)
        now = time.monotonic()
        with self._lock:
            if self.last_notify > 0 and now - self.last_notify > CADENCE_TIMEOUT_S:
                self.prev = None
                self.last_rpm = 0.0
                self.last_rev = None
                self.last_move_interval = 0.0
                self.last_move_at = now
            if self.last_rev is not None and rev != self.last_rev:
                interval = now - self.last_move_at
                if 0 < interval <= CADENCE_TIMEOUT_S:
                    self.last_move_interval = interval
                self.last_move_at = now
            elif self.last_rev is None:
                self.last_move_at = now
                self.last_move_interval = 0.0
            self.last_rev = rev
            if self.prev is not None:
                prev_rev, prev_time = self.prev
                d_rev = (rev - prev_rev) % 0x10000
                d_time = (crank_time - prev_time) % 0x10000
                if d_time != 0:
                    if d_rev > 0x8000:
                        rpm = 0.0
                    else:
                        rpm = d_rev / (d_time / 1024.0) * 60.0
                    self.last_rpm = max(0.0, min(240.0, rpm))
            self.prev = (rev, crank_time)
            self.last_notify = now

    def snapshot(self) -> dict:
        now = time.monotonic()
        with self._lock:
            rpm = 0.0
            if self.connected and self.last_notify > 0 and self.last_move_at > 0:
                if now - self.last_notify <= CADENCE_TIMEOUT_S:
                    move_timeout = (
                        min(CADENCE_TIMEOUT_S, max(1.0, self.last_move_interval * 2.2))
                        if self.last_move_interval > 0
                        else CADENCE_TIMEOUT_S
                    )
                    if now - self.last_move_at <= move_timeout:
                        rpm = self.last_rpm
            return {"ok": True, "sensor": self.connected, "rpm": round(rpm, 1)}


TRACKER = CadenceTracker()


class Handler(BaseHTTPRequestHandler):
    server_version = "Cad70Bridge/1.0"

    def log_message(self, fmt: str, *args) -> None:  # noqa: A002
        return

    def _send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802
        path = self.path.split("?", 1)[0]
        if path == "/cadence":
            self._send_json(200, TRACKER.snapshot())
        elif path == "/":
            self._send_json(200, {"ok": True, "service": "cad70-bridge", "endpoint": "/cadence"})
        else:
            self._send_json(404, {"ok": False})


def matches_target(device, advertisement) -> bool:
    name = device.name or (advertisement.local_name if advertisement else None) or ""
    if name.upper().startswith(NAME_PREFIX.upper()):
        return True
    uuids = [
        str(u).lower()
        for u in ((getattr(advertisement, "service_uuids", None) if advertisement else None) or [])
    ]
    # Also accept the full 128-bit CSC UUID when present in advertisements.
    return CSC_SERVICE in uuids


async def ble_loop() -> None:
    last_note = 0.0
    last_search_log = 0.0

    def note(msg: str) -> None:
        nonlocal last_note
        now = time.monotonic()
        if now - last_note > 1.5:
            last_note = now
            print(f"[bridge] {msg}", flush=True)

    while True:
        try:
            device = await BleakScanner.find_device_by_filter(matches_target, timeout=4.0)
        except Exception as e:  # adapter off, permission, etc.
            note(f"scan error: {e}")
            await asyncio.sleep(2.0)
            continue
        if device is None:
            now = time.monotonic()
            if now - last_search_log > 30.0:
                last_search_log = now
                print(
                    "[bridge] searching for CAD70 (wake it by turning the pedal)...",
                    flush=True,
                )
            await asyncio.sleep(0.5)
            continue
        print(f"[bridge] connecting to {device.name or device.address} ...", flush=True)
        try:
            async with BleakClient(device, timeout=10.0) as client:
                TRACKER.reset()
                await client.start_notify(CSC_MEASUREMENT, lambda _c, data: TRACKER.feed(bytes(data)))
                TRACKER.set_connected(True)
                print(f"[bridge] connected: {device.name or device.address}", flush=True)
                while client.is_connected:
                    await asyncio.sleep(0.5)
        except Exception as e:
            note(f"connect/notify error: {e}")
        finally:
            TRACKER.set_connected(False)
        print("[bridge] disconnected; will reconnect on next advertisement", flush=True)
        await asyncio.sleep(1.0)


def main() -> None:
    try:
        httpd = ThreadingHTTPServer((HOST, PORT), Handler)
    except OSError as e:
        raise SystemExit(f"Cannot listen on {HOST}:{PORT}: {e}")
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    print(
        f"[bridge] listening on http://{HOST}:{PORT}/cadence (Ctrl+C to stop). "
        "Wake CAD70 by turning the pedal.",
        flush=True,
    )
    try:
        asyncio.run(ble_loop())
    except KeyboardInterrupt:
        print("\n[bridge] stopped", flush=True)


if __name__ == "__main__":
    main()
