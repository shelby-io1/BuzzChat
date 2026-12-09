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

export interface ActiveCallSession {
  callId: string;
  conversationId: string;
  callType: CallType;
  status: CallStatus;
  peer: CallPeer;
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
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [facingMode, setFacingMode] = useState<CameraFacingMode>('user');
  const [flippingCamera, setFlippingCamera] = useState(false);
  const [peerMuted, setPeerMuted] = useState(false);
  const [peerCameraOff, setPeerCameraOff] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const sessionRef = useRef<ActiveCallSession | null>(null);
  sessionRef.current = callSession;

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const videoSenderRef = useRef<RTCRtpSender | null>(null);
  const roomChannelRef = useRef<RealtimeChannel | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const ringTimeoutRef = useRef<number | null>(null);
  const ringToneTimerRef = useRef<number | null>(null);
  const elapsedRef = useRef<number>(0);
  elapsedRef.current = elapsedSeconds;
  const loggedCallIdsRef = useRef<Set<string>>(new Set());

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

  const cleanupCall = useCallback(() => {
    stopRingTone();
    if (ringTimeoutRef.current !== null) {
      window.clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    videoSenderRef.current = null;
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
    if (roomChannelRef.current && supabase) {
      void supabase.removeChannel(roomChannelRef.current);
      roomChannelRef.current = null;
    }
    pendingIceRef.current = [];
    setLocalStream(null);
    setRemoteStream(null);
    setCallSession(null);
    setIsMuted(false);
    setIsCameraOff(false);
    setFacingMode('user');
    setFlippingCamera(false);
    setPeerMuted(false);
    setPeerCameraOff(false);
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

  const flushPendingIce = useCallback(async () => {
    const pc = pcRef.current;
    if (!pc || !pc.remoteDescription) return;
    const queued = pendingIceRef.current.splice(0);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.error('Failed to add queued ICE candidate:', err);
      }
    }
  }, []);

  const createPeerConnection = useCallback(
    (stream: MediaStream, roomChannel: RealtimeChannel) => {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      const inbound = new MediaStream();
      setRemoteStream(inbound);

      stream.getTracks().forEach((track) => {
        const sender = pc.addTrack(track, stream);
        if (track.kind === 'video') {
          videoSenderRef.current = sender;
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
        // Trigger React update with fresh MediaStream wrapper reference
        setRemoteStream(new MediaStream(inbound.getTracks()));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void roomChannel.send({
            type: 'broadcast',
            event: 'webrtc-ice',
            payload: {
              senderId: currentUserId,
              candidate: event.candidate.toJSON(),
            },
          });
        }
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === 'connected') {
          stopRingTone();
          if (ringTimeoutRef.current !== null) {
            window.clearTimeout(ringTimeoutRef.current);
            ringTimeoutRef.current = null;
          }
          setCallSession((prev) =>
            prev ? { ...prev, status: 'connected' } : prev
          );
        } else if (state === 'failed' || state === 'disconnected' || state === 'closed') {
          const current = sessionRef.current;
          if (current) {
            const duration = elapsedRef.current;
            if (current.isCaller && duration > 0) {
              emitCallLogOnce(current.callId, {
                conversationId: current.conversationId,
                callType: current.callType,
                outcome: 'completed',
                durationSeconds: duration,
              });
            }
            cleanupCall();
            onNotify(
              duration > 0
                ? `Call ended · ${formatDuration(duration)}`
                : 'Call disconnected.',
              'info'
            );
          }
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [currentUserId, stopRingTone, cleanupCall, onNotify, emitCallLogOnce]
  );

  const attachRoomListeners = useCallback(
    (roomChannel: RealtimeChannel, isCaller: boolean) => {
      roomChannel
        .on('broadcast', { event: 'call-accept' }, async ({ payload }) => {
          if (!isCaller || payload?.senderId === currentUserId) return;
          stopRingTone();
          if (ringTimeoutRef.current !== null) {
            window.clearTimeout(ringTimeoutRef.current);
            ringTimeoutRef.current = null;
          }
          setCallSession((prev) =>
            prev ? { ...prev, status: 'connecting' } : prev
          );

          try {
            const stream = localStreamRef.current;
            if (!stream) return;
            const pc = createPeerConnection(stream, roomChannel);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            await roomChannel.send({
              type: 'broadcast',
              event: 'webrtc-offer',
              payload: { senderId: currentUserId, sdp: offer },
            });
          } catch (err) {
            console.error('Failed to create WebRTC offer:', err);
            cleanupCall();
            onNotify('Could not establish call connection.', 'error');
          }
        })
        .on('broadcast', { event: 'webrtc-offer' }, async ({ payload }) => {
          if (payload?.senderId === currentUserId) return;
          try {
            const pc = pcRef.current;
            if (!pc || !payload?.sdp) return;
            await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            await flushPendingIce();
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await roomChannel.send({
              type: 'broadcast',
              event: 'webrtc-answer',
              payload: { senderId: currentUserId, sdp: answer },
            });
          } catch (err) {
            console.error('Failed to handle WebRTC offer:', err);
            cleanupCall();
            onNotify('Could not connect to call.', 'error');
          }
        })
        .on('broadcast', { event: 'webrtc-answer' }, async ({ payload }) => {
          if (payload?.senderId === currentUserId) return;
          try {
            const pc = pcRef.current;
            if (!pc || !payload?.sdp) return;
            await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            await flushPendingIce();
          } catch (err) {
            console.error('Failed to handle WebRTC answer:', err);
            cleanupCall();
            onNotify('Call connection failed.', 'error');
          }
        })
        .on('broadcast', { event: 'webrtc-ice' }, async ({ payload }) => {
          if (payload?.senderId === currentUserId || !payload?.candidate) return;
          const pc = pcRef.current;
          if (!pc || !pc.remoteDescription) {
            pendingIceRef.current.push(payload.candidate as RTCIceCandidateInit);
            return;
          }
          try {
            await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
          } catch (err) {
            console.error('Failed to add ICE candidate:', err);
          }
        })
        .on('broadcast', { event: 'media-state' }, ({ payload }) => {
          if (payload?.senderId === currentUserId) return;
          if (typeof payload?.muted === 'boolean') setPeerMuted(payload.muted);
          if (typeof payload?.cameraOff === 'boolean') setPeerCameraOff(payload.cameraOff);
        })
        .on('broadcast', { event: 'call-decline' }, ({ payload }) => {
          if (payload?.senderId === currentUserId) return;
          const current = sessionRef.current;
          const peerName = current?.peer.full_name || 'User';
          if (current && current.isCaller) {
            emitCallLogOnce(current.callId, {
              conversationId: current.conversationId,
              callType: current.callType,
              outcome: 'declined',
              durationSeconds: 0,
            });
          }
          cleanupCall();
          onNotify(`${peerName} declined the call.`, 'info');
        })
        .on('broadcast', { event: 'call-busy' }, ({ payload }) => {
          if (payload?.senderId === currentUserId) return;
          const current = sessionRef.current;
          const peerName = current?.peer.full_name || 'User';
          if (current && current.isCaller) {
            emitCallLogOnce(current.callId, {
              conversationId: current.conversationId,
              callType: current.callType,
              outcome: 'missed',
              durationSeconds: 0,
            });
          }
          cleanupCall();
          onNotify(`${peerName} is on another call.`, 'info');
        })
        .on('broadcast', { event: 'call-end' }, ({ payload }) => {
          if (payload?.senderId === currentUserId) return;
          const current = sessionRef.current;
          const duration = elapsedRef.current;
          if (current && !payload?.loggedByPeer && current.isCaller) {
            emitCallLogOnce(current.callId, {
              conversationId: current.conversationId,
              callType: current.callType,
              outcome: duration > 0 ? 'completed' : 'missed',
              durationSeconds: duration,
            });
          }
          cleanupCall();
          onNotify(
            duration > 0 ? `Call ended · ${formatDuration(duration)}` : 'Call ended.',
            'info'
          );
        });
    },
    [
      currentUserId,
      stopRingTone,
      createPeerConnection,
      flushPendingIce,
      cleanupCall,
      onNotify,
      emitCallLogOnce,
    ]
  );

  // Personal Call Inbox Channel (receives incoming call invites & cancellations)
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
        // If already in a call, automatically notify caller that we're busy
        if (sessionRef.current) {
          void sendOneShotBroadcast(`buzzchat_call_room_${payload.callId}`, 'call-busy', {
            senderId: currentUserId,
          });
          return;
        }

        const incoming: ActiveCallSession = {
          callId: payload.callId as string,
          conversationId: payload.conversationId as string,
          callType: payload.callType === 'video' ? 'video' : 'audio',
          status: 'incoming',
          peer: payload.caller as CallPeer,
          isCaller: false,
        };
        setCallSession(incoming);
        startRingTone('incoming');
      })
      .on('broadcast', { event: 'call-cancel' }, ({ payload }) => {
        if (sessionRef.current?.callId && payload?.callId === sessionRef.current.callId) {
          const peerName = sessionRef.current.peer.full_name;
          cleanupCall();
          onNotify(`Missed call from ${peerName}.`, 'info');
        }
      })
      .subscribe();

    return () => {
      void client.removeChannel(inbox);
    };
  }, [currentUserId, startRingTone, cleanupCall, onNotify]);

