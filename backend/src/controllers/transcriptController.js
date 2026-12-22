import crypto from 'node:crypto';
import { ObjectId } from 'mongodb';
import { COLLECTIONS, getCollection } from '../config/db.js';
import { env } from '../config/env.js';
import { ApiError, asyncHandler } from '../utils/errors.js';
import { languageFilterQuery, normalizeLanguage } from '../utils/language.js';
import { normalizeRoomCode } from '../utils/meetingCode.js';

async function findMeeting(identifier) {
  const meetings = await getCollection(COLLECTIONS.MEETINGS);
  if (ObjectId.isValid(identifier) && String(new ObjectId(identifier)) === identifier) {
    const byId = await meetings.findOne({ _id: new ObjectId(identifier) });
    if (byId) return byId;
  }
  return meetings.findOne({ roomCode: normalizeRoomCode(identifier) });
}

async function assertAccess(meeting, userId, inviteToken = '') {
  if (!meeting) throw new ApiError(404, 'Meeting not found.');
  if (meeting.hostId.toString() === userId.toString()) return;
  if (!meeting.isPrivate) return;
  if (inviteToken && meeting.inviteToken && inviteToken === meeting.inviteToken) return;
  const participant = await (await getCollection(COLLECTIONS.PARTICIPANTS)).findOne({
    meetingId: meeting._id,
    userId,
  });
  if (!participant) throw new ApiError(403, 'Access denied to this meeting transcript.');
}

