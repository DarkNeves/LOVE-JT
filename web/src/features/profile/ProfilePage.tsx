import {
  CalendarDays,
  CalendarHeart,
  Camera,
  Check,
  Clipboard,
  HeartHandshake,
  LogOut,
  MonitorDown,
  Palette,
  RefreshCw,
  Save,
  UserRound,
  UsersRound
} from 'lucide-react';
import { type ChangeEvent, type FormEvent, useEffect, useMemo, useState } from 'react';

import { Avatar } from '../../components/common/Avatar';
import { Button } from '../../components/common/Button';
import { LoveDatePicker } from '../../components/common/LoveDatePicker';
import { Modal } from '../../components/common/Modal';
import { PageHeader } from '../../components/common/PageHeader';
import { PageTransition } from '../../components/motion/LoveMotion';
import { useAppServices } from '../../services/AppServicesProvider';
import type { UpdateProfileInput } from '../../types/domain';
import { useLoveTheme } from '../../theme/LoveThemeProvider';
import { formatDateOnly, formatDateOnlyNumeric, localDateInputValue, parseDateOnly } from '../../utils/date';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { usePwaInstall } from '../pwa/PwaInstallProvider';
import { useSupabaseAuth } from '../auth/SupabaseAuthProvider';

function birthdateDisplay(value?: string | null) {
  return formatDateOnlyNumeric(value) ?? '';
}

function birthdateStorage(value: string) {
  const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const stored = `${match[3]}-${match[2]}-${match[1]}`;
  return parseDateOnly(stored) ? stored : null;
}

