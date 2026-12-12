import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { env } from "../config/env.js";
import { AppError } from "../middleware/error.middleware.js";
import type {
  AttachmentInput,
  NormalizedAgentSnapshot,
  NormalizedArtifact,
  SessionMapping,
  StudioGenerationSettings,
} from "../types/agent.types.js";
import { buildStructuredMediaBundle } from "./media.service.js";

export const CLOUDFLARE_FREE_ALLROUNDER_MODEL =
  "@cf/black-forest-labs/flux-2-klein-4b";

const GENERATED_DIR = path.resolve(process.cwd(), "generated-media");

const ASPECT_DIMENSIONS: Record<string, { width: number; height: number }> = {
  "1:1": { width: 1024, height: 1024 },
  "16:9": { width: 1280, height: 720 },
  "9:16": { width: 720, height: 1280 },
  "4:3": { width: 1024, height: 768 },
  "3:4": { width: 768, height: 1024 },
  "3:2": { width: 1152, height: 768 },
  "2:3": { width: 768, height: 1152 },
  "21:9": { width: 1344, height: 576 },
};

interface CloudflareTaskState {
  sessionId: string;
  responseId: string;
  falConversationId: string;
  conversationId?: string;
  prompt: string;
  isVideo: boolean;
  attachments: AttachmentInput[];
  settings?: StudioGenerationSettings;
  fallbackReason?: string;
  createdAt: number;
}

const cloudflareTasks = new Map<string, CloudflareTaskState>();

export function getGeneratedMediaDir(): string {
  return GENERATED_DIR;
}

export function isCloudflareSession(sessionOrResponseId: string): boolean {
  return cloudflareTasks.has(sessionOrResponseId);
}

export async function saveLocalMediaFile(params: {
  buffer: Buffer;
  mimeType: string;
  originalName: string;
}): Promise<AttachmentInput> {
  await fs.mkdir(GENERATED_DIR, { recursive: true });
  const mime = params.mimeType.toLowerCase();
  const ext =
    mime === "image/png"
      ? "png"
      : mime === "image/webp"
      ? "webp"
      : mime === "video/mp4"
      ? "mp4"
      : mime === "video/webm"
      ? "webm"
      : mime === "video/quicktime"
      ? "mov"
      : "jpg";
  const fileName = `${crypto.randomUUID()}.${ext}`;
  const fullPath = path.join(GENERATED_DIR, fileName);
  await fs.writeFile(fullPath, params.buffer);

  return {
    url: `/api/media/${fileName}`,
    mimeType: params.mimeType,
    fileName: params.originalName,
    kind: mime.startsWith("video/") ? "video" : "image",
  };
}

async function loadImageBlobForReference(
  attachment: AttachmentInput
): Promise<{ blob: Blob; fileName: string }> {
  if (attachment.url.startsWith("/api/media/")) {
    const baseName = attachment.url.slice("/api/media/".length);
    if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(baseName)) {
      throw new AppError(
        "Invalid local reference image path.",
        400,
        "INVALID_ATTACHMENT_URL"
      );
    }
    const fullPath = path.join(GENERATED_DIR, baseName);
    const bytes = await fs.readFile(fullPath);
    return {
      blob: new Blob([bytes], { type: attachment.mimeType || "image/png" }),
      fileName: attachment.fileName || baseName,
    };
  }

  const res = await fetch(attachment.url, {
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new AppError(
      `Failed to fetch reference image (${res.status}).`,
      400,
      "REFERENCE_FETCH_FAILED"
    );
  }
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > 10 * 1024 * 1024) {
    throw new AppError(
      "Referenced image exceeds the 10 MB limit.",
      413,
      "IMAGE_TOO_LARGE"
    );
  }
  const mime = res.headers.get("content-type") || attachment.mimeType || "image/jpeg";
  return {
    blob: new Blob([bytes], { type: mime }),
    fileName: attachment.fileName || "reference.jpg",
  };
}

