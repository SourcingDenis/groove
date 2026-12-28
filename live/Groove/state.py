# SPDX-License-Identifier: GPL-2.0-or-later
"""What a phone sees of the set, and what it may do to it. The names here are those of Live's object model.

What plays and the mixer are read on every tick. Names, colours and which slots hold a clip change seldom: one track (or the
scenes) is read a tick, in turn, so that a big set costs Live next to nothing."""

MAX_TRACKS = 32
MAX_SCENES = 64
MAX_KNOBS = 8


def share(param):
    """Where a parameter stands between its ends, 0..1."""
    span = param.max - param.min
    return round((param.value - param.min) / span, 3) if span else 0.0


def words(param):
    """The value as Live writes it."""
    try:
        return str(param.str_for_value(param.value))
    except Exception:
        return ""


def put(param, at):
    value = param.min + min(1.0, max(0.0, float(at))) * (param.max - param.min)
    if getattr(param, "is_enabled", True):
        param.value = round(value) if param.is_quantized else value


def knobs(device):
    """The eight a knob turns: a rack's macros, else the first parameters after the on switch."""
    params = [p for p in device.parameters if p.name != "Device On"]
    return params[: min(MAX_KNOBS, getattr(device, "visible_macro_count", MAX_KNOBS))]


def _nth(items, i):
    if not isinstance(i, int) or i < 0:
        raise IndexError(i)
    return items[i]


def _kind(track):
    if track.is_foldable:
        return "group"
    return "midi" if track.has_midi_input else "audio"


def _head(track):
    return {"n": track.name, "c": track.color, "k": _kind(track), "a": int(bool(track.can_be_armed))}


def _cell(track, slot):
    if slot.has_clip:
        clip = slot.clip
        return [clip.name, clip.color]
    # a group's slot has no clip of its own: it stands for those under it
    if track.is_foldable and slot.controls_other_clips:
        return ["", slot.color]
    return None


