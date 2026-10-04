import { useEffect, useId, useState } from 'react';
import { Brand } from './Brand';

export type LoveBootPhase = 'session' | 'connection' | 'memories';

const BOOT_MESSAGES: Record<LoveBootPhase, string> = {
  session: 'Preparando o nosso espaço…',
  connection: 'Conectando vocês…',
  memories: 'Organizando nossas memórias…'
};

function useGentleMessage(message: string, frozen: boolean) {
  const [displayed, setDisplayed] = useState<{ current: string; previous: string | null }>({ current: message, previous: null });
  useEffect(() => {
    if (frozen || displayed.current === message) return;
    // Coalesce fast boot changes; this never delays readiness or the exit.
    const timer = window.setTimeout(() => setDisplayed({ current: message, previous: displayed.current }), 1800);
    return () => window.clearTimeout(timer);
  }, [displayed.current, frozen, message]);
  return displayed;
}

/** Local SVG and compositor-friendly CSS, shared by startup and SW application. */
export function LoveLoadingExperience({
  mode = 'boot', phase = 'session', isExiting = false
}: {
  mode?: 'boot' | 'update';
  phase?: LoveBootPhase;
  isExiting?: boolean;
}) {
  const id = useId().replaceAll(':', '');
  const updating = mode === 'update';
  const message = useGentleMessage(updating ? 'Preparando a nova versão…' : BOOT_MESSAGES[phase], isExiting);
  const [offline, setOffline] = useState(() => !navigator.onLine);
  useEffect(() => {
    const updateNetwork = () => setOffline(!navigator.onLine);
    window.addEventListener('online', updateNetwork);
    window.addEventListener('offline', updateNetwork);
    return () => {
      window.removeEventListener('online', updateNetwork);
      window.removeEventListener('offline', updateNetwork);
    };
  }, []);

  return (
    <div className={`love-loading love-loading--${mode}${isExiting ? ' is-exiting' : ''}`} aria-hidden={isExiting ? true : undefined}>
      <div className="love-loading__ambient" aria-hidden="true" />
      <header className="love-loading__header">
        <Brand />
        <span>UM ESPAÇO SÓ DE VOCÊS</span>
      </header>
      <div className="love-loading__composition">
        <div className="love-loading__scene" aria-hidden="true">
          <svg viewBox="0 0 400 400" focusable="false">
            <defs>
              <linearGradient id={`${id}-heart`} x1="0" y1="0" x2="1" y2="1">
                <stop stopColor="var(--color-primary-muted)" />
                <stop offset="1" stopColor="var(--color-primary)" />
              </linearGradient>
              <radialGradient id={`${id}-halo`}>
                <stop stopColor="var(--color-primary)" stopOpacity=".18" />
                <stop offset="1" stopColor="var(--color-primary)" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle className="love-loading__halo" cx="200" cy="200" r="162" fill={`url(#${id}-halo)`} />
            <g className="love-loading__traces" fill="none" stroke="currentColor">
              <circle cx="200" cy="200" r="154" strokeOpacity=".12" />
              <circle cx="200" cy="200" r="116" strokeOpacity=".08" strokeDasharray="2 9" />
              <path d="M49 212C88 139 154 102 223 114S329 171 351 188M54 235C105 297 254 328 344 219" strokeOpacity=".25" />
            </g>
            <g className="love-loading__orbit" fill="currentColor">
              <circle cx="49" cy="212" r="5" />
              <circle cx="344" cy="219" r="5" />
              <circle cx="251" cy="55" r="2.5" opacity=".5" />
            </g>
            <g className="love-loading__memory love-loading__memory--one">
              <g transform="translate(69 114) rotate(-14 36 46)">
                <rect width="72" height="92" rx="13" fill="var(--surface-strong)" stroke="var(--border)" />
                <rect x="7" y="7" width="58" height="59" rx="8" fill="var(--color-primary-soft)" />
                <path d="M13 53L28 37 40 48 49 40 60 53" fill="none" stroke="currentColor" strokeOpacity=".35" strokeWidth="1.5" />
                <circle cx="49" cy="22" r="5" fill="currentColor" opacity=".25" />
                <path d="M17 77H48" stroke="currentColor" strokeOpacity=".2" strokeLinecap="round" strokeWidth="3" />
              </g>
            </g>
            <g className="love-loading__memory love-loading__memory--two">
              <g transform="translate(266 220) rotate(13 33 40)">
                <rect width="66" height="80" rx="13" fill="var(--surface-strong)" stroke="var(--border)" />
                <path d="M33 49S15 39 15 28C15 18 28 16 33 25C38 16 51 18 51 28C51 39 33 49 33 49Z" fill="var(--color-primary-soft)" stroke="currentColor" strokeOpacity=".2" />
                <path d="M19 64H47" stroke="currentColor" strokeOpacity=".2" strokeLinecap="round" strokeWidth="3" />
              </g>
            </g>
            <g className="love-loading__core">
              <circle cx="200" cy="200" r="60" fill="var(--surface-strong)" stroke="var(--color-primary-border)" strokeOpacity=".16" />
              <circle cx="200" cy="200" r="52" fill="none" stroke="currentColor" strokeOpacity=".1" />
              <path d="M200 230C190 222 170 209 170 190C170 171 191 169 200 184C209 169 230 171 230 190C230 209 210 222 200 230Z" fill={`url(#${id}-heart)`} />
              <path d="M180 188C181 182 187 179 192 183" fill="none" stroke="var(--color-on-primary)" strokeOpacity=".55" strokeWidth="2.5" strokeLinecap="round" />
            </g>
            <g className="love-loading__renewal" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <path d="M200 123A77 77 0 0 1 277 200M200 277A77 77 0 0 1 123 200" />
            </g>
            <g className="love-loading__constellation" fill="currentColor">
              <path d="M106 277V287M101 282H111M291 100V110M286 105H296" stroke="currentColor" strokeOpacity=".5" strokeLinecap="round" />
              <circle cx="156" cy="61" r="2" opacity=".45" />
              <circle cx="232" cy="333" r="3" opacity=".35" />
              <circle cx="52" cy="287" r="2" opacity=".25" />
            </g>
          </svg>
        </div>
        <div className="love-loading__copy">
          <span className="love-loading__eyebrow">{updating ? 'UM NOVO CAPÍTULO' : 'A NOSSA CONEXÃO'}</span>
          <h1>{updating ? 'Atualizando o Love JT' : <>Tudo que é nosso,<br />em um só lugar.</>}</h1>
          <p className="love-loading__status" role="status" aria-live="polite" aria-atomic="true">
            <span key={message.current}>{message.current}</span>
            {message.previous ? <span key={`previous-${message.previous}`} className="love-loading__previous-message" aria-hidden="true">{message.previous}</span> : null}
          </p>
          <span className="love-loading__signal" aria-hidden="true"><i /><i /><i /></span>
        </div>
      </div>
      <footer className="love-loading__footer">
        <span>{offline ? 'Sem conexão no momento. Nosso espaço continua aqui.' : updating ? 'Mais cuidado com cada detalhe de vocês.' : 'Memórias, planos e pequenos gestos de amor.'}</span>
        <span className="love-loading__signature" aria-hidden="true">FEITO PARA DOIS</span>
      </footer>
    </div>
  );
}
