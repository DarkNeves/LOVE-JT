import { useCallback, useEffect, useState } from 'react';

import { useAppServices } from '../../services/AppServicesProvider';

export type ReminderPermissionStatus = 'checking' | 'available' | 'activating' | 'subscribed' | 'denied' | 'unsupported' | 'error';

export interface AgendaReminderControls {
  status: ReminderPermissionStatus;
  isActivating: boolean;
  error: string | null;
  activate: () => Promise<void>;
}

function supportsWebPush() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function applicationServerKey(value: string) {
  const padding = '='.repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

async function getActiveServiceWorkerRegistration() {
  const registration = await navigator.serviceWorker.getRegistration();
  if (registration?.active) return registration;

  const readyRegistration = await navigator.serviceWorker.ready;
  if (!readyRegistration.active) throw new Error('O Service Worker ainda não está ativo.');
  return readyRegistration;
}

function serializeSubscription(subscription: PushSubscription) {
  const serialized = subscription.toJSON();
  if (!serialized.endpoint || !serialized.keys?.p256dh || !serialized.keys.auth) {
    throw new Error('Assinatura Web Push inválida.');
  }
  return {
    endpoint: serialized.endpoint,
    expiration_time: subscription.expirationTime,
    keys: { p256dh: serialized.keys.p256dh, auth: serialized.keys.auth }
  };
}

export function useAgendaReminders(): AgendaReminderControls {
  const { notifications } = useAppServices();
  const [status, setStatus] = useState<ReminderPermissionStatus>('checking');
  const [isActivating, setIsActivating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!supportsWebPush()) {
      setStatus('unsupported');
      return;
    }
    if (Notification.permission === 'denied') {
      setStatus('denied');
      return;
    }

    setStatus('checking');
    void getActiveServiceWorkerRegistration()
      .then((registration) => registration.pushManager.getSubscription())
      .then(async (subscription) => {
        if (subscription) await notifications.registerWebPushSubscription(serializeSubscription(subscription));
        if (active) setStatus(subscription ? 'subscribed' : 'available');
      })
      .catch((reason) => {
        if (!active) return;
        setError(reason instanceof Error ? reason.message : 'Não foi possível sincronizar os lembretes.');
        setStatus('error');
      });
    return () => { active = false; };
  }, [notifications]);

  const activate = useCallback(async () => {
    if (!supportsWebPush()) {
      setStatus('unsupported');
      return;
    }
    setIsActivating(true);
    setStatus('activating');
    setError(null);
    let createdSubscription: PushSubscription | null = null;
    try {
      const permission = Notification.permission === 'default'
        ? await Notification.requestPermission()
        : Notification.permission;
      if (permission === 'denied') {
        setStatus('denied');
        return;
      }
      if (permission !== 'granted') {
        setError('A permissão não foi concluída. Toque para tentar novamente.');
        setStatus('error');
        return;
      }

      const [registration, publicKey] = await Promise.all([
        getActiveServiceWorkerRegistration(),
        notifications.getWebPushPublicKey()
      ]);
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: applicationServerKey(publicKey)
        });
        createdSubscription = subscription;
      }
      await notifications.registerWebPushSubscription(serializeSubscription(subscription));
      setStatus('subscribed');
    } catch (reason) {
      if (createdSubscription) await createdSubscription.unsubscribe().catch(() => false);
      setError(reason instanceof Error ? reason.message : 'Não foi possível ativar os lembretes.');
      setStatus('error');
    } finally {
      setIsActivating(false);
    }
  }, [notifications]);

  return { status, isActivating, error, activate };
}
