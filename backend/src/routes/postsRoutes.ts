import { Router } from "express";

import {
  createPost,
  fetchPosts,
  requestPostDeletion,
  respondToPostDeletion,
  updatePostInteraction,
} from "../controllers/postsController";

const router = Router();

router.get("/", fetchPosts);
router.post("/", createPost);
router.put("/:postId/interactions", updatePostInteraction);
router.post("/:postId/delete-requests", requestPostDeletion);
router.patch("/delete-requests/:requestId", respondToPostDeletion);

export default router;