export function ProfilePage() {
  const { signOut } = useSupabaseAuth();
  const { users, rooms, cloudinary } = useAppServices();
  const {
    userId,
    user,
    room,
    partner,
    refresh,
    setResolvedUser,
    setResolvedRoom
  } = useSessionBootstrap();
  const { isHomeCardFilled, presetId, setHomeCardFilled, setPreset, presets } = useLoveTheme();
  const { canInstall, showIosInstructions, install } = usePwaInstall();

  const [name, setName] = useState(user?.username ?? '');
  const [birthdate, setBirthdate] = useState(() => birthdateDisplay(user?.birthdate));
  const [relationshipDate, setRelationshipDate] = useState(room?.relationship_start_date ?? '');
  const [photo, setPhoto] = useState<File | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSavingRelationship, setIsSavingRelationship] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isPreparingLeave, setIsPreparingLeave] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveWillDeleteContent, setLeaveWillDeleteContent] = useState(false);
  const [copied, setCopied] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [relationshipError, setRelationshipError] = useState<string | null>(null);
  const [datePicker, setDatePicker] = useState<'birthdate' | 'relationship' | null>(null);

  const previewUrl = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  useEffect(() => {
    setName(user?.username ?? '');
    setBirthdate(birthdateDisplay(user?.birthdate));
  }, [user?.birthdate, user?.username]);
  useEffect(() => {
    setRelationshipDate(room?.relationship_start_date ?? '');
  }, [room?.relationship_start_date]);

  const choosePhoto = (event: ChangeEvent<HTMLInputElement>) => {
    setPhoto(event.target.files?.[0] ?? null);
  };

  const cancelEditing = () => {
    setName(user?.username ?? '');
    setBirthdate(birthdateDisplay(user?.birthdate));
    setPhoto(null);
    setProfileError(null);
    setDatePicker(null);
    setIsEditing(false);
  };

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    if (!userId || !user || !name.trim() || !birthdate) return;
    const storedBirthdate = birthdateStorage(birthdate);
    if (!storedBirthdate || storedBirthdate > localDateInputValue(new Date())) {
      setProfileError('Informe a data de nascimento no formato dd/mm/aaaa.');
      return;
    }
    setIsSavingProfile(true);
    setProfileError(null);
    try {
      const changes: UpdateProfileInput = {};
      if (name.trim() !== user.username) changes.username = name.trim();
      const currentBirthdate = parseDateOnly(user.birthdate);
      const currentStoredBirthdate = currentBirthdate
        ? `${currentBirthdate.year}-${String(currentBirthdate.month).padStart(2, '0')}-${String(currentBirthdate.day).padStart(2, '0')}`
        : '';
      if (storedBirthdate !== currentStoredBirthdate) changes.birthdate = storedBirthdate;
      if (photo) changes.photo_url = await cloudinary.uploadImage(photo);
      if (Object.keys(changes).length > 0) {
        const updated = await users.update(userId, changes);
        setResolvedUser(updated);
      }
      setPhoto(null);
      setDatePicker(null);
      setIsEditing(false);
    } catch (reason) {
      setProfileError(reason instanceof Error ? reason.message : 'Não foi possível atualizar seu perfil.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const saveRelationship = async (event: FormEvent) => {
    event.preventDefault();
    if (!room?.room_id || !userId || !relationshipDate) return;
    setIsSavingRelationship(true);
    setRelationshipError(null);
    try {
      const updated = await rooms.updateRelationshipDate(room.room_id, userId, relationshipDate);
      setResolvedRoom(updated);
    } catch (reason) {
      setRelationshipError(reason instanceof Error ? reason.message : 'Não foi possível atualizar a data.');
    } finally {
      setIsSavingRelationship(false);
    }
  };

  const refreshProfile = async () => {
    setIsRefreshing(true);
    try {
      await refresh();
    } finally {
      setIsRefreshing(false);
    }
  };

  const leaveSpace = async () => {
    if (!userId || !room?.room_id) return;
    setIsLeaving(true);
    try {
      const latest = await rooms.getForUser(userId);
      if (latest) {
        const members = [latest.user_1, latest.user_2].filter(Boolean);
        if (members.length <= 1) {
          if (!leaveWillDeleteContent) {
            setLeaveWillDeleteContent(true);
            return;
          }
          await rooms.delete(latest.room_id);
        } else {
          await rooms.leave(latest.room_id, userId);
        }
      }
      setLeaveOpen(false);
      await refresh();
    } catch (reason) {
      setProfileError(reason instanceof Error ? reason.message : 'Não foi possível sair do espaço compartilhado.');
      setLeaveOpen(false);
    } finally {
      setIsLeaving(false);
    }
  };

  const prepareLeave = async () => {
    if (!userId) return;
    setIsPreparingLeave(true);
    setProfileError(null);
    try {
      const latest = await rooms.getForUser(userId);
      if (!latest) {
        await refresh();
        return;
      }
      const members = [latest.user_1, latest.user_2].filter(Boolean);
      setLeaveWillDeleteContent(members.length <= 1);
      setLeaveOpen(true);
    } catch (reason) {
      setProfileError(reason instanceof Error ? reason.message : 'Não foi possível confirmar o estado atual do casal.');
    } finally {
      setIsPreparingLeave(false);
    }
  };

  const copyRoomCode = async () => {
    if (!room?.room_id) return;
    try {
      await navigator.clipboard.writeText(room.room_id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setProfileError('Não foi possível copiar o código automaticamente.');
    }
  };

  const memberSince = user?.created_at
    ? new Date(user.created_at).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
    : null;

  return (
    <PageTransition>
      <div className="app-page profile-page">
        <PageHeader
          eyebrow="SEU ESPAÇO"
          title="Perfil"
          description="Suas informações, a história do casal e o jeito que o Love JT aparece para você."
          action={
            <button className="icon-button icon-button--soft" type="button" onClick={() => void refreshProfile()} aria-label="Atualizar perfil">
              <RefreshCw className={isRefreshing ? 'spin' : ''} size={18} />
            </button>
          }
        />

        <section className="profile-hero">
          <Avatar src={previewUrl ?? user?.photo_url} name={user?.username} size="xl" />
          <div>
            <h2>{user?.username ?? 'Seu perfil'}</h2>
            <p>{partner ? `Compartilhando este espaço com ${partner.username ?? 'seu amor'}` : 'Seu espaço no Love JT'}</p>
          </div>
          {!isEditing ? <Button variant="secondary" onClick={() => setIsEditing(true)}>Editar</Button> : null}
        </section>

        <section className="profile-section">
          <header><span><UserRound /></span><div><h2>Minhas informações</h2><p>Dados da sua conta Love JT.</p></div></header>
          <form className="form-stack" onSubmit={saveProfile}>
            {isEditing ? (
              <div className="photo-field photo-field--profile">
                <label className="button button--secondary photo-field__button">
                  <Camera size={17} /><span>Trocar foto</span>
                  <input type="file" accept="image/*" onChange={choosePhoto} />
                </label>
              </div>
            ) : null}
            <label className="field">
              <span>Nome</span>
              <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} disabled={!isEditing} required />
            </label>
            <div className="field">
              <span>Data de nascimento</span>
              <button
                className="event-picker-trigger"
                type="button"
                aria-expanded={datePicker === 'birthdate'}
                disabled={!isEditing}
                onClick={() => setDatePicker('birthdate')}
              >
                <CalendarDays size={17} />
                {birthdate || 'dd/mm/aaaa'}
              </button>
              {datePicker === 'birthdate' ? (
                <div className="date-picker-field__panel">
                  <LoveDatePicker
                    value={birthdateStorage(birthdate) ?? ''}
                    max={localDateInputValue(new Date())}
                    title="Escolha sua data de nascimento"
                    quickNavigation
                    onChange={(value) => setBirthdate(birthdateDisplay(value))}
                    onClose={() => setDatePicker(null)}
                  />
                </div>
              ) : null}
            </div>
            <label className="field">
              <span>E-mail</span>
              <input value={user?.email ?? ''} disabled readOnly />
            </label>
            {photo && !cloudinary.isConfigured() ? <p className="form-warning">Configure o Cloudinary para enviar a nova foto.</p> : null}
            {profileError ? <p className="form-error" role="alert">{profileError}</p> : null}
            {isEditing ? (
              <div className="form-actions">
                <Button type="button" variant="ghost" onClick={cancelEditing} disabled={isSavingProfile}>Cancelar</Button>
                <Button
                  type="submit"
                  icon={<Save size={17} />}
                  isLoading={isSavingProfile}
                  disabled={Boolean(photo && !cloudinary.isConfigured())}
                >
                  Salvar informações
                </Button>
              </div>
            ) : null}
          </form>
        </section>

        <section className="profile-section">
          <header><span><CalendarHeart /></span><div><h2>Nosso relacionamento</h2><p>A data compartilhada que alimenta “Nosso tempo”.</p></div></header>
          <form className="form-stack" onSubmit={saveRelationship}>
            <div className="form-row form-row--save">
              <div className="field">
                <span>Início do relacionamento</span>
                <button
                  className="event-picker-trigger"
                  type="button"
                  aria-expanded={datePicker === 'relationship'}
                  onClick={() => setDatePicker('relationship')}
                >
                  <CalendarDays size={17} />
                  {formatDateOnlyNumeric(relationshipDate) ?? 'Escolher data'}
                </button>
              </div>
              <Button type="submit" variant="secondary" isLoading={isSavingRelationship} disabled={relationshipDate === (room?.relationship_start_date ?? '')}>
                Atualizar
              </Button>
            </div>
            {datePicker === 'relationship' ? (
              <div className="date-picker-field__panel">
                <LoveDatePicker
                  value={relationshipDate}
                  max={localDateInputValue(new Date())}
                  title="Escolha o início do relacionamento"
                  onChange={setRelationshipDate}
                  onClose={() => setDatePicker(null)}
                />
              </div>
            ) : null}
          </form>
          {relationshipError ? <p className="form-error" role="alert">{relationshipError}</p> : null}
        </section>

        <section className="profile-section">
          <header><span><UsersRound /></span><div><h2>Informações do casal</h2><p>O espaço compartilhado de vocês.</p></div></header>
          <div className="couple-info-grid">
            <div className="partner-card">
              <Avatar src={partner?.photo_url} name={partner?.username} size="lg" />
              <div><small>Conectado com</small><strong>{partner?.username ?? 'Seu amor'}</strong></div>
              <span className="status-pill"><i /> Conectados</span>
            </div>
            <dl className="info-list">
              <div><dt>Começaram em</dt><dd>{formatDateOnly(room?.relationship_start_date) ?? 'Ainda não informado'}</dd></div>
              <div>
                <dt>Código do espaço</dt>
                <dd>
                  <code>{room?.room_id ?? '—'}</code>
                  {room?.room_id ? (
                    <button type="button" onClick={() => void copyRoomCode()} aria-label="Copiar código do espaço">
                      {copied ? <Check size={16} /> : <Clipboard size={16} />}
                    </button>
                  ) : null}
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="profile-section">
          <header><span><Palette /></span><div><h2>Personalização</h2><p>Escolha o tom que aparece neste dispositivo.</p></div></header>
          <div className="accent-picker" role="radiogroup" aria-label="Cor de destaque">
            {presets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                role="radio"
                aria-checked={presetId === preset.id}
                className={presetId === preset.id ? 'is-selected' : ''}
                onClick={() => setPreset(preset.id)}
              >
                <span style={{ backgroundColor: preset.colors.primary }}><Check /></span>
                {preset.label}
              </button>
            ))}
          </div>
          <div className="personalization-option">
            <div>
              <strong>Card do início preenchido</strong>
              <span>Usa a cor escolhida como fundo do card “Nosso tempo”.</span>
            </div>
            <button
              className="preference-switch"
              type="button"
              role="switch"
              aria-checked={isHomeCardFilled}
              aria-label="Card do início preenchido"
              onClick={() => setHomeCardFilled(!isHomeCardFilled)}
            >
              <span aria-hidden="true" />
            </button>
          </div>
        </section>

        {canInstall || showIosInstructions ? (
          <section className="profile-section install-section">
            <header><span><MonitorDown /></span><div><h2>Instalar Love JT</h2><p>Tenha o espaço de vocês sempre à mão.</p></div></header>
            {canInstall ? (
              <Button variant="secondary" icon={<MonitorDown size={17} />} onClick={() => void install()}>
                Instalar Love JT
              </Button>
            ) : (
              <p className="install-section__instructions">Para instalar: Compartilhar → Adicionar à Tela de Início</p>
            )}
          </section>
        ) : null}

        <section className="profile-section profile-section--account">
          <header><span><HeartHandshake /></span><div><h2>Conta</h2><p>{memberSince ? `No Love JT desde ${memberSince}.` : 'Sua conta Love JT.'}</p></div></header>
          <div className="account-actions">
            <Button variant="secondary" icon={<LogOut size={17} />} onClick={() => void signOut()}>Sair da conta</Button>
            <Button
              variant="danger"
              icon={<UsersRound size={17} />}
              isLoading={isPreparingLeave}
              onClick={() => void prepareLeave()}
            >
              Sair do espaço compartilhado
            </Button>
          </div>
        </section>

        <Modal
          isOpen={leaveOpen}
          onClose={() => setLeaveOpen(false)}
          title="Sair do espaço de vocês?"
          description={
            leaveWillDeleteContent
              ? 'Você é a última pessoa neste espaço. Confirmar remove a sala, as memórias e o recado compartilhado dela.'
              : 'Sua conta será desconectada e voltará à etapa de conexão. O espaço compartilhado permanece com seu amor.'
          }
          size="sm"
          footer={
            <>
              <Button variant="ghost" onClick={() => setLeaveOpen(false)} disabled={isLeaving}>Cancelar</Button>
              <Button variant="danger" isLoading={isLeaving} onClick={() => void leaveSpace()}>Confirmar saída</Button>
            </>
          }
        >
          <p className="modal-warning">Confirme apenas se você realmente quer desconectar sua conta deste casal.</p>
        </Modal>
      </div>
    </PageTransition>
  );
}
