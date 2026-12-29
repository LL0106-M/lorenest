import { describe, expect, it } from 'vitest';
import { collectPages, diffSnapshot } from '../../src/ingestion/reconcile.js';
const a = { id: 'old', folderId: 'one', publishedAt: '2010-01-01' };
const b = { id: 'new', folderId: 'one', publishedAt: '2000-01-01' };
describe('collection reconciliation', () => {
  it('deduplicates across pages while preserving folder relationships', async () => {
    expect(await collectPages(async (cursor: string | null) => cursor === null
      ? { entries: [a], nextCursor: 'next' } : { entries: [a, { ...a, folderId: 'two' }], nextCursor: null }, 10))
      .toEqual({ entries: [a, { ...a, folderId: 'two' }], complete: true });
  });
  it('detects a newly saved old video', () => {
    expect(diffSnapshot({ entries: [a], complete: true }, { entries: [a, b], complete: true }))
      .toEqual({ added: [b], removalCandidates: [] });
  });
  it('does not infer removals from a partial current snapshot', () => {
    expect(diffSnapshot({ entries: [a], complete: true }, { entries: [], complete: false }))
      .toEqual({ added: [], removalCandidates: [] });
  });
  it('does not infer removals when the previous snapshot was partial', () => {
    expect(diffSnapshot({ entries: [a], complete: false }, { entries: [], complete: true }))
      .toEqual({ added: [], removalCandidates: [] });
  });
  it('reports disappearance as a candidate only', () => {
    expect(diffSnapshot({ entries: [a], complete: true }, { entries: [], complete: true }))
      .toEqual({ added: [], removalCandidates: [a] });
  });
  it('stops on repeated cursors', async () => {
    expect(await collectPages(async () => ({ entries: [a], nextCursor: 'loop' }), 10))
      .toEqual({ entries: [a], complete: false, stoppedReason: 'cursor_loop' });
  });
  it('does not declare coverage complete at the page limit', async () => {
    expect(await collectPages(async () => ({ entries: [a], nextCursor: 'more' }), 1))
      .toEqual({ entries: [a], complete: false, stoppedReason: 'page_limit' });
  });
  it('preserves completed pages when a later request fails', async () => {
    expect(await collectPages(async (cursor: string | null) => {
      if (cursor) throw new Error('token=secret');
      return { entries: [a], nextCursor: 'next' };
    }, 10)).toEqual({ entries: [a], complete: false, stoppedReason: 'page_error' });
  });
  it('rejects malformed pages without inventing successful coverage', async () => {
    expect(await collectPages(async () => ({ entries: [{ id: '', folderId: 'one' }], nextCursor: null }), 10))
      .toEqual({ entries: [], complete: false, stoppedReason: 'invalid_page' });
  });
  it('rejects invalid page limits', async () => {
    await expect(collectPages(async () => ({ entries: [], nextCursor: null }), 0)).rejects.toThrow('maxPages');
  });
});
