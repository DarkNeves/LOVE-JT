import type { LucideIcon } from 'lucide-react';
import { ChevronRight } from 'lucide-react';
import type { PropsWithChildren, ReactNode } from 'react';
import { Link } from 'react-router-dom';

interface HomeSectionProps extends PropsWithChildren {
  title: string;
  icon: LucideIcon;
  href?: string;
  action?: ReactNode;
  naturalHeight?: boolean;
}

export function HomeSection({ title, icon: Icon, href, action, naturalHeight, children }: HomeSectionProps) {
  const titleContent = (
    <>
      <span><Icon size={17} aria-hidden="true" /></span>
      <h2>{title}</h2>
      {href ? <ChevronRight size={17} aria-hidden="true" /> : null}
    </>
  );

  return (
    <section className="home-section">
      <header>
        {href ? <Link to={href}>{titleContent}</Link> : <div>{titleContent}</div>}
        {action}
      </header>
      <div className={`home-section__body${naturalHeight ? ' home-section__body--natural' : ''}`}>{children}</div>
    </section>
  );
}
