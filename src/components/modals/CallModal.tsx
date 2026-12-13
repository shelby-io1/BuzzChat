import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Search,
  UserPlus,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import type {
  ActiveCallSession,
  CallPeer,
  CameraFacingMode,
  RemoteParticipant,
} from '../../hooks/useWebRTCCall';

interface CallModalProps {
  session: ActiveCallSession | null;
  localStream: MediaStream | null;
  remoteParticipants: RemoteParticipant[];
  availableUsers: CallPeer[];
  isMuted: boolean;
  isCameraOff: boolean;
  facingMode: CameraFacingMode;
  flippingCamera: boolean;
  formattedDuration: string;
  onAccept: () => Promise<void>;
  onDecline: () => Promise<void>;
  onEnd: () => Promise<void>;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onFlipCamera: () => Promise<void>;
  onAddParticipant: (peer: CallPeer) => Promise<void>;
}

const RemoteAudioPlayer: React.FC<{ stream: MediaStream | null }> = ({ stream }) => {
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (audioRef.current && stream) {
      audioRef.current.srcObject = stream;
      void audioRef.current.play().catch(() => undefined);
    }
  }, [stream]);

  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
};

const RemoteVideoTile: React.FC<{
  participant: RemoteParticipant;
  fullBleed?: boolean;
}> = ({ participant, fullBleed = false }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hasVideo =
    participant.status === 'connected' &&
    !participant.isCameraOff &&
    Boolean(participant.stream && participant.stream.getVideoTracks().length > 0);

  useEffect(() => {
    if (videoRef.current && participant.stream) {
      videoRef.current.srcObject = participant.stream;
      void videoRef.current.play().catch(() => undefined);
    }
  }, [participant.stream, participant.status, participant.isCameraOff]);

  const statusText =
    participant.status === 'ringing'
      ? 'Ringing...'
      : participant.status === 'connecting'
        ? 'Connecting...'
        : participant.isCameraOff
          ? 'Camera off'
          : 'Connected';

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden bg-[#1B211C] ${
        fullBleed
          ? 'h-full w-full'
          : 'h-full min-h-[160px] w-full rounded-xl border border-white/10'
      }`}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        className={`h-full w-full object-cover ${hasVideo ? 'block' : 'hidden'}`}
      />

      {!hasVideo && (
        <div className="flex flex-col items-center justify-center px-4 text-center">
          <div className="relative flex h-20 w-20 items-center justify-center">
            {participant.status === 'ringing' && (
              <span className="absolute inset-0 animate-ping rounded-full bg-[#6E8462]/30" />
            )}
            <Avatar
              name={participant.peer.full_name}
              src={participant.peer.avatar_url}
              size={fullBleed ? 'xl' : 'lg'}
            />
          </div>
          <p className="mt-3 font-serif-editorial text-base font-semibold text-[#F5F0E5]">
            {participant.peer.full_name}
          </p>
          <p className="mt-0.5 text-xs text-[#A6A17F]">{statusText}</p>
        </div>
      )}

      {!fullBleed && (
        <div className="pointer-events-none absolute inset-x-2 bottom-2 flex items-center justify-between gap-2">
          <span className="truncate rounded-full bg-black/60 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
            {participant.peer.full_name}
          </span>
          {participant.isMuted && (
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-black/65 text-white">
              <MicOff className="h-3 w-3" />
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export const CallModal: React.FC<CallModalProps> = ({
  session,
  localStream,
  remoteParticipants,
  availableUsers,
  isMuted,
  isCameraOff,
  facingMode,
  flippingCamera,
  formattedDuration,
  onAccept,
  onDecline,
  onEnd,
  onToggleMute,
  onToggleCamera,
  onFlipCamera,
  onAddParticipant,
}) => {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addSearch, setAddSearch] = useState('');
  const [invitingId, setInvitingId] = useState<string | null>(null);

  useEffect(() => {
    if (!session) {
      setAddOpen(false);
      setAddSearch('');
    }
  }, [session]);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
      void localVideoRef.current.play().catch(() => undefined);
    }
  }, [localStream, session?.status, isCameraOff, facingMode]);

  const activeParticipantIds = useMemo(() => {
    const set = new Set<string>();
    remoteParticipants.forEach((p) => set.add(p.peer.id));
    return set;
  }, [remoteParticipants]);

  const invitableUsers = useMemo(() => {
    const q = addSearch.trim().toLowerCase();
    return availableUsers.filter((u) => {
      if (activeParticipantIds.has(u.id)) return false;
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q)
      );
    });
  }, [availableUsers, activeParticipantIds, addSearch]);

  if (!session) return null;

  const isIncoming = session.status === 'incoming';
  const isVideo = session.callType === 'video';
  const isMultiParty = session.isGroupCall || remoteParticipants.length > 1;
  const primaryRemote = remoteParticipants[0] ?? null;
  const totalInCall = remoteParticipants.length + 1;

  const statusLabel =
    session.status === 'calling'
      ? isMultiParty
        ? `Calling ${remoteParticipants.length} people...`
        : 'Calling...'
      : session.status === 'incoming'
        ? session.isGroupCall
          ? isVideo
            ? 'Incoming group video call'
            : 'Incoming group voice call'
          : isVideo
            ? 'Incoming video call'
            : 'Incoming voice call'
        : session.status === 'connecting'
          ? 'Connecting...'
          : formattedDuration;

  const videoGridClass =
    remoteParticipants.length <= 1
      ? 'grid-cols-1'
      : remoteParticipants.length === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : remoteParticipants.length <= 4
          ? 'grid-cols-2'
          : 'grid-cols-2 lg:grid-cols-3';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${isVideo ? 'Video' : 'Voice'} call · ${session.title}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      {/* Dedicated hidden audio elements so voice call audio plays for every remote peer */}
      {!isVideo &&
        remoteParticipants.map((rp) => (
          <RemoteAudioPlayer key={rp.peer.id} stream={rp.stream} />
        ))}

      {isIncoming ? (
        <div className="w-full max-w-sm rounded-2xl border border-[#333D34] bg-[#1B211C] p-7 text-center text-[#F5F0E5] shadow-2xl">
          <div className="mx-auto inline-flex items-center gap-1.5 rounded-full bg-[#303D32] px-3 py-1 text-[11px] font-medium text-[#A7C496]">
            {isVideo ? <Video className="h-3.5 w-3.5" /> : <Phone className="h-3.5 w-3.5" />}
            <span>{statusLabel}</span>
          </div>

          <div className="relative mx-auto mt-6 flex h-24 w-24 items-center justify-center">
            <span className="absolute inset-0 animate-ping rounded-full bg-[#6E8462]/30" />
            <Avatar
              name={session.isGroupCall ? session.title : session.peer.full_name}
              src={session.isGroupCall ? null : session.peer.avatar_url}
              isGroup={session.isGroupCall}
              size="xl"
            />
          </div>

          <h2 className="mt-4 font-serif-editorial text-xl font-semibold">
            {session.title}
          </h2>
          <p className="mt-0.5 text-xs text-[#A6A17F]">
            {session.isGroupCall
              ? `Invited by ${session.peer.full_name} (@${session.peer.username})`
              : `@${session.peer.username}`}
          </p>

          <div className="mt-8 flex items-center justify-center gap-8">
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => void onDecline()}
                aria-label="Decline call"
                className="flex h-14 w-14 items-center justify-center rounded-full bg-[#B83B32] text-white shadow-lg hover:bg-[#A03129] transition-colors"
              >
                <PhoneOff className="h-6 w-6" />
              </button>
              <span className="text-xs text-[#E9E2D0]/80">Decline</span>
            </div>

            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => void onAccept()}
                aria-label="Accept call"
                className="flex h-14 w-14 items-center justify-center rounded-full bg-[#22C55E] text-white shadow-lg hover:bg-[#16A34A] transition-colors"
              >
                {isVideo ? <Video className="h-6 w-6" /> : <Phone className="h-6 w-6" />}
              </button>
              <span className="text-xs text-[#E9E2D0]/80">Accept</span>
            </div>
          </div>
        </div>
      ) : isVideo ? (
        <div className="relative flex h-[84vh] max-h-[700px] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#333D34] bg-[#141915] text-[#F5F0E5] shadow-2xl">
          {/* Remote Video Area (Full-bleed for 1-on-1, Grid for Group) */}
          {!isMultiParty && primaryRemote ? (
            <div className="relative flex-1 min-h-0">
              <RemoteVideoTile participant={primaryRemote} fullBleed />
            </div>
          ) : (
            <div
              className={`grid flex-1 min-h-0 gap-2 p-3 pt-16 pb-24 ${videoGridClass}`}
            >
              {remoteParticipants.map((rp) => (
                <RemoteVideoTile key={rp.peer.id} participant={rp} />
              ))}
            </div>
          )}

          {/* Top Bar */}
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/75 to-transparent px-5 py-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="truncate font-serif-editorial text-base font-semibold">
                  {session.title}
                </p>
                {isMultiParty && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-medium">
                    <Users className="h-3 w-3" />
                    <span>{totalInCall}</span>
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-xs text-[#E9E2D0]/85 tabular-nums">
                <span>{statusLabel}</span>
                {!isMultiParty && primaryRemote?.isMuted && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/50 px-2 py-0.5 text-[10px]">
                    <MicOff className="h-3 w-3" />
                    Muted
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Picture-in-Picture Local Video */}
          {localStream && (
            <div className="absolute bottom-24 right-4 z-10 h-32 w-24 sm:h-40 sm:w-28 overflow-hidden rounded-xl border border-white/20 bg-[#1B211C] shadow-lg">
              {!isCameraOff ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`h-full w-full object-cover ${
                    facingMode === 'user' ? '-scale-x-100' : ''
                  }`}
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-[11px] text-[#A6A17F]">
                  <VideoOff className="h-5 w-5" />
                  <span>You</span>
                </div>
              )}
            </div>
          )}

          {/* Bottom Controls */}
          <div className="absolute inset-x-0 bottom-0 z-10 flex items-center justify-center gap-3 sm:gap-4 bg-gradient-to-t from-black/85 to-transparent px-4 py-5">
            <button
              type="button"
              onClick={onToggleMute}
              title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={`flex h-12 w-12 items-center justify-center rounded-full transition-colors ${
                isMuted
                  ? 'bg-[#F5F0E5] text-[#1B211C]'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              {isMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={onToggleCamera}
              title={isCameraOff ? 'Turn camera on' : 'Turn camera off'}
              aria-label={isCameraOff ? 'Turn camera on' : 'Turn camera off'}
              className={`flex h-12 w-12 items-center justify-center rounded-full transition-colors ${
                isCameraOff
                  ? 'bg-[#F5F0E5] text-[#1B211C]'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              {isCameraOff ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
            </button>

            <button
              type="button"
              disabled={flippingCamera}
              onClick={() => void onFlipCamera()}
              title={facingMode === 'user' ? 'Switch to back camera' : 'Switch to front camera'}
              aria-label="Flip camera"
              className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`h-5 w-5 ${flippingCamera ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => setAddOpen(true)}
              title="Add person to call"
              aria-label="Add person to call"
              className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors"
            >
              <UserPlus className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => void onEnd()}
              title="End call"
              aria-label="End call"
              className="flex h-12 w-14 items-center justify-center rounded-full bg-[#B83B32] text-white hover:bg-[#A03129] transition-colors"
            >
              <PhoneOff className="h-5 w-5" />
            </button>
          </div>

          {/* Add Participant Drawer Overlay */}
          {addOpen && (
            <AddParticipantOverlay
              search={addSearch}
              onSearchChange={setAddSearch}
              users={invitableUsers}
              invitingId={invitingId}
              onClose={() => setAddOpen(false)}
              onInvite={async (u) => {
                setInvitingId(u.id);
                try {
                  await onAddParticipant(u);
                } finally {
                  setInvitingId(null);
                }
              }}
            />
          )}
        </div>
      ) : (
        /* Voice Call View (1-on-1 or Group) */
        <div
          className={`relative w-full ${
            isMultiParty ? 'max-w-md' : 'max-w-sm'
          } overflow-hidden rounded-2xl border border-[#333D34] bg-[#1B211C] p-6 text-center text-[#F5F0E5] shadow-2xl`}
        >
          <div className="mx-auto inline-flex items-center gap-1.5 rounded-full bg-[#303D32] px-3 py-1 text-[11px] font-medium text-[#A7C496]">
            {isMultiParty ? (
              <Users className="h-3.5 w-3.5" />
            ) : (
              <Phone className="h-3.5 w-3.5" />
            )}
            <span>
              {isMultiParty ? `Group Voice Call · ${totalInCall}` : 'Voice Call'}
            </span>
          </div>

          {isMultiParty ? (
            <>
              <h2 className="mt-3 font-serif-editorial text-lg font-semibold">
                {session.title}
              </h2>
              <p className="mt-0.5 text-xs text-[#A6A17F] tabular-nums">
                {statusLabel}
              </p>

              <div className="mt-5 grid max-h-60 grid-cols-2 gap-2.5 overflow-y-auto px-1">
                {remoteParticipants.map((rp) => (
                  <div
                    key={rp.peer.id}
                    className="flex flex-col items-center rounded-xl border border-white/10 bg-[#232A24] p-3"
                  >
                    <div className="relative flex h-14 w-14 items-center justify-center">
                      {rp.status === 'ringing' && (
                        <span className="absolute inset-0 animate-ping rounded-full bg-[#6E8462]/30" />
                      )}
                      <Avatar
                        name={rp.peer.full_name}
                        src={rp.peer.avatar_url}
                        size="lg"
                      />
                    </div>
                    <p className="mt-2 w-full truncate text-xs font-medium text-[#F5F0E5]">
                      {rp.peer.full_name}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-[10px] text-[#A6A17F]">
                      {rp.isMuted && <MicOff className="h-2.5 w-2.5" />}
                      <span>
                        {rp.status === 'ringing'
                          ? 'Ringing...'
                          : rp.status === 'connecting'
                            ? 'Connecting...'
                            : rp.isMuted
                              ? 'Muted'
                              : 'Connected'}
                      </span>
                    </p>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="relative mx-auto mt-6 flex h-24 w-24 items-center justify-center">
                {session.status === 'calling' && (
                  <span className="absolute inset-0 animate-ping rounded-full bg-[#6E8462]/30" />
                )}
                <Avatar
                  name={session.peer.full_name}
                  src={session.peer.avatar_url}
                  size="xl"
                />
              </div>

              <h2 className="mt-4 font-serif-editorial text-xl font-semibold">
                {session.peer.full_name}
              </h2>
              <p className="mt-1 text-xs text-[#A6A17F] tabular-nums">{statusLabel}</p>

              {primaryRemote?.isMuted && session.status === 'connected' && (
                <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#303D32] px-2.5 py-0.5 text-[11px] text-[#E9E2D0]/85">
                  <MicOff className="h-3 w-3" />
                  <span>{session.peer.full_name} is muted</span>
                </div>
              )}
            </>
          )}

          <div className="mt-7 flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={onToggleMute}
              title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={`flex h-12 w-12 items-center justify-center rounded-full transition-colors ${
                isMuted
                  ? 'bg-[#F5F0E5] text-[#1B211C]'
                  : 'bg-[#303D32] text-[#F5F0E5] hover:bg-[#3B4A3E]'
              }`}
            >
              {isMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={() => setAddOpen(true)}
              title="Add person to call"
              aria-label="Add person to call"
              className="flex h-12 w-12 items-center justify-center rounded-full bg-[#303D32] text-[#F5F0E5] hover:bg-[#3B4A3E] transition-colors"
            >
              <UserPlus className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => void onEnd()}
              title="End call"
              aria-label="End call"
              className="flex h-12 w-14 items-center justify-center rounded-full bg-[#B83B32] text-white hover:bg-[#A03129] transition-colors"
            >
              <PhoneOff className="h-5 w-5" />
            </button>
          </div>

          {addOpen && (
            <AddParticipantOverlay
              search={addSearch}
              onSearchChange={setAddSearch}
              users={invitableUsers}
              invitingId={invitingId}
              onClose={() => setAddOpen(false)}
              onInvite={async (u) => {
                setInvitingId(u.id);
                try {
                  await onAddParticipant(u);
                } finally {
                  setInvitingId(null);
                }
              }}
            />
          )}
        </div>
      )}
    </div>
  );
};

const AddParticipantOverlay: React.FC<{
  search: string;
  onSearchChange: (q: string) => void;
  users: CallPeer[];
  invitingId: string | null;
  onClose: () => void;
  onInvite: (user: CallPeer) => Promise<void>;
}> = ({ search, onSearchChange, users, invitingId, onClose, onInvite }) => (
  <div
    className="absolute inset-0 z-20 flex flex-col bg-[#141915]/95 p-4 text-left text-[#F5F0E5] backdrop-blur-sm"
    onClick={(e) => e.stopPropagation()}
  >
    <div className="flex items-center justify-between border-b border-white/10 pb-3">
      <div className="flex items-center gap-2">
        <UserPlus className="h-4 w-4 text-[#A7C496]" />
        <h3 className="font-serif-editorial text-base font-semibold">
          Add People to Call
        </h3>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close add participant menu"
        className="rounded-lg p-1.5 text-[#A6A17F] hover:bg-white/10 hover:text-white"
      >
        <X className="h-4 w-4" />
      </button>
    </div>

    <div className="relative mt-3">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A6A17F]" />
      <input
        type="search"
        value={search}
        onChange={(e) => onSearchChange(e.target.value)}
        placeholder="Search people from your chats..."
        className="w-full rounded-lg border border-white/15 bg-[#1B211C] py-2 pl-8 pr-3 text-xs text-[#F5F0E5] placeholder:text-[#A6A17F] focus:border-[#6E8462] focus:outline-none"
      />
    </div>

    <div className="mt-3 flex-1 overflow-y-auto divide-y divide-white/10">
      {users.length === 0 ? (
        <p className="py-8 text-center text-xs text-[#A6A17F]">
          No additional contacts available to add right now.
        </p>
      ) : (
        users.map((u) => (
          <div
            key={u.id}
            className="flex items-center justify-between gap-2.5 py-2.5"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <Avatar name={u.full_name} src={u.avatar_url} size="sm" />
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-[#F5F0E5]">
                  {u.full_name}
                </p>
                <p className="truncate text-[11px] text-[#A6A17F]">
                  @{u.username}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={invitingId === u.id}
              onClick={() => void onInvite(u)}
              className="shrink-0 rounded-full bg-[#6E8462] px-3 py-1 text-[11px] font-semibold text-[#F5F0E5] hover:bg-[#7E9671] disabled:opacity-50"
            >
              {invitingId === u.id ? 'Calling...' : 'Add'}
            </button>
          </div>
        ))
      )}
    </div>
  </div>
);
