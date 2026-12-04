/** Minimum number of valid Questions a Level needs to start (Req 3.7). */
export const MIN_QUESTIONS_PER_LEVEL = 5;

export class LevelLoadError extends Error {
  constructor(message, { levelNumber } = {}) {
    super(message);
    this.name = 'LevelLoadError';
    this.levelNumber = levelNumber;
  }
}

const isInt = (v) => Number.isInteger(v);

/**
 * Validates one Question (Req 2.10).
 * @returns {{valid: boolean, violation?: string}}
 */
export function validateQuestion(question) {
  if (question === null || typeof question !== 'object') {
    return { valid: false, violation: 'question must be an object' };
  }
  if (typeof question.prompt !== 'string' || question.prompt.length === 0) {
    return { valid: false, violation: 'missing prompt' };
  }
  const { options, correctOptionIndex } = question;
  if (!Array.isArray(options) || options.length < 2) {
    return { valid: false, violation: 'fewer than 2 options' };
  }
  if (Array.isArray(correctOptionIndex) && correctOptionIndex.length > 1) {
    return { valid: false, violation: 'more than one correct option' };
  }
  const index = Array.isArray(correctOptionIndex) ? correctOptionIndex[0] : correctOptionIndex;
  if (!isInt(index) || index < 0 || index >= options.length) {
    return { valid: false, violation: 'no correct option' };
  }
  if (question.difficulty !== undefined && (!isInt(question.difficulty) || question.difficulty < 1 || question.difficulty > 10)) {
    return { valid: false, violation: 'difficulty must be an integer from 1 to 10' };
  }
  return { valid: true };
}

/**
 * Pure level-array validator (Req 3.2, 3.3, 2.2, 2.9): required fields,
 * positive-integer lessonLength, strictly increasing difficulty and
 * non-increasing timerDuration.
 * @returns {{valid: boolean, violations: string[]}}
 */
export function validateLevels(levels) {
  const violations = [];
  if (!Array.isArray(levels) || levels.length === 0) {
    return { valid: false, violations: ['levels must be a non-empty array'] };
  }
  levels.forEach((level, i) => {
    const name = `Level ${level && level.number !== undefined ? level.number : i + 1}`;
    if (level === null || typeof level !== 'object') {
      violations.push(`${name}: level must be an object`);
      return;
    }
    if (!isInt(level.number) || level.number < 1) violations.push(`${name}: missing or invalid number`);
    if (!isInt(level.difficulty) || level.difficulty < 1 || level.difficulty > 10) {
      violations.push(`${name}: difficulty must be an integer from 1 to 10`);
    }
    if (typeof level.timerDuration !== 'number' || !(level.timerDuration >= 10 && level.timerDuration <= 120)) {
      violations.push(`${name}: timerDuration must be a number from 10 to 120`);
    }
    if (!isInt(level.lessonLength) || level.lessonLength < 1) {
      violations.push(`${name}: lessonLength must be a positive integer`);
    }
    if (!Array.isArray(level.questions)) violations.push(`${name}: missing questions array`);
    if (i > 0 && level && levels[i - 1]) {
      const prev = levels[i - 1];
      if (isInt(level.difficulty) && isInt(prev.difficulty) && level.difficulty <= prev.difficulty) {
        violations.push(`${name}: difficulty must be strictly greater than the previous Level`);
      }
      if (typeof level.timerDuration === 'number' && typeof prev.timerDuration === 'number' && level.timerDuration > prev.timerDuration) {
        violations.push(`${name}: timerDuration must not exceed the previous Level`);
      }
    }
  });
  return { valid: violations.length === 0, violations };
}

/** Loads levels.json, validates structure, filters invalid Questions. */
export class LevelDataLoader {
  /** @param {string|object} source URL/path, or an in-memory `{levels: [...]}` object */
  constructor(source) {
    this._source = source;
    this._levels = null;
  }

  validateQuestion(question) {
    return validateQuestion(question);
  }

  async _read() {
    const source = this._source;
    if (typeof source === 'string') {
      try {
        const response = await fetch(source);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return await response.json();
      } catch (err) {
        throw new LevelLoadError(`Level data could not be read: ${err.message}`);
      }
    }
    if (source !== null && typeof source === 'object') return source;
    throw new LevelLoadError('Level data source is missing');
  }

  /** @returns {Promise<object[]>} Levels with malformed Questions removed */
  async load() {
    const data = await this._read();
    const rawLevels = data && data.levels;
    const structure = validateLevels(rawLevels);
    if (!structure.valid) {
      throw new LevelLoadError(`Level data is invalid: ${structure.violations.join('; ')}`);
    }
    const levels = rawLevels.map((level) => {
      const questions = [];
      for (const question of level.questions) {
        const result = validateQuestion(question);
        if (result.valid) {
          questions.push(question);
        } else {
          const id = question && question.id !== undefined ? question.id : '(no id)';
          console.error(`Level ${level.number}, Question ${id}: rejected, ${result.violation}`);
        }
      }
      const needed = Math.max(level.lessonLength, MIN_QUESTIONS_PER_LEVEL);
      if (questions.length < needed) {
        throw new LevelLoadError(
          `Level ${level.number} cannot be loaded: ${questions.length} valid Questions, ${needed} required`,
          { levelNumber: level.number }
        );
      }
      return { ...level, questions };
    });
    this._levels = levels;
    return levels;
  }

  /** @returns {object|undefined} the loaded Level with this number */
  getLevel(levelNumber) {
    if (!this._levels) throw new LevelLoadError('Level data has not been loaded');
    return this._levels.find((l) => l.number === levelNumber);
  }
}
