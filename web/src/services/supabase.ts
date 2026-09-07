import { createClient } from '@supabase/supabase-js';

import { env } from '../config/env';

export const supabase = createClient(
  env.supabaseUrl || 'http://127.0.0.1',
  env.supabaseAnonKey || 'configuration-missing',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce'
    },
    realtime: { params: { eventsPerSecond: 10 } },
    db: { schema: 'public' }
  }
);
