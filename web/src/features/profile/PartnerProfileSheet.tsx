import { ArrowUpRight, CalendarDays, Heart, X } from 'lucide-react';
import { type CSSProperties, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { Avatar } from '../../components/common/Avatar';
import { BottomSheet } from '../../components/common/BottomSheet';
import { getCloudinaryImageUrl } from '../../services/posts';
import type { AppUser } from '../../types/domain';
import { formatDateOnly, parseDateOnly } from '../../utils/date';
import { AvatarZoomSheet } from './AvatarZoomSheet';
import { coverFramingStyle, readCoverFraming } from './coverFraming';

interface ProfileCardCss extends CSSProperties {
  '--profile-card-color': string;
}

export function profileAge(value?: string | null) {
  const birthdate = parseDateOnly(value);
  if (!birthdate) return null;
  const today = new Date();
  let age = today.getFullYear() - birthdate.year;
  if (today.getMonth() + 1 < birthdate.month
    || (today.getMonth() + 1 === birthdate.month && today.getDate() < birthdate.day)) age -= 1;
  return age >= 0 ? age : null;
}

export function PartnerProfileSheet({ user, isOpen, onClose, isOwnProfile = false }: { user?: AppUser | null; isOpen: boolean; onClose: () => void; isOwnProfile?: boolean }) {
  const navigate = useNavigate();
  const [photoOpen, setPhotoOpen] = useState(false);
  useEffect(() => {
    if (!isOpen) setPhotoOpen(false);
  }, [isOpen, user?.user_id]);
  if (!user) return null;
  const age = profileAge(user.birthdate);
  const birthdate = formatDateOnly(user.birthdate, { day: 'numeric', month: 'long', year: 'numeric' });
  const style: ProfileCardCss = { '--profile-card-color': user.profile_card_color ?? 'var(--color-primary)' };
  const avatar = user.avatar_url ?? user.photo_url ?? null;
  const cover = user.cover_url ?? null;
  const coverFrame = readCoverFraming(user);

  const closeSheet = () => {
    setPhotoOpen(false);
    onClose();
  };

  const openFullProfile = () => {
    closeSheet();
    navigate('/app/profile/partner');
  };

  return <>
    <BottomSheet
      isOpen={isOpen}
      onClose={photoOpen ? () => setPhotoOpen(false) : closeSheet}
      ariaLabel={`Perfil de ${user.username ?? (isOwnProfile ? 'você' : 'seu amor')}`}
      className={`partner-profile-sheet partner-profile-sheet--${user.profile_card_style ?? 'minimal'}`}
      backdropClassName="partner-profile-backdrop"
      motionPreset="profile"
      style={style}
    >
      <span className="partner-profile-sheet__handle" aria-hidden="true" />
      <button className="partner-profile-sheet__close" type="button" onClick={closeSheet} aria-label="Fechar perfil"><X size={19} /></button>
      <div className="partner-profile-sheet__visual">
        {cover ? <img src={getCloudinaryImageUrl(cover, 'feed')} style={coverFramingStyle(coverFrame)} alt="" /> : <span aria-hidden="true"><Heart fill="currentColor" /></span>}
        <i aria-hidden="true" />
        <button className="partner-profile-sheet__photo" type="button" onClick={() => setPhotoOpen(true)} disabled={!avatar} aria-label={`Ampliar foto de ${user.username ?? (isOwnProfile ? 'você' : 'seu amor')}`}>
          <Avatar src={avatar ? getCloudinaryImageUrl(avatar, 'thumbnail') : null} name={user.username} size="xl" />
        </button>
      </div>
      <div className="partner-profile-sheet__content">
        <span className="eyebrow">{isOwnProfile ? 'SEU PERFIL' : 'PERFIL DO SEU AMOR'}</span>
        <h2>{user.username || (isOwnProfile ? 'Seu perfil' : 'Seu amor')}</h2>
        {user.profile_tagline ? <p className="partner-profile-sheet__tagline">{user.profile_tagline}</p> : null}
        <div className="partner-profile-sheet__details">
          {birthdate ? <span><CalendarDays size={14} />{birthdate}</span> : null}
          {age !== null ? <span><Heart size={14} fill="currentColor" />{age} {age === 1 ? 'ano' : 'anos'}</span> : null}
        </div>
        {user.profile_bio ? <p className="partner-profile-sheet__bio">{user.profile_bio}</p> : null}
        {!isOwnProfile ? (
          <button className="partner-profile-sheet__open-profile" type="button" onClick={openFullProfile}>
            <span>Ver perfil completo</span><ArrowUpRight />
          </button>
        ) : null}
      </div>
    </BottomSheet>
    <AvatarZoomSheet
      isOpen={isOpen && photoOpen && Boolean(avatar)}
      imageUrl={avatar}
      name={user.username ?? (isOwnProfile ? 'você' : 'seu amor')}
      onClose={() => setPhotoOpen(false)}
    />
  </>;
}
