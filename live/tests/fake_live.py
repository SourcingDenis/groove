# SPDX-License-Identifier: GPL-2.0-or-later
"""A pretend Live, enough of its object model for the Groove script: for the tests, and to try the whole way to a phone
without Live. `python3 live/tests/fake_live.py` runs the script with a little set and prints what is done to it."""

import os
import sys
import time
import types

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))


def install_ableton():
    """The one thing the script takes from Live's own package."""
    if "ableton.v2.control_surface" in sys.modules:
        return

    class ControlSurface(object):
        def __init__(self, c_instance):
            self.c_instance = c_instance
            self.scheduled = []
            #: what Live's status bar was told
            self.said = []

        def schedule_message(self, delay, callback):
            self.scheduled.append(callback)

        def show_message(self, text):
            self.said.append(text)

        def disconnect(self):
            pass

    module = types.ModuleType("ableton.v2.control_surface")
    module.ControlSurface = ControlSurface
    sys.modules["ableton"] = types.ModuleType("ableton")
    sys.modules["ableton.v2"] = types.ModuleType("ableton.v2")
    sys.modules["ableton.v2.control_surface"] = module


class Param(object):
    def __init__(self, name, value=0.0, low=0.0, high=1.0, quantized=False, unit=""):
        self.name, self.value, self.min, self.max = name, value, low, high
        self.is_quantized, self.is_enabled, self.unit = quantized, True, unit

    def str_for_value(self, value):
        if self.unit == "dB":
            return "%.1f dB" % ((value - 0.85) * 40)
        return "%d%s" % (round(value), self.unit) if self.max > 2 else "%.2f" % value


class Device(object):
    def __init__(self, name, params, macros=None):
        self.name = name
        self.parameters = [Param("Device On", 1.0, quantized=True)] + params
        if macros is not None:
            self.visible_macro_count = macros


class Clip(object):
    def __init__(self, name, color, recording=False):
        self.name, self.color, self.is_recording = name, color, recording


class Slot(object):
    def __init__(self, track, index, clip=None):
        self.track, self.index, self.clip = track, index, clip
        self.controls_other_clips = False
        self.playing_status = 0
        self.color = 0

    @property
    def has_clip(self):
        return self.clip is not None

    def fire(self):
        self.track.fire(self.index)


class Track(object):
    def __init__(self, song, name, color, midi=True, group=False, clips=(), devices=()):
        self.song, self.name, self.color = song, name, color
        self.has_midi_input, self.is_foldable = midi, group
        self.can_be_armed = not group
        self.mute = self.solo = self._arm = False
        self.playing_slot_index = -1
        self.fired_slot_index = -1
        self.waits = 0
        self.mixer_device = types.SimpleNamespace(volume=Param("Track Volume", 0.85, unit="dB"))
        self.devices = list(devices)
        self.view = types.SimpleNamespace(selected_device=None)
        self.clip_slots = [Slot(self, j) for j in range(song.rows)]
        for j, clip in enumerate(clips):
            if clip:
                self.clip_slots[j].clip = Clip(clip, color)

    @property
    def arm(self):
        if not self.can_be_armed:
            raise RuntimeError("this track can't be armed")
        return self._arm

    @arm.setter
    def arm(self, value):
        self._arm = value

    def fire(self, j):
        slot = self.clip_slots[j]
        if slot.has_clip or (self.can_be_armed and self._arm) or slot.controls_other_clips:
            self.fired_slot_index = j
            self.song.is_playing = True
        else:
            self.fired_slot_index = -2
        self.waits = 8
        self.song.note("fire %s %d" % (self.name, j + 1))

    def stop_all_clips(self):
        self.fired_slot_index = -2
        self.waits = 8
        self.song.note("stop %s" % self.name)

    def advance(self):
        """The bar comes: what was fired starts, or stops."""
        if self.fired_slot_index == -1:
            return
        self.waits -= 1
        if self.waits > 0:
            return
        j, self.fired_slot_index = self.fired_slot_index, -1
        for slot in self.clip_slots:
            slot.playing_status = 0
            if slot.clip:
                slot.clip.is_recording = False
        if j < 0:
            self.playing_slot_index = -1
            return
        slot = self.clip_slots[j]
        if self.is_foldable:
            slot.playing_status = 1
            return
        if not slot.has_clip:
            slot.clip = Clip("", self.color, recording=True)
        self.playing_slot_index = j


