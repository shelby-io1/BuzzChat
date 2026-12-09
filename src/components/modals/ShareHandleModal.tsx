import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, Share2, X } from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { generateQrMatrix } from '../../utils/qrCode';
import { useToast } from '../../contexts/ToastContext';
import type { Profile } from '../../types/chat';

interface ShareHandleModalProps {
  open: boolean;
  profile: Profile | null;
  onClose: () => void;
}

export const ShareHandleModal: React.FC<ShareHandleModalProps> = ({
  open,
  profile,
  onClose,
}) => {
  const { showToast } = useToast();
  const [copiedType, setCopiedType] = useState<'handle' | 'link' | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const shareUrl = useMemo(() => {
    if (!profile) return '';
    return `${window.location.origin}/app/search?u=${encodeURIComponent(profile.username)}`;
  }, [profile]);

  const qrMatrix = useMemo(() => {
    if (!shareUrl) return [];
    return generateQrMatrix(shareUrl);
  }, [shareUrl]);

  if (!open || !profile) return null;

  const handleCopy = async (text: string, kind: 'handle' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(kind);
      showToast(
        kind === 'handle' ? 'Copied @username.' : 'Copied BuzzChat invite link.',
        'success'
      );
      window.setTimeout(() => setCopiedType(null), 2000);
    } catch {
      showToast('Could not copy to clipboard.', 'error');
    }
  };

  const handleNativeShare = async () => {
    if (!navigator.share) {
      await handleCopy(shareUrl, 'link');
      return;
    }
    try {
      await navigator.share({
        title: `${profile.full_name} on BuzzChat`,
        text: `Find me on BuzzChat with @${profile.username}`,
        url: shareUrl,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const handleDownloadQr = () => {
    if (qrMatrix.length === 0) return;
    const quietZone = 4;
    const scale = 12;
    const dim = (qrMatrix.length + quietZone * 2) * scale;
    const canvas = document.createElement('canvas');
    canvas.width = dim;
    canvas.height = dim;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#F5F0E5';
    ctx.fillRect(0, 0, dim, dim);
    ctx.fillStyle = '#282B25';
    qrMatrix.forEach((row, r) => {
      row.forEach((dark, c) => {
        if (dark) {
          ctx.fillRect((c + quietZone) * scale, (r + quietZone) * scale, scale, scale);
        }
      });
    });

    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = `buzzchat-${profile.username}-qr.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    showToast('QR code downloaded.', 'success');
  };

  const quiet = 3;
  const viewBoxSize = qrMatrix.length + quiet * 2;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-handle-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-5 text-[var(--cf-ink)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] pb-3">
          <h2
            id="share-handle-title"
            className="font-serif-editorial text-lg font-semibold"
          >
            Share your BuzzChat
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-col items-center text-center">
          <Avatar
            name={profile.full_name}
            src={profile.avatar_url}
            size="lg"
          />
          <p className="mt-2.5 font-serif-editorial text-base font-semibold">
            {profile.full_name}
          </p>
          <p className="text-xs font-medium text-[var(--cf-accent)]">
            @{profile.username}
          </p>

          {/* Scannable QR Code Card */}
          <div className="mt-4 rounded-2xl border border-[var(--cf-border)] bg-[#F5F0E5] p-3.5 shadow-xs">
            <svg
              viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
              className="h-48 w-48"
              role="img"
              aria-label={`QR code for @${profile.username}`}
              shapeRendering="crispEdges"
            >
              <rect width={viewBoxSize} height={viewBoxSize} fill="#F5F0E5" />
              {qrMatrix.map((row, r) =>
                row.map((dark, c) =>
                  dark ? (
                    <rect
                      key={`${r}-${c}`}
                      x={c + quiet}
                      y={r + quiet}
                      width={1}
                      height={1}
                      fill="#282B25"
                    />
                  ) : null
                )
              )}
            </svg>
          </div>

          <p className="mt-3 max-w-xs text-[11px] leading-relaxed text-[var(--cf-muted)]">
            Friends can scan this QR code or open your link to find{' '}
            <span className="font-medium text-[var(--cf-ink)]">@{profile.username}</span>{' '}
            and send a message request.
          </p>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleCopy(`@${profile.username}`, 'handle')}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
          >
            {copiedType === 'handle' ? (
              <Check className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copiedType === 'handle' ? 'Copied' : 'Copy @username'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy(shareUrl, 'link')}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
          >
            {copiedType === 'link' ? (
              <Check className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copiedType === 'link' ? 'Copied' : 'Copy Link'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadQr}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Save QR</span>
          </button>

          <button
            type="button"
            onClick={() => void handleNativeShare()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-3 py-2 text-xs font-semibold text-[#F5F0E5] hover:bg-[var(--cf-accent-hover)] transition-colors"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>Share</span>
          </button>
        </div>
      </div>
    </div>
  );
};
