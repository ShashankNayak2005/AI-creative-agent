import fs from "node:fs";
import path from "node:path";
import type { AgentAnswer } from "@fal-ai/client";
import type { Request, Response } from "express";
import { env } from "../config/env.js";
import { AppError, normalizeError } from "../middleware/error.middleware.js";
import {
  createCloudflareSession,
  getGeneratedMediaDir,
  isCloudflareSession,
  runCloudflareImageStream,
  saveLocalMediaFile,
} from "../services/cloudflare-ai.service.js";
import {
  inferMediaKindFromUrl,
  validateSafeMediaUrl,
  validateUploadFile,
} from "../services/media.service.js";
import {
  cancelAgentResponseById,
  createAgentMessageTask,
  deleteFalConversation,
  getAgentPreferences,
  listAvailableAgentModels,
  listFalConversations,
  registerSessionMapping,
  renameFalConversation,
  resolveSessionMapping,
  retrieveFalConversationWithItems,
  streamAgentResponseById,
  submitAgentApprovalOrAnswer,
  uploadAttachmentFile,
} from "../services/fal-agent.service.js";
import {
  deleteStoredConversation,
  ensureConversation,
  getStoredConversationWithMessages,
  listStoredConversations,
  renameStoredConversation,
  saveAssistantSnapshot,
  saveUserMessage,
  updateConversationFalId,
} from "../services/supabase.service.js";
import type {
  AgentApprovalBody,
  AttachmentInput,
  CreateAgentMessageBody,
  StudioGenerationSettings,
} from "../types/agent.types.js";

const MAX_PROMPT_LENGTH = 8000;
const MAX_ATTACHMENTS = 6;
const ALLOWED_ASPECT_RATIOS = new Set([
  "1:1",
  "16:9",
  "9:16",
  "4:3",
  "3:4",
  "3:2",
  "2:3",
  "21:9",
]);
const ALLOWED_RESOLUTIONS = new Set(["720p", "1080p", "2K", "4K"]);

function initSse(res: Response): void {
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
}

function writeSseEvent(res: Response, event: string, data: unknown): void {
  if (res.writableEnded) return;
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function validateAttachments(raw: unknown): AttachmentInput[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    throw new AppError("attachments must be an array.", 400, "INVALID_ATTACHMENTS");
  }
  if (raw.length > MAX_ATTACHMENTS) {
    throw new AppError(
      `A maximum of ${MAX_ATTACHMENTS} attachments is allowed per message.`,
      400,
      "TOO_MANY_ATTACHMENTS"
    );
  }

  return raw.map((item, idx) => {
    if (!item || typeof item !== "object") {
      throw new AppError(
        `Attachment at index ${idx} must be an object.`,
        400,
        "INVALID_ATTACHMENTS"
      );
    }
    const obj = item as Record<string, unknown>;
    const url = typeof obj.url === "string" ? obj.url.trim() : "";
    const mimeType =
      typeof obj.mimeType === "string" ? obj.mimeType.trim() : "";
    const fileName =
      typeof obj.fileName === "string" ? obj.fileName.trim() : "attachment";
    const kind =
      obj.kind === "image" || obj.kind === "video" || obj.kind === "file"
        ? obj.kind
        : mimeType.startsWith("image/")
          ? "image"
          : mimeType.startsWith("video/")
            ? "video"
            : "file";

    const isLocalMedia = /^\/api\/media\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|mp4|webm|mov)$/i.test(
      url
    );

    if (isLocalMedia) {
      const inferredKind = /\.(mp4|webm|mov)$/i.test(url) ? "video" : "image";
      return {
        url,
        mimeType:
          mimeType || (inferredKind === "video" ? "video/mp4" : "image/jpeg"),
        fileName: (fileName || url.split("/").pop() || "reference").slice(0, 200),
        kind: kind === "video" || kind === "image" ? kind : inferredKind,
      };
    }

    const validatedUrl = validateSafeMediaUrl(url);
    const inferred = inferMediaKindFromUrl(
      validatedUrl,
      kind === "video" ? "video" : kind === "image" ? "image" : undefined
    );

    return {
      url: validatedUrl.toString(),
      mimeType: mimeType || inferred.mimeType,
      fileName: (fileName || inferred.fileName).slice(0, 200),
      kind: kind === "video" || kind === "image" ? kind : inferred.kind,
    };
  });
}

