import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Flag,
  Globe,
  Hand,
  Layers,
  Lock,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  Send,
  Share2,
  Shield,
  ShieldOff,
  UserMinus,
  Users,
  Video,
  VideoOff,
  Volume2,
  X,
} from 'lucide-react';
import { Room, RoomEvent, Track, type RemoteTrack } from 'livekit-client';
import { supabase } from '../../lib/supabase';
import { roomService } from '../../services/roomService';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { useToast } from '../../contexts/ToastContext';
import { formatConversationDate } from '../../utils/formatters';
import type { BuzzRoom, RoomMessage, RoomParticipant } from '../../types/chat';

interface RoomStagePanelProps {
  room: BuzzRoom;
  currentUserId: string;
  onBackMobile: () => void;
  onLeaveRoom: () => Promise<void>;
  onRefreshRooms: () => Promise<void>;
  onReportParticipant?: (userId: string, label: string) => void;
}

const VideoTile: React.FC<{
  track: MediaStreamTrack;
  label: string;
  isScreen?: boolean;
}> = ({ track, label, isScreen = false }) => {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    const stream = new MediaStream([track]);
    el.srcObject = stream;
    void el.play().catch(() => {});
    return () => {
      el.srcObject = null;
    };
  }, [track]);

  return (
    <div
      className={`relative overflow-hidden rounded-xl border border-[var(--cf-border)] bg-black ${
        isScreen ? 'aspect-video col-span-full' : 'aspect-video'
      }`}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={false}
        className={`h-full w-full ${isScreen ? 'object-contain' : 'object-cover'}`}
      />
      <span className="absolute bottom-2 left-2 rounded-md bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white">
        {label}
      </span>
    </div>
  );
};

