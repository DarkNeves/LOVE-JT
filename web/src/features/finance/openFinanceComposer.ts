import { flushSync } from 'react-dom';

/** Mount within the tap gesture; the sheet owns accessible, non-editable initial focus. */
export function openFinanceComposer(open: () => void) {
  flushSync(open);
}
