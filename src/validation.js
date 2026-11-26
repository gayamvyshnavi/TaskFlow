/**
 * Domain constants and input validation utilities for TaskFlow.
 */

export const VALID_STATUSES = Object.freeze(['todo', 'in_progress', 'done']);
export const VALID_PRIORITIES = Object.freeze(['low', 'medium', 'high']);
export const MAX_TITLE_LENGTH = 120;
export const MAX_DESCRIPTION_LENGTH = 1000;

export class ValidationError extends Error {
  /**
   * @param {string} message
   * @param {string[]} [details]
   */
  constructor(message, details = []) {
    super(message);
    this.name = 'ValidationError';
    this.statusCode = 400;
    this.details = details;
  }
}

export class NotFoundError extends Error {
  /**
   * @param {string} message
   */
  constructor(message) {
    super(message);
    this.name = 'NotFoundError';
    this.statusCode = 404;
  }
}

/**
 * Validates and normalizes an ISO-style YYYY-MM-DD due date string.
 * @param {unknown} value
 * @returns {string | null}
 */
export function normalizeDueDate(value) {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new ValidationError('Invalid dueDate: must be a YYYY-MM-DD string.');
  }
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new ValidationError('Invalid dueDate format: expected YYYY-MM-DD.');
  }
  const [year, month, day] = trimmed.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() + 1 !== month ||
    parsed.getUTCDate() !== day
  ) {
    throw new ValidationError('Invalid dueDate: calendar date does not exist.');
  }
  return trimmed;
}

/**
 * Validates payload for creating a new task.
 * @param {unknown} payload
 */
export function validateCreateTask(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new ValidationError('Request body must be a JSON object.');
  }

  const errors = [];
  const rawTitle = typeof payload.title === 'string' ? payload.title.trim() : '';
  if (!rawTitle) {
    errors.push('title is required and must be a non-empty string.');
  } else if (rawTitle.length > MAX_TITLE_LENGTH) {
    errors.push(`title must not exceed ${MAX_TITLE_LENGTH} characters.`);
  }

  let description = '';
  if (payload.description !== undefined && payload.description !== null) {
    if (typeof payload.description !== 'string') {
      errors.push('description must be a string.');
    } else {
      description = payload.description.trim();
      if (description.length > MAX_DESCRIPTION_LENGTH) {
        errors.push(`description must not exceed ${MAX_DESCRIPTION_LENGTH} characters.`);
      }
    }
  }

  const status = payload.status ?? 'todo';
  if (!VALID_STATUSES.includes(status)) {
    errors.push(`status must be one of: ${VALID_STATUSES.join(', ')}.`);
  }

  const priority = payload.priority ?? 'medium';
  if (!VALID_PRIORITIES.includes(priority)) {
    errors.push(`priority must be one of: ${VALID_PRIORITIES.join(', ')}.`);
  }

  let dueDate = null;
  try {
    dueDate = normalizeDueDate(payload.dueDate);
  } catch (err) {
    errors.push(err.message);
  }

  if (errors.length > 0) {
    throw new ValidationError(errors[0], errors);
  }

  return {
    title: rawTitle,
    description,
    status,
    priority,
    dueDate,
  };
}

/**
 * Validates partial payload for updating an existing task.
 * @param {unknown} payload
 */
export function validateUpdateTask(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new ValidationError('Request body must be a JSON object.');
  }

  const updates = {};
  const errors = [];

  if ('title' in payload) {
    const title = typeof payload.title === 'string' ? payload.title.trim() : '';
    if (!title) {
      errors.push('title must be a non-empty string.');
    } else if (title.length > MAX_TITLE_LENGTH) {
      errors.push(`title must not exceed ${MAX_TITLE_LENGTH} characters.`);
    } else {
      updates.title = title;
    }
  }

  if ('description' in payload) {
    if (payload.description === null) {
      updates.description = '';
    } else if (typeof payload.description !== 'string') {
      errors.push('description must be a string.');
    } else {
      const description = payload.description.trim();
      if (description.length > MAX_DESCRIPTION_LENGTH) {
        errors.push(`description must not exceed ${MAX_DESCRIPTION_LENGTH} characters.`);
      } else {
        updates.description = description;
      }
    }
  }

  if ('status' in payload) {
    if (!VALID_STATUSES.includes(payload.status)) {
      errors.push(`status must be one of: ${VALID_STATUSES.join(', ')}.`);
    } else {
      updates.status = payload.status;
    }
  }

  if ('priority' in payload) {
    if (!VALID_PRIORITIES.includes(payload.priority)) {
      errors.push(`priority must be one of: ${VALID_PRIORITIES.join(', ')}.`);
    } else {
      updates.priority = payload.priority;
    }
  }

  if ('dueDate' in payload) {
    try {
      updates.dueDate = normalizeDueDate(payload.dueDate);
    } catch (err) {
      errors.push(err.message);
    }
  }

  if (errors.length > 0) {
    throw new ValidationError(errors[0], errors);
  }

  if (Object.keys(updates).length === 0) {
    throw new ValidationError('At least one updatable field must be provided.');
  }

  return updates;
}

/**
 * Parses and validates URL query parameters for listing tasks.
 * @param {URLSearchParams} searchParams
 */
export function parseTaskFilters(searchParams) {
  const filters = {};

  const status = searchParams.get('status');
  if (status && status !== 'all') {
    if (!VALID_STATUSES.includes(status)) {
      throw new ValidationError(`Invalid status filter: ${status}.`);
    }
    filters.status = status;
  }

  const priority = searchParams.get('priority');
  if (priority && priority !== 'all') {
    if (!VALID_PRIORITIES.includes(priority)) {
      throw new ValidationError(`Invalid priority filter: ${priority}.`);
    }
    filters.priority = priority;
  }

  const search = searchParams.get('search');
  if (search && search.trim()) {
    filters.search = search.trim();
  }

  return filters;
}
