# SPDX-License-Identifier: GPL-2.0-or-later
"""The remote script against a pretend Live: `python3 -m unittest discover -s live/tests`."""

import ast
import json
import os
import socket
import threading
import types
import unittest
from pathlib import Path

from fake_live import Param, demo_song, install_ableton

install_ableton()

from Groove import state, surface, wire  # noqa: E402


def told(view, song, kind):
    return next((m for m in view.look(song) if m["t"] == kind), None)


class WhatThePhoneIsTestedWith(unittest.TestCase):
    def test_is_what_the_script_writes(self):
        """tests/pad.test.ts reads these messages; write the file anew from here when they change."""
        song, view = demo_song(), state.View()
        song.view.selected_track = song.visible_tracks[0]
        song.is_playing, song.current_song_time = True, 5.0
        fixture = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "live-script.json"
        self.assertEqual(json.loads(fixture.read_text(encoding="utf-8")), view.look(song))


class ReadingTheSet(unittest.TestCase):
    def setUp(self):
        self.song = demo_song()
        self.view = state.View()
        first = self.view.look(self.song)
        self.assertEqual([m["t"] for m in first], ["set", "now"])
        self.set, self.now = first

    def test_the_set(self):
        self.assertEqual([t["n"] for t in self.set["tracks"]], ["Drums", "Bass", "Chords", "Vocals", "FX"])
        self.assertEqual([t["k"] for t in self.set["tracks"]], ["midi", "midi", "midi", "audio", "group"])
        self.assertIn([0, 1, "Full beat", 0xF66C03], self.set["clips"])
        self.assertIn([4, 3, "", 0x5CFFE8], self.set["clips"])  # a group's slot
        self.assertEqual(self.set["scenes"][1]["n"], "Verse")
        self.assertEqual(self.set["more"], [0, 0])
        json.dumps([self.set, self.now])

    def test_nothing_new_says_nothing(self):
        for _ in range(20):
            self.assertEqual(self.view.look(self.song), [])

    def test_what_plays_and_the_mixer_are_told_at_once(self):
        drums = self.song.visible_tracks[0]
        drums.fired_slot_index = 2
        drums.mute = True
        messages = self.view.look(self.song)
        self.assertEqual([m["t"] for m in messages], ["now"])
        self.assertEqual(messages[0]["tr"][0][:3], [1, 2, 1])

    def test_a_new_name_comes_when_its_tracks_turn_does(self):
        self.song.visible_tracks[3].clip_slots[2].clip.name = "Chorus hook"
        for _ in range(len(self.song.visible_tracks) + 1):
            new = told(self.view, self.song, "set")
            if new:
                break
        self.assertIn([3, 2, "Chorus hook", 0xE553A0], new["clips"])

    def test_a_clip_being_recorded_shows_at_once(self):
        bass = self.song.visible_tracks[1]
        bass.arm = True
        bass.fire(6)
        for _ in range(10):
            self.song.advance()
        messages = self.view.look(self.song)
        self.assertEqual([m["t"] for m in messages], ["set", "now"])
        self.assertIn([1, 6, "", bass.color], messages[0]["clips"])
        self.assertEqual(messages[1]["tr"][1][6], 1)  # recording

    def test_a_group_plays_through_the_slots_under_it(self):
        fx = self.song.visible_tracks[4]
        fx.clip_slots[3].playing_status = 1
        self.assertEqual(told(self.view, self.song, "now")["tr"][4][0], 3)

    def test_a_big_set_is_cut(self):
        for i in range(state.MAX_TRACKS):
            self.song.add("T%d" % i, 0)
        new = told(self.view, self.song, "set")
        self.assertEqual(len(new["tracks"]), state.MAX_TRACKS)
        self.assertEqual(new["more"], [len(self.song.visible_tracks) - state.MAX_TRACKS, 0])


