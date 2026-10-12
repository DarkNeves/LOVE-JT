import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { FinanceCreditCard } from '../../types/domain';
import { FinancePhysicalCard } from './FinancePhysicalCard';

type Motion = { from: string; to: string; phase: 'dragging' | 'settling'; committed?: boolean };
type Gesture = { id: number; x: number; y: number; width: number; offset: number; from: string; axis: 'x' | 'y' | null };
const SNAP_MS = 260;

/** Shared presentation/gesture only: selection uses the cards already in memory. */
export function FinanceCreditCardStack({ cards, selectedId, onSelect, onOpen, preview = false }: {
  cards: FinanceCreditCard[]; selectedId: string; onSelect: (id: string) => void;
  onOpen?: (id: string) => void; preview?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null), gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(false), animation = useRef<Animation | null>(null), mounted = useRef(true);
  const [motion, setMotion] = useState<Motion | null>(null);
  const selected = cards.find(card => card.id === selectedId) ?? cards[0];
  const front = cards.find(card => card.id === motion?.from) ?? selected;
  const prefix = preview ? 'finance-credit-mini-deck' : 'finance-credit-deck';
  const index = cards.findIndex(card => card.id === front?.id);
  const cycle = [...cards.slice(index), ...cards.slice(0, index)];
  const order = motion ? [front, cards.find(card => card.id === motion.to), ...cycle.filter(card => card.id !== front?.id && card.id !== motion.to)] : cycle;
  const targetIndex = cards.findIndex(card => card.id === motion?.to);
  const targetCycle = [...cards.slice(targetIndex), ...cards.slice(0, targetIndex)];
  const neighbor = (from: string, direction: number) => cards[(cards.findIndex(card => card.id === from) + direction + cards.length) % cards.length];
  const position = (offset: number, progress: number, width: number) => {
    root.current?.style.setProperty('--stack-drag-x', `${offset}px`);
    root.current?.style.setProperty('--stack-drag-rotation', `${Math.max(-3, Math.min(3, offset / width * 3))}deg`);
    root.current?.style.setProperty('--stack-drag-progress', String(progress));
  };
  useLayoutEffect(() => {
    if (motion) { root.current?.classList.remove('is-aligned'); return; }
    // The outgoing card has already returned behind the stack. Reveal the identical CSS pose.
    root.current?.classList.add('is-aligned'); position(0, 0, 1);
    animation.current?.cancel(); animation.current = null;
    const frame = requestAnimationFrame(() => root.current?.classList.remove('is-aligned'));
    return () => cancelAnimationFrame(frame);
  }, [motion]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; animation.current?.cancel(); }; }, []);

  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0 || motion?.phase === 'settling') return;
    suppressClick.current = false;
    if (!selected) return;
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
    suppressClick.current = true;
    if (cards.length < 2) return;
    event.preventDefault();
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
    contact.offset = Math.max(-contact.width, Math.min(contact.width, dx));
    const to = neighbor(contact.from, dx < 0 ? 1 : -1).id;
    if (motion?.to !== to || motion.phase !== 'dragging') setMotion({ from: contact.from, to, phase: 'dragging' });
    position(contact.offset, Math.min(1, Math.abs(dx) / (contact.width * .65)), contact.width);
  };
  const finish = (event: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const contact = gesture.current;
    if (!contact || contact.id !== event.pointerId) return;
    gesture.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (contact.axis !== 'x' || cards.length < 2) return;
    const to = neighbor(contact.from, contact.offset < 0 ? 1 : -1).id;
    const commit = !cancelled && Math.abs(contact.offset) >= Math.min(104, Math.max(56, contact.width * .24));
    const element = root.current?.querySelector<HTMLButtonElement>(`[data-card-id="${CSS.escape(contact.from)}"]`);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || !element) {
      if (commit) onSelect(to);
      setMotion(null); return;
    }
    const start = getComputedStyle(element).transform;
    const peek = Number.parseFloat(getComputedStyle(event.currentTarget).getPropertyValue('--stack-peek'));
    const nextIndex = cards.findIndex(card => card.id === to);
    const nextOrder = [...cards.slice(nextIndex), ...cards.slice(0, nextIndex)];
    const depth = Math.min(2, nextOrder.findIndex(card => card.id === contact.from));
    const behind = cards.length - nextOrder.findIndex(card => card.id === contact.from);
    const peak = Math.sign(contact.offset) * Math.max(Math.abs(contact.offset), contact.width * .28);
    setMotion({ from: contact.from, to, phase: 'settling', committed: commit });
    // One bounded style read at release. The drag itself only writes transform variables.
    const frames = commit ? [
      { transform: start, zIndex: String(cards.length + 2), offset: 0 },
      { transform: `translate3d(${peak}px, -12px, 0) scale(.98)`, zIndex: String(cards.length + 2), offset: .38 },
      { transform: `translate3d(${peak}px, -12px, 0) scale(.98)`, zIndex: String(behind), offset: .42 },
      { transform: `translate3d(0, ${-depth * peek}px, 0) scale(${1 - depth * .025})`, zIndex: String(behind), offset: 1 },
    ] : [{ transform: start }, { transform: 'translate3d(0, 0, 0) scale(1)' }];
    const running = element.animate(frames, { duration: SNAP_MS, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'forwards' });
    animation.current = running;
    position(0, commit ? 1 : 0, contact.width);
    if (commit) onSelect(to);
    void running.finished.then(() => { if (mounted.current && animation.current === running) setMotion(null); }).catch(() => {});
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
      const depth = order.findIndex(row => row?.id === card.id);
      const nextDepth = targetCycle.findIndex(row => row.id === card.id);
      const visible = motion?.committed ? nextDepth < 3 || card.id === motion.from : depth < 3;
      const movingDepth = motion?.committed && card.id !== motion.from && card.id !== motion.to ? nextDepth : depth;
      return <button type="button" key={card.id} className={`${prefix}__card finance-credit-card-stack__card`}
        aria-pressed={card.id === selected?.id} aria-label={depth === 0 && onOpen ? `Abrir detalhes de ${card.name}` : `Cartão atrás: ${card.name}`}
        aria-hidden={!visible || undefined} aria-disabled={depth !== 0 || Boolean(motion) || undefined} tabIndex={depth === 0 ? 0 : -1} data-depth={depth} data-card-id={card.id}
        data-drag-front={motion && depth === 0 || undefined} data-drag-target={motion && depth === 1 || undefined}
        style={{ '--stack-depth': movingDepth, zIndex: motion?.committed && card.id !== motion.from ? cards.length - nextDepth : cards.length - depth,
          visibility: visible ? 'visible' : 'hidden' } as CSSProperties}
        onClick={event => { if (depth === 0 && !motion && (!event.detail || !suppressClick.current)) onOpen?.(card.id); }}>
        <FinancePhysicalCard card={card} showInvoice />
      </button>;
    })}
  </div>;
}
