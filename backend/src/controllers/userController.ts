import * as userService from '../services/userService';
import { Response, NextFunction } from 'express';
import type { SignUpBody, OnboardBody, FetchUserQuery, UpdateProfileBody } from '../types/users';
import type { AuthenticatedRequest } from '../middleware/auth';
import * as roomService from '../services/roomService';

// Sign Up
export async function signUp(
  req: AuthenticatedRequest<{}, {}, SignUpBody>,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { email, user_id } = req.body;
    const authenticatedUserId = req.user?.id;
    console.log('user_signup_requested', { userId: authenticatedUserId ?? null });

    if (!email || !user_id || user_id !== authenticatedUserId) {
      res.status(400).json({ error: 'Missing required fields for signup' });
      return;
    }

    const newUser = await userService.registerUser({ email, user_id });
    res.status(201).json({ data: newUser });
  } catch (err: any) {
    next(err);
  }
}

// Onboard
export async function onboard(
  req: AuthenticatedRequest<{ userId: string }, {}, OnboardBody>,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const {
      user_id,
      email,
      name,
      birthdate,
      photo_url,
      timezone,
      location_latitude,
      location_longitude,
      location_city,
      location_country,
      anniversary_date,
    } = req.body;
    const authenticatedUserId = req.user?.id;

    const trimmedName = typeof name === 'string' ? name.trim() : '';
    const trimmedBirthdate = typeof birthdate === 'string' ? birthdate.trim() : '';

    console.log('user_onboarding_requested', { userId: authenticatedUserId });
    if (!authenticatedUserId || user_id !== authenticatedUserId || req.params.userId !== authenticatedUserId || !trimmedName || !trimmedBirthdate) {
      res.status(400).json({ error: 'Missing required fields for onboarding' });
      return;
    }

    const updatedUser = await userService.onboardUser({
      user_id: authenticatedUserId,
      email: typeof email === 'string' && email.trim() ? email.trim() : undefined,
      username: trimmedName,
      birthdate: trimmedBirthdate,
      photo_url: typeof photo_url === 'string' && photo_url.trim() ? photo_url.trim() : undefined,
      timezone: typeof timezone === 'string' && timezone.trim() ? timezone.trim() : undefined,
      location_latitude,
      location_longitude,
      location_city:
        typeof location_city === 'string' && location_city.trim()
          ? location_city.trim()
          : undefined,
      location_country:
        typeof location_country === 'string' && location_country.trim()
          ? location_country.trim()
          : undefined,
      anniversary_date:
        typeof anniversary_date === 'string' && anniversary_date.trim()
          ? anniversary_date.trim()
          : undefined,
    });

    res.status(201).json({ data: updatedUser });
  } catch (err: any) {
    next(err);
  }
}

// Fetch User
export async function fetchUser(
  req: AuthenticatedRequest<{ userId: string }, {}, {}, FetchUserQuery>,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { userId } = req.params;
    const authenticatedUserId = req.user?.id;

    if (!userId || !authenticatedUserId) {
      res.status(400).json({ error: 'Missing required userId to fetch user' });
      return;
    }

    if (userId !== authenticatedUserId) {
      const room = await roomService.fetchRoom(authenticatedUserId);
      const isPartner = room && [room.user_1, room.user_2].includes(userId);
      if (!isPartner) {
        res.status(403).json({ error: 'You can only view your own profile or your partner profile' });
        return;
      }
    }

    const user = await userService.fetchUser({ userId });

    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    res.status(200).json({ data: user });
  } catch (err: any) {
    next(err);
  }
}

// Update Profile
export async function updateProfile(
  req: AuthenticatedRequest<{ userId: string }, {}, UpdateProfileBody>,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { userId } = req.params;
    const authenticatedUserId = req.user?.id;
    console.log('user_profile_update_requested', { userId: authenticatedUserId ?? null });
    if (!authenticatedUserId || userId !== authenticatedUserId) {
      res.status(403).json({ error: 'You can only update your own profile' });
      return;
    }
    const {
      username,
      birthdate,
      photo_url,
      timezone,
      location_latitude,
      location_longitude,
      location_city,
      location_country,
      anniversary_date,
      profile_bio,
      profile_tagline,
      profile_card_style,
      profile_card_color,
      appearance_mode,
      dark_background_style,
      app_background_color,
      primary_theme,
      custom_primary_color,
      home_relationship_card_filled,
      profile_gallery_layout,
    } = req.body;

    if ((profile_bio != null && profile_bio.trim().length > 240)
      || (profile_tagline != null && profile_tagline.trim().length > 60)
      || (profile_card_style !== undefined && !['minimal', 'romantic', 'colorful'].includes(profile_card_style))
      || (profile_card_color != null && !/^#[0-9a-f]{6}$/i.test(profile_card_color))
      || (appearance_mode !== undefined && !['light', 'dark', 'system'].includes(appearance_mode))
      || (dark_background_style !== undefined && !['black', 'dark', 'gray'].includes(dark_background_style))
      || (app_background_color !== undefined && (typeof app_background_color !== 'string' || !/^#[0-9a-f]{6}$/i.test(app_background_color)))
      || (primary_theme !== undefined && !['wine', 'pink', 'purple', 'blue', 'green', 'coral', 'lavender', 'red', 'deep-blue', 'custom'].includes(primary_theme))
      || (custom_primary_color != null && !/^#[0-9a-f]{6}$/i.test(custom_primary_color))
      || (home_relationship_card_filled !== undefined && typeof home_relationship_card_filled !== 'boolean')
      || (profile_gallery_layout !== undefined && !['dynamic', 'grid'].includes(profile_gallery_layout))) {
      res.status(400).json({ error: 'Invalid profile personalization' });
      return;
    }

    const updated = await userService.updateUserProfile({
      user_id: userId,
      ...(username !== undefined && { username }),
      ...(birthdate !== undefined && { birthdate }),
      ...(photo_url !== undefined && { photo_url }),
      ...(timezone !== undefined && { timezone }),
      ...(location_latitude !== undefined && { location_latitude }),
      ...(location_longitude !== undefined && { location_longitude }),
      ...(location_city !== undefined && { location_city }),
      ...(location_country !== undefined && { location_country }),
      ...(anniversary_date !== undefined && { anniversary_date }),
      ...(profile_bio !== undefined && { profile_bio }),
      ...(profile_tagline !== undefined && { profile_tagline }),
      ...(profile_card_style !== undefined && { profile_card_style }),
      ...(profile_card_color !== undefined && { profile_card_color }),
      ...(appearance_mode !== undefined && { appearance_mode }),
      ...(dark_background_style !== undefined && { dark_background_style }),
      ...(app_background_color !== undefined && { app_background_color }),
      ...(primary_theme !== undefined && { primary_theme }),
      ...(custom_primary_color !== undefined && { custom_primary_color }),
      ...(home_relationship_card_filled !== undefined && { home_relationship_card_filled }),
      ...(profile_gallery_layout !== undefined && { profile_gallery_layout }),
    });
    res.status(200).json({ data: updated });
  } catch (err) {
    next(err);
  }
}
