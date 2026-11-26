import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { NotFoundError, validateCreateTask, validateUpdateTask } from './validation.js';

/**
 * Maps a raw SQLite row to the public Task API shape.
 * @param {Record<string, any>} row
 */
function mapRow(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    dueDate: row.due_date ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * SQLite-backed persistence layer for TaskFlow tasks.
 */
export class TaskStore {
  /**
   * @param {string} [dbPath=':memory:']
   */
  constructor(dbPath = ':memory:') {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.init();
  }

  init() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'todo',
        priority TEXT NOT NULL DEFAULT 'medium',
        due_date TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  close() {
    this.db.close();
  }

  /**
   * Lists tasks matching optional status, priority, and text search filters.
   * @param {{ status?: string, priority?: string, search?: string }} [filters]
   */
  list(filters = {}) {
    const clauses = [];
    const params = [];

    if (filters.status) {
      clauses.push('status = ?');
      params.push(filters.status);
    }
    if (filters.priority) {
      clauses.push('priority = ?');
      params.push(filters.priority);
    }
    if (filters.search) {
      clauses.push('(LOWER(title) LIKE ? OR LOWER(description) LIKE ?)');
      const term = `%${filters.search.toLowerCase()}%`;
      params.push(term, term);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const sql = `
      SELECT id, title, description, status, priority, due_date, created_at, updated_at
      FROM tasks
      ${where}
      ORDER BY
        CASE status
          WHEN 'todo' THEN 1
          WHEN 'in_progress' THEN 2
          WHEN 'done' THEN 3
        END ASC,
        CASE priority
          WHEN 'high' THEN 1
          WHEN 'medium' THEN 2
          WHEN 'low' THEN 3
        END ASC,
        id DESC
    `;
    const rows = this.db.prepare(sql).all(...params);
    return rows.map(mapRow);
  }

  /**
   * Finds a task by numeric ID or throws NotFoundError.
   * @param {number} id
   */
  getById(id) {
    const row = this.db
      .prepare(
        'SELECT id, title, description, status, priority, due_date, created_at, updated_at FROM tasks WHERE id = ?'
      )
      .get(id);

    if (!row) {
      throw new NotFoundError(`Task with id ${id} was not found.`);
    }
    return mapRow(row);
  }

  /**
   * Creates a new task after validation.
   * @param {unknown} input
   */
  create(input) {
    const data = validateCreateTask(input);
    const now = new Date().toISOString();

    const result = this.db
      .prepare(
        `INSERT INTO tasks (title, description, status, priority, due_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        data.title,
        data.description,
        data.status,
        data.priority,
        data.dueDate,
        now,
        now
      );

    return this.getById(Number(result.lastInsertRowid));
  }

  /**
   * Updates an existing task by ID after validation.
   * @param {number} id
   * @param {unknown} input
   */
  update(id, input) {
    const existing = this.getById(id);
    const updates = validateUpdateTask(input);
    const now = new Date().toISOString();

    const next = {
      title: updates.title ?? existing.title,
      description: updates.description ?? existing.description,
      status: updates.status ?? existing.status,
      priority: updates.priority ?? existing.priority,
      dueDate: 'dueDate' in updates ? updates.dueDate : existing.dueDate,
    };

    this.db
      .prepare(
        `UPDATE tasks
         SET title = ?, description = ?, status = ?, priority = ?, due_date = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        next.title,
        next.description,
        next.status,
        next.priority,
        next.dueDate,
        now,
        id
      );

    return this.getById(id);
  }

  /**
   * Deletes a task by ID or throws NotFoundError.
   * @param {number} id
   */
  delete(id) {
    const result = this.db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
    if (result.changes === 0) {
      throw new NotFoundError(`Task with id ${id} was not found.`);
    }
    return { deleted: true, id };
  }

  /**
   * Removes all tasks with status 'done'.
   */
  clearCompleted() {
    const result = this.db.prepare("DELETE FROM tasks WHERE status = 'done'").run();
    return { deletedCount: Number(result.changes) };
  }

  /**
   * Aggregates counts by status and priority plus completion percentage.
   */
  getStats() {
    const rows = this.db
      .prepare('SELECT status, priority, COUNT(*) AS count FROM tasks GROUP BY status, priority')
      .all();

    const byStatus = { todo: 0, in_progress: 0, done: 0 };
    const byPriority = { low: 0, medium: 0, high: 0 };
    let total = 0;

    for (const row of rows) {
      const count = Number(row.count);
      total += count;
      if (row.status in byStatus) byStatus[row.status] += count;
      if (row.priority in byPriority) byPriority[row.priority] += count;
    }

    const completionRate = total === 0 ? 0 : Math.round((byStatus.done / total) * 100);

    return {
      total,
      byStatus,
      byPriority,
      completionRate,
    };
  }

  /**
   * Seeds sample tasks only when the database is empty.
   */
  seedIfEmpty() {
    const { count } = this.db.prepare('SELECT COUNT(*) AS count FROM tasks').get();
    if (Number(count) > 0) return false;

    const samples = [
      {
        title: 'Design API schema and validation rules',
        description: 'Define REST endpoints, error payloads, and strict field bounds.',
        status: 'done',
        priority: 'high',
        dueDate: null,
      },
      {
        title: 'Build responsive Kanban task board',
        description: 'Support status columns, instant search, and priority badges.',
        status: 'in_progress',
        priority: 'high',
        dueDate: null,
      },
      {
        title: 'Add automated unit and API tests',
        description: 'Cover validation, SQLite store, and HTTP routes with node:test.',
        status: 'todo',
        priority: 'medium',
        dueDate: null,
      },
    ];

    for (const item of samples) {
      this.create(item);
    }
    return true;
  }
}