export const RoomStagePanel: React.FC<RoomStagePanelProps> = ({
  room,
  currentUserId,
  onBackMobile,
  onLeaveRoom,
  onRefreshRooms,
  onReportParticipant,
}) => {
  const { showToast } = useToast();

  // LiveKit state
  const lkRoomRef = useRef<Room | null>(null);
  const audioContainerRef = useRef<HTMLDivElement>(null);
  const [lkState, setLkState] = useState<'connecting' | 'connected' | 'unconfigured' | 'error'>(
    'connecting'
  );
  const [lkErrorMsg, setLkErrorMsg] = useState<string | null>(null);
  const [micEnabled, setMicEnabled] = useState(false);
  const [camEnabled, setCamEnabled] = useState(false);
  const [screenEnabled, setScreenEnabled] = useState(false);
  const [activeSpeakerIds, setActiveSpeakerIds] = useState<Set<string>>(new Set());
  const [videoTracks, setVideoTracks] = useState<
    Array<{ id: string; track: MediaStreamTrack; label: string; isScreen: boolean }>
  >([]);

  // Room chat & side panel
  const [sideOpen, setSideOpen] = useState(true);
  const [sideTab, setSideTab] = useState<'chat' | 'people' | 'hands'>('chat');
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [ending, setEnding] = useState(false);

  const activeParticipants = useMemo(
    () => room.participants.filter((p) => !p.left_at && !p.is_kicked),
    [room.participants]
  );

  const myParticipant = useMemo(
    () => activeParticipants.find((p) => p.user_id === currentUserId) ?? null,
    [activeParticipants, currentUserId]
  );

  const myRole =
    myParticipant?.role ?? (room.host_id === currentUserId ? 'host' : 'listener');
  const isHost = room.host_id === currentUserId;
  const isMod = isHost || myRole === 'moderator';
  const canSpeak = isMod || myRole === 'speaker';

  const speakers = useMemo(
    () =>
      activeParticipants.filter(
        (p) => p.role === 'host' || p.role === 'moderator' || p.role === 'speaker'
      ),
    [activeParticipants]
  );

  const listeners = useMemo(
    () => activeParticipants.filter((p) => p.role === 'listener'),
    [activeParticipants]
  );

  const raisedHands = useMemo(
    () =>
      activeParticipants
        .filter((p) => p.hand_raised && p.role === 'listener')
        .sort(
          (a, b) =>
            new Date(a.hand_raised_at ?? a.joined_at).getTime() -
            new Date(b.hand_raised_at ?? b.joined_at).getTime()
        ),
    [activeParticipants]
  );

  const loadMessages = useCallback(async () => {
    try {
      const list = await roomService.listRoomMessages(room.id);
      setMessages(list);
    } catch (err) {
      console.error('Failed to load room messages:', err);
    }
  }, [room.id]);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  // Realtime subscription for room chat + participant role/hand updates
  useEffect(() => {
    if (!supabase) return;
    const ch = supabase
      .channel(`buzz_room_live_${room.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'room_participants',
          filter: `room_id=eq.${room.id}`,
        },
        () => {
          void onRefreshRooms();
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'room_messages',
          filter: `room_id=eq.${room.id}`,
        },
        () => {
          void loadMessages();
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'rooms',
          filter: `id=eq.${room.id}`,
        },
        () => {
          void onRefreshRooms();
        }
      )
      .subscribe();

    return () => {
      void supabase?.removeChannel(ch);
    };
  }, [room.id, loadMessages, onRefreshRooms]);

  // Connect / reconnect LiveKit whenever room.id or myRole changes (e.g. promoted to speaker!)
  useEffect(() => {
    let cancelled = false;
    const lkRoom = new Room({
      adaptiveStream: true,
      dynacast: true,
    });
    lkRoomRef.current = lkRoom;

    const rebuildVideoList = () => {
      const next: Array<{
        id: string;
        track: MediaStreamTrack;
        label: string;
        isScreen: boolean;
      }> = [];

      // Local video / screen tracks
      lkRoom.localParticipant.videoTrackPublications.forEach((pub) => {
        const msTrack = pub.track?.mediaStreamTrack;
        if (msTrack && !pub.isMuted) {
          next.push({
            id: `local-${pub.trackSid}`,
            track: msTrack,
            label:
              pub.source === Track.Source.ScreenShare ? 'Your Screen' : 'You',
            isScreen: pub.source === Track.Source.ScreenShare,
          });
        }
      });

      // Remote video / screen tracks
      lkRoom.remoteParticipants.forEach((participant) => {
        participant.videoTrackPublications.forEach((pub) => {
          const msTrack = pub.track?.mediaStreamTrack;
          if (msTrack && pub.isSubscribed && !pub.isMuted) {
            next.push({
              id: `${participant.identity}-${pub.trackSid}`,
              track: msTrack,
              label:
                pub.source === Track.Source.ScreenShare
                  ? `${participant.name || 'Speaker'}'s Screen`
                  : participant.name || 'Speaker',
              isScreen: pub.source === Track.Source.ScreenShare,
            });
          }
        });
      });

      setVideoTracks(next);
    };

    lkRoom.on(RoomEvent.ActiveSpeakersChanged, (active) => {
      setActiveSpeakerIds(new Set(active.map((p) => p.identity)));
    });

    lkRoom.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
      if (track.kind === Track.Kind.Audio && audioContainerRef.current) {
        const el = track.attach();
        el.autoplay = true;
        audioContainerRef.current.appendChild(el);
      }
      if (track.kind === Track.Kind.Video) {
        rebuildVideoList();
      }
    });

    lkRoom.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
      track.detach().forEach((el) => el.remove());
      if (track.kind === Track.Kind.Video) {
        rebuildVideoList();
      }
    });

    lkRoom.on(RoomEvent.LocalTrackPublished, rebuildVideoList);
    lkRoom.on(RoomEvent.LocalTrackUnpublished, rebuildVideoList);
    lkRoom.on(RoomEvent.TrackMuted, rebuildVideoList);
    lkRoom.on(RoomEvent.TrackUnmuted, rebuildVideoList);

    const connectLiveKit = async () => {
      setLkState('connecting');
      setLkErrorMsg(null);
      try {
        const tokenData = await roomService.fetchLiveKitToken(room.id);
        if (cancelled) return;
        await lkRoom.connect(tokenData.url, tokenData.token);
        if (cancelled) {
          await lkRoom.disconnect();
          return;
        }
        setLkState('connected');
        rebuildVideoList();
      } catch (err: unknown) {
        if (cancelled) return;
        const code = (err as { code?: string })?.code;
        if (code === 'LIVEKIT_NOT_CONFIGURED') {
          setLkState('unconfigured');
        } else {
          setLkState('error');
        }
        setLkErrorMsg(
          err instanceof Error ? err.message : 'Unable to connect to live audio/video.'
        );
      }
    };

    void connectLiveKit();

    return () => {
      cancelled = true;
      setMicEnabled(false);
      setCamEnabled(false);
      setScreenEnabled(false);
      setVideoTracks([]);
      if (audioContainerRef.current) {
        audioContainerRef.current.innerHTML = '';
      }
      void lkRoom.disconnect();
      lkRoomRef.current = null;
    };
  }, [room.id, myRole]);

  const handleToggleMic = async () => {
    if (!canSpeak) {
      showToast('Raise your hand to request speaking permission from the host.', 'info');
      return;
    }
    const lkRoom = lkRoomRef.current;
    if (!lkRoom || lkState !== 'connected') {
      showToast('Live audio server is not connected yet.', 'error');
      return;
    }
    try {
      const next = !micEnabled;
      await lkRoom.localParticipant.setMicrophoneEnabled(next);
      setMicEnabled(next);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not access microphone.',
        'error'
      );
    }
  };

  const handleToggleCamera = async () => {
    if (!canSpeak) return;
    const lkRoom = lkRoomRef.current;
    if (!lkRoom || lkState !== 'connected') {
      showToast('Live video server is not connected yet.', 'error');
      return;
    }
    try {
      const next = !camEnabled;
      await lkRoom.localParticipant.setCameraEnabled(next);
      setCamEnabled(next);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not access camera.',
        'error'
      );
    }
  };

  const handleToggleScreen = async () => {
    if (!canSpeak) return;
    const lkRoom = lkRoomRef.current;
    if (!lkRoom || lkState !== 'connected') {
      showToast('Live video server is not connected yet.', 'error');
      return;
    }
    try {
      const next = !screenEnabled;
      await lkRoom.localParticipant.setScreenShareEnabled(next);
      setScreenEnabled(next);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Screen sharing cancelled or unavailable.',
        'info'
      );
    }
  };

  const handleToggleHand = async () => {
    try {
      const next = !(myParticipant?.hand_raised ?? false);
      await roomService.toggleHandRaise(room.id, next);
      await onRefreshRooms();
      showToast(
        next ? 'Hand raised — waiting for host approval.' : 'Hand lowered.',
        'info'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to update hand state.',
        'error'
      );
    }
  };

  const handleModAction = async (
    participant: RoomParticipant,
    action:
      | 'approve_speaker'
      | 'move_to_listener'
      | 'make_moderator'
      | 'remove_moderator'
      | 'force_mute'
      | 'dismiss_hand'
      | 'kick'
  ) => {
    try {
      await roomService.moderateParticipant(room.id, participant.user_id, action);
      await onRefreshRooms();
      showToast('Room participant updated.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to update participant.',
        'error'
      );
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim() || sendingChat) return;
    setSendingChat(true);
    try {
      await roomService.postRoomMessage(room.id, chatText);
      setChatText('');
      await loadMessages();
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to send message.',
        'error'
      );
    } finally {
      setSendingChat(false);
    }
  };

  const handleEndRoom = async () => {
    setEnding(true);
    try {
      await roomService.endRoom(room.id);
      setConfirmEnd(false);
      await onLeaveRoom();
      showToast('Buzz Room ended.', 'info');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to end room.',
        'error'
      );
    } finally {
      setEnding(false);
    }
  };

  const handleShareLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/app/calls`);
      showToast('Room link copied.', 'success');
    } catch {
      showToast('Could not copy link.', 'error');
    }
  };

  return (
    <div className="flex h-full min-w-0 flex-1 bg-[var(--cf-canvas)] text-[var(--cf-ink)]">
      {/* Hidden container for LiveKit remote audio elements */}
      <div ref={audioContainerRef} className="hidden" aria-hidden="true" />

      {/* Main Stage Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header */}
        <header className="flex items-center justify-between gap-2 border-b border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 sm:px-5 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={onBackMobile}
              aria-label="Back to Calls & Rooms"
              className="rounded-lg p-1.5 text-[var(--cf-ink)] hover:bg-[var(--cf-surface)] md:hidden"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                  LIVE
                </span>
                <h1 className="truncate font-serif-editorial text-base sm:text-lg font-semibold">
                  {room.title}
                </h1>
                {room.visibility === 'private' ? (
                  <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--cf-muted)]" />
                ) : room.visibility === 'community' ? (
                  <Layers className="h-3.5 w-3.5 shrink-0 text-[var(--cf-muted)]" />
                ) : (
                  <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--cf-muted)]" />
                )}
              </div>
              <p className="truncate text-[11px] text-[var(--cf-muted)]">
                {room.community?.name ? `${room.community.name} · ` : ''}
                {activeParticipants.length} in room ·{' '}
                {room.room_type === 'video' ? 'Video Room' : 'Voice Stage'}
                {lkState === 'connected' ? ' · Audio Connected' : ''}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleShareLink()}
              title="Copy room link"
              aria-label="Share room link"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
            >
              <Share2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setSideOpen((prev) => !prev)}
              title="Toggle room chat & participants"
              aria-label="Toggle room drawer"
              className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium ${
                sideOpen
                  ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                  : 'border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-ink)]'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Chat</span>
            </button>
          </div>
        </header>

        {/* LiveKit Status Notice (only when not connected) */}
        {lkState !== 'connected' && (
          <div className="flex items-center gap-2 border-b border-[var(--cf-border)] bg-[var(--cf-surface)] px-4 py-2 text-xs">
            {lkState === 'connecting' ? (
              <>
                <Volume2 className="h-4 w-4 shrink-0 text-[var(--cf-accent)] animate-pulse" />
                <span className="text-[var(--cf-muted)]">
                  Connecting to live audio/video stage...
                </span>
              </>
            ) : (
              <>
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
                <span className="text-[var(--cf-muted)]">
                  {lkErrorMsg ||
                    'LiveKit is not configured yet. Add LIVEKIT_API_KEY, LIVEKIT_API_SECRET, and VITE_LIVEKIT_URL in Vercel for real audio/video.'}
                </span>
              </>
            )}
          </div>
        )}

        {/* Stage Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-6">
          {room.topic && (
            <p className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3.5 py-2.5 text-xs text-[var(--cf-muted)]">
              {room.topic}
            </p>
          )}

          {/* Active Video / Screen Share Grid */}
          {videoTracks.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2">
              {videoTracks.map((vt) => (
                <VideoTile
                  key={vt.id}
                  track={vt.track}
                  label={vt.label}
                  isScreen={vt.isScreen}
                />
              ))}
            </div>
          )}

          {/* Raised Hands Quick Bar (Hosts & Mods) */}
          {isMod && raisedHands.length > 0 && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--cf-accent)]/40 bg-[var(--cf-accent)]/10 px-3.5 py-2.5">
              <div className="flex items-center gap-2 min-w-0 text-xs">
                <Hand className="h-4 w-4 shrink-0 text-[var(--cf-accent)]" />
                <p className="truncate">
                  <span className="font-semibold">
                    {raisedHands.length}{' '}
                    {raisedHands.length === 1 ? 'request' : 'requests'} to speak
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSideOpen(true);
                  setSideTab('hands');
                }}
                className="shrink-0 rounded-lg bg-[var(--cf-accent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--cf-accent-ink)]"
              >
                Review
              </button>
            </div>
          )}

          {/* On Stage Speakers */}
          <section>
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
              On Stage · {speakers.length}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {speakers.map((p) => {
                const isSpeaking = activeSpeakerIds.has(p.user_id);
                const name = p.profile?.full_name || 'Speaker';
                return (
                  <div
                    key={p.user_id}
                    className="flex flex-col items-center rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-surface)]/70 p-3.5 text-center"
                  >
                    <div
                      className={`relative rounded-full transition-all ${
                        isSpeaking
                          ? 'ring-3 ring-[var(--cf-accent)] ring-offset-2 ring-offset-[var(--cf-surface)]'
                          : ''
                      }`}
                    >
                      <Avatar name={name} src={p.profile?.avatar_url} size="lg" />
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-[var(--cf-border)] ${
                          isSpeaking
                            ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                            : 'bg-[var(--cf-canvas)] text-[var(--cf-muted)]'
                        }`}
                      >
                        {isSpeaking ? (
                          <Mic className="h-3 w-3" />
                        ) : (
                          <MicOff className="h-3 w-3" />
                        )}
                      </span>
                    </div>
                    <p className="mt-2 max-w-full truncate text-xs font-semibold text-[var(--cf-ink)]">
                      {p.user_id === currentUserId ? `${name} (You)` : name}
                    </p>
                    <span
                      className={`mt-1 rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                        p.role === 'host'
                          ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                          : 'bg-[var(--cf-accent)]/15 text-[var(--cf-accent)]'
                      }`}
                    >
                      {p.role}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Listeners */}
          <section>
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
              Listening · {listeners.length}
            </p>
            {listeners.length === 0 ? (
              <p className="text-xs text-[var(--cf-muted)]">
                No listeners in the audience yet. Share the room link to invite others!
              </p>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-6 gap-3">
                {listeners.map((p) => {
                  const name = p.profile?.full_name || 'Listener';
                  return (
                    <div key={p.user_id} className="flex flex-col items-center text-center">
                      <div className="relative">
                        <Avatar name={name} src={p.profile?.avatar_url} size="md" />
                        {p.hand_raised && (
                          <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--cf-accent)] text-[var(--cf-accent-ink)] shadow">
                            <Hand className="h-3 w-3" />
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 max-w-full truncate text-[11px] text-[var(--cf-muted)]">
                        {p.user_id === currentUserId ? 'You' : name.split(' ')[0]}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Bottom Control Bar */}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--cf-border)] bg-[var(--cf-surface)] px-4 py-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void onLeaveRoom()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cf-danger)]/35 bg-[var(--cf-danger-bg)] px-3 py-2 text-xs font-semibold text-[var(--cf-danger)] hover:opacity-90"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Leave</span>
            </button>

            {isMod && (
              <button
                type="button"
                onClick={() => setConfirmEnd(true)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs font-semibold text-[var(--cf-danger)] hover:bg-[var(--cf-danger-bg)]"
              >
                End Room
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {!canSpeak && (
              <button
                type="button"
                onClick={() => void handleToggleHand()}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
                  myParticipant?.hand_raised
                    ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                    : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]'
                }`}
              >
                <Hand className="h-4 w-4" />
                <span>{myParticipant?.hand_raised ? 'Lower Hand' : 'Raise Hand'}</span>
              </button>
            )}

            {canSpeak && (
              <>
                <button
                  type="button"
                  onClick={() => void handleToggleMic()}
                  aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
                  title={micEnabled ? 'Mute' : 'Unmute'}
                  className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                    micEnabled
                      ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                      : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)]'
                  }`}
                >
                  {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                </button>

                <button
                  type="button"
                  onClick={() => void handleToggleCamera()}
                  aria-label={camEnabled ? 'Turn camera off' : 'Turn camera on'}
                  title={camEnabled ? 'Camera off' : 'Camera on'}
                  className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                    camEnabled
                      ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                      : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)]'
                  }`}
                >
                  {camEnabled ? (
                    <Video className="h-4 w-4" />
                  ) : (
                    <VideoOff className="h-4 w-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handleToggleScreen()}
                  aria-label={screenEnabled ? 'Stop screen share' : 'Share screen'}
                  title={screenEnabled ? 'Stop sharing' : 'Share screen'}
                  className={`hidden sm:flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                    screenEnabled
                      ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                      : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)]'
                  }`}
                >
                  <MonitorUp className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        </footer>
      </div>

      {/* Right Side Drawer: Room Chat | People | Hands */}
      {sideOpen && (
        <aside className="fixed inset-0 z-40 flex justify-end bg-black/35 lg:static lg:z-auto lg:bg-transparent">
          <div className="flex h-full w-full max-w-xs lg:w-72 flex-col border-l border-[var(--cf-border)] bg-[var(--cf-surface)]">
            <div className="flex items-center justify-between border-b border-[var(--cf-border)] px-3 py-2">
              <div className="flex flex-1 items-center gap-1">
                {(
                  [
                    { id: 'chat', label: 'Chat' },
                    { id: 'people', label: `People (${activeParticipants.length})` },
                    ...(isMod
                      ? [{ id: 'hands' as const, label: `Hands (${raisedHands.length})` }]
                      : []),
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSideTab(t.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                      sideTab === t.id
                        ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                        : 'text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setSideOpen(false)}
                aria-label="Close side drawer"
                className="rounded-lg p-1 text-[var(--cf-muted)] hover:text-[var(--cf-ink)] lg:hidden"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {sideTab === 'chat' && (
              <>
                <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                  {messages.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[var(--cf-muted)]">
                      Say hello to everyone in the room!
                    </p>
                  ) : (
                    messages.map((m) => (
                      <div key={m.id} className="flex items-start gap-2">
                        <Avatar
                          name={m.sender?.full_name || 'User'}
                          src={m.sender?.avatar_url}
                          size="xs"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-[11px] font-semibold text-[var(--cf-ink)]">
                              {m.sender?.full_name || 'Member'}
                            </span>
                            <span className="text-[10px] text-[var(--cf-muted)]">
                              {formatConversationDate(m.created_at)}
                            </span>
                          </div>
                          <p className="break-words text-xs text-[var(--cf-ink)]/90">
                            {m.content}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <form
                  onSubmit={(e) => void handleSendChat(e)}
                  className="flex items-center gap-1.5 border-t border-[var(--cf-border)] p-2.5"
                >
                  <input
                    type="text"
                    maxLength={1000}
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder="Message the room..."
                    className="flex-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sendingChat || !chatText.trim()}
                    aria-label="Send room message"
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--cf-accent)] text-[var(--cf-accent-ink)] disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              </>
            )}

            {sideTab === 'people' && (
              <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
                {activeParticipants.map((p) => {
                  const name = p.profile?.full_name || 'Member';
                  const isSelf = p.user_id === currentUserId;
                  return (
                    <div
                      key={p.user_id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar name={name} src={p.profile?.avatar_url} size="xs" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[var(--cf-ink)]">
                            {isSelf ? `${name} (You)` : name}
                          </p>
                          <p className="text-[10px] capitalize text-[var(--cf-muted)]">
                            {p.role}
                          </p>
                        </div>
                      </div>

                      {!isSelf && (
                        <div className="flex shrink-0 items-center gap-1">
                          {isMod && p.role === 'listener' && (
                            <button
                              type="button"
                              onClick={() => void handleModAction(p, 'approve_speaker')}
                              title="Invite to speak"
                              className="rounded p-1 text-[var(--cf-accent)] hover:bg-[var(--cf-surface)]"
                            >
                              <Mic className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {isMod && p.role === 'speaker' && (
                            <button
                              type="button"
                              onClick={() => void handleModAction(p, 'move_to_listener')}
                              title="Move to listener"
                              className="rounded p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)]"
                            >
                              <MicOff className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {isHost && p.role !== 'host' && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleModAction(
                                  p,
                                  p.role === 'moderator'
                                    ? 'remove_moderator'
                                    : 'make_moderator'
                                )
                              }
                              title={
                                p.role === 'moderator' ? 'Remove moderator' : 'Make moderator'
                              }
                              className="rounded p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)]"
                            >
                              {p.role === 'moderator' ? (
                                <ShieldOff className="h-3.5 w-3.5" />
                              ) : (
                                <Shield className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}
                          {isMod && p.role !== 'host' && (
                            <button
                              type="button"
                              onClick={() => void handleModAction(p, 'kick')}
                              title="Remove from room"
                              className="rounded p-1 text-[var(--cf-danger)] hover:bg-[var(--cf-danger-bg)]"
                            >
                              <UserMinus className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {onReportParticipant && (
                            <button
                              type="button"
                              onClick={() => onReportParticipant(p.user_id, name)}
                              title="Report participant"
                              className="rounded p-1 text-[var(--cf-muted)] hover:text-[var(--cf-danger)]"
                            >
                              <Flag className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {sideTab === 'hands' && isMod && (
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {raisedHands.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[var(--cf-muted)]">
                    No raised hands right now.
                  </p>
                ) : (
                  raisedHands.map((p) => {
                    const name = p.profile?.full_name || 'Listener';
                    return (
                      <div
                        key={p.user_id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-2.5"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Avatar name={name} src={p.profile?.avatar_url} size="xs" />
                          <span className="truncate text-xs font-semibold">{name}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleModAction(p, 'approve_speaker')}
                            className="inline-flex items-center gap-1 rounded-md bg-[var(--cf-accent)] px-2 py-1 text-[10.5px] font-semibold text-[var(--cf-accent-ink)]"
                          >
                            <Check className="h-3 w-3" />
                            <span>Allow</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleModAction(p, 'dismiss_hand')}
                            aria-label="Dismiss hand"
                            className="rounded-md p-1 text-[var(--cf-muted)] hover:text-[var(--cf-danger)]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </aside>
      )}

      <ConfirmDialog
        open={confirmEnd}
        title="End this Buzz Room?"
        description={`End "${room.title}" for all ${activeParticipants.length} participants?`}
        confirmLabel="End Room"
        destructive
        loading={ending}
        onConfirm={() => void handleEndRoom()}
        onCancel={() => setConfirmEnd(false)}
      />
    </div>
  );
};
