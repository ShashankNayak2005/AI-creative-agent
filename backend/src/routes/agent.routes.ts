import { Router } from "express";
import multer from "multer";
import {
  deleteConversation,
  getAgentModels,
  getAgentStream,
  getConversationDetail,
  getConversations,
  getGeneratedMedia,
  getHealth,
  getPreferences,
  handleUpload,
  handleValidateMediaUrl,
  patchConversation,
  postAgentApproval,
  postAgentCancel,
  postAgentMessage,
} from "../controllers/agent.controller.js";
import { createRateLimiter } from "../middleware/error.middleware.js";

export const agentRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB
    files: 1,
  },
});

const generationRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
});

agentRouter.get("/health", getHealth);
agentRouter.get("/media/:fileName", getGeneratedMedia);

agentRouter.post("/uploads", generationRateLimiter, upload.single("file"), handleUpload);
agentRouter.post("/uploads/validate-url", generationRateLimiter, handleValidateMediaUrl);

// Primary fal Agent SDK contract
agentRouter.post("/agent/message", generationRateLimiter, postAgentMessage);
agentRouter.get("/agent/stream/:sessionId", getAgentStream);
agentRouter.post("/agent/approval", generationRateLimiter, postAgentApproval);
agentRouter.post("/agent/cancel/:sessionId", postAgentCancel);
agentRouter.post("/agent/responses/:responseId/cancel", postAgentCancel);

agentRouter.get("/agent/models", getAgentModels);
agentRouter.get("/agent/preferences", getPreferences);

agentRouter.get("/conversations", getConversations);
agentRouter.get("/conversations/:id", getConversationDetail);
agentRouter.patch("/conversations/:id", patchConversation);
agentRouter.delete("/conversations/:id", deleteConversation);
