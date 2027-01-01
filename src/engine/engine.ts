import * as Tone from 'tone';
import { used } from '../analytics';
import { isSampled, type MuteScene, type Project, type SoundParams, type TrackKind } from '../model';
import type { Store } from '../store/store';
import { heardBeside } from '../history';
import { setupContext, unlock } from './context';
import { barrier } from './barrier';
import { buildDevice, type BuiltDevice, type MovingBands } from './devices';
import { lfoPoints, reachOf } from '../lfo';
import { chainSignature, chainTailSeconds, delaySeconds, SEND_DELAY_TIME } from '../devices';
import { arrangementAt, type ArrangementState, arrBars, MAX_BARS, songAt, songMoved, songStart } from '../arrangement';
import { previewTimes, type GenHit } from '../lab/generate';
import { activeValues, envelopesOf, storedValue, valueAt, withAutomation } from '../automation';
import { MasterBus, SendReverb } from './bus';
import { Strip } from './strip';
import { createVoice, sampled, type Voice } from './instruments';
import { clampPatch } from '../lab/genome';
import { Scope, type ScopeRead } from './scope';
import { getPreset, presetParams, ringSeconds, type VoiceConfig } from '../presets';
import { getSample } from './samples';
import { keySources, keyTrack } from '../squeeze';
import { pumpOf, pumpPoints, type Pump } from '../pump';
import { Roam } from '../live/roam';
import type { Heard } from '../walktake';
import type { Mixed } from '../map';
import { Stage } from '../live/stage';
import { MAX_TIMBRES, timbreKey, timbreOf, timbresOf, trackWith } from '../timbre';
import { bankVoice, isBank, type Wanted } from './bank';
import { ACCENT_VEL, applyFollow, applyLaunches, duckPoints, duckSources, effectiveParams, expandHits, type Placement, queuedSceneOf, queueScene, quantizeHit, seededDice, STOP, type TickMark, type TrackLaunch, type Trigger, triggerForTrack, audibleTracks, clipsOf, trackLength } from './sequencer';

/** One Session column as the screen shows it. */
export interface TrackState {
  /** scene whose clip is playing, null when stopped */
  clip: number | null;
  /** scene waiting for the launch boundary, STOP, or null */
  queued: number | null;
  /** steps since the clip started (not wrapped), -1 when stopped */
  pos: number;
}

export interface PlayPosition {
  /** step within the bar of 16 */
  step: number;
  /** steps since the first playing clip started; -1 when nothing plays */
  pos: number;
  /** scene of the first playing clip, else the current one */
  pattern: number;
  /** bar of the arrangement being played, -1 when the arrangement is not playing */
  bar: number;
  /** steps since Play */
  g: number;
  tracks: TrackState[];
  /** the point of the map that is heard, while the walk plays */
  roam?: [number, number];
}

const NO_POSITION: PlayPosition = { step: -1, pos: -1, pattern: 0, bar: -1, g: -1, tracks: [] };
export { NO_POSITION };

/** A note under a finger, from `noteOn` to `noteOff`. */
export interface LiveNote { notes: number[]; voice: Voice | null; up: boolean; end: (() => void) | null }
/** A note on its way out of Groove: `time` on the audio clock (null: now), `len` in seconds (null: until it is let go). */
export interface OutNote { track: number; notes: number[]; vel: number; time: number | null; len: number | null; tune?: number }
/** Where the notes go besides Groove's own instruments (src/live/out.ts). */
export interface NoteSink {
  /** a note with no length of its own gives back what lets it go */
  note(n: OutNote): (() => void) | null;
  /** playing stopped: what waits is dropped, what sounds is let go */
  quiet(): void;
}
/** a note that slides into the next one overlaps it by this much (steps), so a mono synth elsewhere glides too */
const SLIDE_OVERLAP = 0.1;

/** steps of count-in before a recording that starts from a stop */
export const COUNT_IN = 16;
/** steps remembered for placing live hits: the lookahead and a Bluetooth headset's delay together, at the fastest tempo */
const MARKS = 16;
/** seconds from Play to the first step */
const START_DELAY = 0.05;
/** An output later than this, in seconds, is felt when playing by hand. */
export const SLOW_OUTPUT = 0.12;

export type PerfMode = 'filter' | 'delay' | 'reverb';

const DELAY_FEEDBACK = 0.4;
const REVERB_BRIGHT = 18000;
/** seconds between a hit played by hand and its start: just enough to set the voice up before it sounds */
const LIVE_MARGIN = 0.005;

/**
 * Tone.js engine. One transport callback per 16th note reads the live project from the
 * store and triggers every audible track. The callback never touches the DOM; the UI is
 * notified through Tone's Draw so the playhead lines up with what you hear.
 *
 * `offline` engines are built inside `Tone.Offline` for WAV rendering: same graph, no
 * Draw, no unlock, nothing shared with the live engine.
 */
/** What a track's voice is built from: its own evolved patch (clamped to safe ranges) or the built-in preset. */
function voiceSpec(t: Project['tracks'][number]): string | VoiceConfig {
  return (t.patch && clampPatch(t.patch, t.kind)) || t.preset;
}
/** The track plays a sample instead of its preset, and the audio is here. In a link it is not: then the preset plays. */
const ownSound = (t: Project['tracks'][number]) => isSampled(t) && !!getSample(t.sample);
/** a sample may ring for long; past this an old one is cut */
const SAMPLE_RING = 4;
/** Changes when the voice must be rebuilt. */
const ringOf = (t: Project['tracks'][number]) => {
  if (ownSound(t)) return SAMPLE_RING;
  const s = voiceSpec(t);
  return ringSeconds(typeof s === 'string' ? getPreset(t.kind, s).config : s);
};
const voiceSig = (t: Project['tracks'][number]) => {
  // another sample is read by the same voice at its next hit
  if (ownSound(t)) return 'sample';
  const s = voiceSpec(t);
  return typeof s === 'string' ? s : `${t.preset}|${JSON.stringify(s)}`;
};

/** The sounds places give track `i`, as many as it can be ready with. */
const othersOf = (p: Project, i: number) => [...timbresOf(p, i)].slice(0, MAX_TIMBRES - 1);
/** Changes when any of the track's sounds does. */
const soundSig = (p: Project, i: number) => {
  const others = othersOf(p, i);
  return others.length ? `bank:${voiceSig(p.tracks[i])}:${others.map(([key]) => key).join(';')}` : voiceSig(p.tracks[i]);
};
const ringsOf = (p: Project, i: number) => Math.max(ringOf(p.tracks[i]), ...othersOf(p, i).map(([, x]) => ringOf(trackWith(p.tracks[i], x))));

/** Someone else's tempo and bars to play along with (Ableton Link). Times are on the performance.now() clock, as heard. */
export interface Lead {
  /** exact tempo; null: nobody to follow now */
  readonly bpm: number | null;
  /** playback is about to start, not before `earliest` */
  prepare(earliest: number): Promise<void>;
  /** when, not before `ms`, their bar is at `phase` beats */
  next(ms: number, phase: number): number;
  /** beats they are ahead of a sound `beat` beats into our bars, heard at `ms`; -2 to 2 */
  ahead(ms: number, beat: number): number;
  stopped(): void;
}
/** Further apart than this (in beats) is not drift: playback waits for its place in the bar instead of catching up. */
const LEAD_LOST = 0.25;
/** The most the tempo bends to catch up. */
const LEAD_BEND = 0.05;

/** Seconds from the audio clock to the ear, as far as the browser knows. */
export function outputDelay(ctx: Pick<AudioContext, 'baseLatency' | 'outputLatency'>): number {
  // the audio library under Tone does not pass outputLatency on, and it is most of the delay
  const native = (ctx as { _nativeAudioContext?: AudioContext })._nativeAudioContext ?? ctx;
  return (native.outputLatency || 0) + (ctx.baseLatency || 0);
}

export class Engine {
  private voices: Voice[] = [];
  /**
   * per track: a second voice for hits played by hand, made on the first one. The sequencer schedules its voice
   * a lookahead in advance; a hit played now would land before those notes, which Tone's mono synths refuse.
   */
  private liveVoices: (Voice | null)[] = [];
  private channels: Strip[] = [];
  /** per-track entry gain: voices feed this, it feeds the channel (sidechain ducking automates it) */
  private inputs: Tone.Gain[] = [];
  /** per track: after the devices and the ducking, so that an LFO on the volume multiplies with both */
  private swells: Tone.Gain[] = [];
  /** per track and LFO: the wave, how deep it goes, and where it goes; the wave survives a change of target */
  private lfos: { wave: Tone.Signal; depth: Tone.Gain; to: string; stands: number }[][] = [];
  private voicePreset: string[] = [];
  /** per track: seconds its current voice keeps sounding after a note (see `ringSeconds`) */
  private voiceRing: number[] = [];
  /** per track: what `sync` last pushed to the graph, so an edit elsewhere leaves this track's nodes alone */
  private syncSig: string[] = [];
  /** per track: the end of its effects, for a compressor elsewhere to listen to */
  private taps: Tone.Gain[] = [];
  /** per track: the voice plugs into `entry`, the devices follow, the last one feeds `inputs[i]` */
  private chains: { sig: string; entry: Tone.Delay; devices: BuiltDevice[]; ids: string[]; tail: number }[] = [];
  private meters: Tone.Meter[] = [];
  /** peak readings, one per track and the master last; made when a mixer first asks */
  private peakTaps: Tone.Analyser[] = [];
  private sendA: Tone.Gain[] = [];
  private sendB: Tone.Gain[] = [];
  private nodes: Tone.ToneAudioNode[] = [];
  private builtFor = '';
  /** tempo the shared delay is set to */
  private delayBpm = 0;
  private built = false;
  get isBuilt() { return this.built; }

  private transport!: ReturnType<typeof Tone.getTransport>;
  private perfFilter!: Tone.Filter;
  private perfDelaySend!: Tone.Gain;
  private perfRevSend!: Tone.Gain;
  private delay!: Tone.FeedbackDelay;
  private revReturn!: Tone.Filter;
  private reverb!: SendReverb;
  private analyser?: Tone.Analyser;
  private scopeTap?: Scope;
  private masterGain!: Tone.Gain;
  private masterMeter!: Tone.Meter;
  private bus!: MasterBus;
  /** metronome click: straight to the speakers, so it never reaches a recording or a render */
  private click?: Tone.Synth;
  private recorder?: Tone.Recorder;

  private step = 0;
  private sendsLocked = new Set<number>();
  /** parameters a curve drove on the last step: "track|param" -> value */
  private autoVals = new Map<string, number>();
  /** curves of clips that are over: the global step their knobs go back on */
  private autoRest = new Map<string, number>();
  /** per track: audio time until which a long legato note stays held */
  private holdUntil: number[] = [];
  /** the last few steps played, for placing live hits */
  private marks: { time: number; scenes: (number | null)[]; pos: number[]; g: number }[] = [];
  /** steps a live hit was recorded into before they played: their recorded hits are already heard */
  private skip = new Set<string>();
  /** a mute scene waiting for the next bar, and one applied at a bar but not yet in the store */
  private sceneQueued: number | null = null;
  private sceneActive: MuteScene | null = null;
  /** FILL held on the Live page: steps marked "fill" play, "no fill" ones rest */
  fill = false;
  /** steps since Play: the one clock every Session track counts from */
  private g = 0;
  /** per-track Session state: which clip plays, since when, what is queued */
  private launch: TrackLaunch[] = [];
  /** scene tapped on a scene button: the editor follows it once it starts */
  private follow: number | null = null;
  private lastScene = 0;
  private running = false;
  private repeatLen: number | null = null;
  private repeatAnchor = -1;
  private repeatCount = 0;

