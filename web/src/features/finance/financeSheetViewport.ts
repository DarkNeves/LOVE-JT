import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
// Keep the unobstructed visual height, including Android resize-mode keyboards.
let unobstructedHeight = typeof window === 'undefined' ? 0 : window.visualViewport?.height ?? window.innerHeight;
let viewportWidth = typeof window === 'undefined' ? 0 : window.innerWidth;
export function financeViewportMetrics(layoutHeight: number, visualHeight: number, offsetTop: number, baseline: number, editing: boolean, safeTop = 0) {
  const height = Math.max(0, visualHeight - Math.max(40, safeTop));
  return { maxHeight: height, marginBottom: Math.max(0, layoutHeight - visualHeight - offsetTop),
    keyboardOpen: editing && baseline - visualHeight > 120 };
}
export type FinanceSheetViewportStyle = CSSProperties & {
  maxHeight: number; marginBottom: number;
  '--finance-viewport-height'?: number; '--finance-viewport-top'?: number;
  '--finance-sheet-bottom-padding'?: string; '--finance-form-min-height'?: string;
};
/** Opt-in for the transaction/category pair; other sheet consumers retain their geometry. */
export function financeSheetBackdropStyle(style: FinanceSheetViewportStyle | undefined): CSSProperties | undefined {
  if (!style || style['--finance-viewport-height'] === undefined) return undefined;
  return { top: style['--finance-viewport-top'], height: style['--finance-viewport-height'], bottom: 'auto' };
}
export function useFinanceSheetViewport(open: boolean, anchorBackdrop = false): FinanceSheetViewportStyle | undefined {
  const [style, setStyle] = useState<FinanceSheetViewportStyle>();
  useLayoutEffect(() => {
    if (!open) { setStyle(undefined); return; }
    let frame = 0;
    let keyboardVisible = false;
    const view = window.visualViewport;
    const update = () => {
      frame = 0;
      const layoutHeight = Math.max(document.documentElement.clientHeight, window.innerHeight);
      const visualHeight = view?.height ?? window.innerHeight;
      if (viewportWidth !== window.innerWidth) { viewportWidth = window.innerWidth; unobstructedHeight = layoutHeight; }
      unobstructedHeight = Math.max(unobstructedHeight, visualHeight, layoutHeight);
      const active = document.activeElement;
      const editing = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement || (active instanceof HTMLElement && active.isContentEditable);
      const safeTop = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--finance-safe-top')) || 0;
      const metrics = financeViewportMetrics(layoutHeight, visualHeight, view?.offsetTop ?? 0, unobstructedHeight, editing || keyboardVisible, safeTop);
      keyboardVisible = metrics.keyboardOpen;
      const next = { maxHeight: metrics.maxHeight, marginBottom: anchorBackdrop ? 0 : metrics.marginBottom,
        ...(anchorBackdrop ? { '--finance-viewport-height': visualHeight, '--finance-viewport-top': view?.offsetTop ?? 0 } : {}),
        height: metrics.keyboardOpen ? metrics.maxHeight : undefined,
        '--finance-sheet-bottom-padding': metrics.keyboardOpen ? '12px' : 'max(20px, calc(env(safe-area-inset-bottom) + 16px))',
        '--finance-form-min-height': metrics.keyboardOpen ? '100%' : 'auto',
      } as FinanceSheetViewportStyle;
      setStyle(current => current && Object.keys(next).every(key => current[key as keyof FinanceSheetViewportStyle] === next[key as keyof FinanceSheetViewportStyle]) ? current : next);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update(); view?.addEventListener('resize', schedule); view?.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule); document.addEventListener('focusin', schedule); document.addEventListener('focusout', schedule);
    return () => { cancelAnimationFrame(frame); view?.removeEventListener('resize', schedule); view?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule); document.removeEventListener('focusin', schedule); document.removeEventListener('focusout', schedule); };
  }, [open, anchorBackdrop]);
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (!style?.height || !(active instanceof HTMLElement)) return;
    const body = active.closest<HTMLElement>('.bottom-sheet__body');
    if (!body) return;
    const input = active.getBoundingClientRect(), bounds = body.getBoundingClientRect();
    const footer = body.querySelector<HTMLElement>('button[type=submit]');
    const availableBottom = bounds.bottom - (footer?.offsetHeight ?? 48) - 24;
    if (input.bottom > availableBottom) body.scrollTop += input.bottom - availableBottom;
    else if (input.top < bounds.top + 8) body.scrollTop -= bounds.top + 8 - input.top;
  }, [style]);
  return style;
}

