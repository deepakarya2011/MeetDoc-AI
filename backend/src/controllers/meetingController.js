import { ObjectId } from 'mongodb';
import { COLLECTIONS, getCollection } from '../config/db.js';
import { env } from '../config/env.js';
import { ApiError, asyncHandler } from '../utils/errors.js';
import {
  closeLiveKitRoom,
  createMeetingAccessToken,
  ensureLiveKitRoom,
  isLiveKitConfigured,
} from '../utils/livekit.js';
import { isGeminiConfigured } from '../utils/gemini.js';
import { generateSummaryForMeeting } from './aiController.js';
import {
  generateInviteToken,
  generateRoomCode,
  normalizeRoomCode,
} from '../utils/meetingCode.js';

function getClientBaseUrl() {
  return env.clientUrl.split(',')[0].trim().replace(/\/+$/, '');
}

function formatMeeting(m, userId, hostUser = null) {
  const inviteToken = m.inviteToken || '';
  const baseUrl = getClientBaseUrl();
  return {
    id: m._id.toString(),
    roomCode: m.roomCode,
    title: m.title,
    description: m.description || '',
    status: m.status, // scheduled | active | completed
    isPrivate: Boolean(m.isPrivate),
    hostId: m.hostId?.toString(),
    host: hostUser
      ? {
          id: hostUser._id.toString(),
          name: hostUser.name,
          email: hostUser.email,
          avatarUrl: hostUser.avatarUrl || '',
        }
      : m.hostName
      ? { id: m.hostId?.toString(), name: m.hostName, avatarUrl: m.hostAvatar || '' }
      : null,
    isHost: m.hostId?.toString() === userId?.toString(),
    scheduledAt: m.scheduledAt,
    startedAt: m.startedAt || null,
    endedAt: m.endedAt || null,
    durationSeconds: m.durationSeconds || 0,
    participantCount: m.participantCount || 1,
    hasRecording: Boolean(m.hasRecording),
    hasSummary: Boolean(m.hasSummary),
    inviteUrl: `${baseUrl}/room/${m.roomCode}${inviteToken ? `?invite=${inviteToken}` : ''}`,
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
  };
}

async function findMeetingByIdentifier(identifier) {
  const meetings = await getCollection(COLLECTIONS.MEETINGS);
  if (ObjectId.isValid(identifier) && String(new ObjectId(identifier)) === identifier) {
    const byId = await meetings.findOne({ _id: new ObjectId(identifier) });
    if (byId) return byId;
  }
  const normalized = normalizeRoomCode(identifier);
  return meetings.findOne({ roomCode: normalized });
}

async function upsertParticipant(meetingId, user, role = 'participant') {
  const participants = await getCollection(COLLECTIONS.PARTICIPANTS);
  const now = new Date();
  const isGuest = Boolean(user.isGuest || user.role === 'guest');
  const effectiveRole = isGuest ? 'guest' : role;
  await participants.updateOne(
    { meetingId, userId: user._id },
    {
      $setOnInsert: {
        meetingId,
        userId: user._id,
        role: effectiveRole,
        isGuest,
        joinedAt: now,
        createdAt: now,
      },
      $set: {
        name: user.name,
        email: isGuest ? '' : user.email,
        avatarUrl: isGuest ? '' : user.avatarUrl || '',
        lastSeenAt: now,
        isOnline: true,
        updatedAt: now,
      },
    },
    { upsert: true }
  );

  const count = await participants.countDocuments({ meetingId });
  await (await getCollection(COLLECTIONS.MEETINGS)).updateOne(
    { _id: meetingId },
    { $set: { participantCount: count, updatedAt: now } }
  );
  return count;
}

