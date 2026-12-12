import type {
  AgentAnswer,
  AgentModelOption,
  AttachmentItem,
  ChatMessageItem,
  ConversationSummary,
  HealthStatus,
  NormalizedAgentSnapshot,
  StudioSettings,
} from "../types/studio";

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export class ApiRequestError extends Error {
  readonly code?: string;
  readonly status: number;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
  }
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message =
      typeof data.error === "string"
        ? data.error
        : `Request failed with status ${res.status}`;
    const code = typeof data.code === "string" ? data.code : undefined;
    throw new ApiRequestError(message, res.status, code);
  }
  return data as T;
}

export async function fetchHealth(): Promise<HealthStatus> {
  const res = await fetch(apiUrl("/api/health"));
  return parseJsonOrThrow<HealthStatus>(res);
}

export async function fetchAgentModels(): Promise<AgentModelOption[]> {
  const res = await fetch(apiUrl("/api/agent/models"));
  const data = await parseJsonOrThrow<{ models: AgentModelOption[] }>(res);
  return data.models ?? [];
}

export async function fetchConversations(): Promise<{
  source: "supabase" | "fal" | "none";
  conversations: ConversationSummary[];
}> {
  const res = await fetch(apiUrl("/api/conversations"));
  return parseJsonOrThrow(res);
}

export async function fetchConversationDetail(id: string): Promise<{
  conversation: ConversationSummary;
  messages?: ChatMessageItem[];
  falItems?: Array<Record<string, unknown>>;
}> {
  const res = await fetch(apiUrl(`/api/conversations/${encodeURIComponent(id)}`));
  return parseJsonOrThrow(res);
}

export async function renameConversation(
  id: string,
  title: string
): Promise<ConversationSummary> {
  const res = await fetch(
    apiUrl(`/api/conversations/${encodeURIComponent(id)}`),
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    }
  );
  const data = await parseJsonOrThrow<{ conversation: ConversationSummary }>(res);
  return data.conversation;
}

export async function deleteConversation(id: string): Promise<void> {
  const res = await fetch(
    apiUrl(`/api/conversations/${encodeURIComponent(id)}`),
    { method: "DELETE" }
  );
  await parseJsonOrThrow(res);
}

export async function uploadAttachment(file: File): Promise<AttachmentItem> {
  const formData = new FormData();
  formData.append("file", file);

  const res = await fetch(apiUrl("/api/uploads"), {
    method: "POST",
    body: formData,
  });
  return parseJsonOrThrow<AttachmentItem>(res);
}

export async function validateMediaUrl(
  url: string,
  kind?: "image" | "video"
): Promise<AttachmentItem> {
  const res = await fetch(apiUrl("/api/uploads/validate-url"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, ...(kind ? { kind } : {}) }),
  });
  return parseJsonOrThrow<AttachmentItem>(res);
}

export async function cancelAgentResponse(sessionOrResponseId: string): Promise<void> {
  const res = await fetch(
    apiUrl(`/api/agent/cancel/${encodeURIComponent(sessionOrResponseId)}`),
    { method: "POST" }
  );
  await parseJsonOrThrow(res);
}

export interface StreamCallbacks {
  onMeta?: (meta: {
    sessionId: string;
    responseId: string;
    conversationId: string;
    falConversationId: string | null;
    title: string;
  }) => void;
  onSnapshot: (payload: {
    sessionId?: string;
    conversationId: string;
    snapshot: NormalizedAgentSnapshot;
  }) => void;
  onDone: (payload: {
    sessionId?: string;
    conversationId?: string;
    snapshot: NormalizedAgentSnapshot | null;
  }) => void;
  onError: (err: { message: string; code?: string }) => void;
}

