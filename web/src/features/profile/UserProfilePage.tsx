import {
  ArrowLeft,
  Camera,
  Check,
  Heart,
  ImagePlus,
  LoaderCircle,
  Pencil,
  Settings,
  Trash2,
  X
} from 'lucide-react';
import {
  type ChangeEvent,
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { useNavigate } from 'react-router-dom';

import { Avatar } from '../../components/common/Avatar';
import { BottomSheet } from '../../components/common/BottomSheet';
import { Button } from '../../components/common/Button';
import { PhotoViewer } from '../../components/modals/PhotoViewer';
import { PageTransition } from '../../components/motion/LoveMotion';
import { useAppServices } from '../../services/AppServicesProvider';
import { getCloudinaryImageUrl } from '../../services/posts';
import type { AppUser, ProfileMedia, UserProfileBundle } from '../../types/domain';
import { getRelationshipDetails } from '../../utils/date';
import { mapWithConcurrency } from '../../utils/limitedConcurrency';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';

type ProfileMode = 'self' | 'partner';
type ProfileImageKind = 'avatar' | 'cover';

function useFilePreview(file: File | null) {
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);
  return preview;
}

function ProfileSkeleton() {
  return (
    <div className="user-profile-skeleton" role="status" aria-label="Carregando perfil">
      <span className="user-profile-skeleton__cover" />
      <span className="user-profile-skeleton__avatar" />
      <span className="user-profile-skeleton__name" />
      <span className="user-profile-skeleton__copy" />
      <span className="user-profile-skeleton__stats" />
      <div className="user-profile-skeleton__gallery"><i /><i /><i /><i /></div>
    </div>
  );
}

function profileImage(user: AppUser, kind: ProfileImageKind) {
  if (kind === 'avatar') return user.avatar_url ?? user.photo_url ?? null;
  return user.cover_url ?? null;
}

