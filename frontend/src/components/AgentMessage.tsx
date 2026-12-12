import { Download, ExternalLink, FileText, Sparkles, Volume2 } from "lucide-react";
import type { AgentAnswer, ChatMessageItem } from "../types/studio";
import { ErrorMessage } from "./ErrorMessage";
import { GenerationProgress } from "./GenerationProgress";
import { ImageResult, type ImageResultItem } from "./ImageResult";
import { PendingInputCard } from "./PendingInputCard";
import { VideoResult, type VideoResultItem } from "./VideoResult";

interface AgentMessageProps {
  message: ChatMessageItem;
  onCancel?: () => void;
  onReconnect?: (sessionId: string, messageId: string) => void;
  onRetry?: () => void;
  onAnswerPendingInput?: (
    responseId: string,
    inputRequestId: string,
    answer: AgentAnswer
  ) => Promise<void>;
  onUseImageAsReference?: (item: ImageResultItem) => void;
  onOpenSettings?: () => void;
}

export function AgentMessage({
  message,
  onCancel,
  onReconnect,
  onRetry,
  onAnswerPendingInput,
  onUseImageAsReference,
  onOpenSettings,
}: AgentMessageProps) {
  const imageItems: ImageResultItem[] = [];
  const videoItems: VideoResultItem[] = [];
  const otherItems: Array<{
    key: string;
    url: string;
    mimeType: string;
    role: string;
    isAudio: boolean;
  }> = [];

  for (const artifact of message.artifacts ?? []) {
    artifact.files.forEach((file, idx) => {
      const key = `${artifact.id}-${idx}-${file.url}`;
      const isVideo =
        artifact.mediaType === "video" || file.mimeType.startsWith("video/");
      const isImage =
        artifact.mediaType === "image" || file.mimeType.startsWith("image/");
      const isAudio =
        artifact.mediaType === "audio" || file.mimeType.startsWith("audio/");

      if (isVideo) {
        videoItems.push({
          key,
          url: file.url,
          label: artifact.producedBy || "Generated Video",
          isFinal: artifact.isFinal,
        });
      } else if (isImage) {
        imageItems.push({
          key,
          url: file.url,
          label: artifact.producedBy || "Generated Image",
          isFinal: artifact.isFinal,
        });
      } else {
        otherItems.push({
          key,
          url: file.url,
          mimeType: file.mimeType,
          role: file.role,
          isAudio,
        });
      }
    });
  }

  const reconnectTarget = message.sessionId || message.falResponseId;

  return (
    <article className="mx-auto flex w-full max-w-3xl gap-3.5 px-4 py-5">
      <div className="shrink-0 pt-0.5">
        <div
          aria-label="Creativa AI Agent"
          className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-cyan-400 text-white shadow-md shadow-violet-500/20"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        </div>
      </div>

      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-zinc-200">
            Creativa AI
          </span>
          {message.status && (
            <span className="rounded-md bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
              {message.status}
            </span>
          )}
        </div>

        <GenerationProgress
          isStreaming={Boolean(message.isStreaming)}
          phase={message.phase}
          operations={message.operations}
          activities={message.activities}
          plan={message.plan}
          onCancel={message.isStreaming ? onCancel : undefined}
        />

        {message.content && (
          <div className="text-sm leading-relaxed whitespace-pre-wrap break-words text-zinc-200">
            {message.content}
          </div>
        )}

        {message.falResponseId &&
          onAnswerPendingInput &&
          message.pendingInputs?.map((req) => (
            <PendingInputCard
              key={req.id}
              request={req}
              disabled={
                message.isStreaming && message.phase !== "waiting_for_input"
              }
              onSubmitAnswer={(inputRequestId, answer) =>
                onAnswerPendingInput(
                  message.falResponseId!,
                  inputRequestId,
                  answer
                )
              }
            />
          ))}

        {imageItems.length > 0 && (
          <ImageResult
            items={imageItems}
            onUseAsReference={onUseImageAsReference}
          />
        )}

        {videoItems.length > 0 && <VideoResult items={videoItems} />}

        {otherItems.length > 0 && (
          <div className="space-y-2">
            {otherItems.map((item) =>
              item.isAudio ? (
                <div
                  key={item.key}
                  className="rounded-2xl border border-white/[0.09] bg-[#11131c] p-3.5"
                >
                  <div className="mb-2 flex items-center justify-between text-xs text-zinc-300">
                    <span className="inline-flex items-center gap-2 font-medium">
                      <Volume2
                        className="h-4 w-4 text-fuchsia-400"
                        aria-hidden="true"
                      />
                      Generated Audio
                    </span>
                    <a
                      href={item.url}
                      download
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      Download
                    </a>
                  </div>
                  <audio src={item.url} controls className="w-full" />
                </div>
              ) : (
                <a
                  key={item.key}
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between rounded-xl border border-white/[0.09] bg-[#11131c] px-3.5 py-2.5 text-xs text-zinc-200 hover:border-violet-500/40 transition-colors"
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <FileText
                      className="h-4 w-4 text-zinc-400"
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      {item.role || "Generated Artifact"}
                    </span>
                  </span>
                  <ExternalLink
                    className="h-3.5 w-3.5 shrink-0 text-zinc-400"
                    aria-hidden="true"
                  />
                </a>
              )
            )}
          </div>
        )}

        {message.error && (
          <ErrorMessage
            error={message.error}
            onReconnect={
              message.connectionLost && reconnectTarget && onReconnect
                ? () => onReconnect(reconnectTarget, message.id)
                : undefined
            }
            onRetry={!message.connectionLost ? onRetry : undefined}
            onOpenSettings={onOpenSettings}
          />
        )}
      </div>
    </article>
  );
}
