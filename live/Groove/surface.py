# SPDX-License-Identifier: GPL-2.0-or-later
"""The control surface: Live calls it, it reads the set and passes it on, and does what the phone asks. A script in Live
gets no threads of its own (one can freeze Live), so everything happens on Live's tick, about ten a second."""

import logging

from ableton.v2.control_surface import ControlSurface

from .state import View
from .wire import Wire

#: goes into Live's Log.txt
logger = logging.getLogger(__name__)


class Groove(ControlSurface):
    def __init__(self, c_instance, wire=None):
        super(Groove, self).__init__(c_instance)
        self._live_song = c_instance.song
        self._wire = wire or Wire()
        self._view = View()
        self._running = True
        self.schedule_message(1, self._tick)

    def disconnect(self):
        self._running = False
        self._wire.close()
        super(Groove, self).disconnect()

    def _tick(self):
        if not self._running:
            return
        try:
            self._beat()
        except Exception:
            # one bad read must not stop the ticking: Live would keep the script loaded and silent
            logger.exception("Groove")
        self.schedule_message(1, self._tick)

    def _beat(self):
        fresh, commands = self._wire.poll()
        if fresh:
            self._view.forget()
            self.show_message("Groove: Groove Link is on this computer")
        if not self._wire.connected:
            return
        song = self._live_song()
        for command in commands:
            try:
                self._view.do(song, command)
            except Exception:
                logger.exception("Groove")
        for message in self._view.look(song):
            self._wire.send(message)
