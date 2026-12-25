export const projectClosed = {
  code: 'PROJECT_CLOSED',
  error: 'Este projeto foi encerrado.'
};

export function hasPrivateProjectAccess(user: { app_metadata: Record<string, unknown> }) {
  return user.app_metadata.love_jt_private_access === true;
}
