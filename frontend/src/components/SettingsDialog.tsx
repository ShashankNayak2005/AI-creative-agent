import { useEffect, useId, useRef, useState } from "react";
import { CheckCircle2, Database, KeyRound, Sparkles, X } from "lucide-react";
import { fetchAgentModels } from "../services/api";
import type {
  AgentModelOption,
  HealthStatus,
  StudioSettings,
} from "../types/studio";

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  settings: StudioSettings;
  onUpdateSettings: (next: StudioSettings) => void;
  health: HealthStatus | null;
}

const ASPECT_RATIOS: Array<StudioSettings["aspectRatio"]> = [
  "",
  "1:1",
  "16:9",
  "9:16",
  "4:3",
  "3:4",
  "3:2",
  "2:3",
  "21:9",
];

const RESOLUTIONS: Array<StudioSettings["resolution"]> = [
  "",
  "720p",
  "1080p",
  "2K",
  "4K",
];

export function SettingsDialog({
  open,
  onClose,
  settings,
  onUpdateSettings,
  health,
}: SettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const providerId = useId();
  const modelId = useId();
  const aspectId = useId();
  const resolutionId = useId();
  const durationId = useId();

  const [models, setModels] = useState<AgentModelOption[]>([]);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) dialog.showModal();
      if (health?.falConfigured && models.length === 0) {
        fetchAgentModels()
          .then((list) => {
            setModels(list);
            setModelsError(null);
          })
          .catch((err) => {
            setModelsError(
              err instanceof Error ? err.message : "Could not load agent models"
            );
          });
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, health?.falConfigured, models.length]);

  const isOutside = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog) return false;
    const r = dialog.getBoundingClientRect();
    return (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    );
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: "any" } as Record<string, string>)}
      onClose={onClose}
      onPointerDown={(e) => {
        pressedOutsideRef.current = isOutside(e);
      }}
      onPointerUp={(e) => {
        if (pressedOutsideRef.current && isOutside(e)) {
          onClose();
        }
        pressedOutsideRef.current = false;
      }}
      className="m-auto w-[min(92vw,34rem)] rounded-2xl border border-white/10 bg-[#10121b] p-0 text-zinc-100 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <Sparkles className="h-4 w-4 text-violet-400" aria-hidden="true" />
          <h1 id={titleId} className="text-sm font-semibold text-white">
            Studio Settings & Integration
          </h1>
        </div>
        <button
          type="button"
          autoFocus
          onClick={onClose}
          aria-label="Close settings"
          className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.07] hover:text-white transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="max-h-[75vh] overflow-y-auto studio-scroll p-5 space-y-5">
        {/* Integration Status */}
        <div className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4 space-y-2.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Backend Diagnostics
          </p>
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-2 text-zinc-300">
              <KeyRound className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
              <span>fal Agent SDK (@fal-ai/client)</span>
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${
                health?.falConfigured
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-amber-500/15 text-amber-300"
              }`}
            >
              {health?.falConfigured ? (
                <>
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  <span>Configured</span>
                </>
              ) : (
                <span>FAL_KEY Missing</span>
              )}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-2 text-zinc-300">
              <Sparkles className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span>Cloudflare Workers AI (Free Image Fallback)</span>
            </span>
            <span
              className={`rounded-md px-2 py-0.5 font-medium ${
                health?.cloudflareConfigured
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-zinc-500/15 text-zinc-300"
              }`}
            >
              {health?.cloudflareConfigured ? "Connected" : "Account ID Needed"}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-2 text-zinc-300">
              <Database className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              <span>Supabase Persistence</span>
            </span>
            <span
              className={`rounded-md px-2 py-0.5 font-medium ${
                health?.supabaseConfigured
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-zinc-500/15 text-zinc-300"
              }`}
            >
              {health?.supabaseConfigured ? "Connected" : "Optional (In-Session)"}
            </span>
          </div>
          {!health?.falConfigured && (
            <p className="pt-1 text-[11px] leading-relaxed text-zinc-400">
              Add <code className="font-mono text-zinc-200">FAL_KEY</code> (with the
              fal <strong className="text-zinc-200">AGENT</strong> permission preset)
              to <code className="font-mono text-zinc-200">backend/.env</code> and
              restart the backend server.
            </p>
          )}
        </div>

        {/* Generation Provider */}
        <div className="space-y-1.5">
          <label
            htmlFor={providerId}
            className="block text-xs font-medium text-zinc-300"
          >
            Generation Provider
          </label>
          <select
            id={providerId}
            value={settings.provider ?? "auto"}
            onChange={(e) =>
              onUpdateSettings({
                ...settings,
                provider: e.target.value as StudioSettings["provider"],
              })
            }
            className="w-full rounded-xl border border-white/10 bg-[#0b0c12] px-3 py-2 text-xs text-zinc-100 focus:border-violet-400 focus:outline-none"
          >
            <option value="auto">
              Auto (fal Agent SDK primary, Cloudflare fallback for images)
            </option>
            <option value="fal">Official fal Agent SDK Only</option>
            <option value="cloudflare">
              Cloudflare Workers AI (Free Images Only)
            </option>
          </select>
        </div>

        {/* Agent Model */}
        <div className="space-y-1.5">
          <label
            htmlFor={modelId}
            className="block text-xs font-medium text-zinc-300"
          >
            Agent Orchestrator Model
          </label>
          <select
            id={modelId}
            value={settings.model}
            onChange={(e) =>
              onUpdateSettings({ ...settings, model: e.target.value })
            }
            className="w-full rounded-xl border border-white/10 bg-[#0b0c12] px-3 py-2 text-xs text-zinc-100 focus:border-violet-400 focus:outline-none"
          >
            <option value="">Default (fal Agent Recommended)</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} {m.tag ? `(${m.tag})` : ""}
              </option>
            ))}
          </select>
          {modelsError && (
            <p className="text-[11px] text-amber-300">{modelsError}</p>
          )}
        </div>

        {/* Aspect Ratio & Resolution */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor={aspectId}
              className="block text-xs font-medium text-zinc-300"
            >
              Aspect Ratio Override
            </label>
            <select
              id={aspectId}
              value={settings.aspectRatio}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  aspectRatio: e.target.value as StudioSettings["aspectRatio"],
                })
              }
              className="w-full rounded-xl border border-white/10 bg-[#0b0c12] px-3 py-2 text-xs text-zinc-100 focus:border-violet-400 focus:outline-none"
            >
              {ASPECT_RATIOS.map((ratio) => (
                <option key={ratio || "auto"} value={ratio}>
                  {ratio || "Auto (Agent decides)"}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={resolutionId}
              className="block text-xs font-medium text-zinc-300"
            >
              Target Resolution
            </label>
            <select
              id={resolutionId}
              value={settings.resolution}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  resolution: e.target.value as StudioSettings["resolution"],
                })
              }
              className="w-full rounded-xl border border-white/10 bg-[#0b0c12] px-3 py-2 text-xs text-zinc-100 focus:border-violet-400 focus:outline-none"
            >
              {RESOLUTIONS.map((res) => (
                <option key={res || "auto"} value={res}>
                  {res || "Auto (Agent decides)"}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Video Duration */}
        <div className="space-y-1.5">
          <label
            htmlFor={durationId}
            className="block text-xs font-medium text-zinc-300"
          >
            Video Duration Override (seconds, optional)
          </label>
          <input
            id={durationId}
            type="number"
            min={2}
            max={30}
            placeholder="Auto"
            value={settings.duration}
            onChange={(e) => {
              const raw = e.target.value;
              onUpdateSettings({
                ...settings,
                duration: raw === "" ? "" : Number(raw),
              });
            }}
            className="w-full rounded-xl border border-white/10 bg-[#0b0c12] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none"
          />
        </div>

        {/* Toggles */}
        <div className="space-y-3 pt-1">
          <label className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-2.5 cursor-pointer">
            <div>
              <p className="text-xs font-medium text-zinc-200">
                Generate video audio when supported
              </p>
              <p className="text-[11px] text-zinc-400">
                Enables ambient audio synthesis for compatible video models
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.generateAudio}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  generateAudio: e.target.checked,
                })
              }
              className="h-4 w-4 rounded"
            />
          </label>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-2.5 cursor-pointer">
            <div>
              <p className="text-xs font-medium text-zinc-200">
                Review plan before generating
              </p>
              <p className="text-[11px] text-zinc-400">
                Ask for approval before running costly multi-step generations
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.reviewBeforeGenerating}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  reviewBeforeGenerating: e.target.checked,
                })
              }
              className="h-4 w-4 rounded"
            />
          </label>
        </div>
      </div>

      <div className="flex justify-end border-t border-white/[0.08] px-5 py-3.5">
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 transition-colors cursor-pointer"
        >
          Done
        </button>
      </div>
    </dialog>
  );
}
