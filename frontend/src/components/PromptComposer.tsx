import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowUp,
  Film,
  ImagePlus,
  Link2,
  Loader2,
  SlidersHorizontal,
  Square,
  X,
} from "lucide-react";
import { validateMediaUrl } from "../services/api";
import type {
  AttachmentItem,
  PendingAttachmentItem,
  StudioSettings,
} from "../types/studio";

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const ALLOWED_VIDEO_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
const MAX_ATTACHMENTS = 6;

interface PromptComposerProps {
  value: string;
  onChange: (value: string) => void;
  attachments: AttachmentItem[];
  onUploadFile: (file: File) => Promise<AttachmentItem>;
  onAddAttachment: (attachment: AttachmentItem) => void;
  onRemoveAttachment: (index: number) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  isGenerating: boolean;
  settings: StudioSettings;
  onOpenSettings: () => void;
}

export function PromptComposer({
  value,
  onChange,
  attachments,
  onUploadFile,
  onAddAttachment,
  onRemoveAttachment,
  onSubmit,
  onCancel,
  isGenerating,
  settings,
  onOpenSettings,
}: PromptComposerProps) {
  const textareaId = useId();
  const urlInputId = useId();
  const formRef = useRef<HTMLFormElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [pendingUploads, setPendingUploads] = useState<PendingAttachmentItem[]>(
    []
  );
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showUrlBar, setShowUrlBar] = useState(false);
  const [urlDraft, setUrlDraft] = useState("");
  const [urlKind, setUrlKind] = useState<"auto" | "image" | "video">("auto");
  const [isValidatingUrl, setIsValidatingUrl] = useState(false);

  const isUploading = pendingUploads.length > 0;
  const canSubmit =
    !isGenerating &&
    !isUploading &&
    (value.trim().length > 0 || attachments.length > 0);

  // Clean up object URLs on unmount
  const previewUrlsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      for (const u of urls) {
        URL.revokeObjectURL(u);
      }
      urls.clear();
    };
  }, []);

  const validateClientFile = (file: File): "image" | "video" => {
    const mime = file.type.toLowerCase();
    if (file.size <= 0) {
      throw new Error(`"${file.name}" is empty.`);
    }
    if (ALLOWED_IMAGE_TYPES.has(mime)) {
      if (file.size > MAX_IMAGE_BYTES) {
        throw new Error(`Image "${file.name}" exceeds the 10 MB limit.`);
      }
      return "image";
    }
    if (ALLOWED_VIDEO_TYPES.has(mime)) {
      if (file.size > MAX_VIDEO_BYTES) {
        throw new Error(`Video "${file.name}" exceeds the 25 MB limit.`);
      }
      return "video";
    }
    throw new Error(
      `Unsupported format for "${file.name}". Allowed: JPEG, PNG, WEBP images or MP4, WEBM, MOV videos.`
    );
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    e.target.value = "";
    setUploadError(null);

    const selected = Array.from(files);
    if (attachments.length + pendingUploads.length + selected.length > MAX_ATTACHMENTS) {
      setUploadError(`You can attach up to ${MAX_ATTACHMENTS} references per message.`);
      return;
    }

    for (const file of selected) {
      let kind: "image" | "video";
      try {
        kind = validateClientFile(file);
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : "Invalid file");
        continue;
      }

      const localId = crypto.randomUUID();
      const previewUrl = URL.createObjectURL(file);
      previewUrlsRef.current.add(previewUrl);

      setPendingUploads((prev) => [
        ...prev,
        {
          localId,
          fileName: file.name,
          mimeType: file.type,
          kind,
          previewUrl,
        },
      ]);

      try {
        const uploaded = await onUploadFile(file);
        onAddAttachment({ ...uploaded, previewUrl });
      } catch (err) {
        URL.revokeObjectURL(previewUrl);
        previewUrlsRef.current.delete(previewUrl);
        setUploadError(
          err instanceof Error ? err.message : `Failed to upload "${file.name}"`
        );
      } finally {
        setPendingUploads((prev) => prev.filter((p) => p.localId !== localId));
      }
    }
  };

  const handleAddUrlReference = async () => {
    const trimmed = urlDraft.trim();
    if (!trimmed) return;
    if (attachments.length + pendingUploads.length >= MAX_ATTACHMENTS) {
      setUploadError(`You can attach up to ${MAX_ATTACHMENTS} references per message.`);
      return;
    }

    setUploadError(null);
    setIsValidatingUrl(true);
    try {
      const validated = await validateMediaUrl(
        trimmed,
        urlKind === "auto" ? undefined : urlKind
      );
      onAddAttachment(validated);
      setUrlDraft("");
      setShowUrlBar(false);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Invalid media URL reference"
      );
    } finally {
      setIsValidatingUrl(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (e.nativeEvent.isComposing || e.keyCode === 229) {
        return;
      }
      if (canSubmit) {
        formRef.current?.requestSubmit();
      }
    }
  };

  const activeSettingBadges = [
    settings.aspectRatio || null,
    settings.resolution || null,
    settings.duration ? `${settings.duration}s` : null,
  ].filter(Boolean);

  return (
    <div className="border-t border-white/[0.06] bg-[#08090d]/90 backdrop-blur-xl px-4 pb-4 pt-3">
      <div className="mx-auto w-full max-w-3xl">
        {uploadError && (
          <div
            role="alert"
            className="mb-2 flex items-center justify-between rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
          >
            <span>{uploadError}</span>
            <button
              type="button"
              onClick={() => setUploadError(null)}
              aria-label="Dismiss upload error"
              className="rounded p-0.5 hover:bg-white/10 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* URL Reference Bar */}
        {showUrlBar && (
          <div className="mb-2 flex flex-wrap items-center gap-2 rounded-2xl border border-white/[0.1] bg-[#11131c] p-2.5">
            <label htmlFor={urlInputId} className="sr-only">
              HTTPS image or video reference URL
            </label>
            <input
              id={urlInputId}
              type="url"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleAddUrlReference();
                } else if (e.key === "Escape") {
                  setShowUrlBar(false);
                }
              }}
              placeholder="https://example.com/reference.png"
              className="min-w-[180px] flex-1 rounded-xl border border-white/10 bg-[#0b0c12] px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none"
            />
            <select
              aria-label="Reference URL media type"
              value={urlKind}
              onChange={(e) =>
                setUrlKind(e.target.value as "auto" | "image" | "video")
              }
              className="rounded-xl border border-white/10 bg-[#0b0c12] px-2.5 py-1.5 text-xs text-zinc-200 focus:border-violet-400 focus:outline-none"
            >
              <option value="auto">Auto</option>
              <option value="image">Image</option>
              <option value="video">Video</option>
            </select>
            <button
              type="button"
              disabled={isValidatingUrl || !urlDraft.trim()}
              onClick={() => void handleAddUrlReference()}
              className="rounded-xl bg-violet-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-400 disabled:opacity-40 transition-colors cursor-pointer"
            >
              {isValidatingUrl ? "Checking..." : "Attach URL"}
            </button>
            <button
              type="button"
              onClick={() => setShowUrlBar(false)}
              aria-label="Close URL input"
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        <form
          ref={formRef}
          onSubmit={(e) => {
            e.preventDefault();
            if (canSubmit) onSubmit();
          }}
          className="rounded-2xl border border-white/[0.1] bg-[#11131c] shadow-2xl shadow-black/50 focus-within:border-violet-500/50 focus-within:ring-2 focus-within:ring-violet-500/15 transition-all"
        >
          {/* Reference Media Previews (Uploaded + Uploading) */}
          {(attachments.length > 0 || pendingUploads.length > 0) && (
            <div className="flex flex-wrap items-center gap-2.5 px-3.5 pt-3">
              {attachments.map((att, idx) => (
                <div
                  key={`${att.url}-${idx}`}
                  className="group relative flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] pr-1.5 pl-1.5 py-1.5 text-xs text-zinc-200"
                >
                  {att.kind === "image" ? (
                    <img
                      src={att.previewUrl || att.url}
                      alt={att.fileName}
                      className="h-10 w-10 rounded-lg object-cover bg-zinc-900"
                    />
                  ) : att.kind === "video" ? (
                    <div className="flex h-10 w-14 items-center justify-center rounded-lg bg-zinc-900 border border-white/10 overflow-hidden">
                      {att.previewUrl ? (
                        <video
                          src={att.previewUrl}
                          muted
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Film
                          className="h-4 w-4 text-cyan-400"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  ) : (
                    <Film
                      className="h-4 w-4 text-cyan-400"
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0 max-w-[140px]">
                    <p className="truncate text-[11px] font-medium text-zinc-200">
                      {att.fileName}
                    </p>
                    <p className="text-[10px] uppercase text-zinc-500">
                      {att.kind} ready
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (att.previewUrl && previewUrlsRef.current.has(att.previewUrl)) {
                        URL.revokeObjectURL(att.previewUrl);
                        previewUrlsRef.current.delete(att.previewUrl);
                      }
                      onRemoveAttachment(idx);
                    }}
                    aria-label={`Remove ${att.fileName}`}
                    className="rounded-md p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}

              {pendingUploads.map((pending) => (
                <div
                  key={pending.localId}
                  className="relative flex items-center gap-2 rounded-xl border border-violet-500/30 bg-violet-500/10 pr-2.5 pl-1.5 py-1.5 text-xs text-violet-100"
                >
                  <div className="relative h-10 w-10 overflow-hidden rounded-lg bg-zinc-900">
                    {pending.kind === "image" ? (
                      <img
                        src={pending.previewUrl}
                        alt={pending.fileName}
                        className="h-full w-full object-cover opacity-60"
                      />
                    ) : (
                      <video
                        src={pending.previewUrl}
                        muted
                        className="h-full w-full object-cover opacity-60"
                      />
                    )}
                    <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                      <Loader2
                        className="h-4 w-4 animate-spin text-violet-200"
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                  <div className="min-w-0 max-w-[130px]">
                    <p className="truncate text-[11px] font-medium">
                      {pending.fileName}
                    </p>
                    <p className="text-[10px] text-violet-300">Uploading...</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Multiline Prompt Input */}
          <div className="px-4 pt-3 pb-2">
            <label htmlFor={textareaId} className="sr-only">
              Describe the image or video you want to create
            </label>
            <textarea
              id={textareaId}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                attachments.length > 0
                  ? "Describe edits or how to transform your uploaded media..."
                  : "Describe an image, cinematic video, or creative concept..."
              }
              rows={1}
              className="composer-textarea resize-none bg-transparent text-sm leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
            />
          </div>

          {/* Bottom Controls Toolbar */}
          <div className="flex items-center justify-between gap-2 px-3 pb-2.5 pt-1">
            <div className="flex items-center gap-1">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
                aria-hidden="true"
              />
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => fileInputRef.current?.click()}
                aria-label="Attach reference image or video"
                className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100 disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Upload</span>
              </button>

              <button
                type="button"
                disabled={isGenerating}
                onClick={() => setShowUrlBar((prev) => !prev)}
                aria-label="Add media URL reference"
                className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                  showUrlBar
                    ? "bg-violet-500/20 text-violet-200"
                    : "text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100"
                }`}
              >
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">URL</span>
              </button>

              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100 transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {activeSettingBadges.length > 0
                    ? activeSettingBadges.join(" · ")
                    : "Auto"}
                </span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden md:inline text-[11px] text-zinc-500">
                Enter to send · Shift+Enter newline
              </span>

              {isGenerating && onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  aria-label="Stop generation"
                  className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/15 px-2.5 text-xs font-medium text-rose-200 hover:bg-rose-500/25 transition-colors cursor-pointer"
                >
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                  <span>Stop</span>
                </button>
              )}

              <button
                type="submit"
                disabled={!canSubmit}
                aria-label="Send prompt"
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-white text-zinc-950 shadow-sm hover:bg-zinc-200 disabled:bg-white/10 disabled:text-zinc-500 transition-all cursor-pointer disabled:cursor-not-allowed"
              >
                {isGenerating ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