  // Cleanup on unmount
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

  const startCall = useCallback(
    async (params: {
      conversationId: string;
      peer: CallPeer;
      callType: CallType;
    }) => {
      if (!supabase || !currentUserId || !currentProfile) return;
      if (sessionRef.current) {
        onNotify('You are already in a call.', 'info');
        return;
      }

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
        attachRoomListeners(roomChannel, true);
        await subscribeChannel(roomChannel);
        roomChannelRef.current = roomChannel;

        setCallSession({
          callId,
          conversationId: params.conversationId,
          callType: params.callType,
          status: 'calling',
          peer: params.peer,
          isCaller: true,
        });
        startRingTone('outgoing');

        await sendOneShotBroadcast(`buzzchat_calls_${params.peer.id}`, 'call-invite', {
          callId,
          conversationId: params.conversationId,
          callType: params.callType,
          caller: {
            id: currentProfile.id,
            full_name: currentProfile.full_name,
            username: currentProfile.username,
            avatar_url: currentProfile.avatar_url,
          },
        });

        ringTimeoutRef.current = window.setTimeout(() => {
          if (sessionRef.current?.callId === callId && sessionRef.current.status === 'calling') {
            emitCallLogOnce(callId, {
              conversationId: params.conversationId,
              callType: params.callType,
              outcome: 'missed',
              durationSeconds: 0,
            });
            void sendOneShotBroadcast(`buzzchat_calls_${params.peer.id}`, 'call-cancel', {
              callId,
              senderId: currentUserId,
            });
            cleanupCall();
            onNotify(`${params.peer.full_name} did not answer.`, 'info');
          }
        }, 35000);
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
      cleanupCall,
      onNotify,
      emitCallLogOnce,
    ]
  );

