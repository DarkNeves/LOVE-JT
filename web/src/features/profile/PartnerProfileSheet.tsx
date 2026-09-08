import { CalendarDays, Heart, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { type CSSProperties, useEffect } from 'react';
import { createPortal } from 'react-dom';

import { Avatar } from '../../components/common/Avatar';
import type { AppUser } from '../../types/domain';
import { formatDateOnly, parseDateOnly } from '../../utils/date';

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

export function PartnerProfileSheet({ user, isOpen, onClose }: { user?: AppUser | null; isOpen: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isOpen, onClose]);

  if (!user) return null;
  const age = profileAge(user.birthdate);
  const birthdate = formatDateOnly(user.birthdate, { day: 'numeric', month: 'long', year: 'numeric' });
  const style: ProfileCardCss = { '--profile-card-color': user.profile_card_color ?? '#7A3148' };

  return createPortal(
    <AnimatePresence>
      {isOpen ? (
        <motion.div className="partner-profile-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
          <motion.section
            className={`partner-profile-sheet partner-profile-sheet--${user.profile_card_style ?? 'minimal'}`}
            style={style}
            role="dialog"
            aria-modal="true"
            aria-label={`Perfil de ${user.username ?? 'seu amor'}`}
            initial={{ y: '100%', opacity: 0.7 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.7 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
            <span className="partner-profile-sheet__handle" aria-hidden="true" />
            <button className="partner-profile-sheet__close" type="button" onClick={onClose} aria-label="Fechar perfil"><X size={19} /></button>
            <div className="partner-profile-sheet__hero">
              <Avatar src={user.photo_url} name={user.username} size="xl" />
              <span className="eyebrow">PERFIL DO SEU AMOR</span>
              <h2>{user.profile_tagline || user.username || 'Seu amor'}</h2>
              {user.profile_tagline && user.username ? <p className="partner-profile-sheet__name">{user.username}</p> : null}
              <div className="partner-profile-sheet__details">
                {birthdate ? <span><CalendarDays size={14} />{birthdate}</span> : null}
                {age !== null ? <span><Heart size={14} fill="currentColor" />{age} {age === 1 ? 'ano' : 'anos'}</span> : null}
              </div>
              {user.profile_bio ? <p className="partner-profile-sheet__bio">{user.profile_bio}</p> : null}
            </div>
          </motion.section>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
