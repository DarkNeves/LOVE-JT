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
  appearance_mode?: 'light' | 'dark' | 'system';
  dark_background_style?: 'black' | 'dark' | 'gray';
  app_background_color?: string;
  primary_theme?: 'wine' | 'pink' | 'purple' | 'blue' | 'green' | 'coral' | 'lavender' | 'red' | 'deep-blue' | 'custom';
  custom_primary_color?: string | null;
  home_relationship_card_filled?: boolean;
  profile_gallery_layout?: 'dynamic' | 'grid';
}