  /** hits dropped because a voice threw on retrigger (should stay 0) */
  droppedHits = 0;
  metronome = false;

  onPosition: (pos: PlayPosition) => void = () => {};
  /** count-in: the beat (1-4) being counted, null once it is over */
  onCount: (beat: number | null) => void = () => {};
  /** steps of the count-in still to go */
  private countLeft = 0;
  /** audio time step 0 will play at, known while counting in */
  private startsAt: number | null = null;
  /** a hit is about to sound (for visuals); called on the draw clock, never from the audio callback */
  onHit: (track: number, vel: number) => void = () => {};
  /** set while the notes also go to another program; never set on an engine that renders */
  sink: NoteSink | null = null;
  /** synths and drums are not heard, because what `sink` feeds plays them */
  private silent = false;
  private gates: Tone.Gain[] = [];
  /** every 16th while playing (not offline): its audio time, its length in seconds and the step since Play (for MIDI clock out) */
  onStep: ((time: number, stepSec: number, g: number) => void) | null = null;
  /** the transport stopped (for MIDI clock out) */
  onStopped: (() => void) | null = null;
  lead: Lead | null = null;
  /** how much the tempo is bent now to stay with the lead */
  private bend = 1;
  /** seconds behind the lead, smoothed */
  private behind = 0;
  /** checks in a row that found it far off */
  private lost = 0;
  /** the XY pad's last effect, so a MIDI knob moves the same one */
  perfMode: PerfMode = 'filter';

  constructor(private store: Store, private offline = false) {
    store.subscribe((p) => {
      // another project was opened, or the tracks changed: the version being heard belongs to neither
      if (this.past && (store.loads !== this.pastOf || !heardBeside(this.past, p))) this.past = null;
      this.relayout(p);
      this.sync(this.heard());
    });
  }

  /** an earlier version that sounds in place of the project, and the number of the load it belongs to */
  private past: Project | null = null;
  private pastOf = 0;
  private pastView: { past: Project; now: Project; p: Project } | null = null;

  /** What sounds: the project, or the earlier version being listened to. */
  private heard(): Project {
    const now = this.store.get();
    const past = this.past;
    if (!past) return now;
    // asked for on every step: worked out again only when either changed
    if (this.pastView?.past !== past || this.pastView.now !== now) this.pastView = { past, now, p: heardBeside(past, now) ?? now };
    return this.pastView.p;
  }

  /**
   * Plays an earlier version instead of the project, without stopping and without touching the project; null goes back.
   * False when its tracks differ too much to be swapped while the music plays.
   */
  listenTo(past: Project | null): boolean {
    if (past && !heardBeside(past, this.store.get())) return false;
    this.past = past;
    this.pastOf = this.store.loads;
    if (!past) this.pastView = null;
    this.sync(this.heard());
    return true;
  }

  get isPlaying() { return this.running; }
  /** the scene all pending launches agree on (a scene button was tapped) */
  get queuedPattern() { return queuedSceneOf(this.launch); }
  /** per-track queue, for the Session grid */
  get queuedTracks() { return this.launch.map((t) => t.queued); }

  /** The bar the song starts from (counted from 0); null = its beginning, or the loop's. */
  songFrom: number | null = null;
  /** step of the song that plays next; null while the timeline is not what plays */
  private songPos: number | null = null;
  /** the loop and length `songPos` was worked out for */
  private songShape = '';
  private jumping = false;
  /** what the Board holds over the song */
  readonly stage = new Stage();
  /** the walk over the map */
  readonly roam = new Roam();
  private lowsWereOut = false;

  /** The song goes on from `songFrom` at once, at the start of that bar. Only while playing. */
  jump() { if (this.running) this.jumping = true; }

  private shapeOf(p: Project) { return `${arrBars(p.arr)}:${p.arrLoop?.start}:${p.arrLoop?.bars}`; }

  /** A project was opened: the sound is built in the background, so that the first Play does not wait for it. Call from a user gesture. */
  async warmUp() {
    if (this.built) return;
    await unlock();
    // the screen first
    await new Promise((r) => setTimeout(r, 80));
    if (!this.built) await this.ensureBuilt();
  }

  /** Call from a user gesture. Builds the audio graph on first use. */
  async ensureBuilt() {
    if (!this.offline) await unlock();
    this.build(this.heard());
    await this.reverb.ready;
    await Promise.all(this.chains.flatMap((c) => c.devices.map((d) => d.ready ?? null)));
  }

  /** `countIn`: one bar of clicks first, then the music from its start. */
  async play(from: 'current' | 'none' = 'current', countIn = false) {
    await this.ensureBuilt();
    // the song was asked for: a take that was looping makes way for it
    if (this.previewing) { this.stopPreview(); this.onPreviewEnd?.(); }
    await this.lead?.prepare(this.audioToPerf(Tone.immediate() + START_DELAY));
    const project = this.heard();
    this.resetPosition(project, from);
    this.countLeft = countIn ? COUNT_IN : 0;
    this.meetLead();
    this.scheduleTicks();
    // the first step plays inside this call
    this.running = true;
    this.run++;
    if (this.arrRec) this.setArrangementRecord(true);
    this.startTransport(this.startTime(0));
  }

  /** Audio time to start at: as soon as possible, or when the lead's bar is at `phase` beats. */
  private startTime(phase: number): number {
    const at = Math.max(Tone.immediate() + START_DELAY, this.haltedAt + 0.001);
    if (!this.lead || this.lead.bpm === null) return at;
    const heard = this.audioToPerf(at);
    return at + (this.lead.next(heard, phase) - heard) / 1000;
  }

  /** when the transport's last Stop takes effect: a start before it would be undone by it */
  private haltedAt = 0;

  private stopTransport() {
    this.haltedAt = Tone.now();
    this.transport.stop(this.haltedAt);
  }

  /**
   * Starts the transport at `at`, which may be sooner than Tone looks ahead (100-150 ms, heard as lag after Play). Tone's
   * clock has already gone past that stretch and would leave its steps out, so it is set back and asked to go over it now.
   */
  private startTransport(at: number) {
    this.transport.start(at);
    const clock = (this.transport as unknown as { _clock?: { _lastUpdate?: number } })._clock;
    if (typeof clock?._lastUpdate !== 'number' || clock._lastUpdate < at) return;
    clock._lastUpdate = at - 0.001;
    Tone.getContext().emit('tick');
  }

  /** The tempo to play at: the lead's exact one, else the project's. */
  private tempo() { return (this.offline ? null : this.lead?.bpm) ?? this.heard().bpm; }

  /** Starts over with keeping up: nothing is known about being late. */
  private meetLead() {
    this.bend = 1;
    this.behind = 0;
    this.lost = 0;
    this.retune();
  }

  /** The lead's tempo changed, or it is gone. */
  retune() {
    if (!this.built || this.offline) return;
    if (this.lead?.bpm == null) this.bend = 1;
    const bpm = this.tempo() * this.bend;
    if (Math.abs(this.transport.bpm.value - bpm) > 0.002) this.transport.bpm.value = bpm;
    this.tuneDelay(this.tempo());
  }

  /** The shared delay stays in time with the beat. */
  private tuneDelay(bpm: number) {
    if (Math.abs(bpm - this.delayBpm) < 0.005) return;
    this.delayBpm = bpm;
    this.delay.delayTime.rampTo(delaySeconds(SEND_DELAY_TIME, bpm), 0.05);
  }

  /**
   * Step `g` is about to be scheduled at `time`: compares it with the lead's beat and bends the tempo a little to
   * close the gap (two clocks never run equally fast). False: they are too far apart, and playback pauses until the
   * lead's bar comes to this step, which then plays.
   */
  private keepUp(time: number, g: number): boolean {
    if (!this.lead || this.lead.bpm === null) return true;
    const beats = this.lead.ahead(this.audioToPerf(time), (g % 16) / 4);
    if (Math.abs(beats) > LEAD_LOST) {
      if (++this.lost < 2) return true;
      this.unscheduleTicks();
      const run = this.run;
      // not from inside the transport's own callback
      setTimeout(() => {
        if (!this.running || this.run !== run) return;
        this.stopTransport();
        this.meetLead();
        this.scheduleTicks();
        this.startTransport(this.startTime((g % 16) / 4));
      }, 0);
      return false;
    }
    this.lost = 0;
    this.behind += (beats * (60 / this.lead.bpm) - this.behind) * 0.25;
    this.bend = 1 + Math.max(-LEAD_BEND, Math.min(LEAD_BEND, this.behind / 2));
    this.retune();
    return true;
  }

  /** the transport event that calls `tick` */
  private ticker: number | null = null;

  /**
   * One tick per 16th from the transport's zero. The start is spelled out: left to Tone it is "where the transport
   * is now", which after a Stop can be a rounding error before zero. `cancel(0)` does not reach an event there, so
   * it stayed for good and every later Play ran two sequencers, twice as fast. That is also why it is cleared by id.
   */
  private scheduleTicks() {
    this.unscheduleTicks();
    this.ticker = this.transport.scheduleRepeat((time) => this.tick(time), '16n', 0);
  }

  private unscheduleTicks() {
    if (this.ticker !== null) this.transport.clear(this.ticker);
    this.ticker = null;
  }

  /** Offline rendering: start the transport at 0 of the offline clock. */
  startAt(seconds: number) {
    this.resetPosition(this.heard(), 'current');
    this.scheduleTicks();
    this.transport.start(seconds);
    this.running = true;
  }

  stop() {
    if (this.running && !this.offline) { this.onStopped?.(); this.lead?.stopped(); }
    this.sink?.quiet();
    const now = Tone.now();
    this.voices.forEach((v) => { v.releaseHeld?.(now); v.hush?.(now); });
    this.liveVoices.forEach((v) => v?.hush?.(Tone.immediate()));
    this.stopTransport();
    this.unscheduleTicks();
    this.unpump(now);
    this.duckedAt.clear();
    this.running = false;
    this.run++;
    this.countLeft = 0;
    this.startsAt = null;
    this.onCount(null);
    this.g = 0;
    this.launch = [];
    this.songPos = null;
    this.jumping = false;
    this.follow = null;
    this.sceneQueued = null;
    this.fill = false;
    this.stage.clear();
    this.roam.rest();
    this.lowsWereOut = false;
    this.marks = [];
    this.skip.clear();
    this.setRepeat(null);
    this.setPerf(null, 0, 0);
    this.releaseAutomation(Tone.now());
    this.onPosition({ ...NO_POSITION, pattern: this.lastScene });
  }

  get queuedScene() { return this.sceneQueued; }

  /** Mute scenes switch on the next bar while playing, at once when stopped. */
  queueMuteScene(i: number) {
    if (this.running) this.sceneQueued = i;
    else this.store.applyMuteScene(i);
  }

  /**
   * Scene launch: every track with a clip in scene `i` switches to it at the launch boundary,
   * tracks without one stop. Stopped: selects the scene, and starts it when `startIfStopped` (the Session scene buttons).
   */
  launchScene(i: number, startIfStopped = false) {
    this.roam.off();
    if (this.running || startIfStopped) this.leaveArrangement();
    if (!this.running) {
      this.store.selectPattern(i);
      if (startIfStopped) void this.play('current');
      return;
    }
    this.launch = queueScene(this.ensureLaunch(), clipsOf(this.heard().patterns[i]), i);
    this.follow = i;
    this.announce();
  }

  /** Clip launch: track `t` switches to the clip of scene `i`; an empty slot stops the track. */
  launchClip(t: number, i: number) { this.launchClips([t], i); }

  /** The same for several tracks at once (the folded drums): one launch, so nobody starts a bar late or alone. */
  launchClips(tracks: number[], i: number) {
    const has = clipsOf(this.heard().patterns[i]);
    this.setQueued(tracks, (t) => (has[t] ? i : STOP));
  }

