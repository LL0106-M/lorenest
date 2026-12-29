import { pageSchema, type CollectionPage, type SavedEntry, type Snapshot } from './contracts.js';
const key = (entry: SavedEntry) => JSON.stringify([entry.id, entry.folderId]);
export async function collectPages(loadPage: (cursor: string | null) => Promise<CollectionPage>, maxPages: number): Promise<Snapshot> {
  if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 10000) throw new Error('maxPages must be 1..10000');
  const entries = new Map<string, SavedEntry>(); const cursors = new Set<string>(); let cursor: string | null = null;
  const partial = (stoppedReason: string): Snapshot => ({ entries: [...entries.values()], complete: false, stoppedReason });
  for (let n = 0; n < maxPages; n++) {
    let input: unknown;
    try { input = await loadPage(cursor); } catch { return partial('page_error'); }
    const parsed = pageSchema.safeParse(input);
    if (!parsed.success) return partial('invalid_page');
    for (const entry of parsed.data.entries) entries.set(key(entry), entry);
    cursor = parsed.data.nextCursor;
    if (cursor === null) return { entries: [...entries.values()], complete: true };
    if (cursors.has(cursor)) return partial('cursor_loop');
    cursors.add(cursor);
  }
  return partial('page_limit');
}
export function diffSnapshot(previous: Snapshot, current: Snapshot): { added: SavedEntry[]; removalCandidates: SavedEntry[] } {
  const oldItems = new Map(previous.entries.map(entry => [key(entry), entry]));
  const newItems = new Map(current.entries.map(entry => [key(entry), entry]));
  return {
    added: [...newItems].filter(([id]) => !oldItems.has(id)).map(([, entry]) => entry),
    removalCandidates: previous.complete && current.complete ? [...oldItems].filter(([id]) => !newItems.has(id)).map(([, entry]) => entry) : [],
  };
}
