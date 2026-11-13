/**
 * Exercise: one question inside a level (each level has 5-8).
 *
 * Types:
 *  - multiple_choice  Pick the right option. Works in both directions:
 *                     Yoruba -> English, or English -> Yoruba.
 *  - translate        See a Yoruba word, TYPE its English meaning.
 *                     Only Yoruba -> English: we never ask learners to type
 *                     Yoruba, since most have no keyboard for tone marks and
 *                     typed tone marks are hard to grade fairly.
 *  - listen_pick      Hear the word (audioUrl or TTS), pick its meaning.
 *  - build            (A2) Build a sentence by tapping word tiles in order.
 *                     Both directions; still no typing in the target language.
 *  - fill_blank       (A2) A target-language sentence with one gap
 *                     ("Mo ___ omi"); tap the word that fills it. Practises grammar.
 *  - comprehension    (A2) Read/listen to the level's dialogue, answer a
 *                     question about it in English.
 *
 * `answer` and `acceptedAnswers` are never sent to the browser; answers are
 * checked on the server (Phase 3).
 */
const mongoose = require('mongoose');

const EXERCISE_TYPES = ['multiple_choice', 'translate', 'listen_pick', 'build', 'fill_blank', 'comprehension'];
// target_to_en: prompt in Yoruba, answer in English (the default).
// en_to_target: prompt in English, options in Yoruba (multiple_choice only).
const DIRECTIONS = ['target_to_en', 'en_to_target'];

const exerciseSchema = new mongoose.Schema(
  {
    level: { type: mongoose.Schema.Types.ObjectId, ref: 'Level', required: true },
    order: { type: Number, required: true, min: 1 },
    type: { type: String, enum: EXERCISE_TYPES, required: true },
    direction: { type: String, enum: DIRECTIONS, default: 'target_to_en' },
    // Which word/sentence in Level.vocabulary this exercise practises (used
    // for audio and hints). Comprehension questions are about the dialogue.
    vocabKey: { type: String, required() { return this.type !== 'comprehension'; } },
    // The question text shown to the learner.
    prompt: { type: String, required: true, trim: true },
    // Choices for multiple_choice / listen_pick / fill_blank / comprehension.
    options: { type: [String], default: [] },
    // fill_blank: the sentence with "___" where the missing word goes.
    text: { type: String, default: null },
    // build: the word tiles offered (the answer's words + a few extras).
    // Shuffled before they are sent, so their order gives nothing away.
    tiles: { type: [String], default: [] },
    // The canonical correct answer (shown when the learner gets it wrong).
    answer: { type: String, required: true, trim: true },
    // Other answers that also count (translate only). The seed script copies
    // these from the vocabulary entry so grading needs just one lookup.
    acceptedAnswers: { type: [String], default: [] },
  },
  { timestamps: true }
);

exerciseSchema.index({ level: 1, order: 1 }, { unique: true });

const Exercise = mongoose.model('Exercise', exerciseSchema);
module.exports = Exercise;
module.exports.EXERCISE_TYPES = EXERCISE_TYPES;
module.exports.DIRECTIONS = DIRECTIONS;
