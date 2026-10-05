import {
  ArrowLeft,
  Plus,
  SlidersHorizontal
} from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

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
  onBack?: () => void;
  children: ReactNode;
}

export function AgendaShell({
  mode,
  activeFilter,
  onModeChange,
  onFilterChange,
  onCreate,
  onBack,
  children
}: AgendaShellProps) {
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);
  const filterTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isFilterOpen) return;
    const frame = window.requestAnimationFrame(() => filterRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus());
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !filterRef.current?.contains(event.target)) setIsFilterOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', closeOutside);
    };
  }, [isFilterOpen]);

  return (
    <div className="agenda-shell">
      <header className="agenda-shell__header">
        {onBack ? <button type="button" className="icon-button agenda-home-back" aria-label="Voltar para Home" onClick={onBack}><ArrowLeft size={21} aria-hidden="true" /></button> : null}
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
              tabIndex={mode === item.id ? 0 : -1}
              onKeyDown={(event) => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const index = MODES.findIndex((entry) => entry.id === item.id);
                const next = event.key === 'Home' ? 0 : event.key === 'End' ? MODES.length - 1
                  : (index + (event.key === 'ArrowLeft' ? -1 : 1) + MODES.length) % MODES.length;
                onModeChange(MODES[next].id);
                document.getElementById(`agenda-mode-${MODES[next].id}`)?.focus({ preventScroll: true });
              }}
              onClick={() => onModeChange(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div ref={filterRef} className="agenda-filter" onKeyDown={(event) => {
          if (event.key === 'Escape' && isFilterOpen) {
            event.preventDefault();
            event.stopPropagation();
            setIsFilterOpen(false);
            filterTriggerRef.current?.focus({ preventScroll: true });
          }
        }} onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setIsFilterOpen(false);
        }}>
          <button
            ref={filterTriggerRef}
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
                      filterTriggerRef.current?.focus({ preventScroll: true });
                    }}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>
              <p>Metas ainda não possuem prazo no módulo atual. Importantes aguarda classificação própria.</p>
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
        tabIndex={0}
      >
        <div className="agenda-workspace__transition" key={mode}>{children}</div>
      </section>
    </div>
  );
}
