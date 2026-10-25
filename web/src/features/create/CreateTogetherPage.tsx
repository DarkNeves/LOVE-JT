import { CalendarPlus, Camera, Heart, ImagePlus, NotebookPen, Send, Wallet, X } from 'lucide-react';
import { useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { PageHeader } from '../../components/common/PageHeader';
import { useDialogFocus } from '../../components/common/useDialogFocus';
import { SheetDragHandle } from '../../components/common/SheetDragHandle';
import { PageTransition, TapCard } from '../../components/motion/LoveMotion';
import type { CalendarEvent, FinanceFixedOccurrence, FinanceTransaction } from '../../types/domain';
import { readSessionData, writeSessionData } from '../../utils/sessionDataCache';
import { AGENDA_EVENT_QUERY_LIMIT, agendaEventCacheKey, createAgendaPrimaryDataWindow } from '../agenda/agendaData';
import { EventComposerModal } from '../agenda/EventComposerModal';
import { useAgendaReminders } from '../agenda/useAgendaReminders';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { FinanceTransactionSheet } from '../finance/FinanceTransactionSheet';
import { openFinanceComposer } from '../finance/openFinanceComposer';
import { useFinanceCategories } from '../finance/useFinanceCategories';
import { useFinanceCreditCards } from '../finance/useFinanceCreditCards';
import { isIOSDevice } from '../../utils/device';

export type QuickCreateAction = 'memory' | 'agenda' | 'note' | 'finance';
export type QuickFinanceResult = { financeCreated: FinanceTransaction } | { financeFixedCreated: FinanceFixedOccurrence };

const cards: ReadonlyArray<{
  id: QuickCreateAction;
  title: string;
  description: string;
  icon: typeof ImagePlus;
  to?: string;
  accent: 'featured' | 'plain' | 'blush';
}> = [
  {
    id: 'memory',
    title: 'Criar uma memória',
    description: 'Guarde uma foto e a história por trás dela.',
    icon: ImagePlus,
    to: '/app/memories/new',
    accent: 'featured'
  },
  {
    id: 'agenda',
    title: 'Planejar um momento juntos',
    description: 'Marque uma data para o próximo capítulo de vocês.',
    icon: CalendarPlus,
    to: undefined,
    accent: 'plain'
  },
  {
    id: 'note',
    title: 'Atualizar nosso recado',
    description: 'Deixe uma mensagem para seu amor encontrar.',
    icon: NotebookPen,
    to: '/app/note',
    accent: 'blush'
  },
  {
    id: 'finance',
    title: 'Lançar gasto ou entrada',
    description: 'Registre uma saída ou entrada nas finanças.',
    icon: Wallet,
    accent: 'plain'
  }
] as const;

function CreateActionsIllustration() {
  return (
    <div className="create-actions-illustration" aria-hidden="true">
      <span className="create-actions-illustration__photo"><ImagePlus /></span>
      <span className="create-actions-illustration__phone">
        <i />
        <span><Camera /><Heart fill="currentColor" /></span>
      </span>
      <span className="create-actions-illustration__send"><Send fill="currentColor" /></span>
      <span className="create-actions-illustration__trail"><i /><i /><i /></span>
    </div>
  );
}

interface QuickCreateSheetProps {
  covered?: boolean;
  isOpen: boolean;
  isClosing: boolean;
  financeHandoff?: boolean;
  onClose: () => void;
  onExitComplete: () => void;
  onAction: (action: QuickCreateAction) => void;
  onFinanceSaved?: (result: QuickFinanceResult) => void;
}

export function QuickCreateSheet({
  isOpen,
  isClosing,
  financeHandoff = false,
  covered = false,
  onClose,
  onExitComplete,
  onAction
}: QuickCreateSheetProps) {
  const { room, userId } = useSessionBootstrap();
  // Prepare cached data during exit without mounting the finance composer here.
  useFinanceCategories(room?.room_id ?? '', userId ?? '', isOpen && isClosing && financeHandoff);
  const sheetRef = useRef<HTMLElement>(null);
  const openRef = useRef(isOpen);
  openRef.current = isOpen && !isClosing && !covered;
  const reduceMotion = useReducedMotion();
  const requestClose = () => {
    if (!isClosing) onClose();
  };
  // Keep focus ownership and the existing scroll lock until the exit finishes.
  useDialogFocus(sheetRef, isOpen && !covered, requestClose, false);

  useEffect(() => {
    if (!isOpen || !isClosing) return;
    if (reduceMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onExitComplete();
      return;
    }
    // animationend owns normal completion; one fallback covers interrupted CSS.
    const timer = window.setTimeout(onExitComplete, financeHandoff ? 200 : 440);
    return () => window.clearTimeout(timer);
  }, [financeHandoff, isClosing, isOpen, onExitComplete, reduceMotion]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className={`bottom-sheet-backdrop quick-create-backdrop${isClosing ? ' is-closing' : ''}${financeHandoff ? ' is-finance-handoff' : ''}`}
      aria-hidden={covered ? true : undefined}
      inert={covered ? true : undefined}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <section
        ref={sheetRef}
        className={`bottom-sheet bottom-sheet--handle-drag quick-create-sheet${isIOSDevice() ? ' quick-create-sheet--ios' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Criar juntos"
        aria-busy={isClosing}
        tabIndex={-1}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget && event.animationName === 'quick-create-sheet-exit' && isClosing) onExitComplete();
        }}
      >
        <SheetDragHandle panelRef={sheetRef} openRef={openRef} onClose={requestClose} disabled={covered || isClosing} />
        <header className="quick-create-sheet__header">
          <div>
            <span className="eyebrow">CRIAR JUNTOS</span>
            <h2>Crie algo especial</h2>
          </div>
          <button type="button" disabled={isClosing} onClick={requestClose} aria-label="Fechar ações de criação">
            <X size={19} />
          </button>
        </header>
        <section className="create-actions-block quick-create-sheet__actions" aria-label="Ações rápidas">
          <CreateActionsIllustration />
          <div className="create-card-list">
            {cards.map(({ id, title, description, icon: Icon, accent }) => (
              <TapCard key={id} className={`create-action-card create-action-card--${accent}`}>
                <button type="button" disabled={isClosing || (id === 'finance' && (!room?.room_id || !userId))}
                  onClick={() => onAction(id)}>
                  <span className="create-action-card__icon"><Icon /></span>
                  <span><strong>{title}</strong><small>{description}</small></span>
                </button>
              </TapCard>
            ))}
          </div>
        </section>
      </section>
    </div>,
    document.body
  );
}

export function CreateTogetherPage() {
  const navigate = useNavigate();
  const { room, userId, partner } = useSessionBootstrap();
  const credit = useFinanceCreditCards(room?.room_id ?? '', userId ?? '', false);
  const [searchParams] = useSearchParams();
  const [isComposerOpen, setIsComposerOpen] = useState(searchParams.get('event') === '1');
  const [financeOpen, setFinanceOpen] = useState(false);
  const reminders = useAgendaReminders();

  return (
    <PageTransition>
      <div className="app-page create-page">
        <PageHeader
          eyebrow="CRIAR JUNTOS"
          title="Crie algo especial"
          description="Um gesto pequeno também pode virar uma lembrança enorme."
          action={<span className="page-header-heart" aria-hidden="true"><Heart fill="currentColor" /></span>}
        />

        <section className="create-actions-block" aria-label="Ações rápidas">
          <CreateActionsIllustration />
          <div className="create-card-list">
            {cards.map(({ id, title, description, icon: Icon, to, accent }) => (
              <TapCard key={id} className={`create-action-card create-action-card--${accent}`}>
                {to ? (
                  <Link to={to}>
                    <span className="create-action-card__icon"><Icon /></span>
                    <span><strong>{title}</strong><small>{description}</small></span>
                  </Link>
                ) : (
                  <button type="button" disabled={id === 'finance' && (!room?.room_id || !userId)}
                    onClick={() => id === 'finance' ? openFinanceComposer(() => setFinanceOpen(true)) : setIsComposerOpen(true)}>
                    <span className="create-action-card__icon"><Icon /></span>
                    <span><strong>{title}</strong><small>{description}</small></span>
                  </button>
                )}
              </TapCard>
            ))}
          </div>
        </section>

        {room?.room_id && userId ? <FinanceTransactionSheet key={`${userId}:${room.room_id}`} isOpen={financeOpen}
          roomId={room.room_id} userId={userId} onClose={() => setFinanceOpen(false)}
          partnerId={partner?.user_id ?? ''} allowCredit creditStore={credit.store}
          onCreditSaved={result => { setFinanceOpen(false); navigate('/app/finance', { state: { financeCreditCreated: result } }); }}
          onIntegratedCreditSaved={saved => { setFinanceOpen(false); navigate('/app/finance', { state: 'occurrence' in saved ? { financeFixedCreated: saved.occurrence } : { financeCreditCreated: saved.result, financeCreated: saved.transaction ?? undefined } }); }}
          onSaved={row => { setFinanceOpen(false); navigate('/app/finance', { state: { financeCreated: row } }); }}
          onFixedSaved={row => { setFinanceOpen(false); navigate('/app/finance', { state: { financeFixedCreated: row } }); }} /> : null}

        <EventComposerModal
          isOpen={isComposerOpen}
          reminders={reminders}
          onClose={() => setIsComposerOpen(false)}
          onSaved={(created) => {
            if (room?.room_id && userId) {
              const addEvent = (key: string, limit: number) => {
                const cached = readSessionData<CalendarEvent[]>(key);
                if (!cached.hit) return;
                const next = [...cached.value.filter((event) => event.id !== created.id), created]
                  .sort((left, right) => new Date(left.start_time).getTime() - new Date(right.start_time).getTime())
                  .slice(0, limit);
                writeSessionData(key, next);
              };
              addEvent(
                agendaEventCacheKey(room.room_id, userId, createAgendaPrimaryDataWindow().key),
                AGENDA_EVENT_QUERY_LIMIT
              );
            }
            navigate('/app/agenda');
          }}
        />
      </div>
    </PageTransition>
  );
}
