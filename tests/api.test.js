import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createRequestHandler } from '../src/server.js';
import { TaskStore } from '../src/store.js';

/**
 * Invokes the HTTP request handler directly using in-memory streams.
 * Avoids opening loopback TCP sockets while exercising full routing, parsing, and static serving.
 */
async function invokeHandler(handler, { method = 'GET', url = '/', body = undefined }) {
  const payload =
    body === undefined
      ? []
      : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))];
  const req = Readable.from(payload);
  req.method = method;
  req.url = url;
  req.headers = { 'content-type': 'application/json' };

  return new Promise((resolve, reject) => {
    const chunks = [];
    const res = {
      statusCode: 200,
      headers: {},
      writeHead(status, headers = {}) {
        this.statusCode = status;
        for (const [key, val] of Object.entries(headers)) {
          this.headers[key.toLowerCase()] = val;
        }
      },
      end(chunk) {
        if (chunk !== undefined) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        }
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve({
          status: this.statusCode,
          headers: this.headers,
          text: raw,
          json() {
            return JSON.parse(raw);
          },
        });
      },
    };

    handler(req, res).catch(reject);
  });
}

describe('HTTP REST API & Static Server', () => {
  /** @type {TaskStore} */
  let store;
  /** @type {ReturnType<typeof createRequestHandler>} */
  let handler;

  beforeEach(() => {
    store = new TaskStore(':memory:');
    handler = createRequestHandler(store);
  });

  afterEach(() => {
    store.close();
  });

  it('17. GET /api/health returns 200 ok payload', async () => {
    const res = await invokeHandler(handler, { method: 'GET', url: '/api/health' });
    assert.equal(res.status, 200);
    const body = res.json();
    assert.equal(body.status, 'ok');
    assert.ok(body.timestamp);
  });

  it('18. POST /api/tasks creates a task and returns 201', async () => {
    const res = await invokeHandler(handler, {
      method: 'POST',
      url: '/api/tasks',
      body: {
        title: 'API Integration Task',
        priority: 'high',
        status: 'in_progress',
      },
    });

    assert.equal(res.status, 201);
    const body = res.json();
    assert.equal(body.task.id, 1);
    assert.equal(body.task.title, 'API Integration Task');
    assert.equal(body.task.status, 'in_progress');
  });

  it('19. POST /api/tasks returns 400 for malformed JSON or invalid fields', async () => {
    const malformed = await invokeHandler(handler, {
      method: 'POST',
      url: '/api/tasks',
      body: '{bad json',
    });
    assert.equal(malformed.status, 400);

    const invalid = await invokeHandler(handler, {
      method: 'POST',
      url: '/api/tasks',
      body: { title: '' },
    });
    assert.equal(invalid.status, 400);
    assert.ok(invalid.json().error);
  });

  it('20. GET /api/tasks lists tasks and honors query filters', async () => {
    store.create({ title: 'Alpha', status: 'todo', priority: 'low' });
    store.create({ title: 'Beta', status: 'done', priority: 'high' });

    const res = await invokeHandler(handler, {
      method: 'GET',
      url: '/api/tasks?status=done&priority=high',
    });
    assert.equal(res.status, 200);
    const body = res.json();
    assert.equal(body.count, 1);
    assert.equal(body.tasks[0].title, 'Beta');
  });

  it('21. GET /api/tasks/:id handles invalid id (400) and missing id (404)', async () => {
    const badId = await invokeHandler(handler, { method: 'GET', url: '/api/tasks/abc' });
    assert.equal(badId.status, 400);

    const notFound = await invokeHandler(handler, { method: 'GET', url: '/api/tasks/42' });
    assert.equal(notFound.status, 404);
  });

  it('22. PATCH /api/tasks/:id updates an existing task', async () => {
    const created = store.create({ title: 'Before patch', status: 'todo' });

    const res = await invokeHandler(handler, {
      method: 'PATCH',
      url: `/api/tasks/${created.id}`,
      body: { title: 'After patch', status: 'done' },
    });

    assert.equal(res.status, 200);
    const body = res.json();
    assert.equal(body.task.title, 'After patch');
    assert.equal(body.task.status, 'done');
  });

  it('23. DELETE /api/tasks/:id and /api/tasks/completed update /api/stats', async () => {
    const t1 = store.create({ title: 'Delete one', status: 'todo' });
    store.create({ title: 'Completed task', status: 'done' });
    store.create({ title: 'Remaining task', status: 'in_progress' });

    const delRes = await invokeHandler(handler, {
      method: 'DELETE',
      url: `/api/tasks/${t1.id}`,
    });
    assert.equal(delRes.status, 200);

    const clearRes = await invokeHandler(handler, {
      method: 'DELETE',
      url: '/api/tasks/completed',
    });
    assert.equal(clearRes.status, 200);
    assert.equal(clearRes.json().deletedCount, 1);

    const statsRes = await invokeHandler(handler, { method: 'GET', url: '/api/stats' });
    assert.equal(statsRes.status, 200);
    const stats = statsRes.json();
    assert.equal(stats.total, 1);
    assert.equal(stats.byStatus.in_progress, 1);
  });

  it('24. GET / serves frontend HTML and unknown API routes return 404 JSON', async () => {
    const homeRes = await invokeHandler(handler, { method: 'GET', url: '/' });
    assert.equal(homeRes.status, 200);
    assert.match(homeRes.headers['content-type'] ?? '', /text\/html/);
    assert.match(homeRes.text, /TaskFlow/);

    const unknownApi = await invokeHandler(handler, { method: 'GET', url: '/api/unknown' });
    assert.equal(unknownApi.status, 404);
  });
});
