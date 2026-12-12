export interface AttachmentItem {
  url: string;
  mimeType: string;
  fileName: string;
  kind: "image" | "video" | "file";
  previewUrl?: string;
}

export interface PendingAttachmentItem {
  localId: string;
  fileName: string;
  mimeType: string;
  kind: "image" | "video";
  previewUrl: string;
}

export interface NormalizedArtifactFile {
  role: string;
  url: string;
  mimeType: string;
  expiresAt?: string | null;
}

export interface NormalizedArtifact {
  id: string;
  kind: "media" | "file" | "data" | "composition";
  mediaType?: "image" | "video" | "audio" | "3d";
  producedBy?: string;
  isFinal: boolean;
  files: NormalizedArtifactFile[];
  metadata?: Record<string, unknown>;
}

export interface AgentFailure {
  code: string;
  message: string;
}

export interface AgentOperation {
  id: string;
  type: "fal.operation";
  kind: string;
  name: string;
  status: "queued" | "in_progress" | "completed" | "failed" | "cancelled";
  artifact_ids: string[];
  error: AgentFailure | null;
  progress?: {
    completed: number;
    total?: number;
    message?: string;
  };
}

export type AgentActivity = {
  id: string;
  turn_id: string;
  label: string;
  status: "running" | "completed";
  started_at: number;
  ended_at?: number;
  duration_ms?: number;
  kind: "tool" | "reasoning";
  node?: string;
  name?: string;
  content?: string;
};

export interface AgentPlanStep {
  id: string;
  label: string;
  detail?: string;
  endpoint_id?: string;
  model_pinned?: boolean;
  requires_approval?: boolean;
}

export interface AgentPlanBlock {
  type: "fal.block";
  id: string;
  kind: "plan";
  revision: number;
  fallback_text: string;
  data: {
    title?: string;
    steps: AgentPlanStep[];
  };
}

export interface AgentQuestion {
  id: string;
  text: string;
  multiple: boolean;
  options: Array<{
    id: string;
    label: string;
    description?: string;
  }>;
  allow_text: boolean;
}

export type AgentInputRequest = {
  id: string;
  type: "fal.input_request";
  status: "pending" | "answered" | "rejected" | "expired" | "cancelled";
  prompt: string;
  expires_at?: string;
} & (
  | {
      kind: "clarification";
      questions: AgentQuestion[];
    }
  | {
      kind: "approval";
      target: { item_id: string; revision: number };
      accepted_answers: Array<"approve" | "reject">;
    }
);

export type AgentAnswer =
  | {
      kind: "answers";
      answers: Array<{
        question_id: string;
        selected_option_ids: string[];
        text?: string;
      }>;
    }
  | {
      kind: "approval";
      decision: "approve" | "reject";
    };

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

export interface NormalizedAgentSnapshot {
  responseId: string;
  falConversationId: string;
  status:
    | "queued"
    | "in_progress"
    | "completed"
    | "incomplete"
    | "failed"
    | "cancelled";
  phase: "queued" | "running" | "waiting_for_input" | "cancelling" | "finished";
  sequenceNumber: number;
  outputText: string;
  operations: AgentOperation[];
  activities: AgentActivity[];
  plan: AgentPlanBlock | null;
  artifacts: NormalizedArtifact[];
  finalArtifacts: NormalizedArtifact[];
  media?: StructuredMediaBundle;
  pendingInputs: AgentInputRequest[];
  usage: {
    input_tokens?: number;
    output_tokens?: number;
    cost?: {
      currency: "USD";
      estimated?: number | null;
      reserved?: number | null;
      settled?: number | null;
    };
  } | null;
  error: AgentFailure | null;
}

export interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  attachments?: AttachmentItem[];
  artifacts?: NormalizedArtifact[];
  operations?: AgentOperation[];
  activities?: AgentActivity[];
  plan?: AgentPlanBlock | null;
  pendingInputs?: AgentInputRequest[];
  sessionId?: string | null;
  falResponseId?: string | null;
  status?: NormalizedAgentSnapshot["status"] | null;
  phase?: NormalizedAgentSnapshot["phase"] | null;
  error?: AgentFailure | null;
  isStreaming?: boolean;
  connectionLost?: boolean;
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  falConversationId: string | null;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export type GenerationProvider = "auto" | "fal" | "cloudflare";

export interface StudioSettings {
  provider?: GenerationProvider;
  model: string;
  aspectRatio: "" | "1:1" | "16:9" | "9:16" | "4:3" | "3:4" | "3:2" | "2:3" | "21:9";
  resolution: "" | "720p" | "1080p" | "2K" | "4K";
  duration: number | "";
  generateAudio: boolean;
  reviewBeforeGenerating: boolean;
}

export interface HealthStatus {
  ok: boolean;
  service: string;
  sdk: {
    package: string;
    version: string;
    interface: string;
  };
  falConfigured: boolean;
  cloudflareConfigured?: boolean;
  supabaseConfigured: boolean;
}

export interface AgentModelOption {
  id: string;
  label: string;
  tag?: "recommended" | "experimental";
}
