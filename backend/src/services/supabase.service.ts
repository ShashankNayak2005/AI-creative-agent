import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";
import type {
  AttachmentInput,
  NormalizedAgentSnapshot,
  NormalizedArtifact,
  StoredConversation,
  StoredMessage,
} from "../types/agent.types.js";

let supabaseClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!env.isSupabaseConfigured) {
    return null;
  }
  if (!supabaseClient) {
    supabaseClient = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return supabaseClient;
}

interface DbConversationRow {
  id: string;
  fal_conversation_id: string | null;
  title: string;
  created_at: string;
  updated_at: string;
}

interface DbMessageRow {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  attachments: AttachmentInput[] | null;
  operations: NormalizedAgentSnapshot["operations"] | null;
  activities: NormalizedAgentSnapshot["activities"] | null;
  plan: NormalizedAgentSnapshot["plan"] | null;
  pending_inputs: NormalizedAgentSnapshot["pendingInputs"] | null;
  fal_response_id: string | null;
  status: string | null;
  error: NormalizedAgentSnapshot["error"] | null;
  created_at: string;
}

interface DbGenerationRow {
  id: string;
  conversation_id: string;
  message_id: string;
  fal_response_id: string | null;
  fal_artifact_id: string;
  kind: NormalizedArtifact["kind"];
  media_type: NormalizedArtifact["mediaType"] | null;
  url: string;
  mime_type: string;
  status: string;
  is_final: boolean;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export function deriveConversationTitle(prompt: string): string {
  const cleaned = prompt.replace(/\s+/g, " ").trim();
  if (!cleaned) return "New creative session";
  return cleaned.length > 56 ? `${cleaned.slice(0, 53)}...` : cleaned;
}

export async function ensureConversation(params: {
  conversationId?: string;
  falConversationId?: string;
  initialPrompt: string;
}): Promise<StoredConversation | null> {
  const db = getSupabaseClient();
  if (!db) return null;

  if (params.conversationId) {
    const { data, error } = await db
      .from("conversations")
      .select("*")
      .eq("id", params.conversationId)
      .maybeSingle<DbConversationRow>();

    if (error) {
      throw new Error(error.message);
    }

    if (data) {
      return {
        id: data.id,
        falConversationId: data.fal_conversation_id,
        title: data.title,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      };
    }
  }

  const { data, error } = await db
    .from("conversations")
    .insert({
      ...(params.conversationId ? { id: params.conversationId } : {}),
      fal_conversation_id: params.falConversationId ?? null,
      title: deriveConversationTitle(params.initialPrompt),
    })
    .select("*")
    .single<DbConversationRow>();

  if (error || !data) {
    throw new Error(error?.message || "Failed to create conversation in Supabase");
  }

  return {
    id: data.id,
    falConversationId: data.fal_conversation_id,
    title: data.title,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

export async function updateConversationFalId(
  conversationId: string,
  falConversationId: string
): Promise<void> {
  const db = getSupabaseClient();
  if (!db) return;

  const { error } = await db
    .from("conversations")
    .update({
      fal_conversation_id: falConversationId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", conversationId);

  if (error) {
    throw new Error(error.message);
  }
}

export async function saveUserMessage(params: {
  conversationId: string;
  content: string;
  attachments?: AttachmentInput[];
}): Promise<StoredMessage | null> {
  const db = getSupabaseClient();
  if (!db) return null;

  const { data, error } = await db
    .from("messages")
    .insert({
      conversation_id: params.conversationId,
      role: "user",
      content: params.content,
      attachments: params.attachments ?? [],
      status: "completed",
    })
    .select("*")
    .single<DbMessageRow>();

  if (error || !data) {
    throw new Error(error?.message || "Failed to save user message");
  }

  await db
    .from("conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", params.conversationId);

  return mapMessageRow(data, []);
}

export async function saveAssistantSnapshot(params: {
  conversationId: string;
  snapshot: NormalizedAgentSnapshot;
}): Promise<StoredMessage | null> {
  const db = getSupabaseClient();
  if (!db) return null;

  const { snapshot, conversationId } = params;
  const allArtifacts =
    snapshot.finalArtifacts.length > 0
      ? snapshot.finalArtifacts
      : snapshot.artifacts;

  const { data: existing, error: lookupError } = await db
    .from("messages")
    .select("id")
    .eq("conversation_id", conversationId)
    .eq("fal_response_id", snapshot.responseId)
    .maybeSingle<{ id: string }>();

  if (lookupError) {
    throw new Error(lookupError.message);
  }

  let messageRow: DbMessageRow | null = null;

  if (existing) {
    const { data, error } = await db
      .from("messages")
      .update({
        content: snapshot.outputText,
        operations: snapshot.operations,
        activities: snapshot.activities,
        plan: snapshot.plan,
        pending_inputs: snapshot.pendingInputs,
        status: snapshot.status,
        error: snapshot.error,
      })
      .eq("id", existing.id)
      .select("*")
      .single<DbMessageRow>();
    if (error) throw new Error(error.message);
    messageRow = data;
  } else {
    const { data, error } = await db
      .from("messages")
      .insert({
        conversation_id: conversationId,
        role: "assistant",
        content: snapshot.outputText,
        operations: snapshot.operations,
        activities: snapshot.activities,
        plan: snapshot.plan,
        pending_inputs: snapshot.pendingInputs,
        fal_response_id: snapshot.responseId,
        status: snapshot.status,
        error: snapshot.error,
      })
      .select("*")
      .single<DbMessageRow>();
    if (error) throw new Error(error.message);
    messageRow = data;
  }

  if (allArtifacts.length > 0 && messageRow) {
    const generationRows = allArtifacts.flatMap((art) =>
      art.files.map((file) => ({
        conversation_id: conversationId,
        message_id: messageRow!.id,
        fal_response_id: snapshot.responseId,
        fal_artifact_id: art.id,
        kind: art.kind,
        media_type:
          art.mediaType ??
          (file.mimeType.startsWith("video/")
            ? "video"
            : file.mimeType.startsWith("image/")
            ? "image"
            : file.mimeType.startsWith("audio/")
            ? "audio"
            : undefined),
        url: file.url,
        mime_type: file.mimeType,
        status: snapshot.status,
        is_final: art.isFinal,
        metadata: art.metadata ?? {},
      }))
    );

    if (generationRows.length > 0) {
      const { error: genError } = await db
        .from("generations")
        .upsert(generationRows, {
          onConflict: "conversation_id,fal_artifact_id,url",
        });
      if (genError) throw new Error(genError.message);
    }
  }

  await db
    .from("conversations")
    .update({
      fal_conversation_id: snapshot.falConversationId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", conversationId);

  return messageRow ? mapMessageRow(messageRow, allArtifacts) : null;
}

export async function listStoredConversations(): Promise<StoredConversation[]> {
  const db = getSupabaseClient();
  if (!db) return [];

  const { data, error } = await db
    .from("conversations")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(50)
    .returns<DbConversationRow[]>();

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    falConversationId: row.fal_conversation_id,
    title: row.title,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export async function getStoredConversationWithMessages(id: string): Promise<{
  conversation: StoredConversation;
  messages: StoredMessage[];
  generations: DbGenerationRow[];
} | null> {
  const db = getSupabaseClient();
  if (!db) return null;

  const { data: conv, error: convErr } = await db
    .from("conversations")
    .select("*")
    .eq("id", id)
    .maybeSingle<DbConversationRow>();

  if (convErr) throw new Error(convErr.message);
  if (!conv) return null;

  const [{ data: msgs, error: msgErr }, { data: gens, error: genErr }] =
    await Promise.all([
      db
        .from("messages")
        .select("*")
        .eq("conversation_id", id)
        .order("created_at", { ascending: true })
        .returns<DbMessageRow[]>(),
      db
        .from("generations")
        .select("*")
        .eq("conversation_id", id)
        .order("created_at", { ascending: true })
        .returns<DbGenerationRow[]>(),
    ]);

  if (msgErr) throw new Error(msgErr.message);
  if (genErr) throw new Error(genErr.message);

  const generations = gens ?? [];
  const artifactsByMessage = groupGenerationsAsArtifacts(generations);

  return {
    conversation: {
      id: conv.id,
      falConversationId: conv.fal_conversation_id,
      title: conv.title,
      createdAt: conv.created_at,
      updatedAt: conv.updated_at,
    },
    messages: (msgs ?? []).map((row) =>
      mapMessageRow(row, artifactsByMessage.get(row.id) ?? [])
    ),
    generations,
  };
}

export async function renameStoredConversation(
  id: string,
  title: string
): Promise<StoredConversation | null> {
  const db = getSupabaseClient();
  if (!db) return null;

  const { data, error } = await db
    .from("conversations")
    .update({ title: title.trim(), updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .maybeSingle<DbConversationRow>();

  if (error) throw new Error(error.message);
  if (!data) return null;

  return {
    id: data.id,
    falConversationId: data.fal_conversation_id,
    title: data.title,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

export async function deleteStoredConversation(id: string): Promise<boolean> {
  const db = getSupabaseClient();
  if (!db) return false;

  const { error } = await db.from("conversations").delete().eq("id", id);
  if (error) throw new Error(error.message);
  return true;
}

function groupGenerationsAsArtifacts(
  rows: DbGenerationRow[]
): Map<string, NormalizedArtifact[]> {
  const byMessage = new Map<string, Map<string, NormalizedArtifact>>();

  for (const row of rows) {
    let artMap = byMessage.get(row.message_id);
    if (!artMap) {
      artMap = new Map<string, NormalizedArtifact>();
      byMessage.set(row.message_id, artMap);
    }

    let artifact = artMap.get(row.fal_artifact_id);
    if (!artifact) {
      artifact = {
        id: row.fal_artifact_id,
        kind: row.kind,
        mediaType: row.media_type ?? undefined,
        isFinal: row.is_final,
        files: [],
        metadata: row.metadata ?? undefined,
      };
      artMap.set(row.fal_artifact_id, artifact);
    }

    artifact.files.push({
      role: row.media_type || "output",
      url: row.url,
      mimeType: row.mime_type,
      expiresAt: null,
    });
  }

  const result = new Map<string, NormalizedArtifact[]>();
  for (const [messageId, artMap] of byMessage.entries()) {
    result.set(messageId, Array.from(artMap.values()));
  }
  return result;
}

function mapMessageRow(
  row: DbMessageRow,
  artifacts: NormalizedArtifact[]
): StoredMessage {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    role: row.role,
    content: row.content,
    attachments: row.attachments ?? [],
    artifacts,
    operations: row.operations ?? [],
    activities: row.activities ?? [],
    plan: row.plan ?? null,
    pendingInputs: row.pending_inputs ?? [],
    falResponseId: row.fal_response_id,
    status: row.status,
    error: row.error ?? null,
    createdAt: row.created_at,
  };
}
