import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../src/index.js';
import { isNewerVersion, selectReleaseAsset } from '../src/github.js';
import { createSession } from '../src/security.js';

function limiter(success = true) {
  const calls = [];
  return { calls, async limit(input) { calls.push(input); return { success }; } };
}

function testEnv(overrides = {}) {
  return {
    ADMIN_APP_ORIGIN: 'https://admin.example.com,http://tauri.localhost',
    SESSION_SECRET: 'a-long-test-secret',
    QINIU_ACCESS_KEY: 'test-access-key',
    QINIU_SECRET_KEY: 'test-secret-key',
    QINIU_BUCKET: 'snowsky-blog',
    QINIU_DOMAIN: 'https://img.example.com',
    QINIU_UPLOAD_URL: 'https://up-z2.qiniup.com',
    LOGIN_RATE_LIMITER: limiter(),
    UPLOAD_RATE_LIMITER: limiter(),
    BATCH_RATE_LIMITER: limiter(),
    ...overrides
  };
}

const adminOrigin = 'https://admin.example.com';

test('health endpoint reports status and security headers', async () => {
  const env = testEnv();
  const request = new Request('https://api.example.com/health', { headers: { Origin: adminOrigin } });
  const response = await worker.fetch(request, env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), adminOrigin);
  assert.equal(response.headers.get('Cache-Control'), 'no-cache');
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(response.headers.get('X-Frame-Options'), 'DENY');
  assert.equal(response.headers.get('Content-Security-Policy'), "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  assert.equal(response.headers.get('Strict-Transport-Security'), 'max-age=31536000');
  assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
});

test('health endpoint remains available without Origin', async () => {
  const response = await worker.fetch(new Request('https://api.example.com/health'), testEnv());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
});

test('CORS preflight accepts allowlisted origins and rejects others', async () => {
  const env = testEnv();
  const accepted = await worker.fetch(new Request('https://api.example.com/auth/login', {
    method: 'OPTIONS', headers: { Origin: adminOrigin, 'Access-Control-Request-Method': 'POST' }
  }), env);
  assert.equal(accepted.status, 204);
  assert.equal(accepted.headers.get('Access-Control-Allow-Origin'), adminOrigin);
  const rejected = await worker.fetch(new Request('https://api.example.com/auth/login', {
    method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' }
  }), env);
  assert.equal(rejected.status, 403);
  assert.equal(rejected.headers.get('Access-Control-Allow-Origin'), null);
});

test('management endpoints require an allowlisted Origin', async () => {
  const env = testEnv();
  for (const origin of [undefined, 'https://evil.example']) {
    const headers = { 'Content-Type': 'application/json' };
    if (origin) headers.Origin = origin;
    const response = await worker.fetch(new Request('https://api.example.com/auth/login', {
      method: 'POST', headers, body: '{}'
    }), env);
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, '请求来源不受信任');
  }
  assert.equal(env.LOGIN_RATE_LIMITER.calls.length, 0);
});

test('private endpoints require a session and never cache errors', async () => {
  const env = testEnv();
  const response = await worker.fetch(new Request('https://api.example.com/uploads/token', {
    method: 'POST', headers: { Origin: adminOrigin, 'Content-Type': 'application/json' }, body: '{}'
  }), env);
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, '登录已失效，请重新登录');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(env.UPLOAD_RATE_LIMITER.calls.length, 0);
});

test('login rate limiter blocks requests before password verification', async () => {
  const env = testEnv({ LOGIN_RATE_LIMITER: limiter(false) });
  const response = await worker.fetch(new Request('https://api.example.com/auth/login', {
    method: 'POST',
    headers: { Origin: adminOrigin, 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.8' },
    body: JSON.stringify({ password: 'anything' })
  }), env);
  assert.equal(response.status, 429);
  assert.equal((await response.json()).error, '请求过于频繁，请稍后重试');
  assert.deepEqual(env.LOGIN_RATE_LIMITER.calls, [{ key: 'login:203.0.113.8' }]);
});

test('oversized login and batch bodies return 413', async () => {
  const env = testEnv();
  const login = await worker.fetch(new Request('https://api.example.com/auth/login', {
    method: 'POST', headers: { Origin: adminOrigin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'x'.repeat(5000) })
  }), env);
  assert.equal(login.status, 413);
  const token = await createSession(env.SESSION_SECRET, 60);
  const batch = await worker.fetch(new Request('https://api.example.com/batches', {
    method: 'POST',
    headers: { Origin: adminOrigin, 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ description: 'x'.repeat(257 * 1024) })
  }), env);
  assert.equal(batch.status, 413);
});

