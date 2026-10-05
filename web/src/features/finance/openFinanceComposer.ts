import { flushSync } from 'react-dom';

/** Mount/focus within the tap gesture so mobile browsers can show the decimal keyboard. */
export function openFinanceComposer(open: () => void) {
  flushSync(open);
  document.querySelector<HTMLInputElement>('.finance-entry-amount input')?.focus({ preventScroll: true });
}
