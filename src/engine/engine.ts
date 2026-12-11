import * as Tone from 'tone';
import type { MuteScene, Project } from '../model';
import type { Store } from '../store/store';
import { setupContext, unlock } from './context';
import { createVoice, type Voice } from './instruments';
import { getSample } from './samples';
import { ACCENT_VEL, advanceSong, duckPoints, effectiveParams, expandHits, type Placement, quantizeHit, resolvePattern, type TickMark, triggersAt } from './sequencer';

export interface PlayPosition {
  /** step within the bar */
  step: number;
  /** steps since the pattern started; a track of length n is at pos % n */
  pos: number;
  pattern: number;
  songIndex: number;
}

export type PerfMode = 'filter' | 'delay' | 'reverb';

const DELAY_FEEDBACK = 0.4;
const REVERB_BRIGHT = 18000;

/**
 * Tone.js engine. One transport callback per 16th note reads the live project from the
 * store and triggers every audible track. The callback never touches the DOM; the UI is
 * notified through Tone's Draw so the playhead lines up with what you hear.
 *
 * `offline` engines are built inside `Tone.Offline` for WAV rendering: same graph, no
 * Draw, no unlock, nothing shared with the live engine.
 */
export class Engine {
  private voices: Voice[] = [];
  private channels: Tone.Channel[] = [];
  /** per-track entry gain: voices feed this, it feeds the channel (sidechain ducking automates it) */
  private inputs: Tone.Gain[] = [];
  private voicePreset: string[] = [];
  private meters: Tone.Meter[] = [];
  private sendA: Tone.Gain[] = [];
  private sendB: Tone.Gain[] = [];
  private nodes: Tone.ToneAudioNode[] = [];
  private builtFor = '';
  private built = false;

  private transport!: ReturnType<typeof Tone.getTransport>;
  private perfFilter!: Tone.Filter;
  private perfDelaySend!: Tone.Gain;
  private perfRevSend!: Tone.Gain;
  private delay!: Tone.FeedbackDelay;
  private revReturn!: Tone.Filter;
  private reverb!: Tone.Reverb;
  private analyser?: Tone.Analyser;
  /** metronome click: straight to the speakers, so it never reaches a recording or a render */
  private click?: Tone.Synth;
  private recorder?: Tone.Recorder;

  private step = 0;
  private sendsLocked = new Set<number>();
  /** the last few steps played, for placing live hits */
  private marks: TickMark[] = [];
  /** steps a live hit was recorded into before they played: their recorded hits are already heard */
  private skip = new Set<string>();
  /** a mute scene waiting for the next bar, and one applied at a bar but not yet in the store */
  private sceneQueued: number | null = null;
  private sceneActive: MuteScene | null = null;
  /** FILL held on the Live page: steps marked "fill" play, "no fill" ones rest */
  fill = false;
  /** completed passes of the playing pattern; with `step` it gives each track's own position */
  private cycle = 0;
  private playing = 0;
  private queued: number | null = null;
  private running = false;
  private first = true;
  private songIdx = 0;
  private songRep = 0;
  private repeatLen: number | null = null;
  private repeatAnchor = -1;
  private repeatCount = 0;

  /** hits dropped because a voice threw on retrigger (should stay 0) */
  droppedHits = 0;
  metronome = false;

  onPosition: (pos: PlayPosition) => void = () => {};

  constructor(private store: Store, private offline = false) {
    store.subscribe((p) => this.sync(p));
  }

  get isPlaying() { return this.running; }
  get queuedPattern() { return this.queued; }

  /** Call from a user gesture. Builds the audio graph on first use. */
  async ensureBuilt() {
    if (!this.offline) await unlock();
    this.build(this.store.get());
    await this.reverb.ready;
  }

  async play() {
    await this.ensureBuilt();
    const project = this.store.get();
    this.resetPosition(project);
    this.transport.cancel(0);
    this.transport.scheduleRepeat((time) => this.tick(time), '16n');
    this.transport.start('+0.05');
    this.running = true;
  }