  const acceptIncomingCall = useCallback(async () => {
    const current = sessionRef.current;
    if (!supabase || !current || current.status !== 'incoming') return;

    stopRingTone();
    setCallSession({ ...current, status: 'connecting' });

    try {
      const stream = await requestMediaStream(current.callType);
      localStreamRef.current = stream;
      setLocalStream(stream);
      setIsMuted(false);
      setIsCameraOff(current.callType !== 'video');

      const roomChannel = supabase.channel(`buzzchat_call_room_${current.callId}`, {
        config: { broadcast: { self: false } },
      });
      attachRoomListeners(roomChannel, false);
      await subscribeChannel(roomChannel);
      roomChannelRef.current = roomChannel;

      createPeerConnection(stream, roomChannel);

      await roomChannel.send({
        type: 'broadcast',
        event: 'call-accept',
        payload: { senderId: currentUserId },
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
  }, [
    currentUserId,
    stopRingTone,
    attachRoomListeners,
    createPeerConnection,
    cleanupCall,
    onNotify,
  ]);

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

    let loggedByUs = false;
    if (current.status === 'calling' && current.isCaller) {
      emitCallLogOnce(current.callId, {
        conversationId: current.conversationId,
        callType: current.callType,
        outcome: 'missed',
        durationSeconds: 0,
      });
      loggedByUs = true;
      void sendOneShotBroadcast(`buzzchat_calls_${current.peer.id}`, 'call-cancel', {
        callId: current.callId,
        senderId: currentUserId,
      });
    } else {
      if (duration > 0 || current.isCaller) {
        emitCallLogOnce(current.callId, {
          conversationId: current.conversationId,
          callType: current.callType,
          outcome: duration > 0 ? 'completed' : 'missed',
          durationSeconds: duration,
        });
        loggedByUs = true;
      }
      if (roomChannel) {
        await roomChannel.send({
          type: 'broadcast',
          event: 'call-end',
          payload: { senderId: currentUserId, loggedByPeer: loggedByUs },
        });
      }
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

    // Collect candidate alternate video devices BEFORE releasing the active track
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
      // Ignore enumerateDevices errors; facingMode constraints still work
    }

    // Locate the RTCRtpSender BEFORE stopping the track so replaceTrack always finds it
    const pc = pcRef.current;
    const videoSender =
      videoSenderRef.current ??
      pc?.getSenders().find((s) => s.track?.kind === 'video') ??
      pc
        ?.getTransceivers()
        .find((t) => t.receiver.track?.kind === 'video' || t.sender.track?.kind === 'video')
        ?.sender ??
      null;

    // Android Chrome (Camera2 HAL) throws "NotReadableError: Could not start video source"
    // if the previous camera is still bound to RTCRtpSender, <video>.srcObject, or hasn't
    // finished releasing asynchronously (~200-300ms). Detach everything and pause briefly.
    try {
      if (videoSender) {
        await videoSender.replaceTrack(null).catch(() => undefined);
      }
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

      // 1. Try exact facingMode (retry once after a short pause if Android HAL is still releasing)
      let newVideoStream = await acquireTrack({ facingMode: { exact: nextFacing } });
      if (!newVideoStream) {
        await wait(250);
        newVideoStream = await acquireTrack({ facingMode: { exact: nextFacing } });
      }

      // 2. Try each alternate videoinput deviceId (skips unusable depth/macro lenses on multi-cam phones)
      if (!newVideoStream && alternateDeviceIds.length > 0) {
        for (const deviceId of alternateDeviceIds) {
          newVideoStream = await acquireTrack({ deviceId: { exact: deviceId } });
          if (newVideoStream) break;
        }
      }

      // 3. Soft facingMode fallback
      if (!newVideoStream) {
        newVideoStream = await acquireTrack({ facingMode: nextFacing });
      }

      let resolvedFacing: CameraFacingMode = nextFacing;

      // 4. If no second camera exists, gracefully restore the previous camera
      if (!newVideoStream) {
        await wait(150);
        newVideoStream =
          (await acquireTrack({ facingMode: prevFacing })) ?? (await acquireTrack(true));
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

      if (videoSender) {
        await videoSender.replaceTrack(newTrack);
        videoSenderRef.current = videoSender;
      }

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
    remoteStream,
    isMuted,
    isCameraOff,
    facingMode,
    flippingCamera,
    peerMuted,
    peerCameraOff,
    formattedDuration: formatDuration(elapsedSeconds),
    startCall,
    acceptIncomingCall,
    declineIncomingCall,
    endCall,
    toggleMute,
    toggleCamera,
    flipCamera,
  };
}
