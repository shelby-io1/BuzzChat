import React, { useEffect, useRef } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
} from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import type { ActiveCallSession, CameraFacingMode } from '../../hooks/useWebRTCCall';

interface CallModalProps {
  session: ActiveCallSession | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  isMuted: boolean;
  isCameraOff: boolean;
  facingMode: CameraFacingMode;
  flippingCamera: boolean;
  peerMuted: boolean;
  peerCameraOff: boolean;
  formattedDuration: string;
  onAccept: () => Promise<void>;
  onDecline: () => Promise<void>;
  onEnd: () => Promise<void>;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onFlipCamera: () => Promise<void>;
}

export const CallModal: React.FC<CallModalProps> = ({
  session,
  localStream,
  remoteStream,
  isMuted,
  isCameraOff,
  facingMode,
  flippingCamera,
  peerMuted,
  peerCameraOff,
  formattedDuration,
  onAccept,
  onDecline,
  onEnd,
  onToggleMute,
  onToggleCamera,
  onFlipCamera,
}) => {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
      void localVideoRef.current.play().catch(() => undefined);
    }
  }, [localStream, session?.status, isCameraOff, facingMode]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
      void remoteVideoRef.current.play().catch(() => undefined);
    }
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
      void remoteAudioRef.current.play().catch(() => undefined);
    }
  }, [remoteStream, session?.status, session?.callType]);

  if (!session) return null;

  const isIncoming = session.status === 'incoming';
  const isVideo = session.callType === 'video';
  const statusLabel =
    session.status === 'calling'
      ? 'Calling...'
      : session.status === 'incoming'
        ? isVideo
          ? 'Incoming video call'
          : 'Incoming voice call'
        : session.status === 'connecting'
          ? 'Connecting...'
          : formattedDuration;

  const hasRemoteVideo =
    isVideo &&
    session.status === 'connected' &&
    !peerCameraOff &&
    Boolean(remoteStream && remoteStream.getVideoTracks().length > 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${isVideo ? 'Video' : 'Voice'} call with ${session.peer.full_name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      {/* Hidden audio element ensures voice call audio plays reliably */}
      {!isVideo && <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />}

      {isIncoming ? (
        <div className="w-full max-w-sm rounded-2xl border border-[#333D34] bg-[#1B211C] p-7 text-center text-[#F5F0E5] shadow-2xl">
          <div className="mx-auto inline-flex items-center gap-1.5 rounded-full bg-[#303D32] px-3 py-1 text-[11px] font-medium text-[#A7C496]">
            {isVideo ? <Video className="h-3.5 w-3.5" /> : <Phone className="h-3.5 w-3.5" />}
            <span>{statusLabel}</span>
          </div>

          <div className="relative mx-auto mt-6 flex h-24 w-24 items-center justify-center">
            <span className="absolute inset-0 animate-ping rounded-full bg-[#6E8462]/30" />
            <Avatar
              name={session.peer.full_name}
              src={session.peer.avatar_url}
              size="xl"
            />
          </div>

          <h2 className="mt-4 font-serif-editorial text-xl font-semibold">
            {session.peer.full_name}
          </h2>
          <p className="mt-0.5 text-xs text-[#A6A17F]">@{session.peer.username}</p>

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
        <div className="relative flex h-[82vh] max-h-[680px] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#333D34] bg-[#141915] text-[#F5F0E5] shadow-2xl">
          {/* Remote Video Stream */}
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className={`h-full w-full object-cover ${hasRemoteVideo ? 'block' : 'hidden'}`}
          />

          {/* Remote Placeholder while Calling / Connecting / Camera Off */}
          {!hasRemoteVideo && (
            <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
              <div className="relative flex h-24 w-24 items-center justify-center">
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
              <p className="mt-1 text-xs text-[#A6A17F]">
                {peerCameraOff && session.status === 'connected'
                  ? 'Camera is off'
                  : statusLabel}
              </p>
            </div>
          )}

          {/* Top Bar */}
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/70 to-transparent px-5 py-4">
            <div className="min-w-0">
              <p className="truncate font-serif-editorial text-base font-semibold">
                {session.peer.full_name}
              </p>
              <div className="mt-0.5 flex items-center gap-2 text-xs text-[#E9E2D0]/85 tabular-nums">
                <span>{statusLabel}</span>
                {peerMuted && (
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
            <div className="absolute bottom-24 right-4 h-36 w-24 sm:h-44 sm:w-32 overflow-hidden rounded-xl border border-white/20 bg-[#1B211C] shadow-lg">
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
                  <span>Camera off</span>
                </div>
              )}
            </div>
          )}

          {/* Bottom Controls */}
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-4 bg-gradient-to-t from-black/80 to-transparent px-4 py-5">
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
              onClick={() => void onEnd()}
              title="End call"
              aria-label="End call"
              className="flex h-12 w-14 items-center justify-center rounded-full bg-[#B83B32] text-white hover:bg-[#A03129] transition-colors"
            >
              <PhoneOff className="h-5 w-5" />
            </button>
          </div>
        </div>
      ) : (
        /* Voice Call View */
        <div className="w-full max-w-sm rounded-2xl border border-[#333D34] bg-[#1B211C] p-7 text-center text-[#F5F0E5] shadow-2xl">
          <div className="mx-auto inline-flex items-center gap-1.5 rounded-full bg-[#303D32] px-3 py-1 text-[11px] font-medium text-[#A7C496]">
            <Phone className="h-3.5 w-3.5" />
            <span>Voice Call</span>
          </div>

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

          {peerMuted && session.status === 'connected' && (
            <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#303D32] px-2.5 py-0.5 text-[11px] text-[#E9E2D0]/85">
              <MicOff className="h-3 w-3" />
              <span>{session.peer.full_name} is muted</span>
            </div>
          )}

          <div className="mt-8 flex items-center justify-center gap-5">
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
              onClick={() => void onEnd()}
              title="End call"
              aria-label="End call"
              className="flex h-12 w-14 items-center justify-center rounded-full bg-[#B83B32] text-white hover:bg-[#A03129] transition-colors"
            >
              <PhoneOff className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
