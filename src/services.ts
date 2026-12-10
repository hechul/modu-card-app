import { compute, regions, targets, type Input, type Result } from './calculator.ts';

export const historyKey = 'moducard.history.v1';
export const notifyKey = 'moducard.notify.v1';
interface Store {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}
export function snapshot(input: Input, r: Result, id: string | number, ts: string) {
  return {
    ...input,
    total: r.total,
    trips: r.trips,
    high: r.high,
    offset: r.offset,
    refund: r.refund,
    source: r.source,
    burden: r.burden,
    id,
    ts,
  };
}
export type Entry = ReturnType<typeof snapshot>;
export function parseHistory(raw: string | null): Entry[] {
  try {
    const rows = JSON.parse(raw ?? '[]');
    if (!Array.isArray(rows)) return [];
    const entries: Entry[] = [];
    for (const row of rows) {
      if (
        !row ||
        !Object.hasOwn(regions, row.region) ||
        !Object.hasOwn(targets, row.target) ||
        !['total', 'trip'].includes(row.mode) ||
        !['number', 'string'].includes(typeof row.id) ||
        typeof row.ts !== 'string' ||
        !Number.isFinite(Date.parse(row.ts)) ||
        typeof row.firstMonth !== 'boolean' ||
        !['total', 'trips', 'fare', 'count', 'high', 'offset'].every(
          (k) => Number.isSafeInteger(row[k]) && row[k] >= 0,
        )
      )
        continue;
      const input: Input = {
        ...row,
        highOn: row.highOn ?? row.high > 0,
        offsetOn: row.offsetOn ?? row.offset > 0,
      };
      entries.push(snapshot(input, compute(input), row.id, row.ts));
      if (entries.length === 5) break;
    }
    return entries;
  } catch {
    return [];
  }
}
export async function read(store: Store, key: string) {
  try {
    return await store.getItem(key);
  } catch {
    return null;
  }
}
export async function write(store: Store, key: string, value: string) {
  try {
    await store.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
export async function deliver(
  text: string,
  share: (() => Promise<void>) | null,
  clipboard: (text: string) => Promise<void>,
  legacy: (text: string) => boolean,
) {
  if (share) {
    try {
      await share();
      return 'shared';
    } catch {
      /* Continue with the result text. */
    }
  }
  try {
    await clipboard(text);
    return 'copied';
  } catch {
    try {
      if (legacy(text)) return 'copied';
    } catch {
      /* Allow manual selection. */
    }
    return 'manual';
  }
}