  /** Every track to the clip it has in `state`, silent where it has none: one launch. */
  launchState(state: (number | null)[]) {
    this.setQueued(state.map((_, t) => t), (t) => state[t] ?? STOP);
  }

  /** A clip just written into a scene that is playing starts with the rest of it. */
  joinScene(tracks: number[], scene: number) {
    if (!this.running || this.heard().mode === 'arrangement' || !this.launch.some((l) => l.clip === scene)) return;
    for (const t of tracks) this.launchClip(t, scene);
  }

  stopTrack(t: number) { this.stopTracks([t]); }
  stopTracks(tracks: number[]) { this.setQueued(tracks, () => STOP); }

  stopAll() {
    if (!this.running) return;
    this.roam.off();
    this.leaveArrangement();
    this.launch = this.ensureLaunch().map((l) => ({ ...l, queued: STOP }));
    this.follow = null;
    this.announce();
  }

  /**
   * The map: what plays goes to this point of it. A `far` one is reached on a bar line, as clips are launched; a finger that
   * is dragged is followed at once. Takes over from the song and from what was launched.
   */
  roamTo(x: number, y: number, over = 0) {
    // also when stopped: a press of ▶ would play the song and not the walk
    this.leaveArrangement();
    this.follow = null;
    this.launch = this.ensureLaunch().map((l) => ({ ...l, queued: null }));
    // `over`: how many bars the way takes, to a bar line; 0 is there at once
    this.roam.go(x, y, over && this.running ? this.toBar() + (over - 1) * 16 : 0);
  }

  /** The map was closed: the nearest place goes on, as a scene like any other. */
  leaveMap() {
    if (this.running) this.roam.leave(this.heard(), this.toBar());
    else this.roam.off();
  }

  /** Steps to the next bar line, and a bar more when that is too near to be a way. */
  private toBar() {
    const n = 16 - (this.g % 16);
    return n < 8 ? n + 16 : n;
  }

  /** Launching by hand takes over from the timeline (Live's "Back to Arrangement" is the Arrangement button). */
  private leaveArrangement() {
    if (this.heard().mode === 'arrangement') this.store.setMode('session');
  }

  private setQueued(tracks: number[], to: (t: number) => number) {
    this.roam.off();
    this.leaveArrangement();
    this.follow = null;
    if (!this.running) {
      // nothing is playing: starting a clip starts the transport on it
      const start = tracks.filter((t) => to(t) !== STOP);
      if (!start.length) return;
      // tapped again while the sound is being built: the start on its way takes these clips along
      const starting = this.pending !== null;
      for (const t of start) (this.pending ??= new Map()).set(t, to(t));
      if (!starting) void this.play('none').finally(() => (this.pending = null));
      return;
    }
    this.launch = this.ensureLaunch().map((l, k) => (tracks.includes(k) ? { ...l, queued: to(k) } : l));
    this.announce();
  }

  /** the clips launched while stopped, by track: on the first tick they are all that plays */
  private pending: Map<number, number> | null = null;

  private ensureLaunch(): TrackLaunch[] {
    const n = this.heard().tracks.length;
    if (this.launch.length !== n) this.launch = Array.from({ length: n }, (_, i) => this.launch[i] ?? { clip: null, started: 0, queued: null });
    return this.launch;
  }

  /** push the new queue state to the screen right away (the next tick would be up to a bar late) */
  private announce() {
    if (this.offline) return;
    this.onPosition({ ...this.lastPosition, tracks: this.trackStates(this.lastPosition.g) });
  }

  private trackStates(g: number): TrackState[] {
    return this.ensureLaunch().map((l) => ({ clip: l.clip, queued: l.queued, pos: l.clip === null ? -1 : Math.max(0, g - l.started) }));
  }

  private lastPosition: PlayPosition = NO_POSITION;

  /** Where playback starts: the current scene on every track that has a clip (or nothing, for a clip launch). */
  private resetPosition(project: Project, from: 'current' | 'none') {
    this.g = 0;
    this.marks = [];
    this.holdUntil = [];
    this.skip.clear();
    this.repeatAnchor = -1;
    this.repeatCount = 0;
    const arrOn = project.mode === 'arrangement' && project.arr.length > 0;
    this.jumping = false;
    this.songPos = null;
    if (arrOn && !this.offline) {
      this.songPos = songStart(project.arr, project.arrLoop, this.songFrom);
      this.songShape = this.shapeOf(project);
      this.launch = songAt(project.arr, project.tracks.length, 0, this.songPos).tracks.map((t) => ({ clip: t.scene, started: t.started, queued: null }));
      this.lastScene = this.launch.find((l) => l.clip !== null)?.clip ?? project.arr[0].scene;
      this.pending = null;
      return;
    }
    const scene = arrOn ? project.arr[0].scene : project.current;
    this.lastScene = scene;
    const has = clipsOf(project.patterns[scene]);
    this.launch = project.tracks.map((_, i) => ({ clip: from === 'current' && has[i] ? scene : null, started: 0, queued: null }));
    if (from === 'none') this.pending?.forEach((sc, t) => { if (this.launch[t]) this.launch[t] = { clip: null, started: 0, queued: sc }; });
    this.pending = null;
  }

  /** Seconds between the audio clock and the ear, as the browser measures it: a few ms on a wire, 0.15-0.3 over Bluetooth. */
  outputLatency(): number {
    return outputDelay(Tone.getContext().rawContext as AudioContext);
  }

  /** Calls `fn` on the frame when audio time `time` is heard: what is seen goes with what is heard. */
  private draw(fn: () => void, time: number) { Tone.getDraw().schedule(fn, time + this.outputLatency()); }

  /** Milliseconds on the performance.now() clock at which audio time `time` is heard (for MIDI clock out and Link). */
  audioToPerf(time: number): number {
    return performance.now() + (time - Tone.immediate() + this.outputLatency()) * 1000;
  }

  /** Synths and drums fall silent here while another program plays them; samples and recordings stay. */
  setSilent(on: boolean) {
    this.silent = on;
    this.gates.forEach((g, i) => g.gain.rampTo(this.gateOf(i), 0.02));
  }

  /** Tracks silenced by a solo that a compressor listens to: they play on behind a closed gate. */
  private shut = new Set<number>();
  private keepShut(now: Set<number>, time?: number) {
    const was = this.shut;
    this.shut = now;
    // shut before the step sounds, not over its first hit
    const from = (time ?? 0) - 0.02, soon = this.transport.context.currentTime;
    for (const i of new Set([...was, ...now])) {
      if (was.has(i) === now.has(i)) continue;
      const g = this.gates[i]?.gain;
      if (time !== undefined && from <= soon) g?.setValueAtTime(this.gateOf(i), soon);
      else g?.rampTo(this.gateOf(i), 0.015, time === undefined ? undefined : from);
    }
  }

  private gateOf(i: number): number {
    if (this.shut.has(i)) return 0;
    return this.silent && this.heard().tracks[i]?.kind !== 'sampler' ? 0 : 1;
  }

  /** Level 0..1 per track, for meters. */
  levels(): number[] {
    return this.meters.map((m, i) => {
      const v = m.getValue() as number;
      return v <= -60 || this.shut.has(i) ? 0 : Math.min(1, (v + 60) / 60);
    });
  }

  /** The highest sample of the last ~20 ms in dB, per track (after its fader) and for the master; -Infinity in silence. */
  peaks(): { tracks: number[]; master: number } {
    if (!this.built) return { tracks: [], master: -Infinity };
    if (!this.peakTaps.length) {
      // both sides are read on their own: a mix of the two would show a panned track too low
      this.peakTaps = [...this.meters, this.masterMeter].map((m) => {
        const tap = new Tone.Analyser({ type: 'waveform', size: 1024, channels: 2 });
        m.connect(tap);
        return tap;
      });
    }
    const all = this.peakTaps.map((tap) => {
      let top = 0;
      for (const side of tap.getValue() as Float32Array[]) for (const x of side) top = Math.max(top, Math.abs(x));
      return 20 * Math.log10(top);
    });
    return { tracks: all.slice(0, -1), master: all[all.length - 1] };
  }

  /** Master output level 0..1 and the compressor's gain reduction in dB (0 = none). */
  master(): { level: number; reduction: number } {
    if (!this.built) return { level: 0, reduction: 0 };
    const v = this.masterMeter.getValue() as number;
    return { level: v <= -60 ? 0 : Math.min(1, (v + 60) / 60), reduction: Math.abs(this.bus.reduction) };
  }

  /**
   * Offline only: the output carries `count` tracks by themselves, after their faders, two channels each, instead of the
   * mix. Web Audio has 32 channels at most, so 16 tracks is all that fit at once.
   */
  splitTracks(from = 0, count = this.channels.length) {
    const ctx = Tone.getContext();
    this.bus.output.disconnect();
    const merge = ctx.createChannelMerger(count * 2);
    this.channels.slice(from, from + count).forEach((strip, i) => {
      const split = ctx.createChannelSplitter(2);
      Tone.connect(strip.output, split);
      split.connect(merge, 0, i * 2);
      split.connect(merge, 1, i * 2 + 1);
    });
    merge.connect(ctx.rawContext.destination);
  }

  /** The spectrum and loudness of the finished mix; the listening nodes are made when a mixer first asks. */
  scope(): ScopeRead | null {
    if (!this.built) return null;
    return (this.scopeTap ??= new Scope(this.bus.output)).read();
  }

  private trace?: { from: Tone.ToneAudioNode; tap: Tone.Analyser };
  /** The last ~40 ms of what the track's instrument plays, before its effects; null before the graph exists. */
  traceOf(track: number): Float32Array | null {
    const from = this.built ? this.chains[track]?.entry : undefined;
    if (!from) return null;
    if (this.trace?.from !== from) {
      this.untrace();
      this.trace = { from, tap: new Tone.Analyser({ type: 'waveform', size: 2048 }) };
      from.connect(this.trace.tap);
    }
    return this.trace!.tap.getValue() as Float32Array;
  }
  /** Nobody looks any more. */
  untrace() {
    this.trace?.tap.dispose();
    this.trace = undefined;
  }

  /**
   * The spectrum (dB) after one effect of a track, or, with no id, after all of them. It follows a chain that is
   * rebuilt; `stop` when nobody looks any more.
   */
  spectrumOf(track: number, id: string | null): { read(): { bins: Float32Array; hz: number } | null; stop(): void } {
    let from: Tone.ToneAudioNode | undefined;
    let tap: Tone.Analyser | undefined;
    const stop = () => { tap?.dispose(); tap = from = undefined; };
    return {
      stop,
      read: () => {
        const chain = this.built ? this.chains[track] : undefined;
        const node = chain && (id ? chain.devices[chain.ids.indexOf(id)]?.output : chain.devices.at(-1)?.output ?? chain.entry);
        if (!node) { stop(); return null; }
        if (node !== from) {
          stop();
          tap = new Tone.Analyser({ context: node.context, type: 'fft', size: 2048, smoothing: 0.8 });
          node.connect(tap);
          from = node;
        }
        return { bins: tap!.getValue() as Float32Array, hz: node.context.sampleRate };
      },
    };
  }

  /** The moving bands of an equalizer while somebody looks at it; it follows a chain that is rebuilt. `listen` keeps one band alone in the ear. */
  bandsOf(track: number, id: string | null): { read(): ReturnType<MovingBands['read']>; listen(n: number): void; stop(): void } {
    let now: MovingBands | undefined;
    const find = () => {
      const chain = this.built && id ? this.chains[track] : undefined;
      const next = chain?.devices[chain.ids.indexOf(id!)]?.bands;
      if (next !== now) now?.rest();
      return (now = next);
    };
    return { read: () => find()?.read() ?? [], listen: (n) => find()?.listen(n), stop: () => { now?.rest(); now = undefined; } };
  }

