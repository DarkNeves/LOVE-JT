import { ArrowLeft, ChevronRight, type LucideIcon } from 'lucide-react';
import { type PropsWithChildren, useId } from 'react';

import { PageTransition } from '../../components/motion/LoveMotion';

export function SettingsCardHeader({
  icon: Icon,
  title,
  description
}: {
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <header className="settings-content-card__header">
      <span aria-hidden="true"><Icon /></span>
      <div><h2>{title}</h2><p>{description}</p></div>
    </header>
  );
}

export function SettingsSection({
  title,
  children
}: PropsWithChildren<{ title: string }>) {
  const headingId = useId();

  return (
    <section className="settings-group" aria-labelledby={headingId}>
      <h2 id={headingId}>{title}</h2>
      <div className="settings-navigation-list">{children}</div>
    </section>
  );
}

export function SettingsNavigationRow({
  icon: Icon,
  title,
  description,
  detail,
  onClick
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  detail?: string;
  onClick: () => void;
}) {
  return (
    <button className="settings-navigation-row" type="button" onClick={onClick}>
      <span className="settings-navigation-row__icon" aria-hidden="true"><Icon /></span>
      <span className="settings-navigation-row__copy">
        <strong>{title}</strong>
        <small>{description}</small>
      </span>
      {detail ? <span className="settings-navigation-row__detail">{detail}</span> : null}
      <ChevronRight className="settings-navigation-row__chevron" aria-hidden="true" />
    </button>
  );
}

export function SettingsSubpage({
  title,
  description,
  onBack,
  children
}: PropsWithChildren<{
  title: string;
  description?: string;
  onBack: () => void;
}>) {
  return (
    <PageTransition flushTop>
      <div className="app-page settings-page settings-subpage">
        <header className="settings-subpage-header">
          <button
            type="button"
            onClick={onBack}
            aria-label="Voltar para configurações"
          >
            <ArrowLeft aria-hidden="true" />
          </button>
          <div>
            <h1>{title}</h1>
            {description ? <p>{description}</p> : null}
          </div>
        </header>
        <div className="settings-subpage__content">{children}</div>
      </div>
    </PageTransition>
  );
}
