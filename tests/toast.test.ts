import { describe, expect, it, vi } from 'vitest';
import { dismissToast, notifyDeferred, notifyUndo, revalidateToast, toast, undoToast } from '../src/ui/toast.svelte';

describe('undo toast', () => {
  it('Undo restores a deferred delete and cancels the commit', () => {
    const commit = vi.fn();
    const restore = vi.fn();
    notifyDeferred('gone', commit, restore);
    expect(toast.current?.message).toBe('gone');
    undoToast();
    expect(restore).toHaveBeenCalledOnce();
    expect(commit).not.toHaveBeenCalled();
    expect(toast.current).toBeNull();
  });

  it('a new toast or a dismiss carries out the earlier delete', () => {
    const commit = vi.fn();
    notifyDeferred('one', commit, () => {});
    notifyDeferred('two', () => {}, () => {});
    expect(commit).toHaveBeenCalledOnce();
    dismissToast();
    expect(toast.current).toBeNull();
  });

  it('a store Undo is withdrawn once anything else changes the project', () => {
    const store = { undoStamp: {} as unknown, undo: vi.fn() };
    notifyUndo('removed', store);
    revalidateToast();
    expect(toast.current).not.toBeNull();
    store.undoStamp = {};
    revalidateToast();
    expect(toast.current).toBeNull();
    notifyUndo('removed', store);
    undoToast();
    expect(store.undo).toHaveBeenCalledOnce();
  });
});
