import {
  AppWindow,
  ArrowLeft,
  CalendarDays,
  Camera,
  Check,
  Clipboard,
  HeartHandshake,
  IdCard,
  Images,
  LogOut,
  Monitor,
  MonitorDown,
  Moon,
  Palette,
  RefreshCw,
  Save,
  Sun,
  UserRound,
  UsersRound
} from 'lucide-react';
import { type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { Avatar } from '../../components/common/Avatar';
import { Button } from '../../components/common/Button';
import { LOVE_COLOR_PRESETS, LoveColorPicker, type LoveColorOption } from '../../components/common/LoveColorPicker';
import { LoveDatePicker } from '../../components/common/LoveDatePicker';
import { DatePickerSurface } from '../../components/common/DatePickerSurface';
import { Modal } from '../../components/common/Modal';
import { PageHeader } from '../../components/common/PageHeader';
import { TextAreaField, TextField } from '../../components/common/TextField';
import { PageTransition } from '../../components/motion/LoveMotion';
import { useAppServices } from '../../services/AppServicesProvider';
import { getCloudinaryImageUrl } from '../../services/posts';
import { updatePwaAndReload } from '../../services/pwaUpdate';
import { useLoveTheme } from '../../theme/LoveThemeProvider';
import type { ProfileCardStyle, UpdateProfileInput } from '../../types/domain';
import { formatDateOnly, formatDateOnlyNumeric, localDateInputValue, parseDateOnly } from '../../utils/date';
import { handleRadioGroupKeyDown } from '../../utils/radioKeyboard';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { useSupabaseAuth } from '../auth/SupabaseAuthProvider';
import { usePwaInstall } from '../pwa/PwaInstallProvider';
import { PartnerProfileSheet, profileAge } from './PartnerProfileSheet';
import { SettingsCardHeader, SettingsNavigationRow, SettingsSection, SettingsSubpage } from './SettingsComponents';

export type ProfileSettingsView =
  | 'hub'
  | 'profile'
  | 'account'
  | 'appearance'
  | 'profile-gallery'
  | 'profile-card'
  | 'application';

function birthdateDisplay(value?: string | null) {
  return formatDateOnlyNumeric(value) ?? '';
}

function birthdateStorage(value: string) {
  const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const stored = `${match[3]}-${match[2]}-${match[1]}`;
  return parseDateOnly(stored) ? stored : null;
}

const APP_BACKGROUND_COLOR_OPTIONS: readonly LoveColorOption[] = [
  { value: '#FFFFFF', label: 'Padrão', color: '#FFFFFF' },
  { value: '#F8F2F4', label: 'Rosé suave', color: '#F8F2F4' },
  { value: '#F0F3F8', label: 'Azul suave', color: '#F0F3F8' },
  { value: '#F6F1E8', label: 'Areia', color: '#F6F1E8' },
  { value: '#171419', label: 'Noite', color: '#171419' }
];

export function ProfilePage({ view, onRequestClose }: { view: ProfileSettingsView; onRequestClose?: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { signOut } = useSupabaseAuth();
  const { users, rooms, cloudinary, profiles } = useAppServices();
  const {
    userId,
    user,
    room,
    partner,
    refresh,
    setResolvedUser,
    setResolvedRoom
  } = useSessionBootstrap();
  const {
    accent,
    appearanceMode,
    appBackgroundColor,
    resolvedAppBackgroundColor,
    darkBackgroundStyle,
    customColor,
    isHomeCardFilled,
    profileGalleryLayout,
    presetId,
    resolvedAppearance,
    setAppearanceMode,
    setAppBackgroundColor,
    setDarkBackgroundStyle,
    setCustomColor,
    setHomeCardFilled,
    setProfileGalleryLayout,
    setPreset,
    presets
  } = useLoveTheme();
  const { canInstall, showIosInstructions, install } = usePwaInstall();

  const [name, setName] = useState(user?.username ?? '');
  const [birthdate, setBirthdate] = useState(() => birthdateDisplay(user?.birthdate));
  const [relationshipDate, setRelationshipDate] = useState(room?.relationship_start_date ?? '');
  const [photo, setPhoto] = useState<File | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSavingRelationship, setIsSavingRelationship] = useState(false);
  const [isSavingProfileCard, setIsSavingProfileCard] = useState(false);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const checkingUpdateRef = useRef(false);
  const [isPreparingLeave, setIsPreparingLeave] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveWillDeleteContent, setLeaveWillDeleteContent] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [relationshipError, setRelationshipError] = useState<string | null>(null);
  const [datePicker, setDatePicker] = useState<'birthdate' | 'relationship' | null>(null);
  const birthdateRef = useRef<HTMLButtonElement>(null);
  const relationshipRef = useRef<HTMLButtonElement>(null);
  const [profileSheetTarget, setProfileSheetTarget] = useState<'self' | 'partner' | null>(null);
  const [profileBio, setProfileBio] = useState(user?.profile_bio ?? '');
  const [profileTagline, setProfileTagline] = useState(user?.profile_tagline ?? '');
  const [profileCardStyle, setProfileCardStyle] = useState<ProfileCardStyle>(user?.profile_card_style ?? 'minimal');
  const [profileCardColor, setProfileCardColor] = useState(user?.profile_card_color ?? accent.primary);

  const previewUrl = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  useEffect(() => {
    setName(user?.username ?? '');
    setBirthdate(birthdateDisplay(user?.birthdate));
    setProfileBio(user?.profile_bio ?? '');
    setProfileTagline(user?.profile_tagline ?? '');
    setProfileCardStyle(user?.profile_card_style ?? 'minimal');
    setProfileCardColor(user?.profile_card_color ?? accent.primary);
  }, [accent.primary, user?.birthdate, user?.profile_bio, user?.profile_card_color, user?.profile_card_style, user?.profile_tagline, user?.username]);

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
      let updatedUser = user;
      if (photo) {
        if (!room?.room_id) throw new Error('Seu espaço compartilhado ainda não está disponível.');
        const uploaded = await cloudinary.uploadMemoryImage(photo, room.room_id);
        updatedUser = await profiles.setImage(userId, 'avatar', uploaded.assetId) ?? updatedUser;
      }
      if (Object.keys(changes).length > 0) updatedUser = await users.update(userId, changes);
      setResolvedUser(updatedUser);
      profiles.invalidate(userId);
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

  const saveProfileCard = async (event: FormEvent) => {
    event.preventDefault();
    if (!userId) return;
    setIsSavingProfileCard(true);
    setProfileError(null);
    try {
      const updated = await users.update(userId, {
        profile_bio: profileBio.trim() || null,
        profile_tagline: profileTagline.trim() || null,
        profile_card_style: profileCardStyle,
        profile_card_color: profileCardColor
      });
      setResolvedUser(updated);
    } catch (reason) {
      setProfileError(reason instanceof Error ? reason.message : 'Não foi possível salvar seu card de perfil.');
    } finally {
      setIsSavingProfileCard(false);
    }
  };

  const checkForAppUpdate = async () => {
    if (checkingUpdateRef.current) return;
    checkingUpdateRef.current = true;
    setIsCheckingUpdate(true);
    await updatePwaAndReload();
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
    } catch {
      setProfileError('Não foi possível copiar o código automaticamente.');
    }
  };

  const openSubpage = (path: string) => {
    navigate(path, { state: { fromSettingsHub: true, backgroundLocation: location } });
  };
  const returnToProfile = () => {
    if (onRequestClose) {
      onRequestClose();
      return;
    }
    navigate('/app/profile');
  };
  const returnToSettings = () => {
    if (onRequestClose) {
      onRequestClose();
      return;
    }
    const state = location.state as { fromSettingsHub?: boolean } | null;
    if (state?.fromSettingsHub) navigate(-1);
    else navigate('/app/profile/settings', { replace: true });
  };

  const memberSince = user?.created_at
    ? new Date(user.created_at).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
    : null;
  const formattedBirthdate = formatDateOnly(user?.birthdate, { day: 'numeric', month: 'long', year: 'numeric' });
  const age = profileAge(user?.birthdate);
  const appearanceLabel = appearanceMode === 'system' ? 'Sistema' : appearanceMode === 'dark' ? 'Escuro' : 'Claro';
  const accentLabel = presetId === 'custom' ? 'Personalizada' : presets.find((preset) => preset.id === presetId)?.label ?? 'Vinho';
  const accentColorOptions = useMemo(() => presets.map((preset) => ({
    value: preset.id,
    label: preset.label,
    color: preset.colors.primary
  })), [presets]);
  const appBackgroundUsesCustom = !APP_BACKGROUND_COLOR_OPTIONS.some((option) => option.value === appBackgroundColor.toUpperCase());
  const profileCardUsesCustom = !LOVE_COLOR_PRESETS.some((option) => option.value === profileCardColor.toUpperCase());
  const avatarSource = user?.avatar_url ?? user?.photo_url;
  const avatarThumbnail = avatarSource ? getCloudinaryImageUrl(avatarSource, 'thumbnail') : null;

  if (view === 'hub') {
    return (
      <PageTransition>
        <div className="app-page settings-page settings-hub-page">
          <PageHeader
            eyebrow="CONFIGURAÇÕES"
            title="Seu Love JT, do seu jeito"
            description="Encontre cada preferência em um lugar claro e fácil de acessar."
            action={(
              <button className="settings-hub-close" type="button" onClick={returnToProfile} aria-label="Voltar ao perfil">
                <ArrowLeft aria-hidden="true" />
              </button>
            )}
          />
          <SettingsSection title="SUA CONTA">
            <SettingsNavigationRow icon={UserRound} title="Perfil" description="Nome, foto e dados pessoais" onClick={() => openSubpage('/app/profile/settings/profile')} />
            <SettingsNavigationRow icon={HeartHandshake} title="Conta e espaço" description="Relacionamento, conexão e sessão" onClick={() => openSubpage('/app/profile/settings/account')} />
          </SettingsSection>
          <SettingsSection title="PERSONALIZAÇÃO">
            <SettingsNavigationRow icon={Palette} title="Aparência do app" description="Tema, cores e fundo" detail={`${appearanceLabel} · ${accentLabel}`} onClick={() => openSubpage('/app/profile/settings/appearance')} />
            <SettingsNavigationRow icon={Images} title="Perfil e galeria" description="Como suas fotos são organizadas" detail={profileGalleryLayout === 'grid' ? 'Grade' : 'Dinâmico'} onClick={() => openSubpage('/app/profile/settings/profile-gallery')} />
            <SettingsNavigationRow icon={IdCard} title="Meu card de perfil" description="Frase, biografia, estilo e cor" onClick={() => openSubpage('/app/profile/settings/profile-card')} />
          </SettingsSection>
          <SettingsSection title="APLICATIVO">
            <SettingsNavigationRow icon={AppWindow} title="Love JT no dispositivo" description="Instalação e atualizações" onClick={() => openSubpage('/app/profile/settings/application')} />
          </SettingsSection>
        </div>
      </PageTransition>
    );
  }

  if (view === 'profile') {
    return (
      <SettingsSubpage title="Perfil" description="Seus dados pessoais e sua foto no Love JT." onBack={returnToSettings}>
        <section className="profile-presentation-card settings-profile-summary">
          <span className="profile-presentation-card__glow" aria-hidden="true" />
          <button className="profile-presentation-card__avatar-button" type="button" onClick={() => setProfileSheetTarget('self')} aria-label="Abrir meu card de perfil">
            <Avatar src={previewUrl ?? avatarThumbnail} name={user?.username} size="xl" />
          </button>
          <button className="profile-presentation-card__identity" type="button" onClick={() => setProfileSheetTarget('self')} aria-label="Abrir meu card de perfil">
            <span className="eyebrow">PERFIL PESSOAL</span>
            <h2>{user?.username ?? 'Seu perfil'}</h2>
            <div className="profile-presentation-card__details">
              {formattedBirthdate ? <span><CalendarDays />{formattedBirthdate}</span> : null}
              {age !== null ? <span>{age} {age === 1 ? 'ano' : 'anos'}</span> : null}
            </div>
            <p>{partner ? `Compartilhando este espaço com ${partner.username ?? 'seu amor'}` : 'Seu espaço no Love JT'}</p>
          </button>
          <button className="profile-presentation-card__edit" type="button" onClick={() => setIsEditing(true)}>Editar</button>
        </section>
        <section className="settings-content-card">
          <SettingsCardHeader icon={UserRound} title="Minhas informações" description="Dados pessoais e acesso à edição." />
          {isEditing ? (
            <form className="form-stack" onSubmit={saveProfile}>
              <div className="photo-field photo-field--profile"><label className="button button--secondary photo-field__button"><Camera size={17} /><span>Trocar foto</span><input type="file" accept="image/*" onChange={choosePhoto} /></label></div>
              <TextField label="Nome" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required />
              <div className="field">
                <span>Data de nascimento</span>
                <button ref={birthdateRef} className="event-picker-trigger" type="button" aria-haspopup="dialog" aria-expanded={datePicker === 'birthdate'} onClick={() => setDatePicker('birthdate')}><CalendarDays size={17} />{birthdate || 'dd/mm/aaaa'}</button>
                <DatePickerSurface isOpen={datePicker === 'birthdate'} anchorRef={birthdateRef} ariaLabel="Escolha sua data de nascimento" onClose={() => setDatePicker(null)}><LoveDatePicker value={birthdateStorage(birthdate) ?? ''} max={localDateInputValue(new Date())} title="Escolha sua data de nascimento" quickNavigation onChange={(value) => setBirthdate(birthdateDisplay(value))} onClose={() => setDatePicker(null)} /></DatePickerSurface>
              </div>
              <TextField label="E-mail" value={user?.email ?? ''} disabled readOnly />
              {photo && !cloudinary.isConfigured() ? <p className="form-warning">Configure o Cloudinary para enviar a nova foto.</p> : null}
              {profileError ? <p className="form-error" role="alert">{profileError}</p> : null}
              <div className="form-actions"><Button type="button" variant="ghost" onClick={cancelEditing} disabled={isSavingProfile}>Cancelar</Button><Button type="submit" icon={<Save size={17} />} isLoading={isSavingProfile} disabled={Boolean(photo && !cloudinary.isConfigured())}>Salvar informações</Button></div>
            </form>
          ) : (
            <div className="profile-readonly-list">
              <div><span>Nome</span><strong>{user?.username ?? 'Não informado'}</strong></div>
              <div><span>Nascimento</span><strong>{formattedBirthdate ?? 'Não informado'}</strong></div>
              <div><span>E-mail</span><strong>{user?.email ?? 'Não informado'}</strong></div>
              <Button variant="secondary" onClick={() => setIsEditing(true)}>Editar informações</Button>
            </div>
          )}
        </section>
        <PartnerProfileSheet user={user} isOwnProfile isOpen={profileSheetTarget === 'self'} onClose={() => setProfileSheetTarget(null)} />
      </SettingsSubpage>
    );
  }

  if (view === 'account') {
    return (
      <SettingsSubpage title="Conta e espaço" description="Gerencie o relacionamento, a conexão e sua sessão." onBack={returnToSettings}>
        {profileError ? <p className="form-error" role="alert">{profileError}</p> : null}
        <section className="settings-content-card">
          <SettingsCardHeader icon={CalendarDays} title="Nosso relacionamento" description="A data que alimenta “Nosso tempo”." />
          <form className="form-stack" onSubmit={saveRelationship}>
            <div className="form-row form-row--save"><div className="field"><span>Início do relacionamento</span><button ref={relationshipRef} className="event-picker-trigger" type="button" aria-haspopup="dialog" aria-expanded={datePicker === 'relationship'} onClick={() => setDatePicker('relationship')}><CalendarDays size={17} />{formatDateOnlyNumeric(relationshipDate) ?? 'Escolher data'}</button></div><Button type="submit" variant="secondary" isLoading={isSavingRelationship} disabled={relationshipDate === (room?.relationship_start_date ?? '')}>Atualizar</Button></div>
            <DatePickerSurface isOpen={datePicker === 'relationship'} anchorRef={relationshipRef} ariaLabel="Escolha o início do relacionamento" onClose={() => setDatePicker(null)}><LoveDatePicker value={relationshipDate} max={localDateInputValue(new Date())} title="Escolha o início do relacionamento" onChange={setRelationshipDate} onClose={() => setDatePicker(null)} /></DatePickerSurface>
          </form>
          {relationshipError ? <p className="form-error" role="alert">{relationshipError}</p> : null}
        </section>
        <section className="settings-content-card">
          <SettingsCardHeader icon={UsersRound} title="Informações do casal" description="O espaço compartilhado de vocês." />
          <div className="couple-info-grid">
            <button className="partner-card" type="button" onClick={() => setProfileSheetTarget('partner')}><Avatar src={partner?.photo_url} name={partner?.username} size="lg" /><div><small>Conectado com</small><strong>{partner?.username ?? 'Seu amor'}</strong></div><span className="status-pill"><i /> Conectados</span></button>
            <dl className="info-list">
              <div><dt>Começaram em</dt><dd>{formatDateOnly(room?.relationship_start_date) ?? 'Ainda não informado'}</dd></div>
              {room?.invite_closed ? <div><dt>Convites</dt><dd>Encerrados</dd></div> : (
                <div><dt>Código do espaço</dt><dd><code>{room?.room_id ?? '—'}</code>{room?.room_id ? <button type="button" onClick={() => void copyRoomCode()} aria-label="Copiar código do espaço">{copied ? <Check size={16} /> : <Clipboard size={16} />}</button> : null}</dd></div>
              )}
            </dl>
          </div>
        </section>
        <section className="settings-content-card settings-content-card--danger">
          <SettingsCardHeader icon={HeartHandshake} title="Conta" description={memberSince ? `No Love JT desde ${memberSince}.` : 'Sua conta Love JT.'} />
          <div className="account-actions">
            <Button variant="secondary" icon={<LogOut size={17} />} onClick={() => void signOut()}>Sair da conta</Button>
            {!room?.single_member_access ? <Button variant="danger" icon={<UsersRound size={17} />} isLoading={isPreparingLeave} onClick={() => void prepareLeave()}>Sair do espaço compartilhado</Button> : null}
          </div>
        </section>
        <Modal isOpen={leaveOpen} onClose={() => setLeaveOpen(false)} title="Sair do espaço de vocês?" description={leaveWillDeleteContent ? 'Você é a última pessoa neste espaço. Confirmar remove a sala, as memórias e o recado compartilhado dela.' : 'Sua conta será desconectada e voltará à etapa de conexão. O espaço compartilhado permanece com seu amor.'} size="sm" footer={<><Button variant="ghost" onClick={() => setLeaveOpen(false)} disabled={isLeaving}>Cancelar</Button><Button variant="danger" isLoading={isLeaving} onClick={() => void leaveSpace()}>Confirmar saída</Button></>}><p className="modal-warning">Confirme apenas se você realmente quer desconectar sua conta deste casal.</p></Modal>
        <PartnerProfileSheet user={partner} isOwnProfile={false} isOpen={profileSheetTarget === 'partner'} onClose={() => setProfileSheetTarget(null)} />
      </SettingsSubpage>
    );
  }

  if (view === 'appearance') {
    return (
      <SettingsSubpage title="Aparência do app" description="Personalize cores e o estilo global do Love JT." onBack={returnToSettings}>
        <section className="settings-content-card settings-content-card--quiet">
          <div className="appearance-group">
            <p className="appearance-group__label">TEMA</p>
            <div className="appearance-mode-picker" role="radiogroup" onKeyDown={handleRadioGroupKeyDown} aria-label="Aparência do aplicativo">
              <button type="button" role="radio" aria-checked={appearanceMode === 'light'} tabIndex={appearanceMode === 'light' ? 0 : -1} className={appearanceMode === 'light' ? 'is-selected' : ''} onClick={() => setAppearanceMode('light')}><Sun size={17} /><span>Claro</span></button>
              <button type="button" role="radio" aria-checked={appearanceMode === 'dark'} tabIndex={appearanceMode === 'dark' ? 0 : -1} className={appearanceMode === 'dark' ? 'is-selected' : ''} onClick={() => setAppearanceMode('dark')}><Moon size={17} /><span>Escuro</span></button>
              <button type="button" role="radio" aria-checked={appearanceMode === 'system'} tabIndex={appearanceMode === 'system' ? 0 : -1} className={appearanceMode === 'system' ? 'is-selected' : ''} onClick={() => setAppearanceMode('system')}><Monitor size={17} /><span>Sistema</span></button>
            </div>
          </div>
          {resolvedAppearance === 'dark' ? (
            <div className="appearance-group"><p className="appearance-group__label">ESTILO DO FUNDO ESCURO</p><div className="dark-background-picker" role="radiogroup" onKeyDown={handleRadioGroupKeyDown} aria-label="Estilo do fundo escuro">
              {([['black', 'Preto', 'Base quase preta'], ['dark', 'Escuro', 'Preto suave neutro'], ['gray', 'Cinza', 'Grafite neutro']] as const).map(([value, label, description]) => <button key={value} type="button" role="radio" aria-checked={darkBackgroundStyle === value} tabIndex={darkBackgroundStyle === value ? 0 : -1} className={darkBackgroundStyle === value ? 'is-selected' : ''} onClick={() => setDarkBackgroundStyle(value)}><span className={`dark-background-picker__swatch is-${value}`} aria-hidden="true" /><span><strong>{label}</strong><small>{description}</small></span></button>)}
            </div></div>
          ) : null}
        </section>
        <section className="settings-content-card settings-content-card--quiet">
          <div className="appearance-group"><p className="appearance-group__label">CORES</p>
            <LoveColorPicker label="Cor principal" value={presetId} previewColor={accent.primary} options={accentColorOptions} customColor={customColor} customSelected={presetId === 'custom'} panelPresentation="bottom-sheet" onSelect={(value) => { const preset = presets.find((option) => option.id === value); if (preset) setPreset(preset.id); }} onCustomColorChange={setCustomColor} />
            <LoveColorPicker label="Cor de fundo do app" value={appBackgroundColor} previewColor={resolvedAppBackgroundColor} options={APP_BACKGROUND_COLOR_OPTIONS} customColor={resolvedAppBackgroundColor} customSelected={appBackgroundUsesCustom} panelPresentation="bottom-sheet" onSelect={(value) => { if (value) setAppBackgroundColor(value); }} onCustomColorChange={setAppBackgroundColor} />
          </div>
        </section>
        <section className="settings-content-card settings-content-card--quiet">
          <div className="appearance-group"><p className="appearance-group__label">PREVIEW</p><div className="appearance-preview" aria-label={`Prévia no modo ${resolvedAppearance === 'dark' ? 'escuro' : 'claro'}`}><div className="appearance-preview__topline"><i /><i /><i /></div><div className="appearance-preview__content"><span><HeartHandshake /></span><div><strong>Nosso cantinho</strong><small>{resolvedAppearance === 'dark' ? 'Modo escuro' : 'Modo claro'} · cor aplicada ao vivo</small></div><span className="appearance-preview__action">Abrir</span></div></div></div>
        </section>
        <section className="settings-content-card settings-content-card--quiet">
          <p className="appearance-group__label">CARDS</p>
          <div className="personalization-option settings-toggle-row"><div><strong>Card do início preenchido</strong><span>Usa a cor escolhida como fundo do card “Nosso tempo”.</span></div><button className="preference-switch" type="button" role="switch" aria-checked={isHomeCardFilled} aria-label="Card do início preenchido" onClick={() => setHomeCardFilled(!isHomeCardFilled)}><span aria-hidden="true" /></button></div>
        </section>
      </SettingsSubpage>
    );
  }

  if (view === 'profile-gallery') {
    return (
      <SettingsSubpage title="Perfil e galeria" description="Escolha como seu perfil aparece para você e seu amor." onBack={returnToSettings}>
        <section className="settings-content-card settings-content-card--quiet">
          <div className="appearance-group profile-gallery-layout-setting settings-gallery-setting">
            <div><span className="appearance-group__label">LAYOUT DAS FOTOS</span><strong>Organização da galeria</strong><p>A escolha é aplicada ao seu perfil sem alterar suas fotos.</p></div>
            <div className="appearance-mode-picker profile-gallery-layout-picker" role="radiogroup" onKeyDown={handleRadioGroupKeyDown} aria-label="Layout das fotos do perfil">
              <button type="button" role="radio" aria-checked={profileGalleryLayout === 'dynamic'} tabIndex={profileGalleryLayout === 'dynamic' ? 0 : -1} className={profileGalleryLayout === 'dynamic' ? 'is-selected' : ''} onClick={() => setProfileGalleryLayout('dynamic')}><span className="profile-gallery-layout-icon is-dynamic" aria-hidden="true"><i /><i /><i /><i /></span><span>Dinâmico</span></button>
              <button type="button" role="radio" aria-checked={profileGalleryLayout === 'grid'} tabIndex={profileGalleryLayout === 'grid' ? 0 : -1} className={profileGalleryLayout === 'grid' ? 'is-selected' : ''} onClick={() => setProfileGalleryLayout('grid')}><span className="profile-gallery-layout-icon is-grid" aria-hidden="true"><i /><i /><i /><i /></span><span>Grade</span></button>
            </div>
          </div>
        </section>
      </SettingsSubpage>
    );
  }

  if (view === 'profile-card') {
    return (
      <SettingsSubpage title="Meu card de perfil" description="Defina como seu perfil aparece para seu amor." onBack={returnToSettings}>
        <form className="settings-profile-card-form" onSubmit={saveProfileCard}>
          <section className="settings-form-section"><p className="appearance-group__label">FRASE CURTA</p><TextField label="Frase curta (opcional)" labelClassName="sr-only" value={profileTagline} onChange={(event) => setProfileTagline(event.target.value)} maxLength={60} placeholder="Um apelido ou frase especial" /></section>
          <section className="settings-form-section"><p className="appearance-group__label">BIOGRAFIA</p><TextAreaField label="Biografia" labelClassName="sr-only" value={profileBio} onChange={(event) => setProfileBio(event.target.value)} maxLength={240} rows={4} placeholder="Conte um pouquinho sobre você" supportingText={`${profileBio.length}/240`} supportingTextClassName="character-count" /></section>
          <section className="settings-form-section"><fieldset className="profile-card-style-picker"><legend className="appearance-group__label">ESTILO VISUAL</legend>{(['minimal', 'romantic', 'colorful'] as const).map((style) => <button key={style} type="button" className={profileCardStyle === style ? 'is-selected' : ''} onClick={() => setProfileCardStyle(style)}>{style === 'minimal' ? 'Minimalista' : style === 'romantic' ? 'Romântico' : 'Colorido'}</button>)}</fieldset></section>
          <section className="settings-form-section"><p className="appearance-group__label">COR</p><LoveColorPicker label="Cor do card" value={profileCardColor} previewColor={profileCardColor} options={LOVE_COLOR_PRESETS} customColor={profileCardColor} customSelected={profileCardUsesCustom} panelPresentation="bottom-sheet" onSelect={(value) => { if (value) setProfileCardColor(value); }} onCustomColorChange={setProfileCardColor} /></section>
          {profileError ? <p className="form-error" role="alert">{profileError}</p> : null}
          <div className="settings-save-action"><Button type="submit" variant="secondary" isLoading={isSavingProfileCard} fullWidth>Salvar meu card</Button></div>
        </form>
      </SettingsSubpage>
    );
  }

  return (
    <SettingsSubpage title="Love JT no dispositivo" description="Instalação e atualizações do aplicativo." onBack={returnToSettings}>
      <section className="settings-content-card">
        <SettingsCardHeader icon={RefreshCw} title="Atualizações" description="Busque a versão mais recente disponível." />
        <Button variant="secondary" icon={<RefreshCw size={17} />} isLoading={isCheckingUpdate} onClick={() => void checkForAppUpdate()} fullWidth>Buscar atualização</Button>
      </section>
      {canInstall || showIosInstructions ? <section className="settings-content-card"><SettingsCardHeader icon={MonitorDown} title="Instalar Love JT" description="Tenha o espaço de vocês sempre à mão." />{canInstall ? <Button variant="secondary" icon={<MonitorDown size={17} />} onClick={() => void install()} fullWidth>Instalar Love JT</Button> : <p className="install-section__instructions">Para instalar: Compartilhar → Adicionar à Tela de Início</p>}</section> : null}
    </SettingsSubpage>
  );
}
