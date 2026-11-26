import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TaskStore } from '../src/store.js';
import { NotFoundError } from '../src/validation.js';

describe('TaskStore (SQLite)', () => {
  /** @type {TaskStore} */
  let store;

  beforeEach(() => {
    store = new TaskStore(':memory:');
  });

  afterEach(() => {
    store.close();
  });

  it('9. creates a task with generated id and ISO timestamps', () => {
    const task = store.create({
      title: 'Write unit tests',
      description: 'Minimum 15 tests',
      priority: 'high',
      dueDate: '2026-12-15',
    });

    assert.equal(task.id, 1);
    assert.equal(task.title, 'Write unit tests');
    assert.equal(task.status, 'todo');
    assert.equal(task.priority, 'high');
    assert.equal(task.dueDate, '2026-12-15');
    assert.ok(!Number.isNaN(Date.parse(task.createdAt)));
    assert.ok(!Number.isNaN(Date.parse(task.updatedAt)));
  });

  it('10. retrieves an existing task by id and throws NotFoundError for missing id', () => {
    const created = store.create({ title: 'Lookup test' });
    const fetched = store.getById(created.id);
    assert.equal(fetched.title, 'Lookup test');

    assert.throws(() => store.getById(999), NotFoundError);
  });

  it('11. lists tasks filtered by status, priority, and case-insensitive search', () => {
    store.create({ title: 'Fix login bug', status: 'todo', priority: 'high' });
    store.create({ title: 'Update CSS theme', status: 'in_progress', priority: 'low' });
    store.create({
      title: 'Add metrics endpoint',
      description: 'Prometheus auth counter',
      status: 'todo',
      priority: 'medium',
    });

    const todoTasks = store.list({ status: 'todo' });
    assert.equal(todoTasks.length, 2);
    assert.equal(todoTasks[0].priority, 'high');

    const authSearch = store.list({ search: 'AUTH' });
    assert.equal(authSearch.length, 1);
    assert.equal(authSearch[0].title, 'Add metrics endpoint');

    const highOnly = store.list({ priority: 'high' });
    assert.equal(highOnly.length, 1);
  });

  it('12. updates partial task fields and preserves unmodified fields', () => {
    const created = store.create({
      title: 'Initial title',
      description: 'Keep me',
      priority: 'low',
      dueDate: '2026-12-20',
    });

    const updated = store.update(created.id, {
      status: 'done',
      priority: 'high',
      dueDate: null,
    });

    assert.equal(updated.title, 'Initial title');
    assert.equal(updated.description, 'Keep me');
    assert.equal(updated.status, 'done');
    assert.equal(updated.priority, 'high');
    assert.equal(updated.dueDate, null);
  });

  it('13. deletes an existing task and throws NotFoundError on missing id', () => {
    const created = store.create({ title: 'Temp task' });
    const res = store.delete(created.id);
    assert.deepEqual(res, { deleted: true, id: created.id });
    assert.throws(() => store.delete(created.id), NotFoundError);
  });

  it('14. clearCompleted removes only tasks in done status', () => {
    store.create({ title: 'Still todo', status: 'todo' });
    store.create({ title: 'Active work', status: 'in_progress' });
    store.create({ title: 'Finished 1', status: 'done' });
    store.create({ title: 'Finished 2', status: 'done' });

    const cleared = store.clearCompleted();
    assert.deepEqual(cleared, { deletedCount: 2 });

    const remaining = store.list();
    assert.equal(remaining.length, 2);
    assert.ok(remaining.every((t) => t.status !== 'done'));
  });

  it('15. getStats computes counts by status/priority and completionRate', () => {
    assert.deepEqual(store.getStats(), {
      total: 0,
      byStatus: { todo: 0, in_progress: 0, done: 0 },
      byPriority: { low: 0, medium: 0, high: 0 },
      completionRate: 0,
    });

    store.create({ title: 'T1', status: 'done', priority: 'high' });
    store.create({ title: 'T2', status: 'done', priority: 'low' });
    store.create({ title: 'T3', status: 'in_progress', priority: 'medium' });
    store.create({ title: 'T4', status: 'todo', priority: 'high' });

    assert.deepEqual(store.getStats(), {
      total: 4,
      byStatus: { todo: 1, in_progress: 1, done: 2 },
      byPriority: { low: 1, medium: 1, high: 2 },
      completionRate: 50,
    });
  });

  it('16. seedIfEmpty seeds sample data once and is idempotent', () => {
    assert.equal(store.seedIfEmpty(), true);
    const firstCount = store.list().length;
    assert.equal(firstCount, 3);

    assert.equal(store.seedIfEmpty(), false);
    assert.equal(store.list().length, firstCount);
  });
});
