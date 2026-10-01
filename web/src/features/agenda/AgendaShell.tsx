import {
  Plus,
  SlidersHorizontal
} from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { Button } from '../../components/common/Button';

export type AgendaViewMode = 'month' | 'week' | 'day' | 'list';

const MODES: ReadonlyArray<{ id: AgendaViewMode; label: string }> = [
  { id: 'month', label: 'Mês' },
  { id: 'week', label: 'Semana' },
  { id: 'day', label: 'Hoje' },
  { id: 'list', label: 'Lista' }
];

export const AGENDA_FILTERS = [
  { id: 'all', label: 'Todos' },
  { id: 'mine', label: 'Meus' },
  { id: 'couple', label: 'Do casal' },
  { id: 'important', label: 'Importantes', disabled: true },
  { id: 'routines', label: 'Rotinas' },
  { id: 'special', label: 'Datas especiais' },
  { id: 'goals', label: 'Metas', disabled: true },
  { id: 'completed', label: 'Concluídos' }
] as const;

export type AgendaFilterId = (typeof AGENDA_FILTERS)[number]['id'];

interface AgendaShellProps {
  mode: AgendaViewMode;
  activeFilter: AgendaFilterId;
  onModeChange: (mode: AgendaViewMode) => void;
  onFilterChange: (filter: AgendaFilterId) => void;
  onCreate: () => void;
  children: ReactNode;
}

export function AgendaShell({
  mode,
  activeFilter,
  onModeChange,
  onFilterChange,
  onCreate,
  children
}: AgendaShellProps) {
  const [isFilterOpen, setIsFilterOpen] = useState(false);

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

      <div className="agenda-controls-row">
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
            aria-label="Filtrar agenda"
            title="Filtrar agenda"
            onClick={() => setIsFilterOpen((current) => !current)}
          >
            <SlidersHorizontal size={17} aria-hidden="true" />
          </button>
          {isFilterOpen ? (
            <section id="agenda-filter-panel" className="agenda-filter__panel" aria-label="Filtros da Agenda">
              <div>
                {AGENDA_FILTERS.map((filter) => (
                  <button
                    key={filter.id}
                    type="button"
                    aria-pressed={activeFilter === filter.id}
                    disabled={'disabled' in filter && filter.disabled}
                    title={'disabled' in filter && filter.disabled ? 'Disponível em uma etapa futura' : undefined}
                    onClick={() => {
                      onFilterChange(filter.id);
                      setIsFilterOpen(false);
                    }}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>
              <p>Importantes e Metas aguardam uma fonte canônica da Agenda.</p>
            </section>
          ) : null}
        </div>
      </div>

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
