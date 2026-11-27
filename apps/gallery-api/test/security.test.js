import assert from 'node:assert/strict';
import test from 'node:test';
import { createHmac, pbkdf2Sync } from 'node:crypto';
import { createQiniuToken, createSession, verifyPassword, verifySession } from '../src/security.js';

function qiniuBase64(value) {
  return Buffer.from(value).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
}

test('creates and verifies a session token', async () => {
  const token = await createSession('a-long-test-secret', 60);
  assert.equal(await verifySession(token, 'a-long-test-secret'), true);
  assert.equal(await verifySession(token, 'wrong-secret'), false);
});

test('verifies a PBKDF2 password hash', async () => {
  const password = 'correct horse battery staple';
  const salt = 'test-salt-for-gallery';
  const iterations = 100000;
  const hash = pbkdf2Sync(password, salt, iterations, 32, 'sha256').toString('base64url');
  assert.equal(await verifyPassword(password, `pbkdf2$${iterations}$${salt}$${hash}`), true);
  assert.equal(await verifyPassword('wrong', `pbkdf2$${iterations}$${salt}$${hash}`), false);
  assert.equal(await verifyPassword(password, `pbkdf2$210000$${salt}$${hash}`), false);
});

test('creates a padded Qiniu upload token compatible with HMAC-SHA1', async () => {
  const accessKey = 'test-access-key';
  const secretKey = 'test-secret-key';
  const policy = { scope: 'snowsky-blog:gallery/test.jpg', deadline: 1893456000 };
  const encodedPolicy = qiniuBase64(JSON.stringify(policy));
  const encodedSign = qiniuBase64(createHmac('sha1', secretKey).update(encodedPolicy).digest());

  assert.match(encodedSign, /=$/);
  assert.equal(
    await createQiniuToken(accessKey, secretKey, policy),
    `${accessKey}:${encodedSign}:${encodedPolicy}`
  );
});
