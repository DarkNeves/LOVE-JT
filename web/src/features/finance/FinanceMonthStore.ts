import type { FinanceService } from '../../services/finance';
import type { FinanceTransaction } from '../../types/domain';
import { loadFinanceMonth, matchesFinanceMonth, mergeFinanceTransactions, type FinanceMonthQuery } from './financeMonth';

const FRESH_MS = 30_000;
interface MonthEntry {
  query: FinanceMonthQuery;
  rows: FinanceTransaction[];
  ready: boolean;
  error: string | null;
  fetchedAt: number;
  version: number;
  invalid: boolean;
  request?: Promise<void>;
  confirmed: Map<string, FinanceTransaction>;
  deleted: Set<string>;
}

/** One session/room owns both views; concurrent readers share each monthly GET. */
export class FinanceMonthStore {
  private entries = new Map<string, MonthEntry>();
  private listeners = new Set<() => void>();
  private active = true;
  constructor(private finance: FinanceService, readonly roomId: string, readonly userId: string) {}
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  activate() { this.active = true; }
  deactivate() { this.active = false; }
  private notify() { this.listeners.forEach((listener) => listener()); }
  private entry(query: FinanceMonthQuery) {
    const key = JSON.stringify([query.view, query.from, query.to]);
    let entry = this.entries.get(key);
    if (!entry) {
      entry = { query, rows: [], ready: false, error: null, fetchedAt: 0, version: 0, invalid: true, confirmed: new Map(), deleted: new Set() };
      this.entries.set(key, entry);
    }
    return entry;
  }
  read(query: FinanceMonthQuery) {
    const entry = this.entry(query);
    return { transactions: entry.rows, ready: entry.ready, loading: !entry.ready && !entry.error,
      refreshing: Boolean(entry.request), error: entry.error };
  }
  ensure(query: FinanceMonthQuery, force = false): Promise<void> {
    const entry = this.entry(query);
    if (!this.active || !this.roomId || !this.userId) return Promise.resolve();
    if (entry.request) return entry.request;
    if (!force && !entry.invalid && entry.ready && Date.now() - entry.fetchedAt < FRESH_MS) return Promise.resolve();
    const version = entry.version;
    entry.error = null;
    const request = loadFinanceMonth(this.finance, query, this.userId, () => this.active).then((rows) => {
      if (!rows) return;
      entry.rows = mergeFinanceTransactions(rows.filter(row => !entry.deleted.has(row.id)), [...entry.confirmed.values()], query, this.userId);
      for (const row of rows) entry.confirmed.delete(row.id);
      if (version === entry.version) for (const id of entry.deleted) {
        if (!rows.some(row => row.id === id)) entry.deleted.delete(id);
      }
      entry.ready = true;
      entry.fetchedAt = Date.now();
      entry.invalid = entry.version !== version;
    }).catch((reason) => {
      entry.error = reason instanceof Error ? reason.message : 'Não foi possível carregar as movimentações. Tente novamente.';
    }).finally(() => {
      entry.request = undefined;
      this.notify();
      // A write during an older GET schedules exactly one subsequent validation.
      if (entry.version !== version) void this.ensure(query);
    });
    entry.request = request;
    this.notify();
    return request;
  }
  acceptSaved(row: FinanceTransaction) {
    if (!this.active || row.room_id !== this.roomId || row.owner_user_id !== this.userId) return;
    const [year, month] = row.occurred_at.split('-').map(Number);
    const from = `${year}-${String(month).padStart(2, '0')}-01`;
    const to = `${month === 12 ? year + 1 : year}-${String(month === 12 ? 1 : month + 1).padStart(2, '0')}-01`;
    const views = row.scope === 'couple' ? ['mine', 'couple'] as const : ['mine'] as const;
    const candidates = views.map((view) => ({ room_id: this.roomId, view, from, to }));
    const affected = [...candidates.map(query => this.entry(query)), ...this.entries.values()]
      .filter(entry => matchesFinanceMonth(row, entry.query, this.userId) || entry.rows.some(old => old.id === row.id) || entry.confirmed.has(row.id));
    const queries = [...new Set(affected)].map(entry => entry.query);
    for (const query of queries) {
      const entry = this.entry(query);
      if (entry.confirmed.get(row.id) === row) continue;
      entry.confirmed.set(row.id, row);
      entry.rows = mergeFinanceTransactions(entry.rows, [row], query, this.userId);
      entry.version += 1;
      entry.invalid = true;
    }
    this.notify();
    // The POST confirmation never waits for a background GET.
    queueMicrotask(() => queries.forEach((query) => { void this.ensure(query); }));
  }
  acceptDeleted(row: FinanceTransaction) {
    if (!this.active || row.room_id !== this.roomId || row.owner_user_id !== this.userId) return;
    const queries: FinanceMonthQuery[] = [];
    for (const entry of this.entries.values()) {
      if (!matchesFinanceMonth(row, entry.query, this.userId) && !entry.rows.some(old => old.id === row.id) && !entry.confirmed.has(row.id)) continue;
      entry.deleted.add(row.id);
      entry.confirmed.delete(row.id);
      entry.rows = entry.rows.filter(item => item.id !== row.id);
      entry.version += 1;
      entry.invalid = true;
      queries.push(entry.query);
    }
    this.notify();
    queueMicrotask(() => queries.forEach(query => { void this.ensure(query); }));
  }
}