async function consumeSseResponse(
  res: Response,
  callbacks: StreamCallbacks
): Promise<{ receivedTerminalEvent: boolean; lastSnapshot: NormalizedAgentSnapshot | null }> {
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    throw new ApiRequestError(
      typeof body.error === "string"
        ? body.error
        : `Stream request failed (${res.status})`,
      res.status,
      typeof body.code === "string" ? body.code : undefined
    );
  }

  if (!res.body) {
    throw new Error("Streaming response body was empty");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let currentEvent = "message";
  let dataLines: string[] = [];
  let receivedTerminalEvent = false;
  let lastSnapshot: NormalizedAgentSnapshot | null = null;

  const flushEvent = () => {
    if (dataLines.length === 0) return;
    const rawData = dataLines.join("\n");
    dataLines = [];
    const eventName = currentEvent;
    currentEvent = "message";

    try {
      const parsed = JSON.parse(rawData);
      if (eventName === "snapshot") {
        if (parsed?.snapshot) {
          lastSnapshot = parsed.snapshot as NormalizedAgentSnapshot;
        }
        callbacks.onSnapshot(parsed);
      } else if (eventName === "done") {
        receivedTerminalEvent = true;
        if (parsed?.snapshot) {
          lastSnapshot = parsed.snapshot as NormalizedAgentSnapshot;
        }
        callbacks.onDone(parsed);
      } else if (eventName === "error") {
        receivedTerminalEvent = true;
        callbacks.onError(parsed);
      }
    } catch {
      // Ignore malformed SSE JSON chunk
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      flushEvent();
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      if (line === "") {
        flushEvent();
      } else if (line.startsWith("event:")) {
        currentEvent = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
  }

  return { receivedTerminalEvent, lastSnapshot };
}

function isSnapshotStopped(snapshot: NormalizedAgentSnapshot | null): boolean {
  if (!snapshot) return false;
  return (
    snapshot.phase === "finished" ||
    snapshot.phase === "waiting_for_input" ||
    ["completed", "incomplete", "failed", "cancelled"].includes(snapshot.status)
  );
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function observeAgentStreamWithRecovery(
  sessionId: string,
  callbacks: StreamCallbacks,
  signal?: AbortSignal,
  maxReconnects = 2
): Promise<void> {
  let attempt = 0;

  while (true) {
    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }

    try {
      const streamRes = await fetch(
        apiUrl(`/api/agent/stream/${encodeURIComponent(sessionId)}`),
        {
          method: "GET",
          headers: { Accept: "text/event-stream" },
          signal,
        }
      );

      const result = await consumeSseResponse(streamRes, callbacks);
      if (result.receivedTerminalEvent || isSnapshotStopped(result.lastSnapshot)) {
        return;
      }

      // Stream closed unexpectedly before completion; retry if attempts remain
      if (attempt >= maxReconnects) {
        throw new ApiRequestError(
          "Connection to the agent stream was interrupted before completion.",
          503,
          "STREAM_INTERRUPTED"
        );
      }
    } catch (err) {
      if (signal?.aborted) throw err;
      if (err instanceof ApiRequestError && err.status < 500) {
        throw err;
      }
      if (attempt >= maxReconnects) {
        if (err instanceof ApiRequestError) throw err;
        throw new ApiRequestError(
          err instanceof Error
            ? err.message
            : "Connection to the agent stream was lost.",
          503,
          "STREAM_INTERRUPTED"
        );
      }
    }

    attempt += 1;
    await sleep(800 * attempt, signal);
  }
}

export async function streamAgentTurn(
  params: {
    prompt: string;
    conversationId?: string;
    falConversationId?: string;
    attachments?: AttachmentItem[];
    settings?: StudioSettings;
  },
  callbacks: StreamCallbacks,
  signal?: AbortSignal
): Promise<void> {
  const settingsPayload = params.settings
    ? {
        ...(params.settings.provider ? { provider: params.settings.provider } : {}),
        ...(params.settings.model ? { model: params.settings.model } : {}),
        ...(params.settings.aspectRatio
          ? { aspectRatio: params.settings.aspectRatio }
          : {}),
        ...(params.settings.resolution
          ? { resolution: params.settings.resolution }
          : {}),
        ...(typeof params.settings.duration === "number"
          ? { duration: params.settings.duration }
          : {}),
        generateAudio: params.settings.generateAudio,
        reviewBeforeGenerating: params.settings.reviewBeforeGenerating,
      }
    : undefined;

  const createRes = await fetch(apiUrl("/api/agent/message"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: params.prompt,
      conversationId: params.conversationId,
      falConversationId: params.falConversationId,
      attachments: (params.attachments ?? []).map((att) => ({
        url: att.url,
        mimeType: att.mimeType,
        fileName: att.fileName,
        kind: att.kind,
      })),
      settings: settingsPayload,
    }),
    signal,
  });

  const created = await parseJsonOrThrow<{
    sessionId: string;
    responseId: string;
    conversationId: string;
    falConversationId: string;
    title: string;
    snapshot: NormalizedAgentSnapshot;
  }>(createRes);

  callbacks.onMeta?.({
    sessionId: created.sessionId,
    responseId: created.responseId,
    conversationId: created.conversationId,
    falConversationId: created.falConversationId,
    title: created.title,
  });
  callbacks.onSnapshot({
    sessionId: created.sessionId,
    conversationId: created.conversationId,
    snapshot: created.snapshot,
  });

  if (isSnapshotStopped(created.snapshot)) {
    callbacks.onDone({
      sessionId: created.sessionId,
      conversationId: created.conversationId,
      snapshot: created.snapshot,
    });
    return;
  }

  await observeAgentStreamWithRecovery(created.sessionId, callbacks, signal);
}

export async function answerPendingInputStream(
  params: {
    responseId: string;
    sessionId?: string;
    conversationId?: string;
    inputRequestId: string;
    answer: AgentAnswer;
  },
  callbacks: StreamCallbacks,
  signal?: AbortSignal
): Promise<void> {
  const approvalRes = await fetch(apiUrl("/api/agent/approval"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      responseId: params.responseId,
      sessionId: params.sessionId,
      conversationId: params.conversationId,
      inputRequestId: params.inputRequestId,
      answer: params.answer,
    }),
    signal,
  });

  const answered = await parseJsonOrThrow<{
    sessionId: string;
    responseId: string;
    conversationId: string;
    snapshot: NormalizedAgentSnapshot;
  }>(approvalRes);

  callbacks.onSnapshot({
    sessionId: answered.sessionId,
    conversationId: answered.conversationId,
    snapshot: answered.snapshot,
  });

  if (isSnapshotStopped(answered.snapshot)) {
    callbacks.onDone({
      sessionId: answered.sessionId,
      conversationId: answered.conversationId,
      snapshot: answered.snapshot,
    });
    return;
  }

  await observeAgentStreamWithRecovery(answered.sessionId, callbacks, signal);
}
