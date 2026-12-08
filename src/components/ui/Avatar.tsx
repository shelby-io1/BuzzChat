import React, { useEffect, useState } from 'react';
import { getInitials, isSafeUrl } from '../../utils/formatters';

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean;
  isGroup?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-7 w-7 text-[11px]',
  sm: 'h-9 w-9 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-14 w-14 text-base',
  xl: 'h-20 w-20 text-xl',
};

const DOT_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-2 w-2 right-0 bottom-0',
  sm: 'h-2.5 w-2.5 right-0 bottom-0',
  md: 'h-2.5 w-2.5 right-0 bottom-0',
  lg: 'h-3 w-3 right-0.5 bottom-0.5',
  xl: 'h-3.5 w-3.5 right-1 bottom-1',
};

export const Avatar: React.FC<AvatarProps> = ({
  name,
  src,
  size = 'md',
  isOnline = false,
  isGroup = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const validSrc = !imgFailed && isSafeUrl(src) ? src : null;

  return (
    <div className="relative inline-flex shrink-0 items-center justify-center">
      {validSrc ? (
        <img
          src={validSrc}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`${SIZE_CLASSES[size]} rounded-full object-cover border border-[var(--cf-border)] bg-[var(--cf-surface)]`}
        />
      ) : (
        <div
          aria-label={name}
          className={`${SIZE_CLASSES[size]} flex items-center justify-center rounded-full border border-[var(--cf-border)] font-medium tracking-tight ${
            isGroup
              ? 'bg-[var(--cf-accent)] text-[#F5F0E5]'
              : 'bg-[var(--cf-surface)] text-[var(--cf-ink)]'
          }`}
        >
          {getInitials(name)}
        </div>
      )}
      {isOnline && (
        <span
          title="Online"
          aria-label="Online"
          className={`absolute ${DOT_CLASSES[size]} rounded-full bg-[#596B4F] ring-2 ring-[var(--cf-canvas)] dark:bg-[#7E9671]`}
        />
      )}
    </div>
  );
};
