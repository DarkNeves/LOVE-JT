import type { FinanceService } from '../../services/finance';
import type { FinanceSavingsSnapshot } from '../../types/domain';

export function availableFinanceBalance(balance: bigint, view: 'mine' | 'couple', savings: FinanceSavingsSnapshot | null) {
  return view === 'couple' ? balance : savings ? balance - BigInt(savings.balance_cents) : undefined;
}

/** One small private snapshot; revisions prevent a stale GET undoing a transfer. */
export class FinanceSavingsStore {
  private snapshot: FinanceSavingsSnapshot | null = null;
  private error: string | null = null;
  private fetchedAt = 0;
  private request: Promise<void> | null = null;
  private listeners = new Set<() => void>();
  constructor(private finance: Pick<FinanceService, 'getSavings'>, readonly roomId: string, readonly userId: string) {}
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private notify() { this.listeners.forEach(listener => listener()); }
  read() { return { snapshot: this.snapshot, ready: this.snapshot !== null, error: this.error }; }
  accept(snapshot: FinanceSavingsSnapshot) {
    if (!snapshot || typeof snapshot.balance_cents !== 'string' || typeof snapshot.version !== 'string'
      || !/^\d{1,19}$/.test(snapshot.balance_cents) || !/^\d{1,19}$/.test(snapshot.version)
      || !Array.isArray(snapshot.history) || snapshot.history.length > 20
      || (snapshot.account && (snapshot.account.owner_user_id !== this.userId || snapshot.account.room_id !== this.roomId))
      || (!snapshot.account && (snapshot.balance_cents !== '0' || snapshot.version !== '0' || snapshot.history.length))) {
      throw new Error('Não foi possível ler sua Caixinha.');
    }
    for (const row of snapshot.history) {
      if (row.room_id !== this.roomId || row.owner_user_id !== this.userId || row.savings_account_id !== snapshot.account?.id
        || !Number.isSafeInteger(row.amount_cents) || row.amount_cents <= 0 || !['deposit', 'withdrawal'].includes(row.type)) {
        throw new Error('Não foi possível ler o histórico da Caixinha.');
      }
    }
    if (this.snapshot && BigInt(snapshot.version) < BigInt(this.snapshot.version)) return;
    this.snapshot = snapshot; this.error = null; this.fetchedAt = Date.now(); this.notify();
  }
  ensure(force = false): Promise<void> {
    if (!this.roomId || !this.userId) return Promise.resolve();
    if (this.request) return this.request;
    if (!force && this.snapshot && Date.now() - this.fetchedAt < 30_000) return Promise.resolve();
    const version = this.snapshot?.version ?? '0';
    this.error = null;
    this.request = this.finance.getSavings(this.roomId).then(snapshot => this.accept(snapshot)).catch(reason => {
      if (BigInt(this.snapshot?.version ?? '0') <= BigInt(version)) {
        this.error = reason instanceof Error ? reason.message : 'Não foi possível carregar sua Caixinha.';
      }
    }).finally(() => { this.request = null; this.notify(); });
    return this.request;
  }
}
