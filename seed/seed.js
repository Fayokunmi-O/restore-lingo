/**
 * Seed script: loads lesson content from seed/data/*.json into MongoDB.
 *
 *   npm run seed          validate every file, then write to the database
 *   npm run seed:check    validate only (--dry-run); no database needed
 *
 * Adding a language = adding a file (e.g. seed/data/ig.json) and re-running.
 * No code changes are needed.
 *
 * Safe to re-run:
 *  - Languages are upserted by `code`.
 *  - Levels are upserted by (language, order), so each level keeps its _id
 *    and users' Progress documents keep pointing at the right level.
 *  - A level's exercises are deleted and re-inserted, since nothing else
 *    references an exercise by id.
 */
require('dotenv').config();

const fs = require('fs');
const path = require('path');

const { validateSeed, deriveAnswer, buildTiles } = require('./validateSeed');

const { DATA_DIR, resolveAudio, loadFile } = require('./content');
const DRY_RUN = process.argv.includes('--dry-run');

/** Load + validate every file. Exits without touching the DB if any are invalid. */
function loadAll() {
  const files = fs.readdirSync(DATA_DIR).filter((f) => f.endsWith('.json')).sort();
  if (files.length === 0) {
    console.error(`No seed files found in ${DATA_DIR}`);
    process.exit(1);
  }

  const bundles = [];
  let hasErrors = false;

  for (const file of files) {
    const code = path.basename(file, '.json');
    let data;
    try {
      data = loadFile(file);
    } catch (e) {
      console.error(`✗ ${file}: invalid JSON (${e.message})`);
      hasErrors = true;
      continue;
    }

    const errors = validateSeed(data, code);
    if (errors.length) {
      hasErrors = true;
      console.error(`✗ ${file}: ${errors.length} problem(s)`);
      errors.forEach((e) => console.error(`    - ${e}`));
      continue;
    }

    const vocab = data.levels.flatMap((l) => l.vocabulary);
    const unverified = vocab.filter((v) => !v.verified).length;
    const exerciseCount = data.levels.reduce((n, l) => n + l.exercises.length, 0);
    console.log(
      `✓ ${file}: ${data.language.name}, ${data.levels.length} levels, ` +
        `${vocab.length} words, ${exerciseCount} exercises`
    );
    if (unverified > 0) {
      console.warn(
        `  ⚠ ${unverified}/${vocab.length} vocabulary entries are NOT verified. ` +
          'Have a native speaker review them before release.'
      );
    }
    bundles.push(data);
  }

  if (hasErrors) {
    console.error('\nSeed aborted: fix the problems above. The database was not changed.');
    process.exit(1);
  }
  return bundles;
}

/** Write one language's content to the database. */
async function seedLanguage(data, { Language, Level, Exercise }) {
  const language = await Language.findOneAndUpdate(
    { code: data.language.code },
    data.language,
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );

  const audioCount = { recording: 0, generated: 0, none: 0 };

  for (const lvl of data.levels) {
    // Attach audio files found on disk to each word.
    const vocabulary = lvl.vocabulary.map((word) => {
      const audio = resolveAudio(data.language.code, lvl.order, word);
      audioCount[audio.audioSource || 'none'] += 1;
      return { ...word, ...audio };
    });

    const level = await Level.findOneAndUpdate(
      { language: language._id, order: lvl.order },
      {
        language: language._id,
        order: lvl.order,
        unit: lvl.unit || 1,
        title: lvl.title,
        description: lvl.description || '',
        vocabulary,
        // Dialogue lines get audio exactly like words (key "dialogue_<n>").
        dialogue: lvl.dialogue
          ? {
              title: lvl.dialogue.title,
              lines: lvl.dialogue.lines.map((line, i) => {
                const key = `dialogue_${i + 1}`;
                const audio = resolveAudio(data.language.code, lvl.order, { key });
                audioCount[audio.audioSource || 'none'] += 1;
                return { ...line, key, ...audio };
              }),
            }
          : null,
      },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );

    const vocabByKey = new Map(lvl.vocabulary.map((v) => [v.key, v]));
    const exercises = lvl.exercises.map((ex, i) => {
      const vocab = vocabByKey.get(ex.vocabKey);
      // fill_blank answers are target-language words; comprehension is English.
      const direction = ex.type === 'fill_blank' ? 'en_to_target' : ex.direction || 'target_to_en';
      const exercise = { ...ex, direction };
      const typedEnglish = ex.type === 'translate' || (ex.type === 'build' && direction === 'target_to_en');
      return {
        level: level._id,
        order: i + 1,
        type: ex.type,
        direction,
        vocabKey: ex.vocabKey || null,
        prompt: ex.prompt,
        options: ['translate', 'build'].includes(ex.type) ? [] : ex.options,
        text: ex.type === 'fill_blank' ? ex.text : null,
        tiles: ex.type === 'build' ? buildTiles(exercise, vocab) : [],
        answer: deriveAnswer(exercise, vocab),
        // Copied from the vocabulary so grading needs only the Exercise.
        acceptedAnswers: typedEnglish ? vocab.acceptedAnswers || [] : [],
      };
    });

    await Exercise.deleteMany({ level: level._id });
    await Exercise.insertMany(exercises);
  }

  // Levels that exist in the DB but were removed from the file are left
  // alone (users may have Progress on them) but reported.
  const maxOrder = data.levels.length;
  const stale = await Level.countDocuments({ language: language._id, order: { $gt: maxOrder } });
  if (stale > 0) {
    console.warn(`  ⚠ ${data.language.code}: ${stale} level(s) in the database are no longer in the seed file.`);
  }

  console.log(`  → seeded ${data.language.name} (${data.levels.length} levels)`);
  console.log(
    `    audio: ${audioCount.recording} recorded, ${audioCount.generated} generated, ` +
      `${audioCount.none} without audio`
  );
}

async function main() {
  const bundles = loadAll();

  if (DRY_RUN) {
    console.log('\nDry run: all seed files are valid. Database not touched.');
    return;
  }

  // Required here (not at the top) so --dry-run works without mongoose/DB.
  const { connectDB, disconnectDB } = require('../server/config/db');
  const models = {
    Language: require('../server/models/Language'),
    Level: require('../server/models/Level'),
    Exercise: require('../server/models/Exercise'),
  };

  await connectDB();
  try {
    // Make sure unique indexes exist before upserting.
    await Promise.all(Object.values(models).map((m) => m.syncIndexes()));
    for (const data of bundles) {
      await seedLanguage(data, models);
    }
    console.log('\nSeed complete.');
  } finally {
    await disconnectDB();
  }
}

main().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
