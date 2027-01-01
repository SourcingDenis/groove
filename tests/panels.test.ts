import { describe, expect, it } from 'vitest';
import { isDocked, PANELS_KEY, readPanels } from '../src/ui/desktop/panels';

const store = (o: Record<string, string>) => ({ getItem: (k: string) => o[k] ?? null });

describe('the editor and the sound on a computer', () => {
  it('stand under Clips, Map, Song and Mix only', () => {
    expect((['ideas', 'muse', 'create', 'map', 'rack', 'arrange', 'mix', 'perform'] as const).filter(isDocked)).toEqual(['create', 'map', 'arrange', 'mix']);
  });
  it('open the sound beside the map, where a knob belongs to a place', () => {
    const p = readPanels(null);
    expect([p.map.dock, p.map.sound]).toEqual([false, true]);
  });
  it('are open in Clips and closed in Song and Mix at first', () => {
    const p = readPanels(null);
    expect([p.create.dock, p.create.sound, p.arrange.dock, p.arrange.sound, p.mix.dock, p.mix.sound]).toEqual([true, true, false, false, false, false]);
  });
  it('keep the height chosen before Song and Mix had an editor', () => {
    expect(readPanels(store({ 'groove.dock': '0.4' })).create.height).toBe(0.4);
  });
  it('remember each screen by itself, within bounds, and survive rubbish', () => {
    const p = readPanels(store({ [PANELS_KEY]: '{"arrange":{"dock":true,"height":9},"mix":{"dock":"yes"}}' }));
    expect(p.arrange).toEqual({ dock: true, sound: false, height: 0.8 });
    expect(p.mix.dock).toBe(false);
    expect(readPanels(store({ [PANELS_KEY]: '{oops' }))).toEqual(readPanels(null));
    expect(readPanels(store({ [PANELS_KEY]: 'null' }))).toEqual(readPanels(null));
  });
});
