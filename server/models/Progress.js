/**
 * Progress: how one user has done on one level.
 *
 * There is no "unlocked" field. Whether a level is unlocked is COMPUTED:
 * level 1 is always unlocked, and level n is unlocked when the user's
 * Progress for level n-1 has completed === true. Storing it separately could
 * let the two disagree.
 */
const mongoose = require('mongoose');

const PASS_MARK = 80; // percent needed to pass a level

const progressSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    level: { type: mongoose.Schema.Types.ObjectId, ref: 'Level', required: true },
    // Copied from the level so "all my Yoruba progress" is one indexed query.
    language: { type: mongoose.Schema.Types.ObjectId, ref: 'Language', required: true },
    bestScore: { type: Number, default: 0, min: 0, max: 100 },
    attempts: { type: Number, default: 0, min: 0 },
    completed: { type: Boolean, default: false },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// One Progress document per (user, level).
progressSchema.index({ user: 1, level: 1 }, { unique: true });
progressSchema.index({ user: 1, language: 1 });

module.exports = mongoose.model('Progress', progressSchema);
module.exports.PASS_MARK = PASS_MARK;
