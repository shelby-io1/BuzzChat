import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { Profile } from '../types/chat';

export type CallType = 'audio' | 'video';
export type CallStatus = 'idle' | 'calling' | 'incoming' | 'connecting' | 'connected';
export type CameraFacingMode = 'user' | 'environment';

export interface CallPeer {
  id: string;
  full_name: string;
  username: string;
  avatar_url: string | null;
}

export interface RemoteParticipant {
  peer: CallPeer;
  status: 'ringing' | 'connecting' | 'connected';
  stream: MediaStream | null;
  isMuted: boolean;
  isCameraOff: boolean;
}

export interface ActiveCallSession {
  callId: string;
  conversationId: string;
  callType: CallType;
  status: CallStatus;
  isGroupCall: boolean;
  title: string;
  peer: CallPeer;
  invitedPeers: CallPeer[];
  isCaller: boolean;
}

export interface CallLogEvent {
  conversationId: string;
  callType: CallType;
  outcome: 'completed' | 'missed' | 'declined';
  durationSeconds: number;
}

interface UseWebRTCCallOptions {
  currentUserId: string;
  currentProfile: Profile | null;
  onNotify: (message: string, variant?: 'info' | 'success' | 'error') => void;
  onLogCallEvent?: (event: CallLogEvent) => Promise<void> | void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

function formatDuration(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

async function subscribeChannel(channel: RealtimeChannel): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      reject(new Error('Call signaling connection timed out.'));
    }, 10000);

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        window.clearTimeout(timeout);
        resolve();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        window.clearTimeout(timeout);
        reject(new Error('Could not connect to call signaling channel.'));
      }
    });
  });
}

async function sendOneShotBroadcast(
  channelName: string,
  event: string,
  payload: Record<string, unknown>
): Promise<void> {
  if (!supabase) return;
  const ch = supabase.channel(channelName, {
    config: { broadcast: { self: false } },
  });
  try {
    await subscribeChannel(ch);
    await ch.send({ type: 'broadcast', event, payload });
  } finally {
    await supabase.removeChannel(ch);
  }
}

