import supabase, { getServiceRoleSupabaseClient } from '../../utils/supabase';
import { safeErrorMetadata } from '../utils/safeLog';

//ROLE: Database access layer

export async function createUser(attrs: { email: string; user_id: string }) {
  const { data, error } = await supabase
    .from('users')
    .insert([attrs]) // insert 1 new row
    .select() // ask Supabase to send back the new row's columns
    .single(); // "I know it's exactly one row—give me the object directly"
  if (error) throw error;
  return data;
}

export async function updateUser(attrs: {
  user_id: string;
  username: string;
  birthdate: string;
  photo_url: string;
}) {
  const { data, error } = await supabase
    .from('users')
    .update({
      username: attrs.username,
      birthdate: attrs.birthdate,
      photo_url: attrs.photo_url,
    })
    .eq('user_id', attrs.user_id) // Match by user_id
    .select()
    .single();

  if (error) throw error;
  return data;
}

async function withManagedProfileImages<T extends Record<string, any>>(user: T | null) {
  if (!user) return null;
  const assetIds = [user.avatar_media_asset_id, user.cover_media_asset_id]
    .filter((value): value is string => typeof value === 'string' && Boolean(value));
  if (!assetIds.length) return { ...user, avatar_url: null, cover_url: null };

  const { data, error } = await getServiceRoleSupabaseClient()
    .from('cloudinary_media_assets')
    .select('id, uploaded_by_user_id, secure_url, status, owner_type')
    .in('id', assetIds)
    .eq('uploaded_by_user_id', user.user_id)
    .eq('status', 'attached');
  if (error) throw error;
  const assets = new Map((data ?? []).map((asset) => [asset.id, asset]));
  const avatar = user.avatar_media_asset_id ? assets.get(user.avatar_media_asset_id) : null;
  const cover = user.cover_media_asset_id ? assets.get(user.cover_media_asset_id) : null;
  return {
    ...user,
    avatar_url: avatar?.owner_type === 'profile_avatar' ? avatar.secure_url : null,
    cover_url: cover?.owner_type === 'profile_cover' ? cover.secure_url : null,
  };
}

export async function getUser(userId: string) {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    console.error('user_fetch_failed', safeErrorMetadata(error));
    throw error;
  }

  if (!data) {
    console.log('❌ No user found with ID:', userId);
    return null;
  }

  return withManagedProfileImages(data);
}

export async function updateUserProfile(attrs: {
  user_id: string;
  email?: string;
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
}) {
  const updateFields: any = {};

  if (attrs.email?.trim()) updateFields.email = attrs.email.trim();
  if (attrs.username?.trim()) updateFields.username = attrs.username.trim();
  if (attrs.birthdate?.trim()) updateFields.birthdate = attrs.birthdate.trim();
  if (attrs.photo_url?.trim()) updateFields.photo_url = attrs.photo_url.trim();
  if (attrs.timezone?.trim()) updateFields.timezone = attrs.timezone.trim();

  if (attrs.location_latitude !== undefined) {
    updateFields.location_latitude = attrs.location_latitude;
  }

  if (attrs.location_longitude !== undefined) {
    updateFields.location_longitude = attrs.location_longitude;
  }

  if (attrs.location_city?.trim()) {
    updateFields.location_city = attrs.location_city.trim();
  }

  if (attrs.location_country?.trim()) {
    updateFields.location_country = attrs.location_country.trim();
  }

  if (attrs.anniversary_date?.trim()) {
    updateFields.anniversary_date = attrs.anniversary_date.trim();
  }

  if (attrs.profile_bio !== undefined) updateFields.profile_bio = attrs.profile_bio?.trim() || null;
  if (attrs.profile_tagline !== undefined) updateFields.profile_tagline = attrs.profile_tagline?.trim() || null;
  if (attrs.profile_card_style !== undefined) updateFields.profile_card_style = attrs.profile_card_style;
  if (attrs.profile_card_color !== undefined) updateFields.profile_card_color = attrs.profile_card_color?.toUpperCase() || null;
  if (attrs.appearance_mode !== undefined) updateFields.appearance_mode = attrs.appearance_mode;
  if (attrs.dark_background_style !== undefined) updateFields.dark_background_style = attrs.dark_background_style;
  if (attrs.app_background_color !== undefined) updateFields.app_background_color = attrs.app_background_color.toUpperCase();
  if (attrs.primary_theme !== undefined) updateFields.primary_theme = attrs.primary_theme;
  if (attrs.custom_primary_color !== undefined) updateFields.custom_primary_color = attrs.custom_primary_color?.toUpperCase() || null;
  if (attrs.home_relationship_card_filled !== undefined) updateFields.home_relationship_card_filled = attrs.home_relationship_card_filled;
  if (attrs.profile_gallery_layout !== undefined) updateFields.profile_gallery_layout = attrs.profile_gallery_layout;

  console.log('user_profile_update_started', {
    userId: attrs.user_id,
    fields: Object.keys(updateFields).sort(),
  });

  const { data, error } = await supabase
    .from('users')
    .upsert(
      {
        user_id: attrs.user_id,
        ...updateFields,
      },
      {
        onConflict: 'user_id',
      },
    )
    .select()
    .single();

  if (error) {
    console.error('user_profile_update_failed', safeErrorMetadata(error));
    throw error;
  }

  console.log('user_profile_updated', { userId: attrs.user_id });
  return withManagedProfileImages(data);
}
