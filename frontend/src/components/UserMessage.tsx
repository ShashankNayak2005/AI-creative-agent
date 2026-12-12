import { Film, Paperclip, User } from "lucide-react";
import type { ChatMessageItem } from "../types/studio";

interface UserMessageProps {
  message: ChatMessageItem;
}

export function UserMessage({ message }: UserMessageProps) {
  return (
    <article className="mx-auto flex w-full max-w-3xl gap-3.5 px-4 py-5">
      <div className="shrink-0 pt-0.5">
        <div
          aria-label="User"
          className="flex h-8 w-8 items-center justify-center rounded-xl bg-zinc-800 border border-white/10 text-zinc-200"
        >
          <User className="h-4 w-4" aria-hidden="true" />
        </div>
      </div>

      <div className="min-w-0 flex-1 space-y-2.5">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-zinc-200">You</span>
        </div>

        {message.attachments && message.attachments.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {message.attachments.map((att, idx) =>
              att.kind === "image" ? (
                <a
                  key={`${att.url}-${idx}`}
                  href={att.url}
                  target="_blank"
                  rel="noreferrer"
                  className="group relative overflow-hidden rounded-xl border border-white/10 bg-[#10121a] block"
                >
                  <img
                    src={att.previewUrl || att.url}
                    alt={att.fileName}
                    className="h-24 w-24 object-cover transition-transform group-hover:scale-105"
                  />
                  <span className="absolute inset-x-0 bottom-0 truncate bg-black/70 px-1.5 py-0.5 text-[10px] text-zinc-200">
                    {att.fileName}
                  </span>
                </a>
              ) : att.kind === "video" || att.mimeType.startsWith("video/") ? (
                <div
                  key={`${att.url}-${idx}`}
                  className="overflow-hidden rounded-xl border border-white/10 bg-[#10121a] max-w-[220px]"
                >
                  <video
                    src={att.previewUrl || att.url}
                    controls
                    playsInline
                    preload="metadata"
                    className="h-24 w-full object-cover bg-black"
                  />
                  <div className="flex items-center gap-1.5 px-2 py-1 text-[10px] text-zinc-300">
                    <Film className="h-3 w-3 shrink-0 text-cyan-400" aria-hidden="true" />
                    <span className="truncate">{att.fileName}</span>
                  </div>
                </div>
              ) : (
                <a
                  key={`${att.url}-${idx}`}
                  href={att.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/[0.08]"
                >
                  <Paperclip className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                  <span className="max-w-[200px] truncate">{att.fileName}</span>
                </a>
              )
            )}
          </div>
        )}

        {message.content && (
          <div className="rounded-2xl border border-white/[0.07] bg-[#13151e] px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words text-zinc-100">
            {message.content}
          </div>
        )}
      </div>
    </article>
  );
}
