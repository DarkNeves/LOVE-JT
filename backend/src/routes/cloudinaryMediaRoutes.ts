import { Router } from "express";

import { completeUpload, createUploadSignature } from "../controllers/cloudinaryMediaController";

const router = Router();
router.post("/sign", createUploadSignature);
router.post("/:assetId/complete", completeUpload);

export default router;
