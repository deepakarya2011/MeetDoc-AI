import { useCallback, useEffect, useRef, useState } from 'react';
import { Track } from 'livekit-client';
import { transcriptService } from '../services/transcriptService';

const TARGET_SAMPLE_RATE = 16000;
const PROCESSOR_BUFFER_SIZE = 4096; // ~256ms at 16kHz / ~85ms at 48kHz

function downsampleToInt16(float32Input, inputSampleRate) {
  if (inputSampleRate === TARGET_SAMPLE_RATE) {
    const out = new Int16Array(float32Input.length);
    for (let i = 0; i < float32Input.length; i++) {
      const s = Math.max(-1, Math.min(1, float32Input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = inputSampleRate / TARGET_SAMPLE_RATE;
  const newLength = Math.floor(float32Input.length / ratio);
  const out = new Int16Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(float32Input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += float32Input[j];
      count++;
    }
    const avg = count > 0 ? sum / count : 0;
    const s = Math.max(-1, Math.min(1, avg));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

/**
 * Real-time Google Meet-style streaming transcription hook:
 * - Captures local LiveKit microphone audio track via Web Audio API
 * - Streams 16kHz mono Int16 PCM frames continuously over authenticated WebSocket
 * - Emits instant partial updates (in-place by segmentId) and finalized captions
 * - Persists ONLY finalized segments to MongoDB (idempotent clientSegmentId)
 * - Auto-reconnects on network interruptions without blocking WebRTC calls
 */
export function useLiveTranscription({
  roomCode,
  inviteToken = '',
  localParticipant,
  isMicrophoneEnabled,
  language = 'auto',
  enabled = true,
  speakerAvatar = '',
  onTranscript,
}) {
  const [workerStatus, setWorkerStatus] = useState({
    checked: false,
    reachable: false,
    configured: false,
    streaming: false,
  });
  const [recordingState, setRecordingState] = useState('idle'); // idle | listening | paused | muted | error
  const [lastError, setLastError] = useState('');

  const wsRef = useRef(null);
  const languageRef = useRef(language);
  const onTranscriptRef = useRef(onTranscript);
  const speakerAvatarRef = useRef(speakerAvatar);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef(null);

  languageRef.current = language;
  onTranscriptRef.current = onTranscript;
  speakerAvatarRef.current = speakerAvatar;

  // Send live language switches without dropping the WebSocket connection
  useEffect(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'config', language }));
    }
  }, [language]);

  // Check AI worker health on mount
  useEffect(() => {
    let alive = true;
    transcriptService
      .getWorkerHealth()
      .then((res) => {
        if (!alive) return;
        setWorkerStatus({
          checked: true,
          reachable: Boolean(res.reachable),
          configured: Boolean(res.configured),
          streaming: Boolean(res.worker?.asr?.streaming_enabled),
          model: res.worker?.asr?.model,
        });
      })
      .catch(() => {
        if (!alive) return;
        setWorkerStatus({ checked: true, reachable: false, configured: false, streaming: false });
      });
    return () => {
      alive = false;
    };
  }, []);

  const handleWorkerMessage = useCallback(
    async (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }

      if (msg.type === 'ready') {
        reconnectAttemptRef.current = 0;
        setLastError('');
        setRecordingState('listening');
        return;
      }

      if (msg.type === 'error') {
        setLastError(msg.message || 'Temporary transcription error');
        return;
      }

      if (msg.type === 'partial' || msg.type === 'final') {
        const entry = {
          id: msg.segmentId,
          clientSegmentId: msg.segmentId,
          speakerId: msg.speakerId,
          speakerName: msg.speakerName,
          speakerAvatar: speakerAvatarRef.current || '',
          text: msg.text,
          language: msg.language || languageRef.current,
          detectedLanguage: msg.detectedLanguage || null,
          startTime: Number(msg.startTime || 0),
          endTime: Number(msg.endTime || 0),
          isFinal: msg.type === 'final',
          processingMs: msg.processingMs || 0,
        };

        // Emit immediately for instant progressive captions & LiveKit Data Channel broadcast
        onTranscriptRef.current?.(entry, msg.type === 'final');

        // Persist finalized segment ONCE to MongoDB (idempotent via clientSegmentId)
        if (msg.type === 'final') {
          try {
            const saved = await transcriptService.saveSegment(roomCode, {
              text: entry.text,
              language: ['auto', 'en', 'hi', 'hinglish'].includes(entry.language)
                ? entry.language
                : 'auto',
              detectedLanguage: entry.detectedLanguage,
              startTime: entry.startTime,
              endTime: entry.endTime,
              isFinal: true,
              clientSegmentId: entry.clientSegmentId,
              invite: inviteToken,
              source: 'ai-worker-stream',
            });
            if (saved?.transcript) {
              onTranscriptRef.current?.(saved.transcript, true);
            }
          } catch {
            // Non-fatal: caption is already displayed in room
          }
        }
      }
    },
    [roomCode, inviteToken]
  );

  // Manage continuous WebSocket PCM audio streaming
  useEffect(() => {
    if (!enabled) {
      setRecordingState('paused');
      return;
    }
    if (!isMicrophoneEnabled || !localParticipant) {
      setRecordingState('muted');
      return;
    }
    if (workerStatus.checked && !workerStatus.reachable) {
      setRecordingState('error');
      return;
    }
    if (!workerStatus.checked) {
      return;
    }

    const micPub = localParticipant.getTrackPublication(Track.Source.Microphone);
    const mediaTrack = micPub?.track?.mediaStreamTrack;
    if (!mediaTrack || mediaTrack.readyState !== 'live') {
      setRecordingState('muted');
      return;
    }

    // Clone the microphone track so transcription capture NEVER interferes with
    // LiveKit's published WebRTC audio track (prevents one-way audio issues).
    let clonedTrack = null;
    try {
      clonedTrack = mediaTrack.clone();
    } catch {
      clonedTrack = null;
    }

    let cancelled = false;
    let audioCtx = null;
    let sourceNode = null;
    let processorNode = null;

    const cleanupAudio = () => {
      try {
        processorNode?.disconnect();
        sourceNode?.disconnect();
        if (audioCtx && audioCtx.state !== 'closed') {
          audioCtx.close().catch(() => {});
        }
      } catch {
        // Ignore teardown errors
      }
      processorNode = null;
      sourceNode = null;
      audioCtx = null;
    };

    const connect = async () => {
      try {
        const { wsUrl } = await transcriptService.getStreamTicket(roomCode, {
          language: languageRef.current,
          invite: inviteToken,
        });
        if (cancelled) return;

        const ws = new WebSocket(wsUrl);
        ws.binaryType = 'arraybuffer';
        wsRef.current = ws;

        ws.onopen = () => {
          if (cancelled) {
            ws.close();
            return;
          }
          const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
          audioCtx = new AudioContextCtor();
          const captureTrack = clonedTrack || mediaTrack;
          const stream = new MediaStream([captureTrack]);
          sourceNode = audioCtx.createMediaStreamSource(stream);
          processorNode = audioCtx.createScriptProcessor(PROCESSOR_BUFFER_SIZE, 1, 1);

          processorNode.onaudioprocess = (ev) => {
            if (cancelled || ws.readyState !== WebSocket.OPEN) return;
            const input = ev.inputBuffer.getChannelData(0);
            const pcm16 = downsampleToInt16(input, audioCtx.sampleRate);
            if (pcm16.byteLength > 0) {
              ws.send(pcm16.buffer);
            }
          };

          sourceNode.connect(processorNode);
          // Connect to destination with zero gain so browsers keep processing without echo
          const silentGain = audioCtx.createGain();
          silentGain.gain.value = 0;
          processorNode.connect(silentGain);
          silentGain.connect(audioCtx.destination);
        };

        ws.onmessage = (ev) => {
          if (typeof ev.data === 'string') {
            handleWorkerMessage(ev.data);
          }
        };

        ws.onerror = () => {
          setLastError('Streaming connection interrupted.');
        };

        ws.onclose = () => {
          cleanupAudio();
          wsRef.current = null;
          if (cancelled) return;
          setRecordingState('idle');
          // Exponential backoff reconnect (up to 8s)
          const attempt = reconnectAttemptRef.current;
          if (attempt < 5) {
            reconnectAttemptRef.current = attempt + 1;
            const delay = Math.min(8000, 1000 * Math.pow(2, attempt));
            reconnectTimerRef.current = setTimeout(connect, delay);
          } else {
            setRecordingState('error');
          }
        };
      } catch (err) {
        if (cancelled) return;
        setLastError(err.message);
        setRecordingState('error');
      }
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        try {
          if (wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: 'flush' }));
          }
          wsRef.current.close();
        } catch {
          // Ignore close errors
        }
        wsRef.current = null;
      }
      cleanupAudio();
      if (clonedTrack) {
        try {
          clonedTrack.stop();
        } catch {
          // Ignore stop errors
        }
        clonedTrack = null;
      }
    };
  }, [
    enabled,
    isMicrophoneEnabled,
    localParticipant,
    workerStatus.checked,
    workerStatus.reachable,
    roomCode,
    inviteToken,
    handleWorkerMessage,
  ]);

  return {
    workerStatus,
    recordingState,
    lastError,
  };
}
