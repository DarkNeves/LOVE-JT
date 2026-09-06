import { Router } from "express";

import {
  registerPushToken,
  unregisterPushToken,
} from "../controllers/pushNotificationsController";

const router = Router();

router.post("/tokens", registerPushToken);
router.delete("/tokens", unregisterPushToken);

export default router;
