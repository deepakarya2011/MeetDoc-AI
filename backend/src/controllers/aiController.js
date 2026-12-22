import { ObjectId } from 'mongodb';
import { COLLECTIONS, getCollection } from '../config/db.js';
import { ApiError, asyncHandler } from '../utils/errors.js';
import {
  answerGroundedQuestion,
  generateFollowUpEmail,
  generateStructuredSummary,
  isGeminiConfigured,
} from '../utils/gemini.js';
import { normalizeRoomCode } from '../utils/meetingCode.js';

async function findMeeting(identifier) {
  const meetings = await getCollection(COLLECTIONS.MEETINGS);
  if (ObjectId.isValid(identifier) && String(new ObjectId(identifier)) === identifier) {
    const byId = await meetings.findOne({ _id: new ObjectId(identifier) });
    if (byId) return byId;
  }
  return meetings.findOne({ roomCode: normalizeRoomCode(identifier) });
}

async function getAccessibleMeetingIds(userId) {
  const [links, hosted] = await Promise.all([
    await (await getCollection(COLLECTIONS.PARTICIPANTS))
      .find({ userId }, { projection: { meetingId: 1 } })
      .toArray(),
    await (await getCollection(COLLECTIONS.MEETINGS))
      .find({ hostId: userId }, { projection: { _id: 1 } })
      .toArray(),
  ]);
  const map = new Map();
  for (const l of links) map.set(l.meetingId.toString(), l.meetingId);
  for (const m of hosted) map.set(m._id.toString(), m._id);
  return [...map.values()];
}

async function assertAccess(meeting, userId) {
  if (!meeting) throw new ApiError(404, 'Meeting not found.');
  if (meeting.hostId.toString() === userId.toString()) return;
  if (!meeting.isPrivate) return;
  const participant = await (await getCollection(COLLECTIONS.PARTICIPANTS)).findOne({
    meetingId: meeting._id,
    userId,
  });
  if (!participant) throw new ApiError(403, 'You do not have access to this meeting.');
}

function formatSummary(doc) {
  if (!doc) return null;
  return {
    id: doc._id.toString(),
    meetingId: doc.meetingId.toString(),
    executiveSummary: doc.executiveSummary || '',
    shortSummary: doc.shortSummary || '',
    detailedSummary: doc.detailedSummary || '',
    speakerSummaries: doc.speakerSummaries || [],
    highlights: doc.highlights || [],
    keyDecisions: doc.keyDecisions || [],
    deadlines: doc.deadlines || [],
    unresolvedQuestions: doc.unresolvedQuestions || [],
    nextSteps: doc.nextSteps || [],
    provider: doc.provider || 'gemini',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt || doc.createdAt,
  };
}

function formatActionItem(doc, meetingTitle = '') {
  return {
    id: doc._id.toString(),
    meetingId: doc.meetingId ? doc.meetingId.toString() : null,
    meetingTitle: doc.meetingTitle || meetingTitle || '',
    roomCode: doc.roomCode || '',
    title: doc.title,
    description: doc.description || '',
    assigneeName: doc.assigneeName || '',
    dueDate: doc.dueDate || null,
    priority: doc.priority || 'medium',
    status: doc.status || 'pending', // pending | in_progress | completed
    source: doc.source || 'manual',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt || doc.createdAt,
  };
}

