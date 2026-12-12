import { useCallback, useEffect, useRef, useState } from "react";
import { Menu, Settings, Sparkles } from "lucide-react";
import { AgentMessage } from "./components/AgentMessage";
import { PromptComposer } from "./components/PromptComposer";
import { SettingsDialog } from "./components/SettingsDialog";
import { Sidebar } from "./components/Sidebar";
import { UserMessage } from "./components/UserMessage";
import { WelcomeScreen } from "./components/WelcomeScreen";
import {
  ApiRequestError,
  answerPendingInputStream,
  cancelAgentResponse,
  deleteConversation,
  fetchConversationDetail,
  fetchConversations,
  fetchHealth,
  observeAgentStreamWithRecovery,
  renameConversation,
  streamAgentTurn,
  uploadAttachment,
} from "./services/api";
import type {
  AgentAnswer,
  AttachmentItem,
  ChatMessageItem,
  ConversationSummary,
  HealthStatus,
  NormalizedAgentSnapshot,
  StudioSettings,
} from "./types/studio";

const SETTINGS_STORAGE_KEY = "creativa_studio_settings_v1";

const DEFAULT_SETTINGS: StudioSettings = {
  provider: "auto",
  model: "",
  aspectRatio: "",
  resolution: "",
  duration: "",
  generateAudio: true,
  reviewBeforeGenerating: false,
};