function signWorkerTicket(claims) {
  const payloadB64 = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const secret = env.aiWorkerKey || '';
  if (!secret) {
    return `${payloadB64}.dev`;
  }
  const sig = crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export const getStreamTicket = asyncHandler(async (req, res) => {
  const meeting = await findMeeting(req.params.id);
  const inviteToken = typeof req.body?.invite === 'string' ? req.body.invite : '';
  await assertAccess(meeting, req.userId, inviteToken);

  if (!env.aiWorkerUrl) {
    throw new ApiError(503, 'AI transcription worker is not configured.');
  }

  const language =
    normalizeLanguage(req.body?.language) ||
    normalizeLanguage(req.user.preferredLanguage) ||
    'auto';

  const meetingStartMs = new Date(meeting.startedAt || meeting.createdAt || Date.now()).getTime();
  const expiresIn = 120; // 2-minute ticket TTL
  const ticket = signWorkerTicket({
    meetingId: meeting._id.toString(),
    roomCode: meeting.roomCode,
    speakerId: req.userId.toString(),
    speakerName: req.user.name,
    language,
    meetingStartMs,
    exp: Math.floor(Date.now() / 1000) + expiresIn,
  });

  const wsBase = env.aiWorkerUrl
    .replace(/\/+$/, '')
    .replace(/^https:\/\//i, 'wss://')
    .replace(/^http:\/\//i, 'ws://');

  res.json({
    success: true,
    wsUrl: `${wsBase}/ws/transcribe?ticket=${encodeURIComponent(ticket)}`,
    expiresIn,
  });
});

function formatTranscript(doc) {
  return {
    id: doc._id.toString(),
    meetingId: doc.meetingId.toString(),
    speakerId: doc.speakerId.toString(),
    speakerName: doc.speakerName,
    speakerAvatar: doc.speakerAvatar || '',
    text: doc.text,
    language: doc.language || 'auto',
    detectedLanguage: doc.detectedLanguage || null,
    startTime: Number(doc.startTime || 0),
    endTime: Number(doc.endTime || 0),
    timestamp: doc.timestamp || doc.createdAt,
    isFinal: Boolean(doc.isFinal),
    confidence: typeof doc.confidence === 'number' ? doc.confidence : null,
    source: doc.source || 'ai-worker',
    clientSegmentId: doc.clientSegmentId || null,
  };
}

function formatSeconds(sec = 0) {
  const total = Math.max(0, Math.floor(sec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h
    ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const getWorkerHealth = asyncHandler(async (req, res) => {
  if (!env.aiWorkerUrl) {
    return res.json({
      success: true,
      configured: false,
      reachable: false,
      message: 'AI_WORKER_URL is not configured on the backend.',
    });
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const response = await fetch(`${env.aiWorkerUrl.replace(/\/+$/, '')}/health`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) {
      return res.json({
        success: true,
        configured: true,
        reachable: false,
        status: response.status,
      });
    }
    const payload = await response.json();
    return res.json({
      success: true,
      configured: true,
      reachable: true,
      worker: payload,
    });
  } catch (err) {
    return res.json({
      success: true,
      configured: true,
      reachable: false,
      message: err.message,
    });
  }
});

export const getTranscripts = asyncHandler(async (req, res) => {
  const meeting = await findMeeting(req.params.id);
  const inviteToken = typeof req.query.invite === 'string' ? req.query.invite : '';
  await assertAccess(meeting, req.userId, inviteToken);

  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 100)));
  const skip = (page - 1) * limit;

  const query = { meetingId: meeting._id };

  if (req.query.speakerId && ObjectId.isValid(String(req.query.speakerId))) {
    query.speakerId = new ObjectId(String(req.query.speakerId));
  }

  if (req.query.language && String(req.query.language).toLowerCase() !== 'all') {
    query.language = languageFilterQuery(req.query.language);
  }

  if (req.query.search && String(req.query.search).trim()) {
    const escaped = String(req.query.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    query.$or = [{ text: new RegExp(escaped, 'i') }, { speakerName: new RegExp(escaped, 'i') }];
  }

  const col = await getCollection(COLLECTIONS.TRANSCRIPTS);
  const [total, docs] = await Promise.all([
    col.countDocuments(query),
    col.find(query).sort({ startTime: 1, createdAt: 1 }).skip(skip).limit(limit).toArray(),
  ]);

  res.json({
    success: true,
    transcripts: docs.map(formatTranscript),
    pagination: {
      page,
      limit,
      total,
      hasMore: skip + docs.length < total,
    },
  });
});

export const saveTranscriptSegment = asyncHandler(async (req, res) => {
  const meeting = await findMeeting(req.params.id);
  const {
    text,
    language = 'auto',
    detectedLanguage = null,
    startTime = 0,
    endTime = 0,
    isFinal = true,
    clientSegmentId,
    invite = '',
    source = 'client',
  } = req.validatedBody;

  await assertAccess(meeting, req.userId, invite);

  const col = await getCollection(COLLECTIONS.TRANSCRIPTS);
  const now = new Date();

  // Duplicate prevention using clientSegmentId
  if (clientSegmentId) {
    const existing = await col.findOne({ meetingId: meeting._id, clientSegmentId });
    if (existing) {
      return res.json({ success: true, duplicate: true, transcript: formatTranscript(existing) });
    }
  }

  const normalizedLang = normalizeLanguage(language) || 'auto';

  const doc = {
    meetingId: meeting._id,
    speakerId: req.userId, // Always bound to authenticated LiveKit participant user
    speakerName: req.user.name,
    speakerAvatar: req.user.avatarUrl || '',
    text: text.trim(),
    language: normalizedLang,
    detectedLanguage,
    startTime: Number(startTime),
    endTime: Number(endTime || startTime),
    timestamp: now,
    isFinal: Boolean(isFinal),
    confidence: null,
    source,
    ...(clientSegmentId ? { clientSegmentId } : {}),
    createdAt: now,
  };

  const result = await col.insertOne(doc);
  res.status(201).json({
    success: true,
    transcript: formatTranscript({ ...doc, _id: result.insertedId }),
  });
});

export const transcribeAudioChunk = asyncHandler(async (req, res) => {
  const meeting = await findMeeting(req.params.id);
  const inviteToken = typeof req.body?.invite === 'string' ? req.body.invite : '';
  await assertAccess(meeting, req.userId, inviteToken);

  if (!req.file) {
    throw new ApiError(400, 'Audio chunk file is required.');
  }

  if (!env.aiWorkerUrl) {
    throw new ApiError(
      503,
      'AI transcription worker is not configured. Set AI_WORKER_URL in backend/.env and start ai-worker.'
    );
  }

  const language =
    normalizeLanguage(req.body?.language) ||
    normalizeLanguage(req.user.preferredLanguage) ||
    'auto';
  const startTime = Number(req.body?.startTime || 0);
  const endTime = Number(req.body?.endTime || startTime);
  const clientSegmentId = req.body?.clientSegmentId ? String(req.body.clientSegmentId) : undefined;

  const col = await getCollection(COLLECTIONS.TRANSCRIPTS);
  if (clientSegmentId) {
    const existing = await col.findOne({ meetingId: meeting._id, clientSegmentId });
    if (existing) {
      return res.json({ success: true, duplicate: true, transcript: formatTranscript(existing) });
    }
  }

  // Forward audio chunk to Python FastAPI worker
  const form = new FormData();
  const blob = new Blob([req.file.buffer], { type: req.file.mimetype || 'audio/webm' });
  form.append('audio', blob, req.file.originalname || 'chunk.webm');
  form.append('language', language);
  form.append('meeting_id', meeting._id.toString());
  form.append('speaker_id', req.userId.toString());
  form.append('speaker_name', req.user.name);
  form.append('start_time', String(startTime));
  form.append('end_time', String(endTime));

  const headers = {};
  if (env.aiWorkerKey) headers['X-Worker-Key'] = env.aiWorkerKey;

  let workerRes;
  try {
    workerRes = await fetch(`${env.aiWorkerUrl.replace(/\/+$/, '')}/api/transcribe`, {
      method: 'POST',
      headers,
      body: form,
    });
  } catch (err) {
    throw new ApiError(503, `Could not reach AI transcription worker: ${err.message}`);
  }

  const workerData = await workerRes.json().catch(() => ({}));
  if (!workerRes.ok) {
    throw new ApiError(
      workerRes.status >= 500 ? 503 : workerRes.status,
      workerData?.detail || 'AI worker failed to transcribe audio chunk.'
    );
  }

  if (workerData.skipped || !workerData.text || !workerData.text.trim()) {
    return res.json({
      success: true,
      skipped: true,
      reason: workerData.reason || 'no_speech_detected',
    });
  }

  const now = new Date();
  const doc = {
    meetingId: meeting._id,
    speakerId: req.userId,
    speakerName: req.user.name,
    speakerAvatar: req.user.avatarUrl || '',
    text: workerData.text.trim(),
    language: normalizeLanguage(workerData.language) || language,
    detectedLanguage: workerData.detected_language || null,
    startTime,
    endTime: Number(workerData.endTime || endTime || startTime),
    timestamp: now,
    isFinal: true,
    confidence: typeof workerData.confidence === 'number' ? workerData.confidence : null,
    source: 'ai-worker',
    ...(clientSegmentId ? { clientSegmentId } : {}),
    createdAt: now,
  };

  try {
    const result = await col.insertOne(doc);
    return res.status(201).json({
      success: true,
      transcript: formatTranscript({ ...doc, _id: result.insertedId }),
    });
  } catch (err) {
    // Handle concurrent duplicate insert gracefully
    if (err?.code === 11000 && clientSegmentId) {
      const existing = await col.findOne({ meetingId: meeting._id, clientSegmentId });
      if (existing) {
        return res.json({ success: true, duplicate: true, transcript: formatTranscript(existing) });
      }
    }
    throw err;
  }
});

export const exportTranscriptTxt = asyncHandler(async (req, res) => {
  const meeting = await findMeeting(req.params.id);
  const inviteToken = typeof req.query.invite === 'string' ? req.query.invite : '';
  await assertAccess(meeting, req.userId, inviteToken);

  const docs = await (await getCollection(COLLECTIONS.TRANSCRIPTS))
    .find({ meetingId: meeting._id, isFinal: true })
    .sort({ startTime: 1, createdAt: 1 })
    .toArray();

  const header = [
    `MeetDoc AI — Transcript`,
    `Meeting: ${meeting.title} (${meeting.roomCode})`,
    `Date: ${new Date(meeting.startedAt || meeting.createdAt).toLocaleString()}`,
    `Lines: ${docs.length}`,
    `${'='.repeat(56)}`,
    '',
  ].join('\n');

  const body = docs
    .map((d) => `[${formatSeconds(d.startTime)}] ${d.speakerName} (${d.language || 'auto'}): ${d.text}`)
    .join('\n\n');

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="meetdoc-${meeting.roomCode}-transcript.txt"`);
  res.send(header + (body || 'No transcript lines recorded for this meeting.'));
});