async function checkRoomAccess(meeting, userId, inviteToken = '', isGuest = false) {
  if (!meeting) throw new ApiError(404, 'Meeting not found.');
  if (!isGuest && meeting.hostId.toString() === userId.toString()) return true;
  if (!meeting.isPrivate) return true;
  if (inviteToken && meeting.inviteToken && inviteToken === meeting.inviteToken) return true;

  const participant = await (await getCollection(COLLECTIONS.PARTICIPANTS)).findOne({
    meetingId: meeting._id,
    userId,
  });
  if (participant) return true;

  // Guests cannot match by email invitation records — they must use a valid invite token
  if (isGuest || !ObjectId.isValid(String(userId))) return false;

  const user = await (await getCollection(COLLECTIONS.USERS)).findOne(
    { _id: userId },
    { projection: { email: 1 } }
  );
  if (user?.email) {
    const invite = await (await getCollection(COLLECTIONS.INVITATIONS)).findOne({
      meetingId: meeting._id,
      email: user.email.toLowerCase(),
    });
    if (invite) return true;
  }

  return false;
}

export const listMeetings = asyncHandler(async (req, res) => {
  const userId = req.userId;
  const { status, search } = req.query;

  const participantsCol = await getCollection(COLLECTIONS.PARTICIPANTS);
  const links = await participantsCol
    .find({ userId }, { projection: { meetingId: 1 } })
    .toArray();
  const joinedIds = links.map((l) => l.meetingId);

  const filter = joinedIds.length
    ? { $or: [{ hostId: userId }, { _id: { $in: joinedIds } }] }
    : { hostId: userId };

  if (status && ['scheduled', 'active', 'completed'].includes(String(status))) {
    filter.status = String(status);
  }

  if (search && String(search).trim()) {
    const regex = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$and = [{ $or: [{ title: regex }, { roomCode: regex }, { description: regex }] }];
  }

  const docs = await (await getCollection(COLLECTIONS.MEETINGS))
    .find(filter)
    .sort({ scheduledAt: -1, createdAt: -1 })
    .limit(50)
    .toArray();

  res.json({
    success: true,
    meetings: docs.map((m) => formatMeeting(m, userId)),
  });
});

