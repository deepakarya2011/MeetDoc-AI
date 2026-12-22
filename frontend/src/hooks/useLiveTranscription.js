import { useCallback, useEffect, useRef, useState } from 'react';
import { Track } from 'livekit-client';
import { transcriptService } from '../services/transcriptService';
import { normalizeTranscriptLanguage } from '../utils/language';

const TARGET_SAMPLE_RATE = 16000;
const PROCESSOR_BUFFER_SIZE = 4096;
const SILENCE_RMS_THRESHOLD = 0.012;
const MIN_PARTIAL_SAMPLES = Math.floor(TARGET_SAMPLE_RATE * 0.8); // ~0.8s speech before first partial
const PARTIAL_INTERVAL_MS = 1100; // Rolling partial refresh cadence (CPU/GPU balanced)
const SILENCE_FINALIZE_MS = 900; // Finalize after ~900ms pause
const MAX_UTTERANCE_SAMPLES = TARGET_SAMPLE_RATE * 14; // Cap utterance at 14s
const OVERLAP_SAMPLES = Math.floor(TARGET_SAMPLE_RATE * 0.25);

function downsampleToFloat32(input, inputSampleRate) {
  if (inputSampleRate === TARGET_SAMPLE_RATE) {
    return new Float32Array(input);
  }
  const ratio = inputSampleRate / TARGET_SAMPLE_RATE;
  const newLength = Math.floor(input.length / ratio);
  const out = new Float32Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count++;
    }
    out[i] = count > 0 ? sum / count : 0;
  }
  return out;
}

function computeRms(samples) {
  if (!samples.length) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.sqrt(sum / samples.length);
}

