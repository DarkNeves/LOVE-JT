import { createContext, type PropsWithChildren, useContext, useMemo } from 'react';

import { env } from '../config/env';
import { useSupabaseAuth } from '../features/auth/SupabaseAuthProvider';
import { createCalendarService, type CalendarService } from './calendar';
import { createCloudinaryService, type CloudinaryService } from './cloudinary';
import { ApiClient } from './http';
import { createFinanceService, type FinanceService } from './finance';
import { createNoteService, type NoteService } from './notes';
import { createMonthlyGoalService, type MonthlyGoalService } from './monthlyGoals';
import { createNotificationService, type NotificationService } from './notifications';
import { createPostService, type PostService } from './posts';
import { createProfileService, type ProfileService } from './profiles';
import { createRoomService, type RoomService } from './rooms';
import { createUserService, type UserService } from './users';

export interface AppServices {
  invalidateReads: () => void;
  finance: FinanceService;
  users: UserService;
  rooms: RoomService;
  posts: PostService;
  profiles: ProfileService;
  notes: NoteService;
  monthlyGoals: MonthlyGoalService;
  notifications: NotificationService;
  calendar: CalendarService;
  cloudinary: CloudinaryService;
}

const ServicesContext = createContext<AppServices | null>(null);

export function AppServicesProvider({ children }: PropsWithChildren) {
  const { getAccessToken, user } = useSupabaseAuth();
  const accountId = user?.id ?? '';
  const services = useMemo(() => {
    const api = new ApiClient(env.apiBaseUrl, getAccessToken);
    return {
      invalidateReads: () => api.invalidateReads(),
      finance: createFinanceService(api),
      users: createUserService(api),
      rooms: createRoomService(api),
      posts: createPostService(api),
      profiles: createProfileService(api),
      notes: createNoteService(api),
      monthlyGoals: createMonthlyGoalService(api),
      notifications: createNotificationService(api),
      calendar: createCalendarService(api),
      cloudinary: createCloudinaryService(api)
    };
  // Service-owned profile/feed caches must not survive an account lifecycle.
  }, [getAccessToken, accountId]);

  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

export function useAppServices() {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('useAppServices must be used inside AppServicesProvider.');
  return services;
}