export const createMeeting = asyncHandler(async (req, res) => {
  const { title, description = '', mode = 'instant', scheduledAt, isPrivate = false, inviteEmails = [] } =
    req.validatedBody;

  const meetingsCol = await getCollection(COLLECTIONS.MEETINGS);
  let roomCode = generateRoomCode();
  // Ensure uniqueness
  while (await meetingsCol.findOne({ roomCode }, { projection: { _id: 1 } })) {
    roomCode = generateRoomCode();
  }

  const now = new Date();
  const isInstant = mode === 'instant';
  const scheduleDate = scheduledAt ? new Date(scheduledAt) : now;
  const inviteToken = generateInviteToken();

  const doc = {
    roomCode,
    title: title.trim(),
    description: description.trim(),
    status: isInstant ? 'active' : 'scheduled',
    isPrivate: Boolean(isPrivate),
    inviteToken,
    hostId: req.userId,
    hostName: req.user.name,
    hostAvatar: req.user.avatarUrl || '',
    scheduledAt: scheduleDate,
    startedAt: isInstant ? now : null,
    endedAt: null,
    durationSeconds: 0,
    participantCount: 1,
    hasRecording: false,
    hasSummary: false,
    createdAt: now,
    updatedAt: now,
  };

  const result = await meetingsCol.insertOne(doc);
  const meeting = { ...doc, _id: result.insertedId };

  // Record host as participant
  await upsertParticipant(meeting._id, req.user, 'host');

  // Create initial invitations if emails were provided
  const uniqueEmails = [...new Set(inviteEmails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (uniqueEmails.length) {
    const inviteDocs = uniqueEmails.map((email) => ({
      meetingId: meeting._id,
      email,
      token: generateInviteToken(),
      invitedBy: req.userId,
      status: 'pending',
      createdAt: now,
    }));
    await (await getCollection(COLLECTIONS.INVITATIONS)).insertMany(inviteDocs);
  }

  // Pre-create LiveKit room if instant and configured
  if (isInstant && isLiveKitConfigured) {
    await ensureLiveKitRoom(roomCode);
  }

  res.status(201).json({
    success: true,
    meeting: formatMeeting(meeting, req.userId, req.user),
  });
});

export const getMeetingDetail = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const inviteToken = typeof req.query.invite === 'string' ? req.query.invite : '';

  const meeting = await findMeetingByIdentifier(id);
  if (!meeting) throw new ApiError(404, 'Meeting not found.');

  const allowed = await checkRoomAccess(meeting, req.userId, inviteToken, req.isGuest);
  if (!allowed) {
    throw new ApiError(403, 'This is a private meeting. You need an invitation link to join.');
  }

  const [hostUser, participants, messagesCount, invitations] = await Promise.all([
    await (await getCollection(COLLECTIONS.USERS)).findOne(
      { _id: meeting.hostId },
      { projection: { name: 1, email: 1, avatarUrl: 1 } }
    ),
    await (await getCollection(COLLECTIONS.PARTICIPANTS))
      .find({ meetingId: meeting._id })
      .sort({ role: 1, joinedAt: 1 })
      .toArray(),
    await (await getCollection(COLLECTIONS.MESSAGES)).countDocuments({ meetingId: meeting._id }),
    meeting.hostId.toString() === req.userId.toString()
      ? await (await getCollection(COLLECTIONS.INVITATIONS))
          .find({ meetingId: meeting._id })
          .sort({ createdAt: -1 })
          .toArray()
      : Promise.resolve([]),
  ]);

  res.json({
    success: true,
    meeting: {
      ...formatMeeting(meeting, req.userId, hostUser),
      messagesCount,
    },
    participants: participants.map((p) => ({
      id: p.userId.toString(),
      name: p.name,
      email: p.email,
      avatarUrl: p.avatarUrl || '',
      role: p.role,
      joinedAt: p.joinedAt,
      leftAt: p.leftAt || null,
      isOnline: Boolean(p.isOnline),
    })),
    invitations: invitations.map((inv) => ({
      id: inv._id.toString(),
      email: inv.email,
      status: inv.status,
      createdAt: inv.createdAt,
    })),
    livekitConfigured: isLiveKitConfigured,
  });
});

export const updateMeeting = asyncHandler(async (req, res) => {
  const meeting = await findMeetingByIdentifier(req.params.id);
  if (!meeting) throw new ApiError(404, 'Meeting not found.');
  if (meeting.hostId.toString() !== req.userId.toString()) {
    throw new ApiError(403, 'Only the meeting host can edit meeting details.');
  }

  const updates = { updatedAt: new Date() };
  const { title, description, scheduledAt, isPrivate } = req.validatedBody;
  if (typeof title === 'string') updates.title = title.trim();
  if (typeof description === 'string') updates.description = description.trim();
  if (scheduledAt) updates.scheduledAt = new Date(scheduledAt);
  if (typeof isPrivate === 'boolean') updates.isPrivate = isPrivate;

  await (await getCollection(COLLECTIONS.MEETINGS)).updateOne({ _id: meeting._id }, { $set: updates });
  const updated = await (await getCollection(COLLECTIONS.MEETINGS)).findOne({ _id: meeting._id });

  res.json({
    success: true,
    meeting: formatMeeting(updated, req.userId),
  });
});