function concatFloat32(a, b) {
  const out = new Float32Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

/**
 * 100% Client-Side Browser AI Transcription (Transformers.js + ONNX Whisper)
 * - Runs inside a dedicated Web Worker (WebGPU preferred, WASM CPU fallback)
 * - Raw microphone audio NEVER leaves the participant's device
 * - Clones LiveKit's mic track so real-time WebRTC audio is never disturbed
 * - Only finalized text segments are persisted to MongoDB (idempotent clientSegmentId)
 */
export function useLiveTranscription({
  roomCode,
  inviteToken = '',
  localParticipant,
  isMicrophoneEnabled,
  meetingStartedAt,
  language = 'auto',
  enabled = true,
  speakerId = '',
  speakerName = '',
  speakerAvatar = '',
  onTranscript,
}) {
  const deviceMemory = typeof navigator !== 'undefined' ? navigator.deviceMemory || null : null;
  const lowMemoryWarning = Boolean(deviceMemory && deviceMemory < 4);

  const [workerStatus, setWorkerStatus] = useState({
    checked: true,
    reachable: true, // Always local on-device
    configured: true,
    streaming: true,
    localMode: true,
    modelReady: false,
    modelLoading: false,
    device: null, // 'webgpu' | 'wasm'
    model: 'onnx-community/whisper-base',
    progress: 0,
    progressFile: '',
    lowMemoryWarning,
  });
  const [recordingState, setRecordingState] = useState('idle'); // idle | loading | listening | paused | muted | error
  const [lastError, setLastError] = useState('');

  const workerRef = useRef(null);
  const busyRef = useRef(false);
  const pendingFinalRef = useRef(null);
  const inFlightSavesRef = useRef(new Set());
  const flushFnRef = useRef(null);
  const languageRef = useRef(language);
  const onTranscriptRef = useRef(onTranscript);
  const speakerMetaRef = useRef({ speakerId, speakerName, speakerAvatar });
  const localParticipantRef = useRef(localParticipant);
  const meetingStartMsRef = useRef(
    meetingStartedAt ? new Date(meetingStartedAt).getTime() : Date.now()
  );

  languageRef.current = normalizeTranscriptLanguage(language);
  onTranscriptRef.current = onTranscript;
  speakerMetaRef.current = { speakerId, speakerName, speakerAvatar };
  localParticipantRef.current = localParticipant;
  if (meetingStartedAt) {
    meetingStartMsRef.current = new Date(meetingStartedAt).getTime();
  }

  const dispatchTranscription = useCallback((job) => {
    const worker = workerRef.current;
    if (!worker) return;
    if (busyRef.current) {
      // If busy and a finalization arrives, queue it so the last sentence is never lost
      if (job.isFinal) pendingFinalRef.current = job;
      return;
    }
    busyRef.current = true;
    worker.postMessage(
      {
        type: 'transcribe',
        segmentId: job.segmentId,
        audio: job.audio,
        language: job.language,
        startTime: job.startTime,
        endTime: job.endTime,
        isFinal: job.isFinal,
      },
      [job.audio.buffer] // Zero-copy transfer
    );
  }, []);

  // Initialize Web Worker and preload local ONNX model once when transcription is enabled
  useEffect(() => {
    if (!enabled) {
      setRecordingState('paused');
      return;
    }

    if (typeof Worker === 'undefined') {
      setLastError('Your browser does not support Web Workers required for local transcription.');
      setRecordingState('error');
      return;
    }

    if (!workerRef.current) {
      const worker = new Worker(new URL('../workers/asrWorker.js', import.meta.url), {
        type: 'module',
      });
      workerRef.current = worker;

      worker.onmessage = async (event) => {
        const msg = event.data;
        if (!msg) return;

        if (msg.type === 'status') {
          if (msg.status === 'loading') {
            setWorkerStatus((prev) => ({
              ...prev,
              modelLoading: true,
              device: msg.device,
              model: msg.model,
            }));
            setRecordingState('loading');
          } else if (msg.status === 'fallback') {
            setWorkerStatus((prev) => ({ ...prev, device: 'wasm' }));
          }
          return;
        }

        if (msg.type === 'progress') {
          setWorkerStatus((prev) => ({
            ...prev,
            modelLoading: true,
            device: msg.device || prev.device,
            progress: msg.progress !== null ? msg.progress : prev.progress,
            progressFile: msg.file || prev.progressFile,
          }));
          return;
        }

        if (msg.type === 'ready') {
          setWorkerStatus((prev) => ({
            ...prev,
            modelReady: true,
            modelLoading: false,
            progress: 100,
            device: msg.device,
            model: msg.model,
          }));
          setLastError('');
          return;
        }

        if (msg.type === 'error') {
          busyRef.current = false;
          setLastError(msg.message || 'Local AI transcription error.');
          if (msg.phase === 'load') {
            setWorkerStatus((prev) => ({ ...prev, modelLoading: false, modelReady: false }));
            setRecordingState('error');
          }
          return;
        }

        if (msg.type === 'result') {
          busyRef.current = false;
          const text = String(msg.text || '').trim();
          const meta = speakerMetaRef.current;

          if (text) {
            const entry = {
              id: msg.segmentId,
              clientSegmentId: msg.segmentId,
              speakerId: meta.speakerId || localParticipantRef.current?.identity || '',
              speakerName: meta.speakerName || localParticipantRef.current?.name || 'Participant',
              speakerAvatar: meta.speakerAvatar || '',
              text,
              language: normalizeTranscriptLanguage(msg.language || languageRef.current),
              startTime: Number(msg.startTime || 0),
              endTime: Number(msg.endTime || 0),
              isFinal: Boolean(msg.isFinal),
              processingMs: msg.processingMs || 0,
              source: `browser-${msg.device || 'wasm'}`,
            };

            onTranscriptRef.current?.(entry, Boolean(msg.isFinal));

            // Persist ONLY finalized text segments to MongoDB (raw audio never leaves browser)
            if (msg.isFinal) {
              const persistPromise = (async () => {
                const payload = {
                  text: entry.text,
                  language: normalizeTranscriptLanguage(entry.language),
                  startTime: entry.startTime,
                  endTime: entry.endTime,
                  isFinal: true,
                  clientSegmentId: entry.clientSegmentId,
                  invite: inviteToken,
                  source: entry.source,
                };
                for (let attempt = 0; attempt < 2; attempt++) {
                  try {
                    const saved = await transcriptService.saveSegment(roomCode, payload);
                    setLastError('');
                    if (saved?.transcript) {
                      onTranscriptRef.current?.(saved.transcript, true);
                    }
                    return;
                  } catch (err) {
                    if (attempt === 1) {
                      console.warn('[Transcript] Failed to save segment:', err?.message);
                      setLastError(`Failed to save transcript line: ${err?.message || 'Unknown error'}`);
                    } else {
                      await new Promise((r) => setTimeout(r, 800));
                    }
                  }
                }
              })();
              inFlightSavesRef.current.add(persistPromise);
              persistPromise.finally(() => inFlightSavesRef.current.delete(persistPromise));
            }
          }

          // Run any queued finalization immediately
          if (pendingFinalRef.current) {
            const nextJob = pendingFinalRef.current;
            pendingFinalRef.current = null;
            dispatchTranscription(nextJob);
          }
        }
      };

      worker.onerror = (err) => {
        busyRef.current = false;
        setLastError(err.message || 'Speech worker encountered an error.');
        setRecordingState('error');
      };
    }

    workerRef.current.postMessage({ type: 'load', model: 'onnx-community/whisper-base' });
  }, [enabled, roomCode, inviteToken, dispatchTranscription]);

  // Dispose WebGPU/WASM buffers and terminate worker cleanly on unmount
  useEffect(() => {
    return () => {
      if (workerRef.current) {
        const w = workerRef.current;
        workerRef.current = null;
        try {
          w.postMessage({ type: 'dispose' });
        } catch {
          // Ignore postMessage errors on teardown
        }
        setTimeout(() => {
          try {
            w.terminate();
          } catch {
            // Ignore terminate errors
          }
        }, 50);
      }
    };
  }, []);

  // Track LiveKit microphone publication SID so capture starts reliably as soon as the track is ready
  const micTrackSid = localParticipant?.getTrackPublication?.(Track.Source.Microphone)?.trackSid || '';

  // Capture local LiveKit microphone audio (cloned!) for on-device VAD & inference
  useEffect(() => {
    if (!enabled) {
      setRecordingState('paused');
      return;
    }
    if (workerStatus.modelLoading) {
      setRecordingState('loading');
      return;
    }
    if (!workerStatus.modelReady) {
      return;
    }
    if (!isMicrophoneEnabled || !localParticipant) {
      setRecordingState('muted');
      return;
    }

    const micPub = localParticipant.getTrackPublication(Track.Source.Microphone);
    const mediaTrack = micPub?.track?.mediaStreamTrack;
    if (!mediaTrack || mediaTrack.readyState !== 'live') {
      setRecordingState('muted');
      return;
    }

    // Clone the mic track so local transcription NEVER interferes with LiveKit call audio
    let clonedTrack = null;
    try {
      clonedTrack = mediaTrack.clone();
    } catch {
      clonedTrack = null;
    }

    const captureTrack = clonedTrack || mediaTrack;
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    const audioCtx = new AudioContextCtor();
    const stream = new MediaStream([captureTrack]);
    const sourceNode = audioCtx.createMediaStreamSource(stream);
    const processorNode = audioCtx.createScriptProcessor(PROCESSOR_BUFFER_SIZE, 1, 1);
    const silentGain = audioCtx.createGain();
    silentGain.gain.value = 0;

    let preRoll = new Float32Array(0);
    let buffer = new Float32Array(0);
    let inSpeech = false;
    let segmentId = '';
    let segmentStartSec = 0;
    let lastVoiceMs = 0;
    let lastPartialMs = 0;

    const finalize = (nowMs) => {
      if (buffer.length === 0) return;
      const audioCopy = new Float32Array(buffer);
      const endSec = Math.max(segmentStartSec, (nowMs - meetingStartMsRef.current) / 1000);
      dispatchTranscription({
        segmentId: segmentId || `${localParticipant.identity}-${nowMs}`,
        audio: audioCopy,
        language: languageRef.current,
        startTime: segmentStartSec,
        endTime: endSec,
        isFinal: true,
      });
      buffer = new Float32Array(0);
      inSpeech = false;
      segmentId = '';
    };

    processorNode.onaudioprocess = (ev) => {
      const raw = ev.inputBuffer.getChannelData(0);
      const pcm = downsampleToFloat32(raw, audioCtx.sampleRate);
      if (!pcm.length) return;

      const rms = computeRms(pcm);
      const nowMs = Date.now();

      if (rms >= SILENCE_RMS_THRESHOLD) {
        if (!inSpeech) {
          inSpeech = true;
          segmentId = `${localParticipant.identity}-${nowMs}`;
          segmentStartSec = Math.max(
            0,
            (nowMs - meetingStartMsRef.current) / 1000 - preRoll.length / TARGET_SAMPLE_RATE
          );
          buffer = preRoll.length ? concatFloat32(preRoll, pcm) : pcm;
          lastPartialMs = nowMs;
        } else {
          buffer = concatFloat32(buffer, pcm);
        }
        lastVoiceMs = nowMs;
      } else {
        const merged = concatFloat32(preRoll, pcm);
        preRoll = merged.length > OVERLAP_SAMPLES
          ? merged.slice(merged.length - OVERLAP_SAMPLES)
          : merged;
        if (inSpeech) {
          buffer = concatFloat32(buffer, pcm);
        }
      }

      // Emit progressive partial captions while speaking
      if (
        inSpeech &&
        buffer.length >= MIN_PARTIAL_SAMPLES &&
        nowMs - lastPartialMs >= PARTIAL_INTERVAL_MS
      ) {
        lastPartialMs = nowMs;
        const audioCopy = new Float32Array(buffer);
        const endSec = Math.max(segmentStartSec, (nowMs - meetingStartMsRef.current) / 1000);
        dispatchTranscription({
          segmentId,
          audio: audioCopy,
          language: languageRef.current,
          startTime: segmentStartSec,
          endTime: endSec,
          isFinal: false,
        });
      }

      // Finalize on silence pause or max window
      if (
        inSpeech &&
        (nowMs - lastVoiceMs >= SILENCE_FINALIZE_MS || buffer.length >= MAX_UTTERANCE_SAMPLES)
      ) {
        finalize(nowMs);
      }
    };

    sourceNode.connect(processorNode);
    processorNode.connect(silentGain);
    silentGain.connect(audioCtx.destination);
    flushFnRef.current = () => finalize(Date.now());
    setRecordingState('listening');

    return () => {
      // Flush any active speech segment before tearing down audio capture
      if (inSpeech && buffer.length >= Math.floor(TARGET_SAMPLE_RATE * 0.35)) {
        finalize(Date.now());
      }
      flushFnRef.current = null;
      try {
        processorNode.disconnect();
        sourceNode.disconnect();
        silentGain.disconnect();
        if (audioCtx.state !== 'closed') audioCtx.close().catch(() => {});
      } catch {
        // Ignore teardown errors
      }
      if (clonedTrack) {
        try {
          clonedTrack.stop();
        } catch {
          // Ignore stop errors
        }
      }
    };
  }, [
    enabled,
    workerStatus.modelLoading,
    workerStatus.modelReady,
    isMicrophoneEnabled,
    micTrackSid,
    localParticipant,
    dispatchTranscription,
  ]);

  const flushPending = useCallback(async (timeoutMs = 3500) => {
    try {
      flushFnRef.current?.();
    } catch {
      // Ignore flush errors
    }
    const deadline = Date.now() + timeoutMs;
    while (inFlightSavesRef.current.size > 0 && Date.now() < deadline) {
      await Promise.race([
        Promise.allSettled([...inFlightSavesRef.current]),
        new Promise((r) => setTimeout(r, 250)),
      ]);
    }
  }, []);

  return {
    workerStatus,
    recordingState,
    lastError,
    flushPending,
  };
}
