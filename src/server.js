import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NotFoundError, ValidationError, parseTaskFilters } from './validation.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PUBLIC_DIR = path.resolve(__dirname, '../public');
const MAX_BODY_BYTES = 64 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

/**
 * Reads and parses a JSON request body with size protection.
 * @param {http.IncomingMessage} req
 */
async function readJsonBody(req) {
  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new ValidationError('Request payload exceeds maximum allowed size (64 KB).');
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    throw new ValidationError('Request body must not be empty.');
  }

  try {
    return JSON.parse(raw);
  } catch {
    throw new ValidationError('Malformed JSON in request body.');
  }
}

/**
 * Parses a positive integer ID from a route segment.
 * @param {string} rawId
 */
function parseTaskId(rawId) {
  if (!/^\d+$/.test(rawId)) {
    throw new ValidationError(`Invalid task id "${rawId}": expected a positive integer.`);
  }
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new ValidationError(`Invalid task id "${rawId}".`);
  }
  return id;
}

/**
 * Serves static files safely from publicDir.
 */
async function serveStaticFile(res, publicDir, pathname) {
  const requested = pathname === '/' ? '/index.html' : pathname;
  const resolved = path.resolve(publicDir, `.${requested}`);

  // Prevent path traversal outside publicDir
  if (!resolved.startsWith(publicDir + path.sep) && resolved !== publicDir) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }

  try {
    const content = await fs.readFile(resolved);
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
      'Content-Length': content.length,
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(content);
  } catch {
    sendJson(res, 404, { error: 'Resource not found.' });
  }
}

/**
 * Creates the async HTTP request handler wired to the given TaskStore instance.
 * @param {import('./store.js').TaskStore} store
 * @param {{ publicDir?: string }} [options]
 */
export function createRequestHandler(store, options = {}) {
  const publicDir = path.resolve(options.publicDir ?? DEFAULT_PUBLIC_DIR);

  return async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const { pathname, searchParams } = url;
      const method = req.method ?? 'GET';

      if (pathname === '/api/health' && method === 'GET') {
        sendJson(res, 200, { status: 'ok', timestamp: new Date().toISOString() });
        return;
      }

      if (pathname === '/api/stats' && method === 'GET') {
        sendJson(res, 200, store.getStats());
        return;
      }

      if (pathname === '/api/tasks' && method === 'GET') {
        const filters = parseTaskFilters(searchParams);
        const tasks = store.list(filters);
        sendJson(res, 200, { tasks, count: tasks.length });
        return;
      }

      if (pathname === '/api/tasks' && method === 'POST') {
        const body = await readJsonBody(req);
        const created = store.create(body);
        sendJson(res, 201, { task: created });
        return;
      }

      if (pathname === '/api/tasks/completed' && method === 'DELETE') {
        const result = store.clearCompleted();
        sendJson(res, 200, result);
        return;
      }

      const taskMatch = pathname.match(/^\/api\/tasks\/([^/]+)$/);
      if (taskMatch) {
        const id = parseTaskId(taskMatch[1]);

        if (method === 'GET') {
          sendJson(res, 200, { task: store.getById(id) });
          return;
        }
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const updated = store.update(id, body);
          sendJson(res, 200, { task: updated });
          return;
        }
        if (method === 'DELETE') {
          const result = store.delete(id);
          sendJson(res, 200, result);
          return;
        }
      }

      if (pathname.startsWith('/api/')) {
        sendJson(res, 404, { error: `API route not found: ${method} ${pathname}` });
        return;
      }

      if (method === 'GET' || method === 'HEAD') {
        await serveStaticFile(res, publicDir, pathname);
        return;
      }

      sendJson(res, 405, { error: 'Method not allowed.' });
    } catch (err) {
      if (err instanceof ValidationError || err instanceof NotFoundError) {
        sendJson(res, err.statusCode, {
          error: err.message,
          ...(err.details ? { details: err.details } : {}),
        });
        return;
      }
      console.error('Unhandled server error:', err);
      sendJson(res, 500, { error: 'Internal server error.' });
    }
  };
}

/**
 * Creates the HTTP server wired to the given TaskStore instance.
 * @param {import('./store.js').TaskStore} store
 * @param {{ publicDir?: string }} [options]
 */
export function createApp(store, options = {}) {
  return http.createServer(createRequestHandler(store, options));
}
