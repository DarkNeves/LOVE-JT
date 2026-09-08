import { NextFunction, Response } from "express";

import { AuthenticatedRequest } from "../middleware/auth";
import * as pushNotificationsService from "../services/pushNotificationsService";

interface RegisterPushTokenBody {
  expo_push_token?: string;
  platform?: string;
}

interface UnregisterPushTokenBody {
  expo_push_token?: string;
}

interface WebPushSubscriptionBody {
  endpoint?: string;
  expiration_time?: number | null;
  keys?: {
    p256dh?: string;
    auth?: string;
  };
}

interface DeleteWebPushSubscriptionBody {
  endpoint?: string;
}

function isValidPushEndpoint(value: string) {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export async function getWebPushPublicKey(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user?.id) {
      res.status(401).json({ error: "Authentication is required" });
      return;
    }
    res.status(200).json({ data: { public_key: pushNotificationsService.getWebPushPublicKey() } });
  } catch (error) {
    next(error);
  }
}

export async function registerWebPushSubscription(
  req: AuthenticatedRequest<{}, unknown, WebPushSubscriptionBody>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user?.id;
    const endpoint = typeof req.body.endpoint === "string" ? req.body.endpoint.trim() : "";
    const p256dh = typeof req.body.keys?.p256dh === "string" ? req.body.keys.p256dh.trim() : "";
    const auth = typeof req.body.keys?.auth === "string" ? req.body.keys.auth.trim() : "";
    const expirationTime = typeof req.body.expiration_time === "number" && Number.isFinite(req.body.expiration_time)
      ? req.body.expiration_time
      : null;

    if (!userId) {
      res.status(401).json({ error: "Authentication is required" });
      return;
    }
    if (
      !isValidPushEndpoint(endpoint)
      || endpoint.length > 2048
      || p256dh.length < 20
      || p256dh.length > 512
      || auth.length < 5
      || auth.length > 256
    ) {
      res.status(400).json({ error: "A valid Web Push subscription is required" });
      return;
    }

    await pushNotificationsService.registerWebPushSubscription({
      user_id: userId,
      endpoint,
      p256dh,
      auth,
      expiration_time: expirationTime,
    });
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}

export async function unregisterWebPushSubscription(
  req: AuthenticatedRequest<{}, unknown, DeleteWebPushSubscriptionBody>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user?.id;
    const endpoint = typeof req.body.endpoint === "string" ? req.body.endpoint.trim() : "";
    if (!userId) {
      res.status(401).json({ error: "Authentication is required" });
      return;
    }
    if (!isValidPushEndpoint(endpoint)) {
      res.status(400).json({ error: "A valid Web Push endpoint is required" });
      return;
    }
    await pushNotificationsService.unregisterWebPushSubscription({ user_id: userId, endpoint });
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}

export async function registerPushToken(
  req: AuthenticatedRequest<{}, unknown, RegisterPushTokenBody>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authenticatedUserId = req.user?.id;
    const expoPushToken =
      typeof req.body.expo_push_token === "string"
        ? req.body.expo_push_token.trim()
        : "";
    const platform = req.body.platform;

    if (!authenticatedUserId) {
      res.status(401).json({ error: "Authentication is required" });
      return;
    }
    if (!expoPushToken || (platform !== "android" && platform !== "ios")) {
      res.status(400).json({ error: "A valid push token and platform are required" });
      return;
    }

    await pushNotificationsService.registerPushToken({
      user_id: authenticatedUserId,
      expo_push_token: expoPushToken,
      platform,
    });
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}

export async function unregisterPushToken(
  req: AuthenticatedRequest<{}, unknown, UnregisterPushTokenBody>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authenticatedUserId = req.user?.id;
    const expoPushToken =
      typeof req.body.expo_push_token === "string"
        ? req.body.expo_push_token.trim()
        : "";

    if (!authenticatedUserId) {
      res.status(401).json({ error: "Authentication is required" });
      return;
    }
    if (!expoPushToken) {
      res.status(400).json({ error: "A push token is required" });
      return;
    }

    await pushNotificationsService.unregisterPushToken({
      user_id: authenticatedUserId,
      expo_push_token: expoPushToken,
    });
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
