import type { FinanceService } from '../../services/finance';
import type { CreateFinanceExpenseChecklistInput, FinanceExpenseChecklistFields, FinanceExpenseChecklistItem } from '../../types/domain';
type ChecklistApi = Pick<FinanceService, 'listExpenseChecklist' | 'createExpenseChecklist' | 'editExpenseChecklist' | 'setExpenseChecklistStatus' | 'removeExpenseChecklist'>;
export function checklistTotals(items: readonly FinanceExpenseChecklistItem[]) {
  let total = 0n, paid = 0n;
  for (const item of items) { const amount = BigInt(item.amount_cents); total += amount; if (item.status === 'done') paid += amount; }
  return { total, paid, pending: total - paid };
}
export function sortChecklist(items: readonly FinanceExpenseChecklistItem[]) {
  return [...items].sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
}
interface Snapshot { items: FinanceExpenseChecklistItem[]; ready: boolean; loading: boolean; error: string; mutationError: string; busyIds: ReadonlySet<string> }
/** One private civil month; never invalidates financial ledgers or totals. */
export class FinanceExpenseChecklistStore {
  private snapshot: Snapshot = { items: [], ready: false, loading: false, error: '', mutationError: '', busyIds: new Set() };
  private listeners = new Set<() => void>();
  private request: Promise<void> | null = null;
  private revision = 0;
  constructor(private api: ChecklistApi, readonly userId: string, readonly month: string) {}
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  read = () => this.snapshot;
  private publish(patch: Partial<Snapshot>) { this.snapshot = { ...this.snapshot, ...patch }; this.listeners.forEach(listener => listener()); }
  private validate(item: FinanceExpenseChecklistItem) {
    if (!item || item.owner_user_id !== this.userId || item.competence_month !== this.month || !Number.isSafeInteger(item.amount_cents) || item.amount_cents <= 0
      || !['pending', 'done'].includes(item.status) || typeof item.id !== 'string' || typeof item.title !== 'string'
      || typeof item.created_at !== 'string' || typeof item.updated_at !== 'string') throw new Error('Não foi possível ler suas contas anotadas.');
    return item;
  }
  private accept(item: FinanceExpenseChecklistItem) {
    this.validate(item);
    this.publish({ items: sortChecklist([...this.snapshot.items.filter(row => row.id !== item.id), item]) });
  }
  ensure(force = false): Promise<void> {
    if (this.request) return this.request;
    if (!this.userId || this.snapshot.busyIds.size || (this.snapshot.ready && !force)) return Promise.resolve();
    const revision = this.revision;
    this.publish({ loading: true, error: '' });
    this.request = this.api.listExpenseChecklist(this.month).then(items => {
      if (revision !== this.revision) return;
      if (!Array.isArray(items)) throw new Error('Não foi possível ler suas contas anotadas.');
      this.publish({ items: sortChecklist(items.map(item => this.validate(item))), ready: true });
    }).catch(reason => {
      if (revision === this.revision) this.publish({ error: reason instanceof Error ? reason.message : 'Não foi possível carregar suas contas anotadas.' });
    }).finally(() => {
      this.request = null; this.publish({ loading: false });
      if (revision !== this.revision && !this.snapshot.ready) void this.ensure(true);
    });
    return this.request;
  }
  private async mutate<T>(id: string, work: () => Promise<T>, rollback?: () => void): Promise<T> {
    if (this.snapshot.busyIds.has(id)) throw new Error('Aguarde a atualização desta conta.');
    this.revision++;
    this.publish({ busyIds: new Set([...this.snapshot.busyIds, id]), mutationError: '' });
    try { return await work(); }
    catch (reason) {
      rollback?.();
      this.publish({ mutationError: reason instanceof Error ? reason.message : 'Não foi possível atualizar a anotação. Tente novamente.' });
      throw reason;
    } finally {
      this.revision++;
      this.publish({ busyIds: new Set([...this.snapshot.busyIds].filter(key => key !== id)) });
      if (!this.snapshot.ready) void this.ensure(true);
    }
  }
  create(input: CreateFinanceExpenseChecklistInput) {
    if (input.competence_month !== this.month) throw new Error('A competência da anotação mudou. Abra novamente.');
    return this.mutate(input.id, async () => { const item = await this.api.createExpenseChecklist(input); this.accept(item); return item; });
  }
  edit(id: string, fields: FinanceExpenseChecklistFields) {
    return this.mutate(id, async () => { const item = await this.api.editExpenseChecklist(id, fields); this.accept(item); return item; });
  }
  remove(id: string) {
    return this.mutate(id, async () => { await this.api.removeExpenseChecklist(id); this.publish({ items: this.snapshot.items.filter(row => row.id !== id) }); });
  }
  toggle(id: string) {
    const original = this.snapshot.items.find(row => row.id === id);
    if (!original || this.snapshot.busyIds.has(id)) return Promise.resolve();
    const status = original.status === 'done' ? 'pending' : 'done';
    return this.mutate(id, async () => {
      this.accept({ ...original, status, completed_at: status === 'done' ? new Date().toISOString() : null });
      this.accept(await this.api.setExpenseChecklistStatus(id, status));
    }, () => this.accept(original));
  }
}
