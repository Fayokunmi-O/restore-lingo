/**
 * Language: one document per language the app teaches (Yoruba, Igbo, Hausa…).
 * Created by the seed script from seed/data/<code>.json.
 */
const mongoose = require('mongoose');

const languageSchema = new mongoose.Schema(
  {
    // Short ISO 639-1 code, also the seed file name: "yo", "ig", "ha".
    code: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[a-z]{2,3}$/,
    },
    // English name shown in menus: "Yoruba".
    name: { type: String, required: true, trim: true },
    // The language's name for itself: "Èdè Yorùbá".
    nativeName: { type: String, required: true, trim: true },
    // BCP-47 tag handed to the browser's Web Speech API, e.g. "yo-NG".
    // Many browsers have no voice for it; recorded audioUrl files are preferred.
    ttsLang: { type: String, required: true, trim: true },
    // Optional Hugging Face model used by tools/tts/generate_audio.py to
    // create pronunciation files, e.g. "facebook/mms-tts-yor".
    ttsModel: { type: String, trim: true, default: null },
    // General learning tips (pronunciation, tone marks…) shown in each
    // level's Tips dialog. Content, so it lives in the seed file.
    tips: { type: [String], default: [] },
    // Units group levels on the learning path ("Unit 1: First steps").
    // Each Level has a `unit` number pointing at one of these.
    units: {
      type: [
        {
          _id: false,
          number: { type: Number, required: true, min: 1 },
          title: { type: String, required: true, trim: true },
          description: { type: String, default: '', trim: true },
          // Rough CEFR level the unit teaches towards (A1 beginner, A2 elementary).
          cefr: { type: String, enum: ['A1', 'A2', 'B1', 'B2'], default: 'A1' },
          // Short grammar notes for the unit, shown before its first lesson
          // and in Tips. Unverified like all content until a native speaker checks.
          grammar: {
            type: [
              {
                _id: false,
                title: { type: String, required: true, trim: true },
                body: { type: String, required: true, trim: true },
                examples: { type: [{ _id: false, term: String, meaning: String }], default: [] },
                verified: { type: Boolean, default: false },
              },
            ],
            default: [],
          },
        },
      ],
      default: [],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Language', languageSchema);
