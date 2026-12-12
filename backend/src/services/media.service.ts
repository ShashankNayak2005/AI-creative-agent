import type { AgentArtifact, FalClient } from "@fal-ai/client";
import net from "node:net";
import { AppError } from "../middleware/error.middleware.js";
import type {
  AttachmentInput,
  NormalizedArtifact,
  StructuredMediaBundle,
  StructuredMediaItem,
} from "../types/agent.types.js";

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB

export const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const ALLOWED_VIDEO_MIMES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "0.0.0.0" ||
    host === "::1"
  ) {
    return true;
  }

  const ipVersion = net.isIP(host);
  if (ipVersion === 4) {
    const parts = host.split(".").map((n) => Number.parseInt(n, 10));
    const [a = 0, b = 0] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  } else if (ipVersion === 6) {
    if (host === "::1" || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80")) {
      return true;
    }
  }

  return false;
}

export function validateSafeMediaUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new AppError("Invalid media URL format.", 400, "INVALID_ATTACHMENT_URL");
  }

  if (parsed.protocol !== "https:") {
    throw new AppError(
      "Media reference URLs must use HTTPS.",
      400,
      "INSECURE_ATTACHMENT_URL"
    );
  }

  if (parsed.username || parsed.password) {
    throw new AppError(
      "Media reference URLs must not contain embedded credentials.",
      400,
      "INVALID_ATTACHMENT_URL"
    );
  }

  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new AppError(
      "Private or loopback hostnames are not allowed for media URLs.",
      400,
      "FORBIDDEN_ATTACHMENT_URL"
    );
  }

  return parsed;
}

export function inferMediaKindFromUrl(
  urlObj: URL,
  explicitKind?: "image" | "video"
): { kind: "image" | "video"; mimeType: string; fileName: string } {
  const pathname = urlObj.pathname.toLowerCase();
  const rawName = urlObj.pathname.split("/").filter(Boolean).pop() || "reference";
  const fileName = decodeURIComponent(rawName).slice(0, 200) || "reference";

  if (explicitKind === "video" || /\.(mp4|webm|mov)(\?|$)/i.test(pathname)) {
    const mimeType = pathname.endsWith(".webm")
      ? "video/webm"
      : pathname.endsWith(".mov")
      ? "video/quicktime"
      : "video/mp4";
    return { kind: "video", mimeType, fileName };
  }

  const mimeType = pathname.endsWith(".png")
    ? "image/png"
    : pathname.endsWith(".webp")
    ? "image/webp"
    : "image/jpeg";
  return { kind: "image", mimeType, fileName };
}

export function validateUploadFile(file: {
  originalname: string;
  mimetype: string;
  size: number;
}): { kind: "image" | "video"; mimeType: string } {
  const mime = (file.mimetype || "").toLowerCase();

  if (file.size <= 0) {
    throw new AppError("Uploaded file is empty.", 400, "EMPTY_FILE");
  }

  if (ALLOWED_IMAGE_MIMES.has(mime)) {
    if (file.size > MAX_IMAGE_BYTES) {
      throw new AppError(
        "Image file exceeds the 10 MB limit.",
        413,
        "IMAGE_TOO_LARGE"
      );
    }
    return { kind: "image", mimeType: mime };
  }

  if (ALLOWED_VIDEO_MIMES.has(mime)) {
    if (file.size > MAX_VIDEO_BYTES) {
      throw new AppError(
        "Video file exceeds the 25 MB limit.",
        413,
        "VIDEO_TOO_LARGE"
      );
    }
    return { kind: "video", mimeType: mime };
  }

  throw new AppError(
    `Unsupported file type "${file.mimetype}". Allowed images: JPEG, PNG, WEBP. Allowed videos: MP4, WEBM, MOV.`,
    415,
    "UNSUPPORTED_MEDIA_TYPE"
  );
}

export async function uploadAttachment(
  client: FalClient,
  file: {
    buffer: Buffer;
    originalname: string;
    mimetype: string;
    size: number;
  }
): Promise<AttachmentInput> {
  const { kind, mimeType } = validateUploadFile(file);

  const uint8 = new Uint8Array(file.buffer);
  const uploadable = new File([uint8], file.originalname || `upload.${kind}`, {
    type: mimeType,
  });
  const url = await client.storage.upload(uploadable);

  return {
    url,
    mimeType,
    fileName: file.originalname,
    kind,
  };
}

export function normalizeArtifacts(
  artifacts: AgentArtifact[],
  finalIds: Set<string>
): NormalizedArtifact[] {
  return artifacts.map((artifact) => ({
    id: artifact.id,
    kind: artifact.kind,
    mediaType: artifact.media_type,
    producedBy: artifact.produced_by,
    isFinal: finalIds.has(artifact.id),
    files: (artifact.files ?? []).map((file) => ({
      role: file.role,
      url: file.url,
      mimeType: file.mime_type,
      expiresAt: file.url_expires_at ?? null,
    })),
    metadata: artifact.metadata as Record<string, unknown> | undefined,
  }));
}

export function buildStructuredMediaBundle(
  artifacts: NormalizedArtifact[]
): StructuredMediaBundle {
  const bundle: StructuredMediaBundle = {
    images: [],
    videos: [],
    audio: [],
    files: [],
  };

  for (const artifact of artifacts) {
    for (const file of artifact.files) {
      const mime = file.mimeType.toLowerCase();
      const mediaType: StructuredMediaItem["mediaType"] =
        artifact.mediaType ??
        (mime.startsWith("image/")
          ? "image"
          : mime.startsWith("video/")
          ? "video"
          : mime.startsWith("audio/")
          ? "audio"
          : "file");

      const item: StructuredMediaItem = {
        artifactId: artifact.id,
        role: file.role,
        url: file.url,
        mimeType: file.mimeType,
        mediaType,
        isFinal: artifact.isFinal,
        producedBy: artifact.producedBy,
        expiresAt: file.expiresAt,
      };

      if (mediaType === "image") {
        bundle.images.push(item);
      } else if (mediaType === "video") {
        bundle.videos.push(item);
      } else if (mediaType === "audio") {
        bundle.audio.push(item);
      } else {
        bundle.files.push(item);
      }
    }
  }

  return bundle;
}
