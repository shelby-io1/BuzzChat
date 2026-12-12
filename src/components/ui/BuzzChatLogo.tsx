import React from 'react';

interface BuzzChatMarkProps {
  size?: number;
  variant?: 'default' | 'inverted';
  animated?: boolean;
  className?: string;
}

export const BuzzChatMark: React.FC<BuzzChatMarkProps> = ({
  size = 36,
  variant = 'default',
  animated = true,
  className = '',
}) => {
  // Fully driven by active theme CSS variables (--cf-accent / --cf-accent-ink / --cf-rail-ink)
  const badgeFill = 'var(--cf-accent)';
  const bubbleFill = 'var(--cf-accent-ink)';
  const barFill = 'var(--cf-accent)';
  const badgeStroke = variant === 'inverted' ? 'var(--cf-rail-ink)' : 'var(--cf-border)';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`buzz-logo-group shrink-0 overflow-visible ${className}`}
    >
      {/* Expanding Theme-Colored Signal Halo */}
      {animated && (
        <rect
          x="1.5"
          y="1.5"
          width="37"
          height="37"
          rx="11"
          stroke={badgeFill}
          strokeWidth="1.5"
          className="buzz-mark-halo"
        />
      )}

      {/* Squircle Brand Badge */}
      <rect
        x="1"
        y="1"
        width="38"
        height="38"
        rx="11"
        fill={badgeFill}
        stroke={badgeStroke}
        strokeOpacity="0.22"
        strokeWidth="1"
      />

      {/* Modern Filled Speech Bubble + Animated 4-Bar Buzz Equalizer */}
      <g className={animated ? 'buzz-mark-bubble' : undefined}>
        <path
          d="M9.5 14.5C9.5 11.462 11.962 9 15 9H25C28.038 9 30.5 11.462 30.5 14.5V21.5C30.5 24.538 28.038 27 25 27H17.6L12.1 31.1C11.45 31.58 10.5 31.12 10.5 30.3V26.45C9.87 25.1 9.5 23.38 9.5 21.5V14.5Z"
          fill={bubbleFill}
        />

        {/* Rhythmic Buzz Bars */}
        <rect
          x="14.2"
          y="15.2"
          width="2.2"
          height="5.6"
          rx="1.1"
          fill={barFill}
          className={animated ? 'buzz-eq-bar buzz-eq-bar-1' : undefined}
        />
        <rect
          x="17.8"
          y="13.2"
          width="2.2"
          height="9.6"
          rx="1.1"
          fill={barFill}
          className={animated ? 'buzz-eq-bar buzz-eq-bar-2' : undefined}
        />
        <rect
          x="21.4"
          y="14.2"
          width="2.2"
          height="7.6"
          rx="1.1"
          fill={barFill}
          className={animated ? 'buzz-eq-bar buzz-eq-bar-3' : undefined}
        />
        <rect
          x="25.0"
          y="15.6"
          width="2.2"
          height="4.8"
          rx="1.1"
          fill={barFill}
          className={animated ? 'buzz-eq-bar buzz-eq-bar-4' : undefined}
        />
      </g>
    </svg>
  );
};

interface BuzzChatLogoProps {
  variant?: 'default' | 'inverted';
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  animated?: boolean;
}

export const BuzzChatLogo: React.FC<BuzzChatLogoProps> = ({
  variant = 'default',
  size = 'md',
  showTagline = false,
  animated = true,
}) => {
  const markSize = size === 'sm' ? 30 : size === 'lg' ? 42 : 36;
  const titleSize =
    size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-2xl' : 'text-xl';

  return (
    <div className="buzz-logo-group inline-flex items-center gap-3">
      <BuzzChatMark size={markSize} variant={variant} animated={animated} />
      <div className="min-w-0">
        <span
          className={`block font-serif-editorial ${titleSize} font-semibold tracking-tight leading-none ${
            variant === 'inverted' ? 'text-[var(--cf-rail-ink)]' : 'text-[var(--cf-ink)]'
          }`}
        >
          BuzzChat
        </span>
        {showTagline && (
          <span
            className={`mt-1 block text-xs leading-none ${
              variant === 'inverted'
                ? 'text-[var(--cf-rail-ink)]/75'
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
