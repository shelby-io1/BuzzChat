import React, { useEffect, useState } from 'react';
import { Loader2, MapPin, Navigation, Search, Send, X } from 'lucide-react';
import {
  buildOpenStreetMapEmbedUrl,
  type LocationPayload,
} from '../../utils/richMessageHelpers';

interface ShareLocationModalProps {
  open: boolean;
  onClose: () => void;
  onSendLocation: (payload: LocationPayload) => Promise<void>;
}

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  name?: string;
}

export const ShareLocationModal: React.FC<ShareLocationModalProps> = ({
  open,
  onClose,
  onSendLocation,
}) => {
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [label, setLabel] = useState('');
  const [address, setAddress] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<NominatimResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLat(null);
    setLng(null);
    setLabel('');
    setAddress('');
    setSearchQuery('');
    setSearchResults([]);
    setSearching(false);
    setLocating(false);
    setSending(false);
    setError(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sending) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, sending]);

  const handleUseCurrentLocation = () => {
    setError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Geolocation is not supported in this browser.');
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const nextLat = pos.coords.latitude;
        const nextLng = pos.coords.longitude;
        setLat(nextLat);
        setLng(nextLng);
        if (!label.trim()) setLabel('My Current Location');

        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${nextLat}&lon=${nextLng}`
          );
          if (res.ok) {
            const data = (await res.json()) as {
              display_name?: string;
              name?: string;
            };
            if (data.display_name) setAddress(data.display_name);
            if (data.name && (!label.trim() || label === 'My Current Location')) {
              setLabel(data.name);
            }
          }
        } catch {
          // Reverse geocoding is optional; coordinates still work cleanly
        } finally {
          setLocating(false);
        }
      },
      (geoErr) => {
        setLocating(false);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setError('Location permission denied. Allow location access or search a place below.');
        } else {
          setError('Unable to fetch your current location. Try searching a place below.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSearchPlace = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSearching(true);
    setError(null);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(q)}`
      );
      if (!res.ok) throw new Error('Location search is temporarily unavailable.');
      const items = (await res.json()) as NominatimResult[];
      setSearchResults(items);
      if (items.length === 0) {
        setError('No places found for that search.');
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to search places right now.'
      );
    } finally {
      setSearching(false);
    }
  };

  const handlePickResult = (item: NominatimResult) => {
    const parsedLat = Number.parseFloat(item.lat);
    const parsedLng = Number.parseFloat(item.lon);
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) return;
    setLat(parsedLat);
    setLng(parsedLng);
    setLabel(item.name || item.display_name.split(',')[0] || 'Shared Location');
    setAddress(item.display_name);
    setSearchResults([]);
    setError(null);
  };

  const handleSend = async () => {
    if (lat === null || lng === null || sending) return;
    setSending(true);
    setError(null);
    try {
      await onSendLocation({
        lat,
        lng,
        label: label.trim() || 'Shared Location',
        address: address.trim() || undefined,
      });
      onClose();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to send location.'
      );
    } finally {
      setSending(false);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-location-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={() => {
        if (!sending) onClose();
      }}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] bg-[var(--cf-surface)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#10B981]/15 text-[#10B981]">
              <MapPin className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="share-location-title"
                className="font-serif-editorial text-base font-semibold leading-tight"
              >
                Share Location
              </h2>
              <p className="text-[11px] text-[var(--cf-muted)]">
                Send your live GPS pin or search any place
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={sending}
            onClick={onClose}
            aria-label="Close share location modal"
            className="rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-[var(--cf-danger)]/35 bg-[var(--cf-danger-bg)] px-3 py-2 text-xs text-[var(--cf-danger)]">
              {error}
            </div>
          )}

          {/* Current GPS Button */}
          <button
            type="button"
            disabled={locating}
            onClick={handleUseCurrentLocation}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--cf-accent)]/40 bg-[var(--cf-accent)]/10 px-4 py-2.5 text-xs font-semibold text-[var(--cf-accent)] hover:bg-[var(--cf-accent)]/18 transition-colors disabled:opacity-60"
          >
            {locating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Navigation className="h-4 w-4" />
            )}
            <span>
              {locating ? 'Detecting current location...' : 'Use My Current Location'}
            </span>
          </button>

          {/* Search Place */}
          <form onSubmit={handleSearchPlace} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--cf-muted)]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search a place, street, or city..."
                className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] py-2 pl-8.5 pr-3 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
              />
            </div>
            <button
              type="submit"
              disabled={searching || !searchQuery.trim()}
              className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] disabled:opacity-50"
            >
              {searching ? '...' : 'Search'}
            </button>
          </form>

          {/* Search Results */}
          {searchResults.length > 0 && (
            <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] divide-y divide-[var(--cf-border)]/70 overflow-hidden">
              {searchResults.map((item) => (
                <button
                  key={item.place_id}
                  type="button"
                  onClick={() => handlePickResult(item)}
                  className="flex w-full items-start gap-2.5 px-3 py-2 text-left text-xs hover:bg-[var(--cf-canvas)] transition-colors"
                >
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--cf-accent)]" />
                  <span className="line-clamp-2 text-[var(--cf-ink)]">
                    {item.display_name}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Map Preview & Label */}
          {lat !== null && lng !== null && (
            <div className="space-y-3">
              <div className="overflow-hidden rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)]">
                <iframe
                  title="Selected location map preview"
                  src={buildOpenStreetMapEmbedUrl(lat, lng)}
                  className="h-44 w-full border-0"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                />
              </div>

              <div>
                <label
                  htmlFor="location-label-input"
                  className="block text-xs font-semibold text-[var(--cf-ink)] mb-1"
                >
                  Location label
                </label>
                <input
                  id="location-label-input"
                  type="text"
                  maxLength={100}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. Office, Coffee Shop, Home"
                  className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
                />
              </div>

              <p className="text-[11px] text-[var(--cf-muted)] tabular-nums">
                Coordinates: {lat.toFixed(5)}, {lng.toFixed(5)}
                {address ? ` · ${address}` : ''}
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-[var(--cf-border)] bg-[var(--cf-surface)] px-5 py-3">
          <button
            type="button"
            disabled={sending}
            onClick={onClose}
            className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3.5 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={lat === null || lng === null || sending}
            onClick={() => void handleSend()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-4 py-2 text-xs font-semibold text-[var(--cf-accent-ink,#F5F0E5)] hover:bg-[var(--cf-accent-hover)] transition-colors disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{sending ? 'Sending...' : 'Send Location'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