export async function generateSummaryForMeeting(meeting, { force = false } = {}) {
  const summariesCol = await getCollection(COLLECTIONS.AI_SUMMARIES);
  if (!force) {
    const existing = await summariesCol.findOne({ meetingId: meeting._id });
    if (existing) return existing;
  }

  const [participants, transcripts] = await Promise.all([
    await (await getCollection(COLLECTIONS.PARTICIPANTS))
      .find({ meetingId: meeting._id })
      .sort({ role: 1, joinedAt: 1 })
      .toArray(),
    await (await getCollection(COLLECTIONS.TRANSCRIPTS))
      .find({ meetingId: meeting._id })
      .sort({ startTime: 1, createdAt: 1 })
      .toArray(),
  ]);

  if (!transcripts.length) {
    throw new ApiError(400, 'No transcript lines are available for this meeting yet.');
  }

  const ai = await generateStructuredSummary({ meeting, participants, transcripts });
  const now = new Date();

  const summaryDoc = {
    meetingId: meeting._id,
    executiveSummary: ai.executiveSummary || '',
    shortSummary: ai.shortSummary || '',
    detailedSummary: ai.detailedSummary || '',
    speakerSummaries: Array.isArray(ai.speakerSummaries) ? ai.speakerSummaries : [],
    highlights: Array.isArray(ai.highlights) ? ai.highlights : [],
    keyDecisions: Array.isArray(ai.keyDecisions) ? ai.keyDecisions : [],
    deadlines: Array.isArray(ai.deadlines) ? ai.deadlines : [],
    unresolvedQuestions: Array.isArray(ai.unresolvedQuestions) ? ai.unresolvedQuestions : [],
    nextSteps: Array.isArray(ai.nextSteps) ? ai.nextSteps : [],
    provider: 'gemini',
    updatedAt: now,
  };

  await summariesCol.updateOne(
    { meetingId: meeting._id },
    { $set: summaryDoc, $setOnInsert: { createdAt: now } },
    { upsert: true }
  );

  // Sync extracted action items without duplicating on regenerate if already present
  const actionCol = await getCollection(COLLECTIONS.ACTION_ITEMS);
  if (force) {
    await actionCol.deleteMany({ meetingId: meeting._id, source: 'ai' });
  }
  const existingAiCount = await actionCol.countDocuments({ meetingId: meeting._id, source: 'ai' });
  if (existingAiCount === 0 && Array.isArray(ai.actionItems) && ai.actionItems.length > 0) {
    const taskDocs = ai.actionItems
      .filter((item) => item?.title)
      .map((item) => ({
        meetingId: meeting._id,
        roomCode: meeting.roomCode,
        meetingTitle: meeting.title,
        ownerId: meeting.hostId,
        title: String(item.title).trim(),
        description: String(item.description || '').trim(),
        assigneeName: item.assigneeName ? String(item.assigneeName).trim() : '',
        dueDate: item.dueDate ? String(item.dueDate).trim() : null,
        priority: ['high', 'medium', 'low'].includes(item.priority) ? item.priority : 'medium',
        status: 'pending',
        source: 'ai',
        createdAt: now,
        updatedAt: now,
      }));
    if (taskDocs.length) await actionCol.insertMany(taskDocs);
  }

  await (await getCollection(COLLECTIONS.MEETINGS)).updateOne(
    { _id: meeting._id },
    { $set: { hasSummary: true, updatedAt: now } }
  );

  return summariesCol.findOne({ meetingId: meeting._id });
}

export const getAiStatus = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    geminiConfigured: isGeminiConfigured(),
    provider: 'gemini',
  });
});

export const getMeetingSummary = asyncHandler(async (req, res) => {
  const meeting = await findMeeting(req.params.id);
  await assertAccess(meeting, req.userId);
  const doc = await (await getCollection(COLLECTIONS.AI_SUMMARIES)).findOne({ meetingId: meeting._id });
  res.json({
    success: true,
    summary: formatSummary(doc),
  });
});

export const createMeetingSummary = asyncHandler(async (req, res) => {
  const meeting = await findMeeting(req.params.id);
  await assertAccess(meeting, req.userId);
  const force = Boolean(req.body?.force);
  const doc = await generateSummaryForMeeting(meeting, { force });
  res.json({
    success: true,
    summary: formatSummary(doc),
  });
});

export const createFollowUpEmail = asyncHandler(async (req, res) => {
  const meeting = await findMeeting(req.params.id);
  await assertAccess(meeting, req.userId);

  const [participants, summaryDoc, actionItems] = await Promise.all([
    await (await getCollection(COLLECTIONS.PARTICIPANTS)).find({ meetingId: meeting._id }).toArray(),
    await (await getCollection(COLLECTIONS.AI_SUMMARIES)).findOne({ meetingId: meeting._id }),
    await (await getCollection(COLLECTIONS.ACTION_ITEMS)).find({ meetingId: meeting._id }).toArray(),
  ]);

  if (!summaryDoc) {
    throw new ApiError(400, 'Generate the AI meeting summary first before drafting a follow-up email.');
  }

  const email = await generateFollowUpEmail({
    meeting,
    summary: summaryDoc,
    actionItems,
    participants,
  });

  res.json({ success: true, email });
});

