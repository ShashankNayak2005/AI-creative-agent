import { useEffect, useId, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  History,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Settings,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { ConversationSummary, HealthStatus } from "../types/studio";

interface SidebarProps {
  conversations: ConversationSummary[];
  activeConversationId: string | null;
  isLoadingHistory: boolean;
  historyError: string | null;
  health: HealthStatus | null;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onNewChat: () => void;
  onSelectConversation: (conv: ConversationSummary) => void;
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onDeleteConversation: (id: string) => Promise<void>;
  onOpenSettings: () => void;
}

export function Sidebar({
  conversations,
  activeConversationId,
  isLoadingHistory,
  historyError,
  health,
  isCollapsed,
  onToggleCollapse,
  isOpenMobile,
  onCloseMobile,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  onOpenSettings,
}: SidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] =
    useState<ConversationSummary | null>(null);
  const deleteDialogRef = useRef<HTMLDialogElement | null>(null);
  const deleteTitleId = useId();
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = deleteDialogRef.current;
    if (!dialog) return;
    if (pendingDelete) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [pendingDelete]);

  const startRename = (conv: ConversationSummary) => {
    setEditingId(conv.id);
    setEditingTitle(conv.title);
  };

  const commitRename = async (id: string) => {
    const trimmed = editingTitle.trim();
    if (!trimmed) {
      setEditingId(null);
      return;
    }
    setBusyId(id);
    try {
      await onRenameConversation(id, trimmed);
    } finally {
      setBusyId(null);
      setEditingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const id = pendingDelete.id;
    setBusyId(id);
    try {
      await onDeleteConversation(id);
      setPendingDelete(null);
    } finally {
      setBusyId(null);
    }
  };

  const isOutsideDialog = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = deleteDialogRef.current;
    if (!dialog) return false;
    const r = dialog.getBoundingClientRect();
    return (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    );
  };

  const renderExpandedContent = (mobile: boolean) => (
    <div className="flex h-full flex-col bg-[#0c0d13] text-zinc-200 border-r border-white/[0.07]">
      {/* Brand Header */}
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/[0.06]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-cyan-400 shadow-lg shadow-violet-500/20">
            <Sparkles className="h-4 w-4 text-white" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-semibold tracking-tight text-white">
                Creativa AI
              </span>
              <span className="rounded-md bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-medium text-violet-300 border border-violet-500/20">
                Studio
              </span>
            </div>
            <p className="truncate text-[11px] text-zinc-500">Creative Agent</p>
          </div>
        </div>

        {mobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
          >
            <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Primary New Chat Action */}
      <div className="p-3">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            if (mobile) onCloseMobile();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-white text-zinc-950 px-3.5 py-2.5 text-sm font-medium shadow-sm hover:bg-zinc-200 active:scale-[0.99] transition-all cursor-pointer"
        >
          <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
          <span>New Chat</span>
        </button>
      </div>

      {/* Conversation History */}
      <div className="flex-1 overflow-y-auto studio-scroll px-2.5 py-1">
        <div className="flex items-center gap-1.5 px-2 py-2 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
          <History className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Conversation History</span>
        </div>

        {isLoadingHistory ? (
          <div className="space-y-2 px-1.5 py-1" aria-label="Loading history">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="h-9 rounded-lg bg-white/[0.04] animate-pulse"
              />
            ))}
          </div>
        ) : historyError ? (
          <div className="mx-1.5 rounded-xl border border-rose-500/20 bg-rose-500/10 p-3 text-xs text-rose-200">
            {historyError}
          </div>
        ) : conversations.length === 0 ? (
          <div className="mx-1.5 rounded-xl border border-dashed border-white/[0.08] bg-white/[0.02] p-4 text-center">
            <p className="text-xs font-medium text-zinc-400">No conversations yet</p>
            <p className="mt-1 text-[11px] text-zinc-500">
              Your creative sessions will appear here.
            </p>
          </div>
        ) : (
          <ul className="space-y-1">
            {conversations.map((conv) => {
              const isActive = conv.id === activeConversationId;
              const isEditing = editingId === conv.id;
              const isBusy = busyId === conv.id;

              return (
                <li key={conv.id}>
                  <div
                    className={`group flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs transition-colors ${
                      isActive
                        ? "bg-white/[0.09] text-white border border-white/[0.08]"
                        : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200 border border-transparent"
                    }`}
                  >
                    {isEditing ? (
                      <form
                        className="flex flex-1 items-center gap-1"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void commitRename(conv.id);
                        }}
                      >
                        <input
                          type="text"
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          aria-label="Rename conversation"
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === "Escape") setEditingId(null);
                          }}
                          className="w-full rounded-md bg-zinc-900 px-2 py-1 text-xs text-white border border-violet-500/40 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={isBusy}
                          aria-label="Save title"
                          className="rounded-md p-1 text-emerald-400 hover:bg-white/10"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </form>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectConversation(conv);
                            if (mobile) onCloseMobile();
                          }}
                          className="flex-1 truncate text-left font-medium cursor-pointer"
                        >
                          {conv.title || "Untitled creative session"}
                        </button>
                        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => startRename(conv)}
                            aria-label={`Rename ${conv.title}`}
                            className="rounded-md p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
                          >
                            <Pencil className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setPendingDelete(conv)}
                            aria-label={`Delete ${conv.title}`}
                            className="rounded-md p-1 text-zinc-400 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Bottom Settings & Connection Status */}
      <div className="border-t border-white/[0.06] p-3 space-y-2">
        <div className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-2 border border-white/[0.05]">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                health?.falConfigured
                  ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]"
                  : "bg-amber-400"
              }`}
              aria-hidden="true"
            />
            <span className="text-[11px] font-medium text-zinc-300">
              {health?.falConfigured ? "fal Agent Ready" : "API Key Needed"}
            </span>
          </div>
          <span className="text-[10px] text-zinc-500 font-mono">
            {health?.supabaseConfigured ? "DB" : "MEM"}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
        >
          <Settings className="h-4 w-4 text-zinc-400" aria-hidden="true" />
          <span>Settings</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent / collapsible sidebar */}
      <aside
        aria-label="Studio navigation"
        className={`hidden lg:block shrink-0 h-full transition-[width] duration-200 ease-out ${
          isCollapsed ? "w-16" : "w-72"
        }`}
      >
        {isCollapsed ? (
          <div className="flex h-full flex-col items-center justify-between bg-[#0c0d13] border-r border-white/[0.07] py-3.5">
            <div className="flex flex-col items-center gap-3">
              <div
                aria-label="Creativa AI"
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-cyan-400 shadow-lg shadow-violet-500/20"
              >
                <Sparkles className="h-4 w-4 text-white" aria-hidden="true" />
              </div>
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Expand sidebar"
                className="rounded-xl p-2 text-zinc-400 hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
              >
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onNewChat}
                aria-label="New Chat"
                className="rounded-xl bg-white p-2 text-zinc-950 shadow-sm hover:bg-zinc-200 transition-colors cursor-pointer"
              >
                <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-col items-center gap-2.5">
              <span
                aria-label={
                  health?.falConfigured ? "fal Agent Ready" : "API Key Needed"
                }
                className={`h-2.5 w-2.5 rounded-full ${
                  health?.falConfigured
                    ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]"
                    : "bg-amber-400"
                }`}
              />
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Settings"
                className="rounded-xl p-2 text-zinc-400 hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
              >
                <Settings className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          renderExpandedContent(false)
        )}
      </aside>

      {/* Mobile slide-over drawer */}
      {isOpenMobile && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            aria-label="Mobile navigation"
            className="relative z-10 w-72 max-w-[82vw] h-full shadow-2xl"
          >
            {renderExpandedContent(true)}
          </aside>
        </div>
      )}

      {/* Native <dialog> Delete Confirmation */}
      <dialog
        ref={deleteDialogRef}
        aria-labelledby={deleteTitleId}
        {...({ closedby: "any" } as Record<string, string>)}
        onClose={() => setPendingDelete(null)}
        onPointerDown={(e) => {
          pressedOutsideRef.current = isOutsideDialog(e);
        }}
        onPointerUp={(e) => {
          if (pressedOutsideRef.current && isOutsideDialog(e)) {
            setPendingDelete(null);
          }
          pressedOutsideRef.current = false;
        }}
        className="m-auto w-[min(92vw,24rem)] rounded-2xl border border-white/10 bg-[#10121b] p-5 text-zinc-100 shadow-2xl"
      >
        {pendingDelete && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 border border-rose-500/25 text-rose-400">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h1
                  id={deleteTitleId}
                  className="text-sm font-semibold text-white"
                >
                  Delete conversation?
                </h1>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  This permanently removes{" "}
                  <span className="font-medium text-zinc-200">
                    &ldquo;{pendingDelete.title || "Untitled session"}&rdquo;
                  </span>{" "}
                  along with its messages and saved media references.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                disabled={busyId === pendingDelete.id}
                onClick={() => setPendingDelete(null)}
                className="rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-white/[0.1] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === pendingDelete.id}
                onClick={() => void confirmDelete()}
                className="rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-400 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {busyId === pendingDelete.id ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