function loadInitialSettings(): StudioSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return {
      ...DEFAULT_SETTINGS,
      ...(JSON.parse(raw) as Partial<StudioSettings>),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function App() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    null
  );
  const [falConversationId, setFalConversationId] = useState<string | null>(null);
  const [activeTitle, setActiveTitle] = useState("New Creative Session");
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [isLoadingThread, setIsLoadingThread] = useState(false);

  const [prompt, setPrompt] = useState("");
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [settings, setSettings] = useState<StudioSettings>(loadInitialSettings);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const scrollAnchorRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const activeRunRef = useRef<{
    messageId: string;
    sessionId: string | null;
    responseId: string | null;
    userCancelled: boolean;
  } | null>(null);
  const sessionMessagesCacheRef = useRef<Map<string, ChatMessageItem[]>>(
    new Map()
  );

  const refreshConversations = useCallback(async () => {
    try {
      const data = await fetchConversations();
      setConversations(data.conversations);
      setHistoryError(null);
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : "Failed to load session history"
      );
    } finally {
      setIsLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    fetchHealth()
      .then(setHealth)
      .catch(() => {
        setHealth(null);
      });
    void refreshConversations();
  }, [refreshConversations]);

  useEffect(() => {
    scrollAnchorRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Preserve current active session messages in memory cache
  useEffect(() => {
    if (activeConversationId && messages.length > 0) {
      sessionMessagesCacheRef.current.set(activeConversationId, messages);
    }
  }, [activeConversationId, messages]);

  const handleUpdateSettings = (next: StudioSettings) => {
    setSettings(next);
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage unavailable
    }
  };

  const handleNewChat = () => {
    if (activeRunRef.current) {
      activeRunRef.current.userCancelled = true;
    }
    abortRef.current?.abort();
    activeRunRef.current = null;
    setIsGenerating(false);
    setActiveConversationId(null);
    setFalConversationId(null);
    setActiveTitle("New Creative Session");
    setMessages([]);
    setAttachments([]);
    setPrompt("");
  };

  const handleSelectConversation = async (conv: ConversationSummary) => {
    if (activeRunRef.current) {
      activeRunRef.current.userCancelled = true;
    }
    abortRef.current?.abort();
    activeRunRef.current = null;
    setIsGenerating(false);
    setActiveConversationId(conv.id);
    setFalConversationId(conv.falConversationId);
    setActiveTitle(conv.title);

    const cached = sessionMessagesCacheRef.current.get(conv.id);
    if (cached && !health?.supabaseConfigured) {
      setMessages(cached);
      return;
    }

    setIsLoadingThread(true);
    try {
      const detail = await fetchConversationDetail(conv.id);
      if (detail.messages) {
        setMessages(detail.messages);
      } else if (detail.falItems) {
        const mapped: ChatMessageItem[] = [];
        for (const item of detail.falItems) {
          const itemType = item.type as string;
          if (itemType === "input") {
            const rawInput = item.input;
            const text =
              typeof rawInput === "string"
                ? rawInput
                : Array.isArray(rawInput)
                ? rawInput
                    .flatMap(
                      (m: { content?: Array<{ type?: string; text?: string }> }) =>
                        (m.content ?? [])
                          .filter((c) => c.type === "input_text" && c.text)
                          .map((c) => c.text!)
                    )
                    .join("\n")
                : "";
            mapped.push({
              id: String(item.id ?? crypto.randomUUID()),
              role: "user",
              content: text,
              createdAt: new Date().toISOString(),
            });
          } else if (itemType === "output") {
            const outputItem = item.item as Record<string, unknown> | undefined;
            if (outputItem?.type === "message") {
              const contentArr =
                (outputItem.content as Array<{ type?: string; text?: string }>) ??
                [];
              const text = contentArr
                .filter((c) => c.type === "output_text" && c.text)
                .map((c) => c.text!)
                .join("\n");
              mapped.push({
                id: String(item.id ?? crypto.randomUUID()),
                role: "assistant",
                content: text,
                createdAt: new Date().toISOString(),
              });
            }
          }
        }
        setMessages(mapped);
      }
    } catch (err) {
      if (cached) {
        setMessages(cached);
      } else {
        setMessages([
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: "",
            error: {
              code: "LOAD_FAILED",
              message:
                err instanceof Error
                  ? err.message
                  : "Could not load conversation history",
            },
            createdAt: new Date().toISOString(),
          },
        ]);
      }
    } finally {
      setIsLoadingThread(false);
    }
  };

  const applySnapshotToAssistantMessage = (
    assistantMsgId: string,
    snapshot: NormalizedAgentSnapshot,
    isFinalEvent: boolean,
    sessionId?: string
  ) => {
    const mediaArtifacts =
      snapshot.finalArtifacts.length > 0
        ? snapshot.finalArtifacts
        : snapshot.artifacts;

    setMessages((prev) =>
      prev.map((msg) => {
        if (msg.id !== assistantMsgId) return msg;
        return {
          ...msg,
          content: snapshot.outputText,
          artifacts: mediaArtifacts,
          operations: snapshot.operations,
          activities: snapshot.activities,
          plan: snapshot.plan,
          pendingInputs: snapshot.pendingInputs,
          sessionId: sessionId ?? msg.sessionId,
          falResponseId: snapshot.responseId,
          status: snapshot.status,
          phase: snapshot.phase,
          error: snapshot.error,
          connectionLost: false,
          isStreaming:
            !isFinalEvent &&
            snapshot.phase !== "finished" &&
            snapshot.phase !== "waiting_for_input",
        };
      })
    );
  };

  const handleUploadFile = async (file: File): Promise<AttachmentItem> => {
    return uploadAttachment(file);
  };

  const handleAddAttachment = (attachment: AttachmentItem) => {
    setAttachments((prev) => [...prev, attachment]);
  };

  const handleUseImageAsReference = (item: { url: string; label: string }) => {
    setAttachments((prev) => {
      if (prev.some((att) => att.url === item.url)) return prev;
      return [
        ...prev,
        {
          url: item.url,
          mimeType: "image/png",
          fileName: item.label || "reference-image.png",
          kind: "image",
        },
      ];
    });
  };

  const upsertConversationSummary = (summary: ConversationSummary) => {
    setConversations((prev) => {
      const exists = prev.some((c) => c.id === summary.id);
      if (exists) {
        return prev.map((c) => (c.id === summary.id ? summary : c));
      }
      return [summary, ...prev];
    });
  };

  const handleStreamFailure = (assistantMsgId: string, err: unknown) => {
    if (activeRunRef.current?.userCancelled || abortRef.current?.signal.aborted) {
      return;
    }

    const isInterrupted =
      err instanceof ApiRequestError && err.code === "STREAM_INTERRUPTED";
    const code =
      err instanceof ApiRequestError && err.code
        ? err.code
        : "REQUEST_ERROR";
    const message =
      err instanceof Error ? err.message : "Failed to communicate with backend";

    setMessages((prev) =>
      prev.map((m) =>
        m.id === assistantMsgId
          ? {
              ...m,
              isStreaming: false,
              connectionLost: isInterrupted,
              status: isInterrupted ? m.status : "failed",
              error: { code, message },
            }
          : m
      )
    );
  };

  const runPrompt = async (promptText: string, attachedFiles: AttachmentItem[]) => {
    const trimmed = promptText.trim();
    if (!trimmed && attachedFiles.length === 0) return;

    const userMsg: ChatMessageItem = {
      id: crypto.randomUUID(),
      role: "user",
      content: trimmed,
      attachments: attachedFiles,
      createdAt: new Date().toISOString(),
    };

    const assistantMsgId = crypto.randomUUID();
    const assistantPlaceholder: ChatMessageItem = {
      id: assistantMsgId,
      role: "assistant",
      content: "",
      isStreaming: true,
      phase: "queued",
      createdAt: new Date().toISOString(),
    };

    const nextTitle =
      messages.length === 0 && trimmed
        ? trimmed.length > 48
          ? `${trimmed.slice(0, 45)}...`
          : trimmed
        : activeTitle;

    if (messages.length === 0 && trimmed) {
      setActiveTitle(nextTitle);
    }

    setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
    setPrompt("");
    setAttachments([]);
    setIsGenerating(true);

    const controller = new AbortController();
    abortRef.current = controller;
    activeRunRef.current = {
      messageId: assistantMsgId,
      sessionId: null,
      responseId: null,
      userCancelled: false,
    };

    try {
      await streamAgentTurn(
        {
          prompt: trimmed,
          conversationId: activeConversationId ?? undefined,
          falConversationId: falConversationId ?? undefined,
          attachments: attachedFiles,
          settings,
        },
        {
          onMeta: (meta) => {
            if (activeRunRef.current?.messageId === assistantMsgId) {
              activeRunRef.current.sessionId = meta.sessionId;
              activeRunRef.current.responseId = meta.responseId;
            }
            setActiveConversationId(meta.conversationId);
            if (meta.falConversationId) {
              setFalConversationId(meta.falConversationId);
            }
            setActiveTitle(meta.title);
            const now = new Date().toISOString();
            upsertConversationSummary({
              id: meta.conversationId,
              falConversationId: meta.falConversationId,
              title: meta.title,
              createdAt: now,
              updatedAt: now,
            });
          },
          onSnapshot: ({ sessionId, conversationId, snapshot }) => {
            if (activeRunRef.current?.messageId === assistantMsgId) {
              if (sessionId) activeRunRef.current.sessionId = sessionId;
              activeRunRef.current.responseId = snapshot.responseId;
            }
            if (conversationId) {
              setActiveConversationId((prev) => prev ?? conversationId);
            }
            if (snapshot.falConversationId) {
              setFalConversationId(snapshot.falConversationId);
            }
            applySnapshotToAssistantMessage(
              assistantMsgId,
              snapshot,
              false,
              sessionId
            );
          },
          onDone: ({ sessionId, conversationId, snapshot }) => {
            if (conversationId) {
              setActiveConversationId((prev) => prev ?? conversationId);
            }
            if (snapshot) {
              applySnapshotToAssistantMessage(
                assistantMsgId,
                snapshot,
                true,
                sessionId
              );
              if (snapshot.falConversationId) {
                setFalConversationId(snapshot.falConversationId);
              }
            } else {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, isStreaming: false } : m
                )
              );
            }
            void refreshConversations();
          },
          onError: (err) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      isStreaming: false,
                      status: "failed",
                      error: {
                        code: err.code || "AGENT_ERROR",
                        message: err.message,
                      },
                    }
                  : m
              )
            );
          },
        },
        controller.signal
      );
    } catch (err) {
      handleStreamFailure(assistantMsgId, err);
    } finally {
      if (activeRunRef.current?.messageId === assistantMsgId) {
        activeRunRef.current = null;
      }
      setIsGenerating(false);
    }
  };

  const handleReconnectStream = async (sessionId: string, messageId: string) => {
    setIsGenerating(true);
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId
          ? {
              ...m,
              isStreaming: true,
              connectionLost: false,
              error: null,
              phase: "running",
            }
          : m
      )
    );

    const controller = new AbortController();
    abortRef.current = controller;
    activeRunRef.current = {
      messageId,
      sessionId,
      responseId: sessionId,
      userCancelled: false,
    };

    try {
      await observeAgentStreamWithRecovery(
        sessionId,
        {
          onSnapshot: ({ sessionId: sid, snapshot }) => {
            applySnapshotToAssistantMessage(messageId, snapshot, false, sid);
          },
          onDone: ({ sessionId: sid, snapshot }) => {
            if (snapshot) {
              applySnapshotToAssistantMessage(messageId, snapshot, true, sid);
            } else {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === messageId ? { ...m, isStreaming: false } : m
                )
              );
            }
            void refreshConversations();
          },
          onError: (err) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === messageId
                  ? {
                      ...m,
                      isStreaming: false,
                      status: "failed",
                      error: {
                        code: err.code || "AGENT_ERROR",
                        message: err.message,
                      },
                    }
                  : m
              )
            );
          },
        },
        controller.signal
      );
    } catch (err) {
      handleStreamFailure(messageId, err);
    } finally {
      if (activeRunRef.current?.messageId === messageId) {
        activeRunRef.current = null;
      }
      setIsGenerating(false);
    }
  };

  const handleAnswerPendingInput = async (
    responseId: string,
    inputRequestId: string,
    answer: AgentAnswer
  ) => {
    const targetMsg = messages.find((m) => m.falResponseId === responseId);
    if (!targetMsg) return;

    setIsGenerating(true);
    setMessages((prev) =>
      prev.map((m) =>
        m.id === targetMsg.id
          ? { ...m, isStreaming: true, phase: "running", error: null }
          : m
      )
    );

    const controller = new AbortController();
    abortRef.current = controller;
    activeRunRef.current = {
      messageId: targetMsg.id,
      sessionId: targetMsg.sessionId ?? responseId,
      responseId,
      userCancelled: false,
    };

    try {
      await answerPendingInputStream(
        {
          responseId,
          sessionId: targetMsg.sessionId ?? undefined,
          conversationId: activeConversationId ?? undefined,
          inputRequestId,
          answer,
        },
        {
          onSnapshot: ({ sessionId, snapshot }) => {
            applySnapshotToAssistantMessage(
              targetMsg.id,
              snapshot,
              false,
              sessionId
            );
          },
          onDone: ({ sessionId, snapshot }) => {
            if (snapshot) {
              applySnapshotToAssistantMessage(
                targetMsg.id,
                snapshot,
                true,
                sessionId
              );
            }
            void refreshConversations();
          },
          onError: (err) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === targetMsg.id
                  ? {
                      ...m,
                      isStreaming: false,
                      error: {
                        code: err.code || "ANSWER_ERROR",
                        message: err.message,
                      },
                    }
                  : m
              )
            );
          },
        },
        controller.signal
      );
    } catch (err) {
      handleStreamFailure(targetMsg.id, err);
    } finally {
      if (activeRunRef.current?.messageId === targetMsg.id) {
        activeRunRef.current = null;
      }
      setIsGenerating(false);
    }
  };

  const handleCancelActive = async (targetMessageId?: string) => {
    const run = activeRunRef.current;
    const msgId = targetMessageId ?? run?.messageId;
    const targetMsg = msgId ? messages.find((m) => m.id === msgId) : undefined;
    const cancelTarget =
      targetMsg?.sessionId ||
      targetMsg?.falResponseId ||
      run?.sessionId ||
      run?.responseId;

    if (run) {
      run.userCancelled = true;
    }
    abortRef.current?.abort();

    if (cancelTarget) {
      try {
        await cancelAgentResponse(cancelTarget);
      } catch {
        // Ignore if run was already terminal or not yet created
      }
    }

    activeRunRef.current = null;
    setIsGenerating(false);
    if (msgId) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? { ...m, isStreaming: false, status: "cancelled", phase: "finished" }
            : m
        )
      );
    }
  };

  const handleRetryMessage = (index: number) => {
    const prevUser = [...messages.slice(0, index)]
      .reverse()
      .find((m) => m.role === "user");
    if (!prevUser) return;
    void runPrompt(prevUser.content, prevUser.attachments ?? []);
  };

  const handleRenameConversation = async (id: string, title: string) => {
    const updated = await renameConversation(id, title);
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, title: updated.title } : c))
    );
    if (activeConversationId === id) {
      setActiveTitle(updated.title);
    }
  };

  const handleDeleteConversation = async (id: string) => {
    await deleteConversation(id);
    sessionMessagesCacheRef.current.delete(id);
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeConversationId === id) {
      handleNewChat();
    }
  };

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#08090d] text-zinc-100">
      <Sidebar
        conversations={conversations}
        activeConversationId={activeConversationId}
        isLoadingHistory={isLoadingHistory}
        historyError={historyError}
        health={health}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onNewChat={handleNewChat}
        onSelectConversation={(conv) => void handleSelectConversation(conv)}
        onRenameConversation={handleRenameConversation}
        onDeleteConversation={handleDeleteConversation}
        onOpenSettings={() => setIsSettingsOpen(true)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Studio Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.06] bg-[#08090d]/80 px-4 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded-xl p-2 text-zinc-400 hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="flex min-w-0 items-center gap-2">
              <Sparkles
                className="h-4 w-4 shrink-0 text-violet-400 lg:hidden"
                aria-hidden="true"
              />
              <h2 className="truncate text-sm font-medium text-zinc-200">
                {activeTitle}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isGenerating && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/30 bg-violet-500/15 px-2.5 py-1 text-[11px] font-medium text-violet-200">
                <span className="h-1.5 w-1.5 rounded-full bg-violet-400 animate-pulse" />
                <span>Generating</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              aria-label="Open studio settings"
              className="rounded-xl p-2 text-zinc-400 hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Main Canvas */}
        <main className="relative flex-1 overflow-y-auto studio-scroll">
          {isLoadingThread ? (
            <div className="mx-auto max-w-3xl space-y-6 px-4 py-10">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex gap-3.5 animate-pulse">
                  <div className="h-8 w-8 rounded-xl bg-white/[0.06]" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-28 rounded bg-white/[0.06]" />
                    <div className="h-20 w-full rounded-2xl bg-white/[0.04]" />
                  </div>
                </div>
              ))}
            </div>
          ) : messages.length === 0 ? (
            <WelcomeScreen
              falConfigured={Boolean(health?.falConfigured)}
              onOpenSettings={() => setIsSettingsOpen(true)}
              onSelectPrompt={(suggested) => {
                void runPrompt(suggested, []);
              }}
            />
          ) : (
            <div className="divide-y divide-white/[0.03] pb-6">
              {messages.map((msg, index) =>
                msg.role === "user" ? (
                  <UserMessage key={msg.id} message={msg} />
                ) : (
                  <AgentMessage
                    key={msg.id}
                    message={msg}
                    onCancel={() => void handleCancelActive(msg.id)}
                    onReconnect={(sessionId, messageId) =>
                      void handleReconnectStream(sessionId, messageId)
                    }
                    onRetry={() => handleRetryMessage(index)}
                    onAnswerPendingInput={handleAnswerPendingInput}
                    onUseImageAsReference={handleUseImageAsReference}
                    onOpenSettings={() => setIsSettingsOpen(true)}
                  />
                )
              )}
              <div ref={scrollAnchorRef} />
            </div>
          )}
        </main>

        {/* Bottom Prompt Composer */}
        <PromptComposer
          value={prompt}
          onChange={setPrompt}
          attachments={attachments}
          onUploadFile={handleUploadFile}
          onAddAttachment={handleAddAttachment}
          onRemoveAttachment={(index) =>
            setAttachments((prev) => prev.filter((_, i) => i !== index))
          }
          onSubmit={() => void runPrompt(prompt, attachments)}
          onCancel={() => void handleCancelActive()}
          isGenerating={isGenerating}
          settings={settings}
          onOpenSettings={() => setIsSettingsOpen(true)}
        />
      </div>

      <SettingsDialog
        open={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        health={health}
      />
    </div>
  );
}

export default App;
