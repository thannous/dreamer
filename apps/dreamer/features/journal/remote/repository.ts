import type { SupabaseClient } from '@supabase/supabase-js';
import { JournalTraversalError, type DreamListItem, type JournalPage, type JournalReadOptions } from '@/apps/dreamer/features/journal/remote/readContracts';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { formatError } from '@/apps/dreamer/features/journal/remote/errors';
import { mapRowToDream, mapRowToDreamListItem, type SupabaseDreamRow } from './dreamMapper';

export function createJournalRepository({ getClient, now = () => Date.now() }: { getClient: () => SupabaseClient; now?: () => number }) {
  const DREAMS_TABLE = 'dreams';
  const JOURNAL_LIST_COLUMNS = 'id,created_at,client_request_id,revision_id,updated_at,transcript,title,shareable_quote,exploration_started_at,image_url,dream_type,theme,precise_theme,is_favorite,memory,is_analyzed,analyzed_at,analysis_status,analysis_request_id,image_generation_failed';

  async function resolveJournalUser(expectedUserId?: string): Promise<string> {
    const userId = expectedUserId ?? (await getClient().auth.getUser()).data.user?.id;
    if (!userId?.trim()) throw new Error('A user is required to read the journal');
    return userId;
  }

  async function assertJournalSession(userId: string): Promise<void> {
    const { data, error } = await getClient().auth.getSession();
    if (error || data.session?.user.id !== userId) throw new Error('Journal account changed');
  }

  async function readJournalPage<T>(
    userId: string,
    options: JournalReadOptions,
    columns: string,
    map: (row: SupabaseDreamRow) => T,
  ): Promise<JournalPage<T>> {
    const { cursor = null, pageSize = 500 } = options;
    if (!userId.trim()) throw new Error('A user is required to read the journal');
    if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 1000) throw new Error('Invalid journal page size');
    if (cursor && (cursor.version !== 1 || cursor.userId !== userId || !Number.isSafeInteger(cursor.highWatermark) ||
      !Number.isSafeInteger(cursor.beforeId) || cursor.beforeId <= 0 || cursor.highWatermark < cursor.beforeId)) {
      throw new Error('Invalid journal cursor or account scope');
    }
    try {
      await assertJournalSession(userId);
      let query = getClient().from(DREAMS_TABLE).select(columns).eq('user_id', userId);
      if (cursor) query = query.lte('id', cursor.highWatermark).lt('id', cursor.beforeId);
      const { data, error } = await query.order('id', { ascending: false }).limit(pageSize);
      await assertJournalSession(userId);
      if (error) throw formatError(error, 'Failed to load dreams from Supabase');
      if (!Array.isArray(data)) throw new Error('Invalid journal page response');
      const rows = data as unknown as SupabaseDreamRow[];
      if (!rows.length) return { items: [], nextCursor: null, complete: true };
      let previous = cursor?.beforeId ?? Infinity;
      for (const row of rows) {
        if (!Number.isSafeInteger(row.id) || row.id <= 0 || row.id >= previous) throw new Error('Invalid journal page ordering');
        previous = row.id;
      }
      return {
        items: rows.map(map), complete: false,
        nextCursor: { version: 1, userId, highWatermark: cursor?.highWatermark ?? rows[0].id, beforeId: rows[rows.length - 1].id },
      };
    } catch (error) {
      throw new JournalTraversalError(userId, cursor, error);
    }
  }

  function fetchDreamListPage(userId: string, options: JournalReadOptions = {}): Promise<JournalPage<DreamListItem>> {
    return readJournalPage(userId, options, JOURNAL_LIST_COLUMNS, (row) => mapRowToDreamListItem(row, now));
  }

  async function fetchDreamFullPage(
    userId: string,
    options: JournalReadOptions & {
      /** Complete, unmodified server rows from this account; never a local storage projection. */
      cachedDreams?: ReadonlyMap<number, DreamAnalysis>;
    } = {},
  ): Promise<JournalPage<DreamAnalysis>> {
    const cached = options.cachedDreams;
    if (!cached?.size) return readJournalPage(userId, options, '*', (row) => mapRowToDream(row, now));

    // Every row update rotates revision_id (trg_touch_dream_revision). Scan all
    // identities for deletion detection, but transfer histories only if changed.
    const page = await readJournalPage(userId, options, 'id,revision_id', (row) => row);
    const items = new Array<DreamAnalysis>(page.items.length);
    const missing: number[] = [];
    for (let i = 0; i < page.items.length; i++) {
      const row = page.items[i];
      const dream = cached.get(row.id);
      if (row.revision_id && dream?.remoteId === row.id && dream.revisionId === row.revision_id) {
        items[i] = dream;
      } else missing.push(i);
    }
    if (!missing.length) return { ...page, items };
    // At most one extra round trip, only when it saves more than half
    // the histories on the page. A bulk change still gets one full read.
    const batchSize = 100;
    if (missing.length > batchSize && (missing.length > batchSize * 2 || missing.length * 2 >= items.length)) {
      return readJournalPage(userId, options, '*', (row) => mapRowToDream(row, now));
    }
    try {
      // Bound URL size and never silently accept a capped/partial detail query.
      for (let offset = 0; offset < missing.length; offset += batchSize) {
        const remaining = new Map(missing.slice(offset, offset + batchSize).map(i => [page.items[i].id, i]));
        const ids = [...remaining.keys()];
        await assertJournalSession(userId);
        const { data, error } = await getClient().from(DREAMS_TABLE).select('*')
          .eq('user_id', userId).in('id', ids).limit(ids.length);
        await assertJournalSession(userId);
        if (error) throw formatError(error, 'Failed to refresh dreams from Supabase');
        if (!Array.isArray(data) || data.length !== ids.length) throw new Error('Incomplete journal detail response');
        for (const row of data as unknown as SupabaseDreamRow[]) {
          const index = remaining.get(row.id);
          if (index === undefined) throw new Error('Invalid journal detail identity');
          remaining.delete(row.id);
          items[index] = mapRowToDream(row, now);
        }
      }
      return { ...page, items };
    } catch (error) {
      throw new JournalTraversalError(userId, options.cursor ?? null, error);
    }
  }

  /** Consumers can persist nextCursor after each consumed page and resume without replay. */
  async function* iterateDreamPages(userId: string, options: JournalReadOptions = {}): AsyncGenerator<JournalPage<DreamAnalysis>> {
    let cursor = options.cursor;
    for (;;) {
      const page = await fetchDreamFullPage(userId, { ...options, cursor });
      yield page;
      if (page.complete) return;
      cursor = page.nextCursor;
    }
  }

  /** Compatibility full snapshot: never returns a partial result after a page failure. */
  async function fetchDreamsFromSupabase(expectedUserId?: string): Promise<DreamAnalysis[]> {
    const userId = await resolveJournalUser(expectedUserId);
    const dreams: DreamAnalysis[] = [];
    for await (const page of iterateDreamPages(userId)) dreams.push(...page.items);
    return dreams;
  }

  async function fetchDreamFromSupabase(remoteId: number, expectedUserId?: string): Promise<DreamAnalysis> {
    if (!Number.isSafeInteger(remoteId) || remoteId <= 0) throw new Error('Invalid remote dream id');
    const userId = await resolveJournalUser(expectedUserId);
    await assertJournalSession(userId);
    const { data, error } = await getClient().from(DREAMS_TABLE).select('*').eq('user_id', userId).eq('id', remoteId).single();
    await assertJournalSession(userId);
    if (error) throw formatError(error, 'Failed to load dream from Supabase');
    if (!data) throw new Error('Failed to load dream from Supabase: Dream not found');
    return mapRowToDream(data, now);
  }

  async function fetchDreamByClientRequestId(clientRequestId: string, userId: string): Promise<DreamAnalysis | null> {
    if (!clientRequestId.trim() || !userId.trim()) throw new Error('Invalid dream lookup scope');
    await assertJournalSession(userId);
    const { data, error } = await getClient().from(DREAMS_TABLE).select('*').eq('user_id', userId).eq('client_request_id', clientRequestId).maybeSingle();
    await assertJournalSession(userId);
    if (error) throw formatError(error, 'Failed to load dream from Supabase');
    return data ? mapRowToDream(data, now) : null;
  }

  return { fetchDreamListPage, fetchDreamFullPage, iterateDreamPages, fetchDreamsFromSupabase, fetchDreamFromSupabase, fetchDreamByClientRequestId };
}
