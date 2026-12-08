import React from 'react';

interface BuzzChatMarkProps {
  size?: number;
  variant?: 'default' | 'inverted';
  className?: string;
}

export const BuzzChatMark: React.FC<BuzzChatMarkProps> = ({
  size = 36,
  variant = 'default',
  className = '',
}) => {
  const isInverted = variant === 'inverted';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect
        x="1"
        y="1"
        width="38"
        height="38"
        rx="10"
        fill={isInverted ? '#F5F0E5' : '#303D32'}
        stroke={isInverted ? '#E9E2D0' : '#596B4F'}
        strokeOpacity={isInverted ? '0.4' : '0.5'}
        strokeWidth="1"
      />
      <path
        d="M10.5 12.25C10.5 10.731 11.731 9.5 13.25 9.5H26.75C28.269 9.5 29.5 10.731 29.5 12.25V22.75C29.5 24.269 28.269 25.5 26.75 25.5H17.8L13 29.75V25.5C11.55 25.37 10.5 24.19 10.5 22.75V12.25Z"
        stroke={isInverted ? '#303D32' : '#F5F0E5'}
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M14.2 17.5C15.4 14.9 16.9 14.9 18.1 17.5C19.3 20.1 20.8 20.1 22 17.5C23.2 14.9 24.7 14.9 25.9 17.5"
        stroke={isInverted ? '#596B4F' : '#A6A17F'}
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

interface BuzzChatLogoProps {
  variant?: 'default' | 'inverted';
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
}

export const BuzzChatLogo: React.FC<BuzzChatLogoProps> = ({
  variant = 'default',
  size = 'md',
  showTagline = false,
}) => {
  const markSize = size === 'sm' ? 30 : size === 'lg' ? 42 : 36;
  const titleSize =
    size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-2xl' : 'text-xl';

  return (
    <div className="inline-flex items-center gap-3">
      <BuzzChatMark size={markSize} variant={variant} />
      <div className="min-w-0">
        <span
          className={`block font-serif-editorial ${titleSize} font-semibold tracking-tight leading-none ${
            variant === 'inverted' ? 'text-[#F5F0E5]' : 'text-[var(--cf-ink)]'
          }`}
        >
          BuzzChat
        </span>
        {showTagline && (
          <span
            className={`mt-1 block text-xs leading-none ${
              variant === 'inverted'
                ? 'text-[#E9E2D0]/75'
                : 'text-[var(--cf-muted)]'
            }`}
          >
            Feel the buzz, join the chat.
          </span>
        )}
      </div>
    </div>
  );
};
