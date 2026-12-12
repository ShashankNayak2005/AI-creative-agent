import crypto from "node:crypto";
import {
  createFalClient,
  type AgentAnswer,
  type AgentClient,
  type AgentInputContent,
  type AgentMessage,
  type AgentOperation,
  type AgentPlanBlock,
  type AgentRequest,
  type AgentResponseView,
  type FalClient,
} from "@fal-ai/client";
import { env } from "../config/env.js";
import { AppError, FalConfigError } from "../middleware/error.middleware.js";
import type {
  AttachmentInput,
  NormalizedAgentSnapshot,
  SessionMapping,
  StudioGenerationSettings,
} from "../types/agent.types.js";
import {
  buildStructuredMediaBundle,
  normalizeArtifacts,
  uploadAttachment,
  validateUploadFile,
} from "./media.service.js";

const DEFAULT_CREATE_TIMEOUT_MS = 30_000;
const DEFAULT_STREAM_TIMEOUT_MS = 300_000; // 5 minutes for multi-step/video generation
const SESSION_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

let cachedFalClient: FalClient | null = null;
const sessionMap = new Map<string, SessionMapping>();

export function getFalClient(): FalClient {
  if (!env.isFalConfigured) {
    throw new FalConfigError(
      "FAL_KEY is not configured on the backend. Create an API key with the AGENT permission preset and add it to backend/.env."
    );
  }
  if (!cachedFalClient) {
    cachedFalClient = createFalClient({
      credentials: env.falKey,
      retry: { maxRetries: 3 },
    });
  }
  return cachedFalClient;
}

export function getAgentClient(): AgentClient {
  return getFalClient().agent;
}

function pruneExpiredSessions(): void {
  const cutoff = Date.now() - SESSION_TTL_MS;
  for (const [key, entry] of sessionMap.entries()) {
    if (entry.createdAt < cutoff) {
      sessionMap.delete(key);
    }
  }
}

export function registerSessionMapping(params: {
  sessionId?: string;
  responseId: string;
  falConversationId: string;
  conversationId?: string;
}): SessionMapping {
  pruneExpiredSessions();
  const sessionId = params.sessionId?.trim() || params.responseId;
  const mapping: SessionMapping = {
    sessionId,
    responseId: params.responseId,
    falConversationId: params.falConversationId,
    conversationId: params.conversationId,
    createdAt: Date.now(),
  };
  sessionMap.set(sessionId, mapping);
  sessionMap.set(params.responseId, mapping);
  return mapping;
}

export function resolveSessionMapping(sessionOrResponseId: string): {
  sessionId: string;
  responseId: string;
  conversationId?: string;
} {
  const trimmed = sessionOrResponseId.trim();
  if (!trimmed) {
    throw new AppError("sessionId is required.", 400, "INVALID_SESSION_ID");
  }
  const found = sessionMap.get(trimmed);
  if (found) {
    return {
      sessionId: found.sessionId,
      responseId: found.responseId,
      conversationId: found.conversationId,
    };
  }
  // Allow direct recovery using a fal responseId even after server restart
  return {
    sessionId: trimmed,
    responseId: trimmed,
  };
}

function extractPlanBlock(response: AgentResponseView): AgentPlanBlock | null {
  for (let i = response.output.length - 1; i >= 0; i -= 1) {
    const item = response.output[i];
    if (item && item.type === "message") {
      const msg = item as AgentMessage;
      for (const block of msg.content) {
        if (block.type === "fal.block" && block.kind === "plan") {
          return block as AgentPlanBlock;
        }
      }
    }
  }
  return null;
}

export function normalizeAgentResponse(
  response: AgentResponseView
): NormalizedAgentSnapshot {
  const finalIds = new Set(response.fal.final_artifact_ids ?? []);
  const operations = response.output.filter(
    (item): item is AgentOperation => item.type === "fal.operation"
  );
  const artifacts = normalizeArtifacts(response.artifacts ?? [], finalIds);
  const finalArtifacts = normalizeArtifacts(
    response.final_artifacts ?? [],
    finalIds
  );
  const mediaSource = finalArtifacts.length > 0 ? finalArtifacts : artifacts;

  return {
    responseId: response.id,
    falConversationId: response.fal.conversation_id,
    status: response.status,
    phase: response.fal.phase,
    sequenceNumber: response.fal.sequence_number,
    outputText: response.output_text ?? "",
    operations,
    activities: response.fal.activities ?? [],
    plan: extractPlanBlock(response),
    artifacts,
    finalArtifacts,
    media: buildStructuredMediaBundle(mediaSource),
    pendingInputs: response.pending_inputs ?? [],
    usage: response.usage ?? null,
    error: response.error ?? null,
  };
}