  /** What a track's compressor hears and takes away, while somebody looks; it follows a chain that is rebuilt. */
  squeezeOf(track: number, id: string): { read(): [number, number][]; stop(): void } {
    let now: BuiltDevice['squeeze'];
    return {
      read: () => {
        const chain = this.built ? this.chains[track] : undefined;
        const next = chain?.devices[chain.ids.indexOf(id)]?.squeeze;
        if (next !== now) now?.rest();
        return (now = next)?.read() ?? [];
      },
      stop: () => { now?.rest(); now = undefined; },
    };
  }

  /** FFT bins in dB (64), or null before the graph exists. */
  bins(): Float32Array | null {
    return this.analyser ? (this.analyser.getValue() as Float32Array) : null;
  }

  /** Play one hit of a track right now (pads, keyboard, MIDI, slice audition). */
  async audition(track: number, notes: number[], vel = 1) {
    // already running: play in this very task, a hand is waiting for the sound
    if (!this.built || Tone.getContext().state !== 'running') await this.ensureBuilt();
    try {
      // `immediate`, not `now`: `now` adds the sequencer's lookahead (100-150 ms), which a player hears as lag
      this.liveVoice(track)?.trigger(Tone.immediate() + LIVE_MARGIN, vel, notes);
      this.onHit(track, vel);
      this.sink?.note({ track, notes, vel, time: null, len: this.stepSec() });
    } catch (e) {
      this.droppedHits++;
      console.warn('dropped hit', e);
    }
  }

  /** tracks about to be played by hand: their live voices are made ahead, so the first hit is not late either */
  private expected: number[] = [];
  private warming: ReturnType<typeof setTimeout> | null = null;

  /**
   * The play surface shows these tracks. Voices cost CPU even when idle (about a fifth more for all eight),
   * so only tracks somebody is about to play get one ahead of time.
   */
  expectLive(tracks: number[]) {
    this.expected = tracks;
    this.warm();
  }

  /** one voice per turn of the event loop: making one takes a few tens of ms, and the music must go on */
  private warm() {
    if (this.offline || this.warming !== null) return;
    this.warming = setTimeout(() => {
      this.warming = null;
      if (!this.built) return;
      const i = this.expected.find((t) => !this.liveVoices[t] && this.chains[t] && this.heard().tracks[t]);
      if (i === undefined) return;
      this.liveVoice(i);
      this.warm();
    }, 40);
  }

  /**
   * A key or pad goes down: a synth sounds until `noteOff`, drums and slices play their hit.
   * `out` false: the note came from another device, and is not sent out again.
   */
  noteOn(track: number, notes: number[], vel = 1, out = true): LiveNote {
    const note: LiveNote = { notes, voice: null, up: false, end: null };
    const start = () => {
      try {
        const voice = this.liveVoice(track);
        const at = Tone.immediate() + LIVE_MARGIN;
        // lifted before the audio was ready: a plain short note, or it would never end
        if (voice?.press && !note.up) {
          voice.press(at, vel, notes);
          note.voice = voice;
        } else voice?.trigger(at, vel, notes);
        this.onHit(track, vel);
        if (out) note.end = this.sink?.note({ track, notes, vel, time: null, len: note.up ? this.stepSec() : null }) ?? null;
      } catch (e) {
        this.droppedHits++;
        console.warn('dropped hit', e);
      }
    };
    if (this.built && Tone.getContext().state === 'running') start();
    else void this.ensureBuilt().then(start);
    return note;
  }

  noteOff(note: LiveNote) {
    if (note.up) return;
    note.up = true;
    note.voice?.lift?.(Tone.immediate() + LIVE_MARGIN, note.notes);
    note.end?.();
  }

  /** Whether a held note still sounds from the track's voice: a sound that needed another voice has let it go. */
  noteKept(track: number, note: LiveNote): boolean {
    return !note.voice || note.voice === this.liveVoices[track];
  }

  /** The audio clock, for measuring how long a key is held. */
  get clock(): number { return this.built ? Tone.getContext().rawContext.currentTime : 0; }

  /** changes with every Play and Stop */
  private run = 0;

  /** Where in the running music a hit made now is heard, by the global clock; step null when nothing plays (or a bar is being counted in). */
  livePlace(): { run: number; step: number | null; nudge: number } {
    const none = { run: this.run, step: null, nudge: 0 };
    if (!this.running) return none;
    const at = quantizeHit(this.heardNow(), this.marks.map((m) => ({ time: m.time, pattern: 0, pos: m.g })), this.stepSec());
    return at ? { run: this.run, step: at.pos, nudge: at.nudge } : none;
  }

  /** Audio time of what the player hears at this moment. */
  private heardNow(): number { return Tone.immediate() - this.outputLatency(); }

  /** Plays the clip of `scene` on `track` as if it had been looping since step `started`: a captured loop goes on in phase. */
  continueClip(track: number, scene: number, started: number) {
    const p = this.heard();
    if (!this.running || (p.mode === 'arrangement' && p.arr.length > 0)) return;
    this.launch = this.ensureLaunch().map((l, i) => (i === track ? { clip: scene, started: Math.min(started, this.g), queued: null } : l));
    this.voices[track]?.releaseHeld?.(Tone.now());
    this.announce();
  }

  /** A part was just recorded on a track that plays nothing: its clip joins in, on the clock it was recorded against. */
  joinClip(track: number, scene: number) {
    const p = this.heard();
    if (!this.running || (p.mode === 'arrangement' && p.arr.length > 0)) return;
    this.launch = this.ensureLaunch().map((l, i) => (i === track && l.clip === null && l.queued === null ? { clip: scene, started: 0, queued: null } : l));
  }

  private liveVoice(i: number): Voice | null {
    const track = this.heard().tracks[i];
    const chain = this.chains[i];
    if (!track || !chain) return null;
    let voice = this.liveVoices[i];
    if (!voice) {
      const p = this.heard();
      voice = this.makeVoice(i, p);
      if (isBank(voice)) voice.at = timbreKey(track, timbreOf(p.patterns[p.current], i));
      voice.node.connect(chain.entry);
      voice.setParams(withAutomation(track, this.autoOf(i)).params);
      this.liveVoices[i] = voice;
      this.syncLfos(i, track);
    }
    return voice;
  }

  // --- preview: hear a candidate phrase without writing it ---
  private previewTimer: ReturnType<typeof setInterval> | null = null;
  private previewTracks: number[] = [];
  /** audio time from which only the preview is heard; null = no preview */
  private soloFrom: number | null = null;
  private previewId = 0;
  /** sounds a preview brings along: one per track, plugged into its chain in place of the track's own */
  private guests = new Map<number, { key: string; voice: Voice; ring: number }>();
  /** the loop being heard: where it began, its tempo, and up to when its hits are already on the audio clock */
  private previewLoop: { origin: number; bpm: number; sent: number } | null = null;
  /** moves the preview's hits that are still to come to the project's tempo and swing */
  private retimePreview: ((bpm: number, swing: number) => void) | null = null;
  get previewing() { return this.previewTimer !== null; }
  /** steps since the preview's loop began, not wrapped; null before its first sound and when there is none */
  get previewPos(): number | null {
    if (!this.previewLoop) return null;
    const at = (Tone.immediate() - this.previewLoop.origin) / (60 / this.previewLoop.bpm / 4);
    return at < 0 ? null : at;
  }
  /** Steps since the loop being previewed began, as heard now; null while nothing is previewed. The caller wraps it to the loop's length. */
  previewStep(): number | null {
    const l = this.previewLoop;
    if (!l) return null;
    const at = (this.heardNow() - l.origin) / (60 / l.bpm / 4);
    return at >= 0 ? at : null;
  }
  /** told when a preview ends by itself: a one-shot is over, or the song was started */
  onPreviewEnd: (() => void) | null = null;

  /**
   * Plays phrases (one per track, `bars` long) through the tracks' own voices, chains and faders, looping
   * until `stopPreview`. A preview is heard alone: playing clips go silent when it starts and come back, still
   * in time, when it stops. The project is not touched. Hits are handed to the audio clock a fraction of a
   * second ahead, so stopping cuts the sound within that. While the transport runs, the preview starts on
   * the next beat. With `inTime` the loop that is already heard goes on without a break and only its content changes:
   * parts accepted one by one keep playing while the next one is tried over them. A part with a `sound` is heard with
   * that preset, of any kind, instead of the track's own sound.
   */
  async previewPhrase(parts: { track: number; hits: GenHit[]; sound?: { kind: TrackKind; preset: string } }[], bars: number, loop = true, inTime = false) {
    used('generate', 'preview');
    // from one take to the next the clips stay silent
    if (!inTime) this.endPreviewLoop();
    const mine = ++this.previewId;
    await this.ensureBuilt();
    // stopped, or another take asked for, while the engine was being built
    if (mine !== this.previewId) return;
    const { bpm, swing } = this.heard();
    const going = this.previewLoop?.bpm === bpm ? this.previewLoop : null;
    const before = this.previewTracks;
    if (this.previewTimer !== null) clearInterval(this.previewTimer);
    this.previewTimer = null;
    let passSec = bars * 16 * (60 / bpm / 4);
    const lanes = parts.filter((p) => this.voices[p.track]).map((p) => ({ track: p.track, voice: p.sound && this.guest(p.track, p.sound), hits: p.hits, events: previewTimes(p.hits, bpm, swing), next: 0 }));
    // pass through the phrase, so steps that play only on some passes (a:b) or by chance sound like they will in the clip
    let pass = 0;
    if (!lanes.length) { this.stopPreview(); return; }
    let start = Tone.immediate() + START_DELAY;
    if (going) {
      // same grid, counted from where the loop began; what is on the audio clock already is not sent twice
      const from = Math.max(going.sent, Tone.now());
      pass = Math.max(0, Math.floor((from - going.origin) / passSec + 1e-6));
      start = going.origin + pass * passSec;
      for (const l of lanes) while (l.next < l.events.length && start + l.events[l.next].time < from - 1e-6) l.next++;
    } else if (this.running) {
      const tp = this.transport;
      const toBeat = (tp.nextSubdivision('4n') as number) - tp.seconds;
      if (Number.isFinite(toBeat) && toBeat > 0 && toBeat < 3) start = Tone.now() + toBeat;
    }
    this.soloFrom ??= start;
    this.previewTracks = lanes.map((l) => l.track);
    for (const t of before) if (!this.previewTracks.includes(t)) this.voices[t]?.releaseHeld?.(Tone.now());
    for (const t of [...this.guests.keys()]) if (!lanes.some((l) => l.track === t && l.voice)) this.dismiss(t);
    const state = { origin: going?.origin ?? start, bpm, sent: Math.max(going?.sent ?? 0, start) };
    this.previewLoop = state;
    let swung = swing;
    this.retimePreview = (to, sw) => {
      if (to === state.bpm && sw === swung) return;
      // what is on the audio clock already stays; from there the loop goes on from the same place in the new tempo
      const k = state.bpm / to;
      start = state.sent - (state.sent - start) * k;
      state.origin = state.sent - (state.sent - state.origin) * k;
      passSec *= k;
      state.bpm = to;
      swung = sw;
      for (const l of lanes) l.events = previewTimes(l.hits, to, sw);
    };
    const AHEAD = 0.25;
    const feed = () => {
      const horizon = Tone.now() + AHEAD;
      let done = true;
      for (const lane of lanes) {
        while (lane.next < lane.events.length && start + lane.events[lane.next].time < horizon) {
          const e = lane.events[lane.next++];
          if (e.every && pass % e.every[1] !== e.every[0] - 1) continue;
          if (e.prob !== undefined && Math.random() >= e.prob) continue;
          const at = Math.max(start + e.time, Tone.immediate() + 0.005);
          try {
            (lane.voice ?? this.voices[lane.track])?.trigger(at, e.vel, e.notes, { slide: e.slide, gate: e.gate });
            this.sink?.note({ track: lane.track, notes: e.notes, vel: e.vel, time: at, len: e.gate ?? 60 / state.bpm / 4 });
            if (!this.offline) this.draw(() => this.onHit(lane.track, e.vel), at);
          } catch (err) {
            this.droppedHits++;
            console.warn('dropped hit', err);
          }
        }
        if (lane.next < lane.events.length) done = false;
      }
      state.sent = Math.max(state.sent, Math.min(horizon, start + passSec));
      if (done && Tone.now() >= start + passSec - AHEAD) {
        if (loop) {
          start += passSec;
          pass++;
          lanes.forEach((l) => { l.next = 0; });
        } else {
          this.stopPreview();
          this.onPreviewEnd?.();
        }
      }
    };
    this.previewTimer = setInterval(feed, 40);
    feed();
  }