export function UserProfilePage({ mode }: { mode: ProfileMode }) {
  const navigate = useNavigate();
  const { cloudinary, profiles, users } = useAppServices();
  const { userId, user, partner, room, setResolvedUser } = useSessionBootstrap();
  const targetUser = mode === 'self' ? user : partner;
  const targetUserId = targetUser?.user_id ?? null;
  const cachedProfile = targetUserId ? profiles.peek(targetUserId) : null;
  const [profile, setProfile] = useState<UserProfileBundle | null>(cachedProfile);
  const [isLoading, setIsLoading] = useState(Boolean(targetUserId && !cachedProfile));
  const [pageError, setPageError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [name, setName] = useState(targetUser?.username ?? '');
  const [bio, setBio] = useState(targetUser?.profile_bio ?? '');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isAddingPhotos, setIsAddingPhotos] = useState(false);
  const [imageAction, setImageAction] = useState<ProfileImageKind | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProfileMedia | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const submitRef = useRef(false);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const avatarPreview = useFilePreview(avatarFile);
  const coverPreview = useFilePreview(coverFile);

  const loadProfile = useCallback(async (force = false) => {
    if (!targetUserId) return;
    if (!profiles.peek(targetUserId)) setIsLoading(true);
    setPageError(null);
    try {
      setProfile(await profiles.get(targetUserId, force));
    } catch (reason) {
      setPageError(reason instanceof Error ? reason.message : 'Não foi possível carregar este perfil.');
    } finally {
      setIsLoading(false);
    }
  }, [profiles, targetUserId]);

  useEffect(() => {
    setProfile(targetUserId ? profiles.peek(targetUserId) : null);
    setName(targetUser?.username ?? '');
    setBio(targetUser?.profile_bio ?? '');
    setAvatarFile(null);
    setCoverFile(null);
    setViewerIndex(null);
    setPageError(null);
    if (targetUserId) void loadProfile();
  }, [loadProfile, profiles, targetUser?.profile_bio, targetUser?.username, targetUserId]);

  useEffect(() => {
    if (!feedback) return;
    const timeout = window.setTimeout(() => setFeedback(null), 2600);
    return () => window.clearTimeout(timeout);
  }, [feedback]);

  const displayedUser = profile?.user ?? targetUser ?? null;
  const displayedAvatar = displayedUser ? profileImage(displayedUser, 'avatar') : null;
  const displayedAvatarThumbnail = displayedAvatar ? getCloudinaryImageUrl(displayedAvatar, 'thumbnail') : null;
  const gallery = profile?.gallery ?? [];
  const viewerPhoto = viewerIndex === null ? null : gallery[viewerIndex] ?? null;
  const relationship = getRelationshipDetails(room?.relationship_start_date);
  const isOwnProfile = mode === 'self';

  const syncOwnProfile = useCallback(async () => {
    if (!userId) return;
    const next = await profiles.get(userId, true);
    setProfile(next);
    setResolvedUser(next.user);
  }, [profiles, setResolvedUser, userId]);

  const openEditor = () => {
    if (!displayedUser || !isOwnProfile) return;
    setName(displayedUser.username ?? '');
    setBio(displayedUser.profile_bio ?? '');
    setAvatarFile(null);
    setCoverFile(null);
    setPageError(null);
    setEditorOpen(true);
  };

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    if (submitRef.current || !userId || !room?.room_id || !displayedUser || !name.trim()) return;
    submitRef.current = true;
    setIsSaving(true);
    setPageError(null);
    try {
      if (avatarFile) {
        const uploaded = await cloudinary.uploadMemoryImage(avatarFile, room.room_id);
        await profiles.setImage(userId, 'avatar', uploaded.assetId);
      }
      if (coverFile) {
        const uploaded = await cloudinary.uploadMemoryImage(coverFile, room.room_id);
        await profiles.setImage(userId, 'cover', uploaded.assetId);
      }
      const changes: { username?: string; profile_bio?: string | null } = {};
      if (name.trim() !== (displayedUser.username ?? '')) changes.username = name.trim();
      if (bio.trim() !== (displayedUser.profile_bio ?? '')) changes.profile_bio = bio.trim() || null;
      if (Object.keys(changes).length) await users.update(userId, changes);
      profiles.invalidate(userId);
      await syncOwnProfile();
      setAvatarFile(null);
      setCoverFile(null);
      setEditorOpen(false);
      setFeedback('Perfil atualizado');
    } catch (reason) {
      setPageError(reason instanceof Error ? reason.message : 'Não foi possível salvar o perfil.');
      try {
        await syncOwnProfile();
      } catch {
        // Keep the last known-good profile on screen if refresh also fails.
      }
    } finally {
      submitRef.current = false;
      setIsSaving(false);
    }
  };

  const removeImage = async (kind: ProfileImageKind) => {
    if (!userId || imageAction) return;
    setImageAction(kind);
    setPageError(null);
    try {
      const updated = await profiles.removeImage(userId, kind);
      if (updated) setResolvedUser(updated);
      await syncOwnProfile();
      if (kind === 'avatar') setAvatarFile(null);
      else setCoverFile(null);
      setFeedback(kind === 'avatar' ? 'Foto removida' : 'Capa removida');
    } catch (reason) {
      setPageError(reason instanceof Error ? reason.message : 'Não foi possível remover a imagem.');
    } finally {
      setImageAction(null);
    }
  };

  const addGalleryPhotos = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])].filter((file) => file.type.startsWith('image/'));
    event.target.value = '';
    if (!files.length || !userId || !room?.room_id || isAddingPhotos) return;
    setIsAddingPhotos(true);
    setPageError(null);
    try {
      const remaining = Math.max(0, 60 - gallery.length);
      await mapWithConcurrency(files.slice(0, remaining), 2, async (file) => {
        const uploaded = await cloudinary.uploadMemoryImage(file, room.room_id);
        return profiles.addMedia(userId, uploaded.assetId);
      });
      await syncOwnProfile();
      setFeedback(files.length === 1 ? 'Foto adicionada' : 'Fotos adicionadas');
    } catch (reason) {
      setPageError(reason instanceof Error ? reason.message : 'Não foi possível adicionar as fotos.');
      try {
        await syncOwnProfile();
      } catch {
        // Preserve the last rendered gallery if the follow-up request also fails.
      }
    } finally {
      setIsAddingPhotos(false);
    }
  };

  const removeGalleryPhoto = async () => {
    if (!deleteTarget || !userId || isDeleting) return;
    setIsDeleting(true);
    setPageError(null);
    try {
      await profiles.removeMedia(userId, deleteTarget.id);
      setViewerIndex(null);
      setDeleteTarget(null);
      await syncOwnProfile();
      setFeedback('Foto removida da galeria');
    } catch (reason) {
      setPageError(reason instanceof Error ? reason.message : 'Não foi possível remover a foto.');
    } finally {
      setIsDeleting(false);
    }
  };

  if (mode === 'partner' && !targetUserId) {
    return (
      <PageTransition>
        <div className="app-page user-profile-page">
          <button className="user-profile-nav-button" type="button" onClick={() => navigate('/app/profile')} aria-label="Voltar ao meu perfil"><ArrowLeft /></button>
          <div className="user-profile-unavailable"><Heart aria-hidden="true" /><h1>Perfil do parceiro</h1><p>Quando seu amor estiver conectado a este espaço, o perfil aparecerá aqui.</p></div>
        </div>
      </PageTransition>
    );
  }

  return (
    <PageTransition>
      <div className="app-page user-profile-page">
        <header className="user-profile-topbar">
          {mode === 'partner' ? (
            <button className="user-profile-nav-button" type="button" onClick={() => navigate('/app/profile')} aria-label="Voltar ao meu perfil"><ArrowLeft /></button>
          ) : <span />}
          <div><span className="eyebrow">{isOwnProfile ? 'MEU ESPAÇO' : 'SEU AMOR'}</span><strong>Perfil</strong></div>
          {isOwnProfile ? (
            <button className="user-profile-nav-button" type="button" onClick={() => navigate('/app/profile/settings')} aria-label="Abrir configurações"><Settings /></button>
          ) : <span />}
        </header>

        {isLoading && !profile ? <ProfileSkeleton /> : displayedUser ? (
          <>
            <section className="user-profile-hero" aria-labelledby="user-profile-name">
              <div className={`user-profile-cover${profileImage(displayedUser, 'cover') ? ' has-image' : ''}`}>
                {profileImage(displayedUser, 'cover') ? (
                  <img src={getCloudinaryImageUrl(profileImage(displayedUser, 'cover')!, 'feed')} alt={`Capa do perfil de ${displayedUser.username ?? 'usuário'}`} />
                ) : <span aria-hidden="true"><Heart fill="currentColor" /></span>}
                {isOwnProfile ? <button type="button" onClick={openEditor} aria-label="Trocar capa"><Camera /></button> : null}
              </div>

              <div className="user-profile-avatar-row">
                <div className="user-profile-avatar">
                  <Avatar src={displayedAvatarThumbnail} name={displayedUser.username} size="xl" />
                  {isOwnProfile ? <button type="button" onClick={openEditor} aria-label="Trocar foto de perfil"><Camera /></button> : null}
                </div>
                {isOwnProfile ? (
                  <Button variant="secondary" className="user-profile-edit-button" icon={<Pencil size={15} />} onClick={openEditor}>Editar perfil</Button>
                ) : null}
              </div>

              <div className="user-profile-identity">
                <h1 id="user-profile-name">{displayedUser.username ?? 'Perfil'}</h1>
                {displayedUser.profile_bio ? <p>{displayedUser.profile_bio}</p> : isOwnProfile ? <button type="button" onClick={openEditor}>Adicionar uma bio</button> : <p className="is-empty">Ainda sem bio.</p>}
              </div>

              <dl className="user-profile-stats" aria-label="Resumo do perfil">
                <div><dt>Memórias</dt><dd>{profile?.stats.memories ?? 0}</dd></div>
                <div><dt>Fotos</dt><dd>{profile?.stats.photos ?? 0}</dd></div>
                <div><dt>Juntos</dt><dd>{relationship?.duration ?? '—'}</dd></div>
              </dl>

              {isOwnProfile && partner ? (
                <button className="user-profile-partner-link" type="button" onClick={() => navigate('/app/profile/partner')}>
                  <Avatar src={partner.avatar_url || partner.photo_url ? getCloudinaryImageUrl((partner.avatar_url ?? partner.photo_url)!, 'thumbnail') : null} name={partner.username} size="sm" />
                  <span><small>PERFIL DO PARCEIRO</small><strong>Ver {partner.username ?? 'seu amor'}</strong></span>
                  <Heart aria-hidden="true" />
                </button>
              ) : null}
            </section>

            <section className="user-profile-gallery" aria-labelledby="profile-gallery-title">
              <header>
                <div><span className="eyebrow">MOMENTOS</span><h2 id="profile-gallery-title">Galeria</h2></div>
                {isOwnProfile ? (
                  <button type="button" onClick={() => galleryInputRef.current?.click()} disabled={isAddingPhotos || gallery.length >= 60} aria-label="Adicionar fotos à galeria">
                    {isAddingPhotos ? <LoaderCircle className="spin" /> : <ImagePlus />}
                    <span>{isAddingPhotos ? 'Adicionando' : 'Adicionar'}</span>
                  </button>
                ) : null}
              </header>
              <input ref={galleryInputRef} className="visually-hidden" type="file" accept="image/*" multiple onChange={addGalleryPhotos} />
              {gallery.length ? (
                <div className="user-profile-gallery__grid">
                  {gallery.map((photo, index) => (
                    <button key={photo.id} type="button" onClick={() => setViewerIndex(index)} aria-label={`Abrir foto ${index + 1} de ${gallery.length}`}>
                      <img src={getCloudinaryImageUrl(photo.media_url, 'thumbnail')} alt="" loading="lazy" decoding="async" />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="user-profile-gallery__empty">
                  <ImagePlus aria-hidden="true" />
                  <strong>{isOwnProfile ? 'Seus momentos vão aparecer aqui.' : 'Ainda não há fotos por aqui.'}</strong>
                  <p>{isOwnProfile ? 'Monte uma galeria com as fotos que mais parecem com você.' : 'Quando novas fotos forem adicionadas, você poderá vê-las aqui.'}</p>
                  {isOwnProfile ? <button type="button" onClick={() => galleryInputRef.current?.click()}>Adicionar primeira foto</button> : null}
                </div>
              )}
            </section>
          </>
        ) : null}

        {pageError ? <p className="user-profile-feedback is-error" role="alert">{pageError}</p> : null}
        {feedback ? <p className="user-profile-feedback is-success" role="status"><Check />{feedback}</p> : null}

        {displayedUser ? (
          <BottomSheet isOpen={editorOpen} onClose={() => !isSaving && setEditorOpen(false)} ariaLabel="Editar perfil" className="user-profile-editor">
            <span className="user-profile-editor__handle" aria-hidden="true" />
            <header><div><span className="eyebrow">SEU PERFIL</span><h2>Editar perfil</h2></div><button type="button" onClick={() => setEditorOpen(false)} disabled={isSaving} aria-label="Fechar edição"><X /></button></header>
            <form onSubmit={saveProfile}>
              <div className="user-profile-editor__media">
                <div className="user-profile-editor__cover">
                  {coverPreview || profileImage(displayedUser, 'cover') ? <img src={coverPreview ?? getCloudinaryImageUrl(profileImage(displayedUser, 'cover')!, 'feed')} alt="Prévia da capa" /> : <span><Heart fill="currentColor" /></span>}
                  <label><Camera /><span>Trocar capa</span><input type="file" accept="image/*" onChange={(event) => setCoverFile(event.target.files?.[0] ?? null)} disabled={isSaving} /></label>
                  {profileImage(displayedUser, 'cover') ? <button type="button" onClick={() => void removeImage('cover')} disabled={Boolean(imageAction) || isSaving} aria-label="Remover capa"><Trash2 /></button> : null}
                </div>
                <div className="user-profile-editor__avatar">
                  <Avatar src={avatarPreview ?? displayedAvatarThumbnail} name={name} size="xl" />
                  <label aria-label="Trocar foto de perfil"><Camera /><input type="file" accept="image/*" onChange={(event) => setAvatarFile(event.target.files?.[0] ?? null)} disabled={isSaving} /></label>
                  {profileImage(displayedUser, 'avatar') ? <button type="button" onClick={() => void removeImage('avatar')} disabled={Boolean(imageAction) || isSaving}><Trash2 />Remover foto</button> : null}
                </div>
              </div>
              <label className="field"><span>Nome</span><input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required disabled={isSaving} /></label>
              <label className="field"><span>Bio</span><textarea value={bio} onChange={(event) => setBio(event.target.value)} maxLength={240} rows={3} placeholder="Conte um pouquinho sobre você…" disabled={isSaving} /><small>{bio.length}/240</small></label>
              {pageError ? <p className="form-error" role="alert">{pageError}</p> : null}
              <footer><Button type="button" variant="ghost" onClick={() => setEditorOpen(false)} disabled={isSaving}>Cancelar</Button><Button type="submit" isLoading={isSaving}>Salvar</Button></footer>
            </form>
          </BottomSheet>
        ) : null}

        {viewerPhoto ? (
          <PhotoViewer
            isOpen
            imageKey={viewerPhoto.id}
            imageUrl={viewerPhoto.media_url}
            alt={`Foto ${viewerIndex! + 1} da galeria de ${displayedUser?.username ?? 'perfil'}`}
            contextLabel="Galeria do perfil"
            previousImageUrl={viewerIndex! > 0 ? gallery[viewerIndex! - 1]?.media_url : undefined}
            nextImageUrl={viewerIndex! < gallery.length - 1 ? gallery[viewerIndex! + 1]?.media_url : undefined}
            previousImageKey={viewerIndex! > 0 ? gallery[viewerIndex! - 1]?.id : undefined}
            nextImageKey={viewerIndex! < gallery.length - 1 ? gallery[viewerIndex! + 1]?.id : undefined}
            onPrevious={viewerIndex! > 0 ? () => setViewerIndex((current) => current === null ? null : current - 1) : undefined}
            onNext={viewerIndex! < gallery.length - 1 ? () => setViewerIndex((current) => current === null ? null : current + 1) : undefined}
            onClose={() => setViewerIndex(null)}
            actions={isOwnProfile ? <Button variant="danger" icon={<Trash2 size={16} />} onClick={() => { setDeleteTarget(viewerPhoto); setViewerIndex(null); }}>Remover da galeria</Button> : undefined}
          />
        ) : null}

        <BottomSheet isOpen={Boolean(deleteTarget)} onClose={() => !isDeleting && setDeleteTarget(null)} ariaLabel="Remover foto da galeria" className="user-profile-delete-sheet">
          <span className="user-profile-editor__handle" aria-hidden="true" />
          <Trash2 aria-hidden="true" />
          <h2>Remover esta foto?</h2>
          <p>Ela será excluída da sua galeria e não poderá ser recuperada.</p>
          <div><Button variant="ghost" onClick={() => setDeleteTarget(null)} disabled={isDeleting}>Cancelar</Button><Button variant="danger" onClick={() => void removeGalleryPhoto()} isLoading={isDeleting}>Remover</Button></div>
        </BottomSheet>
      </div>
    </PageTransition>
  );
}
