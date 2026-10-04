import type { PropsWithChildren } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

const premiumEase: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function PageTransition({
  children,
  entrance = 'default',
  leaving = false,
  flushTop = false,
  onEnterComplete,
  onLeaveComplete
}: PropsWithChildren<{
  entrance?: 'default' | 'premium' | 'settings';
  leaving?: boolean;
  flushTop?: boolean;
  onEnterComplete?: () => void;
  onLeaveComplete?: () => void;
}>) {
  const reduceMotion = useReducedMotion();
  const premium = entrance === 'premium';
  const settings = entrance === 'settings';
  return (
    <motion.div
      className={`page-transition${premium ? ' page-transition--premium' : ''}`}
      initial={reduceMotion || flushTop
        ? false
        : settings ? { opacity: 0, x: 12 }
          : premium ? { opacity: 0, y: 10, scale: 0.994 }
            : { y: 3 }}
      animate={leaving
        ? settings ? { opacity: 0, x: 12 } : { opacity: 0, y: -5, scale: 0.995 }
        : premium ? { opacity: 1, y: 0, scale: 1 } : { opacity: 1, y: 0, scale: 1 }}
      transition={{
        duration: reduceMotion ? 0 : settings ? 0.16 : leaving ? 0.18 : premium ? 0.28 : 0.16,
        ease: premium || settings || leaving ? premiumEase : 'easeOut'
      }}
      onAnimationComplete={() => {
        if (leaving) onLeaveComplete?.();
        else onEnterComplete?.();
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
