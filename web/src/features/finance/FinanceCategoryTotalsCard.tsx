import { Grid2X2 } from 'lucide-react';
import { EmptyState } from '../../components/common/PageStatus';
import type { FinanceCategory, FinanceTransaction } from '../../types/domain';
import { HomeSection } from '../home/HomeSection';
import { financeCategoryIcon } from './financeCategoryIcons';
import { financeCategoryTotals, formatFinanceCents } from './financeMonth';

export function FinanceCategoryTotalsCard({ transactions, categories, ready }: {
  transactions: readonly FinanceTransaction[]; categories: ReadonlyMap<string, FinanceCategory>; ready: boolean;
}) {
  const groups = financeCategoryTotals(transactions);
  return (
    <HomeSection title="Gastos por categoria" icon={Grid2X2} naturalHeight>
      {groups.length ? (
        <ul className="finance-category-totals">
          {groups.map(group => {
            const category = group.categoryId ? categories.get(group.categoryId) : undefined;
            const Icon = financeCategoryIcon(category);
            const name = category?.name ?? 'Sem categoria';
            return (
              <li key={group.categoryId ?? 'uncategorized'}>
                <div><Icon size={18} aria-hidden="true" /><strong>{name}</strong><span>{formatFinanceCents(group.amount)}</span></div>
                <div className="finance-category-totals__share">
                  <span className="finance-category-totals__track" role="progressbar" aria-label={`Participação de ${name}`}
                    aria-valuemin={0} aria-valuemax={100} aria-valuenow={group.percent}>
                    <i style={{ width: `${group.percent}%` }} />
                  </span>
                  <small>{group.percent.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</small>
                </div>
              </li>
            );
          })}
        </ul>
      ) : ready ? <EmptyState compact icon={Grid2X2} title="Nenhuma despesa neste mês" description="As despesas confirmadas aparecerão aqui por categoria." /> : null}
    </HomeSection>
  );
}