export function createCloudflareSession(params: {
  prompt: string;
  isVideo?: boolean;
  sessionId?: string;
  conversationId?: string;
  falConversationId?: string;
  attachments?: AttachmentInput[];
  settings?: StudioGenerationSettings;
  fallbackReason?: string;
}): { session: SessionMapping; snapshot: NormalizedAgentSnapshot } {
  const isVideo = Boolean(params.isVideo);
  if (isVideo ? !env.isCloudflareVideoConfigured : !env.isCloudflareConfigured) {
    throw new AppError(
      isVideo
        ? "Cloudflare video generation requires CLOUDFLARE_VIDEO_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in backend/.env."
        : "Cloudflare Workers AI requires both CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in backend/.env.",
      503,
      "CLOUDFLARE_NOT_CONFIGURED"
    );
  }

  const responseId = `cf_resp_${crypto.randomUUID()}`;
  const sessionId = params.sessionId?.trim() || responseId;
  const falConversationId =
    params.falConversationId?.trim() || `cf_conv_${crypto.randomUUID()}`;

  const task: CloudflareTaskState = {
    sessionId,
    responseId,
    falConversationId,
    conversationId: params.conversationId,
    prompt: params.prompt,
    isVideo,
    attachments: params.attachments ?? [],
    settings: params.settings,
    fallbackReason: params.fallbackReason,
    createdAt: Date.now(),
  };

  cloudflareTasks.set(sessionId, task);
  cloudflareTasks.set(responseId, task);

  const hasImageRefs = (params.attachments ?? []).some(
    (a) => a.kind === "image" || a.mimeType.startsWith("image/")
  );
  const modelName = isVideo
    ? env.cloudflareVideoModel
    : CLOUDFLARE_FREE_ALLROUNDER_MODEL;
  const opKind = isVideo
    ? hasImageRefs
      ? "image-to-video"
      : "text-to-video"
    : hasImageRefs
    ? "image-to-image"
    : "text-to-image";

  const snapshot: NormalizedAgentSnapshot = {
    responseId,
    falConversationId,
    status: "queued",
    phase: "queued",
    sequenceNumber: 1,
    outputText: "",
    operations: [
      {
        id: "cf_op_1",
        type: "fal.operation",
        kind: opKind,
        name: `Cloudflare AI (${modelName})`,
        status: "queued",
        artifact_ids: [],
        error: null,
      },
    ],
    activities: [
      {
        id: "cf_act_1",
        turn_id: responseId,
        label: isVideo
          ? `Preparing video generation (${modelName})`
          : hasImageRefs
          ? "Preparing reference image edit (FLUX.2 Klein 4B)"
          : "Preparing free generation (FLUX.2 Klein 4B)",
        status: "running",
        started_at: Date.now(),
        kind: "tool",
        node: "cloudflare_workers_ai",
        name: modelName,
      },
    ],
    plan: null,
    artifacts: [],
    finalArtifacts: [],
    media: { images: [], videos: [], audio: [], files: [] },
    pendingInputs: [],
    usage: null,
    error: null,
  };

  return {
    session: {
      sessionId,
      responseId,
      falConversationId,
      conversationId: params.conversationId,
      createdAt: Date.now(),
    },
    snapshot,
  };
}

