export interface SignUpBody {
  email: string;
  user_id: string;
}

export interface OnboardBody {
  user_id: string;
  email?: string;
  name: string;
  birthdate: string;
  photo_url?: string;
  timezone?: string;
  location_latitude?: number;
  location_longitude?: number;
  location_city?: string;
  location_country?: string;
  anniversary_date?: string;
}

export interface FetchUserQuery {
  userId: string;
}

export interface UpdateProfileBody {
  username?: string;
  birthdate?: string;
  photo_url?: string;
  timezone?: string;
  location_latitude?: number;
  location_longitude?: number;
  location_city?: string;
  location_country?: string;
  anniversary_date?: string;
  profile_bio?: string | null;
  profile_tagline?: string | null;
  profile_card_style?: 'minimal' | 'romantic' | 'colorful';
  profile_card_color?: string | null;
}
