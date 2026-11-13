/**
 * Seed file validation.
 *
 * Checks a parsed seed file BEFORE anything is written to the database, so a
 * typo in a content file can never leave the database half-updated.
 * Returns a list of human-readable error strings (empty list = valid).
 *
 * Kept separate from seed.js so it has no database dependency and can be
 * unit-tested or run on its own (`npm run seed:check`).
 */

const { normalizeAnswer, sentenceTiles } = require('../server/services/grading');

const EXERCISE_TYPES = ['multiple_choice', 'translate', 'listen_pick', 'build', 'fill_blank', 'comprehension'];
const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2'];
const BLANK = '___';
const MAX_TILES = 14;
const DIRECTIONS = ['target_to_en', 'en_to_target'];
const MIN_EXERCISES = 5;
const MAX_EXERCISES = 8;

const isNonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;

// /audio/<code>/[generated/]<name>.<mp3|m4a|ogg|wav>, letters/digits/_-. only, no "..".
const SAFE_AUDIO_URL = /^\/audio\/[a-z]{2,3}\/(generated\/)?[a-z0-9_-]+(\.[a-z0-9_-]+)*\.(mp3|m4a|ogg|wav)$/i;

/**
 * The correct answer is DERIVED from the vocabulary entry rather than typed a
 * second time in the seed file, so the two can never disagree:
 *   target_to_en -> the English meaning
 *   en_to_target -> the target-language term
 * Two A2 types carry their own answer, but it is still checked against the
 * content: fill_blank must rebuild the vocabulary sentence exactly, and
 * comprehension must be one of its options.
 */
function deriveAnswer(exercise, vocab) {
  if (exercise.type === 'fill_blank' || exercise.type === 'comprehension') return exercise.answer;
  return exercise.direction === 'en_to_target' ? vocab.term : vocab.meaning;
}

/** The tiles a build exercise offers: the answer's words + the extras. */
function buildTiles(exercise, vocab) {
  return [...sentenceTiles(deriveAnswer(exercise, vocab)), ...(exercise.extraTiles || [])];
}

/**
 * @param {object} data      parsed JSON content of one seed file
 * @param {string} fileCode  the file name without ".json" (must match language.code)
 * @returns {string[]} errors
 */
