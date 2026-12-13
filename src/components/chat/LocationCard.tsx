import React from 'react';
import { ExternalLink, MapPin } from 'lucide-react';
import {
  buildGoogleMapsUrl,
  buildOpenStreetMapEmbedUrl,
  type LocationPayload,
} from '../../utils/richMessageHelpers';

interface LocationCardProps {
  location: LocationPayload;
  isOwn: boolean;
}

export const LocationCard: React.FC<LocationCardProps> = ({ location, isOwn }) => {
  const mapsHref = buildGoogleMapsUrl(location.lat, location.lng);
  const embedSrc = buildOpenStreetMapEmbedUrl(location.lat, location.lng);

  return (
    <div
      className="min-w-[230px] max-w-[290px] overflow-hidden rounded-lg"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="relative overflow-hidden rounded-lg border border-black/10 bg-black/10">
        <iframe
          title={`Map of ${location.label}`}
          src={embedSrc}
          className="pointer-events-none h-36 w-full border-0"
          loading="lazy"
          referrerPolicy="no-referrer"
        />
        <a
          href={mapsHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${location.label} in Google Maps`}
          className="absolute inset-0"
        />
      </div>

      <div className="mt-2 flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[13.5px] font-semibold leading-snug">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{location.label}</span>
          </p>
          {location.address ? (
            <p
              className={`mt-0.5 line-clamp-2 text-[11px] leading-snug ${
                isOwn ? 'text-[var(--cf-bubble-out-ink)]/75' : 'text-[var(--cf-muted)]'
              }`}
            >
              {location.address}
            </p>
          ) : (
            <p
              className={`mt-0.5 text-[11px] tabular-nums ${
                isOwn ? 'text-[var(--cf-bubble-out-ink)]/75' : 'text-[var(--cf-muted)]'
              }`}
            >
              {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
            </p>
          )}
        </div>

        <a
          href={mapsHref}
          target="_blank"
          rel="noopener noreferrer"
          title="Open in Maps"
          className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
            isOwn
              ? 'bg-[var(--cf-bubble-out-ink)]/16 text-[var(--cf-bubble-out-ink)] hover:bg-[var(--cf-bubble-out-ink)]/25'
              : 'bg-[var(--cf-accent)]/12 text-[var(--cf-accent)] hover:bg-[var(--cf-accent)]/20'
          }`}
        >
          <span>Maps</span>
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    </div>
  );
};
