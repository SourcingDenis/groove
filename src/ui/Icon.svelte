<script lang="ts" module>
  /** One stroke/fill icon set: 24x24 grid, drawn in currentColor so it follows text colour and contrast. */
  export type IconName =
    | 'play' | 'stop' | 'record' | 'close' | 'left' | 'right' | 'up' | 'down' | 'caret-down' | 'caret-right'
    | 'undo' | 'redo' | 'reset' | 'settings' | 'metronome' | 'heart' | 'spark' | 'dice' | 'pencil' | 'loop'
    | 'fullscreen' | 'mic' | 'scissors' | 'arrow-right' | 'arrow-left' | 'arrow-down' | 'dot' | 'help' | 'arrow-up' | 'to-top' | 'not-equal' | 'lock' | 'unlock' | 'diamond' | 'diamond-open' | 'wave'
    | 'history' | 'folder' | 'user' | 'keys' | 'notes' | 'film' | 'nav-ideas' | 'nav-muse' | 'nav-create' | 'nav-map' | 'nav-rack' | 'nav-arrange' | 'nav-mix' | 'nav-perform' | 'pads' | 'copy' | 'more' | 'export' | 'search';
  const FILLED = new Set<IconName>(['play', 'stop', 'record', 'dot', 'diamond', 'caret-down', 'caret-right', 'more']);
  const PATHS: Record<IconName, string> = {
    play: 'M8 5v14l11-7z',
    stop: 'M6 6h12v12H6z',
    record: 'M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12z',
    lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
    unlock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 7.5-2',
    diamond: 'M12 4l8 8-8 8-8-8z',
    'diamond-open': 'M12 4l8 8-8 8-8-8z',
    wave: 'M3 12h2l2-6 3 12 3-9 2 5 2-2h4',
    'arrow-up': 'M12 20V4M6 10l6-6 6 6',
    'to-top': 'M5 4h14M12 20V8M6 14l6-6 6 6',
    'not-equal': 'M6 9h12M6 15h12M16 5L8 19',
    help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17h.01',
    dot: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    close: 'M6 6l12 12M18 6L6 18',
    left: 'M15 5l-8 7 8 7z',
    right: 'M9 5l8 7-8 7z',
    up: 'M5 15l7-8 7 8z',
    down: 'M5 9l7 8 7-8z',
    'caret-down': 'M7 10l5 6 5-6z',
    'caret-right': 'M10 7l6 5-6 5z',
    undo: 'M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6',
    redo: 'M15 7l5 5-5 5M20 12H10a6 6 0 0 0-6 6',
    reset: 'M4 12a8 8 0 1 0 3-6.2M4 4v4h4',
    settings: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1',
    metronome: 'M9 3h6l3 18H6zM12 17L16 7M10.5 13h3',
    heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
    spark: 'M12 3l2 6 6 3-6 3-2 6-2-6-6-3 6-3z',
    dice: 'M5 5h14v14H5zM9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01',
    pencil: 'M4 20l1-5L16 4l4 4L9 19zM14 6l4 4',
    loop: 'M4 12a6 6 0 0 1 6-6h8l-3-3M20 12a6 6 0 0 1-6 6H6l3 3',
    fullscreen: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
    mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4',
    scissors: 'M6 7.5a2.5 2.5 0 1 0 0 .01M6 16.5a2.5 2.5 0 1 0 0 .01M8 9l12 9M8 15L20 6',
    'arrow-right': 'M4 12h16M14 6l6 6-6 6',
    'arrow-left': 'M20 12H4M10 6l-6 6 6 6',
    'arrow-down': 'M12 4v16M6 14l6 6 6-6',
    user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21a8 8 0 0 1 16 0',
    history: 'M4 12a8 8 0 1 0 3-6.2M4 4v4h4M12 8v4l3 2',
    keys: 'M3 5h18v14H3zM9 5v14M15 5v14M7.5 5v7h3V5M13.5 5v7h3V5',
    film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9.7h4M4 14.3h4M16 9.7h4M16 14.3h4',
    notes: 'M9 17V6l10-2v11M9 10l10-2M6.5 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM16.5 12.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
    folder: 'M3 6h6l2 3h10v10H3z',
    'nav-ideas': 'M12 3a6 6 0 0 0-3.5 10.9V17h7v-3.1A6 6 0 0 0 12 3zM9.5 20.5h5',
    'nav-muse': 'M12 21v-8M12 13L6 8M12 13l6-5M6 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 7v6',
    'nav-create': 'M4 5h16v14H4zM4 10h16M4 14.5h16M9.3 5v14M14.6 5v14',
    'nav-map': 'M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM9 18h6a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6',
    'nav-rack': 'M4 4h16v5H4zM4 9h16v5H4zM4 14h16v6H4zM7 6.5h.01M7 11.5h.01M7 17h.01M11 6.5h6M11 11.5h6M11 17h6',
    'nav-arrange': 'M3 6h9v4H3zM12 14h9v4h-9zM8 10v4h4',
    'nav-mix': 'M6 3v18M12 3v18M18 3v18M4 14h4M10 8h4M16 16h4',
    'nav-perform': 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    pads: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
    export: 'M5 14v5h14v-5M12 15V4M7 9l5-5 5 5',
    copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
    search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20',
    more: 'M5 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM19 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  };
</script>

<script lang="ts">
  /** `fill` shows the icon solid (a liked heart); decorative unless `label` is given. */
  let { name, size = 16, fill = false, label }: { name: IconName; size?: number; fill?: boolean; label?: string } = $props();
  const solid = $derived(fill || FILLED.has(name));
</script>

<svg
  class="icon"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill={solid ? 'currentColor' : 'none'}
  stroke={solid && name !== 'heart' && name !== 'spark' ? 'none' : 'currentColor'}
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  role={label ? 'img' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
  focusable="false"
><path d={PATHS[name]} /></svg>

<style>
  .icon { flex: none; vertical-align: -0.15em; pointer-events: none; }
</style>
