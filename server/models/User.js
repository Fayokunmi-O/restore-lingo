/**
 * User: an account, its onboarding answers, and its gamification state.
 *
 * Security: only a bcrypt hash of the password is stored (`passwordHash`),
 * never the password itself. The hash is excluded from queries by default
 * (`select: false`) so it can't leak into an API response by accident.
 */
const mongoose = require('mongoose');

// Allowed onboarding answers. Exported so the validators (server side) use
// exactly the same lists as the database schema: one source of truth.
const PRIOR_LEVELS = ['none', 'some'];
const REASONS = ['heritage', 'family', 'travel', 'culture', 'school', 'other'];
const MIN_MINUTES = 5;
const MAX_MINUTES = 120;

const onboardingSchema = new mongoose.Schema(
  {
    completed: { type: Boolean, default: false },
    // Which language they chose to learn (Language.code).
    languageCode: { type: String, lowercase: true, trim: true },
    // How much they already know.
    priorLevel: { type: String, enum: PRIOR_LEVELS },
    reason: { type: String, enum: REASONS },
    // Daily practice goal; drives the "time to basic proficiency" estimate.
    minutesPerDay: { type: Number, min: MIN_MINUTES, max: MAX_MINUTES },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    passwordHash: { type: String, required: true, select: false },
    onboarding: { type: onboardingSchema, default: () => ({}) },

    // --- Gamification (rules in services/gamification.js) ---
    // IANA time zone from the browser, so "a day" for streaks follows the
    // learner's own clock. Validated before it is stored.
    timeZone: { type: String, default: 'Africa/Lagos', maxlength: 64 },
    xp: { type: Number, default: 0, min: 0 },
    streak: {
      current: { type: Number, default: 0, min: 0 },
      longest: { type: Number, default: 0, min: 0 },
      // Calendar day of the last activity, stored as "YYYY-MM-DD" so the
      // "was it yesterday?" check is a simple string comparison.
      lastActiveDate: { type: String, default: null },
    },
    badges: [
      {
        _id: false,
        code: {
          type: String,
          enum: ['first_lesson', 'streak_3', 'streak_7', 'level_complete'],
          required: true,
        },
        earnedAt: { type: Date, default: Date.now },
      },
    ],
  },
  {
    timestamps: true,
    // If two requests load the same user and both save, the second save
    // fails with a VersionError instead of silently overwriting the first
    // (e.g. losing XP or duplicating a badge). gamification.js retries.
    optimisticConcurrency: true,
  }
);

module.exports = mongoose.model('User', userSchema);
module.exports.PRIOR_LEVELS = PRIOR_LEVELS;
module.exports.REASONS = REASONS;
module.exports.MIN_MINUTES = MIN_MINUTES;
module.exports.MAX_MINUTES = MAX_MINUTES;
