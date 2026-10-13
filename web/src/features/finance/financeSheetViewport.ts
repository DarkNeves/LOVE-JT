import { useLayoutEffect, useState, type CSSProperties } from 'react';
// Keep the unobstructed visual height, including Android resize-mode keyboards.
let unobstructedHeight = typeof window === 'undefined' ? 0 : window.visualViewport?.height ?? window.innerHeight;
let viewportWidth = typeof window === 'undefined' ? 0 : window.innerWidth;
export function financeViewportMetrics(layoutHeight: number, visualHeight: number, offsetTop: number, baseline: number, editing: boolean, safeTop = 0) {
  const height = Math.max(0, visualHeight - Math.max(40, safeTop));
  return { maxHeight: height, marginBottom: Math.max(0, layoutHeight - visualHeight - offsetTop),
    keyboardOpen: editing && baseline - visualHeight > 120 };
}
export type FinanceSheetViewportStyle = CSSProperties & { maxHeight: number; marginBottom: number };
export function useFinanceSheetViewport(open: boolean): FinanceSheetViewportStyle | undefined {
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
      setStyle({ maxHeight: metrics.maxHeight, marginBottom: metrics.marginBottom,
        height: metrics.keyboardOpen ? metrics.maxHeight : undefined,
        '--finance-sheet-bottom-padding': metrics.keyboardOpen ? '12px' : 'max(20px, calc(env(safe-area-inset-bottom) + 16px))',
        '--finance-form-min-height': metrics.keyboardOpen ? '100%' : 'auto',
      } as FinanceSheetViewportStyle);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update(); view?.addEventListener('resize', schedule); view?.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule); document.addEventListener('focusin', schedule); document.addEventListener('focusout', schedule);
    return () => { cancelAnimationFrame(frame); view?.removeEventListener('resize', schedule); view?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule); document.removeEventListener('focusin', schedule); document.removeEventListener('focusout', schedule); };
  }, [open]);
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