  stopPreview() {
    this.endPreviewLoop();
    this.soloFrom = null;
    this.previewId++;
  }

  /** The voice of a sound brought along for a preview on this track; the same one while the sound stays the same. */
  private guest(track: number, sound: { kind: TrackKind; preset: string }): Voice {
    const key = `${sound.kind}|${sound.preset}`;
    const was = this.guests.get(track);
    if (was?.key === key) return was.voice;
    if (was) this.dismiss(track);
    const preset = getPreset(sound.kind, sound.preset);
    const voice = createVoice(sound.kind, preset.config, () => ({ buffer: null, slices: 0 }));
    voice.node.connect(this.chains[track].entry);
    voice.setParams(presetParams(preset));
    this.guests.set(track, { key, voice, ring: ringSeconds(preset.config) });
    return voice;
  }

  /** It is let go, rings out and is freed. */
  private dismiss(track: number) {
    const g = this.guests.get(track);
    if (!g) return;
    this.guests.delete(track);
    g.voice.releaseHeld?.(Tone.now());
    setTimeout(() => g.voice.dispose(), Math.max(1.5, g.ring + 0.5) * 1000);
  }

  private endPreviewLoop() {
    if (this.previewTimer !== null) clearInterval(this.previewTimer);
    this.previewTimer = null;
    const now = Tone.now();
    for (const t of this.previewTracks) this.voices[t]?.releaseHeld?.(now);
    for (const t of [...this.guests.keys()]) this.dismiss(t);
    this.previewTracks = [];
    this.previewLoop = null;
    this.retimePreview = null;
  }

  /**
   * Hear a patch on a track without changing the project: a temporary voice plugs into the
   * track's own chain and mixer strip, plays one hit and is freed a few seconds later.
   */
  async auditionPatch(track: number, cfg: VoiceConfig, notes: number[], vel = 1, params?: SoundParams) {
    used('sound', 'audition');
    await this.ensureBuilt();
    const chain = this.chains[track];
    const t = this.heard().tracks[track];
    if (!chain || !t) return;
    const voice = createVoice(t.kind, cfg, () => ({ buffer: null, slices: 0 }));
    try {
      voice.node.connect(chain.entry);
      voice.setParams(params ?? t.params);
      voice.trigger(Tone.immediate() + LIVE_MARGIN, vel, notes);
    } catch (e) {
      this.droppedHits++;
      console.warn('dropped hit', e);
    }
    setTimeout(() => voice.dispose(), Math.max(3, ringSeconds(cfg) + 0.5) * 1000);
  }

  /**
   * Where a live hit made now belongs in the clip playing on `track`, judged by when the
   * player heard the beat: the audio clock minus the output latency. Null when not playing.
   * A stopped track records into the current scene against the global clock.
   */
  placeHit(track: number): Placement | null {
    if (!this.running) return null;
    const heard = this.heardNow();
    const cur = this.heard().current;
    if (!this.marks.length && this.startsAt !== null) {
      // still counting in: only a hit that leans into the first beat belongs to it
      const step = this.stepSec();
      if (this.startsAt - heard > step / 2) return null;
      return quantizeHit(heard, [{ time: this.startsAt - step, pattern: this.launch[track]?.clip ?? cur, pos: -1 - (this.launch[track]?.started ?? 0) }], step);
    }
    const marks: TickMark[] = this.marks.map((m) => {
      const scene = m.scenes[track];
      return scene === null || scene === undefined ? { time: m.time, pattern: cur, pos: m.g } : { time: m.time, pattern: scene, pos: m.pos[track] };
    });
    return quantizeHit(heard, marks, this.stepSec());
  }

  /** After recording into a step that hasn't played yet, don't play it again this time round. */
  skipNext(placement: Placement, track: number) {
    if (placement.ahead) this.skip.add(`${placement.pattern}:${placement.pos}:${track}`);
  }

  /** Hold-to-stutter: loop the last `steps` steps while held; null releases. */
  setRepeat(steps: number | null) {
    this.repeatLen = steps;
    if (steps === null) {
      this.repeatAnchor = -1;
      this.repeatCount = 0;
    }
  }

  /** XY performance FX on the master. x and y are 0..1 (y = 1 at the top); null mode resets. */
  setPerf(mode: PerfMode | null, x: number, y: number) {
    if (mode) this.perfMode = mode;
    if (!this.built) return;
    const ramp = 0.03;
    let cutoff = 20000;
    let q = 0.7;
    let delaySend = 0;
    let feedback = DELAY_FEEDBACK;
    let revSend = 0;
    let bright = REVERB_BRIGHT;
    if (mode === 'filter') {
      cutoff = 80 * Math.pow(20000 / 80, x);
      q = 0.7 + y * 10;
    } else if (mode === 'delay') {
      delaySend = y;
      feedback = 0.3 + x * 0.6;
    } else if (mode === 'reverb') {
      revSend = x * 1.2;
      bright = 400 * Math.pow(REVERB_BRIGHT / 400, y);
    }
    this.perfFilter.frequency.rampTo(cutoff, ramp);
    this.perfFilter.Q.rampTo(q, ramp);
    this.perfDelaySend.gain.rampTo(delaySend, ramp);
    this.delay.feedback.rampTo(feedback, ramp);
    this.perfRevSend.gain.rampTo(revSend, ramp);
    this.revReturn.frequency.rampTo(bright, ramp);
  }

  async startRecording() {
    await this.ensureBuilt();
    await this.recorder?.start();
  }

  /** Resolves with the recorded container blob (webm/ogg/mp4 depending on browser). */
  async stopRecording(): Promise<Blob> {
    if (!this.recorder) throw new Error('not recording');
    return this.recorder.stop();
  }

  /**
   * Sidechain: pulls the ducked tracks down and lets them swell back, each along its own curve or the project's.
   * `step` null: a kick, for the tracks that wait for one; else the step of the beat, for those that need none.
   */
  private duck(time: number, project: Project, stepSeconds: number, step: number | null) {
    const starts = (pump: Pump | undefined) => (step === null ? pump?.by !== 'beat' : pump?.by === 'beat' && step % pump.len === 0);
    if (starts(project.pump)) this.dipped(-1, time);
    project.tracks.forEach((t, i) => {
      const pump = pumpOf(project, i);
      if (t.kind === 'kick' || !starts(pump)) return;
      if (t.pump) this.dipped(i, time);
      // equalizer bands that follow the kick go down the same curve, all the way: how far is their own setting
      const moving = this.chains[i]?.devices.filter((d) => d.bands);
      if (moving?.length) {
        const whole = pump ? pumpPoints(time, 1, { ...pump, by: 'kick' }, stepSeconds) : duckPoints(time, 1, project.duckRelease);
        moving.forEach((d) => d.bands!.dip(time, whole));
      }
      const g = this.inputs[i]?.gain;
      if (t.duck <= 0 || !g) return;
      g.cancelAndHoldAtTime(time);
      for (const q of pump ? pumpPoints(time, t.duck, pump, stepSeconds) : duckPoints(time, t.duck, project.duckRelease)) g.linearRampToValueAtTime(q.gain, q.time);
      if (pump?.by === 'beat') this.pumped.add(i);
    });
  }
  /** a curve on every beat ends where the next begins, which may be shut: tracks it no longer moves are opened again */
  private pumped = new Set<number>();
  private unpump(time: number, project?: Project) {
    for (const i of this.pumped) {
      const t = project?.tracks[i];
      if (t && pumpOf(project!, i)?.by === 'beat' && t.duck > 0 && t.kind !== 'kick') continue;
      this.pumped.delete(i);
      const g = this.inputs[i]?.gain;
      g?.cancelAndHoldAtTime(time);
      g?.linearRampToValueAtTime(1, time + 0.02);
    }
  }
  /** when the last dips began, some of them still ahead: by track with a curve of its own, -1 for the project's */
  private duckedAt = new Map<number, number[]>();
  private dipped(who: number, time: number) {
    if (!this.offline) this.duckedAt.set(who, [...(this.duckedAt.get(who) ?? []).slice(-7), time]);
  }
  /** Seconds since the dip that is heard now began, null before the first: for the picture of the curve. `track`: one with its own. */
  sinceDuck(track = -1): number | null {
    const now = Tone.immediate();
    const at = this.duckedAt.get(track)?.filter((t) => t <= now).pop();
    return at === undefined || !this.running ? null : now - at;
  }

  /** The track list changed (added, removed, moved): stop the song and rebuild the graph for the new layout. */
  private relayout(p: Project) {
    if (!this.built || p.tracks.map((t) => t.kind).join() === this.builtFor) return;
    if (this.running) this.stop();
    this.launch = [];
    this.holdUntil = [];
    this.stopPreview();
    this.build(p);
  }

  private build(p: Project) {
    // rebuild the graph only if the track layout changed
    const sig = p.tracks.map((t) => t.kind).join();
    if (sig === this.builtFor) return;
    if (!this.offline) setupContext();
    this.teardown();
    this.syncSig = [];

    this.transport = Tone.getTransport();
    this.bus = new MasterBus(!!p.glue);
    const limiter = this.bus.output.toDestination();
    this.perfFilter = new Tone.Filter(20000, 'lowpass').connect(this.bus.input);
    const master = new Tone.Gain(1).connect(this.perfFilter);
    this.masterGain = master;
    this.masterMeter = new Tone.Meter({ smoothing: 0.8 });
    limiter.connect(this.masterMeter);
    const dry = new Tone.Gain(1).connect(master);

    this.delay = new Tone.FeedbackDelay({ delayTime: delaySeconds(SEND_DELAY_TIME, p.bpm), maxDelay: 2, feedback: DELAY_FEEDBACK, wet: 1 }).connect(master);
    this.reverb = new SendReverb(!!p.glue);
    this.revReturn = new Tone.Filter(REVERB_BRIGHT, 'lowpass').connect(master);
    this.reverb.output.connect(this.revReturn);
    this.perfDelaySend = new Tone.Gain(0).connect(this.delay);
    this.perfRevSend = new Tone.Gain(0).connect(this.reverb.input);
    dry.connect(this.perfDelaySend);
    dry.connect(this.perfRevSend);

    this.analyser = new Tone.Analyser('fft', 64);
    limiter.connect(this.analyser);
    this.recorder = this.offline ? undefined : new Tone.Recorder();
    if (this.recorder) limiter.connect(this.recorder);

    this.nodes.push(master, this.masterMeter, dry, this.delay, this.revReturn,
      this.perfFilter, this.perfDelaySend, this.perfRevSend, this.analyser);
    if (this.recorder) {
      // Chrome stops pulling a graph that is entirely silent, and then MediaRecorder never
      // reports that it started: recording a silent mix would hang. A -120 dB oscillator
      // (below one 16-bit step) keeps the stream alive without being audible.
      const keepAlive = new Tone.Oscillator({ frequency: 40, volume: -120 }).connect(this.recorder).start();
      this.nodes.push(this.recorder, keepAlive);
    }
    if (!this.offline) {
      this.click = new Tone.Synth({ oscillator: { type: 'square' }, envelope: { attack: 0.001, decay: 0.03, sustain: 0, release: 0.01 }, volume: -14 }).toDestination();
      this.nodes.push(this.click);
    }

    this.voices = p.tracks.map((_, i) => this.makeVoice(i, p));
    this.voicePreset = p.tracks.map((_, i) => soundSig(p, i));
    this.voiceRing = p.tracks.map((_, i) => ringsOf(p, i));
    this.voices.forEach((v, i) => {
      const strip = new Strip();
      // the meter listens before the gate: a track that Live plays still shows that it is playing
      const gate = new Tone.Gain(this.gateOf(i));
      strip.output.connect(gate);
      gate.connect(dry);
      const swell = new Tone.Gain(1).connect(strip.input);
      const input = new Tone.Gain(1).connect(swell);
      this.swells.push(swell);
      this.lfos.push([]);
      const a = new Tone.Gain(0).connect(this.delay);
      const b = new Tone.Gain(0).connect(this.reverb.input);
      const meter = new Tone.Meter({ smoothing: 0.8 });
      this.inputs.push(input);
      this.taps.push(new Tone.Gain(1));
      this.chains.push(this.makeChain(p.tracks[this.inputs.length - 1].devices, v.node, input, this.taps[i]));
      gate.connect(a);
      gate.connect(b);
      strip.output.connect(meter);
      this.gates.push(gate);
      this.channels.push(strip);
      this.sendA.push(a);
      this.sendB.push(b);
      this.meters.push(meter);
    });
    this.delayBpm = p.bpm;
    this.builtFor = sig;
    this.built = true;
    this.sync(p);
    this.warm();
  }