export function useWebRTCCall({
  currentUserId,
  currentProfile,
  onNotify,
  onLogCallEvent,
}: UseWebRTCCallOptions) {
  const [callSession, setCallSession] = useState<ActiveCallSession | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteParticipants, setRemoteParticipants] = useState<RemoteParticipant[]>([]);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [facingMode, setFacingMode] = useState<CameraFacingMode>('user');
  const [flippingCamera, setFlippingCamera] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const sessionRef = useRef<ActiveCallSession | null>(null);
  sessionRef.current = callSession;
  const participantsRef = useRef<RemoteParticipant[]>([]);
  participantsRef.current = remoteParticipants;
  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;
  const isCameraOffRef = useRef(isCameraOff);
  isCameraOffRef.current = isCameraOff;
  const currentProfileRef = useRef<Profile | null>(currentProfile);
  currentProfileRef.current = currentProfile;
  const elapsedRef = useRef<number>(0);
  elapsedRef.current = elapsedSeconds;

  // Multi-peer WebRTC maps (peerId -> resource)
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const videoSendersRef = useRef<Map<string, RTCRtpSender>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const peerRingTimersRef = useRef<Map<string, number>>(new Map());
  const roomChannelRef = useRef<RealtimeChannel | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const ringToneTimerRef = useRef<number | null>(null);
  const loggedCallIdsRef = useRef<Set<string>>(new Set());

  const myCallPeer = useCallback((): CallPeer => {
    const p = currentProfileRef.current;
    return {
      id: currentUserId,
      full_name: p?.full_name || 'BuzzChat User',
      username: p?.username || 'member',
      avatar_url: p?.avatar_url ?? null,
    };
  }, [currentUserId]);

  const emitCallLogOnce = useCallback(
    (callId: string, event: CallLogEvent) => {
      if (!onLogCallEvent || loggedCallIdsRef.current.has(callId)) return;
      loggedCallIdsRef.current.add(callId);
      void onLogCallEvent(event);
    },
    [onLogCallEvent]
  );

  const stopRingTone = useCallback(() => {
    if (ringToneTimerRef.current !== null) {
      window.clearInterval(ringToneTimerRef.current);
      ringToneTimerRef.current = null;
    }
  }, []);

  const startRingTone = useCallback(
    (kind: 'outgoing' | 'incoming') => {
      stopRingTone();
      const playPulse = () => {
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext })
              .webkitAudioContext;
          if (!AudioCtx) return;
          const ctx = new AudioCtx();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          if (kind === 'incoming') {
            osc.frequency.setValueAtTime(523.25, ctx.currentTime);
            osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.14);
            gain.gain.setValueAtTime(0.045, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.36);
            window.setTimeout(() => void ctx.close(), 450);
          } else {
            osc.frequency.setValueAtTime(440, ctx.currentTime);
            gain.gain.setValueAtTime(0.03, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.46);
            window.setTimeout(() => void ctx.close(), 550);
          }
        } catch {
          // Ignore autoplay restriction before gesture
        }
      };

      playPulse();
      ringToneTimerRef.current = window.setInterval(
        playPulse,
        kind === 'incoming' ? 2200 : 3000
      );
    },
    [stopRingTone]
  );

  const clearPeerTimer = useCallback((peerId: string) => {
    const timer = peerRingTimersRef.current.get(peerId);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      peerRingTimersRef.current.delete(peerId);
    }
  }, []);

  const closePeerConnection = useCallback(
    (peerId: string) => {
      clearPeerTimer(peerId);
      const pc = pcsRef.current.get(peerId);
      if (pc) {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.close();
        pcsRef.current.delete(peerId);
      }
      videoSendersRef.current.delete(peerId);
      pendingIceRef.current.delete(peerId);
    },
    [clearPeerTimer]
  );

  const cleanupCall = useCallback(() => {
    stopRingTone();
    peerRingTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    peerRingTimersRef.current.clear();

    pcsRef.current.forEach((pc) => {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
    });
    pcsRef.current.clear();
    videoSendersRef.current.clear();
    pendingIceRef.current.clear();

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
    if (roomChannelRef.current && supabase) {
      void supabase.removeChannel(roomChannelRef.current);
      roomChannelRef.current = null;
    }

    setLocalStream(null);
    setRemoteParticipants([]);
    setCallSession(null);
    setIsMuted(false);
    setIsCameraOff(false);
    setFacingMode('user');
    setFlippingCamera(false);
    setElapsedSeconds(0);
  }, [stopRingTone]);

  // Call duration timer while connected
  useEffect(() => {
    if (callSession?.status !== 'connected') return;
    setElapsedSeconds(0);
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [callSession?.status, callSession?.callId]);

  const upsertParticipant = useCallback(
    (peer: CallPeer, patch: Partial<Omit<RemoteParticipant, 'peer'>>) => {
      setRemoteParticipants((prev) => {
        const idx = prev.findIndex((p) => p.peer.id === peer.id);
        if (idx === -1) {
          return [
            ...prev,
            {
              peer,
              status: patch.status ?? 'connecting',
              stream: patch.stream ?? null,
              isMuted: patch.isMuted ?? false,
              isCameraOff: patch.isCameraOff ?? false,
            },
          ];
        }
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          peer: { ...next[idx].peer, ...peer },
          ...patch,
        };
        return next;
      });
    },
    []
  );

  const removeParticipantAndMaybeEnd = useCallback(
    (peerId: string, reasonMessage?: string, outcomeIfEnded?: 'completed' | 'missed' | 'declined') => {
      closePeerConnection(peerId);
      const remaining = participantsRef.current.filter((p) => p.peer.id !== peerId);
      setRemoteParticipants(remaining);

      const current = sessionRef.current;
      if (!current) return;

      if (remaining.length === 0) {
        const duration = elapsedRef.current;
        if (current.isCaller) {
          emitCallLogOnce(current.callId, {
            conversationId: current.conversationId,
            callType: current.callType,
            outcome: duration > 0 ? 'completed' : outcomeIfEnded ?? 'missed',
            durationSeconds: duration,
          });
        }
        cleanupCall();
        onNotify(
          reasonMessage ||
            (duration > 0 ? `Call ended · ${formatDuration(duration)}` : 'Call ended.'),
          'info'
        );
      } else if (reasonMessage) {
        onNotify(reasonMessage, 'info');
      }
    },
    [closePeerConnection, cleanupCall, emitCallLogOnce, onNotify]
  );

  const flushPendingIce = useCallback(async (peerId: string) => {
    const pc = pcsRef.current.get(peerId);
    if (!pc || !pc.remoteDescription) return;
    const queued = pendingIceRef.current.get(peerId);
    if (!queued || queued.length === 0) return;
    pendingIceRef.current.set(peerId, []);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.error('Failed to add queued ICE candidate:', err);
      }
    }
  }, []);

  const createPeerConnectionFor = useCallback(
    (peer: CallPeer, stream: MediaStream, roomChannel: RealtimeChannel) => {
      // Close any prior connection for this peer before creating a new one
      closePeerConnection(peer.id);

      const pc = new RTCPeerConnection(RTC_CONFIG);
      const inbound = new MediaStream();

      upsertParticipant(peer, { status: 'connecting' });

      stream.getTracks().forEach((track) => {
        const sender = pc.addTrack(track, stream);
        if (track.kind === 'video') {
          videoSendersRef.current.set(peer.id, sender);
        }
      });

      pc.ontrack = (event) => {
        if (event.streams && event.streams[0]) {
          event.streams[0].getTracks().forEach((t) => {
            if (!inbound.getTracks().some((existing) => existing.id === t.id)) {
              inbound.addTrack(t);
            }
          });
        } else {
          inbound.addTrack(event.track);
        }
        upsertParticipant(peer, {
          stream: new MediaStream(inbound.getTracks()),
        });
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void roomChannel.send({
            type: 'broadcast',
            event: 'webrtc-ice',
            payload: {
              senderId: currentUserId,
              targetId: peer.id,
              candidate: event.candidate.toJSON(),
            },
          });
        }
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === 'connected') {
          clearPeerTimer(peer.id);
          stopRingTone();
          upsertParticipant(peer, { status: 'connected' });
          setCallSession((prev) =>
            prev ? { ...prev, status: 'connected' } : prev
          );
        } else if (state === 'failed' || state === 'closed') {
          // Only tear down if this PC is still the active one for this peer
          if (pcsRef.current.get(peer.id) === pc) {
            removeParticipantAndMaybeEnd(
              peer.id,
              participantsRef.current.length > 1
                ? `${peer.full_name} disconnected.`
                : undefined
            );
          }
        }
      };

      pcsRef.current.set(peer.id, pc);
      return pc;
    },
    [
      currentUserId,
      closePeerConnection,
      upsertParticipant,
      clearPeerTimer,
      stopRingTone,
      removeParticipantAndMaybeEnd,
    ]
  );

  const attachRoomListeners = useCallback(
    (roomChannel: RealtimeChannel) => {
      roomChannel
        // A peer accepted and joined the call room -> existing members send them an offer
        .on('broadcast', { event: 'room-join' }, async ({ payload }) => {
          const senderId = payload?.senderId as string | undefined;
          const peer = payload?.peer as CallPeer | undefined;
          if (!senderId || senderId === currentUserId || !peer) return;

          clearPeerTimer(senderId);
          stopRingTone();

          const stream = localStreamRef.current;
          if (!stream) return;

          setCallSession((prev) => {
            if (!prev) return prev;
            const nextStatus = prev.status === 'calling' ? 'connecting' : prev.status;
            const moreThanOne =
              prev.isGroupCall ||
              participantsRef.current.some((p) => p.peer.id !== senderId);
            return { ...prev, status: nextStatus, isGroupCall: moreThanOne };
          });

          upsertParticipant(peer, {
            status: 'connecting',
            isMuted: Boolean(payload?.muted),
            isCameraOff: Boolean(payload?.cameraOff),
          });

          try {
            const pc = createPeerConnectionFor(peer, stream, roomChannel);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            await roomChannel.send({
              type: 'broadcast',
              event: 'webrtc-offer',
              payload: {
                senderId: currentUserId,
                targetId: senderId,
                peer: myCallPeer(),
                sdp: offer,
                muted: isMutedRef.current,
                cameraOff: isCameraOffRef.current,
              },
            });
          } catch (err) {
            console.error('Failed to create WebRTC offer for peer:', err);
          }
        })
        .on('broadcast', { event: 'webrtc-offer' }, async ({ payload }) => {
          const senderId = payload?.senderId as string | undefined;
          const targetId = payload?.targetId as string | undefined;
          const peer = payload?.peer as CallPeer | undefined;
          if (!senderId || senderId === currentUserId) return;
          if (targetId && targetId !== currentUserId) return;
          if (!payload?.sdp) return;

          const stream = localStreamRef.current;
          if (!stream) return;

          const resolvedPeer: CallPeer = peer ?? {
            id: senderId,
            full_name: sessionRef.current?.peer.full_name || 'Participant',
            username: sessionRef.current?.peer.username || 'member',
            avatar_url: sessionRef.current?.peer.avatar_url ?? null,
          };

          upsertParticipant(resolvedPeer, {
            status: 'connecting',
            isMuted: Boolean(payload?.muted),
            isCameraOff: Boolean(payload?.cameraOff),
          });

          try {
            const pc = createPeerConnectionFor(resolvedPeer, stream, roomChannel);
            await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            await flushPendingIce(senderId);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await roomChannel.send({
              type: 'broadcast',
              event: 'webrtc-answer',
              payload: {
                senderId: currentUserId,
                targetId: senderId,
                peer: myCallPeer(),
                sdp: answer,
              },
            });
          } catch (err) {
            console.error('Failed to handle WebRTC offer:', err);
          }
        })
        .on('broadcast', { event: 'webrtc-answer' }, async ({ payload }) => {
          const senderId = payload?.senderId as string | undefined;
          const targetId = payload?.targetId as string | undefined;
          if (!senderId || senderId === currentUserId) return;
          if (targetId && targetId !== currentUserId) return;
          if (!payload?.sdp) return;

          const pc = pcsRef.current.get(senderId);
          if (!pc) return;
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            await flushPendingIce(senderId);
          } catch (err) {
            console.error('Failed to handle WebRTC answer:', err);
          }
        })
        .on('broadcast', { event: 'webrtc-ice' }, async ({ payload }) => {
          const senderId = payload?.senderId as string | undefined;
          const targetId = payload?.targetId as string | undefined;
          if (!senderId || senderId === currentUserId || !payload?.candidate) return;
          if (targetId && targetId !== currentUserId) return;

          const pc = pcsRef.current.get(senderId);
          if (!pc || !pc.remoteDescription) {
            const existing = pendingIceRef.current.get(senderId) ?? [];
            existing.push(payload.candidate as RTCIceCandidateInit);
            pendingIceRef.current.set(senderId, existing);
            return;
          }
          try {
            await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
          } catch (err) {
            console.error('Failed to add ICE candidate:', err);
          }
        })
        .on('broadcast', { event: 'media-state' }, ({ payload }) => {
          const senderId = payload?.senderId as string | undefined;
          if (!senderId || senderId === currentUserId) return;
          setRemoteParticipants((prev) =>
            prev.map((p) => {
              if (p.peer.id !== senderId) return p;
              return {
                ...p,
                ...(typeof payload?.muted === 'boolean' ? { isMuted: payload.muted } : {}),
                ...(typeof payload?.cameraOff === 'boolean'
                  ? { isCameraOff: payload.cameraOff }
                  : {}),
              };
            })
          );
        })
        .on('broadcast', { event: 'participant-invited' }, ({ payload }) => {
          const invitedPeer = payload?.peer as CallPeer | undefined;
          if (!invitedPeer || invitedPeer.id === currentUserId) return;
          setCallSession((prev) => (prev ? { ...prev, isGroupCall: true } : prev));
          setRemoteParticipants((prev) => {
            if (prev.some((p) => p.peer.id === invitedPeer.id)) return prev;
            return [
              ...prev,
              {
                peer: invitedPeer,
                status: 'ringing',
                stream: null,
                isMuted: false,
                isCameraOff: sessionRef.current?.callType !== 'video',
              },
            ];
          });
        })
        .on('broadcast', { event: 'call-decline' }, ({ payload }) => {
          const senderId = payload?.senderId as string | undefined;
          if (!senderId || senderId === currentUserId) return;
          const existing = participantsRef.current.find((p) => p.peer.id === senderId);
          const peerName = existing?.peer.full_name || 'User';
          removeParticipantAndMaybeEnd(
            senderId,
            `${peerName} declined the call.`,
            'declined'
          );
        })
        .on('broadcast', { event: 'call-busy' }, ({ payload }) => {
          const senderId = payload?.senderId as string | undefined;
          if (!senderId || senderId === currentUserId) return;
          const existing = participantsRef.current.find((p) => p.peer.id === senderId);
          const peerName = existing?.peer.full_name || 'User';
          removeParticipantAndMaybeEnd(
            senderId,
            `${peerName} is on another call.`,
            'missed'
          );
        })
        .on('broadcast', { event: 'call-leave' }, ({ payload }) => {
          const senderId = payload?.senderId as string | undefined;
          if (!senderId || senderId === currentUserId) return;
          const existing = participantsRef.current.find((p) => p.peer.id === senderId);
          const peerName = existing?.peer.full_name || 'Participant';
          removeParticipantAndMaybeEnd(
            senderId,
            participantsRef.current.length > 1
              ? `${peerName} left the call.`
              : undefined,
            elapsedRef.current > 0 ? 'completed' : 'missed'
          );
        })
        // Backward compatibility with legacy 1-on-1 call-end
        .on('broadcast', { event: 'call-end' }, ({ payload }) => {
          const senderId = payload?.senderId as string | undefined;
          if (!senderId || senderId === currentUserId) return;
          const existing = participantsRef.current.find((p) => p.peer.id === senderId);
          const peerName = existing?.peer.full_name || 'Participant';
          removeParticipantAndMaybeEnd(
            senderId,
            participantsRef.current.length > 1
              ? `${peerName} left the call.`
              : undefined,
            elapsedRef.current > 0 ? 'completed' : 'missed'
          );
        });
    },
    [
      currentUserId,
      clearPeerTimer,
      stopRingTone,
      upsertParticipant,
      createPeerConnectionFor,
      myCallPeer,
      flushPendingIce,
      removeParticipantAndMaybeEnd,
    ]
  );

  // Personal Call Inbox Channel (receives incoming 1-on-1 & group call invites)
  useEffect(() => {
    const client = supabase;
    if (!client || !currentUserId) return;

    const inbox = client.channel(`buzzchat_calls_${currentUserId}`, {
      config: { broadcast: { self: false } },
    });

    inbox
      .on('broadcast', { event: 'call-invite' }, ({ payload }) => {
        if (!payload?.callId || !payload?.caller || payload.caller.id === currentUserId) {
          return;
        }
        if (sessionRef.current) {
          void sendOneShotBroadcast(`buzzchat_call_room_${payload.callId}`, 'call-busy', {
            senderId: currentUserId,
          });
          return;
        }

        const caller = payload.caller as CallPeer;
        const isGroupCall = Boolean(payload.isGroupCall);
        const title =
          typeof payload.title === 'string' && payload.title.trim()
            ? payload.title.trim()
            : caller.full_name;

        const incoming: ActiveCallSession = {
          callId: payload.callId as string,
          conversationId: payload.conversationId as string,
          callType: payload.callType === 'video' ? 'video' : 'audio',
          status: 'incoming',
          isGroupCall,
          title,
          peer: caller,
          invitedPeers: [caller],
          isCaller: false,
        };
        setCallSession(incoming);
        startRingTone('incoming');
      })
      .on('broadcast', { event: 'call-cancel' }, ({ payload }) => {
        if (
          sessionRef.current?.callId &&
          payload?.callId === sessionRef.current.callId &&
          sessionRef.current.status === 'incoming'
        ) {
          const label = sessionRef.current.title || sessionRef.current.peer.full_name;
          cleanupCall();
          onNotify(`Missed call from ${label}.`, 'info');
        }
      })
      .subscribe();

    return () => {
      void client.removeChannel(inbox);
    };
  }, [currentUserId, startRingTone, cleanupCall, onNotify]);

  useEffect(() => {
    return () => {
      cleanupCall();
    };
  }, [cleanupCall]);

  const requestMediaStream = async (callType: CallType): Promise<MediaStream> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        'Voice and video calls require a secure HTTPS connection with microphone/camera access.'
      );
    }
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: true,
        video:
          callType === 'video'
            ? {
                width: { ideal: 1280 },
                height: { ideal: 720 },
                facingMode: 'user',
              }
            : false,
      });
    } catch {
      throw new Error(
        callType === 'video'
          ? 'Camera or microphone permission was denied. Please allow access to place a video call.'
          : 'Microphone permission was denied. Please allow microphone access to place a voice call.'
      );
    }
  };

  const schedulePeerRingTimeout = useCallback(
    (callId: string, peer: CallPeer) => {
      clearPeerTimer(peer.id);
      const timerId = window.setTimeout(() => {
        if (sessionRef.current?.callId !== callId) return;
        const target = participantsRef.current.find((p) => p.peer.id === peer.id);
        if (!target || target.status !== 'ringing') return;

        void sendOneShotBroadcast(`buzzchat_calls_${peer.id}`, 'call-cancel', {
          callId,
          senderId: currentUserId,
        });

        removeParticipantAndMaybeEnd(
          peer.id,
          `${peer.full_name} did not answer.`,
          'missed'
        );
      }, 35000);
      peerRingTimersRef.current.set(peer.id, timerId);
    },
    [clearPeerTimer, currentUserId, removeParticipantAndMaybeEnd]
  );

  const startCall = useCallback(
    async (params: {
      conversationId: string;
      callType: CallType;
      peer?: CallPeer;
      peers?: CallPeer[];
      isGroupCall?: boolean;
      title?: string;
    }) => {
      if (!supabase || !currentUserId || !currentProfile) return;
      if (sessionRef.current) {
        onNotify('You are already in a call.', 'info');
        return;
      }

      const rawPeers = params.peers?.length
        ? params.peers
        : params.peer
          ? [params.peer]
          : [];
      const uniquePeers = Array.from(
        new Map(
          rawPeers
            .filter((p) => p.id !== currentUserId)
            .map((p) => [p.id, p])
        ).values()
      );

      if (uniquePeers.length === 0) {
        onNotify('No other participants available to call.', 'info');
        return;
      }

      const isGroupCall = Boolean(params.isGroupCall || uniquePeers.length > 1);
      const primaryPeer = uniquePeers[0];
      const title =
        params.title?.trim() ||
        (isGroupCall
          ? uniquePeers.map((p) => p.full_name.split(' ')[0]).join(', ')
          : primaryPeer.full_name);

      const callId = crypto.randomUUID();
      try {
        const stream = await requestMediaStream(params.callType);
        localStreamRef.current = stream;
        setLocalStream(stream);
        setIsMuted(false);
        setIsCameraOff(params.callType !== 'video');

        const roomChannel = supabase.channel(`buzzchat_call_room_${callId}`, {
          config: { broadcast: { self: false } },
        });
        attachRoomListeners(roomChannel);
        await subscribeChannel(roomChannel);
        roomChannelRef.current = roomChannel;

        setRemoteParticipants(
          uniquePeers.map((p) => ({
            peer: p,
            status: 'ringing',
            stream: null,
            isMuted: false,
            isCameraOff: params.callType !== 'video',
          }))
        );

        setCallSession({
          callId,
          conversationId: params.conversationId,
          callType: params.callType,
          status: 'calling',
          isGroupCall,
          title,
          peer: primaryPeer,
          invitedPeers: uniquePeers,
          isCaller: true,
        });
        startRingTone('outgoing');

        const callerInfo = myCallPeer();
        await Promise.all(
          uniquePeers.map((targetPeer) =>
            sendOneShotBroadcast(`buzzchat_calls_${targetPeer.id}`, 'call-invite', {
              callId,
              conversationId: params.conversationId,
              callType: params.callType,
              isGroupCall,
              title,
              caller: callerInfo,
            })
          )
        );

        uniquePeers.forEach((targetPeer) => {
          schedulePeerRingTimeout(callId, targetPeer);
        });
      } catch (err: unknown) {
        cleanupCall();
        onNotify(
          err instanceof Error ? err.message : 'Unable to start call.',
          'error'
        );
      }
    },
    [
      currentUserId,
      currentProfile,
      attachRoomListeners,
      startRingTone,
      myCallPeer,
      schedulePeerRingTimeout,
      cleanupCall,
      onNotify,
    ]
  );

  const addParticipantToCall = useCallback(
    async (peer: CallPeer) => {
      const current = sessionRef.current;
      const roomChannel = roomChannelRef.current;
      if (!current || !roomChannel || peer.id === currentUserId) return;

      if (participantsRef.current.some((p) => p.peer.id === peer.id)) {
        onNotify(`${peer.full_name} is already in this call.`, 'info');
        return;
      }

      const nextTitle = current.isGroupCall
        ? current.title
        : `${current.peer.full_name.split(' ')[0]}, ${peer.full_name.split(' ')[0]}`;

      setCallSession((prev) =>
        prev
          ? {
              ...prev,
              isGroupCall: true,
              title: nextTitle,
              invitedPeers: [...prev.invitedPeers, peer],
            }
          : prev
      );

      setRemoteParticipants((prev) => [
        ...prev,
        {
          peer,
          status: 'ringing',
          stream: null,
          isMuted: false,
          isCameraOff: current.callType !== 'video',
        },
      ]);

      try {
        await roomChannel.send({
          type: 'broadcast',
          event: 'participant-invited',
          payload: { senderId: currentUserId, peer },
        });

        await sendOneShotBroadcast(`buzzchat_calls_${peer.id}`, 'call-invite', {
          callId: current.callId,
          conversationId: current.conversationId,
          callType: current.callType,
          isGroupCall: true,
          title: nextTitle,
          caller: myCallPeer(),
        });

        schedulePeerRingTimeout(current.callId, peer);
        onNotify(`Calling ${peer.full_name}...`, 'info');
      } catch (err: unknown) {
        removeParticipantAndMaybeEnd(peer.id);
        onNotify(
          err instanceof Error ? err.message : `Could not invite ${peer.full_name}.`,
          'error'
        );
      }
    },
    [
      currentUserId,
      myCallPeer,
      schedulePeerRingTimeout,
      removeParticipantAndMaybeEnd,
      onNotify,
    ]
  );

  const acceptIncomingCall = useCallback(async () => {
    const current = sessionRef.current;
    if (!supabase || !current || current.status !== 'incoming') return;

    stopRingTone();
    setCallSession({ ...current, status: 'connecting' });
    setRemoteParticipants([
      {
        peer: current.peer,
        status: 'connecting',
        stream: null,
        isMuted: false,
        isCameraOff: current.callType !== 'video',
      },
    ]);

    try {
      const stream = await requestMediaStream(current.callType);
      localStreamRef.current = stream;
      setLocalStream(stream);
      setIsMuted(false);
      setIsCameraOff(current.callType !== 'video');

      const roomChannel = supabase.channel(`buzzchat_call_room_${current.callId}`, {
        config: { broadcast: { self: false } },
      });
      attachRoomListeners(roomChannel);
      await subscribeChannel(roomChannel);
      roomChannelRef.current = roomChannel;

      await roomChannel.send({
        type: 'broadcast',
        event: 'room-join',
        payload: {
          senderId: currentUserId,
          peer: myCallPeer(),
          muted: false,
          cameraOff: current.callType !== 'video',
        },
      });
    } catch (err: unknown) {
      void sendOneShotBroadcast(`buzzchat_call_room_${current.callId}`, 'call-decline', {
        senderId: currentUserId,
      });
      cleanupCall();
      onNotify(
        err instanceof Error ? err.message : 'Unable to accept call.',
        'error'
      );
    }
  }, [currentUserId, stopRingTone, attachRoomListeners, myCallPeer, cleanupCall, onNotify]);

  const declineIncomingCall = useCallback(async () => {
    const current = sessionRef.current;
    if (!current) return;
    cleanupCall();
    await sendOneShotBroadcast(`buzzchat_call_room_${current.callId}`, 'call-decline', {
      senderId: currentUserId,
    });
  }, [currentUserId, cleanupCall]);

  const endCall = useCallback(async () => {
    const current = sessionRef.current;
    if (!current) return;
    const duration = elapsedRef.current;
    const roomChannel = roomChannelRef.current;
    const ringingPeers = participantsRef.current.filter((p) => p.status === 'ringing');

    // Cancel any still-ringing invites
    if (ringingPeers.length > 0) {
      await Promise.all(
        ringingPeers.map((rp) =>
          sendOneShotBroadcast(`buzzchat_calls_${rp.peer.id}`, 'call-cancel', {
            callId: current.callId,
            senderId: currentUserId,
          })
        )
      );
    }

    if (current.isCaller || duration > 0) {
      emitCallLogOnce(current.callId, {
        conversationId: current.conversationId,
        callType: current.callType,
        outcome: duration > 0 ? 'completed' : 'missed',
        durationSeconds: duration,
      });
    }

    if (roomChannel) {
      await roomChannel.send({
        type: 'broadcast',
        event: 'call-leave',
        payload: { senderId: currentUserId },
      });
    }

    cleanupCall();
    if (duration > 0) {
      onNotify(`Call ended · ${formatDuration(duration)}`, 'info');
    }
  }, [currentUserId, cleanupCall, onNotify, emitCallLogOnce]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !isMuted;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
    if (roomChannelRef.current) {
      void roomChannelRef.current.send({
        type: 'broadcast',
        event: 'media-state',
        payload: { senderId: currentUserId, muted: nextMuted },
      });
    }
  }, [isMuted, currentUserId]);

  const toggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const videoTracks = stream.getVideoTracks();
    if (videoTracks.length === 0) return;
    const nextCameraOff = !isCameraOff;
    videoTracks.forEach((track) => {
      track.enabled = !nextCameraOff;
    });
    setIsCameraOff(nextCameraOff);
    if (roomChannelRef.current) {
      void roomChannelRef.current.send({
        type: 'broadcast',
        event: 'media-state',
        payload: { senderId: currentUserId, cameraOff: nextCameraOff },
      });
    }
  }, [isCameraOff, currentUserId]);

  const flipCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    const current = sessionRef.current;
    if (!stream || !current || current.callType !== 'video' || flippingCamera) return;
    if (!navigator.mediaDevices?.getUserMedia) return;

    setFlippingCamera(true);
    const prevFacing = facingMode;
    const nextFacing: CameraFacingMode = prevFacing === 'user' ? 'environment' : 'user';
    const currentVideoTrack = stream.getVideoTracks()[0];
    const currentDeviceId = currentVideoTrack?.getSettings?.().deviceId;
    const audioTracks = stream.getAudioTracks();

    let alternateDeviceIds: string[] = [];
    try {
      const devices = (await navigator.mediaDevices.enumerateDevices()).filter(
        (d) => d.kind === 'videoinput' && d.deviceId && d.deviceId !== currentDeviceId
      );
      if (devices.length > 0) {
        const targetRegex =
          nextFacing === 'environment'
            ? /back|rear|environment/i
            : /front|user|facetime|selfie/i;
        const preferred = devices.filter((d) => targetRegex.test(d.label));
        const others = devices.filter((d) => !targetRegex.test(d.label));
        alternateDeviceIds = [...preferred, ...others].map((d) => d.deviceId);
      }
    } catch {
      // Ignore enumerateDevices errors
    }

    // Collect all active RTCRtpSenders for video across every connected peer
    const activeVideoSenders: Array<{ peerId: string; sender: RTCRtpSender }> = [];
    pcsRef.current.forEach((pc, peerId) => {
      const sender =
        videoSendersRef.current.get(peerId) ??
        pc.getSenders().find((s) => s.track?.kind === 'video') ??
        pc
          .getTransceivers()
          .find(
            (t) =>
              t.receiver.track?.kind === 'video' || t.sender.track?.kind === 'video'
          )?.sender ??
        null;
      if (sender) {
        activeVideoSenders.push({ peerId, sender });
      }
    });

    try {
      // Android Camera2 HAL release sequence
      await Promise.all(
        activeVideoSenders.map(({ sender }) =>
          sender.replaceTrack(null).catch(() => undefined)
        )
      );
      if (currentVideoTrack) {
        stream.removeTrack(currentVideoTrack);
        currentVideoTrack.stop();
      }
      const audioOnlyStream = new MediaStream(audioTracks);
      localStreamRef.current = audioOnlyStream;
      setLocalStream(audioOnlyStream);

      const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
      await wait(250);

      const acquireTrack = async (
        constraints: MediaTrackConstraints | true
      ): Promise<MediaStream | null> => {
        try {
          return await navigator.mediaDevices.getUserMedia({
            video: constraints,
            audio: false,
          });
        } catch {
          return null;
        }
      };

      let newVideoStream = await acquireTrack({ facingMode: { exact: nextFacing } });
      if (!newVideoStream) {
        await wait(250);
        newVideoStream = await acquireTrack({ facingMode: { exact: nextFacing } });
      }

      if (!newVideoStream && alternateDeviceIds.length > 0) {
        for (const deviceId of alternateDeviceIds) {
          newVideoStream = await acquireTrack({ deviceId: { exact: deviceId } });
          if (newVideoStream) break;
        }
      }

      if (!newVideoStream) {
        newVideoStream = await acquireTrack({ facingMode: nextFacing });
      }

      let resolvedFacing: CameraFacingMode = nextFacing;

      if (!newVideoStream) {
        await wait(150);
        newVideoStream =
          (await acquireTrack({ facingMode: prevFacing })) ??
          (await acquireTrack(true));
        resolvedFacing = prevFacing;
        onNotify('Only one camera is available on this device.', 'info');
      }

      const newTrack = newVideoStream?.getVideoTracks()[0];
      if (!newTrack) {
        throw new Error('Could not restart camera. Please toggle camera off and on.');
      }

      const detectedFacing = newTrack.getSettings?.().facingMode;
      if (detectedFacing === 'user' || detectedFacing === 'environment') {
        resolvedFacing = detectedFacing;
      }

      await Promise.all(
        activeVideoSenders.map(async ({ peerId, sender }) => {
          await sender.replaceTrack(newTrack);
          videoSendersRef.current.set(peerId, sender);
        })
      );

      const updatedStream = new MediaStream([...audioTracks, newTrack]);
      localStreamRef.current = updatedStream;
      setLocalStream(updatedStream);
      setFacingMode(resolvedFacing);
      setIsCameraOff(false);
      if (roomChannelRef.current) {
        void roomChannelRef.current.send({
          type: 'broadcast',
          event: 'media-state',
          payload: { senderId: currentUserId, cameraOff: false },
        });
      }
    } catch (err: unknown) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to switch camera.',
        'error'
      );
    } finally {
      setFlippingCamera(false);
    }
  }, [facingMode, flippingCamera, currentUserId, onNotify]);

  return {
    callSession,
    localStream,
    remoteParticipants,
    isMuted,
    isCameraOff,
    facingMode,
    flippingCamera,
    formattedDuration: formatDuration(elapsedSeconds),
    startCall,
    addParticipantToCall,
    acceptIncomingCall,
    declineIncomingCall,
    endCall,
    toggleMute,
    toggleCamera,
    flipCamera,
  };
}
