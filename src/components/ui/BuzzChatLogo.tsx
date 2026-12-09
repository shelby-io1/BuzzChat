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
  const isInverted = variant === 'inverted';
  const bubbleStroke = isInverted ? '#303D32' : '#F5F0E5';
  const waveBase = isInverted ? '#596B4F' : '#A6A17F';
  const waveGlow = isInverted ? '#22C55E' : '#86EFAC';
  const sparkColor = isInverted ? '#596B4F' : '#86EFAC';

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
      {/* Subtle pulsing outer signal ring */}
      {animated && (
        <rect
          x="1"
          y="1"
          width="38"
          height="38"
          rx="10"
          stroke={isInverted ? '#E9E2D0' : '#6E8462'}
          strokeWidth="1.2"
          className="buzz-logo-ripple"
        />
      )}

      {/* Badge Background */}
      <rect
        x="1"
        y="1"
        width="38"
        height="38"
        rx="10"
        fill={isInverted ? '#F5F0E5' : '#303D32'}
        stroke={isInverted ? '#E9E2D0' : '#596B4F'}
        strokeOpacity={isInverted ? '0.45' : '0.55'}
        strokeWidth="1"
      />

      {/* Animated Speech Bubble & Buzz Waveform */}
      <g className={animated ? 'buzz-logo-bubble' : undefined}>
        <path
          d="M10.5 12.25C10.5 10.731 11.731 9.5 13.25 9.5H26.75C28.269 9.5 29.5 10.731 29.5 12.25V22.75C29.5 24.269 28.269 25.5 26.75 25.5H17.8L13 29.75V25.5C11.55 25.37 10.5 24.19 10.5 22.75V12.25Z"
          stroke={bubbleStroke}
          strokeWidth="1.75"
          strokeLinejoin="round"
        />

        {/* Base Waveform */}
        <path
          d="M14.2 17.5C15.4 14.9 16.9 14.9 18.1 17.5C19.3 20.1 20.8 20.1 22 17.5C23.2 14.9 24.7 14.9 25.9 17.5"
          stroke={waveBase}
          strokeOpacity={animated ? '0.45' : '1'}
          strokeWidth="1.85"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Travelling Live Buzz Signal */}
        {animated && (
          <path
            d="M14.2 17.5C15.4 14.9 16.9 14.9 18.1 17.5C19.3 20.1 20.8 20.1 22 17.5C23.2 14.9 24.7 14.9 25.9 17.5"
            stroke={waveGlow}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="buzz-logo-wave-pulse"
          />
        )}

        {/* Live Buzz Spark Dot */}
        {animated && (
          <circle
            cx="29.2"
            cy="9.8"
            r="2"
            fill={sparkColor}
            className="buzz-logo-spark"
          />
        )}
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