export const inviteToMeeting = asyncHandler(async (req, res) => {
  const meeting = await findMeetingByIdentifier(req.params.id);
  if (!meeting) throw new ApiError(404, 'Meeting not found.');
  if (meeting.hostId.toString() !== req.userId.toString()) {
    throw new ApiError(403, 'Only the host can send invitations.');
  }

  const email = req.validatedBody.email.trim().toLowerCase();
  const invCol = await getCollection(COLLECTIONS.INVITATIONS);
  const existing = await invCol.findOne({ meetingId: meeting._id, email });
  if (existing) {
    return res.json({
      success: true,
      invitation: { id: existing._id.toString(), email: existing.email, status: existing.status },
      inviteUrl: formatMeeting(meeting, req.userId).inviteUrl,
    });
  }

  const doc = {
    meetingId: meeting._id,
    email,
    token: generateInviteToken(),
    invitedBy: req.userId,
    status: 'pending',
    createdAt: new Date(),
  };
  const result = await invCol.insertOne(doc);

  res.status(201).json({
    success: true,
    invitation: { id: result.insertedId.toString(), email, status: 'pending' },
    inviteUrl: formatMeeting(meeting, req.userId).inviteUrl,
  });
});

export const joinMeetingByToken = asyncHandler(async (req, res) => {
  const { token } = req.validatedBody;
  const meetingsCol = await getCollection(COLLECTIONS.MEETINGS);

  let meeting = await meetingsCol.findOne({ inviteToken: token });
  if (!meeting) {
    const invite = await (await getCollection(COLLECTIONS.INVITATIONS)).findOne({ token });
    if (!invite) throw new ApiError(404, 'Invitation link is invalid or has expired.');
    meeting = await meetingsCol.findOne({ _id: invite.meetingId });
    if (!meeting) throw new ApiError(404, 'Associated meeting no longer exists.');
    await (await getCollection(COLLECTIONS.INVITATIONS)).updateOne(
      { _id: invite._id },
      { $set: { status: 'accepted', acceptedAt: new Date() } }
    );
  }

  const role = meeting.hostId.toString() === req.userId.toString() ? 'host' : 'participant';
  await upsertParticipant(meeting._id, req.user, role);

  res.json({
    success: true,
    meeting: formatMeeting(meeting, req.userId),
  });
});

export const getLiveKitToken = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const inviteToken = typeof req.body?.invite === 'string' ? req.body.invite : '';

  const meeting = await findMeetingByIdentifier(id);
  if (!meeting) throw new ApiError(404, 'Meeting not found.');

  if (meeting.status === 'completed') {
    throw new ApiError(410, 'This meeting has already ended.');
  }

  const allowed = await checkRoomAccess(meeting, req.userId, inviteToken, req.isGuest);
  if (!allowed) {
    throw new ApiError(403, 'You do not have permission to join this private meeting.');
  }

  if (!isLiveKitConfigured) {
    throw new ApiError(
      503,
      'LiveKit is not configured on the server. Set LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET in backend/.env.'
    );
  }

  const isHost = !req.isGuest && meeting.hostId.toString() === req.userId.toString();
  const role = req.isGuest ? 'guest' : isHost ? 'host' : 'participant';

  // Ensure meeting becomes active when someone joins
  const now = new Date();
  const updateSet = { updatedAt: now };
  if (meeting.status === 'scheduled') {
    updateSet.status = 'active';
    updateSet.startedAt = meeting.startedAt || now;
  }
  await (await getCollection(COLLECTIONS.MEETINGS)).updateOne({ _id: meeting._id }, { $set: updateSet });

  await upsertParticipant(meeting._id, req.user, role);
  await ensureLiveKitRoom(meeting.roomCode);

  const token = await createMeetingAccessToken({
    roomName: meeting.roomCode,
    participantIdentity: req.userId.toString(),
    participantName: req.user.name,
    avatarUrl: req.user.avatarUrl || '',
    isHost,
    isGuest: Boolean(req.isGuest),
  });

  res.json({
    success: true,
    token,
    url: env.livekitUrl,
    roomCode: meeting.roomCode,
    isHost,
    meeting: formatMeeting({ ...meeting, ...updateSet }, req.userId),
  });
});

export const leaveMeeting = asyncHandler(async (req, res) => {
  const meeting = await findMeetingByIdentifier(req.params.id);
  if (!meeting) throw new ApiError(404, 'Meeting not found.');

  await (await getCollection(COLLECTIONS.PARTICIPANTS)).updateOne(
    { meetingId: meeting._id, userId: req.userId },
    { $set: { isOnline: false, leftAt: new Date(), updatedAt: new Date() } }
  );

  res.json({ success: true });
});

