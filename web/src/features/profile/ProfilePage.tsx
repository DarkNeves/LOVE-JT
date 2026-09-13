import {
  CalendarDays,
  CalendarHeart,
  Camera,
  Check,
  ChevronDown,
  Clipboard,
  HeartHandshake,
  Heart,
  LogOut,
  Monitor,
  MonitorDown,
  Moon,
  Palette,
  Save,
  Sun,
  UserRound,
  UsersRound
} from 'lucide-react';
import { type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react';

import { Avatar } from '../../components/common/Avatar';
import { Button } from '../../components/common/Button';
import { LoveDatePicker } from '../../components/common/LoveDatePicker';
import { Modal } from '../../components/common/Modal';
import { PageHeader } from '../../components/common/PageHeader';
import { PageTransition } from '../../components/motion/LoveMotion';
import { useAppServices } from '../../services/AppServicesProvider';
import {
  readNotificationIconPreference,
  saveNotificationIconPreference,
  type NotificationIconStyle
} from '../../services/notificationIconPreference';
import { updatePwaAndReload } from '../../services/pwaUpdate';
import type { ProfileCardStyle, UpdateProfileInput } from '../../types/domain';
import { useLoveTheme } from '../../theme/LoveThemeProvider';
import { formatDateOnly, formatDateOnlyNumeric, getRelationshipDetails, localDateInputValue, parseDateOnly } from '../../utils/date';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { usePwaInstall } from '../pwa/PwaInstallProvider';
import { useSupabaseAuth } from '../auth/SupabaseAuthProvider';
import { PartnerProfileSheet, profileAge } from './PartnerProfileSheet';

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
  const {
    accent,
    appearanceMode,
    darkBackgroundStyle,
    customColor,
    isHomeCardFilled,
    presetId,
    resolvedAppearance,
    setAppearanceMode,
    setDarkBackgroundStyle,
    setCustomColor,
    setHomeCardFilled,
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
  const [profileError, setProfileError] = useState<string | null>(null);
  const [relationshipError, setRelationshipError] = useState<string | null>(null);
  const [datePicker, setDatePicker] = useState<'birthdate' | 'relationship' | null>(null);
  const [expandedSection, setExpandedSection] = useState<'personal' | 'relationship' | 'couple' | 'appearance' | null>(null);
  const [profileSheetTarget, setProfileSheetTarget] = useState<'self' | 'partner' | null>(null);
  const [profileBio, setProfileBio] = useState(user?.profile_bio ?? '');
  const [profileTagline, setProfileTagline] = useState(user?.profile_tagline ?? '');
  const [profileCardStyle, setProfileCardStyle] = useState<ProfileCardStyle>(user?.profile_card_style ?? 'minimal');
  const [profileCardColor, setProfileCardColor] = useState(user?.profile_card_color ?? '#7A3148');
  const [notificationIconStyle, setNotificationIconStyle] = useState<NotificationIconStyle>(readNotificationIconPreference);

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
    setProfileCardColor(user?.profile_card_color ?? '#7A3148');
  }, [user?.birthdate, user?.profile_bio, user?.profile_card_color, user?.profile_card_style, user?.profile_tagline, user?.username]);
  useEffect(() => {
    setRelationshipDate(room?.relationship_start_date ?? '');
  }, [room?.relationship_start_date]);

  const chooseNotificationIcon = (style: NotificationIconStyle) => {
    setNotificationIconStyle(style);
    void saveNotificationIconPreference(style).catch(() => undefined);
  };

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
    setExpandedSection(null);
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
      setExpandedSection(null);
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
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setProfileError('Não foi possível copiar o código automaticamente.');
    }
  };

  const memberSince = user?.created_at
    ? new Date(user.created_at).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
    : null;
  const formattedBirthdate = formatDateOnly(user?.birthdate, { day: 'numeric', month: 'long', year: 'numeric' });
  const age = profileAge(user?.birthdate);
  const appearanceLabel = appearanceMode === 'system' ? 'Sistema' : appearanceMode === 'dark' ? 'Escuro' : 'Claro';
  const accentLabel = presetId === 'custom' ? 'Personalizada' : presets.find((preset) => preset.id === presetId)?.label ?? 'Vinho';
  const relationship = getRelationshipDetails(room?.relationship_start_date);
  const partnerAge = profileAge(partner?.birthdate);

  const toggleSection = (section: 'personal' | 'relationship' | 'couple' | 'appearance') => {
    setExpandedSection((current) => current === section ? null : section);
    setDatePicker(null);
  };

  return (
    <PageTransition>
      <div className="app-page profile-page">
        <PageHeader
          eyebrow="SEU ESPAÇO"
          title="Perfil"
          description="Suas informações, a história do casal e o jeito que o Love JT aparece para você."
          action={
            <div className="profile-update-control">
              <button className="profile-update-button" type="button" onClick={() => void checkForAppUpdate()} disabled={isCheckingUpdate} aria-label="Buscar atualização do aplicativo">F5</button>
              {isCheckingUpdate ? <span role="status">Buscando atualização…</span> : null}
            </div>
          }
        />

        <section className="profile-presentation-card">
          <span className="profile-presentation-card__glow" aria-hidden="true" />
          <button className="profile-presentation-card__avatar-button" type="button" onClick={() => setProfileSheetTarget('self')} aria-label="Abrir meu card de perfil">
            <Avatar src={previewUrl ?? user?.photo_url} name={user?.username} size="xl" />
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
          <button
            className="profile-presentation-card__edit"
            type="button"
            onClick={() => {
              setIsEditing(true);
              setExpandedSection('personal');
            }}
          >Editar</button>
        </section>
        <section className="couple-summary-card" aria-labelledby="couple-summary-title">
          <div className="couple-summary-card__hearts" aria-hidden="true">
            <Heart fill="currentColor" /><Heart fill="currentColor" /><Heart fill="currentColor" /><Heart fill="currentColor" /><Heart fill="currentColor" />
          </div>
          <span className="eyebrow">CASAL</span>
          <div className="couple-summary-card__avatars">
            <div className="couple-summary-card__person couple-summary-card__person--self">
              {age !== null ? <span>{age} {age === 1 ? 'ano' : 'anos'}</span> : null}
              <button type="button" onClick={() => setProfileSheetTarget('self')} aria-label={`Abrir perfil de ${user?.username ?? 'você'}`}>
                <Avatar src={user?.photo_url} name={user?.username} size="lg" />
              </button>
            </div>
            <span aria-hidden="true"><Heart size={17} fill="currentColor" /></span>
            <div className="couple-summary-card__person couple-summary-card__person--partner">
              <button type="button" onClick={() => setProfileSheetTarget('partner')} aria-label={`Abrir perfil de ${partner?.username ?? 'seu amor'}`} disabled={!partner}>
                <Avatar src={partner?.photo_url} name={partner?.username} size="lg" />
              </button>
              {partnerAge !== null ? <span>{partnerAge} {partnerAge === 1 ? 'ano' : 'anos'}</span> : null}
            </div>
          </div>
          <h2 id="couple-summary-title">{user?.username ?? 'Você'} &amp; {partner?.username ?? 'seu amor'}</h2>
          {relationship ? (
            <div className="couple-summary-card__relationship">
              <strong>{relationship.isFuture ? `Começa em ${relationship.duration}` : `Juntos há ${relationship.duration}`}</strong>
              <span>{relationship.isFuture ? 'A partir de' : 'Desde'} {relationship.formattedDate}</span>
            </div>
          ) : <p>A história de vocês, reunida em um só lugar.</p>}
        </section>
        {profileError && !isEditing ? <p className="form-error profile-page__error" role="alert">{profileError}</p> : null}

        <section className={expandedSection === 'personal' ? 'profile-section profile-accordion is-expanded' : 'profile-section profile-accordion'}>
          <button className="profile-accordion__trigger" type="button" aria-expanded={expandedSection === 'personal'} onClick={() => toggleSection('personal')}>
            <span><UserRound /></span><div><h2>Minhas informações</h2><p>Dados pessoais e acesso à edição.</p></div><ChevronDown />
          </button>
          <div
            className="profile-accordion__body"
            aria-hidden={expandedSection !== 'personal'}
            inert={expandedSection !== 'personal'}
          >
            <div className="profile-accordion__panel">
              {isEditing ? (
                <form className="form-stack" onSubmit={saveProfile}>
                  <div className="photo-field photo-field--profile">
                    <label className="button button--secondary photo-field__button">
                      <Camera size={17} /><span>Trocar foto</span>
                      <input type="file" accept="image/*" onChange={choosePhoto} />
                    </label>
                  </div>
                  <label className="field">
                    <span>Nome</span>
                    <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required />
                  </label>
                  <div className="field">
                    <span>Data de nascimento</span>
                    <button className="event-picker-trigger" type="button" aria-expanded={datePicker === 'birthdate'} onClick={() => setDatePicker('birthdate')}>
                      <CalendarDays size={17} />{birthdate || 'dd/mm/aaaa'}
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
                  <label className="field"><span>E-mail</span><input value={user?.email ?? ''} disabled readOnly /></label>
                  {photo && !cloudinary.isConfigured() ? <p className="form-warning">Configure o Cloudinary para enviar a nova foto.</p> : null}
                  {profileError ? <p className="form-error" role="alert">{profileError}</p> : null}
                  <div className="form-actions">
                    <Button type="button" variant="ghost" onClick={cancelEditing} disabled={isSavingProfile}>Cancelar</Button>
                    <Button type="submit" icon={<Save size={17} />} isLoading={isSavingProfile} disabled={Boolean(photo && !cloudinary.isConfigured())}>Salvar informações</Button>
                  </div>
                </form>
              ) : (
                <div className="profile-readonly-list">
                  <div><span>Nome</span><strong>{user?.username ?? 'Não informado'}</strong></div>
                  <div><span>Nascimento</span><strong>{formattedBirthdate ?? 'Não informado'}</strong></div>
                  <div><span>E-mail</span><strong>{user?.email ?? 'Não informado'}</strong></div>
                  <Button variant="secondary" onClick={() => setIsEditing(true)}>Editar informações</Button>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className={expandedSection === 'relationship' ? 'profile-section profile-accordion is-expanded' : 'profile-section profile-accordion'}>
          <button className="profile-accordion__trigger" type="button" aria-expanded={expandedSection === 'relationship'} onClick={() => toggleSection('relationship')}>
            <span><CalendarHeart /></span><div><h2>Nosso relacionamento</h2><p>A data que alimenta “Nosso tempo”.</p></div><ChevronDown />
          </button>
          <div
            className="profile-accordion__body"
            aria-hidden={expandedSection !== 'relationship'}
            inert={expandedSection !== 'relationship'}
          >
            <div className="profile-accordion__panel">
              <form className="form-stack" onSubmit={saveRelationship}>
                <div className="form-row form-row--save">
                  <div className="field">
                    <span>Início do relacionamento</span>
                    <button className="event-picker-trigger" type="button" aria-expanded={datePicker === 'relationship'} onClick={() => setDatePicker('relationship')}>
                      <CalendarDays size={17} />{formatDateOnlyNumeric(relationshipDate) ?? 'Escolher data'}
                    </button>
                  </div>
                  <Button type="submit" variant="secondary" isLoading={isSavingRelationship} disabled={relationshipDate === (room?.relationship_start_date ?? '')}>Atualizar</Button>
                </div>
                {datePicker === 'relationship' ? (
                  <div className="date-picker-field__panel">
                    <LoveDatePicker value={relationshipDate} max={localDateInputValue(new Date())} title="Escolha o início do relacionamento" onChange={setRelationshipDate} onClose={() => setDatePicker(null)} />
                  </div>
                ) : null}
              </form>
              {relationshipError ? <p className="form-error" role="alert">{relationshipError}</p> : null}
            </div>
          </div>
        </section>

        <section className={expandedSection === 'couple' ? 'profile-section profile-accordion is-expanded' : 'profile-section profile-accordion'}>
          <button className="profile-accordion__trigger" type="button" aria-expanded={expandedSection === 'couple'} onClick={() => toggleSection('couple')}>
            <span><UsersRound /></span><div><h2>Informações do casal</h2><p>O espaço compartilhado de vocês.</p></div><ChevronDown />
          </button>
          <div
            className="profile-accordion__body"
            aria-hidden={expandedSection !== 'couple'}
            inert={expandedSection !== 'couple'}
          >
            <div className="profile-accordion__panel">
              <div className="couple-info-grid">
                <button className="partner-card" type="button" onClick={() => setProfileSheetTarget('partner')}>
                  <Avatar src={partner?.photo_url} name={partner?.username} size="lg" />
                  <div><small>Conectado com</small><strong>{partner?.username ?? 'Seu amor'}</strong></div>
                  <span className="status-pill"><i /> Conectados</span>
                </button>
                <dl className="info-list">
                  <div><dt>Começaram em</dt><dd>{formatDateOnly(room?.relationship_start_date) ?? 'Ainda não informado'}</dd></div>
                  <div>
                    <dt>Código do espaço</dt>
                    <dd>
                      <code>{room?.room_id ?? '—'}</code>
                      {room?.room_id ? (
                        <button type="button" onClick={() => void copyRoomCode()} aria-label="Copiar código do espaço">{copied ? <Check size={16} /> : <Clipboard size={16} />}</button>
                      ) : null}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>
        </section>

        <section className={expandedSection === 'appearance' ? 'profile-section profile-accordion appearance-section is-expanded' : 'profile-section profile-accordion appearance-section'}>
          <button className="profile-accordion__trigger" type="button" aria-expanded={expandedSection === 'appearance'} onClick={() => toggleSection('appearance')}>
            <span><Palette /></span><div><h2>Aparência</h2><p>{appearanceLabel} • {accentLabel}</p></div><ChevronDown />
          </button>
          <div className="profile-accordion__body" aria-hidden={expandedSection !== 'appearance'} inert={expandedSection !== 'appearance'}>
            <div className="profile-accordion__panel">
          <div className="appearance-group">
            <p className="appearance-group__label">APARÊNCIA</p>
            <div className="appearance-mode-picker" role="radiogroup" aria-label="Aparência do aplicativo">
              <button type="button" role="radio" aria-checked={appearanceMode === 'light'} className={appearanceMode === 'light' ? 'is-selected' : ''} onClick={() => setAppearanceMode('light')}>
                <Sun size={17} /><span>Claro</span>
              </button>
              <button type="button" role="radio" aria-checked={appearanceMode === 'dark'} className={appearanceMode === 'dark' ? 'is-selected' : ''} onClick={() => setAppearanceMode('dark')}>
                <Moon size={17} /><span>Escuro</span>
              </button>
              <button type="button" role="radio" aria-checked={appearanceMode === 'system'} className={appearanceMode === 'system' ? 'is-selected' : ''} onClick={() => setAppearanceMode('system')}>
                <Monitor size={17} /><span>Sistema</span>
              </button>
            </div>
          </div>

          {resolvedAppearance === 'dark' ? (
            <div className="appearance-group">
              <p className="appearance-group__label">ESTILO DO FUNDO ESCURO</p>
              <div className="dark-background-picker" role="radiogroup" aria-label="Estilo do fundo escuro">
                {([
                  ['black', 'Preto', 'Base quase preta'],
                  ['dark', 'Escuro', 'Preto suave neutro'],
                  ['gray', 'Cinza', 'Grafite neutro']
                ] as const).map(([value, label, description]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={darkBackgroundStyle === value}
                    className={darkBackgroundStyle === value ? 'is-selected' : ''}
                    onClick={() => setDarkBackgroundStyle(value)}
                  >
                    <span className={`dark-background-picker__swatch is-${value}`} aria-hidden="true" />
                    <span><strong>{label}</strong><small>{description}</small></span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="appearance-group">
            <p className="appearance-group__label">COR PRINCIPAL</p>
            <div className="accent-picker" role="radiogroup" aria-label="Cor principal">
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
            <label className={presetId === 'custom' ? 'custom-color is-selected' : 'custom-color'}>
              <span className="custom-color__swatch" style={{ backgroundColor: accent.primary, color: accent.onPrimary }}>
                {presetId === 'custom' ? <Check /> : null}
              </span>
              <span><strong>Cor personalizada</strong><small>Escolha uma cor; o contraste é ajustado automaticamente.</small></span>
              <input type="color" value={customColor} onChange={(event) => setCustomColor(event.target.value)} aria-label="Escolher cor principal personalizada" />
            </label>
          </div>

          <div className="appearance-group">
            <p className="appearance-group__label">ÍCONE DAS NOTIFICAÇÕES</p>
            <p className="appearance-group__description">Escolha como o símbolo aparece nas notificações deste aparelho.</p>
            <div className="notification-icon-picker" role="radiogroup" aria-label="Ícone das notificações">
              {([['neutral', 'Neutro', '/icons/neutro.png'], ['colored', 'Colorido', '/icons/notification-icon.png']] as const)
                .map(([style, label, src]) => (
                  <button
                    key={style}
                    type="button"
                    role="radio"
                    aria-checked={notificationIconStyle === style}
                    className={notificationIconStyle === style ? 'is-selected' : ''}
                    onClick={() => chooseNotificationIcon(style)}
                  >
                    <img src={src} alt="" aria-hidden="true" />
                    <span>{label}</span>
                    {notificationIconStyle === style ? <Check size={15} aria-hidden="true" /> : null}
                  </button>
                ))}
            </div>
          </div>

          <div className="appearance-group">
            <p className="appearance-group__label">PREVIEW</p>
            <div className="appearance-preview" aria-label={`Prévia no modo ${resolvedAppearance === 'dark' ? 'escuro' : 'claro'}`}>
              <div className="appearance-preview__topline"><i /><i /><i /></div>
              <div className="appearance-preview__content">
                <span><HeartHandshake /></span>
                <div><strong>Nosso cantinho</strong><small>{resolvedAppearance === 'dark' ? 'Modo escuro' : 'Modo claro'} · cor aplicada ao vivo</small></div>
                <span className="appearance-preview__action">Abrir</span>
              </div>
            </div>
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

          <form className="profile-card-settings form-stack" onSubmit={saveProfileCard}>
            <div>
              <span className="appearance-group__label">MEU CARD DE PERFIL</span>
              <p>Defina como seu perfil aparece para seu amor.</p>
            </div>
            <label className="field">
              <span>Frase curta (opcional)</span>
              <input value={profileTagline} onChange={(event) => setProfileTagline(event.target.value)} maxLength={60} placeholder="Um apelido ou frase especial" />
            </label>
            <label className="field">
              <span>Biografia</span>
              <textarea value={profileBio} onChange={(event) => setProfileBio(event.target.value)} maxLength={240} rows={3} placeholder="Conte um pouquinho sobre você" />
              <small className="character-count">{profileBio.length}/240</small>
            </label>
            <fieldset className="profile-card-style-picker">
              <legend>Estilo visual</legend>
              {(['minimal', 'romantic', 'colorful'] as const).map((style) => (
                <button key={style} type="button" className={profileCardStyle === style ? 'is-selected' : ''} onClick={() => setProfileCardStyle(style)}>
                  {style === 'minimal' ? 'Minimalista' : style === 'romantic' ? 'Romântico' : 'Colorido'}
                </button>
              ))}
            </fieldset>
            <label className="profile-card-color-field">
              <span><strong>Cor do card</strong><small>Base do gradiente personalizado</small></span>
              <input type="color" value={profileCardColor} onChange={(event) => setProfileCardColor(event.target.value)} />
            </label>
            <Button type="submit" variant="secondary" isLoading={isSavingProfileCard}>Salvar meu card</Button>
          </form>
            </div>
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
        <PartnerProfileSheet
          user={profileSheetTarget === 'self' ? user : partner}
          isOwnProfile={profileSheetTarget === 'self'}
          isOpen={profileSheetTarget !== null}
          onClose={() => setProfileSheetTarget(null)}
        />
      </div>
    </PageTransition>
  );
}
