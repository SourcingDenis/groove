<script lang="ts">
  import Help from './Help.svelte';
  import { notify, notifyUndo } from './toast.svelte';
  import { byKeyboard, keysFree, usesArrows } from './keys';
  import { copyDrag, feel, forClips, isMac } from './feel.svelte';
  import { openMenu, picked, type MenuEntry } from './menu.svelte';
  import { trackMenu } from './trackmenu';
  import { boxOf, landing, roomBelow, type Cell } from '../clipset';
  import Icon, { type IconName } from './Icon.svelte';
  import { tl } from '../i18n.svelte';
  import { onMount, tick } from 'svelte';
  import type { Engine, PlayPosition } from '../engine/engine';
  import { CLIP_COLORS, FOLLOW_ACTIONS, FOLLOW_BARS, QUANTS, type Follow, type FollowAction, type Project } from '../model';
  import Slider from './Slider.svelte';
  import { canFold, clipLen, columns, hasClip, thumb, type Column } from '../simple';
  import ClipPicture from './ClipPicture.svelte';
  import { kitView, setAcross, setFolded } from './kitView.svelte';
  import type { ClipCopy, Store } from '../store/store';
  import { STOP } from '../engine/sequencer';
  import { MANY_TRACKS, MAX_TRACKS, NEW_TRACKS, type NewTrack } from '../tracks';
  import { trackColor } from './color';
  import { isDesktop } from './layout.svelte';

  interface Props {
    project: Project;
    store: Store;
    engine: Engine;
    pos: PlayPosition;
    playing: boolean;
    /** open the clip in the step editor */
    onEdit: (track: number, scene: number) => void;
    /** a clip you touch is also the one the editor shows */
    onSelect?: (track: number, scene: number) => void;
    selTrack?: number;
  }
  let { project, store, engine, pos, playing, onEdit, onSelect, selTrack = -1 }: Props = $props();

  /** the mouse and keys of Ableton Live: a click selects, the triangle launches */
  const live = $derived(feel.live && !!onSelect);
  /** a computer: tracks stand down the left side, their clips go to the right, a scene is a column */
  const across = $derived(isDesktop() && kitView.across);
  let addKind = $state<NewTrack>('lead');
  const LONG_PRESS_MS = 400;
  const QUANT_LABEL: Record<number, string> = { 1: 'None', 4: '1/4', 8: '1/2', 16: '1 bar', 32: '2 bars', 64: '4 bars' };

  // phones show 4 tracks per page; wide screens show them all
  let narrow = $state(false);
  let page = $state(0);
  onMount(() => {
    const mq = matchMedia('(max-width: 759px)');
    narrow = mq.matches;
    const on = () => (narrow = mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  });
  const PER_PAGE = 4;
  /** a track each, or the drums folded into one */
  const all = $derived(columns(project, kitView.folded));
  const pages = $derived(narrow ? Math.ceil(all.length / PER_PAGE) : 1);
  const shown = $derived(Math.min(page, pages - 1));
  const cols = $derived(narrow ? all.slice(shown * PER_PAGE, shown * PER_PAGE + PER_PAGE) : all);
  /** by its id: the columns are made anew after every edit */
  const nth = (c: Column) => all.findIndex((x) => x.id === c.id);
  const nameOf = (c: Column) => (c.kind === 'beat' ? tl(c.name) : c.name);
  /** the track an editor opens on: the first of the column with a clip here */
  const lead = (c: Column, s: number) => c.tracks.find((t) => project.patterns[s].has[t]) ?? c.tracks[0];

  const ts = (t: number) => (playing ? pos.tracks[t] : undefined);
  const isPlaying = (c: Column, s: number) => c.tracks.some((t) => ts(t)?.clip === s);
  const isQueued = (c: Column, s: number) => c.tracks.some((t) => ts(t)?.queued === s);
  const isStopping = (c: Column) => c.tracks.some((t) => ts(t)?.clip != null && ts(t)?.queued === STOP);
  const sceneQueued = (s: number) => playing && pos.tracks.some((x) => x.queued === s);
  const sceneLive = (s: number) => playing && pos.tracks.some((x) => x.clip === s);
  const progress = (c: Column, s: number) => {
    const st = c.tracks.map(ts).find((x) => x?.clip === s);
    if (!st || st.pos < 0) return 0;
    const len = clipLen(project, c, s);
    return ((st.pos % len) + 1) / len;
  };
  const color = trackColor;

  // --- clip gestures: tap launches on release, hold opens the menu ---
  let menu = $state<{ col: string; scene: number } | null>(null);
  const menuCol = $derived(all.find((c) => c.id === menu?.col) ?? null);
  function fold() {
    menu = null;
    setFolded(!kitView.folded);
  }
  interface Press { c: Column; s: number; x: number; y: number; /** Shift or Ctrl/⌘ was down: the press selects and starts nothing */ pick: '' | 'range' | 'one'; timer: ReturnType<typeof setTimeout>; long: boolean; /** began on the launch triangle */ go: boolean }
  let press: Press | null = null;
  /** a clip a mouse is carrying to another slot */
  /** a rectangle being drawn from an empty slot */
  let band = $state.raw<Cell | null>(null);
  let carry = $state<{ from: string; s: number; to: { col: string; s: number } | null; copy: boolean } | null>(null);

  function down(e: PointerEvent, c: Column, s: number) {
    if (e.button > 0) return;
    const pick = !onSelect || e.pointerType !== 'mouse' ? '' : e.shiftKey ? 'range' : (isMac ? e.metaKey : e.ctrlKey) ? 'one' : '';
    if (!pick) onScene = false;
    if (e.pointerType === 'mouse' && onSelect) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const timer = setTimeout(() => {
      if (!press || pick || (live && e.pointerType === 'mouse')) return;
      press.long = true;
      navigator.vibrate?.(15);
      menu = { col: c.id, scene: s };
    }, LONG_PRESS_MS);
    press = { c, s, x: e.clientX, y: e.clientY, pick, timer, long: false, go: !!(e.target as HTMLElement).closest('.glyph') };
  }
  const slotAt = (e: PointerEvent) => document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-slot]')?.dataset.slot?.split(':');
  function move(e: PointerEvent) {
    if (band) {
      const slot = slotAt(e);
      const col = slot ? all.findIndex((c) => c.id === slot[0]) : -1;
      if (slot && col >= 0) reach(band, { col, scene: +slot[1] });
      return;
    }
    if (carry) {
      const slot = slotAt(e);
      carry = { ...carry, to: slot ? { col: slot[0], s: +slot[1] } : null, copy: copyDrag(e) };
      return;
    }
    if (press && !press.long && onSelect && e.pointerType === 'mouse') {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return;
      const { c, s, pick } = press;
      cancel();
      menu = null;
      // from an empty slot, or with Shift, the drag draws a rectangle; from a clip it takes the clip along
      if (pick === 'range' || !hasClip(project, c, s)) {
        select(c, s);
        band = { col: nth(c), scene: s };
        return;
      }
      if (!isMany(c, s)) many = [];
      carry = { from: c.id, s, to: null, copy: copyDrag(e) };
      return;
    }
    // a finger that wandered off is scrolling, not tapping
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancel();
  }
  function up() {
    if (band) { band = null; return; }
    if (carry) { drop(); return; }
    if (!press) return;
    clearTimeout(press.timer);
    const p = press;
    press = null;
    if (p.long) return;
    if (p.pick) { add(p.c, p.s, p.pick); return; }
    if (live && !p.go) select(p.c, p.s);
    else tap(p.c, p.s);
  }
  function cancel() {
    if (press) clearTimeout(press.timer);
    press = null;
    carry = null;
    band = null;
  }
  /** The clip is on screen in the editor, and the keys act on it; nothing starts or stops. */
  function select(c: Column, s: number) {
    onScene = false;
    many = [];
    onSelect?.(lead(c, s), s);
  }

  /** the row's head is selected instead of a slot: the keys take the whole scene */
  let onScene = $state(false);
  const everything = $derived<Column>({ id: 'scene', kind: 'beat', tracks: project.tracks.map((_, i) => i), color: 0, name: '' });
  const here = $derived(all.find((c) => c.tracks.includes(selTrack)) ?? all[0]);

  // --- several clips at once: the chosen slot is the corner a selection grows from ---
  const idOf = (c: Cell) => `${all[c.col].id}:${c.scene}`;
  /** slots selected together, by `data-slot`; the chosen one is always among them, so a choice made elsewhere ends it */
  let many = $state.raw<string[]>([]);
  /** the corner that Shift + arrows move */
  let corner: Cell | null = null;
  const chosen = $derived(!onScene && many.length > 1 && here && many.includes(`${here.id}:${project.current}`) ? new Set(many) : null);
  $effect(() => { picked.many = !!chosen; });
  const isMany = (c: Column | string, s: number) => !!chosen?.has(`${typeof c === 'string' ? c : c.id}:${s}`);
  function reach(from: Cell, to: Cell) {
    corner = to;
    many = boxOf(from, to).map(idOf);
  }
  function add(c: Column, s: number, how: 'range' | 'one') {
    const id = `${c.id}:${s}`;
    if (onScene) { select(c, s); return; }
    if (how === 'range') { reach({ col: nth(here), scene: project.current }, { col: nth(c), scene: s }); return; }
    const now = `${here.id}:${project.current}`;
    const was = chosen ? many : [now];
    const next = was.includes(id) ? was.filter((x) => x !== id) : [...was, id];
    corner = null;
    if (id === now) {
      // the chosen one was taken out: another takes its place
      const [col, scene] = (next.at(-1) ?? id).split(':');
      select(all.find((x) => x.id === col)!, +scene);
    }
    many = next;
  }
  /** The clips a command is about: all that are selected, or those of the chosen slot, or of the whole scene. */
  function spots(): { track: number; scene: number }[] {
    const slots = onScene ? [{ c: everything, scene: project.current }]
      : chosen ? many.map((id) => { const [col, s] = id.split(':'); return { c: all.find((x) => x.id === col), scene: +s }; })
        : [{ c: here, scene: project.current }];
    return slots.flatMap(({ c, scene }) => (c?.tracks ?? []).filter((track) => project.patterns[scene]?.has[track]).map((track) => ({ track, scene })));
  }
  const taken = (track: number, scene: number) => !!project.patterns[scene]?.has[track];
  const colOf = (track: number) => all.findIndex((c) => c.tracks.includes(track));
  /** Clips of several slots, put down as far from where they were as `by` says; those that moved are the selection then. */
  function putMany(clips: SetCopy[], by: Cell, from: { track: number; scene: number }[] = []) {
    const at = landing(clips.map((x) => ({ track: x.clip.track, scene: x.scene })), by, all, project.patterns.length);
    if (at === 'room') { notify(tl('Not all of them fit there: the grid ends.')); return; }
    if (at === 'fit' || !at.every((x, i) => store.clipFits(clips[i].clip, x.track))) { notify(tl('That clip does not fit this track: drums go on drums, notes on melodic tracks.')); return; }
    const covered = at.some((x) => taken(x.track, x.scene) && !from.some((f) => f.track === x.track && f.scene === x.scene));
    if (!store.putClips(at.map((x, i) => ({ ...x, clip: clips[i].clip })), from)) return;
    if (covered) notifyUndo(tl('Clip replaced'), store);
    if (onScene) { selectScene(at[0].scene); return; }
    const ids = [...new Set(at.map((x) => `${all[colOf(x.track)].id}:${x.scene}`))];
    select(all[colOf(at[0].track)], at[0].scene);
    if (ids.length > 1) many = ids;
    void tick().then(() => section.querySelector('.slot.picked')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  }
  const taking = (list: { track: number; scene: number }[]): SetCopy[] => list.flatMap((x) => { const clip = store.takeClip(x.track, x.scene); return clip ? [{ clip, scene: x.scene }] : []; });
  function copy() {
    clipboard = taking(spots());
    if (clipboard.length) feel.copied = 'clips';
  }
  function erase() {
    const list = spots();
    if (!list.length) return;
    const n = chosen ? new Set(list.map((x) => `${colOf(x.track)}:${x.scene}`)).size : 1;
    store.clearClips(list);
    notifyUndo(onScene ? tl('Scene cleared') : n > 1 ? tl('Clips deleted: {n}', { n }) : tl('Clip deleted'), store);
  }
  /** The top left clip of what was copied goes into the chosen slot, a scene into the chosen scene. */
  function paste() {
    if (!clipboard.length || !here) return;
    const col = Math.min(...clipboard.map((x) => colOf(x.clip.track)));
    const own = clipboard.every((x) => x.clip.track in project.tracks && project.tracks[x.clip.track].kind === x.clip.kind);
    if (col < 0) return;
    // a scene, or the drums on their own column: each clip goes on its own track
    const same = onScene || (own && clipboard.every((x) => here.tracks.includes(x.clip.track)));
    putMany(clipboard, { col: same ? 0 : nth(here) - col, scene: project.current - Math.min(...clipboard.map((x) => x.scene)) });
  }
  function duplicate() {
    const list = spots();
    if (!list.length) return;
    if (!chosen) {
      const tracks = onScene ? everything.tracks : here.tracks;
      const to = store.duplicateClips(tracks, project.current);
      if (to < 0) notify(tl('No empty scene after this clip.'));
      else if (onScene) selectScene(to);
      else select(here, to);
      return;
    }
    const by = roomBelow(list, taken, project.patterns.length);
    if (by) putMany(taking(list), { col: 0, scene: by });
    else notify(tl('No empty scene after this clip.'));
  }
  /** One clip of a track at a time can sound: of several under each other the top one starts. */
  function launch() {
    const list = spots().sort((a, b) => a.scene - b.scene);
    for (const s of new Set(list.map((x) => x.scene))) {
      const tracks = list.filter((x) => x.scene === s && list.find((y) => y.track === x.track) === x).map((x) => x.track);
      if (tracks.length) engine.launchClips(tracks, s);
    }
  }
  function drop() {
    const d = carry;
    carry = null;
    const from = d && all.find((c) => c.id === d.from);
    const to = d?.to && all.find((c) => c.id === d.to!.col);
    if (!d?.to || !from || !to || (to.id === from.id && d.to.s === d.s)) return;
    // a clip of a selection takes the others along
    if (!isMany(from, d.s)) select(from, d.s);
    const list = spots();
    putMany(taking(list), { col: nth(to) - nth(from), scene: d.to.s - d.s }, d.copy ? [] : list);
  }
  /** where the clips would land, while they are dragged */
  const targets = $derived.by(() => {
    if (!carry?.to) return null;
    const [f, t] = [carry.from, carry.to.col].map((id) => all.findIndex((c) => c.id === id));
    const ids = many.includes(`${carry.from}:${carry.s}`) && chosen ? many : [`${carry.from}:${carry.s}`];
    return new Set(ids.flatMap((id) => {
      const [col, s] = id.split(':');
      const i = all.findIndex((c) => c.id === col);
      return all[i + t - f] && hasClip(project, all[i], +s) ? [`${all[i + t - f].id}:${+s + carry!.to!.s - carry!.s}`] : [];
    }));
  });

  // --- the keys: they act on the selected slot, or on a whole scene, while the clips were touched last ---
  let section: HTMLElement;
  const focused = $derived(!!onSelect && feel.pane === 'clips');
  /** a copied clip and the scene it came from: several keep their places among each other */
  interface SetCopy { clip: ClipCopy; scene: number }
  let clipboard = $state.raw<SetCopy[]>([]);
  function selectScene(s: number) {
    onScene = true;
    many = [];
    if (project.current !== s) onSelect?.(selTrack >= 0 ? selTrack : 0, s);
  }
  function key(e: KeyboardEvent) {
    // while several are selected, "select all" is about clips too
    const every = (e.ctrlKey || e.metaKey) && e.code === 'KeyA' && !!chosen && feel.pane === 'clips';
    if (!onSelect || !here || menu || !keysFree(e, section) || !(every || forClips(e)) || e.altKey) return;
    if (e.code.startsWith('Arrow') && usesArrows(e.target as HTMLElement | null)) return;
    // a button reached with Tab is pressed with Enter
    if (e.code.endsWith('Enter') && byKeyboard()) return;
    const mod = e.ctrlKey || e.metaKey;
    const s = project.current;
    const c = onScene ? everything : here;
    const has = c.tracks.some((t) => project.patterns[s].has[t]);
    const scenes = project.patterns.length;
    const show = () => void tick().then(() => section.querySelector('.slot.picked, .scene.picked')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
    const go = (ds: number) => {
      const to = Math.max(0, Math.min(scenes - 1, s + ds));
      if (onScene) selectScene(to); else select(here, to);
      show();
    };
    const side = (d: number) => {
      const i = onScene ? -1 : nth(here);
      if (i + d < 0) selectScene(s);
      else if (all[i + d]) select(all[i + d], s);
      show();
    };
    const extend = (dc: number, ds: number) => {
      const from = { col: nth(here), scene: s };
      const at = (chosen && corner) || from;
      reach(from, { col: Math.max(0, Math.min(all.length - 1, at.col + dc)), scene: Math.max(0, Math.min(scenes - 1, at.scene + ds)) });
      const id = idOf(corner!);
      void tick().then(() => section.querySelector(`[data-slot="${id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
    };
    // with Shift a browser has uses of its own for these two
    const keys: Record<string, () => void> = mod && e.shiftKey
      ? !live ? {} : { KeyM: () => { if (!onScene) { store.createClips(c.tracks, s); select(here, s); } }, KeyI: capture }
      : mod
        ? {
            Enter: () => { for (const t of c.tracks) engine.stopTrack(t); },
            KeyV: paste,
            ...(every ? { KeyA: () => {
              const ids = all.flatMap((c) => project.patterns.flatMap((_, i) => (hasClip(project, c, i) ? [`${c.id}:${i}`] : [])));
              const now = `${here.id}:${s}`;
              many = ids.includes(now) ? ids : [...ids, now];
            } } : {}),
            ...(has || chosen ? { KeyC: copy, KeyX: () => { copy(); erase(); }, KeyD: duplicate } : {}),
            ...(live && !onScene && here.tracks.length === 1 ? { KeyR: () => void rename(here.tracks[0]) } : {}),
          }
        : {
            ...(across
              ? { ArrowLeft: () => go(-1), ArrowRight: () => go(1), ArrowUp: () => side(-1), ArrowDown: () => side(1) }
              : { ArrowUp: () => go(-1), ArrowDown: () => go(1), ArrowLeft: () => side(-1), ArrowRight: () => side(1) }),
            PageUp: () => go(-8), PageDown: () => go(8),
            Enter: () => {
              if (onScene) engine.launchScene(s, true);
              else if (chosen) launch();
              else if (has) for (const t of c.tracks) engine.launchClip(t, s);
              else if (live) for (const t of c.tracks) engine.stopTrack(t);
              else store.createClips(c.tracks, s);
            },
            ...(has || chosen ? { Delete: erase, Backspace: erase } : {}),
            ...(chosen ? { Escape: () => { many = []; } } : {}),
          };
    if (!mod && e.shiftKey) {
      const d = ({ ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as Record<string, [number, number]>)[e.code];
      if (d && !onScene) { e.preventDefault(); if (across) extend(d[1], d[0]); else extend(...d); }
      return;
    }
    const fn = keys[e.code === 'NumpadEnter' ? 'Enter' : e.code];
    if (!fn) return;
    e.preventDefault();
    if (!e.repeat || e.code.startsWith('Arrow')) fn();
  }
  /** What plays now becomes a scene of its own. */
  function capture() {
    const to = store.captureScene(project.tracks.map((_, t) => ts(t)?.clip ?? null));
    if (to < 0) { notify(playing ? tl('No empty scene left.') : tl('Nothing plays: launch some clips first.')); return; }
    selectScene(to);
    notifyUndo(tl('What plays is now scene {n}', { n: to + 1 }), store);
  }

  // --- a track's name, typed in its head ---
  let naming = $state<number | null>(null);
  let nameBox: HTMLInputElement | undefined = $state();
  async function rename(t: number) {
    naming = t;
    await tick();
    nameBox?.focus();
    nameBox?.select();
  }
  function named(save: boolean) {
    const t = naming;
    if (t === null) return;
    naming = null;
    if (save && nameBox && nameBox.value !== project.tracks[t]?.name) store.renameTrack(t, nameBox.value);
  }
  function nameKey(e: KeyboardEvent) {
    if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); named(e.key === 'Enter'); return; }
    if (e.key !== 'Tab' || naming === null) return;
    // to the next name, as in Live
    const next = cols.filter((c) => c.tracks.length === 1).map((c) => c.tracks[0]);
    const to = next[next.indexOf(naming) + (e.shiftKey ? -1 : 1)];
    e.preventDefault();
    e.stopPropagation();
    named(true);
    if (to !== undefined) void rename(to);
  }
  function tap(c: Column, s: number) {
    if (hasClip(project, c, s)) {
      engine.launchClips(c.tracks, s);
      onSelect?.(lead(c, s), s);
    } else {
      store.createClips(c.tracks, s);
      onEdit(c.tracks[0], s);
    }
  }
  // keyboard / assistive tech: a click with no pointer launches (Shift opens the menu)
  function click(e: MouseEvent, c: Column, s: number) {
    if (e.detail !== 0) return;
    if (e.shiftKey) { const el = e.currentTarget as HTMLElement; menu = null; select(c, s); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); }
    else tap(c, s);
  }
  function double(c: Column, s: number) {
    if (!live) return;
    if (!hasClip(project, c, s)) store.createClips(c.tracks, s);
    onEdit(lead(c, s), s);
    feel.pane = 'editor';
  }

  // follow actions: what a clip does by itself after it has played a while
  const FOLLOW_LABEL: Record<FollowAction, string> = { next: 'Next', prev: 'Previous', first: 'First', random: 'Random', other: 'Other', stop: 'Stop' };
  const FOLLOW_ICON: Record<FollowAction, IconName> = $derived({ next: across ? 'arrow-right' : 'arrow-down', prev: across ? 'arrow-left' : 'arrow-up', first: 'to-top', random: 'dice', other: 'not-equal', stop: 'stop' });
  const followOf = (t: number, s: number): Follow | null => project.patterns[s]?.follow?.[t] ?? null;
  function setFollow(t: number, s: number, patch: Partial<Follow> | null) {
    const cur = followOf(t, s);
    store.setFollow(t, s, patch === null ? null : { action: 'next', bars: 4, chance: 1, ...cur, ...patch });
  }

  // --- the right button: a menu at the pointer, about the clip under it or about all that are selected ---
  const doSelected = (): MenuEntry[] => {
    const any = spots().length > 0;
    return [
      { name: tl('Cut'), icon: 'scissors', keys: 'Mod + X', off: !any, run: () => { copy(); erase(); } },
      { name: tl('Copy'), icon: 'copy', keys: 'Mod + C', off: !any, run: copy },
      { name: tl('Paste'), keys: 'Mod + V', off: !clipboard.length, run: paste },
      { name: tl('Duplicate to the next scene'), icon: across ? 'arrow-right' : 'arrow-down', keys: 'Mod + D', off: !any, run: duplicate },
    ];
  };
  const doDelete = (name: string): MenuEntry[] => ['line', { name, icon: 'close', keys: 'Delete', danger: true, off: !spots().length, run: erase }];
  function slotMenu(e: MouseEvent, c: Column, s: number) {
    e.preventDefault();
    // a finger that holds a clip has the large menu, which its own timer opens
    if (press?.long || menu || (e as PointerEvent).pointerType === 'touch') return;
    cancel();
    feel.pane = 'clips';
    if (!isMany(c, s)) select(c, s);
    const has = hasClip(project, c, s);
    if (chosen) {
      openMenu(e, tl('Clips selected: {n}', { n: new Set(spots().map((x) => `${colOf(x.track)}:${x.scene}`)).size }), [
        { name: tl('Launch it'), icon: 'play', keys: 'Enter', off: !spots().length, run: launch }, 'line', ...doSelected(), ...doDelete(tl('Delete')),
      ]);
      return;
    }
    openMenu(e, `${nameOf(c)} · ${project.patterns[s].name}`, [
      ...(has ? [
        { name: tl('Launch it'), icon: 'play' as const, keys: 'Enter', run: launch },
        { name: tl('Edit notes'), icon: 'pencil' as const, run: () => onEdit(lead(c, s), s) },
      ] : [{ name: tl('New clip'), icon: 'pencil' as const, run: () => { store.createClips(c.tracks, s); onEdit(c.tracks[0], s); } }]),
      ...(c.tracks.some((t) => ts(t)?.clip != null) ? [{ name: tl('Stop the track'), icon: 'stop' as const, keys: 'Mod + Enter', run: () => engine.stopTracks(c.tracks) }] : []),
      'line', ...doSelected(),
      ...(has && c.tracks.length === 1 ? ['line' as const, { name: tl('What plays after it…'), icon: 'loop' as const, run: () => { menu = { col: c.id, scene: s }; } }] : []),
      ...(has ? doDelete(tl('Delete')) : []),
    ]);
  }
  function sceneMenu(e: MouseEvent, s: number) {
    feel.pane = 'clips';
    selectScene(s);
    const any = project.patterns[s].has.some(Boolean);
    openMenu(e, tl('Scene {n}: {name}', { n: s + 1, name: project.patterns[s].name }), [
      { name: tl('Launch it'), icon: 'play', keys: 'Enter', off: !any, run: () => engine.launchScene(s, true) },
      { name: tl('What plays now, as a new scene'), icon: 'record', off: !playing, run: capture },
      { name: tl('Add to the end of the song'), icon: 'nav-arrange', off: !any, run: () => {
        const at = store.arrAppendScene(s);
        if (at < 0) notify(tl('Nothing to add: the scene is empty or the timeline is full.'));
        else notifyUndo(tl('In the song from bar {bar}', { bar: at + 1 }), store);
      } },
      'line', ...doSelected(), ...doDelete(tl('Clear the scene')),
    ]);
  }
  function headMenu(e: MouseEvent, c: Column) {
    if (c.tracks.length === 1) trackMenu(e, store, c.tracks[0], { rename: () => void rename(c.tracks[0]), down: across });
    else openMenu(e, nameOf(c), [{ name: tl('Unfold drums'), run: fold }, 'line', { colours: c.color, pick: (n) => store.setTrackColors(c.tracks, n) }]);
  }

  function menuDuplicate() {
    if (!menu || !menuCol) return;
    store.duplicateClips(menuCol.tracks, menu.scene);
    menu = null;
  }
  function menuDelete() {
    if (!menu || !menuCol) return;
    store.deleteClips(menuCol.tracks, menu.scene);
    notifyUndo(tl('Clip deleted'), store);
    menu = null;
  }
  function menuEdit() {
    if (!menu || !menuCol) return;
    const s = menu.scene;
    const t = lead(menuCol, s);
    menu = null;
    onEdit(t, s);
  }
</script>

<svelte:window onkeydown={key} />

<section class="page" class:live class:focused data-tour="clips" bind:this={section}>
  <div class="bar">
    <label class="quant">
      <span>{tl('Launch')}</span>
      <select value={project.quant} onchange={(e) => store.setQuant(Number((e.currentTarget as HTMLSelectElement).value))}>
        {#each QUANTS as q}<option value={q}>{tl(QUANT_LABEL[q])}</option>{/each}
      </select>
    </label>
    {#if canFold(project)}
      <button class="fold" onclick={fold}>{kitView.folded ? tl('Unfold drums') : tl('Fold drums')}</button>
    {/if}
    {#if isDesktop()}
      <button class="turn" title={across ? tl('A column for each track, scenes one under another') : tl('Track names on the left, their clips to the right')} onclick={() => { menu = null; setAcross(!kitView.across); }}>{across ? tl('Tracks on top') : tl('Tracks on the left')}</button>
    {/if}
    <button class="stopall" disabled={!playing} onclick={() => engine.stopAll()} aria-label={tl('Stop all clips')}><Icon name="stop" />&nbsp;{tl('All')}</button>
    <Help article="clips" />
  </div>

  <details class="mgr" data-tour="tracks">
    <summary>{tl('Tracks')} · {project.tracks.length}</summary>
    <ul>
      {#each project.tracks as tr, i (i)}
        <li style:--c={color(tr)}>
          <input
            class="nm"
            aria-label={tl('Track name {n}', { n: i + 1 })}
            maxlength="24"
            value={tr.name}
            onchange={(e) => { store.renameTrack(i, e.currentTarget.value); e.currentTarget.value = project.tracks[i]?.name ?? tr.name; }}
          />
          <button aria-label={tl('Move {name} up', { name: tr.name })} disabled={i === 0} onclick={() => store.moveTrack(i, i - 1)}><Icon name="left" /></button>
          <button aria-label={tl('Move {name} down', { name: tr.name })} disabled={i === project.tracks.length - 1} onclick={() => store.moveTrack(i, i + 1)}><Icon name="right" /></button>
          <button aria-label={tl('Remove {name}', { name: tr.name })} class="danger" disabled={project.tracks.length <= 1} onclick={() => { const name = tr.name; store.removeTrack(i); notifyUndo(tl('Track “{name}” removed', { name }), store); }}><Icon name="close" /></button>
        </li>
      {/each}
    </ul>
    <div class="add">
      <select aria-label={tl('New track type')} bind:value={addKind}>
        {#each NEW_TRACKS as k}<option value={k.id}>{tl(k.label)}</option>{/each}
      </select>
      <button disabled={project.tracks.length >= MAX_TRACKS} onclick={() => store.addTrack(addKind)}>{tl('Add track')}</button>
      {#if project.tracks.length >= MAX_TRACKS}<span class="dim">{tl('Up to {n} tracks.', { n: MAX_TRACKS })}</span>
      {:else if project.tracks.length > MANY_TRACKS}<span class="dim">{tl('Many tracks: if the sound starts to crackle, Freeze the clips that are ready (Develop) or remove tracks you do not use.')}</span>{/if}
    </div>
  </details>

  {#if pages > 1}
    <div class="pager" role="tablist" aria-label={tl('Tracks')}>
      {#each Array.from({ length: pages }) as _, i}
        <button role="tab" class:sel={i === shown} aria-selected={i === shown} onclick={() => (page = i)}>
          {i * PER_PAGE + 1}–{Math.min(all.length, i * PER_PAGE + PER_PAGE)}
        </button>
      {/each}
    </div>
  {/if}

  <div class="grid" class:across style:--n={cols.length} style:--s={project.patterns.length}>
    <div class="corner"></div>
    {#each cols as c (c.id)}
      <div class="head" style:--c={color(c)} role="presentation" oncontextmenu={(e) => { if (naming === null) headMenu(e, c); }}>
        {#if naming !== null && c.tracks.length === 1 && c.tracks[0] === naming}
          <input class="name nameedit" bind:this={nameBox} value={project.tracks[naming].name} maxlength="24" aria-label={tl('Track name {n}', { n: naming + 1 })} onkeydown={nameKey} onblur={() => named(true)} />
        {:else if onSelect}
          <button class="name pick" class:cur={c.tracks.includes(selTrack)} title={c.tracks.length === 1 ? tl('{name}. Double-click to rename', { name: nameOf(c) }) : nameOf(c)}
            onclick={() => select(c, project.current)} ondblclick={() => { if (c.tracks.length === 1) void rename(c.tracks[0]); }}>{nameOf(c)}</button>
        {:else}
          <span class="name" title={nameOf(c)}>{nameOf(c)}</span>
        {/if}
        <button
          class="stop"
          class:stopping={isStopping(c)}
          disabled={!playing || c.tracks.every((t) => ts(t)?.clip == null)}
          aria-label={tl('Stop {name}', { name: nameOf(c) })}
          onclick={() => engine.stopTracks(c.tracks)}
        ><Icon name="stop" /></button>
      </div>
    {/each}

    {#each project.patterns as pt, s}
      <button
        class="scene"
        class:live={sceneLive(s)}
        class:queued={sceneQueued(s)}
        class:picked={onScene && project.current === s}
        aria-label={tl('Launch scene {n}: {name}', { n: s + 1, name: pt.name })}
        oncontextmenu={(e) => sceneMenu(e, s)}
        onclick={() => { engine.launchScene(s, true); if (onSelect) selectScene(s); }}
      >
        <span class="tri"><Icon name="play" size={12} /></span><span class="num">{s + 1}</span>{#if across}<span class="part">{pt.name}</span>{/if}
      </button>
      {#each cols as c (c.id)}
        {@const has = hasClip(project, c, s)}
        {@const f = c.tracks.length === 1 ? followOf(c.tracks[0], s) : null}
        <button
          class="slot"
          class:has
          class:playing={isPlaying(c, s)}
          class:queued={isQueued(c, s)}
          class:picked={!onScene && c.tracks.includes(selTrack) && project.current === s}
          class:many={isMany(c, s)}
          class:carried={!!carry && !carry.copy && ((carry.from === c.id && carry.s === s) || (isMany(carry.from, carry.s) && isMany(c, s)))}
          class:target={targets?.has(`${c.id}:${s}`)}
          data-slot={`${c.id}:${s}`}
          style:--c={color(c)}
          aria-label={`${nameOf(c)}, ${pt.name}: ${has ? tl('clip') : tl('empty')}`}
          onpointerdown={(e) => down(e, c, s)}
          onpointermove={move}
          onpointerup={up}
          onpointercancel={cancel}
          onpointerleave={cancel}
          oncontextmenu={(e) => slotMenu(e, c, s)}
          onclick={(e) => click(e, c, s)}
          ondblclick={() => double(c, s)}
        >
          {#if has}
            <span class="pic"><ClipPicture notes={thumb(project, c, s)} /></span>
            <span class="glyph"><Icon name="play" size={14} /></span>
            {#if f}<i class="fol" aria-hidden="true"><Icon name={FOLLOW_ICON[f.action]} size={12} /></i>{/if}
            {#if isPlaying(c, s)}<i class="prog" style:width={`${progress(c, s) * 100}%`}></i>{/if}
          {:else}
            <span class="plus">+</span>
          {/if}
        </button>
      {/each}
    {/each}
  </div>
  <p class="hint dim">{live
    ? tl('Click a clip to select it, its triangle to launch it. Double-click an empty slot for a new clip, drag a clip to move it.')
    : tl('Click a clip to launch it on the beat; hold or right-click it for the menu. Click an empty slot to make a clip.')}</p>
</section>

{#if menu && menuCol}
  {@const c = menuCol}
  {@const has = hasClip(project, c, menu.scene)}
  {@const m = { track: lead(c, menu.scene), scene: menu.scene }}
  <div class="scrim" role="presentation" onclick={() => (menu = null)}></div>
  <div class="sheet" role="dialog" aria-label={tl('Clip')}>
    <header>
      <b>{nameOf(c)}</b>
      <span class="dim">· {project.patterns[m.scene].name}</span>
      <button class="close" aria-label={tl('Close')} onclick={() => (menu = null)}><Icon name="close" /></button>
    </header>
    <div class="actions">
      {#if has}
        <button onclick={menuEdit}>{tl('Edit')}</button>
        <button onclick={menuDuplicate}>{tl('Duplicate to the next scene')}</button>
        <button class="danger" onclick={menuDelete}>{tl('Delete')}</button>
      {:else}
        <button onclick={() => { store.createClips(c.tracks, m.scene); menuEdit(); }}>{tl('Create')}</button>
      {/if}
    </div>
    {#if has && c.tracks.length === 1}
      {@const f = followOf(m.track, m.scene)}
      <div class="follow" role="group" aria-label={tl('Follow action')}>
        <span class="lbl">{tl('Follow action: then the clip by itself plays…')}</span>
        <div class="opts">
          <button class:sel={!f} aria-pressed={!f} onclick={() => setFollow(m.track, m.scene, null)}>{tl('Loop')}</button>
          {#each FOLLOW_ACTIONS as a}
            <button class:sel={f?.action === a} aria-pressed={f?.action === a} onclick={() => setFollow(m.track, m.scene, { action: a })}><Icon name={FOLLOW_ICON[a]} /> {tl(FOLLOW_LABEL[a])}</button>
          {/each}
        </div>
        {#if f}
          <div class="opts" role="group" aria-label={tl('After')}>
            <span class="lbl2">{tl('After')}</span>
            {#each FOLLOW_BARS as b}
              <button class:sel={f.bars === b} aria-pressed={f.bars === b} onclick={() => setFollow(m.track, m.scene, { bars: b })}>{b}</button>
            {/each}
            <span class="lbl2">{tl('bars')}</span>
          </div>
          <Slider label={tl('Chance')} value={f.chance} reset={1} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setFollow(m.track, m.scene, { chance: v })} />
        {/if}
      </div>
    {/if}
    <div class="colors" role="group" aria-label={tl('Track colour')}>
      {#each Array.from({ length: CLIP_COLORS }) as _, n}
        <button
          class="swatch"
          class:cur={c.color === n}
          style:background={`var(--clip-${n})`}
          aria-label={tl('Colour {n}', { n: n + 1 })}
          aria-pressed={c.color === n}
          onclick={() => store.setTrackColors(c.tracks, n)}
        ></button>
      {/each}
    </div>
  </div>
{/if}

<style>
  .page { display: flex; flex-direction: column; gap: 6px; }
  .bar { display: flex; gap: 6px; align-items: center; }
  .quant { display: flex; align-items: center; gap: 8px; flex: 1; color: var(--text-2); }
  .quant select { flex: 1; }
  .stopall { min-width: 76px; }
  .fold, .turn { white-space: nowrap; }
  .pager { display: grid; grid-template-columns: repeat(2, 1fr); gap: 2px; }

  .grid { display: grid; grid-template-columns: max(calc(var(--ctl) + 4px), 40px) repeat(var(--n), minmax(0, 1fr)); gap: 3px; background: var(--surface-1); border-radius: var(--r-panel); padding: 4px; }
  /* the same cells in the same order, poured by columns instead of rows; the names stay while the scenes scroll */
  .grid.across { grid-auto-flow: column; grid-template-columns: 148px repeat(var(--s), minmax(72px, 1fr)); grid-template-rows: 28px repeat(var(--n), 30px); overflow-x: auto; padding: 0 4px 4px 0; scroll-padding-left: 152px; }
  .across .corner, .across .head { position: sticky; left: 0; z-index: 2; background: var(--surface-1); padding-left: 4px; }
  .across .head { flex-direction: row; align-items: center; }
  .across .name { flex: 1; min-width: 0; text-align: left; }
  .across button.pick, .across .nameedit { height: 100%; }
  .across .stop { flex: 0 0 28px; min-width: 0; min-height: 0; height: 100%; }
  .across .slot, .across .scene { min-height: 0; height: 100%; }
  .across .scene { justify-content: flex-start; padding: 0 6px; overflow: hidden; }
  .part { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--fs-label); color: var(--text-2); }
  .scene.live .part { color: inherit; }
  .head { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .name { font-size: var(--fs-label); font-weight: 600; line-height: 22px; height: 22px; padding: 0 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; color: var(--c); }
  button.pick { min-height: 22px; border: 0; border-radius: var(--r-cell); background: transparent; width: 100%; }
  button.pick.cur { background: color-mix(in srgb, var(--c) 30%, var(--surface-1)); color: var(--text-1); }
  .nameedit { width: 100%; box-sizing: border-box; border: 0; outline: 2px solid var(--text-1); background: var(--well); color: var(--text-1); font-family: inherit; user-select: text; -webkit-user-select: text; }
  .stop { padding: 0; }
  .stop.stopping { outline: 2px solid var(--now); outline-offset: -2px; animation: blink .5s steps(2) infinite; }
  .stop:disabled { opacity: .35; }

  .scene { min-height: 52px; padding: 0; display: flex; align-items: center; justify-content: center; gap: 4px; min-width: 0; }
  .scene .tri { color: var(--text-2); }
  .scene.live { background: var(--on); color: var(--on-text); }
  .scene.live .tri { color: inherit; }
  .scene.queued { outline: 2px solid var(--now); outline-offset: -2px; animation: blink .5s steps(2) infinite; }

  /* a clip is dim until it sounds; then it has the whole colour of its track */
  .slot { position: relative; min-width: 0; min-height: 52px; padding: 0; overflow: hidden; border-radius: var(--r-cell); -webkit-touch-callout: none; user-select: none; }
  .slot.has { background: color-mix(in srgb, var(--c) 30%, var(--surface-1)); }
  .slot.playing { background: var(--c); color: var(--on-track); }
  .pic { position: absolute; inset: 5px 6px 7px; color: var(--c); }
  .slot.playing .pic { color: var(--on-track); opacity: .72; }
  .live .pic { left: 36px; }
  /* a click anywhere launches: the triangle comes with the pointer, the notes are what there is to see */
  .page:not(.live) .glyph { position: absolute; left: 4px; top: 50%; translate: 0 -50%; display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: var(--surface-0); color: var(--text-1); opacity: 0; }
  .slot:hover .glyph, .slot:focus-visible .glyph { opacity: 1 !important; }
  .slot.picked { box-shadow: inset 0 0 0 2px var(--text-1); }
  .slot.many { box-shadow: inset 0 0 0 2px var(--text-1); }
  .slot.many:not(.has) { box-shadow: inset 0 0 0 1px var(--text-3); }
  .focused .slot.many.picked { box-shadow: inset 0 0 0 3px var(--text-1); }
  /* the clips were touched last: the keys act on this one */
  .scene.picked { box-shadow: inset 0 0 0 2px var(--text-1); }
  .focused .slot.picked, .focused .scene.picked { box-shadow: inset 0 0 0 3px var(--text-1); }
  .slot.carried { opacity: .4; }
  .slot.target { outline: 2px dashed var(--text-1); outline-offset: -2px; }
  /* Live's clip: the triangle at its left end launches, the rest selects */
  .live .slot.has .glyph { position: absolute; left: 0; top: 0; bottom: 0; width: 30px; display: grid; place-items: center; border-right: 1px solid rgba(0, 0, 0, .25); }
  .live .slot.has .glyph:hover { background: rgba(255, 255, 255, .18); }
  .live .slot:not(.has) .plus { opacity: 0; }
  .live .slot:not(.has):hover .plus { opacity: .5; }
  .slot.queued { outline: 2px solid var(--now); outline-offset: -2px; animation: blink .5s steps(2) infinite; }
  .fol { position: absolute; right: 4px; top: 2px; font-style: normal; font-size: var(--fs-label); opacity: .8; pointer-events: none; }
  .follow { display: flex; flex-direction: column; gap: 6px; }
  .follow .lbl, .follow .lbl2 { color: var(--text-2); }
  .follow .opts { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
  /* an empty slot stays out of the way until the pointer or the keyboard is on it: the clips are what there is to see */
  .slot:not(.has) { background: transparent; }
  .plus { font-size: var(--fs-display); color: var(--text-2); opacity: 0; }
  .slot:not(.has):hover, .slot:not(.has):focus-visible { background: var(--key); }
  .slot:hover .plus, .slot:focus-visible .plus { opacity: 1; }
  .prog { position: absolute; left: 0; bottom: 0; height: 4px; background: var(--on-track); opacity: .6; pointer-events: none; }
  .hint { margin: 2px 4px 0; }
  .dim { color: var(--text-2); }
  @keyframes blink { 50% { outline-color: transparent; } }
  @media (prefers-reduced-motion: reduce) { .slot.queued, .scene.queued, .stop.stopping { animation: none; } }

  .scrim { position: fixed; inset: 0; background: var(--scrim); z-index: 52; }
  .sheet { position: fixed; left: 0; right: 0; bottom: 0; z-index: 53; max-width: 480px; margin: 0 auto; background: var(--surface-1); border-radius: var(--r-panel) var(--r-panel) 0 0; padding: 12px 12px calc(12px + env(safe-area-inset-bottom)); display: flex; flex-direction: column; gap: 12px; }
  header { display: flex; align-items: center; gap: 6px; }
  header .close { margin-left: auto; }
  .actions { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 6px; }
  .colors { display: flex; flex-wrap: wrap; gap: 4px; }
  .swatch { width: var(--ctl); height: var(--ctl); padding: 0; }
  .swatch.cur { box-shadow: 0 0 0 2px var(--surface-1), 0 0 0 4px var(--text-1); }
  .mgr { margin: 4px 0 8px; font-size: var(--fs-label); }
  .mgr ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  .mgr li { display: flex; gap: 6px; align-items: center; border-left: 4px solid var(--c); padding-left: 6px; }
  .mgr .nm { flex: 1; min-width: 0; }
  .mgr button { min-width: 36px; }
  .mgr .add { display: flex; gap: 8px; align-items: center; margin-top: 6px; flex-wrap: wrap; }
</style>
