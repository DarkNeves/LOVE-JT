import type { LucideIcon } from 'lucide-react';
import { ChevronRight } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import type { MouseEventHandler, PropsWithChildren, ReactNode } from 'react';
import { Link } from 'react-router-dom';

interface HomeSectionProps extends PropsWithChildren {
  id?: string;
  title: string;
  icon: LucideIcon;
  href?: string;
  navigationState?: unknown;
  onNavigate?: MouseEventHandler<HTMLAnchorElement>;
  action?: ReactNode;
  naturalHeight?: boolean;
}

export function HomeSection({ id, title, icon: Icon, href, navigationState, onNavigate, action, naturalHeight, children }: HomeSectionProps) {
  const reduceMotion = useReducedMotion();
  const titleContent = (
    <>
      <span><Icon size={17} aria-hidden="true" /></span>
      <h2>{title}</h2>
      {href ? <ChevronRight size={17} aria-hidden="true" /> : null}
    </>
  );

  return (
    <motion.section
      id={id}
      className={`home-section${naturalHeight ? ' home-section--natural' : ''}`}
      layout="position"
      transition={reduceMotion ? { duration: 0 } : { duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
    >
      <header>
        {href ? <Link to={href} state={navigationState} onClick={onNavigate}>{titleContent}</Link> : <div>{titleContent}</div>}
        {action}
      </header>
      <div className={`home-section__body${naturalHeight ? ' home-section__body--natural' : ''}`}>{children}</div>
    </motion.section>
  );
}
