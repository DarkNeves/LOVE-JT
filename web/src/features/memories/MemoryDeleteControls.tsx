import { useRef, useState } from 'react';

export function MemoryDeleteControls({ photoOnly = false, onDelete, onDismiss }: {
  photoOnly?: boolean;
  onDelete: () => Promise<void>;
  onDismiss: () => void;
}) {
  const processing = useRef(false);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    if (processing.current) return;
    processing.current = true;
    setIsWorking(true);
    setError(null);
    try {
      await onDelete();
      onDismiss();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível concluir a exclusão.');
    } finally {
      processing.current = false;
      setIsWorking(false);
    }
  };

  return (
    <div className="memory-delete-confirm" aria-busy={isWorking}>
      <p>{photoOnly ? 'Apagar apenas esta foto definitivamente?' : 'Apagar esta memória e todas as fotos definitivamente?'}</p>
      {error ? <span role="alert">{error}</span> : null}
      <div>
        <button type="button" disabled={isWorking} onClick={onDismiss}>Cancelar</button>
        <button className="is-destructive" type="button" disabled={isWorking} onClick={() => void confirm()}>
          {isWorking ? 'Apagando…' : photoOnly ? 'Apagar foto' : 'Apagar memória'}
        </button>
      </div>
    </div>
  );
}