class DoingWhatThePhoneAsks(unittest.TestCase):
    def setUp(self):
        self.song = demo_song()
        self.view = state.View()
        self.view.look(self.song)

    def ask(self, what, **more):
        self.view.do(self.song, dict(t=what, g=self.view.gen, **more))

    def test_clips_scenes_and_stops(self):
        self.ask("fire", track=1, scene=2)
        self.ask("scene", scene=4)
        self.ask("stop", track=0)
        self.view.do(self.song, {"t": "stopall"})
        self.assertEqual(self.song.events[:2], ["fire Bass 3", "scene 5"])
        self.assertEqual(self.song.events[-2:], ["stop Drums", "stop all"])

    def test_the_transport(self):
        self.song.current_song_time = 6.5
        self.assertEqual(told(self.view, self.song, "now")["beat"], 2)
        self.view.do(self.song, {"t": "tempo", "bpm": 5000})
        self.view.do(self.song, {"t": "play", "on": False})
        now = told(self.view, self.song, "now")
        self.assertEqual((now["bpm"], now["play"], now["beat"]), (999.0, 0, -1))
        self.view.do(self.song, {"t": "play", "on": True})
        self.assertEqual(self.song.events, ["pause", "play"])

    def test_the_mixer(self):
        drums, bass = self.song.visible_tracks[0], self.song.visible_tracks[1]
        drums.arm = True
        self.ask("mix", track=1, mute=True, solo=True, arm=True, volume=0.5)
        self.assertEqual((bass.mute, bass.solo, bass.arm, bass.mixer_device.volume.value), (True, True, True, 0.5))
        self.assertFalse(drums.arm)  # exclusive arm, as Live's own button does it
        self.song.exclusive_arm = False
        self.ask("mix", track=0, arm=True)
        self.assertTrue(drums.arm and bass.arm)

    def test_the_knobs_of_the_chosen_track(self):
        now = self.view.look(self.song)
        self.assertEqual(now, [])
        self.ask("select", track=1)
        dev = told(self.view, self.song, "now")["dev"]
        self.assertEqual(dev["name"], "Operator")
        self.assertEqual([p[0] for p in dev["p"]][:3], ["Filter Freq", "Resonance", "Attack"])
        self.assertEqual(len(dev["p"]), 8)
        self.view.do(self.song, {"t": "param", "d": dev["d"], "i": 0, "v": 1})
        self.assertEqual(self.song.view.selected_track.devices[0].parameters[1].value, 1.0)
        # asked of a device that is no longer shown
        self.ask("select", track=0)
        rack = told(self.view, self.song, "now")["dev"]
        self.assertNotEqual(rack["d"], dev["d"])
        self.view.do(self.song, {"t": "param", "d": dev["d"], "i": 0, "v": 0})
        self.assertEqual(self.song.visible_tracks[0].devices[0].parameters[1].value, 80)

    def test_a_rack_shows_its_macros(self):
        self.song.visible_tracks[0].devices[0].visible_macro_count = 4
        self.song.visible_tracks[0].devices[0].parameters[2].value = 46
        self.assertEqual([p[0] for p in told(self.view, self.song, "now")["dev"]["p"]], ["Tone", "Decay", "Snap", "Drive"])

    def test_switches_round_to_a_whole(self):
        p = Param("Mode", 0, 0, 3, quantized=True)
        state.put(p, 0.6)
        self.assertEqual(p.value, 2)
        p.is_enabled = False
        state.put(p, 0)
        self.assertEqual(p.value, 2)

    def test_what_was_asked_of_a_set_that_changed_is_dropped(self):
        old = self.view.gen
        self.song.visible_tracks.pop(0)
        new = told(self.view, self.song, "set")
        self.assertGreater(new["g"], old)
        self.view.do(self.song, {"t": "fire", "g": old, "track": 0, "scene": 0})
        self.assertEqual(self.song.events, [])

    def test_a_place_that_is_not_there(self):
        for bad in [{"track": -1, "scene": 0}, {"track": 9, "scene": 0}, {"track": 0, "scene": 99}]:
            with self.assertRaises(IndexError):
                self.ask("fire", **bad)
        self.assertEqual(self.song.events, [])


