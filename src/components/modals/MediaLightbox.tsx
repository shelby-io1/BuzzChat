import React, { useEffect } from 'react';
import { Download, X } from 'lucide-react';
import { formatConversationDate, formatFileSize, isSafeUrl } from '../../utils/formatters';
import { storageService } from '../../services/storageService';
import type { Attachment } from '../../types/chat';

interface MediaLightboxProps {
  attachment: Attachment | null;
  senderName?: string;
  onClose: () => void;
}

export const MediaLightbox: React.FC<MediaLightboxProps> = ({
  attachment,
  senderName,
  onClose,
}) => {
  useEffect(() => {
    if (!attachment) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [attachment, onClose]);

  if (!attachment) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${attachment.file_name}`}
      className="fixed inset-0 z-50 flex flex-col bg-black/85 p-4 text-[#F5F0E5]"
      onClick={onClose}
    >
      <div
        className="flex items-center justify-between border-b border-white/15 pb-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{attachment.file_name}</p>
          <p className="text-xs text-[#E9E2D0]/75 tabular-nums">
            {senderName ? `${senderName} · ` : ''}
            {formatFileSize(attachment.file_size)} ·{' '}
            {formatConversationDate(attachment.created_at)}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              void storageService.downloadAttachment(
                attachment.storage_path,
                attachment.file_name
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 px-3 py-1.5 text-xs font-medium hover:bg-white/10 transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close viewer"
            className="rounded-lg p-2 hover:bg-white/10 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div
        className="flex flex-1 items-center justify-center overflow-hidden p-4"
        onClick={(e) => e.stopPropagation()}
      >
        {isSafeUrl(attachment.signed_url) ? (
          attachment.mime_type.startsWith('video/') ||
          /\.(mp4|webm|mov|m4v)$/i.test(attachment.file_name) ? (
            <video
              src={attachment.signed_url}
              controls
              autoPlay
              playsInline
              className="max-h-full max-w-full rounded-lg bg-black object-contain"
            />
          ) : (
            <img
              src={attachment.signed_url}
              alt={attachment.file_name}
              referrerPolicy="no-referrer"
              className="max-h-full max-w-full rounded-lg object-contain"
            />
          )
        ) : (
          <p className="text-sm text-[#E9E2D0]/80">Preview unavailable.</p>
        )}
      </div>
    </div>
  );
};
