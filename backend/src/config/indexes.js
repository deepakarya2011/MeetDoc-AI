export async function ensureIndexes(db) {
  await Promise.all([
    // users
    db.collection('users').createIndex({ email: 1 }, { unique: true }),
    db.collection('users').createIndex({ googleId: 1 }, { sparse: true }),

    // meetings
    db.collection('meetings').createIndex({ roomCode: 1 }, { unique: true }),
    db.collection('meetings').createIndex({ inviteToken: 1 }, { unique: true, sparse: true }),
    db.collection('meetings').createIndex({ hostId: 1, scheduledAt: -1 }),
    db.collection('meetings').createIndex({ status: 1, scheduledAt: 1 }),

    // participants
    db.collection('participants').createIndex({ meetingId: 1, userId: 1 }, { unique: true }),
    db.collection('participants').createIndex({ userId: 1, joinedAt: -1 }),

    // transcripts
    db.collection('transcripts').createIndex({ meetingId: 1, startTime: 1 }),
    db.collection('transcripts').createIndex({ meetingId: 1, speakerId: 1 }),
    db.collection('transcripts').createIndex({ meetingId: 1, language: 1, startTime: 1 }),
    db.collection('transcripts').createIndex({ timestamp: -1 }),
    db.collection('transcripts').createIndex({ meetingId: 1, clientSegmentId: 1 }, { unique: true, sparse: true }),
    db.collection('transcripts').createIndex({ text: 'text' }),

    // messages
    db.collection('messages').createIndex({ meetingId: 1, createdAt: 1 }),

    // ai_summaries
    db.collection('ai_summaries').createIndex({ meetingId: 1 }, { unique: true }),

    // action_items
    db.collection('action_items').createIndex({ meetingId: 1, status: 1 }),
    db.collection('action_items').createIndex({ assigneeId: 1, dueDate: 1 }),

    // invitations
    db.collection('invitations').createIndex({ meetingId: 1, email: 1 }),
    db.collection('invitations').createIndex({ token: 1 }, { unique: true, sparse: true }),

    // password_resets (TTL auto-cleanup)
    db.collection('password_resets').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('password_resets').createIndex({ tokenHash: 1 }, { unique: true }),
  ]);
}
