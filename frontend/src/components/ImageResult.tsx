import { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Maximize2,
  Wand2,
  X,
} from "lucide-react";

export interface ImageResultItem {
  key: string;
  url: string;
  label: string;
  isFinal: boolean;
}

interface ImageResultProps {
  items: ImageResultItem[];
  onUseAsReference?: (item: ImageResultItem) => void;
}

export function ImageResult({ items, onUseAsReference }: ImageResultProps) {
  const [lightbox, setLightbox] = useState<ImageResultItem | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (lightbox) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [lightbox]);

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
    <>
      <div
        className={`grid gap-3 ${
          items.length === 1 ? "grid-cols-1 max-w-md" : "grid-cols-1 sm:grid-cols-2"
        }`}
      >
        {items.map((item) => (
          <figure
            key={item.key}
            className="group relative overflow-hidden rounded-2xl border border-white/[0.09] bg-[#0e1017] shadow-xl transition-all hover:border-violet-400/40"
          >
            <div className="relative aspect-square w-full overflow-hidden bg-zinc-950">
              <img
                src={item.url}
                alt={item.label}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 via-black/25 to-transparent opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity" />
              <div className="absolute right-2.5 top-2.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                <button
                  type="button"
                  onClick={() => setLightbox(item)}
                  aria-label="Expand generated image"
                  className="rounded-xl bg-black/70 p-2 text-zinc-100 backdrop-blur-md border border-white/10 hover:bg-black/90 transition-colors cursor-pointer"
                >
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <figcaption className="flex items-center justify-between gap-2 px-3 py-2.5 border-t border-white/[0.06] bg-[#11131c]">
              <div className="flex items-center gap-2 min-w-0">
                <ImageIcon
                  className="h-3.5 w-3.5 shrink-0 text-violet-400"
                  aria-hidden="true"
                />
                <span className="truncate text-xs font-medium text-zinc-300">
                  Generated Image
                </span>
                {item.isFinal && (
                  <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                    Final
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1">
                {onUseAsReference && (
                  <button
                    type="button"
                    onClick={() => onUseAsReference(item)}
                    aria-label="Use image as reference for edits"
                    className="inline-flex items-center gap-1 rounded-lg bg-violet-500/15 px-2 py-1 text-[11px] font-medium text-violet-200 hover:bg-violet-500/25 transition-colors cursor-pointer"
                  >
                    <Wand2 className="h-3 w-3" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleCopy(item.url)}
                  aria-label="Copy image URL"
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
                  aria-label="Download generated image"
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.07] hover:text-white transition-colors"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            </figcaption>
          </figure>
        ))}
      </div>

      <dialog
        ref={dialogRef}
        aria-label={lightbox?.label || "Image preview"}
        onClose={() => setLightbox(null)}
        onClick={(e) => {
          if (e.target === dialogRef.current) setLightbox(null);
        }}
        className="m-auto max-h-[92vh] max-w-[92vw] rounded-2xl border border-white/10 bg-[#0b0c12] p-0 text-zinc-100 shadow-2xl"
      >
        {lightbox && (
          <div className="relative flex flex-col">
            <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
              <span className="text-xs font-medium text-zinc-300">
                {lightbox.label}
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={lightbox.url}
                  download
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.08] px-2.5 py-1 text-xs font-medium text-white hover:bg-white/[0.15]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download</span>
                </a>
                <button
                  type="button"
                  autoFocus
                  onClick={() => setLightbox(null)}
                  aria-label="Close image preview"
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="flex items-center justify-center bg-black p-2">
              <img
                src={lightbox.url}
                alt={lightbox.label}
                className="max-h-[80vh] max-w-[86vw] object-contain rounded-lg"
              />
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
