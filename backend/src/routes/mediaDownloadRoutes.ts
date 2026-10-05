import { Router } from "express";
import { authMiddleware } from "../middleware/auth";
import { downloadMedia, prepareDownload } from "../controllers/mediaDownloadController";

const router = Router();
// The native GET uses a short, file-scoped signed ticket, never an account token.
router.post("/tickets", authMiddleware, prepareDownload);
router.get("/:ticket", downloadMedia);
export default router;
