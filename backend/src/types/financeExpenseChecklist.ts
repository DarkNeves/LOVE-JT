export interface FinanceExpenseChecklistItem {
  id: string;
  owner_user_id: string;
  competence_month: string;
  title: string;
  amount_cents: number;
  status: 'pending' | 'done';
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}
export interface FinanceExpenseChecklistFields { title: string; amount_cents: number }
export interface CreateFinanceExpenseChecklistInput extends FinanceExpenseChecklistFields { id: string; competence_month: string }