function validateSettings(raw: unknown): StudioGenerationSettings | undefined {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== "object") {
    throw new AppError("settings must be an object.", 400, "INVALID_SETTINGS");
  }
  const obj = raw as Record<string, unknown>;
  const settings: StudioGenerationSettings = {};

  if (typeof obj.provider === "string") {
    if (
      obj.provider !== "auto" &&
      obj.provider !== "fal" &&
      obj.provider !== "cloudflare"
    ) {
      throw new AppError(
        'provider must be "auto", "fal", or "cloudflare".',
        400,
        "INVALID_PROVIDER"
      );
    }
    settings.provider = obj.provider;
  }
  if (typeof obj.model === "string" && obj.model.trim()) {
    settings.model = obj.model.trim();
  }
  if (obj.aspectRatio !== undefined && obj.aspectRatio !== "") {
    if (
      typeof obj.aspectRatio !== "string" ||
      !ALLOWED_ASPECT_RATIOS.has(obj.aspectRatio)
    ) {
      throw new AppError(
        "Invalid aspectRatio setting.",
        400,
        "INVALID_ASPECT_RATIO"
      );
    }
    settings.aspectRatio =
      obj.aspectRatio as StudioGenerationSettings["aspectRatio"];
  }
  if (obj.resolution !== undefined && obj.resolution !== "") {
    if (
      typeof obj.resolution !== "string" ||
      !ALLOWED_RESOLUTIONS.has(obj.resolution)
    ) {
      throw new AppError(
        "Invalid resolution setting.",
        400,
        "INVALID_RESOLUTION"
      );
    }
    settings.resolution =
      obj.resolution as StudioGenerationSettings["resolution"];
  }
  if (obj.duration !== undefined && obj.duration !== "") {
    const dur = Number(obj.duration);
    if (!Number.isFinite(dur) || dur < 2 || dur > 30) {
      throw new AppError(
        "duration must be between 2 and 30 seconds.",
        400,
        "INVALID_DURATION"
      );
    }
    settings.duration = dur;
  }
  if (typeof obj.generateAudio === "boolean") {
    settings.generateAudio = obj.generateAudio;
  }
  if (typeof obj.reviewBeforeGenerating === "boolean") {
    settings.reviewBeforeGenerating = obj.reviewBeforeGenerating;
  }

  return settings;
}

function validateAnswer(raw: unknown): AgentAnswer {
  if (!raw || typeof raw !== "object") {
    throw new AppError("answer object is required.", 400, "INVALID_ANSWER");
  }
  const obj = raw as Record<string, unknown>;

  if (obj.kind === "approval") {
    if (obj.decision !== "approve" && obj.decision !== "reject") {
      throw new AppError(
        'approval decision must be "approve" or "reject".',
        400,
        "INVALID_APPROVAL_DECISION"
      );
    }
    return { kind: "approval", decision: obj.decision };
  }

  if (obj.kind === "answers" && Array.isArray(obj.answers)) {
    return {
      kind: "answers",
      answers: obj.answers.map((entry) => {
        const item = entry as Record<string, unknown>;
        if (typeof item.question_id !== "string" || !item.question_id.trim()) {
          throw new AppError(
            "Each answer requires a question_id.",
            400,
            "INVALID_ANSWER"
          );
        }
        return {
          question_id: item.question_id.trim(),
          selected_option_ids: Array.isArray(item.selected_option_ids)
            ? item.selected_option_ids.filter(
              (id): id is string => typeof id === "string"
            )
            : [],
          ...(typeof item.text === "string" && item.text.trim()
            ? { text: item.text.trim() }
            : {}),
        };
      }),
    };
  }

  throw new AppError(
    'answer.kind must be "approval" or "answers".',
    400,
    "INVALID_ANSWER"
  );
}