/** Transaction-only alignment: measure the fixed portal, not an assumed layout viewport. */
export function useFinanceTransactionViewport(open: boolean) {
  const backdropRef = useRef<HTMLDivElement>(null);
  const [geometry, setGeometry] = useState<{ sheet: FinanceSheetViewportStyle; bottomInset: number }>();
  useLayoutEffect(() => {
    if (!open) { setGeometry(undefined); return; }
    const view = window.visualViewport;
    let frame = 0;
    let keyboardVisible = false;
    const update = () => {
      frame = 0;
      const visualHeight = view?.height ?? window.innerHeight;
      if (viewportWidth !== window.innerWidth) {
        viewportWidth = window.innerWidth;
        unobstructedHeight = Math.max(window.innerHeight, visualHeight);
      }
      const active = document.activeElement;
      const editing = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement
        || (active instanceof HTMLElement && active.isContentEditable);
      if (!editing && !keyboardVisible) unobstructedHeight = Math.max(unobstructedHeight, visualHeight);
      const safeTop = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--finance-safe-top')) || 0;
      const metrics = financeViewportMetrics(window.innerHeight, visualHeight, view?.offsetTop ?? 0,
        unobstructedHeight, editing || keyboardVisible, safeTop);
      keyboardVisible = metrics.keyboardOpen;
      // inset: 0 stays on the backdrop. Its measured bottom tells us whether this browser
      // already resized the fixed containing block or only shrank the visual viewport.
      const fixedBottom = backdropRef.current?.getBoundingClientRect().bottom ?? window.innerHeight;
      const visualBottom = (view?.offsetTop ?? 0) + visualHeight;
      const bottomInset = keyboardVisible ? Math.max(0, Math.round(fixedBottom - visualBottom)) : 0;
      const sheet = {
        maxHeight: metrics.maxHeight,
        marginBottom: 0,
        height: keyboardVisible ? metrics.maxHeight : undefined,
        '--finance-sheet-bottom-padding': keyboardVisible ? '8px' : 'max(20px, calc(env(safe-area-inset-bottom) + 16px))',
        '--finance-form-min-height': keyboardVisible ? '100%' : 'auto',
      } as FinanceSheetViewportStyle;
      setGeometry(current => current?.bottomInset === bottomInset
        && current.sheet.maxHeight === sheet.maxHeight && current.sheet.height === sheet.height
        && current.sheet['--finance-sheet-bottom-padding'] === sheet['--finance-sheet-bottom-padding']
        ? current : { sheet, bottomInset });
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    // The portal ref can mount after this parent's layout effect.
    schedule();
    view?.addEventListener('resize', schedule); view?.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule);
    document.addEventListener('focusin', schedule); document.addEventListener('focusout', schedule);
    return () => {
      cancelAnimationFrame(frame);
      view?.removeEventListener('resize', schedule); view?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      document.removeEventListener('focusin', schedule); document.removeEventListener('focusout', schedule);
    };
  }, [open]);
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (!geometry?.sheet.height || !(active instanceof HTMLElement)) return;
    const body = active.closest<HTMLElement>('.finance-transaction-sheet .bottom-sheet__body');
    if (!body) return;
    const input = active.getBoundingClientRect(), bounds = body.getBoundingClientRect();
    const footer = body.querySelector<HTMLElement>('button[type=submit]');
    const availableBottom = bounds.bottom - (footer?.offsetHeight ?? 48) - 16;
    if (input.bottom > availableBottom) body.scrollTop += input.bottom - availableBottom;
    else if (input.top < bounds.top + 8) body.scrollTop -= bounds.top + 8 - input.top;
  }, [geometry]);
  return { backdropRef, sheetStyle: geometry?.sheet,
    backdropStyle: geometry ? { paddingBottom: geometry.bottomInset } : undefined };
}