export const endMeeting = asyncHandler(async (req, res) => {
  const meeting = await findMeetingByIdentifier(req.params.id);
  if (!meeting) throw new ApiError(404, 'Meeting not found.');
  if (meeting.hostId.toString() !== req.userId.toString()) {
    throw new ApiError(403, 'Only the host can end the meeting for everyone.');
  }

  const now = new Date();
  const startedAt = meeting.startedAt || meeting.createdAt || now;
  const durationSeconds = Math.max(0, Math.round((now - new Date(startedAt)) / 1000));

  await (await getCollection(COLLECTIONS.MEETINGS)).updateOne(
    { _id: meeting._id },
    {
      $set: {
        status: 'completed',
        endedAt: now,
        durationSeconds,
        updatedAt: now,
      },
    }
  );

  await (await getCollection(COLLECTIONS.PARTICIPANTS)).updateMany(
    { meetingId: meeting._id },
    { $set: { isOnline: false, leftAt: now, updatedAt: now } }
  );

  if (isLiveKitConfigured) {
    await closeLiveKitRoom(meeting.roomCode);
  }

  const updated = await (await getCollection(COLLECTIONS.MEETINGS)).findOne({ _id: meeting._id });

  // Non-blocking auto summary generation when Gemini is configured
  if (isGeminiConfigured()) {
    generateSummaryForMeeting(updated).catch((err) => {
      console.warn('[AI] Auto-summary skipped:', err.message);
    });
  }

  res.json({
    success: true,
    meeting: formatMeeting(updated, req.userId),
  });
});

export const getMeetingMessages = asyncHandler(async (req, res) => {
  const meeting = await findMeetingByIdentifier(req.params.id);
  if (!meeting) throw new ApiError(404, 'Meeting not found.');

  const inviteToken = typeof req.query.invite === 'string' ? req.query.invite : '';
  const allowed = await checkRoomAccess(meeting, req.userId, inviteToken, req.isGuest);
  if (!allowed) throw new ApiError(403, 'Access denied.');

  const messages = await (await getCollection(COLLECTIONS.MESSAGES))
    .find({ meetingId: meeting._id })
    .sort({ createdAt: 1 })
    .limit(500)
    .toArray();

  res.json({
    success: true,
    messages: messages.map((m) => ({
      id: m._id.toString(),
      meetingId: m.meetingId.toString(),
      senderId: m.senderId.toString(),
      senderName: m.senderName,
      senderAvatar: m.senderAvatar || '',
      text: m.text,
      createdAt: m.createdAt,
    })),
  });
});

export const sendMeetingMessage = asyncHandler(async (req, res) => {
  const meeting = await findMeetingByIdentifier(req.params.id);
  if (!meeting) throw new ApiError(404, 'Meeting not found.');

  const inviteToken = typeof req.body?.invite === 'string' ? req.body.invite : '';
  const allowed = await checkRoomAccess(meeting, req.userId, inviteToken, req.isGuest);
  if (!allowed) throw new ApiError(403, 'Access denied.');

  const text = req.validatedBody.text.trim();
  const now = new Date();
  const doc = {
    meetingId: meeting._id,
    senderId: req.userId,
    senderName: req.user.name,
    senderAvatar: req.user.avatarUrl || '',
    text,
    createdAt: now,
  };

  const result = await (await getCollection(COLLECTIONS.MESSAGES)).insertOne(doc);
  res.status(201).json({
    success: true,
    message: {
      id: result.insertedId.toString(),
      meetingId: meeting._id.toString(),
      senderId: req.userId.toString(),
      senderName: req.user.name,
      senderAvatar: req.user.avatarUrl || '',
      text,
      createdAt: now,
    },
  });
});
