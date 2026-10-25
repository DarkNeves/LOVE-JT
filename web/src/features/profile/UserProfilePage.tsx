import {
  ArrowLeft,
  Camera,
  Check,
  Heart,
  ImagePlus,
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
import { useLocation, useNavigate } from 'react-router-dom';

import { Avatar } from '../../components/common/Avatar';
import { BottomSheet } from '../../components/common/BottomSheet';
import { Button } from '../../components/common/Button';
import { TextAreaField, TextField } from '../../components/common/TextField';
import { PageTransition } from '../../components/motion/LoveMotion';
import { useAppServices } from '../../services/AppServicesProvider';
import { isImageReady, markImageReady, preloadImage } from '../../services/imageLoading';
import { getCloudinaryImageUrl, type ProfileFeedNavigationSeed } from '../../services/posts';
import { useLoveTheme } from '../../theme/LoveThemeProvider';
import type { AppUser, ProfileGalleryPhoto, UserProfileBundle } from '../../types/domain';
import { getRelationshipDetails } from '../../utils/date';
import { isSessionDataAccessDenied } from '../../utils/sessionDataCache';
import { memoryFeedImageVariant, postMediaItems } from '../../utils/memoryDisplay';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { AvatarZoomSheet } from './AvatarZoomSheet';
import { CoverAdjustSheet } from './CoverAdjustSheet';
import { PartnerProfileSheet } from './PartnerProfileSheet';
import {
  clearCoverFraming,
  coverFramingStyle,
  DEFAULT_COVER_FRAMING,
  type CoverFraming,
  readCoverFraming,
  writeCoverFraming
} from './coverFraming';

type ProfileMode = 'self' | 'partner';
type ProfileImageKind = 'avatar' | 'cover';
type CoverUploadStatus = 'idle' | 'uploading' | 'ready' | 'error';
type SavePhase = 'idle' | 'uploading' | 'finalizing';
type ManagedUploadResult =
  | { ok: true; assetId: string }
  | { ok: false; error: Error };

interface PreparedCoverUpload {
  fileKey: string;
  promise: Promise<ManagedUploadResult>;
}

const profileGallerySourceCache = new WeakMap<ProfileGalleryPhoto[], ReadonlyMap<string, string>>();

function profileFeedMediaId(photo: ProfileGalleryPhoto) {
  return photo.id.startsWith('post-media:')
    ? photo.id.slice('post-media:'.length)
    : `${photo.post_id}:primary`;
}

function profileGalleryThumbnailSource(photo: ProfileGalleryPhoto) {
  return getCloudinaryImageUrl(photo.media_url, 'thumbnail');
}

function profileGallerySources(gallery: ProfileGalleryPhoto[]) {
  const cached = profileGallerySourceCache.get(gallery);
  if (cached) return cached;
  const sources = new Map(gallery.map((photo) => [photo.id, profileGalleryThumbnailSource(photo)]));
  profileGallerySourceCache.set(gallery, sources);
  return sources;
}

function profileFeedImageSource(photo: ProfileGalleryPhoto, profile: UserProfileBundle | null) {
  const post = profile?.feed_posts?.find((item) => item.id === photo.post_id);
  if (!post) return getCloudinaryImageUrl(photo.media_url, 'thumbnail');
  if (!post.display_aspect_ratio) return getCloudinaryImageUrl(photo.media_url, 'feed');
  const mediaItems = postMediaItems(post);
  const mediaId = profileFeedMediaId(photo);
  const mediaIndex = Math.max(0, mediaItems.findIndex((item) => item.id === mediaId));
  const media = mediaItems[mediaIndex];
  const layout = post.memory_layout ?? (mediaItems.length > 1 ? 'mosaic' : 'single');
  const variant = memoryFeedImageVariant(layout, mediaItems.length, mediaIndex, media?.zoom ?? 1);
  return getCloudinaryImageUrl(photo.media_url, variant);
}

function fileKey(file: File) {
  return [file.name, file.size, file.lastModified, file.type].join(':');
}

function uploadError(reason: unknown) {
  return reason instanceof Error ? reason : new Error('Não foi possível enviar a capa.');
}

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

export function UserProfilePage({ mode, onRequestClose }: { mode: ProfileMode; onRequestClose?: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { cloudinary, posts, profiles, users } = useAppServices();
  const { profileGalleryLayout: ownProfileGalleryLayout } = useLoveTheme();
  const { userId, user, partner, room, setResolvedUser } = useSessionBootstrap();
  const targetUser = mode === 'self' ? user : partner;
  const targetUserId = targetUser?.user_id ?? null;
  const cachedProfile = targetUserId ? profiles.peek(targetUserId) : null;
  const [profile, setProfile] = useState<UserProfileBundle | null>(cachedProfile);
  const [isLoading, setIsLoading] = useState(Boolean(targetUserId && !cachedProfile));
  const [pageError, setPageError] = useState<string | null>(null);
  const [profileAccessDenied, setProfileAccessDenied] = useState(false);
  const profileReadVersion = useRef(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [name, setName] = useState(targetUser?.username ?? '');
  const [bio, setBio] = useState(targetUser?.profile_bio ?? '');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverFraming, setCoverFraming] = useState<CoverFraming>(() => readCoverFraming(targetUser));
  const [coverFramingDraft, setCoverFramingDraft] = useState<CoverFraming | null>(null);
  const [coverAdjustFile, setCoverAdjustFile] = useState<File | null>(null);
  const [coverAdjustOpen, setCoverAdjustOpen] = useState(false);
  const [coverAspectRatio, setCoverAspectRatio] = useState(16 / 9);
  const [isSaving, setIsSaving] = useState(false);
  const [savePhase, setSavePhase] = useState<SavePhase>('idle');
  const [coverUploadStatus, setCoverUploadStatus] = useState<CoverUploadStatus>('idle');
  const [imageAction, setImageAction] = useState<ProfileImageKind | null>(null);
  const [partnerPreviewOpen, setPartnerPreviewOpen] = useState(false);
  const [avatarViewerOpen, setAvatarViewerOpen] = useState(false);
  const submitRef = useRef(false);
  const coverUploadRef = useRef<PreparedCoverUpload | null>(null);
  const coverUploadSequenceRef = useRef(0);
  const coverElementRef = useRef<HTMLDivElement>(null);
  const avatarPreview = useFilePreview(avatarFile);
  const coverPreview = useFilePreview(coverFile);
  const coverAdjustPreview = useFilePreview(coverAdjustFile);

  const discardPreparedCoverUpload = useCallback((upload: PreparedCoverUpload | null) => {
    if (!upload) return;
    void upload.promise.then((result) => {
      if (!result.ok) return;
      return cloudinary.discardManagedUpload(result.assetId).catch(() => undefined);
    });
  }, [cloudinary]);

  const resetPreparedCoverUpload = useCallback((discard: boolean) => {
    const current = coverUploadRef.current;
    coverUploadRef.current = null;
    coverUploadSequenceRef.current += 1;
    if (discard) discardPreparedCoverUpload(current);
    setCoverUploadStatus('idle');
  }, [discardPreparedCoverUpload]);

  const startCoverUpload = useCallback((file: File, force = false) => {
    const nextFileKey = fileKey(file);
    const current = coverUploadRef.current;
    if (!force && current?.fileKey === nextFileKey) return current;
    if (current) discardPreparedCoverUpload(current);

    const sequence = ++coverUploadSequenceRef.current;
    if (!room?.room_id) {
      const prepared: PreparedCoverUpload = {
        fileKey: nextFileKey,
        promise: Promise.resolve({ ok: false, error: new Error('Seu espaço compartilhado ainda não está disponível.') }),
      };
      coverUploadRef.current = prepared;
      setCoverUploadStatus('error');
      return prepared;
    }
    setCoverUploadStatus('uploading');
    const promise: Promise<ManagedUploadResult> = cloudinary.uploadMemoryImage(file, room.room_id).then(({ assetId }) => {
      if (coverUploadSequenceRef.current === sequence) setCoverUploadStatus('ready');
      return { ok: true, assetId } as const;
    }).catch((reason) => {
      const error = uploadError(reason);
      if (coverUploadSequenceRef.current === sequence) setCoverUploadStatus('error');
      return { ok: false, error } as const;
    });
    const prepared = { fileKey: nextFileKey, promise };
    coverUploadRef.current = prepared;
    return prepared;
  }, [cloudinary, discardPreparedCoverUpload, room?.room_id]);

  const awaitPreparedCoverUpload = useCallback(async (file: File) => {
    let prepared = coverUploadRef.current?.fileKey === fileKey(file)
      ? coverUploadRef.current
      : startCoverUpload(file);
    let result = await prepared.promise;
    if (!result.ok) {
      prepared = startCoverUpload(file, true);
      result = await prepared.promise;
    }
    if (!result.ok) throw result.error;
    return { assetId: result.assetId, prepared };
  }, [startCoverUpload]);

  const closeEditor = useCallback(() => {
    if (isSaving) return;
    resetPreparedCoverUpload(true);
    setAvatarFile(null);
    setCoverFile(null);
    setCoverFramingDraft(null);
    setCoverAdjustFile(null);
    setCoverAdjustOpen(false);
    setPageError(null);
    setEditorOpen(false);
  }, [isSaving, resetPreparedCoverUpload]);

  const chooseCover = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (!file) return;
    const coverBounds = coverElementRef.current?.getBoundingClientRect();
    if (coverBounds?.width && coverBounds.height) {
      setCoverAspectRatio(coverBounds.width / coverBounds.height);
    }
    setCoverAdjustFile(file);
    setCoverAdjustOpen(true);
    setPageError(null);
  };

  const confirmCoverAdjustment = (frame: CoverFraming) => {
    const file = coverAdjustFile;
    if (!file) return;
    resetPreparedCoverUpload(true);
    setCoverFile(file);
    setCoverFramingDraft(frame);
    setCoverAdjustOpen(false);
    startCoverUpload(file, coverUploadStatus === 'error');
  };

  const loadProfile = useCallback(async (force = false) => {
    if (!targetUserId) return;
    const version = ++profileReadVersion.current;
    if (!profiles.peek(targetUserId)) setIsLoading(true);
    setPageError(null);
    try {
      const data = await profiles.get(targetUserId, force);
      if (version !== profileReadVersion.current) return;
      setProfile(data);
      setProfileAccessDenied(false);
    } catch (reason) {
      if (version !== profileReadVersion.current) return;
      if (isSessionDataAccessDenied(reason)) { setProfile(null); setProfileAccessDenied(true); }
      setPageError(reason instanceof Error ? reason.message : 'Não foi possível carregar este perfil.');
    } finally {
      if (version === profileReadVersion.current) setIsLoading(false);
    }
  }, [profiles, targetUserId]);

  useEffect(() => {
    resetPreparedCoverUpload(true);
    const snapshot = targetUserId ? profiles.peek(targetUserId) : null;
    if (snapshot && targetUser && (snapshot.user.username !== targetUser.username || snapshot.user.profile_bio !== targetUser.profile_bio)) {
      profiles.invalidate(targetUser.user_id);
    }
    setProfile(targetUserId ? profiles.peek(targetUserId) : null);
    setName(targetUser?.username ?? '');
    setBio(targetUser?.profile_bio ?? '');
    setAvatarFile(null);
    setCoverFile(null);
    setCoverFramingDraft(null);
    setCoverAdjustFile(null);
    setCoverAdjustOpen(false);
    setPartnerPreviewOpen(false);
    setAvatarViewerOpen(false);
    setPageError(null);
    if (targetUserId) void loadProfile();
    return () => { profileReadVersion.current++; };
  }, [loadProfile, profiles, resetPreparedCoverUpload, targetUser?.profile_bio, targetUser?.username, targetUserId]);

  useEffect(() => () => {
    const current = coverUploadRef.current;
    coverUploadRef.current = null;
    coverUploadSequenceRef.current += 1;
    discardPreparedCoverUpload(current);
  }, [discardPreparedCoverUpload]);

  useEffect(() => {
    if (!feedback) return;
    const timeout = window.setTimeout(() => setFeedback(null), 2600);
    return () => window.clearTimeout(timeout);
  }, [feedback]);

  const displayedUser = profileAccessDenied ? null : profile?.user ?? targetUser ?? null;
  const displayedAvatar = displayedUser ? profileImage(displayedUser, 'avatar') : null;
  const displayedAvatarThumbnail = displayedAvatar ? getCloudinaryImageUrl(displayedAvatar, 'thumbnail') : null;
  const gallery = profile?.gallery ?? [];
  const gallerySources = profileGallerySources(gallery);
  const galleryFeedSources = useMemo(
    () => new Map(gallery.map((photo) => [photo.id, profileFeedImageSource(photo, profile)])),
    [gallery, profile]
  );
  const relationship = getRelationshipDetails(room?.relationship_start_date);
  const isOwnProfile = mode === 'self';
  const profileGalleryLayout = isOwnProfile
    ? ownProfileGalleryLayout
    : displayedUser?.profile_gallery_layout === 'grid' ? 'grid' : 'dynamic';

  useEffect(() => {
    setCoverFraming(readCoverFraming(displayedUser));
  }, [displayedUser?.cover_media_asset_id, displayedUser?.user_id]);

  const syncOwnProfile = useCallback(async () => {
    if (!userId) return;
    const next = await profiles.get(userId, true);
    setProfile(next);
    setResolvedUser(next.user);
  }, [profiles, setResolvedUser, userId]);

  const openEditor = () => {
    if (!displayedUser || !isOwnProfile) return;
    resetPreparedCoverUpload(true);
    setName(displayedUser.username ?? '');
    setBio(displayedUser.profile_bio ?? '');
    setAvatarFile(null);
    setCoverFile(null);
    setCoverFramingDraft(null);
    setCoverAdjustFile(null);
    setCoverAdjustOpen(false);
    setPageError(null);
    setEditorOpen(true);
  };

  const openProfileFeed = (photo: ProfileGalleryPhoto) => {
    const mediaId = profileFeedMediaId(photo);
    const previewSource = gallerySources.get(photo.id) ?? profileGalleryThumbnailSource(photo);
    const feedSource = galleryFeedSources.get(photo.id) ?? profileFeedImageSource(photo, profile);
    if (feedSource !== previewSource) void preloadImage(feedSource, 'high');
    const query = new URLSearchParams({
      post: photo.post_id,
      media: mediaId,
    });
    const feedPosts = profile?.feed_posts ?? [];
    const anchorIndex = feedPosts.findIndex((post) => post.id === photo.post_id);
    const anchorPost = anchorIndex >= 0 ? feedPosts[anchorIndex] : null;
    const initialItems = anchorIndex >= 0
      ? feedPosts.slice(anchorIndex, anchorIndex + 10)
      : [];
    const feedTotal = profile?.stats.memories ?? feedPosts.length;
    const cachedFeedPage = anchorPost ? {
      items: initialItems,
      offset: anchorIndex,
      total: feedTotal,
      has_previous: anchorIndex > 0,
      has_next: anchorIndex + initialItems.length < feedTotal,
      anchor_found: true,
    } : null;
    const feedSeed: ProfileFeedNavigationSeed | undefined = anchorPost && targetUserId ? {
      authorUserId: targetUserId,
      anchorPostId: photo.post_id,
      previewMediaId: mediaId,
      previewSource,
      page: {
        items: [anchorPost],
        offset: anchorIndex,
        total: feedTotal,
        has_previous: anchorIndex > 0,
        has_next: anchorIndex + 1 < feedTotal,
        anchor_found: true,
      },
    } : undefined;
    if (feedSeed && cachedFeedPage && room?.room_id) {
      posts.seedProfileFeed(room.room_id, feedSeed.authorUserId, {
        anchorPostId: feedSeed.anchorPostId,
        limit: 10,
        offset: 0,
      }, cachedFeedPage);
    }
    navigate(`${mode === 'self' ? '/app/profile/feed' : '/app/profile/partner/feed'}?${query}`, {
      state: { fromProfile: true, feedSeed, backgroundLocation: location },
    });
  };

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    if (submitRef.current || !userId || !room?.room_id || !displayedUser || !name.trim()) return;
    submitRef.current = true;
    setIsSaving(true);
    setPageError(null);
    try {
      const changes: { username?: string; profile_bio?: string | null } = {};
      if (name.trim() !== (displayedUser.username ?? '')) changes.username = name.trim();
      if (bio.trim() !== (displayedUser.profile_bio ?? '')) changes.profile_bio = bio.trim() || null;

      const hasMediaUpload = Boolean(avatarFile || coverFile);
      setSavePhase(hasMediaUpload ? 'uploading' : 'finalizing');
      const textUpdate = Object.keys(changes).length
        ? users.update(userId, changes)
        : Promise.resolve(displayedUser);
      const avatarUpload = avatarFile
        ? cloudinary.uploadMemoryImage(avatarFile, room.room_id)
        : Promise.resolve(null);
      const coverUpload = coverFile
        ? awaitPreparedCoverUpload(coverFile)
        : Promise.resolve(null);
      let [updatedUser, uploadedAvatar, uploadedCover] = await Promise.all([
        textUpdate,
        avatarUpload,
        coverUpload,
      ]);

      setSavePhase('finalizing');
      if (uploadedAvatar) {
        updatedUser = await profiles.setImage(userId, 'avatar', uploadedAvatar.assetId) ?? updatedUser;
      }
      if (uploadedCover) {
        updatedUser = await profiles.setImage(userId, 'cover', uploadedCover.assetId) ?? updatedUser;
        const savedFraming = coverFramingDraft ?? DEFAULT_COVER_FRAMING;
        writeCoverFraming(userId, uploadedCover.assetId, savedFraming);
        setCoverFraming(savedFraming);
        if (coverUploadRef.current === uploadedCover.prepared) {
          coverUploadRef.current = null;
          coverUploadSequenceRef.current += 1;
          setCoverUploadStatus('idle');
        }
      }

      setResolvedUser(updatedUser);
      setProfile((current) => current ? { ...current, user: updatedUser } : current);
      profiles.invalidate(userId);
      setAvatarFile(null);
      setCoverFile(null);
      setCoverFramingDraft(null);
      setCoverAdjustFile(null);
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
      setSavePhase('idle');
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
      else {
        resetPreparedCoverUpload(true);
        setCoverFile(null);
        setCoverFramingDraft(null);
        clearCoverFraming(userId);
        setCoverFraming(DEFAULT_COVER_FRAMING);
      }
      setFeedback(kind === 'avatar' ? 'Foto removida' : 'Capa removida');
    } catch (reason) {
      setPageError(reason instanceof Error ? reason.message : 'Não foi possível remover a imagem.');
    } finally {
      setImageAction(null);
    }
  };

  if (mode === 'partner' && !targetUserId) {
    return (
      <PageTransition flushTop>
        <div className="app-page user-profile-page user-profile-page--unavailable">
          <button className="user-profile-nav-button" type="button" onClick={() => navigate('/app/profile')} aria-label="Voltar ao meu perfil"><ArrowLeft /></button>
          <div className="user-profile-unavailable"><Heart aria-hidden="true" /><h1>Perfil do parceiro</h1><p>Quando seu amor estiver conectado a este espaço, o perfil aparecerá aqui.</p></div>
        </div>
      </PageTransition>
    );
  }

  return (
    <PageTransition flushTop>
      <div className="app-page user-profile-page">
        <header className="user-profile-topbar">
          {mode === 'partner' ? (
            <button className="user-profile-nav-button" type="button" onClick={() => navigate('/app/profile')} aria-label="Voltar ao meu perfil"><ArrowLeft /></button>
          ) : onRequestClose ? (
            <button className="user-profile-nav-button" type="button" onClick={onRequestClose} aria-label="Fechar perfil e voltar à tela anterior"><ArrowLeft /></button>
          ) : <span />}
          <div><span className="eyebrow">{isOwnProfile ? 'MEU ESPAÇO' : 'SEU AMOR'}</span><strong>Perfil</strong></div>
          {isOwnProfile ? (
            <button
              className="user-profile-nav-button"
              type="button"
              onClick={() => navigate('/app/profile/settings', {
                state: { fromProfile: true, backgroundLocation: location }
              })}
              aria-label="Abrir configurações"
            >
              <Settings />
            </button>
          ) : <span />}
        </header>

        {isLoading && !profile ? <ProfileSkeleton /> : displayedUser ? (
          <>
            <section className="user-profile-hero" aria-labelledby="user-profile-name">
              <div ref={coverElementRef} className={`user-profile-cover${profileImage(displayedUser, 'cover') ? ' has-image' : ''}`}>
                {profileImage(displayedUser, 'cover') ? (
                  <img src={getCloudinaryImageUrl(profileImage(displayedUser, 'cover')!, 'feed')} style={coverFramingStyle(coverFraming)} alt={`Capa do perfil de ${displayedUser.username ?? 'usuário'}`} />
                ) : <span aria-hidden="true"><Heart fill="currentColor" /></span>}
              </div>

              <div className="user-profile-avatar-row">
                <div className="user-profile-avatar">
                  {!isOwnProfile && displayedAvatar ? (
                    <button className="user-profile-avatar__viewer" type="button" onClick={() => setAvatarViewerOpen(true)} aria-label={`Ampliar foto de ${displayedUser.username ?? 'seu amor'}`}>
                      <Avatar src={displayedAvatarThumbnail} name={displayedUser.username} size="xl" />
                    </button>
                  ) : <Avatar src={displayedAvatarThumbnail} name={displayedUser.username} size="xl" />}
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
                <button className="user-profile-partner-link" type="button" onClick={() => setPartnerPreviewOpen(true)}>
                  <Avatar src={partner.avatar_url || partner.photo_url ? getCloudinaryImageUrl((partner.avatar_url ?? partner.photo_url)!, 'thumbnail') : null} name={partner.username} size="sm" />
                  <span><small>PERFIL DO PARCEIRO</small><strong>Ver {partner.username ?? 'seu amor'}</strong></span>
                  <Heart aria-hidden="true" />
                </button>
              ) : null}
            </section>

            <section className="user-profile-gallery" aria-labelledby="profile-gallery-title">
              <header>
                <div><span className="eyebrow">MOMENTOS</span><h2 id="profile-gallery-title">Galeria</h2></div>
              </header>
              {gallery.length ? (
                <div className={`user-profile-gallery__grid user-profile-gallery__grid--${profileGalleryLayout}`}>
                  {gallery.map((photo, index) => {
                    const gallerySource = gallerySources.get(photo.id) ?? getCloudinaryImageUrl(photo.media_url, 'thumbnail');
                    const galleryImageReady = isImageReady(gallerySource);
                    return (
                      <button key={photo.id} type="button" onClick={() => openProfileFeed(photo)} aria-label={`Abrir memória da foto ${index + 1} de ${gallery.length}`}>
                        <img
                          src={gallerySource}
                          alt=""
                          loading={galleryImageReady ? 'eager' : 'lazy'}
                          fetchPriority={galleryImageReady || index < (profileGalleryLayout === 'grid' ? 8 : 4) ? 'high' : 'auto'}
                          decoding={galleryImageReady ? 'sync' : 'async'}
                          onLoad={() => markImageReady(gallerySource)}
                        />
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="user-profile-gallery__empty">
                  <ImagePlus aria-hidden="true" />
                  <strong>{isOwnProfile ? 'Seus momentos vão aparecer aqui.' : 'Ainda não há fotos por aqui.'}</strong>
                  <p>{isOwnProfile ? 'Publique uma memória para começar sua galeria.' : 'Quando novas memórias forem publicadas, as fotos aparecerão aqui.'}</p>
                  {isOwnProfile ? <button type="button" onClick={() => navigate('/app/profile?quick-create=1', { state: location.state })}>Adicionar primeira foto</button> : null}
                </div>
              )}
            </section>
          </>
        ) : null}

        {pageError ? <p className="user-profile-feedback is-error" role="alert">{pageError}</p> : null}
        {feedback ? <p className="user-profile-feedback is-success" role="status"><Check />{feedback}</p> : null}

        {displayedUser ? (
          <BottomSheet isOpen={editorOpen} onClose={closeEditor} dismissDisabled={isSaving} ariaLabel="Editar perfil" className="user-profile-editor" motionPreset="profile">
            <span className="user-profile-editor__handle" aria-hidden="true" />
            <header><div><span className="eyebrow">SEU PERFIL</span><h2>Editar perfil</h2></div><button type="button" onClick={closeEditor} disabled={isSaving} aria-label="Fechar edição"><X /></button></header>
            <form onSubmit={saveProfile}>
              <div className="user-profile-editor__media">
                <div className="user-profile-editor__cover">
                  {coverPreview || profileImage(displayedUser, 'cover') ? <img src={coverPreview ?? getCloudinaryImageUrl(profileImage(displayedUser, 'cover')!, 'feed')} style={coverFramingStyle(coverPreview ? coverFramingDraft ?? DEFAULT_COVER_FRAMING : coverFraming)} alt="Prévia da capa" /> : <span><Heart fill="currentColor" /></span>}
                  <div className="user-profile-editor__cover-actions">
                    <label><Camera aria-hidden="true" /><span>Trocar capa</span><input type="file" accept="image/*" aria-label="Trocar capa" onChange={chooseCover} disabled={isSaving} /></label>
                    {profileImage(displayedUser, 'cover') ? <button type="button" onClick={() => void removeImage('cover')} disabled={Boolean(imageAction) || isSaving} aria-label="Remover capa"><Trash2 aria-hidden="true" /></button> : null}
                  </div>
                </div>
                <div className="user-profile-editor__avatar">
                  <Avatar src={avatarPreview ?? displayedAvatarThumbnail} name={name} size="xl" />
                  <label><Camera aria-hidden="true" /><input type="file" accept="image/*" aria-label="Trocar foto de perfil" onChange={(event) => setAvatarFile(event.target.files?.[0] ?? null)} disabled={isSaving} /></label>
                  {profileImage(displayedUser, 'avatar') ? <button type="button" onClick={() => void removeImage('avatar')} disabled={Boolean(imageAction) || isSaving}><Trash2 />Remover foto</button> : null}
                </div>
              </div>
              {coverFile && coverUploadStatus !== 'idle' ? (
                <p className={`user-profile-editor__upload-status is-${coverUploadStatus}`} role="status" aria-live="polite">
                  <span aria-hidden="true" />
                  {coverUploadStatus === 'uploading'
                    ? 'Enviando capa…'
                    : coverUploadStatus === 'ready'
                      ? 'Capa pronta para salvar'
                      : 'Não foi possível enviar. Salve para tentar novamente.'}
                </p>
              ) : null}
              <TextField label="Nome" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required disabled={isSaving} />
              <TextAreaField label="Bio" value={bio} onChange={(event) => setBio(event.target.value)} maxLength={240} rows={3} placeholder="Conte um pouquinho sobre você…" disabled={isSaving} supportingText={`${bio.length}/240`} />
              {pageError ? <p className="form-error" role="alert">{pageError}</p> : null}
              <footer>
                <Button type="button" variant="ghost" onClick={closeEditor} disabled={isSaving}>Cancelar</Button>
                <Button type="submit" isLoading={isSaving}>
                  {isSaving ? savePhase === 'uploading' ? 'Enviando mídia…' : 'Finalizando…' : 'Salvar'}
                </Button>
              </footer>
            </form>
          </BottomSheet>
        ) : null}

        <CoverAdjustSheet
          isOpen={coverAdjustOpen}
          previewUrl={coverAdjustPreview}
          initialFrame={DEFAULT_COVER_FRAMING}
          aspectRatio={coverAspectRatio}
          onCancel={() => setCoverAdjustOpen(false)}
          onConfirm={confirmCoverAdjustment}
          onExited={() => setCoverAdjustFile(null)}
        />

        {partner ? (
          <PartnerProfileSheet
            user={partner}
            isOpen={isOwnProfile && partnerPreviewOpen}
            onClose={() => setPartnerPreviewOpen(false)}
          />
        ) : null}

        <AvatarZoomSheet
          imageUrl={!isOwnProfile ? displayedAvatar : null}
          name={displayedUser?.username}
          isOpen={!isOwnProfile && avatarViewerOpen && Boolean(displayedAvatar)}
          onClose={() => setAvatarViewerOpen(false)}
        />

      </div>
    </PageTransition>
  );
}
