import type { DreamAnalysis } from '@/apps/dreamer/core/types';

export type DreamTarget = number | Pick<DreamAnalysis, 'id' | 'remoteId' | 'clientRequestId'>;

export const matchesDreamTarget = (dream: Exclude<DreamTarget, number>, target: DreamTarget): boolean => {
  if (typeof target === 'number') return dream.id === target;
  if (target.remoteId != null && dream.remoteId != null) return dream.remoteId === target.remoteId;
  if (target.clientRequestId && dream.clientRequestId) return dream.clientRequestId === target.clientRequestId;
  // Legacy queue normalization stored this local alias before stable UUIDs.
  // Recognize it only against an identityless local peer, never a remote row.
  if (target.remoteId == null && dream.remoteId == null && dream.id === target.id &&
    ((!target.clientRequestId && dream.clientRequestId === `dream-${dream.id}`) ||
      (!dream.clientRequestId && target.clientRequestId === `dream-${target.id}`))) return true;
  if (target.remoteId != null || dream.remoteId != null || target.clientRequestId || dream.clientRequestId) return false;
  return dream.id === target.id;
};

export const resolveDreamTarget = (dreams: DreamAnalysis[], target: DreamTarget): DreamAnalysis | undefined => {
  const selector = typeof target !== 'number' && target.remoteId == null && !target.clientRequestId ? target.id : target;
  const matches = dreams.filter((dream) => matchesDreamTarget(dream, selector));
  return matches.length === 1 ? matches[0] : undefined;
};

export const getDreamIdentityKey = (target: DreamTarget): string => {
  if (typeof target === 'number') return `local:${target}`;
  if (target.remoteId != null) return `remote:${target.remoteId}`;
  if (target.clientRequestId) return `client:${target.clientRequestId}`;
  return `local:${target.id}`;
};

/**
 * The first position matching matchesDreamTarget(row, target), or -1. Receipts
 * match by remote ID; a pending capture can also match a receipt by client ID.
 * Keep these namespaces separate even if two receipts share a client ID.
 */
export function indexDreamTargets(rows: readonly DreamAnalysis[]) {
  const receipts = new Map<number, number>();
  const pending = new Map<string, number>();
  const legacy = new Map<number, number>();
  const aliases = new Map<number, number>();
  let clients: Map<string, number> | undefined;
  let scannedClients = false;
  for (let i = rows.length - 1; i >= 0; i--) {
    const { remoteId, clientRequestId, id } = rows[i];
    if (remoteId != null) {
      receipts.set(remoteId, i);
    } else if (clientRequestId) {
      pending.set(clientRequestId, i);
      if (clientRequestId === `dream-${id}`) aliases.set(id, i);
    } else {
      legacy.set(id, i);
    }
  }
  const first = (a?: number, b?: number) => a == null ? b ?? -1 : b == null ? a : Math.min(a, b);
  return (target: Exclude<DreamTarget, number>): number => {
    const { remoteId, clientRequestId, id } = target;
    if (remoteId != null) {
      return first(Number.isNaN(remoteId) ? undefined : receipts.get(remoteId),
        clientRequestId && pending.size ? pending.get(clientRequestId) : undefined);
    }
    const local = Number.isNaN(id) ? undefined : legacy.get(id);
    if (!clientRequestId) return first(local, Number.isNaN(id) ? undefined : aliases.get(id));
    // The usual single pending capture needs one scan. Allocate the client
    // index only when another pending capture also needs the server aliases.
    if (!scannedClients) {
      scannedClients = true;
      return rows.findIndex(row => matchesDreamTarget(row, target));
    }
    if (!clients) {
      clients = new Map();
      for (let i = rows.length - 1; i >= 0; i--) {
        const key = rows[i].clientRequestId;
        if (key) clients.set(key, i);
      }
    }
    return first(clients.get(clientRequestId), clientRequestId === `dream-${id}` ? local : undefined);
  };
}
