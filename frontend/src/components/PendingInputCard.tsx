import { useState } from "react";
import { Check, HelpCircle, ShieldCheck, X } from "lucide-react";
import type { AgentAnswer, AgentInputRequest } from "../types/studio";

interface PendingInputCardProps {
  request: AgentInputRequest;
  disabled?: boolean;
  onSubmitAnswer: (inputRequestId: string, answer: AgentAnswer) => Promise<void>;
}

export function PendingInputCard({
  request,
  disabled,
  onSubmitAnswer,
}: PendingInputCardProps) {
  const [selectedOptions, setSelectedOptions] = useState<
    Record<string, string[]>
  >({});
  const [customTexts, setCustomTexts] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  if (request.status !== "pending") return null;

  const isDisabled = Boolean(disabled || submitting);

  if (request.kind === "approval") {
    const handleDecision = async (decision: "approve" | "reject") => {
      setSubmitting(true);
      try {
        await onSubmitAnswer(request.id, {
          kind: "approval",
          decision,
        });
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <div className="mt-3 rounded-2xl border border-amber-500/30 bg-amber-500/[0.07] p-4">
        <div className="flex items-start gap-2.5">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-300"
            aria-hidden="true"
          />
          <div className="flex-1">
            <p className="text-xs font-semibold text-amber-100">
              Approval Required
            </p>
            <p className="mt-1 text-xs leading-relaxed text-zinc-200">
              {request.prompt}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {request.accepted_answers.includes("approve") && (
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={() => void handleDecision("approve")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Approve & Generate</span>
                </button>
              )}
              {request.accepted_answers.includes("reject") && (
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={() => void handleDecision("reject")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-rose-500/20 hover:text-rose-200 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reject</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const toggleOption = (
    questionId: string,
    optionId: string,
    multiple: boolean
  ) => {
    setSelectedOptions((prev) => {
      const current = prev[questionId] ?? [];
      if (multiple) {
        return {
          ...prev,
          [questionId]: current.includes(optionId)
            ? current.filter((id) => id !== optionId)
            : [...current, optionId],
        };
      }
      return {
        ...prev,
        [questionId]: current.includes(optionId) ? [] : [optionId],
      };
    });
  };

  const handleSubmitClarification = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSubmitAnswer(request.id, {
        kind: "answers",
        answers: request.questions.map((q) => ({
          question_id: q.id,
          selected_option_ids: selectedOptions[q.id] ?? [],
          ...(customTexts[q.id]?.trim()
            ? { text: customTexts[q.id]!.trim() }
            : {}),
        })),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmitClarification(e)}
      className="mt-3 rounded-2xl border border-violet-500/30 bg-violet-500/[0.07] p-4 space-y-3"
    >
      <div className="flex items-start gap-2">
        <HelpCircle
          className="mt-0.5 h-4 w-4 shrink-0 text-violet-300"
          aria-hidden="true"
        />
        <div>
          <p className="text-xs font-semibold text-violet-100">
            Agent needs a quick detail
          </p>
          {request.prompt && (
            <p className="mt-0.5 text-xs text-zinc-300">{request.prompt}</p>
          )}
        </div>
      </div>

      {request.questions.map((q) => {
        const picked = selectedOptions[q.id] ?? [];
        return (
          <div key={q.id} className="space-y-2">
            <p className="text-xs font-medium text-zinc-200">{q.text}</p>
            {q.options.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {q.options.map((opt) => {
                  const active = picked.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isDisabled}
                      onClick={() => toggleOption(q.id, opt.id, q.multiple)}
                      className={`rounded-xl px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                        active
                          ? "border-violet-400 bg-violet-500/30 text-white"
                          : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}
            {q.allow_text && (
              <input
                type="text"
                disabled={isDisabled}
                value={customTexts[q.id] ?? ""}
                onChange={(e) =>
                  setCustomTexts((prev) => ({ ...prev, [q.id]: e.target.value }))
                }
                placeholder="Or type your preference..."
                className="w-full rounded-xl border border-white/10 bg-[#0b0c12] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none"
              />
            )}
          </div>
        );
      })}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={isDisabled}
          className="inline-flex items-center gap-1.5 rounded-xl bg-violet-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-violet-400 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <span>{submitting ? "Sending..." : "Continue"}</span>
        </button>
      </div>
    </form>
  );
}
