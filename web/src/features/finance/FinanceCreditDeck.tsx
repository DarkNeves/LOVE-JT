import { ChevronDown } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { FinanceCreditCard } from '../../types/domain';
import { FinancePhysicalCard } from './FinancePhysicalCard';

export function FinanceCreditDeck({ cards, selectedId, onSelect, onOpen, onChoose }: {
  cards: FinanceCreditCard[]; selectedId: string; onSelect: (id: string) => void;
  onOpen: (id: string) => void; onChoose: () => void;
}) {
  const front = cards.find(card => card.id === selectedId) ?? cards[0];
  if (!front) return null;
  const order = [front, ...cards.filter(card => card.id !== front.id)];
  return <div className="finance-credit-wallet__cards">
    <div className="finance-credit-deck" role="group" aria-label="Sua carteira de cartões" data-tab-swipe-ignore
      data-count={cards.length} style={{ '--deck-backs': Math.min(cards.length - 1, 3) } as CSSProperties}>
      <div className="finance-credit-deck__space" aria-hidden="true" />
      {cards.map(card => {
        const depth = order.findIndex(row => row.id === card.id), visible = depth < 4;
        return <button type="button" key={card.id} className="finance-credit-deck__card" aria-pressed={depth === 0}
          aria-label={depth === 0 ? `Abrir detalhes de ${card.name}` : `Selecionar ${card.name}`}
          aria-hidden={!visible || undefined} tabIndex={visible ? 0 : -1} data-depth={depth} data-card-id={card.id}
          style={{ '--deck-depth': depth, zIndex: cards.length - depth, visibility: visible ? 'visible' : 'hidden' } as CSSProperties}
          onClick={() => depth === 0 ? onOpen(card.id) : onSelect(card.id)}>
          <FinancePhysicalCard card={card} />
        </button>;
      })}
    </div>
    <div className="finance-credit-deck__caption"><span>{cards.length === 1 ? 'Seu cartão' : `${cards.length} cartões na carteira`}</span>
      {cards.length > 1 ? <button type="button" onClick={onChoose} aria-label="Escolher cartão">Ver todos <ChevronDown size={16} aria-hidden="true" /></button> : null}</div>
    <p className="finance-credit-wallet__hint">Toque no cartão à frente para ver os detalhes.</p>
  </div>;
}
