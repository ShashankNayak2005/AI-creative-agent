import {
  CheckCircle2,
  Cpu,
  ListChecks,
  Loader2,
  Square,
  XCircle,
} from "lucide-react";
import type {
  AgentActivity,
  AgentOperation,
  AgentPlanBlock,
  NormalizedAgentSnapshot,
} from "../types/studio";

interface GenerationProgressProps {
  isStreaming: boolean;
  phase?: NormalizedAgentSnapshot["phase"] | null;
  operations?: AgentOperation[];
  activities?: AgentActivity[];
  plan?: AgentPlanBlock | null;
  onCancel?: () => void;
}

export function GenerationProgress({
  isStreaming,
  phase,
  operations = [],
  activities = [],
  plan,
  onCancel,
}: GenerationProgressProps) {
  const hasVisibleWork =
    isStreaming ||
    operations.length > 0 ||
    activities.length > 0 ||
    Boolean(plan);

  if (!hasVisibleWork) return null;

  const phaseLabel =
    phase === "queued"
      ? "Queued on fal Agent..."
      : phase === "waiting_for_input"
      ? "Waiting for your input..."
      : phase === "cancelling"
      ? "Cancelling generation..."
      : "Orchestrating creative pipeline...";

  return (
    <div className="space-y-2.5">
      {isStreaming && (
        <div
          role="status"
          aria-live="polite"
          className="relative overflow-hidden rounded-2xl border border-violet-500/25 bg-[#11131d] px-4 py-3"
        >
          <div
            className="pointer-events-none absolute inset-0 animate-studio-shimmer opacity-50"
            aria-hidden="true"
          />
          <div className="relative flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="relative flex h-7 w-7 items-center justify-center rounded-xl bg-violet-500/15 border border-violet-400/30">
                <Loader2
                  className="h-4 w-4 animate-spin text-violet-300"
                  aria-hidden="true"
                />
              </span>
              <div>
                <p className="text-xs font-medium text-zinc-100">{phaseLabel}</p>
                <p className="text-[11px] text-zinc-400">
                  fal Agent SDK is planning and generating media
                </p>
              </div>
            </div>
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:bg-rose-500/20 hover:border-rose-500/30 hover:text-rose-200 transition-colors cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                <span>Stop</span>
              </button>
            )}
          </div>
        </div>
      )}

      {plan && plan.data.steps.length > 0 && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#10121a] p-3.5">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-zinc-200">
            <ListChecks className="h-4 w-4 text-violet-400" aria-hidden="true" />
            <span>{plan.data.title || "Execution Plan"}</span>
          </div>
          <ol className="space-y-1.5">
            {plan.data.steps.map((step, index) => (
              <li
                key={step.id || index}
                className="flex items-start gap-2.5 rounded-xl bg-white/[0.025] px-2.5 py-2 text-xs"
              >
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-violet-500/20 text-[10px] font-semibold text-violet-300">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-zinc-200">{step.label}</p>
                  {step.detail && (
                    <p className="mt-0.5 text-[11px] text-zinc-400">{step.detail}</p>
                  )}
                  {step.endpoint_id && (
                    <p className="mt-1 inline-block rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                      {step.endpoint_id}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      {operations.length > 0 && (
        <div className="space-y-1.5">
          {operations.map((op) => {
            const pct =
              op.progress && op.progress.total
                ? Math.min(
                    100,
                    Math.round((op.progress.completed / op.progress.total) * 100)
                  )
                : null;

            return (
              <div
                key={op.id}
                className="rounded-xl border border-white/[0.07] bg-[#0f1119] px-3 py-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {op.status === "completed" ? (
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                        aria-hidden="true"
                      />
                    ) : op.status === "failed" || op.status === "cancelled" ? (
                      <XCircle
                        className="h-3.5 w-3.5 shrink-0 text-rose-400"
                        aria-hidden="true"
                      />
                    ) : (
                      <Loader2
                        className="h-3.5 w-3.5 shrink-0 animate-spin text-cyan-400"
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate font-medium text-zinc-200">
                      {op.name || op.kind}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] uppercase tracking-wide text-zinc-400">
                    {pct !== null ? `${pct}%` : op.status.replace("_", " ")}
                  </span>
                </div>
                {op.progress?.message && (
                  <p className="mt-1 pl-5 text-[11px] text-zinc-400">
                    {op.progress.message}
                  </p>
                )}
                {pct !== null && (
                  <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/[0.06]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-violet-500 to-cyan-400 transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {activities.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {activities
            .filter((act) => act.kind === "tool")
            .slice(-5)
            .map((act) => (
              <span
                key={act.id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.06] bg-white/[0.03] px-2.5 py-1 text-[11px] text-zinc-400"
              >
                {act.status === "running" ? (
                  <Loader2
                    className="h-3 w-3 animate-spin text-violet-400"
                    aria-hidden="true"
                  />
                ) : (
                  <Cpu className="h-3 w-3 text-zinc-500" aria-hidden="true" />
                )}
                <span>{act.label}</span>
              </span>
            ))}
        </div>
      )}
    </div>
  );
}