export async function runCloudflareImageStream(
  sessionOrResponseId: string,
  onSnapshot: (snapshot: NormalizedAgentSnapshot) => void,
  signal?: AbortSignal
): Promise<NormalizedAgentSnapshot> {
  const task = cloudflareTasks.get(sessionOrResponseId);
  if (!task) {
    throw new AppError(
      "Cloudflare session not found.",
      404,
      "SESSION_NOT_FOUND"
    );
  }

  const imageAttachments = task.attachments.filter(
    (a) => a.kind === "image" || a.mimeType.startsWith("image/")
  );

  if (task.isVideo) {
    const startedAt = Date.now();
    const videoModel = env.cloudflareVideoModel;
    const opKind = imageAttachments.length > 0 ? "image-to-video" : "text-to-video";

    onSnapshot({
      responseId: task.responseId,
      falConversationId: task.falConversationId,
      status: "in_progress",
      phase: "running",
      sequenceNumber: 2,
      outputText: `Generating video via Cloudflare AI (${videoModel})...`,
      operations: [
        {
          id: "cf_op_1",
          type: "fal.operation",
          kind: opKind,
          name: `Cloudflare AI (${videoModel})`,
          status: "in_progress",
          artifact_ids: [],
          error: null,
          progress: {
            completed: 1,
            total: 2,
            message: "Rendering video frames...",
          },
        },
      ],
      activities: [
        {
          id: "cf_act_1",
          turn_id: task.responseId,
          label: `Generating video with ${videoModel}`,
          status: "running",
          started_at: startedAt,
          kind: "tool",
          node: "cloudflare_workers_ai",
          name: videoModel,
        },
      ],
      plan: null,
      artifacts: [],
      finalArtifacts: [],
      media: { images: [], videos: [], audio: [], files: [] },
      pendingInputs: [],
      usage: null,
      error: null,
    });

    const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
      env.cloudflareAccountId
    )}/ai/run`;

    const videoInput: Record<string, unknown> = {
      prompt: task.prompt,
      ...(task.settings?.aspectRatio
        ? { aspect_ratio: task.settings.aspectRatio }
        : {}),
      ...(typeof task.settings?.duration === "number"
        ? { duration: task.settings.duration }
        : { duration: 5 }),
      ...(task.settings?.resolution
        ? { resolution: task.settings.resolution }
        : {}),
    };

    const cfRes = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.cloudflareVideoApiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: videoModel,
        input: videoInput,
      }),
      signal,
    });

    const payload = (await cfRes.json().catch(() => ({}))) as {
      success?: boolean;
      errors?: Array<{ code?: number; message?: string }>;
      result?: {
        url?: string;
        video?: string | { url?: string };
      };
    };

    const videoUrl =
      typeof payload.result?.video === "string"
        ? payload.result.video
        : payload.result?.video?.url || payload.result?.url || "";

    if (!cfRes.ok || !payload.success || !videoUrl) {
      const cfMsg =
        payload.errors?.[0]?.message ||
        `Cloudflare video generation failed (${cfRes.status}).`;
      throw new AppError(
        cfMsg,
        cfRes.status || 502,
        cfRes.status === 402 ? "CLOUDFLARE_CREDITS_REQUIRED" : "CLOUDFLARE_VIDEO_ERROR"
      );
    }

    const artifact: NormalizedArtifact = {
      id: `cf_art_${crypto.randomUUID()}`,
      kind: "media",
      mediaType: "video",
      producedBy: videoModel,
      isFinal: true,
      files: [
        {
          role: "video",
          url: videoUrl,
          mimeType: "video/mp4",
          expiresAt: null,
        },
      ],
    };

    const completedAt = Date.now();
    const completedSnapshot: NormalizedAgentSnapshot = {
      responseId: task.responseId,
      falConversationId: task.falConversationId,
      status: "completed",
      phase: "finished",
      sequenceNumber: 3,
      outputText: `Generated video via **Cloudflare AI** (\`${videoModel}\`).`,
      operations: [
        {
          id: "cf_op_1",
          type: "fal.operation",
          kind: opKind,
          name: `Cloudflare AI (${videoModel})`,
          status: "completed",
          artifact_ids: [artifact.id],
          error: null,
          progress: { completed: 2, total: 2, message: "Video ready" },
        },
      ],
      activities: [
        {
          id: "cf_act_1",
          turn_id: task.responseId,
          label: `Generated video with ${videoModel}`,
          status: "completed",
          started_at: startedAt,
          ended_at: completedAt,
          duration_ms: completedAt - startedAt,
          kind: "tool",
          node: "cloudflare_workers_ai",
          name: videoModel,
        },
      ],
      plan: null,
      artifacts: [artifact],
      finalArtifacts: [artifact],
      media: buildStructuredMediaBundle([artifact]),
      pendingInputs: [],
      usage: null,
      error: null,
    };

    onSnapshot(completedSnapshot);
    return completedSnapshot;
  }

  const opKind = imageAttachments.length > 0 ? "image-to-image" : "text-to-image";

  const startedAt = Date.now();
  const runningSnapshot: NormalizedAgentSnapshot = {
    responseId: task.responseId,
    falConversationId: task.falConversationId,
    status: "in_progress",
    phase: "running",
    sequenceNumber: 2,
    outputText: task.fallbackReason
      ? `Using Cloudflare Workers AI free model (${CLOUDFLARE_FREE_ALLROUNDER_MODEL})...`
      : `Generating via Cloudflare Workers AI (${CLOUDFLARE_FREE_ALLROUNDER_MODEL})...`,
    operations: [
      {
        id: "cf_op_1",
        type: "fal.operation",
        kind: opKind,
        name: `Cloudflare Workers AI (${CLOUDFLARE_FREE_ALLROUNDER_MODEL})`,
        status: "in_progress",
        artifact_ids: [],
        error: null,
        progress: {
          completed: 1,
          total: 2,
          message:
            imageAttachments.length > 0
              ? `Applying edits with ${imageAttachments.length} reference image(s)...`
              : "Running FLUX.2 Klein 4B generation...",
        },
      },
    ],
    activities: [
      {
        id: "cf_act_1",
        turn_id: task.responseId,
        label:
          imageAttachments.length > 0
            ? "Editing reference image with flux-2-klein-4b"
            : "Generating image with flux-2-klein-4b",
        status: "running",
        started_at: startedAt,
        kind: "tool",
        node: "cloudflare_workers_ai",
        name: CLOUDFLARE_FREE_ALLROUNDER_MODEL,
      },
    ],
    plan: null,
    artifacts: [],
    finalArtifacts: [],
    media: { images: [], videos: [], audio: [], files: [] },
    pendingInputs: [],
    usage: null,
    error: null,
  };

  onSnapshot(runningSnapshot);

  if (/\b(video|animate|animation|clip|movie|mp4|motion)\b/i.test(task.prompt)) {
    throw new AppError(
      "Cloudflare Workers AI free tier supports image generation and editing only (0 native video models exist in its catalog). Video generation requires a funded AGENT-preset FAL_KEY.",
      400,
      "VIDEO_REQUIRES_FAL_AGENT"
    );
  }

  const dims =
    (task.settings?.aspectRatio &&
      ASPECT_DIMENSIONS[task.settings.aspectRatio]) || {
      width: 1024,
      height: 1024,
    };

  const form = new FormData();
  form.append(
    "prompt",
    task.prompt || "Enhance and refine image 0 with clean studio lighting"
  );
  form.append("width", String(dims.width));
  form.append("height", String(dims.height));

  // Attach up to 4 reference images (input_image_0 .. input_image_3)
  for (let i = 0; i < Math.min(imageAttachments.length, 4); i += 1) {
    const att = imageAttachments[i]!;
    const loaded = await loadImageBlobForReference(att);
    form.append(`input_image_${i}`, loaded.blob, loaded.fileName);
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    env.cloudflareAccountId
  )}/ai/run/${CLOUDFLARE_FREE_ALLROUNDER_MODEL}`;

  const cfRes = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.cloudflareApiToken}`,
    },
    body: form,
    signal,
  });

  const payload = (await cfRes.json().catch(() => ({}))) as {
    success?: boolean;
    errors?: Array<{ code?: number; message?: string }>;
    result?: { image?: string };
  };

  if (!cfRes.ok || !payload.success || !payload.result?.image) {
    const cfMsg =
      payload.errors?.[0]?.message ||
      `Cloudflare Workers AI request failed (${cfRes.status}).`;
    throw new AppError(cfMsg, cfRes.status || 502, "CLOUDFLARE_AI_ERROR");
  }

  await fs.mkdir(GENERATED_DIR, { recursive: true });
  const fileName = `${crypto.randomUUID()}.jpg`;
  const filePath = path.join(GENERATED_DIR, fileName);
  const buffer = Buffer.from(payload.result.image, "base64");
  await fs.writeFile(filePath, buffer);

  const imageUrl = `/api/media/${fileName}`;
  const artifact: NormalizedArtifact = {
    id: `cf_art_${crypto.randomUUID()}`,
    kind: "media",
    mediaType: "image",
    producedBy: CLOUDFLARE_FREE_ALLROUNDER_MODEL,
    isFinal: true,
    files: [
      {
        role: "image",
        url: imageUrl,
        mimeType: "image/jpeg",
        expiresAt: null,
      },
    ],
  };

  const completedAt = Date.now();
  const modeNote =
    imageAttachments.length > 0
      ? `Edited with ${imageAttachments.length} reference image(s)`
      : `Generated (${dims.width}×${dims.height})`;
  const note = task.fallbackReason
    ? `${modeNote} via **Cloudflare Workers AI** (\`${CLOUDFLARE_FREE_ALLROUNDER_MODEL}\`, free-tier fallback because fal Agent SDK returned: ${task.fallbackReason}).`
    : `${modeNote} via **Cloudflare Workers AI** (\`${CLOUDFLARE_FREE_ALLROUNDER_MODEL}\`).`;

  const completedSnapshot: NormalizedAgentSnapshot = {
    responseId: task.responseId,
    falConversationId: task.falConversationId,
    status: "completed",
    phase: "finished",
    sequenceNumber: 3,
    outputText: note,
    operations: [
      {
        id: "cf_op_1",
        type: "fal.operation",
        kind: opKind,
        name: `Cloudflare Workers AI (${CLOUDFLARE_FREE_ALLROUNDER_MODEL})`,
        status: "completed",
        artifact_ids: [artifact.id],
        error: null,
        progress: {
          completed: 2,
          total: 2,
          message: "Image ready",
        },
      },
    ],
    activities: [
      {
        id: "cf_act_1",
        turn_id: task.responseId,
        label:
          imageAttachments.length > 0
            ? "Edited image with flux-2-klein-4b"
            : "Generated image with flux-2-klein-4b",
        status: "completed",
        started_at: startedAt,
        ended_at: completedAt,
        duration_ms: completedAt - startedAt,
        kind: "tool",
        node: "cloudflare_workers_ai",
        name: CLOUDFLARE_FREE_ALLROUNDER_MODEL,
      },
    ],
    plan: null,
    artifacts: [artifact],
    finalArtifacts: [artifact],
    media: buildStructuredMediaBundle([artifact]),
    pendingInputs: [],
    usage: null,
    error: null,
  };

  onSnapshot(completedSnapshot);
  return completedSnapshot;
}