function buildAgentRequest(params: {
  message: string;
  falConversationId?: string;
  attachments?: AttachmentInput[];
  settings?: StudioGenerationSettings;
}): AgentRequest {
  const { message, falConversationId, attachments, settings } = params;

  let input: AgentRequest["input"] = message;

  if (attachments && attachments.length > 0) {
    const content: AgentInputContent[] = [];
    if (message.trim().length > 0) {
      content.push({ type: "input_text", text: message });
    }
    for (const attachment of attachments) {
      if (attachment.kind === "image" || attachment.mimeType.startsWith("image/")) {
        content.push({ type: "input_image", image_url: attachment.url });
      } else {
        content.push({
          type: "input_file",
          file_url: attachment.url,
          mime_type: attachment.mimeType,
        });
      }
    }
    input = [{ role: "user", content }];
  }

  const falConfig: NonNullable<AgentRequest["fal"]> = {};
  if (settings) {
    const preferences: Record<string, unknown> = {};
    if (settings.aspectRatio) preferences.aspect_ratio = settings.aspectRatio;
    if (settings.resolution) preferences.resolution = settings.resolution;
    if (typeof settings.duration === "number") {
      preferences.duration = settings.duration;
    }
    if (typeof settings.generateAudio === "boolean") {
      preferences.generate_audio = settings.generateAudio;
    }

    if (
      Object.keys(preferences).length > 0 ||
      typeof settings.reviewBeforeGenerating === "boolean"
    ) {
      falConfig.generation_settings_overrides = {
        ...(Object.keys(preferences).length > 0 ? { preferences } : {}),
        ...(typeof settings.reviewBeforeGenerating === "boolean"
          ? { reviewBeforeGenerating: settings.reviewBeforeGenerating }
          : {}),
      };
    }
  }

  return {
    input,
    ...(settings?.model ? { model: settings.model } : {}),
    ...(falConversationId ? { conversation: falConversationId } : {}),
    ...(Object.keys(falConfig).length > 0 ? { fal: falConfig } : {}),
  };
}

export async function createAgentMessageTask(params: {
  message: string;
  sessionId?: string;
  conversationId?: string;
  falConversationId?: string;
  attachments?: AttachmentInput[];
  settings?: StudioGenerationSettings;
}): Promise<{
  session: SessionMapping;
  snapshot: NormalizedAgentSnapshot;
}> {
  const agent = getAgentClient();
  const request = buildAgentRequest({
    message: params.message,
    falConversationId: params.falConversationId,
    attachments: params.attachments,
    settings: params.settings,
  });

  const response = await agent.responses.create(request, {
    timeoutMs: DEFAULT_CREATE_TIMEOUT_MS,
    idempotencyKey: crypto.randomUUID(),
  });

  const snapshot = normalizeAgentResponse(response);
  const session = registerSessionMapping({
    sessionId: params.sessionId,
    responseId: snapshot.responseId,
    falConversationId: snapshot.falConversationId,
    conversationId: params.conversationId,
  });

  return { session, snapshot };
}

export async function streamAgentResponseById(
  responseId: string,
  onSnapshot: (snapshot: NormalizedAgentSnapshot) => void,
  signal?: AbortSignal
): Promise<NormalizedAgentSnapshot | null> {
  const agent = getAgentClient();
  let latest: NormalizedAgentSnapshot | null = null;

  for await (const response of agent.responses.stream(responseId, {
    signal,
    timeoutMs: DEFAULT_STREAM_TIMEOUT_MS,
    maxReconnects: 3,
    reconnectDelayMs: 1000,
  })) {
    latest = normalizeAgentResponse(response);
    onSnapshot(latest);
  }

  return latest;
}

export async function submitAgentApprovalOrAnswer(params: {
  responseId: string;
  inputRequestId: string;
  answer: AgentAnswer;
}): Promise<NormalizedAgentSnapshot> {
  const agent = getAgentClient();
  const response = await agent.responses.answer(
    params.responseId,
    {
      input_request_id: params.inputRequestId,
      answer: params.answer,
    },
    {
      timeoutMs: DEFAULT_CREATE_TIMEOUT_MS,
      idempotencyKey: crypto.randomUUID(),
    }
  );
  return normalizeAgentResponse(response);
}

export async function cancelAgentResponseById(
  responseId: string
): Promise<NormalizedAgentSnapshot> {
  const agent = getAgentClient();
  const response = await agent.responses.cancel(responseId, {
    timeoutMs: DEFAULT_CREATE_TIMEOUT_MS,
  });
  return normalizeAgentResponse(response);
}

export async function uploadAttachmentFile(file: {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}): Promise<AttachmentInput> {
  validateUploadFile(file);
  const client = getFalClient();
  return uploadAttachment(client, file);
}

export async function listAvailableAgentModels() {
  const agent = getAgentClient();
  return agent.models.listAgentModels();
}

export async function getAgentPreferences() {
  const agent = getAgentClient();
  return agent.preferences.retrieve();
}

export async function listFalConversations() {
  const agent = getAgentClient();
  return agent.conversations.list({ limit: 30 });
}

export async function retrieveFalConversationWithItems(conversationId: string) {
  const agent = getAgentClient();
  const [conv, itemsPage] = await Promise.all([
    agent.conversations.retrieve(conversationId),
    agent.conversations.items.list(conversationId, { limit: 100 }),
  ]);
  return { conv, items: itemsPage.data };
}

export async function renameFalConversation(id: string, title: string) {
  const agent = getAgentClient();
  return agent.conversations.update(id, { title });
}

export async function deleteFalConversation(id: string) {
  const agent = getAgentClient();
  return agent.conversations.delete(id);
}
