import type { FinanceService } from '../../services/finance';
import { ApiError } from '../../services/http';
import { dateKeyInTimeZone } from '../../utils/date';
import type { FinanceCreditCard, FinanceCreditCardDetails, FinanceCreditCardSummary, CreditPurchaseResult,
  CreditAnalyticInstallment, CreditFuturePage, CreditRecurringPage, CreditRecurringRule, CreditInstallmentPage } from '../../types/domain';

type Service = Pick<FinanceService, 'getCreditSummary' | 'listCreditCards' | 'getCreditCardDetails' | 'listCreditInstallments' | 'listSharedCreditInstallments' | 'getCreditFuture' | 'listCreditRecurring' | 'listCreditInvoices' | 'getCreditInvoice'>;
interface DetailEntry { data: FinanceCreditCardDetails | null; error: string | null; fetchedAt: number; request?: Promise<void>; }
interface PeriodEntry { installments: CreditAnalyticInstallment[]; ready: boolean; error: string | null; fetchedAt: number; fetchedDay?: string; request?: Promise<void>; }
interface Cached<T> { data: T | null; error: string | null; fetchedAt: number; request?: Promise<void>; }
export class FinanceCreditStore {
  private summary: FinanceCreditCardSummary | null = null;
  private cards: FinanceCreditCard[] = [];
  private ready = false;
  private summaryError: string | null = null;
  private cardsError: string | null = null;
  private cardsAccessDenied = false;
  private summaryAt = 0;
  private cardsAt = 0;
  private revision = 0;
  private cashRevision = 0;
  private analyticVersion = 0;
  private summaryRequest: Promise<void> | null = null;
  private cardsRequest: Promise<void> | null = null;
  private details = new Map<string, DetailEntry>();
  private periods = new Map<string, PeriodEntry>();
  private sharedPeriods = new Map<string, PeriodEntry>();
  private confirmedPurchases = new Set<string>();
  private cardRevisions = new Map<string, number>();
  private future = new Map<string, Cached<CreditFuturePage>>();
  private recurring = new Map<string, Cached<CreditRecurringPage>>();
  private invoiceMonths = new Map<string, Cached<CreditInstallmentPage>>();
  private invoicePages = new Map<string, Cached<import('../../types/domain').CreditInvoicePage>>();
  private invoiceDetails = new Map<string, Cached<import('../../types/domain').CreditInvoiceDetails>>();
  private listeners = new Set<() => void>();
  constructor(private finance: Service, readonly roomId: string, readonly userId: string) {}
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private notify() { this.listeners.forEach(listener => listener()); }
  read() { return { summary: this.cardsAccessDenied ? null : this.summary,
    cards: this.cardsAccessDenied ? [] : this.cards.filter(card => card.is_active),
    archivedCards: this.cardsAccessDenied ? [] : this.cards.filter(card => !card.is_active), ready: this.ready,
    summaryError: this.summaryError, cardsError: this.cardsError, analyticVersion: this.analyticVersion }; }
  private validateCard(card: FinanceCreditCard) {
    if (card.room_id !== this.roomId || card.owner_user_id !== this.userId || !card.limit
      || !['credit_limit_cents', 'used_limit_cents', 'available_limit_cents'].every(key => /^\d+$/.test(card.limit[key as keyof typeof card.limit]))) {
      throw new Error('Não foi possível ler seus cartões.');
    }
    if (card.current_invoice_cents !== undefined && !/^\d+$/.test(card.current_invoice_cents)) throw new Error('Fatura do cartão inválida.');
  }
  refreshCash() { this.cashRevision++; this.summaryAt = 0; void this.ensureSummary(true); }
  ensureSummary(force = false): Promise<void> {
    if (!this.roomId || !this.userId) return Promise.resolve();
    if (this.summaryRequest) return this.summaryRequest;
    if (!force && this.summary && Date.now() - this.summaryAt < 30000) return Promise.resolve();
    const revision = this.revision + this.cashRevision;
    this.summaryError = null;
    this.summaryRequest = this.finance.getCreditSummary(this.roomId).then(summary => {
      if (!Number.isSafeInteger(summary.active_count) || summary.active_count < 0 || !/^\d+$/.test(summary.total_outstanding_cents)
        || !['current_invoices_due_cents', 'future_installments_cents'].every(key => /^\d+$/.test(summary[key as keyof FinanceCreditCardSummary] as string))
        || !/^-?\d+$/.test(summary.available_cash_cents) || !/^\d{4}-\d{2}-\d{2}$/.test(summary.as_of)) throw new Error('Resumo de cartões inválido.');
      if (revision === this.revision + this.cashRevision) { this.summary = summary; this.summaryAt = Date.now(); }
    }).catch(reason => { if (revision === this.revision + this.cashRevision) this.summaryError = reason instanceof Error ? reason.message : 'Não foi possível carregar os cartões.'; })
      .finally(() => { this.summaryRequest = null; this.notify(); if (revision !== this.revision + this.cashRevision) void this.ensureSummary(true); });
    return this.summaryRequest;
  }
  ensureCards(force = false): Promise<void> {
    if (!this.roomId || !this.userId) return Promise.resolve();
    if (this.cardsRequest) return this.cardsRequest;
    if (!force && this.ready && Date.now() - this.cardsAt < 30000) return Promise.resolve();
    let revision = this.revision;
    this.cardsError = null;
    this.cardsRequest = this.finance.listCreditCards(this.roomId).then(cards => {
      cards.forEach(card => this.validateCard(card));
      if (revision === this.revision) {
        const previous = new Map(this.cards.map(card => [card.id, card]));
        const financialChange = this.ready && (cards.length !== this.cards.length || cards.some(card => {
          const old = previous.get(card.id);
          return !old || old.limit.used_limit_cents !== card.limit.used_limit_cents
            || old.credit_balance_cents !== card.credit_balance_cents || old.current_invoice_cents !== card.current_invoice_cents
            || old.has_history !== card.has_history || old.issuer_code !== card.issuer_code;
        }));
        this.cards = cards; this.cardsAccessDenied = false; this.ready = true; this.cardsAt = Date.now();
        if (financialChange) {
          // Card reads can observe a charge materialized by Programados or another session.
          // Do not lose that change by replacing the old limit before the detail comparison.
          this.revision++; revision = this.revision;
          this.invalidateAnalyticPeriods();
        }
      }
    }).catch(reason => {
      if (reason instanceof ApiError && (reason.status === 401 || reason.status === 403)) {
        // A denied read cannot leave formerly selectable cards in the warm cache.
        // Delayed materialization/confirmation responses cannot expose them again;
        // only a successful authorized list clears this guard.
        this.cardsAccessDenied = true;
        for (const card of this.cards) this.cardRevisions.set(card.id, (this.cardRevisions.get(card.id) ?? 0) + 1);
        this.cards = []; this.ready = false; this.cardsAt = 0;
        this.summary = null; this.summaryAt = 0;
        this.details.clear(); this.periods.clear(); this.sharedPeriods.clear();
        this.future.clear(); this.recurring.clear(); this.invoiceMonths.clear();
        this.invoicePages.clear(); this.invoiceDetails.clear();
        this.revision++; revision = this.revision;
        this.analyticVersion++;
      } else if (revision !== this.revision) return;
      this.cardsError = reason instanceof Error ? reason.message : 'Não foi possível carregar os cartões.';
    })
      .finally(() => { this.cardsRequest = null; this.notify(); if (revision !== this.revision) void this.ensureCards(true); });
    return this.cardsRequest;
  }
  readDetail(id: string, date: string) { return this.details.get(`${id}:${date}`) ?? { data: null, error: null }; }
  ensureDetail(id: string, date: string, force = false): Promise<void> {
    if (!this.roomId || !this.userId || !this.cards.some(card => card.id === id)) return Promise.resolve();
    const key = `${id}:${date}`;
    let entry = this.details.get(key);
    if (!entry) { entry = { data: null, error: null, fetchedAt: 0 }; this.details.set(key, entry); }
    if (entry.request) return entry.request;
    if (!force && entry.data && Date.now() - entry.fetchedAt < 30000) return Promise.resolve();
    let revision = this.cardRevisions.get(id) ?? 0; const target = entry;
    target.error = null;
    target.request = this.finance.getCreditCardDetails(id, date).then(data => {
      this.validateCard(data.card);
      if (data.card.id !== id || !/^\d+$/.test(data.current_invoice_cents)) throw new Error('Fatura inválida.');
      if (revision === (this.cardRevisions.get(id) ?? 0) && (data.materialized_card || this.cards.find(card => card.id === id)?.limit.used_limit_cents !== data.card.limit.used_limit_cents)) {
        this.acceptMaterializedCard(data.card); revision = this.cardRevisions.get(id) ?? 0;
      }
      if (revision === (this.cardRevisions.get(id) ?? 0) && data.cycle.closes_on) {
        const missing = [...this.periods].some(([period, entry]) => {
          const [from, to] = period.split(':');
          const known = new Set(entry.installments.map(row => row.installment_id));
          return data.purchases.some(row => {
            const competence = row.analytic_competence_date ?? data.cycle.closes_on.slice(0, 7) + '-01';
            return competence >= from && competence < to && !known.has(row.installment_id);
          });
        });
        if (missing) {
          // A settled purchase still represents an expense. Compare actual installment IDs,
          // not only outstanding balances, and read its analytical events through the API.
          this.revision++;
          this.invalidateAnalyticPeriods();
        }
      }
      if (revision === (this.cardRevisions.get(id) ?? 0) && this.details.get(key) === target) { target.data = data; target.fetchedAt = Date.now(); }
    }).catch(reason => { if (revision === (this.cardRevisions.get(id) ?? 0)) target.error = reason instanceof Error ? reason.message : 'Não foi possível ler esta fatura.'; })
      .finally(() => { target.request = undefined; this.notify(); if (revision !== (this.cardRevisions.get(id) ?? 0)) void this.ensureDetail(id, date, true); });
    return target.request;
  }
  acceptSaved(card: FinanceCreditCard) {
    this.validateCard(card);
    const old = this.cards.find(row => row.id === card.id);
    this.cards = old ? this.cards.map(row => row.id === card.id ? card : row) : [...this.cards, card];
    this.revision++;
    this.cardRevisions.set(card.id, (this.cardRevisions.get(card.id) ?? 0) + 1);
    if (this.summary) this.summary = { ...this.summary, active_count: this.summary.active_count + Number(card.is_active) - Number(old?.is_active ?? false) };
    this.summaryAt = 0; this.cardsError = null;
    this.cardsAt = 0;
    this.invalidateExtra(card.id);
    for (const [key, entry] of this.details) if (key.startsWith(`${card.id}:`)) {
      // Preserve valid cached content on metadata edits; cycle edits need a new invoice.
      if (old && (old.closing_day !== card.closing_day || old.due_day !== card.due_day)) entry.data = null;
      else if (entry.data) entry.data = { ...entry.data, card };
      entry.fetchedAt = 0;
    }
    this.notify(); void this.ensureSummary(true); void this.ensureCards(true);
  }
  acceptDeleted(id: string) {
    const card = this.cards.find(row => row.id === id);
    this.cards = this.cards.filter(row => row.id !== id); this.revision++;
    this.invalidateExtra(id);
    this.cardRevisions.set(id, (this.cardRevisions.get(id) ?? 0) + 1);
    if (this.summary && card?.is_active) this.summary = { ...this.summary, active_count: Math.max(0, this.summary.active_count - 1) };
    for (const key of this.details.keys()) if (key.startsWith(`${id}:`)) this.details.delete(key);
    this.notify(); void this.ensureSummary(true);
  }
  readPeriod(from: string, to: string) {
    return this.periods.get(`${from}:${to}`) ?? { installments: [], ready: false, error: null };
  }
  readSharedPeriod(from: string, to: string) {
    return this.sharedPeriods.get(`${from}:${to}`) ?? { installments: [], ready: false, error: null };
  }
  ensureSharedPeriod(from: string, to: string, force = false) { return this.ensurePeriod(from, to, force, true); }
  refreshSharedPeriods() {
    for (const [key, entry] of this.sharedPeriods) {
      entry.fetchedAt = 0;
      const [from, to] = key.split(':'); void this.ensureSharedPeriod(from, to, true);
    }
  }
  ensurePeriod(from: string, to: string, force = false, shared = false): Promise<void> {
    if (!this.roomId || !this.userId) return Promise.resolve();
    const key = `${from}:${to}`;
    const periods = shared ? this.sharedPeriods : this.periods;
    let entry = periods.get(key);
    if (!entry) { entry = { installments: [], ready: false, error: null, fetchedAt: 0 }; periods.set(key, entry); }
    if (entry.request) return entry.request;
    const civilDay = dateKeyInTimeZone(new Date().toISOString(), 'America/Manaus');
    if (!force && entry.ready && entry.fetchedDay === civilDay && Date.now() - entry.fetchedAt < 30000) return Promise.resolve();
    const target = entry; let revision = this.revision;
    target.error = null;
    target.request = (async () => {
      const rows = new Map<string, CreditAnalyticInstallment>();
      let offset = 0;
      for (;;) {
        const query = { room_id: this.roomId, from, to, limit: 200, offset };
        const page = shared ? await this.finance.listSharedCreditInstallments(query) : await this.finance.listCreditInstallments(query);
        const beforeMaterialization = this.revision;
        for (const card of page.materialized_cards) this.acceptMaterializedCard(card);
        if (revision === beforeMaterialization) revision = this.revision;
        for (const row of page.installments) {
          if ((!shared && row.owner_user_id !== this.userId) || row.competence_date < from || row.competence_date >= to
            || !Number.isSafeInteger(row.amount_cents) || (row.amount_cents <= 0 && !row.adjustment)) throw new Error('Parcelas do período inválidas.');
          rows.set(row.installment_id, row);
        }
        if (page.next_offset === null) break;
        if (!Number.isSafeInteger(page.next_offset) || page.next_offset <= offset) throw new Error('Não foi possível concluir este período.');
        offset = page.next_offset;
      }
      if (revision === this.revision) { target.installments = [...rows.values()]; target.ready = true; target.fetchedAt = Date.now(); target.fetchedDay = civilDay; }
    })().catch(reason => { if (revision === this.revision) target.error = reason instanceof Error ? reason.message : 'Compras indisponíveis.'; })
      .finally(() => { target.request = undefined; this.notify(); if (revision !== this.revision) void this.ensurePeriod(from, to, true, shared); });
    return target.request;
  }
  async loadMoreDetail(id: string, date: string) {
    const entry = this.details.get(`${id}:${date}`), offset = entry?.data?.next_offset;
    if (!entry?.data || offset == null || entry.request) return;
    const revision = this.cardRevisions.get(id) ?? 0;
    entry.error = null;
    entry.request = this.finance.getCreditCardDetails(id, date, offset).then(page => {
      this.validateCard(page.card);
      if (revision !== (this.cardRevisions.get(id) ?? 0) || page.card.id !== id) return;
      const rows = new Map([...entry.data!.purchases, ...page.purchases].map(row => [row.installment_id, row]));
      entry.data = { ...page, purchases: [...rows.values()] };
    }).catch(reason => { entry.error = reason instanceof Error ? reason.message : 'Compras indisponíveis.'; })
      .finally(() => { entry.request = undefined; this.notify(); if (revision !== (this.cardRevisions.get(id) ?? 0)) void this.ensureDetail(id, date, true); });
    await entry.request;
  }
  acceptPurchase(result: CreditPurchaseResult, projectInstallments = true) {
    const purchase = result.purchase, old = this.cards.find(card => card.id === purchase.card_id);
    if ((!old && !result.card) || purchase.owner_user_id !== this.userId) throw new Error('Compra não pertence a este cartão.');
    const card = result.card ?? { ...old!, has_history: true, limit: result.limit };
    this.validateCard(card);
    const isNew = !this.confirmedPurchases.has(purchase.id);
    this.confirmedPurchases.add(purchase.id);
    this.cards = old ? this.cards.map(row => row.id === card.id ? card : row) : [...this.cards, card];
    this.revision++;
    this.refreshSharedPeriods();
    this.cardRevisions.set(card.id, (this.cardRevisions.get(card.id) ?? 0) + 1);
    if (result.summary) this.summary = result.summary;
    else if (this.summary && isNew) this.summary = { ...this.summary,
      total_outstanding_cents: (BigInt(this.summary.total_outstanding_cents) + BigInt(purchase.total_amount_cents)).toString(),
      next_due_on: [this.summary.next_due_on, ...result.invoices.map(invoice => invoice.due_on)].filter((date): date is string => Boolean(date)).sort()[0] ?? null };
    for (const [key, entry] of this.periods) {
      const [from, to] = key.split(':');
      if (!projectInstallments) { entry.fetchedAt = 0; void this.ensurePeriod(from, to, true); continue; }
      const additions = result.installments.filter(row => (row.analytic_competence_date ?? row.competence_date) >= from && (row.analytic_competence_date ?? row.competence_date) < to)
        .map(row => ({ id: purchase.id, installment_id: row.id, card_id: purchase.card_id, owner_user_id: purchase.owner_user_id,
          title: purchase.title, category_id: purchase.category_id, purchase_date: purchase.purchase_date, competence_date: row.analytic_competence_date ?? row.competence_date,
          invoice_competence_date: row.competence_date, invoice_id: row.invoice_id,
          amount_cents: row.amount_cents, installment_number: row.installment_number, installment_count: purchase.installment_count,
          recurring_rule_id: purchase.recurring_rule_id ?? null }));
      if (additions.length) {
        entry.installments = [...entry.installments.filter(row => row.id !== purchase.id), ...additions];
        entry.fetchedAt = 0;
        void this.ensurePeriod(from, to, true);
      }
    }
    for (const [key, entry] of this.details) {
      if (!key.startsWith(`${card.id}:`)) continue;
      if (entry.data) {
        const additions = result.installments.filter(item => result.invoices.some(invoice => invoice.id === item.invoice_id
          && invoice.closes_on === entry.data!.cycle.closes_on && invoice.due_on === entry.data!.cycle.due_on));
        const unseen = additions.filter(item => !entry.data!.purchases.some(row => row.installment_id === item.id));
        const invoice = result.invoices.find(row => row.closes_on === entry.data!.cycle.closes_on && row.due_on === entry.data!.cycle.due_on) as import('../../types/domain').CreditInvoiceBalance | undefined;
        entry.data = { ...entry.data, card,
          analytic_months: [...new Set([...(entry.data.analytic_months ?? []), ...additions.map(item => item.analytic_competence_date ?? item.competence_date)])].sort(),
          ...(invoice?.due_cents != null ? { invoice } : {}),
          current_invoice_cents: invoice?.due_cents ?? (BigInt(entry.data.current_invoice_cents) + (isNew ? unseen.reduce((sum, row) => sum + BigInt(row.amount_cents), 0n) : 0n)).toString(),
          purchases: [...unseen.map(item => ({ id: purchase.id, installment_id: item.id, title: purchase.title,
            category_id: purchase.category_id, purchase_date: purchase.purchase_date, amount_cents: item.amount_cents,
            installment_number: item.installment_number, installment_count: purchase.installment_count,
            analytic_competence_date: item.analytic_competence_date ?? item.competence_date })), ...entry.data.purchases] };
      }
      entry.fetchedAt = 0;
    }
    this.summaryAt = 0;
    this.invalidateExtra(card.id);
    this.notify(); void this.ensureSummary(true);
    this.cardsAt = 0; void this.ensureCards(true);
    // Refresh only already-open details of the affected card; other cards keep their cache.
    for (const key of this.details.keys()) if (key.startsWith(`${card.id}:`)) void this.ensureDetail(card.id, key.slice(card.id.length + 1), true);
  }
  private invalidateExtra(id: string) {
    for (const map of [this.invoicePages, this.invoiceDetails]) for (const [key, entry] of map) if (key.startsWith(`${id}:`)) entry.fetchedAt = 0;
    for (const [key, entry] of this.future) if (key.startsWith(`${id}:`)) entry.fetchedAt = 0;
    for (const [key, entry] of this.invoiceMonths) if (key.startsWith(`${id}:`)) entry.fetchedAt = 0;
  }
  private acceptMaterializedCard(card: FinanceCreditCard) {
    this.validateCard(card);
    this.revision++;
    this.cards = this.cards.map(row => row.id === card.id ? card : row);
    this.cardRevisions.set(card.id, (this.cardRevisions.get(card.id) ?? 0) + 1);
    this.invalidateExtra(card.id);
    this.invalidateAnalyticPeriods();
    for (const [key, entry] of this.details) if (key.startsWith(`${card.id}:`)) { entry.fetchedAt = 0; if (entry.data) entry.data = { ...entry.data, card }; }
    void this.ensureSummary(true);
    this.cardsAt = 0; void this.ensureCards(true);
  }
  private invalidateAnalyticPeriods() {
    this.analyticVersion++;
    for (const entry of this.periods.values()) entry.fetchedAt = 0;
    for (const entry of this.sharedPeriods.values()) entry.fetchedAt = 0;
  }
  private async ensureCached<T>(map: Map<string, Cached<T>>, key: string, cardId: string, read: () => Promise<T>, force = false) {
    let entry = map.get(key);
    if (!entry) { entry = { data: null, error: null, fetchedAt: 0 }; map.set(key, entry); }
    if (entry.request) return entry.request;
    if (!force && entry.data && Date.now() - entry.fetchedAt < 30000) return;
    const target = entry; let revision = this.cardRevisions.get(cardId) ?? 0;
    target.error = null;
    target.request = read().then(data => {
      if (revision !== (this.cardRevisions.get(cardId) ?? 0)) return;
      if (data && typeof data === 'object') {
        if ('materialized_card' in data && data.materialized_card) this.acceptMaterializedCard(data.materialized_card as FinanceCreditCard);
        if ('materialized_cards' in data && Array.isArray(data.materialized_cards)) {
          for (const card of data.materialized_cards) this.acceptMaterializedCard(card as FinanceCreditCard);
        }
        // Accept the revision caused by this response; do not immediately repeat its materialization read.
        revision = this.cardRevisions.get(cardId) ?? 0;
      }
      target.data = data; target.fetchedAt = Date.now();
    })
      .catch(reason => { if (revision === (this.cardRevisions.get(cardId) ?? 0)) target.error = reason instanceof Error ? reason.message : 'Não foi possível carregar.'; })
      .finally(() => { target.request = undefined; this.notify(); if (revision !== (this.cardRevisions.get(cardId) ?? 0)) void this.ensureCached(map, key, cardId, read, true); });
    await target.request;
  }
  readFuture(id: string, date: string, offset = 0) { return this.future.get(`${id}:${date}:${offset}`) ?? { data: null, error: null }; }
  ensureFuture(id: string, date: string, offset = 0, force = false) {
    return this.ensureCached(this.future, `${id}:${date}:${offset}`, id, () => this.finance.getCreditFuture(id, date, offset), force);
  }
  readRecurring(id: string, offset = 0) { return this.recurring.get(`${id}:${offset}`) ?? { data: null, error: null }; }
  ensureRecurring(id: string, offset = 0, force = false) {
    return this.ensureCached(this.recurring, `${id}:${offset}`, id, () => this.finance.listCreditRecurring(id, offset), force);
  }
  readInvoiceMonth(id: string, from: string, offset = 0) { return this.invoiceMonths.get(`${id}:${from}:${offset}`) ?? { data: null, error: null }; }
  ensureInvoiceMonth(id: string, from: string, offset = 0, force = false) {
    const date = new Date(`${from}T12:00:00`), next = new Date(date.getFullYear(), date.getMonth() + 1, 1, 12);
    const to = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-01`;
    return this.ensureCached(this.invoiceMonths, `${id}:${from}:${offset}`, id,
      () => this.finance.listCreditInstallments({ room_id: this.roomId, card_id: id, from, to, limit: 50, offset, basis: 'invoice' }), force);
  }
  acceptRecurring(rule: CreditRecurringRule) {
    if (rule.owner_user_id !== this.userId || rule.room_id !== this.roomId) throw new Error('Recorrência inválida.');
    this.cardRevisions.set(rule.card_id, (this.cardRevisions.get(rule.card_id) ?? 0) + 1);
    for (const [key, entry] of this.recurring) if (key.startsWith(`${rule.card_id}:`)) {
      entry.fetchedAt = 0;
      if (entry.data) entry.data = { ...entry.data, rules: [...entry.data.rules.filter(row => row.id !== rule.id), rule] };
    }
    for (const [key, entry] of this.future) if (key.startsWith(`${rule.card_id}:`)) entry.fetchedAt = 0;
    this.analyticVersion++;
    this.notify();
  }
  cardVersion(id: string) { return this.cardRevisions.get(id) ?? 0; }
  readInvoices(id: string, offset = 0) { return this.invoicePages.get(`${id}:${offset}`) ?? { data: null, error: null }; }
  ensureInvoices(id: string, offset = 0, force = false) {
    return this.ensureCached(this.invoicePages, `${id}:${offset}`, id, () => this.finance.listCreditInvoices(id, offset), force);
  }
  readInvoice(cardId: string, id: string, offset = 0) { return this.invoiceDetails.get(`${cardId}:${id}:${offset}`) ?? { data: null, error: null }; }
  ensureInvoice(cardId: string, id: string, offset = 0, force = false) {
    return this.ensureCached(this.invoiceDetails, `${cardId}:${id}:${offset}`, cardId, async () => {
      const data = await this.finance.getCreditInvoice(id, offset);
      if (data.invoice.id !== id || data.invoice.card_id !== cardId || data.invoice.owner_user_id !== this.userId) {
        throw new Error('A fatura retornada não corresponde ao cartão selecionado.');
      }
      return data;
    }, force);
  }
  acceptSettlement(result: import('../../types/domain').CreditSettlementResult) {
    this.validateCard(result.card);
    const id = result.card.id;
    this.cards = this.cards.map(row => row.id === id ? result.card : row);
    this.revision++; this.cardRevisions.set(id, this.cardVersion(id) + 1);
    this.summary = result.summary; this.summaryAt = Date.now(); this.invalidateExtra(id);
    const balances = new Map([...(result.balances ?? []), ...(result.refund_invoices ?? []), ...(result.invoice ? [result.invoice] : [])].map(row => [row.id, row]));
    for (const [key, entry] of this.invoiceDetails) if (key.startsWith(`${id}:`) && entry.data) {
      const invoice = balances.get(entry.data.invoice.id);
      if (invoice) entry.data = { ...entry.data, invoice,
        available_cash_cents: result.available_cash_cents, purchases: entry.data.purchases.map(row => invoice.due_cents === '0' ? { ...row, remaining_cents: '0' } : row) };
      if (result.refund) entry.data = { ...entry.data, purchases: entry.data.purchases.map(row => row.id === result.refund!.purchase_id ? { ...row, refunded: true, remaining_cents: '0' } : row) };
    }
    for (const [key, entry] of this.details) if (key.startsWith(`${id}:`)) {
      entry.fetchedAt = 0;
      const invoice = entry.data?.invoice ? balances.get(entry.data.invoice.id) : undefined;
      if (entry.data) entry.data = { ...entry.data, card: result.card, available_cash_cents: result.available_cash_cents,
        ...(invoice ? { invoice, current_invoice_cents: invoice.due_cents } : {}),
        purchases: entry.data.purchases.map(row => row.id === result.refund?.purchase_id ? { ...row, refunded: true, remaining_cents: '0' }
          : invoice?.due_cents === '0' ? { ...row, remaining_cents: '0' } : row) };
      void this.ensureDetail(id, key.slice(id.length + 1), true);
    }
    if (result.refund) {
      this.refreshSharedPeriods();
      // Only warm periods affected by this card/refund are refreshed; other cards retain their caches.
      const month = dateKeyInTimeZone(result.refund.refunded_at, 'America/Manaus').slice(0, 7) + '-01';
      for (const [key, entry] of this.periods) {
        const [from, to] = key.split(':');
        if ((month >= from && month < to) || entry.installments.some(row => row.card_id === id && row.competence_date >= month)) {
          entry.fetchedAt = 0; void this.ensurePeriod(from, to, true);
        }
      }
    }
    this.cardsAt = 0; void this.ensureCards(true);
    this.notify();
  }
}