  /** Offline rendering: start the transport at 0 of the offline clock. */
  startAt(seconds: number) {
    this.resetPosition(this.store.get());
    this.transport.cancel(0);
    this.transport.scheduleRepeat((time) => this.tick(time), '16n');
    this.transport.start(seconds);
    this.running = true;
  }

  stop() {
    const now = Tone.now();
    this.voices.forEach((v) => v.releaseHeld?.(now));
    this.transport.stop();
    this.transport.cancel(0);
    this.running = false;
    this.step = 0;
    this.queued = null;
    this.sceneQueued = null;
    this.fill = false;
    this.marks = [];
    this.skip.clear();
    this.setRepeat(null);
    this.setPerf(null, 0, 0);
    this.onPosition({ step: -1, pos: -1, pattern: this.playing, songIndex: -1 });
  }

  get queuedScene() { return this.sceneQueued; }

  /** Mute scenes switch on the next bar while playing, at once when stopped. */
  queueMuteScene(i: number) {
    if (this.running) this.sceneQueued = i;
    else this.store.applyMuteScene(i);
  }

  /** Quantised to the bar while playing; immediate when stopped. */
  queuePattern(i: number) {
    if (this.running) this.queued = i;
    else this.store.selectPattern(i);
  }

  /** Level 0..1 per track, for meters. */
  levels(): number[] {
    return this.meters.map((m) => {
      const v = m.getValue() as number;
      return v <= -60 ? 0 : Math.min(1, (v + 60) / 60);
    });
  }

  /** FFT bins in dB (64), or null before the graph exists. */
  bins(): Float32Array | null {
    return this.analyser ? (this.analyser.getValue() as Float32Array) : null;
  }

  /** Play one hit of a track right now (pads, keyboard, MIDI, slice audition). */
  async audition(track: number, notes: number[], vel = 1) {
    await this.ensureBuilt();
    try {
      this.voices[track]?.trigger(Tone.now() + 0.005, vel, notes);
    } catch (e) {
      this.droppedHits++;
      console.warn('dropped hit', e);
    }
  }

