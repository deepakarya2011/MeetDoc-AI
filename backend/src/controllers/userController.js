import { COLLECTIONS, getCollection } from '../config/db.js';
import { uploadAvatarBuffer } from '../config/cloudinary.js';
import { sanitizeUser } from '../middleware/auth.js';
import { ApiError, asyncHandler } from '../utils/errors.js';
import { clearAuthCookie } from '../utils/jwt.js';

/**
 * Verifies real image file magic bytes (ignores spoofable client MIME/extension).
 * Strictly allows JPEG, PNG, and WebP only — blocks SVG, HTML, and executables.
 */
function detectAllowedImageType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WebP: "RIFF" .... "WEBP"
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

export const updateProfile = asyncHandler(async (req, res) => {
  const { name, jobTitle, organization, bio, preferredLanguage, profileCompleted, settings } =
    req.validatedBody;

  const updateFields = { updatedAt: new Date() };
  if (typeof name === 'string') updateFields.name = name.trim();
  if (typeof jobTitle === 'string') updateFields.jobTitle = jobTitle.trim();
  if (typeof organization === 'string') updateFields.organization = organization.trim();
  if (typeof bio === 'string') updateFields.bio = bio.trim();
  if (typeof preferredLanguage === 'string') updateFields.preferredLanguage = preferredLanguage;
  if (typeof profileCompleted === 'boolean') updateFields.profileCompleted = profileCompleted;
  if (settings && typeof settings === 'object') {
    updateFields.settings = {
      ...(req.user.settings || {}),
      ...settings,
    };
  }

  const users = await getCollection(COLLECTIONS.USERS);
  await users.updateOne({ _id: req.userId }, { $set: updateFields });
  const updated = await users.findOne({ _id: req.userId }, { projection: { passwordHash: 0 } });

  res.json({
    success: true,
    user: sanitizeUser(updated),
  });
});

export const uploadAvatar = asyncHandler(async (req, res) => {
  if (!req.file?.buffer) {
    throw new ApiError(400, 'Please select an image file to upload.');
  }

  const verifiedMime = detectAllowedImageType(req.file.buffer);
  if (!verifiedMime) {
    throw new ApiError(
      400,
      'Invalid image file. Only genuine JPG, PNG, and WebP images are supported.'
    );
  }

  const { url, publicId } = await uploadAvatarBuffer(
    req.file.buffer,
    verifiedMime,
    req.userId.toString()
  );

  const users = await getCollection(COLLECTIONS.USERS);
  await users.updateOne(
    { _id: req.userId },
    { $set: { avatarUrl: url, avatarPublicId: publicId, updatedAt: new Date() } }
  );

  const updated = await users.findOne({ _id: req.userId }, { projection: { passwordHash: 0 } });
  res.json({
    success: true,
    avatarUrl: url,
    user: sanitizeUser(updated),
  });
});

export const deleteAccount = asyncHandler(async (req, res) => {
  const userId = req.userId;

  const hostedMeetings = await (await getCollection(COLLECTIONS.MEETINGS))
    .find({ hostId: userId }, { projection: { _id: 1 } })
    .toArray();
  const hostedIds = hostedMeetings.map((m) => m._id);

  await Promise.all([
    // Remove user's password reset records
    await (await getCollection(COLLECTIONS.PASSWORD_RESETS)).deleteMany({ userId }),
    // Remove participant entries for this user
    await (await getCollection(COLLECTIONS.PARTICIPANTS)).deleteMany({ userId }),
    // Remove personal/owned action items
    await (await getCollection(COLLECTIONS.ACTION_ITEMS)).deleteMany({ ownerId: userId }),
    ...(hostedIds.length
      ? [
          await (await getCollection(COLLECTIONS.TRANSCRIPTS)).deleteMany({ meetingId: { $in: hostedIds } }),
          await (await getCollection(COLLECTIONS.MESSAGES)).deleteMany({ meetingId: { $in: hostedIds } }),
          await (await getCollection(COLLECTIONS.AI_SUMMARIES)).deleteMany({ meetingId: { $in: hostedIds } }),
          await (await getCollection(COLLECTIONS.ACTION_ITEMS)).deleteMany({ meetingId: { $in: hostedIds } }),
          await (await getCollection(COLLECTIONS.INVITATIONS)).deleteMany({ meetingId: { $in: hostedIds } }),
          await (await getCollection(COLLECTIONS.PARTICIPANTS)).deleteMany({ meetingId: { $in: hostedIds } }),
          await (await getCollection(COLLECTIONS.MEETINGS)).deleteMany({ _id: { $in: hostedIds } }),
        ]
      : []),
    // Remove user account document
    await (await getCollection(COLLECTIONS.USERS)).deleteOne({ _id: userId }),
  ]);

  clearAuthCookie(res);
  res.json({
    success: true,
    message: 'Your account and associated hosted meeting data have been permanently deleted.',
  });
});
