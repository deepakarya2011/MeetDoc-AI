import { AccessToken, RoomServiceClient, TrackSource } from 'livekit-server-sdk';
import { env } from '../config/env.js';

export const isLiveKitConfigured = Boolean(
  env.livekitUrl && env.livekitApiKey && env.livekitApiSecret
);

function getHttpUrl(wsUrl) {
  return wsUrl.replace(/^wss:\/\//i, 'https://').replace(/^ws:\/\//i, 'http://');
}

export function getRoomServiceClient() {
  if (!isLiveKitConfigured) return null;
  return new RoomServiceClient(
    getHttpUrl(env.livekitUrl),
    env.livekitApiKey,
    env.livekitApiSecret
  );
}

/**
 * Ensures the LiveKit room exists with sane privacy/timeout defaults.
 * Non-fatal if the room already exists or LiveKit Cloud auto-creates on join.
 */
export async function ensureLiveKitRoom(roomName, emptyTimeoutSeconds = 300) {
  const svc = getRoomServiceClient();
  if (!svc) return null;
  try {
    return await svc.createRoom({
      name: roomName,
      emptyTimeout: emptyTimeoutSeconds,
      maxParticipants: 50,
    });
  } catch (err) {
    // Room may already exist; ignore duplicate error
    if (!String(err?.message || '').toLowerCase().includes('already')) {
      console.warn('[LiveKit] createRoom warning:', err?.message);
    }
    return null;
  }
}

export async function closeLiveKitRoom(roomName) {
  const svc = getRoomServiceClient();
  if (!svc) return false;
  try {
    await svc.deleteRoom(roomName);
    return true;
  } catch (err) {
    console.warn('[LiveKit] deleteRoom warning:', err?.message);
    return false;
  }
}

export async function createMeetingAccessToken({
  roomName,
  participantIdentity,
  participantName,
  avatarUrl = '',
  isHost = false,
  isGuest = false,
}) {
  if (!isLiveKitConfigured) {
    return null;
  }

  const effectiveHost = Boolean(isHost && !isGuest);

  const token = new AccessToken(env.livekitApiKey, env.livekitApiSecret, {
    identity: participantIdentity,
    name: participantName,
    metadata: JSON.stringify({
      avatarUrl: isGuest ? '' : avatarUrl,
      role: isGuest ? 'guest' : effectiveHost ? 'host' : 'participant',
      isGuest: Boolean(isGuest),
    }),
    ttl: '2h',
  });

  token.addGrant({
    room: roomName,
    roomJoin: true,
    roomAdmin: effectiveHost,
    roomCreate: effectiveHost,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
    canUpdateOwnMetadata: true,
    canPublishSources: [
      TrackSource.CAMERA,
      TrackSource.MICROPHONE,
      TrackSource.SCREEN_SHARE,
      TrackSource.SCREEN_SHARE_AUDIO,
    ],
  });

  return await token.toJwt();
}
