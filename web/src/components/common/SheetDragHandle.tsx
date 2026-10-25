import { useEffect, useRef, type PointerEvent, type RefObject } from 'react';
import { dialogStackVersion, isTopDialog } from './useDialogFocus';

/** Handle-only gesture; individual translate composes with each surface's exit transform. */
export function SheetDragHandle({ panelRef, openRef, onClose, disabled = false }: {
  panelRef: RefObject<HTMLElement | null>; openRef: RefObject<boolean>;
  onClose: () => void; disabled?: boolean;
}) {
  const gesture = useRef<{
    id: number; x: number; y: number; height: number; offset: number; stackVersion: number;
    lastY: number; lastAt: number; velocity: number; backdrop: HTMLElement | null;
    background: string; inlineBackground: string; inlineTranslate: string; panel: HTMLElement;
  } | null>(null);
  const pose = useRef<NonNullable<typeof gesture.current> | null>(null);
  const handleRef = useRef<HTMLButtonElement>(null);
  const animations = useRef<Animation[]>([]);
  const suppressClick = useRef(false);
  const frame = useRef(0);
  const latest = useRef({ onClose, disabled });
  latest.current = { onClose, disabled };

  const reset = (contact: NonNullable<typeof gesture.current>, animate: boolean) => {
    const panel = contact.panel, backdrop = contact.backdrop;
    const background = backdrop?.style.backgroundColor;
    panel.style.translate = contact.inlineTranslate;
    if (backdrop) backdrop.style.backgroundColor = contact.inlineBackground;
    if (pose.current === contact) pose.current = null;
    if (!animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    animations.current.push(panel.animate([
      { translate: `0 ${contact.offset}px` }, { translate: contact.inlineTranslate || '0 0' },
    ], { duration: 220, easing: 'cubic-bezier(.22, 1, .36, 1)' }));
    if (backdrop && background) animations.current.push(backdrop.animate([
      { backgroundColor: background }, { backgroundColor: contact.background },
    ], { duration: 220, easing: 'ease-out' }));
  };

  useEffect(() => () => {
    cancelAnimationFrame(frame.current);
    animations.current.forEach(animation => animation.cancel());
    if (pose.current) reset(pose.current, false);
  }, []);
  useEffect(() => {
    const contact = gesture.current;
    if (!disabled || !contact) return;
    gesture.current = null;
    suppressClick.current = true;
    if (handleRef.current?.hasPointerCapture(contact.id)) handleRef.current.releasePointerCapture(contact.id);
    reset(contact, true);
  }, [disabled]);

  const down = (event: PointerEvent<HTMLButtonElement>) => {
    const panel = panelRef.current;
    if (event.pointerType === 'mouse') suppressClick.current = false;
    if (latest.current.disabled || !openRef.current || !panel || !isTopDialog(panel)
      || panel.closest('[inert]') || !event.isPrimary || event.button !== 0 || event.pointerType === 'mouse') return;
    animations.current.forEach(animation => animation.cancel());
    animations.current = [];
    cancelAnimationFrame(frame.current);
    if (pose.current) reset(pose.current, false);
    suppressClick.current = false;
    const wrapper = panel.closest<HTMLElement>('.bottom-sheet-backdrop');
    const backdrop = wrapper?.querySelector<HTMLElement>('.bottom-sheet__scrim') ?? wrapper;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY,
      height: panel.getBoundingClientRect().height, offset: 0, stackVersion: dialogStackVersion(),
      lastY: event.clientY, lastAt: performance.now(), velocity: 0, panel, backdrop,
      background: backdrop ? getComputedStyle(backdrop).backgroundColor : '',
      inlineBackground: backdrop?.style.backgroundColor ?? '', inlineTranslate: panel.style.translate };
    pose.current = gesture.current;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLButtonElement>) => {
    const contact = gesture.current;
    if (!contact || contact.id !== event.pointerId) return;
    if (contact.stackVersion !== dialogStackVersion()) {
      contact.stackVersion = dialogStackVersion();
      if (!isTopDialog(contact.panel)) { gesture.current = null; suppressClick.current = true; reset(contact, true); return; }
    }
    if (latest.current.disabled) { gesture.current = null; reset(contact, true); return; }
    event.preventDefault();
    const now = performance.now(), elapsed = now - contact.lastAt;
    if (elapsed > 0) contact.velocity = (event.clientY - contact.lastY) / elapsed;
    contact.lastY = event.clientY; contact.lastAt = now;
    contact.offset = Math.min(contact.height, Math.max(0, event.clientY - contact.y));
    if (Math.hypot(event.clientX - contact.x, event.clientY - contact.y) > 6) suppressClick.current = true;
    contact.panel.style.translate = `0 ${contact.offset}px`;
    if (contact.backdrop) contact.backdrop.style.backgroundColor =
      `color-mix(in srgb, ${contact.background} ${Math.max(.45, 1 - contact.offset / Math.max(1, contact.height)) * 100}%, transparent)`;
  };
  const finish = (event: PointerEvent<HTMLButtonElement>, cancelled = false) => {
    const contact = gesture.current;
    if (!contact || contact.id !== event.pointerId) return;
    gesture.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    const velocity = performance.now() - contact.lastAt < 120 ? contact.velocity : 0;
    const threshold = Math.min(144, Math.max(56, contact.height * .22));
    const dismiss = !cancelled && !latest.current.disabled && openRef.current && isTopDialog(contact.panel)
      && (contact.offset >= threshold || (contact.offset >= 24 && velocity > .65));
    if (!dismiss) { reset(contact, true); return; }
    suppressClick.current = true;
    latest.current.onClose();
    // A guarded/confirmation close can leave the sheet open. Return it to its pose.
    // If accepted, the existing presence/CSS exit retains ownership of dismissal.
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      if (openRef.current) reset(contact, true);
    });
  };
  return <button ref={handleRef} type="button" className="bottom-sheet__drag-handle" aria-label="Fechar painel; arraste para baixo"
    disabled={disabled} onPointerDown={down} onPointerMove={move} onPointerUp={event => finish(event)}
    onPointerCancel={event => finish(event, true)} onLostPointerCapture={event => finish(event, true)}
    onClick={event => {
      if (event.detail && suppressClick.current) { event.preventDefault(); return; }
      if (!latest.current.disabled && openRef.current && panelRef.current && isTopDialog(panelRef.current)) latest.current.onClose();
    }}><span aria-hidden="true" /></button>;
}
