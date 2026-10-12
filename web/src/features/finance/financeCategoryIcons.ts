import { BookOpen, BriefcaseBusiness, Car, CircleEllipsis, Gift, HeartPulse, House, PawPrint,
  Plane, Popcorn, RotateCcw, ShoppingBag, Tag, Utensils, Wallet, Repeat, type LucideIcon } from 'lucide-react';
import type { FinanceCategory } from '../../types/domain';

// Presentation metadata only. Category options/IDs always come from the backend.
const ICONS: Readonly<Record<string, LucideIcon>> = {
  housing: House, food: Utensils, transport: Car, uber: Car, health: HeartPulse, leisure: Popcorn,
  shopping: ShoppingBag, subscriptions: Repeat, education: BookOpen, pets: PawPrint,
  gifts: Gift, gift_income: Gift, travel: Plane, salary: BriefcaseBusiness, extra_income: Wallet,
  sale: Tag, refund: RotateCcw, other: CircleEllipsis,
};
const CODES: Readonly<Record<string, string>> = {
  moradia: 'housing', alimentacao: 'food', transporte: 'transport', uber: 'uber', saude: 'health', lazer: 'leisure',
  compras: 'shopping', assinaturas: 'subscriptions', educacao: 'education', pets: 'pets', presentes: 'gifts',
  presente: 'gifts', viagem: 'travel', salario: 'salary', 'renda extra': 'extra_income', venda: 'sale',
  reembolso: 'refund', outros: 'other',
};
export function financeCategoryIcon(category?: Pick<FinanceCategory, 'code' | 'name'> | null): LucideIcon {
  const name = category?.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim() ?? '';
  return ICONS[category?.code ?? ''] ?? ICONS[CODES[name]] ?? CircleEllipsis;
}
