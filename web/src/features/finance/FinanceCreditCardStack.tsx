import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { FinanceCreditCard } from '../../types/domain';
import { FinancePhysicalCard } from './FinancePhysicalCard';

type Motion = { from: string; to: string; phase: 'dragging' | 'settling' };
type Gesture = { id: number; x: number; y: number; width: number; offset: number; from: string; axis: 'x' | 'y' | null };
const SNAP_MS = 220;

/** Shared presentation/gesture only: selection uses the cards already in memory. */
export function FinanceCreditCardStack({ cards, selectedId, onSelect, onOpen, preview = false }: {
  cards: FinanceCreditCard[]; selectedId: string; onSelect: (id: string) => void;
  onOpen?: (id: string) => void; preview?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null), gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(false), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [motion, setMotion] = useState<Motion | null>(null);
  const selected = cards.find(card => card.id === selectedId) ?? cards[0];
  const front = cards.find(card => card.id === motion?.from) ?? selected;
  const prefix = preview ? 'finance-credit-mini-deck' : 'finance-credit-deck';
  const index = cards.findIndex(card => card.id === front?.id);
  const cycle = [...cards.slice(index), ...cards.slice(0, index)];
  const order = motion ? [front, cards.find(card => card.id === motion.to), ...cycle.filter(card => card.id !== front?.id && card.id !== motion.to)] : cycle;
  const neighbor = (from: string, direction: number) => cards[(cards.findIndex(card => card.id === from) + direction + cards.length) % cards.length];
  const position = (offset: number, progress: number, width: number) => {
    root.current?.style.setProperty('--stack-drag-x', `${offset}px`);
    root.current?.style.setProperty('--stack-drag-rotation', `${Math.max(-3, Math.min(3, offset / width * 3))}deg`);
    root.current?.style.setProperty('--stack-drag-progress', String(progress));
  };
  useLayoutEffect(() => {
    if (motion) { root.current?.classList.remove('is-aligned'); return; }
    // The incoming card has already reached the front during the 220ms snap.
    // Align the covered layers without starting a second return animation.
    root.current?.classList.add('is-aligned'); position(0, 0, 1);
    root.current?.getBoundingClientRect();
    const frame = requestAnimationFrame(() => root.current?.classList.remove('is-aligned'));
    return () => cancelAnimationFrame(frame);
  }, [motion]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0 || motion?.phase === 'settling') return;
    suppressClick.current = false;
    if (cards.length < 2 || !selected) return;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY,
      width: event.currentTarget.clientWidth, offset: 0, from: selected.id, axis: null };
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const contact = gesture.current;
    if (!contact || contact.id !== event.pointerId) return;
    const dx = event.clientX - contact.x, dy = event.clientY - contact.y;
    // Same axis distinction as the Home carousel; capture only a horizontal drag.
    if (!contact.axis && Math.hypot(dx, dy) >= 8) contact.axis = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : 'y';
    if (contact.axis === 'y') { suppressClick.current = true; gesture.current = null; return; }
    if (contact.axis !== 'x') return;
    event.preventDefault();
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
    contact.offset = Math.max(-contact.width, Math.min(contact.width, dx));
    suppressClick.current = true;
    const to = neighbor(contact.from, dx < 0 ? 1 : -1).id;
    if (motion?.to !== to || motion.phase !== 'dragging') setMotion({ from: contact.from, to, phase: 'dragging' });
    position(contact.offset, Math.min(1, Math.abs(dx) / (contact.width * .65)), contact.width);
  };
  const finish = (event: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const contact = gesture.current;
    if (!contact || contact.id !== event.pointerId) return;
    gesture.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (contact.axis !== 'x') return;
    const to = neighbor(contact.from, contact.offset < 0 ? 1 : -1).id;
    const commit = !cancelled && Math.abs(contact.offset) >= Math.min(104, Math.max(56, contact.width * .24));
    setMotion({ from: contact.from, to, phase: 'settling' });
    position(commit ? Math.sign(contact.offset) * contact.width : 0, commit ? 1 : 0, contact.width);
    if (commit) onSelect(to);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setMotion(null);
    else timer.current = setTimeout(() => { timer.current = null; setMotion(null); }, SNAP_MS);
  };
  if (!front) return null;
  return <div ref={root} className={`finance-credit-card-stack ${prefix}`} role="group"
    aria-label={preview ? 'Prévia dos cartões' : 'Sua carteira de cartões'}
    aria-description="Arraste para a esquerda ou direita, ou use as setas do teclado, para trocar de cartão."
    data-tab-swipe-ignore data-count={cards.length} data-motion={motion?.phase}
    style={{ '--stack-backs': Math.min(cards.length - 1, 2) } as CSSProperties}
    onPointerDown={down} onPointerMove={move} onPointerUp={event => finish(event)}
    onPointerCancel={event => finish(event, true)}
    onLostPointerCapture={event => { if (event.target === event.currentTarget) finish(event, true); }}
    onDragStart={event => event.preventDefault()}
    onClickCapture={event => { if (motion || (event.detail && suppressClick.current)) { event.preventDefault(); event.stopPropagation(); } }}
    onKeyDown={event => {
      if (cards.length < 2 || motion || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
      event.preventDefault(); event.stopPropagation();
      const to = neighbor(front.id, event.key === 'ArrowLeft' ? 1 : -1).id;
      onSelect(to);
      requestAnimationFrame(() => root.current?.querySelector<HTMLButtonElement>(`[data-card-id="${CSS.escape(to)}"]`)?.focus({ preventScroll: true }));
    }}>
    <div className={`${prefix}__space finance-credit-card-stack__space`} aria-hidden="true" />
    {cards.map(card => {
      const depth = order.findIndex(row => row?.id === card.id), visible = depth < 3;
      return <button type="button" key={card.id} className={`${prefix}__card finance-credit-card-stack__card`}
        aria-pressed={card.id === selected?.id} aria-label={!preview && depth === 0 ? `Abrir detalhes de ${card.name}` : `Selecionar ${card.name}`}
        aria-hidden={!visible || undefined} tabIndex={visible ? 0 : -1} data-depth={depth} data-card-id={card.id}
        data-drag-front={motion && depth === 0 || undefined} data-drag-target={motion && depth === 1 || undefined}
        style={{ '--stack-depth': depth, zIndex: cards.length - depth, visibility: visible ? 'visible' : 'hidden' } as CSSProperties}
        onClick={() => { if (depth === 0 && onOpen) onOpen(card.id); else onSelect(card.id); }}>
        <FinancePhysicalCard card={card} />
      </button>;
    })}
  </div>;
}
