import { Router } from "express";

import {
  createPost,
  fetchProfileFeed,
  fetchPosts,
  deleteMemory,
  updatePostInteraction,
} from "../controllers/postsController";

const router = Router();

router.get("/profile-feed", fetchProfileFeed);
router.get("/", fetchPosts);
router.post("/", createPost);
router.put("/:postId/interactions", updatePostInteraction);
router.delete("/:postId", deleteMemory);

export default router;