  /**
   * Where a live hit made now belongs in the pattern, judged by when the player heard the
   * beat: the audio clock minus the output latency. Null when not playing.
   */
  placeHit(): Placement | null {
    if (!this.running) return null;
    const raw = Tone.getContext().rawContext as AudioContext;
    const heard = raw.currentTime - (raw.outputLatency || raw.baseLatency || 0);
    const p = quantizeHit(heard, this.marks, 60 / this.store.get().bpm / 4);
    return p;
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

  /** Sidechain: every kick pulls the ducked tracks down and lets them swell back. */
  private duck(time: number, project: Project) {
    project.tracks.forEach((t, i) => {
      if (t.duck <= 0 || t.kind === 'kick') return;
      const g = this.inputs[i]?.gain;
      if (!g) return;
      const [dip, back] = duckPoints(time, t.duck, project.duckRelease);
      g.cancelAndHoldAtTime(time);
      g.linearRampToValueAtTime(dip.gain, dip.time);
      g.linearRampToValueAtTime(back.gain, back.time);
    });
  }

  private resetPosition(project: Project) {
    this.step = 0;
    this.cycle = 0;
    this.first = true;
    this.queued = null;
    this.songIdx = 0;
    this.songRep = 0;
    this.playing = project.songMode && project.song.length ? project.song[0].pattern : project.current;
  }

  private build(p: Project) {
    // rebuild the graph only if the track layout changed
    const sig = p.tracks.map((t) => t.kind).join();
    if (sig === this.builtFor) return;
    if (!this.offline) setupContext();
    this.teardown();

    this.transport = Tone.getTransport();
    const limiter = new Tone.Limiter(-1).toDestination();
    const comp = new Tone.Compressor({ threshold: -14, ratio: 3, attack: 0.01, release: 0.2 }).connect(limiter);
    this.perfFilter = new Tone.Filter(20000, 'lowpass').connect(comp);
    const master = new Tone.Gain(1).connect(this.perfFilter);
    const dry = new Tone.Gain(1).connect(master);

    this.delay = new Tone.FeedbackDelay({ delayTime: '8n.', feedback: DELAY_FEEDBACK, wet: 1 }).connect(master);
    this.reverb = new Tone.Reverb({ decay: 2.5, preDelay: 0.01, wet: 1 });
    this.revReturn = new Tone.Filter(REVERB_BRIGHT, 'lowpass').connect(master);
    this.reverb.connect(this.revReturn);
    this.perfDelaySend = new Tone.Gain(0).connect(this.delay);
    this.perfRevSend = new Tone.Gain(0).connect(this.reverb);
    dry.connect(this.perfDelaySend);
    dry.connect(this.perfRevSend);

    this.analyser = new Tone.Analyser('fft', 64);
    limiter.connect(this.analyser);
    this.recorder = this.offline ? undefined : new Tone.Recorder();
    if (this.recorder) limiter.connect(this.recorder);

    this.nodes.push(limiter, comp, master, dry, this.delay, this.reverb, this.revReturn,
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

    this.voices = p.tracks.map((t, i) => this.makeVoice(i, t.kind, t.preset));
    this.voicePreset = p.tracks.map((t) => t.preset);
    this.voices.forEach((v) => {
      const ch = new Tone.Channel({ volume: 0 }).connect(dry);
      const input = new Tone.Gain(1).connect(ch);
      const a = new Tone.Gain(0).connect(this.delay);
      const b = new Tone.Gain(0).connect(this.reverb);
      const meter = new Tone.Meter({ smoothing: 0.8 });
      v.node.connect(input);
      this.inputs.push(input);
      ch.connect(a);
      ch.connect(b);
      ch.connect(meter);
      this.channels.push(ch);
      this.sendA.push(a);
      this.sendB.push(b);
      this.meters.push(meter);
    });
    this.builtFor = sig;
    this.built = true;
    this.sync(p);
  }

  private makeVoice(i: number, kind: Project['tracks'][number]['kind'], preset: string): Voice {
    return createVoice(kind, preset, () => {
      const tr = this.store.get().tracks[i];
      return { buffer: getSample(tr.sample), slices: tr.slices };
    });
  }

  /** Replace one track's instrument without touching the rest of the graph or the transport. */
  private swapVoice(i: number, p: Project) {
    const track = p.tracks[i];
    const old = this.voices[i];
    const voice = this.makeVoice(i, track.kind, track.preset);
    voice.node.connect(this.inputs[i]);
    voice.setParams(track.params);
    this.voices[i] = voice;
    this.voicePreset[i] = track.preset;
    // let the old voice's tail ring out before freeing it
    setTimeout(() => old.dispose(), 1500);
  }

  private teardown() {
    this.voices.forEach((v) => v.dispose());
    [...this.channels, ...this.inputs, ...this.sendA, ...this.sendB, ...this.meters, ...this.nodes].forEach((n) => n.dispose());
    this.voices = [];
    this.channels = [];
    this.inputs = [];
    this.sendA = [];
    this.sendB = [];
    this.meters = [];
    this.nodes = [];
  }

  private sync(p: Project) {
    if (!this.built) return;
    this.transport.bpm.value = p.bpm;
    this.transport.swing = p.swing;
    this.transport.swingSubdivision = '16n';
    p.tracks.forEach((track, i) => {
      if (!this.channels[i]) return;
      if (this.voicePreset[i] !== track.preset) this.swapVoice(i, p);
      this.channels[i].volume.value = track.vol;
      this.channels[i].pan.value = track.pan;
      this.sendA[i].gain.value = track.sendA;
      this.sendB[i].gain.value = track.sendB;
      this.voices[i].setParams(track.params);
    });
  }

  private tick(time: number) {
    let project = this.store.get();
    if (this.step === 0 && this.sceneQueued !== null) {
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
    const songOn = project.songMode && project.song.length > 0;
    let pattern: number;

    if (songOn) {
      if (this.step === 0 && !this.first) {
        const n = advanceSong(project.song, this.songIdx, this.songRep);
        this.songIdx = n.idx;
        this.songRep = n.rep;
      }
      if (this.songIdx >= project.song.length) { this.songIdx = 0; this.songRep = 0; }
      pattern = project.song[this.songIdx].pattern;
      this.queued = null;
    } else {
      pattern = resolvePattern(this.playing, this.queued, this.step);
      if (pattern !== this.playing) this.queued = null;
    }
    if (pattern !== this.playing || this.first) this.cycle = 0;
    else if (this.step === 0) this.cycle++;
    this.playing = pattern;
    this.first = false;

    const length = project.patterns[pattern]?.length ?? 16;
    const step = this.step % length;

    // beat repeat: keep the clock running, but re-trigger the last N steps
    let heard = step;
    if (this.repeatLen !== null) {
      if (this.repeatAnchor < 0) {
        this.repeatAnchor = (step - this.repeatLen + length) % length;
        this.repeatCount = 0;
      }
      heard = (this.repeatAnchor + (this.repeatCount % this.repeatLen)) % length;
      this.repeatCount++;
    }

    const stepSeconds = 60 / project.bpm / 4;
    const floor = this.transport.context.currentTime + 0.002; // a rushed hit can't land in the past
    const pos = this.cycle * length + heard;
    this.marks.push({ time, pattern, pos });
    if (this.marks.length > 4) this.marks.shift();
    let triggers = triggersAt(project, pattern, pos, { fill: this.fill });
    if (this.skip.size) {
      // a hit recorded into this step just before it played has been heard already
      triggers = triggers.filter((t) => !this.skip.has(`${pattern}:${pos}:${t.track}`));
      this.skip.clear(); // only ever about the step right after the last one played
    }
    const hits = triggers.map((trig) => expandHits(trig, stepSeconds, Math.random, { mode: project.tracks[trig.track].arp, stepIndex: pos }));

    // a held (legato) note ends here unless this step glides on from it
    const gliding = new Set(triggers.filter((t, i) => t.slide && hits[i].length).map((t) => t.track));
    this.voices.forEach((v, i) => { if (!gliding.has(i)) v.releaseHeld?.(time); });

    const sendLocked = new Set<number>();
    triggers.forEach((trig, n) => {
      const track = project.tracks[trig.track];
      const drum = track.kind === 'kick' || track.kind === 'snare' || track.kind === 'hat';
      const params = trig.locks || trig.accent ? effectiveParams(track.params, trig.locks, trig.accent, drum) : undefined;
      if (hits[n].length && (trig.locks?.sendA !== undefined || trig.locks?.sendB !== undefined)) {
        sendLocked.add(trig.track);
        this.sendA[trig.track]?.gain.setValueAtTime(trig.locks?.sendA ?? track.sendA, time);
        this.sendB[trig.track]?.gain.setValueAtTime(trig.locks?.sendB ?? track.sendB, time);
      }
      hits[n].forEach((h, k) => {
        try {
          const at = Math.max(time + h.offset, floor);
          const vel = trig.accent ? Math.min(1, h.vel + ACCENT_VEL) : h.vel;
          this.voices[trig.track]?.trigger(at, vel, h.notes, { params, slide: trig.slide && k === 0, hold: trig.legato });
          if (track.kind === 'kick') this.duck(at, project);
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

    if (this.metronome && this.click && step % 4 === 0) {
      this.click.triggerAttackRelease(step === 0 ? 1600 : 1000, 0.02, time, 0.6);
    }

    if (!this.offline) {
      const at = { step, pos, pattern, songIndex: songOn ? this.songIdx : -1 };
      Tone.getDraw().schedule(() => {
        this.onPosition(at);
        if (this.store.get().current !== at.pattern) this.store.selectPattern(at.pattern);
      }, time);
    }

    this.step = (step + 1) % length;
  }
}
