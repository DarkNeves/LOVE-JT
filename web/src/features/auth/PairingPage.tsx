import { Check, Clipboard, HeartHandshake, LogOut, RefreshCw, UsersRound } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';

import { Brand } from '../../components/common/Brand';
import { Button } from '../../components/common/Button';
import { PageTransition } from '../../components/motion/LoveMotion';
import { useAppServices } from '../../services/AppServicesProvider';
import {
  clearPendingRoomCleanup,
  type PendingRoomCleanup,
  readPendingRoomCleanup,
  savePendingRoomCleanup
} from '../../services/rooms';
import { useSessionBootstrap } from './SessionBootstrapProvider';
import { useSupabaseAuth } from './SupabaseAuthProvider';

export function PairingPage() {
  const { signOut } = useSupabaseAuth();
  const { rooms } = useAppServices();
  const { userId, user, room, refresh } = useSessionBootstrap();
  const [inviteCode, setInviteCode] = useState(room?.room_id ?? '');
  const [joinCode, setJoinCode] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isCleaningUp, setIsCleaningUp] = useState(false);
  const [pendingCleanup, setPendingCleanup] = useState<PendingRoomCleanup | null>(() =>
    userId ? readPendingRoomCleanup(userId) : null
  );
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setInviteCode(room?.room_id ?? '');
  }, [room?.room_id]);

  const createSpace = async () => {
    if (!userId || pendingCleanup) return;
    if (room?.room_id) {
      setInviteCode(room.room_id);
      return;
    }
    setIsCreating(true);
    setError(null);
    try {
      const code = crypto.randomUUID();
      await rooms.create(code, userId);
      setInviteCode(code);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível criar o espaço.');
    } finally {
      setIsCreating(false);
    }
  };

  const joinSpace = async (event: FormEvent) => {
    event.preventDefault();
    if (!userId || pendingCleanup) return;
    const code = joinCode.trim();
    if (!code) return;
    if (code === room?.room_id) {
      setError('Este é o seu próprio código. Digite o código criado pelo seu amor.');
      return;
    }
    setIsJoining(true);
    setError(null);
    try {
      await rooms.join(code, userId);
      if (room?.room_id && room.room_id !== code) {
        const cleanup = {
          userId,
          temporaryRoomId: room.room_id,
          targetRoomId: code
        };
        savePendingRoomCleanup(cleanup);
        setPendingCleanup(cleanup);
        try {
          await rooms.deleteIfPresent(room.room_id);
          clearPendingRoomCleanup(userId);
          setPendingCleanup(null);
        } catch {
          setError('A conexão foi feita, mas ainda falta remover o espaço temporário. Conclua a limpeza abaixo.');
          return;
        }
      }
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível conectar os espaços.');
    } finally {
      setIsJoining(false);
    }
  };

  const retryCleanup = async () => {
    if (!pendingCleanup) return;
    setIsCleaningUp(true);
    setError(null);
    try {
      await rooms.deleteIfPresent(pendingCleanup.temporaryRoomId);
      clearPendingRoomCleanup(pendingCleanup.userId);
      setPendingCleanup(null);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'A limpeza ainda não foi concluída. Tente novamente.');
    } finally {
      setIsCleaningUp(false);
    }
  };

  const copyCode = async () => {
    if (!inviteCode) return;
    try {
      await navigator.clipboard.writeText(inviteCode);
      setCopied(true);
    } catch {
      setError('Não foi possível copiar automaticamente. Selecione o código e copie manualmente.');
    }
  };

  const manualRefresh = async () => {
    setIsRefreshing(true);
    setError(null);
    try {
      await refresh();
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <PageTransition>
      <main className="onboarding-layout pairing-layout">
        <header className="onboarding-header">
          <Brand />
          <div className="onboarding-progress" aria-label="Etapa 2 de 2">
            <span className="is-active" />
            <span className="is-active" />
          </div>
        </header>
        <section className="onboarding-card pairing-card" aria-labelledby="pairing-title">
          <span className="pairing-card__icon" aria-hidden="true"><HeartHandshake /></span>
          <p className="eyebrow">AGORA, VOCÊS DOIS</p>
          <h1 id="pairing-title">Conecte o espaço de vocês</h1>
          <p className="onboarding-card__lead">
            Olá, {user?.username ?? 'amor'}. Uma pessoa cria o espaço e compartilha o código; a outra entra com esse código.
          </p>

          <div className="pairing-grid">
            <section className="pairing-option">
              <UsersRound size={22} aria-hidden="true" />
              <h2>Criar nosso espaço</h2>
              <p>Gere um código e envie para seu amor.</p>
              {inviteCode ? (
                <div className="invite-code">
                  <label htmlFor="invite-code">Código de vocês</label>
                  <div>
                    <input id="invite-code" value={inviteCode} readOnly onFocus={(event) => event.currentTarget.select()} />
                    <button type="button" onClick={() => void copyCode()} aria-label="Copiar código">
                      {copied ? <Check size={18} /> : <Clipboard size={18} />}
                    </button>
                  </div>
                  <small>Aguardando seu amor entrar…</small>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  isLoading={isCreating}
                  disabled={Boolean(pendingCleanup)}
                  onClick={() => void createSpace()}
                >
                  Criar código
                </Button>
              )}
            </section>

            <section className="pairing-option">
              <HeartHandshake size={22} aria-hidden="true" />
              <h2>Entrar no espaço</h2>
              <p>Cole o código que você recebeu.</p>
              <form className="form-stack form-stack--compact" onSubmit={joinSpace}>
                <label className="field">
                  <span>Código do seu amor</span>
                  <input
                    value={joinCode}
                    onChange={(event) => setJoinCode(event.target.value)}
                    disabled={Boolean(pendingCleanup)}
                    required
                  />
                </label>
                <Button type="submit" isLoading={isJoining} disabled={Boolean(pendingCleanup)}>Conectar</Button>
              </form>
            </section>
          </div>

          {error ? <p className="form-error" role="alert">{error}</p> : null}
          {pendingCleanup ? (
            <div className="pairing-cleanup" role="status">
              <p>Sua conta já entrou no espaço recebido. Falta apenas remover o código temporário para evitar dois vínculos.</p>
              <Button type="button" variant="secondary" isLoading={isCleaningUp} onClick={() => void retryCleanup()}>
                Concluir conexão
              </Button>
            </div>
          ) : null}
          <div className="pairing-footer">
            <Button variant="ghost" type="button" isLoading={isRefreshing} icon={<RefreshCw size={17} />} onClick={() => void manualRefresh()}>
              Verificar novamente
            </Button>
            <Button variant="ghost" type="button" icon={<LogOut size={17} />} onClick={() => void signOut()}>
              Sair
            </Button>
          </div>
        </section>
      </main>
    </PageTransition>
  );
}
