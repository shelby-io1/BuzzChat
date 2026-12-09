import React, { useEffect, useRef, useState } from 'react';
import { Camera, FileText, Image as ImageIcon, Paperclip, Send, Smile, X } from 'lucide-react';
import { formatFileSize } from '../../utils/formatters';
import { formatCallLogPreview } from '../../utils/callHelpers';
import { CameraCaptureModal } from '../modals/CameraCaptureModal';
import type { Message } from '../../types/chat';

const COMPOSER_EMOJIS = [
  '😊', '😂', '❤️', '👍', '🙏', '🎉', '✨', '🌿',
  '☕', '📌', '✅', '👏', '🤔', '😅', '🔥', '💯',
];

interface MessageComposerProps {
  replyingTo: Message | null;
  onCancelReply: () => void;
  enterToSend: boolean;
  sending: boolean;
  allowAttachments?: boolean;
  placeholder?: string;
  submitLabel?: string;
  onTyping: () => void;
  onSend: (params: { content: string; file: File | null }) => Promise<void>;
}

export const MessageComposer: React.FC<MessageComposerProps> = ({
  replyingTo,
  onCancelReply,
  enterToSend,
  sending,
  allowAttachments = true,
  placeholder = 'Write a message...',
  submitLabel = 'Send',
  onTyping,
  onSend,
}) => {
  const [content, setContent] = useState('');
  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [stagedPreviewUrl, setStagedPreviewUrl] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!showEmojiPicker) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowEmojiPicker(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showEmojiPicker]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = '40px';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [content]);

  useEffect(() => {
    if (!stagedFile || !stagedFile.type.startsWith('image/')) {
      setStagedPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(stagedFile);
    setStagedPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [stagedFile]);

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setStagedFile(file);
    }
    e.target.value = '';
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = content.trim();
    if (!trimmed && !stagedFile) return;

    const currentText = trimmed;
    const currentFile = stagedFile;
    setContent('');
    setStagedFile(null);
    setShowEmojiPicker(false);

    await onSend({ content: currentText, file: currentFile });
    textareaRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (enterToSend && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <div className="border-t border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 sm:px-4 pt-2.5 sm:py-3 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
      {/* Reply Preview */}
      {replyingTo && (
        <div className="mb-2.5 flex items-center justify-between gap-3 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs">
          <div className="min-w-0">
            <p className="font-semibold text-[var(--cf-accent)]">
              Replying to {replyingTo.sender?.full_name || 'message'}
            </p>
            <p className="mt-0.5 truncate text-[var(--cf-muted)]">
              {replyingTo.deleted_at
                ? 'Message deleted'
                : formatCallLogPreview(replyingTo.content) ||
                  replyingTo.content ||
                  'Attachment'}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            aria-label="Cancel reply"
            className="rounded p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Staged Attachment Preview */}
      {stagedFile && (
        <div className="mb-2.5 flex items-center justify-between gap-3 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2">
          <div className="flex min-w-0 items-center gap-3">
            {stagedPreviewUrl ? (
              <img
                src={stagedPreviewUrl}
                alt={stagedFile.name}
                className="h-10 w-10 rounded object-cover border border-[var(--cf-border)]"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded bg-[var(--cf-surface)] text-[var(--cf-accent)]">
                <FileText className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-[var(--cf-ink)]">
                {stagedFile.name}
              </p>
              <p className="tabular-nums text-[11px] text-[var(--cf-muted)]">
                {formatFileSize(stagedFile.size)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setStagedFile(null)}
            aria-label="Remove attachment"
            className="rounded p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Composer Row */}
      <form onSubmit={handleSubmit} className="relative flex items-end gap-2">
        <div className="relative flex items-center gap-1 pb-1">
          <button
            type="button"
            onClick={() => setShowEmojiPicker((prev) => !prev)}
            aria-label="Insert emoji"
            title="Emoji"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cf-accent)]"
          >
            <Smile className="h-4.5 w-4.5" />
          </button>

          {allowAttachments && (
            <>
              <button
                type="button"
                onClick={() => setCameraOpen(true)}
                aria-label="Open camera"
                title="Take photo"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cf-accent)]"
              >
                <Camera className="h-4.5 w-4.5" />
              </button>

              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                aria-label="Attach image"
                title="Attach image"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cf-accent)]"
              >
                <ImageIcon className="h-4.5 w-4.5" />
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Attach document"
                title="Attach document"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cf-accent)]"
              >
                <Paperclip className="h-4.5 w-4.5" />
              </button>

              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                onChange={handleFilePick}
                className="hidden"
              />
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,.zip,.md"
                onChange={handleFilePick}
                className="hidden"
              />
            </>
          )}

          {showEmojiPicker && (
            <div className="absolute bottom-12 left-0 z-30 grid w-56 max-w-[calc(100vw-2rem)] grid-cols-8 gap-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-2 shadow-sm">
              {COMPOSER_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    setContent((prev) => prev + emoji);
                    textareaRef.current?.focus();
                  }}
                  className="rounded p-1 text-base hover:bg-[var(--cf-surface)]"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>

        <textarea
          ref={textareaRef}
          rows={1}
          value={content}
          onChange={(e) => {
            setContent(e.target.value);
            onTyping();
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label="Message text"
          className="max-h-32 min-h-[40px] min-w-0 flex-1 resize-none rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 sm:px-3.5 py-2 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
        />

        <button
          type="submit"
          disabled={sending || (!content.trim() && !stagedFile)}
          aria-label={submitLabel}
          className="flex h-10 w-10 sm:w-auto shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--cf-accent)] sm:px-4 text-sm font-medium text-[#F5F0E5] hover:bg-[var(--cf-accent-hover)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cf-accent)] disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">{submitLabel}</span>
        </button>
      </form>

      {allowAttachments && (
        <CameraCaptureModal
          open={cameraOpen}
          onClose={() => setCameraOpen(false)}
          onCaptureSend={async ({ file, caption }) => {
            await onSend({ content: caption, file });
          }}
        />
      )}
    </div>
  );
};
