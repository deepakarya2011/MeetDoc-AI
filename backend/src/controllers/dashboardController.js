import { COLLECTIONS, getCollection } from '../config/db.js';
import { asyncHandler } from '../utils/errors.js';

export const getDashboardOverview = asyncHandler(async (req, res) => {
  const userId = req.userId;
  const now = new Date();

  const meetingsCol = await getCollection(COLLECTIONS.MEETINGS);
  const participantsCol = await getCollection(COLLECTIONS.PARTICIPANTS);
  const transcriptsCol = await getCollection(COLLECTIONS.TRANSCRIPTS);
  const summariesCol = await getCollection(COLLECTIONS.AI_SUMMARIES);
  const actionItemsCol = await getCollection(COLLECTIONS.ACTION_ITEMS);

  // Meetings where user is host or participant
  const participantLinks = await participantsCol
    .find({ userId }, { projection: { meetingId: 1 } })
    .toArray();
  const joinedMeetingIds = participantLinks.map((p) => p.meetingId);

  const accessQuery = joinedMeetingIds.length
    ? { $or: [{ hostId: userId }, { _id: { $in: joinedMeetingIds } }] }
    : { hostId: userId };

  const [
    totalMeetings,
    upcomingMeetings,
    recentMeetings,
    allUserMeetings,
    pendingActionItems,
    recentActionItems,
  ] = await Promise.all([
    meetingsCol.countDocuments(accessQuery),
    meetingsCol
      .find({ ...accessQuery, status: { $in: ['scheduled', 'active'] }, scheduledAt: { $gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) } })
      .sort({ status: 1, scheduledAt: 1 })
      .limit(5)
      .toArray(),
    meetingsCol
      .find({ ...accessQuery, status: 'completed' })
      .sort({ endedAt: -1, updatedAt: -1 })
      .limit(5)
      .toArray(),
    meetingsCol.find(accessQuery, { projection: { _id: 1, durationSeconds: 1 } }).toArray(),
    actionItemsCol.countDocuments({
      $or: [{ assigneeId: userId }, { ownerId: userId }],
      status: { $ne: 'done' },
    }),
    actionItemsCol
      .find({ $or: [{ assigneeId: userId }, { ownerId: userId }] })
      .sort({ createdAt: -1 })
      .limit(4)
      .toArray(),
  ]);

  const userMeetingIds = allUserMeetings.map((m) => m._id);
  const totalMinutes = Math.round(
    allUserMeetings.reduce((sum, m) => sum + (Number(m.durationSeconds) || 0), 0) / 60
  );

  let transcriptsCount = 0;
  let recentTranscripts = [];
  let aiInsights = [];

  if (userMeetingIds.length) {
    const [tCount, tList, sList] = await Promise.all([
      transcriptsCol.countDocuments({ meetingId: { $in: userMeetingIds } }),
      transcriptsCol
        .find({ meetingId: { $in: userMeetingIds } })
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
      summariesCol
        .find({ meetingId: { $in: userMeetingIds } })
        .sort({ createdAt: -1 })
        .limit(3)
        .toArray(),
    ]);
    transcriptsCount = tCount;
    recentTranscripts = tList.map((t) => ({
      id: t._id.toString(),
      meetingId: t.meetingId.toString(),
      speakerName: t.speakerName || 'Unknown Speaker',
      text: t.text,
      language: t.language || 'en',
      timestamp: t.startTime || 0,
      createdAt: t.createdAt,
    }));
    aiInsights = sList.map((s) => ({
      id: s._id.toString(),
      meetingId: s.meetingId.toString(),
      shortSummary: s.shortSummary,
      keyDecisions: s.keyDecisions || [],
      highlights: s.highlights || [],
      createdAt: s.createdAt,
    }));
  }

  const mapMeeting = (m) => ({
    id: m._id.toString(),
    title: m.title,
    description: m.description || '',
    roomCode: m.roomCode,
    status: m.status,
    hostName: m.hostName || 'Host',
    hostAvatar: m.hostAvatar || '',
    scheduledAt: m.scheduledAt,
    startedAt: m.startedAt,
    endedAt: m.endedAt,
    durationSeconds: m.durationSeconds || 0,
    participantCount: m.participantCount || 1,
    hasRecording: Boolean(m.hasRecording),
    hasSummary: Boolean(m.hasSummary),
    isHost: m.hostId?.toString() === userId.toString(),
  });

  res.json({
    success: true,
    stats: {
      totalMeetings,
      totalMinutes,
      transcriptsCount,
      pendingActionItems,
    },
    upcomingMeetings: upcomingMeetings.map(mapMeeting),
    recentMeetings: recentMeetings.map(mapMeeting),
    recentTranscripts,
    aiInsights,
    recentActionItems: recentActionItems.map((a) => ({
      id: a._id.toString(),
      title: a.title,
      status: a.status,
      dueDate: a.dueDate || null,
      meetingId: a.meetingId?.toString() || null,
    })),
  });
});