export function getHealth(_req: Request, res: Response): void {
  res.json({
    ok: true,
    service: "creativa-ai-backend",
    sdk: {
      package: "@fal-ai/client",
      version: "1.11.0-alpha.4",
      interface: "createFalClient().agent (official fal Agent SDK)",
    },
    falConfigured: env.isFalConfigured,
    cloudflareConfigured: env.isCloudflareConfigured,
    cloudflareVideoConfigured: env.isCloudflareVideoConfigured,
    supabaseConfigured: env.isSupabaseConfigured,
  });
}

export function getGeneratedMedia(req: Request, res: Response): void {
  const fileName = String(req.params.fileName ?? "").trim();
  if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(fileName)) {
    throw new AppError("Invalid media file name.", 400, "INVALID_MEDIA_NAME");
  }
  const fullPath = path.join(getGeneratedMediaDir(), fileName);
  if (!fs.existsSync(fullPath)) {
    throw new AppError("Generated media not found.", 404, "MEDIA_NOT_FOUND");
  }
  res.sendFile(fullPath);
}

export async function handleUpload(req: Request, res: Response): Promise<void> {
  if (!req.file) {
    throw new AppError("No file provided in form field 'file'.", 400, "MISSING_FILE");
  }

  const filePayload = {
    buffer: req.file.buffer,
    originalname: req.file.originalname,
    mimetype: req.file.mimetype,
    size: req.file.size,
  };

  validateUploadFile(filePayload);

  if (env.isFalConfigured) {
    try {
      const attachment = await uploadAttachmentFile(filePayload);
      res.status(201).json(attachment);
      return;
    } catch (err) {
      const normalized = normalizeError(err);
      const isFalAuthOrBilling =
        normalized.statusCode === 401 || normalized.statusCode === 403;
      if (!isFalAuthOrBilling || !env.isCloudflareConfigured) {
        throw err;
      }
    }
  }

  if (env.isCloudflareConfigured) {
    const attachment = await saveLocalMediaFile({
      buffer: filePayload.buffer,
      mimeType: filePayload.mimetype,
      originalName: filePayload.originalname,
    });
    res.status(201).json(attachment);
    return;
  }

  const attachment = await uploadAttachmentFile(filePayload);
  res.status(201).json(attachment);
}

export function handleValidateMediaUrl(req: Request, res: Response): void {
  const rawUrl = typeof req.body?.url === "string" ? req.body.url : "";
  const explicitKind =
    req.body?.kind === "image" || req.body?.kind === "video"
      ? (req.body.kind as "image" | "video")
      : undefined;

  if (!rawUrl.trim()) {
    throw new AppError("Media URL is required.", 400, "MISSING_MEDIA_URL");
  }

  const parsed = validateSafeMediaUrl(rawUrl);
  const inferred = inferMediaKindFromUrl(parsed, explicitKind);

  res.status(200).json({
    url: parsed.toString(),
    mimeType: inferred.mimeType,
    fileName: inferred.fileName,
    kind: inferred.kind,
  });
}

