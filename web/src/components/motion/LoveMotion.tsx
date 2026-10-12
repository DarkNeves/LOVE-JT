import { createContext, type PropsWithChildren, useContext } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

const premiumEase: [number, number, number, number] = [0.22, 1, 0.36, 1];
const mainTabEase: [number, number, number, number] = [0.4, 0, 0.2, 1];
// null is a normal route; main tabs expose their active state to one content layer.
export const MainTabMotionContext = createContext<boolean | null>(null);

export function PageTransition({
  children,
  entrance = 'default',
  leaving = false,
  flushTop = false,
  onEnterComplete,
  onLeaveComplete
}: PropsWithChildren<{
  entrance?: 'default' | 'premium' | 'settings' | 'finance';
  leaving?: boolean;
  flushTop?: boolean;
  onEnterComplete?: () => void;
  onLeaveComplete?: () => void;
}>) {
  const reduceMotion = useReducedMotion();
  const mainTabActive = useContext(MainTabMotionContext);
  const mainTabMotion = mainTabActive !== null;
  const premium = entrance === 'premium';
  const settings = entrance === 'settings';
  const finance = entrance === 'finance';
  return (
    <motion.div
      className={`page-transition${premium ? ' page-transition--premium' : ''}`}
      layoutRoot={mainTabMotion}
      initial={mainTabMotion && !leaving
        ? reduceMotion ? false : finance ? { opacity: 0.94, y: 3 } : { opacity: 0.96 }
        : reduceMotion || flushTop
        ? false
        : finance ? { opacity: 0.94, y: 3 } : settings ? { opacity: 0, x: 12 }
          : premium ? { opacity: 0, y: 10, scale: 0.994 }
            : { y: 3 }}
      animate={leaving
        ? settings ? { opacity: 0, x: 12 } : { opacity: 0, y: -5, scale: 0.995 }
        : mainTabMotion ? finance ? { opacity: mainTabActive ? 1 : 0.94, y: mainTabActive ? 0 : reduceMotion ? 0 : 3 } : { opacity: mainTabActive ? 1 : 0.96 } : { opacity: 1, y: 0, scale: 1 }}
      transition={{
        duration: reduceMotion ? 0 : finance && !leaving ? 0.18 : mainTabMotion && !leaving ? 0.16 : settings ? 0.16 : leaving ? 0.18 : premium ? 0.28 : 0.16,
        ease: mainTabMotion && !leaving ? mainTabEase : premium || settings || leaving ? premiumEase : 'easeOut'
      }}
      onAnimationComplete={() => {
        if (leaving) onLeaveComplete?.();
        else if (mainTabActive !== false) onEnterComplete?.();
      }}
    >
      {children}
    </motion.div>
  );
}

export function TapCard({ children, className = '' }: PropsWithChildren<{ className?: string }>) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      className={className}
      whileTap={reduceMotion ? undefined : { scale: 0.988 }}
      whileHover={reduceMotion ? undefined : { y: -1 }}
      transition={{ duration: 0.16 }}
    >
      {children}
    </motion.div>
  );
}