  private makeVoice(i: number, p: Project): Voice {
    const track = p.tracks[i];
    if (!othersOf(p, i).length) return this.oneVoice(i, track);
    const bank = bankVoice(new Tone.Gain(1), () => Tone.now(), (dispose) => setTimeout(dispose, (SAMPLE_RING + 1) * 1000));
    bank.set(this.wanted(p, i));
    return bank;
  }

  private oneVoice(i: number, track: Project['tracks'][number]): Voice {
    const source = () => {
      const tr = this.heard().tracks[i];
      return { buffer: getSample(tr?.sample ?? null), slices: tr?.slices ?? 1, cuts: tr?.cuts, root: tr?.root, loop: tr?.loop };
    };
    return ownSound(track) ? sampled(track.kind, source) : createVoice(track.kind, voiceSpec(track), source);
  }

  /** The track's own sound and those its places give it. */
  private wanted(p: Project, i: number): Wanted[] {
    const one = (key: string, track: Project['tracks'][number]): Wanted => {
      const spec = voiceSpec(track);
      return {
        key,
        sig: voiceSig(track),
        base: ownSound(track) ? 'sample' : track.preset,
        cfg: ownSound(track) ? null : typeof spec === 'string' ? getPreset(track.kind, spec).config : spec,
        make: () => this.oneVoice(i, track),
      };
    };
    return [one('', p.tracks[i]), ...othersOf(p, i).map(([key, x]) => one(key, trackWith(p.tracks[i], x)))];
  }

  /** Samples have been loaded: tracks that were waiting for theirs on a preset change over. */
  samplesReady() {
    this.sync(this.heard());
  }

  /** A knob of the instrument moved: the voice takes the new patch as it plays, where it can. */
  private respec(i: number, p: Project): boolean {
    const track = p.tracks[i];
    const was = this.voicePreset[i];
    const voice = this.voices[i], live = this.liveVoices[i];
    const banked = othersOf(p, i).length > 0;
    if (banked !== isBank(voice)) return false;
    if (banked && isBank(voice)) {
      const list = this.wanted(p, i);
      voice.set(list);
      if (live && isBank(live)) live.set(list);
      this.voicePreset[i] = soundSig(p, i);
      this.voiceRing[i] = Math.max(this.voiceRing[i] ?? 0, ringsOf(p, i));
      return true;
    }
    if (ownSound(track) || (was !== track.preset && !was.startsWith(`${track.preset}|`))) return false;
    const spec = voiceSpec(track);
    const cfg = typeof spec === 'string' ? getPreset(track.kind, spec).config : spec;
    if (!this.voices[i].respec?.(cfg)) return false;
    if (this.liveVoices[i] && !this.liveVoices[i]!.respec?.(cfg)) return false;
    this.voicePreset[i] = soundSig(p, i);
    this.voiceRing[i] = Math.max(this.voiceRing[i] ?? 0, ringOf(track));
    return true;
  }

  /** Replace one track's instrument without touching the rest of the graph or the transport. */
  private swapVoice(i: number, p: Project) {
    const track = p.tracks[i];
    const old = this.voices[i];
    const oldLive = this.liveVoices[i];
    this.liveVoices[i] = null; // made again with the new sound, by the next hit or ahead of it
    this.warm();
    const voice = this.makeVoice(i, p);
    voice.node.connect(this.chains[i].entry);
    voice.setParams(track.params);
    this.voices[i] = voice;
    this.voicePreset[i] = soundSig(p, i);
    // a held legato note would otherwise sound until the old voice is freed, then be cut
    old.releaseHeld?.(Tone.now());
    oldLive?.releaseHeld?.(Tone.immediate());
    // let the old voice's tail ring out before freeing it: as long as its slowest envelope, not a fixed 1.5 s
    const ring = Math.max(1.5, (this.voiceRing[i] ?? 0) + 0.5);
    this.voiceRing[i] = ringsOf(p, i);
    setTimeout(() => { old.dispose(); oldLive?.dispose(); }, ring * 1000);
  }

  private teardown() {
    this.untrace();
    this.scopeTap?.dispose();
    this.scopeTap = undefined;
    this.voices.forEach((v) => v.dispose());
    this.liveVoices.forEach((v) => v?.dispose());
    this.guests.forEach((g) => g.voice.dispose());
    this.guests.clear();
    [...this.taps, ...this.channels, ...this.gates, ...this.inputs, ...this.swells, ...this.lfos.flat().flatMap((l) => [l.wave, l.depth]), ...this.sendA, ...this.sendB, ...this.peakTaps, ...this.meters, ...this.nodes].forEach((n) => n.dispose());
    if (this.built) { this.bus.dispose(); this.reverb.dispose(); }
    this.chains.forEach((c) => this.disposeChain(c));
    this.chains = [];
    this.voices = [];
    this.liveVoices = [];
    this.channels = [];
    this.gates = [];
    this.taps = [];
    this.shut.clear();
    this.inputs = [];
    this.pumped.clear();
    this.swells = [];
    this.lfos = [];
    this.sendA = [];
    this.sendB = [];
    this.meters = [];
    this.peakTaps = [];
    this.nodes = [];
  }

  private sync(p: Project) {
    if (!this.built) return;
    if (this.offline || this.lead?.bpm == null) {
      this.transport.bpm.value = p.bpm;
      this.tuneDelay(p.bpm);
    } else this.retune();
    this.transport.swing = p.swing;
    this.transport.swingSubdivision = '16n';
    this.retimePreview?.(p.bpm, p.swing);
    this.masterGain.gain.value = p.master <= -60 ? 0 : Tone.dbToGain(p.master);
    this.bus.setGlue(!!p.glue);
    this.reverb.setGlue(!!p.glue);
    p.tracks.forEach((track, i) => {
      if (!this.channels[i]) return;
      if (this.voicePreset[i] !== soundSig(p, i)) {
        if (!this.respec(i, p)) this.swapVoice(i, p);
        this.syncSig[i] = '';
      }
      // a key or a pad plays the sound of the open scene
      for (const v of [this.voices[i], this.liveVoices[i]]) if (v && isBank(v)) v.at = timbreKey(track, timbreOf(p.patterns[p.current], i));
      const eff = withAutomation(track, this.autoOf(i));
      // every edit clones the project and lands here: only a track whose own settings changed is touched,
      // instead of re-setting every voice and every device (hundreds of AudioParam events) per slider tick
      // a delay's time is a note value, so the tempo is one of its settings
      const tempo = eff.devices.some((d) => d.kind === 'delay') ? p.bpm : 0;
      const sig = JSON.stringify([tempo, eff.vol, eff.pan, eff.sendA, eff.sendB, eff.params, eff.devices.map((d) => [d.id, d.kind, d.on, d.params]), eff.lfos]);
      if (sig === this.syncSig[i]) return;
      this.syncSig[i] = sig;
      if (!this.autoVals.has(`${i}|vol`)) this.channels[i].volume.value = track.vol <= -60 ? -Infinity : track.vol;
      if (!this.autoVals.has(`${i}|pan`)) this.channels[i].pan.value = track.pan;
      if (!this.autoVals.has(`${i}|sendA`)) this.sendA[i].gain.value = track.sendA;
      if (!this.autoVals.has(`${i}|sendB`)) this.sendB[i].gain.value = track.sendB;
      this.voices[i].setParams(eff.params);
      this.liveVoices[i]?.setParams(eff.params);
      this.syncChain(i, eff.devices);
      this.syncLfos(i, track);
    });
    // after all chains: a compressor may listen to a track that was changed later in the list
    p.tracks.forEach((t, i) => t.devices.forEach((d, k) => {
      const from = keyTrack(d, i, p.tracks.length);
      this.chains[i]?.devices[k]?.follow?.(from === null ? null : this.taps[from] ?? null);
    }));
    if (!this.running && !this.offline && this.shut.size) this.keepShut(new Set());
  }

  /** The nodes an LFO's target stands for now. Voices and chains are replaced while the song plays, so this is asked again. */
  private lfoSinks(i: number, target: string): Tone.InputNode[] {
    if (target === 'vol') return [this.swells[i].gain];
    if (target === 'pan') return [this.channels[i].pan];
    if (target === 'tone') {
      const of = (node: Voice['node']) => (node instanceof Tone.Filter ? node.detune : null);
      return [this.voices[i], this.liveVoices[i]].flatMap((v) => (!v ? [] : isBank(v) ? v.tones(of) : [of(v.node)].filter((x) => x !== null)));
    }
    const chain = this.chains[i];
    const detune = chain?.devices[chain.ids.indexOf(target.slice(2, target.indexOf('.')))]?.detune;
    return detune ? [detune] : [];
  }

  private syncLfos(i: number, track: Project['tracks'][number]) {
    const want = track.lfos ?? [];
    const have = this.lfos[i];
    while (have.length > want.length) {
      const l = have.pop()!;
      l.wave.dispose();
      l.depth.dispose();
    }
    want.forEach((l, k) => {
      let n = have[k];
      if (!n) {
        n = { wave: new Tone.Signal(0), depth: new Tone.Gain(0), to: '', stands: 0 };
        n.wave.connect(n.depth);
        have[k] = n;
      }
      const amount = l.on ? l.depth * reachOf(l.target) : 0;
      if (n.to !== l.target) { n.depth.gain.cancelScheduledValues(0); n.depth.gain.value = amount; }
      else n.depth.gain.rampTo(amount, 0.03);
      n.to = l.target;
      n.depth.disconnect();
      // a plain gain adds to what the parameter is set to; a signal would take the parameter over
      for (const sink of this.lfoSinks(i, l.target)) n.depth.connect(sink);
    });
  }

