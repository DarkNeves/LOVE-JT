import type { FinanceCreditCard } from '../../types/domain';
import { FinanceCreditCardStack } from './FinanceCreditCardStack';

export function FinanceCreditMiniDeck(props: { cards: FinanceCreditCard[]; selectedId: string; onSelect: (id: string) => void; onOpen?: (id: string) => void }) {
  return <FinanceCreditCardStack {...props} preview />;
}