export const askAiAssistant = asyncHandler(async (req, res) => {
  const { question, meetingId = '' } = req.validatedBody;
  const userId = req.userId;

  let targetMeetingIds = [];
  if (meetingId) {
    const meeting = await findMeeting(meetingId);
    await assertAccess(meeting, userId);
    targetMeetingIds = [meeting._id];
  } else {
    targetMeetingIds = await getAccessibleMeetingIds(userId);
  }

  if (targetMeetingIds.length === 0) {
    return res.json({
      success: true,
      answer: 'I could not find any accessible meetings or transcripts yet. Once you record a meeting, ask me anything about it.',
      found: false,
      references: [],
    });
  }

  // Fetch recent transcript lines across authorized meetings and score relevance
  const rawTranscripts = await (await getCollection(COLLECTIONS.TRANSCRIPTS))
    .find({ meetingId: { $in: targetMeetingIds } })
    .sort({ timestamp: -1 })
    .limit(400)
    .toArray();

  if (rawTranscripts.length === 0) {
    return res.json({
      success: true,
      answer: 'There are no saved transcript lines in the selected meeting scope yet.',
      found: false,
      references: [],
    });
  }

  const meetingDocs = await (await getCollection(COLLECTIONS.MEETINGS))
    .find({ _id: { $in: targetMeetingIds } }, { projection: { title: 1, roomCode: 1 } })
    .toArray();
  const meetingMap = new Map(meetingDocs.map((m) => [m._id.toString(), m]));

  const tokens = question
    .toLowerCase()
    .split(/[^a-z0-9\u0900-\u097f]+/)
    .filter((w) => w.length >= 3);

  const scored = rawTranscripts.map((t) => {
    const haystack = `${t.speakerName || ''} ${t.text || ''}`.toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (haystack.includes(tok)) score += 1;
    }
    const m = meetingMap.get(t.meetingId.toString());
    return {
      score,
      id: t._id.toString(),
      meetingId: t.meetingId.toString(),
      roomCode: m?.roomCode || '',
      meetingTitle: m?.title || 'Meeting',
      speakerName: t.speakerName || 'Speaker',
      speakerAvatar: t.speakerAvatar || '',
      startTime: Number(t.startTime || 0),
      text: t.text,
      language: t.language || 'auto',
    };
  });

  // Sort by relevance score, fall back to chronological if single meeting
  scored.sort((a, b) => b.score - a.score || a.startTime - b.startTime);
  const candidateLines = scored.slice(0, 35);

  const result = await answerGroundedQuestion({ question, candidateLines });
  const refIndices = Array.isArray(result.referenceIndices) ? result.referenceIndices : [];
  const references = refIndices
    .map((idx) => candidateLines[Number(idx) - 1])
    .filter(Boolean)
    .map((r) => ({
      id: r.id,
      meetingId: r.meetingId,
      roomCode: r.roomCode,
      meetingTitle: r.meetingTitle,
      speakerName: r.speakerName,
      speakerAvatar: r.speakerAvatar,
      startTime: r.startTime,
      excerpt: r.text,
      language: r.language,
    }));

  res.json({
    success: true,
    answer: result.answer || 'Information not found in the provided transcripts.',
    found: Boolean(result.found),
    references,
  });
});