class Scene(object):
    def __init__(self, song, index, name, color=0):
        self.song, self.index, self.name, self.color = song, index, name, color

    def fire(self):
        self.song.note("scene %d" % (self.index + 1))
        for track in self.song.visible_tracks:
            track.fire(self.index)


class Song(object):
    def __init__(self, scenes):
        self.rows = len(scenes)
        self.scenes = [Scene(self, i, name) for i, name in enumerate(scenes)]
        self.visible_tracks = []
        self.is_playing = False
        self.tempo = 124.0
        self.current_song_time = 0.0
        self.exclusive_arm = True
        self.view = types.SimpleNamespace(selected_track=None)
        self.events = []

    @property
    def tracks(self):
        return self.visible_tracks

    def add(self, *args, **kwargs):
        track = Track(self, *args, **kwargs)
        self.visible_tracks.append(track)
        return track

    def note(self, event):
        self.events.append(event)

    def start_playing(self):
        self.is_playing = True
        self.note("play")

    def stop_playing(self):
        self.is_playing = False
        self.note("pause")

    def stop_all_clips(self):
        self.note("stop all")
        for track in self.visible_tracks:
            track.fired_slot_index, track.waits = -2, 1

    def advance(self):
        """A tenth of a second goes by."""
        if self.is_playing:
            self.current_song_time += self.tempo / 600
        for track in self.visible_tracks:
            track.advance()


def demo_song():
    song = Song(["Intro", "Verse", "Chorus", "Break", "Drop", "", "", ""])
    rack = Device("Kit Macros", [Param(n, v, 0, 127) for n, v in [("Tone", 80), ("Decay", 45), ("Snap", 100), ("Drive", 20), ("Room", 64), ("Tune", 64), ("Punch", 90), ("Level", 100)]], macros=8)
    synth = Device("Operator", [Param(n, v) for n, v in [("Filter Freq", 0.6), ("Resonance", 0.2), ("Attack", 0.0), ("Decay", 0.4), ("Release", 0.3), ("Spread", 0.1), ("Glide", 0.0), ("Volume", 0.7), ("Pan", 0.5)]])
    drums = song.add("Drums", 0xF66C03, clips=["Kick only", "Full beat", "Beat + hats", None, "Full beat", "Fill"], devices=[rack])
    song.add("Bass", 0x3C3CD6, clips=[None, "Sub line", "Sub line", None, "Reese"], devices=[synth])
    song.add("Chords", 0xBFFB00, clips=["Pad", "Stabs", "Stabs", "Pad"], devices=[synth])
    song.add("Vocals", 0xE553A0, midi=False, clips=[None, None, "Hook", "Ad libs", "Hook"])
    fx = song.add("FX", 0x5CFFE8, group=True)
    for j in (0, 3, 4):
        fx.clip_slots[j].controls_other_clips = True
        fx.clip_slots[j].color = 0x5CFFE8
    drums.playing_slot_index = 1
    song.visible_tracks[1].playing_slot_index = 1
    song.visible_tracks[2].playing_slot_index = 1
    song.is_playing = True
    song.view.selected_track = drums
    return song


def main(port=None, ticks=None):
    install_ableton()
    from Groove import surface, wire

    song = demo_song()
    line = wire.Wire(dial=lambda: wire.dial(port or wire.PORT))
    script = surface.Groove(types.SimpleNamespace(song=lambda: song), wire=line)
    while ticks is None or ticks > 0:
        todo, script.scheduled = script.scheduled, []
        for callback in todo:
            callback()
        song.advance()
        for text in script.said + song.events:
            print(text, flush=True)
        script.said, song.events = [], []
        time.sleep(0.1)
        ticks = None if ticks is None else ticks - 1


if __name__ == "__main__":
    main(port=int(sys.argv[1]) if len(sys.argv) > 1 else None)
