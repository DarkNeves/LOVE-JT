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
    {cards.length > 1 ? <div className="finance-credit-deck__caption"><button type="button" onClick={onChoose} aria-label="Escolher cartão">Escolher cartão <ChevronDown size={16} aria-hidden="true" /></button></div> : null}
    <p className="finance-credit-wallet__hint">{cards.length > 1 ? 'Arraste para trocar. ' : ''}Toque no cartão à frente para ver os detalhes.</p>
  </div>;
}
