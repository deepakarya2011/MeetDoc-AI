import { env, pipeline } from '@huggingface/transformers';

// Always load ONNX models from Hugging Face CDN and cache in browser Cache API / IndexedDB
env.allowLocalModels = false;
env.useBrowserCache = true;

const DEFAULT_MODEL = 'onnx-community/whisper-base';

let transcriber = null;
let activeDevice = 'wasm';
let activeModel = DEFAULT_MODEL;
let loadingPromise = null;

async function detectWebGPU() {
  try {
    if (typeof navigator === 'undefined' || !navigator.gpu) return false;
    const adapter = await navigator.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

async function loadPipeline(modelId = DEFAULT_MODEL) {
  if (transcriber && activeModel === modelId) {
    self.postMessage({ type: 'ready', device: activeDevice, model: activeModel, cached: true });
    return transcriber;
  }
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    const hasWebGPU = await detectWebGPU();
    const preferredDevice = hasWebGPU ? 'webgpu' : 'wasm';

    const onProgress = (info) => {
      if (info?.status === 'progress' || info?.status === 'download' || info?.status === 'done') {
        self.postMessage({
          type: 'progress',
          status: info.status,
          file: info.file || '',
          progress: typeof info.progress === 'number' ? Math.round(info.progress) : null,
          device: preferredDevice,
        });
      }
    };

    try {
      self.postMessage({
        type: 'status',
        status: 'loading',
        device: preferredDevice,
        model: modelId,
      });

      transcriber = await pipeline('automatic-speech-recognition', modelId, {
        device: preferredDevice,
        dtype: preferredDevice === 'webgpu' ? 'fp16' : 'q8',
        progress_callback: onProgress,
      });
      activeDevice = preferredDevice;
      activeModel = modelId;
    } catch (err) {
      if (preferredDevice === 'webgpu') {
        // Graceful fallback to WASM CPU when WebGPU fails to initialize
        self.postMessage({
          type: 'status',
          status: 'fallback',
          message: 'WebGPU unavailable or failed — falling back to WASM CPU mode.',
        });
        transcriber = await pipeline('automatic-speech-recognition', modelId, {
          device: 'wasm',
          dtype: 'q8',
          progress_callback: onProgress,
        });
        activeDevice = 'wasm';
        activeModel = modelId;
      } else {
        throw err;
      }
    }

    self.postMessage({
      type: 'ready',
      device: activeDevice,
      model: activeModel,
      cached: false,
    });
    return transcriber;
  })().finally(() => {
    loadingPromise = null;
  });

  return loadingPromise;
}

function normalizeLanguageKey(language = 'auto') {
  const key = String(language || 'auto').trim().toLowerCase();
  if (key === 'hi' || key === 'hi-in' || key === 'hin' || key === 'hindi') return 'hindi';
  if (key === 'en' || key === 'en-us' || key === 'en-gb' || key === 'en-in' || key === 'eng' || key === 'english') return 'english';
  if (key === 'hi-en' || key === 'hinglish') return 'hinglish';
  return 'auto';
}

function getWhisperOptions(language = 'auto') {
  const key = normalizeLanguageKey(language);
  if (key === 'hindi') {
    return { language: 'hindi', task: 'transcribe' };
  }
  if (key === 'english') {
    return { language: 'english', task: 'transcribe' };
  }
  if (key === 'hinglish') {
    // Biases Whisper toward Roman-script output for Hinglish instead of Devanagari conversion
    return { language: 'english', task: 'transcribe' };
  }
  return { task: 'transcribe' };
}

self.onmessage = async (event) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === 'load') {
    try {
      await loadPipeline(msg.model || DEFAULT_MODEL);
    } catch (err) {
      self.postMessage({
        type: 'error',
        phase: 'load',
        message: err?.message || 'Failed to download or initialize local speech model.',
      });
    }
    return;
  }

  if (msg.type === 'dispose') {
    try {
      if (transcriber && typeof transcriber.dispose === 'function') {
        await transcriber.dispose();
      }
    } catch {
      // Ignore disposal errors
    } finally {
      transcriber = null;
    }
    return;
  }

  if (msg.type === 'transcribe') {
    const { segmentId, audio, language, startTime, endTime, isFinal } = msg;
    if (!audio || !audio.length) return;

    try {
      const model = transcriber || (await loadPipeline(activeModel));
      const t0 = performance.now();
      const opts = {
        ...getWhisperOptions(language),
        return_timestamps: false,
      };

      const output = await model(audio, opts);
      const text = String(output?.text || '').trim();
      const processingMs = Math.round(performance.now() - t0);

      self.postMessage({
        type: 'result',
        segmentId,
        text,
        language: normalizeLanguageKey(language),
        startTime: Number(startTime || 0),
        endTime: Number(endTime || 0),
        isFinal: Boolean(isFinal),
        processingMs,
        device: activeDevice,
      });
    } catch (err) {
      self.postMessage({
        type: 'error',
        phase: 'transcribe',
        segmentId,
        message: err?.message || 'Local transcription error.',
      });
    }
  }
};
