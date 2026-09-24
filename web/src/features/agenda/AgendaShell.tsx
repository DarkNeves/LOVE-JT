import {
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Clock3,
  List as ListIcon,
  Plus,
  SlidersHorizontal,
  Sparkles
} from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { Button } from '../../components/common/Button';

export type AgendaViewMode = 'month' | 'week' | 'day' | 'list';

const MODES: ReadonlyArray<{ id: AgendaViewMode; label: string }> = [
  { id: 'month', label: 'Mês' },
  { id: 'week', label: 'Semana' },
  { id: 'day', label: 'Dia' },
  { id: 'list', label: 'Lista' }
];

const FILTERS = [
  { id: 'all', label: 'Todos' },
  { id: 'mine', label: 'Meus' },
  { id: 'couple', label: 'Do casal' },
  { id: 'important', label: 'Importantes' },
  { id: 'routines', label: 'Rotinas' },
  { id: 'special', label: 'Datas especiais' },
  { id: 'goals', label: 'Metas' },
  { id: 'completed', label: 'Concluídos' }
] as const;

interface AgendaShellProps {
  mode: AgendaViewMode;
  periodLabel: string;
  onModeChange: (mode: AgendaViewMode) => void;
  onPrevious: () => void;
  onNext: () => void;
  onCreate: () => void;
  children: ReactNode;
}

export function AgendaShell({
  mode,
  periodLabel,
  onModeChange,
  onPrevious,
  onNext,
  onCreate,
  children
}: AgendaShellProps) {
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const activeFilterLabel = FILTERS.find((filter) => filter.id === activeFilter)?.label ?? 'Todos';
  const activeModeLabel = MODES.find((item) => item.id === mode)?.label ?? 'Mês';

  return (
    <div className="agenda-shell">
      <header className="agenda-shell__header">
        <div>
          <p className="eyebrow">MOMENTOS A DOIS</p>
          <h1>Agenda</h1>
        </div>
        <Button className="button--compact" icon={<Plus size={18} />} onClick={onCreate}>
          Novo
        </Button>
      </header>

      <div className="agenda-period-navigation" aria-label="Navegação do período da Agenda">
        <button type="button" onClick={onPrevious} aria-label={`Período anterior em ${activeModeLabel}`}>
          <ChevronLeft size={19} aria-hidden="true" />
        </button>
        <div className="agenda-period-navigation__label" aria-live="polite" aria-atomic="true">
          <span className="agenda-period-navigation__meta">
            <span>{activeModeLabel}</span>
          </span>
          <strong>{periodLabel}</strong>
        </div>
        <button type="button" onClick={onNext} aria-label={`Próximo período em ${activeModeLabel}`}>
          <ChevronRight size={19} aria-hidden="true" />
        </button>
      </div>

      <div className="agenda-mode-switch" data-mode={mode} role="tablist" aria-label="Visualização da Agenda">
        <span className="agenda-mode-switch__indicator" aria-hidden="true" />
        {MODES.map((item) => (
          <button
            id={`agenda-mode-${item.id}`}
            key={item.id}
            type="button"
            role="tab"
            aria-selected={mode === item.id}
            aria-controls="agenda-view-panel"
            onClick={() => onModeChange(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="agenda-filter">
        <button
          className="agenda-filter__trigger"
          type="button"
          aria-expanded={isFilterOpen}
          aria-controls="agenda-filter-panel"
          onClick={() => setIsFilterOpen((current) => !current)}
        >
          <SlidersHorizontal size={17} aria-hidden="true" />
          <span>Filtrar</span>
          <strong>{activeFilterLabel}</strong>
        </button>
        {isFilterOpen ? (
          <section id="agenda-filter-panel" className="agenda-filter__panel" aria-label="Filtros da Agenda">
            <div>
              {FILTERS.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  aria-pressed={activeFilter === filter.id}
                  onClick={() => {
                    setActiveFilter(filter.id);
                    setIsFilterOpen(false);
                  }}
                >
                  {filter.label}
                </button>
              ))}
            </div>
            <p>Estrutura preparada; a aplicação dos filtros chega com as próximas visualizações.</p>
          </section>
        ) : null}
      </div>

      <section className="agenda-intelligence" aria-labelledby="agenda-intelligence-title">
        <span aria-hidden="true"><Sparkles size={19} /></span>
        <div>
          <p className="eyebrow">RESUMO INTELIGENTE</p>
          <h2 id="agenda-intelligence-title">Seu tempo, em perspectiva</h2>
          <p>Compromissos, rotinas e momentos a dois ganharão contexto aqui.</p>
        </div>
        <small>Em preparação</small>
      </section>

      <section
        id="agenda-view-panel"
        className="agenda-workspace"
        data-mode={mode}
        role="tabpanel"
        aria-labelledby={`agenda-mode-${mode}`}
      >
        <div className="agenda-workspace__transition" key={mode}>{children}</div>
      </section>
    </div>
  );
}

export function AgendaModePlaceholder({ mode }: { mode: Exclude<AgendaViewMode, 'month'> }) {
  const content = {
    week: {
      icon: CalendarRange,
      title: 'Visão semanal preparada',
      description: 'A distribuição dos próximos sete dias será construída neste espaço.'
    },
    day: {
      icon: Clock3,
      title: 'Visão diária preparada',
      description: 'A linha do tempo do dia será construída neste espaço.'
    },
    list: {
      icon: ListIcon,
      title: 'Visão em lista preparada',
      description: 'A organização cronológica completa será construída neste espaço.'
    }
  }[mode];
  const Icon = content.icon;

  return (
    <div className="agenda-mode-placeholder">
      <span aria-hidden="true"><Icon size={24} /></span>
      <div>
        <h2>{content.title}</h2>
        <p>{content.description}</p>
      </div>
      <div className="agenda-mode-placeholder__lines" aria-hidden="true"><i /><i /><i /></div>
    </div>
  );
}
