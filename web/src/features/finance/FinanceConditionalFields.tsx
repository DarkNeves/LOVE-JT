import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'framer-motion';
import { type PropsWithChildren, useCallback, useLayoutEffect, useRef, useState } from 'react';

function MeasuredFields({ children, measure, restoreFocus }: PropsWithChildren<{
  measure: (height: number) => void; restoreFocus: (element: HTMLDivElement) => void;
}>) {
  const ref = useRef<HTMLDivElement>(null);
  const present = useIsPresent();
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => measure(element.getBoundingClientRect().height);
    update(); restoreFocus(element);
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [measure, restoreFocus]);
  return <div ref={ref} className="finance-conditional-content" inert={!present} aria-hidden={!present || undefined}>{children}</div>;
}

/** One transition for all conditional fields; no child animations or financial state. */
export function FinanceConditionalFields({ contentKey, animateChanges, children }: PropsWithChildren<{ contentKey: string; animateChanges: boolean }>) {
  const reduced = useReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const focus = useRef<{ label: string | null; text: string | null; group: string | null } | null>(null);
  const [height, setHeight] = useState<number>();
  const measure = useCallback((next: number) => setHeight(previous => previous !== undefined && Math.abs(previous - next) < .5 ? previous : next), []);
  const restoreFocus = useCallback((element: HTMLDivElement) => {
    const saved = focus.current;
    if (!saved) return;
    const target = [...element.querySelectorAll<HTMLButtonElement>('button')].find(button =>
      button.getAttribute('aria-label') === saved.label && button.textContent === saved.text
      && (button.closest('[role="radiogroup"]')?.getAttribute('aria-label') ?? null) === saved.group
    );
    target?.focus({ preventScroll: true }); focus.current = null;
  }, []);
  const minimal = reduced || !animateChanges;
  return <motion.div ref={root} className="finance-conditional-fields" initial={false}
    onFocusCapture={event => {
      const active = event.target;
      if (active instanceof HTMLElement) focus.current = {
        label: active.getAttribute('aria-label'), text: active.textContent,
        group: active.closest('[role="radiogroup"]')?.getAttribute('aria-label') ?? null,
      };
    }} onBlurCapture={event => {
      if (event.relatedTarget instanceof Node && !root.current?.contains(event.relatedTarget)) focus.current = null;
    }}
    animate={height === undefined ? {} : { height }} transition={{ duration: minimal ? 0 : .16, ease: [.22, 1, .36, 1] }}>
    <AnimatePresence mode="wait" initial={false} custom={Boolean(minimal)}>
      <motion.div key={contentKey} data-finance-fields={contentKey}
        initial={minimal ? false : { y: 6, opacity: .96 }} animate={{ y: 0, opacity: 1 }}
        custom={Boolean(minimal)} exit="closed" variants={{ closed: (instant: boolean) => ({
          y: instant ? 0 : -3, opacity: instant ? 1 : .97, transition: { duration: instant ? 0 : .08 },
        }) }}
        transition={{ duration: minimal ? 0 : .16, ease: [.22, 1, .36, 1] }}>
        <MeasuredFields measure={measure} restoreFocus={restoreFocus}>{children}</MeasuredFields>
      </motion.div>
    </AnimatePresence>
  </motion.div>;
}