export async function postAgentMessage(
  req: Request,
  res: Response
): Promise<void> {
  const body = (req.body ?? {}) as CreateAgentMessageBody;
  const rawMessage =
    typeof body.message === "string"
      ? body.message
      : typeof body.prompt === "string"
        ? body.prompt
        : "";
  const message = rawMessage.trim();
  const attachments = validateAttachments(body.attachments);
  const settings = validateSettings(body.settings);

  if (!message && attachments.length === 0) {
    throw new AppError(
      "A prompt message or at least one attachment is required.",
      400,
      "EMPTY_MESSAGE"
    );
  }
  if (message.length > MAX_PROMPT_LENGTH) {
    throw new AppError(
      `Prompt message cannot exceed ${MAX_PROMPT_LENGTH} characters.`,
      400,
      "MESSAGE_TOO_LONG"
    );
  }

  let localConversationId =
    typeof body.conversationId === "string" && body.conversationId.trim()
      ? body.conversationId.trim()
      : undefined;
  let falConversationId =
    typeof body.falConversationId === "string" && body.falConversationId.trim()
      ? body.falConversationId.trim()
      : undefined;
  let conversationTitle = message
    ? message.length > 56
      ? `${message.slice(0, 53)}...`
      : message
    : "New creative session";

  const provider = settings?.provider ?? "auto";
  const wantsVideo = /\b(video|animate|animation|clip|movie|mp4|motion)\b/i.test(
    message
  );

  let session;
  let snapshot;

  // By default for video, prefer dedicated Cloudflare video token if configured when fal isn't active/requested
  if (
    provider === "cloudflare" ||
    (provider === "auto" && wantsVideo && env.isCloudflareVideoConfigured)
  ) {
    if (provider === "auto" && wantsVideo && env.isFalConfigured) {
      try {
        ({ session, snapshot } = await createAgentMessageTask({
          message,
          sessionId:
            typeof body.sessionId === "string" ? body.sessionId : undefined,
          conversationId: localConversationId,
          falConversationId,
          attachments,
          settings,
        }));
      } catch (err) {
        const normalized = normalizeError(err);
        const isFalAuthOrBillingError =
          normalized.statusCode === 401 || normalized.statusCode === 403;
        if (!isFalAuthOrBillingError) throw err;
        ({ session, snapshot } = createCloudflareSession({
          prompt: message,
          isVideo: true,
          sessionId:
            typeof body.sessionId === "string" ? body.sessionId : undefined,
          conversationId: localConversationId,
          falConversationId,
          attachments,
          settings,
          fallbackReason: normalized.error,
        }));
      }
    } else {
      ({ session, snapshot } = createCloudflareSession({
        prompt: message,
        isVideo: wantsVideo,
        sessionId:
          typeof body.sessionId === "string" ? body.sessionId : undefined,
        conversationId: localConversationId,
        falConversationId,
        attachments,
        settings,
      }));
    }
  } else if (provider === "fal" || env.isFalConfigured) {
    try {
      ({ session, snapshot } = await createAgentMessageTask({
        message,
        sessionId: typeof body.sessionId === "string" ? body.sessionId : undefined,
        conversationId: localConversationId,
        falConversationId,
        attachments,
        settings,
      }));
    } catch (err) {
      const normalized = normalizeError(err);
      const isFalAuthOrBillingError =
        normalized.statusCode === 401 || normalized.statusCode === 403;

      if (
        provider === "auto" &&
        isFalAuthOrBillingError &&
        (wantsVideo ? env.isCloudflareVideoConfigured : env.isCloudflareConfigured)
      ) {
        ({ session, snapshot } = createCloudflareSession({
          prompt: message,
          isVideo: wantsVideo,
          sessionId:
            typeof body.sessionId === "string" ? body.sessionId : undefined,
          conversationId: localConversationId,
          falConversationId,
          attachments,
          settings,
          fallbackReason: normalized.error,
        }));
      } else {
        throw err;
      }
    }
  } else if (wantsVideo ? env.isCloudflareVideoConfigured : env.isCloudflareConfigured) {
    ({ session, snapshot } = createCloudflareSession({
      prompt: message,
      isVideo: wantsVideo,
      sessionId: typeof body.sessionId === "string" ? body.sessionId : undefined,
      conversationId: localConversationId,
      falConversationId,
      attachments,
      settings,
    }));
  } else {
    ({ session, snapshot } = await createAgentMessageTask({
      message,
      sessionId: typeof body.sessionId === "string" ? body.sessionId : undefined,
      conversationId: localConversationId,
      falConversationId,
      attachments,
      settings,
    }));
  }

  if (env.isSupabaseConfigured) {
    const conv = await ensureConversation({
      conversationId: localConversationId,
      falConversationId: snapshot.falConversationId,
      initialPrompt: message || attachments[0]?.fileName || "Creative brief",
    });
    if (conv) {
      localConversationId = conv.id;
      conversationTitle = conv.title;
      await saveUserMessage({
        conversationId: conv.id,
        content: message,
        attachments,
      });
      await saveAssistantSnapshot({
        conversationId: conv.id,
        snapshot,
      });
      await updateConversationFalId(conv.id, snapshot.falConversationId);
      session.conversationId = conv.id;
      registerSessionMapping({
        sessionId: session.sessionId,
        responseId: session.responseId,
        falConversationId: session.falConversationId,
        conversationId: conv.id,
      });
    }
  }

  res.status(202).json({
    sessionId: session.sessionId,
    responseId: snapshot.responseId,
    conversationId: localConversationId ?? snapshot.falConversationId,
    falConversationId: snapshot.falConversationId,
    title: conversationTitle,
    snapshot,
  });
}

