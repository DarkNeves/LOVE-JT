import { ArrowLeft, Camera, ImagePlus, Send, X } from 'lucide-react';
import { type ChangeEvent, type FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { Button } from '../../components/common/Button';
import { PageHeader } from '../../components/common/PageHeader';
import { PageTransition } from '../../components/motion/LoveMotion';
import { useAppServices } from '../../services/AppServicesProvider';
import type { CouplePost } from '../../types/domain';
import { readSessionData, writeSessionData } from '../../utils/sessionDataCache';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';

const CAPTION_LIMIT = 280;

export function MemoryComposerPage() {
  const navigate = useNavigate();
  const { posts, cloudinary } = useAppServices();
  const { room, userId } = useSessionBootstrap();
  const [caption, setCaption] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const chooseFile = (event: ChangeEvent<HTMLInputElement>) => {
    const nextFile = event.target.files?.[0] ?? null;
    if (nextFile && !nextFile.type.startsWith('image/')) {
      setError('Escolha um arquivo de imagem.');
      return;
    }
    setError(null);
    setFile(nextFile);
  };

  const publish = async (event: FormEvent) => {
    event.preventDefault();
    if (!room?.room_id || !userId || !file || !caption.trim()) return;
    setIsPublishing(true);
    setError(null);
    try {
      const uploaded = await cloudinary.uploadMemoryImage(file);
      const created = await posts.create({
        room_id: room.room_id,
        author_user_id: userId,
        caption: caption.trim(),
        media_url: uploaded.url,
        ...(uploaded.publicId && { cloudinary_public_id: uploaded.publicId })
      });
      const cacheKey = `memories:${room.room_id}:${userId}`;
      const cached = readSessionData<CouplePost[]>(cacheKey);
      if (cached.hit) writeSessionData(cacheKey, [created, ...cached.value.filter((post) => post.id !== created.id)]);
      const homeCacheKey = `home-posts:${room.room_id}:${userId}`;
      const homeCached = readSessionData<CouplePost[]>(homeCacheKey);
      if (homeCached.hit) {
        writeSessionData(homeCacheKey, [created, ...homeCached.value.filter((post) => post.id !== created.id)].slice(0, 4));
      }
      navigate('/app/memories', { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível publicar a memória.');
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <PageTransition>
      <div className="app-page composer-page">
        <button className="back-link page-back page-back--filled" type="button" onClick={() => navigate(-1)} disabled={isPublishing}>
          <ArrowLeft size={17} /> Voltar
        </button>
        <PageHeader eyebrow="UM NOVO CAPÍTULO" title="Nova memória" description="Escolha uma foto e conte um pedacinho desse momento." />

        <form className="composer-card form-stack" onSubmit={publish}>
          <div className={`photo-composer${previewUrl ? ' has-photo' : ''}`}>
            {previewUrl ? (
              <>
                <img src={previewUrl} alt="Prévia da memória" />
                <button type="button" onClick={() => setFile(null)} aria-label="Remover foto" disabled={isPublishing}>
                  <X size={18} />
                </button>
              </>
            ) : (
              <div>
                <ImagePlus size={34} aria-hidden="true" />
                <strong>Escolha a foto desse momento</strong>
                <span>JPG, PNG, HEIC ou outro formato aceito pelo navegador</span>
              </div>
            )}
          </div>

          <div className="photo-actions">
            <label className="button button--secondary">
              <ImagePlus size={17} /> <span>Galeria</span>
              <input type="file" accept="image/*" onChange={chooseFile} disabled={isPublishing} />
            </label>
            <label className="button button--secondary">
              <Camera size={17} /> <span>Câmera</span>
              <input type="file" accept="image/*" capture="environment" onChange={chooseFile} disabled={isPublishing} />
            </label>
          </div>

          <label className="field">
            <span>Legenda</span>
            <textarea
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
              maxLength={CAPTION_LIMIT}
              rows={4}
              placeholder="Escreva uma legenda curta…"
              required
            />
            <small className="character-count">{caption.length}/{CAPTION_LIMIT}</small>
          </label>

          {!cloudinary.isConfigured() ? (
            <p className="form-warning" role="status">
              O envio de fotos ficará disponível quando as variáveis públicas do Cloudinary forem adicionadas.
            </p>
          ) : null}
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <Button
            fullWidth
            type="submit"
            icon={<Send size={18} />}
            isLoading={isPublishing}
            disabled={!file || !caption.trim() || !cloudinary.isConfigured()}
          >
            Publicar memória
          </Button>
        </form>
      </div>
    </PageTransition>
  );
}
