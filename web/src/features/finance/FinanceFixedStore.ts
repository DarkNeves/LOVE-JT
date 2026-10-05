import type { FinanceService } from '../../services/finance';
import type { FinanceFixedExpense, FinanceFixedOccurrence } from '../../types/domain';
import { editedFixedOccurrence, mergeFixedOccurrences } from './financeFixed';

type Query = { room_id: string; month: string; view: 'mine' | 'couple' };
type Entry = { query: Query; rows: FinanceFixedOccurrence[]; ready: boolean; error: string | null;
  fetchedAt: number; version: number; invalid: boolean; request?: Promise<void>; confirmed: Map<string, FinanceFixedOccurrence> };

/** Scheduled rows have their own monthly cache and never enter the movement totals. */
export class FinanceFixedStore {
  private deletedDefinitions = new Set<string>();
  private entries = new Map<string, Entry>();
  private listeners = new Set<() => void>();
  private active = true;
  constructor(private finance: FinanceService, readonly roomId: string, readonly userId: string) {}
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  activate() { this.active = true; }
  deactivate() { this.active = false; }
  private notify() { this.listeners.forEach(listener => listener()); }
  private entry(query: Query) {
    const key = JSON.stringify([query.month, query.view]);
    let entry = this.entries.get(key);
    if (!entry) {
      entry = { query, rows: [], ready: false, error: null, fetchedAt: 0, version: 0, invalid: true, confirmed: new Map() };
      this.entries.set(key, entry);
    }
    return entry;
  }
  read(query: Query) { const entry = this.entry(query); return { rows: entry.rows, ready: entry.ready, error: entry.error }; }
  ensure(query: Query, force = false): Promise<void> {
    const entry = this.entry(query);
    if (!this.active || !this.roomId || !this.userId) return Promise.resolve();
    if (entry.request) return entry.request;
    if (!force && !entry.invalid && entry.ready && Date.now() - entry.fetchedAt < 30_000) return Promise.resolve();
    const version = entry.version;
    entry.error = null;
    entry.request = this.finance.listFixedOccurrences(query).then(rows => {
      if (!this.active) return;
      if (!Array.isArray(rows)) throw new Error('Não foi possível ler os gastos programados.');
      entry.rows = mergeFixedOccurrences(rows.filter(row => !entry.confirmed.has(row.id)), [...entry.confirmed.values()], this.roomId, this.userId, query.month, query.view)
        .filter(row => !this.deletedDefinitions.has(row.fixed_expense_id));
      for (const row of rows) {
        const confirmed = entry.confirmed.get(row.id);
        if (version === entry.version && confirmed && row.status === confirmed.status && row.transaction_id === confirmed.transaction_id
          && row.title === confirmed.title && row.amount_cents === confirmed.amount_cents && row.scope === confirmed.scope
          && row.category_id === confirmed.category_id && row.due_at === confirmed.due_at) {
          entry.confirmed.delete(row.id);
        }
      }
      entry.ready = true;
      entry.fetchedAt = Date.now();
      entry.invalid = version !== entry.version;
    }).catch(reason => {
      if (this.active) entry.error = reason instanceof Error ? reason.message : 'Não foi possível carregar os programados.';
    }).finally(() => {
      entry.request = undefined;
      if (!this.active) return;
      this.notify();
      if (version !== entry.version) void this.ensure(query);
    });
    this.notify();
    return entry.request;
  }
  acceptSaved(row: FinanceFixedOccurrence, created = false, reversed = false) {
    if (!this.active || row.room_id !== this.roomId || row.owner_user_id !== this.userId) return;
    const views = row.scope === 'couple' ? ['mine', 'couple'] as const : ['mine'] as const;
    const queries = views.map(view => ({ room_id: this.roomId, month: row.month, view }));
    // A new definition also invalidates already-visited future months.
    if (created) for (const entry of this.entries.values()) {
      if (entry.query.month > row.month && views.some(view => view === entry.query.view)) { entry.invalid = true; entry.version += 1; }
    }
    for (const query of queries) {
      const entry = this.entry(query);
      entry.confirmed.set(row.id, row);
      entry.rows = mergeFixedOccurrences(reversed ? entry.rows.filter(item => item.id !== row.id) : entry.rows, [row], this.roomId, this.userId, query.month, query.view);
      entry.version += 1;
      entry.invalid = true;
    }
    this.notify();
    queueMicrotask(() => queries.forEach(query => { void this.ensure(query); }));
  }
  acceptEdited(definition: FinanceFixedExpense, visibleMonth?: string) {
    if (!this.active || definition.room_id !== this.roomId || definition.owner_user_id !== this.userId) return;
    const updated = new Map<string, FinanceFixedOccurrence>();
    for (const entry of this.entries.values()) for (const row of entry.rows) {
      if (row.fixed_expense_id === definition.id) updated.set(row.id, editedFixedOccurrence(row, definition));
    }
    const queries: Query[] = [];
    for (const entry of this.entries.values()) {
      const rows = [...updated.values()].filter(row => row.month === entry.query.month);
      for (const row of rows) entry.confirmed.set(row.id, row);
      entry.rows = mergeFixedOccurrences(entry.rows.filter(row => row.fixed_expense_id !== definition.id), rows,
        this.roomId, this.userId, entry.query.month, entry.query.view);
      entry.version += 1;
      entry.invalid = true;
      if (!visibleMonth || entry.query.month === visibleMonth) queries.push(entry.query);
    }
    this.notify();
    queueMicrotask(() => queries.forEach(query => { void this.ensure(query); }));
  }
  acceptDeleted(definition: FinanceFixedExpense) {
    if (!this.active || definition.room_id !== this.roomId || definition.owner_user_id !== this.userId) return;
    this.deletedDefinitions.add(definition.id);
    for (const entry of this.entries.values()) {
      entry.rows = entry.rows.filter(row => row.fixed_expense_id !== definition.id);
      for (const [id, row] of entry.confirmed) if (row.fixed_expense_id === definition.id) entry.confirmed.delete(id);
      entry.version += 1;
      entry.invalid = true;
    }
    this.notify();
  }
}
