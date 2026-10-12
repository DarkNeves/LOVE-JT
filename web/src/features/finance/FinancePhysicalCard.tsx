import { Wifi } from 'lucide-react';
import type { FinanceCreditCard } from '../../types/domain';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { creditIssuer, creditTextColor } from './financeCredit';
import { formatFinanceCents } from './financeMonth';

export function FinancePhysicalCard({ card, showInvoice = false }: { card: Pick<FinanceCreditCard, 'name' | 'issuer_code' | 'color_hex' | 'last4' | 'brand' | 'current_invoice_cents'>; showInvoice?: boolean }) {
  const issuer = creditIssuer(card.issuer_code), color = card.color_hex ?? issuer.color;
  const { user } = useSessionBootstrap();
  return <div className={`finance-physical-card${showInvoice ? ' has-invoice' : ''}`} style={{ backgroundColor: color, color: creditTextColor(color) }}>
    <div className="finance-physical-card__top"><strong>{issuer.name === 'Outro' && card.issuer_code !== 'other' ? card.issuer_code : issuer.name}</strong><Wifi size={20} aria-hidden="true" />
    </div>
    <div className="finance-physical-card__middle"><span className="finance-physical-card__chip" aria-hidden="true"><i /><i /><i /></span>
      <strong className="finance-physical-card__name">{card.name || 'Meu cartão'}</strong></div>
    <div className="finance-physical-card__bottom"><span>
      {showInvoice ? <span className="finance-physical-card__invoice"><span>Fatura</span><strong>{card.current_invoice_cents === undefined ? '—' : formatFinanceCents(BigInt(card.current_invoice_cents))}</strong></span> : null}
      {user?.username ? <small className="finance-physical-card__holder">{user.username}</small> : null}</span>
      {card.brand ? <small className="finance-physical-card__brand">{card.brand}</small> : <span aria-hidden="true" className="finance-physical-card__mark">JT</span>}</div>
  </div>;
}
