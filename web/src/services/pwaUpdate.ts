import { APP_VERSION, fetchDeployedAppVersion } from '../config/appVersion';

export { APP_VERSION };

export async function resolvePendingPwaVersion() {
  return fetchDeployedAppVersion();
}
