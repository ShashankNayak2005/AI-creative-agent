import type {
  AgentActivity,
  AgentAnswer,
  AgentArtifact,
  AgentFailure,
  AgentGenerationPreferences,
  AgentInputRequest,
  AgentOperation,
  AgentPlanBlock,
  AgentResponse,
  AgentStatus,
} from "@fal-ai/client";

export interface AttachmentInput {
  url: string;
  mimeType: string;
  fileName: string;
  kind: "image" | "video" | "file";
}

export type GenerationProvider = "auto" | "fal" | "cloudflare";

export interface StudioGenerationSettings {
  provider?: GenerationProvider;
  model?: string;
  aspectRatio?: AgentGenerationPreferences["aspect_ratio"];
  resolution?: AgentGenerationPreferences["resolution"];
  duration?: number;
  generateAudio?: boolean;
  reviewBeforeGenerating?: boolean;
}

export interface CreateAgentMessageBody {
  message?: string;
  prompt?: string;
  sessionId?: string;
  conversationId?: string;
  falConversationId?: string;
  attachments?: AttachmentInput[];
  settings?: StudioGenerationSettings;
}

export interface AgentApprovalBody {
  sessionId?: string;
  responseId?: string;
  conversationId?: string;
  inputRequestId: string;
  answer: AgentAnswer;
}

export interface StructuredMediaItem {
  artifactId: string;
  role: string;
  url: string;
  mimeType: string;
  mediaType: "image" | "video" | "audio" | "3d" | "file";
  isFinal: boolean;
  producedBy?: string;
  expiresAt?: string | null;
}

export interface StructuredMediaBundle {
  images: StructuredMediaItem[];
  videos: StructuredMediaItem[];
  audio: StructuredMediaItem[];
  files: StructuredMediaItem[];
}

export interface NormalizedArtifact {
  id: string;
  kind: AgentArtifact["kind"];
  mediaType?: AgentArtifact["media_type"];
  producedBy?: string;
  isFinal: boolean;
  files: Array<{
    role: string;
    url: string;
    mimeType: string;
    expiresAt?: string | null;
  }>;
  metadata?: Record<string, unknown>;
}

export interface NormalizedAgentSnapshot {
  responseId: string;
  falConversationId: string;
  status: AgentStatus;
  phase: AgentResponse["fal"]["phase"];
  sequenceNumber: number;
  outputText: string;
  operations: AgentOperation[];
  activities: AgentActivity[];
  plan: AgentPlanBlock | null;
  artifacts: NormalizedArtifact[];
  finalArtifacts: NormalizedArtifact[];
  media: StructuredMediaBundle;
  pendingInputs: AgentInputRequest[];
  usage: AgentResponse["usage"];
  error: AgentFailure | null;
}

export interface SessionMapping {
  sessionId: string;
  responseId: string;
  falConversationId: string;
  conversationId?: string;
  createdAt: number;
}

export interface StoredConversation {
  id: string;
  falConversationId: string | null;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredMessage {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  attachments?: AttachmentInput[];
  artifacts?: NormalizedArtifact[];
  operations?: AgentOperation[];
  activities?: AgentActivity[];
  plan?: AgentPlanBlock | null;
  pendingInputs?: AgentInputRequest[];
  falResponseId?: string | null;
  status?: string | null;
  error?: AgentFailure | null;
  createdAt: string;
}
