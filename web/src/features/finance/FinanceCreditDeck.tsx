import { ChevronDown } from 'lucide-react';
import type { FinanceCreditCard } from '../../types/domain';
import { FinanceCreditCardStack } from './FinanceCreditCardStack';

export function FinanceCreditDeck({ cards, selectedId, onSelect, onOpen, onChoose }: {
  cards: FinanceCreditCard[]; selectedId: string; onSelect: (id: string) => void;
  onOpen: (id: string) => void; onChoose: () => void;
}) {
  const front = cards.find(card => card.id === selectedId) ?? cards[0];
  if (!front) return null;
  return <div className="finance-credit-wallet__cards">
    <FinanceCreditCardStack cards={cards} selectedId={front.id} onSelect={onSelect} onOpen={onOpen} />
    <div className="finance-credit-deck__caption"><span>{cards.length === 1 ? 'Seu cartão' : `${cards.length} cartões na carteira`}</span>
      {cards.length > 1 ? <button type="button" onClick={onChoose} aria-label="Escolher cartão">Escolher cartão <ChevronDown size={16} aria-hidden="true" /></button> : null}</div>
    <p className="finance-credit-wallet__hint">{cards.length > 1 ? 'Arraste para trocar. ' : ''}Toque no cartão à frente para ver os detalhes.</p>
  </div>;
}
