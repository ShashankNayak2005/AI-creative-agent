import { AlertTriangle, RefreshCw, RotateCcw, Settings } from "lucide-react";
import type { AgentFailure } from "../types/studio";

interface ErrorMessageProps {
  error: AgentFailure;
  onRetry?: () => void;
  onReconnect?: () => void;
  onOpenSettings?: () => void;
}

export function ErrorMessage({
  error,
  onRetry,
  onReconnect,
  onOpenSettings,
}: ErrorMessageProps) {
  const isConfigError =
    error.code === "FAL_NOT_CONFIGURED" ||
    error.message.toLowerCase().includes("fal_key");

  return (
    <div
      role="alert"
      className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle
          className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-rose-100">
            Generation Failed{error.code ? ` · ${error.code}` : ""}
          </p>
          <p className="mt-1 leading-relaxed text-rose-200/90">{error.message}</p>
          {(onReconnect || onRetry || (isConfigError && onOpenSettings)) && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {onReconnect && (
                <button
                  type="button"
                  onClick={onReconnect}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-violet-500/25 px-2.5 py-1 text-[11px] font-medium text-violet-100 hover:bg-violet-500/35 transition-colors cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  <span>Reconnect Stream</span>
                </button>
              )}
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/20 px-2.5 py-1 text-[11px] font-medium text-rose-100 hover:bg-rose-500/30 transition-colors cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              )}
              {isConfigError && onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-zinc-100 hover:bg-white/[0.12] transition-colors cursor-pointer"
                >
                  <Settings className="h-3 w-3" aria-hidden="true" />
                  <span>Open Settings</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