// Action Items CRUD
export const listActionItems = asyncHandler(async (req, res) => {
  const accessibleIds = await getAccessibleMeetingIds(req.userId);
  const filter = {
    $or: [{ ownerId: req.userId }, ...(accessibleIds.length ? [{ meetingId: { $in: accessibleIds } }] : [])],
  };

  if (req.query.meetingId) {
    const m = await findMeeting(String(req.query.meetingId));
    if (m) {
      await assertAccess(m, req.userId);
      filter.meetingId = m._id;
    }
  }
  if (req.query.status && ['pending', 'in_progress', 'completed'].includes(String(req.query.status))) {
    filter.status = String(req.query.status);
  }
  if (req.query.assignee && String(req.query.assignee).trim()) {
    const safe = String(req.query.assignee).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.assigneeName = new RegExp(safe, 'i');
  }

  const docs = await (await getCollection(COLLECTIONS.ACTION_ITEMS))
    .find(filter)
    .sort({ createdAt: -1 })
    .limit(200)
    .toArray();

  res.json({
    success: true,
    actionItems: docs.map((d) => formatActionItem(d)),
  });
});

export const createActionItem = asyncHandler(async (req, res) => {
  const { title, description = '', meetingId = '', assigneeName = '', dueDate = null, priority = 'medium' } =
    req.validatedBody;

  let meeting = null;
  if (meetingId) {
    meeting = await findMeeting(meetingId);
    await assertAccess(meeting, req.userId);
  }

  const now = new Date();
  const doc = {
    meetingId: meeting ? meeting._id : null,
    roomCode: meeting?.roomCode || '',
    meetingTitle: meeting?.title || '',
    ownerId: req.userId,
    title: title.trim(),
    description: description.trim(),
    assigneeName: assigneeName.trim(),
    dueDate: dueDate || null,
    priority,
    status: 'pending',
    source: 'manual',
    createdAt: now,
    updatedAt: now,
  };

  const result = await (await getCollection(COLLECTIONS.ACTION_ITEMS)).insertOne(doc);
  res.status(201).json({
    success: true,
    actionItem: formatActionItem({ ...doc, _id: result.insertedId }),
  });
});

export const updateActionItem = asyncHandler(async (req, res) => {
  const { taskId } = req.params;
  if (!ObjectId.isValid(taskId)) throw new ApiError(400, 'Invalid action item ID.');

  const col = await getCollection(COLLECTIONS.ACTION_ITEMS);
  const existing = await col.findOne({ _id: new ObjectId(taskId) });
  if (!existing) throw new ApiError(404, 'Action item not found.');

  if (existing.meetingId) {
    const meeting = await (await getCollection(COLLECTIONS.MEETINGS)).findOne({ _id: existing.meetingId });
    await assertAccess(meeting, req.userId);
  } else if (existing.ownerId?.toString() !== req.userId.toString()) {
    throw new ApiError(403, 'Access denied.');
  }

  const updates = { updatedAt: new Date() };
  const { title, description, assigneeName, dueDate, priority, status } = req.validatedBody;
  if (typeof title === 'string') updates.title = title.trim();
  if (typeof description === 'string') updates.description = description.trim();
  if (typeof assigneeName === 'string') updates.assigneeName = assigneeName.trim();
  if (dueDate !== undefined) updates.dueDate = dueDate || null;
  if (priority) updates.priority = priority;
  if (status) updates.status = status;

  await col.updateOne({ _id: existing._id }, { $set: updates });
  const updated = await col.findOne({ _id: existing._id });
  res.json({ success: true, actionItem: formatActionItem(updated) });
});

export const deleteActionItem = asyncHandler(async (req, res) => {
  const { taskId } = req.params;
  if (!ObjectId.isValid(taskId)) throw new ApiError(400, 'Invalid action item ID.');

  const col = await getCollection(COLLECTIONS.ACTION_ITEMS);
  const existing = await col.findOne({ _id: new ObjectId(taskId) });
  if (!existing) throw new ApiError(404, 'Action item not found.');

  if (existing.meetingId) {
    const meeting = await (await getCollection(COLLECTIONS.MEETINGS)).findOne({ _id: existing.meetingId });
    await assertAccess(meeting, req.userId);
  } else if (existing.ownerId?.toString() !== req.userId.toString()) {
    throw new ApiError(403, 'Access denied.');
  }

  await col.deleteOne({ _id: existing._id });
  res.json({ success: true });
});
