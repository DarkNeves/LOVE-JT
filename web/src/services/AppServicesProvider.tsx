import { useAuth } from '@clerk/clerk-react';
import { createContext, type PropsWithChildren, useContext, useMemo } from 'react';

import { env } from '../config/env';
import { createCalendarService, type CalendarService } from './calendar';
import { createCloudinaryService, type CloudinaryService } from './cloudinary';
import { ApiClient } from './http';
import { createNoteService, type NoteService } from './notes';
import { createPostService, type PostService } from './posts';
import { createRoomService, type RoomService } from './rooms';
import { createUserService, type UserService } from './users';

export interface AppServices {
  users: UserService;
  rooms: RoomService;
  posts: PostService;
  notes: NoteService;
  calendar: CalendarService;
  cloudinary: CloudinaryService;
}

const ServicesContext = createContext<AppServices | null>(null);

export function AppServicesProvider({ children }: PropsWithChildren) {
  const { getToken } = useAuth();
  const services = useMemo(() => {
    const api = new ApiClient(env.apiBaseUrl, () => getToken());
    return {
      users: createUserService(api),
      rooms: createRoomService(api),
      posts: createPostService(api),
      notes: createNoteService(api),
      calendar: createCalendarService(api),
      cloudinary: createCloudinaryService(api)
    };
  }, [getToken]);

  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

export function useAppServices() {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('useAppServices must be used inside AppServicesProvider.');
  return services;
}
