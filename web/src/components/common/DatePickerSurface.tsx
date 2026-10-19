import { type CSSProperties, type PropsWithChildren, type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { BottomSheet } from './BottomSheet';
import { useDialogFocus } from './useDialogFocus';

interface DatePickerSurfaceProps extends PropsWithChildren {
  isOpen: boolean;
  onClose: () => void;
  ariaLabel: string;
  anchorRef: RefObject<HTMLButtonElement | null>;
}

function DatePopover({ anchorRef, onClose, ariaLabel, children }: DatePickerSurfaceProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<CSSProperties>({ visibility: 'hidden' });
  useDialogFocus(panelRef, true, onClose);

  useLayoutEffect(() => {
    let frame = 0;
    const place = () => {
      frame = 0;
      const panel = panelRef.current;
      const anchor = anchorRef.current;
      if (!panel || !anchor) return;
      const viewport = window.visualViewport;
      const leftEdge = (viewport?.offsetLeft ?? 0) + 12;
      const topEdge = (viewport?.offsetTop ?? 0) + 12;
      const rightEdge = leftEdge + (viewport?.width ?? window.innerWidth) - 24;
      const bottomEdge = topEdge + (viewport?.height ?? window.innerHeight) - 24;
      const bounds = anchor.getBoundingClientRect();
      const width = Math.min(360, rightEdge - leftEdge);
      const height = Math.min(panel.scrollHeight, bottomEdge - topEdge);
      const left = Math.max(leftEdge, Math.min(bounds.left, rightEdge - width));
      const top = bounds.bottom + 8 + height <= bottomEdge
        ? bounds.bottom + 8
        : Math.max(topEdge, Math.min(bounds.top - height - 8, bottomEdge - height));
      const next = { top, left, width, maxHeight: bottomEdge - topEdge, visibility: 'visible' } as CSSProperties;
      setPosition(current => current.top === top && current.left === left && current.width === width && current.maxHeight === next.maxHeight ? current : next);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(place); };
    const observer = new ResizeObserver(schedule);
    if (panelRef.current) observer.observe(panelRef.current);
    place();
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    window.visualViewport?.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('scroll', schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      window.visualViewport?.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('scroll', schedule);
    };
  }, [anchorRef]);

  return createPortal(
    <div className="date-picker-popover-layer" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={panelRef} className="date-picker-popover" style={position} role="dialog" aria-modal="true" aria-label={ariaLabel} tabIndex={-1}>
        {children}
      </div>
    </div>, document.body
  );
}

/** Date/time presentation only. Values, constraints and confirmation belong to the picker. */
export function DatePickerSurface(props: DatePickerSurfaceProps) {
  const [desktop, setDesktop] = useState(() => window.matchMedia('(min-width: 768px)').matches);
  useLayoutEffect(() => {
    if (!props.isOpen) return;
    const query = window.matchMedia('(min-width: 768px)');
    const update = () => setDesktop(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [props.isOpen]);

  if (desktop) return props.isOpen ? <DatePopover {...props} /> : null;
  return <BottomSheet isOpen={props.isOpen} onClose={props.onClose} ariaLabel={props.ariaLabel}
    className="date-picker-sheet" backdropClassName="date-picker-backdrop">
    {props.children}
  </BottomSheet>;
}
