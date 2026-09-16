import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import { AsyncLocalStorage } from 'node:async_hooks';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY!;
const defaultClient = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { autoRefreshToken: false, persistSession: false }
});
const requestClientStorage = new AsyncLocalStorage<SupabaseClient>();
let serviceRoleClient: SupabaseClient | null = null;

export function createAuthenticatedSupabaseClient(accessToken: string) {
  return createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { autoRefreshToken: false, persistSession: false }
  });
}

export function runWithSupabaseClient<T>(client: SupabaseClient, callback: () => T) {
  return requestClientStorage.run(client, callback);
}

export function getServiceRoleSupabaseClient() {
  if (serviceRoleClient) return serviceRoleClient;

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is required for server-only database access');
  }

  serviceRoleClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  return serviceRoleClient;
}

export const supabaseAuth = defaultClient;

// Existing models keep one import while resolving to the authenticated client for each request.
const supabase = new Proxy(defaultClient, {
  get(_target, property) {
    const client = requestClientStorage.getStore() ?? defaultClient;
    const value = Reflect.get(client, property, client);
    return typeof value === 'function' ? value.bind(client) : value;
  }
}) as SupabaseClient;

export default supabase;
