import { Router } from "express";

import { completeUpload, createUploadSignature, discardUpload } from "../controllers/cloudinaryMediaController";

const router = Router();
router.post("/sign", createUploadSignature);
router.post("/:assetId/complete", completeUpload);
router.delete("/:assetId", discardUpload);

export default router;
