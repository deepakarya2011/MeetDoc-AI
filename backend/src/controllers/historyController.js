import { ObjectId } from 'mongodb';
import { COLLECTIONS, getCollection } from '../config/db.js';
import { ApiError, asyncHandler } from '../utils/errors.js';
import { languageFilterQuery } from '../utils/language.js';
import { normalizeRoomCode } from '../utils/meetingCode.js';
import { generateTranscriptPdf } from '../utils/pdfExport.js';

function escapeRegex(str = '') {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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

async function getAccessibleMeetingIds(userId) {
  const participants = await (await getCollection(COLLECTIONS.PARTICIPANTS))
    .find({ userId }, { projection: { meetingId: 1 } })
    .toArray();
  const joinedIds = participants.map((p) => p.meetingId);
  const hosted = await (await getCollection(COLLECTIONS.MEETINGS))
    .find({ hostId: userId }, { projection: { _id: 1 } })
    .toArray();
  const map = new Map();
  for (const id of joinedIds) map.set(id.toString(), id);
  for (const m of hosted) map.set(m._id.toString(), m._id);
  return [...map.values()];
}

async function findMeeting(identifier) {
  const meetings = await getCollection(COLLECTIONS.MEETINGS);
  if (ObjectId.isValid(identifier) && String(new ObjectId(identifier)) === identifier) {
    const byId = await meetings.findOne({ _id: new ObjectId(identifier) });
    if (byId) return byId;
  }
  return meetings.findOne({ roomCode: normalizeRoomCode(identifier) });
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

export const getHistoryMeetings = asyncHandler(async (req, res) => {
  const userId = req.userId;
  const {
    search = '',
    status = 'all',
    participant = '',
    dateFrom = '',
    dateTo = '',
    sort = 'newest',
    page = '1',
    limit = '15',
  } = req.query;

  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(50, Math.max(1, Number(limit) || 15));
  const skip = (pageNum - 1) * limitNum;

  const accessibleIds = await getAccessibleMeetingIds(userId);
  if (accessibleIds.length === 0) {
    return res.json({
      success: true,
      meetings: [],
      pagination: { page: pageNum, limit: limitNum, total: 0, hasMore: false },
    });
  }

  let candidateIds = accessibleIds;

  // Filter by participant name or email
  if (String(participant).trim()) {
    const pRegex = new RegExp(escapeRegex(String(participant).trim()), 'i');
    const matches = await (await getCollection(COLLECTIONS.PARTICIPANTS))
      .find(
        {
          meetingId: { $in: accessibleIds },
          $or: [{ name: pRegex }, { email: pRegex }],
        },
        { projection: { meetingId: 1 } }
      )
      .toArray();
    candidateIds = [...new Map(matches.map((m) => [m.meetingId.toString(), m.meetingId])).values()];
    if (candidateIds.length === 0) {
      return res.json({
        success: true,
        meetings: [],
        pagination: { page: pageNum, limit: limitNum, total: 0, hasMore: false },
      });
    }
  }

  const filter = { _id: { $in: candidateIds } };

  if (status && ['scheduled', 'active', 'completed'].includes(String(status))) {
    filter.status = String(status);
  }

  if (String(search).trim()) {
    const regex = new RegExp(escapeRegex(String(search).trim()), 'i');
    filter.$or = [{ title: regex }, { description: regex }, { roomCode: regex }, { hostName: regex }];
  }

  if (dateFrom || dateTo) {
    filter.scheduledAt = {};
    if (dateFrom) {
      const from = new Date(String(dateFrom));
      if (!Number.isNaN(from.getTime())) filter.scheduledAt.$gte = from;
    }
    if (dateTo) {
      const to = new Date(String(dateTo));
      if (!Number.isNaN(to.getTime())) {
        to.setHours(23, 59, 59, 999);
        filter.scheduledAt.$lte = to;
      }
    }
    if (Object.keys(filter.scheduledAt).length === 0) delete filter.scheduledAt;
  }

  const sortOrder = sort === 'oldest' ? 1 : -1;
  const meetingsCol = await getCollection(COLLECTIONS.MEETINGS);

  const [total, docs] = await Promise.all([
    meetingsCol.countDocuments(filter),
    meetingsCol
      .find(filter)
      .sort({ scheduledAt: sortOrder, createdAt: sortOrder })
      .skip(skip)
      .limit(limitNum)
      .toArray(),
  ]);

  const docIds = docs.map((d) => d._id);
  let transcriptCounts = new Map();
  let summarySet = new Set();

  if (docIds.length) {
    const [tAgg, summaries] = await Promise.all([
      await (await getCollection(COLLECTIONS.TRANSCRIPTS))
        .aggregate([
          { $match: { meetingId: { $in: docIds } } },
          { $group: { _id: '$meetingId', count: { $sum: 1 } } },
        ])
        .toArray(),
      await (await getCollection(COLLECTIONS.AI_SUMMARIES))
        .find({ meetingId: { $in: docIds } }, { projection: { meetingId: 1 } })
        .toArray(),
    ]);

    for (const row of tAgg) transcriptCounts.set(row._id.toString(), row.count);
    for (const s of summaries) summarySet.add(s.meetingId.toString());
  }

  const meetings = docs.map((m) => {
    const idStr = m._id.toString();
    const transcriptCount = transcriptCounts.get(idStr) || 0;
    return {
      id: idStr,
      roomCode: m.roomCode,
      title: m.title,
      description: m.description || '',
      status: m.status,
      isPrivate: Boolean(m.isPrivate),
      hostName: m.hostName || 'Host',
      hostAvatar: m.hostAvatar || '',
      isHost: m.hostId?.toString() === userId.toString(),
      scheduledAt: m.scheduledAt,
      startedAt: m.startedAt || null,
      endedAt: m.endedAt || null,
      durationSeconds: m.durationSeconds || 0,
      participantCount: m.participantCount || 1,
      transcriptCount,
      hasTranscript: transcriptCount > 0,
      hasSummary: Boolean(m.hasSummary) || summarySet.has(idStr),
    };
  });

  res.json({
    success: true,
    meetings,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      hasMore: skip + meetings.length < total,
    },
  });
});

export const searchTranscriptsGlobal = asyncHandler(async (req, res) => {
  const {
    q = '',
    speaker = '',
    language = 'all',
    dateFrom = '',
    dateTo = '',
    page = '1',
    limit = '25',
  } = req.query;

  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(50, Math.max(1, Number(limit) || 25));
  const skip = (pageNum - 1) * limitNum;

  const accessibleIds = await getAccessibleMeetingIds(req.userId);
  if (accessibleIds.length === 0) {
    return res.json({
      success: true,
      results: [],
      pagination: { page: pageNum, limit: limitNum, total: 0, hasMore: false },
    });
  }

  const filter = { meetingId: { $in: accessibleIds } };

  const rawQuery = String(q).trim();
  if (rawQuery) {
    // Support exact phrase wrapped in quotes or standard substring/word match
    const unquoted =
      rawQuery.startsWith('"') && rawQuery.endsWith('"') && rawQuery.length > 2
        ? rawQuery.slice(1, -1)
        : rawQuery;
    filter.text = new RegExp(escapeRegex(unquoted), 'i');
  }

  if (String(speaker).trim()) {
    filter.speakerName = new RegExp(escapeRegex(String(speaker).trim()), 'i');
  }

  if (language && String(language).toLowerCase() !== 'all') {
    filter.language = languageFilterQuery(language);
  }

  if (dateFrom || dateTo) {
    filter.timestamp = {};
    if (dateFrom) {
      const from = new Date(String(dateFrom));
      if (!Number.isNaN(from.getTime())) filter.timestamp.$gte = from;
    }
    if (dateTo) {
      const to = new Date(String(dateTo));
      if (!Number.isNaN(to.getTime())) {
        to.setHours(23, 59, 59, 999);
        filter.timestamp.$lte = to;
      }
    }
    if (Object.keys(filter.timestamp).length === 0) delete filter.timestamp;
  }

  const transcriptsCol = await getCollection(COLLECTIONS.TRANSCRIPTS);
  const [total, docs] = await Promise.all([
    transcriptsCol.countDocuments(filter),
    transcriptsCol
      .find(filter)
      .sort({ timestamp: -1, createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .toArray(),
  ]);

  const meetingIds = [...new Set(docs.map((d) => d.meetingId.toString()))].map(
    (id) => new ObjectId(id)
  );
  const meetingMap = new Map();
  if (meetingIds.length) {
    const meetingDocs = await (await getCollection(COLLECTIONS.MEETINGS))
      .find({ _id: { $in: meetingIds } }, { projection: { title: 1, roomCode: 1 } })
      .toArray();
    for (const m of meetingDocs) meetingMap.set(m._id.toString(), m);
  }

  const results = docs.map((d) => {
    const m = meetingMap.get(d.meetingId.toString());
    return {
      id: d._id.toString(),
      meetingId: d.meetingId.toString(),
      roomCode: m?.roomCode || '',
      meetingTitle: m?.title || 'Untitled Meeting',
      speakerId: d.speakerId?.toString(),
      speakerName: d.speakerName,
      speakerAvatar: d.speakerAvatar || '',
      text: d.text,
      language: d.language || 'auto',
      startTime: Number(d.startTime || 0),
      timestamp: d.timestamp || d.createdAt,
    };
  });

  res.json({
    success: true,
    results,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      hasMore: skip + results.length < total,
    },
  });
});

export const getMeetingArchive = asyncHandler(async (req, res) => {
  const meeting = await findMeeting(req.params.id);
  await assertAccess(meeting, req.userId);

  const [participants, aiSummary, actionItems, transcriptCount] = await Promise.all([
    await (await getCollection(COLLECTIONS.PARTICIPANTS))
      .find({ meetingId: meeting._id })
      .sort({ role: 1, joinedAt: 1 })
      .toArray(),
    await (await getCollection(COLLECTIONS.AI_SUMMARIES)).findOne({ meetingId: meeting._id }),
    await (await getCollection(COLLECTIONS.ACTION_ITEMS))
      .find({ meetingId: meeting._id })
      .sort({ createdAt: 1 })
      .toArray(),
    await (await getCollection(COLLECTIONS.TRANSCRIPTS)).countDocuments({ meetingId: meeting._id }),
  ]);

  res.json({
    success: true,
    meeting: {
      id: meeting._id.toString(),
      roomCode: meeting.roomCode,
      title: meeting.title,
      description: meeting.description || '',
      status: meeting.status,
      isPrivate: Boolean(meeting.isPrivate),
      hostName: meeting.hostName || 'Host',
      hostAvatar: meeting.hostAvatar || '',
      scheduledAt: meeting.scheduledAt,
      startedAt: meeting.startedAt || null,
      endedAt: meeting.endedAt || null,
      durationSeconds: meeting.durationSeconds || 0,
      transcriptCount,
    },
    participants: participants.map((p) => ({
      id: p.userId.toString(),
      name: p.name,
      email: p.email,
      avatarUrl: p.avatarUrl || '',
      role: p.role,
      joinedAt: p.joinedAt,
      leftAt: p.leftAt || null,
    })),
    aiSummary: aiSummary
      ? {
          id: aiSummary._id.toString(),
          shortSummary: aiSummary.shortSummary || '',
          detailedSummary: aiSummary.detailedSummary || '',
          highlights: aiSummary.highlights || [],
          keyDecisions: aiSummary.keyDecisions || [],
          speakerSummaries: aiSummary.speakerSummaries || [],
          createdAt: aiSummary.createdAt,
        }
      : null,
    actionItems: actionItems.map((a) => ({
      id: a._id.toString(),
      title: a.title,
      assigneeName: a.assigneeName || '',
      status: a.status || 'pending',
      dueDate: a.dueDate || null,
    })),
  });
});

export const exportMeetingTranscript = asyncHandler(async (req, res) => {
  const format = String(req.query.format || 'txt').toLowerCase();
  if (!['txt', 'json', 'pdf'].includes(format)) {
    throw new ApiError(400, 'Invalid export format. Use txt, json, or pdf.');
  }

  const meeting = await findMeeting(req.params.id);
  await assertAccess(meeting, req.userId);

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

  if (format === 'pdf') {
    return generateTranscriptPdf({ meeting, participants, transcripts, res });
  }

  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="meetdoc-${meeting.roomCode}-transcript.json"`
    );
    return res.send(
      JSON.stringify(
        {
          product: 'MeetDoc AI',
          meeting: {
            id: meeting._id.toString(),
            roomCode: meeting.roomCode,
            title: meeting.title,
            description: meeting.description || '',
            status: meeting.status,
            scheduledAt: meeting.scheduledAt,
            startedAt: meeting.startedAt || null,
            endedAt: meeting.endedAt || null,
            durationSeconds: meeting.durationSeconds || 0,
          },
          participants: participants.map((p) => ({
            name: p.name,
            email: p.email,
            role: p.role,
          })),
          transcripts: transcripts.map((t) => ({
            speakerName: t.speakerName,
            text: t.text,
            language: t.language || 'auto',
            startTime: Number(t.startTime || 0),
            endTime: Number(t.endTime || 0),
            timestamp: t.timestamp || t.createdAt,
            isFinal: Boolean(t.isFinal),
          })),
        },
        null,
        2
      )
    );
  }

  // TXT export
  const header = [
    'MeetDoc AI — Meeting Transcript',
    `Meeting: ${meeting.title} (${meeting.roomCode})`,
    `Date: ${new Date(meeting.startedAt || meeting.scheduledAt || meeting.createdAt).toLocaleString()}`,
    `Duration: ${meeting.durationSeconds ? formatSeconds(meeting.durationSeconds) : 'N/A'}`,
    `Participants: ${participants.map((p) => p.name).join(', ') || meeting.hostName || 'Host'}`,
    `Lines: ${transcripts.length}`,
    '='.repeat(60),
    '',
  ].join('\n');

  const body = transcripts
    .map((t) => `[${formatSeconds(t.startTime)}] ${t.speakerName} (${t.language || 'auto'}): ${t.text}`)
    .join('\n\n');

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="meetdoc-${meeting.roomCode}-transcript.txt"`
  );
  return res.send(header + (body || 'No transcript lines recorded for this meeting.'));
});
