import { CalendarDays, CalendarPlus, Clock } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';

import { Button } from '../../components/common/Button';
import { Modal } from '../../components/common/Modal';
import { useAppServices } from '../../services/AppServicesProvider';
import type { CalendarEvent } from '../../types/domain';
import { combineLocalDateTime, localDateInputValue, localTimeInputValue } from '../../utils/date';
import { markHomeActivity } from '../../utils/homeActivity';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { EventDateTimePicker } from './EventDateTimePicker';

interface EventComposerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: (event: CalendarEvent) => void;
}

function nextExactHour() {
  const date = new Date();
  date.setMinutes(0, 0, 0);
  date.setHours(date.getHours() + 1);
  return date;
}

export function EventComposerModal({ isOpen, onClose, onCreated }: EventComposerModalProps) {
  const { calendar } = useAppServices();
  const { room, userId } = useSessionBootstrap();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [picker, setPicker] = useState<'date' | 'time' | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const initial = nextExactHour();
    setTitle('');
    setDate(localDateInputValue(initial));
    setTime(localTimeInputValue(initial));
    setPicker(null);
    setError(null);
  }, [isOpen]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!room?.room_id || !userId) return;
    const start = combineLocalDateTime(date, time);
    if (!title.trim()) {
      setError('Dê um nome para este momento.');
      return;
    }
    if (!start || start.getTime() <= Date.now()) {
      setError('Escolha uma data e hora no futuro.');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      const end = new Date(start.getTime() + 60 * 60 * 1000);
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const created = await calendar.create({
        room_id: room.room_id,
        author_user_id: userId,
        title: title.trim(),
        start_time: start.toISOString(),
        start_timezone: timezone,
        end_time: end.toISOString(),
        end_timezone: timezone
      });
      markHomeActivity(room.room_id, 'agenda');
      onCreated?.(created);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível criar este momento.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSaving ? () => undefined : onClose}
      backdropVariant="strong-blur"
      title="Planejar um momento"
      description="Escolham quando acontece. A agenda atual guarda título, data e hora."
      overlay={picker ? (
        <EventDateTimePicker
          mode={picker}
          date={date}
          time={time}
          onDateChange={setDate}
          onTimeChange={setTime}
          onClose={() => setPicker(null)}
        />
      ) : undefined}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose} disabled={isSaving}>Cancelar</Button>
          <Button type="submit" form="event-composer" icon={<CalendarPlus size={18} />} isLoading={isSaving} disabled={Boolean(picker)}>
            Criar momento
          </Button>
        </>
      }
    >
      <form id="event-composer" onSubmit={submit}>
        <div className="event-composer">
          <div className="event-composer__content form-stack">
            <label className="field">
              <span>Título</span>
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={120}
                placeholder="Jantar, cinema, nossa viagem…"
                autoFocus
                required
              />
              <small className="character-count">{title.length}/120</small>
            </label>
            <div className="form-row">
              <div className="field">
                <span>Data</span>
                <button className="event-picker-trigger" type="button" aria-expanded={picker === 'date'} onClick={() => setPicker('date')}>
                  <CalendarDays size={17} />
                  {date ? new Intl.DateTimeFormat('pt-BR').format(new Date(`${date}T12:00:00`)) : 'Escolher data'}
                </button>
              </div>
              <div className="field">
                <span>Hora</span>
                <button className="event-picker-trigger" type="button" aria-expanded={picker === 'time'} onClick={() => setPicker('time')}>
                  <Clock size={17} />
                  {time || 'Escolher hora'}
                </button>
              </div>
            </div>
            <p className="form-hint">O término é salvo automaticamente uma hora depois.</p>
            {error ? <p className="form-error" role="alert">{error}</p> : null}
          </div>
        </div>
      </form>
    </Modal>
  );
}