  /** Draws the waves of the next two steps. Even steps only: swing delays the odd ones. */
  private runLfos(project: Project, at: number, time: number, stepSeconds: number) {
    if (at % 2) return;
    project.tracks.forEach((t, i) => t.lfos?.forEach((l, k) => {
      const n = this.lfos[i]?.[k];
      if (!n || !l.on) return;
      n.wave.cancelScheduledValues(time);
      n.wave.setValueAtTime(n.stands, time);
      for (const p of lfoPoints(l, at, 2, n.stands, 0.003 / stepSeconds)) {
        n.wave.linearRampToValueAtTime(p.v, time + p.at * stepSeconds);
        n.stands = p.v;
      }
    }));
  }

  /** The song stopped: everything eases back to where its knob stands. */
  private restLfos(at: number) {
    for (const n of this.lfos.flat()) {
      n.wave.cancelAndHoldAtTime(at);
      n.wave.linearRampToValueAtTime(0, at + 0.05);
      n.stands = 0;
    }
  }

  /** entry -> d1 -> d2 -> ... -> sink; the voice (if given) plugs into the entry */
  private makeChain(devices: Project['tracks'][number]['devices'], voiceNode: Tone.ToneAudioNode | null, sink: Tone.ToneAudioNode, tap: Tone.ToneAudioNode) {
    const entry = barrier();
    const built = devices.map((d) => buildDevice(d));
    let prev: Tone.ToneAudioNode = entry;
    for (const b of built) {
      prev.connect(b.input);
      prev = b.output;
    }
    prev.connect(sink);
    prev.connect(tap);
    voiceNode?.connect(entry);
    return { sig: chainSignature(devices), entry, devices: built, ids: devices.map((d) => d.id), tail: chainTailSeconds(devices, this.heard().bpm) };
  }

  private disposeChain(c: { entry: Tone.Delay; devices: BuiltDevice[] }) {
    c.entry.dispose();
    c.devices.forEach((d) => d.dispose());
  }

  /** Parameters and bypass are updated in place; a changed lineup rebuilds only this track's chain. */
  private syncChain(i: number, devices: Project['tracks'][number]['devices']) {
    const chain = this.chains[i];
    if (!chain) return;
    if (chain.sig !== chainSignature(devices)) {
      const old = chain;
      const voice = this.voices[i];
      voice.node.disconnect(old.entry);
      this.chains[i] = this.makeChain(devices, voice.node, this.inputs[i], this.taps[i]);
      const live = this.liveVoices[i];
      live?.node.disconnect(old.entry);
      live?.node.connect(this.chains[i].entry);
      // let the old chain's tail (reverb, delay repeats) ring out before freeing it
      setTimeout(() => this.disposeChain(old), Math.max(1.5, old.tail + 0.5) * 1000);
      return;
    }
    devices.forEach((d, k) => {
      chain.devices[k].apply(d.params);
      chain.devices[k].setOn(d.on);
    });
    chain.tail = chainTailSeconds(devices, this.heard().bpm);
  }

  /** values the curves hold for track i right now */
  private autoOf(i: number): { param: string; v: number }[] {
    const out: { param: string; v: number }[] = [];
    const prefix = `${i}|`;
    for (const [k, v] of this.autoVals) if (k.startsWith(prefix)) out.push({ param: k.slice(prefix.length), v });
    return out;
  }

  private setMixerAt(i: number, param: string, v: number, at: number, ramp?: number) {
    const target = param === 'vol' ? this.channels[i]?.volume : param === 'pan' ? this.channels[i]?.pan : param === 'sendA' ? this.sendA[i]?.gain : param === 'sendB' ? this.sendB[i]?.gain : undefined;
    if (!target) return;
    const val = param === 'vol' && v <= -60 ? -Infinity : v;
    target.setValueAtTime(val, at);
    if (ramp !== undefined) target.linearRampToValueAtTime(param === 'vol' && ramp <= -60 ? -Infinity : ramp, at + this.stepSec());
  }

  private stepSec() { return 60 / this.tempo() / 4; }

  /** Curves of the clips playing now: ramps for the mixer, direct sets for macros and devices; what lost its curve goes back. */
  private runAutomation(project: Project, launch: TrackLaunch[], posOf: number[], time: number, g: number, then: ArrangementState['tracks'] | null) {
    const now = new Map<string, number>();
    // only what actually moved is pushed to the audio graph: a held curve value (or a mixer-only curve)
    // used to re-apply every macro and every device of the track on every step
    const macros = new Set<number>();
    const devices = new Map<number, Set<string>>();
    const moved = (i: number, param: string) => {
      if (param === 'tone' || param === 'decay' || param === 'tune') macros.add(i);
      else if (param.startsWith('d:')) {
        const id = param.slice(2, param.indexOf('.'));
        const ids = devices.get(i) ?? new Set<string>();
        ids.add(id);
        devices.set(i, ids);
      }
    };
    launch.forEach((l, i) => {
      if (l.clip === null) return;
      const pattern = project.patterns[l.clip];
      const len = trackLength(pattern, i);
      const to = then?.[i];
      const after = to && ((param: string) => {
        if (to.scene === null) return undefined;
        const next = project.patterns[to.scene];
        return valueAt(envelopesOf(next, i).find((e) => e.param === param)?.points ?? [], (g + 1 - to.started) % trackLength(next, i)) ?? storedValue(project.tracks[i], param);
      });
      for (const a of activeValues(pattern, i, posOf[i] % len, len, after)) {
        const key = `${i}|${a.param}`;
        now.set(key, a.v0);
        if (this.autoVals.get(key) !== a.v0) moved(i, a.param);
        if (a.param === 'vol' || a.param === 'pan' || a.param === 'sendA' || a.param === 'sendB') this.setMixerAt(i, a.param, a.v0, time, a.v1);
      }
    });
    for (const [k, v] of this.autoVals) {
      if (now.has(k)) { this.autoRest.delete(k); continue; }
      const bar = k.indexOf('|');
      const i = Number(k.slice(0, bar));
      const param = k.slice(bar + 1);
      // the clip is over and its last note still rings: the knobs stay where they were for a bar
      if (launch[i]?.clip === null) {
        const until = this.autoRest.get(k) ?? g + 16;
        this.autoRest.set(k, until);
        if (g < until) { now.set(k, v); continue; }
      }
      this.autoRest.delete(k);
      moved(i, param);
      const stored = storedValue(project.tracks[i], param);
      if (stored !== undefined && (param === 'vol' || param === 'pan' || param === 'sendA' || param === 'sendB')) this.setMixerAt(i, param, stored, time);
    }
    this.autoVals = now;
    for (const i of new Set([...macros, ...devices.keys()])) {
      const eff = withAutomation(project.tracks[i], this.autoOf(i));
      if (macros.has(i)) {
        this.voices[i]?.setParams(eff.params);
        this.liveVoices[i]?.setParams(eff.params);
      }
      const ids = devices.get(i);
      const chain = this.chains[i];
      if (ids && chain && chain.ids.length === eff.devices.length) eff.devices.forEach((d, k) => { if (ids.has(d.id)) chain.devices[k].apply(d.params, time); });
    }
  }

  /** Playback ended: every automated parameter goes back to what the project stores. */
  private releaseAutomation(at: number) {
    this.restLfos(at);
    this.autoRest.clear();
    if (!this.built) { this.autoVals.clear(); return; }
    const mixer = new Set<string>();
    for (const k of this.autoVals.keys()) {
      const bar = k.indexOf('|');
      mixer.add(`${k.slice(0, bar)}`);
      const i = Number(k.slice(0, bar));
      const param = k.slice(bar + 1);
      const target = param === 'vol' ? this.channels[i]?.volume : param === 'pan' ? this.channels[i]?.pan : param === 'sendA' ? this.sendA[i]?.gain : param === 'sendB' ? this.sendB[i]?.gain : undefined;
      target?.cancelScheduledValues(at);
    }
    this.autoVals.clear();
    // curves moved the parameters behind sync's back: write everything back
    this.syncSig = [];
    this.sync(this.heard());
  }

  // --- listening to a walk over the map, to write it down as a song (walktake.ts) ---
  private take: { bars: Heard[]; armed: boolean; over: boolean } | null = null;

  /** From the next bar line on, what the walk plays is remembered, one mix a bar. */
  startWalkTake() { this.take = { bars: [], armed: false, over: false }; }

  /** How far the take is; `over`: something else plays now, so there is no more to hear. Null: none is being made. */
  get walkTake(): { bars: number; over: boolean } | null {
    return this.take && { bars: this.take.bars.length, over: this.take.over };
  }

  /** The take is over: what was heard, null when none was made. */
  endWalkTake(): Heard[] | null {
    const heard = this.take?.bars ?? null;
    this.take = null;
    return heard;
  }

  private listen(mix: Mixed[] | undefined, going: boolean, g: number) {
    const take = this.take;
    if (!take || take.over) return;
    if (!mix) { take.over = take.bars.length > 0; return; }
    if (g % 16 === 0) take.armed = true;
    // the middle of a bar stands for it
    if (take.armed && g % 16 === 8 && take.bars.length < MAX_BARS) take.bars.push({ mix, going });
  }

  // --- recording Session launches into the arrangement ---
  private arrRec = false;
  private arrRecPass = 0;
  /** global step of the bar the take started on, -1 until its first bar */
  private arrRecFrom = -1;
  get recordingArrangement() { return this.arrRec; }

  /** While on and playing in Session, every bar writes the clips that play into the timeline, from bar 1. */
  setArrangementRecord(on: boolean) {
    this.arrRec = on;
    this.arrRecFrom = -1;
    if (on) this.arrRecPass++;
  }

  private recordArrangementBar(launch: TrackLaunch[], g: number, time: number) {
    if (this.arrRecFrom < 0) this.arrRecFrom = g;
    const bar = (g - this.arrRecFrom) / 16;
    const playing = launch.flatMap((l, track) => (l.clip === null ? [] : [{ track, scene: l.clip }]));
    const pass = this.arrRecPass;
    Tone.getDraw().schedule(() => this.store.arrRecord(playing, bar, pass), time);
  }

  /** One step of the count-in: a click on the beats, nothing else plays and the song clock stands still. */
  private countStep(time: number) {
    const at = COUNT_IN - this.countLeft;
    // even steps only: swing delays the odd ones
    if (at % 2 === 0) this.startsAt = time + this.countLeft * this.stepSec();
    if (at % 4 === 0) {
      this.click?.triggerAttackRelease(at === 0 ? 1600 : 1000, 0.02, time, 0.6);
      // a stop in between must not bring the number back
      this.draw(() => { if (this.running) this.onCount(at / 4 + 1); }, time);
    }
    this.countLeft--;
  }

