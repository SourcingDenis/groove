# SPDX-License-Identifier: GPL-2.0-or-later
"""The line to Groove Link: one JSON message a line, over TCP on this computer. Nothing here waits, for Live's tick is short."""

import json
import socket

PORT = 17422
#: ticks between two tries while Groove Link is not running
RETRY = 20
#: a program that stops reading is left rather than fed for ever
BACKLOG = 4 * 1024 * 1024
#: and nothing it says is ever this long
LINE = 64 * 1024


def dial(port=PORT):
    """A connected socket that does not block, or None when nobody listens."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.settimeout(0.05)  # on this computer a port answers or refuses at once
    try:
        sock.connect(("127.0.0.1", port))
    except OSError:
        sock.close()
        return None
    sock.setblocking(False)
    return sock


class Wire(object):
    def __init__(self, dial=dial):
        self._dial = dial
        self._sock = None
        self._wait = 0
        self._in = b""
        self._out = b""

    @property
    def connected(self):
        return self._sock is not None

    def poll(self):
        """One tick: (True if the line has just been made, what the program said)."""
        fresh = False
        if self._sock is None:
            if self._wait > 0:
                self._wait -= 1
                return False, []
            self._sock = self._dial()
            if self._sock is None:
                self._wait = RETRY
                return False, []
            self.send({"t": "live", "v": 1})
            fresh = True
        heard = self._read()
        self._flush()
        return fresh, heard

    def send(self, message):
        if self._sock is None:
            return
        self._out += json.dumps(message, separators=(",", ":")).encode("ascii") + b"\n"
        if len(self._out) > BACKLOG:
            self.close()
            return
        self._flush()

    def close(self):
        if self._sock is not None:
            try:
                self._sock.close()
            except OSError:
                pass
        self._sock = None
        self._in = self._out = b""
        self._wait = RETRY

    def _flush(self):
        while self._sock is not None and self._out:
            try:
                sent = self._sock.send(self._out)
            except BlockingIOError:
                return
            except OSError:
                self.close()
                return
            self._out = self._out[sent:]

    def _read(self):
        heard = []
        while self._sock is not None:
            try:
                data = self._sock.recv(65536)
            except BlockingIOError:
                break
            except OSError:
                self.close()
                break
            if not data:
                self.close()
                break
            lines = (self._in + data).split(b"\n")
            self._in = lines.pop()
            for line in lines:
                try:
                    heard.append(json.loads(line.decode("utf-8")))
                except ValueError:
                    pass
            if len(self._in) > LINE:
                self.close()
        return heard