class TheSurface(unittest.TestCase):
    def test_it_goes_on_ticking_after_an_error(self):
        class Broken(object):
            connected = True

            def poll(self):
                raise RuntimeError("boom")

            def close(self):
                pass

        script = surface.Groove(types.SimpleNamespace(song=demo_song), wire=Broken())
        with self.assertLogs(surface.logger, "ERROR") as logs:
            for _ in range(3):
                tick, script.scheduled = script.scheduled.pop(), []
                tick()
        self.assertEqual(len(script.scheduled), 1)
        self.assertIn("boom", logs.output[-1])
        script.disconnect()
        script.scheduled.pop()()
        self.assertEqual(script.scheduled, [])

    def test_one_bad_ask_does_not_lose_the_others(self):
        song = demo_song()

        class Said(object):
            connected = True
            sent = []

            def poll(self):
                asked = [{"t": "fire"}, {"t": "stopall"}]
                return False, asked

            def send(self, message):
                self.sent.append(message["t"])

            def close(self):
                pass

        script = surface.Groove(types.SimpleNamespace(song=lambda: song), wire=Said())
        with self.assertLogs(surface.logger, "ERROR"):
            script.scheduled.pop()()
        self.assertEqual(song.events, ["stop all"])
        self.assertEqual(Said.sent, ["set", "now"])


class TheLine(unittest.TestCase):
    def setUp(self):
        self.server = socket.socket()
        self.server.bind(("127.0.0.1", 0))
        self.server.listen(2)
        self.server.settimeout(5)
        self.port = self.server.getsockname()[1]

    def tearDown(self):
        self.server.close()

    def heard(self, line, want=1):
        got = []
        for _ in range(200):
            fresh, said = line.poll()
            got += said
            if len(got) >= want:
                return got
            threading.Event().wait(0.01)
        self.fail("nothing came")

    def test_hello_then_lines_however_they_are_cut_then_a_new_line(self):
        line = wire.Wire(dial=lambda: wire.dial(self.port))
        fresh, _ = line.poll()
        self.assertTrue(fresh and line.connected)
        program, _ = self.server.accept()
        program.settimeout(5)
        self.assertEqual(json.loads(program.makefile().readline()), {"t": "live", "v": 1})

        program.sendall(b'{"t":"fire","g":1')
        self.assertEqual(line.poll()[1], [])
        program.sendall(b',"track":0,"scene":1}\nnot json\n{"t":"stopall"}\n')
        self.assertEqual([m["t"] for m in self.heard(line, 2)], ["fire", "stopall"])

        program.close()
        for _ in range(100):
            line.poll()
            if not line.connected:
                break
            threading.Event().wait(0.01)
        self.assertFalse(line.connected)
        for _ in range(wire.RETRY):
            self.assertEqual(line.poll(), (False, []))
        self.assertTrue(line.poll()[0])
        self.server.accept()[0].close()
        line.close()

    def test_a_program_that_stops_reading_is_left(self):
        line = wire.Wire(dial=lambda: wire.dial(self.port))
        line.poll()
        program, _ = self.server.accept()
        for _ in range(100):
            line.send({"t": "set", "x": "a" * 100000})
            if not line.connected:
                break
        self.assertFalse(line.connected)
        program.close()

    def test_nobody_listening(self):
        self.server.close()
        line = wire.Wire(dial=lambda: wire.dial(self.port))
        self.assertEqual(line.poll(), (False, []))
        self.assertFalse(line.connected)


class LivesPython(unittest.TestCase):
    """Live 11 runs Python 3.7: the script must not need more."""

    def test_the_script_parses_as_python_3_7(self):
        folder = os.path.join(os.path.dirname(__file__), "..", "Groove")
        files = [f for f in os.listdir(folder) if f.endswith(".py")]
        self.assertEqual(sorted(files), ["__init__.py", "state.py", "surface.py", "wire.py"])
        for name in files:
            with open(os.path.join(folder, name), encoding="utf-8") as f:
                ast.parse(f.read(), name, feature_version=(3, 7))


if __name__ == "__main__":
    unittest.main()
