import { Building2, Film, Mountain, Package, Sparkles } from "lucide-react";

export interface SuggestedPrompt {
  id: string;
  category: "Image" | "Advertising" | "Video" | "Concept";
  prompt: string;
  description: string;
  icon: "landscape" | "product" | "video" | "city";
}

const EXAMPLE_PROMPTS: SuggestedPrompt[] = [
  {
    id: "cinematic-landscape",
    category: "Image",
    prompt: "Generate a cinematic landscape.",
    description: "Sweeping alpine vistas, volumetric mist, and dramatic golden-hour lighting.",
    icon: "landscape",
  },
  {
    id: "product-ad",
    category: "Advertising",
    prompt: "Create a professional product advertisement.",
    description: "Editorial studio lighting, crisp reflections, and luxury brand composition.",
    icon: "product",
  },
  {
    id: "photo-to-video",
    category: "Video",
    prompt: "Turn a photograph into a cinematic video.",
    description: "Smooth camera motion, atmospheric depth, and natural dynamic movement.",
    icon: "video",
  },
  {
    id: "futuristic-city",
    category: "Concept",
    prompt: "Design a futuristic city.",
    description: "Architectural megastructures, neon reflections, and sci-fi skyways.",
    icon: "city",
  },
];

interface WelcomeScreenProps {
  onSelectPrompt: (prompt: string) => void;
  falConfigured: boolean;
  onOpenSettings: () => void;
}

export function WelcomeScreen({
  onSelectPrompt,
  falConfigured,
  onOpenSettings,
}: WelcomeScreenProps) {
  const renderIcon = (icon: SuggestedPrompt["icon"]) => {
    switch (icon) {
      case "landscape":
        return <Mountain className="h-4 w-4 text-emerald-400" aria-hidden="true" />;
      case "product":
        return <Package className="h-4 w-4 text-violet-400" aria-hidden="true" />;
      case "video":
        return <Film className="h-4 w-4 text-cyan-400" aria-hidden="true" />;
      case "city":
        return <Building2 className="h-4 w-4 text-fuchsia-400" aria-hidden="true" />;
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-4 py-12">
      {/* Studio Emblem */}
      <div className="relative mb-6">
        <div
          className="absolute -inset-4 rounded-full bg-gradient-to-tr from-violet-600/25 via-fuchsia-500/15 to-cyan-500/25 blur-2xl"
          aria-hidden="true"
        />
        <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-[#13151e] border border-white/10 shadow-xl">
          <Sparkles className="h-6 w-6 text-violet-400" aria-hidden="true" />
        </div>
      </div>

      <h1 className="text-center text-3xl sm:text-4xl font-semibold tracking-tight text-white">
        Imagine it. Create it.
      </h1>
      <p className="mt-3 max-w-lg text-center text-sm sm:text-base leading-relaxed text-zinc-400">
        Your ideas, transformed into stunning visuals.
      </p>

      {!falConfigured && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          <span>
            Connect your <code className="font-mono text-amber-100">FAL_KEY</code> in{" "}
            <code className="font-mono text-amber-100">backend/.env</code> to run
            live generations.
          </span>
          <button
            type="button"
            onClick={onOpenSettings}
            className="rounded-lg bg-amber-400/20 px-2.5 py-1 font-medium text-amber-100 hover:bg-amber-400/30 transition-colors cursor-pointer"
          >
            Check Setup
          </button>
        </div>
      )}

      {/* Four Example Prompts */}
      <div className="mt-9 grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
        {EXAMPLE_PROMPTS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectPrompt(item.prompt)}
            className="group flex flex-col items-start rounded-2xl border border-white/[0.08] bg-[#10121a]/80 p-4 text-left transition-all hover:border-violet-500/40 hover:bg-[#151824] hover:shadow-lg hover:shadow-violet-950/20 cursor-pointer"
          >
            <div className="flex w-full items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-100">
                {renderIcon(item.icon)}
                <span>{item.prompt}</span>
              </span>
              <span className="shrink-0 rounded-md bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-zinc-400 group-hover:text-violet-300 transition-colors">
                {item.category}
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-zinc-400 group-hover:text-zinc-300 transition-colors">
              {item.description}
            </p>
          </button>
        ))}
      </div>
    </div>
  );
}
