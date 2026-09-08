import { Router } from "express";

import {
  getWebPushPublicKey,
  registerPushToken,
  registerWebPushSubscription,
  unregisterPushToken,
  unregisterWebPushSubscription,
} from "../controllers/pushNotificationsController";

const router = Router();

router.post("/tokens", registerPushToken);
router.delete("/tokens", unregisterPushToken);
router.get("/web-push-public-key", getWebPushPublicKey);
router.post("/web-subscriptions", registerWebPushSubscription);
router.delete("/web-subscriptions", unregisterWebPushSubscription);

export default router;
