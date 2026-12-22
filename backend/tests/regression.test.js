import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import app from '../src/app.js';

let server;
let baseUrl;

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('Phase 1-5: /api/health returns 200 ok', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.success, true);
  assert.equal(body.status, 'ok');
});

test('Phase 1-5: core protected endpoints reject unauthenticated requests (401)', async () => {
  const checks = [
    ['GET', '/api/meetings'],
    ['GET', '/api/meetings/abc-defg-hij/transcripts'],
    ['GET', '/api/history/meetings'],
    ['GET', '/api/history/search?q=test'],
    ['GET', '/api/history/meetings/abc-defg-hij/export?format=pdf'],
    ['GET', '/api/ai/status'],
    ['POST', '/api/ai/chat'],
  ];
  for (const [method, path] of checks) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(method === 'POST' ? { body: JSON.stringify({ question: 'test' }) } : {}),
    });
    assert.equal(res.status, 401, `Expected 401 for ${method} ${path}`);
  }
});

test('Phase 6 removed: no recording or webhook routes are mounted', () => {
  const routePaths = [];
  const collect = (stack) => {
    for (const layer of stack || []) {
      if (layer.route?.path) routePaths.push(String(layer.route.path));
      if (layer.handle?.stack) collect(layer.handle.stack);
    }
  };
  collect(app._router?.stack);
  const recordingRoutes = routePaths.filter((p) => /recording|webhook/i.test(p));
  assert.deepEqual(recordingRoutes, [], `Found leftover recording/webhook routes: ${recordingRoutes.join(', ')}`);
});
