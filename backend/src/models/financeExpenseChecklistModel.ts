import supabase from '../../utils/supabase';
import { FinanceError } from '../domain/finance';
import type { CreateFinanceExpenseChecklistInput, FinanceExpenseChecklistFields, FinanceExpenseChecklistItem } from '../types/financeExpenseChecklist';
const TABLE = 'finance_expense_checklist';
const COLUMNS = 'id,owner_user_id,competence_month,title,amount_cents,status,completed_at,created_at,updated_at';

export async function list(userId: string, month: string): Promise<FinanceExpenseChecklistItem[]> {
  // PostgREST caps pages. Read every page so totals never silently omit notes.
  const rows: FinanceExpenseChecklistItem[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabase.from(TABLE).select(COLUMNS).eq('owner_user_id', userId).eq('competence_month', month)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + 499);
    if (error) throw error;
    rows.push(...(data ?? []) as FinanceExpenseChecklistItem[]);
    if (!data || data.length < 500) return rows;
  }
}
export async function create(userId: string, input: CreateFinanceExpenseChecklistInput): Promise<FinanceExpenseChecklistItem> {
  // Owner, status and audit fields come from authenticated database defaults.
  const { data, error } = await supabase.from(TABLE).insert(input).select(COLUMNS).single();
  if (!error) return data as FinanceExpenseChecklistItem;
  if (error.code !== '23505') throw error;
  // Stable client UUID makes an unchanged retry after a lost response safe.
  const existing = await supabase.from(TABLE).select(COLUMNS).eq('id', input.id).eq('owner_user_id', userId).maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data?.title === input.title && existing.data?.amount_cents === input.amount_cents && existing.data?.competence_month === input.competence_month) return existing.data as FinanceExpenseChecklistItem;
  throw new FinanceError(409, 'Essa tentativa já foi usada. Abra uma nova anotação.');
}
export async function update(userId: string, id: string, fields: Partial<FinanceExpenseChecklistFields> | { status: 'pending' | 'done' }) {
  const { data, error } = await supabase.from(TABLE).update(fields).eq('id', id).eq('owner_user_id', userId).select(COLUMNS).maybeSingle();
  if (error) throw error;
  if (!data) throw new FinanceError(404, 'Conta anotada não encontrada.');
  return data as FinanceExpenseChecklistItem;
}
export async function remove(userId: string, id: string) {
  const { error } = await supabase.from(TABLE).delete().eq('id', id).eq('owner_user_id', userId);
  if (error) throw error;
}