export async function getAgentStream(req: Request, res: Response): Promise<void> {
  const sessionParam = String(req.params.sessionId ?? "").trim();
  const { sessionId, responseId, conversationId } =
    resolveSessionMapping(sessionParam);

  initSse(res);
  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  });

  try {
    const finalSnapshot = isCloudflareSession(sessionId)
      ? await runCloudflareImageStream(
        sessionId,
        (snapshot) => {
          writeSseEvent(res, "snapshot", {
            sessionId,
            conversationId: conversationId ?? snapshot.falConversationId,
            snapshot,
          });
        },
        controller.signal
      )
      : await streamAgentResponseById(
        responseId,
        (snapshot) => {
          writeSseEvent(res, "snapshot", {
            sessionId,
            conversationId: conversationId ?? snapshot.falConversationId,
            snapshot,
          });
        },
        controller.signal
      );

    if (finalSnapshot && env.isSupabaseConfigured && conversationId) {
      await updateConversationFalId(
        conversationId,
        finalSnapshot.falConversationId
      );
      await saveAssistantSnapshot({
        conversationId,
        snapshot: finalSnapshot,
      });
    }

    writeSseEvent(res, "done", {
      sessionId,
      conversationId: conversationId ?? finalSnapshot?.falConversationId,
      snapshot: finalSnapshot,
    });
  } catch (err) {
    if (!controller.signal.aborted) {
      const normalized = normalizeError(err);
      writeSseEvent(res, "error", {
        message: normalized.error,
        code: normalized.code,
        statusCode: normalized.statusCode,
      });
    }
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
}

export async function postAgentApproval(
  req: Request,
  res: Response
): Promise<void> {
  const body = (req.body ?? {}) as AgentApprovalBody;
  const targetId =
    typeof body.responseId === "string" && body.responseId.trim()
      ? body.responseId.trim()
      : typeof body.sessionId === "string" && body.sessionId.trim()
        ? body.sessionId.trim()
        : "";

  if (!targetId) {
    throw new AppError(
      "responseId or sessionId is required.",
      400,
      "MISSING_RESPONSE_ID"
    );
  }
  if (typeof body.inputRequestId !== "string" || !body.inputRequestId.trim()) {
    throw new AppError(
      "inputRequestId is required.",
      400,
      "MISSING_INPUT_REQUEST_ID"
    );
  }

  const { sessionId, responseId, conversationId } =
    resolveSessionMapping(targetId);
  const answer = validateAnswer(body.answer);

  const snapshot = await submitAgentApprovalOrAnswer({
    responseId,
    inputRequestId: body.inputRequestId.trim(),
    answer,
  });

  const resolvedConvId =
    typeof body.conversationId === "string" && body.conversationId.trim()
      ? body.conversationId.trim()
      : conversationId;

  if (env.isSupabaseConfigured && resolvedConvId) {
    await saveAssistantSnapshot({
      conversationId: resolvedConvId,
      snapshot,
    });
  }

  res.json({
    sessionId,
    responseId: snapshot.responseId,
    conversationId: resolvedConvId ?? snapshot.falConversationId,
    snapshot,
  });
}

