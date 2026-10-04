import { createContext, useContext } from 'react';

/** Presentation only: Home reports settled content without waiting for boot's exit. */
export const BootPresentationContext = createContext<(ready: boolean) => void>(() => undefined);
export const useReportHomePrepared = () => useContext(BootPresentationContext);
