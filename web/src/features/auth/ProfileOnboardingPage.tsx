import { CalendarDays, Camera, Heart, MapPin, UserRound, X } from 'lucide-react';
import { type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react';

import { Avatar } from '../../components/common/Avatar';
import { Brand } from '../../components/common/Brand';
import { Button } from '../../components/common/Button';
import { LoveDatePicker } from '../../components/common/LoveDatePicker';
import { DatePickerSurface } from '../../components/common/DatePickerSurface';
import { PageTransition } from '../../components/motion/LoveMotion';
import { useAppServices } from '../../services/AppServicesProvider';
import { formatDateOnlyNumeric, localDateInputValue } from '../../utils/date';
import { useSessionBootstrap } from './SessionBootstrapProvider';

export function ProfileOnboardingPage() {
  const { users, cloudinary } = useAppServices();
  const { userId, user, authEmail, authName, refresh } = useSessionBootstrap();
  const [name, setName] = useState(user?.username ?? authName);
  const [birthdate, setBirthdate] = useState(user?.birthdate ?? '');
  const [relationshipDate, setRelationshipDate] = useState(user?.anniversary_date ?? '');
  const [photo, setPhoto] = useState<File | null>(null);
  const [location, setLocation] = useState<{ latitude: number; longitude: number } | null>(
    user?.location_latitude != null && user.location_longitude != null
      ? { latitude: user.location_latitude, longitude: user.location_longitude }
      : null
  );
  const [isLocating, setIsLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [datePicker, setDatePicker] = useState<'birthdate' | 'relationship' | null>(null);
  const birthdateRef = useRef<HTMLButtonElement>(null);
  const relationshipRef = useRef<HTMLButtonElement>(null);

  const previewUrl = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const choosePhoto = (event: ChangeEvent<HTMLInputElement>) => {
    setPhoto(event.target.files?.[0] ?? null);
  };

  const requestLocation = () => {
    if (!navigator.geolocation) {
      setLocationMessage('Este navegador não oferece localização. Você pode continuar sem ela.');
      return;
    }
    setIsLocating(true);
    setLocationMessage(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocation({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude
        });
        setLocationMessage('Localização adicionada.');
        setIsLocating(false);
      },
      () => {
        setLocationMessage('Permissão não concedida. Você pode continuar sem localização.');
        setIsLocating(false);
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 }
    );
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!userId || !name.trim() || !birthdate) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const photoUrl = photo ? await cloudinary.uploadImage(photo) : user?.photo_url ?? undefined;
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      await users.onboard({
        user_id: userId,
        email: authEmail || user?.email,
        name: name.trim(),
        birthdate,
        photo_url: photoUrl ?? undefined,
        timezone,
        location_latitude: location?.latitude ?? user?.location_latitude ?? undefined,
        location_longitude: location?.longitude ?? user?.location_longitude ?? undefined,
        location_city: user?.location_city ?? undefined,
        location_country: user?.location_country ?? undefined,
        anniversary_date: relationshipDate || undefined
      });
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível salvar seu perfil.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <PageTransition>
      <main className="onboarding-layout">
        <header className="onboarding-header">
          <Brand />
          <div className="onboarding-progress" aria-label="Etapa 1 de 2">
            <span className="is-active" />
            <span />
          </div>
        </header>
        <section className="onboarding-card" aria-labelledby="onboarding-title">
          <p className="eyebrow">PRIMEIRO, SOBRE VOCÊ</p>
          <h1 id="onboarding-title">Deixe o Love JT com a sua cara</h1>
          <p className="onboarding-card__lead">
            Nome e nascimento são necessários. A foto e a data da história de vocês podem ser adicionadas agora ou depois.
          </p>

          <form className="form-stack" onSubmit={submit}>
            <div className="photo-field">
              <Avatar src={previewUrl ?? user?.photo_url} name={name} size="xl" />
              <label className="button button--secondary photo-field__button">
                <Camera size={17} />
                <span>Escolher foto</span>
                <input type="file" accept="image/*" onChange={choosePhoto} />
              </label>
              {photo ? (
                <Button type="button" variant="ghost" icon={<X size={16} />} onClick={() => setPhoto(null)}>
                  Remover
                </Button>
              ) : null}
            </div>

            <label className="field">
              <span><UserRound size={16} /> Como quer ser chamado(a)?</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={80}
                autoComplete="name"
                required
              />
            </label>
            <div className="field">
              <span>Data de nascimento</span>
              <button
                className="event-picker-trigger"
                type="button"
                aria-expanded={datePicker === 'birthdate'}
                aria-haspopup="dialog" ref={birthdateRef}
                onClick={() => setDatePicker('birthdate')}
              >
                <CalendarDays size={17} />
                {formatDateOnlyNumeric(birthdate) ?? 'dd/mm/aaaa'}
              </button>
              <DatePickerSurface isOpen={datePicker === 'birthdate'} anchorRef={birthdateRef} ariaLabel="Escolha sua data de nascimento" onClose={() => setDatePicker(null)}>
                  <LoveDatePicker
                    value={birthdate}
                    max={localDateInputValue(new Date())}
                    title="Escolha sua data de nascimento"
                    quickNavigation
                    onChange={setBirthdate}
                    onClose={() => setDatePicker(null)}
                  />
              </DatePickerSurface>
            </div>
            <div className="field">
              <span><Heart size={16} /> Quando a história de vocês começou? <small>Opcional</small></span>
              <button
                className="event-picker-trigger"
                type="button"
                aria-expanded={datePicker === 'relationship'}
                aria-haspopup="dialog" ref={relationshipRef}
                onClick={() => setDatePicker('relationship')}
              >
                <CalendarDays size={17} />
                {formatDateOnlyNumeric(relationshipDate) ?? 'Escolher data'}
              </button>
              <DatePickerSurface isOpen={datePicker === 'relationship'} anchorRef={relationshipRef} ariaLabel="Escolha o início da história" onClose={() => setDatePicker(null)}>
                  <LoveDatePicker
                    value={relationshipDate}
                    max={localDateInputValue(new Date())}
                    title="Escolha o início da história"
                    onChange={setRelationshipDate}
                    onClose={() => setDatePicker(null)}
                  />
                </DatePickerSurface>
              <small>Esta data será levada para o espaço do casal quando ele for criado.</small>
            </div>

            <div className="optional-location">
              <div>
                <span><MapPin size={17} /> Localização <small>Opcional</small></span>
                <p>Permite preparar recursos compatíveis com cidade e fuso. Você pode negar e continuar.</p>
              </div>
              <Button
                type="button"
                variant="secondary"
                isLoading={isLocating}
                onClick={requestLocation}
              >
                {location ? 'Atualizar localização' : 'Usar este dispositivo'}
              </Button>
              {locationMessage ? <small role="status">{locationMessage}</small> : null}
            </div>

            {photo && !cloudinary.isConfigured() ? (
              <p className="form-warning" role="status">
                A foto só poderá ser enviada depois que as variáveis públicas do Cloudinary forem configuradas.
              </p>
            ) : null}
            {error ? <p className="form-error" role="alert">{error}</p> : null}
            <Button
              fullWidth
              type="submit"
              isLoading={isSubmitting}
              disabled={Boolean(photo && !cloudinary.isConfigured())}
            >
              Continuar
            </Button>
          </form>
        </section>
      </main>
    </PageTransition>
  );
}