function validateSeed(data, fileCode) {
  const errors = [];
  const err = (where, msg) => errors.push(`${where}: ${msg}`);

  // --- language -----------------------------------------------------------
  const lang = data && data.language;
  if (!lang || typeof lang !== 'object') {
    err('language', 'missing "language" object');
    return errors; // nothing else can be checked meaningfully
  }
  if (!/^[a-z]{2,3}$/.test(lang.code || '')) err('language.code', 'must be a 2-3 letter lowercase code');
  if (lang.code !== fileCode) err('language.code', `"${lang.code}" must match the file name "${fileCode}.json"`);
  for (const field of ['name', 'nativeName', 'ttsLang']) {
    if (!isNonEmptyString(lang[field])) err(`language.${field}`, 'required');
  }
  // Optional general tips shown in each level's Tips dialog (plain text).
  if (lang.tips !== undefined &&
      !(Array.isArray(lang.tips) && lang.tips.length <= 10 && lang.tips.every(isNonEmptyString))) {
    err('language.tips', 'must be a list of up to 10 text tips');
  }
  if (lang.ttsModel !== undefined && !isNonEmptyString(lang.ttsModel)) {
    err('language.ttsModel', 'must be a model id string, e.g. "facebook/mms-tts-yor"');
  }

  // Optional units: [{ number, title, description }], numbered 1..n.
  const units = lang.units;
  if (units !== undefined) {
    if (!Array.isArray(units) || units.length === 0) {
      err('language.units', 'must be a non-empty list of { number, title }');
    } else {
      units.forEach((u, i) => {
        if (!u || u.number !== i + 1) err(`language.units[${i}]`, `number must be ${i + 1} (units are numbered 1..n in order)`);
        if (!u || !isNonEmptyString(u.title)) err(`language.units[${i}]`, 'title required');
        if (u && u.cefr !== undefined && !CEFR_LEVELS.includes(u.cefr)) {
          err(`language.units[${i}]`, `cefr must be one of ${CEFR_LEVELS.join(', ')}`);
        }
        if (u && u.grammar !== undefined) {
          if (!Array.isArray(u.grammar) || u.grammar.length > 4) {
            err(`language.units[${i}].grammar`, 'must be a list of up to 4 notes');
          } else {
            u.grammar.forEach((g, gi) => {
              const G = `language.units[${i}].grammar[${gi}]`;
              if (!g || !isNonEmptyString(g.title) || !isNonEmptyString(g.body)) err(G, 'title and body required');
              if (g && typeof g.verified !== 'boolean') err(G, 'verified must be true or false');
              if (g && g.examples !== undefined && !(Array.isArray(g.examples) &&
                  g.examples.every((x) => x && isNonEmptyString(x.term) && isNonEmptyString(x.meaning)))) {
                err(G, 'examples must be a list of { term, meaning }');
              }
            });
          }
        }
      });
    }
  }

  // --- levels -------------------------------------------------------------
  if (!Array.isArray(data.levels) || data.levels.length === 0) {
    err('levels', 'must be a non-empty array');
    return errors;
  }

  // Orders must be exactly 1..n: unlocking depends on "level n-1", so a gap
  // (1, 2, 4) would make a level impossible to reach.
  const orders = data.levels.map((l) => l && l.order).sort((a, b) => a - b);
  orders.forEach((o, i) => {
    if (o !== i + 1) err('levels', `orders must be 1..${orders.length} with no gaps or repeats (got ${orders.join(', ')})`);
  });

  // Units must run in level order (1,1,1,2,2,...) and every unit needs a level,
  // otherwise the path would jump back and forth between units.
  if (Array.isArray(units) && units.length) {
    const byOrder = [...data.levels].sort((a, b) => a.order - b.order);
    let previous = 1;
    for (const level of byOrder) {
      if (!Number.isInteger(level.unit) || level.unit < 1 || level.unit > units.length) {
        err(`level ${level.order} ("${level.title}")`, `unit must be a unit number from 1 to ${units.length}`);
      } else if (level.unit < previous || level.unit > previous + 1) {
        err(`level ${level.order} ("${level.title}")`, 'units must follow level order without skipping (1,1,2,2,3...)');
      } else previous = level.unit;
    }
    if (previous !== units.length) err('language.units', 'every unit needs at least one level');
  } else if (data.levels.some((l) => l.unit !== undefined && l.unit !== 1)) {
    err('levels', 'a level has a "unit" but language.units is missing');
  }

  data.levels.forEach((level, li) => {
    const L = `levels[${li}] ("${level && level.title}")`;
    if (!Number.isInteger(level.order) || level.order < 1) err(L, 'order must be a positive integer');
    if (!isNonEmptyString(level.title)) err(L, 'title required');

    // --- vocabulary ---
    const vocabByKey = new Map();
    if (!Array.isArray(level.vocabulary) || level.vocabulary.length === 0) {
      err(L, 'vocabulary must be a non-empty array');
    } else {
      level.vocabulary.forEach((v, vi) => {
        const V = `${L}.vocabulary[${vi}] ("${v && v.key}")`;
        if (!isNonEmptyString(v.key)) err(V, 'key required');
        else if (vocabByKey.has(v.key)) err(V, 'duplicate key');
        else vocabByKey.set(v.key, v);
        if (!isNonEmptyString(v.term)) err(V, 'term required');
        if (!isNonEmptyString(v.meaning)) err(V, 'meaning required');
        // The flag must be written out explicitly in the file so reviewers
        // can see and flip it; a missing flag is an error, not "false".
        if (typeof v.verified !== 'boolean') err(V, 'verified must be true or false');
        if (v.acceptedAnswers !== undefined &&
            !(Array.isArray(v.acceptedAnswers) && v.acceptedAnswers.every(isNonEmptyString))) {
          err(V, 'acceptedAnswers must be an array of strings');
        }
        // Content files are data, not code: an audioUrl may only point at
        // a local audio file under /audio/, never another site, a
        // javascript: URL or a ../ path.
        if (v.audioUrl !== undefined && v.audioUrl !== null && !SAFE_AUDIO_URL.test(v.audioUrl || '')) {
          err(V, 'audioUrl must be null or a local path like /audio/yo/1-good_morning.mp3');
        }
      });
    }

    // --- dialogue (optional, A2 conversation levels) ---
    const dialogue = level.dialogue;
    if (dialogue !== undefined && dialogue !== null) {
      if (!isNonEmptyString(dialogue.title)) err(`${L}.dialogue`, 'title required');
      if (!Array.isArray(dialogue.lines) || dialogue.lines.length < 2 || dialogue.lines.length > 12) {
        err(`${L}.dialogue`, 'must have 2-12 lines');
      } else {
        dialogue.lines.forEach((line, n) => {
          const D = `${L}.dialogue.lines[${n}]`;
          for (const f of ['speaker', 'text', 'translation']) if (!isNonEmptyString(line && line[f])) err(D, `${f} required`);
          if (typeof (line && line.verified) !== 'boolean') err(D, 'verified must be true or false');
        });
      }
    }

    // --- exercises ---
    const exercises = level.exercises;
    if (!Array.isArray(exercises) || exercises.length < MIN_EXERCISES || exercises.length > MAX_EXERCISES) {
      err(L, `must have ${MIN_EXERCISES}-${MAX_EXERCISES} exercises`);
      return;
    }

    exercises.forEach((ex, ei) => {
      const E = `${L}.exercises[${ei}]`;
      const direction = ex.direction || 'target_to_en';

      if (!EXERCISE_TYPES.includes(ex.type)) {
        err(E, `type must be one of ${EXERCISE_TYPES.join(', ')}`);
        return;
      }
      if (!DIRECTIONS.includes(direction)) err(E, `direction must be one of ${DIRECTIONS.join(', ')}`);
      if (!isNonEmptyString(ex.prompt)) err(E, 'prompt required');

      if (ex.type === 'comprehension') {
        if (!dialogue) err(E, 'comprehension questions need a dialogue in this level');
        const opts = ex.options;
        if (!Array.isArray(opts) || opts.length < 2 || opts.length > 6 || !opts.every(isNonEmptyString)) {
          err(E, 'options must be an array of 2-6 strings');
        } else {
          if (new Set(opts).size !== opts.length) err(E, 'options contain duplicates');
          if (!opts.includes(ex.answer)) err(E, `options must include the answer "${ex.answer}"`);
        }
        return;
      }

      const vocab = vocabByKey.get(ex.vocabKey);
      if (!vocab) {
        err(E, `vocabKey "${ex.vocabKey}" not found in this level's vocabulary`);
        return;
      }
      if (ex.answer !== undefined && ex.type !== 'fill_blank') {
        err(E, '"answer" is only written out for fill_blank and comprehension; otherwise it comes from the vocabulary');
      }

      if (ex.type === 'build') {
        const extras = ex.extraTiles || [];
        if (!Array.isArray(extras) || extras.length > 6 || !extras.every(isNonEmptyString)) {
          err(E, 'extraTiles must be a list of up to 6 words');
        }
        const tiles = buildTiles(ex, vocab);
        if (sentenceTiles(deriveAnswer(ex, vocab)).length < 2) err(E, 'build exercises need a sentence of 2+ words');
        if (tiles.length > MAX_TILES) err(E, `too many tiles (${tiles.length}; max ${MAX_TILES})`);
        return;
      }

      if (ex.type === 'fill_blank') {
        const text = ex.text || '';
        if (text.split(BLANK).length !== 2) err(E, `text must contain exactly one "${BLANK}"`);
        const opts = ex.options;
        if (!Array.isArray(opts) || opts.length < 2 || opts.length > 6 || !opts.every(isNonEmptyString)) {
          err(E, 'options must be an array of 2-6 strings');
          return;
        }
        if (new Set(opts).size !== opts.length) err(E, 'options contain duplicates');
        if (!opts.includes(ex.answer)) err(E, `options must include the answer "${ex.answer}"`);
        // The completed sentence must be exactly the vocabulary sentence.
        if (normalizeAnswer(text.replace(BLANK, ex.answer || '')) !== normalizeAnswer(vocab.term)) {
          err(E, `filling the blank with "${ex.answer}" must give "${vocab.term}"`);
        }
        return;
      }

      if (ex.type === 'translate') {
        // Design rule: learners never TYPE the target language (no keyboard
        // for tone marks; unfair to grade). Typed answers are English only.
        if (direction !== 'target_to_en') err(E, 'translate exercises must be target_to_en (learners type English only)');
        if (ex.options && ex.options.length) err(E, 'translate exercises must not have options');
      } else {
        // listen_pick plays the target-language audio, so its options are English.
        if (ex.type === 'listen_pick' && direction !== 'target_to_en') {
          err(E, 'listen_pick exercises must be target_to_en');
        }
        const opts = ex.options;
        if (!Array.isArray(opts) || opts.length < 2 || opts.length > 6 || !opts.every(isNonEmptyString)) {
          err(E, 'options must be an array of 2-6 strings');
        } else {
          if (new Set(opts).size !== opts.length) err(E, 'options contain duplicates');
          const answer = deriveAnswer({ direction }, vocab);
          if (!opts.includes(answer)) err(E, `options must include the correct answer "${answer}"`);
        }
      }
    });
  });

  return errors;
}

module.exports = { validateSeed, deriveAnswer, buildTiles, MIN_EXERCISES, MAX_EXERCISES, BLANK };
