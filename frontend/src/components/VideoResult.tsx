import { useState } from "react";
import { Check, Copy, Download, Film } from "lucide-react";

export interface VideoResultItem {
  key: string;
  url: string;
  label: string;
  isFinal: boolean;
}

interface VideoResultProps {
  items: VideoResultItem[];
}

export function VideoResult({ items }: VideoResultProps) {
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  const handleCopy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      setTimeout(() => setCopiedUrl(null), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  if (items.length === 0) return null;

  return (
    <div className="space-y-3">
      {items.map((item) => (
        <div
          key={item.key}
          className="overflow-hidden rounded-2xl border border-white/[0.09] bg-[#0e1017] shadow-xl"
        >
          <div className="relative bg-black">
            <video
              src={item.url}
              controls
              playsInline
              preload="metadata"
              className="max-h-[460px] w-full object-contain bg-black"
            >
              Your browser does not support native video playback.
            </video>
          </div>
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-t border-white/[0.06] bg-[#11131c]">
            <div className="flex items-center gap-2 text-xs text-zinc-300">
              <Film className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              <span className="font-medium">Generated Video</span>
              {item.isFinal && (
                <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                  Final
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleCopy(item.url)}
                aria-label="Copy video URL"
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.07] hover:text-white transition-colors cursor-pointer"
              >
                {copiedUrl === item.url ? (
                  <Check
                    className="h-3.5 w-3.5 text-emerald-400"
                    aria-hidden="true"
                  />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
              <a
                href={item.url}
                download
                target="_blank"
                rel="noreferrer"
                aria-label="Download generated video"
                className="inline-flex items-center gap-1 rounded-lg bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/[0.12] transition-colors"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                <span>Download</span>
              </a>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
