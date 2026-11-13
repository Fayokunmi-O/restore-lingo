/**
 * Shared helpers for reading lesson content from seed/data/*.json.
 * Used by the seed script AND the Voice Lab (dev tool), so both find
 * audio files the same way.
 */
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const AUDIO_DIR = path.join(__dirname, '..', 'public', 'audio');

// Recordings may come from a phone (m4a), an editor (mp3/ogg), a script or the Voice Lab (wav).
const AUDIO_EXTENSIONS = ['.mp3', '.m4a', '.ogg', '.wav'];

/**
 * Find the audio for one word. Priority (best first):
 *   1. audioUrl written in the seed file
 *   2. a human recording:   public/audio/<code>/<order>-<key>.<ext>
 *   3. generated speech:    public/audio/<code>/generated/<order>-<key>.wav
 * Returns { audioUrl, audioSource } (both null if nothing is found; the
 * app then falls back to the browser's own voice, if it has one).
 */
function resolveAudio(code, levelOrder, word) {
  if (word.audioUrl) return { audioUrl: word.audioUrl, audioSource: word.audioSource || 'recording' };

  const stem = `${levelOrder}-${word.key}`;
  const candidates = [
    { dir: '', source: 'recording' },
    { dir: 'generated', source: 'generated' },
  ];
  for (const { dir, source } of candidates) {
    for (const ext of AUDIO_EXTENSIONS) {
      const file = path.join(AUDIO_DIR, code, dir, stem + ext);
      if (fs.existsSync(file)) {
        const url = ['/audio', code, dir, stem + ext].filter(Boolean).join('/');
        return { audioUrl: url, audioSource: source };
      }
    }
  }
  return { audioUrl: null, audioSource: null };
}

/**
 * Read and parse one seed file. Every string is normalised to Unicode NFC so
 * that tone marks are stored the same way whatever editor typed them
 * ("ẹ̀" can be one code point plus marks, or several; NFC picks one form).
 */
function loadFile(file) {
  const raw = fs.readFileSync(path.join(DATA_DIR, file), 'utf8');
  return JSON.parse(raw, (key, value) =>
    typeof value === 'string' ? value.normalize('NFC').trim() : value
  );
}

/**
 * Everything in a level that gets its own audio file: each vocabulary entry,
 * then each dialogue line (keyed "dialogue_1", "dialogue_2", ...).
 * tools/tts/*.py use the same rule, so file names always match.
 */
function audioItems(level) {
  const lines = (level.dialogue && level.dialogue.lines) || [];
  return [
    ...level.vocabulary.map((v) => ({ ...v, kind: 'word' })),
    ...lines.map((line, i) => ({ ...line, key: `dialogue_${i + 1}`, term: line.text, meaning: line.translation, kind: 'dialogue' })),
  ];
}

/** Language codes that have a seed file, e.g. ['yo']. */
function languageCodes() {
  return fs.readdirSync(DATA_DIR).filter((f) => f.endsWith('.json')).map((f) => path.basename(f, '.json')).sort();
}

module.exports = { DATA_DIR, AUDIO_DIR, AUDIO_EXTENSIONS, resolveAudio, loadFile, languageCodes, audioItems };
