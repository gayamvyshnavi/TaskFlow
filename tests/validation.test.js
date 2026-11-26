import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_TITLE_LENGTH,
  ValidationError,
  normalizeDueDate,
  parseTaskFilters,
  validateCreateTask,
  validateUpdateTask,
} from '../src/validation.js';

describe('validation utilities', () => {
  it('1. normalizes valid create payload and applies default status/priority', () => {
    const result = validateCreateTask({
      title: '  Ship release v1  ',
      description: '  Verify docs and tests  ',
      dueDate: '2026-12-01',
    });

    assert.deepEqual(result, {
      title: 'Ship release v1',
      description: 'Verify docs and tests',
      status: 'todo',
      priority: 'medium',
      dueDate: '2026-12-01',
    });
  });

  it('2. rejects missing or whitespace-only title', () => {
    assert.throws(
      () => validateCreateTask({ title: '   ' }),
      (err) => err instanceof ValidationError && err.statusCode === 400
    );
  });

  it('3. rejects title exceeding MAX_TITLE_LENGTH', () => {
    const longTitle = 'a'.repeat(MAX_TITLE_LENGTH + 1);
    assert.throws(
      () => validateCreateTask({ title: longTitle }),
      (err) => err instanceof ValidationError && err.message.includes('title')
    );
  });

  it('4. rejects description exceeding MAX_DESCRIPTION_LENGTH', () => {
    const longDesc = 'b'.repeat(MAX_DESCRIPTION_LENGTH + 1);
    assert.throws(
      () => validateCreateTask({ title: 'Valid', description: longDesc }),
      (err) => err instanceof ValidationError && err.message.includes('description')
    );
  });

  it('5. rejects invalid status or priority values', () => {
    assert.throws(
      () => validateCreateTask({ title: 'Task', status: 'archived' }),
      ValidationError
    );
    assert.throws(
      () => validateCreateTask({ title: 'Task', priority: 'urgent' }),
      ValidationError
    );
  });

  it('6. validates calendar dates and rejects impossible dates', () => {
    assert.equal(normalizeDueDate(''), null);
    assert.equal(normalizeDueDate('2026-11-30'), '2026-11-30');
    assert.throws(() => normalizeDueDate('2026-02-30'), ValidationError);
    assert.throws(() => normalizeDueDate('11/30/2026'), ValidationError);
  });

  it('7. validates partial update payload and rejects empty updates', () => {
    const updated = validateUpdateTask({ status: 'in_progress', dueDate: null });
    assert.deepEqual(updated, { status: 'in_progress', dueDate: null });

    assert.throws(() => validateUpdateTask({}), ValidationError);
    assert.throws(() => validateUpdateTask({ title: '' }), ValidationError);
  });

  it('8. parses valid URL query filters and rejects invalid filter values', () => {
    const params = new URLSearchParams('status=todo&priority=high&search=%20auth%20');
    assert.deepEqual(parseTaskFilters(params), {
      status: 'todo',
      priority: 'high',
      search: 'auth',
    });

    assert.deepEqual(parseTaskFilters(new URLSearchParams('status=all&priority=all')), {});
    assert.throws(() => parseTaskFilters(new URLSearchParams('status=bogus')), ValidationError);
    assert.throws(() => parseTaskFilters(new URLSearchParams('priority=bogus')), ValidationError);
  });
});