export async function postAgentCancel(req: Request, res: Response): Promise<void> {
  const targetId = String(req.params.sessionId ?? req.params.responseId ?? "").trim();
  const { sessionId, responseId, conversationId } =
    resolveSessionMapping(targetId);
  const snapshot = await cancelAgentResponseById(responseId);
  if (env.isSupabaseConfigured && conversationId) {
    await saveAssistantSnapshot({
      conversationId,
      snapshot,
    });
  }
  res.json({ sessionId, responseId, snapshot });
}

export async function getAgentModels(_req: Request, res: Response): Promise<void> {
  const models = await listAvailableAgentModels();
  res.json({ models });
}

export async function getPreferences(_req: Request, res: Response): Promise<void> {
  const preferences = await getAgentPreferences();
  res.json({ preferences });
}

export async function getConversations(_req: Request, res: Response): Promise<void> {
  if (env.isSupabaseConfigured) {
    const conversations = await listStoredConversations();
    res.json({ source: "supabase", conversations });
    return;
  }

  if (env.isFalConfigured) {
    const page = await listFalConversations();
    res.json({
      source: "fal",
      conversations: page.data.map((c) => ({
        id: c.id,
        falConversationId: c.id,
        title: c.title || "Untitled creative session",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })),
    });
    return;
  }

  res.json({ source: "none", conversations: [] });
}

export async function getConversationDetail(
  req: Request,
  res: Response
): Promise<void> {
  const id = String(req.params.id ?? "").trim();
  if (!id) {
    throw new AppError("Conversation ID is required.", 400, "MISSING_ID");
  }

  if (env.isSupabaseConfigured) {
    const record = await getStoredConversationWithMessages(id);
    if (!record) {
      throw new AppError("Conversation not found.", 404, "NOT_FOUND");
    }
    res.json(record);
    return;
  }

  if (env.isFalConfigured) {
    const { conv, items } = await retrieveFalConversationWithItems(id);
    res.json({
      conversation: {
        id: conv.id,
        falConversationId: conv.id,
        title: conv.title || "Creative session",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      falItems: items,
    });
    return;
  }

  throw new AppError("Conversation persistence is not configured.", 404, "NOT_FOUND");
}

export async function patchConversation(
  req: Request,
  res: Response
): Promise<void> {
  const id = String(req.params.id ?? "").trim();
  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  if (!title || title.length > 120) {
    throw new AppError(
      "Title is required and must be 120 characters or fewer.",
      400,
      "INVALID_TITLE"
    );
  }

  if (env.isSupabaseConfigured) {
    const updated = await renameStoredConversation(id, title);
    if (!updated) {
      throw new AppError("Conversation not found.", 404, "NOT_FOUND");
    }
    res.json({ conversation: updated });
    return;
  }

  const updated = await renameFalConversation(id, title);
  res.json({
    conversation: {
      id: updated.id,
      falConversationId: updated.id,
      title: updated.title || title,
    },
  });
}

export async function deleteConversation(
  req: Request,
  res: Response
): Promise<void> {
  const id = String(req.params.id ?? "").trim();
  if (env.isSupabaseConfigured) {
    await deleteStoredConversation(id);
    res.json({ deleted: true, id });
    return;
  }

  const result = await deleteFalConversation(id);
  res.json(result);
}
