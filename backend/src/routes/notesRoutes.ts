import { Router } from "express";

import { fetchNote, saveNote } from "../controllers/notesController";

const router = Router();

router.get("/:roomId", fetchNote);
router.put("/:roomId", saveNote);

export default router;
