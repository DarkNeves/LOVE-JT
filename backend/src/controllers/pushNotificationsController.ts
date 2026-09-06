import { NextFunction, Response } from "express";

import { AuthenticatedRequest } from "../middleware/auth";
import * as pushNotificationsService from "../services/pushNotificationsService";

export async function registerPushToken(
  req: AuthenticatedRequest,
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
  req: AuthenticatedRequest,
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