class View(object):
    def __init__(self):
        #: goes up when tracks or scenes are added, moved or removed: what was asked of the old places is dropped
        self.gen = 0
        self.tracks = []
        self.scenes = []
        self.device = None
        self.device_gen = 0
        self._heads = []
        self._cells = []
        self._rows = []
        self._more = [0, 0]
        self._turn = 0
        self.forget()

    def forget(self):
        """Tell it all again: the program is new to this set."""
        self._set_told = False
        self._now_told = None

    def look(self, song):
        """What this tick has to tell: the set when its words changed, what plays when that did."""
        tracks = list(song.visible_tracks)
        scenes = list(song.scenes)
        more = [max(0, len(tracks) - MAX_TRACKS), max(0, len(scenes) - MAX_SCENES)]
        tracks, scenes = tracks[:MAX_TRACKS], scenes[:MAX_SCENES]
        if more != self._more:
            self._more = more
            self._set_told = False
        if tracks != self.tracks or scenes != self.scenes:
            self._read_all(tracks, scenes)
        else:
            self._read_next()
        now = self._now(song)
        self._read_new_clips(now["tr"])

        told = []
        if not self._set_told:
            self._set_told = True
            told.append(self._set())
        if now != self._now_told:
            self._now_told = now
            told.append(now)
        return told

    def do(self, song, asked):
        """One thing a phone asks for."""
        what = asked["t"]
        if what == "stopall":
            song.stop_all_clips()
        elif what == "play":
            if asked["on"]:
                song.start_playing()
            else:
                song.stop_playing()
        elif what == "tempo":
            song.tempo = min(999.0, max(20.0, float(asked["bpm"])))
        elif what == "param":
            if asked["d"] == self.device_gen and self.device is not None:
                put(_nth(knobs(self.device), asked["i"]), asked["v"])
        elif asked["g"] == self.gen:
            if what == "scene":
                _nth(self.scenes, asked["scene"]).fire()
                return
            track = _nth(self.tracks, asked["track"])
            if what == "fire":
                _nth(track.clip_slots, asked["scene"]).fire()
            elif what == "stop":
                track.stop_all_clips()
            elif what == "select":
                song.view.selected_track = track
            elif what == "mix":
                self._mix(song, track, asked)

    def _mix(self, song, track, asked):
        if "mute" in asked:
            track.mute = bool(asked["mute"])
        if "solo" in asked:
            track.solo = bool(asked["solo"])
        if "arm" in asked and track.can_be_armed:
            # Live's own buttons disarm the others when "Exclusive Arm" is set; setting it from a script does not
            if asked["arm"] and song.exclusive_arm:
                for other in song.tracks:
                    if other != track and other.can_be_armed and other.arm:
                        other.arm = False
            track.arm = bool(asked["arm"])
        if "volume" in asked:
            put(track.mixer_device.volume, asked["volume"])

    # --- reading ---

    def _read_all(self, tracks, scenes):
        self.gen += 1
        self.tracks, self.scenes = tracks, scenes
        self._heads = [None] * len(tracks)
        self._cells = [[] for _ in tracks]
        for i in range(len(tracks)):
            self._read_track(i)
        self._read_scenes()
        self._turn = 0
        self._set_told = False

    def _read_next(self):
        i = self._turn % (len(self.tracks) + 1)
        self._turn += 1
        if i < len(self.tracks):
            self._read_track(i)
        else:
            self._read_scenes()

    def _read_track(self, i):
        track = self.tracks[i]
        slots = track.clip_slots
        head, cells = _head(track), [_cell(track, slots[j]) for j in range(len(self.scenes))]
        if head != self._heads[i] or cells != self._cells[i]:
            self._heads[i], self._cells[i] = head, cells
            self._set_told = False

    def _read_scenes(self):
        rows = [{"n": s.name, "c": s.color} for s in self.scenes]
        if rows != self._rows:
            self._rows = rows
            self._set_told = False

    def _read_new_clips(self, state):
        """A clip being recorded shows at once, not when its track's turn comes."""
        for i, row in enumerate(state):
            for j in row[:2]:
                if 0 <= j < len(self.scenes) and self._cells[i][j] is None and self.tracks[i].clip_slots[j].has_clip:
                    self._read_track(i)
                    break

    def _set(self):
        clips = [[i, j, c[0], c[1]] for i, column in enumerate(self._cells) for j, c in enumerate(column) if c]
        return {"t": "set", "g": self.gen, "tracks": list(self._heads), "scenes": self._rows, "clips": clips, "more": self._more}

    def _playing(self, track):
        if not track.is_foldable:
            return max(-1, track.playing_slot_index)
        slots = track.clip_slots
        for j in range(len(self.scenes)):
            if slots[j].controls_other_clips and slots[j].playing_status:
                return j
        return -1

    def _now(self, song):
        state = []
        for track in self.tracks:
            j = self._playing(track)
            slot = track.clip_slots[j] if j >= 0 else None
            recording = slot is not None and slot.has_clip and slot.clip.is_recording
            state.append([
                j, track.fired_slot_index, int(bool(track.mute)), int(bool(track.solo)),
                int(bool(track.can_be_armed and track.arm)), share(track.mixer_device.volume), int(bool(recording)),
            ])
        chosen = song.view.selected_track
        return {
            "t": "now",
            "g": self.gen,
            "play": int(bool(song.is_playing)),
            "bpm": round(song.tempo, 2),
            # the beat of the bar, for the lights: it changes a couple of times a second, so the message stays small
            "beat": int(song.current_song_time) % 4 if song.is_playing else -1,
            "tr": state,
            "sel": self.tracks.index(chosen) if chosen in self.tracks else -1,
            "vol": words(chosen.mixer_device.volume) if chosen is not None else "",
            "dev": self._device(chosen),
        }

    def _device(self, track):
        device = None
        if track is not None:
            device = track.view.selected_device
            if device is None and len(track.devices):
                device = track.devices[0]
        if device != self.device:
            self.device = device
            self.device_gen += 1
        if device is None:
            return None
        return {"d": self.device_gen, "name": device.name, "p": [[p.name, share(p), words(p)] for p in knobs(device)]}