test('upload policy is exact, short lived and insert-only', async () => {
  const env = testEnv();
  const session = await createSession(env.SESSION_SECRET, 60);
  const before = Math.floor(Date.now() / 1000);
  const response = await worker.fetch(new Request('https://api.example.com/uploads/token', {
    method: 'POST',
    headers: { Origin: adminOrigin, 'Content-Type': 'application/json', Authorization: `Bearer ${session}` },
    body: JSON.stringify({ batchId: '20261127-120000-abcd', filename: 'photo.jpg', mime: 'image/jpeg', size: 1024 })
  }), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(env.UPLOAD_RATE_LIMITER.calls.length, 1);
  assert.match(body.key, /^gallery\/2026\/11\/20261127-120000-abcd\/[0-9a-f-]+\.jpg$/);
  const encodedPolicy = body.token.split(':')[2].replace(/-/g, '+').replace(/_/g, '/');
  const policy = JSON.parse(Buffer.from(encodedPolicy, 'base64').toString('utf8'));
  assert.equal(policy.scope, `${env.QINIU_BUCKET}:${body.key}`);
  assert.equal(policy.insertOnly, 1);
  assert.equal(policy.fsizeLimit, 25 * 1024 * 1024);
  assert.ok(policy.deadline >= before + 590 && policy.deadline <= before + 610);
});

test('authenticated upload and batch limiters return 429', async () => {
  const env = testEnv({ UPLOAD_RATE_LIMITER: limiter(false), BATCH_RATE_LIMITER: limiter(false) });
  const session = await createSession(env.SESSION_SECRET, 60);
  const headers = { Origin: adminOrigin, 'Content-Type': 'application/json', Authorization: `Bearer ${session}` };
  const upload = await worker.fetch(new Request('https://api.example.com/uploads/token', {
    method: 'POST', headers, body: '{}'
  }), env);
  assert.equal(upload.status, 429);
  const batch = await worker.fetch(new Request('https://api.example.com/batches', {
    method: 'POST', headers, body: '{}'
  }), env);
  assert.equal(batch.status, 429);
});

test('compares release versions without lexical ordering mistakes', () => {
  assert.equal(isNewerVersion('0.10.0', '0.9.9'), true);
  assert.equal(isNewerVersion('1.0.0', '1.0.0'), false);
  assert.equal(isNewerVersion('1.0.0', '1.1.0'), false);
});

test('selects only supported release assets', () => {
  const release = { assets: [
    { id: 1, name: 'Snowsky_0.2.0_x64-setup.exe' },
    { id: 2, name: 'Snowsky_0.2.0_x64-setup.exe.sig' },
    { id: 3, name: 'gallery-admin-android-arm64-v0.2.0.apk' }
  ] };
  assert.equal(selectReleaseAsset(release, 'windows', 'x86_64').installer.id, 1);
  assert.equal(selectReleaseAsset(release, 'android', 'aarch64').installer.id, 3);
  assert.equal(selectReleaseAsset({ assets: [{ id: 4, name: 'AnileVlog.apk' }] }, 'android', 'aarch64').installer.id, 4);
  assert.equal(selectReleaseAsset(release, 'android', 'x86_64'), null);
});

test('batch management endpoints enforce origin, auth, and input validation', async () => {
  const env = testEnv();
  const session = await createSession(env.SESSION_SECRET, 60);
  const noOrigin = await worker.fetch(new Request('https://api.example.com/batches/20261127-110752-019c', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${session}` }
  }), env);
  assert.equal(noOrigin.status, 403);

  const noAuth = await worker.fetch(new Request('https://api.example.com/batches', {
    method: 'GET',
    headers: { Origin: adminOrigin }
  }), env);
  assert.equal(noAuth.status, 401);

  const badId = await worker.fetch(new Request('https://api.example.com/batches/not-a-batch', {
    method: 'PATCH',
    headers: { Origin: adminOrigin, 'Content-Type': 'application/json', Authorization: `Bearer ${session}` },
    body: JSON.stringify({ description: 'test' })
  }), env);
  assert.equal(badId.status, 400);

  const badDomain = await worker.fetch(new Request('https://api.example.com/batches/20261127-110752-019c', {
    method: 'PATCH',
    headers: { Origin: adminOrigin, 'Content-Type': 'application/json', Authorization: `Bearer ${session}` },
    body: JSON.stringify({ images: [{ src: 'https://evil.example/a.jpg', alt: 'a' }] })
  }), env);
  assert.equal(badDomain.status, 400);
});