  private tick(time: number) {
    let project = this.heard();
    if (this.countLeft > 0) { this.countStep(time); return; }
    const arrOn = project.mode === 'arrangement' && project.arr.length > 0;
    // with a lead the song moves on its bar line, or the bars would part
    if (this.jumping && (this.offline || this.lead?.bpm == null || this.g % 16 === 0)) {
      this.jumping = false;
      this.stage.leaveSong();
      if (arrOn) {
        // counted from zero again, like a new Play: bars, the metronome and whatever follows the MIDI clock start with the bar
        this.g = 0;
        this.run++;
        this.marks = [];
        this.skip.clear();
        this.repeatAnchor = -1;
        this.holdUntil = [];
        this.autoRest.clear();
        this.songPos = songStart(project.arr, project.arrLoop, this.songFrom);
        this.songShape = this.shapeOf(project);
      }
    }
    const g = this.g;
    // swing moves the odd steps, so only the even ones tell the time
    if (!this.offline && g % 2 === 0 && !this.keepUp(time, g)) return;
    if (this.startsAt !== null) {
      this.startsAt = null;
      this.draw(() => this.onCount(null), time);
    }
    if (!this.offline) this.onStep?.(time, this.stepSec(), g);
    if (g % 16 === 0 && this.sceneQueued !== null) {
      const idx = this.sceneQueued;
      this.sceneQueued = null;
      const scene = project.muteScenes[idx];
      if (scene) {
        // takes effect on this very bar; the store (and the screen) catch up a moment later
        this.sceneActive = scene;
        const commit = () => { this.store.applyMuteScene(idx); this.sceneActive = null; };
        if (this.offline) commit();
        else Tone.getDraw().schedule(commit, time);
      }
    }
    if (this.sceneActive) {
      const sc = this.sceneActive;
      project = { ...project, tracks: project.tracks.map((t, k) => ({ ...t, muted: !!sc.muted[k], solo: !!sc.solo[k] })) };
    }
    let launch = this.ensureLaunch();
    let bar = -1;
    /** what the song plays from the next bar on, on the last step of this one */
    let then: ArrangementState['tracks'] | null = null;
    /** what sounds, when that is not the clips themselves: a point between two places of the map */
    let sounds: TrackLaunch[] | null = null;
    /** the walk over the map: where it is, and the scene of the nearest place */
    let roam: [number, number] | undefined;
    let place = -1;
    let mix: Mixed[] | undefined;
    let going = false;

    if (arrOn) {
      if (!this.offline) this.roam.off();
      // the timeline drives every track: each lane plays the block under the playhead, and the whole thing loops
      // a loop range and a starting bar are for playing; a render goes through the whole arrangement
      let at = arrangementAt(project.arr, project.tracks.length, g, this.offline ? null : project.arrLoop);
      if (!this.offline) {
        const shape = this.shapeOf(project);
        // switched on while playing: from the chosen bar, else where the song would be by now
        let pos = this.songPos ?? (this.songFrom === null ? at.bar * 16 : songStart(project.arr, project.arrLoop, this.songFrom)) + (g % 16);
        if (shape !== this.songShape) pos = songMoved(project.arr, project.arrLoop, pos);
        this.songShape = shape;
        pos = this.stage.at(project.arr, pos);
        at = songAt(project.arr, project.tracks.length, g, pos);
        this.songPos = this.stage.next(project.arr, project.arrLoop, pos);
      }
      bar = at.bar;
      if (g % 16 === 15) then = (this.offline ? arrangementAt(project.arr, project.tracks.length, g + 1) : songAt(project.arr, project.tracks.length, g + 1, this.songPos!)).tracks;
      launch = at.tracks.map((tr, i) => {
        const has = tr.scene !== null && clipsOf(project.patterns[tr.scene])[i];
        return has ? { clip: tr.scene, started: tr.started, queued: null } : { clip: null, started: 0, queued: null };
      });
    } else {
      this.songPos = null;
      this.stage.leaveSong();
      const walk = this.roam.on ? this.roam.step(project, g, launch) : null;
      if (walk) {
        ({ project, near: launch, launch: sounds } = walk);
        roam = walk.at;
        place = walk.place.scene;
        mix = walk.mix;
        going = walk.going;
        // a chord of the place that was left does not ring on into another harmony
        for (const t of walk.cut) this.voices[t]?.cut?.(time);
      } else {
        launch = applyLaunches(launch, g, project.quant);
        // clips with a follow action move on by themselves (a launch queued by hand wins)
        launch = applyFollow(launch, project, g, this.offline ? seededDice(-1, g) : Math.random);
      }
      if (this.arrRec && !this.offline && g % 16 === 0) this.recordArrangementBar(launch, g, time);
    }
    if (!this.offline) this.listen(roam && mix, going, g);
    this.launch = launch;
    if (this.follow !== null && launch.some((l) => l.clip === this.follow)) {
      const sc = this.follow;
      this.follow = null;
      if (!this.offline) Tone.getDraw().schedule(() => this.store.selectPattern(sc), time);
    }

    // beat repeat: keep the clock running, but re-trigger the last N steps
    let heard = g;
    if (this.repeatLen !== null) {
      if (this.repeatAnchor < 0) {
        this.repeatAnchor = g - this.repeatLen;
        this.repeatCount = 0;
      }
      heard = this.repeatAnchor + (this.repeatCount % this.repeatLen);
      this.repeatCount++;
    }

    const stepSeconds = this.stepSec();
    const floor = this.transport.context.currentTime + 0.002; // a rushed hit can't land in the past
    const { lowsOut } = this.stage;
    const low = (i: number) => project.tracks[i].kind === 'kick' || project.tracks[i].kind === 'bass';
    const audible = audibleTracks(project).map((a, i) => a && !(lowsOut && low(i)));
    // a kick silenced by a solo still pulls the others down, without sounding itself
    const ducks = duckSources(project).map((d) => d && !lowsOut);
    // a long bass note does not ring on into the break
    if (lowsOut && !this.lowsWereOut) this.voices.forEach((v, i) => { if (project.tracks[i] && low(i)) { if (v.cut) v.cut(time); else v.releaseHeld?.(time); } });
    this.lowsWereOut = lowsOut;
    // so does a track that a compressor listens to: it plays on, and its gate is shut
    const keys = keySources(project.tracks, audible).map((k, i) => k && !audible[i] && !project.tracks[i].muted && !(lowsOut && low(i)));
    this.keepShut(new Set(keys.flatMap((k, i) => (k ? [i] : []))), time);
    const plays = audible.map((a, i) => a || ducks[i] || keys[i]);
    const posOf = launch.map((l) => (l.clip === null ? -1 : Math.max(0, heard - l.started)));
    this.marks.push({ time, scenes: launch.map((l) => l.clip), pos: posOf, g });
    if (this.marks.length > MARKS) this.marks.shift();

    const on = sounds ?? launch;
    const posIn = sounds ? sounds.map((l) => (l.clip === null ? -1 : Math.max(0, heard - l.started))) : posOf;
    this.runAutomation(project, on, posIn, time, g, then);
    // in the arrangement the waves belong to its bars, wherever playing began
    this.runLfos(project, bar >= 0 ? bar * 16 + (g % 16) : g, time, stepSeconds);

    // a take is being tried out: only it is heard, the clips keep their place
    const alone = this.soloFrom !== null && time >= this.soloFrom - 0.01;
    const triggers: (Trigger & { pos: number })[] = [];
    on.forEach((l, track) => {
      if (l.clip === null) return;
      const pos = posIn[track];
      // a hit recorded into this step just before it played has been heard already
      if (this.skip.has(`${launch[track].clip}:${posOf[track]}:${track}`)) return;
      if (alone) return;
      const t = triggerForTrack(project, l.clip, track, pos, { fill: this.fill }, plays);
      if (t) triggers.push({ ...t, pos });
    });
    this.skip.clear(); // only ever about the step right after the last one played
    // a render rolls the same dice every time: the stems and versions of a song agree on which chance steps play
    const at = bar >= 0 ? bar * 16 + (g % 16) : g;
    const hits = triggers.map((trig) => expandHits(trig, stepSeconds, this.offline ? seededDice(trig.track, at) : Math.random, { mode: project.tracks[trig.track].arp, stepIndex: trig.pos }));

    // a held (legato) note ends here unless this step glides on from it
    const gliding = new Set(triggers.filter((t, i) => t.slide && hits[i].length).map((t) => t.track));
    // a note longer than a step keeps its voice held until its last step is over
    if (alone) this.voices.forEach((v, i) => { if (this.previewTracks.includes(i)) return; v.releaseHeld?.(time); v.cut?.(time); });
    else this.voices.forEach((v, i) => { if (!gliding.has(i) && time >= (this.holdUntil[i] ?? 0) - stepSeconds * 0.4) v.releaseHeld?.(time); });

    // a curve on every beat needs no kick
    this.unpump(time, project);
    if (!alone) this.duck(Math.max(time, floor), project, stepSeconds, g);

    const sendLocked = new Set<number>();
    triggers.forEach((trig, n) => {
      const track = project.tracks[trig.track];
      if (!audible[trig.track] && !keys[trig.track]) {
        hits[n].forEach((h) => this.duck(Math.max(time + h.offset, floor), project, stepSeconds, null));
        return;
      }
      const drum = track.kind === 'kick' || track.kind === 'snare' || track.kind === 'hat';
      const params = trig.locks || trig.accent ? effectiveParams(track.params, trig.locks, trig.accent, drum) : undefined;
      if (hits[n].length && (trig.locks?.sendA !== undefined || trig.locks?.sendB !== undefined)) {
        sendLocked.add(trig.track);
        this.sendA[trig.track]?.gain.setValueAtTime(trig.locks?.sendA ?? track.sendA, time);
        this.sendB[trig.track]?.gain.setValueAtTime(trig.locks?.sendB ?? track.sendB, time);
      }
      // the hit sounds as the place it came from
      const timbre = timbreKey(track, timbreOf(project.patterns[on[trig.track].clip!], trig.track, trig));
      hits[n].forEach((h, k) => {
        try {
          const at = Math.max(time + h.offset, floor);
          const vel = trig.accent ? Math.min(1, h.vel + ACCENT_VEL) : h.vel;
          const long = trig.len > 1 && hits[n].length === 1 && track.arp === 'off';
          const gate = long ? trig.len * stepSeconds * 0.98 : undefined;
          if (long && trig.legato) this.holdUntil[trig.track] = time + trig.len * stepSeconds;
          this.voices[trig.track]?.trigger(at, vel, h.notes, { params, slide: trig.slide && k === 0, hold: trig.legato, gate, timbre });
          if (this.sink && audible[trig.track]) {
            const one = hits[n].length === 1 && track.arp === 'off';
            const steps = (one ? trig.len : 1 / hits[n].length) + (one && trig.legato ? SLIDE_OVERLAP : 0);
            this.sink.note({ track: trig.track, notes: h.notes, vel, time: at, len: steps * stepSeconds, tune: params?.tune });
          }
          if (track.kind === 'kick' && (audible[trig.track] || ducks[trig.track])) this.duck(at, project, stepSeconds, null);
          if (!this.offline && audible[trig.track]) this.draw(() => this.onHit(trig.track, vel), at);
        } catch (e) {
          // a voice refusing a retrigger must not take the whole transport down
          this.droppedHits++;
          console.warn('dropped hit', e);
        }
      });
    });
    // sends that a lock moved go back to the track's level on the next step
    for (const i of this.sendsLocked) {
      if (sendLocked.has(i)) continue;
      this.sendA[i]?.gain.setValueAtTime(project.tracks[i].sendA, time);
      this.sendB[i]?.gain.setValueAtTime(project.tracks[i].sendB, time);
    }
    this.sendsLocked = sendLocked;

    if (this.metronome && this.click && g % 4 === 0) {
      this.click.triggerAttackRelease(g % 16 === 0 ? 1600 : 1000, 0.02, time, 0.6);
    }

    if (!this.offline) {
      const tracks = launch.map((l, i) => ({ clip: l.clip, queued: l.queued, pos: posOf[i] }));
      const first = launch.findIndex((l) => l.clip !== null);
      const at: PlayPosition = {
        step: g % 16,
        pos: first < 0 ? -1 : posOf[first],
        pattern: place >= 0 ? place : first < 0 ? project.current : launch[first].clip!,
        bar,
        g,
        tracks,
        ...(roam && { roam }),
      };
      if (first >= 0) this.lastScene = at.pattern;
      this.lastPosition = at;
      const run = this.run;
      this.draw(() => {
        // drawn late on a slow output: Stop may have come in between
        if (!this.running || this.run !== run) return;
        // a launch asked for after this step was worked out must not go off the screen for a moment
        this.onPosition({ ...at, tracks: tracks.map((t, i) => ({ ...t, queued: t.queued ?? this.launch[i]?.queued ?? null })) });
        if ((arrOn || roam) && this.heard().current !== at.pattern) this.store.selectPattern(at.pattern);
      }, time);
    }

    this.g = g + 1;
  }
}
