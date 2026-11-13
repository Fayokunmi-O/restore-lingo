/**
 * Level: one step on the learning path ("Greetings", "Numbers 1-10", …).
 *
 * Vocabulary is EMBEDDED in the level (not a separate collection) because a
 * word is only ever used inside its own level. Each word, its translation and
 * its `verified` flag live in exactly one place; exercises refer to a word by
 * its `key`, so translations can't drift apart between exercises.
 */
const mongoose = require('mongoose');

const vocabularySchema = new mongoose.Schema(
  {
    // Stable id within the level, referenced by Exercise.vocabKey.
    key: { type: String, required: true, trim: true },
    // The word/phrase in the target language, with tone marks: "Ẹ káàárọ̀".
    term: { type: String, required: true, trim: true },
    // Main English meaning: "Good morning".
    meaning: { type: String, required: true, trim: true },
    // Other English answers that also count as correct ("hi" for "hello").
    acceptedAnswers: { type: [String], default: [] },
    // Optional recorded pronunciation. When present it is played INSTEAD of
    // browser text-to-speech, because TTS voices for these languages are
    // often poor or missing.
    audioUrl: { type: String, default: null },
    // Where the audio came from, shown to learners for honesty:
    // 'recording' = a person (ideally a native speaker),
    // 'generated' = Meta MMS text-to-speech (tools/tts/generate_audio.py).
    audioSource: { type: String, enum: ['recording', 'generated', null], default: null },
    // false until a native speaker has reviewed this entry.
    verified: { type: Boolean, default: false },
  },
  { _id: false }
);

// A2 "Conversation" levels have a short dialogue that comprehension
// questions are about. Each line can have its own audio, like a word.
const dialogueLineSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },          // "dialogue_1", for audio files
    speaker: { type: String, required: true, trim: true },
    text: { type: String, required: true, trim: true },
    translation: { type: String, required: true, trim: true },
    audioUrl: { type: String, default: null },
    audioSource: { type: String, enum: ['recording', 'generated', null], default: null },
    verified: { type: Boolean, default: false },
  },
  { _id: false }
);

const levelSchema = new mongoose.Schema(
  {
    language: { type: mongoose.Schema.Types.ObjectId, ref: 'Language', required: true },
    // Position on the path: 1, 2, 3… Level n unlocks when level n-1 is completed.
    order: { type: Number, required: true, min: 1 },
    // Which unit (Language.units[].number) this level belongs to. Purely for
    // display: unlocking still follows `order` straight through all units.
    unit: { type: Number, min: 1, default: 1 },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    vocabulary: { type: [vocabularySchema], default: [] },
    dialogue: {
      type: { title: { type: String, trim: true }, lines: { type: [dialogueLineSchema], default: undefined } },
      default: null,
    },
  },
  { timestamps: true }
);

// A language can't have two "level 3"s. The seed script also upserts on this
// pair, so re-seeding keeps the same _id and users' Progress stays valid.
levelSchema.index({ language: 1, order: 1 }, { unique: true });

module.exports = mongoose.model('Level', levelSchema);
