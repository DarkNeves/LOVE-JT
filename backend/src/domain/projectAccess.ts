import { getServiceRoleSupabaseClient } from '../../utils/supabase';

export const projectClosed = {
  code: 'PROJECT_CLOSED',
  error: 'Este projeto foi encerrado.'
};

export async function hasPrivateProjectAccess(userId: string) {
  const { data, error } = await getServiceRoleSupabaseClient().rpc('love_jt_is_owner', { p_user_id: userId });
  if (error) throw error;
  return data === true;
}
