import { Router } from "express";

import { complete, getCurrent, getHistory, remove, saveOptions, spin, updateInteraction, updatePhotos } from "../controllers/monthlyGoalsController";

const router = Router();
router.get("/:roomId/current", getCurrent);
router.get("/:roomId/history", getHistory);
router.put("/:roomId/options", saveOptions);
router.post("/:roomId/spin", spin);
router.post("/:roomId/complete", complete);
router.put("/:roomId/:goalId/photos", updatePhotos);
router.put("/:roomId/:goalId/interactions", updateInteraction);
router.delete("/:roomId", remove);
router.delete("/:roomId/:goalId", remove);

export default router;
